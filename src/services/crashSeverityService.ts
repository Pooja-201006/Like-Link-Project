import type { AudioFeatureSnapshot } from '../utils/audioFeatures';

export type SeverityClass = 'Minor' | 'Moderate' | 'Severe';

export interface SeverityAnalysisResult {
  available: boolean;
  status: 'idle' | 'analyzing' | 'available' | 'model_not_connected';
  severity: SeverityClass | null;
  confidence: number | null;
  detectedSignals: string[];
  analyzedAt: string;
  modelVersion: string | null;
  message: string;
}

export interface MlServiceStatus {
  available: boolean;
  status: 'model_not_connected' | 'ready' | 'rate_limited';
  modelVersion: string | null;
  message: string;
}

export interface SeverityRequestPayload {
  peakAccelMs2: number;
  avgAccelMs2: number;
  jerkMs3: number;
  peakGyroDegPerSec: number;
  angularEnergy: number;
  durationMs: number;
  signalsTriggered: string[];
  audio: AudioFeatureSnapshot | null;
}

export async function fetchMlServiceStatus(): Promise<MlServiceStatus> {
  try {
    const res = await fetch('/api/crash-severity/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = (await res.json()) as Partial<MlServiceStatus>;
    return {
      available: Boolean(data.available),
      status: data.available ? 'ready' : 'model_not_connected',
      modelVersion: typeof data.modelVersion === 'string' ? data.modelVersion : null,
      message:
        typeof data.message === 'string' && data.message.length > 0
          ? data.message
          : 'AI model not connected',
    };
  } catch {
    return {
      available: false,
      status: 'model_not_connected',
      modelVersion: null,
      message: 'AI model not connected',
    };
  }
}

export async function requestCrashSeverityEstimate(
  payload: SeverityRequestPayload
): Promise<SeverityAnalysisResult> {
  try {
    const res = await fetch('/api/crash-severity', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        peakAccelMs2: payload.peakAccelMs2,
        avgAccelMs2: payload.avgAccelMs2,
        jerkMs3: payload.jerkMs3,
        peakGyroDegPerSec: payload.peakGyroDegPerSec,
        angularEnergy: payload.angularEnergy,
        durationMs: payload.durationMs,
        signalsTriggered: payload.signalsTriggered,
        audio: payload.audio
          ? {
              rms: payload.audio.rms,
              peakAmplitude: payload.audio.peakAmplitude,
              zcr: payload.audio.zcr,
              spectralCentroidHz: payload.audio.spectralCentroidHz,
              highFreqRatio: payload.audio.highFreqRatio,
              spectralFlatness: payload.audio.spectralFlatness,
              mfcc: payload.audio.mfcc,
            }
          : null,
      }),
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (
      res.ok &&
      data.available === true &&
      (data.severity === 'Minor' || data.severity === 'Moderate' || data.severity === 'Severe') &&
      typeof data.confidence === 'number' &&
      Number.isFinite(data.confidence)
    ) {
      return {
        available: true,
        status: 'available',
        severity: data.severity,
        confidence: data.confidence,
        detectedSignals: Array.isArray(data.detectedSignals)
          ? data.detectedSignals.filter((s): s is string => typeof s === 'string')
          : payload.signalsTriggered,
        analyzedAt:
          typeof data.analyzedAt === 'string' ? data.analyzedAt : new Date().toISOString(),
        modelVersion: typeof data.modelVersion === 'string' ? data.modelVersion : null,
        message:
          typeof data.message === 'string'
            ? data.message
            : 'Experimental crash severity estimation only — not a medical diagnosis.',
      };
    }

    return {
      available: false,
      status: 'model_not_connected',
      severity: null,
      confidence: null,
      detectedSignals: payload.signalsTriggered,
      analyzedAt: new Date().toISOString(),
      modelVersion: null,
      message: 'AI model not connected',
    };
  } catch {
    return {
      available: false,
      status: 'model_not_connected',
      severity: null,
      confidence: null,
      detectedSignals: payload.signalsTriggered,
      analyzedAt: new Date().toISOString(),
      modelVersion: null,
      message: 'AI model not connected',
    };
  }
}
