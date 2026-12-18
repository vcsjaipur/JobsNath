export type LeadEmailType =
  | 'candidate_application'
  | 'candidate_registration'
  | 'employer_registration'
  | 'employer_job'
  | 'employer_query'
  | 'contact_inquiry'
  | 'test';

export interface LeadEmailInput {
  leadType: LeadEmailType;
  leadId?: string;
  titleOrRole?: string;
  name: string;
  phone: string;
  email?: string;
  city?: string;
  organizationOrEmployer?: string;
  specialty?: string;
  qualification?: string;
  experience?: string;
  salaryOrBudget?: string;
  nmcRegNo?: string;
  resumeFileName?: string;
  resumeSummary?: string;
  message?: string;
}

export interface LeadEmailResponse {
  ok: boolean;
  delivered: boolean;
  channel?: 'resend' | 'smtp' | 'logged_unconfigured';
  recipients?: string[];
  message?: string;
  error?: string;
}

export interface LeadEmailStatusResponse {
  configured: boolean;
  activeChannel: 'resend' | 'smtp' | 'none';
  fromAddress?: string;
  sandboxOnly?: boolean;
  recipients: string[];
}

const recentDispatchCache = new Map<string, number>();
const DEDUP_WINDOW_MS = 5000;

function makeDedupKey(payload: LeadEmailInput): string {
  const idPart = (payload.leadId || '').trim();
  if (idPart) return `${payload.leadType}:${idPart}`;
  const phoneOrEmail = (payload.phone || payload.email || '').trim().toLowerCase();
  const rolePart = (payload.titleOrRole || '').trim().toLowerCase().slice(0, 60);
  return `${payload.leadType}:${phoneOrEmail}:${rolePart}`;
}

export async function dispatchLeadEmailAlert(payload: LeadEmailInput): Promise<LeadEmailResponse> {
  if (payload.leadType !== 'test') {
    const key = makeDedupKey(payload);
    const now = Date.now();
    const lastSent = recentDispatchCache.get(key);
    if (lastSent && now - lastSent < DEDUP_WINDOW_MS) {
      return {
        ok: true,
        delivered: true,
        message: 'Lead email alert already dispatched.',
      };
    }
    recentDispatchCache.set(key, now);
    // Prune expired cache keys occasionally
    if (recentDispatchCache.size > 100) {
      for (const [k, ts] of recentDispatchCache.entries()) {
        if (now - ts > DEDUP_WINDOW_MS * 4) {
          recentDispatchCache.delete(k);
        }
      }
    }
  }

  try {
    const sourceUrl = typeof window !== 'undefined' ? window.location.href : '';
    const response = await fetch('/api/notify-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        sourceUrl,
      }),
    });

    const data = (await response.json().catch(() => null)) as LeadEmailResponse | null;
    if (!response.ok || !data) {
      return {
        ok: false,
        delivered: false,
        error: data?.error || `Email endpoint returned status ${response.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      delivered: false,
      error: err instanceof Error ? err.message : 'Network error sending lead email alert.',
    };
  }
}

export async function fetchLeadEmailStatus(): Promise<LeadEmailStatusResponse> {
  try {
    const response = await fetch('/api/notify-lead/status');
    if (!response.ok) {
      return {
        configured: false,
        activeChannel: 'none',
        sandboxOnly: true,
        recipients: ['cvforvcs@gmail.com'],
      };
    }
    return (await response.json()) as LeadEmailStatusResponse;
  } catch {
    return {
      configured: false,
      activeChannel: 'none',
      sandboxOnly: true,
      recipients: ['cvforvcs@gmail.com'],
    };
  }
}
