import type { HospitalRecord } from '../types/models';
import { distanceKm } from './geo';

export interface HospitalMatchCriteria {
  requireEmergencyDept: boolean;
  requireTraumaCare: boolean;
  requireIcu: boolean;
  requireTraumaTeam: boolean;
}

export interface HospitalMatchResult {
  hospital: HospitalRecord;
  distanceKm: number;
  estimatedMinutes: number;
  matchedCount: number;
  requiredCount: number;
  meetsAllRequired: boolean;
  score: number;
  reasons: string[];
  missing: string[];
}

const AVERAGE_EMERGENCY_SPEED_KMH = 36;

export function estimateTravelMinutes(distKm: number): number {
  if (!Number.isFinite(distKm) || distKm <= 0) return 1;
  // Road-factor multiplier (~1.25x straight-line distance) at ~36 km/h urban average (estimate only)
  const estRoadKm = distKm * 1.25;
  return Math.max(1, Math.round((estRoadKm / AVERAGE_EMERGENCY_SPEED_KMH) * 60));
}

export function matchHospitals(
  hospitals: HospitalRecord[],
  originLat: number | null,
  originLng: number | null,
  criteria: HospitalMatchCriteria
): HospitalMatchResult[] {
  const requiredChecks: { key: keyof HospitalMatchCriteria; label: string; ok: (h: HospitalRecord) => boolean }[] = [
    { key: 'requireEmergencyDept', label: 'Emergency Dept', ok: (h) => h.emergencyDeptAvailable },
    { key: 'requireTraumaCare', label: 'Trauma Care', ok: (h) => h.traumaCareAvailable },
    { key: 'requireIcu', label: 'ICU', ok: (h) => h.icuAvailable },
    { key: 'requireTraumaTeam', label: 'Trauma Team', ok: (h) => h.traumaTeamAvailable },
  ];

  const activeRequired = requiredChecks.filter((c) => criteria[c.key]);

  return hospitals
    .map((hospital) => {
      const dist =
        originLat !== null && originLng !== null
          ? Number(distanceKm(originLat, originLng, hospital.lat, hospital.lng).toFixed(2))
          : 0;
      const estimatedMinutes =
        originLat !== null && originLng !== null ? estimateTravelMinutes(dist) : 0;

      const reasons: string[] = [];
      const missing: string[] = [];

      let matchedCount = 0;
      for (const check of activeRequired) {
        if (check.ok(hospital)) {
          matchedCount += 1;
          if (check.key === 'requireIcu' && typeof hospital.icuBedsReported === 'number') {
            reasons.push(
              `ICU available (${hospital.icuBedsReported} reported${hospital.availabilityIsSimulated ? ', simulated' : ''})`
            );
          } else if (check.key === 'requireIcu') {
            reasons.push(
              `ICU marked available (exact bed count not reported${hospital.availabilityIsSimulated ? ', simulated' : ''})`
            );
          } else {
            reasons.push(
              `${check.label} available${hospital.availabilityIsSimulated ? ' (simulated)' : ''}`
            );
          }
        } else {
          missing.push(`${check.label} unavailable`);
        }
      }

      // Bonus context for unrequested facilities that are ready
      if (!criteria.requireEmergencyDept && hospital.emergencyDeptAvailable) {
        reasons.push('Emergency Dept ready');
      }
      if (!criteria.requireTraumaCare && hospital.traumaCareAvailable) {
        reasons.push('Trauma Care ready');
      }
      if (!criteria.requireIcu && hospital.icuAvailable) {
        reasons.push(
          typeof hospital.icuBedsReported === 'number'
            ? `ICU capacity reported: ${hospital.icuBedsReported}`
            : 'ICU marked available'
        );
      }
      if (!criteria.requireTraumaTeam && hospital.traumaTeamAvailable) {
        reasons.push('Trauma Team available');
      }

      if (originLat !== null && originLng !== null) {
        reasons.push(`Approx. ${dist.toFixed(1)} km away (~${estimatedMinutes} min est.)`);
      } else {
        reasons.push('Enable GPS to calculate distance and estimated travel time');
      }

      const requiredCount = activeRequired.length;
      const meetsAllRequired = matchedCount === requiredCount;
      const facilityRatio = requiredCount > 0 ? matchedCount / requiredCount : 1;
      const extraReady =
        (hospital.emergencyDeptAvailable ? 1 : 0) +
        (hospital.traumaCareAvailable ? 1 : 0) +
        (hospital.icuAvailable ? 1 : 0) +
        (hospital.traumaTeamAvailable ? 1 : 0);

      // Score favors meeting required facilities first, then shorter distance, then extra readiness
      const distancePenalty = originLat !== null && originLng !== null ? Math.min(35, dist * 1.6) : 0;
      const score = Math.max(
        0,
        Math.round(facilityRatio * 65 + (extraReady / 4) * 20 + (35 - distancePenalty))
      );

      return {
        hospital,
        distanceKm: dist,
        estimatedMinutes,
        matchedCount,
        requiredCount,
        meetsAllRequired,
        score,
        reasons,
        missing,
      };
    })
    .sort((a, b) => {
      if (a.meetsAllRequired !== b.meetsAllRequired) {
        return a.meetsAllRequired ? -1 : 1;
      }
      if (b.score !== a.score) return b.score - a.score;
      return a.distanceKm - b.distanceKm;
    });
}
