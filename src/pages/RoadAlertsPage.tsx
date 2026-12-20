import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BellRing, Loader2, MapPin, TriangleAlert } from 'lucide-react';
import { WeatherSafetyCard } from '../components/WeatherSafetyCard';
import { useAuth } from '../hooks/useAuth';
import { useJourney } from '../hooks/useJourney';
import { useWeather } from '../hooks/useWeather';
import { formatUserFacingError } from '../services/firebase';
import { listRiskZones } from '../services/riskZoneService';
import type { RiskZone } from '../types/models';
import { assessRoadRisk, distanceKm, formatDistance } from '../utils/geo';
import { evaluateSpeedAndGeometry } from '../utils/speedAdvisor';
import { evaluateCombinedCaution } from '../utils/weatherAdvisor';
import { RISK_CATEGORY_META, RISK_SEVERITY_META, ROAD_GEOMETRY_META } from '../utils/validation';

export const RoadAlertsPage: React.FC = () => {
  const { user, isEmailVerified, isAdmin } = useAuth();
  const journey = useJourney();
  const weather = useWeather();
  const [zones, setZones] = useState<RiskZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadZones = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const items = await listRiskZones(user.uid, isAdmin);
      setZones(items);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  }, [user, isEmailVerified, isAdmin]);

  useEffect(() => {
    void loadZones();
  }, [loadZones]);

  const sortedZones = zones
    .map((zone) => ({
      zone,
      km: journey.position
        ? distanceKm(journey.position.lat, journey.position.lng, zone.lat, zone.lng)
        : null,
    }))
    .sort((a, b) => {
      if (a.km === null && b.km === null) return 0;
      if (a.km === null) return 1;
      if (b.km === null) return -1;
      return a.km - b.km;
    });

  const speedAdvisory = evaluateSpeedAndGeometry(
    journey.position,
    journey.estimatedSpeedKmh,
    zones
  );
  const roadRisk = assessRoadRisk(journey.position, zones, false);
  const combinedCaution = evaluateCombinedCaution(
    roadRisk,
    speedAdvisory,
    weather.weather,
    false
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0B192C]">Road Alerts</h2>
          <p className="text-sm text-slate-600">
            Proximity advisories derived from saved, verified, and demo road risk markers.
          </p>
        </div>
        <Link
          to="/map"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132744] whitespace-nowrap"
        >
          <MapPin className="h-4 w-4" />
          Open Risk Map
        </Link>
      </div>

      {/* Combined Weather & Road Risk Caution Summary */}
      <div
        className={`rounded-xl border px-4 py-3 text-sm ${
          combinedCaution.level === 'high'
            ? 'border-red-200 bg-red-50 text-red-950'
            : combinedCaution.level === 'caution'
            ? 'border-orange-200 bg-orange-50 text-orange-950'
            : 'border-green-200 bg-green-50 text-green-950'
        }`}
        role="status"
      >
        <div className="font-bold">Overall Caution Level: {combinedCaution.label}</div>
        <p className="mt-0.5 text-xs opacity-90">{combinedCaution.summary}</p>
      </div>

      {/* Real-Time Weather & Driving Warnings */}
      <WeatherSafetyCard
        compact
        weather={weather.weather}
        status={weather.status}
        error={weather.error}
        hasGpsFix={Boolean(journey.position)}
        onRefresh={() => void weather.refreshWeather()}
        onEnableGps={() => void journey.enableGpsAndConsent()}
      />

      {speedAdvisory.isExceedingSpeed && speedAdvisory.recommendedSpeedKmh !== null && (
        <div
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-[#DC2626] px-4 py-3.5 text-white"
          role="alert"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="text-sm leading-snug">
            <div className="font-bold">
              Speed Advisory: +{speedAdvisory.overspeedDeltaKmh} km/h above configured zone recommendation
            </div>
            <p className="text-xs text-red-100 mt-0.5">
              Estimated GPS speed is {speedAdvisory.estimatedSpeedKmh} km/h (zone advisory:{' '}
              {speedAdvisory.recommendedSpeedKmh} km/h
              {speedAdvisory.isZoneDemo
                ? ', DEMO DATA — not a legal limit'
                : speedAdvisory.isSpeedDataVerified
                ? ', verified road data'
                : ', admin advisory — not a verified legal limit'}
              ). GPS cannot measure exact speedometer speed.
            </p>
          </div>
        </div>
      )}

      {speedAdvisory.geometryAlert && (
        <div
          className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 ${
            speedAdvisory.geometryAlert.isCurveWarning
              ? 'border-orange-300 bg-orange-50 text-orange-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
          role="status"
        >
          <TriangleAlert
            className={`h-5 w-5 shrink-0 mt-0.5 ${
              speedAdvisory.geometryAlert.isCurveWarning ? 'text-[#EA580C]' : 'text-[#A16207]'
            }`}
          />
          <div className="text-sm leading-snug">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bold">
                {ROAD_GEOMETRY_META[speedAdvisory.geometryAlert.geometryType].label} ahead (
                {formatDistance(speedAdvisory.geometryAlert.distanceKm)})
              </span>
              {speedAdvisory.geometryAlert.isDemo && (
                <span className="text-[11px] font-bold text-[#A16207]">DEMO GEOMETRY</span>
              )}
            </div>
            <p className="text-xs mt-0.5 opacity-90">{speedAdvisory.geometryAlert.message}</p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-600 flex items-start gap-3">
        <BellRing className="h-5 w-5 text-[#EA580C] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-[#0B192C]">Automated alert feed placeholder: </span>
          Real-time traffic incident feeds and automated push alerts via Firebase Cloud Messaging will be added in a later phase.
        </div>
      </div>

      {error && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#0B192C]">Risk Locations by Distance</h3>
          <span className="text-xs text-slate-500">
            {journey.position ? 'Sorted by live GPS distance' : 'Enable GPS for distance'}
          </span>
        </div>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking road risk markers...
          </div>
        ) : sortedZones.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-slate-700">No active road alerts</p>
            <p className="mt-1 text-xs text-slate-500">
              No road risk markers have been added yet.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sortedZones.map(({ zone, km }) => {
              const catMeta = RISK_CATEGORY_META[zone.category];
              const sevMeta = RISK_SEVERITY_META[zone.severity];
              return (
                <li key={zone.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className={`font-bold ${sevMeta.textClass}`}>{sevMeta.label}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-medium text-slate-600">{catMeta.label}</span>
                      {zone.isDemo && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-bold text-[#A16207]">DEMO DATA</span>
                        </>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[#0B192C]">{zone.title}</div>
                    {zone.locationLabel && (
                      <div className="text-xs text-slate-500">{zone.locationLabel}</div>
                    )}
                    {zone.description && (
                      <p className="mt-0.5 text-xs text-slate-600">{zone.description}</p>
                    )}
                    {(zone.recommendedSpeedKmh !== null ||
                      (zone.geometryType && zone.geometryType !== 'none')) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                        {zone.geometryType && zone.geometryType !== 'none' && (
                          <span>
                            {ROAD_GEOMETRY_META[zone.geometryType].label}
                            {zone.geometryIsDemo || zone.isDemo ? ' (DEMO GEOMETRY)' : ''}
                          </span>
                        )}
                        {zone.geometryType &&
                          zone.geometryType !== 'none' &&
                          zone.recommendedSpeedKmh !== null && (
                            <span aria-hidden="true" className="text-slate-300">·</span>
                          )}
                        {zone.recommendedSpeedKmh !== null && (
                          <span className="font-medium text-[#0B192C]">
                            Rec. {zone.recommendedSpeedKmh} km/h{' '}
                            <span className="font-normal text-slate-500">
                              {zone.isDemo
                                ? '(DEMO DATA · advisory)'
                                : zone.speedDataVerified
                                ? '(verified road data)'
                                : '(admin advisory)'}
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="text-right font-mono text-xs font-semibold text-slate-700 tabular-nums shrink-0">
                    {km !== null ? formatDistance(km) : '—'}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
