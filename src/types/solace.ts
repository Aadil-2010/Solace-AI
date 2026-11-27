export type UserRole = 'member' | 'doctor' | 'supervisor';

export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

export type InstitutionalFacilityType = 'hospital' | 'police_station';

export type ComplianceStatus =
  | 'VERIFIED SAFE'
  | 'DUE SOON'
  | 'MISSED PUNCH-IN'
  | 'TOUGH MOMENT ALERT'
  | 'DEVICE GUARD FLAG';

export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH';

export type PostTopic = 'Milestone' | 'Reflection' | 'Gratitude' | 'Support Needed';

export interface InstitutionalCode {
  id: string;
  code: string;
  institutionName: string;
  facilityType: InstitutionalFacilityType;
  targetRole: 'doctor' | 'supervisor';
  active: boolean;
  createdByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PairedWearableDevice {
  deviceId: string;
  deviceName: string;
  connected: boolean;
  batteryPct?: number;
  lastSyncAtIso: string;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  handle: string;
  role: UserRole;
  verified: boolean;
  accountStatus?: AccountStatus;
  secretCodeId?: string;
  bio?: string;
  organization?: string;
  sobrietyDays?: number;
  complianceStatus?: ComplianceStatus;
  assignedDoctorId?: string;
  assignedSupervisorId?: string;
  pendingWelfareMessage?: string;
  pairedWearable?: PairedWearableDevice;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberIntake {
  uid: string;
  displayName: string;
  email: string;
  substanceFocus: string;
  sleepSchedule: string;
  overnightStruggles: string;
  primaryTriggers: string;
  homeAddress: string;
  emergencyPhone?: string;
  preferredDeviceName?: string;
  trustedAllyName?: string;
  trustedAllyPhone?: string;
  assignedClinicianName?: string;
  welfareResponderUnit?: string;
  welfareOptInConsent?: boolean;
  status: AccountStatus;
  submittedAt?: unknown;
  reviewedAt?: unknown;
}

export interface VerificationRequest {
  uid: string;
  applicantName: string;
  applicantEmail: string;
  requestedRole: 'doctor' | 'supervisor';
  credentialNumber: string;
  organization: string;
  secretCodeId: string;
  proofFileName: string;
  proofFileSize: number;
  proofNotes?: string;
  status: AccountStatus;
  submittedAt?: unknown;
  reviewedAt?: unknown;
}

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  topic: PostTopic;
  content: string;
  likesCount: number;
  commentsCount: number;
  createdAt?: unknown;
}

export interface PostComment {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  content: string;
  createdAt?: unknown;
}

export interface WellnessGroup {
  id: string;
  name: string;
  focus: string;
  description: string;
  creatorId: string;
  creatorName: string;
  memberCount: number;
  createdAt?: unknown;
}

export interface GroupMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  text: string;
  createdAt?: unknown;
}

export interface DirectChat {
  id: string;
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  lastMessage: string;
  updatedAt?: unknown;
  createdAt?: unknown;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt?: unknown;
}

export interface PunchInEntry {
  id: string;
  userId: string;
  userName: string;
  assignedDoctorId?: string;
  mood: number;
  craving: number;
  transcript: string;
  dateLabel: string;
  createdAt?: unknown;
}

export interface RiskAlert {
  id: string;
  userId: string;
  userName: string;
  assignedDoctorId?: string;
  assignedSupervisorId?: string;
  source: 'TOUGH_MOMENT' | 'DEVICE_GUARD' | 'PUNCH_IN_MISSED' | 'OVERDOSE_VITALS';
  riskLevel: RiskLevel;
  category: string;
  metadataSummary: string;
  status: 'OPEN' | 'RESOLVED';
  resolvedBy?: string;
  createdAt?: unknown;
  resolvedAt?: unknown;
}

export interface WelfareCheckLog {
  id: string;
  targetUserId: string;
  targetUserName: string;
  supervisorId: string;
  supervisorName: string;
  action: string;
  note: string;
  acknowledged: boolean;
  createdAt?: unknown;
}

export interface SessionNote {
  id: string;
  patientId: string;
  patientName: string;
  authorId: string;
  authorName: string;
  callType: 'voice' | 'video';
  durationSeconds: number;
  note: string;
  createdAt?: unknown;
}

export interface CoachExtractedSourceReport {
  sourceLocation?: string;
  sourceChannel?: string;
  detailsSummary?: string;
}

export interface CoachTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  crisisDetected?: boolean;
  suggestedGrounding?: string;
  detectedLanguage?: string;
  audioTranscript?: string;
  hasVoiceNote?: boolean;
  images?: Array<{ previewUrl: string; mimeType: string; name?: string }>;
  extractedSourceReport?: CoachExtractedSourceReport;
}

export interface QuestDefinition {
  id: string;
  title: string;
  subtitle: string;
  durationLabel: string;
  type: 'checklist' | 'cbt' | 'game';
  gameId?: 'solar-drift' | 'zen-stones' | 'horizon-match' | 'firefly-breath';
}

export type PoliceDispatchStatus = 'NONE' | 'PENDING_CHECK' | 'DISPATCHED';

export type EscalationStage =
  | 'NONE'
  | 'STAGE_1_NUDGE'
  | 'STAGE_2_ALLY_DOCTOR'
  | 'STAGE_3_WELFARE_ALERT';

export type WelfareAlertStatus = 'NONE' | 'ACTIVE' | 'DISPATCHED' | 'CLOSED';

export interface MemberEscalationRecord {
  uid: string;
  memberName: string;
  optInConsent: boolean;
  trustedAllyName: string;
  trustedAllyPhone: string;
  assignedClinicianId: string;
  assignedClinicianName: string;
  welfareResponderUnit: string;
  assignedSupervisorId: string;
  registeredAddress: string;
  lastCheckInAtIso: string;
  simulatedElapsedHours: number;
  stage: EscalationStage;
  welfareAlertStatus: WelfareAlertStatus;
  welfareAlertTrigger: 'Unverified 48-Hour Wellness Check-In — Opt-In Authorized';
  stage1TriggeredAtIso?: string;
  stage2TriggeredAtIso?: string;
  stage3TriggeredAtIso?: string;
  dispatchedAtIso?: string;
  allyCallLoggedAtIso?: string;
  updatedAtIso: string;
}

export interface PoliceRosterEntry {
  uid: string;
  displayName: string;
  assignedSupervisorId: string;
  updatedAt?: unknown;
}

export interface PoliceEmergencyAlert {
  id: string;
  targetUserId: string;
  targetUserName: string;
  assignedSupervisorId: string;
  registeredAddress?: string;
  trustedAllyContact?: string;
  optInAuthorized?: boolean;
  alertLabel:
    | 'Emergency Checking Alert'
    | 'Unverified 48-Hour Wellness Check-In — Opt-In Authorized';
  status: 'ACTIVE' | 'DISPATCHED' | 'COMPLETED';
  triggeredBy: 'SYSTEM_EMERGENCY' | 'POLICE_DISPATCH' | 'STAGE_3_48H_OPT_IN';
  createdAt?: unknown;
  updatedAt?: unknown;
  dispatchedAt?: unknown;
  completedAt?: unknown;
}

export interface UserSafetyRecord {
  uid: string;
  userName: string;
  assignedDoctorId?: string;
  assignedSupervisorId?: string;
  guardianEmail?: string;
  homeAddress: string;
  emergencyPhone?: string;
  liveLocationEnabled: boolean;
  memberShareLocationWithDoctor?: boolean;
  memberShareLocationWithPolice?: boolean;
  guardianCrisisShareToDoctor?: boolean;
  guardianCrisisShareToPolice?: boolean;
  doctorLocationAccess?: boolean;
  policeLocationAccess?: boolean;
  guardianCrisisNote?: string;
  guardianCrisisUpdatedAt?: string;
  latitude?: number;
  longitude?: number;
  locationAccuracy?: number;
  locationUpdatedAt?: unknown;
  lastActiveAt: unknown;
  lastResponseAt: unknown;
  inactivityThresholdHours: 24 | 48;
  policeDispatchStatus: PoliceDispatchStatus;
  policeDispatchReason?: string;
  policeDispatchedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecoveryScheduleItem {
  timeLabel: string;
  title: string;
  action: string;
}

export interface RecoveryMilestone {
  id: string;
  title: string;
  targetDay: string;
  completed: boolean;
}

export interface RecoveryPlan {
  uid: string;
  assignedDoctorId?: string;
  substanceFocus: string;
  personalGoal: string;
  triggers: string;
  preferredPoliceNumber?: string;
  dailySchedule: RecoveryScheduleItem[];
  cravingProtocol: string[];
  weeklyMilestones: RecoveryMilestone[];
  affirmation: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnonymousPoliceReport {
  id: string;
  routedOfficerId: string;
  targetPoliceNumber: string;
  sourceLocation: string;
  sourceChannel: string;
  detailsSummary: string;
  status: 'SUBMITTED' | 'REVIEWED';
  reviewedAt?: unknown;
  createdAt?: unknown;
}

export type TelemetryAlertTier =
  | 'TIER_0_NORMAL'
  | 'TIER_1_SOFT_CHECKIN'
  | 'TIER_2_RELAPSE_RISK'
  | 'TIER_3_CRITICAL_EMERGENCY';

export type TelemetryConfounderFlag =
  | 'NONE'
  | 'NORMAL_ACTIVITY'
  | 'POSSIBLE_ILLNESS_CONFOUNDER';

export interface ConsentSettings {
  uid: string;
  sharedDoctorId: string;
  shareTelemetryWithDoctor: boolean;
  shareSleepWithDoctor: boolean;
  shareWithdrawalWithDoctor: boolean;
  shareTriggersWithDoctor: boolean;
  shareMatWithDoctor: boolean;
  liveLocationOptIn: boolean;
  shareLiveLocationWithDoctor?: boolean;
  shareLiveLocationWithPolice?: boolean;
  guardianCrisisShareToDoctor?: boolean;
  guardianCrisisShareToPolice?: boolean;
  guardianCrisisNote?: string;
  guardianCrisisUpdatedAt?: string;
  guardianName?: string;
  guardianEmail?: string;
  guardianShareMilestones: boolean;
  guardianShareMoodSummary: boolean;
  guardianShareHealthSummary: boolean;
  supportContactName?: string;
  supportContactPhone?: string;
  welfareOptInConsent?: boolean;
  trustedAllyName?: string;
  trustedAllyPhone?: string;
  assignedClinicianName?: string;
  welfareResponderUnit?: string;
  registeredWelfareAddress?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BiometricLog {
  id: string;
  userId: string;
  userName: string;
  sharedDoctorId: string;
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
  overnightHrRisePct?: number;
  overnightHrvDropPct?: number;
  overnightSpo2Shift?: number;
  overnightRespShift?: number;
  deviceName?: string;
  alertTier: TelemetryAlertTier;
  confounderFlag: TelemetryConfounderFlag;
  flaggedMetrics: string[];
  assessmentSummary: string;
  dateLabel: string;
  createdAt?: unknown;
}

export interface WithdrawalLog {
  id: string;
  userId: string;
  sharedDoctorId: string;
  tremorScore: number;
  hrBpm: number;
  tempCelsius: number;
  nauseaLevel: number;
  hoursSinceLastUse: number;
  notes?: string;
  createdAt?: unknown;
}

export interface HighRiskZone {
  id: string;
  userId: string;
  label: string;
  note?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  createdAt?: unknown;
}

export type TriggerOutcome = 'RIDING_WAVE' | 'GROUNDED' | 'REACHED_OUT' | 'SLIPPED';

export interface TriggerEntry {
  id: string;
  userId: string;
  sharedDoctorId: string;
  place: string;
  mood: string;
  people: string;
  cravingLevel: number;
  outcome: TriggerOutcome;
  notes?: string;
  createdAt?: unknown;
}

export interface MatMedication {
  id: string;
  userId: string;
  sharedDoctorId: string;
  medicationName: string;
  dosage: string;
  scheduleTime: string;
  nextAppointmentLabel?: string;
  lastTakenAtIso?: string;
  missedCount: number;
  status: 'ON_TRACK' | 'DUE' | 'MISSED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TelemetryEvaluationResponse {
  alertTier: TelemetryAlertTier;
  confounderFlag: TelemetryConfounderFlag;
  flaggedMetrics: string[];
  assessmentSummary: string;
  selfCheckInPrompt: string;
  recipientNotifications: Array<{
    role: 'self' | 'clinician' | 'guardian' | 'ems';
    recipient: string;
    delivered: boolean;
    reason: string;
  }>;
  framingNotice: string;
}

export interface PersonalRelapseRiskInsight {
  score: number;
  band: 'LOW' | 'ELEVATED' | 'HIGH';
  predictionWindow: string;
  sleepCircadianScore: number;
  explainableHeadline: string;
  contributors: Array<{
    factor: string;
    points: number;
    detail: string;
  }>;
}




