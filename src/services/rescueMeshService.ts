import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  DispatchFcmStatus,
  DispatchIncident,
  DispatchResponse,
  DispatchResponseStatus,
  DispatchTriggerSource,
  VolunteerAvailabilityStatus,
  VolunteerDirectoryEntry,
  VolunteerProfile,
  VolunteerVerificationStatus,
} from '../types/models';
import { distanceKm } from '../utils/geo';
import { clampStr, isValidLat, isValidLng, LIMITS } from '../utils/validation';
import { triggerServerFcmDispatch } from './fcmService';
import { db, handleFirestoreError, OperationType } from './firebase';

export const RESCUEMESH_RADIUS_STORAGE_KEY = 'lifelink_rescuemesh_radius_km_v1';
export const DEFAULT_DISPATCH_RADIUS_KM = 10;

export function getSavedDispatchRadiusKm(): number {
  try {
    const raw = Number(window.localStorage.getItem(RESCUEMESH_RADIUS_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 1 && raw <= 50) return Math.round(raw);
  } catch {
    // Ignore storage error
  }
  return DEFAULT_DISPATCH_RADIUS_KM;
}

export function setSavedDispatchRadiusKm(radiusKm: number): void {
  const clamped = Math.min(50, Math.max(1, Math.round(radiusKm)));
  try {
    window.localStorage.setItem(RESCUEMESH_RADIUS_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore storage error
  }
}

export const VOLUNTEER_STATUS_META: Record<
  VolunteerAvailabilityStatus,
  { label: string; textClass: string; dotClass: string }
> = {
  available: { label: 'Available', textClass: 'text-[#16A34A]', dotClass: 'bg-[#16A34A]' },
  unavailable: { label: 'Unavailable', textClass: 'text-slate-500', dotClass: 'bg-slate-400' },
  request_received: {
    label: 'Request Received',
    textClass: 'text-[#EA580C]',
    dotClass: 'bg-[#EA580C]',
  },
  accepted: { label: 'Accepted', textClass: 'text-[#16A34A]', dotClass: 'bg-[#16A34A]' },
  en_route: { label: 'En Route', textClass: 'text-[#0B192C]', dotClass: 'bg-[#0B192C]' },
  arrived: { label: 'Arrived', textClass: 'text-[#16A34A]', dotClass: 'bg-[#16A34A]' },
  completed: { label: 'Completed', textClass: 'text-slate-600', dotClass: 'bg-slate-500' },
};

export const RESPONSE_STATUS_META: Record<
  DispatchResponseStatus,
  { label: string; textClass: string; dotClass: string }
> = {
  request_received: {
    label: 'Request Received',
    textClass: 'text-[#EA580C]',
    dotClass: 'bg-[#EA580C]',
  },
  accepted: { label: 'Accepted', textClass: 'text-[#16A34A]', dotClass: 'bg-[#16A34A]' },
  declined: { label: 'Declined', textClass: 'text-slate-500', dotClass: 'bg-slate-400' },
  en_route: { label: 'En Route', textClass: 'text-[#0B192C]', dotClass: 'bg-[#0B192C]' },
  arrived: { label: 'Arrived', textClass: 'text-[#16A34A]', dotClass: 'bg-[#16A34A]' },
  completed: { label: 'Completed', textClass: 'text-slate-600', dotClass: 'bg-slate-500' },
};

export async function checkIsVerifiedVolunteer(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'volunteerDirectory', uid));
    if (!snap.exists()) return false;
    const data = snap.data() as Partial<VolunteerDirectoryEntry>;
    return (
      data.verificationStatus === 'verified' &&
      data.authorized === true &&
      data.hasFirstAidTraining === true
    );
  } catch {
    return false;
  }
}

export async function getOwnVolunteerProfile(uid: string): Promise<VolunteerProfile | null> {
  const path = `volunteers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'volunteers', uid));
    if (!snap.exists()) return null;
    return snap.data() as VolunteerProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface VolunteerRegistrationInput {
  name: string;
  phone: string;
  bio: string;
  firstAidTraining: string;
  certificationId: string;
  hasFirstAidTraining: boolean;
  locationConsent: boolean;
  availability: 'available' | 'unavailable';
  lat?: number | null;
  lng?: number | null;
  fcmToken?: string | null;
}

export async function registerOrUpdateVolunteerProfile(
  uid: string,
  existing: VolunteerProfile | null,
  input: VolunteerRegistrationInput
): Promise<VolunteerProfile> {
  const name = clampStr(input.name, LIMITS.NAME_MAX);
  const phone = clampStr(input.phone, LIMITS.PHONE_MAX);
  const bio = clampStr(input.bio, 300);
  const firstAidTraining = clampStr(input.firstAidTraining, 240);
  const certificationId = clampStr(input.certificationId, 80);

  if (name.length < LIMITS.NAME_MIN) throw new Error('Full name is required.');
  if (phone.length < LIMITS.PHONE_MIN) throw new Error('Enter a valid phone number.');

  const ref = doc(db, 'volunteers', uid);
  const path = `volunteers/${uid}`;

  const payload: Record<string, unknown> = {
    name,
    phone,
    bio,
    firstAidTraining,
    certificationId,
    hasFirstAidTraining: Boolean(input.hasFirstAidTraining),
    availability: input.availability,
    locationConsent: Boolean(input.locationConsent),
    updatedAt: serverTimestamp(),
  };

  if (
    input.locationConsent &&
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    isValidLat(input.lat) &&
    isValidLng(input.lng)
  ) {
    payload.lat = input.lat;
    payload.lng = input.lng;
  }
  if (typeof input.fcmToken === 'string' && input.fcmToken.length > 0) {
    payload.fcmToken = clampStr(input.fcmToken, 512);
  }

  try {
    if (!existing) {
      await setDoc(ref, {
        ...payload,
        uid,
        verificationStatus: 'pending',
        authorized: false,
        isTestVolunteer: false,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
      // Sync safe availability/location to directory ONLY if already verified & authorized
      if (
        existing.verificationStatus === 'verified' &&
        existing.authorized &&
        existing.hasFirstAidTraining
      ) {
        const dirPatch: Record<string, unknown> = {
          availability: input.availability,
          locationConsent: Boolean(input.locationConsent),
          updatedAt: serverTimestamp(),
        };
        if (
          input.locationConsent &&
          typeof input.lat === 'number' &&
          typeof input.lng === 'number' &&
          isValidLat(input.lat) &&
          isValidLng(input.lng)
        ) {
          dirPatch.lat = input.lat;
          dirPatch.lng = input.lng;
        }
        try {
          await updateDoc(doc(db, 'volunteerDirectory', uid), dirPatch);
        } catch {
          // Directory entry might not exist yet if pending sync
        }
      }
    }
    const saved = await getDoc(ref);
    return saved.data() as VolunteerProfile;
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateVolunteerOperationalStatus(
  uid: string,
  profile: VolunteerProfile,
  availability: VolunteerAvailabilityStatus,
  coords?: { lat: number; lng: number } | null
): Promise<void> {
  const patch: Record<string, unknown> = {
    availability,
    updatedAt: serverTimestamp(),
  };
  if (
    profile.locationConsent &&
    coords &&
    isValidLat(coords.lat) &&
    isValidLng(coords.lng)
  ) {
    patch.lat = coords.lat;
    patch.lng = coords.lng;
  }

  const volPath = `volunteers/${uid}`;
  try {
    await updateDoc(doc(db, 'volunteers', uid), patch);
    if (
      profile.verificationStatus === 'verified' &&
      profile.authorized &&
      profile.hasFirstAidTraining
    ) {
      const dirPatch: Record<string, unknown> = {
        availability,
        updatedAt: serverTimestamp(),
      };
      if (
        profile.locationConsent &&
        coords &&
        isValidLat(coords.lat) &&
        isValidLng(coords.lng)
      ) {
        dirPatch.lat = coords.lat;
        dirPatch.lng = coords.lng;
      }
      await updateDoc(doc(db, 'volunteerDirectory', uid), dirPatch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, volPath);
  }
}

export async function saveVolunteerFcmToken(uid: string, token: string): Promise<void> {
  const path = `volunteers/${uid}`;
  try {
    await updateDoc(doc(db, 'volunteers', uid), {
      fcmToken: clampStr(token, 512),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Lists ONLY admin-verified, authorized, trained volunteers from the PII-free directory. */
export async function listVerifiedAvailableVolunteers(): Promise<VolunteerDirectoryEntry[]> {
  const path = 'volunteerDirectory';
  try {
    const q = query(
      collection(db, 'volunteerDirectory'),
      where('verificationStatus', '==', 'verified'),
      where('authorized', '==', true),
      where('hasFirstAidTraining', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VolunteerDirectoryEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface NearbyVolunteerMatch {
  volunteer: VolunteerDirectoryEntry;
  distanceKm: number;
}

export function filterNearbyAvailableVolunteers(
  volunteers: VolunteerDirectoryEntry[],
  lat: number,
  lng: number,
  radiusKm: number
): NearbyVolunteerMatch[] {
  const matches: NearbyVolunteerMatch[] = [];
  for (const v of volunteers) {
    if (
      v.verificationStatus !== 'verified' ||
      !v.authorized ||
      !v.hasFirstAidTraining ||
      v.availability !== 'available' ||
      !v.locationConsent ||
      typeof v.lat !== 'number' ||
      typeof v.lng !== 'number'
    ) {
      continue;
    }
    const dist = distanceKm(lat, lng, v.lat, v.lng);
    if (dist <= radiusKm) {
      matches.push({ volunteer: v, distanceKm: Number(dist.toFixed(2)) });
    }
  }
  return matches.sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Admin-only: list all volunteer registrations (including pending/revoked). */
export async function listAllVolunteersAdmin(): Promise<VolunteerProfile[]> {
  const path = 'volunteers';
  try {
    const snap = await getDocs(query(collection(db, 'volunteers'), limit(100)));
    return snap.docs
      .map((d) => d.data() as VolunteerProfile)
      .sort((a, b) => {
        const order: Record<VolunteerVerificationStatus, number> = {
          pending: 0,
          verified: 1,
          rejected: 2,
          revoked: 3,
        };
        return order[a.verificationStatus] - order[b.verificationStatus];
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/** Admin-only: verify/authorize or reject/revoke a volunteer and sync PII-free directory. */
export async function setVolunteerVerificationAdmin(
  volunteer: VolunteerProfile,
  status: 'verified' | 'rejected' | 'revoked'
): Promise<void> {
  const authorized = status === 'verified' && volunteer.hasFirstAidTraining;
  const volRef = doc(db, 'volunteers', volunteer.uid);
  const dirRef = doc(db, 'volunteerDirectory', volunteer.uid);
  try {
    await updateDoc(volRef, {
      verificationStatus: status,
      authorized,
      updatedAt: serverTimestamp(),
    });

    const dirSnap = await getDoc(dirRef);
    const dirStatus: 'verified' | 'revoked' = status === 'verified' ? 'verified' : 'revoked';
    const trainingLabel = clampStr(volunteer.firstAidTraining || 'Verified First Aid', 160);

    if (status === 'verified' && volunteer.hasFirstAidTraining) {
      const dirPayload: Record<string, unknown> = {
        uid: volunteer.uid,
        name: clampStr(volunteer.name, LIMITS.NAME_MAX),
        trainingLabel,
        hasFirstAidTraining: true,
        verificationStatus: 'verified',
        authorized: true,
        isTestVolunteer: Boolean(volunteer.isTestVolunteer),
        availability: volunteer.availability,
        locationConsent: Boolean(volunteer.locationConsent),
        updatedAt: serverTimestamp(),
      };
      if (typeof volunteer.lat === 'number' && typeof volunteer.lng === 'number') {
        dirPayload.lat = volunteer.lat;
        dirPayload.lng = volunteer.lng;
      }
      if (dirSnap.exists()) {
        await updateDoc(dirRef, dirPayload);
      } else {
        await setDoc(dirRef, dirPayload);
      }
    } else if (dirSnap.exists()) {
      await updateDoc(dirRef, {
        verificationStatus: dirStatus,
        authorized: false,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `volunteers/${volunteer.uid}`);
  }
}

/** Admin-only: explicitly seed clearly labeled TEST VOLUNTEER accounts near current GPS coordinates. */
export async function seedPrototypeTestVolunteers(
  baseLat: number,
  baseLng: number
): Promise<number> {
  const samples = [
    {
      uid: 'test_vol_maya_01',
      name: 'Maya Rao (TEST VOLUNTEER)',
      phone: '+1 555 0101',
      bio: 'Synthetic prototype test account for RescueMesh demonstration.',
      firstAidTraining: 'DEMO — Basic First Aid & CPR',
      certificationId: 'TEST-FA-101',
      dLat: 0.011,
      dLng: 0.008,
    },
    {
      uid: 'test_vol_arjun_02',
      name: 'Arjun Nair (TEST VOLUNTEER)',
      phone: '+1 555 0102',
      bio: 'Synthetic prototype test account for RescueMesh demonstration.',
      firstAidTraining: 'DEMO — Community Trauma Responder',
      certificationId: 'TEST-TR-204',
      dLat: -0.016,
      dLng: 0.014,
    },
    {
      uid: 'test_vol_elena_03',
      name: 'Elena Chen (TEST VOLUNTEER)',
      phone: '+1 555 0103',
      bio: 'Synthetic prototype test account for RescueMesh demonstration.',
      firstAidTraining: 'DEMO — Red Cross First Aid & AED',
      certificationId: 'TEST-AE-309',
      dLat: 0.024,
      dLng: -0.018,
    },
  ];

  let createdCount = 0;
  for (const s of samples) {
    const lat = Math.max(-89, Math.min(89, Number((baseLat + s.dLat).toFixed(5))));
    const lng = Math.max(-179, Math.min(179, Number((baseLng + s.dLng).toFixed(5))));
    try {
      const volRef = doc(db, 'volunteers', s.uid);
      const dirRef = doc(db, 'volunteerDirectory', s.uid);
      const volSnap = await getDoc(volRef);
      if (!volSnap.exists()) {
        await setDoc(volRef, {
          uid: s.uid,
          name: s.name,
          phone: s.phone,
          bio: s.bio,
          firstAidTraining: s.firstAidTraining,
          certificationId: s.certificationId,
          hasFirstAidTraining: true,
          verificationStatus: 'verified',
          authorized: true,
          isTestVolunteer: true,
          availability: 'available',
          locationConsent: true,
          lat,
          lng,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(volRef, {
          verificationStatus: 'verified',
          authorized: true,
          hasFirstAidTraining: true,
          availability: 'available',
          lat,
          lng,
          updatedAt: serverTimestamp(),
        });
      }

      const dirSnap = await getDoc(dirRef);
      const dirData = {
        uid: s.uid,
        name: s.name,
        trainingLabel: s.firstAidTraining,
        hasFirstAidTraining: true,
        verificationStatus: 'verified' as const,
        authorized: true,
        isTestVolunteer: true,
        availability: 'available' as const,
        locationConsent: true,
        lat,
        lng,
        updatedAt: serverTimestamp(),
      };
      if (!dirSnap.exists()) {
        await setDoc(dirRef, dirData);
      } else {
        await updateDoc(dirRef, dirData);
      }
      createdCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `volunteers/${s.uid}`);
    }
  }
  return createdCount;
}

export async function removeTestVolunteerAdmin(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'volunteerDirectory', uid));
    await deleteDoc(doc(db, 'volunteers', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `volunteers/${uid}`);
  }
}

export interface CreateDispatchResult {
  incident: DispatchIncident;
  matchedCount: number;
  responses: DispatchResponse[];
  fcmMessage: string;
}

/** Creates a PII-free DispatchIncident, matches nearby verified available volunteers, notifies via FCM API, and logs DispatchResponses. */
export async function createRescueMeshDispatch(input: {
  ownerId: string;
  lat: number;
  lng: number;
  radiusKm: number;
  isTestEvent: boolean;
  triggerSource: DispatchTriggerSource;
  emergencyEventId?: string | null;
}): Promise<CreateDispatchResult> {
  if (!isValidLat(input.lat) || !isValidLng(input.lng)) {
    throw new Error('Valid GPS coordinates are required to notify nearby volunteers.');
  }
  const radiusKm = Math.min(50, Math.max(1, Number(input.radiusKm) || DEFAULT_DISPATCH_RADIUS_KM));
  const incidentRef = doc(collection(db, 'dispatchIncidents'));
  const incidentId = incidentRef.id;

  const basePayload: Record<string, unknown> = {
    incidentId,
    ownerId: input.ownerId,
    status: 'active',
    lat: input.lat,
    lng: input.lng,
    radiusKm,
    isTestEvent: Boolean(input.isTestEvent),
    triggerSource: input.triggerSource,
    fcmStatus: 'pending' as DispatchFcmStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.emergencyEventId) {
    basePayload.emergencyEventId = clampStr(input.emergencyEventId, 128);
  }

  try {
    await setDoc(incidentRef, basePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `dispatchIncidents/${incidentId}`);
  }

  // Query strictly verified, authorized, trained volunteers from PII-free directory
  const allVerified = await listVerifiedAvailableVolunteers();
  const nearby = filterNearbyAvailableVolunteers(allVerified, input.lat, input.lng, radiusKm).filter(
    (m) => m.volunteer.uid !== input.ownerId
  );

  // Trigger honest server-side FCM dispatch check
  const fcmResult = await triggerServerFcmDispatch({
    incidentId,
    lat: input.lat,
    lng: input.lng,
    radiusKm,
    isTestEvent: Boolean(input.isTestEvent),
    tokens: [],
  });

  const fcmDeliveryStatus =
    fcmResult.fcmStatus === 'sent'
      ? 'sent'
      : fcmResult.fcmStatus === 'not_configured'
      ? 'not_configured'
      : fcmResult.fcmStatus === 'no_tokens'
      ? 'no_token'
      : 'failed';

  const createdResponses: DispatchResponse[] = [];
  for (const match of nearby.slice(0, 20)) {
    const responseId = `${incidentId}_${match.volunteer.uid}`;
    const resRef = doc(db, 'dispatchResponses', responseId);
    const resPayload = {
      responseId,
      incidentId,
      incidentOwnerId: input.ownerId,
      volunteerId: match.volunteer.uid,
      volunteerName: clampStr(match.volunteer.name, LIMITS.NAME_MAX),
      trainingLabel: clampStr(match.volunteer.trainingLabel || 'Verified First Aid', 160),
      isTestVolunteer: Boolean(match.volunteer.isTestVolunteer),
      isTestIncident: Boolean(input.isTestEvent),
      distanceKm: match.distanceKm,
      incidentLat: input.lat,
      incidentLng: input.lng,
      status: 'request_received' as const,
      fcmDeliveryStatus,
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(resRef, resPayload);
      const saved = await getDoc(resRef);
      createdResponses.push(saved.data() as DispatchResponse);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `dispatchResponses/${responseId}`);
    }
  }

  try {
    await updateDoc(incidentRef, {
      fcmStatus: fcmResult.fcmStatus,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal status update
  }

  const finalSnap = await getDoc(incidentRef);
  return {
    incident: finalSnap.data() as DispatchIncident,
    matchedCount: nearby.length,
    responses: createdResponses,
    fcmMessage: fcmResult.message,
  };
}

export async function resolveDispatchIncident(
  incidentId: string,
  outcome: 'resolved' | 'cancelled'
): Promise<void> {
  const path = `dispatchIncidents/${incidentId}`;
  try {
    await updateDoc(doc(db, 'dispatchIncidents', incidentId), {
      status: outcome,
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDispatchResponseStatus(
  responseId: string,
  nextStatus: DispatchResponseStatus,
  notes?: string
): Promise<void> {
  const path = `dispatchResponses/${responseId}`;
  const patch: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (typeof notes === 'string') {
    patch.notes = clampStr(notes, 200);
  }
  try {
    await updateDoc(doc(db, 'dispatchResponses', responseId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeOwnerIncidents(
  ownerId: string,
  onData: (incidents: DispatchIncident[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'dispatchIncidents'),
    where('ownerId', '==', ownerId),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as DispatchIncident)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => onError(err.message)
  );
}

export function subscribeIncidentResponses(
  ownerId: string,
  incidentId: string,
  onData: (responses: DispatchResponse[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'dispatchResponses'),
    where('incidentOwnerId', '==', ownerId),
    where('incidentId', '==', incidentId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as DispatchResponse)
        .sort((a, b) => a.distanceKm - b.distanceKm);
      onData(items);
    },
    (err) => onError(err.message)
  );
}

export function subscribeVolunteerRequests(
  volunteerId: string,
  onData: (requests: DispatchResponse[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'dispatchResponses'),
    where('volunteerId', '==', volunteerId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as DispatchResponse)
        .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => onError(err.message)
  );
}
