import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Circle,
  ClipboardList,
  Clock,
  Edit3,
  HeartHandshake,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatFirestoreTime, useSolace } from '../store/solaceStore';
import type { RecoveryMilestone, RecoveryScheduleItem } from '../types/solace';
import { postSolaceAiJson, SolaceApiClientError } from '../utils/solaceApi';
import { solaceAudio } from '../utils/audioEngine';

export function RecoveryPlanView({
  onOpenAiCoach,
}: {
  onOpenAiCoach?: () => void;
}) {
  const {
    myProfile,
    myRecoveryPlan,
    punchIns,
    saveRecoveryPlan,
    toggleRecoveryMilestone,
  } = useSolace();

  const [substanceFocus, setSubstanceFocus] = useState('');
  const [personalGoal, setPersonalGoal] = useState('');
  const [triggers, setTriggers] = useState('');
  const [preferredPoliceNumber, setPreferredPoliceNumber] = useState('');

  const [editing, setEditing] = useState(false);
  const [building, setBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!myRecoveryPlan) return;
    setSubstanceFocus(myRecoveryPlan.substanceFocus || '');
    setPersonalGoal(myRecoveryPlan.personalGoal || '');
    setTriggers(myRecoveryPlan.triggers || '');
    setPreferredPoliceNumber(myRecoveryPlan.preferredPoliceNumber || '');
  }, [
    myRecoveryPlan?.substanceFocus,
    myRecoveryPlan?.personalGoal,
    myRecoveryPlan?.triggers,
    myRecoveryPlan?.preferredPoliceNumber,
  ]);

  const latestPunchIn = punchIns[punchIns.length - 1];
  const showForm = !myRecoveryPlan || editing;

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(null);

    const cleanFocus = substanceFocus.trim();
    const cleanGoal = personalGoal.trim();
    const cleanTriggers = triggers.trim();
    const cleanPolice = preferredPoliceNumber.trim();

    if (!cleanFocus || !cleanGoal || !cleanTriggers) {
      setErrorMsg(
        'Please fill in your focus, personal goal, and triggers manually before building your plan.'
      );
      return;
    }

    setBuilding(true);
    try {
      const data = await postSolaceAiJson<{
        dailySchedule?: RecoveryScheduleItem[];
        cravingProtocol?: string[];
        weeklyMilestones?: RecoveryMilestone[];
        affirmation?: string;
      }>(
        '/api/recovery-plan',
        {
          substanceFocus: cleanFocus,
          personalGoal: cleanGoal,
          triggers: cleanTriggers,
          memberContext: {
            mood: latestPunchIn?.mood,
            craving: latestPunchIn?.craving,
            streak: myProfile?.sobrietyDays ?? 0,
          },
        },
        { maxClientCycles: 3, timeoutMs: 28_000 }
      );

      await saveRecoveryPlan({
        substanceFocus: cleanFocus,
        personalGoal: cleanGoal,
        triggers: cleanTriggers,
        preferredPoliceNumber: cleanPolice,
        dailySchedule: data.dailySchedule ?? [],
        cravingProtocol: data.cravingProtocol ?? [],
        weeklyMilestones: data.weeklyMilestones ?? [],
        affirmation:
          data.affirmation ||
          'One steady hour at a time, I protect my clarity and peace.',
      });

      solaceAudio.playSoftChime(587);
      setEditing(false);
      setSavedNotice('Personalised recovery plan built and saved.');
      window.setTimeout(() => setSavedNotice(null), 4000);
    } catch (err: unknown) {
      if (err instanceof SolaceApiClientError && err.code === 'GEMINI_API_KEY_MISSING') {
        setErrorMsg(
          'Recovery planner needs a Gemini API key in Settings > Secrets to generate your custom schedule.'
        );
      } else {
        setErrorMsg(
          'All 6 Solace AI planner slots are temporarily busy. Please tap Build Personalised Plan again.'
        );
      }
    } finally {
      setBuilding(false);
    }
  };

  const completedCount =
    myRecoveryPlan?.weeklyMilestones.filter((m) => m.completed).length ?? 0;
  const totalMilestones = myRecoveryPlan?.weeklyMilestones.length ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#EA580C]">
            Tailored De-Addiction &amp; Relapse Prevention Roadmap
          </p>
          <h2 className="font-display text-2xl font-bold text-[#1F2937]">
            Personalised Recovery Plan
          </h2>
        </div>

        {myRecoveryPlan && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>Update Plan Inputs</span>
          </button>
        )}
      </div>

      {savedNotice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Manual Plan Intake Form */}
      {showForm && (
        <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#EA580C]" />
                <h3 className="font-display text-base font-semibold text-[#1F2937]">
                  {myRecoveryPlan
                    ? 'Refine Your Recovery Plan'
                    : 'Create Your Personalised Recovery Plan'}
                </h3>
              </div>
              <p className="text-xs text-gray-500">
                Enter your own recovery focus, goals, and trigger windows below—Sunny and
                your care plan adapt directly to what you share.
              </p>
            </div>
            {myRecoveryPlan && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-xs font-medium text-gray-500 hover:text-[#1F2937] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleGeneratePlan(e)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="plan-substance-focus"
                  className="block text-xs font-medium text-gray-700 mb-1.5"
                >
                  What habit or substance are you stepping away from?
                </label>
                <input
                  id="plan-substance-focus"
                  type="text"
                  required
                  maxLength={120}
                  value={substanceFocus}
                  onChange={(e) => setSubstanceFocus(e.target.value)}
                  placeholder="Write manually in your own words..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
              </div>

              <div>
                <label
                  htmlFor="plan-police-number"
                  className="block text-xs font-medium text-gray-700 mb-1.5"
                >
                  Police Tip / Narcotics Helpline Number (for anonymous source reports)
                </label>
                <input
                  id="plan-police-number"
                  type="tel"
                  maxLength={32}
                  value={preferredPoliceNumber}
                  onChange={(e) => setPreferredPoliceNumber(e.target.value)}
                  placeholder="Enter local police or anti-narcotics number..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="plan-personal-goal"
                className="block text-xs font-medium text-gray-700 mb-1.5"
              >
                Your Personal Recovery Goal (next 30 days &amp; why it matters to you)
              </label>
              <textarea
                id="plan-personal-goal"
                rows={2}
                required
                maxLength={400}
                value={personalGoal}
                onChange={(e) => setPersonalGoal(e.target.value)}
                placeholder="Describe what staying clear gives back to your life..."
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div>
              <label
                htmlFor="plan-triggers"
                className="block text-xs font-medium text-gray-700 mb-1.5"
              >
                Known Triggers, Vulnerable Hours, Stressors, or Locations
              </label>
              <textarea
                id="plan-triggers"
                rows={3}
                required
                maxLength={500}
                value={triggers}
                onChange={(e) => setTriggers(e.target.value)}
                placeholder="Write times of day, social circles, feelings, or places that trigger urges..."
                className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-gray-500">
                Saved privately to your Solace profile
                {myProfile?.assignedDoctorId ? ' & shared with your assigned clinician.' : '.'}
              </p>

              <button
                type="submit"
                disabled={building}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {building ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Building Your Plan...</span>
                  </>
                ) : myRecoveryPlan ? (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Rebuild Personalised Plan</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Build Personalised Plan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Active Personalised Plan Display */}
      {myRecoveryPlan && (
        <div className="space-y-6">
          {/* Focus & Affirmation Strip */}
          <section className="bg-white rounded-2xl border border-amber-200 p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <span>
                Focus: <strong className="text-[#1F2937]">{myRecoveryPlan.substanceFocus}</strong>
              </span>
              <span className="font-mono-tabular">
                Updated {formatFirestoreTime(myRecoveryPlan.updatedAt)}
                {myRecoveryPlan.preferredPoliceNumber
                  ? ` · Tip No: ${myRecoveryPlan.preferredPoliceNumber}`
                  : ''}
              </span>
            </div>

            <p className="font-display text-lg font-semibold text-[#1F2937] leading-snug">
              &ldquo;{myRecoveryPlan.affirmation}&rdquo;
            </p>

            <p className="text-xs text-gray-600 leading-relaxed">
              Goal: {myRecoveryPlan.personalGoal}
            </p>

            {onOpenAiCoach && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onOpenAiCoach}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <HeartHandshake className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Talk With Sunny About Today&apos;s Plan</span>
                </button>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Daily Schedule */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#EA580C]" />
                <h3 className="font-display text-base font-semibold text-[#1F2937]">
                  Daily Recovery Rhythm
                </h3>
              </div>

              <div className="divide-y divide-[#F3F4F6]">
                {myRecoveryPlan.dailySchedule.map((item, idx) => (
                  <div
                    key={`${item.timeLabel}-${idx}`}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4"
                  >
                    <span className="text-xs font-mono-tabular font-semibold text-[#EA580C] sm:w-28 shrink-0">
                      {item.timeLabel}
                    </span>
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#1F2937]">{item.title}</p>
                      <p className="text-xs text-gray-600 leading-relaxed">{item.action}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Right Column: Milestones & Craving Protocol */}
            <div className="lg:col-span-5 space-y-6">
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Weekly Milestones
                  </h3>
                  <span className="text-xs font-mono-tabular text-gray-500">
                    {completedCount}/{totalMilestones} done
                  </span>
                </div>

                <div className="space-y-2.5">
                  {myRecoveryPlan.weeklyMilestones.map((ms) => (
                    <button
                      key={ms.id}
                      type="button"
                      onClick={() => void toggleRecoveryMilestone(ms.id)}
                      className={`w-full text-left rounded-xl border p-3 flex items-start gap-3 transition-colors cursor-pointer ${
                        ms.completed
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                          : 'bg-[#FFFDF9] border-[#F3F4F6] hover:border-[#F59E0B] text-[#1F2937]'
                      }`}
                    >
                      {ms.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className={`text-xs font-semibold ${
                            ms.completed ? 'line-through text-emerald-800' : 'text-[#1F2937]'
                          }`}
                        >
                          {ms.title}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-gray-500">
                          {ms.targetDay}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#EA580C]" />
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Craving Trigger Protocol
                  </h3>
                </div>
                <p className="text-xs text-gray-500">
                  Targeted steps for your triggers ({myRecoveryPlan.triggers})
                </p>
                <ol className="space-y-2 text-xs text-gray-700 list-decimal pl-4">
                  {myRecoveryPlan.cravingProtocol.map((step, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
