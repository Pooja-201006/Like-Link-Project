import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { formatUserFacingError } from '../services/firebase';
import { listJourneys, startJourney as startJourneyDoc, stopJourney as stopJourneyDoc } from '../services/journeyService';
import { updateUserProfile } from '../services/profileService';
import type { GpsPosition, Journey, RiskStatus, SpeedSource } from '../types/models';
import { computePathDistanceKm, distanceKm } from '../utils/geo';
import { useAuth } from './useAuth';
import { useGeolocation, type GpsStatus } from './useGeolocation';

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface JourneyContextValue {
  position: GpsPosition | null;
  gpsStatus: GpsStatus;
  gpsError: string | null;
  permissionState: 'prompt' | 'granted' | 'denied' | 'unknown';
  gpsEnabled: boolean;
  enableGpsAndConsent: () => Promise<void>;
  refreshGps: () => void;

  estimatedSpeedKmh: number | null;
  speedSource: SpeedSource;

  journeys: Journey[];
  activeJourney: Journey | null;
  journeysLoading: boolean;
  journeyBusy: boolean;
  journeyError: string | null;
  routePath: LatLngPoint[];
  distanceTraveledKm: number;
  elapsedSeconds: number;
  startJourneyMode: (initialRisk?: RiskStatus) => Promise<boolean>;
  stopJourneyMode: (finalRisk?: RiskStatus) => Promise<boolean>;
  reloadJourneys: () => Promise<void>;
}

const JourneyContext = createContext<JourneyContextValue | undefined>(undefined);

const MAX_ROUTE_POINTS = 300;
const MIN_MOVE_THRESHOLD_KM = 0.008; // ~8m to avoid GPS jitter noise
const MAX_REALISTIC_SPEED_KMH = 220;

export const JourneyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, isEmailVerified, refreshProfile } = useAuth();
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [permissionState, setPermissionState] = useState<'prompt' | 'granted' | 'denied' | 'unknown'>('unknown');

  const [estimatedSpeedKmh, setEstimatedSpeedKmh] = useState<number | null>(null);
  const [speedSource, setSpeedSource] = useState<SpeedSource>('unavailable');
  const prevGpsFixRef = useRef<GpsPosition | null>(null);

  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [journeysLoading, setJourneysLoading] = useState(false);
  const [journeyBusy, setJourneyBusy] = useState(false);
  const [journeyError, setJourneyError] = useState<string | null>(null);
  const [routePath, setRoutePath] = useState<LatLngPoint[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const localJourneyStartMsRef = useRef<number | null>(null);

  const activeJourney = useMemo(
    () => journeys.find((j) => j.status === 'active') || null,
    [journeys]
  );

  // Enable live GPS whenever user has granted consent OR an active journey exists
  useEffect(() => {
    setGpsEnabled(Boolean(profile?.locationConsent) || Boolean(activeJourney));
  }, [profile?.locationConsent, activeJourney]);

  // Observe browser Permissions API when available
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('permissions' in navigator)) return;
    let mounted = true;
    let permStatus: PermissionStatus | null = null;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((res) => {
        if (!mounted) return;
        permStatus = res;
        setPermissionState(res.state);
        res.onchange = () => {
          if (mounted) setPermissionState(res.state);
        };
      })
      .catch(() => {
        if (mounted) setPermissionState('unknown');
      });
    return () => {
      mounted = false;
      if (permStatus) permStatus.onchange = null;
    };
  }, []);

  const gps = useGeolocation(gpsEnabled);

  useEffect(() => {
    if (gps.status === 'connected') setPermissionState('granted');
    else if (gps.status === 'denied') setPermissionState('denied');
  }, [gps.status]);

  // Estimate speed (km/h) from device GPS sensor speed, falling back to position-delta calculation
  useEffect(() => {
    const fix = gps.position;
    if (!fix) {
      setEstimatedSpeedKmh(null);
      setSpeedSource('unavailable');
      prevGpsFixRef.current = null;
      return;
    }

    if (fix.speed !== null && Number.isFinite(fix.speed) && fix.speed >= 0) {
      const rawKmh = fix.speed * 3.6;
      if (rawKmh <= MAX_REALISTIC_SPEED_KMH) {
        setEstimatedSpeedKmh((prev) =>
          prev === null ? Math.round(rawKmh) : Math.round(prev * 0.35 + rawKmh * 0.65)
        );
        setSpeedSource('gps_sensor');
        prevGpsFixRef.current = fix;
        return;
      }
    }

    const prevFix = prevGpsFixRef.current;
    if (prevFix && fix.timestamp > prevFix.timestamp) {
      const deltaHours = (fix.timestamp - prevFix.timestamp) / 3_600_000;
      const distKm = distanceKm(prevFix.lat, prevFix.lng, fix.lat, fix.lng);
      if (deltaHours > 0.0001 && deltaHours < 0.05) {
        if (distKm < 0.006 && fix.accuracy <= 60) {
          setEstimatedSpeedKmh(0);
          setSpeedSource('gps_delta');
        } else {
          const calcKmh = distKm / deltaHours;
          if (calcKmh >= 0 && calcKmh <= MAX_REALISTIC_SPEED_KMH) {
            setEstimatedSpeedKmh((prev) =>
              prev === null ? Math.round(calcKmh) : Math.round(prev * 0.4 + calcKmh * 0.6)
            );
            setSpeedSource('gps_delta');
          }
        }
      }
    } else if (estimatedSpeedKmh === null) {
      setEstimatedSpeedKmh(0);
      setSpeedSource('gps_delta');
    }
    prevGpsFixRef.current = fix;
  }, [gps.position]);

  const reloadJourneys = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setJourneys([]);
      setJourneysLoading(false);
      return;
    }
    setJourneysLoading(true);
    setJourneyError(null);
    try {
      const list = await listJourneys(user.uid, 15);
      setJourneys(list);
    } catch (err) {
      setJourneyError(formatUserFacingError(err));
    } finally {
      setJourneysLoading(false);
    }
  }, [user, isEmailVerified]);

  useEffect(() => {
    void reloadJourneys();
  }, [reloadJourneys]);

  useEffect(() => {
    if (!activeJourney || !gps.position) return;
    const nextPt = { lat: gps.position.lat, lng: gps.position.lng };
    setRoutePath((prev) => {
      if (prev.length === 0) {
        return [{ lat: activeJourney.startLat, lng: activeJourney.startLng }, nextPt];
      }
      const last = prev[prev.length - 1];
      if (distanceKm(last.lat, last.lng, nextPt.lat, nextPt.lng) < MIN_MOVE_THRESHOLD_KM) {
        return prev;
      }
      const updated = [...prev, nextPt];
      return updated.length > MAX_ROUTE_POINTS ? updated.slice(updated.length - MAX_ROUTE_POINTS) : updated;
    });
  }, [activeJourney, gps.position]);

  useEffect(() => {
    if (!activeJourney) {
      setElapsedSeconds(0);
      localJourneyStartMsRef.current = null;
      return;
    }
    const startMs =
      activeJourney.startedAt?.toMillis?.() ?? localJourneyStartMsRef.current ?? Date.now();
    localJourneyStartMsRef.current = startMs;

    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeJourney]);

  const distanceTraveledKm = useMemo(() => computePathDistanceKm(routePath), [routePath]);

  const enableGpsAndConsent = useCallback(async () => {
    setGpsEnabled(true);
    gps.requestPosition();
    if (user && isEmailVerified && !profile?.locationConsent) {
      try {
        await updateUserProfile(user.uid, { locationConsent: true });
        await refreshProfile();
      } catch (err) {
        setJourneyError(formatUserFacingError(err));
      }
    }
  }, [gps, user, isEmailVerified, profile?.locationConsent, refreshProfile]);

  const startJourneyMode = useCallback(
    async (initialRisk: RiskStatus = 'safe') => {
      setJourneyError(null);
      if (!user) {
        setJourneyError('Sign in to start and record a journey.');
        return false;
      }
      if (!isEmailVerified) {
        setJourneyError('Please verify your email address before saving journeys.');
        return false;
      }
      if (!gps.position) {
        setJourneyError('Waiting for actual device GPS coordinates. Enable location permission first.');
        setGpsEnabled(true);
        gps.requestPosition();
        return false;
      }
      setJourneyBusy(true);
      try {
        const created = await startJourneyDoc(
          user.uid,
          { lat: gps.position.lat, lng: gps.position.lng },
          initialRisk
        );
        localJourneyStartMsRef.current = Date.now();
        setRoutePath([{ lat: gps.position.lat, lng: gps.position.lng }]);
        setJourneys((prev) => [created, ...prev]);
        return true;
      } catch (err) {
        setJourneyError(formatUserFacingError(err));
        return false;
      } finally {
        setJourneyBusy(false);
      }
    },
    [user, isEmailVerified, gps]
  );

  const stopJourneyMode = useCallback(
    async (finalRisk: RiskStatus = 'safe') => {
      if (!user || !activeJourney) return false;
      setJourneyBusy(true);
      setJourneyError(null);
      try {
        const coords = gps.position
          ? { lat: gps.position.lat, lng: gps.position.lng }
          : { lat: activeJourney.startLat, lng: activeJourney.startLng };
        await stopJourneyDoc(user.uid, activeJourney.id, coords, finalRisk);
        setRoutePath([]);
        await reloadJourneys();
        return true;
      } catch (err) {
        setJourneyError(formatUserFacingError(err));
        return false;
      } finally {
        setJourneyBusy(false);
      }
    },
    [user, activeJourney, gps.position, reloadJourneys]
  );

  return (
    <JourneyContext.Provider
      value={{
        position: gps.position,
        gpsStatus: gps.status,
        gpsError: gps.errorMessage,
        permissionState,
        gpsEnabled,
        enableGpsAndConsent,
        refreshGps: gps.requestPosition,
        estimatedSpeedKmh,
        speedSource,
        journeys,
        activeJourney,
        journeysLoading,
        journeyBusy,
        journeyError,
        routePath,
        distanceTraveledKm,
        elapsedSeconds,
        startJourneyMode,
        stopJourneyMode,
        reloadJourneys,
      }}
    >
      {children}
    </JourneyContext.Provider>
  );
};

export function useJourney(): JourneyContextValue {
  const ctx = useContext(JourneyContext);
  if (!ctx) {
    throw new Error('useJourney must be used inside JourneyProvider');
  }
  return ctx;
}
