import React from 'react';
import {
  Activity,
  AlertTriangle,
  ShieldAlert,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCrashDetection } from '../hooks/useCrashDetection';

interface CrashDetectionPanelProps {
  compact?: boolean;
}

export const CrashDetectionPanel: React.FC<CrashDetectionPanelProps> = ({ compact = false }) => {
  const {
    config,
    updateConfig,
    permissionState,
    monitoringActive,
    sensorError,
    telemetry,
    requestPermissionAndEnable,
    disableMonitoring,
    triggerTestCrash,
  } = useCrashDetection();

  const statusLabel =
    permissionState === 'unsupported'
      ? { text: 'Sensors unsupported', cls: 'text-slate-600' }
      : permissionState === 'denied'
      ? { text: 'Permission denied', cls: 'text-[#DC2626]' }
      : monitoringActive
      ? { text: 'Monitoring (foreground)', cls: 'text-[#16A34A]' }
      : { text: 'Off', cls: 'text-slate-600' };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
      {/* Header & Enable/Disable */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl shrink-0 ${
              monitoringActive ? 'bg-green-50 text-[#16A34A]' : 'bg-slate-100 text-[#0B192C]'
            }`}
          >
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">Smart Crash Detection</h3>
            <p className={`text-xs font-semibold ${statusLabel.cls}`}>{statusLabel.text}</p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-xl">
              Monitors device accelerometer and gyroscope signals together to reduce false alarms from ordinary phone handling.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {monitoringActive ? (
            <button
              type="button"
              onClick={disableMonitoring}
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 whitespace-nowrap"
            >
              Disable Monitoring
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void requestPermissionAndEnable()}
              className="min-h-[42px] rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132744] whitespace-nowrap"
            >
              Enable Motion Sensors
            </button>
          )}
        </div>
      </div>

      {/* Sensor Error / Unsupported Notice */}
      {sensorError && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs text-orange-950"
          role="status"
        >
          <AlertTriangle className="h-4 w-4 text-[#EA580C] shrink-0 mt-0.5" />
          <span>{sensorError}</span>
        </div>
      )}

      {/* Live Sensor Readout */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 sm:grid-cols-4">
        <div>
          <div className="text-[11px] font-semibold text-slate-500">Accelerometer</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
            {telemetry.accelMs2 !== null ? `${telemetry.accelMs2.toFixed(1)} m/s²` : '—'}
          </div>
          <div className="text-[10px] text-slate-500">
            {telemetry.hasAccelerometer ? 'Active' : monitoringActive ? 'Waiting...' : 'Off'}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500">Gyroscope</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
            {telemetry.gyroDegPerSec !== null ? `${telemetry.gyroDegPerSec} °/s` : '—'}
          </div>
          <div className="text-[10px] text-slate-500">
            {telemetry.hasGyroscope ? 'Active' : monitoringActive ? 'Not reported' : 'Off'}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500">Impact Threshold</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
            {config.accelThresholdMs2} m/s² ({(config.accelThresholdMs2 / 9.81).toFixed(1)} g)
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500">Countdown</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
            {config.countdownSeconds} s
          </div>
        </div>
      </div>

      {/* Configurable Thresholds */}
      {!compact && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 pt-1">
          <div>
            <label htmlFor="cd-accel" className="block text-xs font-semibold text-slate-700 mb-1">
              Acceleration Threshold: {config.accelThresholdMs2} m/s²
            </label>
            <input
              id="cd-accel"
              type="range"
              min={15}
              max={60}
              step={1}
              value={config.accelThresholdMs2}
              onChange={(e) => updateConfig({ accelThresholdMs2: Number(e.target.value) })}
              className="w-full accent-[#0B192C]"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Sensitive (1.5g)</span>
              <span>Firm (6.1g)</span>
            </div>
          </div>

          <div>
            <label htmlFor="cd-gyro" className="block text-xs font-semibold text-slate-700 mb-1">
              Rotation Threshold: {config.gyroThresholdDegPerSec} °/s
            </label>
            <input
              id="cd-gyro"
              type="range"
              min={80}
              max={500}
              step={10}
              value={config.gyroThresholdDegPerSec}
              onChange={(e) => updateConfig({ gyroThresholdDegPerSec: Number(e.target.value) })}
              className="w-full accent-[#0B192C]"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>80 °/s</span>
              <span>500 °/s</span>
            </div>
          </div>

          <div>
            <label htmlFor="cd-countdown" className="block text-xs font-semibold text-slate-700 mb-1">
              Emergency Countdown: {config.countdownSeconds}s
            </label>
            <input
              id="cd-countdown"
              type="range"
              min={5}
              max={45}
              step={5}
              value={config.countdownSeconds}
              onChange={(e) => updateConfig({ countdownSeconds: Number(e.target.value) })}
              className="w-full accent-[#0B192C]"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>5s</span>
              <span>45s</span>
            </div>
          </div>
        </div>
      )}

      {/* Toggles & Safe Demo Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.requireMultipleSignals}
              onChange={(e) => updateConfig({ requireMultipleSignals: e.target.checked })}
              className="h-4 w-4 rounded accent-[#0B192C]"
            />
            Require multiple signals
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.alarmSoundEnabled}
              onChange={(e) => updateConfig({ alarmSoundEnabled: e.target.checked })}
              className="h-4 w-4 rounded accent-[#0B192C]"
            />
            {config.alarmSoundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#0B192C]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" />
            )}
            Alarm sound
          </label>
        </div>

        <button
          type="button"
          onClick={triggerTestCrash}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-extrabold tracking-wide text-[#DC2626] transition hover:bg-red-100 whitespace-nowrap"
        >
          <ShieldAlert className="h-4 w-4" />
          TEST CRASH DETECTION
        </button>
      </div>

      {/* Honest Limitations Disclaimer */}
      <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed">
        <Smartphone className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" />
        <p>
          Motion sensor monitoring runs only while LIFE LINK is open in the foreground (background monitoring when the app is closed requires native Android support). Not every crash can be detected, detections are never medically confirmed accidents, and LIFE LINK does not automatically call emergency numbers without an authorized carrier integration.
        </p>
      </div>
    </section>
  );
};
