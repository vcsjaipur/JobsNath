import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANY_INFO, MEDICAL_SPECIALTIES, SHOWCASE_JOBS, TOP_CITIES } from '../src/data/catalog.ts';
import {
  buildJobPostingJsonLd,
  formatJobPageTitle,
  parseOptionalIsoDate,
  resolveIndianState,
  type SeoJobInput,
} from '../src/lib/googleForJobsSeo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const ORIGIN = 'https://jobsnath.com';
const FIRESTORE_PROJECT_ID = 'gen-lang-client-0995205990';
const FIRESTORE_SOURCES: Array<{ dbId: string; collection: string }> = [
  { dbId: 'ai-studio-e16f9494-f357-43a6-96c3-108ea201f188', collection: 'jobs' },
  { dbId: 'ai-studio-remixremixvardhm-67eea69c-5947-4aa9-960a-36c84f86e3c5', collection: 'jobs' },
  { dbId: 'ai-studio-4c14a740-576a-4f7b-a347-eaa56d111480', collection: 'publishedJobs' },
];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonLdForHtml(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function toSafeSlug(rawId: string): string {
  const cleaned = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'doctor-job';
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
    const fields =
      (field.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields || {};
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

function normalizeRawJob(id: string, raw: Record<string, unknown>): SeoJobInput | null {
  if (raw.isActive === false) return null;
  const st = String(raw.status || 'active').trim().toLowerCase();
  if (st !== 'active' && st !== 'open' && st !== 'published' && st !== '') return null;

  const validThrough = parseOptionalIsoDate(String(raw.validThrough || '').trim()) || undefined;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (validThrough && validThrough < todayIso) return null;

  const portalTarget = String(raw.targetPortal || raw.portalTarget || raw.portalSource || 'jobsnath')
    .trim()
    .toLowerCase();
  if (
    portalTarget &&
    portalTarget !== 'jobsnath' &&
    portalTarget !== 'both' &&
    portalTarget !== 'jobsnath.com'
  ) {
    return null;
  }

  const title = String(raw.position || raw.title || raw.jobTitle || '').trim();
  if (!title) return null;

  const locStr = String(raw.location || raw.city || 'Jaipur').trim();
  const locParts = locStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const city = String(raw.city || locParts[0] || 'Jaipur').trim();
  const state = resolveIndianState(city, String(raw.state || locParts[1] || ''));

  const [minExp, maxExp] = parseNumericPair(
    raw.experienceRequired ?? raw.experience,
    Number(raw.minExperience) || 0,
    Number(raw.maxExperience) || 0
  );
  const [minSal, maxSal] = parseNumericPair(
    raw.ctcBudget ?? raw.salary,
    Number(raw.minSalaryLpa) || 0,
    Number(raw.maxSalaryLpa) || 0
  );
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
    country: 'India',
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

async function fetchFirestoreSource(dbId: string, collection: string): Promise<SeoJobInput[]> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${dbId}/documents/${collection}?pageSize=100`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, Record<string, unknown>> }>;
    };
    const docs = Array.isArray(payload.documents) ? payload.documents : [];
    const out: SeoJobInput[] = [];
    for (const d of docs) {
      const id = String(d.name || '').split('/').pop() || '';
      if (!id || !d.fields) continue;
      const decoded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(d.fields)) {
        decoded[k] = decodeFirestoreField(v);
      }
      const mapped = normalizeRawJob(id, decoded);
      if (mapped) out.push(mapped);
    }
    return out;
  } catch {
    return [];
  }
}

async function collectAllJobs(): Promise<SeoJobInput[]> {
  const remoteSets = await Promise.all(
    FIRESTORE_SOURCES.map((s) => fetchFirestoreSource(s.dbId, s.collection))
  );
  const todayIso = new Date().toISOString().slice(0, 10);
  const bySlug = new Map<string, SeoJobInput>();
  for (const job of [...SHOWCASE_JOBS, ...remoteSets.flat()]) {
    const st = String(job.status || 'active').trim().toLowerCase();
    if (st !== 'active' && st !== 'open' && st !== 'published' && st !== '') continue;
    const validThrough = parseOptionalIsoDate(job.validThrough);
    if (validThrough && validThrough < todayIso) continue;
    const slug = toSafeSlug(job.id);
    if (!slug || bySlug.has(slug)) continue;
    bySlug.set(slug, { ...job, id: job.id });
  }
  return Array.from(bySlug.values());
}

function replaceHeadTags(
  baseHtml: string,
  opts: {
    title: string;
    description: string;
    keywords: string;
    canonicalUrl: string;
    jsonLd: unknown;
    staticMetaTag?: string;
  }
): string {
  let out = baseHtml;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(opts.title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeHtml(opts.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="keywords"[\s\S]*?\/>/i,
    `<meta name="keywords" content="${escapeHtml(opts.keywords)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeHtml(opts.title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeHtml(opts.description)}" />`
  );
  const absoluteOgImage = `${ORIGIN}/og-jobsnath.jpg`;
  out = out.replace(
    /<meta\s+property="og:url"[\s\S]*?\/>/i,
    `<meta property="og:url" content="${escapeHtml(opts.canonicalUrl)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/i,
    `<meta property="og:image" content="${escapeHtml(absoluteOgImage)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image:secure_url"[\s\S]*?\/>/i,
    `<meta property="og:image:secure_url" content="${escapeHtml(absoluteOgImage)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapeHtml(opts.title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapeHtml(opts.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"[\s\S]*?\/>/i,
    `<meta name="twitter:image" content="${escapeHtml(absoluteOgImage)}" />`
  );
  out = out.replace(
    /<link\s+rel="canonical"[\s\S]*?\/>/i,
    `<link rel="canonical" href="${escapeHtml(opts.canonicalUrl)}" />`
  );

  // Replace root index.html ld+json block with strict page-specific JSON-LD inside <head>
  out = out.replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i, '');

  const injectedHead = [
    opts.staticMetaTag || '',
    `<script id="jobsnath-jobposting-jsonld" type="application/ld+json">${safeJsonLdForHtml(opts.jsonLd)}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ');

  out = out.replace('</head>', `    ${injectedHead}\n  </head>`);
  return out;
}

function formatStaticSalary(minSalaryLpa: number, maxSalaryLpa: number): string {
  if (minSalaryLpa > 0 && maxSalaryLpa > 0) {
    return minSalaryLpa === maxSalaryLpa
      ? `₹${minSalaryLpa} LPA`
      : `₹${minSalaryLpa}–₹${maxSalaryLpa} LPA`;
  }
  return 'As per current market (Negotiable)';
}

function buildStaticJobBody(job: SeoJobInput, allJobs: SeoJobInput[]): string {
  const title = job.position || job.title;
  const state = resolveIndianState(job.city, job.state);
  const salaryText = formatStaticSalary(job.minSalaryLpa, job.maxSalaryLpa);
  const related = allJobs
    .filter((j) => j.id !== job.id)
    .slice(0, 8)
    .map(
      (j) =>
        `<li><a href="/jobs/${escapeHtml(toSafeSlug(j.id))}/">${escapeHtml(j.position || j.title)} – ${escapeHtml(j.city)} (${escapeHtml(j.specialty)})</a></li>`
    )
    .join('');

  return `<main style="max-width:960px;margin:0 auto;padding:32px 20px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;line-height:1.6;">
      <nav aria-label="Breadcrumb" style="font-size:13px;color:#475569;margin-bottom:16px;">
        <a href="/">Home</a> &rsaquo; <a href="/jobs/">Doctor Jobs in India</a> &rsaquo; <span>${escapeHtml(title)}</span>
      </nav>
      <article>
        <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0B4F8C;margin:0 0 8px;">JobsNath.com · Doctors &amp; Hospital Jobs</p>
        <h1 style="font-size:28px;margin:0 0 12px;color:#071D3C;">${escapeHtml(title)}</h1>
        <p style="font-size:15px;color:#334155;margin:0 0 20px;"><strong>${escapeHtml(job.hospitalName)}</strong> · ${escapeHtml(job.city)}, ${escapeHtml(state)}, India</p>
        <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:24px;">
          <div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Branch / Specialty</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(job.specialty)}</dd></div>
          <div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Qualification</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(job.qualification)}</dd></div>
          <div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Annual Package</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(salaryText)}</dd></div>
          <div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Experience</dt><dd style="margin:4px 0 0;font-weight:600;">${job.minExperience}–${job.maxExperience} Years</dd></div>
          <div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Location</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(job.city)}, ${escapeHtml(state)}, India</dd></div>
          <div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Employment Type</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(job.employmentType || 'Full-Time')}</dd></div>
          ${parseOptionalIsoDate(job.publishedDate || job.createdAt) ? `<div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Date Posted</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(String(parseOptionalIsoDate(job.publishedDate || job.createdAt)))}</dd></div>` : ''}
          ${parseOptionalIsoDate(job.validThrough) ? `<div><dt style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Valid Through</dt><dd style="margin:4px 0 0;font-weight:600;">${escapeHtml(String(parseOptionalIsoDate(job.validThrough)))}</dd></div>` : ''}
        </dl>
        <section style="margin-bottom:24px;">
          <h2 style="font-size:18px;color:#0f172a;margin:0 0 8px;">Job Description</h2>
          <p style="color:#334155;">${escapeHtml(job.description || `${title} opening at ${job.hospitalName} in ${job.city}, ${state}, India.`)}</p>
        </section>
        <section style="margin-bottom:24px;padding:16px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;">
          <h2 style="font-size:16px;color:#071D3C;margin:0 0 8px;">How to Apply</h2>
          <p style="margin:0 0 8px;color:#334155;">Apply directly online on JobsNath.com (no login required), or reach Vardhman Consultancy Services:</p>
          <p style="margin:0;font-size:14px;color:#0f172a;">Phone / WhatsApp: <strong>${escapeHtml(COMPANY_INFO.mobile)}</strong> · Email: <strong>${escapeHtml(COMPANY_INFO.email)}</strong> · Office: ${escapeHtml(COMPANY_INFO.address)}</p>
        </section>
        <p style="margin:24px 0;">
          <a href="/?jobId=${encodeURIComponent(job.id)}" style="display:inline-block;background:#0B4F8C;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;">Apply Directly on JobsNath.com (No Login Required)</a>
        </p>
      </article>
      <aside style="border-top:1px solid #e2e8f0;padding-top:20px;margin-top:32px;">
        <h2 style="font-size:16px;color:#0f172a;margin:0 0 10px;">More Verified Doctor &amp; Hospital Jobs in India</h2>
        <ul style="padding-left:18px;color:#0B4F8C;">${related}</ul>
      </aside>
    </main>`;
}

function buildStaticDirectoryBody(jobs: SeoJobInput[]): string {
  const cards = jobs
    .map((job) => {
      const slug = toSafeSlug(job.id);
      const state = resolveIndianState(job.city, job.state);
      const salaryText = formatStaticSalary(job.minSalaryLpa, job.maxSalaryLpa);
      return `<li style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:12px;">
        <h2 style="font-size:18px;margin:0 0 6px;"><a href="/jobs/${escapeHtml(slug)}/" style="color:#0B4F8C;text-decoration:none;">${escapeHtml(job.position || job.title)}</a></h2>
        <p style="margin:0 0 4px;font-size:14px;color:#334155;"><strong>${escapeHtml(job.hospitalName)}</strong> · ${escapeHtml(job.city)}, ${escapeHtml(state)}, India</p>
        <p style="margin:0;font-size:13px;color:#475569;">${escapeHtml(job.specialty)} · ${escapeHtml(job.qualification)} · ${escapeHtml(salaryText)} · ${job.minExperience}–${job.maxExperience} yrs</p>
      </li>`;
    })
    .join('\n');

  return `<main style="max-width:980px;margin:0 auto;padding:32px 20px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;">
    <h1 style="font-size:30px;margin:0 0 10px;color:#071D3C;">Live Doctors &amp; Hospital Jobs in Jaipur &amp; Rajasthan — JobsNath.com</h1>
    <p style="color:#334155;margin:0 0 24px;">Entry level, middle level, and top level doctor jobs across all branches — MBBS/RMO, Cardiology, CTVS, Neurology, Oncology, Orthopaedics, Critical Care, Emergency, General Medicine, General Surgery, OBG, Pediatrics, Radiology, Anaesthesia, Nephrology, Urology, Gastroenterology, Pulmonology, Endocrinology, Dermatology, Ophthalmology, ENT, Psychiatry, Pathology, Dental, AYUSH, Medical College Faculty &amp; Hospital Administration in Jaipur, Jodhpur, Udaipur, Kota, Ajmer, Bikaner, Alwar, Bhilwara, Sikar &amp; Pali.</p>
    <ul style="list-style:none;padding:0;margin:0;">${cards}</ul>
  </main>`;
}

function buildSitemap(jobs: SeoJobInput[]): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  const rows: string[] = [];

  const push = (loc: string, lastmod: string, changefreq: string, priority: string) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    rows.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
    );
  };

  const staticRoutes: Array<[string, string, string]> = [
    ['/', 'daily', '1.0'],
    ['/jobs/', 'hourly', '0.96'],
    ['/?page=jobs', 'hourly', '0.95'],
    ['/?page=submit-requirements', 'weekly', '0.85'],
    ['/?page=resume-builder', 'weekly', '0.80'],
    ['/?page=about', 'monthly', '0.75'],
    ['/?page=blog', 'weekly', '0.75'],
    ['/?page=contact', 'monthly', '0.70'],
    ['/refer', 'weekly', '0.70'],
  ];
  for (const [p, freq, prio] of staticRoutes) {
    push(`${ORIGIN}${p}`, todayIso, freq, prio);
  }

  for (const job of jobs) {
    const slug = toSafeSlug(job.id);
    const pub = (job.publishedDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
      ? String(job.publishedDate).slice(0, 10)
      : todayIso;
    push(`${ORIGIN}/jobs/${slug}/`, pub, 'daily', '0.92');
  }

  for (const c of TOP_CITIES) {
    if (c.name === 'All India') continue;
    push(`${ORIGIN}/?page=jobs&city=${encodeURIComponent(c.name)}`, todayIso, 'daily', '0.88');
  }

  for (const spec of MEDICAL_SPECIALTIES) {
    push(`${ORIGIN}/?page=jobs&specialty=${encodeURIComponent(spec)}`, todayIso, 'daily', '0.86');
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    '        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">',
    ...rows,
    '</urlset>',
    '',
  ].join('\n');
}

function buildLlmsTxt(jobs: SeoJobInput[]): string {
  const latestLines = jobs.map((job) => {
    const slug = toSafeSlug(job.id);
    const title = String(job.position || job.title).trim();
    const city = String(job.city || 'India').trim();
    return `- ${title} in ${city}: ${ORIGIN}/jobs/${slug}/`;
  });

  return [
    '# JobsNath.com',
    '> JobsNath.com is a job portal for Doctors, medical, healthcare, and hospital jobs in India.',
    'JobsNath.com helps MBBS, MD, MS, BDS, MDS, BAMS, BHMS, Nursing, Pharmacy, Lab Technician, and Paramedical candidates find jobs in hospitals, clinics, nursing homes, diagnostic centres, and healthcare organisations across India.',
    '## Main Pages',
    `- Home: ${ORIGIN}/`,
    `- All Jobs: ${ORIGIN}/jobs/`,
    `- Sitemap: ${ORIGIN}/sitemap.xml`,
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

async function main() {
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('dist/index.html not found. Run vite build first.');
  }
  const baseHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
  const jobs = await collectAllJobs();

  const jobsDir = path.join(DIST_DIR, 'jobs');
  // Remove stale job folders so expired/removed jobs never linger as static HTML
  if (fs.existsSync(jobsDir)) {
    fs.rmSync(jobsDir, { recursive: true, force: true });
  }
  fs.mkdirSync(jobsDir, { recursive: true });

  // 1. Static HTML + JobPosting JSON-LD page for EVERY individual live job
  for (const job of jobs) {
    const slug = toSafeSlug(job.id);
    const state = resolveIndianState(job.city, job.state);
    const canonicalUrl = `${ORIGIN}/jobs/${slug}/`;
    const schema = buildJobPostingJsonLd(job, ORIGIN);
    schema.url = canonicalUrl;

    const titleText = job.position || job.title;
    const salaryText = formatStaticSalary(job.minSalaryLpa, job.maxSalaryLpa);
    const pageTitle = formatJobPageTitle(titleText, job.city);
    const description = `Apply for ${titleText} at ${job.hospitalName} in ${job.city}, ${state} (${job.qualification ? `${job.qualification}, ` : ''}${salaryText}) on JobsNath.com.`;
    const keywords = [
      titleText,
      `${job.specialty} jobs in ${job.city}`,
      `${job.specialty} jobs in ${state}`,
      `${job.qualification} jobs India`,
      job.hospitalName,
      'Doctors Jobs in India',
      'JobsNath.com',
    ].join(', ');

    const jsonLd = [
      schema,
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Doctor Jobs', item: `${ORIGIN}/jobs/` },
          { '@type': 'ListItem', position: 3, name: titleText, item: canonicalUrl },
        ],
      },
    ];

    let jobHtml = replaceHeadTags(baseHtml, {
      title: pageTitle,
      description: description.length > 158 ? `${description.slice(0, 155)}...` : description,
      keywords,
      canonicalUrl,
      jsonLd,
      staticMetaTag: `<meta name="jobsnath-static-job" content="${escapeHtml(job.id)}" />`,
    });

    jobHtml = jobHtml.replace(
      '<div id="root"></div>',
      `<div id="root">${buildStaticJobBody(job, jobs)}</div>`
    );

    const outDir = path.join(jobsDir, slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), jobHtml, 'utf-8');
  }

  // 2. Static HTML directory at /jobs/index.html (CollectionPage + ItemList, no bulk JobPosting)
  const dirCanonical = `${ORIGIN}/jobs/`;
  const dirJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Live Doctors & Hospital Jobs in India – JobsNath.com',
    url: dirCanonical,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: jobs.length,
      itemListElement: jobs.map((job, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `${job.position || job.title} – ${job.city}`,
        url: `${ORIGIN}/jobs/${toSafeSlug(job.id)}/`,
      })),
    },
  };
  let dirHtml = replaceHeadTags(baseHtml, {
    title: 'Live Doctors & Hospital Jobs in India | JobsNath.com',
    description:
      'Browse verified Cardiologist, Medical Oncologist, Radiologist, Neurologist, Surgeon, MBBS RMO, Nursing & Hospital jobs across India on JobsNath.com.',
    keywords:
      'Cardiologist Jobs India, Medical Oncologist Jobs India, Radiologist Jobs India, Doctors Jobs in India, Hospital Vacancies, JobsNath.com',
    canonicalUrl: dirCanonical,
    jsonLd: dirJsonLd,
  });
  dirHtml = dirHtml.replace(
    '<div id="root"></div>',
    `<div id="root">${buildStaticDirectoryBody(jobs)}</div>`
  );
  fs.writeFileSync(path.join(jobsDir, 'index.html'), dirHtml, 'utf-8');

  // 3. Regenerate sitemap.xml with all live static /jobs/<slug>/ pages + main & category routes
  const sitemapXml = buildSitemap(jobs);
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml, 'utf-8');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml, 'utf-8');

  // 4. Regenerate llms.txt with exact requested template + all live job URLs
  const llmsTxt = buildLlmsTxt(jobs);
  fs.writeFileSync(path.join(DIST_DIR, 'llms.txt'), llmsTxt, 'utf-8');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'llms.txt'), llmsTxt, 'utf-8');

  console.info(
    `[Static Jobs SEO] Generated ${jobs.length} static job HTML pages under dist/jobs/<slug>/index.html + dist/jobs/index.html + sitemap.xml + llms.txt`
  );
}

main().catch((err) => {
  console.error('[Static Jobs SEO] Generation failed:', err);
  process.exit(1);
});
