import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  Home,
  LayoutDashboard,
  LogOut,
  MailCheck,
  MapPin,
  Menu,
  Navigation,
  QrCode,
  Settings,
  ShieldAlert,
  UserCircle2,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { resendVerificationEmail, signOutUser } from '../services/authService';
import { BrandLogo } from './BrandLogo';
import { CrashAlertOverlay } from './CrashAlertOverlay';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  isEmergency?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', shortLabel: 'Home', icon: Home },
  { to: '/map', label: 'Risk Map', shortLabel: 'Map', icon: MapPin },
  { to: '/alerts', label: 'Road Alerts', shortLabel: 'Alerts', icon: BellRing },
  { to: '/emergency', label: 'Emergency', shortLabel: 'SOS', icon: ShieldAlert, isEmergency: true },
  { to: '/rescue', label: 'Rescue Tracking', shortLabel: 'Rescue', icon: Navigation },
  { to: '/qr-profile', label: 'Emergency QR Profile', shortLabel: 'QR Card', icon: QrCode },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const BOTTOM_TAB_PATHS = ['/', '/map', '/alerts', '/emergency', '/settings'];

export const AppShell: React.FC = () => {
  const { user, profile, isAdmin, isEmailVerified, refreshAuthUser } = useAuth();
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const currentNav =
    location.pathname === '/profile'
      ? { label: 'User Profile' }
      : location.pathname === '/admin'
      ? { label: 'Admin Dashboard' }
      : location.pathname.startsWith('/responder/')
      ? { label: 'Responder Profile' }
      : NAV_ITEMS.find((item) => item.to === location.pathname) ?? { label: 'LIFE LINK' };

  const bottomItems = NAV_ITEMS.filter((item) => BOTTOM_TAB_PATHS.includes(item.to));

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/auth', { replace: true });
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setVerifyBusy(true);
    setVerifyMessage(null);
    try {
      await resendVerificationEmail(user);
      setVerifyMessage('Verification email sent. Check your inbox and spam folder.');
    } catch {
      setVerifyMessage('Could not resend verification email right now. Try again shortly.');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    setVerifyBusy(true);
    setVerifyMessage(null);
    try {
      const ok = await refreshAuthUser();
      if (!ok) {
        setVerifyMessage('Your email is not verified yet. Open the link in your inbox first.');
      }
    } finally {
      setVerifyBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop persistent dark navy sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0B192C] text-white sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-white/10">
          <BrandLogo variant="light" size="md" />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                    isActive
                      ? item.isEmergency
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-white/12 text-white'
                      : item.isEmergency
                      ? 'text-red-300 hover:bg-red-600/20 hover:text-white'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-amber-200 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <LayoutDashboard className="h-5 w-5 shrink-0" />
              <span className="truncate">Admin Dashboard</span>
            </NavLink>
          )}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          <NavLink
            to="/profile"
            className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                isActive ? 'bg-white/12 text-white' : 'text-slate-200 hover:bg-white/8'
              }`
            }
          >
            <UserCircle2 className="h-8 w-8 shrink-0 text-slate-300" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-white">
                {profile?.name || user?.displayName || 'Driver Profile'}
              </div>
              <div className="truncate text-xs text-slate-400">{user?.email}</div>
            </div>
          </NavLink>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Google Maps Platform Quota Notice (Case A demo key defense) */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs md:text-sm text-center sticky top-0 z-50">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Mobile Top App Bar (56px height) */}
        <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between gap-3 bg-[#0B192C] px-3 text-white pt-safe">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10 shrink-0"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-base font-bold tracking-tight">
            {currentNav.label}
          </span>
          <NavLink
            to="/profile"
            aria-label="User profile"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10 shrink-0"
          >
            <UserCircle2 className="h-6 w-6" />
          </NavLink>
        </header>

        {/* Desktop Compact Top Header */}
        <header className="hidden lg:flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-8 sticky top-0 z-20">
          <h1 className="text-lg font-bold tracking-tight text-[#0B192C] whitespace-nowrap shrink-0">
            {currentNav.label}
          </h1>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="outline" />
            <NavLink
              to="/emergency"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white transition hover:bg-red-700 whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-4 w-4" />
              Emergency SOS
            </NavLink>
          </div>
        </header>

        {/* Email verification notice for unverified Email/Password accounts */}
        {user && !isEmailVerified && (
          <div className="border-b border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-950 lg:px-8">
            <div className="mx-auto max-w-6xl flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <MailCheck className="h-5 w-5 text-[#EA580C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Verify your email to enable cloud sync</p>
                  <p className="text-xs text-orange-800">
                    {verifyMessage ||
                      `We sent a verification link to ${user.email}. Click it, then tap Check Status.`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => void handleResendVerification()}
                  className="min-h-[38px] rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-100 disabled:opacity-60 whitespace-nowrap"
                >
                  Resend Link
                </button>
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => void handleCheckVerified()}
                  className="min-h-[38px] rounded-lg bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60 whitespace-nowrap"
                >
                  Check Status
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Scrollable Content */}
        <main className="flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-8 lg:pb-10">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Slide-Over Navigation Drawer (all 7 routes + Profile) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col bg-[#0B192C] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <BrandLogo variant="light" size="sm" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `flex min-h-[46px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                        isActive
                          ? item.isEmergency
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-white/15 text-white'
                          : item.isEmergency
                          ? 'text-red-300 hover:bg-red-600/20'
                          : 'text-slate-200 hover:bg-white/10'
                      }`
                    }
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}

              <div className="my-3 border-t border-white/10" />

              {isAdmin && (
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    `flex min-h-[46px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      isActive ? 'bg-white/15 text-white' : 'text-amber-200 hover:bg-white/10'
                    }`
                  }
                >
                  <LayoutDashboard className="h-5 w-5 shrink-0" />
                  <span>Admin Dashboard</span>
                </NavLink>
              )}

              <NavLink
                to="/profile"
                className={({ isActive }) =>
                  `flex min-h-[46px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive ? 'bg-white/15 text-white' : 'text-slate-200 hover:bg-white/10'
                  }`
                }
              >
                <UserCircle2 className="h-5 w-5 shrink-0" />
                <span>User Profile</span>
              </NavLink>
            </nav>

            <div className="border-t border-white/10 p-4 space-y-2.5 pb-safe">
              <div className="px-1 text-xs text-slate-400 truncate">{user?.email}</div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar (Thumb-zone navigation, 60px) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
        aria-label="Bottom navigation"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                    item.isEmergency
                      ? isActive
                        ? 'text-[#DC2626]'
                        : 'text-red-600'
                      : isActive
                      ? 'text-[#0B192C]'
                      : 'text-slate-500'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={`flex h-7 w-11 items-center justify-center rounded-lg transition ${
                        isActive
                          ? item.isEmergency
                            ? 'bg-red-50'
                            : 'bg-slate-100'
                          : ''
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="leading-none whitespace-nowrap">{item.shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Offline Mode Indicator */}
      {!isOnline && (
        <div className="fixed bottom-20 left-4 z-40 flex items-center gap-2 rounded-xl bg-[#EA580C] px-3.5 py-2 text-xs font-semibold text-white shadow-lg lg:bottom-5">
          <WifiOff className="h-4 w-4 shrink-0" />
          Offline — showing cached data
        </div>
      )}

      {/* Global Smart Crash Detection Warning Overlay */}
      <CrashAlertOverlay />
    </div>
  );
};
