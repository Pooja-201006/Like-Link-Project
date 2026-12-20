/**
 * Client-side real-time audio feature extraction for optional collision cue analysis.
 * Processes raw microphone frames strictly in device memory — never records or uploads audio.
 *
 * Extracted features:
 * - RMS energy & peak amplitude
 * - Zero-Crossing Rate (ZCR)
 * - Spectral Centroid (Hz)
 * - High-Frequency Energy Ratio (2.5–8 kHz)
 * - Spectral Flatness (distinguishes broadband impacts from tonal horns/speech)
 * - 13-band MFCC (Mel-Frequency Cepstral Coefficients via Mel filterbank + Type-II DCT)
 */

export interface AudioFeatureSnapshot {
  rms: number;
  peakAmplitude: number;
  zcr: number;
  spectralCentroidHz: number;
  highFreqRatio: number;
  spectralFlatness: number;
  mfcc: number[];
  possibleImpactSound: boolean;
  possibleGlassBreak: boolean;
  capturedAtMs: number;
}

const NUM_MEL_FILTERS = 26;
const NUM_MFCC = 13;

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel: number): number {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

/**
 * Computes 13 MFCC coefficients from a linear FFT magnitude spectrum using a triangular
 * Mel filterbank followed by log compression and Type-II Discrete Cosine Transform.
 */
export function computeMfccFromSpectrum(
  magnitudes: Float32Array,
  sampleRate: number,
  fftSize: number
): number[] {
  const numBins = magnitudes.length;
  const fMin = 80;
  const fMax = Math.min(8000, sampleRate / 2);
  const melMin = hzToMel(fMin);
  const melMax = hzToMel(fMax);

  const binPoints: number[] = [];
  for (let i = 0; i < NUM_MEL_FILTERS + 2; i++) {
    const mel = melMin + ((melMax - melMin) * i) / (NUM_MEL_FILTERS + 1);
    const hz = melToHz(mel);
    const bin = Math.floor(((fftSize + 1) * hz) / sampleRate);
    binPoints.push(Math.max(0, Math.min(numBins - 1, bin)));
  }

  const logEnergies: number[] = new Array(NUM_MEL_FILTERS).fill(0);
  for (let m = 1; m <= NUM_MEL_FILTERS; m++) {
    const left = binPoints[m - 1];
    const center = binPoints[m];
    const right = binPoints[m + 1];
    let energy = 0;

    for (let k = left; k < center; k++) {
      const denom = Math.max(1, center - left);
      const weight = (k - left) / denom;
      energy += magnitudes[k] * magnitudes[k] * weight;
    }
    for (let k = center; k <= right; k++) {
      const denom = Math.max(1, right - center);
      const weight = (right - k) / denom;
      energy += magnitudes[k] * magnitudes[k] * weight;
    }
    logEnergies[m - 1] = Math.log(Math.max(1e-10, energy));
  }

  // Type-II DCT to produce cepstral coefficients
  const mfcc: number[] = [];
  for (let c = 0; c < NUM_MFCC; c++) {
    let sum = 0;
    for (let m = 0; m < NUM_MEL_FILTERS; m++) {
      sum += logEnergies[m] * Math.cos((Math.PI * c * (m + 0.5)) / NUM_MEL_FILTERS);
    }
    mfcc.push(Number(sum.toFixed(3)));
  }
  return mfcc;
}

export function extractAudioFeatures(
  timeDomain: Float32Array,
  freqDb: Float32Array,
  sampleRate: number,
  fftSize: number,
  prevRms: number
): AudioFeatureSnapshot {
  // 1. Time-domain RMS, Peak Amplitude, and Zero-Crossing Rate
  let sumSq = 0;
  let peak = 0;
  let zeroCrossings = 0;
  for (let i = 0; i < timeDomain.length; i++) {
    const s = timeDomain[i];
    sumSq += s * s;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    if (i > 0 && ((s >= 0 && timeDomain[i - 1] < 0) || (s < 0 && timeDomain[i - 1] >= 0))) {
      zeroCrossings += 1;
    }
  }
  const rms = Math.sqrt(sumSq / Math.max(1, timeDomain.length));
  const zcr = zeroCrossings / Math.max(1, timeDomain.length - 1);

  // 2. Linear magnitude spectrum from dB values
  const binHz = sampleRate / fftSize;
  const magnitudes = new Float32Array(freqDb.length);
  let totalMag = 0;
  let weightedFreqSum = 0;
  let totalPower = 0;
  let highFreqPower = 0;
  let logPowerSum = 0;
  let activeBins = 0;

  for (let i = 1; i < freqDb.length; i++) {
    const db = Number.isFinite(freqDb[i]) ? freqDb[i] : -120;
    const mag = Math.pow(10, db / 20);
    const power = mag * mag;
    const freq = i * binHz;
    magnitudes[i] = mag;

    totalMag += mag;
    weightedFreqSum += mag * freq;
    totalPower += power;
    if (freq >= 2500 && freq <= 8000) {
      highFreqPower += power;
    }
    if (power > 1e-12) {
      logPowerSum += Math.log(power);
      activeBins += 1;
    }
  }

  const spectralCentroidHz = totalMag > 1e-8 ? weightedFreqSum / totalMag : 0;
  const highFreqRatio = totalPower > 1e-10 ? highFreqPower / totalPower : 0;
  const spectralFlatness =
    activeBins > 0 && totalPower > 1e-12
      ? Math.min(1, Math.exp(logPowerSum / activeBins) / (totalPower / activeBins))
      : 0;

  const mfcc = computeMfccFromSpectrum(magnitudes, sampleRate, fftSize);

  // Conservative multi-feature cue detection (avoids ordinary loud speech/horns/music)
  const rmsDelta = rms - prevRms;
  const possibleImpactSound =
    peak >= 0.45 && rms >= 0.14 && rmsDelta >= 0.08 && spectralFlatness >= 0.25;
  const possibleGlassBreak =
    highFreqRatio >= 0.42 &&
    zcr >= 0.18 &&
    spectralCentroidHz >= 2400 &&
    rms >= 0.18;

  return {
    rms: Number(rms.toFixed(4)),
    peakAmplitude: Number(peak.toFixed(4)),
    zcr: Number(zcr.toFixed(4)),
    spectralCentroidHz: Math.round(spectralCentroidHz),
    highFreqRatio: Number(highFreqRatio.toFixed(3)),
    spectralFlatness: Number(spectralFlatness.toFixed(3)),
    mfcc,
    possibleImpactSound,
    possibleGlassBreak,
    capturedAtMs: Date.now(),
  };
}
