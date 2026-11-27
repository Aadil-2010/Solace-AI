import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  Award,
  BatteryCharging,
  Bluetooth,
  Clock,
  Cpu,
  Download,
  HeartPulse,
  Lock,
  MapPin,
  Moon,
  Pause,
  PhoneCall,
  Pill,
  Play,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Thermometer,
  UserCheck,
  Waves,
  Wind,
} from 'lucide-react';
import {
  buildTriggerPatternSummary,
  computePersonalRelapseRiskInsight,
  evaluateTelemetryOnDevice,
  exportClinicalReportCsv,
  type WearableMetricsInput,
} from '../lib/clinicalTelemetry';
import { formatFirestoreTime, useSolace } from '../store/solaceStore';
import { solaceAudio } from '../utils/audioEngine';
import type {
  TelemetryEvaluationResponse,
  TriggerOutcome,
} from '../types/solace';

interface CareBiometricsHubProps {
  onOpenToughMoment: (banner?: string) => void;
  onOpenAiDrawer: () => void;
}

type CareSubTab = 'biometrics' | 'toolkit' | 'consent';

interface WearablePreset {
  id: string;
  label: string;
  description: string;
  metrics: WearableMetricsInput;
}

const WEARABLE_PRESETS: WearablePreset[] = [
  {
    id: 'baseline',
    label: 'Resting Baseline (Normal)',
    description: 'HR 68 bpm · HRV 56 ms · SpO2 98% · 7.4h sleep',
    metrics: {
      hr: 68,
      baselineHr: 68,
      hrv: 56,
      baselineHrv: 55,
      eda: 28,
      spo2: 98,
      respRate: 15,
      sleepHours: 7.4,
      remSleepPct: 22,
      baselineRemPct: 22,
      skinTempDev: 0.1,
      stepsPerMin: 4,
      imuTremor: 1,
      unacknowledgedTier1: false,
    },
  },
  {
    id: 'exercise',
    label: 'Brisk Walk / Exercise Confounder',
    description: 'HR 126 bpm + 92 steps/min -> filtered as NORMAL_ACTIVITY',
    metrics: {
      hr: 126,
      baselineHr: 68,
      hrv: 44,
      baselineHrv: 55,
      eda: 58,
      spo2: 97,
      respRate: 22,
      sleepHours: 7.1,
      remSleepPct: 21,
      baselineRemPct: 22,
      skinTempDev: 0.3,
      stepsPerMin: 92,
      imuTremor: 1,
      unacknowledgedTier1: false,
    },
  },
  {
    id: 'illness',
    label: 'Fever / Illness Confounder',
    description: 'Skin temp +1.1°C -> flagged POSSIBLE_ILLNESS_CONFOUNDER',
    metrics: {
      hr: 88,
      baselineHr: 68,
      hrv: 40,
      baselineHrv: 55,
      eda: 52,
      spo2: 96,
      respRate: 18,
      sleepHours: 6.2,
      remSleepPct: 19,
      baselineRemPct: 22,
      skinTempDev: 1.1,
      stepsPerMin: 2,
      imuTremor: 2,
      unacknowledgedTier1: false,
    },
  },
  {
    id: 'tier1',
    label: 'Early Craving Warning (Tier 1)',
    description: 'HRV -29% + EDA 79 at rest, SpO2 97% -> User-only grounding first',
    metrics: {
      hr: 79,
      baselineHr: 68,
      hrv: 39,
      baselineHrv: 55,
      eda: 79,
      spo2: 97,
      respRate: 17,
      sleepHours: 6.4,
      remSleepPct: 19,
      baselineRemPct: 22,
      skinTempDev: 0.2,
      stepsPerMin: 3,
      imuTremor: 3,
      unacknowledgedTier1: false,
    },
  },
  {
    id: 'tier2',
    label: 'Multi-Metric Resting Distress (Tier 2)',
    description: 'HR +35% + HRV -36% + 3.4h sleep -> Consent-gated clinical summary',
    metrics: {
      hr: 92,
      baselineHr: 68,
      hrv: 35,
      baselineHrv: 55,
      eda: 82,
      spo2: 95,
      respRate: 19,
      sleepHours: 3.4,
      remSleepPct: 12,
      baselineRemPct: 22,
      skinTempDev: 0.2,
      stepsPerMin: 2,
      imuTremor: 5,
      unacknowledgedTier1: false,
    },
  },
  {
    id: 'tier3',
    label: 'Overdose Vitals Emergency (Tier 3)',
    description: 'SpO2 86% + Resp 7/min -> 15s cancel window then EMS + GPS',
    metrics: {
      hr: 44,
      baselineHr: 68,
      hrv: 26,
      baselineHrv: 55,
      eda: 45,
      spo2: 86,
      respRate: 7,
      sleepHours: 4.5,
      remSleepPct: 14,
      baselineRemPct: 22,
      skinTempDev: -0.4,
      stepsPerMin: 0,
      imuTremor: 2,
      unacknowledgedTier1: false,
    },
  },
];

const GROUNDING_STEPS = [
  { count: '5', label: 'Look around and silently name 5 steady objects near you.' },
  { count: '4', label: 'Notice 4 physical sensations — feet on the floor, air on your hands.' },
  { count: '3', label: 'Listen for 3 distinct ambient sounds in the room.' },
  { count: '2', label: 'Take 2 slow nasal breaths focusing on subtle scents.' },
  { count: '1', label: 'Remind yourself of 1 grounded reason this wave will pass.' },
];

export function CareBiometricsHub({
  onOpenToughMoment,
  onOpenAiDrawer,
}: CareBiometricsHubProps) {
  const {
    authUser,
    myProfile,
    allProfiles,
    mySafety,
    myConsent,
    myIntake,
    liveWearablePacket,
    locationStatus,
    biometricLogs,
    withdrawalLogs,
    triggerJournals,
    matMedications,
    punchIns,
    completedQuestIds,
    questStreak,
    updateConsentSettings,
    logBiometricSnapshot,
    triggerOverdoseEmergencyAlert,
    logWithdrawalSymptom,
    logTriggerEntry,
    addMatMedication,
    updateMatMedicationStatus,
    deleteMatMedication,
    performGentleRestart,
    refreshLiveLocation,
    shareCheckInLocationOnce,
    pairBluetoothWearable,
    disconnectBluetoothWearable,
    syncBluetoothTelemetryNow,
    createPost,
  } = useSolace();

  const [subTab, setSubTab] = useState<CareSubTab>('biometrics');

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
  }, [subTab]);

  // Personalized Bluetooth Wearable Pairing state
  const [preferredDeviceName, setPreferredDeviceName] = useState(
    myProfile?.pairedWearable?.deviceName || myIntake?.preferredDeviceName || 'Solace Band Pro BLE'
  );
  const [pairingBle, setPairingBle] = useState(false);
  const [syncingBle, setSyncingBle] = useState(false);
  const [bleNotice, setBleNotice] = useState<string | null>(null);

  useEffect(() => {
    if (myProfile?.pairedWearable?.deviceName) {
      setPreferredDeviceName(myProfile.pairedWearable.deviceName);
    } else if (myIntake?.preferredDeviceName) {
      setPreferredDeviceName(myIntake.preferredDeviceName);
    }
  }, [myProfile?.pairedWearable?.deviceName, myIntake?.preferredDeviceName]);

  // On-device local ML toggle (privacy-by-design default: ON)
  const [localMlOnly, setLocalMlOnly] = useState(true);
  const [metrics, setMetrics] = useState<WearableMetricsInput>(WEARABLE_PRESETS[0].metrics);
  const [evaluation, setEvaluation] = useState<TelemetryEvaluationResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  // Overdose 15-second false-alarm cancel window
  const [overdoseCountdown, setOverdoseCountdown] = useState<number | null>(null);
  const [overdoseDispatchedMsg, setOverdoseDispatchedMsg] = useState<string | null>(null);

  // Money & Health Reclaimed calculator
  const [dailySpend, setDailySpend] = useState(450);
  const [hoursReclaimedPerDay, setHoursReclaimedPerDay] = useState(2.5);
  const [sharedBadgeFlash, setSharedBadgeFlash] = useState(false);

  // Non-punitive Gentle Restart Modal
  const [restartOpen, setRestartOpen] = useState(false);
  const [restartReflection, setRestartReflection] = useState('');
  const [restarting, setRestarting] = useState(false);
  const [restartDoneMsg, setRestartDoneMsg] = useState<string | null>(null);

  // 2-Minute Grounding modal / inline guide
  const [groundingOpen, setGroundingOpen] = useState(false);

  // 20-Minute Urge-Surfing Timer (1200 seconds)
  const [urgeSecondsLeft, setUrgeSecondsLeft] = useState(20 * 60);
  const [urgeRunning, setUrgeRunning] = useState(false);

  // Withdrawal Logger form
  const [wTremor, setWTremor] = useState(2);
  const [wHr, setWHr] = useState(76);
  const [wTemp, setWTemp] = useState(36.8);
  const [wNausea, setWNausea] = useState(2);
  const [wHours, setWHours] = useState(48);
  const [wNotes, setWNotes] = useState('');
  const [savingWithdrawal, setSavingWithdrawal] = useState(false);

  // Trigger Journal form
  const [tPlace, setTPlace] = useState('');
  const [tMood, setTMood] = useState('');
  const [tPeople, setTPeople] = useState('');
  const [tCraving, setTCraving] = useState(5);
  const [tOutcome, setTOutcome] = useState<TriggerOutcome>('GROUNDED');
  const [tNotes, setTNotes] = useState('');
  const [savingTrigger, setSavingTrigger] = useState(false);

  // MAT Medication form
  const [matName, setMatName] = useState('');
  const [matDose, setMatDose] = useState('');
  const [matSchedule, setMatSchedule] = useState('08:30 Daily');
  const [matAppt, setMatAppt] = useState('');
  const [savingMat, setSavingMat] = useState(false);

  // Check-in feedback
  const [checkInFlash, setCheckInFlash] = useState<string | null>(null);
  const [consentSaving, setConsentSaving] = useState(false);
  const [guardianNameInput, setGuardianNameInput] = useState(myConsent?.guardianName ?? '');
  const [guardianEmailInput, setGuardianEmailInput] = useState(myConsent?.guardianEmail ?? '');
  const [supportNameInput, setSupportNameInput] = useState(myConsent?.supportContactName ?? '');
  const [supportPhoneInput, setSupportPhoneInput] = useState(myConsent?.supportContactPhone ?? '');

  useEffect(() => {
    if (!myConsent) return;
    setGuardianNameInput(myConsent.guardianName ?? '');
    setGuardianEmailInput(myConsent.guardianEmail ?? '');
    setSupportNameInput(myConsent.supportContactName ?? '');
    setSupportPhoneInput(myConsent.supportContactPhone ?? '');
  }, [
    myConsent?.guardianName,
    myConsent?.guardianEmail,
    myConsent?.supportContactName,
    myConsent?.supportContactPhone,
  ]);

  // Run 20-minute urge timer
  useEffect(() => {
    if (!urgeRunning) return;
    const id = window.setInterval(() => {
      setUrgeSecondsLeft((prev) => {
        if (prev <= 1) {
          setUrgeRunning(false);
          solaceAudio.playSoftChime(587);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [urgeRunning]);

  // Run 15-second overdose cancel window
  useEffect(() => {
    if (overdoseCountdown === null) return;
    if (overdoseCountdown === 0) {
      const summary =
        evaluation?.assessmentSummary ||
        `Overdose-pattern vitals detected (SpO2 ${metrics.spo2}%, HR ${metrics.hr} bpm, Resp ${metrics.respRate}/min).`;
      setOverdoseCountdown(null);
      void triggerOverdoseEmergencyAlert(summary);
      setOverdoseDispatchedMsg(
        'Emergency EMS & Care/Guardian medical safety alert dispatched with GPS coordinates.'
      );
      return;
    }
    const timer = window.setTimeout(() => {
      setOverdoseCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [overdoseCountdown, evaluation?.assessmentSummary, metrics.spo2, metrics.hr, metrics.respRate, triggerOverdoseEmergencyAlert]);

  const activeCoords = useMemo(
    () => ({
      latitude: mySafety?.latitude ?? 12.9716,
      longitude: mySafety?.longitude ?? 77.5946,
    }),
    [mySafety?.latitude, mySafety?.longitude]
  );

  const myBiometrics = useMemo(
    () => biometricLogs.filter((b) => b.userId === authUser?.uid),
    [biometricLogs, authUser?.uid]
  );
  const latestBiometric = myBiometrics[myBiometrics.length - 1] ?? null;

  const myWithdrawals = useMemo(
    () => withdrawalLogs.filter((w) => w.userId === authUser?.uid),
    [withdrawalLogs, authUser?.uid]
  );
  const latestWithdrawal = myWithdrawals[myWithdrawals.length - 1] ?? null;

  const myTriggers = useMemo(
    () => triggerJournals.filter((t) => t.userId === authUser?.uid),
    [triggerJournals, authUser?.uid]
  );

  const myMeds = useMemo(
    () => matMedications.filter((m) => m.userId === authUser?.uid),
    [matMedications, authUser?.uid]
  );

  const myPunchIns = useMemo(
    () => punchIns.filter((p) => p.userId === authUser?.uid),
    [punchIns, authUser?.uid]
  );
  const latestPunchIn = myPunchIns[myPunchIns.length - 1] ?? null;

  const assignedDoctor = useMemo(
    () => allProfiles.find((p) => p.uid === myProfile?.assignedDoctorId),
    [allProfiles, myProfile?.assignedDoctorId]
  );

  const riskInsight = useMemo(
    () =>
      computePersonalRelapseRiskInsight({
        latestBiometric,
        latestWithdrawal,
        matMedications: myMeds,
        recentTriggers: myTriggers,
        latestPunchIn,
      }),
    [latestBiometric, latestWithdrawal, myMeds, myTriggers, latestPunchIn]
  );

  const triggerPatternSummary = useMemo(
    () => buildTriggerPatternSummary(myTriggers),
    [myTriggers]
  );

  const sobrietyDays = myProfile?.sobrietyDays ?? 1;
  const savedMoney = Math.round(sobrietyDays * dailySpend);
  const savedHours = Math.round(sobrietyDays * hoursReclaimedPerDay);

  const earnedBadges = useMemo(() => {
    return [
      { id: 'seed', title: 'Day 1 Seed', unlocked: sobrietyDays >= 1, detail: 'Started recovery' },
      { id: 'week1', title: '7-Day Steady', unlocked: sobrietyDays >= 7, detail: '1 full week' },
      { id: 'week2', title: '14-Day Clarity', unlocked: sobrietyDays >= 14, detail: 'Baseline stabilised' },
      {
        id: 'streak',
        title: 'Quest Rhythm',
        unlocked: questStreak >= 3 || completedQuestIds.length >= 2,
        detail: `${questStreak}d quest streak`,
      },
      {
        id: 'surfer',
        title: 'Urge Surfer',
        unlocked: myTriggers.some((t) => t.outcome !== 'SLIPPED'),
        detail: 'Used coping toolkit',
      },
    ];
  }, [sobrietyDays, questStreak, completedQuestIds.length, myTriggers]);

  const handleEvaluateTelemetry = async (overrideMetrics?: WearableMetricsInput) => {
    const activeMetrics = overrideMetrics ?? metrics;
    if (overrideMetrics) setMetrics(overrideMetrics);
    setEvaluating(true);
    setOverdoseDispatchedMsg(null);
    try {
      let result: TelemetryEvaluationResponse;
      if (localMlOnly) {
        result = evaluateTelemetryOnDevice(
          activeMetrics,
          myConsent,
          {
            doctorName: assignedDoctor?.displayName,
            guardianName: myConsent?.guardianName,
          },
          activeCoords
        );
      } else {
        const res = await fetch('/api/telemetry/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metrics: activeMetrics,
            baseline: {
              baselineHr: activeMetrics.baselineHr,
              baselineHrv: activeMetrics.baselineHrv,
              baselineRemPct: activeMetrics.baselineRemPct,
            },
            consentPermissions: {
              tier2ClinicianSummary: Boolean(myConsent?.shareTelemetryWithDoctor),
              tier2GuardianAlert: Boolean(myConsent?.guardianShareHealthSummary),
              doctorName: assignedDoctor?.displayName,
              guardianName: myConsent?.guardianName,
            },
            gps: activeCoords,
          }),
        });
        if (!res.ok) {
          throw new Error('Server evaluation failed; falling back to local edge check.');
        }
        result = (await res.json()) as TelemetryEvaluationResponse;
      }

      setEvaluation(result);
      await logBiometricSnapshot(activeMetrics, result);

      if (result.alertTier === 'TIER_3_CRITICAL_EMERGENCY') {
        setOverdoseCountdown(15);
      } else {
        setOverdoseCountdown(null);
        solaceAudio.playSoftChime(result.alertTier === 'TIER_0_NORMAL' ? 587 : 440);
      }
    } catch {
      const fallback = evaluateTelemetryOnDevice(
        activeMetrics,
        myConsent,
        {
          doctorName: assignedDoctor?.displayName,
          guardianName: myConsent?.guardianName,
        },
        activeCoords
      );
      setEvaluation(fallback);
      await logBiometricSnapshot(activeMetrics, fallback);
      if (fallback.alertTier === 'TIER_3_CRITICAL_EMERGENCY') {
        setOverdoseCountdown(15);
      }
    } finally {
      setEvaluating(false);
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingWithdrawal) return;
    setSavingWithdrawal(true);
    try {
      await logWithdrawalSymptom({
        tremorScore: wTremor,
        hrBpm: wHr,
        tempCelsius: wTemp,
        nauseaLevel: wNausea,
        hoursSinceLastUse: wHours,
        notes: wNotes,
      });
      setWNotes('');
      solaceAudio.playSoftChime(528);
    } finally {
      setSavingWithdrawal(false);
    }
  };

  const handlePairWearable = async () => {
    if (pairingBle) return;
    setPairingBle(true);
    setBleNotice(null);
    try {
      const paired = await pairBluetoothWearable(preferredDeviceName);
      if (paired) {
        setBleNotice(
          `Paired ${paired.deviceName} (${paired.batteryPct ?? 90}% battery) — continuous overnight biometric stream active.`
        );
        solaceAudio.playSoftChime(587);
      }
    } catch (err) {
      setBleNotice(
        err instanceof Error ? err.message : 'Unable to pair Bluetooth wearable right now.'
      );
    } finally {
      setPairingBle(false);
    }
  };

  const handleSyncBleNow = async () => {
    if (syncingBle) return;
    setSyncingBle(true);
    setBleNotice(null);
    try {
      await syncBluetoothTelemetryNow();
      setBleNotice('Synced latest personalized Bluetooth wearable reading to recovery record.');
      solaceAudio.playSoftChime(528);
    } finally {
      setSyncingBle(false);
    }
  };

  const handleTriggerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tPlace.trim() || !tMood.trim() || savingTrigger) return;
    setSavingTrigger(true);
    try {
      await logTriggerEntry({
        place: tPlace,
        mood: tMood,
        people: tPeople || 'Alone',
        cravingLevel: tCraving,
        outcome: tOutcome,
        notes: tNotes,
      });
      setTPlace('');
      setTMood('');
      setTPeople('');
      setTNotes('');
      solaceAudio.playSoftChime(528);
    } finally {
      setSavingTrigger(false);
    }
  };

  const handleAddMat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matName.trim() || !matDose.trim() || savingMat) return;
    setSavingMat(true);
    try {
      await addMatMedication({
        medicationName: matName,
        dosage: matDose,
        scheduleTime: matSchedule,
        nextAppointmentLabel: matAppt,
      });
      setMatName('');
      setMatDose('');
      setMatAppt('');
      solaceAudio.playSoftChime(587);
    } finally {
      setSavingMat(false);
    }
  };

  const handleExportCsv = () => {
    exportClinicalReportCsv({
      memberName: myProfile?.displayName || 'Solace Member',
      sobrietyDays,
      biometrics: myBiometrics,
      withdrawals: myWithdrawals,
      triggers: myTriggers,
      medications: myMeds,
      punchIns: myPunchIns,
    });
  };

  const handleShareMilestoneToCommunity = async () => {
    await createPost(
      'Milestone',
      `Day ${sobrietyDays} steady! Sleep circadian rhythm at ${riskInsight.sleepCircadianScore}/100 and ${savedHours} hours reclaimed for my health.`
    );
    setSharedBadgeFlash(true);
    window.setTimeout(() => setSharedBadgeFlash(false), 3000);
  };

  const handleConfirmGentleRestart = async () => {
    if (restarting) return;
    setRestarting(true);
    try {
      await performGentleRestart(restartReflection);
      setRestartOpen(false);
      setRestartReflection('');
      setRestartDoneMsg(
        'Fresh day counter started gently. Your badges, earned experience, and support team stay intact with zero shaming or automatic parent/police reporting.'
      );
    } finally {
      setRestarting(false);
    }
  };

  const handleToggleConsent = async (
    patch: Parameters<typeof updateConsentSettings>[0]
  ) => {
    setConsentSaving(true);
    try {
      await updateConsentSettings(patch);
    } finally {
      setConsentSaving(false);
    }
  };

  const urgeMins = Math.floor(urgeSecondsLeft / 60)
    .toString()
    .padStart(2, '0');
  const urgeSecs = (urgeSecondsLeft % 60).toString().padStart(2, '0');
  const urgePct = Math.round(((1200 - urgeSecondsLeft) / 1200) * 100);

  return (
    <div className="space-y-6">
      {/* Header Strip & Patient-Owned Exports */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#EA580C]">
            Overnight Biometric Shifts · Bluetooth Wearable
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">
            Recovery Vitals, Toolkit &amp; Consent
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>Save PDF</span>
          </button>
          {myConsent?.supportContactPhone ? (
            <a
              href={`tel:${myConsent.supportContactPhone}`}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>I&apos;m Struggling · {myConsent.supportContactName || 'Sponsor'}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onOpenToughMoment()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>I&apos;m Struggling</span>
            </button>
          )}
        </div>
      </div>

      {/* Non-Punitive Gentle Restart Confirmation Banner */}
      {restartDoneMsg && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 flex items-center justify-between gap-3">
          <span>{restartDoneMsg}</span>
          <button
            type="button"
            onClick={() => setRestartDoneMsg(null)}
            className="text-emerald-700 font-semibold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Overdose 15-Second Cancel Window Banner */}
      <AnimatePresence>
        {overdoseCountdown !== null && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl border-2 border-[#DC2626] bg-red-50 p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
                  Tier 3 Medical Overdose-Pattern Vitals Detected · Safety Cancel Window
                </p>
                <h2 className="font-display text-xl font-bold text-[#1F2937]">
                  Automatic EMS &amp; Emergency Contact Dispatch in{' '}
                  <span className="font-mono-tabular text-[#DC2626]">{overdoseCountdown}s</span>
                </h2>
                <p className="text-xs text-gray-700">
                  SpO2 {metrics.spo2}% · HR {metrics.hr} bpm · Resp {metrics.respRate}/min. This is
                  a medical life-safety override (with GPS coordinates), not punitive monitoring.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setOverdoseCountdown(null);
                    solaceAudio.playSoftChime(587);
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-white border border-gray-300 hover:border-[#1F2937] text-xs font-bold text-[#1F2937] cursor-pointer"
                >
                  False Alarm · I Am Safe (Cancel)
                </button>
                <button
                  type="button"
                  onClick={() => setOverdoseCountdown(0)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold cursor-pointer"
                >
                  Dispatch Emergency Now
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {overdoseDispatchedMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-900">
          {overdoseDispatchedMsg}
        </div>
      )}

      {/* Sub-Navigation Pills */}
      <div className="flex items-center gap-2 border-b border-[#F3F4F6] pb-3 overflow-x-auto no-scrollbar no-print">
        {(
          [
            { id: 'biometrics', label: 'Bluetooth & Overnight Vitals', Icon: HeartPulse },
            { id: 'toolkit', label: 'Coping Toolkit & MAT', Icon: Waves },
            { id: 'consent', label: 'Location, Safety & Consent', Icon: Lock },
          ] as Array<{ id: CareSubTab; label: string; Icon: React.ComponentType<{ className?: string }> }>
        ).map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
                window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
              }}
              className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#EA580C] text-white'
                  : 'bg-white border border-[#E5E7EB] text-[#1F2937] hover:border-[#F59E0B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: BLUETOOTH WEARABLE, OVERNIGHT SHIFTS & BIOMETRICS */}
      {subTab === 'biometrics' && (
        <div className="space-y-5">
          {/* Personalized Bluetooth Wearable Always-On Connection Card */}
          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EA580C]">
                    <Bluetooth className="w-4 h-4" />
                    <span>Personalized Bluetooth Wearable</span>
                  </span>
                  {myProfile?.pairedWearable?.connected ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                      Connected · {myProfile.pairedWearable.deviceName}
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                      Ready to Pair
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500">
                  Tracks overnight respiratory rate &amp; SpO₂ shifts, disrupted REM / sleep fragmentation, and overnight HR rises / HRV drops continuously over Bluetooth.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={preferredDeviceName}
                  onChange={(e) => setPreferredDeviceName(e.target.value)}
                  aria-label="Personalized wearable name"
                  placeholder="Device name (e.g. Polar H10)"
                  className="h-11 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
                <button
                  type="button"
                  disabled={pairingBle}
                  onClick={() => void handlePairWearable()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Bluetooth className="w-4 h-4" />
                  <span>
                    {pairingBle
                      ? 'Pairing...'
                      : myProfile?.pairedWearable?.connected
                        ? 'Re-Pair Bluetooth'
                        : 'Pair Bluetooth Watch'}
                  </span>
                </button>
                {myProfile?.pairedWearable?.connected && (
                  <>
                    <button
                      type="button"
                      disabled={syncingBle}
                      onClick={() => void handleSyncBleNow()}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>{syncingBle ? 'Syncing...' : 'Sync Reading'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void disconnectBluetoothWearable()}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-red-300 text-xs font-semibold text-red-700 cursor-pointer whitespace-nowrap"
                    >
                      Unpair
                    </button>
                  </>
                )}
              </div>
            </div>

            {bleNotice && (
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2">
                {bleNotice}
              </p>
            )}

            {/* Live Overnight & Sleep-Shift Metrics Grid (Flat hairline grid) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-[#F3F4F6] text-xs">
              <div className="py-1">
                <p className="text-gray-500">Overnight HR Shift</p>
                <p className="font-mono-tabular text-lg font-bold text-[#1F2937] mt-0.5">
                  {liveWearablePacket?.hr ?? latestBiometric?.hr ?? metrics.hr} bpm
                  <span className="text-xs font-semibold text-[#EA580C] ml-1.5">
                    ({(liveWearablePacket?.overnightHrRisePct ?? latestBiometric?.overnightHrRisePct ?? 0) >= 0 ? '+' : ''}
                    {liveWearablePacket?.overnightHrRisePct ?? latestBiometric?.overnightHrRisePct ?? 0}%)
                  </span>
                </p>
              </div>
              <div className="py-1">
                <p className="text-gray-500">Overnight HRV Drop</p>
                <p className="font-mono-tabular text-lg font-bold text-[#1F2937] mt-0.5">
                  {liveWearablePacket?.hrv ?? latestBiometric?.hrv ?? metrics.hrv} ms
                  <span className="text-xs font-semibold text-[#EA580C] ml-1.5">
                    (-{liveWearablePacket?.overnightHrvDropPct ?? latestBiometric?.overnightHrvDropPct ?? 0}%)
                  </span>
                </p>
              </div>
              <div className="py-1">
                <p className="text-gray-500">Sleep REM &amp; Fragmentation</p>
                <p className="font-mono-tabular text-lg font-bold text-[#1F2937] mt-0.5">
                  {liveWearablePacket?.remSleepPct ?? latestBiometric?.remSleepPct ?? metrics.remSleepPct}% REM ·{' '}
                  {liveWearablePacket?.sleepFragmentation ?? latestBiometric?.sleepFragmentation ?? 14}% frag
                </p>
              </div>
              <div className="py-1">
                <p className="text-gray-500 inline-flex items-center gap-1">
                  <span>Sleep SpO₂ / Resp Shift</span>
                  {myProfile?.pairedWearable?.batteryPct !== undefined && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 font-mono-tabular ml-1">
                      <BatteryCharging className="w-3 h-3" />
                      {myProfile.pairedWearable.batteryPct}%
                    </span>
                  )}
                </p>
                <p className="font-mono-tabular text-lg font-bold text-[#1F2937] mt-0.5">
                  {liveWearablePacket?.spo2 ?? latestBiometric?.spo2 ?? metrics.spo2}% ·{' '}
                  {liveWearablePacket?.respRate ?? latestBiometric?.respRate ?? metrics.respRate}/min
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Explainable AI Predictive Craving Window */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#EA580C] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Explainable Craving Prediction Engine</span>
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#1F2937] mt-0.5">
                    {riskInsight.predictionWindow}
                  </h2>
                </div>

                <div className="text-right">
                  <span className="text-[11px] text-gray-500 block">Personal Risk Score</span>
                  <span
                    className={`font-mono-tabular text-2xl font-bold ${
                      riskInsight.band === 'HIGH'
                        ? 'text-[#DC2626]'
                        : riskInsight.band === 'ELEVATED'
                          ? 'text-[#EA580C]'
                          : 'text-emerald-700'
                    }`}
                  >
                    {riskInsight.score}/100
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5">
                  <p className="text-[11px] text-gray-500 flex items-center gap-1">
                    <Moon className="w-3.5 h-3.5 text-[#EA580C]" />
                    <span>Sleep &amp; Circadian</span>
                  </p>
                  <p className="font-mono-tabular text-xl font-bold text-[#1F2937] mt-1">
                    {riskInsight.sleepCircadianScore}/100
                  </p>
                </div>
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5">
                  <p className="text-[11px] text-gray-500 flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-[#EA580C]" />
                    <span>Latest HRV</span>
                  </p>
                  <p className="font-mono-tabular text-xl font-bold text-[#1F2937] mt-1">
                    {latestBiometric?.hrv ?? metrics.hrv} ms
                  </p>
                </div>
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3.5 col-span-2 sm:col-span-1">
                  <p className="text-[11px] text-gray-500 flex items-center gap-1">
                    <Cpu className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Edge Privacy Mode</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setLocalMlOnly((v) => !v)}
                    className="mt-1.5 text-xs font-semibold text-emerald-800 hover:underline cursor-pointer text-left"
                  >
                    {localMlOnly ? 'On-Device ML (Zero Upload)' : 'Server AI Sync Active'}
                  </button>
                </div>
              </div>

              {/* Explainable Contributors */}
              <div className="space-y-2.5 pt-2 border-t border-[#F3F4F6]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1F2937]">
                    Why this score? (Transparent Feature Attribution)
                  </span>
                  <span className="text-gray-500">Shown privately to you first</span>
                </div>
                {riskInsight.contributors.length === 0 ? (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                    {riskInsight.explainableHeadline}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {riskInsight.contributors.map((c) => (
                      <div
                        key={c.factor}
                        className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#1F2937]">{c.factor}</p>
                          <p className="text-gray-600">{c.detail}</p>
                        </div>
                        <span className="font-mono-tabular font-bold text-[#EA580C] shrink-0">
                          +{c.points} pts
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Money & Health Saved + Badges + Non-Punitive Gentle Restart */}
            <section className="lg:col-span-5 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#EA580C]" />
                  <h2 className="font-display text-base font-bold text-[#1F2937]">
                    Milestones, Health &amp; Savings
                  </h2>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-emerald-700">
                  Day {sobrietyDays} Steady
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3.5">
                  <p className="text-[11px] text-amber-900">Money Reclaimed</p>
                  <p className="font-mono-tabular text-xl font-bold text-[#1F2937] mt-0.5">
                    {savedMoney.toLocaleString()}
                  </p>
                  <label className="text-[10px] text-gray-500 flex items-center gap-1 mt-1.5">
                    <span>Est/day:</span>
                    <input
                      type="number"
                      min={0}
                      value={dailySpend}
                      onChange={(e) => setDailySpend(Math.max(0, Number(e.target.value)))}
                      className="w-16 px-1.5 py-0.5 rounded bg-white border border-amber-200 font-mono-tabular text-[11px]"
                    />
                  </label>
                </div>

                <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3.5">
                  <p className="text-[11px] text-emerald-900">Healthy Hours Saved</p>
                  <p className="font-mono-tabular text-xl font-bold text-[#1F2937] mt-0.5">
                    {savedHours} hrs
                  </p>
                  <label className="text-[10px] text-gray-500 flex items-center gap-1 mt-1.5">
                    <span>Hrs/day:</span>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      value={hoursReclaimedPerDay}
                      onChange={(e) =>
                        setHoursReclaimedPerDay(Math.max(0, Number(e.target.value)))
                      }
                      className="w-14 px-1.5 py-0.5 rounded bg-white border border-emerald-200 font-mono-tabular text-[11px]"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {earnedBadges.map((b) => (
                  <div
                    key={b.id}
                    className={`rounded-xl border px-2.5 py-2 text-[11px] ${
                      b.unlocked
                        ? 'bg-[#FFFDF9] border-amber-200 text-[#1F2937]'
                        : 'bg-gray-50 border-[#F3F4F6] text-gray-400'
                    }`}
                  >
                    <p className="font-semibold truncate">{b.title}</p>
                    <p className="text-[10px] truncate">{b.detail}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F3F4F6]">
                <button
                  type="button"
                  onClick={() => void handleShareMilestoneToCommunity()}
                  className="text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer"
                >
                  {sharedBadgeFlash ? 'Shared to Community!' : 'Share Milestone to Community'}
                </button>
                <button
                  type="button"
                  onClick={() => setRestartOpen(true)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Gentle Restart</span>
                </button>
              </div>
            </section>
          </div>

          {/* Wearable Watch Biometric & Confounder Evaluator */}
          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1F2937]">
                  Wearable Telemetry &amp; Baseline Evaluator
                </h2>
                <p className="text-xs text-gray-500">
                  Filters exercise (&gt;20 steps/min) &amp; fever (+0.8°C) before scoring 14-day baseline deviations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleEvaluateTelemetry()}
                disabled={evaluating}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <HeartPulse className="w-4 h-4" />
                <span>{evaluating ? 'Analyzing Vitals...' : 'Evaluate & Save Watch Snapshot'}</span>
              </button>
            </div>

            {/* Scenario Presets */}
            <div className="flex flex-wrap gap-2">
              {WEARABLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => void handleEvaluateTelemetry(preset.metrics)}
                  className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-medium text-[#1F2937] cursor-pointer text-left"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Manual Wearable Signal Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-9 gap-2.5">
              {(
                [
                  { key: 'hr', label: 'HR (bpm)', min: 32, max: 180, step: 1 },
                  { key: 'hrv', label: 'HRV (ms)', min: 10, max: 120, step: 1 },
                  { key: 'spo2', label: 'Sleep SpO2 %', min: 75, max: 100, step: 1 },
                  { key: 'respRate', label: 'Resp/min', min: 4, max: 32, step: 1 },
                  { key: 'sleepHours', label: 'Sleep (h)', min: 0, max: 12, step: 0.2 },
                  { key: 'remSleepPct', label: 'REM (%)', min: 0, max: 45, step: 1 },
                  { key: 'sleepFragmentation', label: 'Frag (%)', min: 0, max: 100, step: 1 },
                  { key: 'skinTempDev', label: 'Temp °C', min: -1.5, max: 2.5, step: 0.1 },
                  { key: 'stepsPerMin', label: 'Steps/min', min: 0, max: 140, step: 1 },
                ] as Array<{ key: keyof WearableMetricsInput; label: string; min: number; max: number; step: number }>
              ).map(({ key, label, min, max, step }) => (
                <div key={key} className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-2.5">
                  <label className="block text-[11px] text-gray-500 mb-1 truncate">{label}</label>
                  <input
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    value={Number(metrics[key] ?? 0)}
                    onChange={(e) =>
                      setMetrics((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                    }
                    className="w-full px-2 py-1 rounded-lg bg-white border border-[#E5E7EB] font-mono-tabular text-xs font-semibold text-[#1F2937]"
                  />
                </div>
              ))}
            </div>

            {/* Evaluation Output Banner */}
            {evaluation && (
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  evaluation.alertTier === 'TIER_3_CRITICAL_EMERGENCY'
                    ? 'bg-red-50 border-red-300'
                    : evaluation.alertTier === 'TIER_2_RELAPSE_RISK'
                      ? 'bg-orange-50 border-orange-300'
                      : evaluation.alertTier === 'TIER_1_SOFT_CHECKIN'
                        ? 'bg-amber-50 border-amber-300'
                        : 'bg-emerald-50/70 border-emerald-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-[#1F2937]">
                    {evaluation.alertTier} · Confounder: {evaluation.confounderFlag}
                  </span>
                  <span className="text-[11px] text-gray-600">{evaluation.framingNotice}</span>
                </div>

                <p className="text-sm font-medium text-[#1F2937]">{evaluation.assessmentSummary}</p>

                {evaluation.alertTier === 'TIER_1_SOFT_CHECKIN' && (
                  <div className="rounded-xl bg-white border border-amber-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-gray-700">{evaluation.selfCheckInPrompt}</p>
                    <button
                      type="button"
                      onClick={() => setGroundingOpen(true)}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#EA580C] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Open 2-Min Grounding Exercise
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  {evaluation.recipientNotifications.map((n, idx) => (
                    <div
                      key={`${n.role}-${idx}`}
                      className="rounded-xl bg-white/90 border border-[#E5E7EB] p-2.5 text-[11px]"
                    >
                      <p className="font-semibold text-[#1F2937] flex items-center justify-between">
                        <span>{n.recipient}</span>
                        <span className={n.delivered ? 'text-emerald-700' : 'text-gray-500'}>
                          {n.delivered ? 'Sent' : 'Blocked by Consent'}
                        </span>
                      </p>
                      <p className="text-gray-600 mt-0.5">{n.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Withdrawal Symptom Tracker */}
            <div className="pt-3 border-t border-[#F3F4F6]">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Thermometer className="w-4 h-4 text-[#EA580C]" />
                  <h3 className="font-display text-sm font-bold text-[#1F2937]">
                    Withdrawal Symptom &amp; Tremor Tracker
                  </h3>
                </div>
                <form
                  onSubmit={(e) => void handleWithdrawalSubmit(e)}
                  className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-3"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="text-gray-500 block">Hours Since Last Use</span>
                      <input
                        type="number"
                        min={0}
                        value={wHours}
                        onChange={(e) => setWHours(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-mono-tabular"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-gray-500 block">IMU Tremor (0-10)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={wTremor}
                        onChange={(e) => setWTremor(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-mono-tabular"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-gray-500 block">HR (bpm)</span>
                      <input
                        type="number"
                        min={35}
                        max={180}
                        value={wHr}
                        onChange={(e) => setWHr(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-mono-tabular"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-gray-500 block">Temp (°C)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={34}
                        max={42}
                        value={wTemp}
                        onChange={(e) => setWTemp(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-mono-tabular"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-gray-500 block">Nausea (0-10)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={wNausea}
                        onChange={(e) => setWNausea(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-mono-tabular"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={wNotes}
                    onChange={(e) => setWNotes(e.target.value)}
                    placeholder="Optional physical note (sweating, restlessness, hydration)..."
                    className="w-full px-3 py-2 rounded-lg bg-white border border-[#E5E7EB] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingWithdrawal}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingWithdrawal ? 'Logging...' : 'Log Withdrawal Snapshot'}
                  </button>
                </form>

                {myWithdrawals.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {[...myWithdrawals].reverse().map((w) => (
                      <div
                        key={w.id}
                        className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-mono-tabular text-[#1F2937] font-semibold">
                          +{w.hoursSinceLastUse}h · Tremor {w.tremorScore}/10 · Nausea {w.nauseaLevel}/10 ·{' '}
                          {w.tempCelsius}°C
                        </span>
                        <span className="text-gray-500">{formatFirestoreTime(w.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 2: IN-THE-MOMENT TOOLKIT, TRIGGERS, USER HIGH-RISK ZONES & MAT */}
      {subTab === 'toolkit' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 20-Minute Urge-Surfing Wave Timer & Grounding */}
            <section className="lg:col-span-5 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Waves className="w-4 h-4 text-[#EA580C]" />
                <h2 className="font-display text-base font-bold text-[#1F2937]">
                  20-Minute Urge-Surfing Wave Timer
                </h2>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">
                Neurobiological cravings rise like a wave, crest within ~15–20 minutes, and recede naturally if you stay anchored.
              </p>

              <div className="rounded-2xl bg-[#FFFDF9] border border-amber-200 p-5 text-center space-y-3">
                <p className="font-mono-tabular text-4xl font-bold text-[#1F2937]">
                  {urgeMins}:{urgeSecs}
                </p>
                <div className="w-full h-2.5 rounded-full bg-amber-100 overflow-hidden">
                  <div
                    className="h-full bg-[#EA580C] transition-all duration-500"
                    style={{ width: `${urgePct}%` }}
                  />
                </div>
                <p className="text-[11px] text-gray-500">
                  {urgeRunning
                    ? 'Wave active — keep breathing calmly through the crest.'
                    : 'Tap Start when an urge hits to ride out the full 20-minute peak.'}
                </p>
                <div className="flex items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setUrgeRunning((r) => !r)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {urgeRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{urgeRunning ? 'Pause' : 'Ride the Wave'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUrgeRunning(false);
                      setUrgeSecondsLeft(20 * 60);
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-gray-700 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setGroundingOpen(true)}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wind className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>2-Min Grounding (5-4-3-2-1)</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAiDrawer}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] cursor-pointer"
                >
                  CBT Chat with Sunny
                </button>
              </div>
            </section>

            {/* User-Owned Trigger Journal & Personal Pattern Map */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#1F2937]">
                  Trigger Journal &amp; Personal Pattern Map
                </h2>
                <span className="font-mono-tabular text-xs font-semibold text-emerald-700">
                  {triggerPatternSummary.copingSuccessRate}% surfed without slip
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                  <p className="text-[11px] text-gray-500">Top Trigger Places</p>
                  <p className="font-semibold text-[#1F2937] mt-1">
                    {triggerPatternSummary.topPlaces.map((p) => `${p.label} (${p.count})`).join(', ') || 'None yet'}
                  </p>
                </div>
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                  <p className="text-[11px] text-gray-500">Top Preceding Moods</p>
                  <p className="font-semibold text-[#1F2937] mt-1">
                    {triggerPatternSummary.topMoods.map((m) => `${m.label} (${m.count})`).join(', ') || 'None yet'}
                  </p>
                </div>
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                  <p className="text-[11px] text-gray-500">Social Context</p>
                  <p className="font-semibold text-[#1F2937] mt-1">
                    {triggerPatternSummary.topPeople.map((p) => `${p.label} (${p.count})`).join(', ') || 'None yet'}
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleTriggerSubmit(e)} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={tPlace}
                    onChange={(e) => setTPlace(e.target.value)}
                    placeholder="Place (e.g., Home evening, Commute)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={tMood}
                    onChange={(e) => setTMood(e.target.value)}
                    placeholder="Mood (e.g., Lonely, Exhausted)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="text"
                    value={tPeople}
                    onChange={(e) => setTPeople(e.target.value)}
                    placeholder="People (e.g., Alone, Coworkers)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                  <label className="text-xs text-gray-600 flex items-center gap-2">
                    <span>Craving ({tCraving}/10):</span>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={tCraving}
                      onChange={(e) => setTCraving(Number(e.target.value))}
                      className="flex-1 solace-slider"
                    />
                  </label>
                  <select
                    value={tOutcome}
                    onChange={(e) => setTOutcome(e.target.value as TriggerOutcome)}
                    className="h-9 px-2.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  >
                    <option value="GROUNDED">Used Grounding / Breathing</option>
                    <option value="RIDING_WAVE">Rode Out 20m Wave</option>
                    <option value="REACHED_OUT">Called Sponsor / Therapist</option>
                    <option value="SLIPPED">Had a Slip (Non-Punitive Log)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={savingTrigger}
                    className="h-9 px-4 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingTrigger ? 'Saving...' : 'Log Trigger Pattern'}
                  </button>
                </div>
                <input
                  type="text"
                  value={tNotes}
                  onChange={(e) => setTNotes(e.target.value)}
                  placeholder="Optional reflection on what helped..."
                  className="w-full h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                />
              </form>

              {myTriggers.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                  {[...myTriggers].reverse().map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong>{t.place}</strong> · {t.mood} · {t.people} (Craving {t.cravingLevel}/10)
                      </span>
                      <span className="font-mono-tabular text-[11px] font-semibold text-emerald-700">
                        {t.outcome}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* MAT Medication & Appointment Adherence */}
          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Pill className="w-4 h-4 text-[#EA580C]" />
                <h2 className="font-display text-base font-bold text-[#1F2937]">
                  MAT Medication &amp; Appointment Adherence
                </h2>
              </div>

              <form onSubmit={(e) => void handleAddMat(e)} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={matName}
                    onChange={(e) => setMatName(e.target.value)}
                    placeholder="Medication (e.g., Naltrexone)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={matDose}
                    onChange={(e) => setMatDose(e.target.value)}
                    placeholder="Dosage (e.g., 50 mg)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={matSchedule}
                    onChange={(e) => setMatSchedule(e.target.value)}
                    placeholder="Schedule (e.g., 08:30 Daily)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="text"
                    value={matAppt}
                    onChange={(e) => setMatAppt(e.target.value)}
                    placeholder="Next Clinic Appointment"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingMat}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                >
                  {savingMat ? 'Adding...' : 'Add Medication / Reminder'}
                </button>
              </form>

              <div className="space-y-2">
                {myMeds.map((med) => (
                  <div
                    key={med.id}
                    className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1F2937]">
                          {med.medicationName} · {med.dosage}
                        </p>
                        <p className="text-gray-500">
                          {med.scheduleTime}
                          {med.nextAppointmentLabel ? ` · Appt: ${med.nextAppointmentLabel}` : ''}
                        </p>
                      </div>
                      <span
                        className={`font-mono-tabular text-[11px] font-bold ${
                          med.status === 'ON_TRACK'
                            ? 'text-emerald-700'
                            : med.status === 'DUE'
                              ? 'text-[#EA580C]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        {med.status} (Missed: {med.missedCount})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void updateMatMedicationStatus(med.id, 'ON_TRACK')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 cursor-pointer"
                      >
                        Mark Taken
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateMatMedicationStatus(med.id, 'DUE')}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800 cursor-pointer"
                      >
                        Due
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateMatMedicationStatus(med.id, 'MISSED')}
                        className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-[11px] font-semibold text-red-700 cursor-pointer"
                      >
                        Log Missed
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMatMedication(med.id)}
                        className="ml-auto text-[11px] text-gray-400 hover:text-red-600 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
        </div>
      )}

      {/* SUB-TAB 3: CONSENT MATRIX, LOCATION CHECK-IN & SAFETY VS SUPPORT ARCHITECTURE */}
      {subTab === 'consent' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Clinician & Guardian Granular Consent Controls */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#1F2937] inline-flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#EA580C]" />
                    <span>Transparent Consent Controls</span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    You decide exactly what clinicians and family see. Revoking hides records immediately.
                  </p>
                </div>
                {consentSaving && <span className="text-xs text-[#EA580C]">Updating...</span>}
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-gray-700">
                  Clinician Visibility ({assignedDoctor?.displayName || 'Unassigned Doctor'})
                </p>
                {(
                  [
                    {
                      key: 'shareTelemetryWithDoctor',
                      label: 'Share Wearable Telemetry & Baseline Summaries',
                      val: Boolean(myConsent?.shareTelemetryWithDoctor),
                    },
                    {
                      key: 'shareSleepWithDoctor',
                      label: 'Share Sleep & Circadian Recovery Scores',
                      val: Boolean(myConsent?.shareSleepWithDoctor),
                    },
                    {
                      key: 'shareWithdrawalWithDoctor',
                      label: 'Share Withdrawal Tremor / Nausea Logs',
                      val: Boolean(myConsent?.shareWithdrawalWithDoctor),
                    },
                    {
                      key: 'shareTriggersWithDoctor',
                      label: 'Share Trigger Pattern Journal',
                      val: Boolean(myConsent?.shareTriggersWithDoctor),
                    },
                    {
                      key: 'shareMatWithDoctor',
                      label: 'Share MAT Medication & Appointment Adherence',
                      val: Boolean(myConsent?.shareMatWithDoctor),
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-3.5 py-2.5 text-xs cursor-pointer"
                  >
                    <span className="text-[#1F2937] font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.val}
                      onChange={(e) =>
                        void handleToggleConsent({ [item.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#EA580C] cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-2.5 pt-3 border-t border-[#F3F4F6]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-gray-700">
                    Live GPS Sharing Scope (Family Members Only by Default)
                  </p>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                    Family-Only Protected
                  </span>
                </div>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  Your live GPS streams exclusively to linked Family Members. Your Assigned Doctor remains blocked unless you consent below or your Guardian activates crisis location sharing.
                </p>
                {(myConsent?.guardianCrisisShareToDoctor ||
                  mySafety?.guardianCrisisShareToDoctor) && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-[#B91C1C]">
                    <strong>Guardian Crisis Location Override Active:</strong> Assigned Doctor
                    can temporarily view your live GPS until your Guardian ends crisis mode.
                  </div>
                )}
                {(
                  [
                    {
                      key: 'shareLiveLocationWithDoctor',
                      label: 'Consent: Share My Live GPS with Assigned Doctor',
                      val: Boolean(
                        myConsent?.shareLiveLocationWithDoctor ??
                          mySafety?.memberShareLocationWithDoctor
                      ),
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-3.5 py-2.5 text-xs cursor-pointer"
                  >
                    <span className="text-[#1F2937] font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.val}
                      onChange={(e) =>
                        void handleToggleConsent({ [item.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#EA580C] cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-2.5 pt-3 border-t border-[#F3F4F6]">
                <p className="text-xs font-semibold text-gray-700">
                  Guardian / Family Opt-In Visibility (Zero Backdoor Surveillance)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={guardianNameInput}
                    onChange={(e) => setGuardianNameInput(e.target.value)}
                    placeholder="Guardian name (e.g. Sarah Lin)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="email"
                    value={guardianEmailInput}
                    onChange={(e) => setGuardianEmailInput(e.target.value)}
                    placeholder="Guardian email (family live GPS access)"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="text"
                    value={supportNameInput}
                    onChange={(e) => setSupportNameInput(e.target.value)}
                    placeholder="Sponsor / Support contact"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                  <input
                    type="tel"
                    value={supportPhoneInput}
                    onChange={(e) => setSupportPhoneInput(e.target.value)}
                    placeholder="Sponsor phone"
                    className="h-9 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleToggleConsent({
                      guardianName: guardianNameInput,
                      guardianEmail: guardianEmailInput,
                      supportContactName: supportNameInput,
                      supportContactPhone: supportPhoneInput,
                    })
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold cursor-pointer"
                >
                  Save Family &amp; Support Contacts
                </button>

                {(
                  [
                    {
                      key: 'guardianShareMilestones',
                      label: 'Share Sobriety Milestones & Badges Only',
                      val: Boolean(myConsent?.guardianShareMilestones),
                    },
                    {
                      key: 'guardianShareMoodSummary',
                      label: 'Share General Mood Summary (Excludes Journal Transcripts)',
                      val: Boolean(myConsent?.guardianShareMoodSummary),
                    },
                    {
                      key: 'guardianShareHealthSummary',
                      label: 'Share High-Level Health Readiness Summary (Off by default)',
                      val: Boolean(myConsent?.guardianShareHealthSummary),
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] px-3.5 py-2.5 text-xs cursor-pointer"
                  >
                    <span className="text-[#1F2937] font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.val}
                      onChange={(e) =>
                        void handleToggleConsent({ [item.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#EA580C] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </section>

            {/* Right 5 Cols: Protected Live Location + 48-Hour Opt-In Escalation Safety */}
            <div className="lg:col-span-5 space-y-5">
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1F2937] inline-flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-700" />
                    <span>Family-Only GPS &amp; 48h Safety Ladder</span>
                  </h3>
                  <span className="font-mono-tabular text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                    {locationStatus === 'active' ? 'Family GPS: ACTIVE' : 'GPS Syncing'}
                  </span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Live GPS stays locked to Family Members only unless you consent above or a Guardian triggers crisis sharing. Inactivity follows the 3-step ladder: 24–36h nudge, 44h Ally &amp; Clinician ping, and 48h opt-in minimal welfare dispatch.
                </p>
                {mySafety?.latitude !== undefined && mySafety?.longitude !== undefined && (
                  <p className="font-mono-tabular text-xs font-semibold text-[#1F2937]">
                    {mySafety.latitude.toFixed(5)}, {mySafety.longitude.toFixed(5)} · ±{mySafety.locationAccuracy ?? 0}m
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      refreshLiveLocation();
                      void shareCheckInLocationOnce().then((coords) => {
                        if (coords) {
                          setCheckInFlash(
                            `Live GPS verified (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}).`
                          );
                          solaceAudio.playSoftChime(587);
                        }
                      });
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Verify &amp; Ping Live GPS Now
                  </button>
                </div>
                {checkInFlash && (
                  <p className="text-xs text-emerald-700 font-medium">{checkInFlash}</p>
                )}
              </section>

              {/* Ethics & Clinical Safety Boundaries */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <h3 className="font-display text-sm font-bold text-[#1F2937]">
                    Clinical Safety &amp; Privacy Boundaries
                  </h3>
                </div>
                <div className="rounded-xl bg-red-50/80 border border-red-200 p-3 space-y-1 text-xs">
                  <p className="font-bold text-[#DC2626]">
                    Medical Overdose &amp; Opt-In 48h Welfare Protection
                  </p>
                  <p className="text-gray-700 leading-relaxed">
                    Overdose-pattern vitals (SpO₂ &lt; 90%, depressed respiration) alert your Clinician &amp; Trusted Ally/EMS immediately; missed daily check-ins follow the 24h nudge → 44h Ally/Clinician → 48h opt-in minimal welfare ladder with zero medical data sent to police.
                  </p>
                </div>
                <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 space-y-1 text-xs">
                  <p className="font-bold text-emerald-800">
                    Consent-Gated Recovery Tools
                  </p>
                  <p className="text-gray-700 leading-relaxed">
                    Trigger maps, CBT companion chats, and non-punitive restarts warn <strong>you first</strong> and never expose raw logs to clinicians or guardians without your explicit opt-in consent.
                  </p>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* 2-Minute Somatic Grounding Modal */}
      {groundingOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#F3F4F6] max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1F2937]">
                2-Minute 5-4-3-2-1 Grounding Reset
              </h3>
              <button
                type="button"
                onClick={() => setGroundingOpen(false)}
                className="text-xs font-semibold text-gray-500 hover:text-[#1F2937] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-2.5">
              {GROUNDING_STEPS.map((s) => (
                <div
                  key={s.count}
                  className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3 flex items-start gap-3 text-xs"
                >
                  <span className="w-6 h-6 rounded-full bg-amber-100 text-[#EA580C] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                    {s.count}
                  </span>
                  <p className="text-gray-700 leading-relaxed">{s.label}</p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setGroundingOpen(false);
                solaceAudio.playSoftChime(587);
              }}
              className="w-full min-h-[42px] rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
            >
              I Feel Steadier Now
            </button>
          </div>
        </div>
      )}

      {/* Non-Punitive Relapse Recovery Mode Modal */}
      {restartOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#F3F4F6] max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-[#EA580C]">
              <UserCheck className="w-5 h-5" />
              <h3 className="font-display text-lg font-bold text-[#1F2937]">
                Compassionate Gentle Restart
              </h3>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              Recovery is non-linear. Starting a fresh counter never deletes your learned skills or
              badges, and it <strong>never</strong> sends punitive alerts to parents, doctors, or police.
            </p>
            <textarea
              rows={3}
              value={restartReflection}
              onChange={(e) => setRestartReflection(e.target.value)}
              placeholder="Optional private note: What led up to this, and what kind of care would help right now?"
              className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3 text-xs"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestartOpen(false)}
                className="min-h-[40px] px-4 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restarting}
                onClick={() => void handleConfirmGentleRestart()}
                className="min-h-[40px] px-4 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
              >
                {restarting ? 'Saving...' : 'Confirm Gentle Restart'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
