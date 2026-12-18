import { mapOpsPortalJobToMedicalJob } from './opsPortalMapper';
import type { MedicalJob } from '../types';

export const RESUME_GODAM_BASE_URL =
  'https://ais-pre-zqcrhfiygae2n2p2n265ty-456346285814.asia-southeast1.run.app';

export const VCS_COMMAND_CENTER_URL_STORAGE_KEY = 'jobsnath_vcs_command_center_url';

export function getVcsCommandCenterBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_VCS_COMMAND_CENTER_URL === 'string'
      ? import.meta.env.VITE_VCS_COMMAND_CENTER_URL.trim()
      : '';
  if (envUrl) return envUrl.replace(/\/+$/, '');

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(VCS_COMMAND_CENTER_URL_STORAGE_KEY);
      if (stored && stored.trim()) {
        return stored.trim().replace(/\/+$/, '');
      }
    } catch {
      // Ignore storage read issues
    }
  }
  return RESUME_GODAM_BASE_URL;
}

export function setVcsCommandCenterBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    try {
      if (!normalized || normalized === RESUME_GODAM_BASE_URL) {
        localStorage.removeItem(VCS_COMMAND_CENTER_URL_STORAGE_KEY);
      } else {
        localStorage.setItem(VCS_COMMAND_CENTER_URL_STORAGE_KEY, normalized);
      }
    } catch {
      // Ignore storage write issues
    }
  }
  return normalized || RESUME_GODAM_BASE_URL;
}

export function getVcsCommandCenterJobsUrl(): string {
  const base = getVcsCommandCenterBaseUrl();
  if (base.includes('/api/external/jobs')) {
    return base.includes('portal=') ? base : `${base}${base.includes('?') ? '&' : '?'}portal=jobsnath`;
  }
  return `${base}/api/external/jobs?portal=jobsnath`;
}

export function getVcsCommandCenterWebhookUrl(): string {
  const base = getVcsCommandCenterBaseUrl();
  const origin = base.replace(/\/api\/external\/jobs.*$/, '');
  return `${origin}/api/external/jobsnath/webhook`;
}

export const RESUME_GODAM_JOBS_URL = `${RESUME_GODAM_BASE_URL}/api/external/jobs?portal=jobsnath`;
export const RESUME_GODAM_WEBHOOK_URL = `${RESUME_GODAM_BASE_URL}/api/external/jobsnath/webhook`;

export const JOBSNATH_PORTAL_TAGS = {
  sourcePortal: 'www.jobsnath.com',
  portal: 'jobsnath',
  clientTag: 'JobsNath.com (Doctors & Hospitals)',
} as const;

const RG_JOBS_CACHE_KEY = 'jobsnath_rg_jobs_cache_v1';

function fileToBase64DataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function getCachedResumeGodamJobs(): MedicalJob[] {
  try {
    const raw = localStorage.getItem(RG_JOBS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { jobs?: MedicalJob[] };
    return Array.isArray(parsed.jobs) ? parsed.jobs : [];
  } catch {
    return [];
  }
}

export async function fetchResumeGodamDoctorJobs(): Promise<MedicalJob[]> {
  try {
    const res = await fetch(getVcsCommandCenterJobsUrl(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) {
      return getCachedResumeGodamJobs();
    }
    const payload: unknown = await res.json();
    const rawList: unknown[] = Array.isArray(payload)
      ? payload
      : typeof payload === 'object' && payload !== null
      ? ((payload as { jobs?: unknown[]; data?: unknown[]; items?: unknown[] }).jobs ||
          (payload as { data?: unknown[] }).data ||
          (payload as { items?: unknown[] }).items ||
          [])
      : [];

    const filtered = rawList
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .filter((raw) => {
        const tp = String(raw.targetPortal || raw.portalTarget || raw.portalSource || raw.portal || '')
          .trim()
          .toLowerCase();
        if (tp === 'jobsnia') return false;
        if (tp && tp !== 'jobsnath' && tp !== 'both' && tp !== 'jobsnath.com') return false;
        if (raw.isActive === false) return false;
        const st = String(raw.status || (raw.isActive === false ? 'closed' : 'active'))
          .trim()
          .toLowerCase();
        return st === 'active' || st === 'open' || st === 'published';
      })
      .map((raw, idx) => {
        const mapped = mapOpsPortalJobToMedicalJob(raw, idx);
        const rawId = String(raw.id || raw._id || raw.jobId || `rg_${idx}`).trim();
        const rawTp = String(raw.targetPortal || raw.portalTarget || 'jobsnath').trim().toLowerCase();
        return {
          ...mapped,
          id: rawId,
          targetPortal: (rawTp === 'both' ? 'both' : 'jobsnath') as 'jobsnath' | 'both',
          isEcosystemJob: true,
          isOpsPortalJob: true,
          sourcePortal: String(raw.sourcePortal || 'VCS Command Center'),
        };
      });

    try {
      localStorage.setItem(
        RG_JOBS_CACHE_KEY,
        JSON.stringify({ ts: Date.now(), jobs: filtered })
      );
    } catch {
      // Ignore cache write failures
    }
    return filtered;
  } catch {
    return getCachedResumeGodamJobs();
  }
}

export async function postToResumeGodamWebhook(
  eventType: 'doctor_application' | 'doctor_resume' | 'hospital_requirement' | 'hospital_query',
  payload: Record<string, unknown> & { resumeFile?: File | null }
): Promise<boolean> {
  try {
    const { resumeFile, ...rest } = payload;
    let resumeDataUrl = typeof rest.resumeDataUrl === 'string' ? rest.resumeDataUrl : '';
    let resumeFileName = typeof rest.resumeFileName === 'string' ? rest.resumeFileName : '';
    let resumeMimeType = typeof rest.resumeMimeType === 'string' ? rest.resumeMimeType : '';

    if (resumeFile) {
      resumeFileName = resumeFile.name;
      resumeMimeType = resumeFile.type || 'application/octet-stream';
      if (!resumeDataUrl && resumeFile.size <= 2 * 1024 * 1024) {
        try {
          resumeDataUrl = await fileToBase64DataUrl(resumeFile);
        } catch {
          // Proceed without base64 attachment if file read fails
        }
      }
    }

    const body = {
      eventType,
      ...JOBSNATH_PORTAL_TAGS,
      timestamp: new Date().toISOString(),
      ...rest,
      ...(resumeFileName ? { resumeFileName } : {}),
      ...(resumeMimeType ? { resumeMimeType } : {}),
      ...(resumeDataUrl ? { resumeDataUrl } : {}),
    };

    const res = await fetch(getVcsCommandCenterWebhookUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}
