import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import {
  GUEST_IDENTITY,
  type GuestRole,
  type GuestSandboxState,
  createInitialGuestSandboxState,
} from '../lib/guestSandbox';
import type {
  AccountStatus,
  AnonymousPoliceReport,
  BiometricLog,
  CoachTurn,
  ConsentSettings,
  DirectChat,
  DirectMessage,
  GroupMessage,
  HighRiskZone,
  InstitutionalCode,
  InstitutionalFacilityType,
  MatMedication,
  MemberEscalationRecord,
  MemberIntake,
  PairedWearableDevice,
  PoliceEmergencyAlert,
  PoliceRosterEntry,
  PostComment,
  PostTopic,
  PublicProfile,
  PunchInEntry,
  QuestDefinition,
  RecoveryMilestone,
  RecoveryPlan,
  RecoveryScheduleItem,
  RiskAlert,
  RiskLevel,
  SessionNote,
  SocialPost,
  TelemetryEvaluationResponse,
  TriggerEntry,
  TriggerOutcome,
  UserSafetyRecord,
  VerificationRequest,
  WelfareCheckLog,
  WellnessGroup,
  WithdrawalLog,
} from '../types/solace';
import {
  evaluateTelemetryOnDevice,
  type WearableMetricsInput,
} from '../lib/clinicalTelemetry';
import {
  type LiveWearablePacket,
  solaceWearableManager,
} from '../lib/bluetoothWearable';
import {
  type SerialBridgeSnapshot,
  solaceSerialBridge,
} from '../lib/solaceSerialBridge';
import {
  ESCALATION_STORAGE_KEY,
  ESCALATION_SYNC_EVENT,
  STAGE_3_TRIGGER_TEXT,
  applySimulatedHoursToRecord,
  computeEffectiveElapsedHours,
  evaluateRecordTimeline,
  loadEscalationRegistry,
  saveEscalationRegistry,
} from '../lib/welfareEscalation';

export interface Stage3WelfareAlertView {
  id: string;
  targetUserId: string;
  targetUserName: string;
  registeredAddress: string;
  trustedAllyContact: string;
  optInAuthorized: boolean;
  alertLabel: 'Unverified 48-Hour Wellness Check-In — Opt-In Authorized';
  status: 'ACTIVE' | 'DISPATCHED';
  welfareResponderUnit: string;
  elapsedHours: number;
  dispatchedAtIso?: string;
  allyCallLoggedAtIso?: string;
  stage3TriggeredAtIso?: string;
  source: 'local' | 'firestore';
}

export interface PoliceSharedLocation {
  uid: string;
  userName: string;
  latitude: number;
  longitude: number;
  locationAccuracy?: number;
  locationUpdatedAt?: unknown;
  memberShareLocationWithPolice: boolean;
  guardianCrisisShareToPolice: boolean;
  guardianCrisisNote?: string;
  guardianCrisisUpdatedAt?: string;
}

export const WELLNESS_QUESTS: QuestDefinition[] = [
  {
    id: 'q-sunlight',
    title: '15-Min Sunlight Walk',
    subtitle: 'Step outside without scrolling for natural circadian & mood regulation.',
    durationLabel: '15 min',
    type: 'checklist',
  },
  {
    id: 'q-coldwater',
    title: 'Cold Water Reset',
    subtitle: '30-second cool water splash to activate the dive reflex and calm urges.',
    durationLabel: '2 min',
    type: 'checklist',
  },
  {
    id: 'q-cbt',
    title: '3-Step CBT Thought Reframer',
    subtitle: 'Name the trigger, examine the evidence, and choose a grounded next step.',
    durationLabel: '4 min',
    type: 'cbt',
  },
  {
    id: 'q-solardrift',
    title: 'Solar Drift Craving Wave',
    subtitle: 'Guide a golden light orb over rising waves for 60s to surf past an urge.',
    durationLabel: '60 sec',
    type: 'game',
    gameId: 'solar-drift',
  },
  {
    id: 'q-zenstones',
    title: 'Zen Stone Balance',
    subtitle: 'Stack smooth river stones calmly onto a balanced cairn to refocus hands and mind.',
    durationLabel: '3 min',
    type: 'game',
    gameId: 'zen-stones',
  },
  {
    id: 'q-horizonmatch',
    title: 'Calm Horizon Match',
    subtitle: 'Pair peaceful botanical & horizon tiles at your own pace with zero pressure.',
    durationLabel: '3 min',
    type: 'game',
    gameId: 'horizon-match',
  },
  {
    id: 'q-firefly',
    title: 'Breath Firefly Garden',
    subtitle: 'Hold and release in breathing rhythm to guide glowing fireflies into lanterns.',
    durationLabel: '2 min',
    type: 'game',
    gameId: 'firefly-breath',
  },
];

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function makeDirectChatId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

export function formatFirestoreTime(val: unknown): string {
  if (!val) return 'Just now';
  let date: Date | null = null;
  if (val instanceof Timestamp) {
    date = val.toDate();
  } else if (typeof val === 'object' && val !== null && 'toDate' in val) {
    date = (val as { toDate: () => Date }).toDate();
  } else if (typeof val === 'string') {
    date = new Date(val);
  }
  if (!date || Number.isNaN(date.getTime())) return 'Just now';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface SolaceContextValue {
  authReady: boolean;
  authUser: User | null;
  isAdminUser: boolean;
  isGuestMode: boolean;
  guestRole: GuestRole | null;
  enterGuestMode: (role: GuestRole) => void;
  exitGuestMode: () => void;
  myProfile: PublicProfile | null;
  profileLoading: boolean;
  myVerification: VerificationRequest | null;
  myIntake: MemberIntake | null;
  allMemberIntakes: MemberIntake[];
  liveWearablePacket: LiveWearablePacket | null;
  allVerificationRequests: VerificationRequest[];
  institutionalCodes: InstitutionalCode[];
  adminUserEmails: Record<string, string>;
  adminAllPunchIns: PunchInEntry[];
  adminAllRiskAlerts: RiskAlert[];
  adminAllWelfareChecks: WelfareCheckLog[];
  adminAllSessionNotes: SessionNote[];
  adminAllSafetyRecords: UserSafetyRecord[];
  allProfiles: PublicProfile[];
  posts: SocialPost[];
  likedPostIds: string[];
  groups: WellnessGroup[];
  joinedGroupIds: string[];
  directChats: DirectChat[];
  punchIns: PunchInEntry[];
  riskAlerts: RiskAlert[];
  welfareChecks: WelfareCheckLog[];
  sessionNotes: SessionNote[];
  completedQuestIds: string[];
  questStreak: number;
  coachHistory: CoachTurn[];
  mySafety: UserSafetyRecord | null;
  familySafetyRecords: UserSafetyRecord[];
  supervisedSafetyRecords: UserSafetyRecord[];
  policeSharedLocations: PoliceSharedLocation[];
  myRecoveryPlan: RecoveryPlan | null;
  anonymousReports: AnonymousPoliceReport[];
  myConsent: ConsentSettings | null;
  patientConsents: ConsentSettings[];
  biometricLogs: BiometricLog[];
  withdrawalLogs: WithdrawalLog[];
  highRiskZones: HighRiskZone[];
  triggerJournals: TriggerEntry[];
  matMedications: MatMedication[];
  policeRoster: PoliceRosterEntry[];
  policeEmergencyAlerts: PoliceEmergencyAlert[];
  escalationRegistry: Record<string, MemberEscalationRecord>;
  myEscalation: MemberEscalationRecord | null;
  stage2DoctorOverdueMembers: MemberEscalationRecord[];
  stage3PoliceAlerts: Stage3WelfareAlertView[];
  serialStatus: SerialBridgeSnapshot;
  locationStatus: 'idle' | 'active' | 'denied' | 'unavailable';
  locationError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  createMemberProfile: (params: {
    displayName: string;
    handle: string;
    bio?: string;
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
  }) => Promise<void>;
  verifySecretCodeForPortal: (
    secretCode: string,
    requestedRole: 'doctor' | 'supervisor'
  ) => Promise<{ institutionName: string; code: string }>;
  submitCredentialProof: (params: {
    requestedRole: 'doctor' | 'supervisor';
    applicantName: string;
    credentialNumber: string;
    organization: string;
    secretCode: string;
    proofFileName: string;
    proofFileSize: number;
    proofNotes?: string;
  }) => Promise<void>;
  reviewVerificationRequest: (
    targetUid: string,
    decision: 'approved' | 'rejected' | 'revoked'
  ) => Promise<void>;
  setUserAccountStatus: (
    targetProfile: PublicProfile,
    status: AccountStatus
  ) => Promise<void>;
  createInstitutionalCode: (params: {
    code: string;
    institutionName: string;
    facilityType: InstitutionalFacilityType;
  }) => Promise<void>;
  toggleInstitutionalCode: (codeId: string, active: boolean) => Promise<void>;
  deleteInstitutionalCode: (codeId: string) => Promise<void>;
  activateApprovedRole: () => Promise<void>;
  assignCareTeamMember: (role: 'doctor' | 'supervisor', targetUid: string) => Promise<void>;
  submitPunchIn: (mood: number, craving: number, transcript: string) => Promise<void>;
  toggleQuest: (questId: string) => Promise<void>;
  createPost: (topic: PostTopic, content: string) => Promise<void>;
  togglePostLike: (postId: string) => Promise<void>;
  addPostComment: (postId: string, content: string) => Promise<void>;
  subscribePostComments: (
    postId: string,
    cb: (comments: PostComment[]) => void
  ) => () => void;
  createGroup: (params: {
    name: string;
    focus: string;
    description: string;
  }) => Promise<string>;
  toggleGroupMembership: (groupId: string) => Promise<void>;
  subscribeGroupMessages: (
    groupId: string,
    cb: (messages: GroupMessage[]) => void
  ) => () => void;
  sendGroupMessage: (groupId: string, text: string) => Promise<void>;
  openOrCreateDirectChat: (peer: PublicProfile) => Promise<string>;
  subscribeDirectMessages: (
    chatId: string,
    cb: (messages: DirectMessage[]) => void
  ) => () => void;
  sendDirectMessage: (chatId: string, text: string) => Promise<void>;
  triggerToughMomentEscalation: (reason?: string) => Promise<void>;
  triggerDeviceGuardAlert: (params: {
    riskLevel: RiskLevel;
    category: string;
    metadataSummary: string;
  }) => Promise<void>;
  resolveAlert: (alertId: string) => Promise<void>;
  sendWelfareCheck: (targetMember: PublicProfile, note: string) => Promise<void>;
  acknowledgeWelfareCheck: () => Promise<void>;
  addSessionNote: (params: {
    patientId: string;
    patientName: string;
    callType: 'voice' | 'video';
    durationSeconds: number;
    note: string;
  }) => Promise<void>;
  appendCoachTurn: (turn: Omit<CoachTurn, 'id' | 'timestamp'>) => void;
  clearCoachHistory: () => void;
  refreshLiveLocation: () => void;
  saveSafetyProfile: (params: {
    homeAddress: string;
    emergencyPhone?: string;
    inactivityThresholdHours: 24 | 48;
    liveLocationEnabled: boolean;
  }) => Promise<void>;
  confirmPresenceSafe: () => Promise<void>;
  dispatchPoliceWelfareCheck: (
    targetSafety: UserSafetyRecord,
    reason?: string
  ) => Promise<void>;
  triggerPoliceEmergencyCheck: (
    targetUserId: string,
    targetUserName: string
  ) => Promise<void>;
  completePoliceEmergencyCheck: (alertId: string) => Promise<void>;
  saveRecoveryPlan: (params: {
    substanceFocus: string;
    personalGoal: string;
    triggers: string;
    preferredPoliceNumber?: string;
    dailySchedule: RecoveryScheduleItem[];
    cravingProtocol: string[];
    weeklyMilestones: RecoveryMilestone[];
    affirmation: string;
  }) => Promise<void>;
  toggleRecoveryMilestone: (milestoneId: string) => Promise<void>;
  submitAnonymousPoliceReport: (params: {
    routedOfficerId: string;
    targetPoliceNumber: string;
    sourceLocation: string;
    sourceChannel: string;
    detailsSummary: string;
  }) => Promise<string>;
  markPoliceReportReviewed: (reportId: string) => Promise<void>;
  updateConsentSettings: (
    patch: Partial<
      Pick<
        ConsentSettings,
        | 'shareTelemetryWithDoctor'
        | 'shareSleepWithDoctor'
        | 'shareWithdrawalWithDoctor'
        | 'shareTriggersWithDoctor'
        | 'shareMatWithDoctor'
        | 'liveLocationOptIn'
        | 'shareLiveLocationWithDoctor'
        | 'shareLiveLocationWithPolice'
        | 'guardianName'
        | 'guardianEmail'
        | 'guardianShareMilestones'
        | 'guardianShareMoodSummary'
        | 'guardianShareHealthSummary'
        | 'supportContactName'
        | 'supportContactPhone'
      >
    >
  ) => Promise<void>;
  updateGuardianCrisisLocationShare: (
    targetUid: string,
    patch: {
      shareWithDoctor?: boolean;
      shareWithPolice?: boolean;
      crisisNote?: string;
    }
  ) => Promise<void>;
  logBiometricSnapshot: (
    metrics: WearableMetricsInput,
    evaluation: TelemetryEvaluationResponse
  ) => Promise<void>;
  triggerOverdoseEmergencyAlert: (summary: string) => Promise<void>;
  logWithdrawalSymptom: (params: {
    tremorScore: number;
    hrBpm: number;
    tempCelsius: number;
    nauseaLevel: number;
    hoursSinceLastUse: number;
    notes?: string;
  }) => Promise<void>;
  addHighRiskZone: (params: {
    label: string;
    note?: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
  }) => Promise<void>;
  deleteHighRiskZone: (zoneId: string) => Promise<void>;
  logTriggerEntry: (params: {
    place: string;
    mood: string;
    people: string;
    cravingLevel: number;
    outcome: TriggerOutcome;
    notes?: string;
  }) => Promise<void>;
  addMatMedication: (params: {
    medicationName: string;
    dosage: string;
    scheduleTime: string;
    nextAppointmentLabel?: string;
  }) => Promise<void>;
  updateMatMedicationStatus: (
    medId: string,
    status: 'ON_TRACK' | 'DUE' | 'MISSED'
  ) => Promise<void>;
  deleteMatMedication: (medId: string) => Promise<void>;
  performGentleRestart: (reflectionNote?: string) => Promise<void>;
  shareCheckInLocationOnce: () => Promise<{ latitude: number; longitude: number } | null>;
  pairBluetoothWearable: (preferredName?: string) => Promise<PairedWearableDevice | null>;
  disconnectBluetoothWearable: () => Promise<void>;
  syncBluetoothTelemetryNow: () => Promise<void>;
  connectSolaceBotSerial: () => Promise<SerialBridgeSnapshot>;
  disconnectSolaceBotSerial: () => Promise<void>;
  saveWelfareOptInConfig: (config: {
    optInConsent: boolean;
    trustedAllyName: string;
    trustedAllyPhone: string;
    assignedClinicianName: string;
    welfareResponderUnit: string;
    registeredAddress: string;
  }) => Promise<void>;
  simulateInactivityStage: (hours: 0 | 26 | 44 | 48) => Promise<void>;
  dispatchStage3WelfareCheck: (targetUserId: string, alertId?: string) => Promise<void>;
  logStage3AllyCall: (targetUserId: string) => void;
  closeStage3WelfareAlert: (targetUserId: string, alertId?: string) => Promise<void>;
}

const SolaceContext = createContext<SolaceContextValue | null>(null);

const WELCOME_COACH_TURN: CoachTurn = {
  id: 'coach-welcome',
  role: 'assistant',
  text: 'Hi, I am Sunny, your Solace companion. I am right here to soothe cravings in any language, look at photos or voice notes with you, and help protect your recovery space.',
  timestamp: new Date().toISOString(),
  suggestedGrounding: 'Drop your shoulders and take one slow 4-second breath.',
};

function toMillisSafe(val: unknown): number | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function SolaceProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [myVerification, setMyVerification] = useState<VerificationRequest | null>(null);
  const [myIntake, setMyIntake] = useState<MemberIntake | null>(null);
  const [allMemberIntakes, setAllMemberIntakes] = useState<MemberIntake[]>([]);
  const [liveWearablePacket, setLiveWearablePacket] = useState<LiveWearablePacket | null>(null);
  const [allVerificationRequests, setAllVerificationRequests] = useState<VerificationRequest[]>([]);
  const [institutionalCodes, setInstitutionalCodes] = useState<InstitutionalCode[]>([]);
  const [adminUserEmails, setAdminUserEmails] = useState<Record<string, string>>({});
  const [adminAllPunchIns, setAdminAllPunchIns] = useState<PunchInEntry[]>([]);
  const [adminAllRiskAlerts, setAdminAllRiskAlerts] = useState<RiskAlert[]>([]);
  const [adminAllWelfareChecks, setAdminAllWelfareChecks] = useState<WelfareCheckLog[]>([]);
  const [adminAllSessionNotes, setAdminAllSessionNotes] = useState<SessionNote[]>([]);
  const [adminAllSafetyRecords, setAdminAllSafetyRecords] = useState<UserSafetyRecord[]>([]);
  const [allProfiles, setAllProfiles] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [likedPostIds, setLikedPostIds] = useState<string[]>([]);
  const [groups, setGroups] = useState<WellnessGroup[]>([]);
  const [joinedGroupIds, setJoinedGroupIds] = useState<string[]>([]);
  const [directChats, setDirectChats] = useState<DirectChat[]>([]);
  const [punchIns, setPunchIns] = useState<PunchInEntry[]>([]);
  const [riskAlerts, setRiskAlerts] = useState<RiskAlert[]>([]);
  const [welfareChecks, setWelfareChecks] = useState<WelfareCheckLog[]>([]);
  const [sessionNotes, setSessionNotes] = useState<SessionNote[]>([]);
  const [completedQuestIds, setCompletedQuestIds] = useState<string[]>([]);
  const [questStreak, setQuestStreak] = useState(0);
  const [coachHistory, setCoachHistory] = useState<CoachTurn[]>([WELCOME_COACH_TURN]);
  const [mySafety, setMySafety] = useState<UserSafetyRecord | null>(null);
  const [familySafetyRecords, setFamilySafetyRecords] = useState<UserSafetyRecord[]>([]);
  const [supervisedSafetyRecords, setSupervisedSafetyRecords] = useState<UserSafetyRecord[]>([]);
  const [policeSharedLocations, setPoliceSharedLocations] = useState<PoliceSharedLocation[]>([]);
  const [myRecoveryPlan, setMyRecoveryPlan] = useState<RecoveryPlan | null>(null);
  const [anonymousReports, setAnonymousReports] = useState<AnonymousPoliceReport[]>([]);
  const [myConsent, setMyConsent] = useState<ConsentSettings | null>(null);
  const [patientConsents, setPatientConsents] = useState<ConsentSettings[]>([]);
  const [biometricLogs, setBiometricLogs] = useState<BiometricLog[]>([]);
  const [withdrawalLogs, setWithdrawalLogs] = useState<WithdrawalLog[]>([]);
  const [highRiskZones, setHighRiskZones] = useState<HighRiskZone[]>([]);
  const [triggerJournals, setTriggerJournals] = useState<TriggerEntry[]>([]);
  const [matMedications, setMatMedications] = useState<MatMedication[]>([]);
  const [policeRoster, setPoliceRoster] = useState<PoliceRosterEntry[]>([]);
  const [policeEmergencyAlerts, setPoliceEmergencyAlerts] = useState<PoliceEmergencyAlert[]>([]);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'active' | 'denied' | 'unavailable'>('idle');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [escalationRegistry, setEscalationRegistry] = useState<
    Record<string, MemberEscalationRecord>
  >(() => loadEscalationRegistry(true));
  const [serialStatus, setSerialStatus] = useState<SerialBridgeSnapshot>(() =>
    solaceSerialBridge.getSnapshot()
  );
  const [guestRole, setGuestRole] = useState<GuestRole | null>(null);
  const [guestState, setGuestState] = useState<GuestSandboxState>(() =>
    createInitialGuestSandboxState()
  );
  const guestListenersRef = useRef<Set<(state: GuestSandboxState) => void>>(new Set());

  useEffect(() => {
    const unsubSerial = solaceSerialBridge.subscribe(setSerialStatus);
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === ESCALATION_STORAGE_KEY) {
        setEscalationRegistry(loadEscalationRegistry(true));
      }
    };
    const handleLocalSync = () => {
      setEscalationRegistry(loadEscalationRegistry(false));
    };
    window.addEventListener('storage', handleStorageSync);
    window.addEventListener(ESCALATION_SYNC_EVENT, handleLocalSync);
    return () => {
      unsubSerial();
      window.removeEventListener('storage', handleStorageSync);
      window.removeEventListener(ESCALATION_SYNC_EVENT, handleLocalSync);
    };
  }, []);

  useEffect(() => {
    guestListenersRef.current.forEach((listener) => listener(guestState));
  }, [guestState]);

  const enterGuestMode = (role: GuestRole) => {
    setGuestRole(role);
  };

  const exitGuestMode = () => {
    setGuestRole(null);
    setGuestState(createInitialGuestSandboxState());
  };

  const isAdminUser = Boolean(
    authUser?.email && authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  // 1. Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setMyProfile(null);
        setMyVerification(null);
        setAllVerificationRequests([]);
        setInstitutionalCodes([]);
        setAdminUserEmails({});
        setAdminAllPunchIns([]);
        setAdminAllRiskAlerts([]);
        setAdminAllWelfareChecks([]);
        setAdminAllSessionNotes([]);
        setAdminAllSafetyRecords([]);
        setAllProfiles([]);
        setPosts([]);
        setLikedPostIds([]);
        setGroups([]);
        setJoinedGroupIds([]);
        setDirectChats([]);
        setPunchIns([]);
        setRiskAlerts([]);
        setWelfareChecks([]);
        setSessionNotes([]);
        setCompletedQuestIds([]);
        setQuestStreak(0);
        setCoachHistory([WELCOME_COACH_TURN]);
        setMySafety(null);
        setFamilySafetyRecords([]);
        setSupervisedSafetyRecords([]);
        setPoliceSharedLocations([]);
        setMyRecoveryPlan(null);
        setAnonymousReports([]);
        setMyConsent(null);
        setPatientConsents([]);
        setBiometricLogs([]);
        setWithdrawalLogs([]);
        setHighRiskZones([]);
        setTriggerJournals([]);
        setMatMedications([]);
        setLocationStatus('idle');
        setLocationError(null);
      } else {
        setProfileLoading(true);
      }
    });
    return () => unsub();
  }, []);

  // 2. Own Public Profile & Verification Request Listeners
  useEffect(() => {
    if (!authReady || !authUser || guestRole !== null) return;

    const profileRef = doc(db, 'publicProfiles', authUser.uid);
    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          setMyProfile(snap.data() as PublicProfile);
        } else {
          setMyProfile(null);
        }
        setProfileLoading(false);
      },
      (err) => {
        setProfileLoading(false);
        handleFirestoreError(err, OperationType.GET, `publicProfiles/${authUser.uid}`);
      }
    );

    const verifRef = doc(db, 'verificationRequests', authUser.uid);
    const unsubVerif = onSnapshot(
      verifRef,
      (snap) => {
        setMyVerification(snap.exists() ? (snap.data() as VerificationRequest) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `verificationRequests/${authUser.uid}`)
    );

    const intakeRef = doc(db, 'memberIntakes', authUser.uid);
    const unsubIntake = onSnapshot(
      intakeRef,
      (snap) => {
        setMyIntake(snap.exists() ? (snap.data() as MemberIntake) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `memberIntakes/${authUser.uid}`)
    );

    const questRef = doc(db, 'userQuests', authUser.uid);
    const unsubQuest = onSnapshot(
      questRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { completedIds?: string[]; streakCount?: number };
          setCompletedQuestIds(Array.isArray(data.completedIds) ? data.completedIds : []);
          setQuestStreak(typeof data.streakCount === 'number' ? data.streakCount : 0);
        } else {
          setCompletedQuestIds([]);
          setQuestStreak(0);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `userQuests/${authUser.uid}`)
    );

    const safetyRef = doc(db, 'userSafety', authUser.uid);
    const unsubSafety = onSnapshot(
      safetyRef,
      (snap) => {
        if (snap.exists()) {
          setMySafety(snap.data() as UserSafetyRecord);
        } else {
          setMySafety(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `userSafety/${authUser.uid}`)
    );

    const planRef = doc(db, 'recoveryPlans', authUser.uid);
    const unsubPlan = onSnapshot(
      planRef,
      (snap) => {
        if (snap.exists()) {
          setMyRecoveryPlan(snap.data() as RecoveryPlan);
        } else {
          setMyRecoveryPlan(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `recoveryPlans/${authUser.uid}`)
    );

    const consentRef = doc(db, 'consentSettings', authUser.uid);
    const unsubConsent = onSnapshot(
      consentRef,
      (snap) => {
        if (snap.exists()) {
          setMyConsent(snap.data() as ConsentSettings);
        } else {
          setMyConsent(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `consentSettings/${authUser.uid}`)
    );

    return () => {
      unsubProfile();
      unsubVerif();
      unsubIntake();
      unsubQuest();
      unsubSafety();
      unsubPlan();
      unsubConsent();
    };
  }, [authReady, authUser]);

  // 2b. Self-heal legacy Doctor/Officer profiles whose verification is approved
  useEffect(() => {
    if (!authReady || !authUser || guestRole !== null || isAdminUser || !myProfile || !myVerification) return;
    if (
      myVerification.status === 'approved' &&
      (myProfile.role !== myVerification.requestedRole ||
        !myProfile.verified ||
        myProfile.accountStatus !== 'approved')
    ) {
      const patch: Record<string, unknown> = {
        role: myVerification.requestedRole,
        verified: true,
        accountStatus: 'approved',
        organization: myVerification.organization,
        updatedAt: serverTimestamp(),
      };
      if (myVerification.secretCodeId) {
        patch.secretCodeId = myVerification.secretCodeId;
      }
      void updateDoc(doc(db, 'publicProfiles', authUser.uid), patch).catch(() => undefined);
    }
  }, [
    authReady,
    authUser?.uid,
    isAdminUser,
    myProfile?.role,
    myProfile?.verified,
    myProfile?.accountStatus,
    myVerification?.status,
    myVerification?.requestedRole,
    myVerification?.organization,
    myVerification?.secretCodeId,
  ]);

  // 3. Super-Admin Verification, Codes & Activity Directory Listeners (strictly Admin only)
  useEffect(() => {
    if (!authReady || !authUser || !isAdminUser || guestRole !== null) {
      setAllVerificationRequests([]);
      setAllMemberIntakes([]);
      setInstitutionalCodes([]);
      setAdminUserEmails({});
      setAdminAllPunchIns([]);
      setAdminAllRiskAlerts([]);
      setAdminAllWelfareChecks([]);
      setAdminAllSessionNotes([]);
      setAdminAllSafetyRecords([]);
      return;
    }

    const unsubVerifQueue = onSnapshot(
      query(collection(db, 'verificationRequests')),
      (snap) => {
        setAllVerificationRequests(
          snap.docs.map((d) => {
            const raw = d.data() as VerificationRequest;
            return { ...raw, uid: raw.uid || d.id };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'verificationRequests')
    );

    const unsubMemberIntakes = onSnapshot(
      query(collection(db, 'memberIntakes')),
      (snap) => {
        setAllMemberIntakes(
          snap.docs.map((d) => {
            const raw = d.data() as MemberIntake;
            return { ...raw, uid: raw.uid || d.id };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'memberIntakes')
    );

    const unsubCodes = onSnapshot(
      query(collection(db, 'institutionalCodes')),
      (snap) => {
        setInstitutionalCodes(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<InstitutionalCode, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'institutionalCodes')
    );

    const unsubEmails = onSnapshot(
      query(collectionGroup(db, 'private')),
      (snap) => {
        const nextMap: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { uid?: string; email?: string };
          if (data.uid && data.email) {
            nextMap[data.uid] = data.email;
          }
        });
        setAdminUserEmails(nextMap);
      },
      () => undefined
    );

    const unsubAdminPunch = onSnapshot(
      query(collection(db, 'punchIns')),
      (snap) => {
        setAdminAllPunchIns(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PunchInEntry, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'punchIns')
    );

    const unsubAdminAlerts = onSnapshot(
      query(collection(db, 'riskAlerts')),
      (snap) => {
        setAdminAllRiskAlerts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RiskAlert, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'riskAlerts')
    );

    const unsubAdminWelfare = onSnapshot(
      query(collection(db, 'welfareChecks')),
      (snap) => {
        setAdminAllWelfareChecks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WelfareCheckLog, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'welfareChecks')
    );

    const unsubAdminNotes = onSnapshot(
      query(collection(db, 'sessionNotes')),
      (snap) => {
        setAdminAllSessionNotes(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SessionNote, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sessionNotes')
    );

    const unsubAdminSafety = onSnapshot(
      query(collection(db, 'userSafety')),
      (snap) => {
        setAdminAllSafetyRecords(snap.docs.map((d) => d.data() as UserSafetyRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'userSafety')
    );

    return () => {
      unsubVerifQueue();
      unsubMemberIntakes();
      unsubCodes();
      unsubEmails();
      unsubAdminPunch();
      unsubAdminAlerts();
      unsubAdminWelfare();
      unsubAdminNotes();
      unsubAdminSafety();
    };
  }, [authReady, authUser, isAdminUser]);

  // 4. Community Collections (publicProfiles, posts, groups) — strictly disabled for Police Supervisors
  useEffect(() => {
    if (!authReady || !authUser || guestRole !== null) return;

    if (myProfile?.role === 'supervisor') {
      setAllProfiles(myProfile ? [myProfile] : []);
      setPosts([]);
      setLikedPostIds([]);
      setGroups([]);
      setJoinedGroupIds([]);
      return;
    }

    const unsubProfiles = onSnapshot(
      query(collection(db, 'publicProfiles')),
      (snap) => {
        setAllProfiles(
          snap.docs.map((d) => {
            const raw = d.data() as PublicProfile;
            return { ...raw, uid: raw.uid || d.id };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles')
    );

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), orderBy('createdAt', 'desc')),
      async (snap) => {
        const nextPosts = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SocialPost, 'id'>),
        }));
        setPosts(nextPosts);

        // Check which posts current user liked
        const liked: string[] = [];
        await Promise.all(
          nextPosts.slice(0, 30).map(async (p) => {
            try {
              const likeSnap = await getDoc(doc(db, 'posts', p.id, 'likes', authUser.uid));
              if (likeSnap.exists()) liked.push(p.id);
            } catch {
              // ignore individual check failure
            }
          })
        );
        setLikedPostIds(liked);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );

    const unsubGroups = onSnapshot(
      query(collection(db, 'groups'), orderBy('createdAt', 'desc')),
      async (snap) => {
        const nextGroups = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WellnessGroup, 'id'>),
        }));
        setGroups(nextGroups);

        const joined: string[] = [];
        await Promise.all(
          nextGroups.map(async (g) => {
            try {
              const memSnap = await getDoc(doc(db, 'groups', g.id, 'members', authUser.uid));
              if (memSnap.exists()) joined.push(g.id);
            } catch {
              // ignore
            }
          })
        );
        setJoinedGroupIds(joined);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
    );

    return () => {
      unsubProfiles();
      unsubPosts();
      unsubGroups();
    };
  }, [authReady, authUser, myProfile?.role, guestRole]);

  // 5. Direct Chats (scoped to participantA or participantB == uid) — disabled for Police Supervisors
  useEffect(() => {
    if (!authReady || !authUser || guestRole !== null) return;

    if (myProfile?.role === 'supervisor') {
      setDirectChats([]);
      return;
    }

    let chatsA: DirectChat[] = [];
    let chatsB: DirectChat[] = [];

    const mergeAndSet = () => {
      const map = new Map<string, DirectChat>();
      for (const c of [...chatsA, ...chatsB]) {
        map.set(c.id, c);
      }
      setDirectChats(Array.from(map.values()));
    };

    const unsubA = onSnapshot(
      query(collection(db, 'directChats'), where('participantA', '==', authUser.uid)),
      (snap) => {
        chatsA = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DirectChat, 'id'>) }));
        mergeAndSet();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'directChats')
    );

    const unsubB = onSnapshot(
      query(collection(db, 'directChats'), where('participantB', '==', authUser.uid)),
      (snap) => {
        chatsB = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DirectChat, 'id'>) }));
        mergeAndSet();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'directChats')
    );

    return () => {
      unsubA();
      unsubB();
    };
  }, [authReady, authUser, myProfile?.role, guestRole]);

  // 6. Role-Scoped Clinical & Sanitized Police Collections
  useEffect(() => {
    if (!authReady || !authUser || !myProfile || guestRole !== null) return;

    const uid = authUser.uid;
    const role = myProfile.role;

    // Strict zero-health/name-only path for Police/Welfare Supervisors
    if (role === 'supervisor') {
      setPunchIns([]);
      setRiskAlerts([]);
      setWelfareChecks([]);
      setSessionNotes([]);
      setSupervisedSafetyRecords([]);
      setAnonymousReports([]);
      setBiometricLogs([]);
      setWithdrawalLogs([]);
      setHighRiskZones([]);
      setTriggerJournals([]);
      setMatMedications([]);
      setPatientConsents([]);

      const unsubPoliceRoster = onSnapshot(
        query(collection(db, 'policeRoster'), where('assignedSupervisorId', '==', uid)),
        (snap) => {
          setPoliceRoster(snap.docs.map((d) => d.data() as PoliceRosterEntry));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'policeRoster')
      );

      const unsubPoliceAlerts = onSnapshot(
        query(collection(db, 'policeEmergencyAlerts'), where('assignedSupervisorId', '==', uid)),
        (snap) => {
          setPoliceEmergencyAlerts(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PoliceEmergencyAlert, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'policeEmergencyAlerts')
      );

      const unsubPoliceLocations = onSnapshot(
        query(
          collection(db, 'userSafety'),
          where('assignedSupervisorId', '==', uid),
          where('policeLocationAccess', '==', true)
        ),
        (snap) => {
          const list: PoliceSharedLocation[] = [];
          snap.docs.forEach((d) => {
            const raw = d.data() as UserSafetyRecord;
            if (typeof raw.latitude === 'number' && typeof raw.longitude === 'number') {
              list.push({
                uid: raw.uid || d.id,
                userName: raw.userName,
                latitude: raw.latitude,
                longitude: raw.longitude,
                locationAccuracy: raw.locationAccuracy,
                locationUpdatedAt: raw.locationUpdatedAt,
                memberShareLocationWithPolice: Boolean(raw.memberShareLocationWithPolice),
                guardianCrisisShareToPolice: Boolean(raw.guardianCrisisShareToPolice),
                guardianCrisisNote: raw.guardianCrisisNote,
                guardianCrisisUpdatedAt: raw.guardianCrisisUpdatedAt,
              });
            }
          });
          setPoliceSharedLocations(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'userSafety')
      );

      return () => {
        unsubPoliceRoster();
        unsubPoliceAlerts();
        unsubPoliceLocations();
      };
    }

    setPoliceSharedLocations([]);

    const punchQuery =
      role === 'doctor'
        ? query(collection(db, 'punchIns'), where('assignedDoctorId', '==', uid))
        : query(collection(db, 'punchIns'), where('userId', '==', uid));

    const unsubPunch = onSnapshot(
      punchQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PunchInEntry, 'id'>),
        }));
        setPunchIns(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'punchIns')
    );

    const alertField = role === 'doctor' ? 'assignedDoctorId' : 'userId';

    const unsubAlerts = onSnapshot(
      query(collection(db, 'riskAlerts'), where(alertField, '==', uid)),
      (snap) => {
        setRiskAlerts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RiskAlert, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'riskAlerts')
    );

    const unsubWelfare = onSnapshot(
      query(collection(db, 'welfareChecks'), where('targetUserId', '==', uid)),
      (snap) => {
        setWelfareChecks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WelfareCheckLog, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'welfareChecks')
    );

    const noteField = role === 'doctor' ? 'authorId' : 'patientId';
    const unsubNotes = onSnapshot(
      query(collection(db, 'sessionNotes'), where(noteField, '==', uid)),
      (snap) => {
        setSessionNotes(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SessionNote, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sessionNotes')
    );

    let unsubDoctorSafety = () => {};
    if (role === 'doctor') {
      unsubDoctorSafety = onSnapshot(
        query(
          collection(db, 'userSafety'),
          where('assignedDoctorId', '==', uid),
          where('doctorLocationAccess', '==', true)
        ),
        (snap) => {
          setSupervisedSafetyRecords(
            snap.docs.map((d) => ({ ...(d.data() as UserSafetyRecord), uid: d.id }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'userSafety')
      );
    } else {
      setSupervisedSafetyRecords([]);
    }

    let unsubReports = () => {};
    if (isAdminUser) {
      unsubReports = onSnapshot(
        query(collection(db, 'anonymousPoliceReports')),
        (snap) => {
          setAnonymousReports(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AnonymousPoliceReport, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'anonymousPoliceReports')
      );
    } else {
      setAnonymousReports([]);
    }

    let unsubMemberPoliceAlerts = () => {};
    if (role === 'member') {
      unsubMemberPoliceAlerts = onSnapshot(
        query(collection(db, 'policeEmergencyAlerts'), where('targetUserId', '==', uid)),
        (snap) => {
          setPoliceEmergencyAlerts(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PoliceEmergencyAlert, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'policeEmergencyAlerts')
      );
      setPoliceRoster([]);
    } else {
      setPoliceEmergencyAlerts([]);
      setPoliceRoster([]);
    }

    // 6b. Consent-gated Biometrics, Withdrawal, Triggers & MAT
    let unsubBio = () => {};
    let unsubWd = () => {};
    let unsubZones = () => {};
    let unsubTrig = () => {};
    let unsubMat = () => {};
    let unsubPatientConsents = () => {};

    if (role === 'member') {
      unsubBio = onSnapshot(
        query(collection(db, 'biometricLogs'), where('userId', '==', uid)),
        (snap) => {
          setBiometricLogs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BiometricLog, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'biometricLogs')
      );
      unsubWd = onSnapshot(
        query(collection(db, 'withdrawalLogs'), where('userId', '==', uid)),
        (snap) => {
          setWithdrawalLogs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalLog, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawalLogs')
      );
      unsubZones = onSnapshot(
        query(collection(db, 'highRiskZones'), where('userId', '==', uid)),
        (snap) => {
          setHighRiskZones(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HighRiskZone, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'highRiskZones')
      );
      unsubTrig = onSnapshot(
        query(collection(db, 'triggerJournals'), where('userId', '==', uid)),
        (snap) => {
          setTriggerJournals(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TriggerEntry, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'triggerJournals')
      );
      unsubMat = onSnapshot(
        query(collection(db, 'matMedications'), where('userId', '==', uid)),
        (snap) => {
          setMatMedications(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatMedication, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'matMedications')
      );
      setPatientConsents([]);
    } else if (role === 'doctor') {
      unsubBio = onSnapshot(
        query(collection(db, 'biometricLogs'), where('sharedDoctorId', '==', uid)),
        (snap) => {
          setBiometricLogs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BiometricLog, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'biometricLogs')
      );
      unsubWd = onSnapshot(
        query(collection(db, 'withdrawalLogs'), where('sharedDoctorId', '==', uid)),
        (snap) => {
          setWithdrawalLogs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalLog, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawalLogs')
      );
      setHighRiskZones([]);
      unsubTrig = onSnapshot(
        query(collection(db, 'triggerJournals'), where('sharedDoctorId', '==', uid)),
        (snap) => {
          setTriggerJournals(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TriggerEntry, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'triggerJournals')
      );
      unsubMat = onSnapshot(
        query(collection(db, 'matMedications'), where('sharedDoctorId', '==', uid)),
        (snap) => {
          setMatMedications(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatMedication, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'matMedications')
      );
      unsubPatientConsents = onSnapshot(
        query(collection(db, 'consentSettings'), where('sharedDoctorId', '==', uid)),
        (snap) => {
          setPatientConsents(snap.docs.map((d) => d.data() as ConsentSettings));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'consentSettings')
      );
    } else {
      setBiometricLogs([]);
      setWithdrawalLogs([]);
      setHighRiskZones([]);
      setTriggerJournals([]);
      setMatMedications([]);
      setPatientConsents([]);
    }

    return () => {
      unsubPunch();
      unsubAlerts();
      unsubWelfare();
      unsubNotes();
      unsubDoctorSafety();
      unsubReports();
      unsubMemberPoliceAlerts();
      unsubBio();
      unsubWd();
      unsubZones();
      unsubTrig();
      unsubMat();
      unsubPatientConsents();
    };
  }, [authReady, authUser, myProfile?.role, isAdminUser, guestRole]);

  // 6c. Family / Guardian Live Safety Records (scoped strictly to matching guardianEmail)
  useEffect(() => {
    if (!authReady || !authUser || !authUser.email || guestRole !== null) {
      setFamilySafetyRecords([]);
      return;
    }
    const normalizedEmail = authUser.email.trim().toLowerCase();
    const unsubFamily = onSnapshot(
      query(collection(db, 'userSafety'), where('guardianEmail', '==', normalizedEmail)),
      (snap) => {
        setFamilySafetyRecords(
          snap.docs.map((d) => ({ ...(d.data() as UserSafetyRecord), uid: d.id }))
        );
      },
      () => {
        setFamilySafetyRecords([]);
      }
    );
    return () => unsubFamily();
  }, [authReady, authUser?.uid, authUser?.email, guestRole]);

  // 7. Always-On Live Location, 24h Inactivity Monitor & Activity Heartbeat for Members
  const pushCoordinates = async (pos: GeolocationPosition) => {
    if (!authUser || !myProfile) return;
    const safetyRef = doc(db, 'userSafety', authUser.uid);
    try {
      const snap = await getDoc(safetyRef);
      if (!snap.exists()) {
        await setDoc(safetyRef, {
          uid: authUser.uid,
          userName: myProfile.displayName,
          ...(myProfile.assignedDoctorId ? { assignedDoctorId: myProfile.assignedDoctorId } : {}),
          ...(myProfile.assignedSupervisorId ? { assignedSupervisorId: myProfile.assignedSupervisorId } : {}),
          ...(myConsent?.guardianEmail ? { guardianEmail: myConsent.guardianEmail.toLowerCase() } : {}),
          homeAddress: '',
          liveLocationEnabled: true,
          memberShareLocationWithDoctor: false,
          memberShareLocationWithPolice: false,
          guardianCrisisShareToDoctor: false,
          guardianCrisisShareToPolice: false,
          doctorLocationAccess: false,
          policeLocationAccess: false,
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          locationAccuracy: Math.round(pos.coords.accuracy || 0),
          locationUpdatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
          lastResponseAt: serverTimestamp(),
          inactivityThresholdHours: 48,
          policeDispatchStatus: 'NONE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(safetyRef, {
          liveLocationEnabled: true,
          inactivityThresholdHours: 48,
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          locationAccuracy: Math.round(pos.coords.accuracy || 0),
          locationUpdatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setLocationStatus('active');
      setLocationError(null);
    } catch {
      // keep silent on periodic background location pings
    }
  };

  useEffect(() => {
    if (!authReady || !authUser || !myProfile || myProfile.role !== 'member' || guestRole !== null) return;

    const ensureSafetyDoc = async () => {
      const safetyRef = doc(db, 'userSafety', authUser.uid);
      try {
        const snap = await getDoc(safetyRef);
        if (!snap.exists()) {
          await setDoc(safetyRef, {
            uid: authUser.uid,
            userName: myProfile.displayName,
            ...(myProfile.assignedDoctorId ? { assignedDoctorId: myProfile.assignedDoctorId } : {}),
            ...(myProfile.assignedSupervisorId ? { assignedSupervisorId: myProfile.assignedSupervisorId } : {}),
            homeAddress: '',
            liveLocationEnabled: true,
            memberShareLocationWithDoctor: false,
            memberShareLocationWithPolice: false,
            guardianCrisisShareToDoctor: false,
            guardianCrisisShareToPolice: false,
            doctorLocationAccess: false,
            policeLocationAccess: false,
            lastActiveAt: serverTimestamp(),
            lastResponseAt: serverTimestamp(),
            inactivityThresholdHours: 48,
            policeDispatchStatus: 'NONE',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const cur = snap.data() as UserSafetyRecord;
          await updateDoc(safetyRef, {
            liveLocationEnabled: true,
            inactivityThresholdHours: 48,
            lastActiveAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          // Opt-In 48-Hour Welfare Escalation check (never fires <48h or without opt-in consent)
          const lastRespMs = toMillisSafe(cur.lastResponseAt);
          if (
            lastRespMs &&
            Date.now() - lastRespMs >= 48 * 3600 * 1000 &&
            myConsent?.welfareOptInConsent === true &&
            myProfile.assignedSupervisorId
          ) {
            const hasActiveStage3 = policeEmergencyAlerts.some(
              (a) =>
                a.targetUserId === authUser.uid &&
                (a.status === 'ACTIVE' || a.status === 'DISPATCHED')
            );
            if (!hasActiveStage3) {
              const allyContact = [
                myConsent.trustedAllyName || myIntake?.trustedAllyName || 'Trusted Ally',
                myConsent.trustedAllyPhone || myIntake?.trustedAllyPhone || cur.emergencyPhone || '',
              ]
                .filter(Boolean)
                .join(' · ')
                .slice(0, 120);
              const peaId = sanitizeId(`pea_48h_${authUser.uid}_${Date.now()}`);
              await setDoc(doc(db, 'policeEmergencyAlerts', peaId), {
                targetUserId: authUser.uid,
                targetUserName: myProfile.displayName,
                assignedSupervisorId: myProfile.assignedSupervisorId,
                registeredAddress: (
                  myConsent.registeredWelfareAddress ||
                  cur.homeAddress ||
                  myIntake?.homeAddress ||
                  'Registered address pending'
                ).slice(0, 300),
                trustedAllyContact: allyContact || 'Not provided',
                optInAuthorized: true,
                alertLabel: STAGE_3_TRIGGER_TEXT,
                status: 'ACTIVE',
                triggeredBy: 'STAGE_3_48H_OPT_IN',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(() => undefined);
            }
          }
          // Ensure name-only policeRoster entry exists when supervisor is assigned
          if (myProfile.assignedSupervisorId) {
            await setDoc(doc(db, 'policeRoster', authUser.uid), {
              uid: authUser.uid,
              displayName: myProfile.displayName,
              assignedSupervisorId: myProfile.assignedSupervisorId,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
      } catch {
        // ignore transient error
      }
    };

    void ensureSafetyDoc();

    const heartbeatId = window.setInterval(() => {
      void updateDoc(doc(db, 'userSafety', authUser.uid), {
        liveLocationEnabled: true,
        inactivityThresholdHours: 48,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }, 120000);

    if (!navigator.geolocation) {
      setLocationStatus('unavailable');
      setLocationError('Geolocation is not supported in this browser.');
      return () => window.clearInterval(heartbeatId);
    }

    let lastSentMs = 0;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setLocationStatus('active');
        setLocationError(null);
        const now = Date.now();
        if (now - lastSentMs >= 20000) {
          lastSentMs = now;
          void pushCoordinates(pos);
        }
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocationStatus('denied');
          setLocationError('Live location permission blocked. Enable location in browser settings for continuous safety tracking.');
        } else {
          setLocationStatus('unavailable');
          setLocationError('Acquiring live GPS coordinates...');
        }
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );

    return () => {
      window.clearInterval(heartbeatId);
      navigator.geolocation.clearWatch(watchId);
    };
  }, [authReady, authUser?.uid, myProfile?.uid, myProfile?.role]);

  // ---------- Actions ----------

  const signInWithGoogle = async () => {
    setGuestRole(null);
    await signInWithPopup(auth, googleProvider);
  };

  const signOutUser = async () => {
    solaceWearableManager.stop();
    setLiveWearablePacket(null);
    if (guestRole !== null) {
      exitGuestMode();
      return;
    }
    await signOut(auth);
  };

  const createMemberProfile: SolaceContextValue['createMemberProfile'] = async ({
    displayName,
    handle,
    bio,
    substanceFocus,
    sleepSchedule,
    overnightStruggles,
    primaryTriggers,
    homeAddress,
    emergencyPhone,
    preferredDeviceName,
    trustedAllyName,
    trustedAllyPhone,
    assignedClinicianName,
    welfareResponderUnit,
    welfareOptInConsent,
  }) => {
    if (!authUser) return;
    const cleanName = displayName.trim().slice(0, 80);
    const cleanHandle =
      handle.trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) ||
      `user_${authUser.uid.slice(0, 6)}`;
    const cleanBio = (bio ?? '').trim().slice(0, 300);
    const cleanFocus = substanceFocus.trim().slice(0, 120);
    const cleanSleep = sleepSchedule.trim().slice(0, 120);
    const cleanOvernight = overnightStruggles.trim().slice(0, 300);
    const cleanTriggers = primaryTriggers.trim().slice(0, 300);
    const cleanAddress = homeAddress.trim().slice(0, 300);
    const cleanPhone = (emergencyPhone ?? '').trim().slice(0, 32);
    const cleanDevice = (preferredDeviceName ?? '').trim().slice(0, 80);
    const cleanAllyName = (trustedAllyName ?? '').trim().slice(0, 80);
    const cleanAllyPhone = (trustedAllyPhone ?? cleanPhone).trim().slice(0, 32);
    const cleanClinician = (assignedClinicianName ?? 'Dr. Sharma').trim().slice(0, 80);
    const cleanResponder = (
      welfareResponderUnit ?? 'Local Community Welfare / 112 Response Desk'
    )
      .trim()
      .slice(0, 120);
    const cleanOptIn = Boolean(welfareOptInConsent);

    try {
      const batch = writeBatch(db);
      const privRef = doc(db, 'users', authUser.uid, 'private', 'info');
      const pubRef = doc(db, 'publicProfiles', authUser.uid);
      const safetyRef = doc(db, 'userSafety', authUser.uid);
      const intakeRef = doc(db, 'memberIntakes', authUser.uid);
      const consentRef = doc(db, 'consentSettings', authUser.uid);

      batch.set(privRef, {
        uid: authUser.uid,
        email: authUser.email || '',
        role: 'member',
        createdAt: serverTimestamp(),
      });

      batch.set(pubRef, {
        uid: authUser.uid,
        displayName: cleanName,
        handle: cleanHandle,
        role: 'member',
        verified: false,
        accountStatus: 'pending',
        bio: cleanBio || `${cleanFocus} · Awaiting Super-Admin intake acceptance.`,
        sobrietyDays: 0,
        complianceStatus: 'DUE SOON',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(intakeRef, {
        uid: authUser.uid,
        displayName: cleanName,
        email: authUser.email || '',
        substanceFocus: cleanFocus,
        sleepSchedule: cleanSleep,
        overnightStruggles: cleanOvernight,
        primaryTriggers: cleanTriggers,
        homeAddress: cleanAddress,
        ...(cleanPhone ? { emergencyPhone: cleanPhone } : {}),
        ...(cleanDevice ? { preferredDeviceName: cleanDevice } : {}),
        ...(cleanAllyName ? { trustedAllyName: cleanAllyName } : {}),
        ...(cleanAllyPhone ? { trustedAllyPhone: cleanAllyPhone } : {}),
        assignedClinicianName: cleanClinician,
        welfareResponderUnit: cleanResponder,
        welfareOptInConsent: cleanOptIn,
        status: 'pending',
        submittedAt: serverTimestamp(),
      });

      batch.set(safetyRef, {
        uid: authUser.uid,
        userName: cleanName,
        homeAddress: cleanAddress,
        ...(cleanAllyPhone ? { emergencyPhone: cleanAllyPhone } : {}),
        liveLocationEnabled: true,
        memberShareLocationWithDoctor: false,
        memberShareLocationWithPolice: false,
        guardianCrisisShareToDoctor: false,
        guardianCrisisShareToPolice: false,
        doctorLocationAccess: false,
        policeLocationAccess: false,
        lastActiveAt: serverTimestamp(),
        lastResponseAt: serverTimestamp(),
        inactivityThresholdHours: 48,
        policeDispatchStatus: 'NONE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(consentRef, {
        uid: authUser.uid,
        sharedDoctorId: '',
        shareTelemetryWithDoctor: false,
        shareSleepWithDoctor: false,
        shareWithdrawalWithDoctor: false,
        shareTriggersWithDoctor: false,
        shareMatWithDoctor: false,
        liveLocationOptIn: true,
        shareLiveLocationWithDoctor: false,
        shareLiveLocationWithPolice: false,
        guardianCrisisShareToDoctor: false,
        guardianCrisisShareToPolice: false,
        guardianName: cleanAllyName,
        guardianShareMilestones: true,
        guardianShareMoodSummary: false,
        guardianShareHealthSummary: false,
        supportContactName: cleanAllyName,
        supportContactPhone: cleanAllyPhone,
        welfareOptInConsent: cleanOptIn,
        trustedAllyName: cleanAllyName,
        trustedAllyPhone: cleanAllyPhone,
        assignedClinicianName: cleanClinician,
        welfareResponderUnit: cleanResponder,
        registeredWelfareAddress: cleanAddress,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();

      const nowIso = new Date().toISOString();
      const nextReg: Record<string, MemberEscalationRecord> = {
        ...loadEscalationRegistry(true),
        [authUser.uid]: {
          uid: authUser.uid,
          memberName: cleanName,
          optInConsent: cleanOptIn,
          trustedAllyName: cleanAllyName || 'Trusted Ally',
          trustedAllyPhone: cleanAllyPhone,
          assignedClinicianId: '',
          assignedClinicianName: cleanClinician,
          welfareResponderUnit: cleanResponder,
          assignedSupervisorId: '',
          registeredAddress: cleanAddress,
          lastCheckInAtIso: nowIso,
          simulatedElapsedHours: 0,
          stage: 'NONE',
          welfareAlertStatus: 'NONE',
          welfareAlertTrigger: STAGE_3_TRIGGER_TEXT,
          updatedAtIso: nowIso,
        },
      };
      saveEscalationRegistry(nextReg);
      setEscalationRegistry(nextReg);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `publicProfiles/${authUser.uid}`);
    }
  };

  const verifySecretCodeForPortal = async (
    secretCode: string,
    requestedRole: 'doctor' | 'supervisor'
  ): Promise<{ institutionName: string; code: string }> => {
    const normalized = secretCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,40}$/.test(normalized)) {
      throw new Error(
        'Enter a valid Institutional Secret Security Code (4–40 letters, numbers, hyphens, or underscores).'
      );
    }
    if (guestRole !== null) {
      const found = guestState.institutionalCodes.find((c) => c.code === normalized);
      if (!found) {
        throw new Error('Unrecognized Secret Security Code in Guest Sandbox.');
      }
      if (!found.active) {
        throw new Error('This Institutional Secret Security Code is disabled.');
      }
      if (found.targetRole !== requestedRole) {
        throw new Error('Secret code does not match the selected portal.');
      }
      return { institutionName: found.institutionName, code: normalized };
    }
    let snap;
    try {
      snap = await getDoc(doc(db, 'institutionalCodes', normalized));
    } catch {
      throw new Error('Unable to verify Institutional Secret Security Code right now.');
    }
    if (!snap.exists()) {
      throw new Error(
        requestedRole === 'doctor'
          ? 'Unrecognized Hospital / Clinic Secret Security Code. Contact the Solace Admin for your authorized code.'
          : 'Unrecognized Police Station Secret Security Code. Contact the Solace Admin for your authorized code.'
      );
    }
    const codeData = snap.data() as Omit<InstitutionalCode, 'id'>;
    if (!codeData.active) {
      throw new Error(
        'This Institutional Secret Security Code has been deactivated by the Admin.'
      );
    }
    if (codeData.targetRole !== requestedRole) {
      throw new Error(
        requestedRole === 'doctor'
          ? 'This Secret Security Code belongs to a Police Station, not a Hospital / Rehab portal.'
          : 'This Secret Security Code belongs to a Hospital / Rehab portal, not a Police Station.'
      );
    }
    return {
      institutionName: codeData.institutionName,
      code: normalized,
    };
  };

  const submitCredentialProof = async ({
    requestedRole,
    applicantName,
    credentialNumber,
    organization,
    secretCode,
    proofFileName,
    proofFileSize,
    proofNotes,
  }: {
    requestedRole: 'doctor' | 'supervisor';
    applicantName: string;
    credentialNumber: string;
    organization: string;
    secretCode: string;
    proofFileName: string;
    proofFileSize: number;
    proofNotes?: string;
  }) => {
    if (!authUser) return;

    const verifiedCode = await verifySecretCodeForPortal(secretCode, requestedRole);
    const cleanName = applicantName.trim().slice(0, 80);
    const cleanOrg = (organization.trim() || verifiedCode.institutionName).slice(0, 120);
    const fallbackHandle =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .slice(0, 24) || `pro_${authUser.uid.slice(0, 6)}`;

    const reqRef = doc(db, 'verificationRequests', authUser.uid);
    const pubRef = doc(db, 'publicProfiles', authUser.uid);
    const privRef = doc(db, 'users', authUser.uid, 'private', 'info');

    try {
      const existingReqSnap = await getDoc(reqRef);
      if (existingReqSnap.exists()) {
        await deleteDoc(reqRef);
      }

      const existingPubSnap = await getDoc(pubRef);
      const batch = writeBatch(db);

      if (!existingPubSnap.exists()) {
        batch.set(privRef, {
          uid: authUser.uid,
          email: authUser.email || '',
          role: requestedRole,
          createdAt: serverTimestamp(),
        });
        batch.set(pubRef, {
          uid: authUser.uid,
          displayName: cleanName,
          handle: fallbackHandle,
          role: requestedRole,
          verified: false,
          accountStatus: 'pending',
          organization: cleanOrg,
          secretCodeId: verifiedCode.code,
          bio: `${requestedRole === 'doctor' ? 'Clinician' : 'Police / Welfare Officer'} · ${cleanOrg}`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(pubRef, {
          role: requestedRole,
          verified: false,
          accountStatus: 'pending',
          organization: cleanOrg,
          secretCodeId: verifiedCode.code,
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(reqRef, {
        uid: authUser.uid,
        applicantName: cleanName,
        applicantEmail: (authUser.email || '').slice(0, 160),
        requestedRole,
        credentialNumber: credentialNumber.trim().slice(0, 64),
        organization: cleanOrg,
        secretCodeId: verifiedCode.code,
        proofFileName: proofFileName.trim().slice(0, 160),
        proofFileSize: Math.max(1, Math.min(25000000, proofFileSize)),
        ...(proofNotes?.trim() ? { proofNotes: proofNotes.trim().slice(0, 500) } : {}),
        status: 'pending',
        submittedAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `verificationRequests/${authUser.uid}`);
    }
  };

  const reviewVerificationRequest = async (
    targetUid: string,
    decision: 'approved' | 'rejected' | 'revoked'
  ) => {
    if (guestRole === 'admin') {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => {
        const req = prev.verificationRequests.find((r) => r.uid === targetUid);
        return {
          ...prev,
          verificationRequests: prev.verificationRequests.map((r) =>
            r.uid === targetUid ? { ...r, status: decision, reviewedAt: nowIso } : r
          ),
          profiles: prev.profiles.map((p) =>
            p.uid === targetUid
              ? {
                  ...p,
                  role: req?.requestedRole || p.role,
                  verified: decision === 'approved',
                  accountStatus: decision,
                  organization: req?.organization || p.organization,
                  secretCodeId: req?.secretCodeId || p.secretCodeId,
                  updatedAt: nowIso,
                }
              : p
          ),
        };
      });
      return;
    }
    if (!authUser || !isAdminUser) {
      throw new Error('Only the authorized Super-Admin can approve or reject credentials.');
    }
    const cleanUid = targetUid.trim();
    const reqRef = doc(db, 'verificationRequests', cleanUid);
    const pubRef = doc(db, 'publicProfiles', cleanUid);
    const privRef = doc(db, 'users', cleanUid, 'private', 'info');

    try {
      const [reqSnap, pubSnap, privSnap] = await Promise.all([
        getDoc(reqRef),
        getDoc(pubRef),
        getDoc(privRef),
      ]);

      if (!reqSnap.exists()) {
        throw new Error('Verification application record was not found.');
      }

      const reqData = reqSnap.data() as VerificationRequest;
      const batch = writeBatch(db);

      batch.update(reqRef, {
        status: decision,
        reviewedAt: serverTimestamp(),
      });

      if (pubSnap.exists()) {
        const cleanOrg =
          typeof reqData.organization === 'string'
            ? reqData.organization.trim().slice(0, 120)
            : '';
        const rawCode =
          typeof reqData.secretCodeId === 'string'
            ? reqData.secretCodeId.trim().toUpperCase()
            : '';
        const validCode = /^[A-Z0-9_-]{4,40}$/.test(rawCode) ? rawCode : undefined;

        batch.update(pubRef, {
          role: reqData.requestedRole,
          verified: decision === 'approved',
          accountStatus: decision,
          ...(cleanOrg ? { organization: cleanOrg } : {}),
          ...(validCode ? { secretCodeId: validCode } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      if (privSnap.exists() && privSnap.data()?.role !== reqData.requestedRole) {
        batch.update(privRef, {
          role: reqData.requestedRole,
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `verificationRequests/${cleanUid}`);
    }
  };

  const setUserAccountStatus = async (
    targetProfile: PublicProfile,
    status: AccountStatus
  ) => {
    if (guestRole === 'admin') {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.uid === targetProfile.uid
            ? {
                ...p,
                verified: status === 'approved' && p.role !== 'member',
                accountStatus: status,
                updatedAt: nowIso,
              }
            : p
        ),
        verificationRequests: prev.verificationRequests.map((r) =>
          r.uid === targetProfile.uid ? { ...r, status, reviewedAt: nowIso } : r
        ),
        memberIntakes: prev.memberIntakes.map((m) =>
          m.uid === targetProfile.uid ? { ...m, status, reviewedAt: nowIso } : m
        ),
      }));
      return;
    }
    if (!authUser || !isAdminUser) {
      throw new Error('Only the authorized Super-Admin can change account access.');
    }
    const cleanUid = targetProfile.uid.trim();
    const pubRef = doc(db, 'publicProfiles', cleanUid);
    const reqRef = doc(db, 'verificationRequests', cleanUid);
    const intakeRef = doc(db, 'memberIntakes', cleanUid);
    try {
      const [reqSnap, intakeSnap] = await Promise.all([getDoc(reqRef), getDoc(intakeRef)]);
      const batch = writeBatch(db);
      batch.update(pubRef, {
        verified: status === 'approved' && targetProfile.role !== 'member',
        accountStatus: status,
        updatedAt: serverTimestamp(),
      });
      if (reqSnap.exists()) {
        batch.update(reqRef, {
          status,
          reviewedAt: serverTimestamp(),
        });
      }
      if (intakeSnap.exists()) {
        batch.update(intakeRef, {
          status,
          reviewedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${cleanUid}`);
    }
  };

  const createInstitutionalCode = async ({
    code,
    institutionName,
    facilityType,
  }: {
    code: string;
    institutionName: string;
    facilityType: InstitutionalFacilityType;
  }) => {
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!/^[A-Z0-9_-]{4,40}$/.test(cleanCode)) {
      throw new Error(
        'Security code must be 4–40 characters (uppercase letters, digits, hyphens, underscores).'
      );
    }
    const cleanInst = institutionName.trim().slice(0, 120);
    if (cleanInst.length < 2) {
      throw new Error('Enter the Hospital or Police Station name.');
    }
    if (guestRole === 'admin') {
      if (guestState.institutionalCodes.some((c) => c.code === cleanCode)) {
        throw new Error(`Security code "${cleanCode}" already exists.`);
      }
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        institutionalCodes: [
          {
            id: cleanCode,
            code: cleanCode,
            institutionName: cleanInst,
            facilityType,
            targetRole: facilityType === 'hospital' ? 'doctor' : 'supervisor',
            active: true,
            createdByEmail: ADMIN_EMAIL,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...prev.institutionalCodes,
        ],
      }));
      return;
    }
    if (!authUser || !isAdminUser) return;
    const codeRef = doc(db, 'institutionalCodes', cleanCode);
    const existing = await getDoc(codeRef);
    if (existing.exists()) {
      throw new Error(`Security code "${cleanCode}" already exists.`);
    }
    try {
      await setDoc(codeRef, {
        code: cleanCode,
        institutionName: cleanInst,
        facilityType,
        targetRole: facilityType === 'hospital' ? 'doctor' : 'supervisor',
        active: true,
        createdByEmail: authUser.email || ADMIN_EMAIL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `institutionalCodes/${cleanCode}`);
    }
  };

  const toggleInstitutionalCode = async (codeId: string, active: boolean) => {
    if (guestRole === 'admin') {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        institutionalCodes: prev.institutionalCodes.map((c) =>
          c.id === codeId ? { ...c, active, updatedAt: nowIso } : c
        ),
      }));
      return;
    }
    if (!authUser || !isAdminUser) return;
    try {
      await updateDoc(doc(db, 'institutionalCodes', codeId), {
        active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `institutionalCodes/${codeId}`);
    }
  };

  const deleteInstitutionalCode = async (codeId: string) => {
    if (guestRole === 'admin') {
      setGuestState((prev) => ({
        ...prev,
        institutionalCodes: prev.institutionalCodes.filter((c) => c.id !== codeId),
      }));
      return;
    }
    if (!authUser || !isAdminUser) return;
    try {
      await deleteDoc(doc(db, 'institutionalCodes', codeId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `institutionalCodes/${codeId}`);
    }
  };

  const activateApprovedRole = async () => {
    if (!authUser || !myVerification || myVerification.status !== 'approved') return;
    try {
      await updateDoc(doc(db, 'publicProfiles', authUser.uid), {
        role: myVerification.requestedRole,
        verified: true,
        accountStatus: 'approved',
        organization: myVerification.organization,
        ...(myVerification.secretCodeId ? { secretCodeId: myVerification.secretCodeId } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${authUser.uid}`);
    }
  };

  const assignCareTeamMember = async (
    role: 'doctor' | 'supervisor',
    targetUid: string
  ) => {
    if (!authUser || !myProfile) return;
    try {
      const field = role === 'doctor' ? 'assignedDoctorId' : 'assignedSupervisorId';
      const batch = writeBatch(db);
      batch.update(doc(db, 'publicProfiles', authUser.uid), {
        [field]: targetUid,
        updatedAt: serverTimestamp(),
      });
      const safetySnap = await getDoc(doc(db, 'userSafety', authUser.uid));
      if (safetySnap.exists()) {
        batch.update(doc(db, 'userSafety', authUser.uid), {
          [field]: targetUid,
          updatedAt: serverTimestamp(),
        });
      }
      if (role === 'doctor') {
        const planSnap = await getDoc(doc(db, 'recoveryPlans', authUser.uid));
        if (planSnap.exists()) {
          batch.update(doc(db, 'recoveryPlans', authUser.uid), {
            assignedDoctorId: targetUid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (role === 'supervisor') {
        batch.set(doc(db, 'policeRoster', authUser.uid), {
          uid: authUser.uid,
          displayName: myProfile.displayName,
          assignedSupervisorId: targetUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${authUser.uid}`);
    }
  };

  const submitPunchIn = async (mood: number, craving: number, transcript: string) => {
    if (!authUser || !myProfile) return;
    const now = new Date();
    const id = sanitizeId(`pi_${authUser.uid}_${Date.now()}`);
    try {
      const batch = writeBatch(db);
      const piRef = doc(db, 'punchIns', id);
      const payload: Record<string, unknown> = {
        userId: authUser.uid,
        userName: myProfile.displayName,
        mood: Math.max(1, Math.min(10, mood)),
        craving: Math.max(1, Math.min(10, craving)),
        transcript: (transcript.trim() || 'Checked in safe via daily safety verification.').slice(0, 1500),
        dateLabel: now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        createdAt: serverTimestamp(),
      };
      if (myProfile.assignedDoctorId) {
        payload.assignedDoctorId = myProfile.assignedDoctorId;
      }
      batch.set(piRef, payload);

      batch.update(doc(db, 'publicProfiles', authUser.uid), {
        complianceStatus: 'VERIFIED SAFE',
        sobrietyDays: (myProfile.sobrietyDays ?? 0) + 1,
        pendingWelfareMessage: '',
        updatedAt: serverTimestamp(),
      });

      const safetySnap = await getDoc(doc(db, 'userSafety', authUser.uid));
      if (safetySnap.exists()) {
        batch.update(doc(db, 'userSafety', authUser.uid), {
          lastActiveAt: serverTimestamp(),
          lastResponseAt: serverTimestamp(),
          policeDispatchStatus: 'NONE',
          policeDispatchReason: '',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      // Reset 48-hour escalation ladder & calm Solace Bot LED
      const currentReg = loadEscalationRegistry(true);
      if (currentReg[authUser.uid]) {
        const resetReg = {
          ...currentReg,
          [authUser.uid]: applySimulatedHoursToRecord(currentReg[authUser.uid], 0),
        };
        saveEscalationRegistry(resetReg);
        setEscalationRegistry(resetReg);
      }
      void solaceSerialBridge.sendCommand('STATE:CALM');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `punchIns/${id}`);
    }
  };

  const toggleQuest = async (questId: string) => {
    if (!authUser) return;
    const exists = completedQuestIds.includes(questId);
    const nextIds = exists
      ? completedQuestIds.filter((id) => id !== questId)
      : [...completedQuestIds, questId];
    const nextStreak = exists ? Math.max(0, questStreak - 1) : questStreak + 1;
    try {
      await setDoc(doc(db, 'userQuests', authUser.uid), {
        uid: authUser.uid,
        completedIds: nextIds.slice(0, 20),
        streakCount: nextStreak,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `userQuests/${authUser.uid}`);
    }
  };

  const createPost = async (topic: PostTopic, content: string) => {
    if (!authUser || !myProfile || !content.trim()) return;
    const postId = sanitizeId(`post_${authUser.uid}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'posts', postId), {
        authorId: authUser.uid,
        authorName: myProfile.displayName,
        authorHandle: myProfile.handle,
        topic,
        content: content.trim().slice(0, 2000),
        likesCount: 0,
        commentsCount: 0,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${postId}`);
    }
  };

  const togglePostLike = async (postId: string) => {
    if (!authUser || !myProfile) return;
    const liked = likedPostIds.includes(postId);
    const postRef = doc(db, 'posts', postId);
    const likeRef = doc(db, 'posts', postId, 'likes', authUser.uid);

    try {
      const batch = writeBatch(db);
      if (liked) {
        batch.delete(likeRef);
        batch.update(postRef, { likesCount: increment(-1) });
      } else {
        batch.set(likeRef, {
          userId: authUser.uid,
          displayName: myProfile.displayName,
          joinedAt: serverTimestamp(),
        });
        batch.update(postRef, { likesCount: increment(1) });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `posts/${postId}`);
    }
  };

  const addPostComment = async (postId: string, content: string) => {
    if (!authUser || !myProfile || !content.trim()) return;
    const commentId = sanitizeId(`c_${authUser.uid}_${Date.now()}`);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'posts', postId, 'comments', commentId), {
        authorId: authUser.uid,
        authorName: myProfile.displayName,
        authorHandle: myProfile.handle,
        content: content.trim().slice(0, 800),
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'posts', postId), {
        commentsCount: increment(1),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${postId}/comments/${commentId}`);
    }
  };

  const subscribePostComments = (
    postId: string,
    cb: (comments: PostComment[]) => void
  ) => {
    const q = query(
      collection(db, 'posts', postId, 'comments'),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(
      q,
      (snap) => {
        cb(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PostComment, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `posts/${postId}/comments`)
    );
  };

  const createGroup = async ({
    name,
    focus,
    description,
  }: {
    name: string;
    focus: string;
    description: string;
  }) => {
    if (!authUser || !myProfile) return '';
    const groupId = sanitizeId(`grp_${authUser.uid}_${Date.now()}`);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'groups', groupId), {
        name: name.trim().slice(0, 80),
        focus: focus.trim().slice(0, 60),
        description: description.trim().slice(0, 400),
        creatorId: authUser.uid,
        creatorName: myProfile.displayName,
        memberCount: 1,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'groups', groupId, 'members', authUser.uid), {
        userId: authUser.uid,
        displayName: myProfile.displayName,
        joinedAt: serverTimestamp(),
      });
      await batch.commit();
      return groupId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `groups/${groupId}`);
    }
  };

  const toggleGroupMembership = async (groupId: string) => {
    if (!authUser || !myProfile) return;
    const joined = joinedGroupIds.includes(groupId);
    const groupRef = doc(db, 'groups', groupId);
    const memberRef = doc(db, 'groups', groupId, 'members', authUser.uid);

    try {
      const batch = writeBatch(db);
      if (joined) {
        batch.delete(memberRef);
        batch.update(groupRef, { memberCount: increment(-1) });
      } else {
        batch.set(memberRef, {
          userId: authUser.uid,
          displayName: myProfile.displayName,
          joinedAt: serverTimestamp(),
        });
        batch.update(groupRef, { memberCount: increment(1) });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `groups/${groupId}`);
    }
  };

  const subscribeGroupMessages = (
    groupId: string,
    cb: (messages: GroupMessage[]) => void
  ) => {
    const q = query(
      collection(db, 'groups', groupId, 'messages'),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(
      q,
      (snap) => {
        cb(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<GroupMessage, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${groupId}/messages`)
    );
  };

  const sendGroupMessage = async (groupId: string, text: string) => {
    if (!authUser || !myProfile || !text.trim()) return;
    const msgId = sanitizeId(`gm_${authUser.uid}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'groups', groupId, 'messages', msgId), {
        senderId: authUser.uid,
        senderName: myProfile.displayName,
        senderHandle: myProfile.handle,
        text: text.trim().slice(0, 1200),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `groups/${groupId}/messages/${msgId}`);
    }
  };

  const openOrCreateDirectChat = async (peer: PublicProfile) => {
    if (!authUser || !myProfile) return '';
    const chatId = sanitizeId(makeDirectChatId(authUser.uid, peer.uid));
    const chatRef = doc(db, 'directChats', chatId);
    try {
      const existingSnap = await getDoc(chatRef);
      if (!existingSnap.exists()) {
        const aIsMe = authUser.uid < peer.uid;
        await setDoc(chatRef, {
          participantA: aIsMe ? authUser.uid : peer.uid,
          participantB: aIsMe ? peer.uid : authUser.uid,
          participantAName: aIsMe ? myProfile.displayName : peer.displayName,
          participantBName: aIsMe ? peer.displayName : myProfile.displayName,
          lastMessage: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return chatId;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `directChats/${chatId}`);
    }
  };

  const subscribeDirectMessages = (
    chatId: string,
    cb: (messages: DirectMessage[]) => void
  ) => {
    const q = query(
      collection(db, 'directChats', chatId, 'messages'),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(
      q,
      (snap) => {
        cb(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DirectMessage, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `directChats/${chatId}/messages`)
    );
  };

  const sendDirectMessage = async (chatId: string, text: string) => {
    if (!authUser || !myProfile || !text.trim()) return;
    const msgId = sanitizeId(`dm_${authUser.uid}_${Date.now()}`);
    const cleanText = text.trim().slice(0, 1500);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'directChats', chatId, 'messages', msgId), {
        senderId: authUser.uid,
        senderName: myProfile.displayName,
        text: cleanText,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'directChats', chatId), {
        lastMessage: cleanText.slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `directChats/${chatId}/messages/${msgId}`);
    }
  };

  const triggerToughMomentEscalation = async (reason?: string) => {
    if (!authUser || !myProfile) return;
    const alertId = sanitizeId(`tm_${authUser.uid}_${Date.now()}`);
    try {
      const batch = writeBatch(db);
      const alertData: Record<string, unknown> = {
        userId: authUser.uid,
        userName: myProfile.displayName,
        source: 'TOUGH_MOMENT',
        riskLevel: 'HIGH',
        category: 'Tough Moment Escalation',
        metadataSummary: (
          reason ||
          'Member activated Tough Moment Care Team Escalation and requested immediate support.'
        ).slice(0, 400),
        status: 'OPEN',
        createdAt: serverTimestamp(),
      };
      if (myProfile.assignedDoctorId) alertData.assignedDoctorId = myProfile.assignedDoctorId;
      batch.set(doc(db, 'riskAlerts', alertId), alertData);
      // Tough Moment notifies self & clinician only; Police/Welfare Supervisor remain zero-clinical-access.
      batch.update(doc(db, 'publicProfiles', authUser.uid), {
        complianceStatus: 'TOUGH MOMENT ALERT',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `riskAlerts/${alertId}`);
    }
  };

  const triggerDeviceGuardAlert = async ({
    riskLevel,
    category,
    metadataSummary,
  }: {
    riskLevel: RiskLevel;
    category: string;
    metadataSummary: string;
  }) => {
    if (!authUser || !myProfile) return;
    const alertId = sanitizeId(`dg_${authUser.uid}_${Date.now()}`);
    try {
      const batch = writeBatch(db);
      const alertData: Record<string, unknown> = {
        userId: authUser.uid,
        userName: myProfile.displayName,
        source: 'DEVICE_GUARD',
        riskLevel,
        category: category.slice(0, 100),
        metadataSummary: metadataSummary.slice(0, 400),
        status: 'OPEN',
        createdAt: serverTimestamp(),
      };
      if (myProfile.assignedDoctorId) alertData.assignedDoctorId = myProfile.assignedDoctorId;
      batch.set(doc(db, 'riskAlerts', alertId), alertData);
      // Device Guard flags are strictly hidden from Police/Welfare Supervisors.
      if (riskLevel !== 'LOW') {
        batch.update(doc(db, 'publicProfiles', authUser.uid), {
          complianceStatus: 'DEVICE GUARD FLAG',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `riskAlerts/${alertId}`);
    }
  };

  const resolveAlert = async (alertId: string) => {
    if (!authUser || !myProfile) return;
    try {
      await updateDoc(doc(db, 'riskAlerts', alertId), {
        status: 'RESOLVED',
        resolvedBy: myProfile.displayName,
        resolvedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `riskAlerts/${alertId}`);
    }
  };

  const sendWelfareCheck = async (targetMember: PublicProfile, note: string) => {
    if (!authUser || !myProfile) return;
    const checkId = sanitizeId(`wc_${authUser.uid}_${Date.now()}`);
    const cleanNote = (
      note.trim() || 'Welfare check requested. Please confirm you are safe.'
    ).slice(0, 400);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'welfareChecks', checkId), {
        targetUserId: targetMember.uid,
        targetUserName: targetMember.displayName,
        supervisorId: authUser.uid,
        supervisorName: myProfile.displayName,
        action: 'Welfare Check Dispatched',
        note: cleanNote,
        acknowledged: false,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'publicProfiles', targetMember.uid), {
        pendingWelfareMessage: cleanNote,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `welfareChecks/${checkId}`);
    }
  };

  const acknowledgeWelfareCheck = async () => {
    if (!authUser || !myProfile) return;
    try {
      const pendingChecks = await getDocs(
        query(
          collection(db, 'welfareChecks'),
          where('targetUserId', '==', authUser.uid)
        )
      );
      const activePoliceAlertsSnap = await getDocs(
        query(
          collection(db, 'policeEmergencyAlerts'),
          where('targetUserId', '==', authUser.uid)
        )
      );
      const batch = writeBatch(db);
      pendingChecks.forEach((snap) => {
        if (!snap.data().acknowledged) {
          batch.update(snap.ref, { acknowledged: true });
        }
      });
      activePoliceAlertsSnap.forEach((snap) => {
        if (snap.data().status === 'ACTIVE') {
          batch.update(snap.ref, {
            status: 'COMPLETED',
            updatedAt: serverTimestamp(),
            completedAt: serverTimestamp(),
          });
        }
      });
      batch.update(doc(db, 'publicProfiles', authUser.uid), {
        pendingWelfareMessage: '',
        complianceStatus: 'VERIFIED SAFE',
        updatedAt: serverTimestamp(),
      });
      const safetySnap = await getDoc(doc(db, 'userSafety', authUser.uid));
      if (safetySnap.exists()) {
        batch.update(doc(db, 'userSafety', authUser.uid), {
          lastActiveAt: serverTimestamp(),
          lastResponseAt: serverTimestamp(),
          policeDispatchStatus: 'NONE',
          policeDispatchReason: '',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      const currentReg = loadEscalationRegistry(true);
      if (currentReg[authUser.uid]) {
        const resetReg = {
          ...currentReg,
          [authUser.uid]: applySimulatedHoursToRecord(currentReg[authUser.uid], 0),
        };
        saveEscalationRegistry(resetReg);
        setEscalationRegistry(resetReg);
      }
      void solaceSerialBridge.sendCommand('STATE:CALM');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${authUser.uid}`);
    }
  };

  const refreshLiveLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('unavailable');
      setLocationError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void pushCoordinates(pos);
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocationStatus('denied');
          setLocationError('Location permission denied. Enable GPS access for Solace.');
        } else {
          setLocationStatus('unavailable');
          setLocationError('Unable to read GPS signal right now.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const saveSafetyProfile = async ({
    homeAddress,
    emergencyPhone,
    inactivityThresholdHours,
    liveLocationEnabled,
  }: {
    homeAddress: string;
    emergencyPhone?: string;
    inactivityThresholdHours: 24 | 48;
    liveLocationEnabled: boolean;
  }) => {
    if (!authUser || !myProfile) return;
    const safetyRef = doc(db, 'userSafety', authUser.uid);
    const cleanAddress = homeAddress.trim().slice(0, 300);
    const cleanPhone = (emergencyPhone ?? '').trim().slice(0, 32);

    try {
      const snap = await getDoc(safetyRef);
      if (!snap.exists()) {
        await setDoc(safetyRef, {
          uid: authUser.uid,
          userName: myProfile.displayName,
          ...(myProfile.assignedDoctorId ? { assignedDoctorId: myProfile.assignedDoctorId } : {}),
          ...(myProfile.assignedSupervisorId ? { assignedSupervisorId: myProfile.assignedSupervisorId } : {}),
          homeAddress: cleanAddress,
          ...(cleanPhone ? { emergencyPhone: cleanPhone } : {}),
          liveLocationEnabled,
          lastActiveAt: serverTimestamp(),
          lastResponseAt: serverTimestamp(),
          inactivityThresholdHours,
          policeDispatchStatus: 'NONE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(safetyRef, {
          homeAddress: cleanAddress,
          emergencyPhone: cleanPhone,
          inactivityThresholdHours,
          liveLocationEnabled,
          lastActiveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `userSafety/${authUser.uid}`);
    }
  };

  const confirmPresenceSafe = async () => {
    await acknowledgeWelfareCheck();
  };

  const dispatchPoliceWelfareCheck = async (
    targetSafety: UserSafetyRecord,
    _reason?: string
  ) => {
    if (!authUser || !myProfile) return;
    const peaId = sanitizeId(`pea_pd_${targetSafety.uid}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'policeEmergencyAlerts', peaId), {
        targetUserId: targetSafety.uid,
        targetUserName: targetSafety.userName,
        assignedSupervisorId: authUser.uid,
        alertLabel: 'Emergency Checking Alert',
        status: 'ACTIVE',
        triggeredBy: 'POLICE_DISPATCH',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `policeEmergencyAlerts/${peaId}`);
    }
  };

  const triggerPoliceEmergencyCheck = async (
    targetUserId: string,
    targetUserName: string
  ) => {
    if (!authUser || !myProfile) return;
    const peaId = sanitizeId(`pea_pd_${targetUserId}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'policeEmergencyAlerts', peaId), {
        targetUserId,
        targetUserName: targetUserName.trim().slice(0, 80) || 'Assigned Person',
        assignedSupervisorId: authUser.uid,
        alertLabel: 'Emergency Checking Alert',
        status: 'ACTIVE',
        triggeredBy: 'POLICE_DISPATCH',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `policeEmergencyAlerts/${peaId}`);
    }
  };

  const completePoliceEmergencyCheck = async (alertId: string) => {
    if (!authUser || !myProfile) return;
    try {
      await updateDoc(doc(db, 'policeEmergencyAlerts', alertId), {
        status: 'COMPLETED',
        updatedAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `policeEmergencyAlerts/${alertId}`);
    }
  };

  const saveRecoveryPlan = async ({
    substanceFocus,
    personalGoal,
    triggers,
    preferredPoliceNumber,
    dailySchedule,
    cravingProtocol,
    weeklyMilestones,
    affirmation,
  }: {
    substanceFocus: string;
    personalGoal: string;
    triggers: string;
    preferredPoliceNumber?: string;
    dailySchedule: RecoveryScheduleItem[];
    cravingProtocol: string[];
    weeklyMilestones: RecoveryMilestone[];
    affirmation: string;
  }) => {
    if (!authUser || !myProfile) return;
    const planRef = doc(db, 'recoveryPlans', authUser.uid);
    const cleanPhone = (preferredPoliceNumber ?? '').trim().slice(0, 32);

    try {
      const existingSnap = await getDoc(planRef);
      const baseFields = {
        ...(myProfile.assignedDoctorId ? { assignedDoctorId: myProfile.assignedDoctorId } : {}),
        substanceFocus: substanceFocus.trim().slice(0, 120),
        personalGoal: personalGoal.trim().slice(0, 400),
        triggers: triggers.trim().slice(0, 500),
        preferredPoliceNumber: cleanPhone,
        dailySchedule: dailySchedule.slice(0, 8),
        cravingProtocol: cravingProtocol.slice(0, 6),
        weeklyMilestones: weeklyMilestones.slice(0, 10),
        affirmation: affirmation.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      };

      if (existingSnap.exists()) {
        await updateDoc(planRef, baseFields);
      } else {
        await setDoc(planRef, {
          uid: authUser.uid,
          ...baseFields,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `recoveryPlans/${authUser.uid}`);
    }
  };

  const toggleRecoveryMilestone = async (milestoneId: string) => {
    if (!authUser || !myRecoveryPlan) return;
    const updatedMilestones = myRecoveryPlan.weeklyMilestones.map((m) =>
      m.id === milestoneId ? { ...m, completed: !m.completed } : m
    );
    try {
      await updateDoc(doc(db, 'recoveryPlans', authUser.uid), {
        weeklyMilestones: updatedMilestones,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `recoveryPlans/${authUser.uid}`);
    }
  };

  const submitAnonymousPoliceReport = async ({
    routedOfficerId,
    targetPoliceNumber,
    sourceLocation,
    sourceChannel,
    detailsSummary,
  }: {
    routedOfficerId: string;
    targetPoliceNumber: string;
    sourceLocation: string;
    sourceChannel: string;
    detailsSummary: string;
  }): Promise<string> => {
    if (!authUser) return '';
    // Strictly zero reporter PII — random non-identifiable report ID
    const randSuffix = Math.random().toString(36).slice(2, 9);
    const reportId = sanitizeId(`tip_${Date.now()}_${randSuffix}`);
    try {
      await setDoc(doc(db, 'anonymousPoliceReports', reportId), {
        routedOfficerId: routedOfficerId.trim().slice(0, 128),
        targetPoliceNumber: targetPoliceNumber.trim().slice(0, 32),
        sourceLocation: sourceLocation.trim().slice(0, 300),
        sourceChannel: sourceChannel.trim().slice(0, 200),
        detailsSummary: detailsSummary.trim().slice(0, 1000),
        status: 'SUBMITTED',
        createdAt: serverTimestamp(),
      });
      return reportId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `anonymousPoliceReports/${reportId}`);
    }
  };

  const markPoliceReportReviewed = async (reportId: string) => {
    if (!authUser) return;
    try {
      await updateDoc(doc(db, 'anonymousPoliceReports', reportId), {
        status: 'REVIEWED',
        reviewedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `anonymousPoliceReports/${reportId}`);
    }
  };

  const addSessionNote = async ({
    patientId,
    patientName,
    callType,
    durationSeconds,
    note,
  }: {
    patientId: string;
    patientName: string;
    callType: 'voice' | 'video';
    durationSeconds: number;
    note: string;
  }) => {
    if (!authUser || !myProfile || !note.trim()) return;
    const noteId = sanitizeId(`sn_${authUser.uid}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'sessionNotes', noteId), {
        patientId,
        patientName: patientName.slice(0, 80),
        authorId: authUser.uid,
        authorName: myProfile.displayName,
        callType,
        durationSeconds: Math.max(0, Math.min(86400, durationSeconds)),
        note: note.trim().slice(0, 1200),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `sessionNotes/${noteId}`);
    }
  };

  const appendCoachTurn = (turn: Omit<CoachTurn, 'id' | 'timestamp'>) => {
    setCoachHistory((prev) => [
      ...prev,
      {
        ...turn,
        id: `coach-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const clearCoachHistory = () => {
    setCoachHistory([WELCOME_COACH_TURN]);
  };

  const updateConsentSettings: SolaceContextValue['updateConsentSettings'] = async (patch) => {
    if (!authUser || !myProfile) return;
    const assignedDoc = myProfile.assignedDoctorId || '';
    const nextGuardianEmail = (
      patch.guardianEmail ??
      myConsent?.guardianEmail ??
      mySafety?.guardianEmail ??
      ''
    )
      .trim()
      .toLowerCase()
      .slice(0, 160);
    const nextShareDocLoc =
      patch.shareLiveLocationWithDoctor ??
      myConsent?.shareLiveLocationWithDoctor ??
      mySafety?.memberShareLocationWithDoctor ??
      false;
    const nextSharePolLoc =
      patch.shareLiveLocationWithPolice ??
      myConsent?.shareLiveLocationWithPolice ??
      mySafety?.memberShareLocationWithPolice ??
      false;
    const guardianCrisisDoc = Boolean(
      myConsent?.guardianCrisisShareToDoctor ?? mySafety?.guardianCrisisShareToDoctor
    );
    const guardianCrisisPol = Boolean(
      myConsent?.guardianCrisisShareToPolice ?? mySafety?.guardianCrisisShareToPolice
    );

    const nextState: Omit<ConsentSettings, 'createdAt' | 'updatedAt'> = {
      uid: authUser.uid,
      sharedDoctorId: assignedDoc,
      shareTelemetryWithDoctor: patch.shareTelemetryWithDoctor ?? myConsent?.shareTelemetryWithDoctor ?? false,
      shareSleepWithDoctor: patch.shareSleepWithDoctor ?? myConsent?.shareSleepWithDoctor ?? false,
      shareWithdrawalWithDoctor: patch.shareWithdrawalWithDoctor ?? myConsent?.shareWithdrawalWithDoctor ?? false,
      shareTriggersWithDoctor: patch.shareTriggersWithDoctor ?? myConsent?.shareTriggersWithDoctor ?? false,
      shareMatWithDoctor: patch.shareMatWithDoctor ?? myConsent?.shareMatWithDoctor ?? false,
      liveLocationOptIn: patch.liveLocationOptIn ?? myConsent?.liveLocationOptIn ?? true,
      shareLiveLocationWithDoctor: nextShareDocLoc,
      shareLiveLocationWithPolice: nextSharePolLoc,
      guardianCrisisShareToDoctor: guardianCrisisDoc,
      guardianCrisisShareToPolice: guardianCrisisPol,
      ...(myConsent?.guardianCrisisNote ? { guardianCrisisNote: myConsent.guardianCrisisNote } : {}),
      ...(myConsent?.guardianCrisisUpdatedAt ? { guardianCrisisUpdatedAt: myConsent.guardianCrisisUpdatedAt } : {}),
      guardianName: (patch.guardianName ?? myConsent?.guardianName ?? '').slice(0, 80),
      guardianEmail: nextGuardianEmail,
      guardianShareMilestones: patch.guardianShareMilestones ?? myConsent?.guardianShareMilestones ?? true,
      guardianShareMoodSummary: patch.guardianShareMoodSummary ?? myConsent?.guardianShareMoodSummary ?? false,
      guardianShareHealthSummary: patch.guardianShareHealthSummary ?? myConsent?.guardianShareHealthSummary ?? false,
      supportContactName: (patch.supportContactName ?? myConsent?.supportContactName ?? '').slice(0, 80),
      supportContactPhone: (patch.supportContactPhone ?? myConsent?.supportContactPhone ?? '').slice(0, 32),
    };

    try {
      const batch = writeBatch(db);
      const consentRef = doc(db, 'consentSettings', authUser.uid);
      const existingSnap = await getDoc(consentRef);
      if (existingSnap.exists()) {
        batch.update(consentRef, { ...nextState, updatedAt: serverTimestamp() });
      } else {
        batch.set(consentRef, {
          ...nextState,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const safetySnap = await getDoc(doc(db, 'userSafety', authUser.uid));
      if (safetySnap.exists()) {
        batch.update(doc(db, 'userSafety', authUser.uid), {
          liveLocationEnabled: true,
          guardianEmail: nextGuardianEmail,
          memberShareLocationWithDoctor: nextShareDocLoc,
          memberShareLocationWithPolice: nextSharePolLoc,
          doctorLocationAccess: Boolean(nextShareDocLoc || guardianCrisisDoc),
          policeLocationAccess: Boolean(nextSharePolLoc || guardianCrisisPol),
          updatedAt: serverTimestamp(),
        });
      }

      // Immediately propagate revoked or granted sharedDoctorId onto stored records
      for (const item of biometricLogs) {
        const desired = nextState.shareTelemetryWithDoctor ? assignedDoc : '';
        if (item.sharedDoctorId !== desired) {
          batch.update(doc(db, 'biometricLogs', item.id), { sharedDoctorId: desired });
        }
      }
      for (const item of withdrawalLogs) {
        const desired = nextState.shareWithdrawalWithDoctor ? assignedDoc : '';
        if (item.sharedDoctorId !== desired) {
          batch.update(doc(db, 'withdrawalLogs', item.id), { sharedDoctorId: desired });
        }
      }
      for (const item of triggerJournals) {
        const desired = nextState.shareTriggersWithDoctor ? assignedDoc : '';
        if (item.sharedDoctorId !== desired) {
          batch.update(doc(db, 'triggerJournals', item.id), { sharedDoctorId: desired });
        }
      }
      for (const item of matMedications) {
        const desired = nextState.shareMatWithDoctor ? assignedDoc : '';
        if (item.sharedDoctorId !== desired) {
          batch.update(doc(db, 'matMedications', item.id), {
            sharedDoctorId: desired,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `consentSettings/${authUser.uid}`);
    }
  };

  const updateGuardianCrisisLocationShare: SolaceContextValue['updateGuardianCrisisLocationShare'] =
    async (targetUid, patch) => {
      const nowIso = new Date().toISOString();
      const cleanNote =
        patch.crisisNote !== undefined ? patch.crisisNote.trim().slice(0, 200) : undefined;

      if (guestRole !== null) {
        setGuestState((prev) => {
          const curSafety = prev.safetyRecords.find((s) => s.uid === targetUid);
          const curConsent = prev.consentSettings[targetUid];
          const nextCrisisDoc =
            patch.shareWithDoctor ?? curSafety?.guardianCrisisShareToDoctor ?? false;
          const nextCrisisPol =
            patch.shareWithPolice ?? curSafety?.guardianCrisisShareToPolice ?? false;
          const memberDoc = Boolean(
            curSafety?.memberShareLocationWithDoctor ?? curConsent?.shareLiveLocationWithDoctor
          );
          const memberPol = Boolean(
            curSafety?.memberShareLocationWithPolice ?? curConsent?.shareLiveLocationWithPolice
          );
          const nextNote = cleanNote ?? curSafety?.guardianCrisisNote ?? '';

          return {
            ...prev,
            safetyRecords: prev.safetyRecords.map((s) =>
              s.uid === targetUid
                ? {
                    ...s,
                    guardianCrisisShareToDoctor: nextCrisisDoc,
                    guardianCrisisShareToPolice: nextCrisisPol,
                    doctorLocationAccess: Boolean(memberDoc || nextCrisisDoc),
                    policeLocationAccess: Boolean(memberPol || nextCrisisPol),
                    guardianCrisisNote: nextNote,
                    guardianCrisisUpdatedAt: nowIso,
                    updatedAt: nowIso,
                  }
                : s
            ),
            consentSettings: curConsent
              ? {
                  ...prev.consentSettings,
                  [targetUid]: {
                    ...curConsent,
                    guardianCrisisShareToDoctor: nextCrisisDoc,
                    guardianCrisisShareToPolice: nextCrisisPol,
                    guardianCrisisNote: nextNote,
                    guardianCrisisUpdatedAt: nowIso,
                    updatedAt: nowIso,
                  },
                }
              : prev.consentSettings,
          };
        });
        return;
      }

      if (!authUser) return;
      try {
        const safetyRef = doc(db, 'userSafety', targetUid);
        const safetySnap = await getDoc(safetyRef);
        if (!safetySnap.exists()) return;
        const curSafety = safetySnap.data() as UserSafetyRecord;
        const nextCrisisDoc =
          patch.shareWithDoctor ?? Boolean(curSafety.guardianCrisisShareToDoctor);
        const nextCrisisPol =
          patch.shareWithPolice ?? Boolean(curSafety.guardianCrisisShareToPolice);
        const memberDoc = Boolean(curSafety.memberShareLocationWithDoctor);
        const memberPol = Boolean(curSafety.memberShareLocationWithPolice);
        const nextNote = cleanNote ?? curSafety.guardianCrisisNote ?? '';

        const batch = writeBatch(db);
        batch.update(safetyRef, {
          guardianCrisisShareToDoctor: nextCrisisDoc,
          guardianCrisisShareToPolice: nextCrisisPol,
          doctorLocationAccess: Boolean(memberDoc || nextCrisisDoc),
          policeLocationAccess: Boolean(memberPol || nextCrisisPol),
          guardianCrisisNote: nextNote,
          guardianCrisisUpdatedAt: nowIso,
          updatedAt: serverTimestamp(),
        });

        const consentRef = doc(db, 'consentSettings', targetUid);
        const consentSnap = await getDoc(consentRef);
        if (consentSnap.exists()) {
          batch.update(consentRef, {
            guardianCrisisShareToDoctor: nextCrisisDoc,
            guardianCrisisShareToPolice: nextCrisisPol,
            guardianCrisisNote: nextNote,
            guardianCrisisUpdatedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `userSafety/${targetUid}`);
      }
    };

  const logBiometricSnapshot: SolaceContextValue['logBiometricSnapshot'] = async (
    metrics,
    evaluation
  ) => {
    if (!authUser || !myProfile) return;
    const id = sanitizeId(`bio_${authUser.uid}_${Date.now()}`);
    const shareDoc =
      myConsent?.shareTelemetryWithDoctor && myProfile.assignedDoctorId
        ? myProfile.assignedDoctorId
        : '';
    const dateLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const sleepFrag = Math.round(metrics.sleepFragmentation ?? (metrics.sleepHours < 5 ? 36 : 14));
    const hrRisePct = Math.round(((metrics.hr - metrics.baselineHr) / Math.max(40, metrics.baselineHr)) * 100);
    const hrvDropPct = Math.round(((metrics.baselineHrv - metrics.hrv) / Math.max(10, metrics.baselineHrv)) * 100);
    const spo2Shift = Math.round((metrics.spo2 - (metrics.baselineSpo2 ?? 98)) * 10) / 10;
    const respShift = Math.round((metrics.respRate - (metrics.baselineRespRate ?? 15)) * 10) / 10;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'biometricLogs', id), {
        userId: authUser.uid,
        userName: myProfile.displayName,
        sharedDoctorId: shareDoc,
        hr: Number(metrics.hr),
        baselineHr: Number(metrics.baselineHr),
        hrv: Number(metrics.hrv),
        baselineHrv: Number(metrics.baselineHrv),
        eda: Number(metrics.eda),
        spo2: Number(metrics.spo2),
        respRate: Number(metrics.respRate),
        sleepHours: Number(metrics.sleepHours),
        remSleepPct: Number(metrics.remSleepPct),
        baselineRemPct: Number(metrics.baselineRemPct),
        skinTempDev: Number(metrics.skinTempDev),
        stepsPerMin: Number(metrics.stepsPerMin),
        imuTremor: Number(metrics.imuTremor),
        sleepFragmentation: sleepFrag,
        overnightHrRisePct: hrRisePct,
        overnightHrvDropPct: hrvDropPct,
        overnightSpo2Shift: spo2Shift,
        overnightRespShift: respShift,
        ...(myProfile.pairedWearable?.deviceName ? { deviceName: myProfile.pairedWearable.deviceName } : {}),
        alertTier: evaluation.alertTier,
        confounderFlag: evaluation.confounderFlag,
        flaggedMetrics: evaluation.flaggedMetrics.slice(0, 10),
        assessmentSummary: evaluation.assessmentSummary.slice(0, 500),
        dateLabel,
        createdAt: serverTimestamp(),
      });

      // Tier 2 shares clinical summary ONLY if consent granted; Tier 1 never alerts guardians/doctors
      if (
        evaluation.alertTier === 'TIER_2_RELAPSE_RISK' &&
        myConsent?.shareTelemetryWithDoctor &&
        myProfile.assignedDoctorId
      ) {
        const alertId = sanitizeId(`ra_bio_${authUser.uid}_${Date.now()}`);
        batch.set(doc(db, 'riskAlerts', alertId), {
          userId: authUser.uid,
          userName: myProfile.displayName,
          assignedDoctorId: myProfile.assignedDoctorId,
          source: 'DEVICE_GUARD',
          riskLevel: 'MODERATE',
          category: 'Physiological Distress / Potential Relapse Indicators',
          metadataSummary: evaluation.assessmentSummary.slice(0, 390),
          status: 'OPEN',
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `biometricLogs/${id}`);
    }
  };

  const triggerOverdoseEmergencyAlert: SolaceContextValue['triggerOverdoseEmergencyAlert'] = async (
    summary
  ) => {
    if (!authUser || !myProfile) return;
    const alertId = sanitizeId(`od_${authUser.uid}_${Date.now()}`);
    const gpsNote =
      mySafety?.latitude !== undefined && mySafety?.longitude !== undefined
        ? ` · GPS ${mySafety.latitude.toFixed(4)}, ${mySafety.longitude.toFixed(4)}`
        : '';
    try {
      const batch = writeBatch(db);
      const alertData: Record<string, unknown> = {
        userId: authUser.uid,
        userName: myProfile.displayName,
        source: 'OVERDOSE_VITALS',
        riskLevel: 'HIGH',
        category: 'TIER 3 Overdose-Pattern Medical Emergency',
        metadataSummary: `${summary}${gpsNote}`.slice(0, 400),
        status: 'OPEN',
        createdAt: serverTimestamp(),
      };
      if (myProfile.assignedDoctorId) alertData.assignedDoctorId = myProfile.assignedDoctorId;
      batch.set(doc(db, 'riskAlerts', alertId), alertData);
      // Medical emergencies escalate to EMS, Trusted Ally, and Clinician — zero medical/biometric flags sent to Police portal.
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `riskAlerts/${alertId}`);
    }
  };

  const logWithdrawalSymptom: SolaceContextValue['logWithdrawalSymptom'] = async (params) => {
    if (!authUser || !myProfile) return;
    const id = sanitizeId(`wd_${authUser.uid}_${Date.now()}`);
    const shareDoc =
      myConsent?.shareWithdrawalWithDoctor && myProfile.assignedDoctorId
        ? myProfile.assignedDoctorId
        : '';
    try {
      await setDoc(doc(db, 'withdrawalLogs', id), {
        userId: authUser.uid,
        sharedDoctorId: shareDoc,
        tremorScore: Math.max(0, Math.min(10, Number(params.tremorScore))),
        hrBpm: Math.max(30, Math.min(240, Number(params.hrBpm))),
        tempCelsius: Math.max(33, Math.min(43, Number(params.tempCelsius))),
        nauseaLevel: Math.max(0, Math.min(10, Number(params.nauseaLevel))),
        hoursSinceLastUse: Math.max(0, Math.min(10000, Number(params.hoursSinceLastUse))),
        notes: (params.notes ?? '').trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `withdrawalLogs/${id}`);
    }
  };

  const addHighRiskZone: SolaceContextValue['addHighRiskZone'] = async (params) => {
    if (!authUser) return;
    const id = sanitizeId(`zone_${authUser.uid}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'highRiskZones', id), {
        userId: authUser.uid,
        label: params.label.trim().slice(0, 80),
        note: (params.note ?? '').trim().slice(0, 240),
        latitude: Number(params.latitude.toFixed(6)),
        longitude: Number(params.longitude.toFixed(6)),
        radiusMeters: Math.max(30, Math.min(5000, Math.round(params.radiusMeters))),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `highRiskZones/${id}`);
    }
  };

  const deleteHighRiskZone: SolaceContextValue['deleteHighRiskZone'] = async (zoneId) => {
    if (!authUser) return;
    try {
      await deleteDoc(doc(db, 'highRiskZones', zoneId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `highRiskZones/${zoneId}`);
    }
  };

  const logTriggerEntry: SolaceContextValue['logTriggerEntry'] = async (params) => {
    if (!authUser || !myProfile) return;
    const id = sanitizeId(`trig_${authUser.uid}_${Date.now()}`);
    const shareDoc =
      myConsent?.shareTriggersWithDoctor && myProfile.assignedDoctorId
        ? myProfile.assignedDoctorId
        : '';
    try {
      await setDoc(doc(db, 'triggerJournals', id), {
        userId: authUser.uid,
        sharedDoctorId: shareDoc,
        place: params.place.trim().slice(0, 100),
        mood: params.mood.trim().slice(0, 80),
        people: params.people.trim().slice(0, 100),
        cravingLevel: Math.max(1, Math.min(10, Math.round(params.cravingLevel))),
        outcome: params.outcome,
        notes: (params.notes ?? '').trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `triggerJournals/${id}`);
    }
  };

  const addMatMedication: SolaceContextValue['addMatMedication'] = async (params) => {
    if (!authUser || !myProfile) return;
    const id = sanitizeId(`mat_${authUser.uid}_${Date.now()}`);
    const shareDoc =
      myConsent?.shareMatWithDoctor && myProfile.assignedDoctorId
        ? myProfile.assignedDoctorId
        : '';
    try {
      await setDoc(doc(db, 'matMedications', id), {
        userId: authUser.uid,
        sharedDoctorId: shareDoc,
        medicationName: params.medicationName.trim().slice(0, 100),
        dosage: params.dosage.trim().slice(0, 60),
        scheduleTime: params.scheduleTime.trim().slice(0, 40),
        nextAppointmentLabel: (params.nextAppointmentLabel ?? '').trim().slice(0, 120),
        lastTakenAtIso: new Date().toISOString(),
        missedCount: 0,
        status: 'DUE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `matMedications/${id}`);
    }
  };

  const updateMatMedicationStatus: SolaceContextValue['updateMatMedicationStatus'] = async (
    medId,
    status
  ) => {
    if (!authUser) return;
    const existing = matMedications.find((m) => m.id === medId);
    if (!existing) return;
    try {
      await updateDoc(doc(db, 'matMedications', medId), {
        status,
        missedCount: status === 'MISSED' ? existing.missedCount + 1 : existing.missedCount,
        lastTakenAtIso: status === 'ON_TRACK' ? new Date().toISOString() : existing.lastTakenAtIso || '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `matMedications/${medId}`);
    }
  };

  const deleteMatMedication: SolaceContextValue['deleteMatMedication'] = async (medId) => {
    if (!authUser) return;
    try {
      await deleteDoc(doc(db, 'matMedications', medId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `matMedications/${medId}`);
    }
  };

  const performGentleRestart: SolaceContextValue['performGentleRestart'] = async (
    reflectionNote
  ) => {
    if (!authUser || !myProfile) return;
    try {
      const batch = writeBatch(db);
      // Non-punitive: gently restarts Day counter without shame or dispatching alerts
      batch.update(doc(db, 'publicProfiles', authUser.uid), {
        sobrietyDays: 0,
        complianceStatus: 'DUE SOON',
        updatedAt: serverTimestamp(),
      });
      if (reflectionNote && reflectionNote.trim()) {
        const piId = sanitizeId(`pi_${authUser.uid}_${Date.now()}`);
        const payload: Record<string, unknown> = {
          userId: authUser.uid,
          userName: myProfile.displayName,
          mood: 5,
          craving: 6,
          transcript: `[Gentle Restart Reflection] ${reflectionNote.trim()}`.slice(0, 1500),
          dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          createdAt: serverTimestamp(),
        };
        if (myConsent?.shareTelemetryWithDoctor && myProfile.assignedDoctorId) {
          payload.assignedDoctorId = myProfile.assignedDoctorId;
        }
        batch.set(doc(db, 'punchIns', piId), payload);
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${authUser.uid}`);
    }
  };

  const shareCheckInLocationOnce: SolaceContextValue['shareCheckInLocationOnce'] = async () => {
    if (!authUser || !myProfile || !navigator.geolocation) return null;
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          await pushCoordinates(pos);
          resolve({ latitude: lat, longitude: lng });
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  };

  const activeGuestIdentity = guestRole ? GUEST_IDENTITY[guestRole] : null;
  const exposedAuthUser = useMemo<User | null>(() => {
    if (!activeGuestIdentity) return authUser;
    return {
      uid: activeGuestIdentity.uid,
      email: activeGuestIdentity.email,
      displayName: activeGuestIdentity.displayName,
      emailVerified: true,
    } as User;
  }, [activeGuestIdentity, authUser]);

  const exposedAuthReady = guestRole !== null ? true : authReady;
  const exposedIsAdminUser = guestRole !== null ? guestRole === 'admin' : isAdminUser;
  const exposedProfileLoading = guestRole !== null ? false : profileLoading;

  const exposedMyProfile = useMemo<PublicProfile | null>(() => {
    if (!guestRole) return myProfile;
    if (guestRole === 'admin') return null;
    const uid = GUEST_IDENTITY[guestRole].uid;
    return guestState.profiles.find((p) => p.uid === uid) ?? null;
  }, [guestRole, myProfile, guestState.profiles]);

  const exposedMyVerification = useMemo<VerificationRequest | null>(() => {
    if (!guestRole) return myVerification;
    const uid = GUEST_IDENTITY[guestRole].uid;
    return guestState.verificationRequests.find((v) => v.uid === uid) ?? null;
  }, [guestRole, myVerification, guestState.verificationRequests]);

  const exposedMyIntake = useMemo<MemberIntake | null>(() => {
    if (!guestRole) return myIntake;
    const uid = GUEST_IDENTITY[guestRole].uid;
    return guestState.memberIntakes.find((i) => i.uid === uid) ?? null;
  }, [guestRole, myIntake, guestState.memberIntakes]);

  const exposedAllMemberIntakes =
    guestRole === 'admin' ? guestState.memberIntakes : allMemberIntakes;
  const exposedAllProfiles = useMemo(() => {
    if (!guestRole) return allProfiles;
    if (guestRole === 'supervisor') {
      return exposedMyProfile ? [exposedMyProfile] : [];
    }
    return guestState.profiles;
  }, [guestRole, allProfiles, guestState.profiles, exposedMyProfile]);
  const exposedPosts = useMemo(() => {
    if (!guestRole) return posts;
    if (guestRole === 'supervisor') return [];
    return guestState.posts;
  }, [guestRole, posts, guestState.posts]);
  const exposedGroups = useMemo(() => {
    if (!guestRole) return groups;
    if (guestRole === 'supervisor') return [];
    return guestState.groups;
  }, [guestRole, groups, guestState.groups]);
  const exposedAllVerificationRequests =
    guestRole === 'admin' ? guestState.verificationRequests : allVerificationRequests;
  const exposedInstitutionalCodes =
    guestRole === 'admin' ? guestState.institutionalCodes : institutionalCodes;
  const exposedAdminUserEmails =
    guestRole === 'admin' ? guestState.userEmails : adminUserEmails;
  const exposedAdminAllPunchIns =
    guestRole === 'admin' ? guestState.punchIns : adminAllPunchIns;
  const exposedAdminAllRiskAlerts =
    guestRole === 'admin' ? guestState.riskAlerts : adminAllRiskAlerts;
  const exposedAdminAllWelfareChecks =
    guestRole === 'admin' ? guestState.welfareChecks : adminAllWelfareChecks;
  const exposedAdminAllSessionNotes =
    guestRole === 'admin' ? guestState.sessionNotes : adminAllSessionNotes;
  const exposedAdminAllSafetyRecords =
    guestRole === 'admin' ? guestState.safetyRecords : adminAllSafetyRecords;

  const exposedLikedPostIds = useMemo(() => {
    if (!activeGuestIdentity) return likedPostIds;
    if (guestRole === 'supervisor') return [];
    return guestState.likedPostIdsByUser[activeGuestIdentity.uid] ?? [];
  }, [activeGuestIdentity, guestRole, likedPostIds, guestState.likedPostIdsByUser]);

  const exposedJoinedGroupIds = useMemo(() => {
    if (!activeGuestIdentity) return joinedGroupIds;
    if (guestRole === 'supervisor') return [];
    return guestState.joinedGroupIdsByUser[activeGuestIdentity.uid] ?? [];
  }, [activeGuestIdentity, guestRole, joinedGroupIds, guestState.joinedGroupIdsByUser]);

  const exposedCompletedQuestIds = useMemo(() => {
    if (!activeGuestIdentity) return completedQuestIds;
    return guestState.completedQuestIdsByUser[activeGuestIdentity.uid] ?? [];
  }, [activeGuestIdentity, completedQuestIds, guestState.completedQuestIdsByUser]);

  const exposedQuestStreak = useMemo(() => {
    if (!activeGuestIdentity) return questStreak;
    return guestState.questStreakByUser[activeGuestIdentity.uid] ?? 0;
  }, [activeGuestIdentity, questStreak, guestState.questStreakByUser]);

  const exposedDirectChats = useMemo(() => {
    if (!activeGuestIdentity) return directChats;
    if (guestRole === 'supervisor') return [];
    return guestState.directChats.filter(
      (c) =>
        c.participantA === activeGuestIdentity.uid ||
        c.participantB === activeGuestIdentity.uid
    );
  }, [activeGuestIdentity, guestRole, directChats, guestState.directChats]);

  const exposedPunchIns = useMemo(() => {
    if (!activeGuestIdentity) return punchIns;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.punchIns.filter(
        (p) => p.assignedDoctorId === activeGuestIdentity.uid
      );
    }
    if (guestRole === 'guardian') {
      const c = guestState.consentSettings['guest-member-1'];
      return c?.guardianShareMoodSummary
        ? guestState.punchIns.filter((p) => p.userId === 'guest-member-1')
        : [];
    }
    return guestState.punchIns.filter((p) => p.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, punchIns, guestState.punchIns, guestState.consentSettings]);

  const exposedRiskAlerts = useMemo(() => {
    if (!activeGuestIdentity) return riskAlerts;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.riskAlerts.filter(
        (a) => a.assignedDoctorId === activeGuestIdentity.uid
      );
    }
    if (guestRole === 'guardian') {
      const c = guestState.consentSettings['guest-member-1'];
      return guestState.riskAlerts.filter(
        (a) =>
          a.userId === 'guest-member-1' &&
          (a.source === 'OVERDOSE_VITALS' || Boolean(c?.guardianShareHealthSummary))
      );
    }
    return guestState.riskAlerts.filter((a) => a.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, riskAlerts, guestState.riskAlerts, guestState.consentSettings]);

  const exposedWelfareChecks = useMemo(() => {
    if (!activeGuestIdentity) return welfareChecks;
    if (guestRole === 'supervisor') return [];
    return guestState.welfareChecks.filter(
      (w) => w.targetUserId === activeGuestIdentity.uid
    );
  }, [activeGuestIdentity, guestRole, welfareChecks, guestState.welfareChecks]);

  const exposedSessionNotes = useMemo(() => {
    if (!activeGuestIdentity) return sessionNotes;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.sessionNotes.filter(
        (n) => n.authorId === activeGuestIdentity.uid
      );
    }
    return guestState.sessionNotes.filter(
      (n) => n.patientId === activeGuestIdentity.uid
    );
  }, [activeGuestIdentity, guestRole, sessionNotes, guestState.sessionNotes]);

  const exposedMySafety = useMemo(() => {
    if (!activeGuestIdentity || guestRole !== 'member') return mySafety;
    return guestState.safetyRecords.find((s) => s.uid === activeGuestIdentity.uid) ?? null;
  }, [activeGuestIdentity, guestRole, mySafety, guestState.safetyRecords]);

  const exposedFamilySafetyRecords = useMemo(() => {
    if (!activeGuestIdentity) return familySafetyRecords;
    if (guestRole === 'guardian') {
      return guestState.safetyRecords.filter((s) => s.uid === 'guest-member-1');
    }
    if (guestRole === 'member') {
      return guestState.safetyRecords.filter((s) => s.uid === activeGuestIdentity.uid);
    }
    return [];
  }, [activeGuestIdentity, guestRole, familySafetyRecords, guestState.safetyRecords]);

  const exposedSupervisedSafetyRecords = useMemo(() => {
    if (!activeGuestIdentity) return supervisedSafetyRecords;
    if (guestRole === 'doctor') {
      return guestState.safetyRecords.filter(
        (s) =>
          s.assignedDoctorId === activeGuestIdentity.uid &&
          (Boolean(s.memberShareLocationWithDoctor) || Boolean(s.guardianCrisisShareToDoctor))
      );
    }
    return [];
  }, [activeGuestIdentity, guestRole, supervisedSafetyRecords, guestState.safetyRecords]);

  const exposedPoliceSharedLocations = useMemo<PoliceSharedLocation[]>(() => {
    if (!activeGuestIdentity) return policeSharedLocations;
    if (guestRole === 'supervisor') {
      return guestState.safetyRecords
        .filter(
          (s) =>
            s.assignedSupervisorId === activeGuestIdentity.uid &&
            (Boolean(s.memberShareLocationWithPolice) || Boolean(s.guardianCrisisShareToPolice)) &&
            typeof s.latitude === 'number' &&
            typeof s.longitude === 'number'
        )
        .map((s) => ({
          uid: s.uid,
          userName: s.userName,
          latitude: s.latitude as number,
          longitude: s.longitude as number,
          locationAccuracy: s.locationAccuracy,
          locationUpdatedAt: s.locationUpdatedAt,
          memberShareLocationWithPolice: Boolean(s.memberShareLocationWithPolice),
          guardianCrisisShareToPolice: Boolean(s.guardianCrisisShareToPolice),
          guardianCrisisNote: s.guardianCrisisNote,
          guardianCrisisUpdatedAt: s.guardianCrisisUpdatedAt,
        }));
    }
    return [];
  }, [activeGuestIdentity, guestRole, policeSharedLocations, guestState.safetyRecords]);

  const exposedPoliceRoster = useMemo<PoliceRosterEntry[]>(() => {
    if (!activeGuestIdentity) return policeRoster;
    if (guestRole === 'supervisor') {
      return guestState.policeRoster.filter(
        (r) => r.assignedSupervisorId === activeGuestIdentity.uid
      );
    }
    return [];
  }, [activeGuestIdentity, guestRole, policeRoster, guestState.policeRoster]);

  const exposedPoliceEmergencyAlerts = useMemo<PoliceEmergencyAlert[]>(() => {
    if (!activeGuestIdentity) return policeEmergencyAlerts;
    if (guestRole === 'supervisor') {
      return guestState.policeEmergencyAlerts.filter(
        (a) => a.assignedSupervisorId === activeGuestIdentity.uid
      );
    }
    if (guestRole === 'member') {
      return guestState.policeEmergencyAlerts.filter(
        (a) => a.targetUserId === activeGuestIdentity.uid
      );
    }
    return [];
  }, [activeGuestIdentity, guestRole, policeEmergencyAlerts, guestState.policeEmergencyAlerts]);

  const exposedMyRecoveryPlan = useMemo(() => {
    if (!activeGuestIdentity || guestRole !== 'member') return myRecoveryPlan;
    return guestState.recoveryPlans[activeGuestIdentity.uid] ?? null;
  }, [activeGuestIdentity, guestRole, myRecoveryPlan, guestState.recoveryPlans]);

  const exposedAnonymousReports = useMemo(() => {
    if (!activeGuestIdentity) return anonymousReports;
    if (guestRole === 'admin') return guestState.anonymousReports;
    return [];
  }, [activeGuestIdentity, guestRole, anonymousReports, guestState.anonymousReports]);

  const exposedMyConsent = useMemo<ConsentSettings | null>(() => {
    if (!activeGuestIdentity) return myConsent;
    if (guestRole === 'member' || guestRole === 'guardian') {
      return guestState.consentSettings['guest-member-1'] ?? null;
    }
    return null;
  }, [activeGuestIdentity, guestRole, myConsent, guestState.consentSettings]);

  const exposedPatientConsents = useMemo<ConsentSettings[]>(() => {
    if (!activeGuestIdentity) return patientConsents;
    if (guestRole === 'doctor') {
      return Object.values(guestState.consentSettings).filter(
        (c) => c.sharedDoctorId === activeGuestIdentity.uid
      );
    }
    return [];
  }, [activeGuestIdentity, guestRole, patientConsents, guestState.consentSettings]);

  const exposedBiometricLogs = useMemo(() => {
    if (!activeGuestIdentity) return biometricLogs;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.biometricLogs.filter(
        (b) => b.sharedDoctorId === activeGuestIdentity.uid
      );
    }
    if (guestRole === 'guardian') {
      const c = guestState.consentSettings['guest-member-1'];
      return c?.guardianShareHealthSummary
        ? guestState.biometricLogs.filter((b) => b.userId === 'guest-member-1')
        : [];
    }
    return guestState.biometricLogs.filter((b) => b.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, biometricLogs, guestState.biometricLogs, guestState.consentSettings]);

  const exposedWithdrawalLogs = useMemo(() => {
    if (!activeGuestIdentity) return withdrawalLogs;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.withdrawalLogs.filter(
        (w) => w.sharedDoctorId === activeGuestIdentity.uid
      );
    }
    return guestState.withdrawalLogs.filter((w) => w.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, withdrawalLogs, guestState.withdrawalLogs]);

  const exposedHighRiskZones = useMemo(() => {
    if (!activeGuestIdentity) return highRiskZones;
    if (guestRole !== 'member') return [];
    return guestState.highRiskZones.filter((z) => z.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, highRiskZones, guestState.highRiskZones]);

  const exposedTriggerJournals = useMemo(() => {
    if (!activeGuestIdentity) return triggerJournals;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.triggerJournals.filter(
        (t) => t.sharedDoctorId === activeGuestIdentity.uid
      );
    }
    return guestState.triggerJournals.filter((t) => t.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, triggerJournals, guestState.triggerJournals]);

  const exposedMatMedications = useMemo(() => {
    if (!activeGuestIdentity) return matMedications;
    if (guestRole === 'supervisor') return [];
    if (guestRole === 'doctor') {
      return guestState.matMedications.filter(
        (m) => m.sharedDoctorId === activeGuestIdentity.uid
      );
    }
    return guestState.matMedications.filter((m) => m.userId === activeGuestIdentity.uid);
  }, [activeGuestIdentity, guestRole, matMedications, guestState.matMedications]);

  // Guest-aware wrappers for member/doctor/officer mutations
  const handleAssignCareTeamMember: SolaceContextValue['assignCareTeamMember'] = async (
    role,
    targetUid
  ) => {
    if (activeGuestIdentity && guestRole === 'member' && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      const field = role === 'doctor' ? 'assignedDoctorId' : 'assignedSupervisorId';
      setGuestState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.uid === activeGuestIdentity.uid ? { ...p, [field]: targetUid, updatedAt: nowIso } : p
        ),
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === activeGuestIdentity.uid ? { ...s, [field]: targetUid, updatedAt: nowIso } : s
        ),
        policeRoster:
          role === 'supervisor'
            ? prev.policeRoster.some((r) => r.uid === activeGuestIdentity.uid)
              ? prev.policeRoster.map((r) =>
                  r.uid === activeGuestIdentity.uid
                    ? {
                        ...r,
                        displayName: exposedMyProfile.displayName,
                        assignedSupervisorId: targetUid,
                        updatedAt: nowIso,
                      }
                    : r
                )
              : [
                  ...prev.policeRoster,
                  {
                    uid: activeGuestIdentity.uid,
                    displayName: exposedMyProfile.displayName,
                    assignedSupervisorId: targetUid,
                    updatedAt: nowIso,
                  },
                ]
            : prev.policeRoster,
      }));
      return;
    }
    return assignCareTeamMember(role, targetUid);
  };

  const handleSubmitPunchIn: SolaceContextValue['submitPunchIn'] = async (
    mood,
    craving,
    transcript
  ) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const now = new Date();
      const nowIso = now.toISOString();
      const entry: PunchInEntry = {
        id: `guest_pi_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        userName: exposedMyProfile.displayName,
        assignedDoctorId: exposedMyProfile.assignedDoctorId,
        mood: Math.max(1, Math.min(10, mood)),
        craving: Math.max(1, Math.min(10, craving)),
        transcript: (transcript.trim() || 'Checked in safe via daily safety verification.').slice(0, 1500),
        dateLabel: now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        createdAt: nowIso,
      };
      setGuestState((prev) => ({
        ...prev,
        punchIns: [...prev.punchIns, entry],
        profiles: prev.profiles.map((p) =>
          p.uid === activeGuestIdentity.uid
            ? {
                ...p,
                complianceStatus: 'VERIFIED SAFE',
                sobrietyDays: (p.sobrietyDays ?? 0) + 1,
                pendingWelfareMessage: '',
                updatedAt: nowIso,
              }
            : p
        ),
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === activeGuestIdentity.uid
            ? {
                ...s,
                lastActiveAt: nowIso,
                lastResponseAt: nowIso,
                policeDispatchStatus: 'NONE',
                policeDispatchReason: '',
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      const currentReg = loadEscalationRegistry(true);
      if (currentReg[activeGuestIdentity.uid]) {
        const resetReg = {
          ...currentReg,
          [activeGuestIdentity.uid]: applySimulatedHoursToRecord(
            currentReg[activeGuestIdentity.uid],
            0
          ),
        };
        saveEscalationRegistry(resetReg);
        setEscalationRegistry(resetReg);
      }
      void solaceSerialBridge.sendCommand('STATE:CALM');
      return;
    }
    return submitPunchIn(mood, craving, transcript);
  };

  const handleToggleQuest: SolaceContextValue['toggleQuest'] = async (questId) => {
    if (activeGuestIdentity) {
      setGuestState((prev) => {
        const current = prev.completedQuestIdsByUser[activeGuestIdentity.uid] ?? [];
        const exists = current.includes(questId);
        const nextIds = exists ? current.filter((id) => id !== questId) : [...current, questId];
        const prevStreak = prev.questStreakByUser[activeGuestIdentity.uid] ?? 0;
        return {
          ...prev,
          completedQuestIdsByUser: {
            ...prev.completedQuestIdsByUser,
            [activeGuestIdentity.uid]: nextIds,
          },
          questStreakByUser: {
            ...prev.questStreakByUser,
            [activeGuestIdentity.uid]: exists ? Math.max(0, prevStreak - 1) : prevStreak + 1,
          },
        };
      });
      return;
    }
    return toggleQuest(questId);
  };

  const handleCreatePost: SolaceContextValue['createPost'] = async (topic, content) => {
    if (activeGuestIdentity && exposedMyProfile && content.trim()) {
      const post: SocialPost = {
        id: `guest_post_${Date.now()}`,
        authorId: activeGuestIdentity.uid,
        authorName: exposedMyProfile.displayName,
        authorHandle: exposedMyProfile.handle,
        topic,
        content: content.trim().slice(0, 2000),
        likesCount: 0,
        commentsCount: 0,
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({ ...prev, posts: [post, ...prev.posts] }));
      return;
    }
    return createPost(topic, content);
  };

  const handleTogglePostLike: SolaceContextValue['togglePostLike'] = async (postId) => {
    if (activeGuestIdentity) {
      setGuestState((prev) => {
        const likedList = prev.likedPostIdsByUser[activeGuestIdentity.uid] ?? [];
        const liked = likedList.includes(postId);
        return {
          ...prev,
          likedPostIdsByUser: {
            ...prev.likedPostIdsByUser,
            [activeGuestIdentity.uid]: liked
              ? likedList.filter((id) => id !== postId)
              : [...likedList, postId],
          },
          posts: prev.posts.map((p) =>
            p.id === postId
              ? { ...p, likesCount: Math.max(0, p.likesCount + (liked ? -1 : 1)) }
              : p
          ),
        };
      });
      return;
    }
    return togglePostLike(postId);
  };

  const handleAddPostComment: SolaceContextValue['addPostComment'] = async (postId, content) => {
    if (activeGuestIdentity && exposedMyProfile && content.trim()) {
      const comment: PostComment = {
        id: `guest_c_${Date.now()}`,
        authorId: activeGuestIdentity.uid,
        authorName: exposedMyProfile.displayName,
        authorHandle: exposedMyProfile.handle,
        content: content.trim().slice(0, 800),
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({
        ...prev,
        postComments: {
          ...prev.postComments,
          [postId]: [...(prev.postComments[postId] ?? []), comment],
        },
        posts: prev.posts.map((p) =>
          p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p
        ),
      }));
      return;
    }
    return addPostComment(postId, content);
  };

  const handleSubscribePostComments: SolaceContextValue['subscribePostComments'] = (
    postId,
    cb
  ) => {
    if (guestRole !== null) {
      cb(guestState.postComments[postId] ?? []);
      const listener = (next: GuestSandboxState) => cb(next.postComments[postId] ?? []);
      guestListenersRef.current.add(listener);
      return () => {
        guestListenersRef.current.delete(listener);
      };
    }
    return subscribePostComments(postId, cb);
  };

  const handleCreateGroup: SolaceContextValue['createGroup'] = async ({
    name,
    focus,
    description,
  }) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const groupId = `guest_grp_${Date.now()}`;
      const grp: WellnessGroup = {
        id: groupId,
        name: name.trim().slice(0, 80),
        focus: focus.trim().slice(0, 60),
        description: description.trim().slice(0, 400),
        creatorId: activeGuestIdentity.uid,
        creatorName: exposedMyProfile.displayName,
        memberCount: 1,
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({
        ...prev,
        groups: [grp, ...prev.groups],
        joinedGroupIdsByUser: {
          ...prev.joinedGroupIdsByUser,
          [activeGuestIdentity.uid]: [
            ...(prev.joinedGroupIdsByUser[activeGuestIdentity.uid] ?? []),
            groupId,
          ],
        },
      }));
      return groupId;
    }
    return createGroup({ name, focus, description });
  };

  const handleToggleGroupMembership: SolaceContextValue['toggleGroupMembership'] = async (
    groupId
  ) => {
    if (activeGuestIdentity) {
      setGuestState((prev) => {
        const joinedList = prev.joinedGroupIdsByUser[activeGuestIdentity.uid] ?? [];
        const joined = joinedList.includes(groupId);
        return {
          ...prev,
          joinedGroupIdsByUser: {
            ...prev.joinedGroupIdsByUser,
            [activeGuestIdentity.uid]: joined
              ? joinedList.filter((id) => id !== groupId)
              : [...joinedList, groupId],
          },
          groups: prev.groups.map((g) =>
            g.id === groupId
              ? { ...g, memberCount: Math.max(0, g.memberCount + (joined ? -1 : 1)) }
              : g
          ),
        };
      });
      return;
    }
    return toggleGroupMembership(groupId);
  };

  const handleSubscribeGroupMessages: SolaceContextValue['subscribeGroupMessages'] = (
    groupId,
    cb
  ) => {
    if (guestRole !== null) {
      cb(guestState.groupMessages[groupId] ?? []);
      const listener = (next: GuestSandboxState) => cb(next.groupMessages[groupId] ?? []);
      guestListenersRef.current.add(listener);
      return () => {
        guestListenersRef.current.delete(listener);
      };
    }
    return subscribeGroupMessages(groupId, cb);
  };

  const handleSendGroupMessage: SolaceContextValue['sendGroupMessage'] = async (
    groupId,
    text
  ) => {
    if (activeGuestIdentity && exposedMyProfile && text.trim()) {
      const msg: GroupMessage = {
        id: `guest_gm_${Date.now()}`,
        senderId: activeGuestIdentity.uid,
        senderName: exposedMyProfile.displayName,
        senderHandle: exposedMyProfile.handle,
        text: text.trim().slice(0, 1200),
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({
        ...prev,
        groupMessages: {
          ...prev.groupMessages,
          [groupId]: [...(prev.groupMessages[groupId] ?? []), msg],
        },
      }));
      return;
    }
    return sendGroupMessage(groupId, text);
  };

  const handleOpenOrCreateDirectChat: SolaceContextValue['openOrCreateDirectChat'] = async (
    peer
  ) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const chatId = makeDirectChatId(activeGuestIdentity.uid, peer.uid);
      const exists = guestState.directChats.some((c) => c.id === chatId);
      if (!exists) {
        const aIsMe = activeGuestIdentity.uid < peer.uid;
        const nowIso = new Date().toISOString();
        const chat: DirectChat = {
          id: chatId,
          participantA: aIsMe ? activeGuestIdentity.uid : peer.uid,
          participantB: aIsMe ? peer.uid : activeGuestIdentity.uid,
          participantAName: aIsMe ? exposedMyProfile.displayName : peer.displayName,
          participantBName: aIsMe ? peer.displayName : exposedMyProfile.displayName,
          lastMessage: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setGuestState((prev) => ({ ...prev, directChats: [chat, ...prev.directChats] }));
      }
      return chatId;
    }
    return openOrCreateDirectChat(peer);
  };

  const handleSubscribeDirectMessages: SolaceContextValue['subscribeDirectMessages'] = (
    chatId,
    cb
  ) => {
    if (guestRole !== null) {
      cb(guestState.directMessages[chatId] ?? []);
      const listener = (next: GuestSandboxState) => cb(next.directMessages[chatId] ?? []);
      guestListenersRef.current.add(listener);
      return () => {
        guestListenersRef.current.delete(listener);
      };
    }
    return subscribeDirectMessages(chatId, cb);
  };

  const handleSendDirectMessage: SolaceContextValue['sendDirectMessage'] = async (
    chatId,
    text
  ) => {
    if (activeGuestIdentity && exposedMyProfile && text.trim()) {
      const nowIso = new Date().toISOString();
      const cleanText = text.trim().slice(0, 1500);
      const msg: DirectMessage = {
        id: `guest_dm_${Date.now()}`,
        senderId: activeGuestIdentity.uid,
        senderName: exposedMyProfile.displayName,
        text: cleanText,
        createdAt: nowIso,
      };
      setGuestState((prev) => ({
        ...prev,
        directMessages: {
          ...prev.directMessages,
          [chatId]: [...(prev.directMessages[chatId] ?? []), msg],
        },
        directChats: prev.directChats.map((c) =>
          c.id === chatId ? { ...c, lastMessage: cleanText.slice(0, 400), updatedAt: nowIso } : c
        ),
      }));
      return;
    }
    return sendDirectMessage(chatId, text);
  };

  const handleTriggerToughMomentEscalation: SolaceContextValue['triggerToughMomentEscalation'] =
    async (reason) => {
      if (activeGuestIdentity && exposedMyProfile) {
        const nowIso = new Date().toISOString();
        const alert: RiskAlert = {
          id: `guest_tm_${Date.now()}`,
          userId: activeGuestIdentity.uid,
          userName: exposedMyProfile.displayName,
          assignedDoctorId: exposedMyProfile.assignedDoctorId,
          source: 'TOUGH_MOMENT',
          riskLevel: 'HIGH',
          category: 'Tough Moment Escalation',
          metadataSummary: (
            reason ||
            'Member activated Tough Moment Care Team Escalation and requested immediate support.'
          ).slice(0, 400),
          status: 'OPEN',
          createdAt: nowIso,
        };
        setGuestState((prev) => ({
          ...prev,
          riskAlerts: [alert, ...prev.riskAlerts],
          profiles: prev.profiles.map((p) =>
            p.uid === activeGuestIdentity.uid
              ? { ...p, complianceStatus: 'TOUGH MOMENT ALERT', updatedAt: nowIso }
              : p
          ),
        }));
        return;
      }
      return triggerToughMomentEscalation(reason);
    };

  const handleTriggerDeviceGuardAlert: SolaceContextValue['triggerDeviceGuardAlert'] = async ({
    riskLevel,
    category,
    metadataSummary,
  }) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      const alert: RiskAlert = {
        id: `guest_dg_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        userName: exposedMyProfile.displayName,
        assignedDoctorId: exposedMyProfile.assignedDoctorId,
        source: 'DEVICE_GUARD',
        riskLevel,
        category: category.slice(0, 100),
        metadataSummary: metadataSummary.slice(0, 400),
        status: 'OPEN',
        createdAt: nowIso,
      };
      setGuestState((prev) => ({
        ...prev,
        riskAlerts: [alert, ...prev.riskAlerts],
        profiles:
          riskLevel !== 'LOW'
            ? prev.profiles.map((p) =>
                p.uid === activeGuestIdentity.uid
                  ? { ...p, complianceStatus: 'DEVICE GUARD FLAG', updatedAt: nowIso }
                  : p
              )
            : prev.profiles,
      }));
      return;
    }
    return triggerDeviceGuardAlert({ riskLevel, category, metadataSummary });
  };

  const handleResolveAlert: SolaceContextValue['resolveAlert'] = async (alertId) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        riskAlerts: prev.riskAlerts.map((a) =>
          a.id === alertId
            ? { ...a, status: 'RESOLVED', resolvedBy: exposedMyProfile.displayName, resolvedAt: nowIso }
            : a
        ),
      }));
      return;
    }
    return resolveAlert(alertId);
  };

  const handleSendWelfareCheck: SolaceContextValue['sendWelfareCheck'] = async (
    targetMember,
    note
  ) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      const cleanNote = (
        note.trim() || 'Welfare check requested. Please confirm you are safe.'
      ).slice(0, 400);
      const check: WelfareCheckLog = {
        id: `guest_wc_${Date.now()}`,
        targetUserId: targetMember.uid,
        targetUserName: targetMember.displayName,
        supervisorId: activeGuestIdentity.uid,
        supervisorName: exposedMyProfile.displayName,
        action: 'Welfare Check Dispatched',
        note: cleanNote,
        acknowledged: false,
        createdAt: nowIso,
      };
      setGuestState((prev) => ({
        ...prev,
        welfareChecks: [check, ...prev.welfareChecks],
        profiles: prev.profiles.map((p) =>
          p.uid === targetMember.uid
            ? { ...p, pendingWelfareMessage: cleanNote, updatedAt: nowIso }
            : p
        ),
      }));
      return;
    }
    return sendWelfareCheck(targetMember, note);
  };

  const handleAcknowledgeWelfareCheck: SolaceContextValue['acknowledgeWelfareCheck'] = async () => {
    if (activeGuestIdentity) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        welfareChecks: prev.welfareChecks.map((w) =>
          w.targetUserId === activeGuestIdentity.uid ? { ...w, acknowledged: true } : w
        ),
        policeEmergencyAlerts: prev.policeEmergencyAlerts.map((a) =>
          a.targetUserId === activeGuestIdentity.uid && a.status === 'ACTIVE'
            ? { ...a, status: 'COMPLETED', updatedAt: nowIso, completedAt: nowIso }
            : a
        ),
        profiles: prev.profiles.map((p) =>
          p.uid === activeGuestIdentity.uid
            ? {
                ...p,
                pendingWelfareMessage: '',
                complianceStatus: 'VERIFIED SAFE',
                updatedAt: nowIso,
              }
            : p
        ),
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === activeGuestIdentity.uid
            ? {
                ...s,
                lastActiveAt: nowIso,
                lastResponseAt: nowIso,
                policeDispatchStatus: 'NONE',
                policeDispatchReason: '',
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      const currentReg = loadEscalationRegistry(true);
      if (currentReg[activeGuestIdentity.uid]) {
        const resetReg = {
          ...currentReg,
          [activeGuestIdentity.uid]: applySimulatedHoursToRecord(
            currentReg[activeGuestIdentity.uid],
            0
          ),
        };
        saveEscalationRegistry(resetReg);
        setEscalationRegistry(resetReg);
      }
      void solaceSerialBridge.sendCommand('STATE:CALM');
      return;
    }
    return acknowledgeWelfareCheck();
  };

  const handleAddSessionNote: SolaceContextValue['addSessionNote'] = async ({
    patientId,
    patientName,
    callType,
    durationSeconds,
    note,
  }) => {
    if (activeGuestIdentity && exposedMyProfile && note.trim()) {
      const entry: SessionNote = {
        id: `guest_sn_${Date.now()}`,
        patientId,
        patientName: patientName.slice(0, 80),
        authorId: activeGuestIdentity.uid,
        authorName: exposedMyProfile.displayName,
        callType,
        durationSeconds: Math.max(0, Math.min(86400, durationSeconds)),
        note: note.trim().slice(0, 1200),
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({ ...prev, sessionNotes: [entry, ...prev.sessionNotes] }));
      return;
    }
    return addSessionNote({ patientId, patientName, callType, durationSeconds, note });
  };

  const handleSaveSafetyProfile: SolaceContextValue['saveSafetyProfile'] = async ({
    homeAddress,
    emergencyPhone,
    inactivityThresholdHours,
    liveLocationEnabled,
  }) => {
    if (activeGuestIdentity) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === activeGuestIdentity.uid
            ? {
                ...s,
                homeAddress: homeAddress.trim().slice(0, 300),
                emergencyPhone: (emergencyPhone ?? '').trim().slice(0, 32),
                inactivityThresholdHours,
                liveLocationEnabled,
                lastActiveAt: nowIso,
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      return;
    }
    return saveSafetyProfile({
      homeAddress,
      emergencyPhone,
      inactivityThresholdHours,
      liveLocationEnabled,
    });
  };

  const handleDispatchPoliceWelfareCheck: SolaceContextValue['dispatchPoliceWelfareCheck'] =
    async (targetSafety, reason) => {
      if (activeGuestIdentity && exposedMyProfile) {
        const nowIso = new Date().toISOString();
        const pea: PoliceEmergencyAlert = {
          id: `guest_pea_${Date.now()}`,
          targetUserId: targetSafety.uid,
          targetUserName: targetSafety.userName,
          assignedSupervisorId: activeGuestIdentity.uid,
          alertLabel: 'Emergency Checking Alert',
          status: 'ACTIVE',
          triggeredBy: 'POLICE_DISPATCH',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setGuestState((prev) => ({
          ...prev,
          policeEmergencyAlerts: [pea, ...prev.policeEmergencyAlerts],
        }));
        return;
      }
      return dispatchPoliceWelfareCheck(targetSafety, reason);
    };

  const handleTriggerPoliceEmergencyCheck: SolaceContextValue['triggerPoliceEmergencyCheck'] =
    async (targetUserId, targetUserName) => {
      if (activeGuestIdentity && exposedMyProfile) {
        const nowIso = new Date().toISOString();
        const pea: PoliceEmergencyAlert = {
          id: `guest_pea_${Date.now()}`,
          targetUserId,
          targetUserName: targetUserName.trim().slice(0, 80) || 'Assigned Person',
          assignedSupervisorId: activeGuestIdentity.uid,
          alertLabel: 'Emergency Checking Alert',
          status: 'ACTIVE',
          triggeredBy: 'POLICE_DISPATCH',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setGuestState((prev) => ({
          ...prev,
          policeEmergencyAlerts: [pea, ...prev.policeEmergencyAlerts],
        }));
        return;
      }
      return triggerPoliceEmergencyCheck(targetUserId, targetUserName);
    };

  const handleCompletePoliceEmergencyCheck: SolaceContextValue['completePoliceEmergencyCheck'] =
    async (alertId) => {
      if (activeGuestIdentity && exposedMyProfile) {
        const nowIso = new Date().toISOString();
        setGuestState((prev) => ({
          ...prev,
          policeEmergencyAlerts: prev.policeEmergencyAlerts.map((a) =>
            a.id === alertId
              ? { ...a, status: 'COMPLETED', updatedAt: nowIso, completedAt: nowIso }
              : a
          ),
        }));
        return;
      }
      return completePoliceEmergencyCheck(alertId);
    };

  const handleSaveRecoveryPlan: SolaceContextValue['saveRecoveryPlan'] = async (params) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        recoveryPlans: {
          ...prev.recoveryPlans,
          [activeGuestIdentity.uid]: {
            uid: activeGuestIdentity.uid,
            assignedDoctorId: exposedMyProfile.assignedDoctorId,
            substanceFocus: params.substanceFocus.trim().slice(0, 120),
            personalGoal: params.personalGoal.trim().slice(0, 400),
            triggers: params.triggers.trim().slice(0, 500),
            preferredPoliceNumber: (params.preferredPoliceNumber ?? '').trim().slice(0, 32),
            dailySchedule: params.dailySchedule.slice(0, 8),
            cravingProtocol: params.cravingProtocol.slice(0, 6),
            weeklyMilestones: params.weeklyMilestones.slice(0, 10),
            affirmation: params.affirmation.trim().slice(0, 400),
            createdAt: prev.recoveryPlans[activeGuestIdentity.uid]?.createdAt || nowIso,
            updatedAt: nowIso,
          },
        },
      }));
      return;
    }
    return saveRecoveryPlan(params);
  };

  const handleToggleRecoveryMilestone: SolaceContextValue['toggleRecoveryMilestone'] = async (
    milestoneId
  ) => {
    if (activeGuestIdentity && exposedMyRecoveryPlan) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        recoveryPlans: {
          ...prev.recoveryPlans,
          [activeGuestIdentity.uid]: {
            ...exposedMyRecoveryPlan,
            weeklyMilestones: exposedMyRecoveryPlan.weeklyMilestones.map((m) =>
              m.id === milestoneId ? { ...m, completed: !m.completed } : m
            ),
            updatedAt: nowIso,
          },
        },
      }));
      return;
    }
    return toggleRecoveryMilestone(milestoneId);
  };

  const handleSubmitAnonymousPoliceReport: SolaceContextValue['submitAnonymousPoliceReport'] =
    async (params) => {
      if (guestRole !== null) {
        const reportId = `guest_tip_${Date.now()}`;
        const report: AnonymousPoliceReport = {
          id: reportId,
          routedOfficerId: params.routedOfficerId.trim().slice(0, 128) || 'guest-officer-1',
          targetPoliceNumber: params.targetPoliceNumber.trim().slice(0, 32),
          sourceLocation: params.sourceLocation.trim().slice(0, 300),
          sourceChannel: params.sourceChannel.trim().slice(0, 200),
          detailsSummary: params.detailsSummary.trim().slice(0, 1000),
          status: 'SUBMITTED',
          createdAt: new Date().toISOString(),
        };
        setGuestState((prev) => ({
          ...prev,
          anonymousReports: [report, ...prev.anonymousReports],
        }));
        return reportId;
      }
      return submitAnonymousPoliceReport(params);
    };

  const handleMarkPoliceReportReviewed: SolaceContextValue['markPoliceReportReviewed'] = async (
    reportId
  ) => {
    if (guestRole !== null) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        anonymousReports: prev.anonymousReports.map((r) =>
          r.id === reportId ? { ...r, status: 'REVIEWED', reviewedAt: nowIso } : r
        ),
      }));
      return;
    }
    return markPoliceReportReviewed(reportId);
  };

  const handleUpdateConsentSettings: SolaceContextValue['updateConsentSettings'] = async (
    patch
  ) => {
    if (activeGuestIdentity && guestRole === 'member') {
      const nowIso = new Date().toISOString();
      const assignedDoc = exposedMyProfile?.assignedDoctorId || 'guest-doctor-1';
      setGuestState((prev) => {
        const cur = prev.consentSettings[activeGuestIdentity.uid];
        const curSafety = prev.safetyRecords.find((s) => s.uid === activeGuestIdentity.uid);
        const nextGuardianEmail = (
          patch.guardianEmail ??
          cur?.guardianEmail ??
          curSafety?.guardianEmail ??
          'lin.family@guest-preview.solace'
        )
          .trim()
          .toLowerCase()
          .slice(0, 160);
        const nextShareDocLoc =
          patch.shareLiveLocationWithDoctor ?? cur?.shareLiveLocationWithDoctor ?? false;
        const nextSharePolLoc =
          patch.shareLiveLocationWithPolice ?? cur?.shareLiveLocationWithPolice ?? false;
        const guardianCrisisDoc = Boolean(
          cur?.guardianCrisisShareToDoctor ?? curSafety?.guardianCrisisShareToDoctor
        );
        const guardianCrisisPol = Boolean(
          cur?.guardianCrisisShareToPolice ?? curSafety?.guardianCrisisShareToPolice
        );

        const next: ConsentSettings = {
          ...(cur || {
            uid: activeGuestIdentity.uid,
            sharedDoctorId: assignedDoc,
            shareTelemetryWithDoctor: false,
            shareSleepWithDoctor: false,
            shareWithdrawalWithDoctor: false,
            shareTriggersWithDoctor: false,
            shareMatWithDoctor: false,
            liveLocationOptIn: true,
            guardianShareMilestones: true,
            guardianShareMoodSummary: false,
            guardianShareHealthSummary: false,
          }),
          uid: activeGuestIdentity.uid,
          sharedDoctorId: assignedDoc,
          shareTelemetryWithDoctor: patch.shareTelemetryWithDoctor ?? cur?.shareTelemetryWithDoctor ?? false,
          shareSleepWithDoctor: patch.shareSleepWithDoctor ?? cur?.shareSleepWithDoctor ?? false,
          shareWithdrawalWithDoctor: patch.shareWithdrawalWithDoctor ?? cur?.shareWithdrawalWithDoctor ?? false,
          shareTriggersWithDoctor: patch.shareTriggersWithDoctor ?? cur?.shareTriggersWithDoctor ?? false,
          shareMatWithDoctor: patch.shareMatWithDoctor ?? cur?.shareMatWithDoctor ?? false,
          liveLocationOptIn: true,
          shareLiveLocationWithDoctor: nextShareDocLoc,
          shareLiveLocationWithPolice: nextSharePolLoc,
          guardianCrisisShareToDoctor: guardianCrisisDoc,
          guardianCrisisShareToPolice: guardianCrisisPol,
          guardianName: (patch.guardianName ?? cur?.guardianName ?? 'Sarah Lin (Mother)').slice(0, 80),
          guardianEmail: nextGuardianEmail,
          guardianShareMilestones: patch.guardianShareMilestones ?? cur?.guardianShareMilestones ?? true,
          guardianShareMoodSummary: patch.guardianShareMoodSummary ?? cur?.guardianShareMoodSummary ?? false,
          guardianShareHealthSummary: patch.guardianShareHealthSummary ?? cur?.guardianShareHealthSummary ?? false,
          supportContactName: (patch.supportContactName ?? cur?.supportContactName ?? '').slice(0, 80),
          supportContactPhone: (patch.supportContactPhone ?? cur?.supportContactPhone ?? '').slice(0, 32),
          createdAt: cur?.createdAt || nowIso,
          updatedAt: nowIso,
        };
        return {
          ...prev,
          consentSettings: { ...prev.consentSettings, [activeGuestIdentity.uid]: next },
          safetyRecords: prev.safetyRecords.map((s) =>
            s.uid === activeGuestIdentity.uid
              ? {
                  ...s,
                  liveLocationEnabled: true,
                  guardianEmail: nextGuardianEmail,
                  memberShareLocationWithDoctor: nextShareDocLoc,
                  memberShareLocationWithPolice: nextSharePolLoc,
                  doctorLocationAccess: Boolean(nextShareDocLoc || guardianCrisisDoc),
                  policeLocationAccess: Boolean(nextSharePolLoc || guardianCrisisPol),
                  updatedAt: nowIso,
                }
              : s
          ),
          biometricLogs: prev.biometricLogs.map((b) =>
            b.userId === activeGuestIdentity.uid
              ? { ...b, sharedDoctorId: next.shareTelemetryWithDoctor ? assignedDoc : '' }
              : b
          ),
          withdrawalLogs: prev.withdrawalLogs.map((w) =>
            w.userId === activeGuestIdentity.uid
              ? { ...w, sharedDoctorId: next.shareWithdrawalWithDoctor ? assignedDoc : '' }
              : w
          ),
          triggerJournals: prev.triggerJournals.map((t) =>
            t.userId === activeGuestIdentity.uid
              ? { ...t, sharedDoctorId: next.shareTriggersWithDoctor ? assignedDoc : '' }
              : t
          ),
          matMedications: prev.matMedications.map((m) =>
            m.userId === activeGuestIdentity.uid
              ? { ...m, sharedDoctorId: next.shareMatWithDoctor ? assignedDoc : '', updatedAt: nowIso }
              : m
          ),
        };
      });
      return;
    }
    return updateConsentSettings(patch);
  };

  const handleLogBiometricSnapshot: SolaceContextValue['logBiometricSnapshot'] = async (
    metrics,
    evaluation
  ) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      const shareDoc =
        exposedMyConsent?.shareTelemetryWithDoctor && exposedMyProfile.assignedDoctorId
          ? exposedMyProfile.assignedDoctorId
          : '';
      const sleepFrag = Math.round(metrics.sleepFragmentation ?? (metrics.sleepHours < 5 ? 36 : 14));
      const hrRisePct = Math.round(((metrics.hr - metrics.baselineHr) / Math.max(40, metrics.baselineHr)) * 100);
      const hrvDropPct = Math.round(((metrics.baselineHrv - metrics.hrv) / Math.max(10, metrics.baselineHrv)) * 100);
      const spo2Shift = Math.round((metrics.spo2 - (metrics.baselineSpo2 ?? 98)) * 10) / 10;
      const respShift = Math.round((metrics.respRate - (metrics.baselineRespRate ?? 15)) * 10) / 10;
      const log: BiometricLog = {
        id: `guest_bio_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        userName: exposedMyProfile.displayName,
        sharedDoctorId: shareDoc,
        hr: Number(metrics.hr),
        baselineHr: Number(metrics.baselineHr),
        hrv: Number(metrics.hrv),
        baselineHrv: Number(metrics.baselineHrv),
        eda: Number(metrics.eda),
        spo2: Number(metrics.spo2),
        respRate: Number(metrics.respRate),
        sleepHours: Number(metrics.sleepHours),
        remSleepPct: Number(metrics.remSleepPct),
        baselineRemPct: Number(metrics.baselineRemPct),
        skinTempDev: Number(metrics.skinTempDev),
        stepsPerMin: Number(metrics.stepsPerMin),
        imuTremor: Number(metrics.imuTremor),
        sleepFragmentation: sleepFrag,
        overnightHrRisePct: hrRisePct,
        overnightHrvDropPct: hrvDropPct,
        overnightSpo2Shift: spo2Shift,
        overnightRespShift: respShift,
        deviceName: exposedMyProfile.pairedWearable?.deviceName,
        alertTier: evaluation.alertTier,
        confounderFlag: evaluation.confounderFlag,
        flaggedMetrics: evaluation.flaggedMetrics.slice(0, 10),
        assessmentSummary: evaluation.assessmentSummary.slice(0, 500),
        dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        createdAt: nowIso,
      };
      const maybeAlert: RiskAlert[] =
        evaluation.alertTier === 'TIER_2_RELAPSE_RISK' &&
        exposedMyConsent?.shareTelemetryWithDoctor &&
        exposedMyProfile.assignedDoctorId
          ? [
              {
                id: `guest_ra_bio_${Date.now()}`,
                userId: activeGuestIdentity.uid,
                userName: exposedMyProfile.displayName,
                assignedDoctorId: exposedMyProfile.assignedDoctorId,
                source: 'DEVICE_GUARD',
                riskLevel: 'MODERATE',
                category: 'Physiological Distress / Potential Relapse Indicators',
                metadataSummary: evaluation.assessmentSummary.slice(0, 390),
                status: 'OPEN',
                createdAt: nowIso,
              },
            ]
          : [];
      setGuestState((prev) => ({
        ...prev,
        biometricLogs: [...prev.biometricLogs, log],
        riskAlerts: [...maybeAlert, ...prev.riskAlerts],
      }));
      return;
    }
    return logBiometricSnapshot(metrics, evaluation);
  };

  const handleTriggerOverdoseEmergencyAlert: SolaceContextValue['triggerOverdoseEmergencyAlert'] =
    async (summary) => {
      if (activeGuestIdentity && exposedMyProfile) {
        const nowIso = new Date().toISOString();
        const alert: RiskAlert = {
          id: `guest_od_${Date.now()}`,
          userId: activeGuestIdentity.uid,
          userName: exposedMyProfile.displayName,
          assignedDoctorId: exposedMyProfile.assignedDoctorId,
          source: 'OVERDOSE_VITALS',
          riskLevel: 'HIGH',
          category: 'TIER 3 Overdose-Pattern Medical Emergency',
          metadataSummary: `${summary} · Medical emergency escalation (GPS dispatched)`.slice(0, 400),
          status: 'OPEN',
          createdAt: nowIso,
        };
        setGuestState((prev) => ({
          ...prev,
          riskAlerts: [alert, ...prev.riskAlerts],
        }));
        return;
      }
      return triggerOverdoseEmergencyAlert(summary);
    };

  const handleLogWithdrawalSymptom: SolaceContextValue['logWithdrawalSymptom'] = async (params) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const shareDoc =
        exposedMyConsent?.shareWithdrawalWithDoctor && exposedMyProfile.assignedDoctorId
          ? exposedMyProfile.assignedDoctorId
          : '';
      const entry: WithdrawalLog = {
        id: `guest_wd_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        sharedDoctorId: shareDoc,
        tremorScore: params.tremorScore,
        hrBpm: params.hrBpm,
        tempCelsius: params.tempCelsius,
        nauseaLevel: params.nauseaLevel,
        hoursSinceLastUse: params.hoursSinceLastUse,
        notes: (params.notes ?? '').slice(0, 500),
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({ ...prev, withdrawalLogs: [entry, ...prev.withdrawalLogs] }));
      return;
    }
    return logWithdrawalSymptom(params);
  };

  const handleAddHighRiskZone: SolaceContextValue['addHighRiskZone'] = async (params) => {
    if (activeGuestIdentity) {
      const zone: HighRiskZone = {
        id: `guest_zone_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        label: params.label.trim().slice(0, 80),
        note: (params.note ?? '').trim().slice(0, 240),
        latitude: params.latitude,
        longitude: params.longitude,
        radiusMeters: params.radiusMeters,
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({ ...prev, highRiskZones: [zone, ...prev.highRiskZones] }));
      return;
    }
    return addHighRiskZone(params);
  };

  const handleDeleteHighRiskZone: SolaceContextValue['deleteHighRiskZone'] = async (zoneId) => {
    if (activeGuestIdentity) {
      setGuestState((prev) => ({
        ...prev,
        highRiskZones: prev.highRiskZones.filter((z) => z.id !== zoneId),
      }));
      return;
    }
    return deleteHighRiskZone(zoneId);
  };

  const handleLogTriggerEntry: SolaceContextValue['logTriggerEntry'] = async (params) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const shareDoc =
        exposedMyConsent?.shareTriggersWithDoctor && exposedMyProfile.assignedDoctorId
          ? exposedMyProfile.assignedDoctorId
          : '';
      const entry: TriggerEntry = {
        id: `guest_trig_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        sharedDoctorId: shareDoc,
        place: params.place.trim().slice(0, 100),
        mood: params.mood.trim().slice(0, 80),
        people: params.people.trim().slice(0, 100),
        cravingLevel: params.cravingLevel,
        outcome: params.outcome,
        notes: (params.notes ?? '').trim().slice(0, 500),
        createdAt: new Date().toISOString(),
      };
      setGuestState((prev) => ({ ...prev, triggerJournals: [entry, ...prev.triggerJournals] }));
      return;
    }
    return logTriggerEntry(params);
  };

  const handleAddMatMedication: SolaceContextValue['addMatMedication'] = async (params) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      const shareDoc =
        exposedMyConsent?.shareMatWithDoctor && exposedMyProfile.assignedDoctorId
          ? exposedMyProfile.assignedDoctorId
          : '';
      const med: MatMedication = {
        id: `guest_mat_${Date.now()}`,
        userId: activeGuestIdentity.uid,
        sharedDoctorId: shareDoc,
        medicationName: params.medicationName.trim().slice(0, 100),
        dosage: params.dosage.trim().slice(0, 60),
        scheduleTime: params.scheduleTime.trim().slice(0, 40),
        nextAppointmentLabel: (params.nextAppointmentLabel ?? '').trim().slice(0, 120),
        lastTakenAtIso: nowIso,
        missedCount: 0,
        status: 'DUE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setGuestState((prev) => ({ ...prev, matMedications: [med, ...prev.matMedications] }));
      return;
    }
    return addMatMedication(params);
  };

  const handleUpdateMatMedicationStatus: SolaceContextValue['updateMatMedicationStatus'] = async (
    medId,
    status
  ) => {
    if (activeGuestIdentity) {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        matMedications: prev.matMedications.map((m) =>
          m.id === medId
            ? {
                ...m,
                status,
                missedCount: status === 'MISSED' ? m.missedCount + 1 : m.missedCount,
                lastTakenAtIso: status === 'ON_TRACK' ? nowIso : m.lastTakenAtIso,
                updatedAt: nowIso,
              }
            : m
        ),
      }));
      return;
    }
    return updateMatMedicationStatus(medId, status);
  };

  const handleDeleteMatMedication: SolaceContextValue['deleteMatMedication'] = async (medId) => {
    if (activeGuestIdentity) {
      setGuestState((prev) => ({
        ...prev,
        matMedications: prev.matMedications.filter((m) => m.id !== medId),
      }));
      return;
    }
    return deleteMatMedication(medId);
  };

  const handlePerformGentleRestart: SolaceContextValue['performGentleRestart'] = async (
    reflectionNote
  ) => {
    if (activeGuestIdentity && exposedMyProfile) {
      const nowIso = new Date().toISOString();
      const extraPi: PunchInEntry[] =
        reflectionNote && reflectionNote.trim()
          ? [
              {
                id: `guest_pi_${Date.now()}`,
                userId: activeGuestIdentity.uid,
                userName: exposedMyProfile.displayName,
                assignedDoctorId: exposedMyConsent?.shareTelemetryWithDoctor
                  ? exposedMyProfile.assignedDoctorId
                  : undefined,
                mood: 5,
                craving: 6,
                transcript: `[Gentle Restart Reflection] ${reflectionNote.trim()}`.slice(0, 1500),
                dateLabel: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                createdAt: nowIso,
              },
            ]
          : [];
      setGuestState((prev) => ({
        ...prev,
        punchIns: [...prev.punchIns, ...extraPi],
        profiles: prev.profiles.map((p) =>
          p.uid === activeGuestIdentity.uid
            ? { ...p, sobrietyDays: 0, complianceStatus: 'DUE SOON', updatedAt: nowIso }
            : p
        ),
      }));
      return;
    }
    return performGentleRestart(reflectionNote);
  };

  const handleShareCheckInLocationOnce: SolaceContextValue['shareCheckInLocationOnce'] = async () => {
    if (activeGuestIdentity && guestRole === 'member') {
      const nowIso = new Date().toISOString();
      setGuestState((prev) => ({
        ...prev,
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === activeGuestIdentity.uid
            ? {
                ...s,
                latitude: 12.9716,
                longitude: 77.5946,
                locationAccuracy: 15,
                locationUpdatedAt: nowIso,
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      return { latitude: 12.9716, longitude: 77.5946 };
    }
    return shareCheckInLocationOnce();
  };

  // Continuous Bluetooth personalized wearable lifecycle
  useEffect(() => {
    const wearable = exposedMyProfile?.pairedWearable;
    if (!wearable || !wearable.connected || exposedMyProfile?.role !== 'member') {
      solaceWearableManager.stop();
      setLiveWearablePacket(null);
      return;
    }
    const latestBio = exposedBiometricLogs[exposedBiometricLogs.length - 1];
    const baseline = {
      baselineHr: latestBio?.baselineHr ?? 68,
      baselineHrv: latestBio?.baselineHrv ?? 56,
      baselineRemPct: latestBio?.baselineRemPct ?? 22,
    };
    solaceWearableManager.startExistingStream(
      wearable.deviceId,
      wearable.deviceName,
      wearable.batteryPct ?? 88,
      baseline,
      (pkt) => {
        setLiveWearablePacket(pkt);
      }
    );
    return () => {
      solaceWearableManager.stop();
    };
  }, [
    exposedMyProfile?.uid,
    exposedMyProfile?.role,
    exposedMyProfile?.pairedWearable?.deviceId,
    exposedMyProfile?.pairedWearable?.connected,
  ]);

  const handlePairBluetoothWearable: SolaceContextValue['pairBluetoothWearable'] = async (
    preferredName
  ) => {
    if (!exposedMyProfile) return null;
    const latestBio = exposedBiometricLogs[exposedBiometricLogs.length - 1];
    const baseline = {
      baselineHr: latestBio?.baselineHr ?? 68,
      baselineHrv: latestBio?.baselineHrv ?? 56,
      baselineRemPct: latestBio?.baselineRemPct ?? 22,
    };
    const res = await solaceWearableManager.pairHardwareOrPersonalized(
      preferredName || exposedMyIntake?.preferredDeviceName || 'Solace Sense Band (BLE)',
      baseline,
      (pkt) => setLiveWearablePacket(pkt)
    );
    const deviceMeta: PairedWearableDevice = {
      deviceId: res.deviceId.slice(0, 128),
      deviceName: res.deviceName.slice(0, 80),
      connected: true,
      batteryPct: res.batteryPct,
      lastSyncAtIso: new Date().toISOString(),
    };
    if (activeGuestIdentity) {
      setGuestState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.uid === activeGuestIdentity.uid
            ? { ...p, pairedWearable: deviceMeta, updatedAt: new Date().toISOString() }
            : p
        ),
      }));
      return deviceMeta;
    }
    if (authUser) {
      try {
        await updateDoc(doc(db, 'publicProfiles', authUser.uid), {
          pairedWearable: deviceMeta,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${authUser.uid}`);
      }
    }
    return deviceMeta;
  };

  const handleDisconnectBluetoothWearable: SolaceContextValue['disconnectBluetoothWearable'] =
    async () => {
      solaceWearableManager.stop();
      setLiveWearablePacket(null);
      if (!exposedMyProfile?.pairedWearable) return;
      const disconnectedMeta: PairedWearableDevice = {
        ...exposedMyProfile.pairedWearable,
        connected: false,
        lastSyncAtIso: new Date().toISOString(),
      };
      if (activeGuestIdentity) {
        setGuestState((prev) => ({
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.uid === activeGuestIdentity.uid
              ? { ...p, pairedWearable: disconnectedMeta, updatedAt: new Date().toISOString() }
              : p
          ),
        }));
        return;
      }
      if (authUser) {
        try {
          await updateDoc(doc(db, 'publicProfiles', authUser.uid), {
            pairedWearable: disconnectedMeta,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${authUser.uid}`);
        }
      }
    };

  const handleSyncBluetoothTelemetryNow: SolaceContextValue['syncBluetoothTelemetryNow'] =
    async () => {
      const pkt = liveWearablePacket || solaceWearableManager.getLatestPacket();
      if (!pkt || !exposedMyProfile) return;
      const latestBio = exposedBiometricLogs[exposedBiometricLogs.length - 1];
      const metrics: WearableMetricsInput = {
        hr: pkt.hr,
        baselineHr: latestBio?.baselineHr ?? 68,
        hrv: pkt.hrv,
        baselineHrv: latestBio?.baselineHrv ?? 56,
        eda: pkt.eda,
        spo2: pkt.spo2,
        respRate: pkt.respRate,
        sleepHours: pkt.sleepHours,
        remSleepPct: pkt.remSleepPct,
        baselineRemPct: latestBio?.baselineRemPct ?? 22,
        skinTempDev: pkt.skinTempDev,
        stepsPerMin: pkt.stepsPerMin,
        imuTremor: pkt.imuTremor,
        sleepFragmentation: pkt.sleepFragmentation,
        baselineRespRate: 15,
        baselineSpo2: 98,
      };
      const ev = evaluateTelemetryOnDevice(metrics, exposedMyConsent, undefined, {
        latitude: exposedMySafety?.latitude,
        longitude: exposedMySafety?.longitude,
      });
      await handleLogBiometricSnapshot(metrics, ev);
      const updatedWearable: PairedWearableDevice = {
        deviceId: pkt.deviceId.slice(0, 128),
        deviceName: pkt.deviceName.slice(0, 80),
        connected: true,
        batteryPct: pkt.batteryPct,
        lastSyncAtIso: new Date().toISOString(),
      };
      if (activeGuestIdentity) {
        setGuestState((prev) => ({
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.uid === activeGuestIdentity.uid
              ? { ...p, pairedWearable: updatedWearable, updatedAt: new Date().toISOString() }
              : p
          ),
        }));
      } else if (authUser) {
        await updateDoc(doc(db, 'publicProfiles', authUser.uid), {
          pairedWearable: updatedWearable,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    };

  // Ensure active Member is present in the localStorage Escalation Registry
  useEffect(() => {
    if (!exposedMyProfile || exposedMyProfile.role !== 'member') return;
    const uid = exposedMyProfile.uid;
    const currentReg = loadEscalationRegistry(true);
    if (currentReg[uid]) return;
    const nowIso = new Date().toISOString();
    const seeded: MemberEscalationRecord = {
      uid,
      memberName: exposedMyProfile.displayName,
      optInConsent: Boolean(exposedMyConsent?.welfareOptInConsent ?? exposedMyIntake?.welfareOptInConsent),
      trustedAllyName:
        exposedMyConsent?.trustedAllyName ||
        exposedMyIntake?.trustedAllyName ||
        exposedMyConsent?.supportContactName ||
        exposedMyConsent?.guardianName ||
        'Trusted Ally',
      trustedAllyPhone:
        exposedMyConsent?.trustedAllyPhone ||
        exposedMyIntake?.trustedAllyPhone ||
        exposedMyConsent?.supportContactPhone ||
        exposedMySafety?.emergencyPhone ||
        '',
      assignedClinicianId: exposedMyProfile.assignedDoctorId || '',
      assignedClinicianName:
        exposedMyConsent?.assignedClinicianName ||
        exposedMyIntake?.assignedClinicianName ||
        'Dr. Sharma',
      welfareResponderUnit:
        exposedMyConsent?.welfareResponderUnit ||
        exposedMyIntake?.welfareResponderUnit ||
        'Local Community Welfare / 112 Response Desk',
      assignedSupervisorId: exposedMyProfile.assignedSupervisorId || '',
      registeredAddress:
        exposedMyConsent?.registeredWelfareAddress ||
        exposedMySafety?.homeAddress ||
        exposedMyIntake?.homeAddress ||
        '',
      lastCheckInAtIso: nowIso,
      simulatedElapsedHours: 0,
      stage: 'NONE',
      welfareAlertStatus: 'NONE',
      welfareAlertTrigger: STAGE_3_TRIGGER_TEXT,
      updatedAtIso: nowIso,
    };
    const nextReg = { ...currentReg, [uid]: seeded };
    saveEscalationRegistry(nextReg);
    setEscalationRegistry(nextReg);
  }, [
    exposedMyProfile?.uid,
    exposedMyProfile?.role,
    exposedMyProfile?.displayName,
    exposedMyConsent?.welfareOptInConsent,
    exposedMySafety?.homeAddress,
  ]);

  const myEscalation = useMemo<MemberEscalationRecord | null>(() => {
    if (!exposedMyProfile || exposedMyProfile.role !== 'member') return null;
    const rec = escalationRegistry[exposedMyProfile.uid];
    if (!rec) return null;
    return evaluateRecordTimeline(rec);
  }, [exposedMyProfile?.uid, exposedMyProfile?.role, escalationRegistry]);

  const stage2DoctorOverdueMembers = useMemo<MemberEscalationRecord[]>(() => {
    return Object.values(escalationRegistry)
      .map(evaluateRecordTimeline)
      .filter((r) => {
        const hrs = computeEffectiveElapsedHours(r);
        return hrs >= 44 && (r.stage === 'STAGE_2_ALLY_DOCTOR' || r.stage === 'STAGE_3_WELFARE_ALERT');
      });
  }, [escalationRegistry]);

  const stage3PoliceAlerts = useMemo<Stage3WelfareAlertView[]>(() => {
    const byUser = new Map<string, Stage3WelfareAlertView>();
    for (const raw of Object.values(escalationRegistry)) {
      const rec = evaluateRecordTimeline(raw);
      if (
        rec.stage === 'STAGE_3_WELFARE_ALERT' &&
        rec.optInConsent &&
        (rec.welfareAlertStatus === 'ACTIVE' || rec.welfareAlertStatus === 'DISPATCHED')
      ) {
        const allyContact = [rec.trustedAllyName, rec.trustedAllyPhone]
          .filter((x) => Boolean(x && x.trim()))
          .join(' · ');
        byUser.set(rec.uid, {
          id: `stage3_${rec.uid}`,
          targetUserId: rec.uid,
          targetUserName: rec.memberName,
          registeredAddress: rec.registeredAddress || 'Registered address on file',
          trustedAllyContact: allyContact || 'Trusted Ally on file',
          optInAuthorized: true,
          alertLabel: STAGE_3_TRIGGER_TEXT,
          status: rec.welfareAlertStatus === 'DISPATCHED' ? 'DISPATCHED' : 'ACTIVE',
          welfareResponderUnit:
            rec.welfareResponderUnit || 'Local Community Welfare / 112 Response Desk',
          elapsedHours: computeEffectiveElapsedHours(rec),
          dispatchedAtIso: rec.dispatchedAtIso,
          allyCallLoggedAtIso: rec.allyCallLoggedAtIso,
          stage3TriggeredAtIso: rec.stage3TriggeredAtIso,
          source: 'local',
        });
      }
    }

    if (guestRole === null) {
      for (const a of exposedPoliceEmergencyAlerts) {
        if (
          a.triggeredBy === 'STAGE_3_48H_OPT_IN' &&
          a.optInAuthorized === true &&
          (a.status === 'ACTIVE' || a.status === 'DISPATCHED') &&
          !byUser.has(a.targetUserId)
        ) {
          byUser.set(a.targetUserId, {
            id: a.id,
            targetUserId: a.targetUserId,
            targetUserName: a.targetUserName,
            registeredAddress: a.registeredAddress || 'Registered address on file',
            trustedAllyContact: a.trustedAllyContact || 'Trusted Ally on file',
            optInAuthorized: true,
            alertLabel: STAGE_3_TRIGGER_TEXT,
            status: a.status === 'DISPATCHED' ? 'DISPATCHED' : 'ACTIVE',
            welfareResponderUnit: 'Local Community Welfare / 112 Response Desk',
            elapsedHours: 48,
            source: 'firestore',
          });
        }
      }
    }

    return Array.from(byUser.values());
  }, [escalationRegistry, exposedPoliceEmergencyAlerts, guestRole]);

  const connectSolaceBotSerial = async () => {
    return solaceSerialBridge.connect();
  };

  const disconnectSolaceBotSerial = async () => {
    await solaceSerialBridge.disconnect();
  };

  const saveWelfareOptInConfig: SolaceContextValue['saveWelfareOptInConfig'] = async (
    config
  ) => {
    if (!exposedMyProfile) return;
    const uid = exposedMyProfile.uid;
    const nowIso = new Date().toISOString();
    const cleanAllyName = config.trustedAllyName.trim().slice(0, 80);
    const cleanAllyPhone = config.trustedAllyPhone.trim().slice(0, 32);
    const cleanClinician =
      config.assignedClinicianName.trim().slice(0, 80) || 'Dr. Sharma';
    const cleanUnit =
      config.welfareResponderUnit.trim().slice(0, 120) ||
      'Local Community Welfare / 112 Response Desk';
    const cleanAddress = config.registeredAddress.trim().slice(0, 300);

    const currentReg = loadEscalationRegistry(true);
    const prevRec = currentReg[uid];
    const updatedRec = evaluateRecordTimeline({
      uid,
      memberName: exposedMyProfile.displayName,
      optInConsent: config.optInConsent,
      trustedAllyName: cleanAllyName || 'Trusted Ally',
      trustedAllyPhone: cleanAllyPhone,
      assignedClinicianId: exposedMyProfile.assignedDoctorId || prevRec?.assignedClinicianId || '',
      assignedClinicianName: cleanClinician,
      welfareResponderUnit: cleanUnit,
      assignedSupervisorId:
        exposedMyProfile.assignedSupervisorId || prevRec?.assignedSupervisorId || '',
      registeredAddress: cleanAddress,
      lastCheckInAtIso: prevRec?.lastCheckInAtIso || nowIso,
      simulatedElapsedHours: prevRec?.simulatedElapsedHours ?? 0,
      stage: prevRec?.stage ?? 'NONE',
      welfareAlertStatus: prevRec?.welfareAlertStatus ?? 'NONE',
      welfareAlertTrigger: STAGE_3_TRIGGER_TEXT,
      stage1TriggeredAtIso: prevRec?.stage1TriggeredAtIso,
      stage2TriggeredAtIso: prevRec?.stage2TriggeredAtIso,
      stage3TriggeredAtIso: prevRec?.stage3TriggeredAtIso,
      dispatchedAtIso: prevRec?.dispatchedAtIso,
      allyCallLoggedAtIso: prevRec?.allyCallLoggedAtIso,
      updatedAtIso: nowIso,
    });
    const nextReg = { ...currentReg, [uid]: updatedRec };
    saveEscalationRegistry(nextReg);
    setEscalationRegistry(nextReg);

    if (activeGuestIdentity) {
      setGuestState((prev) => {
        const curConsent = prev.consentSettings[uid];
        return {
          ...prev,
          consentSettings: {
            ...prev.consentSettings,
            [uid]: {
              ...(curConsent || {
                uid,
                sharedDoctorId: exposedMyProfile.assignedDoctorId || 'guest-doctor-1',
                shareTelemetryWithDoctor: true,
                shareSleepWithDoctor: true,
                shareWithdrawalWithDoctor: true,
                shareTriggersWithDoctor: false,
                shareMatWithDoctor: true,
                liveLocationOptIn: true,
                guardianShareMilestones: true,
                guardianShareMoodSummary: false,
                guardianShareHealthSummary: false,
              }),
              welfareOptInConsent: config.optInConsent,
              trustedAllyName: cleanAllyName,
              trustedAllyPhone: cleanAllyPhone,
              assignedClinicianName: cleanClinician,
              welfareResponderUnit: cleanUnit,
              registeredWelfareAddress: cleanAddress,
              guardianName: cleanAllyName || curConsent?.guardianName,
              supportContactName: cleanAllyName || curConsent?.supportContactName,
              supportContactPhone: cleanAllyPhone || curConsent?.supportContactPhone,
              updatedAt: nowIso,
            },
          },
          safetyRecords: prev.safetyRecords.map((s) =>
            s.uid === uid
              ? {
                  ...s,
                  homeAddress: cleanAddress,
                  emergencyPhone: cleanAllyPhone || s.emergencyPhone,
                  inactivityThresholdHours: 48,
                  updatedAt: nowIso,
                }
              : s
          ),
        };
      });
      return;
    }

    if (authUser) {
      try {
        const batch = writeBatch(db);
        const consentRef = doc(db, 'consentSettings', authUser.uid);
        const consentSnap = await getDoc(consentRef);
        const consentPayload = {
          uid: authUser.uid,
          sharedDoctorId: exposedMyProfile.assignedDoctorId || '',
          shareTelemetryWithDoctor: exposedMyConsent?.shareTelemetryWithDoctor ?? false,
          shareSleepWithDoctor: exposedMyConsent?.shareSleepWithDoctor ?? false,
          shareWithdrawalWithDoctor: exposedMyConsent?.shareWithdrawalWithDoctor ?? false,
          shareTriggersWithDoctor: exposedMyConsent?.shareTriggersWithDoctor ?? false,
          shareMatWithDoctor: exposedMyConsent?.shareMatWithDoctor ?? false,
          liveLocationOptIn: exposedMyConsent?.liveLocationOptIn ?? true,
          shareLiveLocationWithDoctor: exposedMyConsent?.shareLiveLocationWithDoctor ?? false,
          shareLiveLocationWithPolice: exposedMyConsent?.shareLiveLocationWithPolice ?? false,
          guardianCrisisShareToDoctor: exposedMyConsent?.guardianCrisisShareToDoctor ?? false,
          guardianCrisisShareToPolice: exposedMyConsent?.guardianCrisisShareToPolice ?? false,
          ...(exposedMyConsent?.guardianCrisisNote ? { guardianCrisisNote: exposedMyConsent.guardianCrisisNote } : {}),
          ...(exposedMyConsent?.guardianCrisisUpdatedAt ? { guardianCrisisUpdatedAt: exposedMyConsent.guardianCrisisUpdatedAt } : {}),
          guardianName: cleanAllyName,
          ...(exposedMyConsent?.guardianEmail ? { guardianEmail: exposedMyConsent.guardianEmail } : {}),
          guardianShareMilestones: exposedMyConsent?.guardianShareMilestones ?? true,
          guardianShareMoodSummary: exposedMyConsent?.guardianShareMoodSummary ?? false,
          guardianShareHealthSummary: exposedMyConsent?.guardianShareHealthSummary ?? false,
          supportContactName: cleanAllyName,
          supportContactPhone: cleanAllyPhone,
          welfareOptInConsent: config.optInConsent,
          trustedAllyName: cleanAllyName,
          trustedAllyPhone: cleanAllyPhone,
          assignedClinicianName: cleanClinician,
          welfareResponderUnit: cleanUnit,
          registeredWelfareAddress: cleanAddress,
          updatedAt: serverTimestamp(),
        };
        if (consentSnap.exists()) {
          batch.update(consentRef, consentPayload);
        } else {
          batch.set(consentRef, { ...consentPayload, createdAt: serverTimestamp() });
        }

        const safetySnap = await getDoc(doc(db, 'userSafety', authUser.uid));
        if (safetySnap.exists()) {
          batch.update(doc(db, 'userSafety', authUser.uid), {
            homeAddress: cleanAddress,
            emergencyPhone: cleanAllyPhone,
            inactivityThresholdHours: 48,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `consentSettings/${authUser.uid}`);
      }
    }
  };

  const simulateInactivityStage: SolaceContextValue['simulateInactivityStage'] = async (
    hours
  ) => {
    if (!exposedMyProfile) return;
    const uid = exposedMyProfile.uid;
    const nowIso = new Date().toISOString();
    const currentReg = loadEscalationRegistry(true);
    const baseRecord: MemberEscalationRecord = currentReg[uid] || {
      uid,
      memberName: exposedMyProfile.displayName,
      optInConsent: Boolean(exposedMyConsent?.welfareOptInConsent),
      trustedAllyName: exposedMyConsent?.trustedAllyName || 'Trusted Ally',
      trustedAllyPhone: exposedMyConsent?.trustedAllyPhone || exposedMySafety?.emergencyPhone || '',
      assignedClinicianId: exposedMyProfile.assignedDoctorId || '',
      assignedClinicianName: exposedMyConsent?.assignedClinicianName || 'Dr. Sharma',
      welfareResponderUnit:
        exposedMyConsent?.welfareResponderUnit ||
        'Local Community Welfare / 112 Response Desk',
      assignedSupervisorId: exposedMyProfile.assignedSupervisorId || '',
      registeredAddress:
        exposedMyConsent?.registeredWelfareAddress || exposedMySafety?.homeAddress || '',
      lastCheckInAtIso: nowIso,
      simulatedElapsedHours: 0,
      stage: 'NONE',
      welfareAlertStatus: 'NONE',
      welfareAlertTrigger: STAGE_3_TRIGGER_TEXT,
      updatedAtIso: nowIso,
    };

    const nextRecord = applySimulatedHoursToRecord(baseRecord, hours);
    const nextReg = { ...currentReg, [uid]: nextRecord };
    saveEscalationRegistry(nextReg);
    setEscalationRegistry(nextReg);

    if (hours === 0) {
      await solaceSerialBridge.sendCommand('STATE:CALM');
    } else if (hours === 26) {
      await solaceSerialBridge.sendCommand('STATE:NUDGE');
    } else if (hours === 44) {
      await solaceSerialBridge.sendCommand('STATE:ALLY_PING');
    } else if (hours === 48 && nextRecord.optInConsent) {
      await solaceSerialBridge.sendCommand('STATE:WELFARE_ALERT');
    }

    if (activeGuestIdentity) {
      setGuestState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.uid === uid
            ? {
                ...p,
                complianceStatus: hours === 0 ? 'VERIFIED SAFE' : 'MISSED PUNCH-IN',
                pendingWelfareMessage:
                  hours === 0
                    ? ''
                    : hours >= 48 && nextRecord.optInConsent
                      ? STAGE_3_TRIGGER_TEXT
                      : '',
                updatedAt: nowIso,
              }
            : p
        ),
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === uid
            ? {
                ...s,
                lastResponseAt:
                  hours === 0
                    ? nowIso
                    : new Date(Date.now() - hours * 3600 * 1000).toISOString(),
                policeDispatchStatus:
                  hours >= 48 && nextRecord.optInConsent ? 'PENDING_CHECK' : 'NONE',
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      return;
    }

    if (authUser && hours === 48 && nextRecord.optInConsent && exposedMyProfile.assignedSupervisorId) {
      const allyContact = [nextRecord.trustedAllyName, nextRecord.trustedAllyPhone]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 120);
      const peaId = sanitizeId(`pea_48h_${authUser.uid}_${Date.now()}`);
      await setDoc(doc(db, 'policeEmergencyAlerts', peaId), {
        targetUserId: authUser.uid,
        targetUserName: exposedMyProfile.displayName,
        assignedSupervisorId: exposedMyProfile.assignedSupervisorId,
        registeredAddress: (nextRecord.registeredAddress || 'Registered address pending').slice(0, 300),
        trustedAllyContact: allyContact || 'Trusted Ally on file',
        optInAuthorized: true,
        alertLabel: STAGE_3_TRIGGER_TEXT,
        status: 'ACTIVE',
        triggeredBy: 'STAGE_3_48H_OPT_IN',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    } else if (authUser && hours === 0) {
      await acknowledgeWelfareCheck();
    }
  };

  const dispatchStage3WelfareCheck: SolaceContextValue['dispatchStage3WelfareCheck'] = async (
    targetUserId,
    alertId
  ) => {
    const nowIso = new Date().toISOString();
    const currentReg = loadEscalationRegistry(true);
    if (currentReg[targetUserId]) {
      const nextReg = {
        ...currentReg,
        [targetUserId]: {
          ...currentReg[targetUserId],
          welfareAlertStatus: 'DISPATCHED' as const,
          dispatchedAtIso: nowIso,
          updatedAtIso: nowIso,
        },
      };
      saveEscalationRegistry(nextReg);
      setEscalationRegistry(nextReg);
    }

    if (guestRole !== null) {
      setGuestState((prev) => ({
        ...prev,
        policeEmergencyAlerts: prev.policeEmergencyAlerts.map((a) =>
          a.targetUserId === targetUserId && a.status === 'ACTIVE'
            ? { ...a, status: 'DISPATCHED', dispatchedAt: nowIso, updatedAt: nowIso }
            : a
        ),
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === targetUserId
            ? { ...s, policeDispatchStatus: 'DISPATCHED', policeDispatchedAt: nowIso, updatedAt: nowIso }
            : s
        ),
      }));
      return;
    }

    if (authUser && alertId && !alertId.startsWith('stage3_')) {
      try {
        await updateDoc(doc(db, 'policeEmergencyAlerts', alertId), {
          status: 'DISPATCHED',
          dispatchedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `policeEmergencyAlerts/${alertId}`);
      }
    }
  };

  const logStage3AllyCall = (targetUserId: string) => {
    const nowIso = new Date().toISOString();
    const currentReg = loadEscalationRegistry(true);
    if (currentReg[targetUserId]) {
      const nextReg = {
        ...currentReg,
        [targetUserId]: {
          ...currentReg[targetUserId],
          allyCallLoggedAtIso: nowIso,
          updatedAtIso: nowIso,
        },
      };
      saveEscalationRegistry(nextReg);
      setEscalationRegistry(nextReg);
    }
  };

  const closeStage3WelfareAlert: SolaceContextValue['closeStage3WelfareAlert'] = async (
    targetUserId,
    alertId
  ) => {
    const nowIso = new Date().toISOString();
    const currentReg = loadEscalationRegistry(true);
    if (currentReg[targetUserId]) {
      const nextReg = {
        ...currentReg,
        [targetUserId]: applySimulatedHoursToRecord(currentReg[targetUserId], 0),
      };
      saveEscalationRegistry(nextReg);
      setEscalationRegistry(nextReg);
    }
    void solaceSerialBridge.sendCommand('STATE:CALM');

    if (guestRole !== null) {
      setGuestState((prev) => ({
        ...prev,
        policeEmergencyAlerts: prev.policeEmergencyAlerts.map((a) =>
          a.targetUserId === targetUserId && (a.status === 'ACTIVE' || a.status === 'DISPATCHED')
            ? { ...a, status: 'COMPLETED', completedAt: nowIso, updatedAt: nowIso }
            : a
        ),
        profiles: prev.profiles.map((p) =>
          p.uid === targetUserId
            ? { ...p, complianceStatus: 'VERIFIED SAFE', pendingWelfareMessage: '', updatedAt: nowIso }
            : p
        ),
        safetyRecords: prev.safetyRecords.map((s) =>
          s.uid === targetUserId
            ? {
                ...s,
                lastActiveAt: nowIso,
                lastResponseAt: nowIso,
                policeDispatchStatus: 'NONE',
                policeDispatchReason: '',
                updatedAt: nowIso,
              }
            : s
        ),
      }));
      return;
    }

    if (authUser && alertId && !alertId.startsWith('stage3_')) {
      try {
        await updateDoc(doc(db, 'policeEmergencyAlerts', alertId), {
          status: 'COMPLETED',
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `policeEmergencyAlerts/${alertId}`);
      }
    }
  };

  const value = useMemo<SolaceContextValue>(
    () => ({
      authReady: exposedAuthReady,
      authUser: exposedAuthUser,
      isAdminUser: exposedIsAdminUser,
      isGuestMode: guestRole !== null,
      guestRole,
      enterGuestMode,
      exitGuestMode,
      myProfile: exposedMyProfile,
      profileLoading: exposedProfileLoading,
      myVerification: exposedMyVerification,
      myIntake: exposedMyIntake,
      allMemberIntakes: exposedAllMemberIntakes,
      liveWearablePacket,
      allVerificationRequests: exposedAllVerificationRequests,
      institutionalCodes: exposedInstitutionalCodes,
      adminUserEmails: exposedAdminUserEmails,
      adminAllPunchIns: exposedAdminAllPunchIns,
      adminAllRiskAlerts: exposedAdminAllRiskAlerts,
      adminAllWelfareChecks: exposedAdminAllWelfareChecks,
      adminAllSessionNotes: exposedAdminAllSessionNotes,
      adminAllSafetyRecords: exposedAdminAllSafetyRecords,
      allProfiles: exposedAllProfiles,
      posts: exposedPosts,
      likedPostIds: exposedLikedPostIds,
      groups: exposedGroups,
      joinedGroupIds: exposedJoinedGroupIds,
      directChats: exposedDirectChats,
      punchIns: exposedPunchIns,
      riskAlerts: exposedRiskAlerts,
      welfareChecks: exposedWelfareChecks,
      sessionNotes: exposedSessionNotes,
      completedQuestIds: exposedCompletedQuestIds,
      questStreak: exposedQuestStreak,
      coachHistory,
      mySafety: exposedMySafety,
      familySafetyRecords: exposedFamilySafetyRecords,
      supervisedSafetyRecords: exposedSupervisedSafetyRecords,
      policeSharedLocations: exposedPoliceSharedLocations,
      myRecoveryPlan: exposedMyRecoveryPlan,
      anonymousReports: exposedAnonymousReports,
      myConsent: exposedMyConsent,
      patientConsents: exposedPatientConsents,
      biometricLogs: exposedBiometricLogs,
      withdrawalLogs: exposedWithdrawalLogs,
      highRiskZones: exposedHighRiskZones,
      triggerJournals: exposedTriggerJournals,
      matMedications: exposedMatMedications,
      policeRoster: exposedPoliceRoster,
      policeEmergencyAlerts: exposedPoliceEmergencyAlerts,
      escalationRegistry,
      myEscalation,
      stage2DoctorOverdueMembers,
      stage3PoliceAlerts,
      serialStatus,
      locationStatus: guestRole === 'member' ? 'active' : locationStatus,
      locationError: guestRole === 'member' ? null : locationError,
      signInWithGoogle,
      signOutUser,
      createMemberProfile,
      verifySecretCodeForPortal,
      submitCredentialProof,
      reviewVerificationRequest,
      setUserAccountStatus,
      createInstitutionalCode,
      toggleInstitutionalCode,
      deleteInstitutionalCode,
      activateApprovedRole,
      assignCareTeamMember: handleAssignCareTeamMember,
      submitPunchIn: handleSubmitPunchIn,
      toggleQuest: handleToggleQuest,
      createPost: handleCreatePost,
      togglePostLike: handleTogglePostLike,
      addPostComment: handleAddPostComment,
      subscribePostComments: handleSubscribePostComments,
      createGroup: handleCreateGroup,
      toggleGroupMembership: handleToggleGroupMembership,
      subscribeGroupMessages: handleSubscribeGroupMessages,
      sendGroupMessage: handleSendGroupMessage,
      openOrCreateDirectChat: handleOpenOrCreateDirectChat,
      subscribeDirectMessages: handleSubscribeDirectMessages,
      sendDirectMessage: handleSendDirectMessage,
      triggerToughMomentEscalation: handleTriggerToughMomentEscalation,
      triggerDeviceGuardAlert: handleTriggerDeviceGuardAlert,
      resolveAlert: handleResolveAlert,
      sendWelfareCheck: handleSendWelfareCheck,
      acknowledgeWelfareCheck: handleAcknowledgeWelfareCheck,
      addSessionNote: handleAddSessionNote,
      appendCoachTurn,
      clearCoachHistory,
      refreshLiveLocation,
      saveSafetyProfile: handleSaveSafetyProfile,
      confirmPresenceSafe: handleAcknowledgeWelfareCheck,
      dispatchPoliceWelfareCheck: handleDispatchPoliceWelfareCheck,
      triggerPoliceEmergencyCheck: handleTriggerPoliceEmergencyCheck,
      completePoliceEmergencyCheck: handleCompletePoliceEmergencyCheck,
      saveRecoveryPlan: handleSaveRecoveryPlan,
      toggleRecoveryMilestone: handleToggleRecoveryMilestone,
      submitAnonymousPoliceReport: handleSubmitAnonymousPoliceReport,
      markPoliceReportReviewed: handleMarkPoliceReportReviewed,
      updateConsentSettings: handleUpdateConsentSettings,
      updateGuardianCrisisLocationShare,
      logBiometricSnapshot: handleLogBiometricSnapshot,
      triggerOverdoseEmergencyAlert: handleTriggerOverdoseEmergencyAlert,
      logWithdrawalSymptom: handleLogWithdrawalSymptom,
      addHighRiskZone: handleAddHighRiskZone,
      deleteHighRiskZone: handleDeleteHighRiskZone,
      logTriggerEntry: handleLogTriggerEntry,
      addMatMedication: handleAddMatMedication,
      updateMatMedicationStatus: handleUpdateMatMedicationStatus,
      deleteMatMedication: handleDeleteMatMedication,
      performGentleRestart: handlePerformGentleRestart,
      shareCheckInLocationOnce: handleShareCheckInLocationOnce,
      pairBluetoothWearable: handlePairBluetoothWearable,
      disconnectBluetoothWearable: handleDisconnectBluetoothWearable,
      syncBluetoothTelemetryNow: handleSyncBluetoothTelemetryNow,
      connectSolaceBotSerial,
      disconnectSolaceBotSerial,
      saveWelfareOptInConfig,
      simulateInactivityStage,
      dispatchStage3WelfareCheck,
      logStage3AllyCall,
      closeStage3WelfareAlert,
    }),
    [
      exposedAuthReady,
      exposedAuthUser,
      exposedIsAdminUser,
      guestRole,
      exposedMyProfile,
      exposedProfileLoading,
      exposedMyVerification,
      exposedMyIntake,
      exposedAllMemberIntakes,
      liveWearablePacket,
      exposedAllVerificationRequests,
      exposedInstitutionalCodes,
      exposedAdminUserEmails,
      exposedAdminAllPunchIns,
      exposedAdminAllRiskAlerts,
      exposedAdminAllWelfareChecks,
      exposedAdminAllSessionNotes,
      exposedAdminAllSafetyRecords,
      exposedAllProfiles,
      exposedPosts,
      exposedLikedPostIds,
      exposedGroups,
      exposedJoinedGroupIds,
      exposedDirectChats,
      exposedPunchIns,
      exposedRiskAlerts,
      exposedWelfareChecks,
      exposedSessionNotes,
      exposedCompletedQuestIds,
      exposedQuestStreak,
      coachHistory,
      exposedMySafety,
      exposedFamilySafetyRecords,
      exposedSupervisedSafetyRecords,
      exposedPoliceSharedLocations,
      exposedMyRecoveryPlan,
      exposedAnonymousReports,
      exposedMyConsent,
      exposedPatientConsents,
      exposedBiometricLogs,
      exposedWithdrawalLogs,
      exposedHighRiskZones,
      exposedTriggerJournals,
      exposedMatMedications,
      exposedPoliceRoster,
      exposedPoliceEmergencyAlerts,
      escalationRegistry,
      myEscalation,
      stage2DoctorOverdueMembers,
      stage3PoliceAlerts,
      serialStatus,
      locationStatus,
      locationError,
      guestState,
    ]
  );

  return <SolaceContext.Provider value={value}>{children}</SolaceContext.Provider>;
}

export function useSolace() {
  const ctx = useContext(SolaceContext);
  if (!ctx) throw new Error('useSolace must be used within SolaceProvider');
  return ctx;
}
