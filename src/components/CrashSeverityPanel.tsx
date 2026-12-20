import React from 'react';
import {
  BrainCircuit,
  Mic,
  MicOff,
  RefreshCw,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import { useAudioMonitor } from '../hooks/useAudioMonitor';
import { useCrashDetection } from '../hooks/useCrashDetection';

export const CrashSeverityPanel: React.FC = () => {
  const audio = useAudioMonitor();
  const { mlStatus, latestSeverityAnalysis, refreshMlStatus } = useCrashDetection();

  const severityBadgeClass =
    latestSeverityAnalysis?.severity === 'Severe'
      ? 'text-[#DC2626]'
      : latestSeverityAnalysis?.severity === 'Moderate'
      ? 'text-[#EA580C]'
      : latestSeverityAnalysis?.severity === 'Minor'
      ? 'text-[#A16207]'
      : 'text-slate-600';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
      {/* Header & ML Connection Status */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl shrink-0 ${
              mlStatus.available ? 'bg-green-50 text-[#16A34A]' : 'bg-slate-100 text-[#0B192C]'
            }`}
          >
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">
              AI Crash Severity Estimation
            </h3>
            <p
              className={`text-xs font-semibold ${
                mlStatus.available ? 'text-[#16A34A]' : 'text-[#EA580C]'
              }`}
            >
              {mlStatus.available
                ? `Connected${mlStatus.modelVersion ? ` · Model ${mlStatus.modelVersion}` : ''}`
                : 'AI model not connected'}
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-xl">
              Combines accelerometer, gyroscope, and optional microphone audio features (including 13-band MFCCs) through the Python ML service to estimate Minor, Moderate, or Severe collision likelihood.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void refreshMlStatus()}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Check Model Status
        </button>
      </div>

      {/* Latest Analysis Readout */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 sm:grid-cols-4">
        <div>
          <div className="text-[11px] font-semibold text-slate-500">Estimated Severity</div>
          <div className={`mt-0.5 text-sm font-bold ${severityBadgeClass}`}>
            {latestSeverityAnalysis?.status === 'analyzing'
              ? 'Analyzing...'
              : latestSeverityAnalysis?.available && latestSeverityAnalysis.severity
              ? latestSeverityAnalysis.severity
              : 'AI model not connected'}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500">Model Confidence</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
            {latestSeverityAnalysis?.available && latestSeverityAnalysis.confidence !== null
              ? `${Math.round(latestSeverityAnalysis.confidence * 100)}%`
              : '—'}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500">Detected Signals</div>
          <div className="mt-0.5 text-xs font-semibold text-[#0B192C] truncate">
            {latestSeverityAnalysis && latestSeverityAnalysis.detectedSignals.length > 0
              ? latestSeverityAnalysis.detectedSignals.join(', ')
              : 'None yet'}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500">Analysis Timestamp</div>
          <div className="mt-0.5 font-mono text-xs font-semibold text-[#0B192C] tabular-nums">
            {latestSeverityAnalysis
              ? new Date(latestSeverityAnalysis.analyzedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : '—'}
          </div>
        </div>
      </div>

      {/* Optional Microphone Audio Feature Extraction */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Volume2 className="h-4 w-4 text-[#0B192C] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-bold text-[#0B192C]">
                Audio Impact & MFCC Feature Analysis (Optional)
              </div>
              <p className="text-xs text-slate-600">
                Extracts RMS, ZCR, spectral centroid, high-frequency ratio, and 13 MFCCs in device memory only. Raw audio is never recorded or uploaded.
              </p>
            </div>
          </div>

          {audio.monitoring ? (
            <button
              type="button"
              onClick={audio.disableMicrophone}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <MicOff className="h-4 w-4" />
              Disable Mic
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void audio.enableMicrophone()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132744] whitespace-nowrap shrink-0"
            >
              <Mic className="h-4 w-4" />
              Enable Microphone
            </button>
          )}
        </div>

        {audio.error && (
          <p className="text-xs text-[#EA580C] font-medium" role="status">
            {audio.error}
          </p>
        )}

        {audio.monitoring && audio.latestFeatures && (
          <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">RMS Energy</div>
                <div className="font-mono font-bold text-[#0B192C] tabular-nums">
                  {audio.latestFeatures.rms.toFixed(3)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Zero-Crossing Rate</div>
                <div className="font-mono font-bold text-[#0B192C] tabular-nums">
                  {audio.latestFeatures.zcr.toFixed(3)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Spectral Centroid</div>
                <div className="font-mono font-bold text-[#0B192C] tabular-nums">
                  {audio.latestFeatures.spectralCentroidHz} Hz
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">High-Freq Ratio</div>
                <div className="font-mono font-bold text-[#0B192C] tabular-nums">
                  {(audio.latestFeatures.highFreqRatio * 100).toFixed(0)}%
                </div>
              </div>
            </div>

            {/* Acoustic Cue Flags */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span
                className={
                  audio.latestFeatures.possibleImpactSound
                    ? 'font-bold text-[#EA580C]'
                    : 'text-slate-500'
                }
              >
                Possible impact sound:{' '}
                {audio.latestFeatures.possibleImpactSound ? 'Cue detected (unconfirmed)' : 'None'}
              </span>
              <span
                className={
                  audio.latestFeatures.possibleGlassBreak
                    ? 'font-bold text-[#EA580C]'
                    : 'text-slate-500'
                }
              >
                Possible glass break:{' '}
                {audio.latestFeatures.possibleGlassBreak ? 'Cue detected (unconfirmed)' : 'None'}
              </span>
            </div>

            {/* 13-Band MFCC Compact Readout */}
            <div>
              <div className="text-[10px] font-semibold text-slate-500 mb-1">
                MFCC Vector (13 bands · live browser extraction)
              </div>
              <div className="grid grid-cols-13 gap-1 items-end h-10">
                {audio.latestFeatures.mfcc.slice(0, 13).map((coef, idx) => {
                  const pct = Math.min(100, Math.max(8, Math.round(Math.abs(coef) * 6)));
                  return (
                    <div
                      key={idx}
                      title={`MFCC ${idx + 1}: ${coef}`}
                      className="rounded-xs bg-[#0B192C]/75"
                      style={{ height: `${pct}%` }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Honest Experimental Notice */}
      <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" />
        <p>
          <strong>Experimental system:</strong> This crash severity estimation module is not a medical diagnosis or confirmed injury assessment. Ordinary loud noises (horns, speech, music) are not treated as confirmed accidents, and no predictions or confidence scores are fabricated when the trained Python model service (<code className="font-mono">ML_SERVICE_URL</code>) is not connected.
        </p>
      </div>
    </section>
  );
};
