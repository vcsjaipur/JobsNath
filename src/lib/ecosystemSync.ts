import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  app as primaryApp,
  auth,
  db as primaryDb,
  handleFirestoreError,
  OperationType,
  primaryFirebaseConfig,
} from '../firebase';
import { mapOpsPortalJobToMedicalJob } from './opsPortalMapper';
import { JOBSNATH_PORTAL_TAGS } from './resumeGodamApi';
import { sanitizeStr } from './validation';
import type {
  CandidateProfile,
  ContactInquiry,
  EcosystemConfig,
  EcosystemQueryItem,
  EcosystemResumeItem,
  EmployerProfile,
  JobApplication,
  MedicalJob,
  RequirementRequest,
} from '../types';

export const DEFAULT_ECOSYSTEM_CONFIG: EcosystemConfig = {
  enabled: false,
  projectId: primaryFirebaseConfig.projectId,
  apiKey: primaryFirebaseConfig.apiKey,
  appId: primaryFirebaseConfig.appId,
  authDomain: primaryFirebaseConfig.authDomain,
  firestoreDatabaseId: 'ai-studio-remixremixvardhm-67eea69c-5947-4aa9-960a-36c84f86e3c5',
  jobsCollections: 'jobs',
  resumesCollections: 'resumes,candidates',
  queriesCollections: 'client_queries,inquiries',
  applicationsCollections: 'applications',
  syncJobsInbound: true,
  syncJobsOutbound: true,
  syncResumesOutbound: true,
  syncQueriesOutbound: true,
  updatedByUid: '',
};

const secondaryAppsCache = new Map<string, FirebaseApp>();
const ecosystemDbCache = new Map<string, Firestore>();

export function parseCollectionList(raw: string, fallback = 'jobs'): string[] {
  const items = (raw || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[a-zA-Z0-9_\-]{1,64}$/.test(s));
  return items.length > 0 ? Array.from(new Set(items)).slice(0, 5) : [fallback];
}

export function getSharedEcosystemDb(config: EcosystemConfig | null | undefined): Firestore | null {
  if (!config || !config.enabled) return null;
  const projectId = config.projectId.trim();
  const databaseId = config.firestoreDatabaseId.trim() || '(default)';
  if (!projectId) return null;

  if (
    projectId === primaryFirebaseConfig.projectId &&
    databaseId === primaryFirebaseConfig.firestoreDatabaseId
  ) {
    return primaryDb;
  }

  const cacheKey = `${projectId}::${databaseId}`;
  const cached = ecosystemDbCache.get(cacheKey);
  if (cached) return cached;

  try {
    if (projectId === primaryFirebaseConfig.projectId) {
      const sameProjectDb = getFirestore(primaryApp, databaseId);
      ecosystemDbCache.set(cacheKey, sameProjectDb);
      return sameProjectDb;
    }

    const appName = `vardhman-eco-${projectId}`;
    let secApp =
      secondaryAppsCache.get(appName) ||
      getApps().find((a) => a.name === appName);

    if (!secApp) {
      secApp = initializeApp(
        {
          apiKey: config.apiKey || primaryFirebaseConfig.apiKey,
          appId: config.appId || primaryFirebaseConfig.appId,
          authDomain: config.authDomain || `${projectId}.firebaseapp.com`,
          projectId,
        },
        appName
      );
      secondaryAppsCache.set(appName, secApp);
    }

    const secDb = getFirestore(secApp, databaseId);
    ecosystemDbCache.set(cacheKey, secDb);
    return secDb;
  } catch (err) {
    console.warn('Ecosystem Firestore init error:', err);
    return null;
  }
}

export async function loadEcosystemConfig(): Promise<EcosystemConfig | null> {
  const path = 'ecosystemConfig/shared';
  try {
    const snap = await getDoc(doc(primaryDb, 'ecosystemConfig', 'shared'));
    if (!snap.exists()) return null;
    return snap.data() as EcosystemConfig;
  } catch {
    // Public visitors may read only when enabled == true; silent fallback when not configured yet
    return null;
  }
}

export async function saveEcosystemConfig(
  uid: string,
  config: Omit<EcosystemConfig, 'updatedByUid' | 'updatedAt'>
): Promise<EcosystemConfig> {
  const path = 'ecosystemConfig/shared';
  const payload = {
    enabled: Boolean(config.enabled),
    projectId: sanitizeStr(config.projectId || primaryFirebaseConfig.projectId, 128),
    apiKey: sanitizeStr(config.apiKey || primaryFirebaseConfig.apiKey, 160),
    appId: sanitizeStr(config.appId || primaryFirebaseConfig.appId, 160),
    authDomain: sanitizeStr(config.authDomain || primaryFirebaseConfig.authDomain, 160),
    firestoreDatabaseId: sanitizeStr(config.firestoreDatabaseId || '(default)', 128),
    jobsCollections: sanitizeStr(config.jobsCollections || 'jobs', 200),
    resumesCollections: sanitizeStr(config.resumesCollections || 'resumes,candidates', 200),
    queriesCollections: sanitizeStr(config.queriesCollections || 'client_queries,inquiries', 200),
    applicationsCollections: sanitizeStr(config.applicationsCollections || 'applications', 200),
    syncJobsInbound: Boolean(config.syncJobsInbound),
    syncJobsOutbound: Boolean(config.syncJobsOutbound),
    syncResumesOutbound: Boolean(config.syncResumesOutbound),
    syncQueriesOutbound: Boolean(config.syncQueriesOutbound),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(primaryDb, 'ecosystemConfig', 'shared'), payload);
    return {
      ...payload,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function writeSyncLog(params: {
  uid: string;
  direction: 'outbound' | 'inbound';
  entityType: 'job' | 'resume' | 'client_query' | 'application';
  sourcePortal: string;
  targetPortals: string[];
  recordId: string;
  recordTitle: string;
  status: 'synced' | 'local_only' | 'error';
  detail: string;
}) {
  if (!auth.currentUser) return;
  try {
    const logId = `sync_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await setDoc(doc(primaryDb, 'ecosystemSyncLogs', logId), {
      createdByUid: params.uid,
      direction: params.direction,
      entityType: params.entityType,
      sourcePortal: sanitizeStr(params.sourcePortal, 60),
      targetPortals: params.targetPortals.slice(0, 10),
      recordId: sanitizeStr(params.recordId, 128),
      recordTitle: sanitizeStr(params.recordTitle, 200),
      status: params.status,
      detail: sanitizeStr(params.detail, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Sync log skipped:', err);
  }
}

function asIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

export function normalizeInboundJob(docId: string, raw: Record<string, unknown>, collectionName: string): MedicalJob | null {
  const sourcePortal = String(
    raw.sourcePortal || raw.source || raw.postedFrom || raw.origin || ''
  ).trim();
  const originTag = String(raw.ecosystemOrigin || '').trim().toLowerCase();
  const targetPortal = String(raw.targetPortal || raw.portalTarget || '').trim().toLowerCase();
  const portalField = String(raw.portalSource || raw.portal || '').trim().toLowerCase();

  // Strictly block corporate/non-doctor JobsNia openings
  if (targetPortal === 'jobsnia' || portalField === 'jobsnia') {
    return null;
  }
  if (collectionName.toLowerCase() === 'jobs') {
    if (targetPortal !== 'jobsnath' && targetPortal !== 'both') {
      return null;
    }
  } else if (
    targetPortal &&
    targetPortal !== 'jobsnath' &&
    targetPortal !== 'both' &&
    targetPortal !== 'jobsnath.com'
  ) {
    return null;
  }

  // Skip jobs that originated from JobsNath itself to prevent duplicate loops
  if (originTag === 'jobsnath' || sourcePortal.toLowerCase().includes('jobsnath')) {
    return null;
  }

  const rawStatus = String(raw.status || 'active').toLowerCase();
  if (rawStatus !== 'active' && rawStatus !== 'open' && rawStatus !== 'published') {
    return null;
  }

  const mapped = mapOpsPortalJobToMedicalJob(raw, 0);
  if (!mapped.title) return null;

  return {
    ...mapped,
    id: `eco_${collectionName}_${docId}`,
    employerId: String(raw.employerId || raw.createdByUid || 'ecosystem'),
    isEcosystemJob: true,
    isOpsPortalJob: true,
    sourcePortal: sourcePortal || mapped.sourcePortal || 'CRM / Resume Godam',
  };
}

export function normalizeInboundResume(
  docId: string,
  raw: Record<string, unknown>,
  collectionName: string
): EcosystemResumeItem {
  return {
    id: docId,
    fullName: String(raw.fullName || raw.name || raw.candidateName || raw.doctorName || 'Doctor Profile'),
    phone: String(raw.phone || raw.mobile || raw.contactNumber || 'N/A'),
    email: String(raw.email || 'N/A'),
    specialty: String(raw.specialty || raw.department || 'Medical Specialist'),
    qualification: String(raw.qualification || raw.degree || 'MBBS / MD / MS'),
    nmcRegNo: String(raw.nmcRegNo || raw.registrationNo || 'Pending'),
    currentCity: String(raw.currentCity || raw.city || raw.location || 'India'),
    experienceYears: Number(raw.experienceYears ?? raw.experience ?? 0) || 0,
    expectedCtcLpa: Number(raw.expectedCtcLpa ?? raw.expectedCtc ?? 0) || 0,
    resumeFileName: String(raw.resumeFileName || raw.cvFileName || 'Ecosystem_CV.pdf'),
    resumeSummaryText: String(raw.resumeSummaryText || raw.resumeText || raw.summary || 'Synced from ecosystem.'),
    sourcePortal: String(raw.sourcePortal || raw.source || raw.origin || 'Resume Godam / JobsNia.com'),
    collectionName,
    createdAtIso: asIso(raw.updatedAt || raw.createdAt),
  };
}

export function normalizeInboundQuery(
  docId: string,
  raw: Record<string, unknown>,
  collectionName: string
): EcosystemQueryItem {
  return {
    id: docId,
    organizationName: String(
      raw.organizationName || raw.hospitalName || raw.company || raw.name || raw.clientName || 'Healthcare Client'
    ),
    contactName: String(raw.contactName || raw.name || raw.clientName || 'HR / Director'),
    phone: String(raw.phone || raw.mobile || raw.contactNumber || 'N/A'),
    email: String(raw.email || 'N/A'),
    city: String(raw.city || raw.location || 'India'),
    subjectOrSpecialty: String(
      raw.specialtyNeeded || raw.subject || raw.requirement || raw.service || 'Hospital Staffing Query'
    ),
    notes: String(raw.notes || raw.message || raw.details || raw.query || ''),
    status: String(raw.status || 'new'),
    sourcePortal: String(raw.sourcePortal || raw.source || raw.origin || 'CRM / JobsNia.com'),
    collectionName,
    createdAtIso: asIso(raw.updatedAt || raw.createdAt),
  };
}

export async function syncCandidateResumeToEcosystem(params: {
  uid: string;
  profile: Omit<CandidateProfile, 'createdAt' | 'updatedAt'>;
  config?: EcosystemConfig | null;
}): Promise<{ synced: boolean; detail: string }> {
  const cfg = params.config ?? (await loadEcosystemConfig());
  const sharedDb = cfg && cfg.syncResumesOutbound ? getSharedEcosystemDb(cfg) : null;
  const targets = ['Resume Godam', 'CRM', 'JobsNia.com'];

  const docId = `jobsnath_doc_${params.uid}`;
  const payload = {
    id: docId,
    uid: params.uid,
    fullName: params.profile.fullName,
    name: params.profile.fullName,
    candidateName: params.profile.fullName,
    fatherName: params.profile.fatherName || '',
    email: params.profile.email,
    phone: params.profile.phone,
    mobile: params.profile.phone,
    dateOfBirth: params.profile.dateOfBirth || '',
    gender: params.profile.gender || '',
    maritalStatus: params.profile.maritalStatus || '',
    fullAddress: params.profile.fullAddress || '',
    pinCode: params.profile.pinCode || '',
    specialty: params.profile.specialty,
    department: params.profile.specialty,
    qualification: params.profile.qualification,
    degree: params.profile.qualification,
    academicDegrees: params.profile.academicDegrees || '',
    nmcRegNo: params.profile.nmcRegNo,
    nmcCouncil: params.profile.nmcCouncil,
    experienceYears: params.profile.experienceYears,
    currentEmployer: params.profile.currentEmployer || '',
    previousEmployers: params.profile.previousEmployers || '',
    currentCity: params.profile.currentCity,
    city: params.profile.currentCity,
    preferredCities: params.profile.preferredCities,
    currentCtcLpa: params.profile.currentCtcLpa ?? 0,
    expectedCtcLpa: params.profile.expectedCtcLpa,
    noticePeriod: params.profile.noticePeriod || '',
    hobbies: params.profile.hobbies || '',
    languagesKnown: params.profile.languagesKnown || '',
    completionPercent: params.profile.completionPercent,
    hasResume: true,
    resumeType: params.profile.resumeType,
    resumeFileName: params.profile.resumeFileName,
    resumeSummaryText: params.profile.resumeSummaryText,
    skillsSummary: params.profile.skillsSummary || '',
    educationSummary: params.profile.educationSummary || '',
    experienceSummary: params.profile.experienceSummary || '',
    ...JOBSNATH_PORTAL_TAGS,
    ecosystemOrigin: 'jobsnath',
    syncTargets: targets,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  if (!sharedDb || !cfg) {
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'resume',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.profile.fullName} (${params.profile.specialty})`,
      status: 'local_only',
      detail: 'Saved to JobsNath Firestore. Activate Shared Firebase Database ID in Admin Ecosystem Hub to push live to Resume Godam & CRM.',
    });
    return { synced: false, detail: 'Saved on JobsNath.com (Shared Ecosystem Bridge pending admin activation).' };
  }

  try {
    const colNames = parseCollectionList(cfg.resumesCollections, 'resumes');
    await Promise.all(
      colNames.map((colName) => setDoc(doc(sharedDb, colName, docId), payload, { merge: true }))
    );
    const detail = `Synced immediately to ${cfg.firestoreDatabaseId} -> [${colNames.join(', ')}] (Resume Godam · CRM · JobsNia.com).`;
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'resume',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.profile.fullName} (${params.profile.specialty})`,
      status: 'synced',
      detail,
    });
    return { synced: true, detail };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'resume',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.profile.fullName} (${params.profile.specialty})`,
      status: 'error',
      detail: `Shared Firebase write warning: ${msg}`,
    });
    return { synced: false, detail: msg };
  }
}

export async function syncJobToEcosystem(params: {
  uid: string;
  jobId: string;
  job: {
    employerId: string;
    hospitalName: string;
    hospitalType: string;
    accreditation: string;
    title: string;
    specialty: string;
    qualification: string;
    city: string;
    state: string;
    minExperience: number;
    maxExperience: number;
    minSalaryLpa: number;
    maxSalaryLpa: number;
    employmentType: string;
    description: string;
    status: string;
  };
  config?: EcosystemConfig | null;
}): Promise<{ synced: boolean; detail: string }> {
  const cfg = params.config ?? (await loadEcosystemConfig());
  const sharedDb = cfg && cfg.syncJobsOutbound ? getSharedEcosystemDb(cfg) : null;
  const targets = ['Resume Godam', 'CRM', 'JobsNia.com'];
  const docId = `jobsnath_job_${params.jobId}`;

  const payload = {
    id: docId,
    jobsnathJobId: params.jobId,
    employerId: params.job.employerId,
    hospitalName: params.job.hospitalName,
    company: params.job.hospitalName,
    hospitalType: params.job.hospitalType,
    accreditation: params.job.accreditation,
    title: params.job.title,
    jobTitle: params.job.title,
    specialty: params.job.specialty,
    department: params.job.specialty,
    qualification: params.job.qualification,
    city: params.job.city,
    location: params.job.city,
    state: params.job.state,
    minExperience: params.job.minExperience,
    maxExperience: params.job.maxExperience,
    minSalaryLpa: params.job.minSalaryLpa,
    maxSalaryLpa: params.job.maxSalaryLpa,
    employmentType: params.job.employmentType,
    jobType: params.job.employmentType,
    description: params.job.description,
    status: params.job.status,
    targetPortal: 'jobsnath',
    ...JOBSNATH_PORTAL_TAGS,
    ecosystemOrigin: 'jobsnath',
    syncTargets: targets,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  if (!sharedDb || !cfg) {
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'job',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.job.title} — ${params.job.hospitalName}`,
      status: 'local_only',
      detail: 'Job saved on JobsNath.com. Activate Shared Firebase Database ID in Admin Ecosystem Hub to broadcast simultaneously to Resume Godam, CRM & JobsNia.com.',
    });
    return { synced: false, detail: 'Saved on JobsNath.com (Shared Ecosystem Bridge pending activation).' };
  }

  try {
    const colNames = parseCollectionList(cfg.jobsCollections, 'jobs');
    await Promise.all(
      colNames.map((colName) => setDoc(doc(sharedDb, colName, docId), payload, { merge: true }))
    );
    const detail = `Job broadcast live to ${cfg.firestoreDatabaseId} -> [${colNames.join(', ')}] (Resume Godam · CRM · JobsNia.com).`;
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'job',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.job.title} — ${params.job.hospitalName}`,
      status: 'synced',
      detail,
    });
    return { synced: true, detail };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'job',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.job.title} — ${params.job.hospitalName}`,
      status: 'error',
      detail: `Shared Firebase write warning: ${msg}`,
    });
    return { synced: false, detail: msg };
  }
}

export async function syncClientQueryToEcosystem(params: {
  uid: string;
  queryId: string;
  queryType: 'hospital_requirement' | 'contact_inquiry' | 'employer_registration';
  organizationName: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  subjectOrSpecialty: string;
  notes: string;
  positionsCount?: number;
  urgency?: string;
  packageRange?: string;
  config?: EcosystemConfig | null;
}): Promise<{ synced: boolean; detail: string }> {
  const cfg = params.config ?? (await loadEcosystemConfig());
  const sharedDb = cfg && cfg.syncQueriesOutbound ? getSharedEcosystemDb(cfg) : null;
  const targets = ['CRM', 'Resume Godam', 'JobsNia.com'];
  const docId = `jobsnath_qry_${params.queryId}`;

  const payload = {
    id: docId,
    createdByUid: params.uid,
    queryType: params.queryType,
    organizationName: params.organizationName,
    hospitalName: params.organizationName,
    company: params.organizationName,
    contactName: params.contactName,
    name: params.contactName,
    clientName: params.contactName,
    phone: params.phone,
    mobile: params.phone,
    email: params.email,
    city: params.city,
    location: params.city,
    specialtyNeeded: params.subjectOrSpecialty,
    subject: params.subjectOrSpecialty,
    positionsCount: params.positionsCount ?? 1,
    urgency: params.urgency || 'Immediate',
    packageRange: params.packageRange || '',
    notes: params.notes,
    message: params.notes,
    status: 'new',
    ...JOBSNATH_PORTAL_TAGS,
    ecosystemOrigin: 'jobsnath',
    syncTargets: targets,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  if (!sharedDb || !cfg) {
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'client_query',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.organizationName} · ${params.subjectOrSpecialty}`,
      status: 'local_only',
      detail: 'Query saved on JobsNath Admin Dashboard. Activate Shared Firebase Database ID to push live to CRM & Resume Godam.',
    });
    return { synced: false, detail: 'Saved on JobsNath Admin Dashboard.' };
  }

  try {
    const colNames = parseCollectionList(cfg.queriesCollections, 'client_queries');
    await Promise.all(
      colNames.map((colName) => setDoc(doc(sharedDb, colName, docId), payload, { merge: true }))
    );
    const detail = `Client query pushed immediately to ${cfg.firestoreDatabaseId} -> [${colNames.join(', ')}] (CRM · Resume Godam · JobsNia.com).`;
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'client_query',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.organizationName} · ${params.subjectOrSpecialty}`,
      status: 'synced',
      detail,
    });
    return { synced: true, detail };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'client_query',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.organizationName} · ${params.subjectOrSpecialty}`,
      status: 'error',
      detail: `Shared Firebase write warning: ${msg}`,
    });
    return { synced: false, detail: msg };
  }
}

export async function syncApplicationToEcosystem(params: {
  uid: string;
  applicationId: string;
  application: Omit<JobApplication, 'id' | 'createdAt' | 'updatedAt'>;
  config?: EcosystemConfig | null;
}): Promise<void> {
  const cfg = params.config ?? (await loadEcosystemConfig());
  const sharedDb = cfg && cfg.syncResumesOutbound ? getSharedEcosystemDb(cfg) : null;
  const targets = ['Resume Godam', 'CRM', 'JobsNia.com'];
  const docId = `jobsnath_app_${params.applicationId}`;

  if (!sharedDb || !cfg) {
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'application',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.application.candidateName} -> ${params.application.jobTitle}`,
      status: 'local_only',
      detail: 'Application saved on JobsNath.com (Activate Shared Firebase in Admin to push live to Resume Godam & CRM).',
    });
    return;
  }

  try {
    const appCols = parseCollectionList(cfg.applicationsCollections, 'applications');
    const payload = {
      ...params.application,
      id: docId,
      ...JOBSNATH_PORTAL_TAGS,
      ecosystemOrigin: 'jobsnath',
      syncTargets: targets,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    };
    await Promise.all(
      appCols.map((colName) => setDoc(doc(sharedDb, colName, docId), payload, { merge: true }))
    );
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'application',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.application.candidateName} -> ${params.application.jobTitle}`,
      status: 'synced',
      detail: `Application & CV synced live to [${appCols.join(', ')}] (Resume Godam · CRM).`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await writeSyncLog({
      uid: params.uid,
      direction: 'outbound',
      entityType: 'application',
      sourcePortal: 'JobsNath.com',
      targetPortals: targets,
      recordId: docId,
      recordTitle: `${params.application.candidateName} -> ${params.application.jobTitle}`,
      status: 'error',
      detail: msg,
    });
  }
}

export function subscribeEcosystemJobs(
  config: EcosystemConfig,
  onJobs: (jobs: MedicalJob[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  if (!config.enabled || !config.syncJobsInbound) {
    onJobs([]);
    return () => {};
  }
  const sharedDb = getSharedEcosystemDb(config);
  if (!sharedDb) {
    onJobs([]);
    return () => {};
  }

  const jobsCol = parseCollectionList(config.jobsCollections, 'jobs')[0];
  const q = query(collection(sharedDb, jobsCol), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const mapped: MedicalJob[] = [];
      snap.forEach((docSnap) => {
        const job = normalizeInboundJob(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
          jobsCol
        );
        if (job) mapped.push(job);
      });
      onJobs(mapped);
    },
    (err) => {
      if (onError) onError(err.message);
    }
  );
}

export function subscribeEcosystemResumesAndQueries(
  config: EcosystemConfig,
  onResumes: (items: EcosystemResumeItem[]) => void,
  onQueries: (items: EcosystemQueryItem[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const sharedDb = getSharedEcosystemDb(config);
  if (!sharedDb) {
    onResumes([]);
    onQueries([]);
    return () => {};
  }

  const resumeCol = parseCollectionList(config.resumesCollections, 'resumes')[0];
  const queryCol = parseCollectionList(config.queriesCollections, 'client_queries')[0];

  const unsubResumes = onSnapshot(
    query(collection(sharedDb, resumeCol), limit(60)),
    (snap) => {
      const list = snap.docs.map((d) =>
        normalizeInboundResume(d.id, d.data() as Record<string, unknown>, resumeCol)
      );
      onResumes(list);
    },
    (err) => {
      if (onError) onError(`Resumes (${resumeCol}): ${err.message}`);
    }
  );

  const unsubQueries = onSnapshot(
    query(collection(sharedDb, queryCol), limit(60)),
    (snap) => {
      const list = snap.docs.map((d) =>
        normalizeInboundQuery(d.id, d.data() as Record<string, unknown>, queryCol)
      );
      onQueries(list);
    },
    (err) => {
      if (onError) onError(`Queries (${queryCol}): ${err.message}`);
    }
  );

  return () => {
    unsubResumes();
    unsubQueries();
  };
}

export async function testEcosystemConnection(config: EcosystemConfig): Promise<{
  ok: boolean;
  summary: string;
}> {
  const sharedDb = getSharedEcosystemDb({ ...config, enabled: true });
  if (!sharedDb) {
    return { ok: false, summary: 'Invalid Project ID or Firestore Database ID.' };
  }

  const jobsCol = parseCollectionList(config.jobsCollections, 'jobs')[0];
  const resumeCol = parseCollectionList(config.resumesCollections, 'resumes')[0];
  const queryCol = parseCollectionList(config.queriesCollections, 'client_queries')[0];

  try {
    const [jSnap, rSnap, qSnap] = await Promise.all([
      getDocs(query(collection(sharedDb, jobsCol), limit(10))),
      getDocs(query(collection(sharedDb, resumeCol), limit(10))),
      getDocs(query(collection(sharedDb, queryCol), limit(10))),
    ]);
    return {
      ok: true,
      summary: `Connected to ${config.projectId} / ${config.firestoreDatabaseId} — Found ${jSnap.size}+ jobs in "${jobsCol}", ${rSnap.size}+ resumes in "${resumeCol}", ${qSnap.size}+ client queries in "${queryCol}".`,
    };
  } catch (err) {
    return {
      ok: false,
      summary: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pushAllExistingToEcosystem(params: {
  uid: string;
  config: EcosystemConfig;
  candidates: CandidateProfile[];
  jobs: MedicalJob[];
  requirements: RequirementRequest[];
  inquiries: ContactInquiry[];
  employers: EmployerProfile[];
}): Promise<{ pushedJobs: number; pushedResumes: number; pushedQueries: number }> {
  let pushedJobs = 0;
  let pushedResumes = 0;
  let pushedQueries = 0;

  const jobsToSync = params.jobs.filter((j) => !j.isEcosystemJob && !j.isCatalogMandate);
  for (const job of jobsToSync) {
    const res = await syncJobToEcosystem({
      uid: params.uid,
      jobId: job.id,
      job,
      config: params.config,
    });
    if (res.synced) pushedJobs++;
  }

  for (const cand of params.candidates) {
    const res = await syncCandidateResumeToEcosystem({
      uid: cand.uid,
      profile: cand,
      config: params.config,
    });
    if (res.synced) pushedResumes++;
  }

  for (const req of params.requirements) {
    const res = await syncClientQueryToEcosystem({
      uid: params.uid,
      queryId: req.id,
      queryType: 'hospital_requirement',
      organizationName: req.organizationName,
      contactName: req.contactName,
      phone: req.phone,
      email: req.email,
      city: req.city,
      subjectOrSpecialty: req.specialtyNeeded,
      notes: req.notes,
      positionsCount: req.positionsCount,
      urgency: req.urgency,
      packageRange: req.packageRange,
      config: params.config,
    });
    if (res.synced) pushedQueries++;
  }

  for (const inq of params.inquiries) {
    const res = await syncClientQueryToEcosystem({
      uid: params.uid,
      queryId: inq.id,
      queryType: 'contact_inquiry',
      organizationName: inq.name,
      contactName: inq.name,
      phone: inq.phone,
      email: inq.email,
      city: 'Jaipur / Pan-India',
      subjectOrSpecialty: inq.subject,
      notes: inq.message,
      config: params.config,
    });
    if (res.synced) pushedQueries++;
  }

  return { pushedJobs, pushedResumes, pushedQueries };
}
