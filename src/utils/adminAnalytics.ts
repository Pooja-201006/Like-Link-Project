import type {
  AmbulanceAvailability,
  AmbulanceUnit,
  DispatchIncident,
  DispatchResponse,
  HospitalRecord,
  RiskCategory,
  RiskZone,
  RoadHazard,
  RoadHazardStatus,
  UserDirectoryEntry,
  VolunteerProfile,
  WeatherRiskReport,
} from '../types/models';
import type { AdminDataset } from '../services/adminAnalyticsService';
import { RISK_CATEGORY_META, RISK_SEVERITY_META } from './validation';

export type DateRangePreset = 'all' | '24h' | '7d' | '30d' | '90d' | 'custom';
export type DataScopeFilter = 'all' | 'live' | 'demo';

export interface AdminFilters {
  datePreset: DateRangePreset;
  customFrom: string;
  customTo: string;
  location: string;
  dataScope: DataScopeFilter;
}

export interface ChartDatum {
  key: string;
  label: string;
  value: number;
  color: string;
  subLabel?: string;
}

export interface HeatPoint {
  id: string;
  lat: number;
  lng: number;
  weight: number;
  kind: 'incident' | 'risk_zone' | 'hazard';
  label: string;
  color: string;
  isDemo: boolean;
}

export interface AdminAnalyticsSnapshot {
  overview: {
    totalUsers: number;
    totalIncidents: number;
    activeIncidents: number;
    demoIncidents: number;
    totalVolunteers: number;
    verifiedVolunteers: number;
    pendingVolunteers: number;
    availableAmbulances: number;
    totalAmbulances: number;
    demoAmbulances: number;
    totalHospitals: number;
    sampleHospitals: number;
  };
  filtered: {
    incidents: DispatchIncident[];
    responses: DispatchResponse[];
    riskZones: RiskZone[];
    hazards: RoadHazard[];
    weatherReports: WeatherRiskReport[];
  };
  locations: string[];
  incidentsByLocation: ChartDatum[];
  riskCategoryBreakdown: ChartDatum[];
  hazardStatusBreakdown: ChartDatum[];
  weatherRiskBreakdown: ChartDatum[];
  emergency: {
    avgResponseMinutes: number | null;
    avgResolutionMinutes: number | null;
    respondedCount: number;
    acceptedCount: number;
    declinedCount: number;
    pendingCount: number;
    acceptanceRatePct: number | null;
    ambulanceAvailabilityChart: ChartDatum[];
    ambulanceRequestChart: ChartDatum[];
    avgAmbulanceArrivalMinutes: number | null;
    avgAmbulanceEtaMinutes: number | null;
    ambulanceArrivalsCount: number;
    hospitalArrivalChart: ChartDatum[];
  };
  heatPoints: HeatPoint[];
}

export function timestampToMs(ts: unknown): number | null {
  if (!ts) return null;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    const fn = (ts as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') {
      const ms = fn();
      return Number.isFinite(ms) ? ms : null;
    }
  }
  return null;
}

export function formatDurationMinutes(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return 'No data yet';
  if (minutes < 1) return `${Math.max(1, Math.round(minutes * 60))} sec`;
  if (minutes < 60) return `${minutes.toFixed(1)} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return `${hrs}h ${mins}m`;
}

function getDateBounds(filters: AdminFilters): { startMs: number | null; endMs: number | null } {
  const now = Date.now();
  if (filters.datePreset === '24h') return { startMs: now - 24 * 3600 * 1000, endMs: null };
  if (filters.datePreset === '7d') return { startMs: now - 7 * 24 * 3600 * 1000, endMs: null };
  if (filters.datePreset === '30d') return { startMs: now - 30 * 24 * 3600 * 1000, endMs: null };
  if (filters.datePreset === '90d') return { startMs: now - 90 * 24 * 3600 * 1000, endMs: null };
  if (filters.datePreset === 'custom') {
    const startMs = filters.customFrom ? Date.parse(`${filters.customFrom}T00:00:00`) : null;
    const endMs = filters.customTo ? Date.parse(`${filters.customTo}T23:59:59.999`) : null;
    return {
      startMs: startMs && Number.isFinite(startMs) ? startMs : null,
      endMs: endMs && Number.isFinite(endMs) ? endMs : null,
    };
  }
  return { startMs: null, endMs: null };
}

function matchesDate(ts: unknown, bounds: { startMs: number | null; endMs: number | null }): boolean {
  if (bounds.startMs === null && bounds.endMs === null) return true;
  const ms = timestampToMs(ts);
  if (ms === null) return false;
  if (bounds.startMs !== null && ms < bounds.startMs) return false;
  if (bounds.endMs !== null && ms > bounds.endMs) return false;
  return true;
}

function matchesScope(isDemo: boolean, scope: DataScopeFilter): boolean {
  if (scope === 'live') return !isDemo;
  if (scope === 'demo') return isDemo;
  return true;
}

export function incidentLocationBucket(lat: number, lng: number): string {
  // Round to ~1.1 km grid cell for deterministic incident grouping when no reverse-geocoded name exists
  return `${lat.toFixed(2)}, ${lng.toFixed(2)}`;
}

const AMBULANCE_COLORS: Record<AmbulanceAvailability, string> = {
  available: '#16A34A',
  requested: '#EAB308',
  assigned: '#EA580C',
  en_route: '#0B192C',
  arrived: '#15803D',
  completed: '#64748B',
  offline: '#94A3B8',
};

const HAZARD_STATUS_COLORS: Record<RoadHazardStatus, { label: string; color: string }> = {
  open: { label: 'Open', color: '#DC2626' },
  investigating: { label: 'Investigating', color: '#EA580C' },
  resolved: { label: 'Resolved', color: '#16A34A' },
  dismissed: { label: 'Dismissed', color: '#64748B' },
};

export function computeAdminAnalytics(
  dataset: AdminDataset,
  filters: AdminFilters
): AdminAnalyticsSnapshot {
  const bounds = getDateBounds(filters);
  const locQuery = filters.location.trim().toLowerCase();

  // Build unique location filter options from real records
  const locationSet = new Set<string>();
  dataset.riskZones.forEach((z) => z.locationLabel && locationSet.add(z.locationLabel));
  dataset.hazards.forEach((h) => h.locationLabel && locationSet.add(h.locationLabel));
  dataset.weatherReports.forEach((w) => w.locationLabel && locationSet.add(w.locationLabel));
  dataset.incidents.forEach((i) => locationSet.add(incidentLocationBucket(i.lat, i.lng)));
  const locations = Array.from(locationSet).sort((a, b) => a.localeCompare(b));

  const matchesLoc = (text: string) =>
    !locQuery || locQuery === 'all' || text.toLowerCase().includes(locQuery);

  const incidents = dataset.incidents.filter(
    (inc) =>
      matchesScope(Boolean(inc.isTestEvent), filters.dataScope) &&
      matchesDate(inc.createdAt, bounds) &&
      matchesLoc(incidentLocationBucket(inc.lat, inc.lng))
  );
  const incidentIds = new Set(incidents.map((i) => i.incidentId));

  const responses = dataset.responses.filter(
    (r) =>
      incidentIds.has(r.incidentId) ||
      (matchesScope(Boolean(r.isTestIncident || r.isTestVolunteer), filters.dataScope) &&
        matchesDate(r.createdAt, bounds) &&
        matchesLoc(incidentLocationBucket(r.incidentLat, r.incidentLng)))
  );

  const riskZones = dataset.riskZones.filter(
    (z) =>
      matchesScope(Boolean(z.isDemo), filters.dataScope) &&
      matchesDate(z.createdAt, bounds) &&
      matchesLoc(`${z.locationLabel} ${z.title}`)
  );

  const hazards = dataset.hazards.filter(
    (h) =>
      matchesScope(Boolean(h.isDemo), filters.dataScope) &&
      matchesDate(h.createdAt, bounds) &&
      matchesLoc(`${h.locationLabel} ${h.title}`)
  );

  const weatherReports = dataset.weatherReports.filter(
    (w) =>
      matchesScope(Boolean(w.isDemo), filters.dataScope) &&
      matchesDate(w.createdAt, bounds) &&
      matchesLoc(`${w.locationLabel} ${w.condition}`)
  );

  const ambulances = dataset.ambulances.filter((a) =>
    matchesScope(Boolean(a.isDemo || a.isSimulated), filters.dataScope)
  );
  const hospitals = dataset.hospitals.filter((h) =>
    matchesScope(Boolean(h.isSampleData), filters.dataScope)
  );

  // Overview KPIs (live counts from actual DB records, scoped cleanly)
  const scopedVolunteers = dataset.volunteers.filter((v) =>
    matchesScope(Boolean(v.isTestVolunteer), filters.dataScope)
  );
  const overview = {
    totalUsers: dataset.users.length,
    totalIncidents: incidents.length,
    activeIncidents: incidents.filter((i) => i.status === 'active' || i.status === 'open').length,
    demoIncidents: incidents.filter((i) => i.isTestEvent).length,
    totalVolunteers: scopedVolunteers.length,
    verifiedVolunteers: scopedVolunteers.filter(
      (v) => v.verificationStatus === 'verified' && v.authorized
    ).length,
    pendingVolunteers: scopedVolunteers.filter((v) => v.verificationStatus === 'pending').length,
    availableAmbulances: ambulances.filter((a) => a.availability === 'available').length,
    totalAmbulances: ambulances.length,
    demoAmbulances: ambulances.filter((a) => a.isDemo).length,
    totalHospitals: hospitals.length,
    sampleHospitals: hospitals.filter((h) => h.isSampleData).length,
  };

  // Incidents by location bucket
  const locCounts: Record<string, number> = {};
  for (const inc of incidents) {
    const key = incidentLocationBucket(inc.lat, inc.lng);
    locCounts[key] = (locCounts[key] || 0) + 1;
  }
  const incidentsByLocation: ChartDatum[] = Object.entries(locCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, value]) => ({
      key: label,
      label,
      value,
      color: '#DC2626',
      subLabel: `${value} incident${value === 1 ? '' : 's'}`,
    }));

  // Risk zone categories breakdown
  const catCounts: Partial<Record<RiskCategory, number>> = {};
  for (const z of riskZones) {
    catCounts[z.category] = (catCounts[z.category] || 0) + 1;
  }
  const riskCategoryBreakdown: ChartDatum[] = (Object.entries(catCounts) as [RiskCategory, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([cat, value]) => {
      const meta = RISK_CATEGORY_META[cat];
      return {
        key: cat,
        label: meta.shortLabel,
        value,
        color: RISK_SEVERITY_META[meta.defaultSeverity].pinColor,
        subLabel: meta.label,
      };
    });

  // Hazard status breakdown
  const hazCounts: Partial<Record<RoadHazardStatus, number>> = {};
  for (const h of hazards) {
    hazCounts[h.status] = (hazCounts[h.status] || 0) + 1;
  }
  const hazardStatusBreakdown: ChartDatum[] = (
    Object.keys(HAZARD_STATUS_COLORS) as RoadHazardStatus[]
  )
    .filter((s) => (hazCounts[s] || 0) > 0)
    .map((status) => ({
      key: status,
      label: HAZARD_STATUS_COLORS[status].label,
      value: hazCounts[status] || 0,
      color: HAZARD_STATUS_COLORS[status].color,
    }));

  // Weather risk breakdown by severity
  const wxCounts = { high: 0, moderate: 0, caution: 0 };
  for (const w of weatherReports) {
    wxCounts[w.severity] = (wxCounts[w.severity] || 0) + 1;
  }
  const weatherRiskBreakdown: ChartDatum[] = [
    { key: 'high', label: 'High Severity', value: wxCounts.high, color: '#DC2626' },
    { key: 'moderate', label: 'Moderate', value: wxCounts.moderate, color: '#EA580C' },
    { key: 'caution', label: 'Caution', value: wxCounts.caution, color: '#EAB308' },
  ].filter((d) => d.value > 0);

  // Emergency Analytics
  let responseDurationSum = 0;
  let responseDurationCount = 0;
  let acceptedCount = 0;
  let declinedCount = 0;
  let pendingCount = 0;

  for (const r of responses) {
    if (r.status === 'request_received') {
      pendingCount += 1;
    } else if (r.status === 'declined') {
      declinedCount += 1;
    } else {
      acceptedCount += 1;
      const start = timestampToMs(r.createdAt);
      const end = timestampToMs(r.updatedAt);
      if (start !== null && end !== null && end >= start) {
        responseDurationSum += (end - start) / 60000;
        responseDurationCount += 1;
      }
    }
  }

  let resDurationSum = 0;
  let resDurationCount = 0;
  for (const inc of incidents) {
    if (inc.status === 'resolved' || inc.status === 'cancelled') {
      const start = timestampToMs(inc.createdAt);
      const end = timestampToMs(inc.resolvedAt);
      if (start !== null && end !== null && end >= start) {
        resDurationSum += (end - start) / 60000;
        resDurationCount += 1;
      }
    }
  }

  const decidedTotal = acceptedCount + declinedCount;
  const acceptanceRatePct = decidedTotal > 0 ? Math.round((acceptedCount / decidedTotal) * 100) : null;

  // Ambulance assignment statuses
  const ambAvailCounts: Record<string, number> = {};
  const ambReqCounts: Record<string, number> = { none: 0, pending: 0, accepted: 0, rejected: 0 };
  let arrivalSum = 0;
  let arrivalCount = 0;
  let etaSum = 0;
  let etaCount = 0;

  let hospEnRoute = 0;
  let hospArrived = 0;
  let hospCompleted = 0;
  let hospUnassigned = 0;

  for (const a of ambulances) {
    ambAvailCounts[a.availability] = (ambAvailCounts[a.availability] || 0) + 1;
    ambReqCounts[a.requestStatus] = (ambReqCounts[a.requestStatus] || 0) + 1;

    if (typeof a.etaMinutes === 'number' && a.availability !== 'available' && a.availability !== 'offline') {
      etaSum += a.etaMinutes;
      etaCount += 1;
    }

    const reqMs = timestampToMs(a.requestedAt) ?? timestampToMs(a.acceptedAt);
    const arrMs = timestampToMs(a.arrivedAt);
    if (reqMs !== null && arrMs !== null && arrMs >= reqMs) {
      arrivalSum += (arrMs - reqMs) / 60000;
      arrivalCount += 1;
    }

    if (a.destinationHospitalId) {
      if (a.availability === 'arrived') hospArrived += 1;
      else if (a.availability === 'completed') hospCompleted += 1;
      else hospEnRoute += 1;
    } else {
      hospUnassigned += 1;
    }
  }

  const ambulanceAvailabilityChart: ChartDatum[] = Object.entries(ambAvailCounts).map(
    ([key, value]) => ({
      key,
      label: key.replace('_', ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
      value,
      color: AMBULANCE_COLORS[key as AmbulanceAvailability] || '#0B192C',
    })
  );

  const ambulanceRequestChart: ChartDatum[] = [
    { key: 'accepted', label: 'Accepted', value: ambReqCounts.accepted, color: '#16A34A' },
    { key: 'pending', label: 'Pending', value: ambReqCounts.pending, color: '#EAB308' },
    { key: 'rejected', label: 'Rejected', value: ambReqCounts.rejected, color: '#DC2626' },
    { key: 'none', label: 'Idle / None', value: ambReqCounts.none, color: '#94A3B8' },
  ].filter((d) => d.value > 0);

  const hospitalArrivalChart: ChartDatum[] = [
    { key: 'en_route', label: 'Assigned / En Route', value: hospEnRoute, color: '#EA580C' },
    { key: 'arrived', label: 'Arrived at Hospital', value: hospArrived, color: '#16A34A' },
    { key: 'completed', label: 'Transfer Completed', value: hospCompleted, color: '#0B192C' },
    { key: 'unassigned', label: 'No Destination', value: hospUnassigned, color: '#94A3B8' },
  ].filter((d) => d.value > 0);

  // Heat density points for accident-prone heatmap
  const heatPoints: HeatPoint[] = [
    ...incidents.map((inc) => ({
      id: `inc_${inc.incidentId}`,
      lat: inc.lat,
      lng: inc.lng,
      weight: inc.status === 'active' || inc.status === 'open' ? 1.0 : 0.75,
      kind: 'incident' as const,
      label: `${inc.isTestEvent ? 'TEST · ' : ''}Incident (${inc.status.toUpperCase()})`,
      color: '#DC2626',
      isDemo: Boolean(inc.isTestEvent),
    })),
    ...riskZones.map((z) => ({
      id: `rz_${z.id}`,
      lat: z.lat,
      lng: z.lng,
      weight:
        z.severity === 'high'
          ? 0.9
          : z.severity === 'moderate'
          ? 0.65
          : z.severity === 'caution'
          ? 0.4
          : 0.2,
      kind: 'risk_zone' as const,
      label: `${z.isDemo ? 'DEMO · ' : ''}${z.title}`,
      color: RISK_SEVERITY_META[z.severity].pinColor,
      isDemo: Boolean(z.isDemo),
    })),
    ...hazards
      .filter((h) => h.status === 'open' || h.status === 'investigating')
      .map((h) => ({
        id: `hz_${h.hazardId}`,
        lat: h.lat,
        lng: h.lng,
        weight: h.severity === 'high' ? 0.85 : 0.55,
        kind: 'hazard' as const,
        label: `${h.isDemo ? 'DEMO · ' : ''}Hazard: ${h.title}`,
        color: '#EA580C',
        isDemo: Boolean(h.isDemo),
      })),
  ];

  // Keep unused-type imports safe
  const _u: UserDirectoryEntry[] = dataset.users;
  const _v: VolunteerProfile[] = dataset.volunteers;
  const _a: AmbulanceUnit[] = dataset.ambulances;
  const _h: HospitalRecord[] = dataset.hospitals;
  void _u;
  void _v;
  void _a;
  void _h;

  return {
    overview,
    filtered: {
      incidents,
      responses,
      riskZones,
      hazards,
      weatherReports,
    },
    locations,
    incidentsByLocation,
    riskCategoryBreakdown,
    hazardStatusBreakdown,
    weatherRiskBreakdown,
    emergency: {
      avgResponseMinutes:
        responseDurationCount > 0 ? responseDurationSum / responseDurationCount : null,
      avgResolutionMinutes: resDurationCount > 0 ? resDurationSum / resDurationCount : null,
      respondedCount: responseDurationCount,
      acceptedCount,
      declinedCount,
      pendingCount,
      acceptanceRatePct,
      ambulanceAvailabilityChart,
      ambulanceRequestChart,
      avgAmbulanceArrivalMinutes: arrivalCount > 0 ? arrivalSum / arrivalCount : null,
      avgAmbulanceEtaMinutes: etaCount > 0 ? etaSum / etaCount : null,
      ambulanceArrivalsCount: arrivalCount,
      hospitalArrivalChart,
    },
    heatPoints,
  };
}
