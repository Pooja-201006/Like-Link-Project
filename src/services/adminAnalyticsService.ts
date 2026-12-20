import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type {
  AmbulanceUnit,
  DispatchIncident,
  DispatchResponse,
  HospitalRecord,
  RiskCategory,
  RiskSeverity,
  RiskZone,
  RoadHazard,
  RoadHazardStatus,
  UserDirectoryEntry,
  VolunteerProfile,
  WeatherData,
  WeatherRiskReport,
} from '../types/models';
import { clampStr, isValidLat, isValidLng, LIMITS } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface AdminDataset {
  users: UserDirectoryEntry[];
  incidents: DispatchIncident[];
  responses: DispatchResponse[];
  volunteers: VolunteerProfile[];
  ambulances: AmbulanceUnit[];
  hospitals: HospitalRecord[];
  riskZones: RiskZone[];
  hazards: RoadHazard[];
  weatherReports: WeatherRiskReport[];
}

export async function fetchAdminDataset(): Promise<AdminDataset> {
  const safeList = async <T,>(colName: string, maxItems = 200): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(maxItems)));
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Record<string, unknown>),
      })) as T[];
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [
    users,
    incidents,
    responses,
    volunteers,
    ambulances,
    hospitals,
    riskZones,
    hazards,
    weatherReports,
  ] = await Promise.all([
    safeList<UserDirectoryEntry>('userDirectory', 500),
    safeList<DispatchIncident>('dispatchIncidents', 250),
    safeList<DispatchResponse>('dispatchResponses', 300),
    safeList<VolunteerProfile>('volunteers', 200),
    safeList<AmbulanceUnit>('ambulances', 100),
    safeList<HospitalRecord>('hospitals', 100),
    safeList<RiskZone>('riskZones', 200),
    safeList<RoadHazard>('roadHazards', 200),
    safeList<WeatherRiskReport>('weatherRiskReports', 200),
  ]);

  return {
    users,
    incidents: incidents.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)),
    responses: responses.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)),
    volunteers: volunteers.sort((a, b) => a.name.localeCompare(b.name)),
    ambulances: ambulances.sort((a, b) => a.ambulanceId.localeCompare(b.ambulanceId)),
    hospitals: hospitals.sort((a, b) => a.name.localeCompare(b.name)),
    riskZones: riskZones.sort((a, b) => a.title.localeCompare(b.title)),
    hazards: hazards.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)),
    weatherReports: weatherReports.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)),
  };
}

function toMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    const fn = (ts as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') return fn();
  }
  return 0;
}

export async function updateIncidentStatusAdmin(
  incidentId: string,
  status: 'resolved' | 'cancelled'
): Promise<void> {
  const path = `dispatchIncidents/${incidentId}`;
  try {
    await updateDoc(doc(db, 'dispatchIncidents', incidentId), {
      status,
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface RoadHazardInput {
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  locationLabel: string;
  description: string;
  lat: number;
  lng: number;
  weatherRelated: boolean;
  sourceInfo: string;
  status: RoadHazardStatus;
  isDemo: boolean;
}

export async function createRoadHazard(uid: string, input: RoadHazardInput): Promise<string> {
  const title = clampStr(input.title, LIMITS.ZONE_TITLE_MAX);
  if (title.length < LIMITS.ZONE_TITLE_MIN) {
    throw new Error('Hazard title must be at least 2 characters.');
  }
  if (!isValidLat(input.lat) || !isValidLng(input.lng)) {
    throw new Error('Valid latitude and longitude are required.');
  }
  const ref = doc(collection(db, 'roadHazards'));
  const hazardId = ref.id;
  try {
    await setDoc(ref, {
      hazardId,
      reportedBy: uid,
      title,
      category: input.category,
      severity: input.severity,
      locationLabel: clampStr(input.locationLabel, LIMITS.ZONE_LOCATION_MAX),
      description: clampStr(input.description, LIMITS.ZONE_DESC_MAX),
      lat: Number(input.lat.toFixed(6)),
      lng: Number(input.lng.toFixed(6)),
      status: input.status,
      weatherRelated: Boolean(input.weatherRelated),
      sourceInfo:
        clampStr(input.sourceInfo, LIMITS.ZONE_SOURCE_MAX) ||
        (input.isDemo ? 'DEMO DATA — Simulated road hazard' : 'Authorized administrator entry'),
      isDemo: Boolean(input.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return hazardId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `roadHazards/${hazardId}`);
  }
}

export async function updateRoadHazardAdmin(
  hazardId: string,
  patch: Partial<{
    title: string;
    category: RiskCategory;
    severity: RiskSeverity;
    locationLabel: string;
    description: string;
    status: RoadHazardStatus;
    weatherRelated: boolean;
    sourceInfo: string;
    isDemo: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) payload.title = clampStr(patch.title, LIMITS.ZONE_TITLE_MAX);
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.severity !== undefined) payload.severity = patch.severity;
  if (patch.locationLabel !== undefined) {
    payload.locationLabel = clampStr(patch.locationLabel, LIMITS.ZONE_LOCATION_MAX);
  }
  if (patch.description !== undefined) {
    payload.description = clampStr(patch.description, LIMITS.ZONE_DESC_MAX);
  }
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.weatherRelated !== undefined) payload.weatherRelated = Boolean(patch.weatherRelated);
  if (patch.sourceInfo !== undefined) {
    payload.sourceInfo = clampStr(patch.sourceInfo, LIMITS.ZONE_SOURCE_MAX);
  }
  if (patch.isDemo !== undefined) payload.isDemo = Boolean(patch.isDemo);

  try {
    await updateDoc(doc(db, 'roadHazards', hazardId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `roadHazards/${hazardId}`);
  }
}

export async function deleteRoadHazardAdmin(hazardId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'roadHazards', hazardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roadHazards/${hazardId}`);
  }
}

export async function logLiveWeatherRiskReport(
  uid: string,
  weather: WeatherData,
  locationLabel: string
): Promise<string> {
  const severity: 'high' | 'moderate' | 'caution' =
    weather.isHeavyRain || weather.isThunderstorm
      ? 'high'
      : weather.isFog || weather.isStrongWind || (weather.visibilityMeters !== null && weather.visibilityMeters < 1000)
      ? 'moderate'
      : 'caution';

  const summaryParts: string[] = [weather.condition];
  if (weather.rainfallMm !== null) summaryParts.push(`Rain ${weather.rainfallMm} mm`);
  if (weather.windSpeedKmh !== null) summaryParts.push(`Wind ${Math.round(weather.windSpeedKmh)} km/h`);
  if (weather.visibilityMeters !== null) {
    summaryParts.push(`Vis ${(weather.visibilityMeters / 1000).toFixed(1)} km`);
  }

  const ref = doc(collection(db, 'weatherRiskReports'));
  const reportId = ref.id;
  try {
    await setDoc(ref, {
      reportId,
      reportedBy: uid,
      locationLabel: clampStr(locationLabel || `${weather.lat.toFixed(3)}, ${weather.lng.toFixed(3)}`, 160),
      lat: Number(weather.lat.toFixed(6)),
      lng: Number(weather.lng.toFixed(6)),
      condition: clampStr(weather.condition, 80),
      severity,
      rainfallMm: weather.rainfallMm ?? null,
      windSpeedKmh: weather.windSpeedKmh ?? null,
      visibilityMeters: weather.visibilityMeters ?? null,
      source: clampStr(weather.source, 80),
      summary: clampStr(summaryParts.join(' · '), 300),
      isDemo: false,
      createdAt: serverTimestamp(),
    });
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `weatherRiskReports/${reportId}`);
  }
}

export async function deleteWeatherRiskReportAdmin(reportId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'weatherRiskReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `weatherRiskReports/${reportId}`);
  }
}

export async function seedDemoHazardsAndWeather(
  uid: string,
  anchor: { lat: number; lng: number }
): Promise<{ hazardsAdded: number; weatherAdded: number }> {
  const batch = writeBatch(db);
  const existingHazards = await getDocs(query(collection(db, 'roadHazards'), limit(100)));
  const existingHazardIds = new Set(existingHazards.docs.map((d) => d.id));

  const demoHazards: {
    id: string;
    title: string;
    category: RiskCategory;
    severity: RiskSeverity;
    locationLabel: string;
    description: string;
    status: RoadHazardStatus;
    weatherRelated: boolean;
    dLat: number;
    dLng: number;
  }[] = [
    {
      id: 'demo_hazard_waterlog',
      title: 'DEMO: Surface Waterlogging on Outer Lane',
      category: 'poor_road_condition',
      severity: 'high',
      locationLabel: 'Sample Corridor A (DEMO DATA)',
      description: 'Synthetic demo hazard report showing standing water after heavy rain.',
      status: 'open',
      weatherRelated: true,
      dLat: 0.014,
      dLng: 0.008,
    },
    {
      id: 'demo_hazard_pothole',
      title: 'DEMO: Deep Pothole Cluster Near Junction',
      category: 'highway_junction',
      severity: 'moderate',
      locationLabel: 'Sample Crossroad Interchange (DEMO DATA)',
      description: 'Synthetic demo hazard report requiring inspection and patching.',
      status: 'investigating',
      weatherRelated: false,
      dLat: -0.011,
      dLng: 0.012,
    },
    {
      id: 'demo_hazard_landslide',
      title: 'DEMO: Loose Gravel on Curve Shoulder',
      category: 'dangerous_curve',
      severity: 'moderate',
      locationLabel: 'Sample Hillside Bend (DEMO DATA)',
      description: 'Synthetic demo hazard report cleared by maintenance simulation.',
      status: 'resolved',
      weatherRelated: true,
      dLat: 0.006,
      dLng: -0.015,
    },
  ];

  let hazardsAdded = 0;
  for (const h of demoHazards) {
    if (existingHazardIds.has(h.id)) continue;
    batch.set(doc(db, 'roadHazards', h.id), {
      hazardId: h.id,
      reportedBy: uid,
      title: h.title,
      category: h.category,
      severity: h.severity,
      locationLabel: h.locationLabel,
      description: h.description,
      lat: Number((anchor.lat + h.dLat).toFixed(6)),
      lng: Number((anchor.lng + h.dLng).toFixed(6)),
      status: h.status,
      weatherRelated: h.weatherRelated,
      sourceInfo: 'DEMO DATA — Synthetic road hazard sample',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    hazardsAdded += 1;
  }

  const existingWeather = await getDocs(query(collection(db, 'weatherRiskReports'), limit(100)));
  const existingWeatherIds = new Set(existingWeather.docs.map((d) => d.id));

  const demoWeather = [
    {
      id: 'demo_weather_heavy_rain',
      locationLabel: 'Sample Corridor A (DEMO DATA)',
      condition: 'Heavy Rain (DEMO)',
      severity: 'high' as const,
      rainfallMm: 18.4,
      windSpeedKmh: 34,
      visibilityMeters: 1800,
      summary: 'DEMO DATA · Heavy Rain Detected. Roads May Be Slippery.',
      dLat: 0.012,
      dLng: 0.004,
    },
    {
      id: 'demo_weather_fog',
      locationLabel: 'Sample Hillside Bend (DEMO DATA)',
      condition: 'Dense Fog (DEMO)',
      severity: 'moderate' as const,
      rainfallMm: 0.2,
      windSpeedKmh: 10,
      visibilityMeters: 350,
      summary: 'DEMO DATA · Low Visibility. Drive Slowly and Maintain Distance.',
      dLat: -0.009,
      dLng: -0.011,
    },
  ];

  let weatherAdded = 0;
  for (const w of demoWeather) {
    if (existingWeatherIds.has(w.id)) continue;
    batch.set(doc(db, 'weatherRiskReports', w.id), {
      reportId: w.id,
      reportedBy: uid,
      locationLabel: w.locationLabel,
      lat: Number((anchor.lat + w.dLat).toFixed(6)),
      lng: Number((anchor.lng + w.dLng).toFixed(6)),
      condition: w.condition,
      severity: w.severity,
      rainfallMm: w.rainfallMm,
      windSpeedKmh: w.windSpeedKmh,
      visibilityMeters: w.visibilityMeters,
      source: 'DEMO DATA',
      summary: w.summary,
      isDemo: true,
      createdAt: serverTimestamp(),
    });
    weatherAdded += 1;
  }

  if (hazardsAdded > 0 || weatherAdded > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'roadHazards/weatherRiskReports');
    }
  }

  return { hazardsAdded, weatherAdded };
}
