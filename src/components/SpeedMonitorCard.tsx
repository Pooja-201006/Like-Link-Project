import React from 'react';
import { AlertTriangle, Gauge, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { SpeedSource } from '../types/models';
import { formatDistance } from '../utils/geo';
import type { SpeedAdvisory } from '../utils/speedAdvisor';
import { RISK_SEVERITY_META, ROAD_GEOMETRY_META } from '../utils/validation';

interface SpeedMonitorCardProps {
  advisory: SpeedAdvisory;
  speedSource: SpeedSource;
  hasGpsFix: boolean;
}

export const SpeedMonitorCard: React.FC<SpeedMonitorCardProps> = ({
  advisory,
  speedSource,
  hasGpsFix,
}) => {
  const sevMeta = RISK_SEVERITY_META[advisory.roadRiskLevel];

  const speedSourceLabel =
    speedSource === 'gps_sensor'
      ? 'Estimated via GPS sensor'
      : speedSource === 'gps_delta'
      ? 'Estimated from GPS updates'
      : 'Waiting for GPS signal';

  const recSourceLabel =
    advisory.recommendedSpeedKmh === null
      ? 'No configured speed data in range'
      : advisory.isZoneDemo
      ? 'DEMO DATA · Advisory only (not legal limit)'
      : advisory.isSpeedDataVerified
      ? 'Verified road data'
      : 'Admin advisory · Not verified legal limit';

  const cardBorder = advisory.isExceedingSpeed
    ? 'border-[#DC2626] ring-1 ring-[#DC2626]/20'
    : advisory.geometryAlert?.isCurveWarning
    ? 'border-[#EA580C]'
    : 'border-slate-200';

  return (
    <section className={`rounded-2xl border bg-white p-5 sm:p-6 shadow-xs space-y-4 ${cardBorder}`}>
      {/* Primary Metrics Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-center">
        {/* Estimated Current Speed */}
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl shrink-0 ${
              advisory.isExceedingSpeed
                ? 'bg-red-50 text-[#DC2626]'
                : 'bg-[#0B192C] text-white'
            }`}
          >
            <Gauge className="h-6 w-6" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              Estimated Speed (GPS)
            </div>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-mono text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums leading-none ${
                  advisory.isExceedingSpeed ? 'text-[#DC2626]' : 'text-[#0B192C]'
                }`}
              >
                {hasGpsFix && advisory.estimatedSpeedKmh !== null
                  ? advisory.estimatedSpeedKmh
                  : '—'}
              </span>
              <span className="text-xs font-semibold text-slate-500">km/h</span>
            </div>
          </div>
        </div>

        {/* Road Risk Level (paired alongside speed indicator) */}
        <div className="sm:border-l sm:border-slate-100 sm:pl-5">
          <div className="text-[11px] font-semibold text-slate-500">Road Risk Level</div>
          <div className="mt-1 flex items-center gap-2">
            <span
              className={`h-3 w-3 rounded-full shrink-0 ${sevMeta.dotClass}`}
              aria-hidden="true"
            />
            <span className={`text-lg font-bold ${sevMeta.textClass}`}>
              {sevMeta.label}
            </span>
          </div>
          <div className="text-xs text-slate-500 truncate">
            {advisory.activeZone
              ? `${advisory.activeZone.title}${
                  advisory.activeZoneDistanceKm !== null
                    ? ` · ${formatDistance(advisory.activeZoneDistanceKm)}`
                    : ''
                }`
              : 'No risk zone within 600 m'}
          </div>
        </div>

        {/* Recommended Speed (only when reliable / configured zone data is in range) */}
        <div className="sm:border-l sm:border-slate-100 sm:pl-5">
          <div className="text-[11px] font-semibold text-slate-500">Recommended Speed</div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-extrabold text-[#0B192C] tabular-nums">
              {advisory.recommendedSpeedKmh !== null ? advisory.recommendedSpeedKmh : '—'}
            </span>
            {advisory.recommendedSpeedKmh !== null && (
              <span className="text-xs font-semibold text-slate-500">km/h</span>
            )}
          </div>
          <div
            className={`text-[11px] font-medium ${
              advisory.isZoneDemo
                ? 'text-[#A16207]'
                : advisory.isSpeedDataVerified
                ? 'text-[#16A34A]'
                : 'text-slate-500'
            }`}
          >
            {recSourceLabel}
          </div>
        </div>
      </div>

      {/* Exceeding Configured Zone Speed Warning */}
      {advisory.isExceedingSpeed && advisory.recommendedSpeedKmh !== null && (
        <div
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-[#DC2626] px-4 py-3 text-white"
          role="alert"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="text-sm leading-snug">
            <div className="font-bold">
              Slow down — exceeding configured zone recommendation (+{advisory.overspeedDeltaKmh} km/h)
            </div>
            <p className="text-xs text-red-100 mt-0.5">
              Estimated GPS speed is {advisory.estimatedSpeedKmh} km/h in a zone configured for{' '}
              {advisory.recommendedSpeedKmh} km/h
              {advisory.isZoneDemo ? ' (DEMO DATA — advisory only, not legal speed limit).' : advisory.isSpeedDataVerified ? '.' : ' (advisory — not a verified legal limit).'}
            </p>
          </div>
        </div>
      )}

      {/* Road Geometry / Dangerous Curve Warning */}
      {advisory.geometryAlert && (
        <div
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${
            advisory.geometryAlert.isCurveWarning
              ? 'border-orange-300 bg-orange-50 text-orange-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
          role="status"
        >
          <TriangleAlert
            className={`h-5 w-5 shrink-0 mt-0.5 ${
              advisory.geometryAlert.isCurveWarning ? 'text-[#EA580C]' : 'text-[#A16207]'
            }`}
          />
          <div className="text-sm leading-snug flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bold">
                {ROAD_GEOMETRY_META[advisory.geometryAlert.geometryType].label} ahead (
                {formatDistance(advisory.geometryAlert.distanceKm)})
              </span>
              {advisory.geometryAlert.isDemo && (
                <span className="text-[11px] font-bold text-[#A16207]">
                  DEMO GEOMETRY
                </span>
              )}
            </div>
            <p className="text-xs mt-0.5 opacity-90">
              {advisory.geometryAlert.message}
            </p>
          </div>
        </div>
      )}

      {/* Clear Status Line when GPS active and no warnings */}
      {hasGpsFix && !advisory.isExceedingSpeed && !advisory.geometryAlert && (
        <div className="flex items-center gap-2 text-xs text-[#16A34A] font-medium">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>No speed or road geometry warnings in your immediate approach range.</span>
        </div>
      )}

      {/* Honest Disclaimer Footer */}
      <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2.5">
        {speedSourceLabel}. GPS alone cannot measure exact vehicle speedometer speed or determine legally applicable speed limits; always follow posted road signs.
      </p>
    </section>
  );
};
