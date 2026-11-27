import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BadgeCheck,
  ChevronDown,
  ClipboardList,
  Download,
  Flame,
  Headphones,
  Home,
  LogOut,
  PhoneCall,
  ShieldCheck,
  Sun,
  Users,
  WifiOff,
} from 'lucide-react';
import { AdminDashboard, AdminPortalLoginView } from './components/AdminDashboard';
import { AuthScreen } from './components/AuthScreen';
import { DeviceGuardDrawer } from './components/DeviceGuardDrawer';
import { DoctorDashboard } from './components/DoctorDashboard';
import { GuardianPortal } from './components/GuardianPortal';
import { MemberPortal, type MemberTab } from './components/MemberPortal';
import { SolaceAiCoach } from './components/SolaceAiCoach';
import { SolaceMascotAvatar, SolaceSunMark } from './components/SolaceBrand';
import { ToughMomentOverlay } from './components/ToughMomentOverlay';
import { MapsRuntimeContext } from './components/SolaceLiveLocationMap';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { SolaceProvider, useSolace } from './store/solaceStore';
import type { GuestRole } from './lib/guestSandbox';
import { APIProvider } from '@vis.gl/react-google-maps';

const RAW_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const GOOGLE_MAPS_API_KEY =
  RAW_MAPS_KEY && RAW_MAPS_KEY !== 'MY_GOOGLE_MAPS_API_KEY' ? RAW_MAPS_KEY : '';

const MEMBER_NAV_TABS: Array<{
  id: MemberTab;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'care', label: 'Vitals & Tools', Icon: Activity },
  { id: 'plan', label: 'My Plan', Icon: ClipboardList },
  { id: 'mindfulness', label: 'Mindfulness', Icon: Headphones },
  { id: 'quests', label: 'Quests', Icon: Flame },
  { id: 'community', label: 'Community', Icon: Users },
];

function checkIsAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.pathname === '/admin' ||
    window.location.pathname.startsWith('/admin/') ||
    window.location.hash === '#/admin'
  );
}

function SolaceWorkspace() {
  const {
    authReady,
    authUser,
    isAdminUser,
    isGuestMode,
    guestRole,
    enterGuestMode,
    exitGuestMode,
    myProfile,
    allProfiles,
    profileLoading,
    familySafetyRecords,
    riskAlerts,
    allVerificationRequests,
    signOutUser,
  } = useSolace();

  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminPath);
  const [memberTab, setMemberTab] = useState<MemberTab>('home');
  const [toughMomentState, setToughMomentState] = useState<{
    open: boolean;
    banner?: string;
  }>({ open: false });
  const [deviceGuardOpen, setDeviceGuardOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const scrollToTop = () => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  useEffect(() => {
    const syncRoute = () => {
      setIsAdminRoute(checkIsAdminPath());
      scrollToTop();
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    scrollToTop();
  }, [memberTab, guestRole, isAdminRoute, myProfile?.role]);

  const handleSelectMemberTab = (tab: MemberTab) => {
    setMemberTab(tab);
    scrollToTop();
  };

  const navigatePath = (path: string) => {
    window.history.pushState(null, '', path);
    setIsAdminRoute(checkIsAdminPath());
    scrollToTop();
  };

  if (!authReady || (authUser && !isAdminUser && profileLoading)) {
    return (
      <div className="min-h-screen bg-[#FFFDF9] flex flex-col items-center justify-center p-6 gap-4">
        <motion.div
          animate={{ scale: [0.96, 1.05, 0.96] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          <SolaceSunMark className="w-10 h-10" />
        </motion.div>
        <p className="text-xs font-medium text-gray-500">Loading your Solace workspace...</p>
      </div>
    );
  }

  // Dedicated Admin webpage (/admin) — ONLY place where real Admin Google login UI is displayed
  if (isAdminRoute && !isGuestMode && (!authUser || !isAdminUser)) {
    return <AdminPortalLoginView onBackHome={() => navigatePath('/')} />;
  }

  // Non-admin unauthenticated OR missing profile OR unapproved Member / Doctor / Officer gate
  if (!isAdminUser && !isGuestMode) {
    if (!authUser || (!myProfile && familySafetyRecords.length === 0)) {
      return <AuthScreen />;
    }
    if (myProfile) {
      const isProfessionalRole =
        myProfile.role === 'doctor' || myProfile.role === 'supervisor';
      const isApprovedAccount = isProfessionalRole
        ? myProfile.verified === true &&
          (myProfile.accountStatus ?? 'approved') === 'approved'
        : (myProfile.accountStatus ?? 'approved') === 'approved';
      if (!isApprovedAccount) {
        return <AuthScreen />;
      }
    }
  }

  const openToughMoment = (banner?: string) => {
    setAiDrawerOpen(false);
    setToughMomentState({ open: true, banner });
  };

  const activeRole: 'admin' | 'guardian' | 'doctor' | 'member' = isAdminUser
    ? 'admin'
    : (isGuestMode && guestRole === 'guardian') || (!myProfile && familySafetyRecords.length > 0)
      ? 'guardian'
      : myProfile?.role === 'doctor'
        ? 'doctor'
        : 'member';

  const openAlertsCount = riskAlerts.filter((a) => a.status !== 'RESOLVED').length;
  const pendingVerificationsCount =
    allVerificationRequests.filter((r) => r.status === 'pending').length +
    allProfiles.filter(
      (p) => p.role === 'member' && p.accountStatus === 'pending'
    ).length;

  const displayName = isAdminUser
    ? authUser?.displayName || 'Super-Admin'
    : activeRole === 'guardian'
      ? authUser?.displayName || 'Sarah Lin (Guardian)'
      : myProfile?.displayName || 'Account';

  const handleLabel = isAdminUser
    ? 'Super-Admin'
    : activeRole === 'guardian'
      ? 'Family Guardian'
      : `@${myProfile?.handle || 'user'}`;

  const roleSubtitle =
    activeRole === 'admin'
      ? 'Platform Super-Admin'
      : activeRole === 'guardian'
        ? 'Opt-In Family Support'
        : activeRole === 'doctor'
          ? 'Verified Clinician'
          : 'Recovery Member';

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#1F2937] flex flex-col">
      {/* Clean 3-Zone Sticky Header */}
      <header className="sticky top-0 z-30 h-12 md:h-14 bg-white/95 backdrop-blur-md border-b border-[#F3F4F6] no-print">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <SolaceSunMark className="w-5 h-5 sm:w-6 sm:h-6" />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#1F2937] whitespace-nowrap">
              Solace
            </span>
          </div>

          {/* Zone 2: Role-Specific Navigation */}
          {activeRole === 'member' ? (
            <nav
              aria-label="Member navigation"
              className="hidden md:flex items-center gap-2 text-sm font-medium text-gray-600"
            >
              {MEMBER_NAV_TABS.map((item) => {
                const active = memberTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectMemberTab(item.id)}
                    className={`relative px-3.5 py-1.5 rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'text-[#1F2937] font-semibold' : 'hover:text-[#1F2937]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="solace-desktop-nav"
                        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-amber-50 border border-[#F59E0B]/40 -z-10"
                      />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          ) : activeRole === 'admin' ? (
            <nav
              aria-label="Super-Admin navigation"
              className="hidden md:flex items-center gap-4 text-sm font-medium text-gray-600"
            >
              <span className="text-[#1F2937] font-semibold whitespace-nowrap inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
                <span>Super-Admin Governance Console</span>
              </span>
              {pendingVerificationsCount > 0 && (
                <span className="text-xs font-semibold text-[#EA580C] font-mono-tabular whitespace-nowrap">
                  {pendingVerificationsCount} Pending Approval
                  {pendingVerificationsCount > 1 ? 's' : ''}
                </span>
              )}
            </nav>
          ) : (
            <nav
              aria-label="Professional portal navigation"
              className="hidden md:flex items-center gap-5 text-sm font-medium text-gray-600"
            >
              <span className="text-[#1F2937] font-semibold whitespace-nowrap inline-flex items-center gap-1.5">
                <BadgeCheck className="w-4 h-4 text-emerald-600" />
                <span>
                  {activeRole === 'guardian'
                    ? 'Family / Guardian Portal'
                    : 'Doctor Clinical Dashboard'}
                </span>
              </span>
              {openAlertsCount > 0 && (
                <span className="text-xs font-semibold text-[#EA580C] font-mono-tabular whitespace-nowrap">
                  {openAlertsCount} Open Flag{openAlertsCount > 1 ? 's' : ''}
                </span>
              )}
            </nav>
          )}

          {/* Zone 3: Member Urgent Actions + Account Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
            {activeRole === 'member' && (
              <>
                <a
                  href="tel:14416"
                  aria-label="Call Tele-MANAS crisis helpline 14416 immediately"
                  className="min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1 shadow-xs transition-colors whitespace-nowrap shrink-0"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Tele-MANAS</span>
                  <span>14416</span>
                </a>
                <button
                  type="button"
                  onClick={() => openToughMoment()}
                  aria-label="Open Tough Moment grounding and Tele-MANAS support"
                  className="min-h-[36px] sm:min-h-[40px] px-3 sm:px-4 py-1 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">Tough Moment</span>
                  <span className="sm:hidden">SOS</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              className="min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 py-1 rounded-full bg-[#FFFDF9] border border-[#E5E7EB] hover:border-[#F59E0B] text-xs font-medium text-[#1F2937] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              aria-expanded={accountMenuOpen}
              aria-label="Account menu"
            >
              <span className="max-w-[96px] sm:max-w-[140px] truncate">{displayName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
            </button>

            <AnimatePresence>
              {accountMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setAccountMenuOpen(false)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-12 z-40 w-72 bg-white rounded-2xl border border-[#F3F4F6] shadow-xl p-3 space-y-2"
                  >
                    <div className="px-2.5 py-2 border-b border-[#F3F4F6] space-y-0.5">
                      <p className="text-xs font-semibold text-[#1F2937]">
                        {displayName}
                      </p>
                      <p className="text-[11px] text-gray-500">
                        {handleLabel} · {roleSubtitle}
                      </p>
                      <p className="text-[11px] text-gray-400 truncate">
                        {authUser?.email}
                      </p>
                    </div>

                    {!isInstalled && isInstallable && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          void install();
                        }}
                        className="w-full min-h-[40px] px-2.5 rounded-xl text-left text-xs font-medium text-[#EA580C] hover:bg-amber-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Install App &amp; Phone Shortcuts</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void signOutUser();
                      }}
                      className="w-full min-h-[40px] px-2.5 rounded-xl text-left text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{isGuestMode ? 'Exit Guest Mode' : 'Sign Out'}</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Guest Sandbox Portal Switcher Bar (Scrollable on Mobile) */}
      {isGuestMode && (
        <div className="bg-amber-50/90 border-b border-amber-200 no-print">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span className="font-semibold text-amber-900 whitespace-nowrap">
                Guest Mode:
              </span>
              {(
                [
                  { id: 'member', label: 'Member' },
                  { id: 'guardian', label: 'Guardian' },
                  { id: 'doctor', label: 'Doctor' },
                  { id: 'admin', label: 'Super-Admin' },
                ] as Array<{ id: GuestRole; label: string }>
              ).map((portal) => {
                const selected = guestRole === portal.id;
                return (
                  <button
                    key={portal.id}
                    type="button"
                    onClick={() => {
                      enterGuestMode(portal.id);
                      scrollToTop();
                    }}
                    className={`min-h-[32px] px-3 py-1 rounded-full font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-[#EA580C] border-[#EA580C] text-white'
                        : 'bg-white border-amber-200 text-[#1F2937] hover:border-[#EA580C]'
                    }`}
                  >
                    {portal.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                exitGuestMode();
                scrollToTop();
              }}
              className="min-h-[32px] px-3 py-1 rounded-full bg-white border border-amber-300 hover:bg-red-50 hover:border-red-300 text-red-700 font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-20 md:pb-10">
        {activeRole === 'admin' && <AdminDashboard />}
        {activeRole === 'guardian' && <GuardianPortal />}
        {activeRole === 'member' && (
          <MemberPortal
            activeTab={memberTab}
            onChangeTab={handleSelectMemberTab}
            onOpenToughMoment={openToughMoment}
            onOpenDeviceGuard={() => setDeviceGuardOpen(true)}
            onOpenAiDrawer={() => setAiDrawerOpen(true)}
          />
        )}
        {activeRole === 'doctor' && <DoctorDashboard />}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation (Member Only) */}
      {activeRole === 'member' && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-[#F3F4F6] grid grid-cols-6 items-center no-print"
        >
          {MEMBER_NAV_TABS.map(({ id, label, Icon }) => {
            const active = memberTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectMemberTab(id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                  active ? 'text-[#EA580C]' : 'text-gray-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-[54px]">{label.split(' ')[0]}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Compact Bottom-Right Floating Sunny AI Chat Bubble Only */}
      {activeRole !== 'admin' && !aiDrawerOpen && (
        <motion.button
          type="button"
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setAiDrawerOpen(true)}
          aria-label="Open Sunny AI Chat"
          title="Sunny AI Companion"
          className="fixed bottom-16 md:bottom-6 right-4 md:right-6 z-20 w-13 h-13 rounded-full bg-white border border-amber-200 hover:border-[#EA580C] shadow-lg flex items-center justify-center cursor-pointer no-print"
        >
          <SolaceMascotAvatar size="sm" />
        </motion.button>
      )}

      {/* Overlays & Drawers */}
      <ToughMomentOverlay
        isOpen={toughMomentState.open}
        initialBanner={toughMomentState.banner}
        onClose={() => setToughMomentState({ open: false })}
      />

      <DeviceGuardDrawer
        isOpen={deviceGuardOpen}
        onClose={() => setDeviceGuardOpen(false)}
        onInterventionTriggered={(banner) => openToughMoment(banner)}
      />

      {activeRole !== 'admin' && (
        <SolaceAiCoach
          mode="drawer"
          isOpen={aiDrawerOpen}
          onClose={() => setAiDrawerOpen(false)}
          onTriggerToughMoment={openToughMoment}
        />
      )}

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-lg no-print"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode · Cached wellness data active</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const workspace = (
    <MapsRuntimeContext.Provider
      value={{ hasApiKey: Boolean(GOOGLE_MAPS_API_KEY), quotaExceeded: gmpQuotaExceeded }}
    >
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-amber-100 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 no-print"
        >
          <span>
            Google Maps demo quota reached for this session. Live GPS coordinates remain available
            while interactive map tiles are paused.
          </span>
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline text-amber-900 hover:text-amber-700"
          >
            Quota guidance
          </a>
        </div>
      )}
      <SolaceProvider>
        <SolaceWorkspace />
      </SolaceProvider>
    </MapsRuntimeContext.Provider>
  );

  if (!GOOGLE_MAPS_API_KEY) {
    return workspace;
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={['marker']}>
      {workspace}
    </APIProvider>
  );
}
