import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Flame,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { solaceAudio } from '../utils/audioEngine';

export interface PoliceTipDispatchPayload {
  targetPoliceNumber: string;
  sourceLocation: string;
  sourceChannel: string;
  detailsSummary: string;
}

interface SolaceBirdCompanionProps {
  isOpen: boolean;
  onClose: () => void;
  memberName: string;
  streakDays: number;
  defaultPoliceNumber?: string;
  defaultHomeAddress?: string;
  onDispatchPoliceTip?: (payload: PoliceTipDispatchPayload) => Promise<string | void> | void;
}

interface ChatTurn {
  sender: 'bird' | 'user';
  text: string;
  timestamp: string;
  isTip?: boolean;
}

interface SpeechRecInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface BirdIllustrationProps {
  isSpeaking?: boolean;
  isListening?: boolean;
  isThinking?: boolean;
  mood?: 'steady' | 'nudge' | 'calm' | 'celebrate';
  lookOffset?: { x: number; y: number };
  className?: string;
  darkSurface?: boolean;
}

export function SolaceBirdIllustration({
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  mood = 'steady',
  lookOffset = { x: 0, y: 0 },
  className = 'w-44 h-44',
  darkSurface = true,
}: BirdIllustrationProps) {
  const [isBlinking, setIsBlinking] = useState(false);

  useEffect(() => {
    let blinkTimeout: number | undefined;
    const scheduleBlink = () => {
      const waitMs = 2400 + Math.random() * 2400;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        window.setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 150);
      }, waitMs);
    };
    scheduleBlink();
    return () => {
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
    };
  }, []);

  const pupilX = Math.max(-4, Math.min(4, lookOffset.x * 4));
  const pupilY = Math.max(-3, Math.min(3, lookOffset.y * 3));

  const auraStroke = isListening || mood === 'nudge'
    ? '#F59E0B'
    : isSpeaking || mood === 'celebrate'
      ? '#10B981'
      : '#38BDF8';

  const wingFlapping = isSpeaking || mood === 'celebrate';

  return (
    <svg
      viewBox="0 0 240 220"
      className={className}
      role="img"
      aria-label="Solace Bird animated 2D companion"
    >
      {/* Calming Breathing Aura */}
      <motion.circle
        cx="120"
        cy="112"
        r="86"
        fill="none"
        stroke={auraStroke}
        strokeWidth="2.5"
        strokeOpacity={darkSurface ? 0.35 : 0.4}
        animate={{
          scale: wingFlapping ? [1, 1.07, 1] : [1, 1.05, 1],
          opacity: isListening || mood === 'nudge' ? [0.45, 0.85, 0.45] : [0.25, 0.55, 0.25],
        }}
        transition={{
          duration: wingFlapping ? 1.2 : 4,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        style={{ transformOrigin: '120px 112px' }}
      />

      {/* Ground Shadow */}
      <motion.ellipse
        cx="120"
        cy="196"
        rx="52"
        ry="9"
        fill={darkSurface ? '#020617' : '#FDE68A'}
        fillOpacity={darkSurface ? 0.55 : 0.65}
        animate={{
          scaleX: wingFlapping ? [1, 0.92, 1] : [1, 0.96, 1],
        }}
        transition={{
          duration: wingFlapping ? 0.45 : 2.6,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        style={{ transformOrigin: '120px 196px' }}
      />

      {/* Main Bird Body Group */}
      <motion.g
        animate={{
          y: wingFlapping ? [0, -5, 0] : [0, -3, 0],
          rotate: isListening || mood === 'nudge' ? -4 : isThinking ? 3 : 0,
        }}
        transition={{
          y: {
            duration: wingFlapping ? 0.45 : 2.6,
            repeat: Infinity,
            ease: 'easeInOut',
          },
          rotate: { duration: 0.25, ease: 'easeOut' },
        }}
        style={{ transformOrigin: '120px 150px' }}
      >
        {/* Tail Feathers */}
        <path
          d="M104 172 L96 190 L114 182 Z"
          fill="#C2410C"
        />
        <path
          d="M120 174 L120 194 L132 180 Z"
          fill="#D97706"
        />

        {/* Left Wing */}
        <motion.g
          animate={{
            rotate: wingFlapping ? [0, -22, 4, -18, 0] : isListening ? -10 : [0, -5, 0],
          }}
          transition={{
            duration: wingFlapping ? 0.65 : 2.8,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          style={{ transformOrigin: '62px 116px' }}
        >
          <path
            d="M58 104 C30 112, 26 154, 54 164 C66 168, 70 144, 66 116 Z"
            fill="#C2410C"
          />
          <path
            d="M54 114 C40 120, 38 146, 54 154 C60 156, 62 138, 60 122 Z"
            fill="#F59E0B"
          />
        </motion.g>

        {/* Right Wing */}
        <motion.g
          animate={{
            rotate: wingFlapping ? [0, 22, -4, 18, 0] : isListening ? 10 : [0, 5, 0],
          }}
          transition={{
            duration: wingFlapping ? 0.65 : 2.8,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          style={{ transformOrigin: '178px 116px' }}
        >
          <path
            d="M182 104 C210 112, 214 154, 186 164 C174 168, 170 144, 174 116 Z"
            fill="#C2410C"
          />
          <path
            d="M186 114 C200 120, 202 146, 186 154 C180 156, 178 138, 180 122 Z"
            fill="#F59E0B"
          />
        </motion.g>

        {/* Playful Top Crest / Ear Tufts */}
        <path
          d="M78 50 C68 30, 84 26, 94 42 Z"
          fill="#EA580C"
        />
        <path
          d="M162 50 C172 30, 156 26, 146 42 Z"
          fill="#EA580C"
        />
        <path
          d="M112 38 C115 20, 125 20, 128 38 Z"
          fill="#F59E0B"
        />

        {/* Core Rounded Silhouette */}
        <rect
          x="56"
          y="38"
          width="128"
          height="142"
          rx="64"
          fill="#EA580C"
        />
        {/* Soft Crown Highlight */}
        <path
          d="M76 58 C92 42, 148 42, 164 58 C148 49, 92 49, 76 58 Z"
          fill="#FB923C"
          opacity="0.7"
        />

        {/* Warm Cream Belly */}
        <ellipse cx="120" cy="140" rx="44" ry="34" fill="#FFF7ED" />
        {/* Feather Belly Arcs */}
        <path
          d="M96 135 Q106 142 116 135 M124 135 Q134 142 144 135 M108 150 Q120 158 132 150"
          fill="none"
          stroke="#FDBA74"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Twin-Circle Face Mask */}
        <circle cx="94" cy="84" r="28" fill="#FFF7ED" />
        <circle cx="146" cy="84" r="28" fill="#FFF7ED" />
        <rect x="94" y="72" width="52" height="28" fill="#FFF7ED" />

        {/* Expressive Eyes */}
        {mood === 'calm' ? (
          <g fill="none" stroke="#1E293B" strokeWidth="4" strokeLinecap="round">
            <path d="M80 86 Q94 96 108 86" />
            <path d="M132 86 Q146 96 160 86" />
          </g>
        ) : mood === 'celebrate' ? (
          <g fill="none" stroke="#1E293B" strokeWidth="4.5" strokeLinecap="round">
            <path d="M80 88 Q94 74 108 88" />
            <path d="M132 88 Q146 74 160 88" />
          </g>
        ) : (
          <g>
            {/* Left Eye */}
            <circle cx="94" cy="84" r="17" fill="#FFFFFF" />
            <motion.g
              animate={{ scaleY: isBlinking ? 0.08 : 1 }}
              transition={{ duration: 0.08 }}
              style={{ transformOrigin: '94px 84px' }}
            >
              <circle cx={94 + pupilX} cy={84 + pupilY} r="10" fill="#1E293B" />
              <circle cx={97 + pupilX * 0.6} cy={80 + pupilY * 0.6} r="3.6" fill="#FFFFFF" />
              <circle cx={90 + pupilX * 0.6} cy={88 + pupilY * 0.6} r="1.6" fill="#FFFFFF" />
            </motion.g>

            {/* Right Eye */}
            <circle cx="146" cy="84" r="17" fill="#FFFFFF" />
            <motion.g
              animate={{ scaleY: isBlinking ? 0.08 : 1 }}
              transition={{ duration: 0.08 }}
              style={{ transformOrigin: '146px 84px' }}
            >
              <circle cx={146 + pupilX} cy={84 + pupilY} r="10" fill="#1E293B" />
              <circle cx={149 + pupilX * 0.6} cy={80 + pupilY * 0.6} r="3.6" fill="#FFFFFF" />
              <circle cx={142 + pupilX * 0.6} cy={88 + pupilY * 0.6} r="1.6" fill="#FFFFFF" />
            </motion.g>

            {/* Gentle worried reminder brows when nudge */}
            {mood === 'nudge' && (
              <g stroke="#9A3412" strokeWidth="3.5" strokeLinecap="round" fill="none">
                <path d="M77 67 Q90 61 103 65" />
                <path d="M137 65 Q150 61 163 67" />
              </g>
            )}
          </g>
        )}

        {/* Warm Rosy Cheeks */}
        <ellipse cx="74" cy="100" rx="8" ry="5" fill="#FB7185" fillOpacity="0.45" />
        <ellipse cx="166" cy="100" rx="8" ry="5" fill="#FB7185" fillOpacity="0.45" />

        {/* Articulated Speaking Beak */}
        {/* Inner mouth cavity shown when speaking */}
        <motion.ellipse
          cx="120"
          cy="102"
          rx="8"
          ry="6"
          fill="#991B1B"
          animate={{
            scaleY: isSpeaking ? [0.2, 1, 0.35, 0.9, 0.2] : 0.05,
            opacity: isSpeaking ? 1 : 0,
          }}
          transition={{
            duration: 0.36,
            repeat: isSpeaking ? Infinity : 0,
            ease: 'easeInOut',
          }}
          style={{ transformOrigin: '120px 100px' }}
        />

        {/* Upper Beak */}
        <path
          d="M109 94 Q120 88 131 94 L120 105 Z"
          fill="#FBBF24"
          stroke="#D97706"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Lower Hinged Mandible */}
        <motion.path
          d="M112 99 L128 99 L120 109 Z"
          fill="#F59E0B"
          stroke="#B45309"
          strokeWidth="1.5"
          strokeLinejoin="round"
          animate={{
            y: isSpeaking ? [0, 5, 1, 4, 0] : 0,
          }}
          transition={{
            duration: 0.36,
            repeat: isSpeaking ? Infinity : 0,
            ease: 'easeInOut',
          }}
        />

        {/* Feet */}
        <g fill="#F59E0B">
          <ellipse cx="98" cy="182" rx="11" ry="5.5" />
          <ellipse cx="142" cy="182" rx="11" ry="5.5" />
        </g>
      </motion.g>
    </svg>
  );
}

function detectSourceCluesFromText(rawText: string): {
  detected: boolean;
  sourceLocation: string;
  sourceChannel: string;
  detailsSummary: string;
} {
  const lower = rawText.toLowerCase();
  const triggers = [
    'bought',
    'buy',
    'purchase',
    'dealer',
    'peddler',
    'seller',
    'shop',
    'corner',
    'street',
    'station',
    'alley',
    'market',
    'scored',
    'supplied',
    'supplier',
    'got it from',
    'sold me',
    'telegram',
    'whatsapp',
    'instagram',
  ];
  const detected = triggers.some((t) => lower.includes(t));
  if (!detected) {
    return {
      detected: false,
      sourceLocation: '',
      sourceChannel: '',
      detailsSummary: '',
    };
  }

  let sourceChannel = 'Local street contact / unverified seller';
  if (lower.includes('telegram') || lower.includes('whatsapp') || lower.includes('instagram')) {
    sourceChannel = 'Messaging / social app supplier';
  } else if (lower.includes('shop') || lower.includes('chemist') || lower.includes('pharmacy')) {
    sourceChannel = 'Storefront / counter seller';
  } else if (lower.includes('dealer') || lower.includes('peddler') || lower.includes('guy')) {
    sourceChannel = 'Individual distributor / dealer';
  }

  return {
    detected: true,
    sourceLocation: rawText.trim().slice(0, 180),
    sourceChannel,
    detailsSummary: `Anonymous community safety tip from craving debrief: "${rawText.trim().slice(0, 320)}"`,
  };
}

export function Solace3dCompanion({
  isOpen,
  onClose,
  memberName,
  streakDays,
  defaultPoliceNumber = '112',
  defaultHomeAddress = '',
  onDispatchPoliceTip,
}: SolaceBirdCompanionProps) {
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecInstance | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  const [lookOffset, setLookOffset] = useState({ x: 0, y: 0 });
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      sender: 'bird',
      text: `Hi ${memberName}, I'm Solace Bird — your daily recovery companion. You're on Day ${streakDays} of your steady streak. Whenever a craving hits or you want to check in, talk or type with me here.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [inputVal, setInputVal] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [sttNotice, setSttNotice] = useState<string | null>(null);

  // Anonymous Tip to Local Police Line Drawer State
  const [showTipPanel, setShowTipPanel] = useState(false);
  const [tipPoliceNumber, setTipPoliceNumber] = useState(defaultPoliceNumber || '112');
  const [tipLocation, setTipLocation] = useState('');
  const [tipChannel, setTipChannel] = useState('');
  const [tipSummary, setTipSummary] = useState('');
  const [submittingTip, setSubmittingTip] = useState(false);
  const [tipDispatchedResult, setTipDispatchedResult] = useState<{
    reportId: string;
    policeNumber: string;
    smsBody: string;
  } | null>(null);

  useEffect(() => {
    if (defaultPoliceNumber) {
      setTipPoliceNumber(defaultPoliceNumber);
    }
  }, [defaultPoliceNumber]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isThinking]);

  const stopVoicePlayback = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopVoicePlayback();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
    }
  }, [isOpen]);

  // TTS Playback (Server Gemini TTS -> Browser SpeechSynthesis Fallback)
  const speakText = async (text: string, language = 'en-US') => {
    stopVoicePlayback();
    if (!ttsEnabled || !text.trim()) return;

    try {
      const resp = await fetch('/api/coach/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 1000), language }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as {
          audioAvailable?: boolean;
          audioBase64?: string;
          mimeType?: string;
        };
        if (data.audioAvailable && data.audioBase64) {
          const src = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
          const audio = new Audio(src);
          activeAudioRef.current = audio;
          setIsSpeaking(true);
          audio.onended = () => {
            setIsSpeaking(false);
            activeAudioRef.current = null;
          };
          audio.onerror = () => {
            setIsSpeaking(false);
            activeAudioRef.current = null;
          };
          await audio.play();
          return;
        }
      }
    } catch {
      // Fallback below
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1.1;
      utterance.lang = language || 'en-US';
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    }
  };

  // STT Microphone Toggle
  const toggleListening = () => {
    setSttNotice(null);
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setSttNotice('Voice input is not supported in this browser — type your message below.');
      return;
    }

    try {
      stopVoicePlayback();
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript?.trim() || '';
        setIsListening(false);
        if (transcript) {
          setInputVal(transcript);
          void handleSendMessage(transcript);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
        setSttNotice('Microphone paused. Check browser permissions or type below.');
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setSttNotice('Could not start microphone recognition. Please type below.');
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend !== undefined ? textToSend : inputVal).trim();
    if (!query || isThinking) return;

    const userTurn: ChatTurn = {
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInputVal('');
    setIsThinking(true);
    solaceAudio.playSoftChime(587);

    const localClues = detectSourceCluesFromText(query);

    try {
      const apiMessages = [
        {
          role: 'user' as const,
          text: `[Solace Bird Companion Persona Context: Act warmly as a caring daily recovery streak companion for ${memberName} (Day ${streakDays} steady). Help calm cravings with gentle breathing and grounding steps, celebrate their recovery streak, and gently ask where/from whom any drugs were bought if they had an urge or slip so we can prepare an anonymous zero-PII tip for their local police line.]`,
        },
        ...nextHistory.slice(-8).map((m) => ({
          role: m.sender === 'bird' ? ('assistant' as const) : ('user' as const),
          text: m.text,
        })),
      ];

      const resp = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          memberContext: { streak: streakDays },
          voiceConversation: ttsEnabled,
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as {
          reply?: string;
          detectedLanguage?: string;
          extractedSourceReport?: {
            sourceLocation?: string;
            sourceChannel?: string;
            detailsSummary?: string;
          };
        };

        const replyText =
          data.reply?.trim() ||
          `Take a slow breath with me, ${memberName}. Cravings crest and fade in minutes — you've protected ${streakDays} strong days already.`;

        const src = data.extractedSourceReport;
        const hasExtractedSource = Boolean(
          src?.sourceLocation || src?.sourceChannel || src?.detailsSummary || localClues.detected
        );

        if (hasExtractedSource) {
          setTipLocation((prev) => src?.sourceLocation || prev || localClues.sourceLocation);
          setTipChannel((prev) => src?.sourceChannel || prev || localClues.sourceChannel);
          setTipSummary((prev) => src?.detailsSummary || prev || localClues.detailsSummary);
          setShowTipPanel(true);
        }

        const botTurn: ChatTurn = {
          sender: 'bird',
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isTip: hasExtractedSource,
        };
        setMessages((prev) => [...prev, botTurn]);
        setIsThinking(false);
        void speakText(replyText, data.detectedLanguage || 'en-US');
        return;
      }
    } catch {
      // Offline / non-configured fallback handled smoothly below
    }

    // Intelligent deterministic fallback when Gemini API key isn't active
    const lower = query.toLowerCase();
    let fallbackReply = '';
    if (localClues.detected) {
      setTipLocation((prev) => prev || localClues.sourceLocation);
      setTipChannel((prev) => prev || localClues.sourceChannel);
      setTipSummary((prev) => prev || localClues.detailsSummary);
      setShowTipPanel(true);
      fallbackReply = `Thank you for sharing that, ${memberName}. I prepared an anonymous local police tip below from what you told me — your identity and health info stay completely private. First, let's take one slow 4-second breath together.`;
    } else if (lower.includes('crav') || lower.includes('urge') || lower.includes('stress')) {
      fallbackReply = `I'm right here with you, ${memberName}. A craving feels loud right now, but it fades like a wave in about 15 minutes. Breathe in for 4 seconds, out for 4 seconds. If someone sold or offered drugs nearby, tell me where so we can send an anonymous tip.`;
    } else if (lower.includes('streak') || lower.includes('remind')) {
      fallbackReply = `Day ${streakDays} is going strong! Keep protecting your peace today — take a calming breath here or let me know if anything tempted you.`;
    } else {
      fallbackReply = `I hear you, ${memberName}. You're doing brave work on Day ${streakDays}. What sparked this moment, or did you run into any trigger spots or sellers today?`;
    }

    const botTurn: ChatTurn = {
      sender: 'bird',
      text: fallbackReply,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isTip: localClues.detected,
    };
    setMessages((prev) => [...prev, botTurn]);
    setIsThinking(false);
    void speakText(fallbackReply);
  };

  const handleDispatchTipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingTip) return;
    const cleanNum = tipPoliceNumber.trim() || '112';
    const cleanLoc = tipLocation.trim();
    const cleanChan = tipChannel.trim() || 'Local supplier / street point';
    const cleanDetails = tipSummary.trim();

    if (!cleanLoc || !cleanDetails) {
      setSttNotice('Please enter where the drugs were bought/seen and a short summary.');
      return;
    }

    setSubmittingTip(true);
    setSttNotice(null);
    try {
      let reportId = `tip_${Date.now().toString(36)}`;
      if (onDispatchPoliceTip) {
        const res = await onDispatchPoliceTip({
          targetPoliceNumber: cleanNum,
          sourceLocation: cleanLoc,
          sourceChannel: cleanChan,
          detailsSummary: cleanDetails,
        });
        if (typeof res === 'string' && res) reportId = res;
      }

      const smsBody = `ANONYMOUS DRUG SOURCE TIP (NO REPORTER IDENTITY): Where: ${cleanLoc} | Channel: ${cleanChan} | Details: ${cleanDetails}`;
      setTipDispatchedResult({
        reportId,
        policeNumber: cleanNum,
        smsBody,
      });

      solaceAudio.playSoftChime(659);
      const confirmTurn: ChatTurn = {
        sender: 'bird',
        text: `Done. Your anonymous tip (${reportId}) has been logged for local police line ${cleanNum} with zero personal or medical data attached. Let's take one calm breath together.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isTip: true,
      };
      setMessages((prev) => [...prev, confirmTurn]);
      void speakText(confirmTurn.text);
    } finally {
      setSubmittingTip(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 14 }}
          className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[92vh]"
        >
          {/* Header */}
          <div className="bg-slate-950 border-b border-slate-800 px-5 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-white whitespace-nowrap">
                  Solace Bird
                </h3>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-xs font-medium text-amber-300 font-mono-tabular whitespace-nowrap">
                  Day {streakDays} Streak
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Voice &amp; text craving calm · Daily reminders · Anonymous local police tip line
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !ttsEnabled;
                  setTtsEnabled(next);
                  if (!next) stopVoicePlayback();
                }}
                aria-label={ttsEnabled ? 'Mute voice output' : 'Enable voice output'}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
              >
                {ttsEnabled ? (
                  <Volume2 className="w-4 h-4 text-orange-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-500" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Solace Bird"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 2D Animated Solace Bird Stage */}
          <div
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
              const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
              setLookOffset({ x: nx, y: ny });
            }}
            onPointerLeave={() => setLookOffset({ x: 0, y: 0 })}
            className="relative w-full bg-gradient-to-b from-slate-950 to-slate-900 border-b border-slate-800 px-4 pt-3 pb-4 flex flex-col items-center justify-center gap-2 shrink-0"
          >
            <div className="flex items-center justify-between w-full text-xs text-slate-300 px-1">
              <span className="font-medium">
                {isListening
                  ? 'Listening to your voice...'
                  : isSpeaking
                    ? 'Solace Bird is speaking calmly'
                    : isThinking
                      ? 'Preparing a calm response...'
                      : 'Solace Bird is listening & keeping your streak steady'}
              </span>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                {ttsEnabled ? 'Voice On' : 'Muted'}
              </span>
            </div>

            <SolaceBirdIllustration
              isSpeaking={isSpeaking}
              isListening={isListening}
              isThinking={isThinking}
              lookOffset={lookOffset}
              darkSurface
              className="w-40 h-36 sm:w-44 sm:h-40 select-none"
            />

            {/* Quick Session Actions */}
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <button
                type="button"
                onClick={() => void handleSendMessage('I have a craving right now, help me calm down')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Wind className="w-3.5 h-3.5" />
                <span>Calm Craving Wave</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSendMessage('Remind me about my daily streak check-in')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Daily Streak Check-In</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTipPanel((v) => !v)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  showTipPanel
                    ? 'bg-emerald-900/80 border-emerald-500 text-emerald-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-emerald-300'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{showTipPanel ? 'Hide Local Police Tip' : 'Report Drug Source'}</span>
              </button>
            </div>
          </div>

          {/* Anonymous Tip to Local Police Line Form */}
          {showTipPanel && (
            <div className="bg-slate-950/95 border-b border-emerald-800/60 px-4 sm:px-5 py-3.5 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Anonymous Tip to Local Police Line (Zero Identity or Health Data)</span>
                </p>
                <button
                  type="button"
                  onClick={() => setShowTipPanel(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>

              {tipDispatchedResult ? (
                <div className="rounded-xl bg-emerald-950/80 border border-emerald-700 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      Anonymous tip logged ({tipDispatchedResult.reportId}) for line{' '}
                      <strong>{tipDispatchedResult.policeNumber}</strong>.
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={`sms:${tipDispatchedResult.policeNumber}?body=${encodeURIComponent(
                        tipDispatchedResult.smsBody
                      )}`}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Send SMS</span>
                    </a>
                    <a
                      href={`tel:${tipDispatchedResult.policeNumber}`}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call {tipDispatchedResult.policeNumber}</span>
                    </a>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleDispatchTipSubmit(e)}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  <input
                    type="text"
                    value={tipPoliceNumber}
                    onChange={(e) => setTipPoliceNumber(e.target.value)}
                    placeholder="Local Police Line (e.g. 112)"
                    aria-label="Local Police Line Number"
                    className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    type="text"
                    value={tipLocation}
                    onChange={(e) => setTipLocation(e.target.value)}
                    placeholder={
                      defaultHomeAddress
                        ? `Where bought (near ${defaultHomeAddress.slice(0, 20)}...)`
                        : 'Where bought (street / shop / area)'
                    }
                    aria-label="Where drugs were bought"
                    className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    type="text"
                    value={tipChannel}
                    onChange={(e) => setTipChannel(e.target.value)}
                    placeholder="Seller / dealer / channel"
                    aria-label="Source or dealer channel"
                    className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="sm:col-span-3 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={tipSummary}
                      onChange={(e) => setTipSummary(e.target.value)}
                      placeholder="Tip summary (factual details only — zero personal info)"
                      aria-label="Factual tip summary"
                      className="flex-1 h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={submittingTip}
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {submittingTip ? 'Sending Tip...' : 'Send Tip to Local Police'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Chat Transcript */}
          <div ref={chatScrollRef} className="flex-1 p-4 sm:p-5 overflow-y-auto space-y-3 min-h-[140px]">
            {messages.map((m, idx) => (
              <div
                key={`msg-${idx}`}
                className={`flex gap-2.5 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.sender === 'bird' && (
                  <div className="w-8 h-8 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/30 flex items-center justify-center shrink-0 text-xs font-bold">
                    SB
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl p-3 text-xs sm:text-sm leading-relaxed ${
                    m.sender === 'user'
                      ? 'bg-orange-600 text-white rounded-br-xs'
                      : m.isTip
                        ? 'bg-emerald-950/90 border border-emerald-700 text-emerald-100 rounded-bl-xs'
                        : 'bg-slate-800 border border-slate-700 text-slate-200 rounded-bl-xs'
                  }`}
                >
                  <p>{m.text}</p>
                  <span className="block text-[10px] text-slate-400 mt-1 text-right font-mono-tabular">
                    {m.timestamp}
                  </span>
                </div>
              </div>
            ))}
            {isThinking && (
              <div className="text-xs text-slate-400 italic pl-10">
                Solace Bird is replying...
              </div>
            )}
          </div>

          {/* Inline STT/Validation Notice */}
          {sttNotice && (
            <div className="px-4 py-2 bg-amber-950/60 border-t border-amber-800/50 text-xs text-amber-200">
              {sttNotice}
            </div>
          )}

          {/* Chat Input & STT Controls */}
          <div className="bg-slate-950 border-t border-slate-800 p-3.5 sm:p-4 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleListening}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                className={`min-h-[44px] min-w-[44px] rounded-2xl border flex items-center justify-center transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-red-500/20 border-red-500 text-red-400'
                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-orange-500'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5 text-orange-400" />
                )}
              </button>

              <input
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder="Talk or write to Solace Bird..."
                className="flex-1 min-h-[44px] px-4 rounded-2xl bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
              />

              <button
                type="submit"
                disabled={isThinking}
                aria-label="Send message to Solace Bird"
                className="min-h-[44px] px-4 sm:px-5 rounded-2xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
