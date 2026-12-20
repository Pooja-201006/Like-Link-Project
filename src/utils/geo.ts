import type { GpsPosition, RiskStatus, RiskZone } from '../types/models';
import { normalizeRiskSeverity } from './validation';

const EARTH_RADIUS_KM = 6371;

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function computePathDistanceKm(path: { lat: number; lng: number }[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += distanceKm(path[i - 1].lat, path[i - 1].lng, path[i].lat, path[i].lng);
  }
  return total;
}

export function formatCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

export function formatDistance(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(2)} km`;
}

export interface ProximityAssessment {
  status: RiskStatus;
  nearestZone: RiskZone | null;
  nearestDistanceKm: number | null;
  summary: string;
}

export function assessRoadRisk(
  position: GpsPosition | null,
  zones: RiskZone[],
  hasActiveEmergency: boolean
): ProximityAssessment {
  if (hasActiveEmergency) {
    return {
      status: 'emergency',
      nearestZone: null,
      nearestDistanceKm: null,
      summary: 'An SOS emergency event is currently active on your account.',
    };
  }

  if (!position) {
    return {
      status: 'safe',
      nearestZone: null,
      nearestDistanceKm: null,
      summary: 'Enable GPS location to evaluate nearby road risk markers.',
    };
  }

  if (zones.length === 0) {
    return {
      status: 'safe',
      nearestZone: null,
      nearestDistanceKm: null,
      summary: 'No road risk markers are recorded near your current position.',
    };
  }

  let nearestZone: RiskZone | null = null;
  let minKm = Infinity;

  for (const zone of zones) {
    const d = distanceKm(position.lat, position.lng, zone.lat, zone.lng);
    if (d < minKm) {
      minKm = d;
      nearestZone = zone;
    }
  }

  if (!nearestZone) {
    return {
      status: 'safe',
      nearestZone: null,
      nearestDistanceKm: null,
      summary: 'No road risk markers in range.',
    };
  }

  const sev = normalizeRiskSeverity(nearestZone.severity);
  const demoTag = nearestZone.isDemo ? ' (DEMO DATA)' : '';

  if (minKm <= 0.45 && sev === 'high') {
    return {
      status: 'warning',
      nearestZone,
      nearestDistanceKm: minKm,
      summary: `Within ${formatDistance(minKm)} of high-risk marker${demoTag}: ${nearestZone.title}. Reduce speed and stay alert.`,
    };
  }

  if (minKm <= 0.7 && (sev === 'moderate' || sev === 'high')) {
    return {
      status: 'warning',
      nearestZone,
      nearestDistanceKm: minKm,
      summary: `Approaching ${sev}-risk marker${demoTag} (${formatDistance(minKm)} away): ${nearestZone.title}.`,
    };
  }

  if (minKm <= 0.35 && sev === 'caution') {
    return {
      status: 'warning',
      nearestZone,
      nearestDistanceKm: minKm,
      summary: `Caution zone${demoTag} nearby (${formatDistance(minKm)}): ${nearestZone.title}.`,
    };
  }

  return {
    status: 'safe',
    nearestZone,
    nearestDistanceKm: minKm,
    summary: `Nearest marker${demoTag} is ${formatDistance(minKm)} away (${nearestZone.title}).`,
  };
}
