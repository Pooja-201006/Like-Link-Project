import type { GpsPosition, RiskSeverity, RiskZone, RoadGeometryType } from '../types/models';
import { distanceKm } from './geo';
import { ROAD_GEOMETRY_META } from './validation';

const APPROACH_RADIUS_KM = 0.6;
const SPEED_ZONE_RADIUS_KM = 0.5;
const SEVERITY_RANK: Record<RiskSeverity, number> = {
  high: 4,
  moderate: 3,
  caution: 2,
  safe: 1,
};

export interface GeometryAlert {
  zone: RiskZone;
  distanceKm: number;
  geometryType: RoadGeometryType;
  message: string;
  isDemo: boolean;
  isCurveWarning: boolean;
}

export interface SpeedAdvisory {
  estimatedSpeedKmh: number | null;
  activeZone: RiskZone | null;
  activeZoneDistanceKm: number | null;
  recommendedSpeedKmh: number | null;
  isSpeedDataVerified: boolean;
  isZoneDemo: boolean;
  isExceedingSpeed: boolean;
  overspeedDeltaKmh: number;
  roadRiskLevel: RiskSeverity;
  geometryAlert: GeometryAlert | null;
}

export function evaluateSpeedAndGeometry(
  position: GpsPosition | null,
  estimatedSpeedKmh: number | null,
  zones: RiskZone[]
): SpeedAdvisory {
  if (!position || zones.length === 0) {
    return {
      estimatedSpeedKmh,
      activeZone: null,
      activeZoneDistanceKm: null,
      recommendedSpeedKmh: null,
      isSpeedDataVerified: false,
      isZoneDemo: false,
      isExceedingSpeed: false,
      overspeedDeltaKmh: 0,
      roadRiskLevel: 'safe',
      geometryAlert: null,
    };
  }

  let nearestRiskZone: RiskZone | null = null;
  let nearestRiskDist = Infinity;

  let nearestSpeedZone: RiskZone | null = null;
  let nearestSpeedDist = Infinity;

  let bestGeometryAlert: GeometryAlert | null = null;

  for (const zone of zones) {
    const dist = distanceKm(position.lat, position.lng, zone.lat, zone.lng);

    // Closest risk zone within approach radius (preferring higher severity when very close)
    if (dist <= APPROACH_RADIUS_KM) {
      if (
        !nearestRiskZone ||
        SEVERITY_RANK[zone.severity] > SEVERITY_RANK[nearestRiskZone.severity] ||
        (SEVERITY_RANK[zone.severity] === SEVERITY_RANK[nearestRiskZone.severity] &&
          dist < nearestRiskDist)
      ) {
        nearestRiskZone = zone;
        nearestRiskDist = dist;
      }
    }

    // Closest zone with an explicit admin-configured speed recommendation
    if (
      zone.recommendedSpeedKmh !== null &&
      Number.isFinite(zone.recommendedSpeedKmh) &&
      dist <= SPEED_ZONE_RADIUS_KM &&
      dist < nearestSpeedDist
    ) {
      nearestSpeedZone = zone;
      nearestSpeedDist = dist;
    }

    // Road geometry warning (explicit geometryType OR dangerous_curve category)
    const effectiveGeometry: RoadGeometryType =
      zone.geometryType && zone.geometryType !== 'none'
        ? zone.geometryType
        : zone.category === 'dangerous_curve'
        ? 'sharp_curve'
        : zone.category === 'narrow_road'
        ? 'narrow_road'
        : zone.category === 'highway_junction'
        ? 'junction'
        : 'none';

    if (effectiveGeometry !== 'none' && dist <= APPROACH_RADIUS_KM) {
      if (!bestGeometryAlert || dist < bestGeometryAlert.distanceKm) {
        const meta = ROAD_GEOMETRY_META[effectiveGeometry];
        bestGeometryAlert = {
          zone,
          distanceKm: dist,
          geometryType: effectiveGeometry,
          message: meta.warningText,
          isDemo: Boolean(zone.geometryIsDemo || zone.isDemo),
          isCurveWarning: meta.isCurveLike,
        };
      }
    }
  }

  const recommendedSpeedKmh = nearestSpeedZone?.recommendedSpeedKmh ?? null;
  const isExceedingSpeed =
    estimatedSpeedKmh !== null &&
    recommendedSpeedKmh !== null &&
    estimatedSpeedKmh > recommendedSpeedKmh;
  const overspeedDeltaKmh =
    isExceedingSpeed && estimatedSpeedKmh !== null && recommendedSpeedKmh !== null
      ? Math.round(estimatedSpeedKmh - recommendedSpeedKmh)
      : 0;

  return {
    estimatedSpeedKmh,
    activeZone: nearestSpeedZone ?? nearestRiskZone,
    activeZoneDistanceKm: nearestSpeedZone ? nearestSpeedDist : nearestRiskZone ? nearestRiskDist : null,
    recommendedSpeedKmh,
    isSpeedDataVerified: Boolean(nearestSpeedZone?.speedDataVerified && !nearestSpeedZone?.isDemo),
    isZoneDemo: Boolean(nearestSpeedZone?.isDemo),
    isExceedingSpeed,
    overspeedDeltaKmh,
    roadRiskLevel: isExceedingSpeed ? 'high' : nearestRiskZone?.severity ?? 'safe',
    geometryAlert: bestGeometryAlert,
  };
}
