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
import type { Journey, RiskStatus } from '../types/models';
import { isValidLat, isValidLng } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function listJourneys(uid: string, maxItems = 15): Promise<Journey[]> {
  const path = `users/${uid}/journeys`;
  try {
    const q = query(
      collection(db, 'users', uid, 'journeys'),
      where('userId', '==', uid),
      orderBy('startedAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Journey, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function startJourney(
  uid: string,
  coords: { lat: number; lng: number },
  initialRisk: RiskStatus
): Promise<Journey> {
  if (!isValidLat(coords.lat) || !isValidLng(coords.lng)) {
    throw new Error('Valid GPS coordinates are required to start a journey.');
  }
  const ref = doc(collection(db, 'users', uid, 'journeys'));
  const path = `users/${uid}/journeys/${ref.id}`;
  try {
    await setDoc(ref, {
      userId: uid,
      status: 'active',
      startLat: coords.lat,
      startLng: coords.lng,
      lastRiskStatus: initialRisk,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(ref);
    return { id: ref.id, ...(snap.data() as Omit<Journey, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function stopJourney(
  uid: string,
  journeyId: string,
  coords: { lat: number; lng: number },
  finalRisk: RiskStatus
): Promise<void> {
  const path = `users/${uid}/journeys/${journeyId}`;
  const payload: Record<string, unknown> = {
    status: 'completed',
    lastRiskStatus: finalRisk,
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (isValidLat(coords.lat) && isValidLng(coords.lng)) {
    payload.endLat = coords.lat;
    payload.endLng = coords.lng;
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'journeys', journeyId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
