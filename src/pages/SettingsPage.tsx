import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, CheckCircle2, Loader2, LogOut, MapPin, Smartphone } from 'lucide-react';
import { CrashDetectionPanel } from '../components/CrashDetectionPanel';
import { CrashSeverityPanel } from '../components/CrashSeverityPanel';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useAuth } from '../hooks/useAuth';
import { signOutUser } from '../services/authService';
import {
  checkPushNotificationSupport,
  FIREBASE_MESSAGING_VAPID_CONFIGURED,
  formatUserFacingError,
} from '../services/firebase';
import { updateUserProfile } from '../services/profileService';

export const SettingsPage: React.FC = () => {
  const { user, profile, isEmailVerified, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [fcmSupport, setFcmSupport] = useState<{ supported: boolean; reason?: string } | null>(null);
  const [busyField, setBusyField] = useState<'gps' | 'fcm' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void checkPushNotificationSupport().then(setFcmSupport);
  }, []);

  const handleToggleLocationConsent = async () => {
    if (!user) return;
    if (!isEmailVerified) {
      setError('Verify your email address to save preferences to the cloud.');
      return;
    }
    setBusyField('gps');
    setError(null);
    setNotice(null);
    try {
      const next = !profile?.locationConsent;
      await updateUserProfile(user.uid, { locationConsent: next });
      await refreshProfile();
      setNotice(next ? 'GPS location consent enabled.' : 'GPS location consent revoked.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyField(null);
    }
  };

  const handleToggleFcm = async () => {
    if (!user) return;
    if (!isEmailVerified) {
      setError('Verify your email address to save notification preferences.');
      return;
    }
    setBusyField('fcm');
    setError(null);
    setNotice(null);
    try {
      const next = !profile?.fcmEnabled;
      if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setError('Browser notification permission was not granted.');
          setBusyField(null);
          return;
        }
      }
      await updateUserProfile(user.uid, { fcmEnabled: next });
      await refreshProfile();
      setNotice(
        next
          ? FIREBASE_MESSAGING_VAPID_CONFIGURED
            ? 'Push notification preference enabled.'
            : 'Notification preference saved. Add VITE_FIREBASE_VAPID_KEY to activate Firebase Cloud Messaging delivery.'
          : 'Push notifications disabled.'
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyField(null);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/auth', { replace: true });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-[#0B192C]">Settings</h2>
        <p className="text-sm text-slate-600">
          Manage privacy permissions, notifications, app installation, and account access.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
          <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Privacy & Permissions */}
      <section className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
        <div className="p-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <MapPin className="h-5 w-5 text-[#0B192C] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">GPS Location Tracking</h3>
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                Explicit, revocable consent for reading your device coordinates during active trips and Risk Map browsing.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyField === 'gps'}
            onClick={() => void handleToggleLocationConsent()}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              profile?.locationConsent
                ? 'bg-[#16A34A] text-white hover:bg-green-700'
                : 'border border-slate-300 bg-white text-[#0B192C] hover:bg-slate-50'
            }`}
          >
            {busyField === 'gps' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : profile?.locationConsent ? (
              'Enabled'
            ) : (
              'Enable'
            )}
          </button>
        </div>

        <div className="p-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Bell className="h-5 w-5 text-[#0B192C] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">Push Notifications (FCM)</h3>
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                {fcmSupport === null
                  ? 'Checking browser support...'
                  : !fcmSupport.supported
                  ? fcmSupport.reason
                  : FIREBASE_MESSAGING_VAPID_CONFIGURED
                  ? 'Browser supports Firebase Cloud Messaging.'
                  : 'Browser supports push messaging. VAPID key integration placeholder (VITE_FIREBASE_VAPID_KEY not yet set).'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyField === 'fcm' || fcmSupport?.supported === false}
            onClick={() => void handleToggleFcm()}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 disabled:opacity-50 ${
              profile?.fcmEnabled
                ? 'bg-[#16A34A] text-white hover:bg-green-700'
                : 'border border-slate-300 bg-white text-[#0B192C] hover:bg-slate-50'
            }`}
          >
            {busyField === 'fcm' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : profile?.fcmEnabled ? (
              'Enabled'
            ) : (
              'Enable'
            )}
          </button>
        </div>

        <div className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Smartphone className="h-5 w-5 text-[#0B192C] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">Install Progressive Web App</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Add LIFE LINK to your Android or iOS home screen for full-screen mobile access.
              </p>
            </div>
          </div>
          <PWAInstallButton variant="solid" />
        </div>
      </section>

      {/* Smart Crash Detection & Motion Sensors */}
      <CrashDetectionPanel />

      {/* Experimental AI Crash Severity Estimation & Audio/MFCC */}
      <CrashSeverityPanel />

      {/* Legal & Safety Notice */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 text-xs text-slate-600 leading-relaxed">
        <h3 className="text-sm font-bold text-[#0B192C]">Terms & Safety Notice</h3>
        <p>
          LIFE LINK integrates Google Maps Platform features and is subject to the{' '}
          <a
            href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium text-[#1E3A5F]"
          >
            Google Maps End User Terms
          </a>{' '}
          and{' '}
          <a
            href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium text-[#1E3A5F]"
          >
            Google Privacy Policy
          </a>
          .
        </p>
        <p>
          This application is a road safety coordination aid and must not replace official emergency dispatch services or certified medical record systems. Always dial your local emergency services number directly in an emergency.
        </p>
      </section>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-6 py-2.5 text-sm font-semibold text-[#DC2626] hover:bg-red-50"
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>
    </div>
  );
};
