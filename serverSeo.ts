import type { Request } from 'express';
import { MEDICAL_SPECIALTIES, PORTAL_FAQS, SHOWCASE_JOBS, TOP_CITIES } from './src/data/catalog.ts';
import {
  buildFaqPageJsonLd,
  buildJobDetailMeta,
  buildJobPostingJsonLd,
  buildJobsFilterMeta,
  getRouteSeoMeta,
  parseOptionalIsoDate,
  toJobSlug,
  type SeoJobInput,
} from './src/lib/googleForJobsSeo.ts';
import type { PageRoute } from './src/types.ts';

const FIRESTORE_PROJECT_ID = 'gen-lang-client-0995205990';
const LOCAL_FIRESTORE_DB = 'ai-studio-e16f9494-f357-43a6-96c3-108ea201f188';
const VCS_COMMAND_CENTER_DB = 'ai-studio-remixremixvardhm-67eea69c-5947-4aa9-960a-36c84f86e3c5';
const OPS_FIRESTORE_DB = 'ai-studio-4c14a740-576a-4f7b-a347-eaa56d111480';
const VCS_FEED_URL =
  'https://ais-pre-zqcrhfiygae2n2p2n265ty-456346285814.asia-southeast1.run.app/api/external/jobs?portal=jobsnath';

interface CachedSeoJobs {
  ts: number;
  jobs: SeoJobInput[];
}

let seoJobsCache: CachedSeoJobs | null = null;
const SEO_CACHE_TTL_MS = 5 * 60 * 1000;

export function getPublicOrigin(req: Request): string {
  const host = (req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (host === 'jobsnath.com' || host === 'www.jobsnath.com') {
    return `https://${host}`;
  }

  const configuredAppUrl = (process.env.APP_URL || '').trim();
  if (
    configuredAppUrl &&
    /^https?:\/\//i.test(configuredAppUrl) &&
    !configuredAppUrl.includes('MY_APP_URL') &&
    !configuredAppUrl.includes('.run.app') &&
    !configuredAppUrl.includes('localhost') &&
    !configuredAppUrl.includes('127.0.0.1')
  ) {
    return configuredAppUrl.replace(/\/+$/, '');
  }

  return 'https://jobsnath.com';
}

function decodeFirestoreField(field: Record<string, unknown> | undefined): unknown {
  if (!field || typeof field !== 'object') return undefined;
  if ('stringValue' in field) return String(field.stringValue ?? '');
  if ('integerValue' in field) return Number(field.integerValue ?? 0);
  if ('doubleValue' in field) return Number(field.doubleValue ?? 0);
  if ('booleanValue' in field) return Boolean(field.booleanValue);
  if ('timestampValue' in field) return String(field.timestampValue ?? '');
  if ('arrayValue' in field && field.arrayValue && typeof field.arrayValue === 'object') {
    const values = (field.arrayValue as { values?: Record<string, unknown>[] }).values;
    return Array.isArray(values) ? values.map((v) => decodeFirestoreField(v)) : [];
  }
  if ('mapValue' in field && field.mapValue && typeof field.mapValue === 'object') {
    const fields = (field.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields || {};
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = decodeFirestoreField(v);
    }
    return obj;
  }
  return undefined;
}

function parseNumericPair(raw: unknown, fallbackMin: number, fallbackMax: number): [number, number] {
  if (typeof raw === 'number' && !Number.isNaN(raw)) return [raw, Math.max(raw, fallbackMax)];
  const str = String(raw || '').trim();
  if (!str) return [fallbackMin, fallbackMax];
  const nums = str.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return [fallbackMin, fallbackMax];
  const first = Number(nums[0]);
  const second = nums.length > 1 ? Number(nums[1]) : first;
  if (Number.isNaN(first)) return [fallbackMin, fallbackMax];
  return [first, Number.isNaN(second) ? first : Math.max(first, second)];
}

function splitLocationCityState(raw: string): { city: string; state: string } {
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return { city: parts[0], state: parts.slice(1).join(', ') };
  }
  return { city: parts[0] || 'Jaipur', state: 'Rajasthan' };
}

function normalizeRawJobToSeo(id: string, raw: Record<string, unknown>): SeoJobInput | null {
  if (raw.isActive === false) return null;
  const st = String(raw.status || 'active').trim().toLowerCase();
  if (st !== 'active' && st !== 'open' && st !== 'published' && st !== '') return null;

  const portalTarget = String(raw.targetPortal || raw.portalTarget || raw.portalSource || 'jobsnath')
    .trim()
    .toLowerCase();
  if (portalTarget && portalTarget !== 'jobsnath' && portalTarget !== 'both' && portalTarget !== 'jobsnath.com') {
    return null;
  }

  const title = String(raw.position || raw.title || raw.jobTitle || '').trim();
  if (!title) return null;

  const locParts = splitLocationCityState(String(raw.location || raw.city || ''));
  const city = String(raw.city || locParts.city || 'Jaipur').trim();
  const state = String(raw.state || locParts.state || 'India').trim();
  const [minExp, maxExp] = parseNumericPair(
    raw.experienceRequired ?? raw.experience,
    Number(raw.minExperience) || 2,
    Number(raw.maxExperience) || 12
  );
  const [minSal, maxSal] = parseNumericPair(
    raw.ctcBudget ?? raw.salary,
    Number(raw.minSalaryLpa) || 0,
    Number(raw.maxSalaryLpa) || 0
  );
  const validThrough = parseOptionalIsoDate(String(raw.validThrough || '').trim()) || undefined;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (validThrough && validThrough < todayIso) return null;
  const publishedDate =
    parseOptionalIsoDate(String(raw.publishedDate || raw.createdAt || '').trim()) || undefined;

  return {
    id,
    mandateCode: String(raw.mandateCode || '').trim() || undefined,
    title,
    position: title,
    hospitalName: String(raw.companyName || raw.hospitalName || 'Multi-Specialty Hospital').trim(),
    specialty: String(raw.specialty || raw.department || 'Medical Specialist').trim(),
    qualification: String(raw.qualification || '').trim(),
    city,
    state,
    location: `${city}, ${state}`,
    country: String(raw.country || 'India').trim(),
    minExperience: Number(raw.minExperience) || minExp,
    maxExperience: Number(raw.maxExperience) || maxExp,
    minSalaryLpa: Number(raw.minSalaryLpa) || minSal,
    maxSalaryLpa: Number(raw.maxSalaryLpa) || maxSal,
    employmentType: String(raw.employmentType || 'Full-Time Consultant').trim(),
    description: String(raw.jdSummary || raw.description || raw.jobDescription || '').trim(),
    jdSummary: String(raw.jdSummary || raw.description || '').trim(),
    publishedDate,
    validThrough,
    openingsCount: Math.max(1, Number(raw.openingsCount || raw.vacancies || 1)),
    status: 'active',
  };
}

async function fetchFirestoreRestCollection(databaseId: string, collectionName: string): Promise<SeoJobInput[]> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${databaseId}/documents/${collectionName}?pageSize=50`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2800) });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, Record<string, unknown>> }>;
    };
    const docs = Array.isArray(payload.documents) ? payload.documents : [];
    const list: SeoJobInput[] = [];
    for (const d of docs) {
      const id = String(d.name || '').split('/').pop() || '';
      if (!id || !d.fields) continue;
      const decoded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(d.fields)) {
        decoded[k] = decodeFirestoreField(v);
      }
      const mapped = normalizeRawJobToSeo(id, decoded);
      if (mapped) list.push(mapped);
    }
    return list;
  } catch {
    return [];
  }
}

async function fetchVcsFeedJobs(): Promise<SeoJobInput[]> {
  try {
    const res = await fetch(VCS_FEED_URL, { signal: AbortSignal.timeout(2800) });
    if (!res.ok) return [];
    const payload = (await res.json()) as unknown;
    const rawList = Array.isArray(payload)
      ? payload
      : Array.isArray((payload as { jobs?: unknown[] })?.jobs)
        ? (payload as { jobs: unknown[] }).jobs
        : Array.isArray((payload as { data?: unknown[] })?.data)
          ? (payload as { data: unknown[] }).data
          : [];
    const list: SeoJobInput[] = [];
    rawList.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const obj = item as Record<string, unknown>;
      const id = String(obj.id || obj.mandateCode || `vcs_feed_${idx}`).trim();
      const mapped = normalizeRawJobToSeo(id, obj);
      if (mapped) list.push(mapped);
    });
    return list;
  } catch {
    return [];
  }
}

export function invalidateSeoJobsCache(): void {
  seoJobsCache = null;
}

export async function getActiveJobsForSeo(): Promise<SeoJobInput[]> {
  if (seoJobsCache && Date.now() - seoJobsCache.ts < SEO_CACHE_TTL_MS) {
    return seoJobsCache.jobs;
  }

  const [localJobs, vcsJobs, opsJobs, feedJobs] = await Promise.all([
    fetchFirestoreRestCollection(LOCAL_FIRESTORE_DB, 'jobs'),
    fetchFirestoreRestCollection(VCS_COMMAND_CENTER_DB, 'jobs'),
    fetchFirestoreRestCollection(OPS_FIRESTORE_DB, 'publishedJobs'),
    fetchVcsFeedJobs(),
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const byId = new Map<string, SeoJobInput>();
  for (const j of [...localJobs, ...opsJobs, ...vcsJobs, ...feedJobs, ...SHOWCASE_JOBS]) {
    if (!j.id || byId.has(j.id)) continue;
    const st = String(j.status || 'active').trim().toLowerCase();
    if (st !== 'active' && st !== 'open' && st !== 'published' && st !== '') continue;
    const vt = parseOptionalIsoDate(j.validThrough);
    if (vt && vt < todayIso) continue;
    byId.set(j.id, j);
  }

  const jobs = Array.from(byId.values());
  seoJobsCache = { ts: Date.now(), jobs };
  return jobs;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonLdForHtml(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildRobotsTxt(origin: string): string {
  const clean = origin.replace(/\/+$/, '');
  const aiBots = [
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-Web',
    'PerplexityBot',
    'Google-Extended',
    'Applebot-Extended',
    'Bingbot',
    'Amazonbot',
    'meta-externalagent',
  ];
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /admin-dashboard',
    'Disallow: /vcs-admin',
    'Disallow: /admin-login',
    '',
    '# AI Search & Answer Engine Crawlers',
  ];
  for (const bot of aiBots) {
    lines.push(`User-agent: ${bot}`, 'Allow: /', 'Disallow: /api/', 'Disallow: /admin', '');
  }
  lines.push(`Sitemap: ${clean}/sitemap.xml`, '');
  return lines.join('\n');
}

export async function buildLlmsTxt(origin: string): Promise<string> {
  const clean = origin.replace(/\/+$/, '');
  const jobs = await getActiveJobsForSeo();
  const latestLines = jobs.map((job) => {
    const slug = toJobSlug(job.id);
    const title = String(job.position || job.title).trim();
    const city = String(job.city || 'India').trim();
    return `- ${title} in ${city}: ${clean}/jobs/${slug}/`;
  });

  return [
    '# JobsNath.com',
    '> JobsNath.com is a job portal for Doctors, medical, healthcare, and hospital jobs in India.',
    'JobsNath.com helps MBBS, MD, MS, BDS, MDS, BAMS, BHMS, Nursing, Pharmacy, Lab Technician, and Paramedical candidates find jobs in hospitals, clinics, nursing homes, diagnostic centres, and healthcare organisations across India.',
    '## Main Pages',
    `- Home: ${clean}/`,
    `- All Jobs: ${clean}/jobs/`,
    `- Sitemap: ${clean}/sitemap.xml`,
    '## Job Categories',
    '- Doctor jobs: MBBS, MD, MS, DNB, Specialist and Super Specialist',
    '- Dental jobs: BDS and MDS',
    '- AYUSH jobs: BAMS, BHMS and BUMS',
    '- Nursing jobs: GNM, B.Sc Nursing and ANM',
    '- Paramedical jobs: Lab Technician, Radiology, OT Technician, Dialysis and Physiotherapy',
    '- Pharmacy jobs',
    '- Hospital administration, front office, billing and other healthcare jobs',
    '- Fresher and experienced healthcare jobs',
    '## Latest Jobs',
    ...latestLines,
    '',
  ].join('\n');
}

export async function buildSitemapXml(origin: string): Promise<string> {
  const clean = origin.replace(/\/+$/, '');
  const jobs = await getActiveJobsForSeo();
  const todayIso = new Date().toISOString().slice(0, 10);

  const staticRoutes: Array<{ path: string; changefreq: string; priority: string }> = [
    { path: '/', changefreq: 'daily', priority: '1.0' },
    { path: '/jobs/', changefreq: 'hourly', priority: '0.96' },
    { path: '/?page=jobs', changefreq: 'hourly', priority: '0.95' },
    { path: '/?page=submit-requirements', changefreq: 'weekly', priority: '0.85' },
    { path: '/?page=resume-builder', changefreq: 'weekly', priority: '0.8' },
    { path: '/?page=about', changefreq: 'monthly', priority: '0.75' },
    { path: '/?page=blog', changefreq: 'weekly', priority: '0.75' },
    { path: '/?page=contact', changefreq: 'monthly', priority: '0.7' },
    { path: '/refer', changefreq: 'weekly', priority: '0.7' },
  ];

  const seenLocs = new Set<string>();
  const urlsXml: string[] = [];

  const pushUrl = (loc: string, lastmod: string, changefreq: string, priority: string) => {
    if (seenLocs.has(loc)) return;
    seenLocs.add(loc);
    urlsXml.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
    );
  };

  for (const r of staticRoutes) {
    pushUrl(`${clean}${r.path}`, todayIso, r.changefreq, r.priority);
  }

  for (const job of jobs) {
    const pub = parseOptionalIsoDate(job.publishedDate || job.createdAt) || todayIso;
    pushUrl(`${clean}/jobs/${toJobSlug(job.id)}/`, pub, 'daily', '0.92');
  }

  for (const c of TOP_CITIES) {
    if (c.name === 'All India') continue;
    pushUrl(
      `${clean}/?page=jobs&city=${encodeURIComponent(c.name)}`,
      todayIso,
      'daily',
      '0.88'
    );
  }

  for (const spec of MEDICAL_SPECIALTIES) {
    pushUrl(
      `${clean}/?page=jobs&specialty=${encodeURIComponent(spec)}`,
      todayIso,
      'daily',
      '0.86'
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    '        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">',
    ...urlsXml,
    '</urlset>',
    '',
  ].join('\n');
}

function buildNoscriptSeoDirectory(jobs: SeoJobInput[], origin: string): string {
  const clean = origin.replace(/\/+$/, '');
  const jobItems = jobs
    .slice(0, 25)
    .map((j) => {
      const title = escapeHtmlAttr(j.position || j.title);
      const hosp = escapeHtmlAttr(j.hospitalName);
      const city = escapeHtmlAttr(j.city);
      const href = escapeHtmlAttr(`${clean}/?jobId=${encodeURIComponent(j.id)}`);
      return `<li><a href="${href}">${title} – ${hosp} (${city})</a></li>`;
    })
    .join('');
  const cityItems = TOP_CITIES.filter((c) => c.name !== 'All India')
    .map(
      (c) =>
        `<li><a href="${escapeHtmlAttr(`${clean}/?page=jobs&city=${encodeURIComponent(c.name)}`)}">Doctors Jobs in ${escapeHtmlAttr(c.name)}</a></li>`
    )
    .join('');

  return `<noscript><main><h1>JobsNath.com – Verified Doctors &amp; Hospital Jobs in India</h1><p>Pan-India specialist doctor recruitment by Vardhman Consultancy Services (Since 2012).</p><ul>${jobItems}</ul><h2>Doctor Jobs by City</h2><ul>${cityItems}</ul></main></noscript>`;
}

export async function injectGoogleForJobsSeoIntoHtml(
  htmlTemplate: string,
  req: Request
): Promise<string> {
  const urlObj = new URL(req.originalUrl || '/', 'https://jobsnath.com');
  const pathname = urlObj.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const origin = getPublicOrigin(req);

  const isAdminPath =
    pathname === '/admin-dashboard' ||
    pathname === '/admin' ||
    pathname === '/vcs-admin' ||
    pathname === '/admin-login' ||
    urlObj.searchParams.get('portal') === 'admin-dashboard' ||
    urlObj.searchParams.get('portal') === 'vcs-admin' ||
    urlObj.searchParams.get('portal') === 'admin';

  if (isAdminPath) {
    return htmlTemplate.replace(
      /<meta\s+name="robots"[^>]*>/i,
      '<meta name="robots" content="noindex, nofollow" />'
    );
  }

  const jobs = await getActiveJobsForSeo();
  const jobIdParam = (urlObj.searchParams.get('jobId') || '').trim();
  const pageParam = (urlObj.searchParams.get('page') || '').trim() as PageRoute;
  const cityParam = (urlObj.searchParams.get('city') || '').trim();
  const specParam = (urlObj.searchParams.get('specialty') || '').trim();
  const qParam = (urlObj.searchParams.get('q') || '').trim();
  const matchedJob = jobIdParam ? jobs.find((j) => j.id === jobIdParam) || null : null;

  const activeRoute: PageRoute =
    pathname === '/refer'
      ? 'refer'
      : matchedJob || cityParam || specParam || qParam
        ? 'jobs'
        : pageParam || 'home';

  const filterMeta =
    !matchedJob && activeRoute === 'jobs'
      ? buildJobsFilterMeta({ city: cityParam, specialty: specParam, query: qParam }, origin)
      : null;

  const meta = matchedJob
    ? {
        ...buildJobDetailMeta(matchedJob, origin),
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      }
    : filterMeta || getRouteSeoMeta(activeRoute, origin);

  let structuredData: unknown = null;
  if (matchedJob) {
    // Strictly emit single JobPosting JSON-LD in <head> of Job Detail Page only
    structuredData = [
      buildJobPostingJsonLd(matchedJob, origin),
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Doctor Jobs', item: `${origin}/?page=jobs` },
          {
            '@type': 'ListItem',
            position: 3,
            name: matchedJob.position || matchedJob.title,
            item: meta.canonicalUrl,
          },
        ],
      },
    ];
  } else if (activeRoute === 'home') {
    structuredData = buildFaqPageJsonLd(PORTAL_FAQS);
  } else if (activeRoute === 'jobs' && jobs.length > 0) {
    const cityNorm = cityParam.toLowerCase();
    const specNorm = specParam.toLowerCase();
    const matching = jobs.filter((job) => {
      if (cityNorm && cityNorm !== 'all' && cityNorm !== 'all india') {
        const hay = `${job.city || ''} ${job.state || ''} ${job.location || ''}`.toLowerCase();
        if (!hay.includes(cityNorm) && cityNorm !== 'all rajasthan') return false;
      }
      if (specNorm && specNorm !== 'all') {
        const haySpec = `${job.specialty || ''} ${job.department || ''} ${job.title || ''}`.toLowerCase();
        if (!haySpec.includes(specNorm)) return false;
      }
      return true;
    });
    const listJobs = (matching.length > 0 ? matching : jobs).slice(0, 25);
    const schemas: Record<string, unknown>[] = [];
    if (listJobs.length > 0) {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: meta.title.replace(' | JobsNath.com', ''),
        url: meta.canonicalUrl,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: listJobs.length,
          itemListElement: listJobs.map((j, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: j.position || j.title,
            url: `${origin}/?jobId=${encodeURIComponent(j.id)}`,
          })),
        },
      });
    }
    if (filterMeta) {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Doctor Jobs', item: `${origin}/?page=jobs` },
          {
            '@type': 'ListItem',
            position: 3,
            name: filterMeta.title.replace(' | JobsNath.com', ''),
            item: filterMeta.canonicalUrl,
          },
        ],
      });
    }
    structuredData = schemas.length > 0 ? schemas : null;
  }

  let out = htmlTemplate;
  const absoluteOgImage = `${origin}/og-jobsnath.jpg`;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeXml(meta.title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  if (meta.keywords) {
    out = out.replace(
      /<meta\s+name="keywords"[\s\S]*?\/>/i,
      `<meta name="keywords" content="${escapeHtmlAttr(meta.keywords)}" />`
    );
  }
  out = out.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/i,
    `<meta property="og:image" content="${escapeHtmlAttr(absoluteOgImage)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"[\s\S]*?\/>/i,
    `<meta name="twitter:image" content="${escapeHtmlAttr(absoluteOgImage)}" />`
  );

  const rawVerification = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();
  const contentMatch = rawVerification.match(/content\s*=\s*["']([^"']+)["']/i);
  const googleVerificationToken = contentMatch ? contentMatch[1].trim() : rawVerification;
  const hasExistingVerification = /<meta\s+name=["']google-site-verification["']/i.test(out);
  const extraHeadTags = [
    googleVerificationToken && !hasExistingVerification
      ? `<meta name="google-site-verification" content="${escapeHtmlAttr(googleVerificationToken)}" />`
      : '',
    `<link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    structuredData
      ? `<script id="jobsnath-jobposting-jsonld" type="application/ld+json">${safeJsonLdForHtml(structuredData)}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  out = out.replace('</head>', `    ${extraHeadTags}\n  </head>`);
  out = out.replace('<div id="root"></div>', `<div id="root"></div>\n    ${buildNoscriptSeoDirectory(jobs, origin)}`);
  return out;
}
