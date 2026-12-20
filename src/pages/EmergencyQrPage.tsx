import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCircle2,
  UserX,
} from 'lucide-react';
import { QrScannerPanel } from '../components/QrScannerPanel';
import { useAuth } from '../hooks/useAuth';
import { formatUserFacingError } from '../services/firebase';
import { listEmergencyContacts } from '../services/profileService';
import {
  buildQrProfileUrl,
  deleteQrProfile,
  generateSecureQrToken,
  getOwnQrProfile,
  grantResponderRole,
  listResponders,
  revokeResponderRole,
  rotateQrProfileToken,
  saveQrProfile,
  type QrVisibilityOptions,
} from '../services/qrProfileService';
import type { EmergencyContact, QrProfile, ResponderRecord } from '../types/models';

type PageTab = 'card' | 'scan' | 'responders';

const DEFAULT_OPTIONS: QrVisibilityOptions = {
  enabled: false,
  consentAccepted: false,
  showName: true,
  showContacts: true,
  showBloodGroup: true,
  showMedicalAlerts: true,
  showVehicleDetails: true,
};

export const EmergencyQrPage: React.FC = () => {
  const { user, profile, isAdmin, isResponder, isEmailVerified } = useAuth();

  const [activeTab, setActiveTab] = useState<PageTab>('card');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'rotate' | 'delete' | null>(null);

  const [qrDoc, setQrDoc] = useState<QrProfile | null>(null);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [options, setOptions] = useState<QrVisibilityOptions>(DEFAULT_OPTIONS);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [responders, setResponders] = useState<ResponderRecord[]>([]);
  const [respondersLoading, setRespondersLoading] = useState(false);
  const [newResponderUid, setNewResponderUid] = useState('');
  const [newResponderOrg, setNewResponderOrg] = useState('');
  const [grantingResponder, setGrantingResponder] = useState(false);
  const [revokingUid, setRevokingUid] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOwnData = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [existingQr, contactList] = await Promise.all([
        getOwnQrProfile(user.uid),
        listEmergencyContacts(user.uid),
      ]);
      setContacts(contactList);
      if (existingQr) {
        setQrDoc(existingQr);
        setOptions({
          enabled: existingQr.enabled,
          consentAccepted: existingQr.consentAccepted,
          showName: existingQr.showName,
          showContacts: existingQr.showContacts,
          showBloodGroup: existingQr.showBloodGroup,
          showMedicalAlerts: existingQr.showMedicalAlerts,
          showVehicleDetails: existingQr.showVehicleDetails,
        });
      } else {
        setQrDoc(null);
        setOptions(DEFAULT_OPTIONS);
      }
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  }, [user, isEmailVerified]);

  const loadResponders = useCallback(async () => {
    if (!isAdmin || !isEmailVerified) return;
    setRespondersLoading(true);
    try {
      const list = await listResponders();
      setResponders(list);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setRespondersLoading(false);
    }
  }, [isAdmin, isEmailVerified]);

  useEffect(() => {
    void loadOwnData();
  }, [loadOwnData]);

  useEffect(() => {
    if (activeTab === 'responders' && isAdmin) {
      void loadResponders();
    }
  }, [activeTab, isAdmin, loadResponders]);

  useEffect(() => {
    let cancelled = false;
    if (!qrDoc?.token) {
      setQrDataUrl(null);
      return;
    }
    const url = buildQrProfileUrl(qrDoc.token);
    QRCode.toDataURL(url, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B192C', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrDoc?.token]);

  const handleSaveCard = async () => {
    if (!user) return;
    if (!isEmailVerified) {
      setError('Verify your email address before creating or updating your Emergency QR Card.');
      return;
    }
    if (options.enabled && !options.consentAccepted) {
      setError('Accept the voluntary sharing consent before enabling responder access.');
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const isNew = !qrDoc;
      const token = qrDoc?.token || generateSecureQrToken();
      const saved = await saveQrProfile(user.uid, token, isNew, options, profile, contacts);
      setQrDoc(saved);
      setNotice(
        isNew
          ? 'Unique Emergency QR Card created. Only a secure lookup link is encoded inside the QR image.'
          : saved.enabled
          ? 'Emergency QR Card synced. Authorized responders can view only the fields toggled ON.'
          : 'Emergency QR Card saved in disabled state. Responders cannot access it right now.'
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRotateToken = async () => {
    if (!user) return;
    setRotating(true);
    setError(null);
    setNotice(null);
    setConfirmAction(null);
    try {
      const rotated = await rotateQrProfileToken(
        user.uid,
        qrDoc?.token || null,
        options,
        profile,
        contacts
      );
      setQrDoc(rotated);
      setNotice(
        'New QR token issued. Your previous QR link and any printed copies are now permanently invalid.'
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setRotating(false);
    }
  };

  const handleDeleteCard = async () => {
    if (!qrDoc) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    setConfirmAction(null);
    try {
      await deleteQrProfile(qrDoc.token);
      setQrDoc(null);
      setOptions(DEFAULT_OPTIONS);
      setNotice('Emergency QR Card revoked and deleted. Any previous QR code will no longer resolve.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyLink = async () => {
    if (!qrDoc?.token) return;
    const url = buildQrProfileUrl(qrDoc.token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError('Could not copy automatically. Use the Preview Card link to open it directly.');
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl || !qrDoc?.token) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `life-link-emergency-qr-${qrDoc.token.slice(3, 11)}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleGrantResponder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setGrantingResponder(true);
    setError(null);
    setNotice(null);
    try {
      await grantResponderRole(user.uid, newResponderUid, newResponderOrg);
      setNewResponderUid('');
      setNewResponderOrg('');
      await loadResponders();
      setNotice('Responder access granted. That account can now open enabled QR profiles.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setGrantingResponder(false);
    }
  };

  const handleRevokeResponder = async (targetUid: string) => {
    if (!isAdmin) return;
    setRevokingUid(targetUid);
    setError(null);
    setNotice(null);
    try {
      await revokeResponderRole(targetUid);
      setResponders((prev) => prev.filter((r) => r.uid !== targetUid));
      setNotice('Responder access revoked.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setRevokingUid(null);
    }
  };

  const activeAlertsPreview = [
    profile?.allergies?.trim() ? `Allergies: ${profile.allergies.trim()}` : '',
    profile?.medicalNotes?.trim() || '',
  ]
    .filter(Boolean)
    .join(' · ');

  const vehiclePreview = [
    profile?.vehicleColor?.trim() || '',
    profile?.vehicleMakeModel?.trim() || '',
    profile?.vehiclePlate?.trim() ? `(${profile.vehiclePlate.trim()})` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const roleLabel = isAdmin
    ? 'Administrator'
    : isResponder
    ? 'Authorized Responder'
    : 'Standard Driver';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0B192C]">Emergency QR Profile</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Generate a private, revocable QR link for authorized responders or scan another card.
          </p>
        </div>
        <Link
          to="/profile"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#0B192C] hover:underline shrink-0"
        >
          <UserCircle2 className="h-4 w-4" />
          Edit Profile &amp; Contacts
        </Link>
      </div>

      {/* Clean Underline Tab Bar */}
      <div className="flex border-b border-slate-200 overflow-x-auto" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'card'}
          onClick={() => setActiveTab('card')}
          className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
            activeTab === 'card'
              ? 'border-[#0B192C] text-[#0B192C]'
              : 'border-transparent text-slate-500 hover:text-[#0B192C]'
          }`}
        >
          <QrCode className="h-4 w-4" />
          My QR Card
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'scan'}
          onClick={() => setActiveTab('scan')}
          className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
            activeTab === 'scan'
              ? 'border-[#0B192C] text-[#0B192C]'
              : 'border-transparent text-slate-500 hover:text-[#0B192C]'
          }`}
        >
          <ScanLine className="h-4 w-4" />
          Scan QR
        </button>
        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'responders'}
            onClick={() => setActiveTab('responders')}
            className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
              activeTab === 'responders'
                ? 'border-[#0B192C] text-[#0B192C]'
                : 'border-transparent text-slate-500 hover:text-[#0B192C]'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            Authorized Responders
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-[#DC2626] mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#16A34A] mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {activeTab === 'card' && (
        <>
          {!isEmailVerified ? (
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-6 text-sm text-orange-950 flex items-start gap-3">
              <Lock className="h-5 w-5 text-[#EA580C] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Email verification required</p>
                <p className="mt-1 text-orange-900">
                  Verify your email address using the banner above before generating a cloud-backed Emergency QR Profile.
                </p>
              </div>
            </div>
          ) : loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center gap-3 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-[#0B192C]" />
              Loading Emergency QR settings...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column: Generated QR Card */}
              <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col items-center text-center space-y-5 h-fit">
                <div className="w-full flex items-center justify-between border-b border-slate-100 pb-3 text-left">
                  <div>
                    <h3 className="text-base font-bold text-[#0B192C]">Responder QR Code</h3>
                    <p
                      className={`text-xs font-semibold mt-0.5 ${
                        qrDoc?.enabled
                          ? 'text-[#16A34A]'
                          : qrDoc
                          ? 'text-[#EA580C]'
                          : 'text-slate-500'
                      }`}
                    >
                      {qrDoc?.enabled
                        ? 'Active · Authorized responders only'
                        : qrDoc
                        ? 'Paused · Access disabled'
                        : 'Not generated yet'}
                    </p>
                  </div>
                  <ShieldCheck
                    className={`h-6 w-6 shrink-0 ${
                      qrDoc?.enabled ? 'text-[#16A34A]' : 'text-slate-300'
                    }`}
                  />
                </div>

                {qrDoc && qrDataUrl ? (
                  <div className="rounded-2xl border-2 border-[#0B192C]/10 bg-white p-4">
                    <img
                      src={qrDataUrl}
                      alt="LIFE LINK secure Emergency QR code"
                      className="h-56 w-56 sm:h-64 sm:w-64"
                    />
                  </div>
                ) : (
                  <div className="flex h-60 w-60 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-6 text-slate-400 space-y-2">
                    <QrCode className="h-12 w-12" />
                    <p className="text-xs font-medium text-slate-500">
                      Configure consent &amp; visibility, then click Create QR Card.
                    </p>
                  </div>
                )}

                <p className="text-xs text-slate-500 leading-relaxed max-w-xs">
                  This QR code encodes only a random, non-guessable lookup link. No medical data, phone numbers, or names are stored inside the QR image.
                </p>

                {qrDoc && (
                  <div className="w-full space-y-3 pt-1">
                    <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-mono text-slate-600 break-all">
                      ID: {qrDoc.token.slice(0, 15)}...{qrDoc.token.slice(-6)}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadPng}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                      >
                        <Download className="h-4 w-4" />
                        Download PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                      >
                        {copiedLink ? (
                          <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedLink ? 'Copied' : 'Copy Link'}
                      </button>
                    </div>

                    <Link
                      to={`/responder/${qrDoc.token}`}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-200"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Preview Responder View
                    </Link>

                    {confirmAction === 'rotate' ? (
                      <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-left space-y-2.5">
                        <p className="text-xs text-orange-950 font-medium">
                          Generate a brand-new QR code? Any previously printed copies will stop working immediately.
                        </p>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="min-h-[34px] rounded-lg border border-orange-300 bg-white px-3 text-xs font-semibold text-orange-900"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={rotating}
                            onClick={() => void handleRotateToken()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#EA580C] px-3 text-xs font-semibold text-white"
                          >
                            {rotating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            Confirm Rotate
                          </button>
                        </div>
                      </div>
                    ) : confirmAction === 'delete' ? (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-left space-y-2.5">
                        <p className="text-xs text-red-900 font-medium">
                          Permanently revoke and delete this QR profile? This removes shared copies immediately.
                        </p>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="min-h-[34px] rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-900"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => void handleDeleteCard()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-semibold text-white"
                          >
                            {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            Revoke QR
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setConfirmAction('rotate')}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#EA580C] hover:bg-orange-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Rotate Token
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction('delete')}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#DC2626] hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke &amp; Delete
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Right Column: Privacy, Consent & Field Visibility */}
              <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-bold text-[#0B192C]">Privacy &amp; Visibility Controls</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fields turned OFF are cleared from your QR record — only selected details are stored for authorized responders.
                  </p>
                </div>

                {/* Consent & Master Toggle */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.consentAccepted}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setOptions((prev) => ({
                          ...prev,
                          consentAccepted: checked,
                          enabled: checked ? prev.enabled : false,
                        }));
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      I voluntarily consent to sharing the selected details below with verified LIFE LINK emergency responders and administrators when my QR code is scanned. I can revoke access at any time.
                    </span>
                  </label>

                  <div className="pt-2 border-t border-slate-200">
                    <label className="flex items-center justify-between gap-4 cursor-pointer">
                      <div>
                        <div className="text-sm font-bold text-[#0B192C]">
                          Enable Responder Access
                        </div>
                        <div className="text-xs text-slate-500">
                          Turn off to temporarily pause scanning without deleting your QR code.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={options.enabled}
                        disabled={!options.consentAccepted}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="h-5 w-5 rounded border-slate-300 accent-[#16A34A] shrink-0 disabled:opacity-40"
                      />
                    </label>
                  </div>
                </div>

                {/* Per-Field Visibility Switches */}
                <div className="divide-y divide-slate-100">
                  <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B192C]">Full Name</div>
                      <div className="text-xs text-slate-500 truncate">
                        {profile?.name || user?.displayName || 'Not set'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={options.showName}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, showName: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
                    />
                  </label>

                  <div className="py-3.5 space-y-2">
                    <label className="flex items-start justify-between gap-4 cursor-pointer">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0B192C]">
                          Emergency Contacts
                        </div>
                        <div className="text-xs text-slate-500">
                          {contacts.length === 0
                            ? 'No emergency contacts saved yet'
                            : `${contacts.length} contact${contacts.length === 1 ? '' : 's'} saved`}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={options.showContacts}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, showContacts: e.target.checked }))
                        }
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
                      />
                    </label>
                    {options.showContacts && profile?.contactsShareConsent !== true && (
                      <div className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-950">
                        Emergency contact sharing consent is currently OFF in your profile. Contacts will remain hidden until you enable{' '}
                        <Link to="/profile" className="font-semibold underline">
                          Allow emergency contacts on my QR Profile
                        </Link>{' '}
                        and re-sync.
                      </div>
                    )}
                  </div>

                  <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B192C]">Blood Group</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {profile?.bloodType || 'Not specified'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={options.showBloodGroup}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, showBloodGroup: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
                    />
                  </label>

                  <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B192C]">
                        Medical Alerts (Allergies &amp; Notes)
                      </div>
                      <div className="text-xs text-slate-500">
                        {activeAlertsPreview || 'None listed'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={options.showMedicalAlerts}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, showMedicalAlerts: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
                    />
                  </label>

                  <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B192C]">Vehicle Details</div>
                      <div className="text-xs text-slate-500">
                        {vehiclePreview || 'Not provided'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={options.showVehicleDetails}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, showVehicleDetails: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
                    />
                  </label>
                </div>

                <div className="pt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    Re-sync after editing profile or contacts.
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveCard()}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {qrDoc ? 'Save & Sync Card' : 'Create QR Card'}
                  </button>
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {activeTab === 'scan' && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            <Lock
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                isAdmin || isResponder ? 'text-[#16A34A]' : 'text-[#EA580C]'
              }`}
            />
            <div>
              <span className="font-semibold text-[#0B192C]">Current access level: {roleLabel}.</span>{' '}
              {isAdmin || isResponder
                ? 'You are authorized to open enabled driver Emergency QR Profiles.'
                : 'You can open and preview your own QR card, but protected profiles belonging to other drivers require an authorized responder account.'}
            </div>
          </div>
          <QrScannerPanel />
        </div>
      )}

      {activeTab === 'responders' && isAdmin && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleGrantResponder(e)}
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
          >
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-[#0B192C]">Grant Responder Access</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign role-based read access to enabled Emergency QR Profiles by Firebase User UID. Users cannot self-assign this role.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="responder-uid" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Firebase User UID
                </label>
                <input
                  id="responder-uid"
                  type="text"
                  required
                  value={newResponderUid}
                  onChange={(e) => setNewResponderUid(e.target.value)}
                  placeholder="Enter user UID"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-xs focus:border-[#0B192C] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="responder-org" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Organization / Unit
                </label>
                <input
                  id="responder-org"
                  type="text"
                  required
                  maxLength={120}
                  value={newResponderOrg}
                  onChange={(e) => setNewResponderOrg(e.target.value)}
                  placeholder="e.g., City EMS Unit 4"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={grantingResponder}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
              >
                {grantingResponder ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}
                Grant Access
              </button>
            </div>
          </form>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0B192C] border-b border-slate-100 pb-3">
              Authorized Responders ({responders.length})
            </h3>

            {respondersLoading ? (
              <div className="flex items-center gap-2 text-sm text-slate-500 py-3">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading responders...
              </div>
            ) : responders.length === 0 ? (
              <p className="text-sm text-slate-500">
                No external responder accounts have been authorized yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {responders.map((record) => (
                  <li
                    key={record.uid}
                    className="py-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#0B192C]">
                        {record.organization}
                      </div>
                      <div className="text-xs font-mono text-slate-500 break-all">
                        UID: {record.uid}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={revokingUid === record.uid}
                      onClick={() => void handleRevokeResponder(record.uid)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50 disabled:opacity-50 shrink-0"
                    >
                      {revokingUid === record.uid ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserX className="h-3.5 w-3.5" />
                      )}
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
