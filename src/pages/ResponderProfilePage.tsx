import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Car,
  HeartPulse,
  Loader2,
  Lock,
  Phone,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getQrProfileByToken, QR_TOKEN_PATTERN } from '../services/qrProfileService';
import type { QrProfile } from '../types/models';

type ViewState =
  | { status: 'loading' }
  | { status: 'invalid' }
  | { status: 'unauthorized' }
  | { status: 'not_found' }
  | { status: 'disabled'; data: QrProfile }
  | { status: 'ready'; data: QrProfile };

export const ResponderProfilePage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const { user, isAdmin, isResponder } = useAuth();
  const [state, setState] = useState<ViewState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!QR_TOKEN_PATTERN.test(token)) {
        setState({ status: 'invalid' });
        return;
      }
      setState({ status: 'loading' });
      try {
        const record = await getQrProfileByToken(token);
        if (cancelled) return;
        if (!record) {
          setState({ status: 'not_found' });
          return;
        }
        if (!record.enabled || !record.consentAccepted) {
          setState({ status: 'disabled', data: record });
          return;
        }
        setState({ status: 'ready', data: record });
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          message.includes('permission') ||
          message.includes('insufficient') ||
          message.includes('unauthorized') ||
          message.includes('missing or insufficient')
        ) {
          setState({ status: 'unauthorized' });
          return;
        }
        setState({ status: 'unauthorized' });
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const roleLabel =
    state.status === 'ready' || state.status === 'disabled'
      ? user?.uid === state.data.ownerId
        ? 'Owner Preview'
        : isAdmin
        ? 'Administrator Access'
        : 'Authorized Responder Access'
      : isAdmin
      ? 'Administrator'
      : isResponder
      ? 'Authorized Responder'
      : 'Standard Driver';

  const formatTimestamp = (data: QrProfile): string => {
    try {
      if (data.updatedAt && typeof data.updatedAt.toDate === 'function') {
        return data.updatedAt.toDate().toLocaleString();
      }
    } catch {
      // Ignore formatting error
    }
    return 'Recently synced';
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <Link
        to="/qr-profile"
        className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#0B192C] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Emergency QR
      </Link>

      {state.status === 'loading' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center justify-center gap-3 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-[#0B192C]" />
          Verifying authorization and loading profile...
        </div>
      )}

      {state.status === 'invalid' && (
        <div className="rounded-2xl border border-red-200 bg-white p-6 sm:p-8 text-center space-y-3">
          <AlertTriangle className="mx-auto h-10 w-10 text-[#DC2626]" />
          <h2 className="text-lg font-bold text-[#0B192C]">Invalid QR Profile Link</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            This link does not match a valid LIFE LINK secure QR token format. Verify the code and try scanning again.
          </p>
        </div>
      )}

      {state.status === 'unauthorized' && (
        <div className="rounded-2xl border border-orange-200 bg-white p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-[#EA580C] shrink-0">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0B192C]">
                Authorized Responder Access Required
              </h2>
              <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                Protected medical details and emergency contacts cannot be viewed by standard accounts, or this QR code may currently be disabled or revoked.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1">
            <div>
              <span className="font-semibold text-[#0B192C]">Signed in as:</span>{' '}
              {user?.email || 'Authenticated user'} ({roleLabel})
            </div>
            <div>
              If you are an official responder, ask a LIFE LINK administrator to authorize your account UID in Emergency QR &rarr; Authorized Responders.
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to="/qr-profile"
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744]"
            >
              Return to QR Profile
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
            >
              Home Dashboard
            </Link>
          </div>
        </div>
      )}

      {state.status === 'not_found' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="text-lg font-bold text-[#0B192C]">QR Profile Not Found or Revoked</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            No active record exists for this QR token. The owner may have rotated to a new QR code or deleted their profile.
          </p>
        </div>
      )}

      {state.status === 'disabled' && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50 p-6 sm:p-8 space-y-3">
          <div className="flex items-start gap-3">
            <Lock className="h-6 w-6 text-[#EA580C] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-[#0B192C]">QR Profile Paused</h2>
              <p className="mt-1 text-sm text-orange-950">
                You are seeing this owner preview because responder access is currently disabled or sharing consent is unchecked.
              </p>
              <Link
                to="/qr-profile"
                className="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132744]"
              >
                Enable in My QR Card
              </Link>
            </div>
          </div>
        </div>
      )}

      {state.status === 'ready' && (
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {/* High-Contrast Responder Header */}
          <div className="bg-[#0B192C] px-6 py-5 text-white space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-green-400">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{roleLabel}</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 shrink-0">
                <UserCircle2 className="h-7 w-7 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xl font-bold truncate">
                  {state.data.showName && state.data.displayName
                    ? state.data.displayName
                    : 'Name hidden by user'}
                </h2>
                <p className="text-xs text-slate-300">
                  Last synced: {formatTimestamp(state.data)}
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-6">
            {/* Blood Group & Medical Alerts */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-500">Blood Group</div>
                <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B192C]">
                  {state.data.showBloodGroup && state.data.bloodGroup
                    ? state.data.bloodGroup
                    : '—'}
                </div>
                {!state.data.showBloodGroup && (
                  <div className="text-[11px] text-slate-400 mt-0.5">Hidden by user</div>
                )}
              </div>

              <div
                className={`sm:col-span-2 rounded-xl border p-4 ${
                  state.data.showMedicalAlerts && state.data.medicalAlerts
                    ? 'border-red-200 bg-red-50'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#DC2626]">
                  <HeartPulse className="h-4 w-4 shrink-0" />
                  <span>Medical Alerts</span>
                </div>
                <p
                  className={`mt-1.5 text-sm leading-relaxed ${
                    state.data.showMedicalAlerts && state.data.medicalAlerts
                      ? 'font-semibold text-red-950'
                      : 'text-slate-500'
                  }`}
                >
                  {!state.data.showMedicalAlerts
                    ? 'Hidden by user'
                    : state.data.medicalAlerts || 'No medical alerts listed'}
                </p>
              </div>
            </div>

            {/* Emergency Contacts */}
            <section className="space-y-3 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-bold text-[#0B192C]">Emergency Contacts</h3>
              {!state.data.showContacts ? (
                <p className="text-sm text-slate-500">Hidden by user.</p>
              ) : state.data.contacts.length === 0 ? (
                <p className="text-sm text-slate-500">No emergency contacts shared.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {state.data.contacts.map((contact, idx) => (
                    <li
                      key={`${contact.phone}-${idx}`}
                      className="p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0B192C]">
                          {contact.name}
                          {contact.isPrimary && (
                            <span className="ml-2 text-xs font-semibold text-[#16A34A]">
                              Primary
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          <span className="font-sans">
                            {contact.relationship || 'Contact'} ·{' '}
                          </span>
                          {contact.phone}
                        </div>
                      </div>
                      <a
                        href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-red-700 shrink-0"
                      >
                        <Phone className="h-4 w-4" />
                        Call
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Vehicle Details */}
            <section className="space-y-2.5 border-t border-slate-100 pt-5">
              <div className="flex items-center gap-2">
                <Car className="h-4 w-4 text-[#0B192C]" />
                <h3 className="text-sm font-bold text-[#0B192C]">Vehicle Details</h3>
              </div>
              {!state.data.showVehicleDetails ? (
                <p className="text-sm text-slate-500">Hidden by user.</p>
              ) : !state.data.vehicleMakeModel &&
                !state.data.vehiclePlate &&
                !state.data.vehicleColor ? (
                <p className="text-sm text-slate-500">No vehicle details provided.</p>
              ) : (
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Make &amp; Model</dt>
                    <dd className="font-semibold text-[#0B192C] mt-0.5">
                      {state.data.vehicleMakeModel || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Plate</dt>
                    <dd className="font-semibold font-mono text-[#0B192C] mt-0.5">
                      {state.data.vehiclePlate || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Color</dt>
                    <dd className="font-semibold text-[#0B192C] mt-0.5">
                      {state.data.vehicleColor || '—'}
                    </dd>
                  </div>
                </dl>
              )}
            </section>

            <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-4 leading-relaxed">
              Notice: Information shown above is voluntarily provided by the registered driver and is not a verified clinical record or medical diagnosis.
            </p>
          </div>
        </article>
      )}
    </div>
  );
};
