import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  BloodType,
  EmergencyContact,
  QrContactSummary,
  QrProfile,
  ResponderRecord,
  UserProfile,
} from '../types/models';
import { clampStr, ID_PATTERN, LIMITS } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export const QR_TOKEN_PATTERN = /^qr_[a-f0-9]{48}$/;

/** Generates a 192-bit cryptographically random non-guessable QR token (never encodes PII or UID). */
export function generateSecureQrToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `qr_${hex}`;
}

export function extractQrTokenFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (QR_TOKEN_PATTERN.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/\/responder\/(qr_[a-f0-9]{48})\/?$/);
    if (match && QR_TOKEN_PATTERN.test(match[1])) {
      return match[1];
    }
  } catch {
    const match = trimmed.match(/(qr_[a-f0-9]{48})/);
    if (match && QR_TOKEN_PATTERN.test(match[1])) {
      return match[1];
    }
  }
  return null;
}

export function buildQrProfileUrl(token: string): string {
  return `${window.location.origin}/responder/${token}`;
}

export async function checkIsResponderUser(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'responders', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function listResponders(): Promise<ResponderRecord[]> {
  const path = 'responders';
  try {
    const snap = await getDocs(query(collection(db, 'responders'), limit(100)));
    return snap.docs.map((d) => d.data() as ResponderRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function grantResponderRole(
  adminUid: string,
  targetUid: string,
  organization: string
): Promise<void> {
  const cleanUid = targetUid.trim();
  const cleanOrg = clampStr(organization, 120);
  if (!ID_PATTERN.test(cleanUid) || cleanUid.length > 128) {
    throw new Error('Enter a valid Firebase User UID (letters, numbers, hyphens, underscores).');
  }
  if (cleanOrg.length < 2) {
    throw new Error('Enter the responder organization name (at least 2 characters).');
  }
  const path = `responders/${cleanUid}`;
  try {
    await setDoc(doc(db, 'responders', cleanUid), {
      uid: cleanUid,
      role: 'responder',
      organization: cleanOrg,
      grantedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeResponderRole(targetUid: string): Promise<void> {
  const path = `responders/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'responders', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface QrVisibilityOptions {
  enabled: boolean;
  consentAccepted: boolean;
  showName: boolean;
  showContacts: boolean;
  showBloodGroup: boolean;
  showMedicalAlerts: boolean;
  showVehicleDetails: boolean;
}

function buildAlertsString(profile: UserProfile | null): string {
  if (!profile) return '';
  const parts: string[] = [];
  if (profile.allergies?.trim()) parts.push(`Allergies: ${profile.allergies.trim()}`);
  if (profile.medicalNotes?.trim()) parts.push(profile.medicalNotes.trim());
  return clampStr(parts.join(' · '), 850);
}

function sanitizeContactsForQr(
  contacts: EmergencyContact[],
  allowShare: boolean
): QrContactSummary[] {
  if (!allowShare) return [];
  return contacts.slice(0, 10).map((c) => ({
    name: clampStr(c.name, LIMITS.NAME_MAX),
    phone: clampStr(c.phone, LIMITS.PHONE_MAX),
    relationship: clampStr(c.relationship, LIMITS.RELATIONSHIP_MAX),
    isPrimary: Boolean(c.isPrimary),
  }));
}

export async function getOwnQrProfile(uid: string): Promise<QrProfile | null> {
  const path = 'qrProfiles';
  try {
    const q = query(collection(db, 'qrProfiles'), where('ownerId', '==', uid), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data() as QrProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getQrProfileByToken(token: string): Promise<QrProfile | null> {
  if (!QR_TOKEN_PATTERN.test(token)) {
    return null;
  }
  const path = `qrProfiles/${token}`;
  try {
    const snap = await getDoc(doc(db, 'qrProfiles', token));
    if (!snap.exists()) return null;
    return snap.data() as QrProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveQrProfile(
  uid: string,
  token: string,
  isNew: boolean,
  options: QrVisibilityOptions,
  profile: UserProfile | null,
  contacts: EmergencyContact[]
): Promise<QrProfile> {
  if (!QR_TOKEN_PATTERN.test(token)) {
    throw new Error('Invalid secure QR token.');
  }

  const bloodGroup: BloodType =
    options.showBloodGroup && profile?.bloodType ? profile.bloodType : '';
  const payload = {
    token,
    ownerId: uid,
    enabled: Boolean(options.enabled && options.consentAccepted),
    consentAccepted: Boolean(options.consentAccepted),
    showName: Boolean(options.showName),
    displayName: options.showName ? clampStr(profile?.name || '', LIMITS.NAME_MAX) : '',
    showContacts: Boolean(options.showContacts),
    contacts: sanitizeContactsForQr(
      contacts,
      Boolean(options.showContacts && profile?.contactsShareConsent === true)
    ),
    showBloodGroup: Boolean(options.showBloodGroup),
    bloodGroup,
    showMedicalAlerts: Boolean(options.showMedicalAlerts),
    medicalAlerts: options.showMedicalAlerts ? buildAlertsString(profile) : '',
    showVehicleDetails: Boolean(options.showVehicleDetails),
    vehicleMakeModel: options.showVehicleDetails
      ? clampStr(profile?.vehicleMakeModel || '', 100)
      : '',
    vehiclePlate: options.showVehicleDetails
      ? clampStr(profile?.vehiclePlate || '', 30)
      : '',
    vehicleColor: options.showVehicleDetails
      ? clampStr(profile?.vehicleColor || '', 40)
      : '',
    updatedAt: serverTimestamp(),
  };

  const ref = doc(db, 'qrProfiles', token);
  const path = `qrProfiles/${token}`;
  try {
    if (isNew) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      const { token: _t, ownerId: _o, ...updates } = payload;
      await updateDoc(ref, updates);
    }
    const saved = await getDoc(ref);
    return saved.data() as QrProfile;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function rotateQrProfileToken(
  uid: string,
  oldToken: string | null,
  options: QrVisibilityOptions,
  profile: UserProfile | null,
  contacts: EmergencyContact[]
): Promise<QrProfile> {
  const newToken = generateSecureQrToken();
  const created = await saveQrProfile(uid, newToken, true, options, profile, contacts);
  if (oldToken && QR_TOKEN_PATTERN.test(oldToken) && oldToken !== newToken) {
    try {
      await deleteDoc(doc(db, 'qrProfiles', oldToken));
    } catch {
      // Ignore cleanup errors if already removed
    }
  }
  return created;
}

export async function deleteQrProfile(token: string): Promise<void> {
  if (!QR_TOKEN_PATTERN.test(token)) return;
  const path = `qrProfiles/${token}`;
  try {
    await deleteDoc(doc(db, 'qrProfiles', token));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
