import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Loader2,
  Lock,
  MessageSquareWarning,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useSolace } from '../store/solaceStore';
import type { RiskLevel } from '../types/solace';
import { postSolaceAiJson, SolaceApiClientError } from '../utils/solaceApi';

interface DeviceGuardDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onInterventionTriggered: (banner: string) => void;
}

export function DeviceGuardDrawer({
  isOpen,
  onClose,
  onInterventionTriggered,
}: DeviceGuardDrawerProps) {
  const { triggerDeviceGuardAlert } = useSolace();
  const [customMessage, setCustomMessage] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    riskLevel: RiskLevel;
    category: string;
    interventionGuidance: string;
    metadataSummary: string;
  } | null>(null);

  const runEvaluation = async (triggerType: 'app' | 'message', content: string) => {
    const trimmed = content.trim();
    if (!trimmed || evaluating) return;
    setErrorMsg(null);
    setEvaluating(true);

    try {
      const data = await postSolaceAiJson<{
        riskLevel?: RiskLevel;
        category?: string;
        interventionGuidance?: string;
        metadataSummary?: string;
      }>(
        '/api/guard/evaluate',
        { triggerType, content: trimmed },
        { maxClientCycles: 3, timeoutMs: 26_000 }
      );

      const result = {
        riskLevel: data.riskLevel ?? 'MODERATE',
        category: data.category ?? 'Behavioral Risk Pattern',
        interventionGuidance:
          data.interventionGuidance ??
          'Take sixty quiet seconds to breathe before reacting.',
        metadataSummary:
          data.metadataSummary ??
          'Edge screening flagged elevated relapse risk (private content never leaves device).',
      };

      setLastResult(result);

      await triggerDeviceGuardAlert({
        riskLevel: result.riskLevel,
        category: result.category,
        metadataSummary: result.metadataSummary,
      });

      onClose();
      onInterventionTriggered(
        `Device Guard (${result.riskLevel} Risk · ${result.category}): ${result.interventionGuidance}`
      );
    } catch (err: unknown) {
      if (err instanceof SolaceApiClientError && err.code === 'GEMINI_API_KEY_MISSING') {
        setErrorMsg(
          'Device Guard needs a Gemini API key configured in Settings > Secrets.'
        );
      } else {
        setErrorMsg(
          'Device Guard cycle slots are momentarily busy. Please tap again to screen.'
        );
      }
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-xs flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Test Screen and Message Guard"
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="w-full max-w-md h-full bg-[#FFFDF9] border-l border-[#F3F4F6] shadow-2xl flex flex-col"
          >
            <div className="px-6 py-4 bg-white border-b border-[#F3F4F6] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Screen &amp; Message Guard
                  </h3>
                  <p className="text-xs text-gray-500">
                    Edge screening · Zero raw text shared
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#FFFDF9] flex items-center justify-center text-gray-500 cursor-pointer"
                aria-label="Close Device Guard simulator"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="rounded-2xl bg-white border border-[#F3F4F6] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Privacy-First Architecture</span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Relapse risk is evaluated ephemerally and immediately opens a Pause
                  &amp; Breathe overlay. Only a generalized metadata risk flag (tier,
                  category, timestamp) is visible to your assigned care team—never raw
                  private messages.
                </p>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-medium text-gray-500">
                  Test trigger scenarios
                </p>

                <button
                  type="button"
                  disabled={evaluating}
                  onClick={() =>
                    void runEvaluation(
                      'app',
                      'Opened restricted app: Burner Chat / Dark-Market App'
                    )
                  }
                  className="w-full min-h-[52px] p-4 rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-left flex items-start gap-3 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Smartphone className="w-5 h-5 text-[#EA580C] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#1F2937]">
                      Simulate Restricted App Launch
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Burner Chat / Dark-Market App
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={evaluating}
                  onClick={() =>
                    void runEvaluation(
                      'message',
                      'Got the stuff ready, meet tonight at 10'
                    )
                  }
                  className="w-full min-h-[52px] p-4 rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-left flex items-start gap-3 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <MessageSquareWarning className="w-5 h-5 text-[#EA580C] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#1F2937]">
                      Simulate Suspicious Substance Message
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      &ldquo;Got the stuff ready, meet tonight at 10&rdquo;
                    </p>
                  </div>
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runEvaluation('message', customMessage);
                }}
                className="space-y-3 pt-2 border-t border-[#F3F4F6]"
              >
                <label
                  htmlFor="custom-guard-input"
                  className="block text-xs font-medium text-gray-700"
                >
                  Custom message screening test
                </label>
                <textarea
                  id="custom-guard-input"
                  rows={3}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="Enter any incoming text or app event to evaluate..."
                  className="w-full rounded-xl bg-white border border-[#E5E7EB] p-3 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
                <button
                  type="submit"
                  disabled={evaluating || !customMessage.trim()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {evaluating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Screening Risk Signals...</span>
                    </>
                  ) : (
                    <span>Evaluate Custom Message</span>
                  )}
                </button>
              </form>

              {errorMsg && (
                <div className="rounded-xl bg-red-50 border border-red-100 p-3 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}

              {lastResult && (
                <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4 space-y-1.5 text-xs">
                  <p className="font-semibold text-amber-900">
                    Last Flag: {lastResult.riskLevel} · {lastResult.category}
                  </p>
                  <p className="text-amber-800">{lastResult.metadataSummary}</p>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
