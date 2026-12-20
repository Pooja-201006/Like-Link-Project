import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Loader2,
  MapPin,
  Navigation,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import {
  AMBULANCE_STATUS_META,
  grantAmbulanceOperator,
  listAmbulanceOperators,
  requestAmbulanceDispatch,
  respondToAmbulanceRequest,
  revokeAmbulanceOperator,
  seedDemoAmbulances,
  updateAmbulanceStatusAndLocation,
} from '../services/ambulanceHospitalService';
import { formatUserFacingError } from '../services/firebase';
import type {
  AmbulanceOperatorRecord,
  AmbulanceUnit,
  HospitalRecord,
} from '../types/models';
import { distanceKm, formatCoordinates, formatDistance } from '../utils/geo';
import { estimateTravelMinutes } from '../utils/hospitalMatcher';
import { AmbulanceMapPanel } from './AmbulanceMapPanel';

interface AmbulanceCoordinationTabProps {
  ambulances: AmbulanceUnit[];
  hospitals: HospitalRecord[];
  selectedHospitalId: string | null;
  activeIncidentId: string | null;
  activeIncidentLat: number | null;
  activeIncidentLng: number | null;
}

export const AmbulanceCoordinationTab: React.FC<AmbulanceCoordinationTabProps> = ({
  ambulances,
  hospitals,
  selectedHospitalId,
  activeIncidentId,
  activeIncidentLat,
  activeIncidentLng,
}) => {
  const { user, isAdmin, isAmbulanceOperator, isEmailVerified } = useAuth();
  const gps = useJourney();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const simTimerRef = useRef<number | null>(null);

  const [operators, setOperators] = useState<AmbulanceOperatorRecord[]>([]);
  const [newOpUid, setNewOpUid] = useState('');
  const [newOpOrg, setNewOpOrg] = useState('');
  const [grantingOp, setGrantingOp] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canOperate = isAdmin || isAmbulanceOperator;
  const incidentLat = activeIncidentLat ?? gps.position?.lat ?? null;
  const incidentLng = activeIncidentLng ?? gps.position?.lng ?? null;

  const destinationHospital =
    hospitals.find((h) => h.hospitalId === selectedHospitalId) || null;

  const activeAssignedAmbulance =
    ambulances.find(
      (a) =>
        (user && a.assignedOwnerId === user.uid && a.availability !== 'available') ||
        a.availability === 'en_route' ||
        a.availability === 'assigned' ||
        a.availability === 'requested'
    ) || ambulances[0] || null;

  const loadOperators = useCallback(async () => {
    if (!isAdmin || !isEmailVerified) return;
    try {
      const list = await listAmbulanceOperators();
      setOperators(list);
    } catch {
      setOperators([]);
    }
  }, [isAdmin, isEmailVerified]);

  useEffect(() => {
    void loadOperators();
  }, [loadOperators]);

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimulatingId(null);
  }, []);

  useEffect(() => {
    return () => stopSimulation();
  }, [stopSimulation]);

  const handleSeedDemo = async () => {
    if (!user || !isAdmin) return;
    setSeeding(true);
    setError(null);
    setNotice(null);
    const lat = incidentLat ?? 12.9716;
    const lng = incidentLng ?? 77.5946;
    try {
      const count = await seedDemoAmbulances(user.uid, lat, lng);
      setNotice(
        `Seeded ${count} clearly labeled SIMULATED ambulance unit(s) near ${lat.toFixed(4)}, ${lng.toFixed(4)}.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleRequestAmbulance = async (amb: AmbulanceUnit) => {
    if (!user || !isEmailVerified) {
      setError('Verify your email address before requesting an ambulance.');
      return;
    }
    if (incidentLat === null || incidentLng === null) {
      await gps.enableGpsAndConsent();
      gps.refreshGps();
      setNotice('GPS requested. Wait for coordinates to lock, then request an ambulance.');
      return;
    }
    setBusyId(amb.ambulanceId);
    setError(null);
    setNotice(null);
    try {
      await requestAmbulanceDispatch({
        ambulance: amb,
        ownerId: user.uid,
        incidentId: activeIncidentId || `req_${Date.now()}`,
        incidentLat,
        incidentLng,
        destinationHospital,
      });
      setNotice(
        `Request sent to ${amb.ambulanceId}${amb.isSimulated ? ' (SIMULATED DEMO UNIT)' : ''}. An authorized operator must accept or reject.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleOperatorDecision = async (amb: AmbulanceUnit, decision: 'accept' | 'reject') => {
    setBusyId(amb.ambulanceId);
    setError(null);
    setNotice(null);
    try {
      await respondToAmbulanceRequest(amb, decision);
      setNotice(
        decision === 'accept'
          ? `${amb.ambulanceId} accepted the emergency request.`
          : `${amb.ambulanceId} rejected the request and returned to Available.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleStartSimulatedMovement = (amb: AmbulanceUnit) => {
    stopSimulation();
    const targetHospital =
      hospitals.find((h) => h.hospitalId === amb.destinationHospitalId) || destinationHospital;
    const targetLat =
      amb.availability === 'arrived' && targetHospital
        ? targetHospital.lat
        : amb.incidentLat ?? incidentLat;
    const targetLng =
      amb.availability === 'arrived' && targetHospital
        ? targetHospital.lng
        : amb.incidentLng ?? incidentLng;

    if (targetLat === null || targetLng === null) {
      setError('No incident or destination coordinates available to simulate movement.');
      return;
    }

    setSimulatingId(amb.ambulanceId);
    setError(null);
    setNotice(`SIMULATED MOVEMENT active for ${amb.ambulanceId} (demo GPS updates every 2.5s).`);

    let currentLat = amb.lat;
    let currentLng = amb.lng;
    let steps = 0;
    const maxSteps = 12;

    const runStep = async () => {
      steps += 1;
      const t = Math.min(1, steps / maxSteps);
      const nextLat = Number((amb.lat + (targetLat - amb.lat) * t).toFixed(5));
      const nextLng = Number((amb.lng + (targetLng - amb.lng) * t).toFixed(5));
      currentLat = nextLat;
      currentLng = nextLng;
      const remKm = distanceKm(currentLat, currentLng, targetLat, targetLng);
      const eta = remKm < 0.08 ? 0 : estimateTravelMinutes(remKm);
      const arrived = steps >= maxSteps || remKm < 0.08;

      try {
        await updateAmbulanceStatusAndLocation(amb.ambulanceId, {
          lat: nextLat,
          lng: nextLng,
          etaMinutes: eta,
          availability: arrived ? 'arrived' : 'en_route',
        });
      } catch (err) {
        stopSimulation();
        setError(formatUserFacingError(err));
        return;
      }

      if (arrived) {
        stopSimulation();
        setNotice(`${amb.ambulanceId} (SIMULATED) reached the target coordinates.`);
      }
    };

    void runStep();
    simTimerRef.current = window.setInterval(() => {
      void runStep();
    }, 2500);
  };

  const handleUpdateRealGps = async (amb: AmbulanceUnit) => {
    if (!gps.position) {
      await gps.enableGpsAndConsent();
      gps.refreshGps();
      setNotice('GPS requested. Wait for fix, then tap Update Real GPS.');
      return;
    }
    setBusyId(amb.ambulanceId);
    setError(null);
    try {
      const targetLat = amb.incidentLat ?? incidentLat;
      const targetLng = amb.incidentLng ?? incidentLng;
      const eta =
        targetLat !== null && targetLng !== null
          ? estimateTravelMinutes(distanceKm(gps.position.lat, gps.position.lng, targetLat, targetLng))
          : null;
      await updateAmbulanceStatusAndLocation(amb.ambulanceId, {
        lat: gps.position.lat,
        lng: gps.position.lng,
        etaMinutes: eta,
      });
      setNotice(`Updated real GPS position for ${amb.ambulanceId}.`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (
    amb: AmbulanceUnit,
    patch: Parameters<typeof updateAmbulanceStatusAndLocation>[1]
  ) => {
    setBusyId(amb.ambulanceId);
    setError(null);
    try {
      await updateAmbulanceStatusAndLocation(amb.ambulanceId, patch);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setGrantingOp(true);
    setError(null);
    setNotice(null);
    try {
      await grantAmbulanceOperator(user.uid, newOpUid, newOpOrg);
      setNewOpUid('');
      setNewOpOrg('');
      await loadOperators();
      setNotice('Ambulance operator authorization granted.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setGrantingOp(false);
    }
  };

  const handleRevokeOperator = async (uid: string) => {
    if (!isAdmin) return;
    setError(null);
    try {
      await revokeAmbulanceOperator(uid);
      setOperators((prev) => prev.filter((o) => o.uid !== uid));
      setNotice('Ambulance operator authorization revoked.');
    } catch (err) {
      setError(formatUserFacingError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-950 leading-relaxed">
        <strong>Simulated Prototype Mode:</strong> Real ambulance dispatch requires an authorized EMS integration. Demo units marked <strong>SIMULATED</strong> move along estimated coordinates for prototype testing only — always dial local emergency services (112, 911, or 108) in a real emergency.
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Live / Simulated Movement Map */}
      <AmbulanceMapPanel
        ambulances={ambulances}
        activeAmbulance={activeAssignedAmbulance}
        incidentLat={incidentLat}
        incidentLng={incidentLng}
        destinationHospital={
          (activeAssignedAmbulance?.destinationHospitalId
            ? hospitals.find((h) => h.hospitalId === activeAssignedAmbulance.destinationHospitalId)
            : null) || destinationHospital
        }
      />

      {/* Ambulance Fleet / Request & Operator Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">
              {canOperate ? 'Ambulance Operator Dashboard' : 'Nearby Ambulance Units'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {destinationHospital
                ? `Selected hospital destination: ${destinationHospital.name}`
                : 'Optionally pick a matched hospital under the Hospitals tab as destination.'}
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedDemo()}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white hover:bg-[#132744] disabled:opacity-60 shrink-0"
            >
              {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ambulance className="h-4 w-4" />}
              Seed Demo Ambulances
            </button>
          )}
        </div>

        {ambulances.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">
            No ambulance units registered yet.
            {isAdmin ? ' Tap "Seed Demo Ambulances" above to add clearly labeled simulated units.' : ''}
          </p>
        ) : (
          <ul className="space-y-4">
            {ambulances.map((amb) => {
              const meta = AMBULANCE_STATUS_META[amb.availability];
              const isBusy = busyId === amb.ambulanceId;
              const isSimulating = simulatingId === amb.ambulanceId;
              const distFromUser =
                incidentLat !== null && incidentLng !== null
                  ? distanceKm(amb.lat, amb.lng, incidentLat, incidentLng)
                  : null;
              const canManageUnit =
                isAdmin || (isAmbulanceOperator && amb.operatorId === user?.uid);

              return (
                <li
                  key={amb.ambulanceId}
                  className="rounded-xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-sm font-bold text-[#0B192C]">
                          {amb.ambulanceId}
                        </span>
                        <span className={`text-xs font-bold ${meta.textClass}`}>
                          {meta.label}
                        </span>
                        {amb.isSimulated && (
                          <span className="text-[11px] font-bold text-[#A16207]">
                            SIMULATED
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600">
                        Driver: <strong>{amb.driverName}</strong> · Callsign:{' '}
                        <span className="font-mono">{amb.driverCallsign}</span>
                      </div>
                    </div>

                    <div className="text-left sm:text-right text-xs font-mono tabular-nums text-slate-600">
                      <div>{formatCoordinates(amb.lat, amb.lng)}</div>
                      <div>
                        {distFromUser !== null
                          ? `Approx. ${formatDistance(distFromUser)}`
                          : 'GPS pending'}
                        {typeof amb.etaMinutes === 'number'
                          ? ` · ETA ~${amb.etaMinutes} min`
                          : ''}
                      </div>
                    </div>
                  </div>

                  {(amb.assignedIncidentId || amb.destinationName) && (
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 grid grid-cols-1 gap-1 sm:grid-cols-2">
                      <div>
                        <span className="font-semibold text-[#0B192C]">Assigned Incident:</span>{' '}
                        <span className="font-mono">{amb.assignedIncidentId || 'None'}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-[#0B192C]">Destination:</span>{' '}
                        {amb.destinationName || 'Not selected'}
                      </div>
                    </div>
                  )}

                  {/* Emergency User Request Button */}
                  <div className="flex flex-wrap items-center gap-2">
                    {amb.availability === 'available' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRequestAmbulance(amb)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Ambulance className="h-4 w-4" />
                        )}
                        Request Ambulance
                      </button>
                    )}

                    {/* Operator / Admin Accept or Reject Pending Request */}
                    {canManageUnit && amb.requestStatus === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOperatorDecision(amb, 'accept')}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-60"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          Accept Request
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOperatorDecision(amb, 'reject')}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 text-xs font-bold text-[#DC2626] hover:bg-red-50 disabled:opacity-60"
                        >
                          <XCircle className="h-4 w-4" />
                          Reject
                        </button>
                      </>
                    )}

                    {/* Operator / Admin Status & Movement Controls */}
                    {canManageUnit &&
                      amb.requestStatus === 'accepted' &&
                      (amb.availability === 'assigned' || amb.availability === 'en_route') && (
                        <>
                          {isSimulating ? (
                            <button
                              type="button"
                              onClick={stopSimulation}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#EA580C] px-3.5 text-xs font-semibold text-white"
                            >
                              <Square className="h-3.5 w-3.5" />
                              Stop Simulation
                            </button>
                          ) : amb.isSimulated ? (
                            <button
                              type="button"
                              onClick={() => handleStartSimulatedMovement(amb)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 text-xs font-semibold text-white hover:bg-[#132744]"
                            >
                              <Play className="h-3.5 w-3.5" />
                              Simulate Movement
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUpdateRealGps(amb)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            Update Real GPS
                          </button>

                          {amb.availability === 'assigned' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleStatusChange(amb, { availability: 'en_route' })
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              Mark En Route
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleStatusChange(amb, { availability: 'arrived', etaMinutes: 0 })
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 text-xs font-semibold text-white"
                          >
                            Mark Arrived
                          </button>
                        </>
                      )}

                    {canManageUnit && amb.availability === 'arrived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleStatusChange(amb, { availability: 'completed' })
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 text-xs font-semibold text-white"
                      >
                        Mark Completed
                      </button>
                    )}

                    {canManageUnit && amb.availability !== 'available' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          stopSimulation();
                          void handleStatusChange(amb, { clearAssignment: true });
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Available
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Admin-Only Operator Role Management */}
      {isAdmin && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-[#0B192C]">Authorized Ambulance Operators</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Only authorized operators or admins can accept/reject requests or update ambulance positions.
            </p>
          </div>
          <form onSubmit={(e) => void handleGrantOperator(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newOpUid}
              onChange={(e) => setNewOpUid(e.target.value)}
              placeholder="Operator Firebase UID"
              className="min-h-[42px] rounded-xl border border-slate-300 px-3 font-mono text-xs focus:border-[#0B192C] focus:outline-none"
            />
            <input
              type="text"
              required
              maxLength={120}
              value={newOpOrg}
              onChange={(e) => setNewOpOrg(e.target.value)}
              placeholder="Service / Unit Name"
              className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none"
            />
            <button
              type="submit"
              disabled={grantingOp}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
            >
              <UserCheck className="h-4 w-4" />
              Grant Operator Role
            </button>
          </form>

          {operators.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {operators.map((op) => (
                <li key={op.uid} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-[#0B192C]">{op.organization}</span>{' '}
                    <span className="font-mono text-slate-500">({op.uid})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeOperator(op.uid)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 px-2.5 font-semibold text-[#DC2626] hover:bg-red-50"
                  >
                    <UserX className="h-3.5 w-3.5" />
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
