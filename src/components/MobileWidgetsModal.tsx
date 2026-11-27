import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Flame,
  MessageCircle,
  Share,
  Smartphone,
  Wind,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { SolaceBirdIllustration } from './Solace3dCompanion';

export type WidgetPlatform = 'iphone' | 'android';
export type WidgetMood = 'celebrate' | 'nudge' | 'calm';

interface MobileWidgetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  streakDays: number;
  memberName: string;
  initialMood?: WidgetMood;
  onOpenSolaceBird: () => void;
  onOpenCalmWave: () => void;
  onFocusCheckIn: () => void;
}

export function MobileWidgetsModal({
  isOpen,
  onClose,
  streakDays,
  memberName,
  initialMood = 'celebrate',
  onOpenSolaceBird,
  onOpenCalmWave,
  onFocusCheckIn,
}: MobileWidgetsModalProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [platform, setPlatform] = useState<WidgetPlatform>(isAndroid ? 'android' : 'iphone');
  const [widgetMood, setWidgetMood] = useState<WidgetMood>(initialMood);
  const [copiedAction, setCopiedAction] = useState<string | null>(null);
  const [installSuccess, setInstallSuccess] = useState(false);

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://solace.app';

  const widgetCopy = useMemo(() => {
    if (widgetMood === 'nudge') {
      return {
        smallBadge: 'Check In',
        headline: 'Your streak is waiting!',
        body: `Hey ${memberName.split(' ')[0]}, tap to save your ${streakDays}-day streak.`,
        surfaceClass:
          platform === 'iphone'
            ? 'bg-gradient-to-br from-amber-950 via-slate-900 to-slate-950 border-amber-500/40'
            : 'bg-[#292018] border-[#664B2C]',
        accentText: 'text-amber-300',
      };
    }
    if (widgetMood === 'calm') {
      return {
        smallBadge: 'Calm Wave',
        headline: 'Craving passing soon',
        body: 'Breathe 4s in, 4s out. Talk to Solace Bird anytime.',
        surfaceClass:
          platform === 'iphone'
            ? 'bg-gradient-to-br from-sky-950 via-slate-900 to-slate-950 border-sky-500/40'
            : 'bg-[#172530] border-[#2C4B63]',
        accentText: 'text-sky-300',
      };
    }
    return {
      smallBadge: `${streakDays}d steady`,
      headline: `Day ${streakDays} Streak!`,
      body: 'Steady wings today. Tap to check in or talk with Solace Bird.',
      surfaceClass:
        platform === 'iphone'
          ? 'bg-gradient-to-br from-slate-900 via-slate-950 to-orange-950/60 border-orange-500/35'
          : 'bg-[#1E1B18] border-[#4A3728]',
      accentText: 'text-orange-300',
    };
  }, [widgetMood, memberName, streakDays, platform]);

  const copyShortcutUrl = async (action: 'solace-bird' | 'calm' | 'checkin') => {
    const url = `${originUrl}/?action=${action}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedAction(action);
      window.setTimeout(() => setCopiedAction(null), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleInstallClick = async () => {
    const ok = await install();
    if (ok) setInstallSuccess(true);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 14 }}
          className="bg-white rounded-3xl border border-[#E5E7EB] shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[92vh]"
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-[#F3F4F6] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-[#EA580C] border border-amber-200 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937] truncate">
                  Android &amp; iPhone Home Screen Widgets
                </h3>
                <p className="text-xs text-gray-500 truncate">
                  Pin expressive Solace Bird streak &amp; calm widgets directly to your phone
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close mobile widgets"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-gray-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {/* Platform & Widget State Switchers */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E5E7EB] rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setPlatform('iphone')}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    platform === 'iphone'
                      ? 'bg-[#1F2937] text-white'
                      : 'text-gray-600 hover:text-[#1F2937]'
                  }`}
                >
                  iPhone (iOS)
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform('android')}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    platform === 'android'
                      ? 'bg-[#EA580C] text-white'
                      : 'text-gray-600 hover:text-[#1F2937]'
                  }`}
                >
                  Android
                </button>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E5E7EB] rounded-xl self-start">
                {(
                  [
                    { id: 'celebrate', label: 'Steady Streak' },
                    { id: 'nudge', label: 'Reminder Nudge' },
                    { id: 'calm', label: 'Craving Calm' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setWidgetMood(m.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      widgetMood === m.id
                        ? 'bg-amber-100 text-[#92400E] font-semibold'
                        : 'text-gray-600 hover:text-[#1F2937]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Phone Home Screen Widget Showcase */}
            <div className="rounded-3xl bg-slate-950 p-5 sm:p-6 border border-slate-800 space-y-5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono-tabular">
                  {platform === 'iphone' ? 'iPhone Home Screen · iOS Widgets' : 'Android Home Screen · Material You Widgets'}
                </span>
                <span>Tap any widget to test</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                {/* 2x2 Square Streak Bird Widget */}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSolaceBird();
                  }}
                  className={`md:col-span-5 text-left border p-4 flex flex-col justify-between transition-transform hover:scale-[1.02] cursor-pointer ${
                    platform === 'iphone' ? 'rounded-[26px]' : 'rounded-[28px]'
                  } ${widgetCopy.surfaceClass}`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 font-mono-tabular">
                      <Flame className="w-3.5 h-3.5 text-orange-400" />
                      {streakDays} DAYS
                    </span>
                    <span className={`text-[11px] font-medium ${widgetCopy.accentText}`}>
                      {widgetCopy.smallBadge}
                    </span>
                  </div>

                  <div className="flex items-center justify-center py-2">
                    <SolaceBirdIllustration
                      mood={widgetMood}
                      darkSurface
                      className="w-28 h-28"
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-white font-semibold">
                    <span>Talk to Solace Bird</span>
                    <MessageCircle className="w-3.5 h-3.5 text-orange-400" />
                  </div>
                </button>

                {/* 4x2 Wide Interactive Widget */}
                <div
                  className={`md:col-span-7 border p-4 sm:p-5 flex flex-col justify-between gap-4 ${
                    platform === 'iphone' ? 'rounded-[26px]' : 'rounded-[28px]'
                  } ${widgetCopy.surfaceClass}`}
                >
                  <div className="flex items-center gap-4">
                    <div className="shrink-0">
                      <SolaceBirdIllustration
                        mood={widgetMood}
                        darkSurface
                        className="w-24 h-24"
                      />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-300">
                        <span className="font-semibold text-orange-300">Solace Bird</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{streakDays}d streak</span>
                      </div>
                      <h4 className="font-display text-lg font-bold text-white leading-snug">
                        {widgetCopy.headline}
                      </h4>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {widgetCopy.body}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSolaceBird();
                      }}
                      className="min-h-[42px] px-3 py-2 rounded-2xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Talk to Bird</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (widgetMood === 'nudge') {
                          onFocusCheckIn();
                        } else {
                          onOpenCalmWave();
                        }
                      }}
                      className="min-h-[42px] px-3 py-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Wind className="w-3.5 h-3.5 text-sky-300" />
                      <span>{widgetMood === 'nudge' ? 'Check In Now' : 'Calm Wave'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Android Shortcut Dock / iPhone Lock Screen Strip */}
              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/pwa-192x192.png"
                    alt="Solace Home Screen Icon"
                    className="w-11 h-11 rounded-2xl border border-slate-700"
                  />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Solace Home Screen App &amp; Quick Actions
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {platform === 'android'
                        ? 'Long-press the Solace icon on Android for Talk to Bird, Calm Wave & Check-In shortcuts.'
                        : 'Add to iPhone Home Screen in Safari or attach the shortcut URL to an iOS Widget.'}
                    </p>
                  </div>
                </div>

                {isInstalled || installSuccess ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Installed on Home Screen</span>
                  </span>
                ) : isInstallable ? (
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install on {isAndroid ? 'Android' : 'Device'}</span>
                  </button>
                ) : null}
              </div>
            </div>

            {/* Platform Setup Instructions + Copyable Widget Deep Links */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#FFFDF9] border border-[#E5E7EB] p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#1F2937]">
                  {platform === 'iphone'
                    ? 'Add to iPhone Home Screen (Safari)'
                    : 'Add to Android Home Screen & Shortcuts'}
                </p>
                {platform === 'iphone' ? (
                  <ol className="text-xs text-gray-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
                    <li>
                      Open Solace in <strong>Safari</strong> on your iPhone and tap{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1F2937]">
                        <Share className="w-3 h-3" /> Share
                      </span>.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong> for the Solace Bird icon.
                    </li>
                    <li>
                      For a one-tap Home/Lock Screen widget, copy a deep link on the right into Apple{' '}
                      <strong>Shortcuts</strong> or your preferred iOS widget launcher.
                    </li>
                  </ol>
                ) : (
                  <ol className="text-xs text-gray-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
                    <li>
                      Tap <strong>Install on Device</strong> above (or Chrome menu{' '}
                      <strong>Add to Home screen</strong>).
                    </li>
                    <li>
                      <strong>Long-press</strong> the Solace Bird icon on your Android home screen to pin{' '}
                      <em>Talk to Solace Bird</em> or <em>Calm Craving Wave</em> directly as 1×1 widgets.
                    </li>
                    <li>
                      Or copy a shortcut link on the right for KWGT / Android launcher widgets.
                    </li>
                  </ol>
                )}
                {isIOS && !isInstalled && (
                  <p className="text-[11px] font-medium text-[#EA580C]">
                    iPhone browser detected — Safari Share → Add to Home Screen is ready.
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-[#FFFDF9] border border-[#E5E7EB] p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#1F2937]">
                  One-Tap Widget Deep Links (iOS &amp; Android)
                </p>
                <div className="space-y-2">
                  {(
                    [
                      { id: 'solace-bird', label: 'Talk to Solace Bird' },
                      { id: 'calm', label: 'Calm Craving Wave' },
                      { id: 'checkin', label: 'Daily Safety Check-In' },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#F3F4F6] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1F2937]">{item.label}</p>
                        <p className="text-[11px] font-mono-tabular text-gray-500 truncate">
                          /?action={item.id}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyShortcutUrl(item.id)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedAction === item.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#EA580C]" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
