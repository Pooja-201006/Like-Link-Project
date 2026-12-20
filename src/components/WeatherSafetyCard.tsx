import React from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudOff,
  CloudRain,
  Eye,
  Loader2,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { WeatherData, WeatherFetchStatus, WeatherWarning } from '../types/models';
import { evaluateWeatherSafety, formatVisibility } from '../utils/weatherAdvisor';

interface WeatherSafetyCardProps {
  weather: WeatherData | null;
  status: WeatherFetchStatus;
  error: string | null;
  hasGpsFix: boolean;
  onRefresh: () => void;
  onEnableGps?: () => void;
  compact?: boolean;
}

function formatUpdatedTime(iso: string | null): string {
  if (!iso) return 'Unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function WeatherConditionIcon({ weather }: { weather: WeatherData | null }) {
  if (!weather) return <Cloud className="h-5 w-5" />;
  if (weather.isThunderstorm) return <CloudLightning className="h-5 w-5" />;
  if (weather.isHeavyRain || weather.isRaining) return <CloudRain className="h-5 w-5" />;
  if (weather.isFog) return <CloudFog className="h-5 w-5" />;
  if (weather.isStrongWind) return <Wind className="h-5 w-5" />;
  if (
    weather.condition.toLowerCase().includes('clear') ||
    weather.condition.toLowerCase().includes('sun')
  ) {
    return <Sun className="h-5 w-5" />;
  }
  return <Cloud className="h-5 w-5" />;
}

export const WeatherWarningBanner: React.FC<{ warnings: WeatherWarning[] }> = ({ warnings }) => {
  if (warnings.length === 0) return null;
  return (
    <div className="space-y-2">
      {warnings.map((w) => {
        const isHigh = w.severity === 'high';
        const isModerate = w.severity === 'moderate';
        const Icon =
          w.type === 'fog' || w.type === 'low_visibility'
            ? CloudFog
            : w.type === 'strong_wind'
            ? Wind
            : w.type === 'heavy_rain' || w.type === 'rain'
            ? CloudRain
            : AlertTriangle;

        return (
          <div
            key={w.type}
            role={isHigh ? 'alert' : 'status'}
            className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
              isHigh
                ? 'border-red-200 bg-[#DC2626] text-white'
                : isModerate
                ? 'border-orange-300 bg-orange-50 text-orange-950'
                : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                isHigh ? 'text-white' : isModerate ? 'text-[#EA580C]' : 'text-[#A16207]'
              }`}
            />
            <div className="min-w-0 leading-snug">
              <div className="font-bold text-xs sm:text-sm">{w.headline}</div>
              <p className={`text-xs mt-0.5 ${isHigh ? 'text-red-100' : 'opacity-90'}`}>
                {w.message}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const WeatherSafetyCard: React.FC<WeatherSafetyCardProps> = ({
  weather,
  status,
  error,
  hasGpsFix,
  onRefresh,
  onEnableGps,
  compact = false,
}) => {
  const { warnings, weatherRiskLevel } = evaluateWeatherSafety(weather);

  const badgeText =
    weatherRiskLevel === 'high'
      ? { label: 'High Weather Risk', cls: 'text-[#DC2626]' }
      : weatherRiskLevel === 'moderate'
      ? { label: 'Weather Caution', cls: 'text-[#EA580C]' }
      : weatherRiskLevel === 'caution'
      ? { label: 'Wet / Reduced Visibility', cls: 'text-[#A16207]' }
      : { label: 'Favorable', cls: 'text-[#16A34A]' };

  return (
    <section
      className={`rounded-2xl border bg-white ${
        weatherRiskLevel === 'high'
          ? 'border-[#DC2626]/60'
          : weatherRiskLevel === 'moderate'
          ? 'border-orange-300'
          : 'border-slate-200'
      } ${compact ? 'p-4' : 'p-5 sm:p-6'} space-y-3.5`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${
              status === 'unavailable'
                ? 'border-red-200 bg-red-50 text-[#DC2626]'
                : weatherRiskLevel === 'high'
                ? 'border-red-200 bg-red-50 text-[#DC2626]'
                : weatherRiskLevel === 'moderate'
                ? 'border-orange-200 bg-orange-50 text-[#EA580C]'
                : 'border-slate-200 bg-slate-50 text-[#0B192C]'
            }`}
          >
            {status === 'unavailable' ? (
              <CloudOff className="h-5 w-5" />
            ) : (
              <WeatherConditionIcon weather={weather} />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0B192C]">Road Weather</h3>
            <p className="text-xs font-semibold text-slate-500 truncate">
              {status === 'ready' && weather ? (
                <span className={badgeText.cls}>
                  {weather.condition} · {badgeText.label}
                </span>
              ) : status === 'loading' ? (
                'Retrieving live weather...'
              ) : status === 'unavailable' ? (
                <span className="text-[#DC2626]">Weather API unavailable</span>
              ) : (
                'Waiting for GPS location'
              )}
            </p>
          </div>
        </div>

        {hasGpsFix && (
          <button
            type="button"
            disabled={status === 'loading'}
            onClick={onRefresh}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${status === 'loading' ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {!hasGpsFix ? (
        <div className="space-y-2.5 text-sm text-slate-600">
          <p>
            Enable live GPS so LIFE LINK can retrieve real-time weather conditions and road safety warnings for your exact location.
          </p>
          {onEnableGps && (
            <button
              type="button"
              onClick={onEnableGps}
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132744]"
            >
              Enable GPS for Weather
            </button>
          )}
        </div>
      ) : status === 'loading' && !weather ? (
        <div className="flex items-center gap-2 py-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-[#0B192C]" />
          Loading real-time weather for your GPS position...
        </div>
      ) : status === 'unavailable' || !weather ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs sm:text-sm text-red-900 space-y-1.5" role="alert">
          <div className="font-bold">Real-time weather API unavailable</div>
          <p className="text-xs text-red-800 leading-relaxed">
            {error || 'Unable to retrieve current weather observations right now. No simulated or placeholder weather data is shown.'}
          </p>
        </div>
      ) : (
        <>
          <WeatherWarningBanner warnings={warnings} />

          {/* Current Weather Metrics Grid */}
          <div
            className={`grid gap-3 pt-1 ${
              compact ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Thermometer className="h-3.5 w-3.5" />
                Temperature
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
                {weather.temperatureC !== null ? `${weather.temperatureC.toFixed(1)}°C` : 'Unavailable'}
              </div>
            </div>

            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <CloudRain className="h-3.5 w-3.5" />
                Rainfall
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
                {weather.rainfallMm !== null ? `${weather.rainfallMm.toFixed(1)} mm` : 'Unavailable'}
              </div>
            </div>

            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Wind className="h-3.5 w-3.5" />
                Wind Speed
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
                {weather.windSpeedKmh !== null ? `${Math.round(weather.windSpeedKmh)} km/h` : 'Unavailable'}
              </div>
            </div>

            {weather.visibilityMeters !== null && (
              <div>
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Eye className="h-3.5 w-3.5" />
                  Visibility
                </div>
                <div
                  className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                    weather.visibilityMeters < 1000 ? 'text-[#EA580C]' : 'text-[#0B192C]'
                  }`}
                >
                  {formatVisibility(weather.visibilityMeters)}
                </div>
              </div>
            )}

            {weather.rainProbabilityPct !== null && (
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Rain Probability</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#0B192C] tabular-nums">
                  {Math.round(weather.rainProbabilityPct)}%
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
            <span>Last updated: {formatUpdatedTime(weather.updatedAt)}</span>
            <span>Source: {weather.source} (live)</span>
          </div>
        </>
      )}
    </section>
  );
};
