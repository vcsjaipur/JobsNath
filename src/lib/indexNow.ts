export const INDEXNOW_KEY = '40b72dc2df34f52bafd575128b8cb0cb';
export const INDEXNOW_KEY_FILENAME = `${INDEXNOW_KEY}.txt`;
export const INDEXNOW_ORIGIN = 'https://jobsnath.com';
export const INDEXNOW_KEY_LOCATION = `${INDEXNOW_ORIGIN}/${INDEXNOW_KEY_FILENAME}`;

export function toIndexNowJobSlug(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'doctor-job';
}

export function buildCanonicalJobUrl(jobId: string): string {
  return `${INDEXNOW_ORIGIN}/jobs/${toIndexNowJobSlug(jobId)}/`;
}

/**
 * Non-blocking notification to the server's IndexNow endpoint when a job is
 * added, edited, paused, restored, or deleted. Never throws or blocks UI saves.
 */
export function notifyJobChangeToIndexNow(jobId?: string | null): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const urls = new Set<string>([
    `${INDEXNOW_ORIGIN}/`,
    `${INDEXNOW_ORIGIN}/jobs/`,
    `${INDEXNOW_ORIGIN}/sitemap.xml`,
    `${INDEXNOW_ORIGIN}/llms.txt`,
  ]);
  if (jobId && String(jobId).trim()) {
    urls.add(buildCanonicalJobUrl(jobId));
  }
  fetch('/api/indexnow/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls: Array.from(urls) }),
    keepalive: true,
  }).catch(() => undefined);
}
