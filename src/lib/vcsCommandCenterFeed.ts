import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { isQuotaExceededError, vcsCommandCenterDb } from '../firebase';
import { mapOpsPortalJobToMedicalJob } from './opsPortalMapper';
import {
  fetchResumeGodamDoctorJobs,
  getCachedResumeGodamJobs,
  getVcsCommandCenterJobsUrl,
} from './resumeGodamApi';
import type { MedicalJob } from '../types';

const VCS_FIRESTORE_CACHE_KEY = 'jobsnath_vcs_cc_firestore_jobs_v1';

function isJobActive(raw: Record<string, unknown>): boolean {
  if (raw.isActive === false) return false;
  if (raw.status === undefined || raw.status === null || raw.status === '') {
    return raw.isActive !== false;
  }
  const st = String(raw.status).trim().toLowerCase();
  return st === 'active' || st === 'open' || st === 'published';
}

function isJobTargetedAtJobsNath(raw: Record<string, unknown>): boolean {
  const tp = String(raw.targetPortal || raw.portalTarget || '').trim().toLowerCase();
  if (tp) {
    return tp === 'jobsnath' || tp === 'both' || tp === 'jobsnath.com';
  }
  const fallbackPortal = String(raw.portalSource || raw.portal || '').trim().toLowerCase();
  if (fallbackPortal === 'jobsnia') return false;
  return (
    fallbackPortal === 'jobsnath' ||
    fallbackPortal === 'both' ||
    fallbackPortal === 'jobsnath.com'
  );
}

export function mapVcsFirestoreJobToMedicalJob(
  docId: string,
  raw: Record<string, unknown>,
  index: number
): MedicalJob {
  const mapped = mapOpsPortalJobToMedicalJob({ ...raw, id: docId }, index);
  const rawTp = String(raw.targetPortal || raw.portalTarget || 'jobsnath').trim().toLowerCase();
  const targetPortal: 'jobsnath' | 'both' =
    rawTp === 'both' ? 'both' : 'jobsnath';

  return {
    ...mapped,
    id: docId,
    targetPortal,
    isEcosystemJob: true,
    isOpsPortalJob: true,
    isCatalogMandate: false,
    sourcePortal: String(raw.sourcePortal || 'VCS Command Center'),
  };
}

export function getCachedVcsFirestoreJobs(): MedicalJob[] {
  try {
    const raw = localStorage.getItem(VCS_FIRESTORE_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { jobs?: MedicalJob[] };
    return Array.isArray(parsed.jobs) ? parsed.jobs : [];
  } catch {
    return [];
  }
}

function saveVcsFirestoreJobsCache(jobs: MedicalJob[]): void {
  try {
    localStorage.setItem(
      VCS_FIRESTORE_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), jobs })
    );
  } catch {
    // Ignore localStorage quota/availability errors
  }
}

function mapDocsToJobsNathJobs(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): MedicalJob[] {
  const results: MedicalJob[] = [];
  docs.forEach((docSnap, idx) => {
    const data = docSnap.data() || {};
    if (!isJobActive(data) || !isJobTargetedAtJobsNath(data)) return;
    results.push(mapVcsFirestoreJobToMedicalJob(docSnap.id, data, idx));
  });
  return results;
}

/**
 * One-time read from VCS Command Center Firestore DB ("ai-studio-remixremixvardhm-67eea69c-5947-4aa9-960a-36c84f86e3c5")
 * for active /jobs where targetPortal is "jobsnath" or "both".
 */
export async function fetchVcsCommandCenterFirestoreJobsOnce(): Promise<{
  jobs: MedicalJob[];
  error?: string;
  quotaExceeded?: boolean;
}> {
  const jobsCol = collection(vcsCommandCenterDb, 'jobs');
  try {
    let snap;
    try {
      snap = await getDocs(
        query(
          jobsCol,
          where('status', '==', 'active'),
          where('targetPortal', 'in', ['jobsnath', 'both']),
          limit(60)
        )
      );
    } catch (indexErr) {
      const msg = indexErr instanceof Error ? indexErr.message.toLowerCase() : '';
      if (msg.includes('failed-precondition') || msg.includes('index')) {
        try {
          snap = await getDocs(
            query(
              jobsCol,
              where('targetPortal', 'in', ['jobsnath', 'both']),
              limit(80)
            )
          );
        } catch {
          snap = await getDocs(query(jobsCol, limit(80)));
        }
      } else {
        throw indexErr;
      }
    }

    const mapped = mapDocsToJobsNathJobs(
      snap.docs.map((d) => ({
        id: d.id,
        data: () => d.data() as Record<string, unknown>,
      }))
    );
    saveVcsFirestoreJobsCache(mapped);
    return { jobs: mapped };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      jobs: getCachedVcsFirestoreJobs(),
      error: message,
      quotaExceeded: isQuotaExceededError(err),
    };
  }
}

/**
 * Live Firestore listener on VCS Command Center DB ("ai-studio-remixremixvardhm-67eea69c-5947-4aa9-960a-36c84f86e3c5")
 * reading active /jobs where targetPortal is "jobsnath" or "both".
 * Automatically degrades to simpler query shapes if composite index is absent,
 * and triggers HTTP API fallback on errors.
 */
export function subscribeVcsCommandCenterFirestoreJobs(
  onJobs: (jobs: MedicalJob[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const jobsCol = collection(vcsCommandCenterDb, 'jobs');
  let activeUnsub: Unsubscribe | null = null;
  let disposed = false;

  const attachListener = (tier: 'compound' | 'targetPortalOnly' | 'unfiltered') => {
    if (disposed) return;

    const q =
      tier === 'compound'
        ? query(
            jobsCol,
            where('status', '==', 'active'),
            where('targetPortal', 'in', ['jobsnath', 'both']),
            limit(60)
          )
        : tier === 'targetPortalOnly'
        ? query(
            jobsCol,
            where('targetPortal', 'in', ['jobsnath', 'both']),
            limit(80)
          )
        : query(jobsCol, limit(80));

    activeUnsub = onSnapshot(
      q,
      (snap) => {
        const mapped = mapDocsToJobsNathJobs(
          snap.docs.map((d) => ({
            id: d.id,
            data: () => d.data() as Record<string, unknown>,
          }))
        );
        saveVcsFirestoreJobsCache(mapped);
        onJobs(mapped);
      },
      (err) => {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          (msg.includes('failed-precondition') || msg.includes('index')) &&
          tier === 'compound'
        ) {
          if (activeUnsub) activeUnsub();
          attachListener('targetPortalOnly');
          return;
        }
        if (
          (msg.includes('failed-precondition') || msg.includes('index')) &&
          tier === 'targetPortalOnly'
        ) {
          if (activeUnsub) activeUnsub();
          attachListener('unfiltered');
          return;
        }
        console.warn('VCS Command Center Firestore feed notice:', err);
        if (onError) onError(err);
      }
    );
  };

  attachListener('compound');

  return () => {
    disposed = true;
    if (activeUnsub) activeUnsub();
  };
}

/**
 * Fetches live jobs from the published VCS Command Center URL:
 * /api/external/jobs?portal=jobsnath
 */
export async function fetchVcsCommandCenterApiJobs(): Promise<MedicalJob[]> {
  return fetchResumeGodamDoctorJobs();
}

export function getCachedVcsCommandCenterApiJobs(): MedicalJob[] {
  return getCachedResumeGodamJobs();
}

export function getVcsCommandCenterFeedEndpoint(): string {
  return getVcsCommandCenterJobsUrl();
}

/**
 * Combines live jobs across feeds strictly by unique document ID (`job.id`).
 * Never merges or overwrites distinct jobs by title, specialty, or hospital.
 */
export function mergeAndDeduplicateJobs(lists: MedicalJob[][]): MedicalJob[] {
  const seenIds = new Set<string>();
  const combined: MedicalJob[] = [];

  for (const list of lists) {
    for (const job of list) {
      if (!job.id || seenIds.has(job.id)) {
        continue;
      }
      seenIds.add(job.id);
      combined.push(job);
    }
  }

  return combined;
}
