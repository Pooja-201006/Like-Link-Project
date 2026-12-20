import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchWeatherByCoords, WeatherApiError } from '../services/weatherService';
import type { WeatherData, WeatherFetchStatus } from '../types/models';
import { distanceKm } from '../utils/geo';
import { useJourney } from './useJourney';
import { useOnlineStatus } from './useOnlineStatus';

interface WeatherContextValue {
  weather: WeatherData | null;
  status: WeatherFetchStatus;
  error: string | null;
  refreshWeather: () => Promise<void>;
}

const WeatherContext = createContext<WeatherContextValue | undefined>(undefined);

const MIN_REFETCH_DISTANCE_KM = 1.5;
const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export const WeatherProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { position } = useJourney();
  const isOnline = useOnlineStatus();

  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [status, setStatus] = useState<WeatherFetchStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const lastFetchRef = useRef<{ lat: number; lng: number; timestamp: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadWeather = useCallback(
    async (lat: number, lng: number, force = false) => {
      if (!isOnline) {
        setStatus('unavailable');
        setWeather(null);
        setError('You are offline. Real-time weather information is unavailable until connectivity returns.');
        return;
      }

      const last = lastFetchRef.current;
      const now = Date.now();
      if (
        !force &&
        last &&
        now - last.timestamp < AUTO_REFRESH_INTERVAL_MS &&
        distanceKm(last.lat, last.lng, lat, lng) < MIN_REFETCH_DISTANCE_KM
      ) {
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setStatus('loading');
      setError(null);

      try {
        const data = await fetchWeatherByCoords(lat, lng, controller.signal);
        if (controller.signal.aborted) return;
        setWeather(data);
        setStatus('ready');
        setError(null);
        lastFetchRef.current = { lat, lng, timestamp: Date.now() };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setWeather(null);
        setStatus('unavailable');
        setError(
          err instanceof WeatherApiError
            ? err.message
            : 'Real-time weather information is currently unavailable.'
        );
      }
    },
    [isOnline]
  );

  // Fetch when a real GPS fix arrives or shifts significantly
  useEffect(() => {
    if (!position) return;
    void loadWeather(position.lat, position.lng, false);
  }, [position, loadWeather]);

  // Periodic refresh while a real GPS fix exists
  useEffect(() => {
    if (!position) return;
    const timer = window.setInterval(() => {
      void loadWeather(position.lat, position.lng, true);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [position, loadWeather]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  const refreshWeather = useCallback(async () => {
    if (!position) {
      setStatus('idle');
      setError(null);
      return;
    }
    await loadWeather(position.lat, position.lng, true);
  }, [position, loadWeather]);

  return (
    <WeatherContext.Provider
      value={{
        weather,
        status,
        error,
        refreshWeather,
      }}
    >
      {children}
    </WeatherContext.Provider>
  );
};

export function useWeather(): WeatherContextValue {
  const ctx = useContext(WeatherContext);
  if (!ctx) {
    throw new Error('useWeather must be used inside WeatherProvider');
  }
  return ctx;
}
