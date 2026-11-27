import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  Bluetooth,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Siren,
  Sparkles,
  Stethoscope,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { formatFirestoreTime, useSolace } from '../store/solaceStore';
import type {
  AccountStatus,
  InstitutionalFacilityType,
  PublicProfile,
} from '../types/solace';
import { ComplianceStatusLabel, SolaceSunMark } from './SolaceBrand';

type AdminTab = 'approvals' | 'officers' | 'doctors' | 'members' | 'codes';

function getEffectiveStatus(profile: PublicProfile): AccountStatus {
  if (profile.accountStatus) return profile.accountStatus;
  if (profile.role === 'member') return 'approved';
  return profile.verified ? 'approved' : 'pending';
}

function StatusBadge({ status }: { status: AccountStatus }) {
  const styles: Record<AccountStatus, string> = {
    approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    pending: 'bg-amber-50 text-amber-800 border-amber-200',
    rejected: 'bg-red-50 text-red-700 border-red-200',
    revoked: 'bg-gray-100 text-gray-700 border-gray-300',
  };
  const labels: Record<AccountStatus, string> = {
    approved: 'Approved',
    pending: 'Pending Approval',
    rejected: 'Rejected',
    revoked: 'Revoked',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

function generateRandomCode(facilityType: InstitutionalFacilityType): string {
  const prefix = facilityType === 'hospital' ? 'HOSP' : 'POL';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${prefix}-${pick(4)}-${pick(4)}`;
}

export function AdminPortalLoginView({
  onBackHome,
}: {
  onBackHome: () => void;
}) {
  const { authUser, isAdminUser, signInWithGoogle, signOutUser, enterGuestMode } =
    useSolace();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to sign in right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] flex flex-col justify-between px-4 py-8 sm:px-8">
      <header className="max-w-4xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <SolaceSunMark className="w-7 h-7" />
          <span className="font-display text-xl font-bold tracking-tight text-[#1F2937]">
            Solace Admin
          </span>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Solace</span>
        </button>
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-2xl border border-[#F3F4F6] shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#EA580C] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#EA580C]">
              Restricted Super-Admin Console
            </p>
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">
              Admin Governance Sign-In
            </h1>
            <p className="text-xs text-gray-600 leading-relaxed">
              Manage Doctor &amp; Police Officer credential approvals, inspect full user
              directories and clinical safety activity logs, and issue Institutional Secret
              Security Codes.
            </p>
          </div>

          {!authUser ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleLogin()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{loading ? 'Signing in...' : 'Sign In as Super-Admin'}</span>
            </button>
          ) : !isAdminUser ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-800 space-y-1">
                <p className="font-semibold">Unauthorized Account</p>
                <p>
                  Signed in as <strong>{authUser.email}</strong>. This Super-Admin webpage
                  is locked exclusively to the authorized administrator account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1F2937] hover:bg-black text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out &amp; Switch Account</span>
              </button>
            </div>
          ) : null}

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">
              {errorMsg}
            </p>
          )}

          <div className="pt-3 border-t border-[#F3F4F6]">
            <button
              type="button"
              onClick={() => enterGuestMode('admin')}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#FFFDF9] border border-amber-200 hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] cursor-pointer"
            >
              Preview Admin Console in Guest Mode (All Portals)
            </button>
          </div>
        </motion.div>
      </main>

      <footer className="max-w-4xl w-full mx-auto text-xs text-gray-400 flex items-center justify-between">
        <span>Solace Platform Administration</span>
        <span>Exclusive Super-Admin Access</span>
      </footer>
    </div>
  );
}

export function AdminDashboard() {
  const {
    authUser,
    allProfiles,
    allVerificationRequests,
    allMemberIntakes,
    institutionalCodes,
    adminUserEmails,
    adminAllPunchIns,
    adminAllRiskAlerts,
    adminAllWelfareChecks,
    adminAllSessionNotes,
    adminAllSafetyRecords,
    anonymousReports,
    reviewVerificationRequest,
    setUserAccountStatus,
    createInstitutionalCode,
    toggleInstitutionalCode,
    deleteInstitutionalCode,
  } = useSolace();

  const [activeTab, setActiveTab] = useState<AdminTab>('approvals');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [actionFlash, setActionFlash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [processingUid, setProcessingUid] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
  }, [activeTab]);

  // Secret Security Code creation state
  const [facilityType, setFacilityType] =
    useState<InstitutionalFacilityType>('hospital');
  const [institutionName, setInstitutionName] = useState('');
  const [customCode, setCustomCode] = useState(() => generateRandomCode('hospital'));
  const [codeSaving, setCodeSaving] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const doctors = useMemo(
    () => allProfiles.filter((p) => p.role === 'doctor'),
    [allProfiles]
  );
  const officers = useMemo(
    () => allProfiles.filter((p) => p.role === 'supervisor'),
    [allProfiles]
  );
  const members = useMemo(
    () => allProfiles.filter((p) => p.role === 'member'),
    [allProfiles]
  );

  const pendingRequests = useMemo(
    () => allVerificationRequests.filter((r) => r.status === 'pending'),
    [allVerificationRequests]
  );
  const pendingMemberProfiles = useMemo(
    () => members.filter((m) => getEffectiveStatus(m) === 'pending'),
    [members]
  );
  const reviewedRequests = useMemo(
    () => allVerificationRequests.filter((r) => r.status !== 'pending'),
    [allVerificationRequests]
  );

  const formatActionError = (err: unknown): string => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        if (parsed?.error) return parsed.error;
      } catch {
        // plain error message
      }
      return err.message;
    }
    return 'Unable to update verification status. Please try again.';
  };

  const showFlash = (msg: string) => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setActionError(null);
    setActionFlash(msg);
    flashTimerRef.current = window.setTimeout(() => {
      setActionFlash(null);
      flashTimerRef.current = null;
    }, 3500);
  };

  const handleReview = async (
    targetUid: string,
    decision: 'approved' | 'rejected' | 'revoked',
    name: string
  ) => {
    if (processingUid) return;
    setActionError(null);
    setProcessingUid(targetUid);
    try {
      await reviewVerificationRequest(targetUid, decision);
      showFlash(`Updated ${name} account status to ${decision.toUpperCase()}.`);
    } catch (err) {
      setActionFlash(null);
      setActionError(formatActionError(err));
    } finally {
      setProcessingUid(null);
    }
  };

  const handleProfileStatus = async (
    profile: PublicProfile,
    status: AccountStatus
  ) => {
    if (processingUid) return;
    setActionError(null);
    setProcessingUid(profile.uid);
    try {
      await setUserAccountStatus(profile, status);
      showFlash(
        `Updated ${profile.displayName} (${profile.role}) to ${status.toUpperCase()}.`
      );
    } catch (err) {
      setActionFlash(null);
      setActionError(formatActionError(err));
    } finally {
      setProcessingUid(null);
    }
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    setCodeSaving(true);
    try {
      await createInstitutionalCode({
        code: customCode,
        institutionName,
        facilityType,
      });
      showFlash(
        `Created active ${facilityType === 'hospital' ? 'Hospital' : 'Police Station'} Secret Code: ${customCode.trim().toUpperCase()}.`
      );
      setInstitutionName('');
      setCustomCode(generateRandomCode(facilityType));
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Unable to save security code.');
    } finally {
      setCodeSaving(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeId(code);
      window.setTimeout(() => setCopiedCodeId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const matchesSearch = (p: PublicProfile) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const email = (adminUserEmails[p.uid] || '').toLowerCase();
    const verif = allVerificationRequests.find((v) => v.uid === p.uid);
    return (
      p.displayName.toLowerCase().includes(q) ||
      p.handle.toLowerCase().includes(q) ||
      (p.organization || '').toLowerCase().includes(q) ||
      (p.secretCodeId || '').toLowerCase().includes(q) ||
      email.includes(q) ||
      (verif?.credentialNumber || '').toLowerCase().includes(q)
    );
  };

  const filteredOfficers = useMemo(
    () =>
      officers.filter((o) => {
        if (statusFilter !== 'all' && getEffectiveStatus(o) !== statusFilter) {
          return false;
        }
        return matchesSearch(o);
      }),
    [officers, statusFilter, searchQuery, adminUserEmails, allVerificationRequests]
  );

  const filteredDoctors = useMemo(
    () =>
      doctors.filter((d) => {
        if (statusFilter !== 'all' && getEffectiveStatus(d) !== statusFilter) {
          return false;
        }
        return matchesSearch(d);
      }),
    [doctors, statusFilter, searchQuery, adminUserEmails, allVerificationRequests]
  );

  const filteredMembers = useMemo(
    () => members.filter(matchesSearch),
    [members, searchQuery, adminUserEmails]
  );

  const totalPendingApprovals = pendingRequests.length + pendingMemberProfiles.length;

  const TABS: Array<{
    id: AdminTab;
    label: string;
    count: number;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'approvals', label: 'Approvals Queue', count: totalPendingApprovals, Icon: BadgeCheck },
    { id: 'officers', label: 'Police Officers', count: officers.length, Icon: ShieldCheck },
    { id: 'doctors', label: 'Doctors', count: doctors.length, Icon: Stethoscope },
    { id: 'members', label: 'Members', count: members.length, Icon: Users },
    { id: 'codes', label: 'Security Codes', count: institutionalCodes.length, Icon: KeyRound },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 pb-14"
    >
      {/* Super-Admin Header & KPI Summary */}
      <section className="bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#EA580C]">
              Super-Admin Governance · {authUser?.email}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">
              Solace Command &amp; Access Control
            </h1>
            <p className="text-xs text-gray-500">
              Only Super-Admin can approve Member personalized intakes, Doctor &amp; Welfare Responder credentials, inspect opt-in 48h escalation safety records, and issue Secret Security Codes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-semibold font-mono-tabular whitespace-nowrap">
              {totalPendingApprovals} Pending Review
            </span>
            <span className="px-3 py-1.5 rounded-full bg-[#FFFDF9] border border-[#E5E7EB] text-gray-700 font-semibold font-mono-tabular whitespace-nowrap">
              {institutionalCodes.filter((c) => c.active).length} Active Codes
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 pt-2 border-t border-[#F3F4F6] overflow-x-auto no-scrollbar">
          {TABS.map(({ id, label, count, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setExpandedUid(null);
                  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#EA580C] border-[#EA580C] text-white'
                    : 'bg-[#FFFDF9] border-[#E5E7EB] text-[#1F2937] hover:border-[#F59E0B]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular ${
                    active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {actionFlash && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionFlash}</span>
        </div>
      )}

      {actionError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-5 py-3 text-xs font-semibold text-red-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: PENDING APPROVALS & VERIFICATION LOG */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          {/* Pending Member Personalized Registration Intakes */}
          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#EA580C]" />
                <h2 className="font-display text-base font-semibold text-[#1F2937]">
                  Pending Member Intakes ({pendingMemberProfiles.length})
                </h2>
              </div>
              <span className="text-xs text-gray-500">
                Personalized answers reviewed exclusively by Super-Admin before portal activation
              </span>
            </div>

            {pendingMemberProfiles.length === 0 ? (
              <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-6 text-center text-xs text-gray-500">
                No pending member recovery intake questionnaires awaiting approval.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingMemberProfiles.map((member) => {
                  const intake = allMemberIntakes.find((i) => i.uid === member.uid);
                  return (
                    <div
                      key={member.uid}
                      className="rounded-2xl bg-[#FFFDF9] border border-amber-200 p-4 sm:p-5 space-y-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#1F2937]">
                            {member.displayName}
                          </p>
                          <p className="text-gray-500">
                            @{member.handle} · {adminUserEmails[member.uid] || intake?.email || 'Member intake'}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold uppercase text-[10px] whitespace-nowrap">
                          Member Intake
                        </span>
                      </div>

                      {intake ? (
                        <div className="rounded-xl bg-white border border-[#F3F4F6] p-3 space-y-1.5">
                          <p>
                            <strong className="text-[#1F2937]">Recovery Focus:</strong>{' '}
                            {intake.substanceFocus}
                          </p>
                          <p>
                            <strong className="text-[#1F2937]">Sleep Window:</strong>{' '}
                            {intake.sleepSchedule}
                          </p>
                          <p>
                            <strong className="text-[#1F2937]">Overnight Struggles:</strong>{' '}
                            {intake.overnightStruggles}
                          </p>
                          <p>
                            <strong className="text-[#1F2937]">Primary Triggers:</strong>{' '}
                            {intake.primaryTriggers}
                          </p>
                          <p>
                            <strong className="text-[#1F2937]">Home Address:</strong>{' '}
                            {intake.homeAddress}
                          </p>
                          <p>
                            <strong className="text-[#1F2937]">Bluetooth Wearable:</strong>{' '}
                            {intake.preferredDeviceName || 'Solace Band Pro BLE'}
                            {intake.emergencyPhone ? ` · Phone: ${intake.emergencyPhone}` : ''}
                          </p>
                        </div>
                      ) : (
                        <p className="text-gray-500 bg-white rounded-xl border border-[#F3F4F6] p-3">
                          Bio / Focus: {member.bio || 'Personalized intake submitted.'}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-gray-400">
                          Submitted {formatFirestoreTime(intake?.submittedAt ?? member.createdAt)}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingUid === member.uid}
                            onClick={() => void handleProfileStatus(member, 'rejected')}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{processingUid === member.uid ? 'Updating...' : 'Reject'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={processingUid === member.uid}
                            onClick={() => void handleProfileStatus(member, 'approved')}
                            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{processingUid === member.uid ? 'Updating...' : 'Approve Member'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#EA580C]" />
                <h2 className="font-display text-base font-semibold text-[#1F2937]">
                  Pending Doctor &amp; Police Verifications ({pendingRequests.length})
                </h2>
              </div>
              <span className="text-xs text-gray-500">
                Requires manual Admin approval before dashboard access unlocks
              </span>
            </div>

            {pendingRequests.length === 0 ? (
              <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#1F2937]">
                  All Verification Applications Reviewed
                </p>
                <p className="text-xs text-gray-500">
                  New Doctor and Police Officer registrations appear here automatically with
                  their submitted credential proof and Institutional Secret Security Code.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="rounded-2xl bg-[#FFFDF9] border border-amber-200 p-5 space-y-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#1F2937]">
                          {req.applicantName}
                        </p>
                        <p className="text-gray-500">{req.applicantEmail}</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold uppercase text-[10px]">
                        {req.requestedRole === 'doctor' ? 'Doctor' : 'Police Officer'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-white border border-[#F3F4F6] p-3">
                      <div>
                        <p className="text-[10px] text-gray-400 uppercase">Organization</p>
                        <p className="font-semibold text-[#1F2937]">{req.organization}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-gray-400 uppercase">
                          License / Badge ID
                        </p>
                        <p className="font-semibold font-mono-tabular text-[#1F2937]">
                          {req.credentialNumber}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-gray-400 uppercase">
                          Secret Security Code Used
                        </p>
                        <p className="font-semibold font-mono-tabular text-[#EA580C]">
                          {req.secretCodeId || 'LEGACY'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-gray-400 uppercase">Proof File</p>
                        <p className="font-medium text-gray-700 truncate">
                          {req.proofFileName} ({Math.max(1, Math.round(req.proofFileSize / 1024))} KB)
                        </p>
                      </div>
                    </div>

                    {req.proofNotes && (
                      <p className="text-gray-600 bg-white rounded-xl border border-[#F3F4F6] p-2.5">
                        Notes: {req.proofNotes}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-gray-400">
                        Submitted {formatFirestoreTime(req.submittedAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={processingUid === req.uid}
                          onClick={() =>
                            void handleReview(req.uid, 'rejected', req.applicantName)
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{processingUid === req.uid ? 'Updating...' : 'Reject'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={processingUid === req.uid}
                          onClick={() =>
                            void handleReview(req.uid, 'approved', req.applicantName)
                          }
                          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{processingUid === req.uid ? 'Updating...' : 'Approve'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Previously Reviewed History */}
          {reviewedRequests.length > 0 && (
            <section className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#1F2937]">
                Verified &amp; Reviewed Credentials ({reviewedRequests.length})
              </h2>
              <div className="divide-y divide-[#F3F4F6]">
                {reviewedRequests.map((req) => (
                  <div
                    key={req.uid}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1F2937]">
                          {req.applicantName}
                        </span>
                        <span className="text-gray-400">·</span>
                        <span className="uppercase text-[11px] font-semibold text-gray-600">
                          {req.requestedRole === 'doctor' ? 'Doctor' : 'Police Officer'}
                        </span>
                        <StatusBadge status={req.status} />
                      </div>
                      <p className="text-gray-500">
                        {req.organization} · ID: {req.credentialNumber} · Code:{' '}
                        <span className="font-mono-tabular font-semibold">
                          {req.secretCodeId || 'LEGACY'}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {req.status === 'approved' ? (
                        <button
                          type="button"
                          disabled={processingUid === req.uid}
                          onClick={() =>
                            void handleReview(req.uid, 'revoked', req.applicantName)
                          }
                          className="min-h-[34px] px-3 py-1 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ShieldX className="w-3.5 h-3.5" />
                          <span>{processingUid === req.uid ? 'Updating...' : 'Revoke Access'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={processingUid === req.uid}
                          onClick={() =>
                            void handleReview(req.uid, 'approved', req.applicantName)
                          }
                          className="min-h-[34px] px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{processingUid === req.uid ? 'Updating...' : 'Approve'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SEARCH BAR FOR DIRECTORIES (Officers, Doctors, Members) */}
      {(activeTab === 'officers' ||
        activeTab === 'doctors' ||
        activeTab === 'members') && (
        <div className="bg-white rounded-2xl border border-[#F3F4F6] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, @handle, email, organization, license/badge ID, or secret code..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
            />
          </div>

          {activeTab !== 'members' && (
            <div className="flex items-center gap-2">
              <label htmlFor="admin-status-filter" className="text-xs text-gray-500">
                Status:
              </label>
              <select
                id="admin-status-filter"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | AccountStatus)
                }
                className="h-10 px-3 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs font-medium text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              >
                <option value="all">All Statuses</option>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
                <option value="revoked">Revoked</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: POLICE OFFICERS DIRECTORY & ACTIVITY LOGS */}
      {activeTab === 'officers' && (
        <section className="space-y-4">
          {filteredOfficers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#F3F4F6] p-8 text-center text-xs text-gray-500">
              No Police / Welfare Officers match your current filter.
            </div>
          ) : (
            filteredOfficers.map((officer) => {
              const status = getEffectiveStatus(officer);
              const verif = allVerificationRequests.find((v) => v.uid === officer.uid);
              const assignedMembers = members.filter(
                (m) => m.assignedSupervisorId === officer.uid
              );
              const checks = adminAllWelfareChecks.filter(
                (w) => w.supervisorId === officer.uid
              );
              const tips = anonymousReports.filter(
                (r) => r.routedOfficerId === officer.uid
              );
              const expanded = expandedUid === officer.uid;

              return (
                <div
                  key={officer.uid}
                  className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-[#1F2937]">
                          {officer.displayName}
                        </h3>
                        <span className="text-xs text-gray-400">@{officer.handle}</span>
                        <StatusBadge status={status} />
                      </div>
                      <p className="text-xs text-gray-600">
                        {adminUserEmails[officer.uid] || verif?.applicantEmail || 'Email private'} ·{' '}
                        {officer.organization || verif?.organization || 'Police / Welfare Unit'}
                        {verif?.credentialNumber ? ` · Badge: ${verif.credentialNumber}` : ''}
                        {(officer.secretCodeId || verif?.secretCodeId) && (
                          <span className="font-mono-tabular text-[#EA580C]">
                            {' '}
                            · Code: {officer.secretCodeId || verif?.secretCodeId}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedUid(expanded ? null : officer.uid)
                        }
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Activity className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>{expanded ? 'Hide Activity' : 'Profile & Activity'}</span>
                      </button>

                      {status === 'approved' ? (
                        <button
                          type="button"
                          disabled={processingUid === officer.uid}
                          onClick={() =>
                            void handleProfileStatus(officer, 'revoked')
                          }
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ShieldX className="w-3.5 h-3.5" />
                          <span>{processingUid === officer.uid ? 'Updating...' : 'Revoke'}</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          {status === 'pending' && (
                            <button
                              type="button"
                              disabled={processingUid === officer.uid}
                              onClick={() =>
                                void handleProfileStatus(officer, 'rejected')
                              }
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{processingUid === officer.uid ? 'Updating...' : 'Reject'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={processingUid === officer.uid}
                            onClick={() =>
                              void handleProfileStatus(officer, 'approved')
                            }
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{processingUid === officer.uid ? 'Updating...' : 'Approve'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Metrics Strip */}
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Supervised Members</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {assignedMembers.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Welfare Checks / Dispatches</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {checks.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Anonymous Drug Tips Routed</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {tips.length}
                      </p>
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937]">
                          Officer Profile &amp; Verification Record
                        </p>
                        <p className="text-gray-600">UID: {officer.uid}</p>
                        <p className="text-gray-600">
                          Joined: {formatFirestoreTime(officer.createdAt)}
                        </p>
                        {verif && (
                          <p className="text-gray-600">
                            Proof File: {verif.proofFileName} · Reviewed{' '}
                            {formatFirestoreTime(verif.reviewedAt)}
                          </p>
                        )}
                        <p className="text-gray-600">
                          Assigned Members:{' '}
                          {assignedMembers.length > 0
                            ? assignedMembers.map((m) => m.displayName).join(', ')
                            : 'None yet'}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937]">
                          Recent Officer Activity Logs ({checks.length})
                        </p>
                        {checks.length === 0 ? (
                          <p className="text-gray-500">
                            No welfare dispatches or checks logged yet.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {checks.slice(0, 8).map((c) => (
                              <div
                                key={c.id}
                                className="rounded-lg bg-white border border-[#F3F4F6] p-2.5"
                              >
                                <div className="flex justify-between gap-2 font-semibold text-[#1F2937]">
                                  <span>
                                    {c.action} · {c.targetUserName}
                                  </span>
                                  <span className="text-gray-400">
                                    {formatFirestoreTime(c.createdAt)}
                                  </span>
                                </div>
                                <p className="text-gray-600 mt-0.5">{c.note}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* TAB 3: DOCTORS DIRECTORY & ACTIVITY LOGS */}
      {activeTab === 'doctors' && (
        <section className="space-y-4">
          {filteredDoctors.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#F3F4F6] p-8 text-center text-xs text-gray-500">
              No Doctors / Clinicians match your current filter.
            </div>
          ) : (
            filteredDoctors.map((docProfile) => {
              const status = getEffectiveStatus(docProfile);
              const verif = allVerificationRequests.find(
                (v) => v.uid === docProfile.uid
              );
              const assignedPatients = members.filter(
                (m) => m.assignedDoctorId === docProfile.uid
              );
              const notes = adminAllSessionNotes.filter(
                (n) => n.authorId === docProfile.uid
              );
              const reviewedAlerts = adminAllRiskAlerts.filter(
                (a) => a.assignedDoctorId === docProfile.uid
              );
              const expanded = expandedUid === docProfile.uid;

              return (
                <div
                  key={docProfile.uid}
                  className="bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-[#1F2937]">
                          {docProfile.displayName}
                        </h3>
                        <span className="text-xs text-gray-400">
                          @{docProfile.handle}
                        </span>
                        <StatusBadge status={status} />
                      </div>
                      <p className="text-xs text-gray-600">
                        {adminUserEmails[docProfile.uid] ||
                          verif?.applicantEmail ||
                          'Email private'}{' '}
                        ·{' '}
                        {docProfile.organization ||
                          verif?.organization ||
                          'Hospital / Behavioral Clinic'}
                        {verif?.credentialNumber
                          ? ` · License: ${verif.credentialNumber}`
                          : ''}
                        {(docProfile.secretCodeId || verif?.secretCodeId) && (
                          <span className="font-mono-tabular text-[#EA580C]">
                            {' '}
                            · Code: {docProfile.secretCodeId || verif?.secretCodeId}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedUid(expanded ? null : docProfile.uid)
                        }
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Activity className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>{expanded ? 'Hide Activity' : 'Profile & Activity'}</span>
                      </button>

                      {status === 'approved' ? (
                        <button
                          type="button"
                          disabled={processingUid === docProfile.uid}
                          onClick={() =>
                            void handleProfileStatus(docProfile, 'revoked')
                          }
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ShieldX className="w-3.5 h-3.5" />
                          <span>{processingUid === docProfile.uid ? 'Updating...' : 'Revoke'}</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          {status === 'pending' && (
                            <button
                              type="button"
                              disabled={processingUid === docProfile.uid}
                              onClick={() =>
                                void handleProfileStatus(docProfile, 'rejected')
                              }
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{processingUid === docProfile.uid ? 'Updating...' : 'Reject'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={processingUid === docProfile.uid}
                            onClick={() =>
                              void handleProfileStatus(docProfile, 'approved')
                            }
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{processingUid === docProfile.uid ? 'Updating...' : 'Approve'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Assigned Patients</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {assignedPatients.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Consultation Notes</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {notes.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Patient Risk Alerts</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {reviewedAlerts.length}
                      </p>
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937]">
                          Doctor Profile &amp; Verification Record
                        </p>
                        <p className="text-gray-600">UID: {docProfile.uid}</p>
                        <p className="text-gray-600">
                          Joined: {formatFirestoreTime(docProfile.createdAt)}
                        </p>
                        {verif && (
                          <p className="text-gray-600">
                            Proof File: {verif.proofFileName} · Reviewed{' '}
                            {formatFirestoreTime(verif.reviewedAt)}
                          </p>
                        )}
                        <p className="text-gray-600">
                          Patients:{' '}
                          {assignedPatients.length > 0
                            ? assignedPatients.map((p) => p.displayName).join(', ')
                            : 'None yet'}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937]">
                          Clinical Session Notes &amp; Activity ({notes.length})
                        </p>
                        {notes.length === 0 ? (
                          <p className="text-gray-500">
                            No clinical consultation session notes recorded yet.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {notes.slice(0, 8).map((n) => (
                              <div
                                key={n.id}
                                className="rounded-lg bg-white border border-[#F3F4F6] p-2.5"
                              >
                                <div className="flex justify-between gap-2 font-semibold text-[#1F2937]">
                                  <span>
                                    Patient: {n.patientName} ({n.callType})
                                  </span>
                                  <span className="text-gray-400">
                                    {formatFirestoreTime(n.createdAt)}
                                  </span>
                                </div>
                                <p className="text-gray-600 mt-0.5">{n.note}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* TAB 4: MEMBERS DIRECTORY & COMPLETE ACTIVITY LOGS */}
      {activeTab === 'members' && (
        <section className="space-y-4">
          {filteredMembers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#F3F4F6] p-8 text-center text-xs text-gray-500">
              No Recovery Members match your search.
            </div>
          ) : (
            filteredMembers.map((member) => {
              const memberStatus = getEffectiveStatus(member);
              const memberIntake = allMemberIntakes.find((i) => i.uid === member.uid);
              const safety = adminAllSafetyRecords.find((s) => s.uid === member.uid);
              const memberPunches = adminAllPunchIns.filter(
                (p) => p.userId === member.uid
              );
              const memberAlerts = adminAllRiskAlerts.filter(
                (a) => a.userId === member.uid
              );
              const memberChecks = adminAllWelfareChecks.filter(
                (w) => w.targetUserId === member.uid
              );
              const linkedDoc = doctors.find((d) => d.uid === member.assignedDoctorId);
              const linkedOfficer = officers.find(
                (o) => o.uid === member.assignedSupervisorId
              );
              const expanded = expandedUid === member.uid;

              return (
                <div
                  key={member.uid}
                  className="bg-white rounded-2xl border border-[#F3F4F6] p-4 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-[#1F2937]">
                          {member.displayName}
                        </h3>
                        <span className="text-xs text-gray-400">@{member.handle}</span>
                        <StatusBadge status={memberStatus} />
                        <ComplianceStatusLabel
                          status={member.complianceStatus ?? 'DUE SOON'}
                        />
                        {member.pairedWearable?.connected && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                            <Bluetooth className="w-3 h-3" />
                            <span>{member.pairedWearable.deviceName}</span>
                          </span>
                        )}
                        {safety?.policeDispatchStatus === 'DISPATCHED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
                            <Siren className="w-3 h-3" />
                            <span>48h Opt-In Dispatched</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-600">
                        {adminUserEmails[member.uid] || memberIntake?.email || 'Email private'} ·{' '}
                        {member.sobrietyDays ?? 0}d sobriety streak · Doctor:{' '}
                        <strong>{linkedDoc?.displayName || 'Unassigned'}</strong> · Officer:{' '}
                        <strong>{linkedOfficer?.displayName || 'Unassigned'}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedUid(expanded ? null : member.uid)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardList className="w-3.5 h-3.5 text-[#EA580C]" />
                        <span>
                          {expanded ? 'Hide Profile & Logs' : 'Intake & Logs'}
                        </span>
                      </button>

                      {memberStatus === 'approved' ? (
                        <button
                          type="button"
                          disabled={processingUid === member.uid}
                          onClick={() => void handleProfileStatus(member, 'revoked')}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <ShieldX className="w-3.5 h-3.5" />
                          <span>{processingUid === member.uid ? 'Updating...' : 'Revoke'}</span>
                        </button>
                      ) : (
                        <>
                          {memberStatus === 'pending' && (
                            <button
                              type="button"
                              disabled={processingUid === member.uid}
                              onClick={() => void handleProfileStatus(member, 'rejected')}
                              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{processingUid === member.uid ? 'Updating...' : 'Reject'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={processingUid === member.uid}
                            onClick={() => void handleProfileStatus(member, 'approved')}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{processingUid === member.uid ? 'Updating...' : 'Approve'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Punch-Ins</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {memberPunches.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Risk Alerts</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {memberAlerts.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Wearable</p>
                      <p className="font-semibold text-xs text-[#1F2937] truncate mt-0.5">
                        {member.pairedWearable?.deviceName || 'Not Paired'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
                      <p className="text-gray-500">Last Active</p>
                      <p className="font-mono-tabular font-bold text-sm text-[#1F2937]">
                        {safety
                          ? formatFirestoreTime(safety.lastActiveAt)
                          : formatFirestoreTime(member.updatedAt)}
                      </p>
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                      {/* Profile, Personalized Intake & Always-On Live GPS */}
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
                          <span>Intake, Live GPS &amp; Wearable</span>
                        </p>
                        {memberIntake && (
                          <div className="space-y-1 pb-2 border-b border-[#F3F4F6]">
                            <p className="text-gray-700">
                              <strong>Focus:</strong> {memberIntake.substanceFocus}
                            </p>
                            <p className="text-gray-700">
                              <strong>Sleep:</strong> {memberIntake.sleepSchedule}
                            </p>
                            <p className="text-gray-700">
                              <strong>Overnight:</strong> {memberIntake.overnightStruggles}
                            </p>
                            <p className="text-gray-700">
                              <strong>Triggers:</strong> {memberIntake.primaryTriggers}
                            </p>
                          </div>
                        )}
                        <p className="text-gray-600">
                          Address: {safety?.homeAddress || memberIntake?.homeAddress || 'Not provided'}
                        </p>
                        <p className="text-gray-600">
                          Emergency Phone: {safety?.emergencyPhone || memberIntake?.emergencyPhone || 'Not provided'}
                        </p>
                        {safety?.latitude !== undefined &&
                          safety?.longitude !== undefined && (
                            <p className="font-mono-tabular text-gray-700">
                              Always-On GPS: {safety.latitude.toFixed(4)},{' '}
                              {safety.longitude.toFixed(4)}
                            </p>
                          )}
                        <p className="text-gray-600">
                          Inactivity Alert Rule: &gt;{safety?.inactivityThresholdHours ?? 24}h
                        </p>
                      </div>

                      {/* Punch-In Activity Log */}
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#EA580C]" />
                          <span>Recent Punch-Ins ({memberPunches.length})</span>
                        </p>
                        {memberPunches.length === 0 ? (
                          <p className="text-gray-500">No daily punch-ins yet.</p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {[...memberPunches]
                              .reverse()
                              .slice(0, 6)
                              .map((p) => (
                                <div
                                  key={p.id}
                                  className="rounded-lg bg-white border border-[#F3F4F6] p-2.5"
                                >
                                  <div className="flex justify-between font-mono-tabular text-[11px] text-gray-500">
                                    <span>
                                      Mood {p.mood}/10 · Craving {p.craving}/10
                                    </span>
                                    <span>{formatFirestoreTime(p.createdAt)}</span>
                                  </div>
                                  <p className="text-gray-700 mt-0.5 line-clamp-2">
                                    {p.transcript}
                                  </p>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>

                      {/* Risk Alerts & Welfare Log */}
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-2">
                        <p className="font-semibold text-[#1F2937] inline-flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 text-[#EA580C]" />
                          <span>
                            Alerts &amp; Welfare History ({memberAlerts.length + memberChecks.length})
                          </span>
                        </p>
                        {memberAlerts.length === 0 && memberChecks.length === 0 ? (
                          <p className="text-gray-500">
                            No risk alerts or welfare dispatches recorded.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {memberAlerts.slice(0, 4).map((a) => (
                              <div
                                key={a.id}
                                className="rounded-lg bg-white border border-amber-100 p-2.5"
                              >
                                <div className="flex justify-between font-semibold text-[#1F2937]">
                                  <span>
                                    {a.riskLevel} · {a.category}
                                  </span>
                                  <span className="text-gray-400">
                                    {formatFirestoreTime(a.createdAt)}
                                  </span>
                                </div>
                                <p className="text-gray-600 mt-0.5">{a.metadataSummary}</p>
                              </div>
                            ))}
                            {memberChecks.slice(0, 4).map((w) => (
                              <div
                                key={w.id}
                                className="rounded-lg bg-white border border-[#F3F4F6] p-2.5"
                              >
                                <div className="flex justify-between font-semibold text-[#1F2937]">
                                  <span>{w.action}</span>
                                  <span className="text-gray-400">
                                    {formatFirestoreTime(w.createdAt)}
                                  </span>
                                </div>
                                <p className="text-gray-600 mt-0.5">{w.note}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* TAB 5: INSTITUTIONAL SECRET SECURITY CODES (ADMIN-ONLY KNOWLEDGE) */}
      {activeTab === 'codes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Code Generator Form */}
          <section className="lg:col-span-5 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#EA580C]" />
              <h2 className="font-display text-base font-semibold text-[#1F2937]">
                Generate Institutional Secret Code
              </h2>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">
              Only the Super-Admin can view or issue these Secret Security Codes. Share a
              code privately with an authorized Hospital or Police Station so their staff can
              register and verify credentials.
            </p>

            <form onSubmit={(e) => void handleCreateCode(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Institution Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFacilityType('hospital');
                      setCustomCode(generateRandomCode('hospital'));
                    }}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      facilityType === 'hospital'
                        ? 'bg-amber-50 border-[#EA580C] text-[#1F2937]'
                        : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-600'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#EA580C]" />
                    <span>Hospital / Rehab</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFacilityType('police_station');
                      setCustomCode(generateRandomCode('police_station'));
                    }}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      facilityType === 'police_station'
                        ? 'bg-amber-50 border-[#EA580C] text-[#1F2937]'
                        : 'bg-[#FFFDF9] border-[#E5E7EB] text-gray-600'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" />
                    <span>Police Station</span>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="inst-name-input"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  {facilityType === 'hospital'
                    ? 'Authorized Hospital / De-Addiction Center Name'
                    : 'Authorized Police Station / Welfare Unit Name'}
                </label>
                <input
                  id="inst-name-input"
                  type="text"
                  required
                  maxLength={120}
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  placeholder={
                    facilityType === 'hospital'
                      ? 'e.g. City Recovery & Behavioral Hospital'
                      : 'e.g. Central District Welfare Station'
                  }
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] text-xs text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="inst-code-input"
                    className="text-xs font-medium text-gray-700"
                  >
                    Secret Security Code
                  </label>
                  <button
                    type="button"
                    onClick={() => setCustomCode(generateRandomCode(facilityType))}
                    className="text-[11px] font-semibold text-[#EA580C] inline-flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Generate Random</span>
                  </button>
                </div>
                <input
                  id="inst-code-input"
                  type="text"
                  required
                  maxLength={40}
                  value={customCode}
                  onChange={(e) =>
                    setCustomCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                    )
                  }
                  placeholder="e.g. HOSP-7492-XK"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] font-mono-tabular font-semibold text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
                />
              </div>

              {codeError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">
                  {codeError}
                </p>
              )}

              <button
                type="submit"
                disabled={codeSaving}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{codeSaving ? 'Saving Code...' : 'Issue Secret Security Code'}</span>
              </button>
            </form>
          </section>

          {/* Issued Codes Directory */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-[#F3F4F6] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#EA580C]" />
                <h2 className="font-display text-base font-semibold text-[#1F2937]">
                  Issued Hospital &amp; Police Station Codes ({institutionalCodes.length})
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <Lock className="w-3 h-3" />
                <span>Admin-Only Directory</span>
              </span>
            </div>

            {institutionalCodes.length === 0 ? (
              <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-6 text-center text-xs text-gray-500">
                No Secret Security Codes issued yet. Generate one on the left for your first
                Hospital or Police Station.
              </div>
            ) : (
              <div className="space-y-3">
                {institutionalCodes.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-sm font-bold text-[#1F2937]">
                          {entry.code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            entry.facilityType === 'hospital'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {entry.facilityType === 'hospital'
                            ? 'Hospital · Doctor Portal'
                            : 'Police Station · Officer Portal'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            entry.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-gray-100 text-gray-600 border-gray-300'
                          }`}
                        >
                          {entry.active ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-gray-600 font-medium">
                        {entry.institutionName} · Created {formatFirestoreTime(entry.createdAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(entry.code)}
                        className="min-h-[34px] px-3 py-1 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-[#1F2937] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedCodeId === entry.code ? 'Copied' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void toggleInstitutionalCode(entry.id, !entry.active)
                        }
                        className={`min-h-[34px] px-3 py-1 rounded-xl font-semibold cursor-pointer ${
                          entry.active
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {entry.active ? 'Disable' : 'Activate'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void deleteInstitutionalCode(entry.id)}
                        aria-label={`Delete code ${entry.code}`}
                        className="min-h-[34px] min-w-[34px] rounded-xl bg-red-50 hover:bg-red-100 text-red-700 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </motion.div>
  );
}

export function VerifiedTeamSummary({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl bg-[#FFFDF9] border border-[#F3F4F6] p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="font-mono-tabular text-base font-bold text-[#1F2937] inline-flex items-center gap-1">
        <UserCheck className="w-4 h-4 text-[#EA580C]" />
        <span>{value}</span>
      </p>
    </div>
  );
}
