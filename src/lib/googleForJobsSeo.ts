import type { MedicalJob, PageRoute } from '../types';

export interface SeoJobInput {
  id: string;
  mandateCode?: string;
  title: string;
  position?: string;
  jobTitle?: string;
  hospitalName: string;
  companyName?: string;
  specialty: string;
  department?: string;
  qualification: string;
  city: string;
  state: string;
  location?: string;
  country?: string;
  minExperience: number;
  maxExperience: number;
  minSalaryLpa: number;
  maxSalaryLpa: number;
  employmentType: string;
  description: string;
  jdSummary?: string;
  publishedDate?: string;
  validThrough?: string;
  createdAt?: unknown;
  openingsCount?: number;
  status?: string;
  structuredJd?: {
    overview?: string;
    responsibilities?: string;
    candidateProfile?: string;
    keySkills?: string[];
    employmentType?: string;
    perks?: string;
  };
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const ALL_DOCTOR_BRANCHES = [
  'MBBS',
  'Medical Officer',
  'RMO',
  'DMO',
  'Duty Doctor',
  'Casualty Medical Officer',
  'ICU Doctor',
  'Emergency Doctor',
  'General Medicine',
  'General Physician',
  'General Surgeon',
  'Laparoscopic Surgeon',
  'Anaesthetist',
  'Anesthesiologist',
  'Radiologist',
  'Pathologist',
  'Cardiologist',
  'Cardiac Surgeon',
  'Cardio Thoracic Surgeon',
  'Neurologist',
  'Neurosurgeon',
  'Nephrologist',
  'Urologist',
  'Gastroenterologist',
  'Gastro Surgeon',
  'Endocrinologist',
  'Diabetologist',
  'Oncologist',
  'Surgical Oncologist',
  'Medical Oncologist',
  'Orthopaedic Surgeon',
  'Joint Replacement Surgeon',
  'Spine Surgeon',
  'Paediatrician',
  'Neonatologist',
  'Gynaecologist',
  'Obstetrician',
  'DGO',
  'Dermatologist',
  'Ophthalmologist',
  'ENT Surgeon',
  'Psychiatrist',
  'Pulmonologist',
  'Chest Physician',
  'Rheumatologist',
  'Hematologist',
  'Plastic Surgeon',
  'Vascular Surgeon',
  'Paediatric Surgeon',
  'Dental Surgeon',
  'MDS',
  'BDS',
  'Ayurvedic Doctor',
  'BAMS',
  'Homeopathic Doctor',
  'BHMS',
  'Physiotherapist',
  'Staff Nurse',
  'Nursing Sister',
  'OT Technician',
  'Lab Technician',
  'X-Ray Technician',
  'Dialysis Technician',
  'Hospital Administrator',
  'Hospital Manager',
] as const;

const CITY_TO_STATE_MAP: Record<string, string> = {
  jaipur: 'Rajasthan',
  ajmer: 'Rajasthan',
  kota: 'Rajasthan',
  udaipur: 'Rajasthan',
  jodhpur: 'Rajasthan',
  bhilwara: 'Rajasthan',
  alwar: 'Rajasthan',
  bikaner: 'Rajasthan',
  sikar: 'Rajasthan',
  pali: 'Rajasthan',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  noida: 'Uttar Pradesh',
  ghaziabad: 'Uttar Pradesh',
  lucknow: 'Uttar Pradesh',
  kanpur: 'Uttar Pradesh',
  varanasi: 'Uttar Pradesh',
  agra: 'Uttar Pradesh',
  meerut: 'Uttar Pradesh',
  prayagraj: 'Uttar Pradesh',
  gurgaon: 'Haryana',
  gurugram: 'Haryana',
  faridabad: 'Haryana',
  rohtak: 'Haryana',
  hisar: 'Haryana',
  panipat: 'Haryana',
  mumbai: 'Maharashtra',
  pune: 'Maharashtra',
  nagpur: 'Maharashtra',
  nashik: 'Maharashtra',
  thane: 'Maharashtra',
  aurangabad: 'Maharashtra',
  'navi mumbai': 'Maharashtra',
  bangalore: 'Karnataka',
  bengaluru: 'Karnataka',
  mysuru: 'Karnataka',
  mangaluru: 'Karnataka',
  hubballi: 'Karnataka',
  hyderabad: 'Telangana',
  warangal: 'Telangana',
  visakhapatnam: 'Andhra Pradesh',
  vijayawada: 'Andhra Pradesh',
  chennai: 'Tamil Nadu',
  coimbatore: 'Tamil Nadu',
  madurai: 'Tamil Nadu',
  kochi: 'Kerala',
  thiruvananthapuram: 'Kerala',
  kozhikode: 'Kerala',
  ahmedabad: 'Gujarat',
  surat: 'Gujarat',
  vadodara: 'Gujarat',
  rajkot: 'Gujarat',
  gandhinagar: 'Gujarat',
  indore: 'Madhya Pradesh',
  bhopal: 'Madhya Pradesh',
  jabalpur: 'Madhya Pradesh',
  gwalior: 'Madhya Pradesh',
  chandigarh: 'Chandigarh',
  mohali: 'Punjab',
  ludhiana: 'Punjab',
  amritsar: 'Punjab',
  jalandhar: 'Punjab',
  dehradun: 'Uttarakhand',
  haridwar: 'Uttarakhand',
  shimla: 'Himachal Pradesh',
  srinagar: 'Jammu and Kashmir',
  jammu: 'Jammu and Kashmir',
  patna: 'Bihar',
  gaya: 'Bihar',
  ranchi: 'Jharkhand',
  jamshedpur: 'Jharkhand',
  raipur: 'Chhattisgarh',
  bilaspur: 'Chhattisgarh',
  bhubaneswar: 'Odisha',
  cuttack: 'Odisha',
  kolkata: 'West Bengal',
  siliguri: 'West Bengal',
  guwahati: 'Assam',
  panaji: 'Goa',
};

export function resolveIndianState(city?: string, rawState?: string): string {
  const cleanedState = String(rawState || '').trim();
  if (cleanedState && cleanedState.toLowerCase() !== 'india' && cleanedState.toLowerCase() !== 'pan india') {
    return cleanedState;
  }
  const cityKey = String(city || '').trim().toLowerCase();
  if (CITY_TO_STATE_MAP[cityKey]) return CITY_TO_STATE_MAP[cityKey];
  for (const [k, st] of Object.entries(CITY_TO_STATE_MAP)) {
    if (cityKey.includes(k)) return st;
  }
  return 'Rajasthan';
}

function inferBranchAndCredential(job: SeoJobInput): {
  occupationalCategory: string;
  credentialCategory: 'postgraduate degree' | 'bachelor degree' | 'professional certificate';
  defaultQualification: string;
} {
  const hay = `${job.position || ''} ${job.title || ''} ${job.specialty || ''} ${job.department || ''} ${job.qualification || ''}`.toLowerCase();

  // Super-specialty & PG Doctor branches (DM/MCh/DrNB/MD/MS/DNB/DGO/MDS)
  if (/(\bdm\b|\bmch\b|drnb|cardio|neuro|nephro|urol|gastro|endocrin|diabetolog|oncolog|surgical onco|medical onco|rheumatolog|hematolog|plastic|vascular|paediatric surg|pediatric surg|neonatolog|joint replacement|spine surg)/i.test(hay)) {
    return {
      occupationalCategory: job.specialty || 'Super-Specialist Doctor',
      credentialCategory: 'postgraduate degree',
      defaultQualification: 'MD / MS / DM / MCh / DNB',
    };
  }
  if (/(\bmd\b|\bms\b|\bdnb\b|\bdgo\b|\bmds\b|general medicine|general physician|general surg|laparoscop|anaesth|anesth|radiolog|patholog|orthopaed|orthoped|paediatri|pediatri|gynaecolog|gynecolog|obstetric|dermatolog|ophthalmolog|ent\b|psychiatr|pulmonolog|chest physician|hospital admin|hospital manager|\bmha\b)/i.test(hay)) {
    return {
      occupationalCategory: job.specialty || 'Specialist Doctor',
      credentialCategory: 'postgraduate degree',
      defaultQualification: 'MD / MS / DNB / DGO',
    };
  }
  // Technician / Diploma / Nursing Sister support roles
  if (/(ot technician|lab technician|x-ray technician|xray technician|dialysis technician|dmlt|bmlt|gnm)/i.test(hay)) {
    return {
      occupationalCategory: job.specialty || 'Hospital Technician & Paramedical',
      credentialCategory: 'professional certificate',
      defaultQualification: 'Diploma / B.Sc Paramedical (NABL/NABH Experienced)',
    };
  }
  // Graduate Doctor / Dental / AYUSH / Physio / Staff Nurse
  if (/(physiotherap|\bbpt\b|\bmpt\b|staff nurse|nursing sister|b\.sc nursing|m\.sc nursing|\bbds\b|dental|\bbams\b|ayurved|\bbhms\b|homeopath|\bmbbs\b|medical officer|\brmo\b|\bdmo\b|duty doctor|casualty|icu doctor|emergency doctor)/i.test(hay)) {
    return {
      occupationalCategory: job.specialty || 'Doctor & Hospital Staff',
      credentialCategory: 'bachelor degree',
      defaultQualification: 'MBBS / BDS / BAMS / BHMS / B.Sc Nursing / BPT',
    };
  }

  return {
    occupationalCategory: job.specialty || 'Medical & Healthcare',
    credentialCategory: 'postgraduate degree',
    defaultQualification: 'MBBS / MD / MS / DM / MCh / DNB / DGO',
  };
}

export function parseOptionalIsoDate(raw?: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate?: unknown }).toDate === 'function') {
    const dt = (raw as { toDate: () => Date }).toDate();
    return dt instanceof Date && !Number.isNaN(dt.getTime()) ? dt.toISOString().slice(0, 10) : null;
  }
  const cleaned = String(raw).trim();
  if (!cleaned) return null;
  const ymd = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  }
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

export function formatJobPageTitle(rawTitle: string, city: string): string {
  const cleanTitle = String(rawTitle || 'Doctor Opening').trim();
  const cleanCity = String(city || 'India').trim();
  const suffix = /\bjob\s*$/i.test(cleanTitle) ? 'in' : 'Job in';
  return `${cleanTitle} ${suffix} ${cleanCity} | JobsNath.com`;
}

export function mapGoogleEmploymentType(raw?: string): string {
  const s = String(raw || '').toLowerCase();
  if (s.includes('part')) return 'PART_TIME';
  if (s.includes('locum') || s.includes('visiting') || s.includes('contract')) return 'CONTRACTOR';
  if (s.includes('fellow') || s.includes('intern') || s.includes('registrar')) return 'INTERN';
  if (s.includes('per diem')) return 'PER_DIEM';
  if (s.includes('temp')) return 'TEMPORARY';
  return 'FULL_TIME';
}

function buildHtmlListBlock(heading: string, body: string): string {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s•\-*]+/, '').trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  if (lines.length === 1) {
    return `<p><strong>${escapeHtmlText(heading)}:</strong> ${escapeHtmlText(lines[0])}</p>`;
  }
  const items = lines.map((line) => `<li>${escapeHtmlText(line)}</li>`).join('');
  return `<p><strong>${escapeHtmlText(heading)}:</strong></p><ul>${items}</ul>`;
}

export function buildJobPostingHtmlDescription(job: SeoJobInput): string {
  const sjd = job.structuredJd;
  const parts: string[] = [];

  if (sjd?.overview) {
    parts.push(`<p><strong>Role Overview:</strong> ${escapeHtmlText(sjd.overview)}</p>`);
  }
  if (sjd?.responsibilities) {
    parts.push(buildHtmlListBlock('Roles & Responsibilities', sjd.responsibilities));
  }
  if (sjd?.candidateProfile) {
    parts.push(buildHtmlListBlock('Desired Candidate Profile & Qualification', sjd.candidateProfile));
  }
  if (sjd?.keySkills && sjd.keySkills.length > 0) {
    parts.push(
      `<p><strong>Key Clinical Skills:</strong> ${escapeHtmlText(sjd.keySkills.join(', '))}</p>`
    );
  }
  if (sjd?.perks) {
    parts.push(`<p><strong>Perks &amp; Benefits:</strong> ${escapeHtmlText(sjd.perks)}</p>`);
  }

  if (parts.length === 0) {
    const raw = String(job.jdSummary || job.description || '').trim();
    if (raw) {
      const paragraphs = raw
        .split(/\r?\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const p of paragraphs) {
        parts.push(`<p>${escapeHtmlText(p).replace(/\r?\n/g, '<br/>')}</p>`);
      }
    }
  }

  const hospital = String(job.hospitalName || job.companyName || 'Partner Multi-Specialty Hospital').trim();
  const city = String(job.city || job.location || 'Jaipur').trim();
  const state = resolveIndianState(city, job.state);
  const qual = String(job.qualification || '').trim();
  const spec = String(job.specialty || job.department || '').trim();

  if (parts.length === 0) {
    parts.push(
      `<p>${escapeHtmlText(job.position || job.title)} opening at ${escapeHtmlText(hospital)} in ${escapeHtmlText(city)}, ${escapeHtmlText(state)}, India.</p>`
    );
  }

  parts.push(
    `<p><strong>Hiring Partner Hospital:</strong> ${escapeHtmlText(hospital)} | <strong>Job Location:</strong> ${escapeHtmlText(city)}, ${escapeHtmlText(state)}, India | <strong>Branch / Department:</strong> ${escapeHtmlText(spec || 'Healthcare & Medical')} | <strong>Qualification:</strong> ${escapeHtmlText(qual || 'MBBS / MD / MS / DM / MCh / DNB / DGO')} | <strong>Recruiter:</strong> Vardhman Consultancy Services, Jaipur, Rajasthan (Since 2012) — JobsNath.com</p>`
  );

  return parts.join('');
}

export function toJobSlug(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'doctor-job';
}

export function buildJobPostingJsonLd(job: SeoJobInput, originUrl: string): Record<string, unknown> {
  const cleanOrigin = originUrl.replace(/\/+$/, '');
  const title = String(job.position || job.title || job.jobTitle || 'Specialist Doctor').trim();
  const city = String(job.city || job.location || 'Jaipur').trim();
  const state = resolveIndianState(city, job.state);
  const branchInfo = inferBranchAndCredential(job);
  const hospitalName = String(
    job.hospitalName || job.companyName || 'Vardhman Consultancy Services'
  ).trim();
  const qualification = String(
    job.qualification || job.structuredJd?.candidateProfile || ''
  ).trim();
  const datePosted = parseOptionalIsoDate(job.publishedDate || job.createdAt);
  const validThrough = parseOptionalIsoDate(job.validThrough);
  const jobUrl = `${cleanOrigin}/jobs/${toJobSlug(job.id)}/`;

  const minLpa = Number(job.minSalaryLpa) || 0;
  const maxLpa = Number(job.maxSalaryLpa) || 0;
  const minExp = Math.max(0, Number(job.minExperience) || 0);

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title,
    description: buildJobPostingHtmlDescription(job),
    identifier: {
      '@type': 'PropertyValue',
      name: 'JobsNath.com – Vardhman Consultancy Services',
      value: job.mandateCode || job.id,
    },
    ...(datePosted ? { datePosted } : {}),
    ...(validThrough ? { validThrough } : {}),
    employmentType: mapGoogleEmploymentType(job.structuredJd?.employmentType || job.employmentType),
    hiringOrganization: {
      '@type': 'Organization',
      name: hospitalName,
      sameAs: 'https://jobsnath.com',
      logo: `${cleanOrigin}/og-jobsnath.jpg`,
    },
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        addressLocality: city,
        addressRegion: state,
        addressCountry: 'IN',
      },
    },
    applicantLocationRequirements: {
      '@type': 'Country',
      name: 'India',
    },
    industry: 'Healthcare & Medical Services',
    occupationalCategory: branchInfo.occupationalCategory,
    ...(qualification ? { qualifications: qualification } : {}),
    educationRequirements: {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: branchInfo.credentialCategory,
    },
    directApply: true,
    url: jobUrl,
  };

  if (minLpa > 0 || maxLpa > 0) {
    const minInr = Math.round((minLpa > 0 ? minLpa : maxLpa) * 100000);
    const maxInr = Math.round((maxLpa >= minLpa ? maxLpa : minLpa) * 100000);
    schema.baseSalary = {
      '@type': 'MonetaryAmount',
      currency: 'INR',
      value: {
        '@type': 'QuantitativeValue',
        ...(minInr === maxInr ? { value: minInr } : { minValue: minInr, maxValue: maxInr }),
        unitText: 'YEAR',
      },
    };
  }

  if (minExp > 0) {
    schema.experienceRequirements = {
      '@type': 'OccupationalExperienceRequirements',
      monthsOfExperience: Math.round(minExp * 12),
    };
  }

  if (job.openingsCount && job.openingsCount > 0) {
    schema.totalJobOpenings = job.openingsCount;
  }

  return schema;
}

export function buildJobDetailMeta(job: SeoJobInput, originUrl: string) {
  const titleText = String(job.position || job.title || job.jobTitle || 'Doctor Opening').trim();
  const hospital = String(job.hospitalName || job.companyName || 'Partner Hospital').trim();
  const city = String(job.city || job.location || 'India').trim();
  const minLpa = Number(job.minSalaryLpa) || 0;
  const maxLpa = Number(job.maxSalaryLpa) || 0;
  const salarySnippet =
    minLpa > 0 && maxLpa > 0
      ? ` · ₹${minLpa}L–₹${maxLpa}L/yr`
      : maxLpa > 0
        ? ` · Up to ₹${maxLpa}L/yr`
        : '';

  const pageTitle = formatJobPageTitle(titleText, city);
  const rawSummary = String(
    job.structuredJd?.overview || job.jdSummary || job.description || ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const descBase = `Apply for ${titleText} at ${hospital} in ${city}${salarySnippet}. ${rawSummary}`;
  const description = descBase.length > 158 ? `${descBase.slice(0, 155)}...` : descBase;
  const canonicalUrl = `${originUrl.replace(/\/+$/, '')}/jobs/${toJobSlug(job.id)}/`;

  return {
    title: pageTitle,
    description,
    canonicalUrl,
    keywords: [
      titleText,
      `${titleText} jobs in ${city}`,
      `${job.specialty || 'Doctor'} jobs in ${city}`,
      hospital,
      'Doctors Jobs in India',
      'JobsNath.com',
    ]
      .filter(Boolean)
      .join(', '),
  };
}

export function buildFaqPageJsonLd(
  faqs: ReadonlyArray<{ q: string; a: string }>
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

export function buildJobsFilterMeta(
  filters: { city?: string; specialty?: string; query?: string },
  originUrl: string
) {
  const cleanOrigin = originUrl.replace(/\/+$/, '');
  const city = String(filters.city || '').trim();
  const specialty = String(filters.specialty || '').trim();
  const query = String(filters.query || '').trim();

  const hasCity = Boolean(city && city !== 'All' && city !== 'All India');
  const hasSpec = Boolean(specialty && specialty !== 'All');
  const hasQuery = Boolean(query);

  if (!hasCity && !hasSpec && !hasQuery) {
    return null;
  }

  const queryParts: string[] = ['page=jobs'];
  if (hasCity) queryParts.push(`city=${encodeURIComponent(city)}`);
  if (hasSpec) queryParts.push(`specialty=${encodeURIComponent(specialty)}`);
  if (hasQuery) queryParts.push(`q=${encodeURIComponent(query)}`);

  const roleLabel = hasSpec ? specialty : hasQuery ? query : 'Doctors & Specialist';
  const locLabel = hasCity ? city : 'India';

  const title = `${roleLabel} Jobs in ${locLabel} | JobsNath.com`;
  const description = `Apply directly to verified ${roleLabel} hospital vacancies in ${locLabel} on JobsNath.com by Vardhman Consultancy Services (Since 2012). Zero login needed.`;

  return {
    title: title.length > 96 ? `${title.slice(0, 80).trim()} | JobsNath.com` : title,
    description: description.length > 158 ? `${description.slice(0, 155)}...` : description,
    keywords: [
      `${roleLabel} jobs in ${locLabel}`,
      `Doctors jobs in ${locLabel}`,
      `${locLabel} hospital vacancies`,
      'Medical recruitment India',
      'JobsNath.com',
    ].join(', '),
    canonicalUrl: `${cleanOrigin}/?${queryParts.join('&')}`,
    robots: 'index, follow, max-snippet:-1, max-image-preview:large',
  };
}

export function getRouteSeoMeta(page: PageRoute, originUrl: string) {
  const cleanOrigin = originUrl.replace(/\/+$/, '');
  switch (page) {
    case 'jobs':
      return {
        title: 'Doctors & Hospital Jobs in India | JobsNath.com',
        description:
          'Browse verified specialist doctor, MD, MS, DM, DNB, MBBS RMO, and medical college faculty openings across Jaipur, Rajasthan & India. Apply directly without login.',
        keywords:
          'Doctors Jobs in India, Hospital Vacancies, Consultant Cardiologist Jobs, Radiologist Jobs, MBBS RMO Jobs, Medical Faculty Recruitment, JobsNath',
        canonicalUrl: `${cleanOrigin}/?page=jobs`,
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      };
    case 'refer':
      return {
        title: 'JobsNath.com Refer & Earn – Refer Doctor & Earn Rewards',
        description:
          'Refer specialist doctors and hospitals to JobsNath.com (Vardhman Consultancy Since 2012) and earn points, gifts, and ₹1,000 placement rewards.',
        keywords: 'JobsNath Referral, Refer Doctor Earn, Medical Job Referral India',
        canonicalUrl: `${cleanOrigin}/refer`,
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      };
    case 'about':
      return {
        title: 'About JobsNath.com – Vardhman Consultancy Services (Since 2012)',
        description:
          'Pan-India medical recruitment & hospital staffing specialist since 2012 in Jaipur, Rajasthan. Connecting verified doctors with NABH hospitals & medical colleges.',
        keywords: 'Vardhman Consultancy Services Jaipur, Medical Recruitment Agency India, JobsNath',
        canonicalUrl: `${cleanOrigin}/?page=about`,
        robots: 'index, follow',
      };
    case 'submit-requirements':
      return {
        title: 'Hire Doctors & Hospital Staff | JobsNath.com Staffing Desk',
        description:
          'Submit hospital doctor hiring mandates for MD/MS Consultants, DM/MCh Super-Specialists, RMOs, and Medical College Faculty with 4-hour Pan-India turnaround.',
        keywords: 'Hire Doctors India, Hospital Doctor Staffing Agency, Medical College Faculty Hiring',
        canonicalUrl: `${cleanOrigin}/?page=submit-requirements`,
        robots: 'index, follow',
      };
    case 'resume-builder':
      return {
        title: 'Medical CV & Doctor Resume Builder | JobsNath.com',
        description:
          'Build an ATS & NMC-ready clinical resume in minutes for consultant, faculty, and RMO applications across top Indian hospitals.',
        keywords: 'Doctor CV Builder, Medical Resume Format India, MBBS MD MS Resume',
        canonicalUrl: `${cleanOrigin}/?page=resume-builder`,
        robots: 'index, follow',
      };
    case 'blog':
      return {
        title: 'Medical Career Guides & Hospital Hiring Insights | JobsNath.com',
        description:
          'Read doctor salary benchmarks, NMC medical college eligibility updates, and specialist healthcare hiring insights across India.',
        keywords: 'Doctor Salary in India, NMC Faculty Guidelines, Healthcare Careers India',
        canonicalUrl: `${cleanOrigin}/?page=blog`,
        robots: 'index, follow',
      };
    case 'contact':
      return {
        title: 'Contact JobsNath.com – Jaipur Medical Recruitment Desk',
        description:
          'Reach Vardhman Consultancy Services (JobsNath.com) in Vaishali Nagar, Jaipur for urgent doctor job openings or hospital staffing support.',
        keywords: 'Contact JobsNath, Vardhman Consultancy Jaipur Phone Email',
        canonicalUrl: `${cleanOrigin}/?page=contact`,
        robots: 'index, follow',
      };
    case 'privacy-policy':
      return {
        title: 'Privacy Policy | JobsNath.com – Vardhman Consultancy',
        description:
          'Privacy policy and clinical candidate data protection practices for JobsNath.com operated by Vardhman Consultancy Services.',
        keywords: 'JobsNath Privacy Policy, Vardhman Consultancy Data Protection',
        canonicalUrl: `${cleanOrigin}/?page=privacy-policy`,
        robots: 'index, follow',
      };
    case 'vcs-admin':
      return {
        title: 'Admin Console | JobsNath.com',
        description: 'Private management workspace.',
        keywords: '',
        canonicalUrl: cleanOrigin,
        robots: 'noindex, nofollow',
      };
    default:
      return {
        title: 'JobsNath.com – Doctors Jobs in India | Vardhman Consultancy',
        description:
          'Explore verified Doctors Jobs in India at top super-specialty hospitals and medical colleges on JobsNath.com by Vardhman Consultancy Services (Since 2012).',
        keywords:
          'Doctors Jobs in India, Medical Jobs India, Specialist Doctor Recruitment, Hospital Staffing India, Medical College Faculty Jobs, MBBS MD MS DM MCh DNB Jobs, JobsNath, Vardhman Consultancy Services Jaipur',
        canonicalUrl: `${cleanOrigin}/`,
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      };
  }
}

export function applyDynamicGoogleForJobsSeo(params: {
  page: PageRoute;
  jobs: MedicalJob[];
  activeJob?: MedicalJob | null;
  city?: string;
  specialty?: string;
  query?: string;
  faqs?: ReadonlyArray<{ q: string; a: string }>;
}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const hostname = window.location.hostname.toLowerCase();
  const origin =
    hostname === 'jobsnath.com' || hostname === 'www.jobsnath.com'
      ? `https://${hostname}`
      : 'https://jobsnath.com';
  const activeJob = params.activeJob || null;
  const filterMeta =
    !activeJob && params.page === 'jobs'
      ? buildJobsFilterMeta(
          { city: params.city, specialty: params.specialty, query: params.query },
          origin
        )
      : null;

  const meta = activeJob
    ? {
        ...buildJobDetailMeta(activeJob, origin),
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      }
    : filterMeta || getRouteSeoMeta(params.page, origin);

  document.title = meta.title;

  const setMeta = (selector: string, content: string, attrName: 'name' | 'property', attrVal: string) => {
    let el = document.querySelector<HTMLMetaElement>(selector);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.content = content;
  };

  const absoluteOgImage = `${origin}/og-jobsnath.jpg`;
  setMeta('meta[name="description"]', meta.description, 'name', 'description');
  if (meta.keywords) {
    setMeta('meta[name="keywords"]', meta.keywords, 'name', 'keywords');
  }
  setMeta('meta[name="robots"]', meta.robots, 'name', 'robots');
  setMeta('meta[property="og:title"]', meta.title, 'property', 'og:title');
  setMeta('meta[property="og:description"]', meta.description, 'property', 'og:description');
  setMeta('meta[property="og:url"]', meta.canonicalUrl, 'property', 'og:url');
  setMeta('meta[property="og:image"]', absoluteOgImage, 'property', 'og:image');
  setMeta('meta[property="og:image:secure_url"]', absoluteOgImage, 'property', 'og:image:secure_url');
  setMeta('meta[property="og:image:type"]', 'image/jpeg', 'property', 'og:image:type');
  setMeta('meta[property="og:image:width"]', '1600', 'property', 'og:image:width');
  setMeta('meta[property="og:image:height"]', '533', 'property', 'og:image:height');
  setMeta(
    'meta[property="og:image:alt"]',
    'JobsNath.com – Your Career Partner Across India',
    'property',
    'og:image:alt'
  );
  setMeta('meta[name="twitter:title"]', meta.title, 'name', 'twitter:title');
  setMeta('meta[name="twitter:description"]', meta.description, 'name', 'twitter:description');
  setMeta('meta[name="twitter:image"]', absoluteOgImage, 'name', 'twitter:image');
  setMeta(
    'meta[name="twitter:image:alt"]',
    'JobsNath.com – Your Career Partner Across India',
    'name',
    'twitter:image:alt'
  );

  let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalEl) {
    canonicalEl = document.createElement('link');
    canonicalEl.rel = 'canonical';
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.href = meta.canonicalUrl;

  // Inject or update dynamic Google for Jobs JSON-LD script in <head>
  const scriptId = 'jobsnath-jobposting-jsonld';
  let ldScript = document.getElementById(scriptId) as HTMLScriptElement | null;

  if (params.page === 'vcs-admin') {
    if (ldScript) ldScript.remove();
    return;
  }

  const activeJobs = params.jobs.filter((j) => j.status === 'active');
  let structuredPayload: unknown = null;

  if (activeJob) {
    // Strictly emit single JobPosting JSON-LD in <head> of Job Detail Page only
    structuredPayload = [
      buildJobPostingJsonLd(activeJob, origin),
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Doctor Jobs', item: `${origin}/?page=jobs` },
          {
            '@type': 'ListItem',
            position: 3,
            name: activeJob.position || activeJob.title,
            item: meta.canonicalUrl,
          },
        ],
      },
    ];
  } else if (params.page === 'home' && params.faqs && params.faqs.length > 0) {
    structuredPayload = buildFaqPageJsonLd(params.faqs);
  } else if (params.page === 'jobs') {
    const cityNorm = String(params.city || '').trim().toLowerCase();
    const specNorm = String(params.specialty || '').trim().toLowerCase();
    const matchingJobs = activeJobs.filter((job) => {
      if (cityNorm && cityNorm !== 'all' && cityNorm !== 'all india') {
        const hay = `${job.city || ''} ${job.state || ''} ${job.location || ''}`.toLowerCase();
        if (cityNorm === 'all rajasthan' || cityNorm === 'rajasthan') {
          if (!hay.includes('rajasthan') && !hay.includes('jaipur') && !hay.includes('kota') && !hay.includes('udaipur') && !hay.includes('jodhpur') && !hay.includes('ajmer')) {
            return false;
          }
        } else if (!hay.includes(cityNorm)) {
          return false;
        }
      }
      if (specNorm && specNorm !== 'all') {
        const haySpec = `${job.specialty || ''} ${job.department || ''} ${job.title || ''}`.toLowerCase();
        if (!haySpec.includes(specNorm)) return false;
      }
      return true;
    });

    const listJobs = (matchingJobs.length > 0 ? matchingJobs : activeJobs).slice(0, 25);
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
          itemListElement: listJobs.map((job, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: job.position || job.title,
            url: `${origin}/jobs/${toJobSlug(job.id)}/`,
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

    if (schemas.length > 0) {
      structuredPayload = schemas;
    }
  }

  if (structuredPayload) {
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = scriptId;
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(structuredPayload);
  } else if (ldScript) {
    ldScript.remove();
  }
}
