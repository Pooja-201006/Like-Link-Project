import type { Timestamp } from 'firebase/firestore';

export type BloodType = '' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'Unknown';

export type RiskStatus = 'safe' | 'warning' | 'emergency';

export type RiskCategory =
  | 'accident_prone'
  | 'dangerous_curve'
  | 'narrow_road'
  | 'poor_road_condition'
  | 'school_zone'
  | 'hospital_zone'
  | 'highway_junction'
  | 'pedestrian_crossing';

export type RiskSeverity = 'high' | 'moderate' | 'caution' | 'safe';

export type RoadGeometryType =
  | 'none'
  | 'sharp_curve'
  | 'junction'
  | 'road_bend'
  | 'narrow_road'
  | 'steep_slope';

export type SpeedSource = 'gps_sensor' | 'gps_delta' | 'unavailable';

export type JourneyStatus = 'active' | 'completed';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  bloodType?: BloodType;
  allergies?: string;
  medicalNotes?: string;
  vehicleMakeModel?: string;
  vehiclePlate?: string;
  vehicleColor?: string;
  contactsShareConsent?: boolean;
  locationConsent: boolean;
  fcmEnabled: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ResponderRecord {
  uid: string;
  role: 'responder';
  organization: string;
  grantedBy: string;
  createdAt: Timestamp;
}

export interface QrContactSummary {
  name: string;
  phone: string;
  relationship: string;
  isPrimary: boolean;
}

export interface QrProfile {
  token: string;
  ownerId: string;
  enabled: boolean;
  consentAccepted: boolean;
  showName: boolean;
  displayName: string;
  showContacts: boolean;
  contacts: QrContactSummary[];
  showBloodGroup: boolean;
  bloodGroup: BloodType;
  showMedicalAlerts: boolean;
  medicalAlerts: string;
  showVehicleDetails: boolean;
  vehicleMakeModel: string;
  vehiclePlate: string;
  vehicleColor: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EmergencyContact {
  id: string;
  userId: string;
  name: string;
  phone: string;
  relationship: string;
  isPrimary: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Journey {
  id: string;
  userId: string;
  status: JourneyStatus;
  startLat: number;
  startLng: number;
  endLat?: number;
  endLng?: number;
  lastRiskStatus: RiskStatus;
  startedAt: Timestamp;
  endedAt?: Timestamp;
  updatedAt: Timestamp;
}

export type EmergencyStatus = 'countdown' | 'active' | 'cancelled_false_alarm' | 'resolved';

export type EmergencyTriggerSource = 'manual_sos' | 'crash_detection' | 'test_crash_detection';

export type SensorConfidence = 'multi_sensor' | 'accelerometer_only' | 'simulated' | 'manual';

export interface EmergencyEvent {
  id: string;
  userId: string;
  status: EmergencyStatus;
  lat?: number;
  lng?: number;
  notes: string;
  triggerSource?: EmergencyTriggerSource;
  isTestEvent?: boolean;
  peakAccelMs2?: number;
  peakGyroDegPerSec?: number;
  signalsTriggered?: string;
  sensorConfidence?: SensorConfidence;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  resolvedAt?: Timestamp;
}

export interface CrashDetectionConfig {
  enabled: boolean;
  accelThresholdMs2: number;
  gyroThresholdDegPerSec: number;
  countdownSeconds: number;
  alarmSoundEnabled: boolean;
  requireMultipleSignals: boolean;
}

export interface CrashDetectionEvent {
  detectedAtIso: string;
  isTest: boolean;
  peakAccelMs2: number;
  peakGyroDegPerSec: number;
  signalsTriggered: string[];
  sensorConfidence: SensorConfidence;
  gpsLat: number | null;
  gpsLng: number | null;
}

export interface RiskZone {
  id: string;
  createdBy: string;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  locationLabel: string;
  description: string;
  sourceInfo: string;
  recommendedSpeedKmh: number | null;
  speedDataVerified: boolean;
  geometryType: RoadGeometryType;
  geometryIsDemo: boolean;
  isDemo: boolean;
  lat: number;
  lng: number;
  verified: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface GpsPosition {
  lat: number;
  lng: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  timestamp: number;
}

export interface WeatherData {
  lat: number;
  lng: number;
  source: 'Open-Meteo' | 'OpenWeatherMap';
  condition: string;
  weatherCode: number | null;
  temperatureC: number | null;
  rainfallMm: number | null;
  windSpeedKmh: number | null;
  visibilityMeters: number | null;
  rainProbabilityPct: number | null;
  isHeavyRain: boolean;
  isRaining: boolean;
  isFog: boolean;
  isThunderstorm: boolean;
  isStrongWind: boolean;
  observedAt: string | null;
  updatedAt: string;
  cached?: boolean;
}

export type WeatherFetchStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

export type WeatherWarningType =
  | 'heavy_rain'
  | 'fog'
  | 'strong_wind'
  | 'rain'
  | 'low_visibility';

export interface WeatherWarning {
  type: WeatherWarningType;
  severity: 'high' | 'moderate' | 'caution';
  headline: string;
  message: string;
}

export type CombinedCautionLevel = 'safe' | 'caution' | 'high' | 'emergency';

export type VolunteerVerificationStatus = 'pending' | 'verified' | 'rejected' | 'revoked';

export type VolunteerAvailabilityStatus =
  | 'available'
  | 'unavailable'
  | 'request_received'
  | 'accepted'
  | 'en_route'
  | 'arrived'
  | 'completed';

export interface VolunteerProfile {
  uid: string;
  name: string;
  phone: string;
  bio: string;
  firstAidTraining: string;
  certificationId: string;
  hasFirstAidTraining: boolean;
  verificationStatus: VolunteerVerificationStatus;
  authorized: boolean;
  isTestVolunteer: boolean;
  availability: VolunteerAvailabilityStatus;
  locationConsent: boolean;
  lat?: number;
  lng?: number;
  fcmToken?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VolunteerDirectoryEntry {
  uid: string;
  name: string;
  trainingLabel: string;
  hasFirstAidTraining: boolean;
  verificationStatus: 'verified' | 'revoked';
  authorized: boolean;
  isTestVolunteer: boolean;
  availability: VolunteerAvailabilityStatus;
  locationConsent: boolean;
  lat?: number;
  lng?: number;
  updatedAt: Timestamp;
}

export type DispatchIncidentStatus = 'open' | 'active' | 'resolved' | 'cancelled';

export type DispatchTriggerSource =
  | 'manual_sos'
  | 'crash_detection'
  | 'test_crash_detection'
  | 'rescuemesh_test';

export type DispatchFcmStatus = 'pending' | 'sent' | 'not_configured' | 'no_tokens' | 'failed';

export interface DispatchIncident {
  incidentId: string;
  ownerId: string;
  status: DispatchIncidentStatus;
  lat: number;
  lng: number;
  radiusKm: number;
  isTestEvent: boolean;
  triggerSource: DispatchTriggerSource;
  emergencyEventId?: string;
  fcmStatus: DispatchFcmStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  resolvedAt?: Timestamp;
}

export type DispatchResponseStatus =
  | 'request_received'
  | 'accepted'
  | 'declined'
  | 'en_route'
  | 'arrived'
  | 'completed';

export type DispatchResponseFcmStatus = 'pending' | 'sent' | 'not_configured' | 'no_token' | 'failed';

export interface DispatchResponse {
  responseId: string;
  incidentId: string;
  incidentOwnerId: string;
  volunteerId: string;
  volunteerName: string;
  trainingLabel: string;
  isTestVolunteer: boolean;
  isTestIncident: boolean;
  distanceKm: number;
  incidentLat: number;
  incidentLng: number;
  status: DispatchResponseStatus;
  fcmDeliveryStatus: DispatchResponseFcmStatus;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AmbulanceOperatorRecord {
  uid: string;
  role: 'ambulance_operator';
  organization: string;
  grantedBy: string;
  createdAt: Timestamp;
}

export interface HospitalAdminRecord {
  uid: string;
  role: 'hospital_admin';
  hospitalId: string;
  organization: string;
  grantedBy: string;
  createdAt: Timestamp;
}

export type AmbulanceAvailability =
  | 'available'
  | 'requested'
  | 'assigned'
  | 'en_route'
  | 'arrived'
  | 'completed'
  | 'offline';

export type AmbulanceRequestStatus = 'none' | 'pending' | 'accepted' | 'rejected';

export interface AmbulanceUnit {
  ambulanceId: string;
  operatorId: string;
  driverName: string;
  driverCallsign: string;
  availability: AmbulanceAvailability;
  requestStatus: AmbulanceRequestStatus;
  lat: number;
  lng: number;
  assignedIncidentId: string;
  assignedOwnerId: string;
  incidentLat?: number | null;
  incidentLng?: number | null;
  destinationHospitalId: string;
  destinationName: string;
  etaMinutes?: number | null;
  requestedAt?: Timestamp | null;
  acceptedAt?: Timestamp | null;
  arrivedAt?: Timestamp | null;
  isSimulated: boolean;
  isDemo: boolean;
  updatedAt: Timestamp;
}

export interface HospitalRecord {
  hospitalId: string;
  name: string;
  locationLabel: string;
  lat: number;
  lng: number;
  emergencyDeptAvailable: boolean;
  traumaCareAvailable: boolean;
  icuAvailable: boolean;
  icuBedsReported?: number | null;
  traumaTeamAvailable: boolean;
  contactPhone: string;
  contactEmail: string;
  isSampleData: boolean;
  availabilityIsSimulated: boolean;
  dataSourceLabel: string;
  lastUpdatedBy: string;
  updatedAt: Timestamp;
}

export interface UserDirectoryEntry {
  uid: string;
  locationConsent: boolean;
  hasVehicle: boolean;
  registeredAt: Timestamp;
  updatedAt: Timestamp;
}

export type RoadHazardStatus = 'open' | 'investigating' | 'resolved' | 'dismissed';

export interface RoadHazard {
  hazardId: string;
  reportedBy: string;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  locationLabel: string;
  description: string;
  lat: number;
  lng: number;
  status: RoadHazardStatus;
  weatherRelated: boolean;
  sourceInfo: string;
  isDemo: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WeatherRiskReport {
  reportId: string;
  reportedBy: string;
  locationLabel: string;
  lat: number;
  lng: number;
  condition: string;
  severity: 'high' | 'moderate' | 'caution';
  rainfallMm?: number | null;
  windSpeedKmh?: number | null;
  visibilityMeters?: number | null;
  source: string;
  summary: string;
  isDemo: boolean;
  createdAt: Timestamp;
}
