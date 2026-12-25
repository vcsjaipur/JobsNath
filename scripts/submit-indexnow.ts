import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INDEXNOW_KEY, INDEXNOW_KEY_LOCATION, INDEXNOW_ORIGIN } from '../src/lib/indexNow.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SITEMAP_PATH = path.join(ROOT_DIR, 'dist', 'sitemap.xml');

function extractSitemapUrls(xml: string): string[] {
  const matches = xml.matchAll(/<loc>([^<]+)<\/loc>/g);
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const url = m[1]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();
    if (!url.startsWith(`${INDEXNOW_ORIGIN}/`) || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

async function main() {
  if (!fs.existsSync(SITEMAP_PATH)) {
    throw new Error('dist/sitemap.xml not found. Run npm run build first.');
  }
  const xml = fs.readFileSync(SITEMAP_PATH, 'utf-8');
  const urlList = extractSitemapUrls(xml);
  // Also ensure llms.txt is announced
  const llmsUrl = `${INDEXNOW_ORIGIN}/llms.txt`;
  if (!urlList.includes(llmsUrl)) {
    urlList.push(llmsUrl);
  }

  const payload = {
    host: 'jobsnath.com',
    key: INDEXNOW_KEY,
    keyLocation: INDEXNOW_KEY_LOCATION,
    urlList,
  };

  console.info(`[IndexNow] Submitting ${urlList.length} URLs for jobsnath.com (key: ${INDEXNOW_KEY})...`);

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  const bodyText = await res.text().catch(() => '');
  console.info(`[IndexNow] Response HTTP ${res.status} ${res.statusText}${bodyText ? ` — ${bodyText.slice(0, 300)}` : ''}`);
}

main().catch((err) => {
  console.error('[IndexNow] Submission failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
