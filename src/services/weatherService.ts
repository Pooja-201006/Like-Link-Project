import type { WeatherData } from '../types/models';

export class WeatherApiError extends Error {
  code: string;
  constructor(message: string, code = 'weather_unavailable') {
    super(message);
    this.name = 'WeatherApiError';
    this.code = code;
  }
}

function isValidNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nullableNumber(value: unknown): number | null {
  return isValidNumber(value) ? value : null;
}

export async function fetchWeatherByCoords(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<WeatherData> {
  if (!isValidNumber(lat) || !isValidNumber(lng)) {
    throw new WeatherApiError('Valid GPS coordinates are required to retrieve weather.', 'invalid_coordinates');
  }

  const params = new URLSearchParams({
    lat: lat.toFixed(4),
    lng: lng.toFixed(4),
  });

  let response: Response;
  try {
    response = await fetch(`/api/weather?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new WeatherApiError(
      'Unable to reach the weather service. Real-time weather information is currently unavailable.',
      'network_error'
    );
  }

  let body: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = null;
  }

  if (!response.ok || !body) {
    const msg =
      body && typeof body.error === 'string' && body.error.length > 0
        ? body.error
        : 'Real-time weather information is currently unavailable from the weather API.';
    const code =
      body && typeof body.code === 'string' ? body.code : 'weather_unavailable';
    throw new WeatherApiError(msg, code);
  }

  const source = body.source === 'OpenWeatherMap' ? 'OpenWeatherMap' : 'Open-Meteo';

  return {
    lat: nullableNumber(body.lat) ?? lat,
    lng: nullableNumber(body.lng) ?? lng,
    source,
    condition: typeof body.condition === 'string' && body.condition.trim() ? body.condition : 'Unknown',
    weatherCode: nullableNumber(body.weatherCode),
    temperatureC: nullableNumber(body.temperatureC),
    rainfallMm: nullableNumber(body.rainfallMm),
    windSpeedKmh: nullableNumber(body.windSpeedKmh),
    visibilityMeters: nullableNumber(body.visibilityMeters),
    rainProbabilityPct: nullableNumber(body.rainProbabilityPct),
    isHeavyRain: Boolean(body.isHeavyRain),
    isRaining: Boolean(body.isRaining),
    isFog: Boolean(body.isFog),
    isThunderstorm: Boolean(body.isThunderstorm),
    isStrongWind: Boolean(body.isStrongWind),
    observedAt: typeof body.observedAt === 'string' ? body.observedAt : null,
    updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : new Date().toISOString(),
    cached: Boolean(body.cached),
  };
}
