import React, { useState } from 'react';
import { CheckCircle2, Sparkles, X } from 'lucide-react';

interface CbtReframerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
}

export function CbtReframerModal({
  isOpen,
  onClose,
  onComplete,
}: CbtReframerModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [triggerThought, setTriggerThought] = useState('');
  const [evidenceAgainst, setEvidenceAgainst] = useState('');
  const [groundedAction, setGroundedAction] = useState('');

  if (!isOpen) return null;

  const handleFinish = () => {
    onComplete();
    setStep(1);
    setTriggerThought('');
    setEvidenceAgainst('');
    setGroundedAction('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="3-Step CBT Thought Reframer"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#F3F4F6] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F3F4F6] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#EA580C]">Step {step} of 3</p>
            <h3 className="font-display text-lg font-semibold text-[#1F2937]">
              3-Step CBT Thought Reframer
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#FFFDF9] flex items-center justify-center text-gray-500 cursor-pointer"
            aria-label="Close reframer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-3">
              <label className="block text-sm font-medium text-[#1F2937]">
                1. What automatic thought or craving story is showing up right now?
              </label>
              <textarea
                rows={3}
                value={triggerThought}
                onChange={(e) => setTriggerThought(e.target.value)}
                placeholder='e.g., "Today was exhausting, just once will take the edge off."'
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3.5 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
                >
                  Next: Reality Check
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <label className="block text-sm font-medium text-[#1F2937]">
                2. What is one piece of evidence that contradicts that thought?
              </label>
              <textarea
                rows={3}
                value={evidenceAgainst}
                onChange={(e) => setEvidenceAgainst(e.target.value)}
                placeholder='e.g., "Yesterday I felt the same urge at 7pm and it faded after a 10-minute walk."'
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3.5 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-sm font-medium text-gray-600 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
                >
                  Next: Grounded Choice
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <label className="block text-sm font-medium text-[#1F2937]">
                3. Choose one small, kind action for the next 10 minutes.
              </label>
              <textarea
                rows={3}
                value={groundedAction}
                onChange={(e) => setGroundedAction(e.target.value)}
                placeholder='e.g., "Make warm chamomile tea and message my peer circle."'
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3.5 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-sm font-medium text-gray-600 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleFinish}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete CBT Quest</span>
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-[#F3F4F6] flex items-center gap-2 text-xs text-gray-500">
            <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Private cognitive exercise · Not shared externally</span>
          </div>
        </div>
      </div>
    </div>
  );
}
