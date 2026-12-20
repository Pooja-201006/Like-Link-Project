import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  ShieldX,
  Trash2,
  Users,
} from 'lucide-react';
import { useJourney } from '../hooks/useJourney';
import { formatUserFacingError } from '../services/firebase';
import {
  listAllVolunteersAdmin,
  removeTestVolunteerAdmin,
  seedPrototypeTestVolunteers,
  setVolunteerVerificationAdmin,
  VOLUNTEER_STATUS_META,
} from '../services/rescueMeshService';
import type { VolunteerProfile } from '../types/models';

export const RescueAdminTab: React.FC = () => {
  const gps = useJourney();
  const [volunteers, setVolunteers] = useState<VolunteerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAllVolunteersAdmin();
      setVolunteers(list);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSeedTestVolunteers = async () => {
    setSeeding(true);
    setError(null);
    setNotice(null);
    const lat = gps.position?.lat ?? 12.9716;
    const lng = gps.position?.lng ?? 77.5946;
    try {
      const count = await seedPrototypeTestVolunteers(lat, lng);
      await loadAll();
      setNotice(
        `Seeded ${count} clearly labeled TEST VOLUNTEER accounts near ${lat.toFixed(4)}, ${lng.toFixed(4)}.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleVerify = async (
    vol: VolunteerProfile,
    status: 'verified' | 'rejected' | 'revoked'
  ) => {
    setBusyUid(vol.uid);
    setError(null);
    setNotice(null);
    try {
      await setVolunteerVerificationAdmin(vol, status);
      await loadAll();
      setNotice(
        status === 'verified'
          ? `${vol.name} is now verified and authorized for RescueMesh.`
          : `${vol.name} has been marked ${status}.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemoveTest = async (vol: VolunteerProfile) => {
    setBusyUid(vol.uid);
    setError(null);
    setNotice(null);
    try {
      await removeTestVolunteerAdmin(vol.uid);
      setVolunteers((prev) => prev.filter((v) => v.uid !== vol.uid));
      setNotice(`Removed test volunteer ${vol.name}.`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyUid(null);
    }
  };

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

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-[#0B192C]">Prototype Test Volunteers</h3>
          <p className="mt-0.5 text-xs text-slate-600 max-w-xl leading-relaxed">
            Seed 3 synthetic, clearly labeled <strong>TEST VOLUNTEER</strong> accounts near your current GPS coordinates to safely test radius matching, acceptance, and live status progression without dispatching untrained individuals.
          </p>
        </div>
        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedTestVolunteers()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60 shrink-0"
        >
          {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
          Seed Test Volunteers
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-[#0B192C]">
            Volunteer Verification Queue ({volunteers.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Verify first aid credentials before authorizing any volunteer. Untrained users cannot be authorized.
          </p>
        </div>

        {loading ? (
          <div className="py-4 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading volunteer registrations...
          </div>
        ) : volunteers.length === 0 ? (
          <p className="text-sm text-slate-500 py-2">
            No volunteer registrations found yet. Use &ldquo;Seed Test Volunteers&rdquo; above for prototype testing or submit an application on the Volunteer Dashboard tab.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {volunteers.map((vol) => {
              const isBusy = busyUid === vol.uid;
              return (
                <li
                  key={vol.uid}
                  className="py-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-[#0B192C]">{vol.name}</span>
                      <span
                        className={`text-xs font-semibold ${
                          vol.verificationStatus === 'verified' && vol.authorized
                            ? 'text-[#16A34A]'
                            : vol.verificationStatus === 'pending'
                            ? 'text-[#EA580C]'
                            : 'text-[#DC2626]'
                        }`}
                      >
                        {vol.verificationStatus.toUpperCase()}
                      </span>
                      {vol.isTestVolunteer && (
                        <span className="text-[11px] font-bold text-[#A16207]">TEST</span>
                      )}
                      <span className="text-xs text-slate-400">
                        · {VOLUNTEER_STATUS_META[vol.availability].label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      {vol.firstAidTraining || 'No training listed'}
                      {vol.certificationId ? ` (${vol.certificationId})` : ''}
                      {' · '}
                      {vol.hasFirstAidTraining ? 'Training confirmed' : 'Untrained — blocked'}
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {vol.phone} · UID: {vol.uid}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {vol.verificationStatus !== 'verified' ? (
                      <button
                        type="button"
                        disabled={isBusy || !vol.hasFirstAidTraining}
                        onClick={() => void handleVerify(vol, 'verified')}
                        title={
                          vol.hasFirstAidTraining
                            ? 'Verify and authorize volunteer'
                            : 'Cannot authorize untrained user'
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-40"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Approve
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleVerify(vol, 'revoked')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                      >
                        <ShieldX className="h-3.5 w-3.5" />
                        Revoke
                      </button>
                    )}

                    {vol.isTestVolunteer && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRemoveTest(vol)}
                        aria-label={`Remove test volunteer ${vol.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
