import { onAuthStateChanged, type User } from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { auth, formatUserFacingError } from '../services/firebase';
import {
  ensureUserProfile,
  fetchUserProfile,
  syncUserDirectoryEntry,
} from '../services/profileService';
import {
  checkIsAmbulanceOperator,
  getHospitalAdminHospitalId,
} from '../services/ambulanceHospitalService';
import { checkIsResponderUser } from '../services/qrProfileService';
import { checkIsVerifiedVolunteer } from '../services/rescueMeshService';
import { checkIsAdminUser } from '../services/riskZoneService';
import type { UserProfile } from '../types/models';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  profileError: string | null;
  isEmailVerified: boolean;
  isAdmin: boolean;
  isResponder: boolean;
  isVerifiedVolunteer: boolean;
  isAmbulanceOperator: boolean;
  hospitalAdminHospitalId: string | null;
  refreshProfile: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isResponder, setIsResponder] = useState(false);
  const [isVerifiedVolunteer, setIsVerifiedVolunteer] = useState(false);
  const [isAmbulanceOperator, setIsAmbulanceOperator] = useState(false);
  const [hospitalAdminHospitalId, setHospitalAdminHospitalId] = useState<string | null>(null);

  const loadProfile = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) {
      setProfile(null);
      setProfileError(null);
      setIsAdmin(false);
      setIsResponder(false);
      setIsVerifiedVolunteer(false);
      setIsAmbulanceOperator(false);
      setHospitalAdminHospitalId(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    setProfileError(null);
    try {
      const [existing, adminFlag, responderFlag, volunteerFlag, ambFlag, hospId] =
        await Promise.all([
          fetchUserProfile(firebaseUser.uid),
          checkIsAdminUser(firebaseUser.uid, firebaseUser.email),
          checkIsResponderUser(firebaseUser.uid),
          checkIsVerifiedVolunteer(firebaseUser.uid),
          checkIsAmbulanceOperator(firebaseUser.uid),
          getHospitalAdminHospitalId(firebaseUser.uid),
        ]);
      setIsAdmin(adminFlag);
      setIsResponder(responderFlag);
      setIsVerifiedVolunteer(volunteerFlag);
      setIsAmbulanceOperator(ambFlag);
      setHospitalAdminHospitalId(hospId);
      if (existing) {
        setProfile(existing);
        void syncUserDirectoryEntry(firebaseUser.uid, {
          locationConsent: Boolean(existing.locationConsent),
          hasVehicle: Boolean(existing.vehicleMakeModel || existing.vehiclePlate),
        });
      } else {
        const created = await ensureUserProfile({
          uid: firebaseUser.uid,
          name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'LIFE LINK Driver',
          email: firebaseUser.email || '',
        });
        setProfile(created);
      }
    } catch (error) {
      setProfileError(formatUserFacingError(error));
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void loadProfile(firebaseUser);
      } else {
        setProfile(null);
        setProfileError(null);
        setIsAdmin(false);
        setIsResponder(false);
        setIsVerifiedVolunteer(false);
        setIsAmbulanceOperator(false);
        setHospitalAdminHospitalId(null);
      }
    });
    return unsubscribe;
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await loadProfile(auth.currentUser);
  }, [loadProfile]);

  const refreshAuthUser = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const updated = auth.currentUser;
    setUser(updated);
    if (updated.emailVerified) {
      await loadProfile(updated);
    }
    return updated.emailVerified;
  }, [loadProfile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        profileLoading,
        profileError,
        isEmailVerified: Boolean(user?.emailVerified),
        isAdmin,
        isResponder,
        isVerifiedVolunteer,
        isAmbulanceOperator,
        hospitalAdminHospitalId,
        refreshProfile,
        refreshAuthUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
