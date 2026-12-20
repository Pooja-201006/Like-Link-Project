import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ExternalLink,
  HeartPulse,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import {
  fetchServerFcmStatus,
  requestFcmToken,
  subscribeForegroundFcmMessages,
  type ServerFcmStatus,
} from '../services/fcmService';
import { formatUserFacingError } from '../services/firebase';
import {
  getOwnVolunteerProfile,
  registerOrUpdateVolunteerProfile,
  RESPONSE_STATUS_META,
  saveVolunteerFcmToken,
  subscribeVolunteerRequests,
  updateDispatchResponseStatus,
  updateVolunteerOperationalStatus,
  VOLUNTEER_STATUS_META,
} from '../services/rescueMeshService';
import type {
  DispatchResponse,
  DispatchResponseStatus,
  VolunteerAvailabilityStatus,
  VolunteerProfile,
} from '../types/models';
import { formatCoordinates, formatDistance } from '../utils/geo';
import { LIMITS, sanitizePhoneInput } from '../utils/validation';

export const VolunteerDashboardTab: React.FC = () => {
  const { user, profile, isEmailVerified, refreshProfile } = useAuth();
  const gps = useJourney();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [busyResponseId, setBusyResponseId] = useState<string | null>(null);

  const [volunteer, setVolunteer] = useState<VolunteerProfile | null>(null);
  const [requests, setRequests] = useState<DispatchResponse[]>([]);
  const [fcmServerStatus, setFcmServerStatus] = useState<ServerFcmStatus | null>(null);
  const [fcmMessage, setFcmMessage] = useState<string | null>(null);
  const [fcmBusy, setFcmBusy] = useState(false);

  // Registration / Edit Form State
  const [name, setName] = useState(profile?.name || user?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [bio, setBio] = useState('');
  const [firstAidTraining, setFirstAidTraining] = useState('');
  const [certificationId, setCertificationId] = useState('');
  const [hasFirstAidTraining, setHasFirstAidTraining] = useState(false);
  const [locationConsent, setLocationConsent] = useState(false);
  const [availability, setAvailability] = useState<'available' | 'unavailable'>('available');
  const [editingProfile, setEditingProfile] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const seenRequestIdsRef = useRef<Set<string>>(new Set());

  const loadVolunteer = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [vol, serverFcm] = await Promise.all([
        getOwnVolunteerProfile(user.uid),
        fetchServerFcmStatus(),
      ]);
      setFcmServerStatus(serverFcm);
      setVolunteer(vol);
      if (vol) {
        setName(vol.name);
        setPhone(vol.phone);
        setBio(vol.bio);
        setFirstAidTraining(vol.firstAidTraining);
        setCertificationId(vol.certificationId);
        setHasFirstAidTraining(vol.hasFirstAidTraining);
        setLocationConsent(vol.locationConsent);
        setAvailability(vol.availability === 'unavailable' ? 'unavailable' : 'available');
      }
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  }, [user, isEmailVerified]);

  useEffect(() => {
    void loadVolunteer();
  }, [loadVolunteer]);

  // Real-time volunteer incoming dispatch requests subscription
  useEffect(() => {
    if (!user || !isEmailVerified || !volunteer) {
      setRequests([]);
      return;
    }
    const unsub = subscribeVolunteerRequests(
      user.uid,
      (items) => {
        setRequests(items);
        // Trigger a local browser notification for newly arrived requests when tab is open
        for (const req of items) {
          if (
            req.status === 'request_received' &&
            !seenRequestIdsRef.current.has(req.responseId)
          ) {
            seenRequestIdsRef.current.add(req.responseId);
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(
                  req.isTestIncident
                    ? 'LIFE LINK RescueMesh — TEST Request'
                    : 'LIFE LINK RescueMesh — Emergency Request',
                  {
                    body: `Incident approx. ${formatDistance(req.distanceKm)} away. Open LIFE LINK to accept or decline.`,
                    tag: `rescuemesh-${req.responseId}`,
                  }
                );
              } catch {
                // Ignore Notification errors
              }
            }
          }
        }
      },
      (msg) => setError(msg)
    );
    return unsub;
  }, [user, isEmailVerified, volunteer?.uid]);

  // Subscribe to foreground FCM messages if supported & configured
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void subscribeForegroundFcmMessages((payload) => {
      const title = payload.notification?.title || 'RescueMesh Alert';
      const body = payload.notification?.body || 'New emergency response request received.';
      setNotice(`${title}: ${body}`);
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  const handleRequestGps = async () => {
    setError(null);
    await gps.enableGpsAndConsent();
    gps.refreshGps();
    setLocationConsent(true);
    setNotice('GPS location permission requested for RescueMesh radius matching.');
  };

  const handleEnableFcm = async () => {
    if (!user) return;
    setFcmBusy(true);
    setFcmMessage(null);
    try {
      const result = await requestFcmToken();
      setFcmMessage(result.message);
      if (result.token && volunteer) {
        await saveVolunteerFcmToken(user.uid, result.token);
        setVolunteer({ ...volunteer, fcmToken: result.token });
      }
    } finally {
      setFcmBusy(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isEmailVerified) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await registerOrUpdateVolunteerProfile(user.uid, volunteer, {
        name,
        phone,
        bio,
        firstAidTraining,
        certificationId,
        hasFirstAidTraining,
        locationConsent,
        availability,
        lat: locationConsent && gps.position ? gps.position.lat : volunteer?.lat ?? null,
        lng: locationConsent && gps.position ? gps.position.lng : volunteer?.lng ?? null,
      });
      setVolunteer(saved);
      setEditingProfile(false);
      await refreshProfile();
      setNotice(
        volunteer
          ? 'Volunteer profile updated.'
          : 'Registration submitted with Pending verification. An administrator must verify your first aid credentials before you can receive live dispatches.'
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSetAvailability = async (next: 'available' | 'unavailable') => {
    if (!user || !volunteer) return;
    setUpdatingStatus(true);
    setError(null);
    setNotice(null);
    try {
      const coords =
        volunteer.locationConsent && gps.position
          ? { lat: gps.position.lat, lng: gps.position.lng }
          : null;
      await updateVolunteerOperationalStatus(user.uid, volunteer, next, coords);
      setVolunteer({
        ...volunteer,
        availability: next,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      });
      setAvailability(next);
      setNotice(`Status updated to ${VOLUNTEER_STATUS_META[next].label}.`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleResponseAction = async (
    req: DispatchResponse,
    nextStatus: DispatchResponseStatus
  ) => {
    if (!user || !volunteer) return;
    setBusyResponseId(req.responseId);
    setError(null);
    setNotice(null);
    try {
      await updateDispatchResponseStatus(req.responseId, nextStatus);
      const nextVolStatus: VolunteerAvailabilityStatus =
        nextStatus === 'declined' || nextStatus === 'completed' ? 'available' : nextStatus;
      const coords =
        volunteer.locationConsent && gps.position
          ? { lat: gps.position.lat, lng: gps.position.lng }
          : null;
      await updateVolunteerOperationalStatus(user.uid, volunteer, nextVolStatus, coords);
      setVolunteer({ ...volunteer, availability: nextVolStatus });
      setNotice(
        nextStatus === 'declined'
          ? 'Request declined. Status returned to Available.'
          : `Response updated to ${RESPONSE_STATUS_META[nextStatus].label}.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyResponseId(null);
    }
  };

  if (!isEmailVerified) {
    return (
      <div className="rounded-2xl border border-orange-200 bg-orange-50 p-6 text-sm text-orange-950 flex items-start gap-3">
        <Lock className="h-5 w-5 text-[#EA580C] shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Email verification required</p>
          <p className="mt-1 text-orange-900">
            Verify your email address before registering as a First Aid Volunteer.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center gap-3 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-[#0B192C]" />
        Loading Volunteer Dashboard...
      </div>
    );
  }

  const showForm = !volunteer || editingProfile;
  const isAuthorized =
    volunteer?.verificationStatus === 'verified' &&
    volunteer?.authorized &&
    volunteer?.hasFirstAidTraining;

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900"
        >
          <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {volunteer && !editingProfile && (
        <>
          {/* Volunteer Status Header Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h3 className="text-base font-bold text-[#0B192C]">{volunteer.name}</h3>
                  <span
                    className={`text-xs font-bold ${
                      isAuthorized
                        ? 'text-[#16A34A]'
                        : volunteer.verificationStatus === 'pending'
                        ? 'text-[#EA580C]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {isAuthorized
                      ? 'Verified & Authorized'
                      : volunteer.verificationStatus === 'pending'
                      ? 'Pending Admin Verification'
                      : volunteer.verificationStatus === 'rejected'
                      ? 'Verification Rejected'
                      : 'Access Revoked'}
                  </span>
                  {volunteer.isTestVolunteer && (
                    <span className="text-xs font-bold text-[#A16207]">TEST VOLUNTEER</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {volunteer.firstAidTraining || 'No training listed'}
                  {volunteer.certificationId ? ` · ID: ${volunteer.certificationId}` : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setEditingProfile(true)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 shrink-0"
              >
                Edit Profile
              </button>
            </div>

            {!isAuthorized && (
              <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-950 leading-relaxed">
                <strong>Untrained or unverified accounts are never dispatched.</strong> Only administrators can verify and authorize volunteers after reviewing first aid training credentials.
              </div>
            )}

            {/* Current Operational Status & Quick Availability Controls */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-500">Current Status</div>
                <div className="flex items-center gap-2 text-base font-bold">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      VOLUNTEER_STATUS_META[volunteer.availability].dotClass
                    }`}
                  />
                  <span className={VOLUNTEER_STATUS_META[volunteer.availability].textClass}>
                    {VOLUNTEER_STATUS_META[volunteer.availability].label}
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={updatingStatus || volunteer.availability === 'available'}
                    onClick={() => void handleSetAvailability('available')}
                    className={`inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg px-3 text-xs font-semibold transition ${
                      volunteer.availability === 'available'
                        ? 'bg-[#16A34A] text-white'
                        : 'border border-slate-300 bg-white text-[#0B192C] hover:bg-slate-100'
                    }`}
                  >
                    Available
                  </button>
                  <button
                    type="button"
                    disabled={updatingStatus || volunteer.availability === 'unavailable'}
                    onClick={() => void handleSetAvailability('unavailable')}
                    className={`inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg px-3 text-xs font-semibold transition ${
                      volunteer.availability === 'unavailable'
                        ? 'bg-[#0B192C] text-white'
                        : 'border border-slate-300 bg-white text-[#0B192C] hover:bg-slate-100'
                    }`}
                  >
                    Unavailable
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-500">Location &amp; Push Alerts</div>
                <div className="text-xs font-mono text-slate-700">
                  {typeof volunteer.lat === 'number' && typeof volunteer.lng === 'number'
                    ? formatCoordinates(volunteer.lat, volunteer.lng)
                    : 'No GPS coordinates saved'}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleRequestGps()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-100"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Update GPS
                  </button>
                  <button
                    type="button"
                    disabled={fcmBusy}
                    onClick={() => void handleEnableFcm()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-100 disabled:opacity-50"
                  >
                    {fcmBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Bell className="h-3.5 w-3.5" />
                    )}
                    Enable FCM
                  </button>
                </div>
                {(fcmMessage || fcmServerStatus?.message) && (
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {fcmMessage || fcmServerStatus?.message}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Live Incoming Dispatch Requests */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B192C]">Incoming Emergency Requests</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Victim medical records are protected and never exposed inside dispatch requests.
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                {requests.length} total
              </span>
            </div>

            {requests.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-500">
                No emergency requests received right now. Keep your status Available with GPS enabled when ready to respond.
              </div>
            ) : (
              <ul className="space-y-3">
                {requests.map((req) => {
                  const meta = RESPONSE_STATUS_META[req.status];
                  const isBusy = busyResponseId === req.responseId;
                  return (
                    <li
                      key={req.responseId}
                      className={`rounded-xl border p-4 space-y-3 ${
                        req.status === 'request_received'
                          ? 'border-orange-300 bg-orange-50'
                          : req.status === 'accepted' ||
                            req.status === 'en_route' ||
                            req.status === 'arrived'
                          ? 'border-green-200 bg-green-50/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className={`text-sm font-bold ${meta.textClass}`}>
                              {meta.label}
                            </span>
                            {req.isTestIncident && (
                              <span className="text-[11px] font-bold text-[#A16207]">
                                TEST INCIDENT
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-700">
                            {formatCoordinates(req.incidentLat, req.incidentLng)} · Approx.{' '}
                            <strong>{formatDistance(req.distanceKm)}</strong> away
                          </div>
                        </div>

                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${req.incidentLat},${req.incidentLng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-semibold text-[#0B192C] hover:underline shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Directions
                        </a>
                      </div>

                      {req.status === 'request_received' && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleResponseAction(req, 'accepted')}
                            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-4 w-4" />
                            )}
                            ACCEPT
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleResponseAction(req, 'declined')}
                            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-[#DC2626] hover:bg-red-50 disabled:opacity-60"
                          >
                            <XCircle className="h-4 w-4" />
                            DECLINE
                          </button>
                        </div>
                      )}

                      {req.status === 'accepted' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResponseAction(req, 'en_route')}
                          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
                        >
                          <Navigation className="h-4 w-4" />
                          Mark En Route
                        </button>
                      )}

                      {req.status === 'en_route' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResponseAction(req, 'arrived')}
                          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
                        >
                          <MapPin className="h-4 w-4" />
                          Mark Arrived
                        </button>
                      )}

                      {req.status === 'arrived' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResponseAction(req, 'completed')}
                          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Mark Completed
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmitRegistration(e)}
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
        >
          <div className="border-b border-slate-100 pb-3 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <HeartPulse className="h-5 w-5 text-[#DC2626]" />
                <h3 className="text-base font-bold text-[#0B192C]">
                  {volunteer ? 'Update Volunteer Profile' : 'First Aid Volunteer Registration'}
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                All new registrations require admin verification of first aid training before participating in live dispatches.
              </p>
            </div>
            {volunteer && (
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="text-xs font-semibold text-slate-500 hover:text-[#0B192C]"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="vol-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="vol-name"
                type="text"
                required
                maxLength={LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="vol-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Phone Number (Private)
              </label>
              <input
                id="vol-phone"
                type="tel"
                required
                maxLength={LIMITS.PHONE_MAX}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                placeholder="+1 555 0100"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vol-bio" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Basic Profile / Background
            </label>
            <textarea
              id="vol-bio"
              rows={2}
              maxLength={300}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short summary of emergency response experience..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B192C] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="vol-training" className="block text-xs font-semibold text-slate-700 mb-1.5">
                First Aid Training / Qualification
              </label>
              <input
                id="vol-training"
                type="text"
                maxLength={240}
                value={firstAidTraining}
                onChange={(e) => setFirstAidTraining(e.target.value)}
                placeholder="e.g., Red Cross First Aid & CPR"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="vol-cert-id" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Certificate / Badge ID (Optional)
              </label>
              <input
                id="vol-cert-id"
                type="text"
                maxLength={80}
                value={certificationId}
                onChange={(e) => setCertificationId(e.target.value)}
                placeholder="For admin verification"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-xs focus:border-[#0B192C] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
              <input
                type="checkbox"
                checked={hasFirstAidTraining}
                onChange={(e) => setHasFirstAidTraining(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C]"
              />
              <span>
                I hold valid first aid training and understand that untrained accounts are never dispatched.
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
              <input
                type="checkbox"
                checked={locationConsent}
                onChange={(e) => setLocationConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C]"
              />
              <span>
                Allow RescueMesh to use my GPS coordinates solely for nearby incident distance matching while Available.
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void handleRequestGps()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-100"
              >
                <MapPin className="h-3.5 w-3.5" />
                {gps.position ? 'Refresh GPS Location' : 'Grant Location Permission'}
              </button>

              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value as 'available' | 'unavailable')}
                aria-label="Initial availability"
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C]"
              >
                <option value="available">Status: Available</option>
                <option value="unavailable">Status: Unavailable</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {volunteer ? 'Save Volunteer Profile' : 'Submit Volunteer Application'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
