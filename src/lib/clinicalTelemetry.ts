import type {
  BiometricLog,
  ConsentSettings,
  MatMedication,
  PersonalRelapseRiskInsight,
  PunchInEntry,
  TelemetryAlertTier,
  TelemetryConfounderFlag,
  TelemetryEvaluationResponse,
  TriggerEntry,
  WithdrawalLog,
} from '../types/solace';

export interface WearableMetricsInput {
  hr: number;
  baselineHr: number;
  hrv: number;
  baselineHrv: number;
  eda: number;
  spo2: number;
  respRate: number;
  sleepHours: number;
  remSleepPct: number;
  baselineRemPct: number;
  skinTempDev: number;
  stepsPerMin: number;
  imuTremor: number;
  sleepFragmentation?: number;
  baselineRespRate?: number;
  baselineSpo2?: number;
  unacknowledgedTier1?: boolean;
}

export function computeSleepCircadianScore(
  sleepHours: number,
  remSleepPct: number,
  baselineRemPct: number,
  sleepFragmentation = 12
): number {
  const durationScore = Math.min(55, Math.max(0, (sleepHours / 8) * 55));
  const remRatio = baselineRemPct > 0 ? remSleepPct / baselineRemPct : 1;
  const remScore = Math.min(35, Math.max(0, remRatio * 35));
  const fragPenalty = Math.min(25, Math.max(0, (sleepFragmentation - 12) * 0.65));
  return Math.round(Math.min(100, Math.max(6, durationScore + remScore + 10 - fragPenalty)));
}

/**
 * Pure on-device biometric evaluation emphasizing overnight wearable shifts:
 * 1. Respiratory rate and SpO2 shifts during sleep
 * 2. Disrupted sleep (less REM %, higher fragmentation)
 * 3. Overnight heart rate rises and HRV drops
 * Always framed as "Physiological Distress / Potential Relapse Indicators".
 */
export function evaluateTelemetryOnDevice(
  m: WearableMetricsInput,
  consent?: Partial<ConsentSettings> | null,
  names?: { doctorName?: string; guardianName?: string },
  gps?: { latitude?: number; longitude?: number }
): TelemetryEvaluationResponse {
  const baselineHr = Math.max(40, m.baselineHr || 68);
  const baselineHrv = Math.max(10, m.baselineHrv || 55);
  const baselineRemPct = Math.max(5, m.baselineRemPct || 22);
  const baselineRespRate = Math.max(8, m.baselineRespRate ?? 15);
  const baselineSpo2 = Math.max(92, m.baselineSpo2 ?? 98);
  const fragmentation = Math.max(0, m.sleepFragmentation ?? 12);

  // Rule 2: Filter Confounders First
  const exertionConfounder = m.stepsPerMin > 20;
  const illnessConfounder = m.skinTempDev > 0.8;
  const confounderFlag: TelemetryConfounderFlag = illnessConfounder
    ? 'POSSIBLE_ILLNESS_CONFOUNDER'
    : exertionConfounder
      ? 'NORMAL_ACTIVITY'
      : 'NONE';

  // Rule 3: Evaluate Deviations Against 14-day Baseline (Overnight Priority)
  const flaggedMetrics: string[] = [];

  if (!exertionConfounder && (m.hr >= baselineHr * 1.15 || m.hr > 100)) {
    const pct = Math.round(((m.hr - baselineHr) / baselineHr) * 100);
    flaggedMetrics.push(
      `Overnight HR rise +${Math.max(0, pct)}% (${m.hr} vs ${baselineHr} bpm baseline)`
    );
  }

  if (!exertionConfounder && (m.hrv <= baselineHrv * 0.75 || m.eda > 75)) {
    const dropPct = Math.round(((baselineHrv - m.hrv) / baselineHrv) * 100);
    flaggedMetrics.push(
      `Overnight HRV drop ${dropPct > 0 ? `-${dropPct}%` : 'suppressed'} (${m.hrv} ms vs ${baselineHrv} ms baseline)`
    );
  }

  if (m.remSleepPct <= baselineRemPct * 0.7 || m.sleepHours < 4 || fragmentation >= 30) {
    flaggedMetrics.push(
      `Disrupted sleep (${m.sleepHours.toFixed(1)}h · REM ${m.remSleepPct}% vs ${baselineRemPct}% · Fragmentation ${fragmentation}%)`
    );
  }

  const spo2Drop = Math.round((baselineSpo2 - m.spo2) * 10) / 10;
  const respShift = Math.round((m.respRate - baselineRespRate) * 10) / 10;
  if (m.spo2 < 92 || spo2Drop >= 3.5 || Math.abs(respShift) >= 4) {
    flaggedMetrics.push(
      `Sleep respiratory / SpO2 shift (SpO2 ${m.spo2}% [${spo2Drop > 0 ? `-${spo2Drop}%` : 'steady'}], Resp ${m.respRate}/min [${respShift >= 0 ? `+${respShift}` : respShift}/min])`
    );
  }

  // Rule 4: Tier Assignment
  const isTier3 =
    m.spo2 < 90 ||
    (!exertionConfounder && m.hr > 130) ||
    m.hr < 40 ||
    (m.respRate > 0 && m.respRate < 9);

  let alertTier: TelemetryAlertTier = 'TIER_0_NORMAL';
  if (isTier3) {
    alertTier = 'TIER_3_CRITICAL_EMERGENCY';
  } else if (flaggedMetrics.length >= 3 || (flaggedMetrics.length >= 1 && m.unacknowledgedTier1)) {
    alertTier = 'TIER_2_RELAPSE_RISK';
  } else if (flaggedMetrics.length >= 1 && m.spo2 >= 94) {
    alertTier = 'TIER_1_SOFT_CHECKIN';
  } else if (flaggedMetrics.length >= 1 && m.spo2 < 94) {
    alertTier = 'TIER_2_RELAPSE_RISK';
  }

  // Rule 5: Consent & Safety Escalation Routing
  const recipientNotifications: TelemetryEvaluationResponse['recipientNotifications'] = [];
  if (alertTier === 'TIER_0_NORMAL') {
    recipientNotifications.push({
      role: 'self',
      recipient: 'Member App (Bluetooth Wearable Sync)',
      delivered: true,
      reason:
        confounderFlag === 'NORMAL_ACTIVITY'
          ? 'Elevated HR explained by movement (>20 steps/min -> NORMAL_ACTIVITY).'
          : 'Overnight vitals, respiration, and sleep architecture remain within 14-day baseline.',
    });
  } else if (alertTier === 'TIER_1_SOFT_CHECKIN') {
    recipientNotifications.push({
      role: 'self',
      recipient: 'Member Self Check-In Only',
      delivered: true,
      reason: 'Tier 1 gentle prompt triggered first; guardians and care team NOT notified.',
    });
  } else if (alertTier === 'TIER_2_RELAPSE_RISK') {
    recipientNotifications.push({
      role: 'self',
      recipient: 'Member App',
      delivered: true,
      reason: 'Multi-metric overnight distress detected at rest; coping toolkit suggested.',
    });
    recipientNotifications.push({
      role: 'clinician',
      recipient: names?.doctorName || 'Assigned Clinician',
      delivered: Boolean(consent?.shareTelemetryWithDoctor),
      reason: consent?.shareTelemetryWithDoctor
        ? 'Clinical non-diagnostic summary shared per explicit consent.'
        : 'Blocked — member telemetry consent to doctor is OFF.',
    });
    recipientNotifications.push({
      role: 'guardian',
      recipient: consent?.guardianName || names?.guardianName || 'Authorized Guardian',
      delivered: Boolean(consent?.guardianShareHealthSummary),
      reason: consent?.guardianShareHealthSummary
        ? 'Summary alert shared per guardian opt-in.'
        : 'Blocked — guardian health summary sharing is OFF.',
    });
  } else {
    const gpsText =
      gps?.latitude !== undefined && gps?.longitude !== undefined
        ? `Live GPS ${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}`
        : 'Live GPS Coordinates';
    recipientNotifications.push(
      {
        role: 'ems',
        recipient: 'EMS & Crisis Dispatch (112 / 14416)',
        delivered: true,
        reason: `Overdose-pattern sleep respiration / SpO2 emergency escalation (${gpsText}). Cancel window applies first.`,
      },
      {
        role: 'clinician',
        recipient: names?.doctorName || 'Assigned Clinician',
        delivered: true,
        reason: `Automatic medical overdose-pattern alert (${gpsText}).`,
      },
      {
        role: 'guardian',
        recipient: consent?.guardianName || names?.guardianName || 'Emergency Guardian',
        delivered: true,
        reason: `Medical life-safety emergency override (${gpsText}).`,
      }
    );
  }

  let assessmentSummary =
    'Within 14-day personal baseline. Overnight HR, HRV, respiratory rate, SpO2, and REM sleep look steady.';
  if (alertTier === 'TIER_0_NORMAL' && confounderFlag === 'NORMAL_ACTIVITY') {
    assessmentSummary = `Physical exertion filtered (${m.stepsPerMin} steps/min): Elevated HR (${m.hr} bpm) classified as NORMAL_ACTIVITY rather than relapse distress.`;
  } else if (alertTier === 'TIER_0_NORMAL' && confounderFlag === 'POSSIBLE_ILLNESS_CONFOUNDER') {
    assessmentSummary = `Possible Illness Confounder (+${m.skinTempDev.toFixed(1)}°C skin temp): Overnight metrics may reflect fever/illness rather than Physiological Distress / Potential Relapse Indicators.`;
  } else if (alertTier === 'TIER_1_SOFT_CHECKIN') {
    assessmentSummary = `Early-Warning Self Check-In (Physiological Distress / Potential Relapse Indicators): ${flaggedMetrics.join('; ')}.`;
  } else if (alertTier === 'TIER_2_RELAPSE_RISK') {
    assessmentSummary = `Overnight Physiological Distress / Potential Relapse Indicators at rest${
      illnessConfounder ? ' (note: POSSIBLE_ILLNESS_CONFOUNDER)' : ''
    }: ${flaggedMetrics.join('; ')}.`;
  } else if (alertTier === 'TIER_3_CRITICAL_EMERGENCY') {
    assessmentSummary = `CRITICAL MEDICAL EMERGENCY (Overdose-Pattern Vitals): SpO2 ${m.spo2}%, Resp ${m.respRate}/min, HR ${m.hr} bpm. 15-second cancel window started before emergency EMS dispatch.`;
  }

  const selfCheckInPrompt =
    alertTier === 'TIER_1_SOFT_CHECKIN'
      ? "Feeling off? Your overnight HRV or sleep cycle shifted slightly. Here's a gentle 2-minute grounding reset first."
      : alertTier === 'TIER_2_RELAPSE_RISK'
        ? 'Your wearable recorded overnight sleep disruption alongside elevated pulse and HRV drop. Try the 20-minute wave timer or reach out to your counselor.'
        : alertTier === 'TIER_3_CRITICAL_EMERGENCY'
          ? 'Critical oxygen or respiratory depression detected during sleep. Tap Cancel if sensor slipped, or EMS dispatch will run.'
          : 'Vitals are steady against your 14-day personal baseline.';

  return {
    alertTier,
    confounderFlag,
    flaggedMetrics,
    assessmentSummary,
    selfCheckInPrompt,
    recipientNotifications,
    framingNotice:
      'Non-diagnostic Physiological Distress / Potential Relapse Indicators assessment (Bluetooth Wearable Engine).',
  };
}

/**
 * Explainable AI Recovery Risk Scoring emphasizing overnight shifts:
 * 1. Respiratory rate & SpO2 shifts during sleep
 * 2. Disrupted sleep (less REM, more fragmentation)
 * 3. Overnight HR rise & HRV drop
 */
export function computePersonalRelapseRiskInsight(params: {
  latestBiometric?: BiometricLog | null;
  latestWithdrawal?: WithdrawalLog | null;
  matMedications: MatMedication[];
  recentTriggers: TriggerEntry[];
  latestPunchIn?: PunchInEntry | null;
  now?: Date;
}): PersonalRelapseRiskInsight {
  const {
    latestBiometric,
    latestWithdrawal,
    matMedications,
    recentTriggers,
    latestPunchIn,
    now = new Date(),
  } = params;

  const contributors: PersonalRelapseRiskInsight['contributors'] = [];
  let total = 8;

  const sleepCircadianScore = latestBiometric
    ? computeSleepCircadianScore(
        latestBiometric.sleepHours,
        latestBiometric.remSleepPct,
        latestBiometric.baselineRemPct,
        latestBiometric.sleepFragmentation ?? 14
      )
    : 84;

  if (latestBiometric) {
    const notExercise = latestBiometric.confounderFlag !== 'NORMAL_ACTIVITY';
    const hrvDropPct =
      latestBiometric.baselineHrv > 0
        ? Math.round(
            ((latestBiometric.baselineHrv - latestBiometric.hrv) / latestBiometric.baselineHrv) * 100
          )
        : 0;
    const hrRisePct =
      latestBiometric.baselineHr > 0
        ? Math.round(
            ((latestBiometric.hr - latestBiometric.baselineHr) / latestBiometric.baselineHr) * 100
          )
        : 0;

    if (notExercise && (hrvDropPct >= 15 || latestBiometric.eda > 65)) {
      const pts = hrvDropPct >= 25 || latestBiometric.eda > 75 ? 24 : 15;
      total += pts;
      contributors.push({
        factor: 'Overnight HRV Drop / Stress Rise',
        points: pts,
        detail: `HRV ${hrvDropPct > 0 ? `dropped ${hrvDropPct}%` : 'shifted'} (${latestBiometric.hrv} vs ${latestBiometric.baselineHrv} ms) · EDA ${latestBiometric.eda}/100`,
      });
    }

    if (notExercise && (hrRisePct >= 12 || latestBiometric.hr >= latestBiometric.baselineHr * 1.12)) {
      const pts = 14;
      total += pts;
      contributors.push({
        factor: 'Overnight Heart Rate Rise',
        points: pts,
        detail: `Overnight HR +${Math.max(0, hrRisePct)}% (${latestBiometric.hr} vs ${latestBiometric.baselineHr} bpm baseline)`,
      });
    }

    const frag = latestBiometric.sleepFragmentation ?? (latestBiometric.sleepHours < 5 ? 32 : 14);
    if (
      latestBiometric.sleepHours < 5.5 ||
      latestBiometric.remSleepPct <= latestBiometric.baselineRemPct * 0.75 ||
      frag >= 28
    ) {
      const pts = latestBiometric.sleepHours < 4 || frag >= 35 ? 22 : 14;
      total += pts;
      contributors.push({
        factor: 'Disrupted Sleep (Less REM & Fragmentation)',
        points: pts,
        detail: `Sleep ${latestBiometric.sleepHours.toFixed(1)}h · REM ${latestBiometric.remSleepPct}% · Fragmentation ${frag}%`,
      });
    }

    if (latestBiometric.spo2 < 95 || latestBiometric.respRate < 11 || latestBiometric.respRate > 20) {
      const pts = latestBiometric.spo2 < 92 || latestBiometric.respRate < 10 ? 22 : 12;
      total += pts;
      contributors.push({
        factor: 'Sleep Respiratory & SpO2 Shift',
        points: pts,
        detail: `SpO2 ${latestBiometric.spo2}% · Respiratory rate ${latestBiometric.respRate}/min during rest`,
      });
    }
  }

  const hour = now.getHours();
  const day = now.getDay();
  const isEvening = hour >= 18 || hour <= 2;
  const isWeekend = day === 0 || day === 5 || day === 6;
  if (isEvening || isWeekend) {
    const pts = isEvening && isWeekend ? 12 : 8;
    total += pts;
    const dayLabel = now.toLocaleDateString('en-US', { weekday: 'short' });
    const timeLabel = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    contributors.push({
      factor: 'Circadian / Overnight Vulnerability Window',
      points: pts,
      detail: `${dayLabel} ${timeLabel} falls inside elevated evening/night craving watch`,
    });
  }

  const missedMat = matMedications.filter((m) => m.status === 'MISSED' || m.status === 'DUE');
  if (missedMat.length > 0) {
    const pts = missedMat.some((m) => m.status === 'MISSED') ? 16 : 8;
    total += pts;
    contributors.push({
      factor: 'MAT Medication Adherence',
      points: pts,
      detail: `${missedMat.map((m) => m.medicationName).join(', ')} dose ${missedMat[0].status.toLowerCase()}`,
    });
  }

  if (latestWithdrawal && (latestWithdrawal.tremorScore >= 5 || latestWithdrawal.nauseaLevel >= 5)) {
    const pts = 14;
    total += pts;
    contributors.push({
      factor: 'Withdrawal Physical Load',
      points: pts,
      detail: `Tremor ${latestWithdrawal.tremorScore}/10 · Nausea ${latestWithdrawal.nauseaLevel}/10 at ${latestWithdrawal.hoursSinceLastUse}h`,
    });
  }

  const recentHighCraving = recentTriggers.filter((t) => t.cravingLevel >= 7).length;
  if (recentHighCraving > 0 || (latestPunchIn && latestPunchIn.craving >= 7)) {
    const pts = 11;
    total += pts;
    contributors.push({
      factor: 'Self-Reported Craving Spike',
      points: pts,
      detail: `Recent craving ${latestPunchIn?.craving ?? recentTriggers[0]?.cravingLevel ?? 7}/10 logged`,
    });
  }

  const score = Math.min(98, Math.max(5, total));
  const band: PersonalRelapseRiskInsight['band'] =
    score >= 62 ? 'HIGH' : score >= 36 ? 'ELEVATED' : 'LOW';

  const predictionWindow =
    band === 'HIGH'
      ? 'Elevated physiological distress risk over next 2 hours — activate grounding toolkit'
      : band === 'ELEVATED'
        ? 'Moderate autonomic watch over next 2–4 hours'
        : 'Steady overnight baseline — low distress probability next 4 hours';

  const explainableHeadline =
    contributors.length > 0
      ? contributors
          .slice(0, 3)
          .map((c) => c.detail)
          .join(' · ')
      : 'Overnight HRV steady · Sleep architecture healthy · SpO2 & respiration within baseline';

  return {
    score,
    band,
    predictionWindow,
    sleepCircadianScore,
    explainableHeadline,
    contributors: contributors.sort((a, b) => b.points - a.points),
  };
}

export function buildTriggerPatternSummary(entries: TriggerEntry[]) {
  const tally = (vals: string[]) => {
    const counts = new Map<string, number>();
    for (const v of vals) {
      const clean = v.trim();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([label, count]) => ({ label, count }));
  };

  return {
    topPlaces: tally(entries.map((e) => e.place)),
    topMoods: tally(entries.map((e) => e.mood)),
    topPeople: tally(entries.map((e) => e.people)),
    copingSuccessRate:
      entries.length === 0
        ? 100
        : Math.round(
            (entries.filter((e) => e.outcome !== 'SLIPPED').length / entries.length) * 100
          ),
  };
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportClinicalReportCsv(params: {
  memberName: string;
  sobrietyDays: number;
  biometrics: BiometricLog[];
  withdrawals: WithdrawalLog[];
  triggers: TriggerEntry[];
  medications: MatMedication[];
  punchIns: PunchInEntry[];
}) {
  const rows: string[][] = [
    ['Solace Patient-Owned Clinical Recovery & Overnight Physiological Distress Summary'],
    ['Generated At', new Date().toISOString()],
    ['Member', params.memberName, 'Continuous Recovery Days', String(params.sobrietyDays)],
    [
      'Clinical Notice',
      'Non-diagnostic Physiological Distress / Potential Relapse Indicators summary exported voluntarily by patient.',
    ],
    [],
    [
      'BLUETOOTH WEARABLE BIOMETRICS',
      'Date',
      'HR (bpm)',
      'Baseline HR',
      'HRV (ms)',
      'Baseline HRV',
      'Resp Rate (/min)',
      'SpO2 (%)',
      'Sleep (hrs)',
      'REM (%)',
      'Fragmentation (%)',
      'Confounder',
      'Alert Tier',
      'Assessment Summary',
    ],
    ...params.biometrics.map((b) => [
      'Biometric',
      b.dateLabel,
      String(b.hr),
      String(b.baselineHr),
      String(b.hrv),
      String(b.baselineHrv),
      String(b.respRate),
      String(b.spo2),
      String(b.sleepHours),
      String(b.remSleepPct),
      String(b.sleepFragmentation ?? 14),
      b.confounderFlag,
      b.alertTier,
      b.assessmentSummary,
    ]),
    [],
    ['WITHDRAWAL LOGS', 'Hours Since Last Use', 'Tremor (0-10)', 'HR (bpm)', 'Temp (C)', 'Nausea (0-10)', 'Notes'],
    ...params.withdrawals.map((w) => [
      'Withdrawal',
      String(w.hoursSinceLastUse),
      String(w.tremorScore),
      String(w.hrBpm),
      String(w.tempCelsius),
      String(w.nauseaLevel),
      w.notes ?? '',
    ]),
    [],
    ['TRIGGER PATTERN JOURNAL', 'Place', 'Mood', 'People', 'Craving (1-10)', 'Outcome', 'Notes'],
    ...params.triggers.map((t) => [
      'Trigger',
      t.place,
      t.mood,
      t.people,
      String(t.cravingLevel),
      t.outcome,
      t.notes ?? '',
    ]),
    [],
    ['MAT MEDICATION & APPOINTMENTS', 'Medication', 'Dosage', 'Schedule', 'Status', 'Missed Doses', 'Next Appointment'],
    ...params.medications.map((m) => [
      'MAT',
      m.medicationName,
      m.dosage,
      m.scheduleTime,
      m.status,
      String(m.missedCount),
      m.nextAppointmentLabel ?? '',
    ]),
    [],
    ['DAILY PUNCH-INS', 'Date', 'Mood (1-10)', 'Craving (1-10)', 'Journal Transcript'],
    ...params.punchIns.map((p) => [
      'PunchIn',
      p.dateLabel,
      String(p.mood),
      String(p.craving),
      p.transcript,
    ]),
  ];

  const csvContent = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `solace-clinical-summary-${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
