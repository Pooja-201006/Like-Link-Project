import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { RiskCategory, RiskSeverity, RiskZone, RoadGeometryType } from '../types/models';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  clampStr,
  isValidLat,
  isValidLng,
  LIMITS,
  normalizeRiskSeverity,
  ROAD_GEOMETRY_KEYS,
} from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function checkIsAdminUser(uid: string, email: string | null | undefined): Promise<boolean> {
  if (email && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function listRiskZones(uid: string, isAdmin: boolean): Promise<RiskZone[]> {
  const path = 'riskZones';
  try {
    if (isAdmin) {
      const snap = await getDocs(query(collection(db, 'riskZones'), limit(100)));
      return snap.docs.map((d) => mapZoneDoc(d.id, d.data() as Record<string, unknown>));
    }

    const [verifiedSnap, demoSnap, ownedSnap] = await Promise.all([
      getDocs(query(collection(db, 'riskZones'), where('verified', '==', true), limit(50))),
      getDocs(query(collection(db, 'riskZones'), where('isDemo', '==', true), limit(50))),
      getDocs(query(collection(db, 'riskZones'), where('createdBy', '==', uid), limit(50))),
    ]);

    const byId: Record<string, RiskZone> = {};
    for (const d of [...verifiedSnap.docs, ...demoSnap.docs, ...ownedSnap.docs]) {
      byId[d.id] = mapZoneDoc(d.id, d.data() as Record<string, unknown>);
    }
    return Object.values(byId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function normalizeGeometry(raw: unknown): RoadGeometryType {
  if (typeof raw === 'string' && ROAD_GEOMETRY_KEYS.includes(raw as RoadGeometryType)) {
    return raw as RoadGeometryType;
  }
  return 'none';
}

function mapZoneDoc(id: string, raw: Record<string, unknown>): RiskZone {
  const speedRaw = raw.recommendedSpeedKmh;
  const recommendedSpeedKmh =
    typeof speedRaw === 'number' && Number.isFinite(speedRaw) ? speedRaw : null;

  return {
    id,
    createdBy: String(raw.createdBy ?? ''),
    title: String(raw.title ?? 'Untitled Zone'),
    category: (raw.category as RiskCategory) || 'accident_prone',
    severity: normalizeRiskSeverity(String(raw.severity ?? 'caution')),
    locationLabel: String(raw.locationLabel ?? ''),
    description: String(raw.description ?? ''),
    sourceInfo: String(
      raw.sourceInfo ?? (raw.isDemo ? 'DEMO DATA — Synthetic sample' : 'Admin entry')
    ),
    recommendedSpeedKmh,
    speedDataVerified: Boolean(raw.speedDataVerified),
    geometryType: normalizeGeometry(raw.geometryType),
    geometryIsDemo: Boolean(raw.geometryIsDemo ?? raw.isDemo),
    isDemo: Boolean(raw.isDemo),
    lat: Number(raw.lat ?? 0),
    lng: Number(raw.lng ?? 0),
    verified: Boolean(raw.verified),
    createdAt: raw.createdAt as RiskZone['createdAt'],
    updatedAt: raw.updatedAt as RiskZone['updatedAt'],
  };
}

export interface RiskZoneInput {
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  locationLabel: string;
  description: string;
  sourceInfo: string;
  recommendedSpeedKmh: number | null;
  speedDataVerified: boolean;
  geometryType: RoadGeometryType;
  geometryIsDemo: boolean;
  isDemo: boolean;
  verified: boolean;
  lat: number;
  lng: number;
}

function normalizeSpeedValue(val: number | null): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  const rounded = Math.round(val);
  if (rounded < LIMITS.SPEED_MIN_KMH || rounded > LIMITS.SPEED_MAX_KMH) {
    throw new Error(
      `Recommended speed must be between ${LIMITS.SPEED_MIN_KMH} and ${LIMITS.SPEED_MAX_KMH} km/h.`
    );
  }
  return rounded;
}

export async function createRiskZone(uid: string, input: RiskZoneInput): Promise<RiskZone> {
  const title = clampStr(input.title, LIMITS.ZONE_TITLE_MAX);
  const locationLabel = clampStr(input.locationLabel, LIMITS.ZONE_LOCATION_MAX);
  const description = clampStr(input.description, LIMITS.ZONE_DESC_MAX);
  const sourceInfo = clampStr(input.sourceInfo, LIMITS.ZONE_SOURCE_MAX);
  const speed = normalizeSpeedValue(input.recommendedSpeedKmh);

  if (title.length < LIMITS.ZONE_TITLE_MIN) {
    throw new Error('Please enter a title (at least 2 characters).');
  }
  if (!isValidLat(input.lat) || !isValidLng(input.lng)) {
    throw new Error('Valid map coordinates are required.');
  }

  const ref = doc(collection(db, 'riskZones'));
  const path = `riskZones/${ref.id}`;
  try {
    await setDoc(ref, {
      createdBy: uid,
      title,
      category: input.category,
      severity: input.severity,
      locationLabel,
      description,
      sourceInfo: sourceInfo || (input.isDemo ? 'DEMO DATA — Synthetic sample' : 'Administrator entry'),
      recommendedSpeedKmh: speed,
      speedDataVerified: Boolean(!input.isDemo && speed !== null && input.speedDataVerified),
      geometryType: input.geometryType,
      geometryIsDemo: Boolean(input.isDemo || input.geometryIsDemo),
      isDemo: Boolean(input.isDemo),
      lat: input.lat,
      lng: input.lng,
      verified: Boolean(input.isDemo ? false : input.verified),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(ref);
    return mapZoneDoc(ref.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRiskZone(zoneId: string, input: RiskZoneInput): Promise<void> {
  const title = clampStr(input.title, LIMITS.ZONE_TITLE_MAX);
  const locationLabel = clampStr(input.locationLabel, LIMITS.ZONE_LOCATION_MAX);
  const description = clampStr(input.description, LIMITS.ZONE_DESC_MAX);
  const sourceInfo = clampStr(input.sourceInfo, LIMITS.ZONE_SOURCE_MAX);
  const speed = normalizeSpeedValue(input.recommendedSpeedKmh);

  if (title.length < LIMITS.ZONE_TITLE_MIN) {
    throw new Error('Please enter a title (at least 2 characters).');
  }
  if (!isValidLat(input.lat) || !isValidLng(input.lng)) {
    throw new Error('Valid map coordinates are required.');
  }

  const path = `riskZones/${zoneId}`;
  try {
    await updateDoc(doc(db, 'riskZones', zoneId), {
      title,
      category: input.category,
      severity: input.severity,
      locationLabel,
      description,
      sourceInfo: sourceInfo || (input.isDemo ? 'DEMO DATA — Synthetic sample' : 'Administrator entry'),
      recommendedSpeedKmh: speed,
      speedDataVerified: Boolean(!input.isDemo && speed !== null && input.speedDataVerified),
      geometryType: input.geometryType,
      geometryIsDemo: Boolean(input.isDemo || input.geometryIsDemo),
      isDemo: Boolean(input.isDemo),
      lat: input.lat,
      lng: input.lng,
      verified: Boolean(input.isDemo ? false : input.verified),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRiskZone(zoneId: string): Promise<void> {
  const path = `riskZones/${zoneId}`;
  try {
    await deleteDoc(doc(db, 'riskZones', zoneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const DEMO_OFFSETS: {
  idSuffix: string;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  geometryType: RoadGeometryType;
  recommendedSpeedKmh: number;
  locationLabel: string;
  description: string;
  dLat: number;
  dLng: number;
}[] = [
  {
    idSuffix: 'accident_prone',
    title: 'DEMO: Merge Conflict Zone',
    category: 'accident_prone',
    severity: 'high',
    geometryType: 'junction',
    recommendedSpeedKmh: 40,
    locationLabel: 'Sample Corridor A (DEMO DATA)',
    description: 'Synthetic demo marker illustrating a high accident-prone segment with multi-lane merging.',
    dLat: 0.0085,
    dLng: 0.0072,
  },
  {
    idSuffix: 'dangerous_curve',
    title: 'DEMO: Blind Hairpin Curve',
    category: 'dangerous_curve',
    severity: 'high',
    geometryType: 'sharp_curve',
    recommendedSpeedKmh: 30,
    locationLabel: 'Sample Hillside Bend (DEMO DATA)',
    description: 'Synthetic demo marker representing a sharp turn with reduced sight distance.',
    dLat: 0.0112,
    dLng: -0.0068,
  },
  {
    idSuffix: 'narrow_road',
    title: 'DEMO: Single-Lane Bridge Approach',
    category: 'narrow_road',
    severity: 'moderate',
    geometryType: 'narrow_road',
    recommendedSpeedKmh: 25,
    locationLabel: 'Sample Approach Road (DEMO DATA)',
    description: 'Synthetic demo marker showing a narrowed roadway with limited shoulder clearance.',
    dLat: -0.0064,
    dLng: 0.0094,
  },
  {
    idSuffix: 'poor_road_condition',
    title: 'DEMO: Steep Slope & Rough Surface',
    category: 'poor_road_condition',
    severity: 'moderate',
    geometryType: 'steep_slope',
    recommendedSpeedKmh: 30,
    locationLabel: 'Sample Service Lane (DEMO DATA)',
    description: 'Synthetic demo marker illustrating a steep gradient and uneven pavement.',
    dLat: -0.0098,
    dLng: -0.0052,
  },
  {
    idSuffix: 'school_zone',
    title: 'DEMO: Primary School Zone',
    category: 'school_zone',
    severity: 'caution',
    geometryType: 'none',
    recommendedSpeedKmh: 25,
    locationLabel: 'Sample School Crossing Rd (DEMO DATA)',
    description: 'Synthetic demo marker reminding drivers to slow down during morning and afternoon bell hours.',
    dLat: 0.0046,
    dLng: -0.0095,
  },
  {
    idSuffix: 'hospital_zone',
    title: 'DEMO: Hospital Access Zone',
    category: 'hospital_zone',
    severity: 'safe',
    geometryType: 'none',
    recommendedSpeedKmh: 30,
    locationLabel: 'Sample Medical Campus Rd (DEMO DATA)',
    description: 'Synthetic demo marker indicating an emergency-access corridor with ambulance priority.',
    dLat: -0.0038,
    dLng: 0.0042,
  },
  {
    idSuffix: 'highway_junction',
    title: 'DEMO: Arterial Highway Junction',
    category: 'highway_junction',
    severity: 'moderate',
    geometryType: 'junction',
    recommendedSpeedKmh: 45,
    locationLabel: 'Sample Crossroad Interchange (DEMO DATA)',
    description: 'Synthetic demo marker illustrating a busy highway junction with cross-traffic.',
    dLat: 0.0135,
    dLng: 0.0018,
  },
  {
    idSuffix: 'pedestrian_crossing',
    title: 'DEMO: Market Bend & Crosswalk',
    category: 'pedestrian_crossing',
    severity: 'caution',
    geometryType: 'road_bend',
    recommendedSpeedKmh: 30,
    locationLabel: 'Sample Market Street (DEMO DATA)',
    description: 'Synthetic demo marker reminding drivers to slow around a gentle bend with foot traffic.',
    dLat: -0.0072,
    dLng: 0.0024,
  },
];

export async function seedDemoRiskZones(
  uid: string,
  anchor: { lat: number; lng: number }
): Promise<number> {
  const path = 'riskZones';
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'riskZones'), where('isDemo', '==', true), limit(50))
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    let createdCount = 0;
    for (const item of DEMO_OFFSETS) {
      const id = `demo_${item.idSuffix}`;
      if (existingIds.has(id)) continue;
      const ref = doc(db, 'riskZones', id);
      batch.set(ref, {
        createdBy: uid,
        title: item.title,
        category: item.category,
        severity: item.severity,
        locationLabel: item.locationLabel,
        description: item.description,
        sourceInfo: 'DEMO DATA — Synthetic sample (not verified real-world accident data)',
        recommendedSpeedKmh: item.recommendedSpeedKmh,
        speedDataVerified: false,
        geometryType: item.geometryType,
        geometryIsDemo: true,
        isDemo: true,
        lat: Number((anchor.lat + item.dLat).toFixed(6)),
        lng: Number((anchor.lng + item.dLng).toFixed(6)),
        verified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCount++;
    }
    if (createdCount > 0) {
      await batch.commit();
    }
    return createdCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
