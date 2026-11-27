import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  CloudRain,
  Copy,
  ExternalLink,
  MessageSquareHeart,
  PhoneCall,
  PhoneForwarded,
  ShieldAlert,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { useSolace } from '../store/solaceStore';
import { solaceAudio, type AmbientSoundType } from '../utils/audioEngine';

interface ToughMomentOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  initialBanner?: string;
}

const PHASES = [
  { label: 'Inhale slowly', seconds: 4, targetScale: 1.32 },
  { label: 'Hold gently', seconds: 4, targetScale: 1.32 },
  { label: 'Exhale softly', seconds: 4, targetScale: 0.88 },
  { label: 'Rest empty', seconds: 4, targetScale: 0.88 },
] as const;

export function ToughMomentOverlay({
  isOpen,
  onClose,
  initialBanner,
}: ToughMomentOverlayProps) {
  const { triggerToughMomentEscalation } = useSolace();
  const [remainingTotal, setRemainingTotal] = useState(60);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [soundType, setSoundType] = useState<AmbientSoundType | null>(null);
  const [volume, setVolume] = useState(0.35);
  const [escalated, setEscalated] = useState(false);

  // Tele-MANAS Instant Message Composer
  const [showSmsComposer, setShowSmsComposer] = useState(false);
  const [smsBody, setSmsBody] = useState('');
  const [copiedHelpline, setCopiedHelpline] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      solaceAudio.stopAmbient();
      setSoundType(null);
      return;
    }
    setRemainingTotal(60);
    setElapsedSeconds(0);
    setEscalated(false);
    setShowSmsComposer(false);
    setCopiedHelpline(false);

    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setRemainingTotal((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => {
      window.clearInterval(timer);
      solaceAudio.stopAmbient();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const cyclePos = elapsedSeconds % 16;
  const phaseIndex = Math.floor(cyclePos / 4);
  const phase = PHASES[phaseIndex] ?? PHASES[0];
  const phaseRemaining = 4 - (cyclePos % 4);

  const toggleSound = (type: AmbientSoundType) => {
    if (soundType === type) {
      solaceAudio.stopAmbient();
      setSoundType(null);
    } else {
      solaceAudio.startAmbient(type, volume);
      setSoundType(type);
    }
  };

  const handleVolumeChange = (next: number) => {
    setVolume(next);
    if (soundType) {
      solaceAudio.setVolume(next);
    }
  };

  const handleEscalate = async () => {
    await triggerToughMomentEscalation(
      initialBanner
        ? `Escalated from Tough Moment overlay: ${initialBanner}`
        : undefined
    );
    solaceAudio.playSoftChime(528);
    setEscalated(true);
  };

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText('14416');
      setCopiedHelpline(true);
      window.setTimeout(() => setCopiedHelpline(false), 2500);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleClose = () => {
    solaceAudio.stopAmbient();
    setSoundType(null);
    onClose();
  };

  const smsHref = smsBody.trim()
    ? `sms:14416?body=${encodeURIComponent(smsBody.trim())}`
    : 'sms:14416';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-[#FFFDF9]/98 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Tough Moment and Immediate Crisis Support"
    >
      {/* Top Bar */}
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#EA580C]">
            Immediate Crisis &amp; De-Addiction Grounding
          </p>
          <h2 className="font-display text-xl font-bold text-[#1F2937]">
            Tough Moment Support
          </h2>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="min-h-[48px] min-w-[48px] rounded-full bg-white border border-[#E5E7EB] hover:border-gray-400 flex items-center justify-center text-gray-700 hover:text-[#1F2937] transition-colors cursor-pointer"
          aria-label="Close grounding overlay"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="max-w-2xl w-full mx-auto my-5 flex flex-col items-center text-center space-y-6">
        {initialBanner && (
          <div className="w-full rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
            {initialBanner}
          </div>
        )}

        {/* HIGHLY ACCESSIBLE TELE-MANAS IMMEDIATE CRISIS ACTION PANEL */}
        <section
          aria-label="Tele-MANAS Immediate Crisis Helpline"
          className="w-full rounded-2xl bg-white border-2 border-[#EA580C] p-5 sm:p-6 text-left space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937]">
                  Having a Mental Breakdown or Acute Crisis?
                </h3>
                <p className="text-xs sm:text-sm text-gray-600 mt-0.5 leading-relaxed">
                  Reach <strong>Tele-MANAS (24×7 National Helpline)</strong> immediately
                  for free, confidential mental health &amp; de-addiction counselor support.
                </p>
              </div>
            </div>
          </div>

          {/* Primary Large Accessible Crisis Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href="tel:14416"
              aria-label="Call Tele-MANAS immediately on 14416"
              className="min-h-[56px] px-5 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors"
            >
              <PhoneCall className="w-5 h-5 shrink-0" />
              <span>Call Tele-MANAS Now · 14416</span>
            </a>

            <button
              type="button"
              onClick={() => setShowSmsComposer((s) => !s)}
              aria-expanded={showSmsComposer}
              className="min-h-[56px] px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer"
            >
              <MessageSquareHeart className="w-5 h-5 shrink-0" />
              <span>Message Tele-MANAS</span>
            </button>
          </div>

          {/* Secondary Accessible Helpline Options */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href="tel:18008914416"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-2"
            >
              <PhoneCall className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Toll-Free: 1-800-891-4416</span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopyNumber()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedHelpline ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="text-emerald-700">Copied 14416</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-gray-500" />
                  <span>Copy 14416</span>
                </>
              )}
            </button>

            <a
              href="https://telemanas.mohfw.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Tele-MANAS Portal</span>
            </a>
          </div>

          {/* Interactive Crisis Message Drawer inside Tough Moment */}
          {showSmsComposer && (
            <div className="rounded-xl bg-[#FFFDF9] border border-amber-200 p-4 space-y-3">
              <p className="text-xs font-semibold text-[#1F2937]">
                Message Tele-MANAS (14416)
              </p>
              <textarea
                rows={2}
                value={smsBody}
                onChange={(e) => setSmsBody(e.target.value)}
                placeholder="Write what you are feeling right now to message Tele-MANAS..."
                aria-label="Crisis message text for Tele-MANAS"
                className="w-full rounded-xl bg-white border border-[#E5E7EB] p-3 text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={smsHref}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <MessageSquareHeart className="w-4 h-4" />
                  <span>Open SMS App to 14416</span>
                </a>
                <a
                  href="https://telemanas.mohfw.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Online Tele-MANAS Support</span>
                </a>
              </div>
            </div>
          )}
        </section>

        {/* 60-Second Box Breathing Pacer */}
        <div className="relative flex items-center justify-center w-52 h-52 sm:w-60 sm:h-60">
          <motion.div
            animate={{ scale: phase.targetScale }}
            transition={{ duration: 3.8, ease: 'easeInOut' }}
            className="absolute inset-4 rounded-full bg-gradient-to-br from-amber-200/45 to-orange-200/35"
          />
          <motion.div
            animate={{ scale: phase.targetScale * 0.92 }}
            transition={{ duration: 3.8, ease: 'easeInOut' }}
            className="relative w-36 h-36 sm:w-40 sm:h-40 rounded-full bg-gradient-to-b from-[#FBBF24] to-[#F97316] shadow-lg shadow-orange-500/20 flex flex-col items-center justify-center text-white"
          >
            <span className="font-display text-base sm:text-lg font-semibold tracking-tight">
              {phase.label}
            </span>
            <span className="font-mono-tabular text-2xl sm:text-3xl font-semibold mt-1">
              {phaseRemaining}s
            </span>
          </motion.div>
        </div>

        <div className="space-y-1">
          <p className="font-mono-tabular text-sm font-medium text-gray-600">
            {remainingTotal > 0
              ? `${remainingTotal}s remaining in 60s box breathing reset`
              : '60s cycle complete · Continue breathing as long as you need'}
          </p>
          <p className="text-xs text-gray-500">
            4s inhale · 4s hold · 4s exhale · 4s hold
          </p>
        </div>

        {/* Synthesized Calming Audio */}
        <div className="w-full bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-gray-600">
              Synthesized Calming Audio (On-Device)
            </span>
            <div className="flex items-center gap-2">
              {soundType ? (
                <Volume2 className="w-4 h-4 text-[#EA580C]" />
              ) : (
                <VolumeX className="w-4 h-4 text-gray-400" />
              )}
              <input
                type="range"
                min={0.05}
                max={0.75}
                step={0.05}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Ambient audio volume"
                className="w-24 solace-slider"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => toggleSound('rain')}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                soundType === 'rain'
                  ? 'bg-amber-50 border-[#F59E0B] text-[#1F2937]'
                  : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-700 hover:border-[#F59E0B]'
              }`}
            >
              <CloudRain className="w-4 h-4 text-[#EA580C]" />
              <span>{soundType === 'rain' ? 'Pause Warm Rain' : 'Play Warm Rain'}</span>
            </button>
            <button
              type="button"
              onClick={() => toggleSound('brown')}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                soundType === 'brown'
                  ? 'bg-amber-50 border-[#F59E0B] text-[#1F2937]'
                  : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-700 hover:border-[#F59E0B]'
              }`}
            >
              <Waves className="w-4 h-4 text-[#EA580C]" />
              <span>{soundType === 'brown' ? 'Pause Brown Noise' : 'Play Brown Noise'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Care Team Escalation Footer */}
      <div className="max-w-2xl w-full mx-auto pb-2">
        {escalated ? (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              <div className="text-left">
                <p className="text-sm font-semibold">Care Team Alert Dispatched</p>
                <p className="text-xs text-emerald-700">
                  Your assigned Doctor &amp; Welfare Officer have been notified of your
                  Tough Moment alert.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-emerald-900 cursor-pointer whitespace-nowrap"
            >
              Return
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white rounded-2xl border border-[#F3F4F6] p-4">
            <div className="text-center sm:text-left">
              <p className="text-sm font-semibold text-[#1F2937]">
                Also notify your Doctor &amp; Welfare Supervisor?
              </p>
              <p className="text-xs text-gray-500">
                Dispatches an urgent Tough Moment alert to your assigned care team.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleEscalate()}
              className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-xl bg-[#1F2937] hover:bg-black text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <PhoneForwarded className="w-4 h-4" />
              <span>Escalate to Care Team</span>
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
