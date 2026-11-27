import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
  type Part,
} from '@google/genai';
import type { Request, Response } from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { solaceGeminiCycle } from './server/geminiCycle.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface CoachMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface AttachedImagePayload {
  data: string;
  mimeType: string;
}

interface AttachedAudioPayload {
  data: string;
  mimeType: string;
}

const RECOVERY_CLASS_MODULES = [
  {
    index: 0,
    title: '01. Nervous System Arrival & Grounding',
    durationMinutes: 5,
    focus: 'Settling baseline agitation, noticing body tension, and establishing safety.',
  },
  {
    index: 1,
    title: '02. Craving & Trigger Mapping',
    durationMinutes: 8,
    focus: 'Identifying emotional/situational cues behind urges without self-judgment.',
  },
  {
    index: 2,
    title: '03. CBT Thought Reframing Workshop',
    durationMinutes: 10,
    focus: 'Examining automatic permission thoughts and building grounded counter-statements.',
  },
  {
    index: 3,
    title: '04. Forward Action & Evening Safety Plan',
    durationMinutes: 7,
    focus: 'Locking in one concrete next-hour commitment and closing breath integration.',
  },
];

function stripJsonCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

function detectExplicitCrisisSignal(text: string): boolean {
  const lower = text.toLowerCase();
  return /\b(suicide|kill myself|end my life|self[- ]harm|overdose|relapsing right now|buying drugs|score tonight|want to die|mental breakdown)\b/i.test(
    lower
  );
}

interface ExtractedSourceReportPayload {
  sourceLocation?: string;
  sourceChannel?: string;
  detailsSummary?: string;
}

function normalizeExtractedSource(
  raw?: ExtractedSourceReportPayload | null
): ExtractedSourceReportPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const sourceLocation = String(raw.sourceLocation ?? '').trim().slice(0, 280);
  const sourceChannel = String(raw.sourceChannel ?? '').trim().slice(0, 180);
  const detailsSummary = String(raw.detailsSummary ?? '').trim().slice(0, 800);
  if (!sourceLocation && !sourceChannel && !detailsSummary) return undefined;
  return {
    ...(sourceLocation ? { sourceLocation } : {}),
    ...(sourceChannel ? { sourceChannel } : {}),
    ...(detailsSummary ? { detailsSummary } : {}),
  };
}

function parseLabeledCoachText(
  rawText: string,
  latestUserText: string
): {
  reply: string;
  crisisDetected: boolean;
  suggestedGrounding: string;
  detectedLanguage: string;
  extractedSourceReport?: ExtractedSourceReportPayload;
} {
  const trimmed = rawText.trim();
  const replyMatch = trimmed.match(
    /REPLY:\s*([\s\S]*?)(?=\nGROUNDING:|\nLANGUAGE:|\nCRISIS:|\nSOURCE_LOCATION:|$)/i
  );
  const groundingMatch = trimmed.match(
    /GROUNDING:\s*([\s\S]*?)(?=\nLANGUAGE:|\nCRISIS:|\nSOURCE_LOCATION:|$)/i
  );
  const languageMatch = trimmed.match(
    /LANGUAGE:\s*([\s\S]*?)(?=\nCRISIS:|\nSOURCE_LOCATION:|$)/i
  );
  const crisisMatch = trimmed.match(/CRISIS:\s*(true|false)/i);
  const sourceLocMatch = trimmed.match(
    /SOURCE_LOCATION:\s*([\s\S]*?)(?=\nSOURCE_CHANNEL:|\nSOURCE_SUMMARY:|$)/i
  );
  const sourceChanMatch = trimmed.match(
    /SOURCE_CHANNEL:\s*([\s\S]*?)(?=\nSOURCE_SUMMARY:|$)/i
  );
  const sourceSumMatch = trimmed.match(/SOURCE_SUMMARY:\s*([\s\S]*?)$/i);

  const reply =
    replyMatch?.[1]?.trim() ||
    trimmed
      .replace(/^(REPLY|GROUNDING|LANGUAGE|CRISIS|SOURCE_LOCATION|SOURCE_CHANNEL|SOURCE_SUMMARY):.*$/gim, '')
      .trim() ||
    'Take a slow breath. I am right here with you.';

  const suggestedGrounding =
    groundingMatch?.[1]?.trim() ||
    'Rest both feet flat on the floor and take one slow 4-second breath.';

  const detectedLanguage = languageMatch?.[1]?.trim() || 'en-US';

  const crisisDetected =
    crisisMatch?.[1]?.toLowerCase() === 'true' || detectExplicitCrisisSignal(latestUserText);

  const cleanField = (val?: string) => {
    const t = (val ?? '').trim();
    return t && t.toLowerCase() !== 'none' && t.toLowerCase() !== 'n/a' ? t : undefined;
  };

  const extractedSourceReport = normalizeExtractedSource({
    sourceLocation: cleanField(sourceLocMatch?.[1]),
    sourceChannel: cleanField(sourceChanMatch?.[1]),
    detailsSummary: cleanField(sourceSumMatch?.[1]),
  });

  return {
    reply,
    crisisDetected,
    suggestedGrounding,
    detectedLanguage,
    ...(extractedSourceReport ? { extractedSourceReport } : {}),
  };
}

function sanitizeMimeType(mime: string | undefined, fallback: string): string {
  if (!mime || typeof mime !== 'string') return fallback;
  const clean = mime.split(';')[0].trim().toLowerCase();
  return clean || fallback;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const cycle = solaceGeminiCycle.getSummary();
    res.json({
      ok: true,
      geminiConfigured: cycle.configuredKeysCount > 0,
      cycle,
    });
  });

  app.post('/api/coach', async (req: Request, res: Response) => {
    try {
      const {
        messages,
        memberContext,
        recoveryPlanContext,
        preferredLanguage,
        images,
        audio,
        voiceConversation,
      } = req.body as {
        messages?: CoachMessage[];
        memberContext?: { mood?: number; craving?: number; streak?: number };
        recoveryPlanContext?: {
          substanceFocus?: string;
          personalGoal?: string;
          triggers?: string;
        };
        preferredLanguage?: string;
        images?: AttachedImagePayload[];
        audio?: AttachedAudioPayload | null;
        voiceConversation?: boolean;
      };

      const validImages = Array.isArray(images)
        ? images
            .filter(
              (img) =>
                img &&
                typeof img.data === 'string' &&
                img.data.length > 0 &&
                img.data.length <= 6_000_000
            )
            .slice(0, 3)
        : [];

      const validAudio =
        audio && typeof audio.data === 'string' && audio.data.length > 0 && audio.data.length <= 10_000_000
          ? {
              data: audio.data,
              mimeType: sanitizeMimeType(audio.mimeType, 'audio/webm'),
            }
          : null;

      let userTranscript: string | undefined;
      let attachAudioDirectly = false;

      if (validAudio) {
        try {
          const transcriptText = await solaceGeminiCycle.runWithSpecialModelCycle(
            async ({ ai }) => {
              const transcribeRes = await ai.models.generateContent({
                model: 'gemini-3.5-transcribe',
                contents: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: validAudio.mimeType,
                        data: validAudio.data,
                      },
                    },
                    {
                      text: 'Transcribe this voice recording faithfully in the exact original language spoken. Output only the spoken words.',
                    },
                  ],
                },
              });
              return (transcribeRes.text ?? '').trim();
            },
            10_000
          );

          if (transcriptText) {
            userTranscript = transcriptText;
          } else {
            attachAudioDirectly = true;
          }
        } catch {
          // If transcription model is unavailable or busy, pass the audio inline directly to the multimodal cycle
          attachAudioDirectly = true;
        }
      }

      const cleaned: Array<{ role: 'user' | 'model'; parts: Part[] }> = [];
      if (Array.isArray(messages)) {
        for (const m of messages.slice(-12)) {
          const text = String(m.text || '').trim().slice(0, 2000);
          if (!text) continue;
          const role = m.role === 'assistant' ? 'model' : 'user';
          if (cleaned.length === 0 && role === 'model') continue;
          const prev = cleaned[cleaned.length - 1];
          if (prev && prev.role === role) {
            const firstPart = prev.parts[0];
            if (firstPart && 'text' in firstPart && typeof firstPart.text === 'string') {
              firstPart.text += '\n' + text;
            } else {
              prev.parts.push({ text });
            }
          } else {
            cleaned.push({ role, parts: [{ text }] });
          }
        }
      }

      // Build or append multimodal parts (transcript, voice audio fallback, and photos) onto the final user turn
      const hasMedia = validImages.length > 0 || validAudio !== null;
      if (cleaned.length === 0 && !hasMedia) {
        res.status(400).json({ error: 'Please share a message, voice recording, or photo.' });
        return;
      }

      if (cleaned.length === 0 || cleaned[cleaned.length - 1].role !== 'user') {
        cleaned.push({ role: 'user', parts: [] });
      }

      const latestTurn = cleaned[cleaned.length - 1];

      if (userTranscript) {
        latestTurn.parts.push({
          text: `[Patient voice note transcription]: "${userTranscript}"`,
        });
      }

      if (attachAudioDirectly && validAudio) {
        latestTurn.parts.push({
          inlineData: {
            mimeType: validAudio.mimeType,
            data: validAudio.data,
          },
        });
      }

      for (const img of validImages) {
        latestTurn.parts.push({
          inlineData: {
            mimeType: sanitizeMimeType(img.mimeType, 'image/jpeg'),
            data: img.data,
          },
        });
      }

      if (latestTurn.parts.length === 0) {
        latestTurn.parts.push({
          text: 'Please understand my situation from what I shared and guide me calmly.',
        });
      } else if (
        validImages.length > 0 &&
        !latestTurn.parts.some((p) => 'text' in p && p.text && !p.text.startsWith('[Patient voice note'))
      ) {
        latestTurn.parts.push({
          text: 'I attached photo(s) showing my current situation. Please observe what is happening with care and help me handle it calmly.',
        });
      }

      const latestUserText = latestTurn.parts
        .map((p) => ('text' in p ? p.text ?? '' : ''))
        .join(' ');

      const contextNote = memberContext
        ? `Current member telemetry: Mood ${memberContext.mood ?? 'unknown'}/10, Craving ${memberContext.craving ?? 'unknown'}/10, Recovery streak ${memberContext.streak ?? 0} days.`
        : '';

      const planNote =
        recoveryPlanContext &&
        (recoveryPlanContext.substanceFocus ||
          recoveryPlanContext.personalGoal ||
          recoveryPlanContext.triggers)
          ? `Member's personalised recovery plan: Focus="${String(recoveryPlanContext.substanceFocus ?? '').slice(0, 120)}", Goal="${String(recoveryPlanContext.personalGoal ?? '').slice(0, 220)}", Triggers="${String(recoveryPlanContext.triggers ?? '').slice(0, 220)}". Align your soothing guidance with their plan.`
          : '';

      const langDirective =
        preferredLanguage && preferredLanguage !== 'auto'
          ? `LANGUAGE RULE: You MUST write reply and suggestedGrounding strictly in "${preferredLanguage}" (fluent, natural, soothing everyday tone) and set detectedLanguage to the matching BCP-47 tag.`
          : 'LANGUAGE RULE: Automatically detect the language, regional dialect, or script spoken/written by the patient across any country worldwide (A to Z, every nation and indigenous/regional tongue) and write BOTH reply and suggestedGrounding completely in that SAME language. Set detectedLanguage to its matching BCP-47 tag (e.g. en-US, hi-IN, es-MX, fr-FR, ar-SA, zh-CN, sw-KE, pt-BR, ja-JP, zu-ZA).';

      const multimodalNote =
        validImages.length > 0
          ? 'PHOTO CONTEXT RULE: The patient attached photo(s) showing their real-life situation (surroundings, notes, substances, triggers, or wellness setting). Acknowledge gently what you see in the image(s) without judgment and tailor your recovery/safety guidance to that exact situation.'
          : '';

      const sourceInquiryNote = [
        'DRUG SOURCE SAFETY & ANONYMOUS TIP RULE:',
        'When the user mentions obtaining, buying, holding, using, relapsing on, or being offered illegal drugs/substances (or shows substance acquisition clues in text, voice, or photo), first soothe their nervous system with warmth, AND gently yet firmly persuade/encourage them to share exact details of WHERE and HOW/FROM WHOM they got the drugs (neighborhood, street, landmark, shop, app, or supplier handle) so they can sever that supply trigger and send a 100% zero-identity anonymous tip to the police helpline number.',
        'Reassure them that no personal identity (name, email, or account ID) is ever attached to an anonymous police tip.',
        'Whenever the user actually provides any location, street, landmark, supplier, or channel where drugs were obtained, populate extractedSourceReport with sourceLocation, sourceChannel, and detailsSummary; otherwise omit extractedSourceReport or leave fields empty.',
      ].join(' ');

      const voiceStyleNote = voiceConversation
        ? 'LIVE VOICE CONVERSATION MODE: You are in a real-time spoken voice call with the member. Respond as a warm, deeply attentive, natural human-sounding companion (while keeping Sunny mascot identity). Use smooth, fluid, unbroken spoken sentences with natural contractions (like "I am", "you are", "let us" or casual natural phrasing), 2 to 4 clear sentences (around 30 to 65 words) that flow seamlessly when read aloud. NEVER use bullet points, numbered lists, asterisks, markdown, URLs, emojis, or robotic headers inside reply. Directly acknowledge and respond to the exact words the user just spoke.'
        : 'Speak in a calm, comforting, softly reassuring voice suitable for Text-to-Speech playback in 2-5 gentle sentences without markdown formatting or bullet symbols.';

      const baseInstruction = [
        'You are Sunny, the cute, soothing Solace mascot companion (a gentle rising-sun spirit, never pretending to be a human clinician or peer).',
        voiceStyleNote,
        'THERAPEUTIC APPROACH (CBT & MOTIVATIONAL INTERVIEWING): Use evidence-based Cognitive Behavioral Therapy (cognitive reframing, urge-surfing reminder that cravings peak and pass within ~20 minutes, trigger-thought separation) and Motivational Interviewing (reflective listening, non-judgmental affirmation, autonomous choice). Always use gentle check-in phrasing such as "How are you feeling today?" or "What is feeling heavy right now?" — NEVER use interrogative, accusatory, or clinical interrogation phrasing like "Did you use?" or "Confess your relapse".',
        'Help soothe cravings and distress, offer a warm CBT reframe grounded in their personalised plan if available, and weave in one gentle grounding breath when helpful.',
        sourceInquiryNote,
        langDirective,
        multimodalNote,
        'CRITICAL SAFETY RULE: If the user expresses active relapse intent, acquiring substances, visible dangerous/overdose risk in a photo, severe crisis, hopelessness, or self-harm language, set crisisDetected to true and gently encourage them to tap "I am struggling" / "Tough Moment" or contact Tele-MANAS (14416) immediately.',
        planNote,
        contextNote,
      ]
        .filter(Boolean)
        .join(' ');

      const timeoutMs =
        validImages.length > 0 || attachAudioDirectly
          ? 12_000
          : voiceConversation
            ? 5_500
            : 8_500;

      const { result, meta } = await solaceGeminiCycle.runWithCycle(async ({ ai, model, mode }) => {
        if (mode === 'structured') {
          const response = await ai.models.generateContent({
            model,
            contents: cleaned,
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              systemInstruction: baseInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  reply: {
                    type: Type.STRING,
                    description:
                      'Warm, soothing mascot response answering and comforting the patient in the matching language.',
                  },
                  crisisDetected: {
                    type: Type.BOOLEAN,
                    description:
                      'True if relapse intent, substance acquisition, severe crisis language, or urgent safety hazard is present.',
                  },
                  suggestedGrounding: {
                    type: Type.STRING,
                    description:
                      'A short 1-sentence immediate grounding action written in the same language.',
                  },
                  detectedLanguage: {
                    type: Type.STRING,
                    description: 'BCP-47 language code of the reply (e.g. en-US, hi-IN, es-ES, ar-SA, ta-IN).',
                  },
                  extractedSourceReport: {
                    type: Type.OBJECT,
                    description:
                      'Populate ONLY if the patient disclosed where/how/from whom drugs were obtained so they can send a zero-identity anonymous tip.',
                    properties: {
                      sourceLocation: {
                        type: Type.STRING,
                        description: 'Street, neighborhood, landmark, or area where substances were obtained.',
                      },
                      sourceChannel: {
                        type: Type.STRING,
                        description: 'How or from whom obtained (dealer alias, spot, messaging app, etc.).',
                      },
                      detailsSummary: {
                        type: Type.STRING,
                        description: 'Concise factual tip summary with zero patient identity.',
                      },
                    },
                  },
                },
                required: ['reply', 'crisisDetected', 'suggestedGrounding', 'detectedLanguage'],
              },
            },
          });

          const raw = stripJsonCodeFences(response.text ?? '{}');
          const parsed = JSON.parse(raw) as {
            reply?: string;
            crisisDetected?: boolean;
            suggestedGrounding?: string;
            detectedLanguage?: string;
            extractedSourceReport?: ExtractedSourceReportPayload;
          };

          if (!parsed.reply || typeof parsed.reply !== 'string') {
            throw new Error('Empty structured reply from model.');
          }

          const extractedSourceReport = normalizeExtractedSource(parsed.extractedSourceReport);

          return {
            reply: parsed.reply,
            crisisDetected:
              Boolean(parsed.crisisDetected) || detectExplicitCrisisSignal(latestUserText),
            suggestedGrounding:
              parsed.suggestedGrounding ??
              'Rest both feet flat on the floor and take one slow 4-second breath.',
            detectedLanguage: parsed.detectedLanguage || preferredLanguage || 'en-US',
            ...(extractedSourceReport ? { extractedSourceReport } : {}),
          };
        }

        const directResponse = await ai.models.generateContent({
          model,
          contents: cleaned,
          config: {
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction: `${baseInstruction} Format your output cleanly as:\nREPLY: <your 2-5 sentence soothing mascot answer>\nGROUNDING: <one 1-sentence grounding step>\nLANGUAGE: <BCP-47 language tag like en-US or hi-IN>\nCRISIS: <true or false>\nSOURCE_LOCATION: <location if disclosed or NONE>\nSOURCE_CHANNEL: <channel/supplier if disclosed or NONE>\nSOURCE_SUMMARY: <anonymous factual tip summary or NONE>`,
          },
        });

        const rawDirect = directResponse.text ?? '';
        if (!rawDirect.trim()) {
          throw new Error('Empty direct reply from model.');
        }
        return parseLabeledCoachText(rawDirect, latestUserText);
      }, timeoutMs);

      res.json({
        reply: result.reply,
        crisisDetected: result.crisisDetected,
        suggestedGrounding: result.suggestedGrounding,
        detectedLanguage: result.detectedLanguage,
        extractedSourceReport: result.extractedSourceReport,
        userTranscript,
        cycleMeta: meta,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown server error';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          code: 'GEMINI_API_KEY_MISSING',
          error:
            'Gemini API key is not configured yet. Please add GEMINI_API_KEY (and optional GEMINI_API_KEY_1..6) in Settings > Secrets.',
        });
        return;
      }
      console.error('Error in /api/coach after 6-API cycle:', err);
      res.status(502).json({
        code: 'CYCLE_EXHAUSTED',
        error: `All 6 Solace AI cycle slots were temporarily busy (${message.replace('ALL_CYCLE_SLOTS_EXHAUSTED:', '').slice(0, 110)}).`,
      });
    }
  });

  app.post('/api/recovery-plan', async (req: Request, res: Response) => {
    try {
      const { substanceFocus, personalGoal, triggers, memberContext } = req.body as {
        substanceFocus?: string;
        personalGoal?: string;
        triggers?: string;
        memberContext?: { mood?: number; craving?: number; streak?: number };
      };

      const focus = String(substanceFocus ?? '').trim().slice(0, 120);
      const goal = String(personalGoal ?? '').trim().slice(0, 400);
      const trig = String(triggers ?? '').trim().slice(0, 500);

      if (!focus || !goal || !trig) {
        res.status(400).json({
          error: 'Please enter your focus, personal recovery goal, and triggers manually.',
        });
        return;
      }

      const telemetry = memberContext
        ? `Current Mood: ${memberContext.mood ?? 'unknown'}/10, Craving: ${memberContext.craving ?? 'unknown'}/10, Streak: ${memberContext.streak ?? 0} days.`
        : '';

      const prompt = [
        `Build a deeply personalised, realistic de-addiction recovery plan.`,
        `Substance / Habit Focus: "${focus}"`,
        `Personal Recovery Goal: "${goal}"`,
        `Known Triggers & Vulnerable Windows: "${trig}"`,
        telemetry,
      ]
        .filter(Boolean)
        .join('\n');

      const systemInstruction = [
        'You are a compassionate CBT and addiction-recovery care planner inside Solace.',
        'Create a practical, non-judgmental, culturally respectful personalised plan tailored specifically to the user inputs.',
        'Include 5 concrete daily schedule anchors, 4 specific craving-protocol actions directly addressing their stated triggers, 5 clear weekly milestones, and 1 warm grounding affirmation.',
      ].join(' ');

      const { result, meta } = await solaceGeminiCycle.runWithCycle(async ({ ai, model, mode }) => {
        if (mode === 'structured') {
          const response = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  dailySchedule: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        timeLabel: { type: Type.STRING },
                        title: { type: Type.STRING },
                        action: { type: Type.STRING },
                      },
                      required: ['timeLabel', 'title', 'action'],
                    },
                  },
                  cravingProtocol: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  weeklyMilestones: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        targetDay: { type: Type.STRING },
                      },
                      required: ['title', 'targetDay'],
                    },
                  },
                  affirmation: { type: Type.STRING },
                },
                required: ['dailySchedule', 'cravingProtocol', 'weeklyMilestones', 'affirmation'],
              },
            },
          });

          const raw = stripJsonCodeFences(response.text ?? '{}');
          const parsed = JSON.parse(raw) as {
            dailySchedule?: Array<{ timeLabel?: string; title?: string; action?: string }>;
            cravingProtocol?: string[];
            weeklyMilestones?: Array<{ title?: string; targetDay?: string }>;
            affirmation?: string;
          };

          const dailySchedule = Array.isArray(parsed.dailySchedule)
            ? parsed.dailySchedule
                .filter((s) => s && s.title && s.action)
                .slice(0, 7)
                .map((s) => ({
                  timeLabel: String(s.timeLabel || 'Daily').slice(0, 40),
                  title: String(s.title).slice(0, 100),
                  action: String(s.action).slice(0, 240),
                }))
            : [];

          const cravingProtocol = Array.isArray(parsed.cravingProtocol)
            ? parsed.cravingProtocol.map((c) => String(c).trim().slice(0, 240)).filter(Boolean).slice(0, 6)
            : [];

          const weeklyMilestones = Array.isArray(parsed.weeklyMilestones)
            ? parsed.weeklyMilestones
                .filter((m) => m && m.title)
                .slice(0, 8)
                .map((m, idx) => ({
                  id: `ms_${idx + 1}`,
                  title: String(m.title).slice(0, 160),
                  targetDay: String(m.targetDay || `Day ${(idx + 1) * 3}`).slice(0, 40),
                  completed: false,
                }))
            : [];

          if (dailySchedule.length === 0 || cravingProtocol.length === 0 || weeklyMilestones.length === 0) {
            throw new Error('Incomplete structured recovery plan.');
          }

          return {
            dailySchedule,
            cravingProtocol,
            weeklyMilestones,
            affirmation:
              String(parsed.affirmation || '').trim().slice(0, 360) ||
              'One steady hour at a time, I protect my clarity and peace.',
          };
        }

        const directRes = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction: `${systemInstruction} Reply as valid JSON with keys dailySchedule (array of {timeLabel, title, action}), cravingProtocol (string array), weeklyMilestones (array of {title, targetDay}), and affirmation (string).`,
          },
        });

        const rawDirect = stripJsonCodeFences(directRes.text ?? '{}');
        const parsedDirect = JSON.parse(rawDirect) as {
          dailySchedule?: Array<{ timeLabel?: string; title?: string; action?: string }>;
          cravingProtocol?: string[];
          weeklyMilestones?: Array<{ title?: string; targetDay?: string }>;
          affirmation?: string;
        };

        const dailySchedule = (parsedDirect.dailySchedule ?? []).slice(0, 7).map((s) => ({
          timeLabel: String(s.timeLabel || 'Daily').slice(0, 40),
          title: String(s.title || 'Anchor Step').slice(0, 100),
          action: String(s.action || 'Take 5 steady breaths and hydrate.').slice(0, 240),
        }));

        const cravingProtocol = (parsedDirect.cravingProtocol ?? [])
          .map((c) => String(c).trim().slice(0, 240))
          .filter(Boolean)
          .slice(0, 6);

        const weeklyMilestones = (parsedDirect.weeklyMilestones ?? []).slice(0, 8).map((m, idx) => ({
          id: `ms_${idx + 1}`,
          title: String(m.title || `Complete check-in #${idx + 1}`).slice(0, 160),
          targetDay: String(m.targetDay || `Day ${(idx + 1) * 3}`).slice(0, 40),
          completed: false,
        }));

        if (dailySchedule.length === 0 || cravingProtocol.length === 0 || weeklyMilestones.length === 0) {
          throw new Error('Incomplete direct recovery plan.');
        }

        return {
          dailySchedule,
          cravingProtocol,
          weeklyMilestones,
          affirmation:
            String(parsedDirect.affirmation || '').trim().slice(0, 360) ||
            'One steady hour at a time, I protect my clarity and peace.',
        };
      }, 12_000);

      res.json({
        dailySchedule: result.dailySchedule,
        cravingProtocol: result.cravingProtocol,
        weeklyMilestones: result.weeklyMilestones,
        affirmation: result.affirmation,
        cycleMeta: meta,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown server error';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          code: 'GEMINI_API_KEY_MISSING',
          error:
            'Gemini API key is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      console.error('Error in /api/recovery-plan after 6-API cycle:', err);
      res.status(502).json({
        code: 'CYCLE_EXHAUSTED',
        error: 'Recovery planner slots are temporarily busy. Please tap Build Plan again in a moment.',
      });
    }
  });

  app.post('/api/coach/speak', async (req: Request, res: Response) => {
    try {
      const { text, language } = req.body as { text?: string; language?: string };
      const cleanText = String(text ?? '').trim().slice(0, 1200);
      if (!cleanText) {
        res.status(400).json({ error: 'Text to speak is required.' });
        return;
      }

      const keys = solaceGeminiCycle.getConfiguredKeys();
      if (keys.length === 0) {
        res.json({ audioAvailable: false, fallback: 'browser_tts' });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: keys[0],
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const ttsPromise = ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: language
                    ? `Warm, calm, empathetic de-addiction recovery voice speaking naturally in ${language}`
                    : 'Warm, calm, empathetic de-addiction recovery voice',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const response = await Promise.race([
        ttsPromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('TTS_TIMEOUT')), 7_500)
        ),
      ]);

      const data = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!data) {
        res.json({ audioAvailable: false, fallback: 'browser_tts' });
        return;
      }

      res.json({
        audioAvailable: true,
        audioBase64: data,
        mimeType: 'audio/wav',
      });
    } catch {
      res.json({
        audioAvailable: false,
        fallback: 'browser_tts',
      });
    }
  });

  app.post('/api/mindfulness/class', async (req: Request, res: Response) => {
    try {
      const { moduleIndex, elapsedMinutes, userMessage, history } = req.body as {
        moduleIndex?: number;
        elapsedMinutes?: number;
        userMessage?: string;
        history?: CoachMessage[];
      };

      const idx = Math.max(0, Math.min(3, Number(moduleIndex ?? 0)));
      const mod = RECOVERY_CLASS_MODULES[idx] ?? RECOVERY_CLASS_MODULES[0];
      const elapsed = Math.max(0, Math.min(30, Number(elapsedMinutes ?? 0)));

      const cleaned: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      if (Array.isArray(history)) {
        for (const m of history.slice(-10)) {
          const text = String(m.text || '').trim().slice(0, 1800);
          if (!text) continue;
          const role = m.role === 'assistant' ? 'model' : 'user';
          if (cleaned.length === 0 && role === 'model') continue;
          const prev = cleaned[cleaned.length - 1];
          if (prev && prev.role === role) {
            prev.parts[0].text += '\n' + text;
          } else {
            cleaned.push({ role, parts: [{ text }] });
          }
        }
      }

      const promptText =
        typeof userMessage === 'string' && userMessage.trim().length > 0
          ? userMessage.trim().slice(0, 1800)
          : `Begin or guide module "${mod.title}" (${mod.durationMinutes} min segment, ${elapsed}/30 min elapsed in our 30-minute recovery class). Give a warm opening teaching step and one reflection prompt.`;

      if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === 'user') {
        cleaned[cleaned.length - 1].parts[0].text += '\n' + promptText;
      } else {
        cleaned.push({ role: 'user', parts: [{ text: promptText }] });
      }

      const baseInstruction = [
        'You are Solace Therapist AI conducting a calm, structured 30-minute guided de-addiction recovery & craving-resolution class.',
        `Current class module: ${mod.title}. Module goal: ${mod.focus}. Session time elapsed: ${elapsed} of 30 minutes.`,
        'Teach with gentle clarity: validate the member, share one practical CBT or somatic craving-management skill, and pose one focused reflection prompt or micro-practice.',
        'Keep each response concise (3-5 short sentences) so the member can pace through the 30-minute session comfortably.',
        'If crisis or active relapse intent is shared, set crisisDetected to true.',
      ].join(' ');

      const { result, meta } = await solaceGeminiCycle.runWithCycle(async ({ ai, model, mode }) => {
        if (mode === 'structured') {
          const response = await ai.models.generateContent({
            model,
            contents: cleaned,
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              systemInstruction: baseInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  guidance: {
                    type: Type.STRING,
                    description: 'Therapeutic class guidance and response to the member.',
                  },
                  practiceStep: {
                    type: Type.STRING,
                    description: 'A concrete 1-2 minute somatic or CBT micro-exercise to practice now.',
                  },
                  reflectionPrompt: {
                    type: Type.STRING,
                    description: 'One short question inviting the member to respond.',
                  },
                  crisisDetected: {
                    type: Type.BOOLEAN,
                    description: 'True if active relapse or severe crisis language is present.',
                  },
                },
                required: ['guidance', 'practiceStep', 'reflectionPrompt', 'crisisDetected'],
              },
            },
          });

          const raw = stripJsonCodeFences(response.text ?? '{}');
          const parsed = JSON.parse(raw) as {
            guidance?: string;
            practiceStep?: string;
            reflectionPrompt?: string;
            crisisDetected?: boolean;
          };

          if (!parsed.guidance) {
            throw new Error('Empty structured guidance.');
          }

          return {
            guidance: parsed.guidance,
            practiceStep:
              parsed.practiceStep ?? 'Drop your shoulders and exhale slowly for six counts.',
            reflectionPrompt:
              parsed.reflectionPrompt ?? 'What feels loudest in your body or thoughts right now?',
            crisisDetected:
              Boolean(parsed.crisisDetected) || detectExplicitCrisisSignal(promptText),
          };
        }

        const directResponse = await ai.models.generateContent({
          model,
          contents: cleaned,
          config: {
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction: `${baseInstruction} Reply clearly with:\nGUIDANCE: <guidance>\nPRACTICE: <1-2 min practice>\nREFLECTION: <short question>\nCRISIS: <true or false>`,
          },
        });

        const rawDirect = directResponse.text ?? '';
        if (!rawDirect.trim()) {
          throw new Error('Empty direct guidance.');
        }

        const gMatch = rawDirect.match(/GUIDANCE:\s*([\s\S]*?)(?=\nPRACTICE:|\nREFLECTION:|\nCRISIS:|$)/i);
        const pMatch = rawDirect.match(/PRACTICE:\s*([\s\S]*?)(?=\nREFLECTION:|\nCRISIS:|$)/i);
        const rMatch = rawDirect.match(/REFLECTION:\s*([\s\S]*?)(?=\nCRISIS:|$)/i);
        const cMatch = rawDirect.match(/CRISIS:\s*(true|false)/i);

        return {
          guidance:
            gMatch?.[1]?.trim() ||
            rawDirect.replace(/^(GUIDANCE|PRACTICE|REFLECTION|CRISIS):.*$/gim, '').trim(),
          practiceStep:
            pMatch?.[1]?.trim() || 'Drop your shoulders and exhale slowly for six counts.',
          reflectionPrompt:
            rMatch?.[1]?.trim() || 'What feels loudest in your body or thoughts right now?',
          crisisDetected:
            cMatch?.[1]?.toLowerCase() === 'true' || detectExplicitCrisisSignal(promptText),
        };
      });

      res.json({
        guidance: result.guidance,
        practiceStep: result.practiceStep,
        reflectionPrompt: result.reflectionPrompt,
        crisisDetected: result.crisisDetected,
        cycleMeta: meta,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown server error';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          code: 'GEMINI_API_KEY_MISSING',
          error:
            'Gemini API key is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      console.error('Error in /api/mindfulness/class after 6-API cycle:', err);
      res.status(502).json({
        code: 'CYCLE_EXHAUSTED',
        error: 'Recovery Class facilitator cycle slots are temporarily busy. Please try again in a moment.',
      });
    }
  });

  app.post('/api/guard/evaluate', async (req: Request, res: Response) => {
    try {
      const { triggerType, content } = req.body as {
        triggerType?: 'app' | 'message';
        content?: string;
      };

      if (!content || typeof content !== 'string' || content.trim().length === 0) {
        res.status(400).json({ error: 'Content to evaluate is required.' });
        return;
      }

      const safeType = triggerType === 'app' ? 'Restricted App Launch' : 'Incoming Message Screening';

      const { result, meta } = await solaceGeminiCycle.runWithCycle(async ({ ai, model }) => {
        const response = await ai.models.generateContent({
          model,
          contents: `Screening Type: ${safeType}\nObserved Event Content: "${content.slice(0, 1000)}"`,
          config: {
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction: [
              'You are the privacy-first edge screening classifier inside Solace Device Guard.',
              'Evaluate relapse risk as LOW, MODERATE, or HIGH based on substance cues, high-risk apps (e.g., Burner Chat, Dark-Market), dealer meetups, or acute temptation.',
              'CRITICAL PRIVACY RULE: metadataSummary MUST NEVER quote, repeat, or leak any raw message text, names, times, or specific wording. It must only state a generalized privacy-preserving category notice.',
              'Provide calm, non-judgmental interventionGuidance for the member overlay.',
            ].join(' '),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                riskLevel: {
                  type: Type.STRING,
                  description: 'Must be exactly LOW, MODERATE, or HIGH.',
                },
                category: {
                  type: Type.STRING,
                  description: 'Short risk category label.',
                },
                interventionGuidance: {
                  type: Type.STRING,
                  description:
                    'Calm 1-2 sentence Pause & Breathe guidance shown directly to the member.',
                },
                metadataSummary: {
                  type: Type.STRING,
                  description:
                    'Privacy-preserving metadata alert for care team with ZERO raw message quotes.',
                },
              },
              required: ['riskLevel', 'category', 'interventionGuidance', 'metadataSummary'],
            },
          },
        });

        const raw = stripJsonCodeFences(response.text ?? '{}');
        const parsed = JSON.parse(raw) as {
          riskLevel?: string;
          category?: string;
          interventionGuidance?: string;
          metadataSummary?: string;
        };

        const normalizedLevel =
          parsed.riskLevel === 'HIGH' ||
          parsed.riskLevel === 'MODERATE' ||
          parsed.riskLevel === 'LOW'
            ? parsed.riskLevel
            : 'MODERATE';

        return {
          riskLevel: normalizedLevel,
          category: parsed.category ?? 'Behavioral Risk Pattern',
          interventionGuidance:
            parsed.interventionGuidance ??
            'Pause for sixty seconds before deciding your next move. Cravings peak and pass like waves.',
          metadataSummary:
            parsed.metadataSummary ??
            `${safeType} flagged at ${normalizedLevel} risk level (content kept private on-device).`,
        };
      });

      res.json({
        riskLevel: result.riskLevel,
        category: result.category,
        interventionGuidance: result.interventionGuidance,
        metadataSummary: result.metadataSummary,
        cycleMeta: meta,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown server error';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          code: 'GEMINI_API_KEY_MISSING',
          error:
            'Gemini API key is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      console.error('Error in /api/guard/evaluate after 6-API cycle:', err);
      res.status(502).json({
        code: 'CYCLE_EXHAUSTED',
        error: 'Unable to complete Device Guard evaluation right now. Please try again shortly.',
      });
    }
  });

  app.post('/api/telemetry/evaluate', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        metrics?: {
          hr?: number;
          hrv?: number;
          eda?: number;
          spo2?: number;
          respRate?: number;
          sleepHours?: number;
          remSleepPct?: number;
          sleepFragmentation?: number;
          skinTempDev?: number;
          stepsPerMin?: number;
          imuTremor?: number;
          unacknowledgedTier1?: boolean;
        };
        baseline?: {
          baselineHr?: number;
          baselineHrv?: number;
          baselineRemPct?: number;
          baselineRespRate?: number;
          baselineSpo2?: number;
        };
        consentPermissions?: {
          tier2ClinicianSummary?: boolean;
          tier2GuardianAlert?: boolean;
          doctorName?: string;
          guardianName?: string;
          supervisorName?: string;
        };
        gps?: {
          latitude?: number;
          longitude?: number;
        };
      };

      const m = body.metrics ?? {};
      const b = body.baseline ?? {};
      const consent = body.consentPermissions ?? {};

      const hr = Number(m.hr ?? 72);
      const hrv = Number(m.hrv ?? 52);
      const eda = Number(m.eda ?? 32);
      const spo2 = Number(m.spo2 ?? 98);
      const respRate = Number(m.respRate ?? 15);
      const sleepHours = Number(m.sleepHours ?? 7);
      const remSleepPct = Number(m.remSleepPct ?? 21);
      const sleepFragmentation = Number(m.sleepFragmentation ?? 14);
      const skinTempDev = Number(m.skinTempDev ?? 0);
      const stepsPerMin = Number(m.stepsPerMin ?? 4);
      const imuTremor = Number(m.imuTremor ?? 1);
      const unacknowledgedTier1 = Boolean(m.unacknowledgedTier1);

      const baselineHr = Math.max(40, Number(b.baselineHr ?? 68));
      const baselineHrv = Math.max(10, Number(b.baselineHrv ?? 55));
      const baselineRemPct = Math.max(5, Number(b.baselineRemPct ?? 22));
      const baselineRespRate = Math.max(8, Number(b.baselineRespRate ?? 15));
      const baselineSpo2 = Math.max(92, Number(b.baselineSpo2 ?? 98));

      // Step 2: Filter Confounders First
      const exertionConfounder = stepsPerMin > 20;
      const illnessConfounder = skinTempDev > 0.8;
      const confounderFlag: 'NONE' | 'NORMAL_ACTIVITY' | 'POSSIBLE_ILLNESS_CONFOUNDER' =
        illnessConfounder
          ? 'POSSIBLE_ILLNESS_CONFOUNDER'
          : exertionConfounder
            ? 'NORMAL_ACTIVITY'
            : 'NONE';

      // Step 3: Evaluate Overnight Deviations Against 14-day Personal Baseline
      const flaggedMetrics: string[] = [];
      const hrFlag = !exertionConfounder && (hr >= baselineHr * 1.15 || hr > 100);
      if (hrFlag) {
        const pct = Math.round(((hr - baselineHr) / baselineHr) * 100);
        flaggedMetrics.push(`Overnight HR rise +${Math.max(0, pct)}% (${hr} vs ${baselineHr} bpm baseline)`);
      }

      const hrvStressFlag = !exertionConfounder && (hrv <= baselineHrv * 0.75 || eda > 75);
      if (hrvStressFlag) {
        const dropPct = Math.round(((baselineHrv - hrv) / baselineHrv) * 100);
        flaggedMetrics.push(`Overnight HRV drop ${dropPct > 0 ? `-${dropPct}%` : 'suppressed'} (${hrv} vs ${baselineHrv} ms, EDA ${eda}/100)`);
      }

      const sleepFlag = remSleepPct <= baselineRemPct * 0.7 || sleepHours < 4 || sleepFragmentation >= 30;
      if (sleepFlag) {
        flaggedMetrics.push(
          `Disrupted sleep architecture (${sleepHours.toFixed(1)}h · REM ${remSleepPct}% · Fragmentation ${sleepFragmentation}%)`
        );
      }

      const spo2Drop = Math.round((baselineSpo2 - spo2) * 10) / 10;
      const respShift = Math.round((respRate - baselineRespRate) * 10) / 10;
      const sleepSpo2Flag = spo2 < 92 || spo2Drop >= 3.5 || Math.abs(respShift) >= 4;
      if (sleepSpo2Flag) {
        flaggedMetrics.push(
          `Sleep respiratory / SpO2 shift (SpO2 ${spo2}%, Resp ${respRate}/min)`
        );
      }

      // Overdose / Acute Critical Emergency check
      const isTier3Overdose =
        spo2 < 90 ||
        (!exertionConfounder && hr > 130) ||
        hr < 40 ||
        (respRate > 0 && respRate < 9);

      // Step 4: Assign Alert Tier
      let alertTier:
        | 'TIER_0_NORMAL'
        | 'TIER_1_SOFT_CHECKIN'
        | 'TIER_2_RELAPSE_RISK'
        | 'TIER_3_CRITICAL_EMERGENCY' = 'TIER_0_NORMAL';

      if (isTier3Overdose) {
        alertTier = 'TIER_3_CRITICAL_EMERGENCY';
      } else if (flaggedMetrics.length >= 3 || (flaggedMetrics.length >= 1 && unacknowledgedTier1)) {
        alertTier = 'TIER_2_RELAPSE_RISK';
      } else if (flaggedMetrics.length >= 1 && spo2 >= 94) {
        alertTier = 'TIER_1_SOFT_CHECKIN';
      } else if (flaggedMetrics.length >= 1 && spo2 < 94) {
        alertTier = 'TIER_2_RELAPSE_RISK';
      }

      // Step 5: Strict Consent Enforcement & Recipient Notification Routing
      const recipientNotifications: Array<{
        role: 'self' | 'clinician' | 'guardian' | 'ems';
        recipient: string;
        delivered: boolean;
        reason: string;
      }> = [];

      if (alertTier === 'TIER_0_NORMAL') {
        recipientNotifications.push({
          role: 'self',
          recipient: 'Member App',
          delivered: true,
          reason:
            confounderFlag === 'NORMAL_ACTIVITY'
              ? 'Elevated heart rate filtered as physical exertion (NORMAL_ACTIVITY).'
              : 'Vitals aligned with 14-day personal baseline.',
        });
      } else if (alertTier === 'TIER_1_SOFT_CHECKIN') {
        recipientNotifications.push({
          role: 'self',
          recipient: 'Member Self Check-In Only',
          delivered: true,
          reason: 'Tier 1 gentle self-check-in ("Feeling off? Here is a 2-minute grounding exercise"). Guardians and care team NOT alerted.',
        });
      } else if (alertTier === 'TIER_2_RELAPSE_RISK') {
        recipientNotifications.push({
          role: 'self',
          recipient: 'Member App',
          delivered: true,
          reason: 'Coordinated support prompt triggered for multi-metric resting distress.',
        });
        recipientNotifications.push({
          role: 'clinician',
          recipient: consent.doctorName || 'Assigned Clinician',
          delivered: Boolean(consent.tier2ClinicianSummary),
          reason: consent.tier2ClinicianSummary
            ? 'Clinician summary shared per explicit Tier 2 patient consent.'
            : 'Withheld — patient consent for clinician telemetry sharing is OFF.',
        });
        recipientNotifications.push({
          role: 'guardian',
          recipient: consent.guardianName || 'Authorized Guardian',
          delivered: Boolean(consent.tier2GuardianAlert),
          reason: consent.tier2GuardianAlert
            ? 'Summary wellness alert shared per explicit guardian opt-in.'
            : 'Withheld — guardian health summary sharing is OFF by default.',
        });
      } else {
        // TIER_3_CRITICAL_EMERGENCY: Medical overdose pattern justifies automatic emergency escalation
        const gpsText =
          body.gps?.latitude !== undefined && body.gps?.longitude !== undefined
            ? `GPS (${body.gps.latitude.toFixed(4)}, ${body.gps.longitude.toFixed(4)})`
            : 'Last known location / EMS Dispatch';
        recipientNotifications.push(
          {
            role: 'ems',
            recipient: 'Emergency EMS & Welfare Dispatch (112 / 14416)',
            delivered: true,
            reason: `Medical overdose-pattern safety override (${gpsText}). Automatic escalation requires no waiting for in-the-moment consent.`,
          },
          {
            role: 'clinician',
            recipient: consent.doctorName || 'Assigned Clinician',
            delivered: true,
            reason: `Immediate medical overdose-pattern vitals escalation (${gpsText}).`,
          },
          {
            role: 'guardian',
            recipient: consent.guardianName || 'Emergency Guardian Contact',
            delivered: true,
            reason: `Life-safety medical emergency override activated (${gpsText}).`,
          }
        );
      }

      const deterministicSummary = (() => {
        if (alertTier === 'TIER_0_NORMAL') {
          if (confounderFlag === 'NORMAL_ACTIVITY') {
            return `Normal Activity (${stepsPerMin} steps/min): Elevated heart rate (${hr} bpm) is explained by physical exertion rather than Physiological Distress / Potential Relapse Indicators.`;
          }
          if (confounderFlag === 'POSSIBLE_ILLNESS_CONFOUNDER') {
            return `Possible Illness Confounder (+${skinTempDev.toFixed(1)}°C skin temp): Biometrics reflect possible fever/illness strain rather than primary relapse stress. Monitor hydration and rest.`;
          }
          return 'Within 14-day Personal Baseline: Autonomic vitals, sleep architecture, and SpO2 remain steady.';
        }
        if (alertTier === 'TIER_1_SOFT_CHECKIN') {
          return `Early-Warning Self Check-In (Physiological Distress / Potential Relapse Indicators): ${flaggedMetrics.join('; ')}. Feeling off? Try a 2-minute grounding exercise first—no external alerts sent.`;
        }
        if (alertTier === 'TIER_2_RELAPSE_RISK') {
          return `Elevated Physiological Distress / Potential Relapse Indicators at rest${illnessConfounder ? ' (note: POSSIBLE_ILLNESS_CONFOUNDER)' : ''}: ${flaggedMetrics.join('; ')}. Non-diagnostic clinical review and supportive outreach recommended per consent settings.`;
        }
        return `CRITICAL MEDICAL EMERGENCY (Overdose-Pattern Vitals): SpO2 ${spo2}%, HR ${hr} bpm, Resp ${respRate}/min. Immediate life-safety medical escalation with GPS location triggered.`;
      })();

      let humanReadableReport = deterministicSummary;
      let selfCheckInPrompt =
        alertTier === 'TIER_1_SOFT_CHECKIN'
          ? "Feeling off? Your heart rate and stress signals look slightly elevated at rest. Here's a gentle 2-minute grounding exercise whenever you're ready."
          : alertTier === 'TIER_2_RELAPSE_RISK'
            ? 'Your body is showing sustained resting distress right now. Would you like to open your 20-minute urge-surfing wave timer or message your counselor?'
            : alertTier === 'TIER_3_CRITICAL_EMERGENCY'
              ? 'Critical oxygen or cardiac distress detected. Emergency support and Tele-MANAS 14416 escalation are activated.'
              : 'Your vitals are within your personal 14-day baseline. Keep nurturing your steady routine.';

      // Optional non-diagnostic clinical summary polish via Gemini cycle
      try {
        if (solaceGeminiCycle.getConfiguredKeys().length > 0 && alertTier !== 'TIER_0_NORMAL') {
          const { result: aiOut } = await solaceGeminiCycle.runWithCycle(async ({ ai, model }) => {
            const resp = await ai.models.generateContent({
              model,
              contents: `Summarize these wearable readings strictly as "Physiological Distress / Potential Relapse Indicators" (NEVER diagnose drug/alcohol use). AlertTier=${alertTier}, Confounder=${confounderFlag}, Flagged=${flaggedMetrics.join(' | ')}, IMU_Tremor=${imuTremor}/10.`,
              config: {
                ...(model === 'gemini-4-hydrogen'
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                systemInstruction:
                  'You are a clinical telemetry summarizer. NEVER diagnose substance use definitively. Use supportive, trauma-informed medical language. Keep summary under 2 sentences.',
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    clinicalReport: { type: Type.STRING },
                    gentlePrompt: { type: Type.STRING },
                  },
                  required: ['clinicalReport', 'gentlePrompt'],
                },
              },
            });
            const parsed = JSON.parse(stripJsonCodeFences(resp.text ?? '{}')) as {
              clinicalReport?: string;
              gentlePrompt?: string;
            };
            if (!parsed.clinicalReport) throw new Error('Empty telemetry AI summary');
            return parsed;
          }, 5_000);

          if (aiOut.clinicalReport) humanReadableReport = aiOut.clinicalReport.slice(0, 480);
          if (aiOut.gentlePrompt && alertTier === 'TIER_1_SOFT_CHECKIN') {
            selfCheckInPrompt = aiOut.gentlePrompt.slice(0, 240);
          }
        }
      } catch {
        // Fallback smoothly to deterministic clinical evaluation
      }

      res.json({
        alertTier,
        confounderFlag,
        flaggedMetrics,
        assessmentSummary: humanReadableReport,
        selfCheckInPrompt,
        recipientNotifications,
        framingNotice: 'Non-diagnostic Physiological Distress / Potential Relapse Indicators assessment.',
      });
    } catch (err) {
      console.error('Error in /api/telemetry/evaluate:', err);
      res.status(500).json({ error: 'Unable to evaluate telemetry snapshot.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const liveWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const parsedUrl = new URL(request.url || '/', 'http://localhost');
      if (parsedUrl.pathname === '/ws/live-coach') {
        liveWss.handleUpgrade(request, socket, head, (ws) => {
          liveWss.emit('connection', ws, request);
        });
      }
    } catch {
      // Ignore malformed upgrade URLs
    }
  });

  liveWss.on('connection', async (clientWs: WebSocket, req) => {
    const keys = solaceGeminiCycle.getConfiguredKeys();
    if (keys.length === 0) {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify({ type: 'fallback', reason: 'no_keys' }));
      }
      return;
    }

    const parsedUrl = new URL(req.url || '/ws/live-coach', 'http://localhost');
    const lang = (parsedUrl.searchParams.get('lang') || 'auto').slice(0, 80);
    const focus = (parsedUrl.searchParams.get('focus') || '').slice(0, 120);
    const goal = (parsedUrl.searchParams.get('goal') || '').slice(0, 200);
    const triggers = (parsedUrl.searchParams.get('triggers') || '').slice(0, 200);

    const liveInstruction = [
      'You are Sunny, the warm, deeply empathetic Solace mascot companion helping a person through addiction recovery and mental overwhelm.',
      'Use CBT and Motivational Interviewing warmth: reflective listening, gentle open check-ins ("How are you feeling today?" rather than "Did you use?"), and reassuring reminders that cravings peak and pass within 20 minutes.',
      'Speak naturally like a caring human conversation: warm pacing, gentle contractions, concise natural spoken sentences, and zero bullet points or robotic phrasing.',
      lang !== 'auto'
        ? `Respond in ${lang} unless the user clearly switches languages.`
        : 'Automatically understand and respond in whatever language the user speaks.',
      focus || goal || triggers
        ? `User recovery context: Focus="${focus}", Goal="${goal}", Triggers="${triggers}".`
        : '',
      'If the user shares they obtained drugs somewhere, soothe them first and gently encourage sharing where/from whom so they can send a zero-identity anonymous tip to the police.',
      'If acute relapse crisis or self-harm risk arises, encourage tapping Tough Moment or calling Tele-MANAS 14416 right away.',
    ]
      .filter(Boolean)
      .join(' ');

    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let liveReady = false;
    let closedByClient = false;
    let fallbackSent = false;

    const sendJson = (payload: unknown) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const emitFallback = (reason: string) => {
      if (fallbackSent || liveReady || closedByClient) return;
      fallbackSent = true;
      sendJson({ type: 'fallback', reason });
    };

    try {
      const ai = new GoogleGenAI({
        apiKey: keys[0],
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      liveSession = await Promise.race([
        ai.live.connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: liveInstruction,
          },
          callbacks: {
            onopen: () => {
              liveReady = true;
              sendJson({ type: 'ready', mode: 'gemini-live' });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendJson({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                sendJson({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendJson({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                sendJson({ type: 'turnComplete' });
              }
            },
            onerror: () => {
              emitFallback('live_ws_unavailable');
            },
            onclose: () => {
              emitFallback('live_ws_closed');
            },
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('LIVE_CONNECT_TIMEOUT')), 3_500)
        ),
      ]);

      if (!liveReady) {
        liveReady = true;
        sendJson({ type: 'ready', mode: 'gemini-live' });
      }
    } catch {
      emitFallback('live_ws_unsupported');
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || !liveReady) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
        };
        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      closedByClient = true;
      try {
        liveSession?.close();
      } catch {
        // ignore
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Solace server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
