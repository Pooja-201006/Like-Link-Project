import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  EmergencyEvent,
  EmergencyTriggerSource,
  SensorConfidence,
} from '../types/models';
import { clampStr, isValidLat, isValidLng, LIMITS } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface EmergencyEventMetadata {
  triggerSource?: EmergencyTriggerSource;
  isTestEvent?: boolean;
  peakAccelMs2?: number;
  peakGyroDegPerSec?: number;
  signalsTriggered?: string;
  sensorConfidence?: SensorConfidence;
}

export async function listEmergencies(uid: string, maxItems = 15): Promise<EmergencyEvent[]> {
  const path = `users/${uid}/emergencies`;
  try {
    const q = query(
      collection(db, 'users', uid, 'emergencies'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyEvent, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEmergencyEvent(
  uid: string,
  status: 'countdown' | 'active',
  coords: { lat: number; lng: number } | null,
  notes: string,
  metadata?: EmergencyEventMetadata
): Promise<EmergencyEvent> {
  const ref = doc(collection(db, 'users', uid, 'emergencies'));
  const path = `users/${uid}/emergencies/${ref.id}`;
  const payload: Record<string, unknown> = {
    userId: uid,
    status,
    notes: clampStr(notes, LIMITS.EMERGENCY_NOTES_MAX),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (coords && isValidLat(coords.lat) && isValidLng(coords.lng)) {
    payload.lat = coords.lat;
    payload.lng = coords.lng;
  }
  if (metadata) {
    if (metadata.triggerSource) payload.triggerSource = metadata.triggerSource;
    if (typeof metadata.isTestEvent === 'boolean') payload.isTestEvent = metadata.isTestEvent;
    if (typeof metadata.peakAccelMs2 === 'number' && Number.isFinite(metadata.peakAccelMs2)) {
      payload.peakAccelMs2 = Math.min(500, Math.max(0, Number(metadata.peakAccelMs2.toFixed(2))));
    }
    if (typeof metadata.peakGyroDegPerSec === 'number' && Number.isFinite(metadata.peakGyroDegPerSec)) {
      payload.peakGyroDegPerSec = Math.min(2000, Math.max(0, Number(metadata.peakGyroDegPerSec.toFixed(1))));
    }
    if (typeof metadata.signalsTriggered === 'string') {
      payload.signalsTriggered = clampStr(metadata.signalsTriggered, 160);
    }
    if (metadata.sensorConfidence) payload.sensorConfidence = metadata.sensorConfidence;
  }

  try {
    await setDoc(ref, payload);
    const snap = await getDoc(ref);
    return { id: ref.id, ...(snap.data() as Omit<EmergencyEvent, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function activateEmergencyEvent(
  uid: string,
  emergencyId: string,
  coords: { lat: number; lng: number } | null,
  notes: string
): Promise<void> {
  const path = `users/${uid}/emergencies/${emergencyId}`;
  const payload: Record<string, unknown> = {
    status: 'active',
    notes: clampStr(notes, LIMITS.EMERGENCY_NOTES_MAX),
    updatedAt: serverTimestamp(),
  };
  if (coords && isValidLat(coords.lat) && isValidLng(coords.lng)) {
    payload.lat = coords.lat;
    payload.lng = coords.lng;
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'emergencies', emergencyId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeEmergencyEvent(
  uid: string,
  emergencyId: string,
  outcome: 'cancelled_false_alarm' | 'resolved',
  notes: string
): Promise<void> {
  const path = `users/${uid}/emergencies/${emergencyId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'emergencies', emergencyId), {
      status: outcome,
      notes: clampStr(notes, LIMITS.EMERGENCY_NOTES_MAX),
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
