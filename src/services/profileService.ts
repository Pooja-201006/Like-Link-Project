import {
  collection,
  deleteDoc,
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
import type { BloodType, EmergencyContact, UserProfile } from '../types/models';
import { clampStr, LIMITS } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncUserDirectoryEntry(
  uid: string,
  meta: { locationConsent: boolean; hasVehicle: boolean }
): Promise<void> {
  const ref = doc(db, 'userDirectory', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        locationConsent: Boolean(meta.locationConsent),
        hasVehicle: Boolean(meta.hasVehicle),
        registeredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as { locationConsent?: boolean; hasVehicle?: boolean };
      if (
        existing.locationConsent !== Boolean(meta.locationConsent) ||
        existing.hasVehicle !== Boolean(meta.hasVehicle)
      ) {
        await updateDoc(ref, {
          locationConsent: Boolean(meta.locationConsent),
          hasVehicle: Boolean(meta.hasVehicle),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-fatal: do not block user profile load if registry sync fails
  }
}

export async function ensureUserProfile(input: {
  uid: string;
  name: string;
  email: string;
}): Promise<UserProfile> {
  const existing = await fetchUserProfile(input.uid);
  if (existing) return existing;

  const path = `users/${input.uid}`;
  const payload = {
    uid: input.uid,
    name: clampStr(input.name || 'LIFE LINK Driver', LIMITS.NAME_MAX) || 'LIFE LINK Driver',
    email: clampStr(input.email || '', LIMITS.EMAIL_MAX),
    phone: '',
    bloodType: '' as BloodType,
    allergies: '',
    medicalNotes: '',
    locationConsent: false,
    fcmEnabled: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', input.uid), payload);
    const created = await getDoc(doc(db, 'users', input.uid));
    void syncUserDirectoryEntry(input.uid, { locationConsent: false, hasVehicle: false });
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    name?: string;
    phone?: string;
    bloodType?: BloodType;
    allergies?: string;
    medicalNotes?: string;
    vehicleMakeModel?: string;
    vehiclePlate?: string;
    vehicleColor?: string;
    contactsShareConsent?: boolean;
    locationConsent?: boolean;
    fcmEnabled?: boolean;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.name !== undefined) {
    const name = clampStr(updates.name, LIMITS.NAME_MAX);
    if (name.length < LIMITS.NAME_MIN) {
      throw new Error('Name cannot be empty.');
    }
    payload.name = name;
  }
  if (updates.phone !== undefined) payload.phone = clampStr(updates.phone, LIMITS.PHONE_MAX);
  if (updates.bloodType !== undefined) payload.bloodType = updates.bloodType;
  if (updates.allergies !== undefined) payload.allergies = clampStr(updates.allergies, LIMITS.ALLERGIES_MAX);
  if (updates.medicalNotes !== undefined) payload.medicalNotes = clampStr(updates.medicalNotes, LIMITS.MEDICAL_NOTES_MAX);
  if (updates.vehicleMakeModel !== undefined) payload.vehicleMakeModel = clampStr(updates.vehicleMakeModel, 100);
  if (updates.vehiclePlate !== undefined) payload.vehiclePlate = clampStr(updates.vehiclePlate, 30);
  if (updates.vehicleColor !== undefined) payload.vehicleColor = clampStr(updates.vehicleColor, 40);
  if (updates.contactsShareConsent !== undefined) payload.contactsShareConsent = Boolean(updates.contactsShareConsent);
  if (updates.locationConsent !== undefined) payload.locationConsent = Boolean(updates.locationConsent);
  if (updates.fcmEnabled !== undefined) payload.fcmEnabled = Boolean(updates.fcmEnabled);

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listEmergencyContacts(uid: string): Promise<EmergencyContact[]> {
  const path = `users/${uid}/emergencyContacts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'emergencyContacts'),
      where('userId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyContact, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addEmergencyContact(
  uid: string,
  input: { name: string; phone: string; relationship: string; isPrimary: boolean }
): Promise<EmergencyContact> {
  const name = clampStr(input.name, LIMITS.NAME_MAX);
  const phone = clampStr(input.phone, LIMITS.PHONE_MAX);
  const relationship = clampStr(input.relationship, LIMITS.RELATIONSHIP_MAX);

  if (name.length < LIMITS.NAME_MIN) throw new Error('Contact name is required.');
  if (phone.length < LIMITS.PHONE_MIN) throw new Error('Enter a valid phone number.');

  const ref = doc(collection(db, 'users', uid, 'emergencyContacts'));
  const path = `users/${uid}/emergencyContacts/${ref.id}`;
  try {
    await setDoc(ref, {
      userId: uid,
      name,
      phone,
      relationship,
      isPrimary: Boolean(input.isPrimary),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const saved = await getDoc(ref);
    return { id: ref.id, ...(saved.data() as Omit<EmergencyContact, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmergencyContact(
  uid: string,
  contactId: string,
  input: { name: string; phone: string; relationship: string; isPrimary: boolean }
): Promise<EmergencyContact> {
  const name = clampStr(input.name, LIMITS.NAME_MAX);
  const phone = clampStr(input.phone, LIMITS.PHONE_MAX);
  const relationship = clampStr(input.relationship, LIMITS.RELATIONSHIP_MAX);

  if (name.length < LIMITS.NAME_MIN) throw new Error('Contact name is required.');
  if (phone.length < LIMITS.PHONE_MIN) throw new Error('Enter a valid phone number.');

  const ref = doc(db, 'users', uid, 'emergencyContacts', contactId);
  const path = `users/${uid}/emergencyContacts/${contactId}`;
  try {
    await updateDoc(ref, {
      name,
      phone,
      relationship,
      isPrimary: Boolean(input.isPrimary),
      updatedAt: serverTimestamp(),
    });
    const saved = await getDoc(ref);
    return { id: contactId, ...(saved.data() as Omit<EmergencyContact, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeEmergencyContact(uid: string, contactId: string): Promise<void> {
  const path = `users/${uid}/emergencyContacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'emergencyContacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
