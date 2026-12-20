import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Database,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import { useWeather } from '../hooks/useWeather';
import {
  createRoadHazard,
  deleteRoadHazardAdmin,
  deleteWeatherRiskReportAdmin,
  logLiveWeatherRiskReport,
  seedDemoHazardsAndWeather,
  updateRoadHazardAdmin,
} from '../services/adminAnalyticsService';
import { formatUserFacingError } from '../services/firebase';
import {
  createRiskZone,
  deleteRiskZone,
  seedDemoRiskZones,
  updateRiskZone,
} from '../services/riskZoneService';
import type {
  RiskCategory,
  RiskSeverity,
  RiskZone,
  RoadHazard,
  RoadHazardStatus,
  WeatherRiskReport,
} from '../types/models';
import { formatCoordinates } from '../utils/geo';
import {
  RISK_CATEGORY_KEYS,
  RISK_CATEGORY_META,
  RISK_SEVERITY_KEYS,
  RISK_SEVERITY_META,
} from '../utils/validation';
import { RiskZoneForm, type RiskZoneDraft } from './RiskZoneForm';

const EMPTY_DRAFT = (lat: number | null, lng: number | null): RiskZoneDraft => ({
  id: null,
  title: '',
  category: 'accident_prone',
  severity: 'high',
  locationLabel: '',
  description: '',
  sourceInfo: '',
  recommendedSpeedKmh: '',
  speedDataVerified: false,
  geometryType: 'none',
  geometryIsDemo: false,
  isDemo: false,
  verified: false,
  lat,
  lng,
});

interface AdminRiskZonesTabProps {
  riskZones: RiskZone[];
  onRefresh: () => Promise<void>;
}

export const AdminRiskZonesTab: React.FC<AdminRiskZonesTabProps> = ({ riskZones, onRefresh }) => {
  const { user } = useAuth();
  const gps = useJourney();

  const [draft, setDraft] = useState<RiskZoneDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [coordLat, setCoordLat] = useState('');
  const [coordLng, setCoordLng] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openNew = () => {
    const lat = gps.position?.lat ?? 12.9716;
    const lng = gps.position?.lng ?? 77.5946;
    setCoordLat(lat.toFixed(6));
    setCoordLng(lng.toFixed(6));
    setDraft(EMPTY_DRAFT(lat, lng));
    setError(null);
    setNotice(null);
  };

  const openEdit = (zone: RiskZone) => {
    setCoordLat(zone.lat.toFixed(6));
    setCoordLng(zone.lng.toFixed(6));
    setDraft({
      id: zone.id,
      title: zone.title,
      category: zone.category,
      severity: zone.severity,
      locationLabel: zone.locationLabel,
      description: zone.description,
      sourceInfo: zone.sourceInfo,
      recommendedSpeedKmh: zone.recommendedSpeedKmh !== null ? String(zone.recommendedSpeedKmh) : '',
      speedDataVerified: zone.speedDataVerified,
      geometryType: zone.geometryType,
      geometryIsDemo: zone.geometryIsDemo,
      isDemo: zone.isDemo,
      verified: zone.verified,
      lat: zone.lat,
      lng: zone.lng,
    });
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !draft) return;
    const lat = Number(coordLat);
    const lng = Number(coordLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const input = {
        title: draft.title,
        category: draft.category,
        severity: draft.severity,
        locationLabel: draft.locationLabel,
        description: draft.description,
        sourceInfo: draft.sourceInfo,
        recommendedSpeedKmh: draft.recommendedSpeedKmh ? Number(draft.recommendedSpeedKmh) : null,
        speedDataVerified: draft.speedDataVerified,
        geometryType: draft.geometryType,
        geometryIsDemo: draft.geometryIsDemo,
        isDemo: draft.isDemo,
        verified: draft.verified,
        lat,
        lng,
      };
      if (draft.id) {
        await updateRiskZone(draft.id, input);
        setNotice(`Updated risk zone "${draft.title}".`);
      } else {
        await createRiskZone(user.uid, input);
        setNotice(`Created risk zone "${draft.title}".`);
      }
      setDraft(null);
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (zone: RiskZone) => {
    setDeletingId(zone.id);
    setError(null);
    setNotice(null);
    try {
      await deleteRiskZone(zone.id);
      setNotice(`Deleted risk zone "${zone.title}".`);
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSeedDemo = async () => {
    if (!user) return;
    setSeeding(true);
    setError(null);
    setNotice(null);
    try {
      const anchor = gps.position
        ? { lat: gps.position.lat, lng: gps.position.lng }
        : { lat: 12.9716, lng: 77.5946 };
      const added = await seedDemoRiskZones(user.uid, anchor);
      await onRefresh();
      setNotice(
        added > 0
          ? `Added ${added} DEMO DATA risk zones around ${formatCoordinates(anchor.lat, anchor.lng)}.`
          : 'All DEMO DATA risk zones are already seeded.'
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5">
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0B192C]">Road Risk Zones ({riskZones.length})</h3>
          <p className="text-xs text-slate-500">
            Add, edit, or remove road risk zones and advisory speed recommendations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedDemo()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 disabled:opacity-60"
          >
            {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
            Seed DEMO Zones
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white hover:bg-[#132744]"
          >
            <Plus className="h-4 w-4" />
            Add Risk Zone
          </button>
        </div>
      </div>

      {draft && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="admin-rz-lat" className="block text-xs font-semibold text-slate-700 mb-1">
                Latitude
              </label>
              <input
                id="admin-rz-lat"
                type="number"
                step="any"
                value={coordLat}
                onChange={(e) => {
                  setCoordLat(e.target.value);
                  const n = Number(e.target.value);
                  setDraft((prev) => (prev ? { ...prev, lat: Number.isFinite(n) ? n : null } : prev));
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="admin-rz-lng" className="block text-xs font-semibold text-slate-700 mb-1">
                Longitude
              </label>
              <input
                id="admin-rz-lng"
                type="number"
                step="any"
                value={coordLng}
                onChange={(e) => {
                  setCoordLng(e.target.value);
                  const n = Number(e.target.value);
                  setDraft((prev) => (prev ? { ...prev, lng: Number.isFinite(n) ? n : null } : prev));
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono"
              />
            </div>
          </div>

          <RiskZoneForm
            draft={draft}
            saving={saving}
            onChange={setDraft}
            onUseCurrentGps={
              gps.position
                ? () => {
                    if (!gps.position) return;
                    setCoordLat(gps.position.lat.toFixed(6));
                    setCoordLng(gps.position.lng.toFixed(6));
                    setDraft((prev) =>
                      prev ? { ...prev, lat: gps.position!.lat, lng: gps.position!.lng } : prev
                    );
                  }
                : null
            }
            onSubmit={(e) => void handleSubmit(e)}
            onCancel={() => setDraft(null)}
          />
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        {riskZones.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No risk zones match the current filters.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Zone</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Risk</th>
                <th className="px-4 py-3 font-semibold">Advisory Speed</th>
                <th className="px-4 py-3 font-semibold">Origin</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riskZones.map((z) => {
                const sev = RISK_SEVERITY_META[z.severity];
                return (
                  <tr key={z.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0B192C]">{z.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {z.locationLabel || formatCoordinates(z.lat, z.lng)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {RISK_CATEGORY_META[z.category].shortLabel}
                    </td>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap">
                      <span className={sev.textClass}>{sev.shortLabel}</span>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {z.recommendedSpeedKmh ? `${z.recommendedSpeedKmh} km/h` : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {z.isDemo ? (
                        <span className="font-bold text-[#A16207]">DEMO DATA</span>
                      ) : z.verified ? (
                        <span className="font-bold text-[#16A34A]">Verified</span>
                      ) : (
                        <span className="text-slate-500">Unverified</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(z)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                          aria-label={`Edit ${z.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === z.id}
                          onClick={() => void handleDelete(z)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                          aria-label={`Delete ${z.title}`}
                        >
                          {deletingId === z.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

interface AdminHazardsWeatherTabProps {
  hazards: RoadHazard[];
  weatherReports: WeatherRiskReport[];
  onRefresh: () => Promise<void>;
}

const HAZARD_STATUS_OPTIONS: RoadHazardStatus[] = ['open', 'investigating', 'resolved', 'dismissed'];

export const AdminHazardsWeatherTab: React.FC<AdminHazardsWeatherTabProps> = ({
  hazards,
  weatherReports,
  onRefresh,
}) => {
  const { user } = useAuth();
  const gps = useJourney();
  const weatherCtx = useWeather();

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RiskCategory>('poor_road_condition');
  const [severity, setSeverity] = useState<RiskSeverity>('moderate');
  const [locationLabel, setLocationLabel] = useState('');
  const [description, setDescription] = useState('');
  const [weatherRelated, setWeatherRelated] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [loggingWeather, setLoggingWeather] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openAddHazard = () => {
    setLatInput((gps.position?.lat ?? 12.9716).toFixed(6));
    setLngInput((gps.position?.lng ?? 77.5946).toFixed(6));
    setShowAddForm((prev) => !prev);
    setError(null);
    setNotice(null);
  };

  const handleCreateHazard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await createRoadHazard(user.uid, {
        title,
        category,
        severity,
        locationLabel,
        description,
        lat: Number(latInput),
        lng: Number(lngInput),
        weatherRelated,
        sourceInfo: isDemo ? 'DEMO DATA — Admin sample' : 'Admin field entry',
        status: 'open',
        isDemo,
      });
      setTitle('');
      setLocationLabel('');
      setDescription('');
      setWeatherRelated(false);
      setIsDemo(false);
      setShowAddForm(false);
      setNotice('Road hazard report saved.');
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (hazard: RoadHazard, nextStatus: RoadHazardStatus) => {
    setBusyId(hazard.hazardId);
    setError(null);
    try {
      await updateRoadHazardAdmin(hazard.hazardId, { status: nextStatus });
      setNotice(`Updated "${hazard.title}" to ${nextStatus.toUpperCase()}.`);
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteHazard = async (hazardId: string) => {
    setBusyId(hazardId);
    setError(null);
    try {
      await deleteRoadHazardAdmin(hazardId);
      setNotice('Road hazard removed.');
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleLogCurrentWeather = async () => {
    if (!user || !weatherCtx.weather) return;
    setLoggingWeather(true);
    setError(null);
    setNotice(null);
    try {
      await logLiveWeatherRiskReport(
        user.uid,
        weatherCtx.weather,
        `${weatherCtx.weather.lat.toFixed(3)}, ${weatherCtx.weather.lng.toFixed(3)}`
      );
      setNotice('Logged live weather observation as a weather risk report.');
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoggingWeather(false);
    }
  };

  const handleDeleteWeather = async (reportId: string) => {
    setBusyId(reportId);
    setError(null);
    try {
      await deleteWeatherRiskReportAdmin(reportId);
      setNotice('Weather risk report deleted.');
      await onRefresh();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedDemo = async () => {
    if (!user) return;
    setSeeding(true);
    setError(null);
    setNotice(null);
    try {
      const anchor = gps.position
        ? { lat: gps.position.lat, lng: gps.position.lng }
        : { lat: 12.9716, lng: 77.5946 };
      const res = await seedDemoHazardsAndWeather(user.uid, anchor);
      await onRefresh();
      setNotice(
        `Seeded ${res.hazardsAdded} DEMO hazard(s) and ${res.weatherAdded} DEMO weather report(s).`
      );
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* Road Hazards Management */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">Reported Road Hazards ({hazards.length})</h3>
            <p className="text-xs text-slate-500">Review incoming reports and update field resolution status.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedDemo()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 disabled:opacity-60"
            >
              {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
              Seed DEMO Reports
            </button>
            <button
              type="button"
              onClick={openAddHazard}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white hover:bg-[#132744]"
            >
              <Plus className="h-4 w-4" />
              Add Road Hazard
            </button>
          </div>
        </div>

        {showAddForm && (
          <form onSubmit={(e) => void handleCreateHazard(e)} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Hazard title (e.g., Fallen tree blocking right lane)"
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
              />
              <input
                type="text"
                maxLength={160}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Road or location label"
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RiskCategory)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {RISK_CATEGORY_KEYS.map((c) => (
                  <option key={c} value={c}>
                    {RISK_CATEGORY_META[c].label}
                  </option>
                ))}
              </select>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as RiskSeverity)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {RISK_SEVERITY_KEYS.map((s) => (
                  <option key={s} value={s}>
                    {RISK_SEVERITY_META[s].label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                required
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                placeholder="Latitude"
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
              />
              <input
                type="number"
                step="any"
                required
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
                placeholder="Longitude"
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
              />
            </div>
            <input
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief hazard description and driver caution details"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
            />
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={weatherRelated}
                  onChange={(e) => setWeatherRelated(e.target.checked)}
                  className="h-4 w-4 accent-[#0B192C]"
                />
                Weather-related hazard
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDemo}
                  onChange={(e) => setIsDemo(e.target.checked)}
                  className="h-4 w-4 accent-[#EA580C]"
                />
                Label as DEMO DATA
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Hazard
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          {hazards.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No road hazard reports recorded for the selected filters.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Hazard</th>
                  <th className="px-4 py-3 font-semibold">Risk</th>
                  <th className="px-4 py-3 font-semibold">Weather</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hazards.map((h) => (
                  <tr key={h.hazardId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0B192C]">
                        {h.title}{' '}
                        {h.isDemo && <span className="ml-1 text-[10px] font-bold text-[#A16207]">DEMO</span>}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {h.locationLabel || formatCoordinates(h.lat, h.lng)}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap">
                      <span className={RISK_SEVERITY_META[h.severity].textClass}>
                        {RISK_SEVERITY_META[h.severity].shortLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {h.weatherRelated ? 'Yes' : 'No'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <select
                        aria-label={`Status for ${h.title}`}
                        disabled={busyId === h.hazardId}
                        value={h.status}
                        onChange={(e) =>
                          void handleStatusChange(h, e.target.value as RoadHazardStatus)
                        }
                        className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-[#0B192C]"
                      >
                        {HAZARD_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st.replace(/\b\w/g, (m) => m.toUpperCase())}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === h.hazardId}
                        onClick={() => void handleDeleteHazard(h.hazardId)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                        aria-label={`Delete ${h.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Weather-Related Risk Reports */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">
              Weather-Related Risk Reports ({weatherReports.length})
            </h3>
            <p className="text-xs text-slate-500">
              Snapshot live weather observations from the real backend API or review DEMO samples.
            </p>
          </div>
          <button
            type="button"
            disabled={loggingWeather || !weatherCtx.weather}
            onClick={() => void handleLogCurrentWeather()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 text-xs font-semibold text-white hover:bg-[#132744] disabled:opacity-50"
          >
            {loggingWeather ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudRain className="h-4 w-4" />
            )}
            Log Live Weather Snapshot
          </button>
        </div>

        {!weatherCtx.weather && (
          <p className="text-xs text-slate-500">
            Live weather snapshot button activates once GPS is enabled and real weather data loads from the server.
          </p>
        )}

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          {weatherReports.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No weather-related risk reports logged yet.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Condition</th>
                  <th className="px-4 py-3 font-semibold">Location</th>
                  <th className="px-4 py-3 font-semibold">Summary</th>
                  <th className="px-4 py-3 font-semibold">Source</th>
                  <th className="px-4 py-3 font-semibold text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {weatherReports.map((w) => (
                  <tr key={w.reportId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-bold text-[#0B192C] whitespace-nowrap">
                      {w.condition}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{w.locationLabel}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">{w.summary}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {w.isDemo ? (
                        <span className="font-bold text-[#A16207]">DEMO DATA</span>
                      ) : (
                        <span className="font-semibold text-[#16A34A]">{w.source}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === w.reportId}
                        onClick={() => void handleDeleteWeather(w.reportId)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                        aria-label={`Delete weather report ${w.condition}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
