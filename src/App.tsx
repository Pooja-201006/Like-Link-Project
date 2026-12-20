import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProtectedRoute } from './components/ProtectedRoute';
import { SplashScreen } from './components/SplashScreen';
import { AudioMonitorProvider } from './hooks/useAudioMonitor';
import { AuthProvider } from './hooks/useAuth';
import { CrashDetectionProvider } from './hooks/useCrashDetection';
import { JourneyProvider } from './hooks/useJourney';
import { WeatherProvider } from './hooks/useWeather';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { EmergencyPage } from './pages/EmergencyPage';
import { EmergencyQrPage } from './pages/EmergencyQrPage';
import { ProfilePage } from './pages/ProfilePage';
import { RescueTrackingPage } from './pages/RescueTrackingPage';
import { ResponderProfilePage } from './pages/ResponderProfilePage';
import { RiskMapPage } from './pages/RiskMapPage';
import { RoadAlertsPage } from './pages/RoadAlertsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  if (showSplash) {
    return <SplashScreen />;
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <JourneyProvider>
          <WeatherProvider>
            <AudioMonitorProvider>
              <CrashDetectionProvider>
                <BrowserRouter>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
              <Route
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<DashboardPage />} />
                <Route path="/map" element={<RiskMapPage />} />
                <Route path="/alerts" element={<RoadAlertsPage />} />
                <Route path="/emergency" element={<EmergencyPage />} />
                <Route path="/rescue" element={<RescueTrackingPage />} />
                <Route path="/qr-profile" element={<EmergencyQrPage />} />
                <Route path="/responder/:token" element={<ResponderProfilePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/admin" element={<AdminDashboardPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
                </BrowserRouter>
              </CrashDetectionProvider>
            </AudioMonitorProvider>
          </WeatherProvider>
        </JourneyProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
