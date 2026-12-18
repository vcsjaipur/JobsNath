import type { MedicalJob } from '../types';

const SAVED_JOBS_STORAGE_KEY = 'jobsnath_saved_job_ids_v1';
const SAVED_JOBS_EVENT = 'jobsnath:saved-jobs-changed';

export function getSavedJobIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_JOBS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function setSavedJobIds(ids: string[]): string[] {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAVED_JOBS_STORAGE_KEY, JSON.stringify(unique));
      window.dispatchEvent(new CustomEvent(SAVED_JOBS_EVENT, { detail: unique }));
    } catch {
      // Ignore storage quota issues
    }
  }
  return unique;
}

export function toggleSavedJobId(jobId: string): string[] {
  const current = getSavedJobIds();
  if (current.includes(jobId)) {
    return setSavedJobIds(current.filter((id) => id !== jobId));
  }
  return setSavedJobIds([jobId, ...current]);
}

export function subscribeSavedJobIds(callback: (ids: string[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<string[]>).detail;
    if (Array.isArray(detail)) {
      callback(detail);
    } else {
      callback(getSavedJobIds());
    }
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === SAVED_JOBS_STORAGE_KEY) {
      callback(getSavedJobIds());
    }
  };
  window.addEventListener(SAVED_JOBS_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(SAVED_JOBS_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function buildJobShareUrl(jobId: string): string {
  if (typeof window === 'undefined') return `https://jobsnath.com/?jobId=${encodeURIComponent(jobId)}`;
  const hostname = window.location.hostname.toLowerCase();
  const origin =
    hostname === 'jobsnath.com' || hostname === 'www.jobsnath.com'
      ? `https://${hostname}`
      : 'https://jobsnath.com';
  return `${origin}/?jobId=${encodeURIComponent(jobId)}`;
}

export function buildWhatsAppShareUrl(job: MedicalJob): string {
  const title = job.position || job.title || job.jobTitle || 'Doctor Opportunity';
  const hospital = job.companyName || job.hospitalName;
  const location = job.location || (job.state && job.state !== 'India' ? `${job.city}, ${job.state}` : job.city);
  const salary = job.ctcBudget || job.salary || '';
  const shareUrl = buildJobShareUrl(job.id);
  const lines = [
    `*${title}*`,
    hospital ? `Hospital: ${hospital}` : '',
    location ? `Location: ${location}` : '',
    salary ? `Package: ${salary}` : '',
    `View Full JD & Apply Directly on JobsNath.com: ${shareUrl}`,
  ].filter(Boolean);
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function estimateEffectiveMaxLpa(job: MedicalJob): number {
  if (typeof job.maxSalaryLpa === 'number' && job.maxSalaryLpa > 0) {
    return job.maxSalaryLpa;
  }
  const text = `${job.ctcBudget || ''} ${job.salary || ''}`.toLowerCase();
  if (!text) return 0;
  const numbers = Array.from(text.matchAll(/(\d+(?:\.\d+)?)/g)).map((m) => Number(m[1]));
  if (numbers.length === 0) return 0;
  const maxNum = Math.max(...numbers);
  if (text.includes('cr') || text.includes('crore')) return maxNum * 100;
  if (text.includes('/month') || text.includes('per month') || text.includes('pm') || text.includes('/m')) {
    return maxNum >= 1000 ? (maxNum * 12) / 100000 : maxNum * 12;
  }
  if (maxNum >= 10000) return Math.round((maxNum * 12) / 100000);
  return maxNum;
}
