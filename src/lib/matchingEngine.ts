import type { CandidateProfile, MatchBreakdown, MedicalJob } from '../types';

const QUALIFICATION_RANK: Record<string, number> = {
  DM: 4,
  MCh: 4,
  DrNB: 4,
  MD: 3,
  MS: 3,
  DNB: 3,
  MDS: 3,
  Fellowship: 2,
  Diploma: 2,
  MBBS: 1,
  BDS: 1,
};

function getQualRank(qualStr: string): number {
  const upper = qualStr.toUpperCase();
  for (const [key, rank] of Object.entries(QUALIFICATION_RANK)) {
    if (upper.includes(key.toUpperCase())) return rank;
  }
  return 1;
}

export function computeDoctorJobMatch(
  candidate: CandidateProfile | null,
  job: MedicalJob
): MatchBreakdown | null {
  if (!candidate) return null;

  // 1. Specialty alignment (35 pts)
  const candSpec = candidate.specialty.toLowerCase().trim();
  const jobSpec = job.specialty.toLowerCase().trim();
  const exactSpec = candSpec === jobSpec || job.title.toLowerCase().includes(candSpec);
  const partialSpec =
    !exactSpec &&
    (candSpec.split(/\s+/).some((w) => w.length > 3 && jobSpec.includes(w)) ||
      jobSpec.split(/\s+/).some((w) => w.length > 3 && candSpec.includes(w)));
  const specPoints = exactSpec ? 35 : partialSpec ? 20 : 6;

  // 2. Qualification level (25 pts)
  const candQualRank = getQualRank(candidate.qualification);
  const jobQualRank = getQualRank(job.qualification);
  const qualMatched = candQualRank >= jobQualRank;
  const qualPoints = qualMatched ? 25 : candQualRank + 1 === jobQualRank ? 12 : 4;

  // 3. Experience band fit (20 pts)
  const exp = candidate.experienceYears;
  const expInRange = exp >= job.minExperience && exp <= job.maxExperience;
  const expClose = !expInRange && exp >= Math.max(0, job.minExperience - 2);
  const expPoints = expInRange ? 20 : expClose ? 12 : 5;

  // 4. Location / relocation preference (10 pts)
  const jobCityLower = job.city.toLowerCase();
  const cityMatched =
    candidate.currentCity.toLowerCase() === jobCityLower ||
    candidate.preferredCities.some(
      (c) =>
        c.toLowerCase() === jobCityLower ||
        c.toLowerCase().includes('pan india') ||
        c.toLowerCase().includes('all india')
    );
  const cityPoints = cityMatched ? 10 : 3;

  // 5. Compensation alignment (10 pts)
  const salaryMatched = candidate.expectedCtcLpa <= job.maxSalaryLpa;
  const salaryPoints = salaryMatched ? 10 : 4;

  const score = Math.min(100, specPoints + qualPoints + expPoints + cityPoints + salaryPoints);
  const tierLabel =
    score >= 80 ? 'Strong Clinical Match' : score >= 58 ? 'Good Fit' : 'Partial Match';

  return {
    score,
    tierLabel,
    factors: [
      { label: 'Specialty', points: specPoints, maxPoints: 35, matched: exactSpec },
      { label: 'Qualification', points: qualPoints, maxPoints: 25, matched: qualMatched },
      { label: 'Experience', points: expPoints, maxPoints: 20, matched: expInRange },
      { label: 'Location', points: cityPoints, maxPoints: 10, matched: cityMatched },
      { label: 'CTC Band', points: salaryPoints, maxPoints: 10, matched: salaryMatched },
    ],
  };
}
