import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Clock,
  Crosshair,
  Database,
  Loader2,
  LocateFixed,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import { RiskZoneForm, type RiskZoneDraft } from '../components/RiskZoneForm';
import { SpeedMonitorCard } from '../components/SpeedMonitorCard';
import { WeatherSafetyCard } from '../components/WeatherSafetyCard';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import { useWeather } from '../hooks/useWeather';
import { formatUserFacingError } from '../services/firebase';
import {
  createRiskZone,
  deleteRiskZone,
  listRiskZones,
  seedDemoRiskZones,
  updateRiskZone,
} from '../services/riskZoneService';
import type { RiskCategory, RiskSeverity, RiskStatus, RiskZone } from '../types/models';
import { assessRoadRisk, distanceKm, formatCoordinates, formatDistance } from '../utils/geo';
import { evaluateSpeedAndGeometry } from '../utils/speedAdvisor';
import { evaluateCombinedCaution } from '../utils/weatherAdvisor';
import {
  LIMITS,
  RISK_CATEGORY_KEYS,
  RISK_CATEGORY_META,
  RISK_SEVERITY_KEYS,
  RISK_SEVERITY_META,
  ROAD_GEOMETRY_META,
} from '../utils/validation';

const DEFAULT_MAP_VIEW = { lat: 20.5937, lng: 78.9629 };
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

function formatElapsed(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Imperative helper mounted inside <GoogleMap> to render the real GPS accuracy circle,
 * the active Journey Mode route polyline, and smooth camera recentering without causing re-render loops.
 */
const MapOverlaysController: React.FC<{
  userLat: number | null;
  userLng: number | null;
  accuracy: number | null;
  followUser: boolean;
  recenterSignal: number;
  routePath: { lat: number; lng: number }[];
  journeyActive: boolean;
}> = ({ userLat, userLng, accuracy, followUser, recenterSignal, routePath, journeyActive }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circleRef = useRef<{
    setMap: (m: unknown) => void;
    setCenter: (c: { lat: number; lng: number }) => void;
    setRadius: (r: number) => void;
  } | null>(null);
  const polylineRef = useRef<{
    setMap: (m: unknown) => void;
    setPath: (p: { lat: number; lng: number }[]) => void;
  } | null>(null);
  const hasCenteredOnceRef = useRef(false);

  // Recenter once on first real GPS fix, whenever Follow GPS is active, or on explicit recenter click
  useEffect(() => {
    if (!map || userLat === null || userLng === null) return;
    if (!hasCenteredOnceRef.current) {
      hasCenteredOnceRef.current = true;
      map.panTo({ lat: userLat, lng: userLng });
      map.setZoom(15);
      return;
    }
    if (followUser) {
      map.panTo({ lat: userLat, lng: userLng });
    }
  }, [map, userLat, userLng, followUser]);

  useEffect(() => {
    if (!map || recenterSignal === 0 || userLat === null || userLng === null) return;
    map.panTo({ lat: userLat, lng: userLng });
    if ((map.getZoom() ?? 0) < 14) map.setZoom(15);
  }, [map, recenterSignal, userLat, userLng]);

  // GPS accuracy circle stored strictly in useRef
  useEffect(() => {
    if (!map || !mapsLib) return;
    if (userLat === null || userLng === null || accuracy === null) {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
      return;
    }

    if (!circleRef.current) {
      circleRef.current = new mapsLib.Circle({
        map,
        center: { lat: userLat, lng: userLng },
        radius: Math.min(Math.max(accuracy, 5), 1000),
        strokeColor: '#0B192C',
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        fillColor: '#1E3A5F',
        fillOpacity: 0.14,
        clickable: false,
      });
    } else {
      circleRef.current.setCenter({ lat: userLat, lng: userLng });
      circleRef.current.setRadius(Math.min(Math.max(accuracy, 5), 1000));
    }
  }, [map, mapsLib, userLat, userLng, accuracy]);

  // Journey Mode route polyline stored strictly in useRef
  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!journeyActive || routePath.length < 2) {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
      return;
    }

    if (!polylineRef.current) {
      polylineRef.current = new mapsLib.Polyline({
        map,
        path: routePath,
        geodesic: true,
        strokeColor: '#16A34A',
        strokeOpacity: 0.9,
        strokeWeight: 5,
      });
    } else {
      polylineRef.current.setPath(routePath);
    }
  }, [map, mapsLib, journeyActive, routePath]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
  }, []);

  return null;
};

const EMPTY_DRAFT: RiskZoneDraft = {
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
  lat: null,
  lng: null,
};

export const RiskMapPage: React.FC = () => {
  const { user, isEmailVerified, isAdmin } = useAuth();
  const journey = useJourney();
  const weather = useWeather();

  const [zones, setZones] = useState<RiskZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<'all' | RiskCategory>('all');
  const [selectedSeverity, setSelectedSeverity] = useState<'all' | RiskSeverity>('all');
  const [selectedZone, setSelectedZone] = useState<RiskZone | null>(null);

  const [followUser, setFollowUser] = useState(true);
  const [recenterSignal, setRecenterSignal] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<RiskZoneDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadZones = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const items = await listRiskZones(user.uid, isAdmin);
      setZones(items);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  }, [user, isEmailVerified, isAdmin]);

  useEffect(() => {
    void loadZones();
  }, [loadZones]);

  // Keep follow mode engaged automatically when Journey Mode begins
  useEffect(() => {
    if (journey.activeJourney) {
      setFollowUser(true);
    }
  }, [journey.activeJourney]);

  const filteredZones = zones.filter((z) => {
    if (selectedCategory !== 'all' && z.category !== selectedCategory) return false;
    if (selectedSeverity !== 'all' && z.severity !== selectedSeverity) return false;
    return true;
  });

  const demoCount = zones.filter((z) => z.isDemo).length;
  const risk = assessRoadRisk(journey.position, zones, false);
  const speedAdvisory = evaluateSpeedAndGeometry(
    journey.position,
    journey.estimatedSpeedKmh,
    zones
  );
  const combinedCaution = evaluateCombinedCaution(
    risk,
    speedAdvisory,
    weather.weather,
    false
  );
  const journeyRiskStatus: RiskStatus = combinedCaution.level === 'safe' ? 'safe' : 'warning';

  const handleMapClick = (event: MapMouseEvent) => {
    if (!isAdmin || !formOpen) return;
    const latLng = event.detail.latLng;
    if (!latLng) return;
    setDraft((prev) => ({ ...prev, lat: latLng.lat, lng: latLng.lng }));
  };

  const handleOpenAdd = () => {
    setError(null);
    setNotice(null);
    setSelectedZone(null);
    setDraft({
      ...EMPTY_DRAFT,
      lat: journey.position?.lat ?? null,
      lng: journey.position?.lng ?? null,
    });
    setFormOpen(true);
  };

  const handleOpenEdit = (zone: RiskZone) => {
    setError(null);
    setNotice(null);
    setSelectedZone(null);
    setDraft({
      id: zone.id,
      title: zone.title,
      category: zone.category,
      severity: zone.severity,
      locationLabel: zone.locationLabel,
      description: zone.description,
      sourceInfo: zone.sourceInfo,
      recommendedSpeedKmh:
        zone.recommendedSpeedKmh !== null ? String(zone.recommendedSpeedKmh) : '',
      speedDataVerified: zone.speedDataVerified,
      geometryType: zone.geometryType,
      geometryIsDemo: zone.geometryIsDemo,
      isDemo: zone.isDemo,
      verified: zone.verified,
      lat: zone.lat,
      lng: zone.lng,
    });
    setFormOpen(true);
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    if (draft.lat === null || draft.lng === null) {
      setError('Tap on the map (or tap Use Current GPS) to pick coordinates.');
      return;
    }

    const rawSpeed = draft.recommendedSpeedKmh.trim();
    let parsedSpeed: number | null = null;
    if (rawSpeed !== '') {
      const numeric = Number(rawSpeed);
      if (
        !Number.isFinite(numeric) ||
        numeric < LIMITS.SPEED_MIN_KMH ||
        numeric > LIMITS.SPEED_MAX_KMH
      ) {
        setError(
          `Recommended speed must be between ${LIMITS.SPEED_MIN_KMH} and ${LIMITS.SPEED_MAX_KMH} km/h.`
        );
        return;
      }
      parsedSpeed = Math.round(numeric);
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        title: draft.title,
        category: draft.category,
        severity: draft.severity,
        locationLabel: draft.locationLabel,
        description: draft.description,
        sourceInfo: draft.sourceInfo,
        recommendedSpeedKmh: parsedSpeed,
        speedDataVerified:
          draft.isDemo || parsedSpeed === null ? false : draft.speedDataVerified,
        geometryType: draft.geometryType,
        geometryIsDemo: draft.isDemo ? true : draft.geometryIsDemo,
        isDemo: draft.isDemo,
        verified: draft.isDemo ? false : draft.verified,
        lat: draft.lat,
        lng: draft.lng,
      };
      if (draft.id) {
        await updateRiskZone(draft.id, payload);
        setNotice('Risk location and speed configuration updated.');
      } else {
        await createRiskZone(user.uid, payload);
        setNotice('New risk location added to Firestore.');
      }
      setFormOpen(false);
      setDraft(EMPTY_DRAFT);
      await loadZones();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteZone = async (zone: RiskZone) => {
    if (!isAdmin) return;
    setDeletingId(zone.id);
    setError(null);
    setNotice(null);
    try {
      await deleteRiskZone(zone.id);
      setZones((prev) => prev.filter((z) => z.id !== zone.id));
      if (selectedZone?.id === zone.id) setSelectedZone(null);
      setNotice('Risk location deleted.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSeedDemoData = async () => {
    if (!user || !isAdmin) return;
    setSeeding(true);
    setError(null);
    setNotice(null);
    try {
      const anchor = journey.position
        ? { lat: journey.position.lat, lng: journey.position.lng }
        : DEFAULT_MAP_VIEW;
      const added = await seedDemoRiskZones(user.uid, anchor);
      await loadZones();
      setNotice(
        added > 0
          ? `Loaded ${added} sample DEMO DATA markers ${
              journey.position ? 'around your current GPS view' : 'at the default demo coordinates'
            }, including demo road geometry and advisory speed recommendations. These are synthetic samples, not verified real-world accident records or legal speed limits.`
          : 'All 8 DEMO DATA markers are already present in Firestore.'
      );
      if (journey.position) {
        setRecenterSignal((s) => s + 1);
      }
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleStartJourney = async () => {
    setError(null);
    setNotice(null);
    const ok = await journey.startJourneyMode(journeyRiskStatus);
    if (ok) {
      setFollowUser(true);
      setRecenterSignal((s) => s + 1);
      setNotice('Journey Mode started. Tracking your real device GPS position.');
    }
  };

  const handleStopJourney = async () => {
    setError(null);
    setNotice(null);
    const ok = await journey.stopJourneyMode(journeyRiskStatus);
    if (ok) {
      setNotice('Journey Mode stopped and trip saved.');
    }
  };

  const permissionLabel = (() => {
    if (journey.gpsStatus === 'connected') return { text: 'Granted', cls: 'text-[#16A34A]' };
    if (journey.permissionState === 'denied' || journey.gpsStatus === 'denied')
      return { text: 'Denied', cls: 'text-[#DC2626]' };
    if (journey.gpsStatus === 'acquiring') return { text: 'Acquiring GPS', cls: 'text-[#EA580C]' };
    if (journey.gpsStatus === 'unsupported') return { text: 'Unsupported', cls: 'text-[#DC2626]' };
    if (journey.gpsStatus === 'error') return { text: 'Signal Error', cls: 'text-[#DC2626]' };
    return { text: 'Not Granted', cls: 'text-slate-600' };
  })();

  return (
    <div className="space-y-5">
      {/* Header & Journey / GPS Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0B192C]">Risk Map & Live GPS</h2>
          <p className="text-sm text-slate-600">
            Real-time device GPS tracking with color-coded road risk markers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!journey.activeJourney ? (
            <button
              type="button"
              disabled={journey.journeyBusy}
              onClick={() => void handleStartJourney()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-bold text-white transition hover:bg-green-700 disabled:opacity-60 whitespace-nowrap"
            >
              {journey.journeyBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              Start Journey
            </button>
          ) : (
            <button
              type="button"
              disabled={journey.journeyBusy}
              onClick={() => void handleStopJourney()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-60 whitespace-nowrap"
            >
              {journey.journeyBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-4 w-4 fill-current" />
              )}
              Stop Journey
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#132744] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Add Risk Location
            </button>
          )}
        </div>
      </div>

      {/* Real-Time GPS Telemetry Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">Location Permission</div>
            <div className={`mt-0.5 text-sm font-bold ${permissionLabel.cls}`}>
              {permissionLabel.text}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500">Latitude</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-[#0B192C] tabular-nums">
              {journey.position ? journey.position.lat.toFixed(6) : '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500">Longitude</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-[#0B192C] tabular-nums">
              {journey.position ? journey.position.lng.toFixed(6) : '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500">GPS Accuracy</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-[#0B192C] tabular-nums">
              {journey.position ? `±${Math.round(journey.position.accuracy)} m` : '—'}
            </div>
          </div>
        </div>

        {/* Active Journey Live Readout */}
        {journey.activeJourney && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
            <div className="flex items-center gap-3 text-[#16A34A] font-semibold tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Journey Active · {formatElapsed(journey.elapsedSeconds)}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{formatDistance(journey.distanceTraveledKm)} tracked</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{journey.routePath.length} GPS pts</span>
            </div>
            {journey.estimatedSpeedKmh !== null && (
              <span className="font-mono font-semibold text-[#0B192C] tabular-nums">
                Est. {journey.estimatedSpeedKmh} km/h
              </span>
            )}
          </div>
        )}

        {/* Permission / Signal Guidance Actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          {!journey.position && (
            <button
              type="button"
              onClick={() => void journey.enableGpsAndConsent()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132744]"
            >
              <LocateFixed className="h-4 w-4" />
              {journey.gpsStatus === 'denied'
                ? 'Retry Location Permission'
                : 'Enable Real-Time GPS'}
            </button>
          )}
          {journey.position && (
            <>
              <button
                type="button"
                onClick={() => {
                  setFollowUser(true);
                  setRecenterSignal((s) => s + 1);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Center on My GPS
              </button>
              <button
                type="button"
                onClick={() => setFollowUser((v) => !v)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  followUser
                    ? 'bg-[#0B192C] text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Follow GPS: {followUser ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={journey.refreshGps}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </>
          )}
        </div>
      </section>

      {/* Smart Speed Monitoring & Road Geometry Warnings */}
      <SpeedMonitorCard
        advisory={speedAdvisory}
        speedSource={journey.speedSource}
        hasGpsFix={Boolean(journey.position)}
      />

      {/* Real-Time Weather & Combined Caution */}
      <WeatherSafetyCard
        compact
        weather={weather.weather}
        status={weather.status}
        error={weather.error}
        hasGpsFix={Boolean(journey.position)}
        onRefresh={() => void weather.refreshWeather()}
        onEnableGps={() => void journey.enableGpsAndConsent()}
      />

      {combinedCaution.level !== 'safe' && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
            combinedCaution.level === 'high'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-orange-200 bg-orange-50 text-orange-950'
          }`}
          role="status"
        >
          <span>
            <strong className="font-bold">Overall Caution: {combinedCaution.label}.</strong>{' '}
            {combinedCaution.summary}
          </span>
        </div>
      )}

      {/* Banners / Error States */}
      {(error || journey.journeyError || journey.gpsError) && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error || journey.journeyError || journey.gpsError}</span>
        </div>
      )}

      {notice && (
        <div
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900"
          role="status"
        >
          {notice}
        </div>
      )}

      {demoCount > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex items-start gap-2">
          <Database className="h-4 w-4 text-[#A16207] shrink-0 mt-0.5" />
          <span>
            <strong>DEMO DATA notice:</strong> {demoCount} markers currently shown are synthetic sample data for demonstration only and do not represent verified real-world accident records. Your own GPS position is always live from your device.
          </span>
        </div>
      )}

      {/* Severity Filter & Category Filter Bars */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedSeverity('all')}
            className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              selectedSeverity === 'all'
                ? 'bg-[#0B192C] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            All Risk Levels ({zones.length})
          </button>
          {RISK_SEVERITY_KEYS.map((sev) => {
            const meta = RISK_SEVERITY_META[sev];
            const count = zones.filter((z) => z.severity === sev).length;
            return (
              <button
                key={sev}
                type="button"
                onClick={() => setSelectedSeverity(sev)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  selectedSeverity === sev
                    ? 'bg-[#0B192C] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                {meta.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition ${
              selectedCategory === 'all'
                ? 'bg-slate-800 text-white'
                : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Categories
          </button>
          {RISK_CATEGORY_KEYS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                selectedCategory === cat
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {RISK_CATEGORY_META[cat].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Google Map Canvas */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {!MAPS_API_KEY ? (
          <div className="flex h-[400px] flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="h-8 w-8 text-[#EA580C]" />
            <h3 className="mt-3 text-base font-bold text-[#0B192C]">
              Google Maps API key not configured
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-600">
              Set <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code> to load the interactive Risk Map.
            </p>
          </div>
        ) : (
          <div className="h-[440px] sm:h-[520px] w-full relative">
            <APIProvider apiKey={MAPS_API_KEY} language="en" region="US">
              <GoogleMap
                defaultCenter={
                  journey.position
                    ? { lat: journey.position.lat, lng: journey.position.lng }
                    : DEFAULT_MAP_VIEW
                }
                defaultZoom={journey.position ? 15 : 5}
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                gestureHandling="greedy"
                disableDefaultUI={false}
                style={{ width: '100%', height: '100%' }}
                onClick={handleMapClick}
                onDragstart={() => setFollowUser(false)}
              >
                <MapOverlaysController
                  userLat={journey.position?.lat ?? null}
                  userLng={journey.position?.lng ?? null}
                  accuracy={journey.position?.accuracy ?? null}
                  followUser={followUser}
                  recenterSignal={recenterSignal}
                  routePath={journey.routePath}
                  journeyActive={Boolean(journey.activeJourney)}
                />

                {/* Live Device GPS User Marker */}
                {journey.position && (
                  <AdvancedMarker
                    position={{ lat: journey.position.lat, lng: journey.position.lng }}
                    zIndex={1000}
                    title="Your live device GPS location"
                  >
                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-full border-3 border-white bg-[#0B192C] shadow-lg"
                      aria-label="Your current GPS position"
                    >
                      <div className="h-3 w-3 rounded-full bg-[#38BDF8]" />
                    </div>
                  </AdvancedMarker>
                )}

                {/* Draft Marker when Admin is Adding/Editing */}
                {isAdmin && formOpen && draft.lat !== null && draft.lng !== null && (
                  <AdvancedMarker
                    position={{ lat: draft.lat, lng: draft.lng }}
                    zIndex={900}
                    title="Selected risk location"
                  >
                    <Pin
                      background="#0B192C"
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      glyphText="+"
                    />
                  </AdvancedMarker>
                )}

                {/* Color-coded Risk Zone Markers (Red / Orange / Yellow / Green) */}
                {filteredZones.map((zone) => {
                  const sevMeta = RISK_SEVERITY_META[zone.severity];
                  const catMeta = RISK_CATEGORY_META[zone.category];
                  return (
                    <AdvancedMarker
                      key={zone.id}
                      position={{ lat: zone.lat, lng: zone.lng }}
                      title={`${zone.title} (${sevMeta.label})`}
                      onClick={() => setSelectedZone(zone)}
                    >
                      <Pin
                        background={sevMeta.pinColor}
                        borderColor={sevMeta.borderColor}
                        glyphColor={sevMeta.glyphColor}
                        glyphText={catMeta.glyph}
                      />
                    </AdvancedMarker>
                  );
                })}

                {/* Marker Tap InfoWindow */}
                {selectedZone && (
                  <InfoWindow
                    position={{ lat: selectedZone.lat, lng: selectedZone.lng }}
                    onCloseClick={() => setSelectedZone(null)}
                  >
                    <div className="p-1 max-w-[260px] text-slate-900 space-y-1.5">
                      {selectedZone.isDemo && (
                        <div className="rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                          DEMO DATA — Not verified real-world data
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-600">
                          {RISK_CATEGORY_META[selectedZone.category].label}
                        </span>
                        <span className={`font-bold ${RISK_SEVERITY_META[selectedZone.severity].textClass}`}>
                          {RISK_SEVERITY_META[selectedZone.severity].label}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#0B192C] leading-snug">
                        {selectedZone.title}
                      </div>
                      <div className="text-xs text-slate-600">
                        <strong>Location:</strong>{' '}
                        {selectedZone.locationLabel || formatCoordinates(selectedZone.lat, selectedZone.lng)}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {formatCoordinates(selectedZone.lat, selectedZone.lng)}
                        {journey.position
                          ? ` · ${formatDistance(
                              distanceKm(
                                journey.position.lat,
                                journey.position.lng,
                                selectedZone.lat,
                                selectedZone.lng
                              )
                            )} away`
                          : ''}
                      </div>
                      {selectedZone.geometryType && selectedZone.geometryType !== 'none' && (
                        <div className="text-xs text-slate-700">
                          <strong>Road geometry:</strong>{' '}
                          {ROAD_GEOMETRY_META[selectedZone.geometryType].label}
                          {(selectedZone.geometryIsDemo || selectedZone.isDemo) && (
                            <span className="ml-1.5 font-bold text-[#A16207]">DEMO GEOMETRY</span>
                          )}
                        </div>
                      )}
                      {selectedZone.recommendedSpeedKmh !== null && (
                        <div className="text-xs text-slate-700 tabular-nums">
                          <strong>Recommended speed:</strong>{' '}
                          <span className="font-mono font-bold text-[#0B192C]">
                            {selectedZone.recommendedSpeedKmh} km/h
                          </span>{' '}
                          <span className="text-[11px] text-slate-500">
                            {selectedZone.isDemo
                              ? '(DEMO DATA · advisory)'
                              : selectedZone.speedDataVerified
                              ? '(Verified road data)'
                              : '(Admin advisory)'}
                          </span>
                        </div>
                      )}
                      {selectedZone.description && (
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {selectedZone.description}
                        </p>
                      )}
                      <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-1">
                        <strong>Source:</strong> {selectedZone.sourceInfo || 'Not specified'}
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(selectedZone)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A5F] hover:underline"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === selectedZone.id}
                            onClick={() => void handleDeleteZone(selectedZone)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {deletingId === selectedZone.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        )}
      </div>

      {/* Admin Add / Edit Form */}
      {isAdmin && formOpen && (
        <RiskZoneForm
          draft={draft}
          saving={saving}
          onChange={setDraft}
          onUseCurrentGps={
            journey.position
              ? () =>
                  setDraft((prev) => ({
                    ...prev,
                    lat: journey.position!.lat,
                    lng: journey.position!.lng,
                  }))
              : null
          }
          onSubmit={(e) => void handleSaveZone(e)}
          onCancel={() => {
            setFormOpen(false);
            setDraft(EMPTY_DRAFT);
          }}
        />
      )}

      {/* Admin Tools Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-slate-600">
          <ShieldCheck className={`h-4 w-4 shrink-0 mt-0.5 ${isAdmin ? 'text-[#16A34A]' : 'text-slate-400'}`} />
          {isAdmin ? (
            <span>
              <strong className="text-[#0B192C]">Administrator access active.</strong> You can add, edit, and delete risk locations, or load the 8-marker synthetic <strong>DEMO DATA</strong> dataset.
            </span>
          ) : (
            <span>
              Read-only map access. Only authorized administrators can add, edit, or delete road risk locations.
            </span>
          )}
        </div>
        {isAdmin && (
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedDemoData()}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
            Load DEMO DATA (8 zones)
          </button>
        )}
      </section>

      {/* Legend & Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#0B192C]">
            Road Risk Locations ({filteredZones.length})
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            {RISK_SEVERITY_KEYS.map((sev) => (
              <span key={sev} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${RISK_SEVERITY_META[sev].dotClass}`} aria-hidden="true" />
                {RISK_SEVERITY_META[sev].label}
              </span>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading road risk locations...
          </div>
        ) : filteredZones.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-slate-700">No risk locations match this filter</p>
            <p className="mt-1 text-xs text-slate-500">
              {isAdmin
                ? 'Tap "Add Risk Location" or "Load DEMO DATA (8 zones)" above to populate the map.'
                : 'No risk markers are currently available for this category.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredZones.map((zone) => {
              const sevMeta = RISK_SEVERITY_META[zone.severity];
              const catMeta = RISK_CATEGORY_META[zone.category];
              const dist = journey.position
                ? formatDistance(distanceKm(journey.position.lat, journey.position.lng, zone.lat, zone.lng))
                : null;
              return (
                <li key={zone.id} className="py-3.5 flex items-start justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setSelectedZone(zone)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className={`font-bold ${sevMeta.textClass}`}>{sevMeta.label}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-medium text-slate-600">{catMeta.label}</span>
                      {zone.isDemo && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-bold text-[#A16207]">DEMO DATA</span>
                        </>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[#0B192C]">{zone.title}</div>
                    {zone.locationLabel && (
                      <div className="text-xs text-slate-600">{zone.locationLabel}</div>
                    )}
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                      <span>Source: {zone.sourceInfo}</span>
                      {zone.geometryType && zone.geometryType !== 'none' && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span>
                            {ROAD_GEOMETRY_META[zone.geometryType].label}
                            {zone.geometryIsDemo || zone.isDemo ? ' (DEMO GEOMETRY)' : ''}
                          </span>
                        </>
                      )}
                      {zone.recommendedSpeedKmh !== null && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-medium text-[#0B192C]">
                            Rec. {zone.recommendedSpeedKmh} km/h{' '}
                            <span className="font-normal text-slate-500">
                              {zone.isDemo
                                ? '(DEMO DATA)'
                                : zone.speedDataVerified
                                ? '(verified)'
                                : '(advisory)'}
                            </span>
                          </span>
                        </>
                      )}
                      {dist && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span>{dist} away</span>
                        </>
                      )}
                    </div>
                  </button>

                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(zone)}
                        aria-label={`Edit ${zone.title}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0B192C]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === zone.id}
                        onClick={() => void handleDeleteZone(zone)}
                        aria-label={`Delete ${zone.title}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
