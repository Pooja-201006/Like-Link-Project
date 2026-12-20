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
import { AMBULANCE_STATUS_META } from '../services/ambulanceHospitalService';
import type { AmbulanceUnit, HospitalRecord } from '../types/models';
import { formatCoordinates } from '../utils/geo';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };

const RouteOverlay: React.FC<{
  ambulance: AmbulanceUnit | null;
  incidentLat: number | null;
  incidentLng: number | null;
  hospital: HospitalRecord | null;
}> = ({ ambulance, incidentLat, incidentLng, hospital }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const lineRef = useRef<{
    setMap: (m: unknown) => void;
    setPath: (p: { lat: number; lng: number }[]) => void;
  } | null>(null);
  const centeredRef = useRef(false);

  useEffect(() => {
    if (!map) return;
    const focusLat = incidentLat ?? ambulance?.lat ?? hospital?.lat ?? null;
    const focusLng = incidentLng ?? ambulance?.lng ?? hospital?.lng ?? null;
    if (!centeredRef.current && focusLat !== null && focusLng !== null) {
      centeredRef.current = true;
      map.panTo({ lat: focusLat, lng: focusLng });
      map.setZoom(13);
    }
  }, [map, incidentLat, incidentLng, ambulance?.lat, ambulance?.lng, hospital?.lat, hospital?.lng]);

  useEffect(() => {
    if (!map || !mapsLib) return;
    const path: { lat: number; lng: number }[] = [];
    if (ambulance) path.push({ lat: ambulance.lat, lng: ambulance.lng });
    if (incidentLat !== null && incidentLng !== null) {
      path.push({ lat: incidentLat, lng: incidentLng });
    }
    if (hospital) path.push({ lat: hospital.lat, lng: hospital.lng });

    if (path.length < 2) {
      if (lineRef.current) {
        lineRef.current.setMap(null);
        lineRef.current = null;
      }
      return;
    }

    if (!lineRef.current) {
      lineRef.current = new mapsLib.Polyline({
        map,
        path,
        geodesic: true,
        strokeColor: '#0B192C',
        strokeOpacity: 0.8,
        strokeWeight: 4,
      });
    } else {
      lineRef.current.setPath(path);
    }
  }, [map, mapsLib, ambulance, incidentLat, incidentLng, hospital]);

  useEffect(() => {
    return () => {
      if (lineRef.current) {
        lineRef.current.setMap(null);
        lineRef.current = null;
      }
    };
  }, []);

  return null;
};

interface AmbulanceMapPanelProps {
  ambulances: AmbulanceUnit[];
  activeAmbulance: AmbulanceUnit | null;
  incidentLat: number | null;
  incidentLng: number | null;
  destinationHospital: HospitalRecord | null;
}

export const AmbulanceMapPanel: React.FC<AmbulanceMapPanelProps> = ({
  ambulances,
  activeAmbulance,
  incidentLat,
  incidentLng,
  destinationHospital,
}) => {
  const [selectedAmbId, setSelectedAmbId] = useState<string | null>(null);
  const selectedAmb = ambulances.find((a) => a.ambulanceId === selectedAmbId) || null;

  if (!MAPS_API_KEY) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
        Google Maps API key is not configured. Coordinate details are shown in the dispatch cards below.
      </div>
    );
  }

  const center =
    incidentLat !== null && incidentLng !== null
      ? { lat: incidentLat, lng: incidentLng }
      : activeAmbulance
      ? { lat: activeAmbulance.lat, lng: activeAmbulance.lng }
      : DEFAULT_CENTER;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="h-[340px] w-full">
        <APIProvider apiKey={MAPS_API_KEY}>
          <GoogleMap
            defaultCenter={center}
            defaultZoom={12}
            mapId="lifelink-ambulance-map"
            gestureHandling="greedy"
            disableDefaultUI={false}
          >
            <RouteOverlay
              ambulance={activeAmbulance}
              incidentLat={incidentLat}
              incidentLng={incidentLng}
              hospital={destinationHospital}
            />

            {incidentLat !== null && incidentLng !== null && (
              <AdvancedMarker
                position={{ lat: incidentLat, lng: incidentLng }}
                title="Emergency Location"
              >
                <Pin background="#DC2626" borderColor="#7F1D1D" glyphColor="#FFFFFF" glyph="!" />
              </AdvancedMarker>
            )}

            {destinationHospital && (
              <AdvancedMarker
                position={{ lat: destinationHospital.lat, lng: destinationHospital.lng }}
                title={destinationHospital.name}
              >
                <Pin background="#16A34A" borderColor="#14532D" glyphColor="#FFFFFF" glyph="H" />
              </AdvancedMarker>
            )}

            {ambulances.map((amb) => {
              const meta = AMBULANCE_STATUS_META[amb.availability];
              return (
                <AdvancedMarker
                  key={amb.ambulanceId}
                  position={{ lat: amb.lat, lng: amb.lng }}
                  title={`${amb.ambulanceId}${amb.isSimulated ? ' (SIMULATED)' : ''}`}
                  onClick={() => setSelectedAmbId(amb.ambulanceId)}
                >
                  <Pin
                    background={meta.pinColor}
                    borderColor="#0B192C"
                    glyphColor="#FFFFFF"
                    glyph="A"
                  />
                </AdvancedMarker>
              );
            })}

            {selectedAmb && (
              <InfoWindow
                position={{ lat: selectedAmb.lat, lng: selectedAmb.lng }}
                onCloseClick={() => setSelectedAmbId(null)}
              >
                <div className="p-1 text-xs space-y-1 max-w-[200px]">
                  <div className="font-bold text-[#0B192C]">
                    {selectedAmb.ambulanceId}
                    {selectedAmb.isSimulated ? ' (SIMULATED)' : ''}
                  </div>
                  <div className="text-slate-600">{selectedAmb.driverName}</div>
                  <div className="font-semibold text-[#0B192C]">
                    {AMBULANCE_STATUS_META[selectedAmb.availability].label}
                    {typeof selectedAmb.etaMinutes === 'number'
                      ? ` · ETA ~${selectedAmb.etaMinutes} min`
                      : ''}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {formatCoordinates(selectedAmb.lat, selectedAmb.lng)}
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </APIProvider>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> Incident / GPS
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0B192C]" /> Ambulance (A)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" /> Destination Hospital (H)
        </span>
      </div>
    </div>
  );
};
