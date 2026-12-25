import type { Timestamp } from 'firebase/firestore';

export type PageRoute =
  | 'home'
  | 'about'
  | 'jobs'
  | 'blog'
  | 'employer-register'
  | 'jobseeker-register'
  | 'contact'
  | 'submit-requirements'
  | 'resume-builder'
  | 'refer'
  | 'privacy-policy'
  | 'vcs-admin';

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export type ApplicationStatus =
  | 'submitted'
  | 'shortlisted'
  | 'interview_scheduled'
  | 'offered'
  | 'rejected';

export type EmploymentType =
  | 'Full-Time Consultant'
  | 'Medical Faculty'
  | 'Senior Resident'
  | 'Fellowship / Registrar'
  | 'Visiting / Locum';

export type HospitalType =
  | 'Super-Specialty Hospital'
  | 'Multi-Specialty Hospital'
  | 'Medical College & Teaching Hospital'
  | 'Corporate Hospital Chain'
  | 'Trauma & Critical Care Center'
  | 'Specialty Clinic / IVF / Eye';

export interface CandidateProfile {
  uid: string;
  fullName: string;
  fatherName?: string;
  email: string;
  phone: string;
  dateOfBirth?: string;
  gender?: string;
  maritalStatus?: string;
  fullAddress?: string;
  pinCode?: string;
  specialty: string;
  qualification: string;
  academicDegrees?: string;
  nmcRegNo: string;
  nmcCouncil: string;
  nmcVerificationStatus: VerificationStatus;
  experienceYears: number;
  currentEmployer?: string;
  previousEmployers?: string;
  currentCity: string;
  preferredCities: string[];
  currentCtcLpa?: number;
  expectedCtcLpa: number;
  noticePeriod?: string;
  profileHeadline?: string;
  hobbies?: string;
  languagesKnown?: string;
  photoDataUrl?: string;
  completionPercent: number;
  hasResume: boolean;
  resumeType: 'built' | 'uploaded';
  resumeFileName: string;
  resumeSummaryText: string;
  skillsSummary?: string;
  educationSummary?: string;
  experienceSummary?: string;
  publicationsSummary?: string;
  referredByCode?: string;
  sourcePortal?: string;
  portal?: string;
  clientTag?: string;
  adminComment?: string;
  adminReply?: string;
  adminRepliedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EmployerProfile {
  uid: string;
  hospitalName: string;
  hospitalType: HospitalType;
  accreditation: string;
  city: string;
  state: string;
  bedCount: number;
  contactPerson: string;
  phone: string;
  email: string;
  verificationStatus: VerificationStatus;
  referredByCode?: string;
  sourcePortal?: string;
  portal?: string;
  clientTag?: string;
  adminComment?: string;
  adminReply?: string;
  adminRepliedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StructuredJobDescription {
  overview: string;
  responsibilities: string;
  candidateProfile: string;
  keySkills: string[];
  employmentType: string;
  perks: string;
}

export interface MedicalJob {
  id: string;
  employerId: string;
  hospitalName: string;
  companyName?: string;
  hospitalType: string;
  accreditation: string;
  title: string;
  position?: string;
  jobTitle?: string;
  specialty: string;
  department?: string;
  qualification: string;
  city: string;
  state: string;
  location?: string;
  minExperience: number;
  maxExperience: number;
  experienceRequired?: string;
  experience?: string;
  minSalaryLpa: number;
  maxSalaryLpa: number;
  ctcBudget?: string;
  salary?: string;
  openingsCount?: number;
  vacancies?: number;
  employmentType: EmploymentType | string;
  description: string;
  jdSummary?: string;
  jobDescription?: string;
  fullDescription?: string;
  summary?: string;
  responsibilities?: string;
  candidateProfile?: string;
  skills?: string[];
  keySkills?: string[];
  perks?: string;
  structuredJd?: StructuredJobDescription;
  publishedDate?: string;
  validThrough?: string;
  publishedDateFormatted?: string;
  postedDate?: string;
  daysOld?: number | null;
  postedAgoText?: string;
  jobFreshnessStatus?: string;
  jobFreshnessLabel?: string;
  isOldJob?: boolean;
  status: 'active' | 'paused' | 'closed';
  country?: string;
  district?: string;
  jobCategory?: string;
  isUrgent?: boolean;
  isCatalogMandate?: boolean;
  isEcosystemJob?: boolean;
  isOpsPortalJob?: boolean;
  mandateCode?: string;
  targetPortal?: 'jobsnath' | 'both' | 'jobsnia';
  sourcePortal?: string;
  portal?: string;
  clientTag?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface JobAlert {
  id: string;
  createdByUid?: string;
  email: string;
  frequency: 'Daily' | 'Weekly' | 'Instant';
  category: string;
  city: string;
  state: string;
  jobType: string;
  createdAtLabel?: string;
}

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  hospitalName: string;
  employerId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string;
  specialty: string;
  qualification: string;
  nmcRegNo: string;
  nmcVerificationStatus: VerificationStatus;
  experienceYears: number;
  currentCity: string;
  resumeType: 'built' | 'uploaded';
  resumeFileName: string;
  resumeSummaryText: string;
  matchScore: number;
  coverNote: string;
  status: ApplicationStatus;
  sourcePortal?: string;
  portal?: string;
  clientTag?: string;
  adminComment?: string;
  adminReply?: string;
  adminRepliedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RequirementRequest {
  id: string;
  createdByUid: string;
  organizationName: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  specialtyNeeded: string;
  positionsCount: number;
  urgency: 'Immediate (7 Days)' | 'Within 30 Days' | 'Campus Expansion / Planned';
  packageRange: string;
  notes: string;
  status: 'new' | 'in_review' | 'fulfilled';
  sourcePortal?: string;
  portal?: string;
  clientTag?: string;
  adminComment?: string;
  adminReply?: string;
  adminRepliedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ContactInquiry {
  id: string;
  createdByUid: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status?: 'new' | 'in_review' | 'replied' | 'resolved';
  sourcePortal?: string;
  portal?: string;
  clientTag?: string;
  adminComment?: string;
  adminReply?: string;
  adminRepliedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BlogArticle {
  id: string;
  title: string;
  category: string;
  publishedDate: string;
  readTime: string;
  author: string;
  authorRole: string;
  summary: string;
  imageUrl?: string;
  sections: { heading: string; body: string }[];
}

export interface MatchBreakdown {
  score: number;
  tierLabel: 'Strong Clinical Match' | 'Good Fit' | 'Partial Match';
  factors: {
    label: string;
    points: number;
    maxPoints: number;
    matched: boolean;
  }[];
}

export type ReferralStatus =
  | 'link_clicked'
  | 'registered'
  | 'cv_uploaded'
  | 'applied'
  | 'placed'
  | 'reward_earned'
  | 'rejected_fake';

export type ReferralApprovalStatus = 'pending' | 'approved' | 'paid' | 'flagged_fake';

export type RewardOption =
  | 'Amazon Voucher'
  | 'Mobile Recharge'
  | 'Cash Transfer'
  | 'Jobsnath Premium Membership Free';

export interface ReferralAccount {
  uid: string;
  referralCode: string;
  ownerRole: 'candidate' | 'employer';
  displayName: string;
  city: string;
  state: string;
  totalReferrals: number;
  successfulReferrals: number;
  totalPoints: number;
  redeemedPoints: number;
  pendingCashInr: number;
  paidCashInr: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ReferralCodePublic {
  code: string;
  ownerRole: 'candidate' | 'employer';
  displayName: string;
  city: string;
  state: string;
  photoDataUrl?: string;
  totalReferrals: number;
  successfulReferrals: number;
  totalPoints: number;
  totalEarningsInr: number;
  isTopReferrer: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ReferralRecord {
  id: string;
  referrerCode: string;
  referrerName: string;
  createdByUid: string;
  referredUid?: string;
  referredName: string;
  referredPhone: string;
  referredType: 'doctor' | 'hospital';
  referredCity?: string;
  appliedJobTitle?: string;
  status: ReferralStatus;
  pointsAwarded: number;
  cashRewardInr: number;
  rewardApprovalStatus: ReferralApprovalStatus;
  fakeCheckNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RewardRedemption {
  id: string;
  uid: string;
  referralCode: string;
  applicantName: string;
  contactPhone: string;
  rewardOption: RewardOption;
  pointsUsed: number;
  equivalentInr: number;
  payoutNote?: string;
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EcosystemConfig {
  enabled: boolean;
  projectId: string;
  apiKey?: string;
  appId?: string;
  authDomain?: string;
  firestoreDatabaseId: string;
  jobsCollections: string;
  resumesCollections: string;
  queriesCollections: string;
  applicationsCollections: string;
  syncJobsInbound: boolean;
  syncJobsOutbound: boolean;
  syncResumesOutbound: boolean;
  syncQueriesOutbound: boolean;
  updatedByUid: string;
  updatedAt?: Timestamp | null;
}

export interface EcosystemSyncLog {
  id: string;
  createdByUid: string;
  direction: 'outbound' | 'inbound';
  entityType: 'job' | 'resume' | 'client_query' | 'application';
  sourcePortal: string;
  targetPortals: string[];
  recordId: string;
  recordTitle: string;
  status: 'synced' | 'local_only' | 'error';
  detail: string;
  createdAt?: Timestamp | null;
}

export interface EcosystemResumeItem {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  specialty: string;
  qualification: string;
  nmcRegNo: string;
  currentCity: string;
  experienceYears: number;
  expectedCtcLpa: number;
  resumeFileName: string;
  resumeSummaryText: string;
  sourcePortal: string;
  collectionName: string;
  createdAtIso?: string;
}

export interface EcosystemQueryItem {
  id: string;
  organizationName: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  subjectOrSpecialty: string;
  notes: string;
  status: string;
  sourcePortal: string;
  collectionName: string;
  createdAtIso?: string;
}

export interface PortalCatalogControl {
  hiddenJobIds: string[];
  updatedAt?: Timestamp | null;
  updatedByUid?: string;
}
