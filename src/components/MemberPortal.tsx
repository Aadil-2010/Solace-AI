import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bell,
  Bluetooth,
  CheckCircle2,
  ClipboardList,
  Clock,
  Compass,
  Cpu,
  Flame,
  Gamepad2,
  Headphones,
  MapPin,
  MessageCircle,
  MessageSquareHeart,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  Usb,
  UserCheck,
  Users,
  QrCode,
} from 'lucide-react';
import {
  WELLNESS_QUESTS,
  formatFirestoreTime,
  useSolace,
} from '../store/solaceStore';
import { solaceAudio } from '../utils/audioEngine';
import { resolveBcp47Language } from '../utils/voiceEngine';
import { WORLD_LANGUAGES_A_TO_Z } from '../lib/worldLanguages';
import { computePersonalRelapseRiskInsight } from '../lib/clinicalTelemetry';
import {
  OPT_IN_CONSENT_STATEMENT,
  computeEffectiveElapsedHours,
} from '../lib/welfareEscalation';
import { CareBiometricsHub } from './CareBiometricsHub';
import { CbtReframerModal } from './CbtReframerModal';
import { EmergencyQrModal } from './EmergencyQrModal';
import { MobileWidgetsModal } from './MobileWidgetsModal';
import { Solace3dCompanion, SolaceBirdIllustration } from './Solace3dCompanion';
import { CommunityHub } from './CommunityHub';
import { MindfulnessTab } from './MindfulnessTab';
import { RecoveryPlanView } from './RecoveryPlanView';
import { ComplianceStatusLabel } from './SolaceBrand';
import { SolarDriftGame } from './SolarDriftGame';
import {
  FireflyBreathGame,
  HorizonMatchGame,
  ZenStoneGame,
} from './WellnessGames';

export type MemberTab = 'home' | 'care' | 'plan' | 'mindfulness' | 'quests' | 'community';

interface MemberPortalProps {
  activeTab: MemberTab;
  onChangeTab: (tab: MemberTab) => void;
  onOpenToughMoment: (banner?: string) => void;
  onOpenDeviceGuard: () => void;
  onOpenAiDrawer: () => void;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type ActiveGameId =
  | 'solar-drift'
  | 'zen-stones'
  | 'horizon-match'
  | 'firefly-breath'
  | null;

function extractTimestampMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function MemberPortal({
  activeTab,
  onChangeTab,
  onOpenToughMoment,
  onOpenDeviceGuard,
  onOpenAiDrawer,
}: MemberPortalProps) {
  const {
    authUser,
    myProfile,
    allProfiles,
    punchIns,
    completedQuestIds,
    questStreak,
    mySafety,
    myConsent,
    myRecoveryPlan,
    liveWearablePacket,
    biometricLogs,
    withdrawalLogs,
    triggerJournals,
    matMedications,
    myEscalation,
    serialStatus,
    locationStatus,
    locationError,
    submitPunchIn,
    toggleQuest,
    assignCareTeamMember,
    confirmPresenceSafe,
    refreshLiveLocation,
    shareCheckInLocationOnce,
    connectSolaceBotSerial,
    disconnectSolaceBotSerial,
    saveWelfareOptInConfig,
    simulateInactivityStage,
    updateConsentSettings,
    submitAnonymousPoliceReport,
  } = useSolace();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
  }, [activeTab]);

  // Daily Punch-In State
  const [mood, setMood] = useState(7);
  const [craving, setCraving] = useState(3);
  const [journalText, setJournalText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [punchInLanguage, setPunchInLanguage] = useState('auto');
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [punchInSaved, setPunchInSaved] = useState(false);
  const [submittingPunchIn, setSubmittingPunchIn] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Countdown Timer to next 24h punch-in
  const [countdownLabel, setCountdownLabel] = useState('Ready now');

  // Quests & Games Modals
  const [activeGame, setActiveGame] = useState<ActiveGameId>(null);
  const [showCbtModal, setShowCbtModal] = useState(false);

  // Care team assignment feedback
  const [assigningRole, setAssigningRole] = useState<'doctor' | null>(null);

  // Opt-In 48-Hour Welfare Safety & Consent Form State
  const [optInConsent, setOptInConsent] = useState(true);
  const [trustedAllyName, setTrustedAllyName] = useState('');
  const [trustedAllyPhone, setTrustedAllyPhone] = useState('');
  const [assignedClinicianName, setAssignedClinicianName] = useState('Dr. Sharma');
  const [welfareResponderUnit, setWelfareResponderUnit] = useState(
    'Local Community Welfare / 112 Response Desk'
  );
  const [registeredAddress, setRegisteredAddress] = useState('');
  const [savingSafety, setSavingSafety] = useState(false);
  const [safetySavedFlash, setSafetySavedFlash] = useState(false);
  const [simulatingHours, setSimulatingHours] = useState<0 | 26 | 44 | 48 | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [checkInSharedMsg, setCheckInSharedMsg] = useState<string | null>(null);
  const [showEmergencyQrModal, setShowEmergencyQrModal] = useState(false);
  const [showSolaceBirdModal, setShowSolaceBirdModal] = useState(false);
  const [showWidgetsModal, setShowWidgetsModal] = useState(false);

  // Handle Android / iPhone home screen widget & app shortcut deep links
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action === 'solace-bird') {
      setShowSolaceBirdModal(true);
    } else if (action === 'calm') {
      onOpenToughMoment('Opened directly from your Home Screen Calm Widget.');
    } else if (action === 'checkin') {
      onChangeTab('home');
    }
    if (action) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [onChangeTab, onOpenToughMoment]);

  useEffect(() => {
    setOptInConsent(
      myEscalation?.optInConsent ?? myConsent?.welfareOptInConsent ?? true
    );
    setTrustedAllyName(
      myEscalation?.trustedAllyName ||
        myConsent?.trustedAllyName ||
        myConsent?.supportContactName ||
        myConsent?.guardianName ||
        ''
    );
    setTrustedAllyPhone(
      myEscalation?.trustedAllyPhone ||
        myConsent?.trustedAllyPhone ||
        myConsent?.supportContactPhone ||
        mySafety?.emergencyPhone ||
        ''
    );
    setAssignedClinicianName(
      myEscalation?.assignedClinicianName ||
        myConsent?.assignedClinicianName ||
        'Dr. Sharma'
    );
    setWelfareResponderUnit(
      myEscalation?.welfareResponderUnit ||
        myConsent?.welfareResponderUnit ||
        'Local Community Welfare / 112 Response Desk'
    );
    setRegisteredAddress(
      myEscalation?.registeredAddress ||
        myConsent?.registeredWelfareAddress ||
        mySafety?.homeAddress ||
        ''
    );
  }, [
    myEscalation?.optInConsent,
    myEscalation?.trustedAllyName,
    myEscalation?.trustedAllyPhone,
    myEscalation?.assignedClinicianName,
    myEscalation?.welfareResponderUnit,
    myEscalation?.registeredAddress,
    myConsent?.welfareOptInConsent,
    myConsent?.trustedAllyName,
    myConsent?.trustedAllyPhone,
    myConsent?.assignedClinicianName,
    myConsent?.welfareResponderUnit,
    myConsent?.registeredWelfareAddress,
    mySafety?.homeAddress,
    mySafety?.emergencyPhone,
  ]);

  const myPunchIns = useMemo(
    () => punchIns.filter((p) => p.userId === authUser?.uid),
    [punchIns, authUser?.uid]
  );

  const latestPunchIn = myPunchIns[myPunchIns.length - 1];

  const myBiometrics = useMemo(
    () => biometricLogs.filter((b) => b.userId === authUser?.uid),
    [biometricLogs, authUser?.uid]
  );
  const latestBiometric = myBiometrics[myBiometrics.length - 1] ?? null;
  const personalInsight = useMemo(
    () =>
      computePersonalRelapseRiskInsight({
        latestBiometric,
        latestWithdrawal: withdrawalLogs[withdrawalLogs.length - 1] ?? null,
        matMedications: matMedications.filter((m) => m.userId === authUser?.uid),
        recentTriggers: triggerJournals.filter((t) => t.userId === authUser?.uid),
        latestPunchIn,
      }),
    [
      latestBiometric,
      withdrawalLogs,
      matMedications,
      triggerJournals,
      authUser?.uid,
      latestPunchIn,
    ]
  );

  useEffect(() => {
    const latestMs = extractTimestampMs(latestPunchIn?.createdAt);
    if (!latestMs) {
      setCountdownLabel('Due today');
      return;
    }

    const deadlineMs = latestMs + 24 * 60 * 60 * 1000;
    const updateTimer = () => {
      const diff = Math.max(0, deadlineMs - Date.now());
      if (diff === 0) {
        setCountdownLabel('Due now');
        return;
      }
      const hrs = Math.floor(diff / 3600000)
        .toString()
        .padStart(2, '0');
      const mins = Math.floor((diff % 3600000) / 60000)
        .toString()
        .padStart(2, '0');
      const secs = Math.floor((diff % 60000) / 1000)
        .toString()
        .padStart(2, '0');
      setCountdownLabel(`${hrs}:${mins}:${secs}`);
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(id);
  }, [latestPunchIn?.createdAt]);

  const toggleVoiceJournal = () => {
    setSpeechNotice(null);
    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setSpeechNotice(
        'Browser speech recognition is unavailable here—type your reflection directly below.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = resolveBcp47Language(punchInLanguage);
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) transcript += item + ' ';
        }
        setJournalText(transcript.trim());
      };
      rec.onerror = () => {
        setIsRecording(false);
        setSpeechNotice('Microphone access paused. You can edit or type your note below.');
      };
      rec.onend = () => {
        setIsRecording(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      setIsRecording(false);
      setSpeechNotice('Unable to start microphone transcription. Please type below.');
    }
  };

  const handlePunchInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPunchIn) return;
    setSubmittingPunchIn(true);
    try {
      await submitPunchIn(mood, craving, journalText);
      solaceAudio.playSoftChime(528);
      setPunchInSaved(true);
      setJournalText('');
      window.setTimeout(() => setPunchInSaved(false), 3500);
    } finally {
      setSubmittingPunchIn(false);
    }
  };

  const launchQuest = (quest: (typeof WELLNESS_QUESTS)[number]) => {
    if (quest.type === 'game' && quest.gameId) {
      setActiveGame(quest.gameId);
    } else if (quest.type === 'cbt') {
      setShowCbtModal(true);
    } else {
      void toggleQuest(quest.id);
      solaceAudio.playSoftChime(587);
    }
  };

  const completeQuestIfPending = (questId: string) => {
    if (!completedQuestIds.includes(questId)) {
      void toggleQuest(questId);
    }
  };

  const verifiedDoctors = useMemo(
    () => allProfiles.filter((p) => p.role === 'doctor' && p.verified),
    [allProfiles]
  );

  const assignedDoctor = verifiedDoctors.find(
    (d) => d.uid === myProfile?.assignedDoctorId
  );

  const handleAssignCareTeam = async (targetUid: string) => {
    if (!targetUid) return;
    setAssigningRole('doctor');
    try {
      await assignCareTeamMember('doctor', targetUid);
      solaceAudio.playSoftChime(587);
    } finally {
      setAssigningRole(null);
    }
  };

  const handleSaveWelfareConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSafety) return;
    setSavingSafety(true);
    try {
      await saveWelfareOptInConfig({
        optInConsent,
        trustedAllyName,
        trustedAllyPhone,
        assignedClinicianName,
        welfareResponderUnit,
        registeredAddress,
      });
      solaceAudio.playSoftChime(587);
      setSafetySavedFlash(true);
      window.setTimeout(() => setSafetySavedFlash(false), 3200);
    } finally {
      setSavingSafety(false);
    }
  };

  const handleSimulateClock = async (hours: 0 | 26 | 44 | 48) => {
    if (simulatingHours !== null) return;
    setSimulatingHours(hours);
    setDemoNotice(null);
    try {
      await simulateInactivityStage(hours);
      solaceAudio.playSoftChime(hours === 0 ? 587 : 440);
      if (hours === 0) {
        setDemoNotice('Clock reset · Check-in verified safe (STATE:CALM).');
      } else if (hours === 26) {
        setDemoNotice(
          'Stage 1 (24–36h) active · Gentle amber nudge banner + STATE:NUDGE queued.'
        );
      } else if (hours === 44) {
        setDemoNotice(
          'Stage 2 (Hour 44) active · Trusted Ally & Dr. Sharma notified.'
        );
      } else if (hours === 48) {
        setDemoNotice(
          optInConsent
            ? 'Stage 3 (Hour 48) active · Minimal 4-field Welfare Alert dispatched to designated Responder Unit.'
            : '48h elapsed with Opt-In toggled OFF · Emergency dispatch remains paused.'
        );
      }
    } finally {
      setSimulatingHours(null);
    }
  };

  const effectiveElapsedHours = myEscalation
    ? computeEffectiveElapsedHours(myEscalation)
    : 0;
  const escalationStage = myEscalation?.stage ?? 'NONE';

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      {/* 3-Step Inactivity Escalation Ladder Live Banners */}
      <AnimatePresence>
        {escalationStage === 'STAGE_1_NUDGE' && (
          <motion.div
            key="banner-stage-1"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#B45309]">
                <Bell className="w-4 h-4 text-[#F59E0B]" />
                <span>Stage 1 (Hours 24–36) · Gentle Wellness Nudge</span>
                <span className="font-mono-tabular px-2 py-0.5 rounded-full bg-amber-100 text-[#92400E]">
                  Solace Bot: STATE:NUDGE
                </span>
              </div>
              <p className="text-sm font-medium text-[#1F2937]">
                Haven&apos;t seen you today — tap to check in. Your clinician and welfare responder have not been alerted.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleSimulateClock(0);
                void confirmPresenceSafe();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              Tap to Check In Safe
            </button>
          </motion.div>
        )}

        {escalationStage === 'STAGE_2_ALLY_DOCTOR' && (
          <motion.div
            key="banner-stage-2"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl border border-orange-300 bg-orange-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#EA580C]">
                <Phone className="w-4 h-4" />
                <span>Stage 2 (Hour 44) · Trusted Ally &amp; Clinician Ping</span>
              </div>
              <p className="text-sm text-[#1F2937]">
                Member check-in overdue by 44h — outreach recommended.{' '}
                <strong>{myEscalation?.trustedAllyName || 'Trusted Ally'}</strong> &amp;{' '}
                <strong>{myEscalation?.assignedClinicianName || 'Dr. Sharma'}</strong> have been pinged.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleSimulateClock(0);
                void confirmPresenceSafe();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              I Am Safe · Punch In Now
            </button>
          </motion.div>
        )}

        {(escalationStage === 'STAGE_3_WELFARE_ALERT' ||
          Boolean(myProfile?.pendingWelfareMessage)) && (
          <motion.div
            key="banner-stage-3"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl border border-red-300 bg-red-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#DC2626] inline-flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                <span>Stage 3 (Hour 48) · Opt-In Minimal Welfare Check Dispatched</span>
              </p>
              <p className="text-sm text-[#1F2937]">
                {myProfile?.pendingWelfareMessage ||
                  'Unverified 48-Hour Wellness Check-In — Opt-In Authorized.'}{' '}
                Only your Name, Registered Address, and Trusted Ally contact were shared (zero medical or biometric data).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleSimulateClock(0);
                void confirmPresenceSafe();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              I Am Safe · Punch In Now
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {/* TAB: WEARABLE VITALS, TOOLKIT & CONSENT */}
        {activeTab === 'care' && (
          <motion.div
            key="tab-care"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <CareBiometricsHub
              onOpenToughMoment={onOpenToughMoment}
              onOpenAiDrawer={onOpenAiDrawer}
            />
          </motion.div>
        )}

        {/* TAB: PERSONALISED RECOVERY PLAN */}
        {activeTab === 'plan' && (
          <motion.div
            key="tab-plan"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <RecoveryPlanView onOpenAiCoach={onOpenAiDrawer} />
          </motion.div>
        )}

        {/* TAB: MINDFULNESS */}
        {activeTab === 'mindfulness' && (
          <motion.div
            key="tab-mindfulness"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <MindfulnessTab onOpenToughMoment={onOpenToughMoment} />
          </motion.div>
        )}

        {/* TAB: COMMUNITY */}
        {activeTab === 'community' && (
          <motion.div
            key="tab-community"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <CommunityHub />
          </motion.div>
        )}

        {/* TAB: QUESTS & WELLNESS GAMES */}
        {activeTab === 'quests' && (
          <motion.div
            key="tab-quests"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#EA580C]">
                  Daily Dopamine Reset &amp; Craving Relief Games
                </p>
                <h2 className="font-display text-2xl font-bold text-[#1F2937]">
                  Healthy Replacement Quests
                </h2>
              </div>
              <div className="flex items-center gap-4 text-xs text-gray-500 font-mono-tabular">
                <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                  <Flame className="w-3.5 h-3.5 text-[#F59E0B]" />
                  {questStreak}d streak
                </span>
                <span>
                  {completedQuestIds.length} of {WELLNESS_QUESTS.length} completed today
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {WELLNESS_QUESTS.map((quest, index) => {
                const done = completedQuestIds.includes(quest.id);
                return (
                  <motion.div
                    key={quest.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.04 }}
                    className="bg-white rounded-2xl border border-[#F3F4F6] hover:border-amber-200 p-5 flex flex-col justify-between gap-4 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <span className="font-mono-tabular">{quest.durationLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {quest.type === 'game'
                            ? 'Interactive Wellness Game'
                            : quest.type === 'cbt'
                              ? 'Guided CBT Reset'
                              : 'Daily Habit'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#1F2937]">
                        {quest.title}
                      </h3>
                      <p className="text-sm text-gray-600 leading-relaxed">
                        {quest.subtitle}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-[#F3F4F6]">
                      <span
                        className={`text-xs font-medium ${
                          done ? 'text-emerald-700' : 'text-gray-500'
                        }`}
                      >
                        {done ? 'Completed today' : 'Ready when you are'}
                      </span>
                      {quest.type === 'game' ? (
                        <button
                          type="button"
                          onClick={() => launchQuest(quest)}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Gamepad2 className="w-4 h-4" />
                          <span>{done ? 'Play Again' : 'Play Wellness Game'}</span>
                        </button>
                      ) : quest.type === 'cbt' ? (
                        <button
                          type="button"
                          onClick={() => launchQuest(quest)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                            done
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-[#EA580C] hover:bg-[#C2410C] text-white'
                          }`}
                        >
                          <Compass className="w-4 h-4" />
                          <span>{done ? 'Reframe Again' : 'Start 3-Step CBT'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => launchQuest(quest)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                            done
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-[#1F2937]'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{done ? 'Done' : 'Mark Complete'}</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* TAB: HOME */}
        {activeTab === 'home' && (
          <motion.div
            key="tab-home"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-5"
          >
            {/* Solace Bird Recovery Companion Card */}
            <section className="bg-slate-900 rounded-3xl border border-slate-800 p-6 sm:p-7 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex flex-col sm:flex-row items-center gap-5 max-w-2xl text-center sm:text-left">
                <div className="shrink-0 rounded-2xl bg-slate-950/90 border border-slate-800 p-2">
                  <SolaceBirdIllustration
                    mood={escalationStage === 'STAGE_1_NUDGE' ? 'nudge' : 'celebrate'}
                    darkSurface
                    className="w-24 h-24 sm:w-28 sm:h-28"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-slate-300">
                    <span className="font-semibold text-orange-300">Solace Bird</span>
                    <span aria-hidden="true">·</span>
                    <span>Daily Recovery Companion</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-amber-300">
                      Day {myProfile?.sobrietyDays ?? 1} Streak
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-balance">
                    Talk to Solace Bird
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Protect your daily streak with gentle check-in reminders, one-on-one voice and text support during cravings, and anonymous drug source reporting to your local police line.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    solaceAudio.playSoftChime(659);
                    setShowSolaceBirdModal(true);
                  }}
                  className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Talk to Solace Bird</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    solaceAudio.playSoftChime(587);
                    setShowWidgetsModal(true);
                  }}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Smartphone className="w-4 h-4 text-amber-300" />
                  <span>Phone Widgets</span>
                </button>
              </div>
            </section>

            {/* Ultra-Accessible Support & One-Tap "I'm Struggling" Bar */}
            <section
              aria-label="Immediate Crisis Helpline Bar"
              className="bg-white rounded-2xl border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1F2937]">
                    Feeling a craving spike or overwhelmed?
                  </p>
                  <p className="text-xs text-gray-500">
                    One-tap user-initiated support · 24×7 Tele-MANAS (14416) &amp; Grounding
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenToughMoment()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquareHeart className="w-4 h-4" />
                  <span>I&apos;m Struggling · Get Support</span>
                </button>
                {myConsent?.supportContactPhone ? (
                  <a
                    href={`tel:${myConsent.supportContactPhone}`}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold inline-flex items-center gap-2"
                  >
                    <PhoneCall className="w-4 h-4" />
                    <span>Call {myConsent.supportContactName || 'Sponsor'}</span>
                  </a>
                ) : (
                  <a
                    href="tel:14416"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold inline-flex items-center gap-2"
                  >
                    <PhoneCall className="w-4 h-4" />
                    <span>Call Tele-MANAS 14416</span>
                  </a>
                )}
              </div>
            </section>

            {/* On-Device Predictive Early-Warning Nudge (Shown to Member First) */}
            {personalInsight.band !== 'LOW' && (
              <section className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#EA580C] inline-flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5" />
                    <span>
                      Early Check-In ({personalInsight.score}/100): {personalInsight.predictionWindow}
                    </span>
                  </p>
                  <p className="text-xs text-gray-700">
                    {personalInsight.explainableHeadline} — shown privately to you first.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeTab('care')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
                >
                  Open Bluetooth Vitals
                </button>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Column */}
            <div className="lg:col-span-8 space-y-6">
              {/* Daily Safety Punch-In Card */}
              <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
                      <span>Day {myProfile?.sobrietyDays ?? 1} Steady</span>
                      <span aria-hidden="true">·</span>
                      <ComplianceStatusLabel
                        status={myProfile?.complianceStatus ?? 'DUE SOON'}
                      />
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#1F2937]">
                      Daily Safety Punch-In
                    </h2>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-gray-500">Next check-in window</p>
                    <p className="font-mono-tabular text-lg font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#F59E0B]" />
                      <span>{countdownLabel}</span>
                    </p>
                  </div>
                </div>

                <form onSubmit={(e) => void handlePunchInSubmit(e)} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-medium text-gray-700">
                        <label htmlFor="mood-slider">Mood Stability</label>
                        <span className="font-mono-tabular text-sm font-semibold text-[#1F2937]">
                          {mood} / 10
                        </span>
                      </div>
                      <input
                        id="mood-slider"
                        type="range"
                        min={1}
                        max={10}
                        value={mood}
                        onChange={(e) => setMood(Number(e.target.value))}
                        className="w-full solace-slider"
                      />
                      <div className="flex justify-between text-[11px] text-gray-400">
                        <span>Low</span>
                        <span>Steady</span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-medium text-gray-700">
                        <label htmlFor="craving-slider">Craving Intensity</label>
                        <span className="font-mono-tabular text-sm font-semibold text-[#EA580C]">
                          {craving} / 10
                        </span>
                      </div>
                      <input
                        id="craving-slider"
                        type="range"
                        min={1}
                        max={10}
                        value={craving}
                        onChange={(e) => setCraving(Number(e.target.value))}
                        className="w-full solace-slider"
                      />
                      <div className="flex justify-between text-[11px] text-gray-400">
                        <span>Calm</span>
                        <span>Intense</span>
                      </div>
                    </div>
                  </div>

                  {/* Voice-Note Mood Journal */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="voice-journal-text"
                        className="text-xs font-medium text-gray-700"
                      >
                        Voice-Note Mood Journal
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={punchInLanguage}
                          onChange={(e) => setPunchInLanguage(e.target.value)}
                          aria-label="Voice journal language A to Z"
                          className="h-[38px] max-w-[190px] px-2.5 rounded-full bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-gray-700 focus:outline-none focus:border-[#EA580C]"
                        >
                          <option value="auto">Auto Language (A–Z)</option>
                          {WORLD_LANGUAGES_A_TO_Z.map((lang) => (
                            <option key={lang.value} value={lang.value}>
                              {lang.name}
                              {lang.nativeName !== lang.name ? ` · ${lang.nativeName}` : ''}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={toggleVoiceJournal}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                            isRecording
                              ? 'bg-orange-50 border-[#EA580C] text-[#EA580C]'
                              : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-700 hover:border-[#EA580C]'
                          }`}
                        >
                          {isRecording ? (
                            <>
                              <MicOff className="w-3.5 h-3.5" />
                              <span>Stop Dictation</span>
                            </>
                          ) : (
                            <>
                              <Mic className="w-3.5 h-3.5 text-[#EA580C]" />
                              <span>Record Voice Note</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <textarea
                      id="voice-journal-text"
                      rows={3}
                      value={journalText}
                      onChange={(e) => setJournalText(e.target.value)}
                      placeholder="Speak or write how today is going..."
                      className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-3.5 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />

                    {speechNotice && (
                      <p className="text-xs text-amber-800">{speechNotice}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {punchInSaved ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Daily punch-in verified safe &amp; saved.</span>
                      </span>
                    ) : (
                      <span className="text-xs text-gray-500">
                        {assignedDoctor
                          ? `Synced securely to ${assignedDoctor.displayName}.`
                          : 'Private to you unless you connect a verified clinician.'}
                      </span>
                    )}

                    <button
                      type="submit"
                      disabled={submittingPunchIn}
                      className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{submittingPunchIn ? 'Saving...' : 'Punch In Safe'}</span>
                    </button>
                  </div>
                </form>

                {myPunchIns.length > 0 && (
                  <div className="pt-4 border-t border-[#F3F4F6] space-y-2">
                    <p className="text-xs font-medium text-gray-500">
                      Recent Check-Ins ({myPunchIns.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {[...myPunchIns]
                        .reverse()
                        .slice(0, 2)
                        .map((entry) => (
                          <div
                            key={entry.id}
                            className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between font-mono-tabular text-gray-500">
                              <span>{entry.dateLabel}</span>
                              <span>{formatFirestoreTime(entry.createdAt)}</span>
                            </div>
                            <p className="font-semibold text-[#1F2937] font-mono-tabular">
                              Mood {entry.mood}/10 · Craving {entry.craving}/10
                            </p>
                            <p className="text-gray-600 line-clamp-2">{entry.transcript}</p>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Quick Vitals, Plan, Mindfulness & Community Launchers */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => onChangeTab('care')}
                  className="bg-white rounded-2xl border border-[#F3F4F6] hover:border-[#F59E0B] p-5 text-left space-y-2 transition-colors cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#EA580C] flex items-center justify-center">
                    <Activity className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Vitals &amp; Coping Hub
                  </h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Bluetooth wearable overnight shifts, 20m wave timer, MAT &amp; consent.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeTab('plan')}
                  className="bg-white rounded-2xl border border-[#F3F4F6] hover:border-[#F59E0B] p-5 text-left space-y-2 transition-colors cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#EA580C] flex items-center justify-center">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Personalised Plan
                  </h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Build your custom daily rhythm, trigger defense steps, and weekly
                    milestones.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeTab('mindfulness')}
                  className="bg-white rounded-2xl border border-[#F3F4F6] hover:border-[#F59E0B] p-5 text-left space-y-2 transition-colors cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#EA580C] flex items-center justify-center">
                    <Headphones className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Mindfulness &amp; Class
                  </h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Video-less white noise, binaural beats, 30-min breathing, and AI
                    therapist class.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeTab('community')}
                  className="bg-white rounded-2xl border border-[#F3F4F6] hover:border-[#F59E0B] p-5 text-left space-y-2 transition-colors cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#EA580C] flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Wellness Community
                  </h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Share your recovery journey, create or join support groups, and
                    message peers 1-on-1.
                  </p>
                </button>
              </section>

              {/* Quick Dopamine-Reset Strip */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-[#1F2937]">
                    Quests &amp; Craving-Relief Games
                  </h3>
                  <button
                    type="button"
                    onClick={() => onChangeTab('quests')}
                    className="text-xs font-medium text-[#EA580C] hover:underline cursor-pointer"
                  >
                    View all {WELLNESS_QUESTS.length} quests
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {WELLNESS_QUESTS.slice(2, 6).map((q) => {
                    const done = completedQuestIds.includes(q.id);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => launchQuest(q)}
                        className="bg-white rounded-2xl border border-[#F3F4F6] hover:border-[#F59E0B] p-4 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1F2937] truncate">
                            {q.title}
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5 font-mono-tabular">
                            {q.durationLabel} · {q.type === 'game' ? 'Mini-Game' : 'Guided'}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-semibold ${
                            done ? 'text-emerald-700' : 'text-[#EA580C]'
                          }`}
                        >
                          {done ? 'Done' : q.type === 'game' ? 'Play' : 'Start'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Right Sidebar Column */}
            <aside className="lg:col-span-4 space-y-5">
              {/* Personalized Bluetooth Wearable Quick Card */}
              <div className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        myProfile?.pairedWearable?.connected
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-[#EA580C]'
                      }`}
                    >
                      <Bluetooth className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#1F2937]">
                        Bluetooth Wearable
                      </h3>
                      <p className="text-xs text-gray-500 truncate max-w-[170px]">
                        {myProfile?.pairedWearable?.connected
                          ? myProfile.pairedWearable.deviceName
                          : 'Tap to pair watch'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeTab('care')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-[#EA580C] cursor-pointer whitespace-nowrap"
                  >
                    {myProfile?.pairedWearable?.connected ? 'Live Vitals' : 'Pair Watch'}
                  </button>
                </div>

                {(liveWearablePacket || latestBiometric) && (
                  <div className="pt-2 border-t border-[#F3F4F6] grid grid-cols-3 gap-2 text-center font-mono-tabular text-xs">
                    <div>
                      <p className="text-[10px] text-gray-400">HR</p>
                      <p className="font-bold text-[#1F2937]">
                        {liveWearablePacket?.hr ?? latestBiometric?.hr} bpm
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400">HRV</p>
                      <p className="font-bold text-[#1F2937]">
                        {liveWearablePacket?.hrv ?? latestBiometric?.hrv} ms
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400">Sleep SpO₂</p>
                      <p className="font-bold text-[#1F2937]">
                        {liveWearablePacket?.spo2 ?? latestBiometric?.spo2}%
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Welfare Safety & Consent + 48-Hour Escalation Ladder + Demo Clock */}
              <div className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        optInConsent
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-[#EA580C]'
                      }`}
                    >
                      <Shield className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#1F2937]">
                        Welfare Safety &amp; Consent
                      </h3>
                      <p className="text-xs text-gray-500">
                        {optInConsent
                          ? '48-Hour Opt-In Ladder Active'
                          : '48-Hour Welfare Escalation Paused'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full bg-[#FFFDF9] border border-[#E5E7EB] text-[#1F2937]">
                    {effectiveElapsedHours.toFixed(1)}h
                  </span>
                </div>

                {/* 3-Step Inactivity Escalation Ladder */}
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3 space-y-2 text-xs">
                  <p className="font-semibold text-[#1F2937]">
                    3-Step Inactivity Escalation Ladder
                  </p>
                  <div className="space-y-1.5">
                    <div
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                        escalationStage === 'STAGE_1_NUDGE'
                          ? 'bg-amber-100 text-[#92400E] font-semibold'
                          : 'text-gray-600'
                      }`}
                    >
                      <span>1 · Hours 24–36 Gentle Nudge</span>
                      <span className="font-mono-tabular text-[11px]">Amber App + Bot</span>
                    </div>
                    <div
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                        escalationStage === 'STAGE_2_ALLY_DOCTOR'
                          ? 'bg-orange-100 text-[#C2410C] font-semibold'
                          : 'text-gray-600'
                      }`}
                    >
                      <span>2 · Hour 44 Ally &amp; Clinician Ping</span>
                      <span className="font-mono-tabular text-[11px]">Ally + Doctor</span>
                    </div>
                    <div
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                        escalationStage === 'STAGE_3_WELFARE_ALERT'
                          ? 'bg-red-100 text-[#DC2626] font-semibold'
                          : 'text-gray-600'
                      }`}
                    >
                      <span>3 · Hour 48 Minimal Welfare Alert</span>
                      <span className="font-mono-tabular text-[11px]">
                        {optInConsent ? '4 Fields Only' : 'Opt-In Off'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Web Serial Solace Bot Hardware LED Bridge */}
                <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Solace Bot LED Ring</span>
                    </span>
                    <span
                      className={`font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        serialStatus.lastCommand === 'STATE:NUDGE'
                          ? 'bg-amber-100 text-[#B45309]'
                          : serialStatus.lastCommand === 'STATE:ALLY_PING'
                            ? 'bg-orange-100 text-[#EA580C]'
                            : serialStatus.lastCommand === 'STATE:WELFARE_ALERT'
                              ? 'bg-red-100 text-[#DC2626]'
                              : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {serialStatus.lastCommand || 'STATE:CALM'}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-relaxed">
                    {serialStatus.transportNote}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (serialStatus.connected) {
                        void disconnectSolaceBotSerial();
                      } else {
                        void connectSolaceBotSerial();
                      }
                    }}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Usb className="w-3.5 h-3.5 text-[#EA580C]" />
                    <span>
                      {serialStatus.connected
                        ? `Disconnect ${serialStatus.portLabel}`
                        : 'Connect Solace Bot (Web Serial)'}
                    </span>
                  </button>
                </div>

                {/* Simulate Inactivity Clock (Demo) */}
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#1F2937] inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>Simulate Inactivity Clock (Demo)</span>
                    </p>
                    <span className="font-mono-tabular text-[11px] font-semibold text-[#B45309]">
                      Live Sync
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={simulatingHours !== null}
                      onClick={() => void handleSimulateClock(26)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-amber-300 hover:border-[#F59E0B] text-xs font-semibold text-[#92400E] cursor-pointer"
                    >
                      Simulate 24h Nudge
                    </button>
                    <button
                      type="button"
                      disabled={simulatingHours !== null}
                      onClick={() => void handleSimulateClock(44)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-orange-300 hover:border-[#EA580C] text-xs font-semibold text-[#C2410C] cursor-pointer"
                    >
                      Simulate 44h Ally/Doctor Ping
                    </button>
                    <button
                      type="button"
                      disabled={simulatingHours !== null}
                      onClick={() => void handleSimulateClock(48)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Simulate 48h Welfare Alert
                    </button>
                    <button
                      type="button"
                      disabled={simulatingHours !== null}
                      onClick={() => void handleSimulateClock(0)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Reset / Punch In Now
                    </button>
                  </div>
                  {demoNotice && (
                    <p className="text-[11px] font-medium text-[#1F2937] bg-white rounded-lg px-2.5 py-1.5 border border-amber-200">
                      {demoNotice}
                    </p>
                  )}
                </div>

                {/* Opt-In Responder & Consent Form */}
                <form onSubmit={(e) => void handleSaveWelfareConfig(e)} className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="welfare-ally-name"
                        className="block text-[11px] font-medium text-gray-700 mb-1"
                      >
                        Primary Trusted Ally Name
                      </label>
                      <input
                        id="welfare-ally-name"
                        type="text"
                        value={trustedAllyName}
                        onChange={(e) => setTrustedAllyName(e.target.value)}
                        placeholder="e.g., Sarah Lin"
                        className="w-full h-11 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="welfare-ally-phone"
                        className="block text-[11px] font-medium text-gray-700 mb-1"
                      >
                        Trusted Ally Phone
                      </label>
                      <input
                        id="welfare-ally-phone"
                        type="tel"
                        value={trustedAllyPhone}
                        onChange={(e) => setTrustedAllyPhone(e.target.value)}
                        placeholder="+91 ..."
                        className="w-full h-11 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="welfare-clinician"
                        className="block text-[11px] font-medium text-gray-700 mb-1"
                      >
                        Assigned Clinician
                      </label>
                      <input
                        id="welfare-clinician"
                        type="text"
                        value={assignedClinicianName}
                        onChange={(e) => setAssignedClinicianName(e.target.value)}
                        placeholder="Dr. Sharma"
                        className="w-full h-11 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="welfare-responder-unit"
                        className="block text-[11px] font-medium text-gray-700 mb-1"
                      >
                        Welfare Responder Unit
                      </label>
                      <input
                        id="welfare-responder-unit"
                        type="text"
                        value={welfareResponderUnit}
                        onChange={(e) => setWelfareResponderUnit(e.target.value)}
                        placeholder="Local Community Welfare / 112 Response Desk"
                        className="w-full h-11 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="safety-home-address"
                      className="block text-[11px] font-medium text-gray-700 mb-1"
                    >
                      Registered Welfare Check Address
                    </label>
                    <textarea
                      id="safety-home-address"
                      rows={2}
                      value={registeredAddress}
                      onChange={(e) => setRegisteredAddress(e.target.value)}
                      placeholder="Street address, apartment, city, postal code..."
                      className="w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-2.5 text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl bg-[#FFFDF9] border border-amber-200 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optInConsent}
                      onChange={(e) => setOptInConsent(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#EA580C] shrink-0 cursor-pointer"
                    />
                    <span className="text-[11px] text-gray-700 leading-relaxed">
                      {OPT_IN_CONSENT_STATEMENT}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={savingSafety}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingSafety
                      ? 'Saving Welfare & Consent...'
                      : safetySavedFlash
                        ? 'Welfare Safety & Consent Saved'
                        : 'Save Welfare & Consent Settings'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      solaceAudio.playSoftChime(587);
                      setShowEmergencyQrModal(true);
                    }}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-amber-200 hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    <QrCode className="w-4 h-4 text-[#EA580C]" />
                    <span>View &amp; Print Emergency QR Pass</span>
                  </button>
                </form>

                {/* Family-Only Live GPS & Consent Scope */}
                <div className="pt-3 border-t border-[#F3F4F6] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-gray-600">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#1F2937]">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                      {locationStatus === 'active'
                        ? 'Live GPS: Family Members Only'
                        : 'Family-Only GPS Standby'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={refreshLiveLocation}
                        aria-label="Refresh GPS location"
                        className="text-gray-500 hover:text-[#EA580C] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void shareCheckInLocationOnce().then((coords) => {
                            if (coords) {
                              setCheckInSharedMsg(
                                `GPS synced (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`
                              );
                              solaceAudio.playSoftChime(587);
                            }
                          });
                        }}
                        className="font-semibold text-[#EA580C] hover:underline cursor-pointer"
                      >
                        Sync GPS
                      </button>
                    </div>
                  </div>
                  {(myConsent?.guardianCrisisShareToDoctor ||
                    mySafety?.guardianCrisisShareToDoctor) && (
                    <div className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-2 text-[11px] font-medium text-[#B91C1C]">
                      Guardian Crisis Override Active: Live GPS temporarily shared with Assigned Doctor.
                    </div>
                  )}
                  <div className="space-y-1.5 text-[11px]">
                    <label className="flex items-center justify-between gap-2 rounded-lg bg-[#FFFDF9] border border-[#F3F4F6] px-2.5 py-2 cursor-pointer">
                      <span className="text-gray-700">Consent: Share live GPS with Doctor</span>
                      <input
                        type="checkbox"
                        checked={Boolean(
                          myConsent?.shareLiveLocationWithDoctor ??
                            mySafety?.memberShareLocationWithDoctor
                        )}
                        onChange={(e) =>
                          void updateConsentSettings({
                            shareLiveLocationWithDoctor: e.target.checked,
                          })
                        }
                        className="w-3.5 h-3.5 accent-[#EA580C] cursor-pointer"
                      />
                    </label>
                  </div>
                  {mySafety?.latitude !== undefined && mySafety?.longitude !== undefined && (
                    <p className="text-[11px] font-mono-tabular text-gray-500">
                      {mySafety.latitude.toFixed(4)}, {mySafety.longitude.toFixed(4)} ·{' '}
                      {formatFirestoreTime(mySafety.locationUpdatedAt)}
                    </p>
                  )}
                  {checkInSharedMsg && (
                    <p className="text-[11px] text-emerald-700 font-medium">{checkInSharedMsg}</p>
                  )}
                  {locationError && (
                    <p className="text-[11px] text-amber-800">{locationError}</p>
                  )}
                </div>
              </div>

              {/* Device Guard Active Card */}
              <div className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#1F2937]">
                      Device Guard: Active
                    </h3>
                    <p className="text-xs text-gray-500">Edge screening protection</p>
                  </div>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Screens high-risk app launches and incoming substance cues ephemerally.
                  Connected clinicians only receive anonymized risk metadata.
                </p>
                <button
                  type="button"
                  onClick={onOpenDeviceGuard}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] transition-colors cursor-pointer"
                >
                  Test Screen &amp; Message Guard
                </button>
              </div>

              {/* Verified Care Team Connection (Real Users Only) */}
              <div className="bg-white rounded-2xl border border-[#F3F4F6] p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-[#EA580C]" />
                  <h3 className="font-display text-sm font-semibold text-[#1F2937]">
                    Care Team Connection
                  </h3>
                </div>

                {/* Doctor Assignment */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="assign-doctor"
                    className="block text-xs font-medium text-gray-600"
                  >
                    Verified Clinician / Doctor
                  </label>
                  {verifiedDoctors.length === 0 ? (
                    <p className="text-xs text-gray-500 bg-[#FFFDF9] border border-[#F3F4F6] rounded-xl p-3">
                      No verified clinicians have registered yet.
                    </p>
                  ) : (
                    <select
                      id="assign-doctor"
                      value={myProfile?.assignedDoctorId || ''}
                      disabled={assigningRole === 'doctor'}
                      onChange={(e) => void handleAssignCareTeam(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    >
                      <option value="">Select a verified doctor...</option>
                      {verifiedDoctors.map((docProfile) => (
                        <option key={docProfile.uid} value={docProfile.uid}>
                          {docProfile.displayName}
                          {docProfile.organization ? ` · ${docProfile.organization}` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  {assignedDoctor && (
                    <p className="text-[11px] text-emerald-700 inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Linked to {assignedDoctor.displayName}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onChangeTab('community')}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Open Personal Chats</span>
                </button>
              </div>

            </aside>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals for 4 Wellness Games + CBT Reframer */}
      <SolarDriftGame
        isOpen={activeGame === 'solar-drift'}
        onClose={() => setActiveGame(null)}
        onCompleteQuest={() => completeQuestIfPending('q-solardrift')}
      />

      <ZenStoneGame
        isOpen={activeGame === 'zen-stones'}
        onClose={() => setActiveGame(null)}
        onComplete={() => completeQuestIfPending('q-zenstones')}
      />

      <HorizonMatchGame
        isOpen={activeGame === 'horizon-match'}
        onClose={() => setActiveGame(null)}
        onComplete={() => completeQuestIfPending('q-horizonmatch')}
      />

      <FireflyBreathGame
        isOpen={activeGame === 'firefly-breath'}
        onClose={() => setActiveGame(null)}
        onComplete={() => completeQuestIfPending('q-firefly')}
      />

      <CbtReframerModal
        isOpen={showCbtModal}
        onClose={() => setShowCbtModal(false)}
        onComplete={() => completeQuestIfPending('q-cbt')}
      />

      <EmergencyQrModal
        isOpen={showEmergencyQrModal}
        onClose={() => setShowEmergencyQrModal(false)}
        memberName={myProfile?.displayName || authUser?.email || 'Member'}
        allyName={trustedAllyName}
        allyPhone={trustedAllyPhone}
        address={registeredAddress}
        clinicianName={assignedClinicianName}
      />

      <Solace3dCompanion
        isOpen={showSolaceBirdModal}
        onClose={() => setShowSolaceBirdModal(false)}
        memberName={myProfile?.displayName || authUser?.email || 'Member'}
        streakDays={myProfile?.sobrietyDays ?? 1}
        defaultPoliceNumber={myRecoveryPlan?.preferredPoliceNumber || '112'}
        defaultHomeAddress={registeredAddress || mySafety?.homeAddress || ''}
        onDispatchPoliceTip={(payload) =>
          submitAnonymousPoliceReport({
            routedOfficerId: '',
            targetPoliceNumber: payload.targetPoliceNumber,
            sourceLocation: payload.sourceLocation,
            sourceChannel: payload.sourceChannel,
            detailsSummary: payload.detailsSummary,
          })
        }
      />

      <MobileWidgetsModal
        isOpen={showWidgetsModal}
        onClose={() => setShowWidgetsModal(false)}
        streakDays={myProfile?.sobrietyDays ?? 1}
        memberName={myProfile?.displayName || authUser?.email || 'Member'}
        initialMood={escalationStage === 'STAGE_1_NUDGE' ? 'nudge' : 'celebrate'}
        onOpenSolaceBird={() => setShowSolaceBirdModal(true)}
        onOpenCalmWave={() => onOpenToughMoment()}
        onFocusCheckIn={() => onChangeTab('home')}
      />
    </div>
  );
}
