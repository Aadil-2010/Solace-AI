import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BookOpen,
  CloudRain,
  Headphones,
  Loader2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  Waves,
  Wind,
} from 'lucide-react';
import { solaceAudio, type AmbientSoundType } from '../utils/audioEngine';
import { postSolaceAiJson, SolaceApiClientError } from '../utils/solaceApi';

interface MindfulnessTabProps {
  onOpenToughMoment: (banner?: string) => void;
}

type MindfulnessSection = 'sound-meditation' | 'craving-relief' | 'ai-class';

interface ClassTurn {
  id: string;
  role: 'user' | 'assistant';
  guidance: string;
  practiceStep?: string;
  reflectionPrompt?: string;
  crisisDetected?: boolean;
}

const SOUND_OPTIONS: Array<{
  id: AmbientSoundType;
  label: string;
  detail: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'white',
    label: 'White Noise',
    detail: 'Filtered soft white noise to quiet racing thoughts',
    Icon: Wind,
  },
  {
    id: 'binaural-alpha',
    label: 'Alpha Binaural (10 Hz)',
    detail: '200 Hz / 210 Hz stereo waves for calm alertness',
    Icon: Headphones,
  },
  {
    id: 'binaural-theta',
    label: 'Theta Binaural (6 Hz)',
    detail: '200 Hz / 206 Hz deep meditative craving relief',
    Icon: Radio,
  },
  {
    id: 'rain',
    label: 'Warm Rain',
    detail: 'Gentle synthesized rainfall with soft droplets',
    Icon: CloudRain,
  },
  {
    id: 'brown',
    label: 'Brown Noise',
    detail: 'Deep low-frequency grounding warmth',
    Icon: Waves,
  },
];

const CLASS_MODULES = [
  { index: 0, title: '01. Arrival & Nervous System Reset', mins: '0–5m' },
  { index: 1, title: '02. Craving & Trigger Mapping', mins: '5–13m' },
  { index: 2, title: '03. CBT Thought Reframing', mins: '13–23m' },
  { index: 3, title: '04. Safety Plan & Closing Breath', mins: '23–30m' },
];

const URGE_SURF_STAGES = [
  {
    title: '1. Notice Without Fighting',
    prompt:
      'Locate where the craving lives in your body—chest, throat, jaw, or stomach. Name the sensation temperature or tightness without labeling it good or bad.',
  },
  {
    title: '2. Ride the Crest',
    prompt:
      'Imagine the urge as an ocean swell. Stay with one slow 4-second inhale and 6-second exhale as the wave reaches its peak.',
  },
  {
    title: '3. Watch It Recede',
    prompt:
      'Every biological craving peaks and drops when un-fed. Feel your shoulders soften as the intensity gradually loosens its grip.',
  },
];

export function MindfulnessTab({ onOpenToughMoment }: MindfulnessTabProps) {
  const [section, setSection] = useState<MindfulnessSection>('sound-meditation');

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
  }, [section]);

  // 30-Minute Video-less Meditation Timer & Audio
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(30 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [activeSound, setActiveSound] = useState<AmbientSoundType | null>(null);
  const [volume, setVolume] = useState(0.35);
  const [breathTick, setBreathTick] = useState(0);

  // Craving Relief Urge Surfing stage
  const [urgeStage, setUrgeStage] = useState(0);

  // 30-Min Gemini AI Therapist Class
  const [classRunning, setClassRunning] = useState(false);
  const [classSecondsElapsed, setClassSecondsElapsed] = useState(0);
  const [moduleIndex, setModuleIndex] = useState(0);
  const [classTurns, setClassTurns] = useState<ClassTurn[]>([]);
  const [classInput, setClassInput] = useState('');
  const [classLoading, setClassLoading] = useState(false);
  const [classError, setClassError] = useState<string | null>(null);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setBreathTick((t) => t + 1);
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setIsRunning(false);
          solaceAudio.stopAmbient();
          setActiveSound(null);
          solaceAudio.playSoftChime(528);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    if (!classRunning) return;
    const id = window.setInterval(() => {
      setClassSecondsElapsed((s) => Math.min(30 * 60, s + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [classRunning]);

  useEffect(() => {
    return () => {
      solaceAudio.stopAmbient();
    };
  }, []);

  const toggleSound = (type: AmbientSoundType) => {
    if (activeSound === type) {
      solaceAudio.stopAmbient();
      setActiveSound(null);
    } else {
      solaceAudio.startAmbient(type, volume);
      setActiveSound(type);
    }
  };

  const handleVolumeChange = (next: number) => {
    setVolume(next);
    if (activeSound) {
      solaceAudio.setVolume(next);
    }
  };

  const selectDuration = (mins: number) => {
    setIsRunning(false);
    setDurationMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const formatClock = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = (totalSeconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  // Guided Deep Breathing Cycle: 4s Inhale, 4s Hold, 6s Exhale, 2s Rest = 16s
  const cyclePos = breathTick % 16;
  const breathPhase =
    cyclePos < 4
      ? { label: 'Inhale deeply', sub: `${4 - cyclePos}s`, scale: 1.28 }
      : cyclePos < 8
        ? { label: 'Hold gently', sub: `${8 - cyclePos}s`, scale: 1.28 }
        : cyclePos < 14
          ? { label: 'Exhale slowly', sub: `${14 - cyclePos}s`, scale: 0.88 }
          : { label: 'Quiet rest', sub: `${16 - cyclePos}s`, scale: 0.88 };

  const callRecoveryClass = async (idx: number, userMsg?: string) => {
    if (classLoading) return;
    setClassError(null);
    setClassLoading(true);
    setClassRunning(true);

    if (userMsg?.trim()) {
      setClassTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', guidance: userMsg.trim() },
      ]);
      setClassInput('');
    }

    try {
      const historyPayload = classTurns.map((t) => ({
        role: t.role,
        text: t.guidance,
      }));

      const data = await postSolaceAiJson<{
        guidance?: string;
        practiceStep?: string;
        reflectionPrompt?: string;
        crisisDetected?: boolean;
      }>(
        '/api/mindfulness/class',
        {
          moduleIndex: idx,
          elapsedMinutes: Math.floor(classSecondsElapsed / 60),
          userMessage: userMsg,
          history: historyPayload,
        },
        { maxClientCycles: 3, timeoutMs: 26_000 }
      );

      setClassTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          guidance: data.guidance || 'Take one steady breath with me.',
          practiceStep: data.practiceStep,
          reflectionPrompt: data.reflectionPrompt,
          crisisDetected: Boolean(data.crisisDetected),
        },
      ]);
    } catch (err: unknown) {
      if (err instanceof SolaceApiClientError && err.code === 'GEMINI_API_KEY_MISSING') {
        setClassError(
          'Solace Therapist AI needs a Gemini API key configured in Settings > Secrets.'
        );
      } else {
        setClassError(
          'All 6 AI facilitator channels are temporarily busy. Please tap Guide Current Module to retry.'
        );
      }
    } finally {
      setClassLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#EA580C]">Audio-First Nervous System Care</p>
          <h2 className="font-display text-2xl font-bold text-[#1F2937]">
            Mindfulness &amp; Recovery Studio
          </h2>
        </div>

        {/* Sub-navigation segmented buttons */}
        <div className="inline-flex p-1 bg-white border border-[#F3F4F6] rounded-xl gap-1 overflow-x-auto">
          {(
            [
              { id: 'sound-meditation', label: '30m Sound Meditation' },
              { id: 'craving-relief', label: 'Craving Relief' },
              { id: 'ai-class', label: '30m AI Therapist Class' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                section === item.id
                  ? 'bg-[#EA580C] text-white'
                  : 'text-gray-600 hover:text-[#1F2937]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: Video-less Sound-Based 30-Minute Meditation */}
      {section === 'sound-meditation' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          {/* Breathing & 30-Min Timer Card */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-6 sm:p-8 flex flex-col items-center text-center space-y-6">
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="text-left">
                <p className="text-xs font-medium text-gray-500">
                  Video-less Guided Deep Breathing
                </p>
                <h3 className="font-display text-lg font-semibold text-[#1F2937]">
                  {durationMinutes}-Minute Sound Session
                </h3>
              </div>

              <div className="inline-flex items-center gap-1 bg-[#FFFDF9] border border-[#F3F4F6] p-1 rounded-xl">
                {[10, 20, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectDuration(m)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      durationMinutes === m
                        ? 'bg-amber-100 text-[#EA580C]'
                        : 'text-gray-500 hover:text-[#1F2937]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            {/* Animated Golden Breathing Sun */}
            <div className="relative flex items-center justify-center w-60 h-60 my-2">
              <motion.div
                animate={{ scale: isRunning ? breathPhase.scale : 1 }}
                transition={{ duration: 3.6, ease: 'easeInOut' }}
                className="absolute inset-4 rounded-full bg-gradient-to-br from-amber-200/45 to-orange-200/30"
              />
              <motion.div
                animate={{ scale: isRunning ? breathPhase.scale * 0.9 : 1 }}
                transition={{ duration: 3.6, ease: 'easeInOut' }}
                className="relative w-40 h-40 rounded-full bg-gradient-to-b from-[#FBBF24] to-[#EA580C] shadow-lg shadow-orange-500/20 flex flex-col items-center justify-center text-white"
              >
                <span className="font-display text-sm font-semibold">
                  {isRunning ? breathPhase.label : 'Ready'}
                </span>
                <span className="font-mono-tabular text-3xl font-bold mt-1">
                  {formatClock(secondsLeft)}
                </span>
                {isRunning && (
                  <span className="font-mono-tabular text-xs opacity-90 mt-0.5">
                    {breathPhase.sub}
                  </span>
                )}
              </motion.div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (!isRunning && !activeSound) {
                    solaceAudio.startAmbient('binaural-alpha', volume);
                    setActiveSound('binaural-alpha');
                  }
                  setIsRunning((r) => !r);
                }}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isRunning ? 'Pause Session' : 'Begin Meditation'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsRunning(false);
                  setSecondsLeft(durationMinutes * 60);
                  setBreathTick(0);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm font-medium text-gray-700 inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Web Audio Soundscape Mixer */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#F3F4F6] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1F2937]">
                  Web Audio Soundscapes
                </h3>
                <p className="text-xs text-gray-500">
                  Pure browser synthesis · Headphones recommended for binaural beats
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[#EA580C]" />
                <input
                  type="range"
                  min={0.05}
                  max={0.75}
                  step={0.05}
                  value={volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="Meditation audio volume"
                  className="w-20 solace-slider"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {SOUND_OPTIONS.map(({ id, label, detail, Icon }) => {
                const playing = activeSound === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleSound(id)}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                      playing
                        ? 'bg-amber-50 border-[#F59E0B] text-[#1F2937]'
                        : 'bg-[#FFFDF9] border-[#F3F4F6] hover:border-[#F59E0B] text-gray-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          playing ? 'bg-[#EA580C] text-white' : 'bg-white text-[#EA580C]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{label}</p>
                        <p className="text-xs text-gray-500 truncate">{detail}</p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#EA580C] shrink-0">
                      {playing ? 'Playing' : 'Play'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>
      )}

      {/* SECTION 2: Craving-Resolution Meditation ("Urge Surfing") */}
      {section === 'craving-relief' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white rounded-2xl border border-[#F3F4F6] p-6 sm:p-8 max-w-3xl mx-auto space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#EA580C]">Somatic Urge Surfing</p>
              <h3 className="font-display text-xl font-bold text-[#1F2937]">
                Craving-Resolution Meditation
              </h3>
            </div>
            <button
              type="button"
              onClick={() => toggleSound('binaural-theta')}
              className={`min-h-[40px] px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                activeSound === 'binaural-theta'
                  ? 'bg-amber-50 border-[#F59E0B] text-[#1F2937]'
                  : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-700'
              }`}
            >
              <Headphones className="w-4 h-4 text-[#EA580C]" />
              <span>
                {activeSound === 'binaural-theta'
                  ? 'Pause 6 Hz Theta Tone'
                  : 'Play 6 Hz Theta Craving Tone'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {URGE_SURF_STAGES.map((st, idx) => (
              <button
                key={st.title}
                type="button"
                onClick={() => {
                  setUrgeStage(idx);
                  solaceAudio.playSoftChime(528);
                }}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  urgeStage === idx
                    ? 'bg-amber-50/70 border-[#EA580C]'
                    : 'bg-[#FFFDF9] border-[#F3F4F6] hover:border-[#F59E0B]'
                }`}
              >
                <p className="font-display text-sm font-semibold text-[#1F2937]">{st.title}</p>
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-[#FFFDF9] border border-[#F3F4F6] p-6 space-y-4">
            <h4 className="font-display text-lg font-semibold text-[#1F2937]">
              {URGE_SURF_STAGES[urgeStage].title}
            </h4>
            <p className="text-base text-gray-700 leading-relaxed">
              {URGE_SURF_STAGES[urgeStage].prompt}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setUrgeStage((s) => (s + 1) % URGE_SURF_STAGES.length)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
              >
                Next Wave Stage
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenToughMoment('Opened from Craving-Resolution Meditation.')
                }
                className="text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer"
              >
                Still intense? Open 60s Tough Moment Reset
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* SECTION 3: 30-Minute Gemini AI Therapist Recovery Class */}
      {section === 'ai-class' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          {/* Curriculum & 30-Min Progress Sidebar */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#EA580C]" />
                <h3 className="font-display text-base font-semibold text-[#1F2937]">
                  30-Min Recovery Class
                </h3>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-[#EA580C]">
                {formatClock(classSecondsElapsed)} / 30:00
              </span>
            </div>

            <p className="text-xs text-gray-500 leading-relaxed">
              Guided live by Gemini AI Therapist across four evidence-based CBT and nervous
              system modules.
            </p>

            <div className="space-y-2">
              {CLASS_MODULES.map((mod) => {
                const active = moduleIndex === mod.index;
                return (
                  <button
                    key={mod.index}
                    type="button"
                    onClick={() => {
                      setModuleIndex(mod.index);
                      void callRecoveryClass(mod.index);
                    }}
                    className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-50 border-[#F59E0B] text-[#1F2937]'
                        : 'bg-[#FFFDF9] border-[#F3F4F6] hover:border-[#F59E0B] text-gray-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{mod.title}</span>
                      <span className="font-mono-tabular text-gray-500">{mod.mins}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void callRecoveryClass(moduleIndex)}
              disabled={classLoading}
              className="w-full min-h-[44px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {classTurns.length === 0 ? 'Start 30-Minute Class' : 'Guide Current Module'}
            </button>
          </div>

          {/* Interactive AI Therapist Class Thread */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#F3F4F6] flex flex-col h-[560px] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F3F4F6] bg-[#FFFDF9] flex items-center justify-between">
              <div>
                <h4 className="font-display text-sm font-semibold text-[#1F2937]">
                  {CLASS_MODULES[moduleIndex].title}
                </h4>
                <p className="text-xs text-gray-500">
                  Interactive Gemini AI Therapist Facilitator
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClassRunning((r) => !r)}
                className="min-h-[36px] px-3 rounded-lg border border-[#E5E7EB] bg-white text-xs font-semibold text-gray-700 cursor-pointer"
              >
                {classRunning ? 'Pause Timer' : 'Resume Timer'}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#FFFDF9]/50">
              {classTurns.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
                  <Sparkles className="w-8 h-8 text-[#F59E0B]" />
                  <p className="text-sm font-semibold text-[#1F2937]">
                    Ready to begin your 30-minute guided recovery class
                  </p>
                  <p className="text-xs text-gray-500 leading-relaxed">
                    Click &ldquo;Start 30-Minute Class&rdquo; or pick any module on the left to
                    begin interactive CBT guidance with Gemini.
                  </p>
                </div>
              )}

              {classTurns.map((t) => (
                <div
                  key={t.id}
                  className={`flex flex-col ${
                    t.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl p-4 text-sm space-y-2.5 ${
                      t.role === 'user'
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-white border border-[#F3F4F6] text-[#1F2937]'
                    }`}
                  >
                    <p className="leading-relaxed">{t.guidance}</p>
                    {t.practiceStep && (
                      <div className="rounded-xl bg-[#FFFDF9] border border-amber-100 p-3 text-xs text-amber-900">
                        <strong>Micro-Practice:</strong> {t.practiceStep}
                      </div>
                    )}
                    {t.reflectionPrompt && (
                      <p className="text-xs font-medium text-[#EA580C]">
                        Reflection: {t.reflectionPrompt}
                      </p>
                    )}
                    {t.crisisDetected && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenToughMoment('Escalated from 30-Min AI Recovery Class.')
                        }
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#EA580C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Open Tough Moment Support</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {classLoading && (
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#EA580C]" />
                  <span>Facilitator is preparing your next step...</span>
                </div>
              )}

              {classError && (
                <div className="rounded-xl bg-red-50 border border-red-100 p-3 text-xs text-red-800">
                  {classError}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!classInput.trim()) return;
                void callRecoveryClass(moduleIndex, classInput);
              }}
              className="p-4 border-t border-[#F3F4F6] bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={classInput}
                onChange={(e) => setClassInput(e.target.value)}
                placeholder="Share your reflection or answer the prompt..."
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
              <button
                type="submit"
                disabled={classLoading || !classInput.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Respond</span>
              </button>
            </form>
          </div>
        </motion.div>
      )}
    </div>
  );
}
