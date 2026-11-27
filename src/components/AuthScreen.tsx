import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  LogOut,
  ShieldCheck,
  ShieldX,
  Sparkles,
  Stethoscope,
  User,
} from 'lucide-react';
import { useSolace } from '../store/solaceStore';
import type { GuestRole } from '../lib/guestSandbox';
import { OPT_IN_CONSENT_STATEMENT } from '../lib/welfareEscalation';
import { SolaceSunMark } from './SolaceBrand';

type PortalEntry = 'member' | 'doctor';

export function AuthScreen() {
  const {
    authUser,
    myProfile,
    profileLoading,
    myVerification,
    myIntake,
    signInWithGoogle,
    signOutUser,
    enterGuestMode,
    createMemberProfile,
    verifySecretCodeForPortal,
    submitCredentialProof,
  } = useSolace();

  const [entryPortal, setEntryPortal] = useState<PortalEntry>('member');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Member onboarding & personalized intake fields
  const [displayName, setDisplayName] = useState(authUser?.displayName || '');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [substanceFocus, setSubstanceFocus] = useState('');
  const [sleepSchedule, setSleepSchedule] = useState('23:00 – 06:30');
  const [overnightStruggles, setOvernightStruggles] = useState('');
  const [primaryTriggers, setPrimaryTriggers] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [preferredDeviceName, setPreferredDeviceName] = useState('Solace Band Pro BLE');
  const [trustedAllyName, setTrustedAllyName] = useState('');
  const [trustedAllyPhone, setTrustedAllyPhone] = useState('');
  const [assignedClinicianName, setAssignedClinicianName] = useState('Dr. Sharma');
  const [welfareResponderUnit, setWelfareResponderUnit] = useState(
    'Local Community Welfare / 112 Response Desk'
  );
  const [welfareOptInConsent, setWelfareOptInConsent] = useState(false);

  // Doctor / Police credential proof + secret code fields
  const [proName, setProName] = useState(authUser?.displayName || '');
  const [credentialNumber, setCredentialNumber] = useState('');
  const [organization, setOrganization] = useState('');
  const [secretCode, setSecretCode] = useState('');
  const [showSecretCode, setShowSecretCode] = useState(false);
  const [codeConfirmMsg, setCodeConfirmMsg] = useState<string | null>(null);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [proofFile, setProofFile] = useState<{ name: string; size: number } | null>(null);
  const [proofNotes, setProofNotes] = useState('');
  const [resubmitting, setResubmitting] = useState(false);

  const effectiveRole: PortalEntry =
    myProfile?.role === 'doctor' ? 'doctor' : entryPortal;

  const accountStatus =
    myProfile?.accountStatus ??
    (myVerification?.status ||
      (myProfile?.role === 'member'
        ? 'approved'
        : myProfile?.verified
          ? 'approved'
          : 'pending'));

  const isPendingProfessionalGate = Boolean(
    authUser &&
      myProfile &&
      myProfile.role === 'doctor' &&
      (!myProfile.verified || accountStatus !== 'approved')
  );

  const isPendingMemberGate = Boolean(
    authUser &&
      myProfile &&
      myProfile.role === 'member' &&
      accountStatus !== 'approved'
  );

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in with Google right now.'
      );
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !displayName.trim() ||
      !handle.trim() ||
      !substanceFocus.trim() ||
      !sleepSchedule.trim() ||
      !overnightStruggles.trim() ||
      !primaryTriggers.trim() ||
      !homeAddress.trim()
    ) {
      setAuthError(
        'Please complete your display name, handle, and all personalized recovery & safety intake questions.'
      );
      return;
    }
    setAuthError(null);
    setSubmitting(true);
    try {
      await createMemberProfile({
        displayName,
        handle,
        bio,
        substanceFocus,
        sleepSchedule,
        overnightStruggles,
        primaryTriggers,
        homeAddress,
        emergencyPhone: trustedAllyPhone || emergencyPhone,
        preferredDeviceName,
        trustedAllyName,
        trustedAllyPhone: trustedAllyPhone || emergencyPhone,
        assignedClinicianName,
        welfareResponderUnit,
        welfareOptInConsent,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCodeOnly = async () => {
    const roleForCheck =
      effectiveRole === 'member' ? 'doctor' : effectiveRole;
    setAuthError(null);
    setCodeConfirmMsg(null);
    setVerifyingCode(true);
    try {
      const res = await verifySecretCodeForPortal(secretCode, roleForCheck);
      setCodeConfirmMsg(`Verified active security code for ${res.institutionName}.`);
      if (!organization.trim()) {
        setOrganization(res.institutionName);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to verify Institutional Secret Security Code.'
      );
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetRole =
      effectiveRole === 'member' ? entryPortal : effectiveRole;
    if (targetRole === 'member') return;

    if (
      !proName.trim() ||
      !credentialNumber.trim() ||
      !organization.trim() ||
      !secretCode.trim() ||
      !proofFile
    ) {
      setAuthError(
        'Please complete your legal name, license/badge ID, organization, Secret Security Code, and credential proof upload.'
      );
      return;
    }
    setAuthError(null);
    setSubmitting(true);
    try {
      await submitCredentialProof({
        requestedRole: targetRole,
        applicantName: proName,
        credentialNumber,
        organization,
        secretCode,
        proofFileName: proofFile.name,
        proofFileSize: proofFile.size,
        proofNotes,
      });
      setResubmitting(false);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to submit credential proof.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] flex flex-col justify-between px-4 py-8 sm:px-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <SolaceSunMark className="w-7 h-7" />
          <span className="font-display text-xl font-bold tracking-tight text-[#1F2937]">
            Solace
          </span>
        </div>
        {authUser ? (
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white border border-[#E5E7EB] text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 hover:border-[#EA580C] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out ({authUser.email})</span>
          </button>
        ) : (
          <span className="text-xs text-gray-500">
            De-Addiction Recovery &amp; Supervised Safety
          </span>
        )}
      </header>

      <main className="max-w-5xl w-full mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left editorial welcome */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="lg:col-span-6 space-y-6 pt-2"
        >
          <p className="text-xs font-medium tracking-wide text-[#EA580C]">
            Structured de-addiction &amp; mental recovery
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#1F2937] leading-[1.12] [text-wrap:balance]">
            Break free from addiction. Rebuild one steady day at a time.
          </h1>
          <p className="text-base text-gray-600 leading-relaxed max-w-lg">
            Track daily cravings and mood, calm urges with sound mindfulness and CBT
            recovery tools, stay connected with supportive groups, and keep confidential
            medical, Tele-MANAS crisis, and welfare safety protection within reach.
          </p>

          {/* Portal Selector Pills (Member & Doctor — no Admin login shown) */}
          {!isPendingProfessionalGate && !isPendingMemberGate && (
            <div className="space-y-2.5 pt-2">
              <p className="text-xs font-medium text-gray-500">Select your login portal</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    { id: 'member', label: 'Member Portal', Icon: User },
                    { id: 'doctor', label: 'Doctor Login', Icon: Stethoscope },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = entryPortal === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setEntryPortal(id);
                        setAuthError(null);
                        setCodeConfirmMsg(null);
                      }}
                      className={`min-h-[48px] px-4 py-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                        active
                          ? 'bg-white border-[#EA580C] text-[#1F2937] shadow-xs'
                          : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-600 hover:border-[#F59E0B]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#EA580C]' : 'text-gray-400'
                        }`}
                      />
                      <span className="text-xs font-semibold whitespace-nowrap">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </motion.div>

        {/* Right Authentication & Onboarding Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          className="lg:col-span-6 space-y-4"
        >
          <div className="bg-white rounded-2xl border border-[#F3F4F6] shadow-sm p-6 sm:p-8 max-w-lg mx-auto lg:ml-auto space-y-5">
            {!authUser ? (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#1F2937]">
                    {entryPortal === 'member'
                      ? 'Member Sign-In'
                      : 'Doctor / Therapist Portal Sign-In'}
                  </h2>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    {entryPortal === 'member'
                      ? 'Sign in with Google to access your de-addiction recovery plan, Solace Bird recovery companion, mindfulness relief, and safety protection.'
                      : 'Sign in with Google to access your Doctor Dashboard or register with your Hospital Secret Security Code and medical license.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                >
                  <span>Continue with Google</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {authError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">
                    {authError}
                  </p>
                )}

                {/* Guest Verification Mode — Access & Verify All Portals */}
                <div className="rounded-2xl bg-[#FFFDF9] border border-amber-200 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F2937]">
                      Guest Mode · Preview &amp; Verify All Portals
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#EA580C]">
                      Sandbox
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-relaxed">
                    Explore and test every dashboard immediately with interactive sample
                    data before signing in.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'member', label: 'Member Portal' },
                        { id: 'guardian', label: 'Guardian View' },
                        { id: 'doctor', label: 'Doctor Portal' },
                        { id: 'admin', label: 'Admin Console' },
                      ] as Array<{ id: GuestRole; label: string }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => enterGuestMode(item.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <ArrowRight className="w-3 h-3 text-[#EA580C]" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#F3F4F6] flex items-center justify-between text-xs text-gray-500">
                  <span>Private &amp; Encrypted Account</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>24/7 De-Addiction Support</span>
                  </span>
                </div>
              </div>
            ) : profileLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                Loading your Solace account...
              </p>
            ) : entryPortal === 'member' && !myProfile ? (
              <form onSubmit={(e) => void handleCreateMember(e)} className="space-y-3.5">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#1F2937]">
                    Personalized Recovery Intake
                  </h2>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    Signed in as {authUser.email}. Answer these personalized questions so the platform Super-Admin can verify and activate your Member workspace, Bluetooth wearable link, and optional 48-hour wellness check-in protocol.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="member-name"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Display Name *
                    </label>
                    <input
                      id="member-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="member-handle"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Community Handle *
                    </label>
                    <input
                      id="member-handle"
                      type="text"
                      required
                      value={handle}
                      onChange={(e) =>
                        setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))
                      }
                      placeholder="e.g. steady_step_26"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="member-focus"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Primary Recovery Focus *
                    </label>
                    <input
                      id="member-focus"
                      type="text"
                      required
                      value={substanceFocus}
                      onChange={(e) => setSubstanceFocus(e.target.value)}
                      placeholder="e.g. Alcohol, Opioids, Nicotine"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="member-sleep"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Usual Sleep Window *
                    </label>
                    <input
                      id="member-sleep"
                      type="text"
                      required
                      value={sleepSchedule}
                      onChange={(e) => setSleepSchedule(e.target.value)}
                      placeholder="e.g. 23:00 – 06:30"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="member-overnight"
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    Overnight Symptoms / Sleep Struggles *
                  </label>
                  <input
                    id="member-overnight"
                    type="text"
                    required
                    value={overnightStruggles}
                    onChange={(e) => setOvernightStruggles(e.target.value)}
                    placeholder="e.g. Night sweats, shallow breathing, waking at 3 AM with racing pulse"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="member-triggers"
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    High-Risk Times / Personal Triggers *
                  </label>
                  <input
                    id="member-triggers"
                    type="text"
                    required
                    value={primaryTriggers}
                    onChange={(e) => setPrimaryTriggers(e.target.value)}
                    placeholder="e.g. Late Friday evenings, work stress, sleepless nights"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                  />
                </div>

                <div className="rounded-2xl bg-[#FFFDF9] border border-amber-200 p-4 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-[#1F2937]">
                      Opt-In 48-Hour Wellness Check-In Protocol
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Privacy-by-design: zero medical, chat, or biometric data is ever sent to welfare responders.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="member-address"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Registered Welfare Check Address *
                    </label>
                    <input
                      id="member-address"
                      type="text"
                      required
                      value={homeAddress}
                      onChange={(e) => setHomeAddress(e.target.value)}
                      placeholder="Street, apartment, city, postal code"
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="member-ally-name"
                        className="block text-xs font-medium text-gray-700 mb-1"
                      >
                        Primary Trusted Ally / Family Name
                      </label>
                      <input
                        id="member-ally-name"
                        type="text"
                        value={trustedAllyName}
                        onChange={(e) => setTrustedAllyName(e.target.value)}
                        placeholder="e.g. Sarah Lin"
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="member-ally-phone"
                        className="block text-xs font-medium text-gray-700 mb-1"
                      >
                        Trusted Ally Phone
                      </label>
                      <input
                        id="member-ally-phone"
                        type="tel"
                        value={trustedAllyPhone}
                        onChange={(e) => {
                          setTrustedAllyPhone(e.target.value);
                          setEmergencyPhone(e.target.value);
                        }}
                        placeholder="+91 ..."
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="member-clinician"
                        className="block text-xs font-medium text-gray-700 mb-1"
                      >
                        Assigned Clinician
                      </label>
                      <input
                        id="member-clinician"
                        type="text"
                        value={assignedClinicianName}
                        onChange={(e) => setAssignedClinicianName(e.target.value)}
                        placeholder="Dr. Sharma"
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="member-responder-unit"
                        className="block text-xs font-medium text-gray-700 mb-1"
                      >
                        Emergency Welfare Responder Unit
                      </label>
                      <input
                        id="member-responder-unit"
                        type="text"
                        value={welfareResponderUnit}
                        onChange={(e) => setWelfareResponderUnit(e.target.value)}
                        placeholder="Local Community Welfare / 112 Response Desk"
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl bg-white border border-[#E5E7EB] p-3 text-[11px] text-gray-700 leading-relaxed cursor-pointer">
                    <input
                      type="checkbox"
                      checked={welfareOptInConsent}
                      onChange={(e) => setWelfareOptInConsent(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#EA580C] shrink-0 cursor-pointer"
                    />
                    <span>{OPT_IN_CONSENT_STATEMENT}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="member-device"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Personalized Bluetooth Wearable
                    </label>
                    <input
                      id="member-device"
                      type="text"
                      value={preferredDeviceName}
                      onChange={(e) => setPreferredDeviceName(e.target.value)}
                      placeholder="e.g. Polar H10, Apple Watch, Solace Band"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="member-bio"
                      className="block text-xs font-medium text-gray-700 mb-1"
                    >
                      Personal Goal / Notes (optional)
                    </label>
                    <input
                      id="member-bio"
                      type="text"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="What helps keep you grounded?"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>

                {authError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Submitting Intake...' : 'Submit Intake for Admin Approval'}
                </button>
              </form>
            ) : isPendingMemberGate ? (
              /* Pending / Rejected / Revoked Member Admin Approval Gate */
              <div className="space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#EA580C]">
                    Recovery Member Registration
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#1F2937]">
                    {accountStatus === 'revoked'
                      ? 'Member Access Revoked'
                      : accountStatus === 'rejected'
                        ? 'Registration Application Declined'
                        : 'Awaiting Super-Admin Approval'}
                  </h2>
                </div>

                {accountStatus === 'pending' ? (
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-amber-900">
                      <Clock className="w-4 h-4 text-[#EA580C] shrink-0" />
                      <span>Pending Admin Review</span>
                    </div>
                    <p className="text-amber-800 leading-relaxed">
                      Thank you, <strong>{myProfile?.displayName}</strong>. Your personalized
                      recovery intake has been securely submitted. Only the platform
                      administrator can approve new member accounts before activating live
                      location protection, opt-in 48-hour wellness escalation, and Bluetooth wearable
                      sync.
                    </p>
                    {myIntake && (
                      <div className="rounded-xl bg-white/90 border border-amber-100 p-3 space-y-1 text-[11px] text-gray-700">
                        <p>
                          <strong>Focus:</strong> {myIntake.substanceFocus} ·{' '}
                          <strong>Sleep:</strong> {myIntake.sleepSchedule}
                        </p>
                        <p>
                          <strong>Overnight Struggles:</strong> {myIntake.overnightStruggles}
                        </p>
                        <p>
                          <strong>Wearable:</strong> {myIntake.preferredDeviceName || 'Pending BLE pairing'}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-red-50 border border-red-200 p-4 space-y-2 text-xs text-red-800">
                    <div className="flex items-center gap-2 font-semibold">
                      <ShieldX className="w-4 h-4 shrink-0" />
                      <span>
                        {accountStatus === 'revoked'
                          ? 'Your member access was revoked by the Super-Admin.'
                          : 'Your member registration request was declined by the Super-Admin.'}
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      Please contact your clinic coordinator or platform administrator for
                      assistance. Crisis support remains available 24×7 at Tele-MANAS 14416.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a
                    href="tel:14416"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>24×7 Helpline: 14416</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : isPendingProfessionalGate && !resubmitting ? (
              /* Pending / Rejected / Revoked Doctor Account Gate */
              <div className="space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#EA580C]">
                    Doctor / Clinician Account
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#1F2937]">
                    {accountStatus === 'revoked'
                      ? 'Official Access Revoked'
                      : accountStatus === 'rejected'
                        ? 'Verification Application Declined'
                        : 'Pending Admin Verification'}
                  </h2>
                </div>

                {accountStatus === 'pending' && (
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-amber-900">
                      <Clock className="w-4 h-4 text-[#EA580C] shrink-0" />
                      <span>Awaiting Manual Approval</span>
                    </div>
                    <p className="text-amber-800 leading-relaxed">
                      Your <strong>Doctor</strong> registration for{' '}
                      <strong>
                        {myProfile?.organization ||
                          myVerification?.organization ||
                          'your institution'}
                      </strong>{' '}
                      has been recorded with status <strong>PENDING</strong>. Your official
                      dashboard will unlock automatically once approved by the platform
                      administrator.
                    </p>
                    {myVerification && (
                      <p className="text-[11px] text-amber-700 font-mono-tabular">
                        Credential ID: {myVerification.credentialNumber} · Proof:{' '}
                        {myVerification.proofFileName}
                      </p>
                    )}
                  </div>
                )}

                {(accountStatus === 'rejected' || accountStatus === 'revoked') && (
                  <div className="rounded-2xl bg-red-50 border border-red-200 p-4 space-y-2 text-xs text-red-800">
                    <div className="flex items-center gap-2 font-semibold">
                      <ShieldX className="w-4 h-4 shrink-0" />
                      <span>
                        {accountStatus === 'revoked'
                          ? 'Your verified access was revoked by the administrator.'
                          : 'Your previous credential verification was declined.'}
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      If you have updated credentials and an active Institutional Secret
                      Security Code, you may submit a fresh verification application below.
                    </p>
                  </div>
                )}

                {/* Secret Security Code Verification Check on Login Gate */}
                <div className="rounded-2xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2.5">
                  <label className="block text-xs font-medium text-gray-700">
                    Verify Institutional Secret Security Code
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showSecretCode ? 'text' : 'password'}
                        value={secretCode}
                        onChange={(e) => {
                          setSecretCode(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                          );
                          setCodeConfirmMsg(null);
                          setAuthError(null);
                        }}
                        placeholder="Enter institutional secret code"
                        className="w-full h-10 pl-3 pr-9 rounded-xl bg-white border border-[#E5E7EB] font-mono-tabular text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecretCode((v) => !v)}
                        aria-label={showSecretCode ? 'Hide code' : 'Show code'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {showSecretCode ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!secretCode.trim() || verifyingCode}
                      onClick={() => void handleVerifyCodeOnly()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] disabled:opacity-50 text-xs font-semibold text-[#1F2937] cursor-pointer"
                    >
                      {verifyingCode ? 'Checking...' : 'Verify'}
                    </button>
                  </div>
                  {codeConfirmMsg && (
                    <p className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{codeConfirmMsg}</span>
                    </p>
                  )}
                  {authError && (
                    <p className="text-[11px] text-red-700">{authError}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setResubmitting(true)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] cursor-pointer"
                  >
                    Update / Resubmit Credentials
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Doctor Registration Form with Mandatory Institutional Secret Code */
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-[#1F2937]">
                      Doctor / Therapist Registration
                    </h2>
                    <p className="text-xs text-gray-500 mt-1">
                      Enter your institutional Secret Security Code and credential proof.
                      New accounts remain pending until verified by the administrator.
                    </p>
                  </div>
                  {resubmitting && (
                    <button
                      type="button"
                      onClick={() => setResubmitting(false)}
                      className="text-xs font-medium text-gray-500 hover:text-[#1F2937] cursor-pointer"
                    >
                      Back
                    </button>
                  )}
                </div>

                <form onSubmit={(e) => void handleSubmitProof(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Hospital / Rehab Secret Security Code
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <KeyRound className="w-4 h-4 text-[#EA580C] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showSecretCode ? 'text' : 'password'}
                          required
                          value={secretCode}
                          onChange={(e) => {
                            setSecretCode(
                              e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                            );
                            setCodeConfirmMsg(null);
                            setAuthError(null);
                          }}
                          placeholder="Enter code issued by administrator"
                          className="w-full h-11 pl-9 pr-10 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] font-mono-tabular text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSecretCode((v) => !v)}
                          aria-label={
                            showSecretCode ? 'Hide security code' : 'Show security code'
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                        >
                          {showSecretCode ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={!secretCode.trim() || verifyingCode}
                        onClick={() => void handleVerifyCodeOnly()}
                        className="min-h-[44px] px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] disabled:opacity-50 text-xs font-semibold text-[#1F2937] cursor-pointer whitespace-nowrap"
                      >
                        {verifyingCode ? 'Checking...' : 'Verify Code'}
                      </button>
                    </div>
                    {codeConfirmMsg && (
                      <p className="text-[11px] font-semibold text-emerald-700 mt-1 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{codeConfirmMsg}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Full Legal Name
                    </label>
                    <input
                      type="text"
                      required
                      value={proName}
                      onChange={(e) => setProName(e.target.value)}
                      placeholder="Dr. ..."
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Medical License / NPI
                      </label>
                      <input
                        type="text"
                        required
                        value={credentialNumber}
                        onChange={(e) => setCredentialNumber(e.target.value)}
                        placeholder="License ID"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Hospital / Rehab Center
                      </label>
                      <input
                        type="text"
                        required
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Hospital or clinic name"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Upload Official Credential / ID Proof (PDF or Image)
                    </label>
                    <label className="min-h-[50px] px-4 py-3 rounded-xl bg-[#FFFDF9] border border-dashed border-[#D1D5DB] hover:border-[#EA580C] flex items-center justify-between gap-3 cursor-pointer">
                      <span className="text-xs text-gray-600 truncate">
                        {proofFile
                          ? `${proofFile.name} (${Math.max(1, Math.round(proofFile.size / 1024))} KB)`
                          : 'Choose license or badge document...'}
                      </span>
                      <FileUp className="w-4 h-4 text-[#EA580C] shrink-0" />
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setProofFile({ name: f.name, size: f.size });
                        }}
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Verification Notes (optional)
                    </label>
                    <input
                      type="text"
                      value={proofNotes}
                      onChange={(e) => setProofNotes(e.target.value)}
                      placeholder="Department, jurisdiction, or supervisor contact"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  {authError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {submitting
                      ? 'Submitting Verification...'
                      : 'Submit & Request Admin Approval'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </motion.div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-gray-400 flex flex-wrap items-center justify-between gap-2">
        <span>Solace De-Addiction Recovery &amp; Supervised Safety</span>
        <span>24/7 Tele-MANAS Mental Health &amp; De-Addiction Helpline: 14416</span>
      </footer>
    </div>
  );
}
