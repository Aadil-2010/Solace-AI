import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  HeartHandshake,
  Lock,
  MapPin,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Siren,
  Stethoscope,
} from 'lucide-react';
import { formatFirestoreTime, useSolace } from '../store/solaceStore';
import { SolaceLiveLocationMap } from './SolaceLiveLocationMap';

export function GuardianPortal() {
  const {
    allProfiles,
    myConsent,
    punchIns,
    biometricLogs,
    riskAlerts,
    familySafetyRecords,
    updateGuardianCrisisLocationShare,
  } = useSolace();

  const familySafety = useMemo(
    () =>
      familySafetyRecords.find((s) => s.uid === 'guest-member-1') ??
      familySafetyRecords[0] ??
      null,
    [familySafetyRecords]
  );

  const member = useMemo(
    () =>
      (familySafety
        ? allProfiles.find((p) => p.uid === familySafety.uid)
        : undefined) ??
      allProfiles.find((p) => p.uid === 'guest-member-1') ??
      allProfiles.find((p) => p.role === 'member') ??
      null,
    [allProfiles, familySafety]
  );

  const overdoseAlerts = useMemo(
    () => riskAlerts.filter((a) => a.source === 'OVERDOSE_VITALS' && a.status !== 'RESOLVED'),
    [riskAlerts]
  );

  const [crisisNote, setCrisisNote] = useState(familySafety?.guardianCrisisNote ?? '');
  const [updatingCrisis, setUpdatingCrisis] = useState(false);
  const [crisisFlash, setCrisisFlash] = useState<string | null>(null);

  useEffect(() => {
    setCrisisNote(familySafety?.guardianCrisisNote ?? '');
  }, [familySafety?.guardianCrisisNote]);

  const latestMood = punchIns[punchIns.length - 1];
  const latestBio = biometricLogs[biometricLogs.length - 1];

  const memberConsentedDoctor = Boolean(familySafety?.memberShareLocationWithDoctor);
  const guardianCrisisDoctor = Boolean(familySafety?.guardianCrisisShareToDoctor);
  const isAnyCrisisActive = guardianCrisisDoctor;

  const targetUid = familySafety?.uid ?? member?.uid ?? '';
  const targetMemberName = familySafety?.userName ?? member?.displayName ?? 'Family Member';

  const handleCrisisPatch = async (
    patch: { shareWithDoctor?: boolean; crisisNote?: string },
    feedback: string
  ) => {
    if (!targetUid || updatingCrisis) return;
    setUpdatingCrisis(true);
    try {
      await updateGuardianCrisisLocationShare(targetUid, {
        shareWithDoctor: patch.shareWithDoctor,
        shareWithPolice: false,
        crisisNote: patch.crisisNote ?? crisisNote,
      });
      setCrisisFlash(feedback);
      window.setTimeout(() => setCrisisFlash(null), 3500);
    } finally {
      setUpdatingCrisis(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 pb-12"
    >
      {/* Header */}
      <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#EA580C] inline-flex items-center gap-1.5">
            <HeartHandshake className="w-4 h-4" />
            <span>Opt-In Family &amp; Guardian Support Portal</span>
          </p>
          <h1 className="font-display text-2xl font-bold text-[#1F2937]">
            {targetMemberName}&apos;s Recovery Window
          </h1>
          <p className="text-xs text-gray-500">
            Live GPS is visible strictly to Family Members by default. Clinician access stays locked unless {targetMemberName} consents or you trigger a Crisis Share below.
          </p>
        </div>

        <a
          href="tel:14416"
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#DC2626] text-xs font-semibold text-[#DC2626] inline-flex items-center gap-2 shrink-0"
        >
          <PhoneCall className="w-4 h-4" />
          <span>Family Support Helpline · 14416</span>
        </a>
      </section>

      {/* Emergency Overdose Vitals Banner (Safety Feature Exception) */}
      {overdoseAlerts.length > 0 && (
        <section className="rounded-2xl border-2 border-[#DC2626] bg-red-50 p-5 space-y-2">
          <p className="text-xs font-bold text-[#DC2626] inline-flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            <span>MEDICAL LIFE-SAFETY ALERT · OVERDOSE-PATTERN VITALS</span>
          </p>
          {overdoseAlerts.map((a) => (
            <div key={a.id} className="text-sm text-[#1F2937] space-y-1">
              <p className="font-semibold">{a.category}</p>
              <p className="text-xs text-gray-800">{a.metadataSummary}</p>
            </div>
          ))}
        </section>
      )}

      {/* Family-Only Live Location + Crisis Override Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Family Map (7 cols) */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#1F2937] inline-flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-700" />
                <span>Family-Only Live GPS Location</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Live coordinates stay restricted to Family Members unless Member Consent or Guardian Crisis Override is active.
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                isAnyCrisisActive
                  ? 'bg-red-50 border-red-200 text-[#DC2626]'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {isAnyCrisisActive ? 'Crisis Share Active' : 'Family Members Only'}
            </span>
          </div>

          {familySafety &&
          typeof familySafety.latitude === 'number' &&
          typeof familySafety.longitude === 'number' ? (
            <>
              <SolaceLiveLocationMap
                memberName={targetMemberName}
                latitude={familySafety.latitude}
                longitude={familySafety.longitude}
                accuracyMeters={familySafety.locationAccuracy}
                updatedAtLabel={formatFirestoreTime(familySafety.locationUpdatedAt)}
                accessScopeLabel={
                  isAnyCrisisActive
                    ? 'Guardian Crisis Emergency Share Active'
                    : 'Family Members Only (Protected)'
                }
                isCrisisActive={isAnyCrisisActive}
                crisisNote={familySafety.guardianCrisisNote}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 bg-[#FFFDF9] rounded-xl border border-[#F3F4F6] px-3.5 py-2.5">
                <span className="font-mono-tabular font-semibold text-[#1F2937]">
                  {familySafety.latitude.toFixed(5)}, {familySafety.longitude.toFixed(5)}
                  {familySafety.locationAccuracy !== undefined
                    ? ` (±${familySafety.locationAccuracy}m)`
                    : ''}
                </span>
                <span>Updated {formatFirestoreTime(familySafety.locationUpdatedAt)}</span>
              </div>
            </>
          ) : (
            <div className="h-64 rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-6 flex flex-col items-center justify-center text-center space-y-2">
              <MapPin className="w-6 h-6 text-gray-400" />
              <p className="text-sm font-semibold text-[#1F2937]">
                Waiting for Member GPS Ping
              </p>
              <p className="text-xs text-gray-500 max-w-sm">
                Once {targetMemberName} opens Solace with GPS enabled, their live pin appears here exclusively for linked family members.
              </p>
            </div>
          )}
        </section>

        {/* Crisis Emergency Location Override (5 cols) */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#1F2937] inline-flex items-center gap-2">
              <Siren className="w-4 h-4 text-[#DC2626]" />
              <span>Crisis Emergency Location Sharing</span>
            </h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              During an active safety crisis, you can temporarily unlock {targetMemberName}&apos;s live GPS for their assigned Doctor, and revoke it immediately once they are safe.
            </p>
          </div>

          {crisisFlash && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-800">
              {crisisFlash}
            </div>
          )}

          {/* Live Access Matrix */}
          <div className="space-y-2.5 text-xs">
            <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Assigned Clinician (Doctor)</span>
                </span>
                <span
                  className={`font-semibold ${
                    memberConsentedDoctor || guardianCrisisDoctor
                      ? 'text-[#EA580C]'
                      : 'text-gray-500'
                  }`}
                >
                  {guardianCrisisDoctor
                    ? 'Guardian Crisis Active'
                    : memberConsentedDoctor
                      ? 'Member Consented'
                      : 'Locked'}
                </span>
              </div>
              <button
                type="button"
                disabled={!targetUid || updatingCrisis}
                onClick={() =>
                  void handleCrisisPatch(
                    { shareWithDoctor: !guardianCrisisDoctor },
                    !guardianCrisisDoctor
                      ? 'Activated crisis live GPS sharing with Assigned Doctor.'
                      : 'Revoked Guardian crisis GPS sharing with Assigned Doctor.'
                  )
                }
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  guardianCrisisDoctor
                    ? 'bg-red-50 border border-red-300 text-[#B91C1C] hover:bg-red-100'
                    : 'bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-[#1F2937]'
                }`}
              >
                {guardianCrisisDoctor
                  ? 'Revoke Doctor Crisis Location Share'
                  : 'Share Live Location with Doctor (Crisis)'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="guardian-crisis-note"
              className="block text-[11px] font-medium text-gray-700"
            >
              Optional Crisis Clinician Note (visible when sharing GPS)
            </label>
            <input
              id="guardian-crisis-note"
              type="text"
              maxLength={200}
              value={crisisNote}
              onChange={(e) => setCrisisNote(e.target.value)}
              placeholder="e.g., Unreachable after relapse risk warning — please check location"
              className="w-full h-11 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={!targetUid || updatingCrisis}
              onClick={() =>
                void handleCrisisPatch(
                  { shareWithDoctor: true },
                  'Emergency live location shared with Assigned Doctor.'
                )
              }
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-55 text-white text-xs font-semibold cursor-pointer"
            >
              Crisis: Unlock for Doctor
            </button>
            <button
              type="button"
              disabled={!targetUid || updatingCrisis || !isAnyCrisisActive}
              onClick={() =>
                void handleCrisisPatch(
                  { shareWithDoctor: false, crisisNote: '' },
                  'Revoked Guardian crisis location share. Location returned to Family-Only.'
                )
              }
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              End Crisis &amp; Lock
            </button>
          </div>
        </section>
      </div>

      {/* Consented Family Visibility Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Milestones */}
        <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#EA580C]" />
              <span>Milestones &amp; Progress</span>
            </span>
            <span className="text-[11px] font-mono-tabular text-emerald-700">
              {myConsent?.guardianShareMilestones ? 'Shared' : 'Private'}
            </span>
          </div>

          {myConsent?.guardianShareMilestones ? (
            <div className="space-y-1.5">
              <p className="font-mono-tabular text-3xl font-bold text-[#1F2937]">
                {member?.sobrietyDays ?? 1} Days Steady
              </p>
              <p className="text-xs text-gray-600">
                Staying consistent with recovery milestones and healthy replacement routines.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 text-xs text-gray-500 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Member has kept milestone count private.</span>
            </div>
          )}
        </section>

        {/* Card 2: Mood Summary */}
        <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5">
              <Smile className="w-4 h-4 text-[#EA580C]" />
              <span>General Mood Signal</span>
            </span>
            <span className="text-[11px] font-mono-tabular text-emerald-700">
              {myConsent?.guardianShareMoodSummary ? 'Shared' : 'Private'}
            </span>
          </div>

          {myConsent?.guardianShareMoodSummary && latestMood ? (
            <div className="space-y-1.5">
              <p className="font-mono-tabular text-2xl font-bold text-[#1F2937]">
                {latestMood.mood >= 6 ? 'Calm / Steady' : 'Needs Warm Support'} ({latestMood.mood}/10)
              </p>
              <p className="text-xs text-gray-500">
                Updated {latestMood.dateLabel} · Personal journal transcripts stay private.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 text-xs text-gray-500 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Mood check-in signal not currently shared.</span>
            </div>
          )}
        </section>

        {/* Card 3: High-level Health Readiness Summary */}
        <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
              <span>Wearable Health Summary</span>
            </span>
            <span className="text-[11px] font-mono-tabular text-gray-500">
              {myConsent?.guardianShareHealthSummary ? 'Shared' : 'Protected'}
            </span>
          </div>

          {myConsent?.guardianShareHealthSummary && latestBio ? (
            <div className="space-y-1.5 text-xs text-gray-700">
              <p className="font-semibold text-[#1F2937] font-mono-tabular">{latestBio.alertTier}</p>
              <p>{latestBio.assessmentSummary}</p>
              <p className="text-gray-400">{formatFirestoreTime(latestBio.createdAt)}</p>
            </div>
          ) : (
            <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 text-xs text-gray-500 flex items-start gap-2">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Raw health telemetry &amp; sleep logs are withheld by default under consent settings.
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Explicit Privacy & Zero-Surveillance Audit Table */}
      <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#1F2937]">
          Privacy-By-Design Boundaries (Verified Locked for Family Portal)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#1F2937]">Opt-In 48-Hour Welfare Escalation</p>
              <p className="text-gray-500 mt-0.5">
                Trusted Allies receive a supportive ping at Hour 44; minimal welfare checks at Hour 48 are sent only with explicit member opt-in consent.
              </p>
            </div>
          </div>
          <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#1F2937]">Bluetooth Overnight Shifts</p>
              <p className="text-gray-500 mt-0.5">
                Sleep SpO₂, respiratory rate, REM fragmentation, and overnight HRV trends stay protected under member consent.
              </p>
            </div>
          </div>
          <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#1F2937]">Trigger Journal &amp; AI Chats</p>
              <p className="text-gray-500 mt-0.5">
                Confidential therapeutic space. Encourages honest CBT check-ins without surveillance anxiety.
              </p>
            </div>
          </div>
        </div>
      </section>
    </motion.div>
  );
}
