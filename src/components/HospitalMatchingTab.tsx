import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  Navigation,
  Phone,
  Plus,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import {
  createHospitalRecord,
  deleteHospitalAdmin,
  grantHospitalAdmin,
  listHospitalAdmins,
  revokeHospitalAdmin,
  seedSampleHospitals,
  updateHospitalReadiness,
} from '../services/ambulanceHospitalService';
import { formatUserFacingError } from '../services/firebase';
import type { HospitalAdminRecord, HospitalRecord } from '../types/models';
import { matchHospitals, type HospitalMatchCriteria } from '../utils/hospitalMatcher';

interface HospitalMatchingTabProps {
  hospitals: HospitalRecord[];
  selectedHospitalId: string | null;
  onSelectHospitalDestination: (hospitalId: string) => void;
  originLat: number | null;
  originLng: number | null;
}

export const HospitalMatchingTab: React.FC<HospitalMatchingTabProps> = ({
  hospitals,
  selectedHospitalId,
  onSelectHospitalDestination,
  originLat,
  originLng,
}) => {
  const { user, isAdmin, hospitalAdminHospitalId, isEmailVerified } = useAuth();
  const gps = useJourney();

  const [criteria, setCriteria] = useState<HospitalMatchCriteria>({
    requireEmergencyDept: true,
    requireTraumaCare: true,
    requireIcu: false,
    requireTraumaTeam: false,
  });

  const [seeding, setSeeding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    emergencyDeptAvailable: true,
    traumaCareAvailable: true,
    icuAvailable: false,
    icuBedsReported: '',
    traumaTeamAvailable: false,
    contactPhone: '',
    contactEmail: '',
    availabilityIsSimulated: true,
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLoc, setNewLoc] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [creating, setCreating] = useState(false);

  const [hospAdmins, setHospAdmins] = useState<HospitalAdminRecord[]>([]);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminHospId, setNewAdminHospId] = useState('');
  const [newAdminOrg, setNewAdminOrg] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const lat = originLat ?? gps.position?.lat ?? null;
  const lng = originLng ?? gps.position?.lng ?? null;

  const ranked = matchHospitals(hospitals, lat, lng, criteria);

  const loadHospitalAdmins = useCallback(async () => {
    if (!isAdmin || !isEmailVerified) return;
    try {
      setHospAdmins(await listHospitalAdmins());
    } catch {
      setHospAdmins([]);
    }
  }, [isAdmin, isEmailVerified]);

  useEffect(() => {
    void loadHospitalAdmins();
  }, [loadHospitalAdmins]);

  const handleSeedSamples = async () => {
    if (!user || !isAdmin) return;
    setSeeding(true);
    setError(null);
    setNotice(null);
    const seedLat = lat ?? 12.9716;
    const seedLng = lng ?? 77.5946;
    try {
      const count = await seedSampleHospitals(user.uid, seedLat, seedLng);
      setNotice(
        `Seeded ${count} SAMPLE hospital records with simulated availability flags near ${seedLat.toFixed(4)}, ${seedLng.toFixed(4)}.`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSeeding(false);
    }
  };

  const startEdit = (h: HospitalRecord) => {
    setEditingId(h.hospitalId);
    setEditDraft({
      emergencyDeptAvailable: h.emergencyDeptAvailable,
      traumaCareAvailable: h.traumaCareAvailable,
      icuAvailable: h.icuAvailable,
      icuBedsReported: typeof h.icuBedsReported === 'number' ? String(h.icuBedsReported) : '',
      traumaTeamAvailable: h.traumaTeamAvailable,
      contactPhone: h.contactPhone,
      contactEmail: h.contactEmail,
      availabilityIsSimulated: h.availabilityIsSimulated,
    });
  };

  const saveEdit = async (hospital: HospitalRecord) => {
    if (!user) return;
    setBusyId(hospital.hospitalId);
    setError(null);
    setNotice(null);
    const rawBeds = editDraft.icuBedsReported.trim();
    const bedsNum = rawBeds === '' ? null : Number(rawBeds);
    if (bedsNum !== null && (!Number.isFinite(bedsNum) || bedsNum < 0 || bedsNum > 5000)) {
      setError('Reported ICU beds must be blank (unknown) or a number between 0 and 5000.');
      setBusyId(null);
      return;
    }

    try {
      await updateHospitalReadiness(user.uid, hospital.hospitalId, {
        emergencyDeptAvailable: editDraft.emergencyDeptAvailable,
        traumaCareAvailable: editDraft.traumaCareAvailable,
        icuAvailable: editDraft.icuAvailable,
        icuBedsReported: bedsNum,
        traumaTeamAvailable: editDraft.traumaTeamAvailable,
        contactPhone: editDraft.contactPhone,
        contactEmail: editDraft.contactEmail,
        availabilityIsSimulated: editDraft.availabilityIsSimulated,
        dataSourceLabel: editDraft.availabilityIsSimulated
          ? 'DEMO — Sample hospital record (simulated availability)'
          : 'Hospital admin reported availability',
      });
      setEditingId(null);
      setNotice(`Updated readiness status for ${hospital.name}.`);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAddHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setCreating(true);
    setError(null);
    try {
      await createHospitalRecord(user.uid, {
        name: newName,
        locationLabel: newLoc,
        lat: lat ?? 12.9716,
        lng: lng ?? 77.5946,
        contactPhone: newPhone,
        contactEmail: newEmail,
        emergencyDeptAvailable: true,
        traumaCareAvailable: false,
        icuAvailable: false,
        traumaTeamAvailable: false,
        isSampleData: false,
      });
      setNewName('');
      setNewLoc('');
      setNewPhone('');
      setNewEmail('');
      setShowAddForm(false);
      setNotice('Hospital record added (exact ICU bed count left unreported until entered by hospital admin).');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setCreating(false);
    }
  };

  const handleGrantHospitalAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setError(null);
    try {
      await grantHospitalAdmin(user.uid, newAdminUid, newAdminHospId, newAdminOrg);
      setNewAdminUid('');
      setNewAdminOrg('');
      await loadHospitalAdmins();
      setNotice('Hospital administrator role assigned.');
    } catch (err) {
      setError(formatUserFacingError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-950 leading-relaxed">
        <strong>Data Honesty Notice:</strong> Records marked <strong>SAMPLE · SIMULATED</strong> use placeholder data for prototype matching only. Real-time ICU bed availability is never fabricated — unreported counts are shown explicitly as <em>Not reported</em>.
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

      {/* Required Medical Facility Selector */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">Hospital Readiness Matching</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Select required medical capabilities to rank hospitals by readiness, capacity, distance, and estimated travel time.
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedSamples()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B192C] px-3.5 text-xs font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
              >
                {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Building2 className="h-3.5 w-3.5" />}
                Seed Sample Hospitals
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Hospital
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(
            [
              ['requireEmergencyDept', 'Emergency Dept'],
              ['requireTraumaCare', 'Trauma Care'],
              ['requireIcu', 'ICU Availability'],
              ['requireTraumaTeam', 'Trauma Team'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-[#0B192C]"
            >
              <input
                type="checkbox"
                checked={criteria[key]}
                onChange={(e) => setCriteria((prev) => ({ ...prev, [key]: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 accent-[#0B192C]"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        {showAddForm && isAdmin && (
          <form onSubmit={(e) => void handleAddHospital(e)} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="text-xs font-bold text-[#0B192C]">Add New Hospital Record</div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Hospital name"
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              />
              <input
                type="text"
                value={newLoc}
                onChange={(e) => setNewLoc(e.target.value)}
                placeholder="Location label / district"
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              />
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Emergency desk phone"
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              />
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Emergency desk email"
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[36px] rounded-lg bg-[#0B192C] px-4 text-xs font-semibold text-white"
              >
                Save Hospital
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Ranked Matching Recommendations */}
      {ranked.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No hospitals recorded yet.
          {isAdmin ? ' Tap "Seed Sample Hospitals" above to add clearly labeled demo hospital records.' : ''}
        </div>
      ) : (
        <ul className="space-y-4">
          {ranked.map((match, idx) => {
            const h = match.hospital;
            const isSelected = selectedHospitalId === h.hospitalId;
            const canEdit = isAdmin || hospitalAdminHospitalId === h.hospitalId;
            const isEditing = editingId === h.hospitalId;

            return (
              <li
                key={h.hospitalId}
                className={`rounded-2xl border bg-white p-5 sm:p-6 space-y-4 ${
                  isSelected ? 'border-[#16A34A] ring-1 ring-[#16A34A]/30' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs font-bold text-slate-400">#{idx + 1}</span>
                      <h4 className="text-base font-bold text-[#0B192C]">{h.name}</h4>
                      {(h.isSampleData || h.availabilityIsSimulated) && (
                        <span className="text-[11px] font-bold text-[#A16207]">
                          SAMPLE · SIMULATED
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{h.dataSourceLabel}</p>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div
                      className={`text-sm font-bold ${
                        match.meetsAllRequired ? 'text-[#16A34A]' : 'text-[#EA580C]'
                      }`}
                    >
                      {match.meetsAllRequired ? 'Recommended Match' : 'Partial Match'} · {match.score}/100
                    </div>
                    {lat !== null && lng !== null && (
                      <div className="text-xs font-mono tabular-nums text-slate-600">
                        {match.distanceKm.toFixed(1)} km · ~{match.estimatedMinutes} min est.
                      </div>
                    )}
                  </div>
                </div>

                {/* Matching Reasons & Missing Facilities */}
                <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs space-y-1.5">
                  <div className="font-semibold text-[#0B192C]">Matching Reasons:</div>
                  <ul className="space-y-1 text-slate-700">
                    {match.reasons.map((r) => (
                      <li key={r} className="flex items-start gap-1.5">
                        <Check className="h-3.5 w-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                        <span>{r}</span>
                      </li>
                    ))}
                    {match.missing.map((m) => (
                      <li key={m} className="flex items-start gap-1.5 text-[#DC2626]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Inline Hospital Admin Editor */}
                {isEditing ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="text-xs font-bold text-[#0B192C]">
                      Hospital Administrator Readiness Update
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={editDraft.emergencyDeptAvailable}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, emergencyDeptAvailable: e.target.checked }))
                          }
                          className="accent-[#0B192C]"
                        />
                        Emergency Dept
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={editDraft.traumaCareAvailable}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, traumaCareAvailable: e.target.checked }))
                          }
                          className="accent-[#0B192C]"
                        />
                        Trauma Care
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={editDraft.icuAvailable}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, icuAvailable: e.target.checked }))
                          }
                          className="accent-[#0B192C]"
                        />
                        ICU Available
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={editDraft.traumaTeamAvailable}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, traumaTeamAvailable: e.target.checked }))
                          }
                          className="accent-[#0B192C]"
                        />
                        Trauma Team
                      </label>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={editDraft.icuBedsReported}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, icuBedsReported: e.target.value }))
                        }
                        placeholder="Reported ICU beds (optional)"
                        className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3"
                      />
                      <input
                        type="tel"
                        value={editDraft.contactPhone}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, contactPhone: e.target.value }))
                        }
                        placeholder="Contact phone"
                        className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3"
                      />
                      <label className="flex items-center gap-2 px-1">
                        <input
                          type="checkbox"
                          checked={editDraft.availabilityIsSimulated}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, availabilityIsSimulated: e.target.checked }))
                          }
                          className="accent-[#EA580C]"
                        />
                        Simulated / Demo data
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === h.hospitalId}
                        onClick={() => void saveEdit(h)}
                        className="min-h-[36px] rounded-lg bg-[#0B192C] px-4 text-xs font-semibold text-white"
                      >
                        Save Readiness
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectHospitalDestination(h.hospitalId)}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold ${
                          isSelected
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-[#0B192C] text-white hover:bg-[#132744]'
                        }`}
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        {isSelected ? 'Selected Destination' : 'Set as Ambulance Destination'}
                      </button>
                      {h.contactPhone && (
                        <a
                          href={`tel:${h.contactPhone.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          {h.contactPhone}
                        </a>
                      )}
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(h)}
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                        >
                          Update Availability
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void deleteHospitalAdmin(h.hospitalId)}
                            aria-label={`Delete ${h.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Admin-Only Hospital Administrator Role Assignment */}
      {isAdmin && hospitals.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-[#0B192C]">Authorized Hospital Administrators</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Assign a Firebase UID to update readiness strictly for one hospital record.
            </p>
          </div>
          <form onSubmit={(e) => void handleGrantHospitalAdmin(e)} className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              required
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              placeholder="Admin Firebase UID"
              className="min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono text-xs"
            />
            <select
              required
              value={newAdminHospId}
              onChange={(e) => setNewAdminHospId(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="">Select hospital...</option>
              {hospitals.map((h) => (
                <option key={h.hospitalId} value={h.hospitalId}>
                  {h.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newAdminOrg}
              onChange={(e) => setNewAdminOrg(e.target.value)}
              placeholder="Department"
              className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white"
            >
              <UserCheck className="h-4 w-4" />
              Assign Role
            </button>
          </form>

          {hospAdmins.length > 0 && (
            <ul className="divide-y divide-slate-100 text-xs">
              {hospAdmins.map((ha) => (
                <li key={ha.uid} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0B192C]">{ha.organization}</span>{' '}
                    <span className="font-mono text-slate-500">
                      ({ha.uid} &rarr; {ha.hospitalId})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revokeHospitalAdmin(ha.uid).then(loadHospitalAdmins)}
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
