import { useCallback, useEffect, useRef, useState } from 'react';
import type { GpsPosition } from '../types/models';

export type GpsStatus =
  | 'idle'
  | 'consent_required'
  | 'acquiring'
  | 'connected'
  | 'denied'
  | 'error'
  | 'unsupported';

interface UseGeolocationResult {
  position: GpsPosition | null;
  status: GpsStatus;
  errorMessage: string | null;
  requestPosition: () => void;
  stopTracking: () => void;
}

export function useGeolocation(enabled: boolean): UseGeolocationResult {
  const [position, setPosition] = useState<GpsPosition | null>(null);
  const [status, setStatus] = useState<GpsStatus>(enabled ? 'acquiring' : 'consent_required');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unsupported');
      setErrorMessage('Geolocation is not supported by this browser.');
      return;
    }

    stopTracking();
    setStatus('acquiring');
    setErrorMessage(null);

    const onSuccess = (pos: GeolocationPosition) => {
      setPosition({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        speed: pos.coords.speed,
        heading: pos.coords.heading,
        timestamp: pos.timestamp,
      });
      setStatus('connected');
      setErrorMessage(null);
    };

    const onError = (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        setStatus('denied');
        setErrorMessage('Location permission denied. Enable GPS access in your browser settings.');
      } else if (err.code === err.TIMEOUT) {
        setStatus('error');
        setErrorMessage('GPS signal timed out. Move to an open area and retry.');
      } else {
        setStatus('error');
        setErrorMessage('Unable to determine your current GPS position.');
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000,
    });
  }, [stopTracking]);

  useEffect(() => {
    if (!enabled) {
      stopTracking();
      setStatus('consent_required');
      setErrorMessage(null);
      return;
    }
    startTracking();
    return stopTracking;
  }, [enabled, startTracking, stopTracking]);

  return {
    position,
    status,
    errorMessage,
    requestPosition: startTracking,
    stopTracking,
  };
}
