import type { BloodType, RiskCategory, RiskSeverity, RoadGeometryType } from '../types/models';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const BOOTSTRAPPED_ADMIN_EMAIL = 'poojapadmaramaraja@gmail.com';

export const LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 100,
  EMAIL_MAX: 160,
  PHONE_MIN: 3,
  PHONE_MAX: 30,
  RELATIONSHIP_MAX: 50,
  ALLERGIES_MAX: 300,
  MEDICAL_NOTES_MAX: 500,
  ZONE_TITLE_MIN: 2,
  ZONE_TITLE_MAX: 100,
  ZONE_LOCATION_MAX: 160,
  ZONE_DESC_MAX: 300,
  ZONE_SOURCE_MAX: 160,
  EMERGENCY_NOTES_MAX: 300,
  SPEED_MIN_KMH: 5,
  SPEED_MAX_KMH: 160,
} as const;

export const ROAD_GEOMETRY_KEYS: RoadGeometryType[] = [
  'none',
  'sharp_curve',
  'junction',
  'road_bend',
  'narrow_road',
  'steep_slope',
];

export const ROAD_GEOMETRY_META: Record<
  RoadGeometryType,
  { label: string; warningText: string; isCurveLike: boolean }
> = {
  none: {
    label: 'None / Standard road',
    warningText: '',
    isCurveLike: false,
  },
  sharp_curve: {
    label: 'Sharp curve',
    warningText: 'Approaching a sharp curve — reduce speed before entering the turn.',
    isCurveLike: true,
  },
  junction: {
    label: 'Junction',
    warningText: 'Approaching a road junction — slow down and check cross-traffic.',
    isCurveLike: false,
  },
  road_bend: {
    label: 'Road bend',
    warningText: 'Approaching a road bend — adjust speed for limited sight distance.',
    isCurveLike: true,
  },
  narrow_road: {
    label: 'Narrow road',
    warningText: 'Approaching a narrow road section — reduce speed and keep clear of edges.',
    isCurveLike: false,
  },
  steep_slope: {
    label: 'Steep slope',
    warningText: 'Approaching a steep slope — maintain lower speed and watch braking distance.',
    isCurveLike: false,
  },
};

export const BLOOD_TYPES: BloodType[] = [
  '',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'Unknown',
];

export const RISK_CATEGORY_KEYS: RiskCategory[] = [
  'accident_prone',
  'dangerous_curve',
  'narrow_road',
  'poor_road_condition',
  'school_zone',
  'hospital_zone',
  'highway_junction',
  'pedestrian_crossing',
];

export const RISK_CATEGORY_META: Record<
  RiskCategory,
  { label: string; shortLabel: string; defaultSeverity: RiskSeverity; glyph: string }
> = {
  accident_prone: {
    label: 'High accident-prone area',
    shortLabel: 'Accident-prone',
    defaultSeverity: 'high',
    glyph: '!',
  },
  dangerous_curve: {
    label: 'Dangerous curve',
    shortLabel: 'Curve',
    defaultSeverity: 'high',
    glyph: '↻',
  },
  narrow_road: {
    label: 'Narrow road',
    shortLabel: 'Narrow road',
    defaultSeverity: 'moderate',
    glyph: '⇄',
  },
  poor_road_condition: {
    label: 'Poor road condition',
    shortLabel: 'Poor road',
    defaultSeverity: 'moderate',
    glyph: '▲',
  },
  school_zone: {
    label: 'School zone',
    shortLabel: 'School zone',
    defaultSeverity: 'caution',
    glyph: 'S',
  },
  hospital_zone: {
    label: 'Hospital zone',
    shortLabel: 'Hospital zone',
    defaultSeverity: 'safe',
    glyph: 'H',
  },
  highway_junction: {
    label: 'Highway junction',
    shortLabel: 'Junction',
    defaultSeverity: 'moderate',
    glyph: 'Y',
  },
  pedestrian_crossing: {
    label: 'Pedestrian crossing',
    shortLabel: 'Crossing',
    defaultSeverity: 'caution',
    glyph: 'P',
  },
};

export const RISK_SEVERITY_META: Record<
  RiskSeverity,
  {
    label: string;
    shortLabel: string;
    pinColor: string;
    borderColor: string;
    glyphColor: string;
    textClass: string;
    dotClass: string;
  }
> = {
  high: {
    label: 'High Risk',
    shortLabel: 'High',
    pinColor: '#DC2626',
    borderColor: '#7F1D1D',
    glyphColor: '#FFFFFF',
    textClass: 'text-[#DC2626]',
    dotClass: 'bg-[#DC2626]',
  },
  moderate: {
    label: 'Moderate Risk',
    shortLabel: 'Moderate',
    pinColor: '#EA580C',
    borderColor: '#7C2D12',
    glyphColor: '#FFFFFF',
    textClass: 'text-[#EA580C]',
    dotClass: 'bg-[#EA580C]',
  },
  caution: {
    label: 'Caution',
    shortLabel: 'Caution',
    pinColor: '#EAB308',
    borderColor: '#713F12',
    glyphColor: '#0B192C',
    textClass: 'text-[#A16207]',
    dotClass: 'bg-[#EAB308]',
  },
  safe: {
    label: 'Safe',
    shortLabel: 'Safe',
    pinColor: '#16A34A',
    borderColor: '#14532D',
    glyphColor: '#FFFFFF',
    textClass: 'text-[#16A34A]',
    dotClass: 'bg-[#16A34A]',
  },
};

export const RISK_SEVERITY_KEYS: RiskSeverity[] = ['high', 'moderate', 'caution', 'safe'];

export function normalizeRiskSeverity(raw: string): RiskSeverity {
  if (raw === 'high' || raw === 'critical') return 'high';
  if (raw === 'moderate' || raw === 'warning') return 'moderate';
  if (raw === 'caution') return 'caution';
  return 'safe';
}

export function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidLat(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLng(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

export function sanitizePhoneInput(value: string): string {
  return value.replace(/[^0-9+\-()\s]/g, '').slice(0, LIMITS.PHONE_MAX);
}
