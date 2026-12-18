import type { MedicalJob, StructuredJobDescription } from '../types';

function parseNumericRange(raw: unknown, fallbackMin: number, fallbackMax: number): [number, number] {
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return [raw, Math.max(raw, fallbackMax)];
  }
  const text = String(raw || '').trim();
  if (!text) return [fallbackMin, fallbackMax];
  const matches = text.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return [fallbackMin, fallbackMax];
  const first = Number(matches[0]);
  const second = matches.length > 1 ? Number(matches[1]) : first;
  if (Number.isNaN(first)) return [fallbackMin, fallbackMax];
  return [first, Number.isNaN(second) ? first : Math.max(first, second)];
}

export function parseStructuredJobDescriptionText(jdSummary?: string): StructuredJobDescription {
  const raw = String(jdSummary || '').trim();
  const pick = (heading: string) => {
    const re = new RegExp(
      '(?:^|\\n)\\s*(?:' +
        heading +
        ')\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*(?:Role Overview|Roles\\s*&\\s*Responsibilities|Key Responsibilities|Desired Candidate Profile(?:\\s*&\\s*Qualification)?|Qualification(?:s)?|Key Skills|Employment Type|Work Mode|Perks\\s*&\\s*Benefits)\\s*:|$)',
      'i'
    );
    const match = raw.match(re);
    return match ? match[1].trim() : '';
  };
  const overview = pick('Role Overview');
  const responsibilities = pick('Roles\\s*&\\s*Responsibilities|Key Responsibilities');
  const candidateProfile = pick('Desired Candidate Profile(?:\\s*&\\s*Qualification)?|Qualification(?:s)?');
  const keySkillsRaw = pick('Key Skills');
  const employmentType = pick('Employment Type|Work Mode') || 'Full Time, Permanent';
  const perks = pick('Perks\\s*&\\s*Benefits');
  const keySkills = keySkillsRaw
    ? keySkillsRaw.split(/[,|]+/).map((s) => s.trim()).filter(Boolean)
    : [];
  return {
    overview: overview || (!responsibilities && !candidateProfile ? raw : ''),
    responsibilities,
    candidateProfile,
    keySkills,
    employmentType,
    perks,
  };
}

function computeDateFreshness(dateStr?: string, isActive = true) {
  const raw = String(dateStr || '').trim();
  if (!raw) {
    return {
      publishedDateFormatted: '',
      daysOld: null as number | null,
      postedAgoText: isActive ? 'Active' : 'Closed',
      jobFreshnessStatus: isActive ? 'active' : 'paused',
      jobFreshnessLabel: isActive ? 'Active' : 'Closed',
      isOldJob: !isActive,
    };
  }
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    return {
      publishedDateFormatted: raw,
      daysOld: null as number | null,
      postedAgoText: isActive ? 'Active' : 'Closed',
      jobFreshnessStatus: isActive ? 'active' : 'paused',
      jobFreshnessLabel: isActive ? 'Active' : 'Closed',
      isOldJob: !isActive,
    };
  }
  const pub = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const publishedDateFormatted = Number.isNaN(pub.getTime())
    ? raw
    : pub.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysOld = Math.max(0, Math.round((today.getTime() - pub.getTime()) / 86400000));

  if (!isActive) {
    return {
      publishedDateFormatted,
      daysOld,
      postedAgoText: 'Closed',
      jobFreshnessStatus: 'paused',
      jobFreshnessLabel: 'Paused / Closed',
      isOldJob: true,
    };
  }
  if (daysOld === 0) {
    return {
      publishedDateFormatted,
      daysOld,
      postedAgoText: 'Today',
      jobFreshnessStatus: 'active-fresh',
      jobFreshnessLabel: 'Active · Today',
      isOldJob: false,
    };
  }
  if (daysOld === 1) {
    return {
      publishedDateFormatted,
      daysOld,
      postedAgoText: '1 day ago',
      jobFreshnessStatus: 'active-fresh',
      jobFreshnessLabel: 'Active · 1d ago',
      isOldJob: false,
    };
  }
  if (daysOld <= 30) {
    return {
      publishedDateFormatted,
      daysOld,
      postedAgoText: `${daysOld} days ago`,
      jobFreshnessStatus: daysOld <= 7 ? 'active-fresh' : 'active',
      jobFreshnessLabel: `Active · ${daysOld}d ago`,
      isOldJob: false,
    };
  }
  const months = Math.floor(daysOld / 30);
  const ago = months >= 2 ? `${months} months ago` : `${daysOld} days ago`;
  return {
    publishedDateFormatted,
    daysOld,
    postedAgoText: ago,
    jobFreshnessStatus: 'old',
    jobFreshnessLabel: `Old · ${ago}`,
    isOldJob: true,
  };
}

export function mapOpsPortalJobToMedicalJob(raw: Record<string, unknown>, index: number): MedicalJob {
  const mandateCode = String(raw.mandateCode || raw.code || '').trim();
  const id = String(raw.id || raw.jobId || raw._id || `job_${index}`).trim();

  const fullJdText = String(
    raw.jdSummary ||
      raw.description ||
      raw.jobDescription ||
      raw.fullDescription ||
      raw.summary ||
      raw.requirements ||
      ''
  ).trim();

  const existingStructured =
    raw.structuredJd && typeof raw.structuredJd === 'object'
      ? (raw.structuredJd as StructuredJobDescription)
      : null;
  const structuredJd = existingStructured || parseStructuredJobDescriptionText(fullJdText);

  const title = String(
    raw.position ||
      raw.title ||
      raw.jobTitle ||
      raw.positionRequired ||
      raw.role ||
      raw.designation ||
      raw.roleTitle ||
      ''
  ).trim();

  const hospitalName = String(
    raw.companyName ||
      raw.hospitalName ||
      raw.hospital ||
      raw.employerName ||
      raw.clientName ||
      raw.organizationName ||
      'Multi-Specialty Hospital'
  ).trim();

  const specialty = String(raw.specialty || raw.department || raw.category || '').trim();
  const qualification = String(
    raw.qualification ||
      raw.education ||
      structuredJd.candidateProfile ||
      specialty ||
      'Medical Graduate / Specialist'
  ).trim();

  const rawLocation = String(raw.location || raw.city || 'India').trim();
  const locParts = rawLocation.split(',').map((s) => s.trim()).filter(Boolean);
  const city = String(raw.city || locParts[0] || rawLocation || 'India').trim();
  const state = String(raw.state || locParts[1] || 'India').trim();

  const experienceRequired = String(
    raw.experienceRequired || raw.experience || raw.experienceRange || ''
  ).trim();
  const [parsedMinExp, parsedMaxExp] = parseNumericRange(
    experienceRequired || raw.experienceYears,
    2,
    10
  );
  const minExperience = Number.isFinite(Number(raw.minExperience))
    ? Number(raw.minExperience)
    : parsedMinExp;
  const maxExperience = Number.isFinite(Number(raw.maxExperience))
    ? Math.max(minExperience, Number(raw.maxExperience))
    : Math.max(minExperience, parsedMaxExp);

  const ctcBudget = String(
    raw.ctcBudget || raw.salary || raw.salaryRange || raw.package || raw.ctc || ''
  ).trim();
  const [parsedMinSal, parsedMaxSal] = parseNumericRange(ctcBudget, 18, 45);
  const minSalaryLpa = Number.isFinite(Number(raw.minSalaryLpa))
    ? Number(raw.minSalaryLpa)
    : parsedMinSal;
  const maxSalaryLpa = Number.isFinite(Number(raw.maxSalaryLpa))
    ? Math.max(minSalaryLpa, Number(raw.maxSalaryLpa))
    : Math.max(minSalaryLpa, parsedMaxSal);

  const openingsCount = Math.max(1, Number(raw.openingsCount || raw.vacancies || raw.openings || 1));
  const publishedDate = String(raw.publishedDate || '').trim();
  const isActive = raw.isActive !== false && String(raw.status || 'active').toLowerCase() !== 'closed';
  const computedFreshness = computeDateFreshness(publishedDate, isActive);

  const publishedDateFormatted =
    typeof raw.publishedDateFormatted === 'string' && raw.publishedDateFormatted
      ? raw.publishedDateFormatted
      : computedFreshness.publishedDateFormatted;
  const jobFreshnessLabel =
    typeof raw.jobFreshnessLabel === 'string' && raw.jobFreshnessLabel
      ? raw.jobFreshnessLabel
      : computedFreshness.jobFreshnessLabel;
  const isOldJob =
    typeof raw.isOldJob === 'boolean' ? raw.isOldJob : computedFreshness.isOldJob;

  const employmentType = String(
    raw.employmentType || structuredJd.employmentType || raw.jobType || 'Full Time, Permanent'
  ).trim();

  const skills = Array.isArray(raw.keySkills)
    ? (raw.keySkills as string[])
    : Array.isArray(raw.skills)
    ? (raw.skills as string[])
    : structuredJd.keySkills;

  return {
    id,
    employerId: String(raw.employerId || raw.ownerId || 'vcs-ops-portal'),
    hospitalName,
    companyName: hospitalName,
    hospitalType: String(raw.hospitalType || 'Multi-Specialty Hospital'),
    accreditation: String(raw.accreditation || (mandateCode ? `Mandate ${mandateCode}` : 'VCS Verified Mandate')),
    title,
    position: title,
    jobTitle: title,
    specialty: specialty || 'Healthcare / Medical',
    department: specialty || String(raw.department || '').trim(),
    qualification,
    city,
    state,
    location: rawLocation,
    minExperience,
    maxExperience,
    experienceRequired: experienceRequired || `${minExperience} - ${maxExperience} Years`,
    experience: experienceRequired || `${minExperience} - ${maxExperience} Years`,
    minSalaryLpa,
    maxSalaryLpa,
    ctcBudget: ctcBudget || 'Best in Healthcare',
    salary: ctcBudget || 'Best in Healthcare',
    openingsCount,
    vacancies: openingsCount,
    employmentType,
    description: fullJdText,
    jdSummary: fullJdText,
    jobDescription: fullJdText,
    fullDescription: fullJdText,
    summary: String(raw.summary || structuredJd.overview || fullJdText).trim(),
    responsibilities: String(raw.responsibilities || structuredJd.responsibilities || '').trim(),
    candidateProfile: String(raw.candidateProfile || structuredJd.candidateProfile || '').trim(),
    skills,
    keySkills: skills,
    perks: String(raw.perks || structuredJd.perks || '').trim(),
    structuredJd,
    publishedDate,
    publishedDateFormatted,
    postedDate: String(raw.postedDate || publishedDateFormatted || publishedDate).trim(),
    daysOld:
      typeof raw.daysOld === 'number' || raw.daysOld === null
        ? (raw.daysOld as number | null)
        : computedFreshness.daysOld,
    postedAgoText: String(raw.postedAgoText || computedFreshness.postedAgoText),
    jobFreshnessStatus: String(raw.jobFreshnessStatus || computedFreshness.jobFreshnessStatus),
    jobFreshnessLabel,
    isOldJob,
    status: 'active',
    country: String(raw.country || 'India'),
    jobCategory: String(raw.jobCategory || raw.category || 'Doctor'),
    isUrgent: Boolean(raw.isUrgent || raw.urgent || String(raw.priority || '').toLowerCase() === 'urgent'),
    isCatalogMandate: false,
    isEcosystemJob: true,
    isOpsPortalJob: true,
    mandateCode: mandateCode || undefined,
    sourcePortal: String(raw.sourcePortal || 'Vardhman Ops Desk'),
  };
}
