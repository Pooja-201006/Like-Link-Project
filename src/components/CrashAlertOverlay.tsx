import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PhoneCall,
  ShieldAlert,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useCrashDetection } from '../hooks/useCrashDetection';
import { formatCoordinates } from '../utils/geo';

export const CrashAlertOverlay: React.FC = () => {
  const {
    alertPhase,
    secondsLeft,
    activeEvent,
    alarmMuted,
    toggleMuteAlarm,
    incidentBusy,
    notificationSummary,
    latestSeverityAnalysis,
    cancelFalseAlarm,
    confirmNeedHelp,
    dismissIncidentScreen,
  } = useCrashDetection();

  if (alertPhase === 'idle' || !activeEvent) return null;

  const isWarning = alertPhase === 'warning';
  const accelG = (activeEvent.peakAccelMs2 / 9.81).toFixed(1);

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col overflow-y-auto ${
        isWarning ? 'bg-[#DC2626]' : 'bg-[#0B192C]'
      } text-white`}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="crash-alert-title"
    >
      {/* Top Bar with Test Badge & Alarm Mute */}
      <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6 pt-safe">
        <div className="text-xs font-extrabold tracking-wide uppercase">
          {activeEvent.isTest ? (
            <span className="rounded-lg bg-amber-400 px-2.5 py-1 text-[#0B192C]">
              TEST SIMULATION
            </span>
          ) : (
            <span className="rounded-lg bg-white/20 px-2.5 py-1 text-white">
              Motion Sensor Alert
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={toggleMuteAlarm}
          aria-label={alarmMuted ? 'Unmute alarm' : 'Mute alarm'}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25"
        >
          {alarmMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          {alarmMuted ? 'Unmute' : 'Mute Alarm'}
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center justify-center px-5 py-6 text-center max-w-lg mx-auto w-full">
        {isWarning ? (
          <>
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/20">
              <ShieldAlert className="h-9 w-9" />
            </div>

            <h2
              id="crash-alert-title"
              className="mt-5 text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight"
            >
              Possible Accident Detected. Are You Safe?
            </h2>

            <p className="mt-2.5 text-sm text-red-100 leading-relaxed">
              {activeEvent.isTest
                ? 'Safe prototype demonstration. No real crash occurred. Let the countdown expire to test incident logging, or tap Cancel False Alarm.'
                : 'Unusual motion signals were detected. This is not a medically confirmed accident — cancel below if you are safe.'}
            </p>

            {/* Countdown Dial */}
            <div className="my-7 flex h-44 w-44 flex-col items-center justify-center rounded-full bg-white text-[#DC2626] shadow-2xl">
              <span className="font-mono text-7xl font-extrabold tabular-nums leading-none">
                {secondsLeft}
              </span>
              <span className="mt-1 text-xs font-bold uppercase tracking-wider text-slate-600">
                seconds left
              </span>
            </div>

            {/* Primary Giant Cancel Button */}
            <button
              type="button"
              onClick={cancelFalseAlarm}
              className="flex min-h-[64px] w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-6 py-4 text-lg font-extrabold text-[#0B192C] shadow-xl transition hover:bg-slate-100 active:scale-[0.98]"
            >
              <XCircle className="h-6 w-6 text-[#16A34A]" />
              CANCEL FALSE ALARM
            </button>

            {/* Confirm Help Needed */}
            <button
              type="button"
              onClick={() => void confirmNeedHelp()}
              className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-white/60 bg-black/20 px-6 py-3 text-sm font-bold text-white transition hover:bg-black/30"
            >
              <AlertTriangle className="h-5 w-5" />
              I Need Help Now
            </button>

            {/* Trigger Telemetry Summary */}
            <div className="mt-6 w-full rounded-xl bg-black/20 px-4 py-3 text-xs text-red-100 space-y-1 text-left">
              <div className="flex justify-between gap-2 tabular-nums">
                <span>Peak acceleration</span>
                <span className="font-mono font-semibold text-white">
                  {activeEvent.peakAccelMs2.toFixed(1)} m/s² ({accelG} g)
                </span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span>Peak rotation</span>
                <span className="font-mono font-semibold text-white">
                  {Math.round(activeEvent.peakGyroDegPerSec)} °/s
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Signals matched</span>
                <span className="font-semibold text-white truncate">
                  {activeEvent.signalsTriggered.join(', ')}
                </span>
              </div>
              {activeEvent.gpsLat !== null && activeEvent.gpsLng !== null && (
                <div className="flex justify-between gap-2 tabular-nums">
                  <span>GPS location</span>
                  <span className="font-mono font-semibold text-white">
                    {formatCoordinates(activeEvent.gpsLat, activeEvent.gpsLng)}
                  </span>
                </div>
              )}
              <div className="border-t border-white/15 pt-1.5 mt-1.5 flex justify-between gap-2">
                <span>AI severity estimate</span>
                <span className="font-semibold text-white">
                  {latestSeverityAnalysis?.status === 'analyzing'
                    ? 'Analyzing...'
                    : latestSeverityAnalysis?.available && latestSeverityAnalysis.severity
                    ? `${latestSeverityAnalysis.severity}${
                        latestSeverityAnalysis.confidence !== null
                          ? ` (${Math.round(latestSeverityAnalysis.confidence * 100)}%)`
                          : ''
                      }`
                    : 'AI model not connected'}
                </span>
              </div>
              {latestSeverityAnalysis && (
                <div className="text-[10px] text-red-100/90">
                  Experimental estimate only — not a medical diagnosis.
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="w-full space-y-5 text-left">
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DC2626] text-white">
                {incidentBusy ? (
                  <Loader2 className="h-7 w-7 animate-spin" />
                ) : (
                  <ShieldAlert className="h-7 w-7" />
                )}
              </div>
              <h2 id="crash-alert-title" className="mt-3 text-2xl font-extrabold tracking-tight">
                {activeEvent.isTest
                  ? 'Test Incident Recorded'
                  : 'Emergency Incident Recorded'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                {activeEvent.isTest
                  ? 'Prototype demonstration completed and logged with TEST SIMULATION status.'
                  : 'Incident details captured on your account. This is not a medically confirmed accident.'}
              </p>
            </div>

            {/* Incident Record & Sensor Details */}
            <div className="rounded-2xl bg-white/10 p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-300">Incident time</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {new Date(activeEvent.detectedAtIso).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-300">GPS location</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {activeEvent.gpsLat !== null && activeEvent.gpsLng !== null
                    ? formatCoordinates(activeEvent.gpsLat, activeEvent.gpsLng)
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-300">Peak acceleration</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {activeEvent.peakAccelMs2.toFixed(1)} m/s² ({accelG} g)
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-300">Peak rotation</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {Math.round(activeEvent.peakGyroDegPerSec)} °/s
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-300">Sensor signals</span>
                <span className="font-semibold text-white">
                  {activeEvent.signalsTriggered.join(', ')}
                </span>
              </div>
              <div className="border-t border-white/15 pt-2 flex justify-between gap-2">
                <span className="text-slate-300">AI severity estimate</span>
                <span className="font-semibold text-white">
                  {latestSeverityAnalysis?.available && latestSeverityAnalysis.severity
                    ? latestSeverityAnalysis.severity
                    : 'AI model not connected'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-300">Model confidence</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {latestSeverityAnalysis?.available && latestSeverityAnalysis.confidence !== null
                    ? `${Math.round(latestSeverityAnalysis.confidence * 100)}%`
                    : '—'}
                </span>
              </div>
              {latestSeverityAnalysis && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-300">Analysis timestamp</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {new Date(latestSeverityAnalysis.analyzedAt).toLocaleTimeString()}
                  </span>
                </div>
              )}
            </div>

            {/* Notification Workflow Status */}
            {notificationSummary && (
              <div className="rounded-2xl bg-white/10 p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-white">
                  <CheckCircle2
                    className={`h-4 w-4 ${
                      notificationSummary.savedToFirestore ? 'text-[#4ADE80]' : 'text-amber-300'
                    }`}
                  />
                  {notificationSummary.savedToFirestore
                    ? 'Saved to Emergency Event Log'
                    : notificationSummary.firestoreError || 'Not saved to cloud'}
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {notificationSummary.browserNotificationSent
                    ? 'Local browser alert notification triggered. '
                    : 'Browser push notification was not sent (permission off or unsupported). '}
                  {notificationSummary.smsWorkflowNote}
                </p>

                {notificationSummary.contacts.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="font-semibold text-white">Quick-Dial Saved Contacts</div>
                    {notificationSummary.contacts.map((contact) => (
                      <a
                        key={contact.id}
                        href={`tel:${contact.phone.replace(/[^0-9+]/g, '')}`}
                        className="flex min-h-[46px] items-center justify-between gap-3 rounded-xl bg-[#16A34A] px-4 py-2 text-sm font-bold text-white hover:bg-green-700"
                      >
                        <span className="truncate">
                          {contact.name} ({contact.relationship || 'Contact'})
                        </span>
                        <PhoneCall className="h-4 w-4 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={dismissIncidentScreen}
              className="flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-white px-6 py-3 text-base font-extrabold text-[#0B192C] hover:bg-slate-100"
            >
              Return to LIFE LINK
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
