import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { extractAudioFeatures, type AudioFeatureSnapshot } from '../utils/audioFeatures';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface AudioMonitorContextValue {
  permissionState: MicPermissionState;
  monitoring: boolean;
  error: string | null;
  latestFeatures: AudioFeatureSnapshot | null;
  getRecentPeakFeatures: () => AudioFeatureSnapshot | null;
  enableMicrophone: () => Promise<boolean>;
  disableMicrophone: () => void;
}

const AudioMonitorContext = createContext<AudioMonitorContextValue | undefined>(undefined);

const FFT_SIZE = 1024;
const SAMPLE_INTERVAL_MS = 120;
const PEAK_WINDOW_MS = 4000;

export const AudioMonitorProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [permissionState, setPermissionState] = useState<MicPermissionState>(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return 'unsupported';
    }
    return 'prompt';
  });
  const [monitoring, setMonitoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestFeatures, setLatestFeatures] = useState<AudioFeatureSnapshot | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const prevRmsRef = useRef<number>(0);
  const peakHistoryRef = useRef<AudioFeatureSnapshot[]>([]);

  const stopAll = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMonitoring(false);
  }, []);

  const enableMicrophone = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      setError('This browser does not support microphone access for audio feature extraction.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) {
        for (const track of stream.getTracks()) track.stop();
        setPermissionState('unsupported');
        setError('Web Audio API is not supported in this browser.');
        return false;
      }

      stopAll();
      const ctx = new AudioContextCtor();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);

      const timeData = new Float32Array(analyser.fftSize);
      const freqData = new Float32Array(analyser.frequencyBinCount);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      prevRmsRef.current = 0;

      timerRef.current = window.setInterval(() => {
        analyser.getFloatTimeDomainData(timeData);
        analyser.getFloatFrequencyData(freqData);
        const snapshot = extractAudioFeatures(
          timeData,
          freqData,
          ctx.sampleRate,
          analyser.fftSize,
          prevRmsRef.current
        );
        prevRmsRef.current = snapshot.rms;
        setLatestFeatures(snapshot);

        const now = Date.now();
        peakHistoryRef.current.push(snapshot);
        peakHistoryRef.current = peakHistoryRef.current.filter(
          (item) => now - item.capturedAtMs <= PEAK_WINDOW_MS
        );
      }, SAMPLE_INTERVAL_MS);

      setPermissionState('granted');
      setMonitoring(true);
      return true;
    } catch {
      setPermissionState('denied');
      setError('Microphone permission was denied or unavailable. Motion-only monitoring remains active.');
      return false;
    }
  }, [stopAll]);

  const disableMicrophone = useCallback(() => {
    stopAll();
    setLatestFeatures(null);
    peakHistoryRef.current = [];
  }, [stopAll]);

  const getRecentPeakFeatures = useCallback((): AudioFeatureSnapshot | null => {
    const hist = peakHistoryRef.current;
    if (hist.length === 0) return null;
    // Prefer a frame with a glass-break or impact cue, else return the highest RMS frame
    const withCue = [...hist]
      .reverse()
      .find((s) => s.possibleGlassBreak || s.possibleImpactSound);
    if (withCue) return withCue;
    return hist.reduce((best, cur) => (cur.rms > best.rms ? cur : best), hist[0]);
  }, []);

  useEffect(() => {
    return () => {
      stopAll();
    };
  }, [stopAll]);

  return (
    <AudioMonitorContext.Provider
      value={{
        permissionState,
        monitoring,
        error,
        latestFeatures,
        getRecentPeakFeatures,
        enableMicrophone,
        disableMicrophone,
      }}
    >
      {children}
    </AudioMonitorContext.Provider>
  );
};

export function useAudioMonitor(): AudioMonitorContextValue {
  const ctx = useContext(AudioMonitorContext);
  if (!ctx) {
    throw new Error('useAudioMonitor must be used inside AudioMonitorProvider');
  }
  return ctx;
}
