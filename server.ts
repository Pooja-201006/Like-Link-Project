import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const OPENWEATHER_ENDPOINT = 'https://api.openweathermap.org/data/2.5/weather';
const UPSTREAM_TIMEOUT_MS = 7000;
const CACHE_TTL_MS = 3 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;

interface NormalizedWeather {
  lat: number;
  lng: number;
  source: 'Open-Meteo' | 'OpenWeatherMap';
  condition: string;
  weatherCode: number | null;
  temperatureC: number | null;
  rainfallMm: number | null;
  windSpeedKmh: number | null;
  visibilityMeters: number | null;
  rainProbabilityPct: number | null;
  isHeavyRain: boolean;
  isRaining: boolean;
  isFog: boolean;
  isThunderstorm: boolean;
  isStrongWind: boolean;
  observedAt: string | null;
  updatedAt: string;
}

interface CacheEntry {
  expiresAt: number;
  data: NormalizedWeather;
}

const weatherCache = new Map<string, CacheEntry>();
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    if (rateLimitBuckets.size > 1000) {
      for (const [k, v] of rateLimitBuckets.entries()) {
        if (now >= v.resetAt) rateLimitBuckets.delete(k);
      }
    }
    rateLimitBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }
  bucket.count += 1;
  return false;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function describeWmoCode(code: number | null): {
  label: string;
  isFog: boolean;
  isRaining: boolean;
  isHeavyRain: boolean;
  isThunderstorm: boolean;
} {
  if (code === null) {
    return { label: 'Unknown condition', isFog: false, isRaining: false, isHeavyRain: false, isThunderstorm: false };
  }
  const map: Record<number, { label: string; isFog?: boolean; isRaining?: boolean; isHeavyRain?: boolean; isThunderstorm?: boolean }> = {
    0: { label: 'Clear sky' },
    1: { label: 'Mainly clear' },
    2: { label: 'Partly cloudy' },
    3: { label: 'Overcast' },
    45: { label: 'Fog', isFog: true },
    48: { label: 'Depositing rime fog', isFog: true },
    51: { label: 'Light drizzle', isRaining: true },
    53: { label: 'Moderate drizzle', isRaining: true },
    55: { label: 'Dense drizzle', isRaining: true },
    56: { label: 'Light freezing drizzle', isRaining: true },
    57: { label: 'Dense freezing drizzle', isRaining: true },
    61: { label: 'Slight rain', isRaining: true },
    63: { label: 'Moderate rain', isRaining: true },
    65: { label: 'Heavy rain', isRaining: true, isHeavyRain: true },
    66: { label: 'Light freezing rain', isRaining: true },
    67: { label: 'Heavy freezing rain', isRaining: true, isHeavyRain: true },
    71: { label: 'Slight snow fall' },
    73: { label: 'Moderate snow fall' },
    75: { label: 'Heavy snow fall' },
    77: { label: 'Snow grains' },
    80: { label: 'Slight rain showers', isRaining: true },
    81: { label: 'Moderate rain showers', isRaining: true },
    82: { label: 'Violent rain showers', isRaining: true, isHeavyRain: true },
    85: { label: 'Slight snow showers' },
    86: { label: 'Heavy snow showers' },
    95: { label: 'Thunderstorm', isRaining: true, isHeavyRain: true, isThunderstorm: true },
    96: { label: 'Thunderstorm with slight hail', isRaining: true, isHeavyRain: true, isThunderstorm: true },
    99: { label: 'Thunderstorm with heavy hail', isRaining: true, isHeavyRain: true, isThunderstorm: true },
  };
  const found = map[code];
  if (!found) {
    return { label: `Weather code ${code}`, isFog: false, isRaining: false, isHeavyRain: false, isThunderstorm: false };
  }
  return {
    label: found.label,
    isFog: Boolean(found.isFog),
    isRaining: Boolean(found.isRaining),
    isHeavyRain: Boolean(found.isHeavyRain),
    isThunderstorm: Boolean(found.isThunderstorm),
  };
}

function findMatchingHourlyIndex(times: unknown, targetTime: string | null): number {
  if (!Array.isArray(times) || times.length === 0) return -1;
  if (targetTime) {
    const exact = times.findIndex((t) => t === targetTime);
    if (exact !== -1) return exact;
    const hourPrefix = targetTime.slice(0, 13);
    const sameHour = times.findIndex((t) => typeof t === 'string' && t.startsWith(hourPrefix));
    if (sameHour !== -1) return sameHour;
  }
  return 0;
}

async function fetchJsonWithTimeout(url: URL): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Upstream weather provider returned HTTP ${response.status}`);
    }
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Upstream weather provider returned invalid payload');
    }
    return data as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromOpenMeteo(lat: number, lng: number): Promise<NormalizedWeather> {
  const url = new URL(OPEN_METEO_ENDPOINT);
  url.searchParams.set('latitude', lat.toFixed(4));
  url.searchParams.set('longitude', lng.toFixed(4));
  url.searchParams.set(
    'current',
    'temperature_2m,precipitation,rain,showers,weather_code,wind_speed_10m'
  );
  url.searchParams.set('hourly', 'precipitation_probability,visibility');
  url.searchParams.set('wind_speed_unit', 'kmh');
  url.searchParams.set('timezone', 'GMT');
  url.searchParams.set('forecast_days', '1');

  const raw = await fetchJsonWithTimeout(url);
  const current = (raw.current && typeof raw.current === 'object'
    ? raw.current
    : null) as Record<string, unknown> | null;

  if (!current) {
    throw new Error('Missing current observation from Open-Meteo');
  }

  const hourly = (raw.hourly && typeof raw.hourly === 'object'
    ? raw.hourly
    : null) as Record<string, unknown> | null;
  const observedAt = typeof current.time === 'string' ? `${current.time}Z` : null;
  const hourIndex = hourly
    ? findMatchingHourlyIndex(hourly.time, typeof current.time === 'string' ? current.time : null)
    : -1;

  const weatherCode = finiteOrNull(current.weather_code);
  const wmo = describeWmoCode(weatherCode);

  const rainPart = finiteOrNull(current.rain);
  const showersPart = finiteOrNull(current.showers);
  const precipPart = finiteOrNull(current.precipitation);
  const rainfallMm =
    precipPart !== null
      ? precipPart
      : rainPart !== null || showersPart !== null
      ? (rainPart ?? 0) + (showersPart ?? 0)
      : null;

  const windSpeedKmh = finiteOrNull(current.wind_speed_10m);
  const temperatureC = finiteOrNull(current.temperature_2m);

  let visibilityMeters: number | null = null;
  let rainProbabilityPct: number | null = null;
  if (hourly && hourIndex >= 0) {
    if (Array.isArray(hourly.visibility)) {
      visibilityMeters = finiteOrNull(hourly.visibility[hourIndex]);
    }
    if (Array.isArray(hourly.precipitation_probability)) {
      rainProbabilityPct = finiteOrNull(hourly.precipitation_probability[hourIndex]);
    }
  }

  const isHeavyRain = wmo.isHeavyRain || (rainfallMm !== null && rainfallMm >= 7.5);
  const isRaining = wmo.isRaining || isHeavyRain || (rainfallMm !== null && rainfallMm >= 0.2);
  const isFog = wmo.isFog || (visibilityMeters !== null && visibilityMeters < 1000);
  const isStrongWind = windSpeedKmh !== null && windSpeedKmh >= 40;

  return {
    lat,
    lng,
    source: 'Open-Meteo',
    condition: wmo.label,
    weatherCode,
    temperatureC,
    rainfallMm,
    windSpeedKmh,
    visibilityMeters,
    rainProbabilityPct,
    isHeavyRain,
    isRaining,
    isFog,
    isThunderstorm: wmo.isThunderstorm,
    isStrongWind,
    observedAt,
    updatedAt: new Date().toISOString(),
  };
}

async function fetchFromOpenWeatherMap(
  lat: number,
  lng: number,
  apiKey: string
): Promise<NormalizedWeather> {
  const url = new URL(OPENWEATHER_ENDPOINT);
  url.searchParams.set('lat', lat.toFixed(4));
  url.searchParams.set('lon', lng.toFixed(4));
  url.searchParams.set('units', 'metric');
  url.searchParams.set('appid', apiKey);

  const raw = await fetchJsonWithTimeout(url);
  const main = (raw.main && typeof raw.main === 'object'
    ? raw.main
    : null) as Record<string, unknown> | null;
  const wind = (raw.wind && typeof raw.wind === 'object'
    ? raw.wind
    : null) as Record<string, unknown> | null;
  const rain = (raw.rain && typeof raw.rain === 'object'
    ? raw.rain
    : null) as Record<string, unknown> | null;
  const weatherArr = Array.isArray(raw.weather) ? raw.weather : [];
  const primary =
    weatherArr.length > 0 && typeof weatherArr[0] === 'object' && weatherArr[0] !== null
      ? (weatherArr[0] as Record<string, unknown>)
      : null;

  const weatherCode = primary ? finiteOrNull(primary.id) : null;
  const rawDesc = primary && typeof primary.description === 'string' ? primary.description : 'Unknown condition';
  const condition = rawDesc.charAt(0).toUpperCase() + rawDesc.slice(1);

  const temperatureC = main ? finiteOrNull(main.temp) : null;
  const windMs = wind ? finiteOrNull(wind.speed) : null;
  const windSpeedKmh = windMs !== null ? Math.round(windMs * 3.6 * 10) / 10 : null;
  const visibilityMeters = finiteOrNull(raw.visibility);
  const rainfallMm = rain
    ? finiteOrNull(rain['1h']) ?? (finiteOrNull(rain['3h']) !== null ? Number((Number(rain['3h']) / 3).toFixed(2)) : null)
    : 0;

  const isThunderstorm = weatherCode !== null && weatherCode >= 200 && weatherCode < 300;
  const isHeavyRain =
    isThunderstorm ||
    (weatherCode !== null && [502, 503, 504, 522, 531].includes(weatherCode)) ||
    (rainfallMm !== null && rainfallMm >= 7.5);
  const isRaining =
    isHeavyRain ||
    (weatherCode !== null && weatherCode >= 300 && weatherCode < 600) ||
    (rainfallMm !== null && rainfallMm >= 0.2);
  const isFog =
    (weatherCode !== null && [701, 711, 721, 741].includes(weatherCode)) ||
    (visibilityMeters !== null && visibilityMeters < 1000);
  const isStrongWind = windSpeedKmh !== null && windSpeedKmh >= 40;

  const dtSec = finiteOrNull(raw.dt);

  return {
    lat,
    lng,
    source: 'OpenWeatherMap',
    condition,
    weatherCode,
    temperatureC,
    rainfallMm,
    windSpeedKmh,
    visibilityMeters,
    rainProbabilityPct: null,
    isHeavyRain,
    isRaining,
    isFog,
    isThunderstorm,
    isStrongWind,
    observedAt: dtSec !== null ? new Date(dtSec * 1000).toISOString() : null,
    updatedAt: new Date().toISOString(),
  };
}

function setCachedWeather(key: string, data: NormalizedWeather): void {
  const now = Date.now();
  if (weatherCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of weatherCache.entries()) {
      if (now >= v.expiresAt) weatherCache.delete(k);
    }
    if (weatherCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = weatherCache.keys().next().value;
      if (oldestKey) weatherCache.delete(oldestKey);
    }
  }
  weatherCache.set(key, { expiresAt: now + CACHE_TTL_MS, data });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/weather', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({
        error: 'Too many weather requests. Please wait a moment and try again.',
        code: 'rate_limited',
      });
      return;
    }

    const latRaw = typeof req.query.lat === 'string' ? req.query.lat.trim() : '';
    const lngRaw = typeof req.query.lng === 'string' ? req.query.lng.trim() : '';
    if (!latRaw || !lngRaw) {
      res.status(400).json({
        error: 'Latitude and longitude query parameters are required.',
        code: 'invalid_coordinates',
      });
      return;
    }

    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({
        error: 'Coordinates must be valid finite numbers (lat -90..90, lng -180..180).',
        code: 'invalid_coordinates',
      });
      return;
    }

    const configuredProvider = (process.env.WEATHER_PROVIDER || '').trim().toLowerCase();
    const apiKey = (process.env.WEATHER_API_KEY || '').trim();
    const useOpenWeather =
      configuredProvider === 'openweathermap' || (configuredProvider === '' && apiKey.length > 0);

    if (configuredProvider === 'openweathermap' && apiKey.length === 0) {
      res.status(503).json({
        error: 'Weather API key is not configured on the server.',
        code: 'weather_api_unconfigured',
      });
      return;
    }

    const cacheKey = `${useOpenWeather ? 'owm' : 'om'}:${lat.toFixed(2)}:${lng.toFixed(2)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.status(200).json({ ...cached.data, cached: true });
      return;
    }

    try {
      const data = useOpenWeather
        ? await fetchFromOpenWeatherMap(lat, lng, apiKey)
        : await fetchFromOpenMeteo(lat, lng);
      setCachedWeather(cacheKey, data);
      res.status(200).json({ ...data, cached: false });
    } catch {
      res.status(503).json({
        error: 'Real-time weather information is currently unavailable from the weather API.',
        code: 'weather_unavailable',
      });
    }
  });

  // Helper to resolve operator-configured Python ML service URL securely (never from client input)
  function getConfiguredMlBaseUrl(): URL | null {
    const raw = (process.env.ML_SERVICE_URL || '').trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function clampFinite(val: unknown, min: number, max: number): number | null {
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    if (val < min || val > max) return null;
    return val;
  }

  app.get('/api/crash-severity/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isRateLimited(getClientIp(req))) {
      res.status(429).json({ available: false, status: 'rate_limited', message: 'Too many requests.' });
      return;
    }

    const baseUrl = getConfiguredMlBaseUrl();
    if (!baseUrl) {
      res.status(200).json({
        available: false,
        status: 'model_not_connected',
        modelVersion: null,
        message: 'AI model not connected',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const healthUrl = new URL('/health', baseUrl);
      const mlRes = await fetch(healthUrl, { signal: controller.signal });
      if (!mlRes.ok) {
        res.status(200).json({
          available: false,
          status: 'model_not_connected',
          modelVersion: null,
          message: 'AI model not connected',
        });
        return;
      }
      const data = (await mlRes.json()) as Record<string, unknown>;
      const ready = Boolean(data.model_loaded);
      res.status(200).json({
        available: ready,
        status: ready ? 'ready' : 'model_not_connected',
        modelVersion: typeof data.model_version === 'string' ? data.model_version : null,
        message: ready ? 'Trained Python ML model connected.' : 'AI model not connected',
      });
    } catch {
      res.status(200).json({
        available: false,
        status: 'model_not_connected',
        modelVersion: null,
        message: 'AI model not connected',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/crash-severity', express.json({ limit: '16kb' }), async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    if (isRateLimited(getClientIp(req))) {
      res.status(429).json({
        available: false,
        status: 'rate_limited',
        message: 'Too many analysis requests. Please wait a moment.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : null;
    if (!body) {
      res.status(400).json({
        available: false,
        status: 'invalid_payload',
        message: 'Valid JSON feature payload is required.',
      });
      return;
    }

    const peakAccelMs2 = clampFinite(body.peakAccelMs2, 0, 500);
    const avgAccelMs2 = clampFinite(body.avgAccelMs2 ?? 0, 0, 500);
    const jerkMs3 = clampFinite(body.jerkMs3 ?? 0, 0, 5000);
    const peakGyroDegPerSec = clampFinite(body.peakGyroDegPerSec ?? 0, 0, 2000);
    const angularEnergy = clampFinite(body.angularEnergy ?? 0, 0, 5000);
    const durationMs = clampFinite(body.durationMs ?? 1000, 0, 60000);

    if (
      peakAccelMs2 === null ||
      avgAccelMs2 === null ||
      jerkMs3 === null ||
      peakGyroDegPerSec === null ||
      angularEnergy === null ||
      durationMs === null
    ) {
      res.status(400).json({
        available: false,
        status: 'invalid_payload',
        message: 'Motion sensor feature values are missing or out of bounds.',
      });
      return;
    }

    const signalsTriggered = Array.isArray(body.signalsTriggered)
      ? body.signalsTriggered
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 60))
          .slice(0, 16)
      : [];

    let audioPayload: Record<string, unknown> | null = null;
    if (body.audio && typeof body.audio === 'object' && !Array.isArray(body.audio)) {
      const a = body.audio as Record<string, unknown>;
      const rms = clampFinite(a.rms, 0, 2);
      const peakAmplitude = clampFinite(a.peakAmplitude, 0, 2);
      const zcr = clampFinite(a.zcr, 0, 1);
      const spectralCentroidHz = clampFinite(a.spectralCentroidHz, 0, 24000);
      const highFreqRatio = clampFinite(a.highFreqRatio, 0, 1);
      const spectralFlatness = clampFinite(a.spectralFlatness, 0, 1);
      const mfcc = Array.isArray(a.mfcc)
        ? a.mfcc
            .slice(0, 13)
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1000)
        : [];
      if (
        rms !== null &&
        peakAmplitude !== null &&
        zcr !== null &&
        spectralCentroidHz !== null &&
        highFreqRatio !== null &&
        spectralFlatness !== null
      ) {
        audioPayload = {
          rms,
          peakAmplitude,
          zcr,
          spectralCentroidHz,
          highFreqRatio,
          spectralFlatness,
          mfcc,
        };
      }
    }

    const baseUrl = getConfiguredMlBaseUrl();
    if (!baseUrl) {
      res.status(503).json({
        available: false,
        status: 'model_not_connected',
        severity: null,
        confidence: null,
        detectedSignals: signalsTriggered,
        analyzedAt: new Date().toISOString(),
        modelVersion: null,
        message: 'AI model not connected',
      });
      return;
    }

    const apiKey = (process.env.ML_SERVICE_API_KEY || '').trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const predictUrl = new URL('/predict', baseUrl);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (apiKey) headers['X-API-Key'] = apiKey;

      const mlRes = await fetch(predictUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          peakAccelMs2,
          avgAccelMs2,
          jerkMs3,
          peakGyroDegPerSec,
          angularEnergy,
          durationMs,
          signalsTriggered,
          audio: audioPayload,
        }),
        signal: controller.signal,
      });

      if (!mlRes.ok) {
        res.status(503).json({
          available: false,
          status: 'model_not_connected',
          severity: null,
          confidence: null,
          detectedSignals: signalsTriggered,
          analyzedAt: new Date().toISOString(),
          modelVersion: null,
          message: 'AI model not connected',
        });
        return;
      }

      const raw = (await mlRes.json()) as Record<string, unknown>;
      const severity = raw.severity;
      const confidence = clampFinite(raw.confidence, 0, 1);
      if (
        (severity !== 'Minor' && severity !== 'Moderate' && severity !== 'Severe') ||
        confidence === null
      ) {
        res.status(503).json({
          available: false,
          status: 'model_not_connected',
          severity: null,
          confidence: null,
          detectedSignals: signalsTriggered,
          analyzedAt: new Date().toISOString(),
          modelVersion: null,
          message: 'AI model not connected',
        });
        return;
      }

      res.status(200).json({
        available: true,
        status: 'available',
        severity,
        confidence,
        detectedSignals: Array.isArray(raw.detected_signals)
          ? raw.detected_signals.filter((s): s is string => typeof s === 'string').slice(0, 20)
          : signalsTriggered,
        analyzedAt: typeof raw.analyzed_at === 'string' ? raw.analyzed_at : new Date().toISOString(),
        modelVersion: typeof raw.model_version === 'string' ? raw.model_version : null,
        message: 'Experimental crash severity estimation only — not a medical diagnosis.',
      });
    } catch {
      res.status(503).json({
        available: false,
        status: 'model_not_connected',
        severity: null,
        confidence: null,
        detectedSignals: signalsTriggered,
        analyzedAt: new Date().toISOString(),
        modelVersion: null,
        message: 'AI model not connected',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // RescueMesh server-side FCM notification status & dispatch endpoint
  app.get('/api/rescuemesh/fcm-status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isRateLimited(getClientIp(req))) {
      res.status(429).json({ configured: false, status: 'rate_limited', message: 'Too many requests.' });
      return;
    }
    const projectId = (process.env.FCM_PROJECT_ID || '').trim();
    const accessToken = (process.env.FCM_ACCESS_TOKEN || '').trim();
    const configured = projectId.length > 0 && accessToken.length > 0;
    res.status(200).json({
      configured,
      status: configured ? 'configured' : 'not_configured',
      message: configured
        ? 'Server-side FCM HTTP v1 credentials are configured.'
        : 'Server-side FCM push credentials are not configured. Real-time Firestore dispatch alerts remain active.',
    });
  });

  app.post('/api/rescuemesh/notify', express.json({ limit: '16kb' }), async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isRateLimited(getClientIp(req))) {
      res.status(429).json({
        sent: false,
        fcmStatus: 'failed',
        message: 'Too many notification requests. Please wait a moment.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : null;
    if (!body) {
      res.status(400).json({
        sent: false,
        fcmStatus: 'failed',
        message: 'Valid JSON payload is required.',
      });
      return;
    }

    const incidentId = typeof body.incidentId === 'string' ? body.incidentId.trim().slice(0, 128) : '';
    const lat = clampFinite(body.lat, -90, 90);
    const lng = clampFinite(body.lng, -180, 180);
    const radiusKm = clampFinite(body.radiusKm, 1, 50);
    const isTestEvent = Boolean(body.isTestEvent);
    const volunteerTokens = Array.isArray(body.tokens)
      ? body.tokens
          .filter((t): t is string => typeof t === 'string' && t.trim().length >= 20 && t.trim().length <= 512)
          .slice(0, 25)
      : [];

    if (!incidentId || !/^[a-zA-Z0-9_-]+$/.test(incidentId) || lat === null || lng === null || radiusKm === null) {
      res.status(400).json({
        sent: false,
        fcmStatus: 'failed',
        message: 'Valid incidentId, lat, lng, and radiusKm (1–50) are required.',
      });
      return;
    }

    const projectId = (process.env.FCM_PROJECT_ID || '').trim();
    const accessToken = (process.env.FCM_ACCESS_TOKEN || '').trim();

    if (!projectId || !accessToken) {
      res.status(200).json({
        sent: false,
        fcmStatus: 'not_configured',
        deliveredCount: 0,
        message:
          'FCM server credentials are not configured. Dispatch requests are still delivered in real time inside the RescueMesh Volunteer Dashboard.',
      });
      return;
    }

    if (volunteerTokens.length === 0) {
      res.status(200).json({
        sent: false,
        fcmStatus: 'no_tokens',
        deliveredCount: 0,
        message: 'No registered volunteer FCM push tokens were provided.',
      });
      return;
    }

    // Never include victim medical info, name, phone, or email in FCM payloads
    const title = isTestEvent
      ? 'LIFE LINK RescueMesh — TEST Alert'
      : 'LIFE LINK RescueMesh — Emergency Nearby';
    const messageBody = `Verified first-aid request within ${radiusKm} km near ${lat.toFixed(4)}, ${lng.toFixed(4)}. Open LIFE LINK to accept or decline.`;

    let deliveredCount = 0;
    for (const token of volunteerTokens) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const fcmRes = await fetch(
          `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token,
                notification: { title, body: messageBody },
                data: {
                  type: 'rescuemesh_dispatch',
                  incidentId,
                  lat: String(lat),
                  lng: String(lng),
                  isTestEvent: String(isTestEvent),
                },
              },
            }),
            signal: controller.signal,
          }
        );
        if (fcmRes.ok) deliveredCount += 1;
      } catch {
        // Count undelivered token silently; continue notifying remaining tokens
      } finally {
        clearTimeout(timer);
      }
    }

    res.status(200).json({
      sent: deliveredCount > 0,
      fcmStatus: deliveredCount > 0 ? 'sent' : 'failed',
      deliveredCount,
      message:
        deliveredCount > 0
          ? `FCM push notification sent to ${deliveredCount} volunteer device(s).`
          : 'FCM push delivery failed; real-time Firestore dispatch requests remain active.',
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(500).send('Production build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LIFE LINK server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
