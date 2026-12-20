import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Clock,
  Loader2,
  LocateFixed,
  MapPin,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  UserCheck,
} from 'lucide-react';
import { SpeedMonitorCard } from '../components/SpeedMonitorCard';
import { WeatherSafetyCard } from '../components/WeatherSafetyCard';
import { useAuth } from '../hooks/useAuth';
import { useCrashDetection } from '../hooks/useCrashDetection';
import { useJourney } from '../hooks/useJourney';
import { useWeather } from '../hooks/useWeather';
import { listEmergencies } from '../services/emergencyService';
import { formatUserFacingError } from '../services/firebase';
import { listRiskZones } from '../services/riskZoneService';
import type { EmergencyEvent, RiskStatus, RiskZone } from '../types/models';
import { assessRoadRisk, formatCoordinates, formatDistance } from '../utils/geo';
import { evaluateSpeedAndGeometry } from '../utils/speedAdvisor';
import { evaluateCombinedCaution } from '../utils/weatherAdvisor';

function formatElapsed(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DashboardPage: React.FC = () => {
  const { user, profile, isEmailVerified, isAdmin } = useAuth();
  const journey = useJourney();
  const weather = useWeather();
  const crash = useCrashDetection();

  const [zones, setZones] = useState<RiskZone[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyEvent[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    setDataError(null);
    try {
      const [zoneList, emergencyList] = await Promise.all([
        listRiskZones(user.uid, isAdmin),
        listEmergencies(user.uid, 5),
      ]);
      setZones(zoneList);
      setEmergencies(emergencyList);
    } catch (error) {
      setDataError(formatUserFacingError(error));
    } finally {
      setLoadingData(false);
    }
  }, [user, isEmailVerified, isAdmin]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const activeEmergency =
    emergencies.find((e) => e.status === 'active' || e.status === 'countdown') || null;
  const risk = assessRoadRisk(journey.position, zones, Boolean(activeEmergency));
  const speedAdvisory = evaluateSpeedAndGeometry(
    journey.position,
    journey.estimatedSpeedKmh,
    zones
  );
  const combinedCaution = evaluateCombinedCaution(
    risk,
    speedAdvisory,
    weather.weather,
    Boolean(activeEmergency)
  );
  const mappedJourneyRisk: RiskStatus =
    combinedCaution.level === 'emergency'
      ? 'emergency'
      : combinedCaution.level === 'safe'
      ? 'safe'
      : 'warning';

  const handleStartJourney = async () => {
    setActionMessage(null);
    const ok = await journey.startJourneyMode(mappedJourneyRisk);
    if (ok) {
      setActionMessage('Journey started and live GPS tracking is active.');
    }
  };

  const handleStopJourney = async () => {
    setActionMessage(null);
    const ok = await journey.stopJourneyMode(mappedJourneyRisk);
    if (ok) {
      setActionMessage('Journey stopped and saved.');
    }
  };

  const gpsStatusInfo = (() => {
    switch (journey.gpsStatus) {
      case 'connected':
        return { label: 'Connected', colorClass: 'text-[#16A34A]', bgClass: 'bg-green-50 border-green-200' };
      case 'acquiring':
        return { label: 'Acquiring signal', colorClass: 'text-[#EA580C]', bgClass: 'bg-orange-50 border-orange-200' };
      case 'denied':
        return { label: 'Permission denied', colorClass: 'text-[#DC2626]', bgClass: 'bg-red-50 border-red-200' };
      case 'unsupported':
      case 'error':
        return { label: 'Unavailable', colorClass: 'text-[#DC2626]', bgClass: 'bg-red-50 border-red-200' };
      default:
        return { label: 'Consent required', colorClass: 'text-slate-700', bgClass: 'bg-slate-100 border-slate-200' };
    }
  })();

  const riskPresentation =
    combinedCaution.level === 'emergency'
      ? {
          title: combinedCaution.title,
          badge: combinedCaution.label,
          icon: ShieldAlert,
          surface: 'bg-[#DC2626] text-white',
          subText: 'text-red-100',
        }
      : combinedCaution.level === 'high'
      ? {
          title: combinedCaution.title,
          badge: combinedCaution.label,
          icon: AlertTriangle,
          surface: 'bg-[#DC2626] text-white',
          subText: 'text-red-100',
        }
      : combinedCaution.level === 'caution'
      ? {
          title: combinedCaution.title,
          badge: combinedCaution.label,
          icon: AlertTriangle,
          surface: 'bg-[#EA580C] text-white',
          subText: 'text-orange-100',
        }
      : {
          title: combinedCaution.title,
          badge: combinedCaution.label,
          icon: ShieldCheck,
          surface: 'bg-[#0B192C] text-white',
          subText: 'text-slate-300',
        };

  const RiskIcon = riskPresentation.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0B192C]">
            Hello, {profile?.name?.split(' ')[0] || user?.displayName?.split(' ')[0] || 'Driver'}
          </h2>
          <p className="text-sm text-slate-600">
            Prevent Accidents. Detect Faster. Respond Smarter. Save Lives.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>{zones.length} risk markers</span>
          <span aria-hidden="true">·</span>
          <span>{journey.journeys.length} recorded trips</span>
        </div>
      </div>

      {(dataError || journey.journeyError) && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <div className="flex-1">{dataError || journey.journeyError}</div>
          <button
            type="button"
            onClick={() => {
              void loadDashboardData();
              void journey.reloadJourneys();
            }}
            className="text-xs font-semibold underline hover:text-red-950 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {actionMessage && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700" role="status">
          {actionMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-stretch">
        <section
          className={`lg:col-span-2 rounded-2xl p-6 flex flex-col justify-between shadow-sm ${riskPresentation.surface}`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 shrink-0">
                <RiskIcon className="h-6 w-6" />
              </div>
              <div>
                <div className={`text-xs font-semibold ${riskPresentation.subText}`}>
                  Overall Caution Level · {riskPresentation.badge}
                </div>
                <h3 className="text-2xl font-bold tracking-tight mt-0.5">
                  {riskPresentation.title}
                </h3>
              </div>
            </div>
            <Link
              to="/map"
              className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/25 whitespace-nowrap shrink-0"
            >
              <MapPin className="h-4 w-4" />
              Open Risk Map
            </Link>
          </div>

          <p className={`mt-4 text-sm leading-relaxed ${riskPresentation.subText}`}>
            {combinedCaution.summary}
          </p>

          <div className="mt-6 flex flex-col gap-3 border-t border-white/15 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className={`text-xs ${riskPresentation.subText}`}>Current Journey Status</div>
              <div className="mt-0.5 flex items-center gap-2 text-base font-bold tabular-nums">
                {journey.activeJourney ? (
                  <>
                    <Clock className="h-4 w-4" />
                    Active · {formatElapsed(journey.elapsedSeconds)} ·{' '}
                    {formatDistance(journey.distanceTraveledKm)}
                  </>
                ) : (
                  'Idle — Ready to track'
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {!journey.activeJourney ? (
                <button
                  type="button"
                  disabled={journey.journeyBusy}
                  onClick={() => void handleStartJourney()}
                  className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-green-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {journey.journeyBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  Start Journey
                </button>
              ) : (
                <button
                  type="button"
                  disabled={journey.journeyBusy}
                  onClick={() => void handleStopJourney()}
                  className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#0B192C] transition hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
                >
                  {journey.journeyBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Square className="h-4 w-4 fill-current" />
                  )}
                  Stop Journey
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-red-200 bg-white p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#DC2626]">
              <ShieldAlert className="h-4 w-4" />
              Emergency Assistance
            </div>
            <h3 className="mt-1.5 text-xl font-bold text-[#0B192C]">Need urgent help?</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Launch a 10-second SOS countdown with a Cancel False Alarm option and quick-dial access to your saved contacts.
            </p>
          </div>

          <Link
            to="/emergency"
            className="mt-6 flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#DC2626] px-5 py-3.5 text-base font-extrabold tracking-wide text-white shadow-sm transition hover:bg-red-700 active:scale-[0.98]"
          >
            <ShieldAlert className="h-5 w-5" />
            Emergency SOS
          </Link>
        </section>
      </div>

      <SpeedMonitorCard
        advisory={speedAdvisory}
        speedSource={journey.speedSource}
        hasGpsFix={Boolean(journey.position)}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${gpsStatusInfo.bgClass}`}>
                <LocateFixed className={`h-5 w-5 ${gpsStatusInfo.colorClass}`} />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0B192C]">GPS Location</h3>
                <p className={`text-xs font-semibold ${gpsStatusInfo.colorClass}`}>
                  {gpsStatusInfo.label}
                </p>
              </div>
            </div>

            {journey.gpsStatus === 'connected' || journey.gpsStatus === 'error' ? (
              <button
                type="button"
                onClick={journey.refreshGps}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            ) : null}
          </div>

          <div className="mt-4">
            {journey.gpsStatus === 'connected' && journey.position ? (
              <div className="space-y-1">
                <div className="font-mono text-sm font-semibold text-[#0B192C] tabular-nums">
                  {formatCoordinates(journey.position.lat, journey.position.lng)}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  Accuracy ±{Math.round(journey.position.accuracy)} m
                  {journey.estimatedSpeedKmh !== null
                    ? ` · Est. ${journey.estimatedSpeedKmh} km/h`
                    : ''}
                </div>
              </div>
            ) : journey.gpsStatus === 'consent_required' ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">
                  Location tracking requires your explicit consent. You can turn it off at any time in Settings.
                </p>
                <button
                  type="button"
                  onClick={() => void journey.enableGpsAndConsent()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#132744]"
                >
                  <LocateFixed className="h-4 w-4" />
                  Enable GPS Location
                </button>
              </div>
            ) : journey.gpsStatus === 'acquiring' ? (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-[#EA580C]" />
                Waiting for GPS coordinates from your device...
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-red-700">{journey.gpsError}</p>
                <button
                  type="button"
                  onClick={journey.refreshGps}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
                >
                  Try Again
                </button>
              </div>
            )}
          </div>
        </section>

        <WeatherSafetyCard
          weather={weather.weather}
          status={weather.status}
          error={weather.error}
          hasGpsFix={Boolean(journey.position)}
          onRefresh={() => void weather.refreshWeather()}
          onEnableGps={() => void journey.enableGpsAndConsent()}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <h3 className="text-base font-bold text-[#0B192C]">Recent Journeys</h3>
            <span className="text-xs text-slate-500 tabular-nums">{journey.journeys.length} shown</span>
          </div>

          {loadingData || journey.journeysLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading journeys...
            </div>
          ) : journey.journeys.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-slate-700">No journeys recorded yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Enable GPS and tap Start Journey above to log your first trip.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {journey.journeys.slice(0, 5).map((item) => (
                <li key={item.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B192C]">
                      {item.status === 'active' ? 'Active Journey' : 'Completed Journey'}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums truncate">
                      {formatCoordinates(item.startLat, item.startLng)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold ${
                        item.lastRiskStatus === 'emergency'
                          ? 'text-[#DC2626]'
                          : item.lastRiskStatus === 'warning'
                          ? 'text-[#EA580C]'
                          : 'text-[#16A34A]'
                      }`}
                    >
                      {item.lastRiskStatus === 'emergency'
                        ? 'Emergency'
                        : item.lastRiskStatus === 'warning'
                        ? 'Warning'
                        : 'Safe'}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      {item.startedAt?.toDate
                        ? item.startedAt.toDate().toLocaleDateString()
                        : 'Pending'}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#0B192C]">
                <UserCheck className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-[#0B192C]">Safety Profile</h3>
            </div>

            <div className="mt-4 space-y-2.5 text-sm text-slate-600">
              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span>Phone number</span>
                <span className={`font-semibold ${profile?.phone ? 'text-[#16A34A]' : 'text-[#EA580C]'}`}>
                  {profile?.phone ? 'Added' : 'Missing'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span>Blood type</span>
                <span className="font-semibold text-[#0B192C]">
                  {profile?.bloodType || 'Not set'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-100">
                <span>Location consent</span>
                <span className={`font-semibold ${profile?.locationConsent ? 'text-[#16A34A]' : 'text-slate-500'}`}>
                  {profile?.locationConsent ? 'Granted' : 'Off'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span>Crash detection</span>
                <span
                  className={`font-semibold ${
                    crash.monitoringActive
                      ? 'text-[#16A34A]'
                      : crash.permissionState === 'denied'
                      ? 'text-[#DC2626]'
                      : 'text-slate-500'
                  }`}
                >
                  {crash.monitoringActive
                    ? 'Active'
                    : crash.permissionState === 'unsupported'
                    ? 'Unsupported'
                    : crash.permissionState === 'denied'
                    ? 'Denied'
                    : 'Off'}
                </span>
              </div>
            </div>
          </div>

          <Link
            to="/profile"
            className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B192C] transition hover:bg-slate-50"
          >
            Manage Profile & Contacts
          </Link>
        </section>
      </div>
    </div>
  );
};
