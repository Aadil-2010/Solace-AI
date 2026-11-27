import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquareShare,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSolace } from '../store/solaceStore';
import {
  fetchSolaceHealth,
  postSolaceAiJson,
  SolaceApiClientError,
  type CycleMeta,
} from '../utils/solaceApi';
import {
  computeRmsLevel,
  float32ToInt16Base64,
  GaplessPcmPlayer,
  resolveBcp47Language,
  UnbrokenSpeechPlayer,
} from '../utils/voiceEngine';
import { SolaceMascotAvatar } from './SolaceBrand';
import { WORLD_LANGUAGES_A_TO_Z } from '../lib/worldLanguages';

interface SolaceAiCoachProps {
  mode: 'tab' | 'drawer';
  isOpen?: boolean;
  onClose?: () => void;
  onTriggerToughMoment: (banner?: string) => void;
}

interface PendingImage {
  id: string;
  previewUrl: string;
  data: string;
  mimeType: string;
  name: string;
}

interface PendingAudio {
  data: string;
  mimeType: string;
  previewUrl: string;
  durationSec: number;
}

interface PendingSubmission {
  text: string;
  images: PendingImage[];
  audio: PendingAudio | null;
  language: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const WORLD_LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto-Detect (Any Language Worldwide)', sublabel: 'Detects your voice or text automatically' },
  ...WORLD_LANGUAGES_A_TO_Z.map((lang) => ({
    value: lang.value,
    label: `${lang.name}${lang.nativeName !== lang.name ? ` · ${lang.nativeName}` : ''}`,
    sublabel: lang.countries,
  })),
  { value: 'custom', label: 'Other Language / Regional Dialect (Type Manually)', sublabel: 'Enter any dialect or regional language' },
];

async function compressImageFile(file: File): Promise<PendingImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image format.'));
    image.src = dataUrl;
  });

  const maxDim = 1024;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64 = dataUrl.split(',')[1] || '';
    return {
      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      previewUrl: dataUrl,
      data: base64,
      mimeType: file.type || 'image/jpeg',
      name: file.name,
    };
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = compressedUrl.split(',')[1] || '';
  return {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    previewUrl: compressedUrl,
    data: base64,
    mimeType: 'image/jpeg',
    name: file.name,
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export function SolaceAiCoach({
  mode,
  isOpen = true,
  onClose,
  onTriggerToughMoment,
}: SolaceAiCoachProps) {
  const {
    myProfile,
    allProfiles,
    myRecoveryPlan,
    punchIns,
    coachHistory,
    appendCoachTurn,
    clearCoachHistory,
    submitAnonymousPoliceReport,
  } = useSolace();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('Sunny is listening warmly...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingRetry, setPendingRetry] = useState<PendingSubmission | null>(null);
  const [cycleBadge, setCycleBadge] = useState<{ ready: number; total: number; lastSlot?: number }>(
    { ready: 6, total: 6 }
  );

  // Multilingual & Spoken TTS State
  const [selectedLanguage, setSelectedLanguage] = useState('auto');
  const [customLanguage, setCustomLanguage] = useState('');
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [ttsLoadingTurnId, setTtsLoadingTurnId] = useState<string | null>(null);

  // Live STT Dictation into text box
  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Photo Attachments
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Voice Recording (MediaRecorder)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [pendingAudio, setPendingAudio] = useState<PendingAudio | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  // Anonymous Drug Source Police Tip Panel (100% Zero-PII, manual inputs)
  const [showTipPanel, setShowTipPanel] = useState(false);
  const [tipPoliceNumber, setTipPoliceNumber] = useState('');
  const [tipLocation, setTipLocation] = useState('');
  const [tipChannel, setTipChannel] = useState('');
  const [tipDetails, setTipDetails] = useState('');
  const [routedOfficerId, setRoutedOfficerId] = useState('');
  const [submittingTip, setSubmittingTip] = useState(false);
  const [tipSubmittedData, setTipSubmittedData] = useState<{
    reportId: string;
    policeNumber: string;
    smsBody: string;
  } | null>(null);

  const verifiedSupervisors = useMemo(
    () => allProfiles.filter((p) => p.role === 'supervisor' && p.verified),
    [allProfiles]
  );

  useEffect(() => {
    if (myRecoveryPlan?.preferredPoliceNumber && !tipPoliceNumber) {
      setTipPoliceNumber(myRecoveryPlan.preferredPoliceNumber);
    }
  }, [myRecoveryPlan?.preferredPoliceNumber, tipPoliceNumber]);

  useEffect(() => {
    if (myProfile?.assignedSupervisorId && !routedOfficerId) {
      setRoutedOfficerId(myProfile.assignedSupervisorId);
    }
  }, [myProfile?.assignedSupervisorId, routedOfficerId]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingDurationRef = useRef(0);

  const speechPlayerRef = useRef<UnbrokenSpeechPlayer | null>(null);
  const pcmPlayerRef = useRef<GaplessPcmPlayer | null>(null);

  const getSpeechPlayer = () => {
    if (!speechPlayerRef.current) {
      speechPlayerRef.current = new UnbrokenSpeechPlayer();
    }
    return speechPlayerRef.current;
  };

  const getPcmPlayer = () => {
    if (!pcmPlayerRef.current) {
      pcmPlayerRef.current = new GaplessPcmPlayer();
    }
    return pcmPlayerRef.current;
  };

  // Live Human-Like Voice Conversation Mode ("Talk Live with Sunny")
  const [isVoiceCallActive, setIsVoiceCallActive] = useState(false);
  const [voiceCallPhase, setVoiceCallPhase] = useState<
    'connecting' | 'listening' | 'thinking' | 'speaking'
  >('connecting');
  const [voiceCallEngine, setVoiceCallEngine] = useState<'gemini-live' | 'voice-loop'>(
    'voice-loop'
  );
  const [voiceCallMuted, setVoiceCallMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [liveUserCaption, setLiveUserCaption] = useState('');
  const [liveSunnyCaption, setLiveSunnyCaption] = useState('');

  const voiceCallActiveRef = useRef(false);
  const voiceCallPhaseRef = useRef<'connecting' | 'listening' | 'thinking' | 'speaking'>(
    'connecting'
  );
  const voiceCallEngineRef = useRef<'gemini-live' | 'voice-loop'>('voice-loop');
  const voiceCallMutedRef = useRef(false);
  const callStreamRef = useRef<MediaStream | null>(null);
  const callWsRef = useRef<WebSocket | null>(null);
  const callInputCtxRef = useRef<AudioContext | null>(null);
  const callProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const callAnalyserRef = useRef<AnalyserNode | null>(null);
  const callAnalyserTimerRef = useRef<number | null>(null);
  const callRecogRef = useRef<SpeechRecognitionInstance | null>(null);
  const callMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const callChunksRef = useRef<Blob[]>([]);
  const callTranscriptRef = useRef('');
  const callLastSttActivityRef = useRef(0);
  const callRecorderStartedAtRef = useRef(0);
  const speechActiveRef = useRef(false);
  const lastSpeechTsRef = useRef(0);
  const speechStartTsRef = useRef(0);
  const bargeInFramesRef = useRef(0);
  const liveUserTurnAccumRef = useRef('');
  const liveSunnyTurnAccumRef = useRef('');

  const coachHistoryRef = useRef(coachHistory);
  coachHistoryRef.current = coachHistory;
  const resolvedLanguageRef = useRef('auto');
  resolvedLanguageRef.current =
    selectedLanguage === 'custom'
      ? customLanguage.trim() || 'auto'
      : selectedLanguage;
  const myRecoveryPlanRef = useRef(myRecoveryPlan);
  myRecoveryPlanRef.current = myRecoveryPlan;
  const myProfileRef = useRef(myProfile);
  myProfileRef.current = myProfile;
  const latestPunchInRef = useRef(punchIns[punchIns.length - 1]);
  latestPunchInRef.current = punchIns[punchIns.length - 1];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [coachHistory, loading, isOpen, pendingImages.length, pendingAudio, showTipPanel, isVoiceCallActive]);

  useEffect(() => {
    if (!isOpen) {
      stopPlayback();
      endVoiceCall();
      return;
    }
    let active = true;
    void fetchSolaceHealth().then((health) => {
      if (!active || !health?.cycle) return;
      setCycleBadge({
        ready: health.cycle.readySlots,
        total: health.cycle.cycleSize,
        lastSlot: health.cycle.lastUsedSlot ?? undefined,
      });
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      stopPlayback();
      endVoiceCall();
      cleanupRecorder();
      pcmPlayerRef.current?.close();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  function stopPlayback() {
    speechPlayerRef.current?.stop();
    pcmPlayerRef.current?.interrupt();
    setSpeakingTurnId(null);
    setTtsLoadingTurnId(null);
  }

  function cleanupRecorder() {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }

  const speakMessage = async (turnId: string, text: string, langTag?: string) => {
    if (speakingTurnId === turnId || ttsLoadingTurnId === turnId) {
      stopPlayback();
      return;
    }
    stopPlayback();
    const player = getSpeechPlayer();
    player.unlockAudio();
    setTtsLoadingTurnId(turnId);

    await player.speak(text, {
      lang: langTag || resolvedLanguageRef.current,
      onAudioStart: () => {
        setTtsLoadingTurnId((cur) => (cur === turnId ? null : cur));
        setSpeakingTurnId(turnId);
      },
      onEnd: () => {
        setTtsLoadingTurnId((cur) => (cur === turnId ? null : cur));
        setSpeakingTurnId((cur) => (cur === turnId ? null : cur));
      },
    });
  };

  function stopCallInputMonitors() {
    if (callAnalyserTimerRef.current !== null) {
      window.clearInterval(callAnalyserTimerRef.current);
      callAnalyserTimerRef.current = null;
    }
    if (callRecogRef.current) {
      try {
        callRecogRef.current.onresult = null;
        callRecogRef.current.onerror = null;
        callRecogRef.current.onend = null;
        callRecogRef.current.stop();
      } catch {
        // ignore
      }
      callRecogRef.current = null;
    }
    if (callMediaRecorderRef.current) {
      try {
        if (callMediaRecorderRef.current.state !== 'inactive') {
          callMediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      callMediaRecorderRef.current = null;
    }
  }

  function endVoiceCall() {
    voiceCallActiveRef.current = false;
    voiceCallPhaseRef.current = 'connecting';
    setIsVoiceCallActive(false);
    setVoiceCallPhase('connecting');
    setVoiceCallMuted(false);
    voiceCallMutedRef.current = false;
    setMicLevel(0);
    setLiveUserCaption('');
    setLiveSunnyCaption('');

    stopPlayback();
    stopCallInputMonitors();

    if (callWsRef.current) {
      try {
        callWsRef.current.close();
      } catch {
        // ignore
      }
      callWsRef.current = null;
    }
    if (callProcessorRef.current) {
      try {
        callProcessorRef.current.disconnect();
        callProcessorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      callProcessorRef.current = null;
    }
    if (callInputCtxRef.current) {
      void callInputCtxRef.current.close().catch(() => undefined);
      callInputCtxRef.current = null;
    }
    callAnalyserRef.current = null;
    if (callStreamRef.current) {
      callStreamRef.current.getTracks().forEach((t) => t.stop());
      callStreamRef.current = null;
    }
  }

  const startLoopRecorderSegment = () => {
    const stream = callStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') return;
    if (callMediaRecorderRef.current && callMediaRecorderRef.current.state !== 'inactive') {
      try {
        callMediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    callChunksRef.current = [];
    callRecorderStartedAtRef.current = Date.now();
    try {
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          callChunksRef.current.push(ev.data);
        }
      };
      recorder.start(250);
      callMediaRecorderRef.current = recorder;
    } catch {
      callMediaRecorderRef.current = null;
    }
  };

  const startLoopSpeechRecognition = () => {
    if (callRecogRef.current) {
      try {
        callRecogRef.current.onend = null;
        callRecogRef.current.stop();
      } catch {
        // ignore
      }
      callRecogRef.current = null;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec || !voiceCallActiveRef.current) return;

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = resolveBcp47Language(selectedLanguage, customLanguage);

      rec.onresult = (event) => {
        if (!voiceCallActiveRef.current) return;
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) transcript += item + ' ';
        }
        const cleaned = transcript.trim();
        if (cleaned) {
          callTranscriptRef.current = cleaned;
          callLastSttActivityRef.current = Date.now();
          if (voiceCallPhaseRef.current === 'listening') {
            setLiveUserCaption(cleaned);
            if (!speechActiveRef.current) {
              speechActiveRef.current = true;
              speechStartTsRef.current = Date.now();
            }
            lastSpeechTsRef.current = Date.now();
          }
        }
      };

      rec.onerror = () => {
        // Silent recovery; MediaRecorder audio fallback remains active
      };

      rec.onend = () => {
        if (
          voiceCallActiveRef.current &&
          voiceCallEngineRef.current === 'voice-loop' &&
          voiceCallPhaseRef.current === 'listening'
        ) {
          try {
            rec.start();
          } catch {
            // ignore restart race
          }
        }
      };

      callRecogRef.current = rec;
      rec.start();
    } catch {
      callRecogRef.current = null;
    }
  };

  const startLoopListeningTurn = () => {
    if (!voiceCallActiveRef.current) return;
    voiceCallPhaseRef.current = 'listening';
    setVoiceCallPhase('listening');
    speechActiveRef.current = false;
    bargeInFramesRef.current = 0;
    callTranscriptRef.current = '';
    callLastSttActivityRef.current = 0;
    setLiveUserCaption('');
    setLiveSunnyCaption('');

    startLoopRecorderSegment();
    startLoopSpeechRecognition();

    if (callAnalyserTimerRef.current !== null) {
      window.clearInterval(callAnalyserTimerRef.current);
    }

    const sampleBuf = new Float32Array(1024);
    callAnalyserTimerRef.current = window.setInterval(() => {
      if (!voiceCallActiveRef.current || !callAnalyserRef.current) return;
      callAnalyserRef.current.getFloatTimeDomainData(sampleBuf);
      const rms = computeRmsLevel(sampleBuf);
      setMicLevel(voiceCallMutedRef.current ? 0 : Math.min(1, rms * 8));

      if (voiceCallMutedRef.current) return;
      const now = Date.now();

      // Acoustic barge-in while Sunny is speaking
      if (voiceCallPhaseRef.current === 'speaking') {
        if (rms > 0.068) {
          bargeInFramesRef.current += 1;
          if (bargeInFramesRef.current >= 4) {
            interruptSunnyAndListen();
          }
        } else {
          bargeInFramesRef.current = 0;
        }
        return;
      }

      if (voiceCallPhaseRef.current !== 'listening') return;

      const hasAudioEnergy = rms > 0.026;
      const hasRecentStt =
        callLastSttActivityRef.current > 0 && now - callLastSttActivityRef.current < 650;

      if (hasAudioEnergy || hasRecentStt) {
        if (!speechActiveRef.current) {
          speechActiveRef.current = true;
          speechStartTsRef.current = now;
        }
        lastSpeechTsRef.current = now;
      } else if (
        !speechActiveRef.current &&
        now - callRecorderStartedAtRef.current > 11_000
      ) {
        // Keep the idle MediaRecorder rolling buffer small and cleanly header-valid
        startLoopRecorderSegment();
      }

      if (
        speechActiveRef.current &&
        now - lastSpeechTsRef.current > 1_150 &&
        now - speechStartTsRef.current > 350
      ) {
        void finalizeVoiceLoopUserTurn();
      }
    }, 65);
  };

  const interruptSunnyAndListen = () => {
    if (!voiceCallActiveRef.current) return;
    if (voiceCallEngineRef.current === 'gemini-live') {
      getPcmPlayer().interrupt();
      voiceCallPhaseRef.current = 'listening';
      setVoiceCallPhase('listening');
      setLiveSunnyCaption('');
      return;
    }
    getSpeechPlayer().stop();
    startLoopListeningTurn();
  };

  const stopRecorderAndGetBlob = (): Promise<{ blob: Blob; mimeType: string }> => {
    return new Promise((resolve) => {
      const rec = callMediaRecorderRef.current;
      if (!rec || rec.state === 'inactive') {
        const mime = rec?.mimeType || 'audio/webm';
        resolve({
          blob: new Blob(callChunksRef.current, { type: mime }),
          mimeType: mime.split(';')[0] || 'audio/webm',
        });
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const mime = rec.mimeType || 'audio/webm';
        resolve({
          blob: new Blob(callChunksRef.current, { type: mime }),
          mimeType: mime.split(';')[0] || 'audio/webm',
        });
      };
      rec.onstop = finish;
      try {
        rec.stop();
      } catch {
        finish();
      }
      window.setTimeout(finish, 350);
    });
  };

  const finalizeVoiceLoopUserTurn = async () => {
    if (!voiceCallActiveRef.current || voiceCallPhaseRef.current !== 'listening') return;

    voiceCallPhaseRef.current = 'thinking';
    setVoiceCallPhase('thinking');

    const capturedText = callTranscriptRef.current.trim();
    if (callRecogRef.current) {
      try {
        callRecogRef.current.onend = null;
        callRecogRef.current.stop();
      } catch {
        // ignore
      }
      callRecogRef.current = null;
    }

    const { blob, mimeType } = await stopRecorderAndGetBlob();
    if (!voiceCallActiveRef.current) return;

    const useTextDirectly = capturedText.length >= 2;
    if (!useTextDirectly && blob.size < 1_000) {
      startLoopListeningTurn();
      return;
    }

    try {
      let audioPayload: { data: string; mimeType: string } | null = null;
      if (!useTextDirectly) {
        const base64 = await blobToBase64(blob);
        audioPayload = { data: base64, mimeType };
      }

      if (!voiceCallActiveRef.current) return;

      const latestHistory = coachHistoryRef.current.map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const messagesPayload = useTextDirectly
        ? [...latestHistory, { role: 'user' as const, text: capturedText }]
        : latestHistory;

      const data = await postSolaceAiJson<{
        reply?: string;
        crisisDetected?: boolean;
        suggestedGrounding?: string;
        detectedLanguage?: string;
        userTranscript?: string;
        extractedSourceReport?: {
          sourceLocation?: string;
          sourceChannel?: string;
          detailsSummary?: string;
        };
        cycleMeta?: CycleMeta;
      }>(
        '/api/coach',
        {
          messages: messagesPayload,
          preferredLanguage: resolvedLanguageRef.current,
          voiceConversation: true,
          audio: audioPayload,
          memberContext: {
            mood: latestPunchInRef.current?.mood,
            craving: latestPunchInRef.current?.craving,
            streak: myProfileRef.current?.sobrietyDays ?? 0,
          },
          recoveryPlanContext: myRecoveryPlanRef.current
            ? {
                substanceFocus: myRecoveryPlanRef.current.substanceFocus,
                personalGoal: myRecoveryPlanRef.current.personalGoal,
                triggers: myRecoveryPlanRef.current.triggers,
              }
            : undefined,
        },
        { maxClientCycles: 3, timeoutMs: 25_000 }
      );

      if (!voiceCallActiveRef.current) return;

      if (data.cycleMeta) {
        setCycleBadge({
          ready: data.cycleMeta.readySlots,
          total: data.cycleMeta.cycleSize,
          lastSlot: data.cycleMeta.slotNumber,
        });
      }

      const spokenUserText =
        data.userTranscript?.trim() || capturedText || 'Shared via live voice.';
      const replyText =
        data.reply || "I'm right here with you. Take one slow breath and keep talking to me.";

      appendCoachTurn({
        role: 'user',
        text: spokenUserText,
        hasVoiceNote: !useTextDirectly,
      });

      appendCoachTurn({
        role: 'assistant',
        text: replyText,
        crisisDetected: Boolean(data.crisisDetected),
        suggestedGrounding: data.suggestedGrounding,
        detectedLanguage: data.detectedLanguage,
        extractedSourceReport: data.extractedSourceReport,
      });

      if (data.extractedSourceReport) {
        prefillAnonymousTip(data.extractedSourceReport);
      }

      voiceCallPhaseRef.current = 'speaking';
      setVoiceCallPhase('speaking');
      setLiveUserCaption('');
      setLiveSunnyCaption(replyText);

      // Re-arm barge-in monitor while Sunny speaks
      bargeInFramesRef.current = 0;

      await getSpeechPlayer().speak(replyText, {
        lang: data.detectedLanguage || resolvedLanguageRef.current,
      });

      if (voiceCallActiveRef.current && voiceCallPhaseRef.current === 'speaking') {
        startLoopListeningTurn();
      }
    } catch {
      if (!voiceCallActiveRef.current) return;
      voiceCallPhaseRef.current = 'speaking';
      setVoiceCallPhase('speaking');
      const calmBridge =
        "I didn't quite catch that clearly—I'm still right here with you. Go ahead and say that again whenever you're ready.";
      setLiveSunnyCaption(calmBridge);
      await getSpeechPlayer().speak(calmBridge, {
        lang: resolvedLanguageRef.current,
        tryServerTts: false,
      });
      if (voiceCallActiveRef.current && voiceCallPhaseRef.current === 'speaking') {
        startLoopListeningTurn();
      }
    }
  };

  const engageContinuousVoiceLoop = async () => {
    if (!voiceCallActiveRef.current) return;
    voiceCallEngineRef.current = 'voice-loop';
    setVoiceCallEngine('voice-loop');

    voiceCallPhaseRef.current = 'speaking';
    setVoiceCallPhase('speaking');
    const greeting =
      "Hey, I'm right here with you. Take one steady breath and talk to me—I'm listening.";
    setLiveSunnyCaption(greeting);

    // Start analyser monitor right away so user can interrupt even the greeting
    startLoopListeningTurnForBargeInOnly();

    await getSpeechPlayer().speak(greeting, {
      lang: resolvedLanguageRef.current,
      tryServerTts: false,
    });

    if (voiceCallActiveRef.current && voiceCallPhaseRef.current === 'speaking') {
      startLoopListeningTurn();
    }
  };

  function startLoopListeningTurnForBargeInOnly() {
    if (callAnalyserTimerRef.current !== null) {
      window.clearInterval(callAnalyserTimerRef.current);
    }
    const sampleBuf = new Float32Array(1024);
    callAnalyserTimerRef.current = window.setInterval(() => {
      if (!voiceCallActiveRef.current || !callAnalyserRef.current) return;
      callAnalyserRef.current.getFloatTimeDomainData(sampleBuf);
      const rms = computeRmsLevel(sampleBuf);
      setMicLevel(voiceCallMutedRef.current ? 0 : Math.min(1, rms * 8));
      if (!voiceCallMutedRef.current && voiceCallPhaseRef.current === 'speaking') {
        if (rms > 0.068) {
          bargeInFramesRef.current += 1;
          if (bargeInFramesRef.current >= 4) {
            interruptSunnyAndListen();
          }
        } else {
          bargeInFramesRef.current = 0;
        }
      }
    }, 65);
  }

  const startVoiceCall = async () => {
    if (isVoiceCallActive) {
      endVoiceCall();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Microphone access is required for live voice conversation.');
      return;
    }

    stopPlayback();
    cleanupRecorder();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsDictating(false);
    }

    // Unlock Web Audio playback immediately inside user gesture
    getSpeechPlayer().unlockAudio();
    const pcmPlayer = getPcmPlayer();
    pcmPlayer.ensureContext();

    setErrorMsg(null);
    setMediaNotice(null);
    voiceCallActiveRef.current = true;
    voiceCallPhaseRef.current = 'connecting';
    setIsVoiceCallActive(true);
    setVoiceCallPhase('connecting');
    setVoiceCallMuted(false);
    voiceCallMutedRef.current = false;
    liveUserTurnAccumRef.current = '';
    liveSunnyTurnAccumRef.current = '';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!voiceCallActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      callStreamRef.current = stream;

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) {
        throw new Error('Web Audio API unavailable');
      }

      const inputCtx = new AudioCtxCtor({ sampleRate: 16000 });
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }
      callInputCtxRef.current = inputCtx;

      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 1024;
      callAnalyserRef.current = analyser;
      source.connect(analyser);

      // Connect ScriptProcessor through muted gain node to prevent speaker loopback
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);
      callProcessorRef.current = processor;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        lang: resolvedLanguageRef.current,
        focus: myRecoveryPlanRef.current?.substanceFocus || '',
        goal: myRecoveryPlanRef.current?.personalGoal || '',
        triggers: myRecoveryPlanRef.current?.triggers || '',
      });
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live-coach?${params.toString()}`);
      callWsRef.current = ws;

      let settledLiveHandshake = false;
      const handshakeTimeout = window.setTimeout(() => {
        if (!settledLiveHandshake && voiceCallActiveRef.current) {
          settledLiveHandshake = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          void engageContinuousVoiceLoop();
        }
      }, 3_200);

      processor.onaudioprocess = (ev) => {
        if (!voiceCallActiveRef.current || voiceCallMutedRef.current) return;
        const channel = ev.inputBuffer.getChannelData(0);
        if (
          voiceCallEngineRef.current === 'gemini-live' &&
          ws.readyState === WebSocket.OPEN
        ) {
          const rms = computeRmsLevel(channel);
          setMicLevel(Math.min(1, rms * 8));
          ws.send(JSON.stringify({ audio: float32ToInt16Base64(channel) }));
        }
      };

      pcmPlayer.setOnIdle(() => {
        if (
          voiceCallActiveRef.current &&
          voiceCallEngineRef.current === 'gemini-live' &&
          voiceCallPhaseRef.current === 'speaking'
        ) {
          voiceCallPhaseRef.current = 'listening';
          setVoiceCallPhase('listening');
        }
      });

      ws.onmessage = (event) => {
        if (!voiceCallActiveRef.current) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            data?: string;
            text?: string;
          };
          if (msg.type === 'ready') {
            settledLiveHandshake = true;
            window.clearTimeout(handshakeTimeout);
            voiceCallEngineRef.current = 'gemini-live';
            setVoiceCallEngine('gemini-live');
            voiceCallPhaseRef.current = 'listening';
            setVoiceCallPhase('listening');
            return;
          }
          if (msg.type === 'fallback') {
            settledLiveHandshake = true;
            window.clearTimeout(handshakeTimeout);
            try {
              ws.close();
            } catch {
              // ignore
            }
            callWsRef.current = null;
            void engageContinuousVoiceLoop();
            return;
          }
          if (msg.type === 'inputTranscript' && msg.text) {
            liveUserTurnAccumRef.current = `${liveUserTurnAccumRef.current} ${msg.text}`.trim();
            setLiveUserCaption(liveUserTurnAccumRef.current);
          }
          if (msg.type === 'outputTranscript' && msg.text) {
            liveSunnyTurnAccumRef.current = `${liveSunnyTurnAccumRef.current} ${msg.text}`.trim();
            setLiveSunnyCaption(liveSunnyTurnAccumRef.current);
          }
          if (msg.type === 'audio' && msg.data) {
            voiceCallPhaseRef.current = 'speaking';
            setVoiceCallPhase('speaking');
            pcmPlayer.enqueueBase64Pcm(msg.data);
          }
          if (msg.type === 'interrupted') {
            pcmPlayer.interrupt();
            voiceCallPhaseRef.current = 'listening';
            setVoiceCallPhase('listening');
            setLiveSunnyCaption('');
          }
          if (msg.type === 'turnComplete') {
            const uText = liveUserTurnAccumRef.current.trim();
            const aText = liveSunnyTurnAccumRef.current.trim();
            if (uText) {
              appendCoachTurn({ role: 'user', text: uText, hasVoiceNote: true });
            }
            if (aText) {
              appendCoachTurn({ role: 'assistant', text: aText });
            }
            liveUserTurnAccumRef.current = '';
            liveSunnyTurnAccumRef.current = '';
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        if (!settledLiveHandshake && voiceCallActiveRef.current) {
          settledLiveHandshake = true;
          window.clearTimeout(handshakeTimeout);
          void engageContinuousVoiceLoop();
        }
      };

      ws.onclose = () => {
        if (!settledLiveHandshake && voiceCallActiveRef.current) {
          settledLiveHandshake = true;
          window.clearTimeout(handshakeTimeout);
          void engageContinuousVoiceLoop();
        }
      };
    } catch {
      endVoiceCall();
      setMediaNotice('Could not open microphone for live voice call. Please allow mic permission.');
    }
  };

  const handleToggleLiveDictation = () => {
    setMediaNotice(null);
    if (isDictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsDictating(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMediaNotice(
        'Live speech-to-text dictation is unavailable in this browser—use the Voice Record button beside it or type manually.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = resolveBcp47Language(selectedLanguage, customLanguage);
      const prefix = input.trim() ? `${input.trim()} ` : '';
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) transcript += item + ' ';
        }
        setInput(`${prefix}${transcript}`.trim());
      };
      rec.onerror = () => {
        setIsDictating(false);
        setMediaNotice('Live dictation paused. You can edit the text or use Voice Record.');
      };
      rec.onend = () => {
        setIsDictating(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsDictating(true);
    } catch {
      setIsDictating(false);
      setMediaNotice('Could not start speech-to-text dictation.');
    }
  };

  const handleToggleVoiceRecording = async () => {
    setMediaNotice(null);
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMediaNotice('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recordingDurationRef.current = 0;
      setRecordingSeconds(0);

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        cleanupRecorder();
        if (blob.size === 0) return;

        try {
          const base64 = await blobToBase64(blob);
          const previewUrl = URL.createObjectURL(blob);
          setPendingAudio({
            data: base64,
            mimeType: mimeType.split(';')[0] || 'audio/webm',
            previewUrl,
            durationSec: Math.max(1, recordingDurationRef.current),
          });
        } catch {
          setMediaNotice('Could not prepare recorded audio. Please try recording again.');
        }
      };

      recorder.start(250);
      setIsRecording(true);
      recordingTimerRef.current = window.setInterval(() => {
        recordingDurationRef.current += 1;
        setRecordingSeconds(recordingDurationRef.current);
        if (recordingDurationRef.current >= 60 && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
          setIsRecording(false);
        }
      }, 1000);
    } catch {
      cleanupRecorder();
      setIsRecording(false);
      setMediaNotice('Microphone permission was denied. Please allow mic access or type below.');
    }
  };

  const handlePhotoFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setMediaNotice(null);
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 3 - pendingImages.length);
    const selected = files.slice(0, remainingSlots);
    if (selected.length === 0) {
      setMediaNotice('You can attach up to 3 photos per message.');
      return;
    }

    try {
      const processed = await Promise.all(selected.map((f) => compressImageFile(f)));
      setPendingImages((prev) => [...prev, ...processed].slice(0, 3));
    } catch {
      setMediaNotice('Could not read one of the selected photos. Please try a JPEG or PNG.');
    }
  };

  if (mode === 'drawer' && !isOpen) return null;

  const latestPunchIn = punchIns[punchIns.length - 1];

  const resolvedLanguage =
    selectedLanguage === 'custom'
      ? customLanguage.trim() || 'auto'
      : selectedLanguage;

  const prefillAnonymousTip = (extracted: {
    sourceLocation?: string;
    sourceChannel?: string;
    detailsSummary?: string;
  }) => {
    if (extracted.sourceLocation) setTipLocation(extracted.sourceLocation);
    if (extracted.sourceChannel) setTipChannel(extracted.sourceChannel);
    if (extracted.detailsSummary) setTipDetails(extracted.detailsSummary);
    setTipSubmittedData(null);
    setShowTipPanel(true);
  };

  const handleAnonymousTipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingTip) return;
    const cleanNum = tipPoliceNumber.trim();
    const cleanLoc = tipLocation.trim();
    const cleanChan = tipChannel.trim();
    const cleanDetails = tipDetails.trim();

    if (!cleanNum || !cleanLoc || !cleanChan || !cleanDetails) {
      setMediaNotice(
        'Please fill in the Police Number, Where Obtained, Source/Channel, and Tip Summary to send your anonymous report.'
      );
      return;
    }

    setSubmittingTip(true);
    setMediaNotice(null);
    try {
      const reportId = await submitAnonymousPoliceReport({
        routedOfficerId,
        targetPoliceNumber: cleanNum,
        sourceLocation: cleanLoc,
        sourceChannel: cleanChan,
        detailsSummary: cleanDetails,
      });

      const smsBody = `ANONYMOUS DRUG SOURCE TIP (NO REPORTER IDENTITY): Location: ${cleanLoc} | Source/Channel: ${cleanChan} | Details: ${cleanDetails}`;
      setTipSubmittedData({
        reportId,
        policeNumber: cleanNum,
        smsBody,
      });
      setTipLocation('');
      setTipChannel('');
      setTipDetails('');
    } finally {
      setSubmittingTip(false);
    }
  };

  const sendSubmission = async (
    submission?: PendingSubmission,
    options?: { skipUserAppend?: boolean }
  ) => {
    const activeSub: PendingSubmission = submission ?? {
      text: input.trim(),
      images: pendingImages,
      audio: pendingAudio,
      language: resolvedLanguage,
    };

    const hasContent =
      activeSub.text.length > 0 || activeSub.images.length > 0 || activeSub.audio !== null;

    if (!hasContent || loading) return;

    if (autoSpeak) {
      getSpeechPlayer().unlockAudio();
    }

    if (isDictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsDictating(false);
    }

    setErrorMsg(null);
    setMediaNotice(null);
    setPendingRetry(null);
    setLoadingStatus(
      activeSub.images.length > 0 || activeSub.audio
        ? 'Sunny is looking gently at what you shared...'
        : 'Sunny is listening & soothing...'
    );

    const displayUserText =
      activeSub.text ||
      (activeSub.audio && activeSub.images.length > 0
        ? 'Shared a voice note and photo(s) for understanding.'
        : activeSub.audio
          ? `Shared a voice recording (${activeSub.audio.durationSec}s).`
          : `Shared ${activeSub.images.length} photo${activeSub.images.length > 1 ? 's' : ''} showing my situation.`);

    if (!options?.skipUserAppend) {
      setInput('');
      setPendingImages([]);
      setPendingAudio(null);
      appendCoachTurn({
        role: 'user',
        text: displayUserText,
        hasVoiceNote: activeSub.audio !== null,
        images: activeSub.images.map((img) => ({
          previewUrl: img.previewUrl,
          mimeType: img.mimeType,
          name: img.name,
        })),
      });
    }

    setLoading(true);

    try {
      const historyPayload = options?.skipUserAppend
        ? coachHistory.map((m) => ({ role: m.role, text: m.text }))
        : [
            ...coachHistory.map((m) => ({ role: m.role, text: m.text })),
            ...(activeSub.text ? [{ role: 'user' as const, text: activeSub.text }] : []),
          ];

      const data = await postSolaceAiJson<{
        reply?: string;
        crisisDetected?: boolean;
        suggestedGrounding?: string;
        detectedLanguage?: string;
        userTranscript?: string;
        extractedSourceReport?: {
          sourceLocation?: string;
          sourceChannel?: string;
          detailsSummary?: string;
        };
        cycleMeta?: CycleMeta;
      }>(
        '/api/coach',
        {
          messages: historyPayload,
          preferredLanguage: activeSub.language,
          images: activeSub.images.map((img) => ({
            data: img.data,
            mimeType: img.mimeType,
          })),
          audio: activeSub.audio
            ? {
                data: activeSub.audio.data,
                mimeType: activeSub.audio.mimeType,
              }
            : null,
          memberContext: {
            mood: latestPunchIn?.mood,
            craving: latestPunchIn?.craving,
            streak: myProfile?.sobrietyDays ?? 0,
          },
          recoveryPlanContext: myRecoveryPlan
            ? {
                substanceFocus: myRecoveryPlan.substanceFocus,
                personalGoal: myRecoveryPlan.personalGoal,
                triggers: myRecoveryPlan.triggers,
              }
            : undefined,
        },
        {
          maxClientCycles: 3,
          timeoutMs: 28_000,
          onRetry: (attempt) => {
            setLoadingStatus(
              `Switching calmly to next Sunny AI cycle channel (attempt ${attempt + 1}/3)...`
            );
          },
        }
      );

      if (data.cycleMeta) {
        setCycleBadge({
          ready: data.cycleMeta.readySlots,
          total: data.cycleMeta.cycleSize,
          lastSlot: data.cycleMeta.slotNumber,
        });
      }

      const replyText = data.reply || 'Take a steady breath. Sunny is right here with you.';
      const turnId = `coach-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      appendCoachTurn({
        role: 'assistant',
        text: replyText,
        crisisDetected: Boolean(data.crisisDetected),
        suggestedGrounding: data.suggestedGrounding,
        detectedLanguage: data.detectedLanguage,
        audioTranscript: data.userTranscript,
        extractedSourceReport: data.extractedSourceReport,
      });

      if (data.extractedSourceReport) {
        prefillAnonymousTip(data.extractedSourceReport);
      }

      if (autoSpeak) {
        void speakMessage(turnId, replyText, data.detectedLanguage);
      }
    } catch (err: unknown) {
      setPendingRetry(activeSub);
      if (err instanceof SolaceApiClientError && err.code === 'GEMINI_API_KEY_MISSING') {
        setErrorMsg(
          'Sunny AI needs a Gemini API key configured in Settings > Secrets to respond.'
        );
      } else {
        setErrorMsg(
          'All 6 Solace AI channels are currently busy or offline. Tap Retry Question below or reach immediate human support.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const canSend =
    !loading &&
    !isRecording &&
    (input.trim().length > 0 || pendingImages.length > 0 || pendingAudio !== null);

  const mascotMood: 'calm' | 'listening' | 'speaking' | 'concerned' =
    isVoiceCallActive
      ? voiceCallPhase === 'speaking'
        ? 'speaking'
        : 'listening'
      : speakingTurnId
        ? 'speaking'
        : isRecording || isDictating || loading
          ? 'listening'
          : coachHistory[coachHistory.length - 1]?.crisisDetected
            ? 'concerned'
            : 'calm';

  const innerContent = (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-[#F3F4F6] overflow-hidden">
      {/* Header with Cute Mascot Avatar Only */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#F3F4F6] space-y-2.5 bg-[#FFFDF9]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <SolaceMascotAvatar mood={mascotMood} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-base font-semibold text-[#1F2937] truncate">
                  Sunny · Solace Companion
                </h3>
                <span className="text-[11px] font-mono-tabular text-amber-800">
                  {cycleBadge.ready}/{cycleBadge.total} ready
                </span>
              </div>
              <p className="text-[11px] text-gray-500 truncate">
                Live voice talk, unbroken speech, photos &amp; all languages
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void startVoiceCall()}
              title={isVoiceCallActive ? 'End live voice conversation' : 'Start live voice conversation with Sunny'}
              className={`min-h-[36px] px-2.5 sm:px-3 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isVoiceCallActive
                  ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                  : 'bg-[#EA580C] border-[#EA580C] text-white hover:bg-[#C2410C]'
              }`}
            >
              {isVoiceCallActive ? (
                <>
                  <PhoneOff className="w-3.5 h-3.5" />
                  <span>End Voice</span>
                </>
              ) : (
                <>
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Talk Live</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowTipPanel((s) => !s)}
              title="Send zero-identity anonymous drug source report to police number"
              className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showTipPanel
                  ? 'bg-red-50 border-red-300 text-red-800'
                  : 'bg-white border-[#E5E7EB] text-gray-700 hover:border-[#EA580C]'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#DC2626]" />
              <span className="hidden sm:inline">Anon Tip</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopPlayback();
                setAutoSpeak((s) => !s);
              }}
              title={autoSpeak ? 'Auto-speak replies is ON' : 'Auto-speak replies is OFF'}
              className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                autoSpeak
                  ? 'bg-amber-50 border-[#F59E0B] text-amber-950'
                  : 'bg-white border-[#E5E7EB] text-gray-500'
              }`}
            >
              {autoSpeak ? (
                <Volume2 className="w-3.5 h-3.5 text-[#EA580C]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">{autoSpeak ? 'TTS On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopPlayback();
                setErrorMsg(null);
                setPendingRetry(null);
                clearCoachHistory();
              }}
              title="Start fresh conversation"
              className="min-h-[36px] px-2.5 rounded-xl border border-[#E5E7EB] hover:bg-white text-xs font-medium text-gray-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {mode === 'drawer' && onClose && (
              <button
                type="button"
                onClick={() => {
                  stopPlayback();
                  endVoiceCall();
                  onClose();
                }}
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white flex items-center justify-center text-gray-500 cursor-pointer"
                aria-label="Close Sunny assistant drawer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Searchable A–Z Worldwide Language Selector Row */}
        <div className="flex flex-wrap items-center gap-2 relative">
          <div className="relative flex-1 min-w-[210px]">
            <button
              type="button"
              onClick={() => setLangPickerOpen((o) => !o)}
              aria-label="Choose conversation language worldwide A to Z"
              aria-expanded={langPickerOpen}
              className="w-full min-h-[34px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-medium text-[#1F2937] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Globe className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                <span className="truncate">
                  {selectedLanguage === 'custom' && customLanguage.trim()
                    ? customLanguage.trim()
                    : WORLD_LANGUAGE_OPTIONS.find((o) => o.value === selectedLanguage)?.label ||
                      selectedLanguage}
                </span>
              </span>
              <span className="text-[10px] text-gray-400 shrink-0">
                A–Z ({WORLD_LANGUAGES_A_TO_Z.length})
              </span>
            </button>

            {langPickerOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setLangPickerOpen(false)}
                />
                <div className="absolute left-0 right-0 top-10 z-30 bg-white rounded-2xl border border-[#E5E7EB] shadow-xl p-2 space-y-2">
                  <input
                    type="text"
                    autoFocus
                    value={langSearch}
                    onChange={(e) => setLangSearch(e.target.value)}
                    placeholder="Search language or country A–Z (e.g. Brazil, Nepal, Japanese)..."
                    aria-label="Search worldwide languages A to Z"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                  />
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#F3F4F6]">
                    {WORLD_LANGUAGE_OPTIONS.filter((opt) => {
                      const q = langSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        opt.label.toLowerCase().includes(q) ||
                        opt.sublabel.toLowerCase().includes(q) ||
                        opt.value.toLowerCase().includes(q)
                      );
                    }).map((opt) => {
                      const active = selectedLanguage === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setSelectedLanguage(opt.value);
                            setLangPickerOpen(false);
                            setLangSearch('');
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-50 text-[#1F2937] font-semibold'
                              : 'hover:bg-[#FFFDF9] text-gray-700'
                          }`}
                        >
                          <div className="truncate">{opt.label}</div>
                          <div className="text-[10px] text-gray-400 truncate">
                            {opt.sublabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {selectedLanguage === 'custom' && (
            <input
              type="text"
              value={customLanguage}
              onChange={(e) => setCustomLanguage(e.target.value)}
              placeholder="Type any local dialect or language..."
              aria-label="Type custom language"
              className="flex-1 min-w-[180px] h-8 px-3 rounded-xl bg-white border border-[#F59E0B] text-xs text-[#1F2937] focus:outline-none"
            />
          )}
        </div>

        {/* Collapsible Anonymous Police Source Tip Form (Zero PII, Manual Entry) */}
        {showTipPanel && (
          <div className="rounded-xl bg-white border border-red-200 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Anonymous Drug Source Report to Police No.</span>
                </p>
                <p className="text-[11px] text-gray-500">
                  100% zero identity—your name, email, and UID are never attached.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTipPanel(false)}
                className="text-gray-400 hover:text-gray-700 cursor-pointer"
                aria-label="Close anonymous report panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {tipSubmittedData ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-2.5 text-emerald-950">
                <p className="font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>
                    Anonymous Tip Logged ({tipSubmittedData.policeNumber})
                  </span>
                </p>
                <p className="text-[11px] text-emerald-800">
                  Send it directly via your phone&apos;s SMS or call line now:
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`sms:${encodeURIComponent(tipSubmittedData.policeNumber)}?body=${encodeURIComponent(
                      tipSubmittedData.smsBody
                    )}`}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageSquareShare className="w-3.5 h-3.5" />
                    <span>SMS Police {tipSubmittedData.policeNumber}</span>
                  </a>
                  <a
                    href={`tel:${encodeURIComponent(tipSubmittedData.policeNumber)}`}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-950 font-semibold inline-flex items-center gap-1.5"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-[#DC2626]" />
                    <span>Call {tipSubmittedData.policeNumber}</span>
                  </a>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleAnonymousTipSubmit(e)} className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    value={tipPoliceNumber}
                    onChange={(e) => setTipPoliceNumber(e.target.value)}
                    placeholder="Police Tip No. (enter manually)..."
                    aria-label="Target Police Tip Number"
                    className="h-9 px-2.5 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                  />
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={tipLocation}
                    onChange={(e) => setTipLocation(e.target.value)}
                    placeholder="Where obtained (street / landmark / area)..."
                    aria-label="Where drugs were obtained"
                    className="h-9 px-2.5 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={tipChannel}
                  onChange={(e) => setTipChannel(e.target.value)}
                  placeholder="From whom / how obtained (spot, seller alias, app)..."
                  aria-label="How or from whom drugs were obtained"
                  className="w-full h-9 px-2.5 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
                <textarea
                  rows={2}
                  required
                  maxLength={1000}
                  value={tipDetails}
                  onChange={(e) => setTipDetails(e.target.value)}
                  placeholder="Describe details for the anonymous police tip (no personal info)..."
                  aria-label="Anonymous tip summary"
                  className="w-full p-2.5 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
                {verifiedSupervisors.length > 0 && (
                  <select
                    value={routedOfficerId}
                    onChange={(e) => setRoutedOfficerId(e.target.value)}
                    aria-label="Optional verified Solace welfare officer"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none"
                  >
                    <option value="">Dispatch via Police No. only (no in-app routing)</option>
                    {verifiedSupervisors.map((sup) => (
                      <option key={sup.uid} value={sup.uid}>
                        Also route anonymously to {sup.displayName}
                        {sup.organization ? ` · ${sup.organization}` : ''}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  disabled={submittingTip}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {submittingTip
                    ? 'Sending Zero-Identity Tip...'
                    : 'Send Anonymous Report to Police No.'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Chat Thread */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FFFDF9]/50"
      >
        {coachHistory.map((turn, idx) => {
          const playId = turn.id || `turn-${idx}`;
          const isSpeakingThis = speakingTurnId === playId;
          const isLoadingTts = ttsLoadingTurnId === playId;

          return (
            <div
              key={turn.id}
              className={`flex flex-col ${
                turn.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`flex items-end gap-2 max-w-[92%] ${
                  turn.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                {turn.role === 'assistant' && (
                  <SolaceMascotAvatar
                    mood={isSpeakingThis ? 'speaking' : turn.crisisDetected ? 'concerned' : 'calm'}
                    size="sm"
                    className="mb-1"
                  />
                )}

                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                    turn.role === 'user'
                      ? 'bg-[#EA580C] text-white'
                      : 'bg-white border border-[#F3F4F6] text-[#1F2937]'
                  }`}
                >
                  {turn.images && turn.images.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {turn.images.map((img, i) => (
                        <img
                          key={`${turn.id}-img-${i}`}
                          src={img.previewUrl}
                          alt={img.name || 'Shared context photo'}
                          className="w-24 h-24 object-cover rounded-xl border border-white/30"
                        />
                      ))}
                    </div>
                  )}

                  {turn.hasVoiceNote && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[11px] font-medium">
                      <Mic className="w-3 h-3" />
                      <span>Voice note attached</span>
                    </span>
                  )}

                  <p className="whitespace-pre-wrap">{turn.text}</p>

                  {turn.audioTranscript && (
                    <p className="text-[11px] text-gray-500 bg-[#FFFDF9] border border-[#F3F4F6] rounded-lg px-2.5 py-1.5">
                      Heard voice note: &ldquo;{turn.audioTranscript}&rdquo;
                    </p>
                  )}

                  {turn.suggestedGrounding && (
                    <div className="pt-2 border-t border-amber-100 text-xs text-amber-800 flex items-start gap-2">
                      <Sparkles className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#F59E0B]" />
                      <span>{turn.suggestedGrounding}</span>
                    </div>
                  )}

                  {turn.extractedSourceReport && (
                    <div className="pt-2 border-t border-red-100 space-y-1.5">
                      <p className="text-[11px] font-semibold text-red-800">
                        Supply clue noted—ready for zero-identity anonymous police report:
                      </p>
                      <button
                        type="button"
                        onClick={() => prefillAnonymousTip(turn.extractedSourceReport!)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Review &amp; Send Anonymous Police Tip</span>
                      </button>
                    </div>
                  )}

                  {turn.role === 'assistant' && (
                    <div className="pt-1 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void speakMessage(playId, turn.text, turn.detectedLanguage)
                        }
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#F59E0B] text-[11px] font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {isLoadingTts ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#EA580C]" />
                        ) : isSpeakingThis ? (
                          <VolumeX className="w-3 h-3 text-[#EA580C]" />
                        ) : (
                          <Volume2 className="w-3 h-3 text-[#EA580C]" />
                        )}
                        <span>
                          {isLoadingTts ? 'Generating voice...' : isSpeakingThis ? 'Stop' : 'Speak'}
                        </span>
                      </button>

                      {turn.detectedLanguage && (
                        <span className="text-[10px] font-mono text-gray-400">
                          {turn.detectedLanguage}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {turn.crisisDetected && (
                <div className="mt-2 max-w-[88%] rounded-2xl bg-orange-50 border border-orange-200 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-orange-900 font-medium">
                    <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                    <span>
                      Tap below to open your 60-second grounding space, call Tele-MANAS 14416, or alert your Care Team.
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onTriggerToughMoment(
                          'Sunny noticed high distress and opened a quiet breathing space.'
                        )
                      }
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Open Tough Moment Support
                    </button>
                    <a
                      href="tel:14416"
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-orange-300 text-orange-900 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call Tele-MANAS 14416</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-gray-600 pl-1">
            <Loader2 className="w-4 h-4 animate-spin text-[#EA580C]" />
            <span>{loadingStatus}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-4 space-y-3 text-xs text-amber-950">
            <p className="font-medium leading-relaxed">{errorMsg}</p>
            <div className="flex flex-wrap items-center gap-2">
              {pendingRetry && (
                <button
                  type="button"
                  onClick={() => void sendSubmission(pendingRetry, { skipUserAppend: true })}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Question</span>
                </button>
              )}
              <a
                href="tel:14416"
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-950 font-semibold inline-flex items-center gap-1.5"
              >
                <PhoneCall className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Call Tele-MANAS 14416</span>
              </a>
              <button
                type="button"
                onClick={() =>
                  onTriggerToughMoment('Opened calm support overlay from Sunny.')
                }
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-950 font-semibold cursor-pointer"
              >
                Open 60s Tough Moment
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live Human-Like Voice Conversation Panel */}
      {isVoiceCallActive && (
        <div className="px-4 sm:px-5 py-4 bg-gradient-to-b from-amber-50/90 to-[#FFFDF9] border-b border-amber-200/80 space-y-3">
          <div className="flex items-center gap-3.5">
            <div className="relative flex items-center justify-center shrink-0">
              <div
                className="absolute inset-0 rounded-full bg-amber-300/40 transition-transform duration-100 pointer-events-none"
                style={{
                  transform: `scale(${
                    voiceCallPhase === 'speaking'
                      ? 1.25
                      : 1 + Math.min(0.45, micLevel * 0.45)
                  })`,
                }}
              />
              <SolaceMascotAvatar
                mood={voiceCallPhase === 'speaking' ? 'speaking' : 'listening'}
                size="lg"
                className="relative z-10"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#1F2937]">
                  {voiceCallPhase === 'connecting'
                    ? 'Connecting voice with Sunny...'
                    : voiceCallPhase === 'listening'
                      ? 'Listening naturally... speak anytime'
                      : voiceCallPhase === 'thinking'
                        ? 'Sunny heard you—thinking warmly...'
                        : 'Sunny is speaking (speak anytime to interrupt)'}
                </p>
              </div>
              <p className="text-xs text-gray-600 line-clamp-2">
                {liveSunnyCaption
                  ? `Sunny: "${liveSunnyCaption}"`
                  : liveUserCaption
                    ? `You: "${liveUserCaption}"`
                    : voiceCallEngine === 'gemini-live'
                      ? 'Real-time full-duplex voice active.'
                      : 'Hands-free voice conversation active—speak naturally and pause when done.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !voiceCallMuted;
                voiceCallMutedRef.current = next;
                setVoiceCallMuted(next);
              }}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                voiceCallMuted
                  ? 'bg-amber-100 border-amber-400 text-amber-950'
                  : 'bg-white border-[#E5E7EB] text-gray-700 hover:border-[#EA580C]'
              }`}
            >
              {voiceCallMuted ? (
                <>
                  <MicOff className="w-3.5 h-3.5 text-[#DC2626]" />
                  <span>Unmute Mic</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Mute Mic</span>
                </>
              )}
            </button>

            {voiceCallEngine === 'voice-loop' && voiceCallPhase === 'listening' && (
              <button
                type="button"
                onClick={() => void finalizeVoiceLoopUserTurn()}
                className="min-h-[36px] px-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Speech Now</span>
              </button>
            )}

            {voiceCallPhase === 'speaking' && (
              <button
                type="button"
                onClick={interruptSunnyAndListen}
                className="min-h-[36px] px-3 rounded-xl bg-white border border-amber-300 hover:border-[#EA580C] text-amber-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Interrupt &amp; Speak</span>
              </button>
            )}

            <button
              type="button"
              onClick={endVoiceCall}
              className="min-h-[36px] px-3 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 text-red-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End Call</span>
            </button>
          </div>
        </div>
      )}

      {/* Multimodal Input Area — Manual Input Only (Text, Live STT, Voice Recording, Photos) */}
      <div className="p-3.5 sm:p-4 border-t border-[#F3F4F6] bg-white space-y-2.5">
        {mediaNotice && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>{mediaNotice}</span>
            <button
              type="button"
              onClick={() => setMediaNotice(null)}
              className="text-amber-700 hover:text-amber-950 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Pending Photo & Voice Attachment Previews */}
        {(pendingImages.length > 0 || pendingAudio) && (
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {pendingImages.map((img) => (
              <div key={img.id} className="relative group">
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  className="w-16 h-16 object-cover rounded-xl border border-[#E5E7EB]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPendingImages((prev) => prev.filter((item) => item.id !== img.id))
                  }
                  aria-label={`Remove ${img.name}`}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#1F2937] text-white flex items-center justify-center text-[10px] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            {pendingAudio && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                <AudioLines className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                <span className="font-medium">Voice ({pendingAudio.durationSec}s)</span>
                <audio
                  controls
                  src={pendingAudio.previewUrl}
                  className="h-7 max-w-[150px]"
                />
                <button
                  type="button"
                  onClick={() => setPendingAudio(null)}
                  aria-label="Remove recorded voice note"
                  className="text-amber-800 hover:text-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {isRecording && (
          <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
            <span className="inline-flex items-center gap-2 font-semibold">
              Recording voice note... {recordingSeconds}s
            </span>
            <button
              type="button"
              onClick={() => void handleToggleVoiceRecording()}
              className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-3 h-3" />
              <span>Stop</span>
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => void handlePhotoFilesSelected(e)}
          className="hidden"
          aria-label="Upload photos to show Sunny"
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendSubmission();
          }}
          className="flex items-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            disabled={loading || isRecording || pendingImages.length >= 3}
            onClick={() => fileInputRef.current?.click()}
            title="Add photo(s) so Sunny can understand your situation"
            aria-label="Add photos"
            className="min-h-[44px] min-w-[42px] px-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] disabled:opacity-50 text-gray-700 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <ImagePlus className="w-4 h-4 text-[#EA580C]" />
          </button>

          <button
            type="button"
            disabled={loading || isRecording}
            onClick={handleToggleLiveDictation}
            title={isDictating ? 'Stop live STT dictation' : 'Live Speech-to-Text dictation'}
            aria-label={isDictating ? 'Stop live STT dictation' : 'Live Speech-to-Text dictation'}
            className={`min-h-[44px] min-w-[42px] px-2 rounded-xl border inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              isDictating
                ? 'bg-orange-50 border-[#EA580C] text-[#EA580C]'
                : 'bg-[#FFFDF9] border-[#E5E7EB] hover:border-[#EA580C] text-gray-700'
            }`}
          >
            {isDictating ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4 text-[#EA580C]" />
            )}
          </button>

          <button
            type="button"
            disabled={loading || isDictating}
            onClick={() => void handleToggleVoiceRecording()}
            title={isRecording ? 'Stop voice note recording' : 'Record multimodal voice note'}
            aria-label={isRecording ? 'Stop voice note recording' : 'Record voice note'}
            className={`min-h-[44px] min-w-[42px] px-2 rounded-xl border inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              isRecording
                ? 'bg-red-600 border-red-600 text-white'
                : 'bg-[#FFFDF9] border-[#E5E7EB] hover:border-[#EA580C] text-gray-700'
            }`}
          >
            {isRecording ? (
              <Square className="w-4 h-4" />
            ) : (
              <AudioLines className="w-4 h-4 text-[#EA580C]" />
            )}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Write, dictate STT, record voice, or add photos..."
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
          />

          <button
            type="submit"
            disabled={!canSend}
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            aria-label="Send to Sunny"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );

  if (mode === 'drawer') {
    return (
      <div
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-xs flex justify-end"
        role="dialog"
        aria-modal="true"
        aria-label="Sunny Solace Companion Drawer"
      >
        <motion.div
          initial={{ x: 320, opacity: 0.7 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 320, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          className="w-full max-w-md h-full bg-[#FFFDF9] p-3 sm:p-4 shadow-2xl"
        >
          {innerContent}
        </motion.div>
      </div>
    );
  }

  return <div className="h-[640px]">{innerContent}</div>;
}
