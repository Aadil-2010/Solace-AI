import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Bluetooth,
  Clock,
  Download,
  FileText,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  Phone,
  PhoneCall,
  Pill,
  Send,
  ShieldAlert,
  Stethoscope,
  Thermometer,
  TrendingUp,
  Users,
  Video,
} from 'lucide-react';
import {
  buildTriggerPatternSummary,
  computeSleepCircadianScore,
  exportClinicalReportCsv,
} from '../lib/clinicalTelemetry';
import { computeEffectiveElapsedHours } from '../lib/welfareEscalation';
import { formatFirestoreTime, useSolace } from '../store/solaceStore';
import type { DirectMessage } from '../types/solace';
import { ComplianceStatusLabel } from './SolaceBrand';
import { SolaceLiveLocationMap } from './SolaceLiveLocationMap';
import { WebRtcCallModal } from './WebRtcCallModal';

export function DoctorDashboard() {
  const {
    authUser,
    myProfile,
    allProfiles,
    punchIns,
    riskAlerts,
    sessionNotes,
    patientConsents,
    biometricLogs,
    withdrawalLogs,
    triggerJournals,
    matMedications,
    supervisedSafetyRecords,
    stage2DoctorOverdueMembers,
    resolveAlert,
    openOrCreateDirectChat,
    subscribeDirectMessages,
    sendDirectMessage,
  } = useSolace();

  const assignedPatients = useMemo(
    () =>
      allProfiles.filter(
        (p) => p.role === 'member' && p.assignedDoctorId === authUser?.uid
      ),
    [allProfiles, authUser?.uid]
  );

  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [callState, setCallState] = useState<{ open: boolean; type: 'voice' | 'video' }>({
    open: false,
    type: 'video',
  });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    if (assignedPatients.length === 0) {
      setSelectedPatientId('');
      return;
    }
    if (!assignedPatients.some((p) => p.uid === selectedPatientId)) {
      setSelectedPatientId(assignedPatients[0].uid);
    }
  }, [assignedPatients, selectedPatientId]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
  }, [selectedPatientId]);

  const selectedPatient = useMemo(
    () => assignedPatients.find((p) => p.uid === selectedPatientId) ?? null,
    [assignedPatients, selectedPatientId]
  );

  // Sync 1-on-1 direct chat thread with selected patient
  useEffect(() => {
    if (!selectedPatient) {
      setActiveChatId(null);
      setDirectMessages([]);
      return;
    }
    let cancelled = false;
    void openOrCreateDirectChat(selectedPatient).then((chatId) => {
      if (!cancelled && chatId) {
        setActiveChatId(chatId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedPatient?.uid]);

  useEffect(() => {
    if (!activeChatId) {
      setDirectMessages([]);
      return;
    }
    const unsub = subscribeDirectMessages(activeChatId, setDirectMessages);
    return () => unsub();
  }, [activeChatId, subscribeDirectMessages]);

  const patientPunchIns = useMemo(
    () => punchIns.filter((p) => p.userId === selectedPatient?.uid),
    [punchIns, selectedPatient?.uid]
  );

  const patientAlerts = useMemo(
    () => riskAlerts.filter((a) => a.userId === selectedPatient?.uid),
    [riskAlerts, selectedPatient?.uid]
  );

  const patientNotes = useMemo(
    () => sessionNotes.filter((n) => n.patientId === selectedPatient?.uid),
    [sessionNotes, selectedPatient?.uid]
  );

  const selectedConsent = useMemo(
    () => patientConsents.find((c) => c.uid === selectedPatient?.uid) ?? null,
    [patientConsents, selectedPatient?.uid]
  );

  const selectedSafety = useMemo(
    () => supervisedSafetyRecords.find((s) => s.uid === selectedPatient?.uid) ?? null,
    [supervisedSafetyRecords, selectedPatient?.uid]
  );

  const patientBiometrics = useMemo(
    () => biometricLogs.filter((b) => b.userId === selectedPatient?.uid),
    [biometricLogs, selectedPatient?.uid]
  );
  const latestBio = patientBiometrics[patientBiometrics.length - 1] ?? null;

  const patientWithdrawals = useMemo(
    () => withdrawalLogs.filter((w) => w.userId === selectedPatient?.uid),
    [withdrawalLogs, selectedPatient?.uid]
  );

  const patientTriggers = useMemo(
    () => triggerJournals.filter((t) => t.userId === selectedPatient?.uid),
    [triggerJournals, selectedPatient?.uid]
  );
  const triggerPattern = useMemo(
    () => buildTriggerPatternSummary(patientTriggers),
    [patientTriggers]
  );

  const patientMeds = useMemo(
    () => matMedications.filter((m) => m.userId === selectedPatient?.uid),
    [matMedications, selectedPatient?.uid]
  );

  // De-identified Treatment Centre Cohort Overview across consenting patients
  const cohortMetrics = useMemo(() => {
    const consentingIds = new Set(
      patientConsents.filter((c) => c.shareTelemetryWithDoctor).map((c) => c.uid)
    );
    const sharedBio = biometricLogs.filter((b) => consentingIds.has(b.userId));
    const avgSleepScore =
      sharedBio.length === 0
        ? 0
        : Math.round(
            sharedBio.reduce(
              (acc, b) =>
                acc + computeSleepCircadianScore(b.sleepHours, b.remSleepPct, b.baselineRemPct),
              0
            ) / sharedBio.length
          );
    const distressShare =
      sharedBio.length === 0
        ? 0
        : Math.round(
            (sharedBio.filter(
              (b) =>
                b.alertTier === 'TIER_2_RELAPSE_RISK' ||
                b.alertTier === 'TIER_3_CRITICAL_EMERGENCY'
            ).length /
              sharedBio.length) *
              100
          );
    const sharedMeds = matMedications.filter((m) =>
      patientConsents.some((c) => c.uid === m.userId && c.shareMatWithDoctor)
    );
    const matAdherencePct =
      sharedMeds.length === 0
        ? 100
        : Math.round(
            (sharedMeds.filter((m) => m.status === 'ON_TRACK').length / sharedMeds.length) * 100
          );

    return {
      consentingCount: consentingIds.size,
      avgSleepScore,
      distressShare,
      matAdherencePct,
    };
  }, [patientConsents, biometricLogs, matMedications]);

  const entries = patientPunchIns.slice(-10);
  const latest = entries[entries.length - 1];
  const openAlerts = patientAlerts.filter((a) => a.status !== 'RESOLVED');

  // SVG chart dimensions
  const width = 620;
  const height = 210;
  const padX = 34;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const getX = (idx: number) =>
    entries.length <= 1 ? padX + plotW / 2 : padX + (idx / (entries.length - 1)) * plotW;
  const getY = (val: number) => padY + plotH - ((val - 1) / 9) * plotH;

  const moodPath = entries
    .map((e, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(e.mood).toFixed(1)}`)
    .join(' ');
  const cravingPath = entries
    .map((e, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(e.craving).toFixed(1)}`)
    .join(' ');

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || !activeChatId || sendingChat) return;
    setSendingChat(true);
    try {
      await sendDirectMessage(activeChatId, chatText);
      setChatText('');
    } finally {
      setSendingChat(false);
    }
  };

  if (assignedPatients.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl mx-auto py-8"
      >
        <div className="bg-white rounded-2xl border border-[#F3F4F6] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#EA580C] flex items-center justify-center mx-auto">
            <Stethoscope className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#EA580C]">
              Verified Clinician Workspace · {myProfile?.displayName}
            </p>
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">
              No Assigned Patients Yet
            </h1>
            <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
              Your verified clinician profile is active. When a Solace member selects
              you from their Care Team Connection panel, their daily punch-ins, voice
              transcripts, and risk metadata will appear here in real time.
            </p>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 pb-12"
    >
      {/* Stage 2 (Hour 44) Trusted Ally & Clinician Ping Banner */}
      {stage2DoctorOverdueMembers.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#B45309]">
              <Clock className="w-4 h-4 text-[#EA580C]" />
              <span>
                Stage 2 (Hour 44) Clinician &amp; Trusted Ally Outreach Queue (
                {stage2DoctorOverdueMembers.length})
              </span>
            </div>
            <span className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              Police portal unnotified at Hour 44
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stage2DoctorOverdueMembers.map((rec) => {
              const elapsed = computeEffectiveElapsedHours(rec);
              const isStage3 = rec.stage === 'STAGE_3_WELFARE_ALERT';
              return (
                <div
                  key={rec.uid}
                  className="rounded-xl bg-white border border-amber-200 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display text-sm font-bold text-[#1F2937]">
                        {rec.memberName}
                      </p>
                      <span className="font-mono-tabular text-xs font-bold text-[#EA580C]">
                        {elapsed.toFixed(0)}h overdue
                      </span>
                    </div>
                    <p className="text-xs text-gray-700">
                      Member check-in overdue by {elapsed.toFixed(0)}h — outreach recommended.
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Trusted Ally: <strong>{rec.trustedAllyName}</strong>
                      {rec.trustedAllyPhone ? ` (${rec.trustedAllyPhone})` : ''} ·{' '}
                      {isStage3
                        ? 'Hour 48 Opt-In Welfare Check active'
                        : 'Awaiting 48h mark before any welfare responder dispatch'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPatientId(rec.uid)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Open Member Chart
                    </button>
                    {rec.trustedAllyPhone && (
                      <a
                        href={`tel:${rec.trustedAllyPhone}`}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5"
                      >
                        <PhoneCall className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>Call Trusted Ally</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Patient Selector Strip when multiple members are assigned */}
      {assignedPatients.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-medium text-gray-500 inline-flex items-center gap-1.5 shrink-0 mr-1">
            <Users className="w-3.5 h-3.5" />
            Patients ({assignedPatients.length}):
          </span>
          {assignedPatients.map((patient) => (
            <button
              key={patient.uid}
              type="button"
              onClick={() => setSelectedPatientId(patient.uid)}
              className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                selectedPatient?.uid === patient.uid
                  ? 'bg-[#EA580C] border-[#EA580C] text-white'
                  : 'bg-white border-[#E5E7EB] text-[#1F2937] hover:border-[#F59E0B]'
              }`}
            >
              {patient.displayName} (@{patient.handle})
            </button>
          ))}
        </div>
      )}

      {selectedPatient && (
        <>
          {/* Clinical Header Summary */}
          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                <span>Assigned Member</span>
                <span aria-hidden="true">·</span>
                <span>@{selectedPatient.handle}</span>
                <span aria-hidden="true">·</span>
                <ComplianceStatusLabel
                  status={selectedPatient.complianceStatus ?? 'DUE SOON'}
                />
                {selectedPatient.pairedWearable?.connected && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                    <Bluetooth className="w-3 h-3" />
                    <span>{selectedPatient.pairedWearable.deviceName}</span>
                  </span>
                )}
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">
                {selectedPatient.displayName}
              </h1>
              <p className="text-xs text-gray-500 font-mono-tabular">
                {selectedPatient.sobrietyDays ?? 1} Days Continuous Recovery · Latest Mood{' '}
                {latest?.mood ?? '-'}/10 · Craving {latest?.craving ?? '-'}/10
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  exportClinicalReportCsv({
                    memberName: selectedPatient.displayName,
                    sobrietyDays: selectedPatient.sobrietyDays ?? 1,
                    biometrics: selectedConsent?.shareTelemetryWithDoctor ? patientBiometrics : [],
                    withdrawals: selectedConsent?.shareWithdrawalWithDoctor ? patientWithdrawals : [],
                    triggers: selectedConsent?.shareTriggersWithDoctor ? patientTriggers : [],
                    medications: selectedConsent?.shareMatWithDoctor ? patientMeds : [],
                    punchIns: patientPunchIns,
                  })
                }
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#EA580C]" />
                <span>Export Consented CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setCallState({ open: true, type: 'voice' })}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-sm font-semibold text-[#1F2937] inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Phone className="w-4 h-4 text-[#EA580C]" />
                <span>Voice Call</span>
              </button>
              <button
                type="button"
                onClick={() => setCallState({ open: true, type: 'video' })}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Video className="w-4 h-4" />
                <span>Video Call</span>
              </button>
            </div>
          </section>

          {/* De-Identified De-Addiction Centre Cohort Trends */}
          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#EA580C]" />
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  De-Identified Treatment Centre Cohort Overview
                </h2>
              </div>
              <span className="text-[11px] text-gray-500">
                Aggregated anonymously across {cohortMetrics.consentingCount} consenting patient(s)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5">
                <p className="text-gray-500">Avg. Sleep Circadian Score</p>
                <p className="font-mono-tabular text-xl font-bold text-[#1F2937] mt-1">
                  {cohortMetrics.avgSleepScore || '—'}/100
                </p>
              </div>
              <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5">
                <p className="text-gray-500">Resting Distress Signal Rate</p>
                <p className="font-mono-tabular text-xl font-bold text-[#EA580C] mt-1">
                  {cohortMetrics.distressShare}%
                </p>
              </div>
              <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5">
                <p className="text-gray-500">Cohort MAT On-Track Rate</p>
                <p className="font-mono-tabular text-xl font-bold text-emerald-700 mt-1">
                  {cohortMetrics.matAdherencePct}%
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Trend Chart + Voice Transcripts + Session Notes */}
            <div className="lg:col-span-7 space-y-6">
              {/* Mood vs Craving Trend Chart */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#EA580C]" />
                    <h2 className="font-display text-base font-semibold text-[#1F2937]">
                      Mood vs. Craving Trend
                    </h2>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-gray-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#F59E0B] inline-block" />
                      Mood (1–10)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[#EA580C] inline-block" />
                      Craving (1–10)
                    </span>
                  </div>
                </div>

                {entries.length === 0 ? (
                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-6 text-center text-xs text-gray-500">
                    Waiting for {selectedPatient.displayName}&apos;s first safety
                    punch-in.
                  </div>
                ) : (
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${width} ${height}`}
                      className="w-full h-auto min-w-[420px]"
                      role="img"
                      aria-label="Mood versus craving clinical trend chart"
                    >
                      {[2, 4, 6, 8, 10].map((v) => {
                        const y = getY(v);
                        return (
                          <g key={v}>
                            <line
                              x1={padX}
                              y1={y}
                              x2={width - padX}
                              y2={y}
                              stroke="#F3F4F6"
                              strokeWidth="1"
                            />
                            <text
                              x={padX - 10}
                              y={y + 4}
                              textAnchor="end"
                              className="fill-gray-400 text-[10px]"
                            >
                              {v}
                            </text>
                          </g>
                        );
                      })}

                      {entries.length > 1 && (
                        <>
                          <path
                            d={moodPath}
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d={cravingPath}
                            fill="none"
                            stroke="#EA580C"
                            strokeWidth="2.5"
                            strokeDasharray="5 4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </>
                      )}

                      {entries.map((e, idx) => {
                        const cx = getX(idx);
                        const my = getY(e.mood);
                        const cy = getY(e.craving);
                        return (
                          <g
                            key={e.id}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={cx}
                              cy={my}
                              r={hoveredIdx === idx ? 5.5 : 4}
                              fill="#F59E0B"
                            />
                            <circle
                              cx={cx}
                              cy={cy}
                              r={hoveredIdx === idx ? 5.5 : 4}
                              fill="#EA580C"
                            />
                            <text
                              x={cx}
                              y={height - 4}
                              textAnchor="middle"
                              className="fill-gray-500 text-[10px]"
                            >
                              {e.dateLabel}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                )}

                {hoveredIdx !== null && entries[hoveredIdx] && (
                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-4 py-2.5 text-xs text-gray-700 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#1F2937]">
                      {entries[hoveredIdx].dateLabel}
                    </span>
                    <span className="font-mono-tabular">
                      Mood: {entries[hoveredIdx].mood}/10 · Craving:{' '}
                      {entries[hoveredIdx].craving}/10
                    </span>
                  </div>
                )}
              </section>

              {/* Voice Journal Transcripts */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Mic className="w-4 h-4 text-[#EA580C]" />
                  <h2 className="font-display text-base font-semibold text-[#1F2937]">
                    Voice Journal Transcripts
                  </h2>
                </div>

                {patientPunchIns.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No voice journal entries recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F3F4F6]">
                    {[...patientPunchIns].reverse().map((entry) => (
                      <div
                        key={entry.id}
                        className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs text-gray-500">
                          <span className="font-medium text-[#1F2937]">
                            {entry.dateLabel} · {formatFirestoreTime(entry.createdAt)}
                          </span>
                          <span className="font-mono-tabular">
                            Mood {entry.mood}/10 · Craving {entry.craving}/10
                          </span>
                        </div>
                        <p className="text-sm text-gray-700 leading-relaxed">
                          &ldquo;{entry.transcript}&rdquo;
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Consent-Gated Wearable Telemetry, Withdrawal & MAT Panel */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#EA580C]" />
                    <h2 className="font-display text-base font-semibold text-[#1F2937]">
                      Consent-Gated Telemetry, Withdrawal &amp; MAT
                    </h2>
                  </div>
                  <span className="text-[11px] text-gray-500">
                    Non-diagnostic Physiological Distress Indicators
                  </span>
                </div>

                {/* Telemetry & Overnight Sleep Shifts */}
                {selectedConsent?.shareTelemetryWithDoctor && latestBio ? (
                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular font-bold text-[#1F2937]">
                        {latestBio.alertTier} · Confounder: {latestBio.confounderFlag}
                      </span>
                      <span className="text-gray-500 font-mono-tabular">
                        {latestBio.deviceName ? `${latestBio.deviceName} · ` : ''}
                        HR {latestBio.hr} bpm · HRV {latestBio.hrv} ms · SpO₂ {latestBio.spo2}% · Resp {latestBio.respRate}/min
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#F3F4F6] font-mono-tabular text-[11px] text-gray-700">
                      <span>
                        Overnight HR: <strong>{(latestBio.overnightHrRisePct ?? 0) >= 0 ? '+' : ''}{latestBio.overnightHrRisePct ?? 0}%</strong>
                      </span>
                      <span>
                        HRV Drop: <strong>-{latestBio.overnightHrvDropPct ?? 0}%</strong>
                      </span>
                      {selectedConsent.shareSleepWithDoctor && (
                        <>
                          <span>
                            Sleep: <strong>{latestBio.sleepHours}h</strong> ({latestBio.remSleepPct}% REM · {latestBio.sleepFragmentation ?? 14}% frag)
                          </span>
                          <span>
                            Circadian: <strong>{computeSleepCircadianScore(latestBio.sleepHours, latestBio.remSleepPct, latestBio.baselineRemPct)}/100</strong>
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-gray-700">{latestBio.assessmentSummary}</p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 text-xs text-gray-500 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      Wearable telemetry logs are currently withheld by {selectedPatient.displayName}&apos;s consent settings.
                    </span>
                  </div>
                )}

                {/* Withdrawal & Trigger & MAT Consent Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 space-y-1.5">
                    <p className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                      <Thermometer className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>Withdrawal Correlates</span>
                    </p>
                    {selectedConsent?.shareWithdrawalWithDoctor ? (
                      patientWithdrawals.length > 0 ? (
                        <p className="text-gray-700 font-mono-tabular">
                          +{patientWithdrawals[patientWithdrawals.length - 1].hoursSinceLastUse}h ·
                          Tremor {patientWithdrawals[patientWithdrawals.length - 1].tremorScore}/10 ·
                          Nausea {patientWithdrawals[patientWithdrawals.length - 1].nauseaLevel}/10
                        </p>
                      ) : (
                        <p className="text-gray-500">Shared · No withdrawal entries logged yet.</p>
                      )
                    ) : (
                      <p className="text-gray-500 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Withheld by patient consent
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 space-y-1.5">
                    <p className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                      <Pill className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>MAT Adherence &amp; Triggers</span>
                    </p>
                    {selectedConsent?.shareMatWithDoctor ? (
                      patientMeds.length > 0 ? (
                        <div className="space-y-1">
                          {patientMeds.map((m) => (
                            <p key={m.id} className="font-mono-tabular text-gray-700">
                              {m.medicationName} ({m.dosage}): <strong>{m.status}</strong>
                            </p>
                          ))}
                        </div>
                      ) : (
                        <p className="text-gray-500">Shared · No MAT medications added.</p>
                      )
                    ) : (
                      <p className="text-gray-500 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> MAT withheld by patient consent
                      </p>
                    )}
                    {selectedConsent?.shareTriggersWithDoctor && patientTriggers.length > 0 && (
                      <p className="text-[11px] text-gray-600 pt-1 border-t border-[#F3F4F6]">
                        Triggers shared: {triggerPattern.copingSuccessRate}% surfed · Top place{' '}
                        {triggerPattern.topPlaces[0]?.label || 'N/A'}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Clinical Session Notes */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#EA580C]" />
                  <h2 className="font-display text-base font-semibold text-[#1F2937]">
                    Consultation Session Notes
                  </h2>
                </div>
                {patientNotes.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    Session notes saved after voice or video consultations appear here.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {patientNotes.map((sn) => (
                      <div
                        key={sn.id}
                        className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs text-gray-500">
                          <span className="font-semibold text-[#1F2937]">
                            {sn.authorName} ·{' '}
                            {sn.callType === 'video' ? 'Video' : 'Voice'} Call
                          </span>
                          <span className="font-mono-tabular">
                            {Math.max(1, Math.round(sn.durationSeconds / 60))}m ·{' '}
                            {formatFirestoreTime(sn.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-gray-700">{sn.note}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right 5 cols: Consent/Crisis Location + Privacy-Preserving Alerts + Live Direct Chat */}
            <div className="lg:col-span-5 space-y-6">
              {/* Patient Live Location (Consent / Guardian Crisis Gated) */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#EA580C]" />
                    <h2 className="font-display text-base font-semibold text-[#1F2937]">
                      Patient Live Location
                    </h2>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      selectedSafety?.guardianCrisisShareToDoctor
                        ? 'bg-red-50 border-red-200 text-[#DC2626]'
                        : selectedSafety?.memberShareLocationWithDoctor
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-500'
                    }`}
                  >
                    {selectedSafety?.guardianCrisisShareToDoctor
                      ? 'Guardian Crisis Share'
                      : selectedSafety?.memberShareLocationWithDoctor
                        ? 'Member Consent'
                        : 'Family-Only (Locked)'}
                  </span>
                </div>

                {selectedSafety &&
                typeof selectedSafety.latitude === 'number' &&
                typeof selectedSafety.longitude === 'number' ? (
                  <div className="space-y-3">
                    {selectedSafety.guardianCrisisNote &&
                      selectedSafety.guardianCrisisNote.trim().length > 0 && (
                        <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                          Guardian Crisis Note: {selectedSafety.guardianCrisisNote}
                        </p>
                      )}
                    <SolaceLiveLocationMap
                      memberName={selectedPatient.displayName}
                      latitude={selectedSafety.latitude}
                      longitude={selectedSafety.longitude}
                      accuracyMeters={selectedSafety.locationAccuracy}
                      updatedAtLabel={formatFirestoreTime(selectedSafety.locationUpdatedAt)}
                      accessScopeLabel={
                        selectedSafety.guardianCrisisShareToDoctor &&
                        selectedSafety.memberShareLocationWithDoctor
                          ? 'Member Consent + Guardian Crisis Override'
                          : selectedSafety.guardianCrisisShareToDoctor
                            ? 'Guardian Crisis Override'
                            : 'Member Consent Active'
                      }
                      isCrisisActive={Boolean(selectedSafety.guardianCrisisShareToDoctor)}
                      crisisNote={selectedSafety.guardianCrisisNote}
                      heightClassName="h-60"
                    />
                    <p className="text-[11px] font-mono-tabular text-gray-500">
                      {selectedSafety.latitude.toFixed(5)}, {selectedSafety.longitude.toFixed(5)}
                      {selectedSafety.locationAccuracy !== undefined
                        ? ` (±${selectedSafety.locationAccuracy}m)`
                        : ''}{' '}
                      · Updated {formatFirestoreTime(selectedSafety.locationUpdatedAt)}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 text-xs text-gray-500 flex items-start gap-2.5">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5 text-gray-500" />
                    <span>
                      Live GPS is restricted strictly to Family Members unless {selectedPatient.displayName} consents or their Guardian activates crisis sharing.
                    </span>
                  </div>
                )}
              </section>

              {/* Device Guard & Escalation Alerts */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#EA580C]" />
                    <h2 className="font-display text-base font-semibold text-[#1F2937]">
                      Device Guard &amp; Risk Flags
                    </h2>
                  </div>
                  <span className="text-xs font-mono-tabular text-gray-500">
                    {openAlerts.length} open
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-xl px-3.5 py-2.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Privacy-preserving metadata only. Raw member messages stay on-device.
                  </span>
                </div>

                {patientAlerts.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No active risk or Device Guard flags for {selectedPatient.displayName}.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {patientAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={`font-semibold ${
                              alert.riskLevel === 'HIGH'
                                ? 'text-red-700'
                                : alert.riskLevel === 'MODERATE'
                                  ? 'text-amber-700'
                                  : 'text-gray-700'
                            }`}
                          >
                            {alert.riskLevel} RISK · {alert.category}
                          </span>
                          <span className="text-gray-400">
                            {formatFirestoreTime(alert.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-gray-700 leading-relaxed">
                          {alert.metadataSummary}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-gray-500">
                            Status: {alert.status}
                          </span>
                          {alert.status !== 'RESOLVED' && (
                            <button
                              type="button"
                              onClick={() => void resolveAlert(alert.id)}
                              className="text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer"
                            >
                              Mark Reviewed
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Direct Live Messaging */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#EA580C]" />
                    <h2 className="font-display text-base font-semibold text-[#1F2937]">
                      Direct Patient Messaging
                    </h2>
                  </div>
                  <span className="text-xs text-gray-400">1-on-1 Live</span>
                </div>

                <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
                  {directMessages.length === 0 ? (
                    <p className="text-xs text-gray-500 py-4 text-center">
                      Start a private clinical check-in thread with{' '}
                      {selectedPatient.displayName}.
                    </p>
                  ) : (
                    directMessages.map((m) => {
                      const mine = m.senderId === authUser?.uid;
                      return (
                        <div
                          key={m.id}
                          className={`rounded-xl p-3 text-xs space-y-1 ${
                            mine
                              ? 'bg-amber-50/70 border border-amber-100 ml-4'
                              : 'bg-[#FFFDF9] border border-[#F3F4F6] mr-4'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-gray-500">
                            <span className="font-semibold text-[#1F2937]">
                              {m.senderName}
                            </span>
                            <span>{formatFirestoreTime(m.createdAt)}</span>
                          </div>
                          <p className="text-gray-700 leading-relaxed">{m.text}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={(e) => void handleChatSubmit(e)}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={`Message ${selectedPatient.displayName}...`}
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                  />
                  <button
                    type="submit"
                    disabled={!chatText.trim() || !activeChatId || sendingChat}
                    className="min-h-[44px] px-4 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </section>
            </div>
          </div>

          <WebRtcCallModal
            isOpen={callState.open}
            callType={callState.type}
            patientId={selectedPatient.uid}
            peerName={selectedPatient.displayName}
            peerSubtitle={`Assigned Member · @${selectedPatient.handle}`}
            canWriteSessionNote
            onClose={() => setCallState((s) => ({ ...s, open: false }))}
          />
        </>
      )}
    </motion.div>
  );
}
