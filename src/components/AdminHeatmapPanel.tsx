import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type {
  AmbulanceUnit,
  DispatchIncident,
  HospitalRecord,
  RiskZone,
  RoadHazard,
} from '../types/models';
import type { HeatPoint } from '../utils/adminAnalytics';
import { formatCoordinates } from '../utils/geo';
import { RISK_CATEGORY_META, RISK_SEVERITY_META } from '../utils/validation';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };

const HeatOverlayController: React.FC<{
  points: HeatPoint[];
  showHeatmap: boolean;
}> = ({ points, showHeatmap }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const circlesRef = useRef<{ setMap: (m: unknown) => void }[]>([]);
  const centeredRef = useRef(false);

  useEffect(() => {
    if (!map || centeredRef.current || points.length === 0) return;
    centeredRef.current = true;
    const avgLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    const avgLng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    map.panTo({ lat: avgLat, lng: avgLng });
    map.setZoom(12);
  }, [map, points]);

  useEffect(() => {
    // Clear existing circles
    for (const c of circlesRef.current) {
      c.setMap(null);
    }
    circlesRef.current = [];

    if (!map || !mapsLib || !showHeatmap) return;

    // Render layered radial density circles (avoids deprecated visualization.HeatmapLayer)
    for (const pt of points) {
      const baseRadius = pt.kind === 'incident' ? 650 : pt.kind === 'hazard' ? 500 : 420;
      const outer = new mapsLib.Circle({
        map,
        center: { lat: pt.lat, lng: pt.lng },
        radius: baseRadius * (0.75 + pt.weight * 0.65),
        fillColor: pt.color,
        fillOpacity: Math.min(0.24, 0.1 + pt.weight * 0.12),
        strokeWeight: 0,
        clickable: false,
      });
      const inner = new mapsLib.Circle({
        map,
        center: { lat: pt.lat, lng: pt.lng },
        radius: baseRadius * 0.42,
        fillColor: pt.color,
        fillOpacity: Math.min(0.42, 0.18 + pt.weight * 0.2),
        strokeWeight: 0,
        clickable: false,
      });
      circlesRef.current.push(outer, inner);
    }

    return () => {
      for (const c of circlesRef.current) {
        c.setMap(null);
      }
      circlesRef.current = [];
    };
  }, [map, mapsLib, points, showHeatmap]);

  return null;
};

interface AdminHeatmapPanelProps {
  heatPoints: HeatPoint[];
  incidents: DispatchIncident[];
  riskZones: RiskZone[];
  hazards: RoadHazard[];
  ambulances: AmbulanceUnit[];
  hospitals: HospitalRecord[];
  onSelectIncident?: (incident: DispatchIncident) => void;
}

type SelectedItem =
  | { kind: 'incident'; data: DispatchIncident }
  | { kind: 'risk_zone'; data: RiskZone }
  | { kind: 'hazard'; data: RoadHazard }
  | { kind: 'hospital'; data: HospitalRecord }
  | { kind: 'ambulance'; data: AmbulanceUnit };

export const AdminHeatmapPanel: React.FC<AdminHeatmapPanelProps> = ({
  heatPoints,
  incidents,
  riskZones,
  hazards,
  ambulances,
  hospitals,
  onSelectIncident,
}) => {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showHazards, setShowHazards] = useState(true);
  const [showEms, setShowEms] = useState(true);
  const [selected, setSelected] = useState<SelectedItem | null>(null);

  if (!MAPS_API_KEY) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
        Google Maps API key is not configured. Map heatmap visualization requires a Maps key.
      </div>
    );
  }

  const firstPoint =
    incidents[0] || riskZones[0] || hazards[0] || hospitals[0] || ambulances[0] || null;
  const defaultCenter = firstPoint ? { lat: firstPoint.lat, lng: firstPoint.lng } : DEFAULT_CENTER;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-[#0B192C]">Accident-Prone Area Heatmap</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Radial density overlay combining reported incidents, risk zones, and open road hazards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-700">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showHeatmap}
              onChange={(e) => setShowHeatmap(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#DC2626]"
            />
            Heatmap
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showIncidents}
              onChange={(e) => setShowIncidents(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#DC2626]"
            />
            Incidents ({incidents.length})
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#EA580C]"
            />
            Zones ({riskZones.length})
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showHazards}
              onChange={(e) => setShowHazards(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#EAB308]"
            />
            Hazards ({hazards.length})
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showEms}
              onChange={(e) => setShowEms(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#16A34A]"
            />
            EMS ({ambulances.length + hospitals.length})
          </label>
        </div>
      </div>

      <div className="h-[380px] w-full">
        <APIProvider apiKey={MAPS_API_KEY}>
          <GoogleMap
            defaultCenter={defaultCenter}
            defaultZoom={firstPoint ? 12 : 5}
            mapId="lifelink-admin-heatmap"
            gestureHandling="greedy"
          >
            <HeatOverlayController points={heatPoints} showHeatmap={showHeatmap} />

            {showZones &&
              riskZones.map((zone) => {
                const sev = RISK_SEVERITY_META[zone.severity];
                return (
                  <AdvancedMarker
                    key={`z_${zone.id}`}
                    position={{ lat: zone.lat, lng: zone.lng }}
                    title={zone.title}
                    onClick={() => setSelected({ kind: 'risk_zone', data: zone })}
                  >
                    <Pin
                      background={sev.pinColor}
                      borderColor={sev.borderColor}
                      glyphColor={sev.glyphColor}
                      glyph={RISK_CATEGORY_META[zone.category].glyph}
                    />
                  </AdvancedMarker>
                );
              })}

            {showHazards &&
              hazards.map((h) => (
                <AdvancedMarker
                  key={`h_${h.hazardId}`}
                  position={{ lat: h.lat, lng: h.lng }}
                  title={h.title}
                  onClick={() => setSelected({ kind: 'hazard', data: h })}
                >
                  <Pin background="#EA580C" borderColor="#7C2D12" glyphColor="#FFFFFF" glyph="▲" />
                </AdvancedMarker>
              ))}

            {showIncidents &&
              incidents.map((inc) => (
                <AdvancedMarker
                  key={`i_${inc.incidentId}`}
                  position={{ lat: inc.lat, lng: inc.lng }}
                  title={`Incident ${inc.incidentId}`}
                  onClick={() => setSelected({ kind: 'incident', data: inc })}
                >
                  <Pin background="#DC2626" borderColor="#7F1D1D" glyphColor="#FFFFFF" glyph="!" />
                </AdvancedMarker>
              ))}

            {showEms &&
              hospitals.map((hosp) => (
                <AdvancedMarker
                  key={`hosp_${hosp.hospitalId}`}
                  position={{ lat: hosp.lat, lng: hosp.lng }}
                  title={hosp.name}
                  onClick={() => setSelected({ kind: 'hospital', data: hosp })}
                >
                  <Pin background="#16A34A" borderColor="#14532D" glyphColor="#FFFFFF" glyph="H" />
                </AdvancedMarker>
              ))}

            {showEms &&
              ambulances.map((amb) => (
                <AdvancedMarker
                  key={`amb_${amb.ambulanceId}`}
                  position={{ lat: amb.lat, lng: amb.lng }}
                  title={amb.ambulanceId}
                  onClick={() => setSelected({ kind: 'ambulance', data: amb })}
                >
                  <Pin background="#0B192C" borderColor="#020617" glyphColor="#FFFFFF" glyph="A" />
                </AdvancedMarker>
              ))}

            {selected && (
              <InfoWindow
                position={{ lat: selected.data.lat, lng: selected.data.lng }}
                onCloseClick={() => setSelected(null)}
              >
                <div className="p-1 text-xs space-y-1 max-w-[230px]">
                  {selected.kind === 'incident' && (
                    <>
                      <div className="font-bold text-[#DC2626]">
                        {selected.data.isTestEvent ? 'DEMO / TEST · ' : ''}Incident{' '}
                        {selected.data.status.toUpperCase()}
                      </div>
                      <div className="text-slate-700">
                        Source: {selected.data.triggerSource.replace(/_/g, ' ')}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {formatCoordinates(selected.data.lat, selected.data.lng)}
                      </div>
                      {onSelectIncident && (
                        <button
                          type="button"
                          onClick={() => onSelectIncident(selected.data)}
                          className="mt-1 font-semibold text-[#0B192C] underline"
                        >
                          Inspect Incident Details
                        </button>
                      )}
                    </>
                  )}
                  {selected.kind === 'risk_zone' && (
                    <>
                      <div className="font-bold text-[#0B192C]">
                        {selected.data.isDemo ? 'DEMO · ' : ''}
                        {selected.data.title}
                      </div>
                      <div className="text-slate-600">
                        {RISK_CATEGORY_META[selected.data.category].label} ·{' '}
                        {RISK_SEVERITY_META[selected.data.severity].label}
                      </div>
                      <div className="text-[11px] text-slate-500">{selected.data.sourceInfo}</div>
                    </>
                  )}
                  {selected.kind === 'hazard' && (
                    <>
                      <div className="font-bold text-[#EA580C]">
                        {selected.data.isDemo ? 'DEMO · ' : ''}Hazard: {selected.data.title}
                      </div>
                      <div className="text-slate-600">
                        Status: {selected.data.status.toUpperCase()}
                        {selected.data.weatherRelated ? ' · Weather-related' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {selected.data.description || selected.data.locationLabel}
                      </div>
                    </>
                  )}
                  {selected.kind === 'hospital' && (
                    <>
                      <div className="font-bold text-[#16A34A]">{selected.data.name}</div>
                      <div className="text-slate-600">{selected.data.locationLabel}</div>
                      <div className="text-[11px] text-slate-500">
                        ED: {selected.data.emergencyDeptAvailable ? 'Yes' : 'No'} · Trauma:{' '}
                        {selected.data.traumaCareAvailable ? 'Yes' : 'No'} · ICU:{' '}
                        {selected.data.icuAvailable ? 'Yes' : 'No'}
                      </div>
                    </>
                  )}
                  {selected.kind === 'ambulance' && (
                    <>
                      <div className="font-bold text-[#0B192C]">
                        {selected.data.ambulanceId}
                        {selected.data.isSimulated ? ' (SIMULATED)' : ''}
                      </div>
                      <div className="text-slate-600">
                        {selected.data.driverName} · {selected.data.availability.replace('_', ' ')}
                      </div>
                    </>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </APIProvider>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> Incident (!)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" /> Road Hazard (▲)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#EAB308]" /> Caution Zone
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" /> Hospital (H)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0B192C]" /> Ambulance (A)
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-500">
          {heatPoints.length} weighted map point{heatPoints.length === 1 ? '' : 's'}
        </span>
      </div>
    </div>
  );
};
