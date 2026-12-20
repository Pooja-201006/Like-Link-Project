import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ambulance,
  Building2,
  CheckCircle2,
  HeartPulse,
  Loader2,
  MapPin,
  Navigation,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AmbulanceCoordinationTab } from '../components/AmbulanceCoordinationTab';
import { HospitalMatchingTab } from '../components/HospitalMatchingTab';
import { RescueAdminTab } from '../components/RescueAdminTab';
import { VolunteerDashboardTab } from '../components/VolunteerDashboardTab';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import {
  subscribeAmbulances,
  subscribeHospitals,
} from '../services/ambulanceHospitalService';
import { formatUserFacingError } from '../services/firebase';
import {
  createRescueMeshDispatch,
  filterNearbyAvailableVolunteers,
  getSavedDispatchRadiusKm,
  listVerifiedAvailableVolunteers,
  resolveDispatchIncident,
  RESPONSE_STATUS_META,
  setSavedDispatchRadiusKm,
  subscribeIncidentResponses,
  subscribeOwnerIncidents,
  updateDispatchResponseStatus,
} from '../services/rescueMeshService';
import type {
  AmbulanceUnit,
  DispatchIncident,
  DispatchResponse,
  DispatchResponseStatus,
  HospitalRecord,
  VolunteerDirectoryEntry,
} from '../types/models';
import { formatCoordinates, formatDistance } from '../utils/geo';

type RescueTab = 'tracking' | 'volunteer' | 'ambulance' | 'hospitals' | 'admin';

export const RescueTrackingPage: React.FC = () => {
  const {
    user,
    isAdmin,
    isVerifiedVolunteer,
    isAmbulanceOperator,
    hospitalAdminHospitalId,
    isEmailVerified,
  } = useAuth();
  const gps = useJourney();

  const [activeTab, setActiveTab] = useState<RescueTab>('tracking');
  const [radiusKm, setRadiusKm] = useState<number>(() => getSavedDispatchRadiusKm());

  const [directory, setDirectory] = useState<VolunteerDirectoryEntry[]>([]);
  const [incidents, setIncidents] = useState<DispatchIncident[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [responses, setResponses] = useState<DispatchResponse[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceUnit[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [resolvingBusy, setResolvingBusy] = useState(false);
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshDirectory = useCallback(async () => {
    if (!user || !isEmailVerified) return;
    try {
      const list = await listVerifiedAvailableVolunteers();
      setDirectory(list);
    } catch {
      setDirectory([]);
    }
  }, [user, isEmailVerified]);

  useEffect(() => {
    void refreshDirectory();
  }, [refreshDirectory, activeTab]);

  // Real-time list of the emergency user's dispatch incidents
  useEffect(() => {
    if (!user || !isEmailVerified) {
      setIncidents([]);
      return;
    }
    const unsub = subscribeOwnerIncidents(
      user.uid,
      (items) => {
        setIncidents(items);
        setSelectedIncidentId((prev) => {
          if (prev && items.some((i) => i.incidentId === prev)) return prev;
          const active = items.find((i) => i.status === 'active' || i.status === 'open');
          return active?.incidentId || items[0]?.incidentId || null;
        });
      },
      (msg) => setError(msg)
    );
    return unsub;
  }, [user, isEmailVerified]);

  // Real-time volunteer response updates for the selected incident
  useEffect(() => {
    if (!user || !isEmailVerified || !selectedIncidentId) {
      setResponses([]);
      return;
    }
    const unsub = subscribeIncidentResponses(
      user.uid,
      selectedIncidentId,
      (items) => setResponses(items),
      (msg) => setError(msg)
    );
    return unsub;
  }, [user, isEmailVerified, selectedIncidentId]);

  // Real-time ambulance units & hospital readiness records
  useEffect(() => {
    if (!user || !isEmailVerified) {
      setAmbulances([]);
      setHospitals([]);
      return;
    }
    const unsubAmb = subscribeAmbulances(
      (items) => setAmbulances(items),
      (msg) => setError(msg)
    );
    const unsubHosp = subscribeHospitals(
      (items) => setHospitals(items),
      (msg) => setError(msg)
    );
    return () => {
      unsubAmb();
      unsubHosp();
    };
  }, [user, isEmailVerified]);

  const handleRadiusChange = (next: number) => {
    setRadiusKm(next);
    setSavedDispatchRadiusKm(next);
  };

  const handleStartTestDispatch = async () => {
    if (!user || !isEmailVerified) {
      setError('Verify your email address before creating a RescueMesh dispatch.');
      return;
    }
    let lat = gps.position?.lat ?? null;
    let lng = gps.position?.lng ?? null;
    if (lat === null || lng === null) {
      await gps.enableGpsAndConsent();
      gps.refreshGps();
      setNotice('GPS location requested. Wait a moment for coordinates to lock, then tap Test RescueMesh Dispatch again.');
      return;
    }

    setDispatchBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createRescueMeshDispatch({
        ownerId: user.uid,
        lat,
        lng,
        radiusKm,
        isTestEvent: true,
        triggerSource: 'rescuemesh_test',
      });
      setSelectedIncidentId(result.incident.incidentId);
      setNotice(
        `TEST RescueMesh dispatch created within ${radiusKm} km. Matched ${result.matchedCount} verified available volunteer(s). ${result.fcmMessage}`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setDispatchBusy(false);
    }
  };

  const handleResolveIncident = async (incidentId: string) => {
    setResolvingBusy(true);
    setError(null);
    setNotice(null);
    try {
      await resolveDispatchIncident(incidentId, 'resolved');
      setNotice('RescueMesh dispatch incident marked resolved.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setResolvingBusy(false);
    }
  };

  const handleAdvanceTestResponse = async (
    res: DispatchResponse,
    nextStatus: DispatchResponseStatus
  ) => {
    setSimulatingId(res.responseId);
    setError(null);
    try {
      await updateDispatchResponseStatus(res.responseId, nextStatus);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSimulatingId(null);
    }
  };

  const nearbyPreview =
    gps.position
      ? filterNearbyAvailableVolunteers(
          directory,
          gps.position.lat,
          gps.position.lng,
          radiusKm
        ).filter((m) => m.volunteer.uid !== user?.uid)
      : [];

  const activeIncident = incidents.find((i) => i.incidentId === selectedIncidentId) || null;
  const acceptedResponses = responses.filter((r) =>
    ['accepted', 'en_route', 'arrived', 'completed'].includes(r.status)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0B192C]">RescueMesh Network</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Coordinate nearby verified, first-aid-trained volunteers in real time without exposing victim medical records.
          </p>
        </div>
        <div className="text-xs font-semibold text-slate-500">
          Role: Emergency User
          {isVerifiedVolunteer ? ' · Verified Volunteer' : ''}
          {isAmbulanceOperator ? ' · Ambulance Operator' : ''}
          {hospitalAdminHospitalId ? ' · Hospital Admin' : ''}
          {isAdmin ? ' · Admin' : ''}
        </div>
      </div>

      {/* Underline Tab Bar */}
      <div className="flex border-b border-slate-200 overflow-x-auto" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tracking'}
          onClick={() => setActiveTab('tracking')}
          className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
            activeTab === 'tracking'
              ? 'border-[#0B192C] text-[#0B192C]'
              : 'border-transparent text-slate-500 hover:text-[#0B192C]'
          }`}
        >
          <Navigation className="h-4 w-4" />
          Rescue Tracking
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'volunteer'}
          onClick={() => setActiveTab('volunteer')}
          className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
            activeTab === 'volunteer'
              ? 'border-[#0B192C] text-[#0B192C]'
              : 'border-transparent text-slate-500 hover:text-[#0B192C]'
          }`}
        >
          <HeartPulse className="h-4 w-4" />
          Volunteer Dashboard
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ambulance'}
          onClick={() => setActiveTab('ambulance')}
          className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
            activeTab === 'ambulance'
              ? 'border-[#0B192C] text-[#0B192C]'
              : 'border-transparent text-slate-500 hover:text-[#0B192C]'
          }`}
        >
          <Ambulance className="h-4 w-4" />
          Ambulance
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'hospitals'}
          onClick={() => setActiveTab('hospitals')}
          className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
            activeTab === 'hospitals'
              ? 'border-[#0B192C] text-[#0B192C]'
              : 'border-transparent text-slate-500 hover:text-[#0B192C]'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Hospitals
        </button>

        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'admin'}
            onClick={() => setActiveTab('admin')}
            className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition ${
              activeTab === 'admin'
                ? 'border-[#0B192C] text-[#0B192C]'
                : 'border-transparent text-slate-500 hover:text-[#0B192C]'
            }`}
          >
            <Users className="h-4 w-4" />
            Verify Volunteers
          </button>
        )}
      </div>

      {activeTab === 'tracking' && (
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

          {/* Radius & Nearby Verified Volunteer Summary */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-[#0B192C]">Nearby Verified Responder Radius</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Only admin-verified, authorized volunteers with confirmed first aid training are eligible.
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
                  {radiusKm} km
                </div>
                <div className="text-xs text-slate-500">
                  {gps.position
                    ? `${nearbyPreview.length} available in range`
                    : 'Enable GPS to match'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="dispatch-radius" className="sr-only">
                RescueMesh search radius in kilometers
              </label>
              <input
                id="dispatch-radius"
                type="range"
                min={1}
                max={50}
                step={1}
                value={radiusKm}
                onChange={(e) => handleRadiusChange(Number(e.target.value))}
                className="w-full accent-[#0B192C]"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>1 km</span>
                <span>10 km</span>
                <span>25 km</span>
                <span>50 km</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={dispatchBusy}
                onClick={() => void handleStartTestDispatch()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
              >
                {dispatchBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Radio className="h-4 w-4" />
                )}
                Test RescueMesh Dispatch
              </button>

              <Link
                to="/emergency"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#DC2626] px-5 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                <ShieldAlert className="h-4 w-4" />
                Open Emergency SOS
              </Link>

              {!gps.position && (
                <button
                  type="button"
                  onClick={() => void gps.enableGpsAndConsent()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
                >
                  <MapPin className="h-4 w-4" />
                  Enable GPS
                </button>
              )}
            </div>
          </section>

          {/* Active / Selected Dispatch Incident & Real-Time Accepted Volunteers */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-[#0B192C]">Live Volunteer Response Tracking</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Real-time updates from nearby verified volunteers responding to your incident.
                </p>
              </div>
              {incidents.length > 0 && (
                <select
                  aria-label="Select dispatch incident"
                  value={selectedIncidentId || ''}
                  onChange={(e) => setSelectedIncidentId(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C]"
                >
                  {incidents.map((inc) => (
                    <option key={inc.incidentId} value={inc.incidentId}>
                      {inc.isTestEvent ? '[TEST] ' : ''}
                      {inc.status.toUpperCase()} · {inc.radiusKm} km ·{' '}
                      {inc.createdAt?.toDate ? inc.createdAt.toDate().toLocaleTimeString() : 'Pending'}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!activeIncident ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#0B192C]">No active RescueMesh dispatch</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  When an Emergency SOS or Crash Detection incident activates — or when you run a Test RescueMesh Dispatch — verified available volunteers within range appear here in real time.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`text-sm font-bold ${
                          activeIncident.status === 'active' || activeIncident.status === 'open'
                            ? 'text-[#DC2626]'
                            : 'text-[#16A34A]'
                        }`}
                      >
                        Incident {activeIncident.status.toUpperCase()}
                      </span>
                      {activeIncident.isTestEvent && (
                        <span className="text-[11px] font-bold text-[#A16207]">TEST SIMULATION</span>
                      )}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-600">
                      {formatCoordinates(activeIncident.lat, activeIncident.lng)} · Radius{' '}
                      {activeIncident.radiusKm} km · Accepted: {acceptedResponses.length} /{' '}
                      {responses.length}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      FCM Push Status:{' '}
                      {activeIncident.fcmStatus === 'sent'
                        ? 'Push delivered'
                        : activeIncident.fcmStatus === 'not_configured'
                        ? 'FCM server key not configured — real-time Firestore active'
                        : activeIncident.fcmStatus === 'no_tokens'
                        ? 'No volunteer push tokens registered — real-time Firestore active'
                        : activeIncident.fcmStatus}
                    </div>
                  </div>

                  {(activeIncident.status === 'active' || activeIncident.status === 'open') && (
                    <button
                      type="button"
                      disabled={resolvingBusy}
                      onClick={() => void handleResolveIncident(activeIncident.incidentId)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60 shrink-0"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Mark Resolved
                    </button>
                  )}
                </div>

                {responses.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No verified available volunteers were found within {activeIncident.radiusKm} km at dispatch time.
                    {isAdmin && (
                      <>
                        {' '}
                        Admins can seed prototype accounts under{' '}
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className="font-semibold text-[#0B192C] underline"
                        >
                          Verify Volunteers
                        </button>
                        .
                      </>
                    )}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {responses.map((res) => {
                      const meta = RESPONSE_STATUS_META[res.status];
                      const nextDemoStatus: DispatchResponseStatus | null =
                        res.status === 'request_received'
                          ? 'accepted'
                          : res.status === 'accepted'
                          ? 'en_route'
                          : res.status === 'en_route'
                          ? 'arrived'
                          : res.status === 'arrived'
                          ? 'completed'
                          : null;
                      return (
                        <li
                          key={res.responseId}
                          className="p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <ShieldCheck
                                className={`h-4 w-4 shrink-0 ${
                                  res.status === 'declined' ? 'text-slate-300' : 'text-[#16A34A]'
                                }`}
                              />
                              <span className="text-sm font-bold text-[#0B192C]">
                                {res.volunteerName}
                              </span>
                              <span className={`text-xs font-semibold ${meta.textClass}`}>
                                {meta.label}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {res.trainingLabel} · Approx.{' '}
                              <span className="font-mono tabular-nums">
                                {formatDistance(res.distanceKm)}
                              </span>
                            </div>
                          </div>

                          {isAdmin && res.isTestVolunteer && nextDemoStatus && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={simulatingId === res.responseId}
                                onClick={() =>
                                  void handleAdvanceTestResponse(res, nextDemoStatus)
                                }
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 disabled:opacity-50"
                              >
                                {simulatingId === res.responseId && (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                )}
                                Test: {RESPONSE_STATUS_META[nextDemoStatus].label}
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>

          <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-xs text-slate-700 leading-relaxed">
            <strong>Safety &amp; Privacy Notice:</strong> RescueMesh only alerts verified, first-aid-trained volunteers within the configured radius and never replaces official emergency services (112, 911, or 108). Victim medical profiles are protected and are never shared with volunteers through dispatch alerts.
          </div>
        </div>
      )}

      {activeTab === 'volunteer' && <VolunteerDashboardTab />}

      {activeTab === 'ambulance' && (
        <AmbulanceCoordinationTab
          ambulances={ambulances}
          hospitals={hospitals}
          selectedHospitalId={selectedHospitalId}
          activeIncidentId={activeIncident?.incidentId ?? null}
          activeIncidentLat={activeIncident?.lat ?? null}
          activeIncidentLng={activeIncident?.lng ?? null}
        />
      )}

      {activeTab === 'hospitals' && (
        <HospitalMatchingTab
          hospitals={hospitals}
          selectedHospitalId={selectedHospitalId}
          onSelectHospitalDestination={(id) => {
            setSelectedHospitalId(id);
            setActiveTab('ambulance');
          }}
          originLat={activeIncident?.lat ?? null}
          originLng={activeIncident?.lng ?? null}
        />
      )}

      {activeTab === 'admin' && isAdmin && <RescueAdminTab />}
    </div>
  );
};
