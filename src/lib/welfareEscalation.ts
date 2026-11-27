import type {
  EscalationStage,
  MemberEscalationRecord,
  WelfareAlertStatus,
} from '../types/solace';

export const ESCALATION_STORAGE_KEY = 'solace_welfare_escalation_v1';
export const ESCALATION_SYNC_EVENT = 'solace-escalation-sync';
export const STAGE_3_TRIGGER_TEXT =
  'Unverified 48-Hour Wellness Check-In — Opt-In Authorized' as const;

export const OPT_IN_CONSENT_STATEMENT =
  "I voluntarily authorize Solace to notify my Trusted Ally at 44 hours and dispatch a minimal welfare-check alert (Name, Registered Address, Emergency Contact, and 'No check-in for 48h'—with zero medical, chat, or biometric data) to my designated Welfare Responder only if I fail to check in for 48 hours.";

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

export function computeEffectiveElapsedHours(record: MemberEscalationRecord): number {
  const lastMs = new Date(record.lastCheckInAtIso).getTime();
  const realElapsed = Number.isNaN(lastMs)
    ? 0
    : Math.max(0, (Date.now() - lastMs) / 3600000);
  return Math.max(record.simulatedElapsedHours || 0, Math.round(realElapsed * 10) / 10);
}

export function computeStageFromHours(
  elapsedHours: number,
  optInConsent: boolean
): EscalationStage {
  if (elapsedHours >= 48 && optInConsent) {
    return 'STAGE_3_WELFARE_ALERT';
  }
  if (elapsedHours >= 44) {
    return 'STAGE_2_ALLY_DOCTOR';
  }
  if (elapsedHours >= 24) {
    return 'STAGE_1_NUDGE';
  }
  return 'NONE';
}

export function buildInitialEscalationRegistry(): Record<string, MemberEscalationRecord> {
  const nowIso = new Date().toISOString();
  return {
    'guest-member-1': {
      uid: 'guest-member-1',
      memberName: 'Maya Lin',
      optInConsent: true,
      trustedAllyName: 'Sarah Lin',
      trustedAllyPhone: '+91 98450 22190',
      assignedClinicianId: 'guest-doctor-1',
      assignedClinicianName: 'Dr. Sharma',
      welfareResponderUnit: 'Local Community Welfare / 112 Response Desk',
      assignedSupervisorId: 'guest-officer-1',
      registeredAddress: '42B Cedar Lane, Sector 14, Bengaluru',
      lastCheckInAtIso: hoursAgoIso(2),
      simulatedElapsedHours: 0,
      stage: 'NONE',
      welfareAlertStatus: 'NONE',
      welfareAlertTrigger: STAGE_3_TRIGGER_TEXT,
      updatedAtIso: nowIso,
    },
    'guest-member-2': {
      uid: 'guest-member-2',
      memberName: 'Rohan Verma',
      optInConsent: true,
      trustedAllyName: 'Anil Verma',
      trustedAllyPhone: '+91 98801 44512',
      assignedClinicianId: 'guest-doctor-1',
      assignedClinicianName: 'Dr. Sharma',
      welfareResponderUnit: 'Local Community Welfare / 112 Response Desk',
      assignedSupervisorId: 'guest-officer-1',
      registeredAddress: '19 Oakwood Residency, Indiranagar, Bengaluru',
      lastCheckInAtIso: hoursAgoIso(49),
      simulatedElapsedHours: 49,
      stage: 'STAGE_3_WELFARE_ALERT',
      welfareAlertStatus: 'ACTIVE',
      welfareAlertTrigger: STAGE_3_TRIGGER_TEXT,
      stage1TriggeredAtIso: hoursAgoIso(25),
      stage2TriggeredAtIso: hoursAgoIso(5),
      stage3TriggeredAtIso: hoursAgoIso(1),
      updatedAtIso: nowIso,
    },
  };
}

export function loadEscalationRegistry(
  seedDefaults = false
): Record<string, MemberEscalationRecord> {
  if (typeof window === 'undefined') {
    return seedDefaults ? buildInitialEscalationRegistry() : {};
  }
  try {
    const raw = window.localStorage.getItem(ESCALATION_STORAGE_KEY);
    if (!raw) {
      if (seedDefaults) {
        const seeded = buildInitialEscalationRegistry();
        saveEscalationRegistry(seeded);
        return seeded;
      }
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, MemberEscalationRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return seedDefaults ? buildInitialEscalationRegistry() : {};
  }
}

export function saveEscalationRegistry(
  registry: Record<string, MemberEscalationRecord>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ESCALATION_STORAGE_KEY, JSON.stringify(registry));
    window.dispatchEvent(new CustomEvent(ESCALATION_SYNC_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function evaluateRecordTimeline(
  record: MemberEscalationRecord
): MemberEscalationRecord {
  const effectiveHours = computeEffectiveElapsedHours(record);
  const computedStage = computeStageFromHours(effectiveHours, record.optInConsent);

  let nextStatus: WelfareAlertStatus = record.welfareAlertStatus;
  if (computedStage === 'STAGE_3_WELFARE_ALERT') {
    if (nextStatus === 'NONE' || nextStatus === 'CLOSED') {
      nextStatus = 'ACTIVE';
    }
  } else {
    nextStatus = 'NONE';
  }

  return {
    ...record,
    stage: computedStage,
    welfareAlertStatus: nextStatus,
  };
}

export function applySimulatedHoursToRecord(
  record: MemberEscalationRecord,
  hours: 0 | 26 | 44 | 48
): MemberEscalationRecord {
  const nowIso = new Date().toISOString();
  if (hours === 0) {
    return {
      ...record,
      lastCheckInAtIso: nowIso,
      simulatedElapsedHours: 0,
      stage: 'NONE',
      welfareAlertStatus: 'NONE',
      stage1TriggeredAtIso: undefined,
      stage2TriggeredAtIso: undefined,
      stage3TriggeredAtIso: undefined,
      dispatchedAtIso: undefined,
      allyCallLoggedAtIso: undefined,
      updatedAtIso: nowIso,
    };
  }

  const nextStage = computeStageFromHours(hours, record.optInConsent);
  return {
    ...record,
    lastCheckInAtIso: hoursAgoIso(hours),
    simulatedElapsedHours: hours,
    stage: nextStage,
    welfareAlertStatus:
      nextStage === 'STAGE_3_WELFARE_ALERT' ? 'ACTIVE' : 'NONE',
    stage1TriggeredAtIso: hours >= 24 ? record.stage1TriggeredAtIso || nowIso : undefined,
    stage2TriggeredAtIso: hours >= 44 ? record.stage2TriggeredAtIso || nowIso : undefined,
    stage3TriggeredAtIso:
      nextStage === 'STAGE_3_WELFARE_ALERT' ? nowIso : undefined,
    dispatchedAtIso:
      nextStage === 'STAGE_3_WELFARE_ALERT' ? undefined : undefined,
    updatedAtIso: nowIso,
  };
}
