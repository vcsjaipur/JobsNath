/**
 * Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Target ruleset: firestore.rules
 */
export interface DirtyDozenCase {
  id: string;
  description: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    description: 'Self-Verify NMC Spoof on Candidate creation',
    collection: 'candidates/user_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { uid: 'user_1', nmcVerificationStatus: 'verified', hasResume: true },
  },
  {
    id: 'DD-02',
    description: 'Apply without mandatory resume',
    collection: 'applications/app_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { candidateId: 'user_no_resume', resumeSummaryText: 'short' },
  },
  {
    id: 'DD-03',
    description: 'Blanket candidate list scrape by non-admin',
    collection: 'candidates',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 'DD-04',
    description: 'PII cross-read of another candidate profile',
    collection: 'candidates/user_2',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 'DD-05',
    description: 'Shadow field injection on MedicalJob create',
    collection: 'jobs/job_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { employerId: 'emp_1', isFeatured: true },
  },
  {
    id: 'DD-06',
    description: 'Spoofed employer posting job without EmployerProfile',
    collection: 'jobs/job_2',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { employerId: 'unregistered_user', status: 'active' },
  },
  {
    id: 'DD-07',
    description: 'Candidate forging application status to offered',
    collection: 'applications/app_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { status: 'offered' },
  },
  {
    id: 'DD-08',
    description: 'Re-opening terminal offered application by employer',
    collection: 'applications/app_offered',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { status: 'submitted' },
  },
  {
    id: 'DD-09',
    description: 'Wrong employer attempting to read another hospital applications',
    collection: 'applications',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { employerId: 'emp_other' },
  },
  {
    id: 'DD-10',
    description: 'ID Poisoning with invalid characters or >128 length',
    collection: 'jobs/invalid$id!with@chars',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 'DD-11',
    description: 'Timestamp forgery with client backdated createdAt',
    collection: 'jobs/job_3',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-12',
    description: 'Unverified email spoofing admin account',
    collection: 'candidates/user_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { nmcVerificationStatus: 'verified' },
  },
];
