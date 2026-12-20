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
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AmbulanceAvailability,
  AmbulanceOperatorRecord,
  AmbulanceUnit,
  HospitalAdminRecord,
  HospitalRecord,
} from '../types/models';
import { distanceKm } from '../utils/geo';
import { estimateTravelMinutes } from '../utils/hospitalMatcher';
import { clampStr, ID_PATTERN, isValidLat, isValidLng } from '../utils/validation';
import { db, handleFirestoreError, OperationType } from './firebase';

export const AMBULANCE_STATUS_META: Record<
  AmbulanceAvailability,
  { label: string; textClass: string; pinColor: string }
> = {
  available: { label: 'Available', textClass: 'text-[#16A34A]', pinColor: '#16A34A' },
  requested: { label: 'Request Pending', textClass: 'text-[#EA580C]', pinColor: '#EA580C' },
  assigned: { label: 'Assigned', textClass: 'text-[#0B192C]', pinColor: '#0B192C' },
  en_route: { label: 'En Route', textClass: 'text-[#DC2626]', pinColor: '#DC2626' },
  arrived: { label: 'Arrived', textClass: 'text-[#16A34A]', pinColor: '#16A34A' },
  completed: { label: 'Completed', textClass: 'text-slate-600', pinColor: '#475569' },
  offline: { label: 'Offline', textClass: 'text-slate-400', pinColor: '#94A3B8' },
};

export async function checkIsAmbulanceOperator(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'ambulanceOperators', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function getHospitalAdminHospitalId(uid: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'hospitalAdmins', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<HospitalAdminRecord>;
    return typeof data.hospitalId === 'string' ? data.hospitalId : null;
  } catch {
    return null;
  }
}

export async function listAmbulanceOperators(): Promise<AmbulanceOperatorRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ambulanceOperators'), limit(100)));
    return snap.docs.map((d) => d.data() as AmbulanceOperatorRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ambulanceOperators');
  }
}

export async function grantAmbulanceOperator(
  adminUid: string,
  targetUid: string,
  organization: string
): Promise<void> {
  const cleanUid = targetUid.trim();
  const cleanOrg = clampStr(organization, 120);
  if (!ID_PATTERN.test(cleanUid) || cleanUid.length > 128) {
    throw new Error('Enter a valid Firebase User UID.');
  }
  if (cleanOrg.length < 2) throw new Error('Enter the ambulance service organization name.');
  try {
    await setDoc(doc(db, 'ambulanceOperators', cleanUid), {
      uid: cleanUid,
      role: 'ambulance_operator',
      organization: cleanOrg,
      grantedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `ambulanceOperators/${cleanUid}`);
  }
}

export async function revokeAmbulanceOperator(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'ambulanceOperators', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ambulanceOperators/${targetUid}`);
  }
}

export async function listHospitalAdmins(): Promise<HospitalAdminRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'hospitalAdmins'), limit(100)));
    return snap.docs.map((d) => d.data() as HospitalAdminRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'hospitalAdmins');
  }
}

export async function grantHospitalAdmin(
  adminUid: string,
  targetUid: string,
  hospitalId: string,
  organization: string
): Promise<void> {
  const cleanUid = targetUid.trim();
  const cleanHosp = hospitalId.trim();
  const cleanOrg = clampStr(organization, 120);
  if (!ID_PATTERN.test(cleanUid) || cleanUid.length > 128) {
    throw new Error('Enter a valid Firebase User UID.');
  }
  if (!ID_PATTERN.test(cleanHosp) || cleanHosp.length > 128) {
    throw new Error('Select a valid hospital.');
  }
  if (cleanOrg.length < 2) throw new Error('Enter the hospital/department name.');
  try {
    await setDoc(doc(db, 'hospitalAdmins', cleanUid), {
      uid: cleanUid,
      role: 'hospital_admin',
      hospitalId: cleanHosp,
      organization: cleanOrg,
      grantedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `hospitalAdmins/${cleanUid}`);
  }
}

export async function revokeHospitalAdmin(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'hospitalAdmins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `hospitalAdmins/${targetUid}`);
  }
}

export function subscribeAmbulances(
  onData: (units: AmbulanceUnit[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  const q = query(collection(db, 'ambulances'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const units = snap.docs
        .map((d) => d.data() as AmbulanceUnit)
        .sort((a, b) => a.ambulanceId.localeCompare(b.ambulanceId));
      onData(units);
    },
    (err) => onError(err.message)
  );
}

export function subscribeHospitals(
  onData: (hospitals: HospitalRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  const q = query(collection(db, 'hospitals'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as HospitalRecord)
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => onError(err.message)
  );
}

export async function seedDemoAmbulances(
  adminUid: string,
  baseLat: number,
  baseLng: number
): Promise<number> {
  const units = [
    {
      ambulanceId: 'DEMO-AMB-101',
      driverName: 'Kiran Verma (DEMO)',
      driverCallsign: 'MEDIC-101-SIM',
      dLat: 0.018,
      dLng: -0.012,
    },
    {
      ambulanceId: 'DEMO-AMB-102',
      driverName: 'Priya Menon (DEMO)',
      driverCallsign: 'MEDIC-102-SIM',
      dLat: -0.022,
      dLng: 0.017,
    },
  ];

  let count = 0;
  for (const u of units) {
    const lat = Math.max(-89, Math.min(89, Number((baseLat + u.dLat).toFixed(5))));
    const lng = Math.max(-179, Math.min(179, Number((baseLng + u.dLng).toFixed(5))));
    const ref = doc(db, 'ambulances', u.ambulanceId);
    const snap = await getDoc(ref);
    const data = {
      ambulanceId: u.ambulanceId,
      operatorId: adminUid,
      driverName: u.driverName,
      driverCallsign: u.driverCallsign,
      availability: 'available' as AmbulanceAvailability,
      requestStatus: 'none' as const,
      lat,
      lng,
      assignedIncidentId: '',
      assignedOwnerId: '',
      incidentLat: null,
      incidentLng: null,
      destinationHospitalId: '',
      destinationName: '',
      etaMinutes: null,
      isSimulated: true,
      isDemo: true,
      updatedAt: serverTimestamp(),
    };
    try {
      if (snap.exists()) {
        await updateDoc(ref, data);
      } else {
        await setDoc(ref, data);
      }
      count += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `ambulances/${u.ambulanceId}`);
    }
  }
  return count;
}

export async function requestAmbulanceDispatch(input: {
  ambulance: AmbulanceUnit;
  ownerId: string;
  incidentId: string;
  incidentLat: number;
  incidentLng: number;
  destinationHospital?: HospitalRecord | null;
}): Promise<void> {
  if (!isValidLat(input.incidentLat) || !isValidLng(input.incidentLng)) {
    throw new Error('Valid GPS coordinates are required to request an ambulance.');
  }
  const dist = distanceKm(
    input.ambulance.lat,
    input.ambulance.lng,
    input.incidentLat,
    input.incidentLng
  );
  const etaMinutes = estimateTravelMinutes(dist);

  try {
    await updateDoc(doc(db, 'ambulances', input.ambulance.ambulanceId), {
      availability: 'requested',
      requestStatus: 'pending',
      assignedIncidentId: clampStr(input.incidentId || `sos_${Date.now()}`, 128),
      assignedOwnerId: input.ownerId,
      incidentLat: input.incidentLat,
      incidentLng: input.incidentLng,
      destinationHospitalId: input.destinationHospital?.hospitalId || '',
      destinationName: clampStr(input.destinationHospital?.name || '', 120),
      etaMinutes,
      requestedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `ambulances/${input.ambulance.ambulanceId}`);
  }
}

export async function respondToAmbulanceRequest(
  ambulance: AmbulanceUnit,
  decision: 'accept' | 'reject'
): Promise<void> {
  const path = `ambulances/${ambulance.ambulanceId}`;
  try {
    if (decision === 'accept') {
      await updateDoc(doc(db, 'ambulances', ambulance.ambulanceId), {
        availability: 'assigned',
        requestStatus: 'accepted',
        acceptedAt: serverTimestamp(),
        arrivedAt: null,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'ambulances', ambulance.ambulanceId), {
        availability: 'available',
        requestStatus: 'rejected',
        assignedIncidentId: '',
        assignedOwnerId: '',
        incidentLat: null,
        incidentLng: null,
        etaMinutes: null,
        requestedAt: null,
        acceptedAt: null,
        arrivedAt: null,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAmbulanceStatusAndLocation(
  ambulanceId: string,
  patch: {
    availability?: AmbulanceAvailability;
    lat?: number;
    lng?: number;
    etaMinutes?: number | null;
    destinationHospitalId?: string;
    destinationName?: string;
    clearAssignment?: boolean;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.availability) {
    payload.availability = patch.availability;
    if (patch.availability === 'arrived') {
      payload.arrivedAt = serverTimestamp();
    }
  }
  if (typeof patch.lat === 'number' && isValidLat(patch.lat)) payload.lat = patch.lat;
  if (typeof patch.lng === 'number' && isValidLng(patch.lng)) payload.lng = patch.lng;
  if (patch.etaMinutes !== undefined) {
    payload.etaMinutes =
      patch.etaMinutes === null
        ? null
        : Math.min(600, Math.max(0, Math.round(patch.etaMinutes)));
  }
  if (patch.destinationHospitalId !== undefined) {
    payload.destinationHospitalId = clampStr(patch.destinationHospitalId, 128);
  }
  if (patch.destinationName !== undefined) {
    payload.destinationName = clampStr(patch.destinationName, 120);
  }
  if (patch.clearAssignment) {
    payload.availability = 'available';
    payload.requestStatus = 'none';
    payload.assignedIncidentId = '';
    payload.assignedOwnerId = '';
    payload.incidentLat = null;
    payload.incidentLng = null;
    payload.destinationHospitalId = '';
    payload.destinationName = '';
    payload.etaMinutes = null;
    payload.requestedAt = null;
    payload.acceptedAt = null;
    payload.arrivedAt = null;
  }

  try {
    await updateDoc(doc(db, 'ambulances', ambulanceId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `ambulances/${ambulanceId}`);
  }
}

export async function seedSampleHospitals(
  adminUid: string,
  baseLat: number,
  baseLng: number
): Promise<number> {
  const samples = [
    {
      hospitalId: 'sample_hosp_apex_01',
      name: 'Apex Trauma & Medical Center (SAMPLE)',
      locationLabel: 'DEMO DATA · North Corridor',
      dLat: 0.025,
      dLng: 0.015,
      emergencyDeptAvailable: true,
      traumaCareAvailable: true,
      icuAvailable: true,
      icuBedsReported: null,
      traumaTeamAvailable: true,
      contactPhone: '+1 555 0201',
      contactEmail: 'er-sample@example.invalid',
    },
    {
      hospitalId: 'sample_hosp_mercy_02',
      name: 'Mercy General Hospital (SAMPLE)',
      locationLabel: 'DEMO DATA · Central District',
      dLat: -0.014,
      dLng: -0.021,
      emergencyDeptAvailable: true,
      traumaCareAvailable: false,
      icuAvailable: true,
      icuBedsReported: null,
      traumaTeamAvailable: false,
      contactPhone: '+1 555 0202',
      contactEmail: 'desk-sample@example.invalid',
    },
    {
      hospitalId: 'sample_hosp_city_03',
      name: 'City Emergency & Ortho Institute (SAMPLE)',
      locationLabel: 'DEMO DATA · East Bypass',
      dLat: 0.012,
      dLng: 0.032,
      emergencyDeptAvailable: true,
      traumaCareAvailable: true,
      icuAvailable: false,
      icuBedsReported: null,
      traumaTeamAvailable: true,
      contactPhone: '+1 555 0203',
      contactEmail: 'trauma-sample@example.invalid',
    },
  ];

  let count = 0;
  for (const h of samples) {
    const lat = Math.max(-89, Math.min(89, Number((baseLat + h.dLat).toFixed(5))));
    const lng = Math.max(-179, Math.min(179, Number((baseLng + h.dLng).toFixed(5))));
    const ref = doc(db, 'hospitals', h.hospitalId);
    const snap = await getDoc(ref);
    const payload = {
      hospitalId: h.hospitalId,
      name: h.name,
      locationLabel: h.locationLabel,
      lat,
      lng,
      emergencyDeptAvailable: h.emergencyDeptAvailable,
      traumaCareAvailable: h.traumaCareAvailable,
      icuAvailable: h.icuAvailable,
      icuBedsReported: h.icuBedsReported,
      traumaTeamAvailable: h.traumaTeamAvailable,
      contactPhone: h.contactPhone,
      contactEmail: h.contactEmail,
      isSampleData: true,
      availabilityIsSimulated: true,
      dataSourceLabel: 'DEMO — Sample hospital record (simulated availability)',
      lastUpdatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };
    try {
      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, payload);
      }
      count += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `hospitals/${h.hospitalId}`);
    }
  }
  return count;
}

export async function updateHospitalReadiness(
  adminUid: string,
  hospitalId: string,
  updates: {
    emergencyDeptAvailable: boolean;
    traumaCareAvailable: boolean;
    icuAvailable: boolean;
    icuBedsReported: number | null;
    traumaTeamAvailable: boolean;
    contactPhone: string;
    contactEmail: string;
    availabilityIsSimulated: boolean;
    dataSourceLabel: string;
  }
): Promise<void> {
  const payload = {
    emergencyDeptAvailable: Boolean(updates.emergencyDeptAvailable),
    traumaCareAvailable: Boolean(updates.traumaCareAvailable),
    icuAvailable: Boolean(updates.icuAvailable),
    icuBedsReported:
      updates.icuBedsReported === null
        ? null
        : Math.min(5000, Math.max(0, Math.round(updates.icuBedsReported))),
    traumaTeamAvailable: Boolean(updates.traumaTeamAvailable),
    contactPhone: clampStr(updates.contactPhone, 40),
    contactEmail: clampStr(updates.contactEmail, 120),
    availabilityIsSimulated: Boolean(updates.availabilityIsSimulated),
    dataSourceLabel: clampStr(updates.dataSourceLabel, 180),
    lastUpdatedBy: adminUid,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'hospitals', hospitalId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `hospitals/${hospitalId}`);
  }
}

export async function deleteHospitalAdmin(hospitalId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'hospitals', hospitalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `hospitals/${hospitalId}`);
  }
}

export async function createHospitalRecord(
  adminUid: string,
  input: {
    name: string;
    locationLabel: string;
    lat: number;
    lng: number;
    contactPhone: string;
    contactEmail: string;
    emergencyDeptAvailable: boolean;
    traumaCareAvailable: boolean;
    icuAvailable: boolean;
    traumaTeamAvailable: boolean;
    isSampleData: boolean;
  }
): Promise<string> {
  const cleanName = clampStr(input.name, 120);
  if (cleanName.length < 2) throw new Error('Hospital name is required.');
  if (!isValidLat(input.lat) || !isValidLng(input.lng)) {
    throw new Error('Enter valid latitude and longitude.');
  }
  const ref = doc(collection(db, 'hospitals'));
  const hospitalId = ref.id;
  try {
    await setDoc(ref, {
      hospitalId,
      name: cleanName,
      locationLabel: clampStr(input.locationLabel, 180),
      lat: input.lat,
      lng: input.lng,
      emergencyDeptAvailable: Boolean(input.emergencyDeptAvailable),
      traumaCareAvailable: Boolean(input.traumaCareAvailable),
      icuAvailable: Boolean(input.icuAvailable),
      icuBedsReported: null,
      traumaTeamAvailable: Boolean(input.traumaTeamAvailable),
      contactPhone: clampStr(input.contactPhone, 40),
      contactEmail: clampStr(input.contactEmail, 120),
      isSampleData: Boolean(input.isSampleData),
      availabilityIsSimulated: Boolean(input.isSampleData),
      dataSourceLabel: input.isSampleData
        ? 'DEMO — Sample hospital record (simulated availability)'
        : 'Authorized admin entry (exact ICU bed count not reported)',
      lastUpdatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    return hospitalId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `hospitals/${hospitalId}`);
  }
}
