import React from 'react';
import { Loader2, X } from 'lucide-react';
import type { RiskCategory, RiskSeverity, RoadGeometryType } from '../types/models';
import { formatCoordinates } from '../utils/geo';
import {
  LIMITS,
  RISK_CATEGORY_KEYS,
  RISK_CATEGORY_META,
  RISK_SEVERITY_KEYS,
  RISK_SEVERITY_META,
  ROAD_GEOMETRY_KEYS,
  ROAD_GEOMETRY_META,
} from '../utils/validation';

export interface RiskZoneDraft {
  id: string | null;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  locationLabel: string;
  description: string;
  sourceInfo: string;
  recommendedSpeedKmh: string;
  speedDataVerified: boolean;
  geometryType: RoadGeometryType;
  geometryIsDemo: boolean;
  isDemo: boolean;
  verified: boolean;
  lat: number | null;
  lng: number | null;
}

interface RiskZoneFormProps {
  draft: RiskZoneDraft;
  saving: boolean;
  onChange: (next: RiskZoneDraft) => void;
  onUseCurrentGps: (() => void) | null;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export const RiskZoneForm: React.FC<RiskZoneFormProps> = ({
  draft,
  saving,
  onChange,
  onUseCurrentGps,
  onSubmit,
  onCancel,
}) => {
  const hasCoords = draft.lat !== null && draft.lng !== null;

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-base font-bold text-[#0B192C]">
            {draft.id ? 'Edit Risk Location & Speed Config' : 'Add Risk Location & Speed Config'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {hasCoords && draft.lat !== null && draft.lng !== null ? (
              <span className="font-mono tabular-nums">
                Selected: {formatCoordinates(draft.lat, draft.lng)}
              </span>
            ) : (
              'Tap anywhere on the map to set latitude & longitude.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close risk location form"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="rz-title" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Title
          </label>
          <input
            id="rz-title"
            type="text"
            required
            minLength={LIMITS.ZONE_TITLE_MIN}
            maxLength={LIMITS.ZONE_TITLE_MAX}
            value={draft.title}
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
            placeholder="e.g., Sharp blind curve before bridge"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
          />
        </div>

        <div>
          <label htmlFor="rz-location" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Location / Road Name
          </label>
          <input
            id="rz-location"
            type="text"
            maxLength={LIMITS.ZONE_LOCATION_MAX}
            value={draft.locationLabel}
            onChange={(e) => onChange({ ...draft, locationLabel: e.target.value })}
            placeholder="e.g., Sector 4 Ring Road"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="rz-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Risk Category
          </label>
          <select
            id="rz-category"
            value={draft.category}
            onChange={(e) => {
              const category = e.target.value as RiskCategory;
              onChange({
                ...draft,
                category,
                severity: draft.id ? draft.severity : RISK_CATEGORY_META[category].defaultSeverity,
              });
            }}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-[#0B192C] focus:outline-none"
          >
            {RISK_CATEGORY_KEYS.map((cat) => (
              <option key={cat} value={cat}>
                {RISK_CATEGORY_META[cat].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rz-severity" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Risk Level (Marker Color)
          </label>
          <select
            id="rz-severity"
            value={draft.severity}
            onChange={(e) => onChange({ ...draft, severity: e.target.value as RiskSeverity })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-[#0B192C] focus:outline-none"
          >
            {RISK_SEVERITY_KEYS.map((sev) => (
              <option key={sev} value={sev}>
                {RISK_SEVERITY_META[sev].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Speed Recommendation & Road Geometry Configuration */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2 border-t border-slate-100">
        <div>
          <label htmlFor="rz-speed" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Recommended Speed (km/h, Optional)
          </label>
          <input
            id="rz-speed"
            type="number"
            min={LIMITS.SPEED_MIN_KMH}
            max={LIMITS.SPEED_MAX_KMH}
            step={1}
            value={draft.recommendedSpeedKmh}
            onChange={(e) => onChange({ ...draft, recommendedSpeedKmh: e.target.value })}
            placeholder="Leave blank if unavailable"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Range {LIMITS.SPEED_MIN_KMH}–{LIMITS.SPEED_MAX_KMH} km/h. Treated as advisory unless verified below.
          </p>
        </div>

        <div>
          <label htmlFor="rz-geometry" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Road Geometry Type
          </label>
          <select
            id="rz-geometry"
            value={draft.geometryType}
            onChange={(e) =>
              onChange({ ...draft, geometryType: e.target.value as RoadGeometryType })
            }
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-[#0B192C] focus:outline-none"
          >
            {ROAD_GEOMETRY_KEYS.map((geo) => (
              <option key={geo} value={geo}>
                {ROAD_GEOMETRY_META[geo].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="rz-source" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Source Information
          </label>
          <input
            id="rz-source"
            type="text"
            maxLength={LIMITS.ZONE_SOURCE_MAX}
            value={draft.sourceInfo}
            onChange={(e) => onChange({ ...draft, sourceInfo: e.target.value })}
            placeholder="e.g., Municipal road notice / Field audit"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
          />
        </div>

        <div>
          <label htmlFor="rz-desc" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Description
          </label>
          <input
            id="rz-desc"
            type="text"
            maxLength={LIMITS.ZONE_DESC_MAX}
            value={draft.description}
            onChange={(e) => onChange({ ...draft, description: e.target.value })}
            placeholder="Describe the hazard or safety context"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.isDemo}
            onChange={(e) =>
              onChange({
                ...draft,
                isDemo: e.target.checked,
                geometryIsDemo: e.target.checked ? true : draft.geometryIsDemo,
                speedDataVerified: e.target.checked ? false : draft.speedDataVerified,
                verified: e.target.checked ? false : draft.verified,
              })
            }
            className="h-4 w-4 rounded accent-[#EA580C]"
          />
          Mark as DEMO DATA (not verified real-world record)
        </label>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={draft.isDemo}
            checked={draft.isDemo || draft.geometryIsDemo}
            onChange={(e) => onChange({ ...draft, geometryIsDemo: e.target.checked })}
            className="h-4 w-4 rounded accent-[#EA580C] disabled:opacity-40"
          />
          Label road geometry as DEMO GEOMETRY
        </label>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={draft.isDemo}
            checked={!draft.isDemo && draft.verified}
            onChange={(e) => onChange({ ...draft, verified: e.target.checked })}
            className="h-4 w-4 rounded accent-[#16A34A] disabled:opacity-40"
          />
          Verified road risk record
        </label>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={draft.isDemo || !draft.recommendedSpeedKmh}
            checked={!draft.isDemo && Boolean(draft.recommendedSpeedKmh) && draft.speedDataVerified}
            onChange={(e) => onChange({ ...draft, speedDataVerified: e.target.checked })}
            className="h-4 w-4 rounded accent-[#16A34A] disabled:opacity-40"
          />
          Speed recommendation backed by verified road data
        </label>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between pt-2 border-t border-slate-100">
        <div>
          {onUseCurrentGps && (
            <button
              type="button"
              onClick={onUseCurrentGps}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
            >
              Use Current GPS
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !hasCoords}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {draft.id ? 'Save Changes' : 'Save Risk Location'}
          </button>
        </div>
      </div>
    </form>
  );
};
