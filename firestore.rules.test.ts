/**
 * Security Rules Specification Verification (Dirty Dozen checklist)
 * Intended for execution with @firebase/rules-unit-testing against local emulator.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Shadow field on UserProfile create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Identity spoofing on UserProfile create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email write', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-user PII read', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Oversized RiskZone ID poisoning', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Client-forged Journey startedAt timestamp', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Self-verifying RiskZone on create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Mutating RiskZone.verified on update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Value poisoning on Journey lastRiskStatus', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Terminal state reopen on completed Journey', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Terminal state reopen on cancelled EmergencyEvent', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Blanket list scrape on RiskZones', expected: 'PERMISSION_DENIED' },
] as const;
