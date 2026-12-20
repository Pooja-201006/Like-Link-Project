import type {
  CombinedCautionLevel,
  RiskSeverity,
  WeatherData,
  WeatherWarning,
} from '../types/models';
import type { ProximityAssessment } from './geo';
import type { SpeedAdvisory } from './speedAdvisor';

export interface WeatherSafetyAssessment {
  warnings: WeatherWarning[];
  weatherRiskLevel: RiskSeverity;
  weatherSummary: string;
}

export interface CombinedCautionAssessment {
  level: CombinedCautionLevel;
  label: string;
  title: string;
  summary: string;
  weatherRiskLevel: RiskSeverity;
  roadRiskLevel: RiskSeverity;
  warnings: WeatherWarning[];
  hasWeatherData: boolean;
}

export function formatVisibility(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return 'Unavailable';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function evaluateWeatherSafety(weather: WeatherData | null): WeatherSafetyAssessment {
  if (!weather) {
    return {
      warnings: [],
      weatherRiskLevel: 'safe',
      weatherSummary: 'Weather data unavailable — rely on direct road observation.',
    };
  }

  const warnings: WeatherWarning[] = [];
  let riskScore = 0;

  // Heavy rain warning (exact copy required)
  if (weather.isHeavyRain || weather.isThunderstorm || (weather.rainfallMm !== null && weather.rainfallMm >= 7.5)) {
    warnings.push({
      type: 'heavy_rain',
      severity: 'high',
      headline: 'Heavy Rain Detected. Roads May Be Slippery.',
      message: weather.isThunderstorm
        ? 'Thunderstorm and heavy rain conditions increase hydroplaning and braking distance.'
        : 'Heavy rainfall reduces tire grip and increases stopping distance. Slow down smoothly.',
    });
    riskScore = Math.max(riskScore, 3);
  } else if (weather.isRaining || (weather.rainfallMm !== null && weather.rainfallMm >= 0.2)) {
    warnings.push({
      type: 'rain',
      severity: 'caution',
      headline: 'Wet Road Conditions Possible.',
      message: 'Active rainfall detected. Leave extra following distance and avoid sudden braking.',
    });
    riskScore = Math.max(riskScore, 1);
  }

  // Fog / low visibility warning (exact copy required)
  const lowVis = weather.visibilityMeters !== null && weather.visibilityMeters < 1000;
  const denseFog = weather.visibilityMeters !== null && weather.visibilityMeters < 500;
  if (weather.isFog || lowVis) {
    warnings.push({
      type: 'fog',
      severity: denseFog ? 'high' : 'moderate',
      headline: 'Low Visibility. Drive Slowly and Maintain Distance.',
      message:
        weather.visibilityMeters !== null
          ? `Visibility is approximately ${formatVisibility(weather.visibilityMeters)}. Use low-beam headlights and increase spacing.`
          : 'Foggy conditions reported at your location. Use low-beam headlights and increase spacing.',
    });
    riskScore = Math.max(riskScore, denseFog ? 3 : 2);
  } else if (weather.visibilityMeters !== null && weather.visibilityMeters < 3000) {
    warnings.push({
      type: 'low_visibility',
      severity: 'caution',
      headline: 'Reduced Visibility Ahead.',
      message: `Visibility is around ${formatVisibility(weather.visibilityMeters)}. Stay alert for hazards and pedestrians.`,
    });
    riskScore = Math.max(riskScore, 1);
  }

  // Strong wind warning (exact copy required)
  if (weather.isStrongWind || (weather.windSpeedKmh !== null && weather.windSpeedKmh >= 40)) {
    const gale = weather.windSpeedKmh !== null && weather.windSpeedKmh >= 60;
    warnings.push({
      type: 'strong_wind',
      severity: gale ? 'high' : 'moderate',
      headline: 'Strong Wind Warning. Drive Carefully.',
      message:
        weather.windSpeedKmh !== null
          ? `Sustained winds around ${Math.round(weather.windSpeedKmh)} km/h may push high-profile vehicles and blow debris onto the road.`
          : 'Strong winds detected. Keep both hands on the wheel, especially on bridges and open roads.',
    });
    riskScore = Math.max(riskScore, gale ? 3 : 2);
  }

  const weatherRiskLevel: RiskSeverity =
    riskScore >= 3 ? 'high' : riskScore === 2 ? 'moderate' : riskScore === 1 ? 'caution' : 'safe';

  const weatherSummary =
    warnings.length > 0
      ? warnings[0].headline
      : `Clear driving weather reported (${weather.condition}).`;

  return {
    warnings,
    weatherRiskLevel,
    weatherSummary,
  };
}

function severityScore(sev: RiskSeverity): number {
  if (sev === 'high') return 3;
  if (sev === 'moderate') return 2;
  if (sev === 'caution') return 1;
  return 0;
}

/**
 * Combines real-time weather conditions with nearby road risk zone status,
 * speed/geometry advisories, and active SOS state to determine an overall caution level.
 */
export function evaluateCombinedCaution(
  roadRisk: ProximityAssessment,
  speedAdvisory: SpeedAdvisory | null,
  weather: WeatherData | null,
  hasActiveEmergency: boolean
): CombinedCautionAssessment {
  const weatherEval = evaluateWeatherSafety(weather);

  if (hasActiveEmergency || roadRisk.status === 'emergency') {
    return {
      level: 'emergency',
      label: 'Emergency',
      title: 'Emergency Active',
      summary: roadRisk.summary,
      weatherRiskLevel: weatherEval.weatherRiskLevel,
      roadRiskLevel: 'high',
      warnings: weatherEval.warnings,
      hasWeatherData: Boolean(weather),
    };
  }

  const roadLevel: RiskSeverity = speedAdvisory
    ? speedAdvisory.roadRiskLevel
    : roadRisk.status === 'warning'
    ? roadRisk.nearestZone?.severity === 'high'
      ? 'high'
      : 'moderate'
    : 'safe';

  const rScore = severityScore(roadLevel);
  const wScore = severityScore(weatherEval.weatherRiskLevel);
  const isGeometryAhead = Boolean(speedAdvisory?.geometryAlert);
  const isOverspeed = Boolean(speedAdvisory?.isExceedingSpeed);

  // Combined escalation: hazardous weather paired with a risk zone or curve increases caution to High
  let level: CombinedCautionLevel = 'safe';
  if (
    rScore >= 3 ||
    wScore >= 3 ||
    isOverspeed ||
    (wScore >= 2 && (rScore >= 1 || isGeometryAhead)) ||
    (wScore >= 1 && rScore >= 2)
  ) {
    level = 'high';
  } else if (rScore >= 1 || wScore >= 1 || isGeometryAhead || roadRisk.status === 'warning') {
    level = 'caution';
  }

  const parts: string[] = [];
  if (roadRisk.status === 'warning' || rScore >= 1) {
    parts.push(roadRisk.summary);
  }
  if (weather && weatherEval.warnings.length > 0) {
    parts.push(weatherEval.warnings[0].headline);
  } else if (weather && level === 'safe') {
    parts.push(`Weather: ${weather.condition}.`);
  }

  if (parts.length === 0) {
    parts.push(
      weather
        ? `${roadRisk.summary} Current weather shows no active road hazards.`
        : `${roadRisk.summary} Weather data is currently unavailable.`
    );
  }

  const label =
    level === 'high'
      ? 'High Caution'
      : level === 'caution'
      ? 'Caution'
      : 'Safe';

  const title =
    level === 'high'
      ? wScore >= 2 && rScore >= 1
        ? 'High Caution — Weather & Road Risk'
        : wScore >= 3
        ? 'High Caution — Severe Weather'
        : 'High Caution Advisory'
      : level === 'caution'
      ? wScore >= 1 && rScore === 0
        ? 'Caution — Weather Advisory'
        : 'Caution Advisory'
      : 'Clear Road Status';

  return {
    level,
    label,
    title,
    summary: parts.join(' '),
    weatherRiskLevel: weatherEval.weatherRiskLevel,
    roadRiskLevel: roadLevel,
    warnings: weatherEval.warnings,
    hasWeatherData: Boolean(weather),
  };
}
