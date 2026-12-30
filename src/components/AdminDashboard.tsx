import React, { useEffect, useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  ArrowLeftRight,
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Gift,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  INDIAN_MEDICAL_HUBS,
  MEDICAL_QUALIFICATIONS,
  MEDICAL_SPECIALTIES,
  SHOWCASE_JOBS,
} from '../data/catalog';
import { ADMIN_EMAIL, auth, db, googleProvider, OperationType, OWNER_NAME } from '../firebase';
import { syncJobToEcosystem } from '../lib/ecosystemSync';
import { notifyJobChangeToIndexNow } from '../lib/indexNow';
import { JOBSNATH_PORTAL_TAGS } from '../lib/resumeGodamApi';
import {
  dispatchLeadEmailAlert,
  fetchLeadEmailStatus,
  type LeadEmailStatusResponse,
} from '../lib/leadEmailAlert';
import { normalizePhoneDigits } from '../lib/referral';
import { formatExperienceRange, formatSalaryRange, sanitizeStr } from '../lib/validation';
import type {
  ApplicationStatus,
  CandidateProfile,
  ContactInquiry,
  EcosystemConfig,
  EcosystemQueryItem,
  EcosystemResumeItem,
  EcosystemSyncLog,
  EmployerProfile,
  EmploymentType,
  JobApplication,
  MedicalJob,
  PageRoute,
  ReferralCodePublic,
  ReferralRecord,
  RequirementRequest,
  RewardRedemption,
} from '../types';
import { AdminAuthGate } from './AdminAuthGate';
import { EcosystemInterconnectPanel } from './EcosystemInterconnectPanel';

const ADMIN_ECOSYSTEM_PORTALS = [
  {
    name: 'VCS Portal',
    host: 'vcs.jobsnath.com',
    href: 'https://vcs.jobsnath.com/',
    description: 'Vardhman Consultancy hub',
    accent: 'text-[#0B4F8C] bg-sky-50 border-sky-200',
  },
  {
    name: 'CRM Portal',
    host: 'crm.jobsnath.com',
    href: 'https://crm.jobsnath.com/',
    description: 'Clients, leads & pipeline',
    accent: 'text-[#0F766E] bg-emerald-50 border-emerald-200',
  },
  {
    name: 'Billing Portal',
    host: 'billing.jobsnath.com',
    href: 'https://billing.jobsnath.com/',
    description: 'Invoices & accounts',
    accent: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  {
    name: 'Tools Portal',
    host: 'www.tools.jobsnath.com',
    href: 'https://www.tools.jobsnath.com/',
    description: 'Utilities & HR tools',
    accent: 'text-indigo-800 bg-indigo-50 border-indigo-200',
  },
] as const;

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  ownerTestRecordCount?: number;
  onCleanupOwnerTestRecords?: () => Promise<void>;
  justSignedOut?: boolean;
  externalAuthError?: string | null;
  onClearExternalAuthError?: () => void;
  allCandidates: CandidateProfile[];
  allEmployers: EmployerProfile[];
  allRequirements: RequirementRequest[];
  allInquiries: ContactInquiry[];
  allApplications: JobApplication[];
  allJobsAdmin?: MedicalJob[];
  allCatalogAndFeedJobs?: MedicalJob[];
  hiddenJobIds?: string[];
  allReferrals?: ReferralRecord[];
  allRedemptions?: RewardRedemption[];
  allReferralCodes?: ReferralCodePublic[];
  allFirestoreJobs?: MedicalJob[];
  ecosystemConfig?: EcosystemConfig | null;
  ecosystemJobs?: MedicalJob[];
  ecosystemResumes?: EcosystemResumeItem[];
  ecosystemQueries?: EcosystemQueryItem[];
  syncLogs?: EcosystemSyncLog[];
  onEcosystemConfigSaved?: (cfg: EcosystemConfig) => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (page: PageRoute) => void;
  onRefreshData: () => Promise<void>;
}

type AdminTab =
  | 'overview'
  | 'jobs'
  | 'candidates'
  | 'applications'
  | 'employers'
  | 'queries'
  | 'dashboards'
  | 'referrals'
  | 'ecosystem';

const ALLOWED_EMPLOYMENT_TYPES: EmploymentType[] = [
  'Full-Time Consultant',
  'Medical Faculty',
  'Senior Resident',
  'Fellowship / Registrar',
  'Visiting / Locum',
];

function normalizeEmploymentType(raw?: string): EmploymentType {
  const match = ALLOWED_EMPLOYMENT_TYPES.find((t) => t === raw);
  return match || 'Full-Time Consultant';
}

function buildWhatsAppHref(phone: string, text: string): string {
  const digits = normalizePhoneDigits(phone);
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

function buildMailtoHref(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function logAndFormatFirestoreError(
  err: unknown,
  operationType: OperationType,
  path: string
): string {
  const rawMessage = err instanceof Error ? err.message : String(err);
  console.error(
    'Firestore Error: ',
    JSON.stringify({
      error: rawMessage,
      operationType,
      path,
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    })
  );
  if (rawMessage.toLowerCase().includes('permission')) {
    return `Permission check failed on ${path}. Please ensure you are signed in with verified admin account (${ADMIN_EMAIL}) and all fields meet validation rules.`;
  }
  return rawMessage || `Could not save changes to ${path}. Please try again.`;
}

function toValidDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '');
  return (cleaned || `job_${Date.now()}`).slice(0, 128);
}

const APPLICATION_STAGES: { value: ApplicationStatus; label: string }[] = [
  { value: 'submitted', label: 'Submitted' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'interview_scheduled', label: 'Interview Scheduled' },
  { value: 'offered', label: 'Offer Extended' },
  { value: 'rejected', label: 'Not Selected' },
];

interface JobFormState {
  editingId: string | null;
  employerId: string;
  hospitalName: string;
  hospitalType: string;
  accreditation: string;
  title: string;
  specialty: string;
  qualification: string;
  city: string;
  state: string;
  minExperience: number;
  maxExperience: number;
  minSalaryLpa: number;
  maxSalaryLpa: number;
  openingsCount: number;
  publishedDate: string;
  employmentType: EmploymentType;
  targetPortal: 'jobsnath' | 'both' | 'jobsnia';
  status: 'active' | 'paused' | 'closed';
  isUrgent: boolean;
  description: string;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = (props) => {
  if (!props.user || !props.isAdmin) {
    return (
      <AdminAuthGate
        user={props.user}
        justSignedOut={props.justSignedOut}
        externalAuthError={props.externalAuthError}
        onClearExternalAuthError={props.onClearExternalAuthError}
        onGoogleSignIn={props.onSignIn}
        onSignOut={props.onSignOut}
        onNavigate={props.onNavigate}
      />
    );
  }
  return <AuthenticatedAdminConsole {...props} user={props.user} />;
};

const AuthenticatedAdminConsole: React.FC<AdminDashboardProps & { user: User }> = ({
  user,
  isAdmin,
  ownerTestRecordCount = 0,
  onCleanupOwnerTestRecords,
  allCandidates,
  allEmployers,
  allRequirements,
  allInquiries,
  allApplications,
  allJobsAdmin = [],
  allCatalogAndFeedJobs = [],
  hiddenJobIds = [],
  allReferrals = [],
  allRedemptions = [],
  allReferralCodes = [],
  allFirestoreJobs = [],
  ecosystemConfig = null,
  ecosystemJobs = [],
  ecosystemResumes = [],
  ecosystemQueries = [],
  syncLogs = [],
  onEcosystemConfigSaved,
  onSignOut,
  onNavigate,
  onRefreshData,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Filters & search
  const [jobSearch, setJobSearch] = useState('');
  const [jobFilter, setJobFilter] = useState<'all' | 'active' | 'paused' | 'urgent' | 'hidden'>('all');
  const [candSearch, setCandSearch] = useState('');
  const [candFilter, setCandFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [empSearch, setEmpSearch] = useState('');
  const [empFilter, setEmpFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [appSearch, setAppSearch] = useState('');
  const [appFilter, setAppFilter] = useState<'all' | ApplicationStatus>('all');
  const [querySubTab, setQuerySubTab] = useState<'mandates' | 'contact'>('mandates');
  const [querySearch, setQuerySearch] = useState('');

  // Inline delete confirm IDs (never use window.confirm)
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // Inspect & Comment/Reply Modals
  const [inspectCandidate, setInspectCandidate] = useState<CandidateProfile | null>(null);
  const [inspectEmployer, setInspectEmployer] = useState<EmployerProfile | null>(null);
  const [inspectApplication, setInspectApplication] = useState<JobApplication | null>(null);
  const [inspectRequirement, setInspectRequirement] = useState<RequirementRequest | null>(null);
  const [inspectInquiry, setInspectInquiry] = useState<ContactInquiry | null>(null);

  // Modal comment/reply drafts
  const [commentDraft, setCommentDraft] = useState('');
  const [replyDraft, setReplyDraft] = useState('');

  // Live Dashboard Explorer state (Admin inspects ANY candidate or employer portal)
  const [explorerMode, setExplorerMode] = useState<'candidate' | 'employer'>('candidate');
  const [explorerSearch, setExplorerSearch] = useState('');
  const [selectedCandidateUid, setSelectedCandidateUid] = useState<string>('');
  const [selectedEmployerUid, setSelectedEmployerUid] = useState<string>('');
  const [explorerComment, setExplorerComment] = useState('');
  const [explorerReply, setExplorerReply] = useState('');

  // Job Create / Edit Modal
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [jobModalError, setJobModalError] = useState<string | null>(null);
  const [modalActionError, setModalActionError] = useState<string | null>(null);

  // Instant Lead Email Alerts Status & Test Trigger
  const [emailAlertStatus, setEmailAlertStatus] = useState<LeadEmailStatusResponse | null>(null);
  const [emailTestBusy, setEmailTestBusy] = useState(false);
  const [emailTestFeedback, setEmailTestFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Admin Password & Security modal state
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [secCurrentPw, setSecCurrentPw] = useState('');
  const [secNewPw, setSecNewPw] = useState('');
  const [secConfirmPw, setSecConfirmPw] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [secError, setSecError] = useState<string | null>(null);
  const [secInfo, setSecInfo] = useState<string | null>(null);

  // Automatic 30-minute inactivity privacy lock
  useEffect(() => {
    if (!user || !isAdmin) return;
    let timerId: number | undefined;
    const IDLE_LIMIT_MS = 30 * 60 * 1000;
    const resetTimer = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void onSignOut();
      }, IDLE_LIMIT_MS);
    };
    resetTimer();
    const events: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'click', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, isAdmin, onSignOut]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    let active = true;
    fetchLeadEmailStatus().then((status) => {
      if (active) setEmailAlertStatus(status);
    });
    return () => {
      active = false;
    };
  }, [user, isAdmin]);

  const handleSendTestLeadEmail = async () => {
    setEmailTestBusy(true);
    setEmailTestFeedback(null);
    const res = await dispatchLeadEmailAlert({
      leadType: 'test',
      leadId: `TEST-${Date.now().toString().slice(-6)}`,
      titleOrRole: 'Consultant Cardiologist & Hospital Staffing Test Alert',
      name: 'Vardhman Admin Verification',
      phone: '+91 98290 00000',
      email: ADMIN_EMAIL,
      city: 'Jaipur, Rajasthan',
      organizationOrEmployer: 'JobsNath.com Command Center',
      specialty: 'Cardiology / Admin Verification',
      qualification: 'MD / DM / NABH Partner',
      experience: '10 Years',
      salaryOrBudget: '₹45L – ₹60L / yr',
      message:
        'Automated test notification confirming real-time candidate & employer leads dispatch to cvforvcs@gmail.com (onboarding@resend.dev mode).',
    });
    const refreshed = await fetchLeadEmailStatus();
    setEmailAlertStatus(refreshed);
    setEmailTestBusy(false);
    if (res.ok && res.delivered) {
      setEmailTestFeedback({
        ok: true,
        text: res.message || 'Test lead email delivered to cvforvcs@gmail.com.',
      });
    } else if (res.ok) {
      setEmailTestFeedback({
        ok: false,
        text:
          res.message ||
          'Lead reached the server cleanly, but RESEND_API_KEY is not configured yet in AI Studio Secrets.',
      });
    } else {
      setEmailTestFeedback({
        ok: false,
        text: res.error || 'Could not send test lead email.',
      });
    }
  };

  // Candidate & Employer Direct Edit Modals
  const [editCandidateTarget, setEditCandidateTarget] = useState<CandidateProfile | null>(null);
  const [editCandidateForm, setEditCandidateForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    specialty: '',
    qualification: '',
    nmcRegNo: '',
    nmcCouncil: '',
    nmcVerificationStatus: 'pending' as 'pending' | 'verified' | 'rejected',
    currentCity: '',
    experienceYears: 0,
    currentCtcLpa: 0,
    expectedCtcLpa: 0,
    noticePeriod: '',
    currentEmployer: '',
  });
  const [editEmployerTarget, setEditEmployerTarget] = useState<EmployerProfile | null>(null);
  const [editEmployerForm, setEditEmployerForm] = useState({
    hospitalName: '',
    hospitalType: 'Super-Specialty Hospital' as EmployerProfile['hospitalType'],
    accreditation: '',
    city: '',
    state: '',
    bedCount: 100,
    contactPerson: '',
    phone: '',
    email: '',
    verificationStatus: 'pending' as 'pending' | 'verified' | 'rejected',
  });
  const [jobForm, setJobForm] = useState<JobFormState>({
    editingId: null,
    employerId: '',
    hospitalName: '',
    hospitalType: 'Super-Specialty Hospital',
    accreditation: 'NABH Accredited',
    title: '',
    specialty: MEDICAL_SPECIALTIES[0],
    qualification: MEDICAL_QUALIFICATIONS[0],
    city: 'Jaipur',
    state: 'Rajasthan',
    minExperience: 3,
    maxExperience: 15,
    minSalaryLpa: 30,
    maxSalaryLpa: 65,
    openingsCount: 1,
    publishedDate: new Date().toISOString().slice(0, 10),
    employmentType: 'Full-Time Consultant',
    targetPortal: 'jobsnath',
    status: 'active',
    isUrgent: true,
    description: '',
  });

  // Authenticated Admin Console renders unconditionally with all hooks above and below

  // Unified Job Catalog for Admin Management (Firestore jobs + Catalog + External feeds)
  const hiddenSet = useMemo(() => new Set(hiddenJobIds), [hiddenJobIds]);
  const firestoreJobIdSet = useMemo(
    () => new Set(allJobsAdmin.map((j) => j.id)),
    [allJobsAdmin]
  );

  const combinedAdminJobs = useMemo(() => {
    const byId = new Map<string, MedicalJob>();
    for (const j of allJobsAdmin) {
      byId.set(j.id, j);
    }
    for (const j of allCatalogAndFeedJobs) {
      if (!byId.has(j.id)) {
        byId.set(j.id, j);
      }
    }
    for (const j of SHOWCASE_JOBS) {
      if (!byId.has(j.id)) {
        byId.set(j.id, j);
      }
    }
    return Array.from(byId.values());
  }, [allJobsAdmin, allCatalogAndFeedJobs]);

  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    return combinedAdminJobs.filter((j) => {
      const isHidden = hiddenSet.has(j.id);
      if (jobFilter === 'active' && (j.status !== 'active' || isHidden)) return false;
      if (jobFilter === 'paused' && j.status === 'active') return false;
      if (jobFilter === 'urgent' && (!j.isUrgent || isHidden)) return false;
      if (jobFilter === 'hidden' && !isHidden) return false;
      if (!q) return true;
      return (
        (j.title || '').toLowerCase().includes(q) ||
        (j.hospitalName || '').toLowerCase().includes(q) ||
        (j.specialty || '').toLowerCase().includes(q) ||
        (j.city || '').toLowerCase().includes(q)
      );
    });
  }, [combinedAdminJobs, jobSearch, jobFilter, hiddenSet]);

  const filteredCandidates = useMemo(() => {
    const q = candSearch.trim().toLowerCase();
    return allCandidates.filter((c) => {
      if (candFilter !== 'all' && c.nmcVerificationStatus !== candFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.specialty.toLowerCase().includes(q) ||
        c.nmcRegNo.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.currentCity.toLowerCase().includes(q)
      );
    });
  }, [allCandidates, candSearch, candFilter]);

  const filteredEmployers = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return allEmployers.filter((e) => {
      if (empFilter !== 'all' && e.verificationStatus !== empFilter) return false;
      if (!q) return true;
      return (
        e.hospitalName.toLowerCase().includes(q) ||
        e.contactPerson.toLowerCase().includes(q) ||
        e.city.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q)
      );
    });
  }, [allEmployers, empSearch, empFilter]);

  const filteredApplications = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return allApplications.filter((a) => {
      if (appFilter !== 'all' && a.status !== appFilter) return false;
      if (!q) return true;
      return (
        a.candidateName.toLowerCase().includes(q) ||
        a.jobTitle.toLowerCase().includes(q) ||
        a.hospitalName.toLowerCase().includes(q) ||
        a.specialty.toLowerCase().includes(q) ||
        a.nmcRegNo.toLowerCase().includes(q)
      );
    });
  }, [allApplications, appSearch, appFilter]);

  const filteredRequirements = useMemo(() => {
    const q = querySearch.trim().toLowerCase();
    if (!q) return allRequirements;
    return allRequirements.filter(
      (r) =>
        r.organizationName.toLowerCase().includes(q) ||
        r.contactName.toLowerCase().includes(q) ||
        r.specialtyNeeded.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q)
    );
  }, [allRequirements, querySearch]);

  const filteredInquiries = useMemo(() => {
    const q = querySearch.trim().toLowerCase();
    if (!q) return allInquiries;
    return allInquiries.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.subject.toLowerCase().includes(q) ||
        i.message.toLowerCase().includes(q) ||
        i.email.toLowerCase().includes(q) ||
        i.phone.toLowerCase().includes(q)
    );
  }, [allInquiries, querySearch]);

  // Live Dashboard Explorer derived data
  const explorerCandidates = useMemo(() => {
    const q = explorerSearch.trim().toLowerCase();
    if (!q) return allCandidates;
    return allCandidates.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.specialty.toLowerCase().includes(q) ||
        c.currentCity.toLowerCase().includes(q)
    );
  }, [allCandidates, explorerSearch]);

  const explorerEmployers = useMemo(() => {
    const q = explorerSearch.trim().toLowerCase();
    if (!q) return allEmployers;
    return allEmployers.filter(
      (e) =>
        e.hospitalName.toLowerCase().includes(q) ||
        e.city.toLowerCase().includes(q) ||
        e.contactPerson.toLowerCase().includes(q)
    );
  }, [allEmployers, explorerSearch]);

  const activeExplorerCandidate = useMemo(() => {
    if (!allCandidates.length) return null;
    return (
      allCandidates.find((c) => c.uid === selectedCandidateUid) ||
      explorerCandidates[0] ||
      allCandidates[0]
    );
  }, [allCandidates, explorerCandidates, selectedCandidateUid]);

  const activeExplorerEmployer = useMemo(() => {
    if (!allEmployers.length) return null;
    return (
      allEmployers.find((e) => e.uid === selectedEmployerUid) ||
      explorerEmployers[0] ||
      allEmployers[0]
    );
  }, [allEmployers, explorerEmployers, selectedEmployerUid]);

  const activeCandApps = useMemo(() => {
    if (!activeExplorerCandidate) return [];
    return allApplications.filter((a) => a.candidateId === activeExplorerCandidate.uid);
  }, [allApplications, activeExplorerCandidate]);

  const activeEmpJobs = useMemo(() => {
    if (!activeExplorerEmployer) return [];
    return combinedAdminJobs.filter((j) => j.employerId === activeExplorerEmployer.uid);
  }, [combinedAdminJobs, activeExplorerEmployer]);

  const activeEmpApps = useMemo(() => {
    if (!activeExplorerEmployer) return [];
    return allApplications.filter((a) => a.employerId === activeExplorerEmployer.uid);
  }, [allApplications, activeExplorerEmployer]);

  const activeEmpReqs = useMemo(() => {
    if (!activeExplorerEmployer) return [];
    return allRequirements.filter((r) => r.createdByUid === activeExplorerEmployer.uid);
  }, [allRequirements, activeExplorerEmployer]);

  const openCandidateInExplorer = (uid: string) => {
    const cand = allCandidates.find((c) => c.uid === uid);
    setExplorerMode('candidate');
    setSelectedCandidateUid(uid);
    setExplorerComment(cand?.adminComment || '');
    setExplorerReply(cand?.adminReply || '');
    setTab('dashboards');
  };

  const openEmployerInExplorer = (uid: string) => {
    const emp = allEmployers.find((e) => e.uid === uid);
    setExplorerMode('employer');
    setSelectedEmployerUid(uid);
    setExplorerComment(emp?.adminComment || '');
    setExplorerReply(emp?.adminReply || '');
    setTab('dashboards');
  };

  // --- CRUD & Moderation Handlers ---

  const updateHiddenJobIds = async (nextIds: string[]) => {
    const cleanIds = Array.from(new Set(nextIds)).slice(0, 200);
    await setDoc(doc(db, 'portalSettings', 'catalogControl'), {
      hiddenJobIds: cleanIds,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  };

  const openCreateJobModal = () => {
    setErrorBanner(null);
    setJobModalError(null);
    setJobForm({
      editingId: null,
      employerId: user.uid,
      hospitalName: '',
      hospitalType: 'Super-Specialty Hospital',
      accreditation: 'NABH Accredited',
      title: '',
      specialty: MEDICAL_SPECIALTIES[0],
      qualification: MEDICAL_QUALIFICATIONS[0],
      city: 'Jaipur',
      state: 'Rajasthan',
      minExperience: 3,
      maxExperience: 15,
      minSalaryLpa: 30,
      maxSalaryLpa: 65,
      openingsCount: 1,
      publishedDate: new Date().toISOString().slice(0, 10),
      employmentType: 'Full-Time Consultant',
      targetPortal: 'jobsnath',
      status: 'active',
      isUrgent: true,
      description: '',
    });
    setJobModalOpen(true);
  };

  const openEditJobModal = (job: MedicalJob) => {
    setErrorBanner(null);
    setJobModalError(null);
    setJobForm({
      editingId: job.id,
      employerId: /^[a-zA-Z0-9_-]{1,128}$/.test(job.employerId || '') ? job.employerId : user.uid,
      hospitalName: job.hospitalName || job.companyName || '',
      hospitalType: job.hospitalType || 'Super-Specialty Hospital',
      accreditation: job.accreditation || 'NABH Accredited',
      title: job.position || job.title || job.jobTitle || '',
      specialty: job.specialty || job.department || MEDICAL_SPECIALTIES[0],
      qualification: job.qualification || MEDICAL_QUALIFICATIONS[0],
      city: job.city || 'Jaipur',
      state: job.state || 'Rajasthan',
      minExperience: Number.isFinite(job.minExperience) ? job.minExperience : 2,
      maxExperience: Number.isFinite(job.maxExperience) ? job.maxExperience : 12,
      minSalaryLpa: Number.isFinite(job.minSalaryLpa) ? Math.max(1, job.minSalaryLpa) : 24,
      maxSalaryLpa: Number.isFinite(job.maxSalaryLpa) ? Math.max(1, job.maxSalaryLpa) : 50,
      openingsCount: Math.max(1, Math.min(500, Number(job.openingsCount || job.vacancies || 1))),
      publishedDate: (job.publishedDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
      employmentType: normalizeEmploymentType(job.employmentType),
      targetPortal: job.targetPortal === 'both' || job.targetPortal === 'jobsnia' ? job.targetPortal : 'jobsnath',
      status: job.status || 'active',
      isUrgent: Boolean(job.isUrgent),
      description: job.description || job.jdSummary || '',
    });
    setJobModalOpen(true);
  };

  const openEditCandidateModal = (cand: CandidateProfile) => {
    setModalActionError(null);
    setEditCandidateTarget(cand);
    setEditCandidateForm({
      fullName: cand.fullName || '',
      phone: cand.phone || '',
      email: cand.email || '',
      specialty: cand.specialty || MEDICAL_SPECIALTIES[0],
      qualification: cand.qualification || MEDICAL_QUALIFICATIONS[0],
      nmcRegNo: cand.nmcRegNo || '',
      nmcCouncil: cand.nmcCouncil || 'National Medical Commission (NMC)',
      nmcVerificationStatus: cand.nmcVerificationStatus || 'pending',
      currentCity: cand.currentCity || '',
      experienceYears: Number(cand.experienceYears) || 0,
      currentCtcLpa: Number(cand.currentCtcLpa) || 0,
      expectedCtcLpa: Number(cand.expectedCtcLpa) || 0,
      noticePeriod: cand.noticePeriod || '',
      currentEmployer: cand.currentEmployer || '',
    });
  };

  const handleSaveCandidateEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCandidateTarget) return;
    setModalActionError(null);
    const fullName = sanitizeStr(editCandidateForm.fullName, 120);
    const phone = sanitizeStr(editCandidateForm.phone, 20);
    const email = sanitizeStr(editCandidateForm.email, 160);
    const specialty = sanitizeStr(editCandidateForm.specialty, 80);
    const qualification = sanitizeStr(editCandidateForm.qualification, 80);
    const nmcRegNo = sanitizeStr(editCandidateForm.nmcRegNo, 40).toUpperCase();
    const currentCity = sanitizeStr(editCandidateForm.currentCity, 80);

    if (fullName.length < 2) {
      setModalActionError('Doctor full name must be at least 2 characters.');
      return;
    }
    if (!/^[+0-9\s-]{10,20}$/.test(phone)) {
      setModalActionError('Phone must be 10–20 digits/characters.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setModalActionError('Please enter a valid email address.');
      return;
    }
    if (!/^[A-Z0-9-/]{4,40}$/.test(nmcRegNo)) {
      setModalActionError('NMC Reg No must be 4–40 uppercase letters, digits, hyphens, or slashes.');
      return;
    }
    if (specialty.length < 2 || qualification.length < 2 || currentCity.length < 2) {
      setModalActionError('Specialty, Qualification, and City must each be at least 2 characters.');
      return;
    }

    setBusy(true);
    try {
      await updateDoc(doc(db, 'candidates', editCandidateTarget.uid), {
        fullName,
        phone,
        email,
        specialty,
        qualification,
        nmcRegNo,
        nmcCouncil: sanitizeStr(editCandidateForm.nmcCouncil || 'NMC', 100),
        nmcVerificationStatus: editCandidateForm.nmcVerificationStatus,
        currentCity,
        experienceYears: Math.max(0, Math.min(65, Number(editCandidateForm.experienceYears) || 0)),
        currentCtcLpa: Math.max(0, Math.min(500, Number(editCandidateForm.currentCtcLpa) || 0)),
        expectedCtcLpa: Math.max(0, Math.min(500, Number(editCandidateForm.expectedCtcLpa) || 0)),
        noticePeriod: sanitizeStr(editCandidateForm.noticePeriod, 60),
        currentEmployer: sanitizeStr(editCandidateForm.currentEmployer, 200),
        updatedAt: serverTimestamp(),
      });
      setEditCandidateTarget(null);
      setNotice(`Doctor profile "${fullName}" updated successfully.`);
      await onRefreshData();
    } catch (err) {
      setModalActionError(
        logAndFormatFirestoreError(err, OperationType.UPDATE, `candidates/${editCandidateTarget.uid}`)
      );
    } finally {
      setBusy(false);
    }
  };

  const openEditEmployerModal = (emp: EmployerProfile) => {
    setModalActionError(null);
    setEditEmployerTarget(emp);
    setEditEmployerForm({
      hospitalName: emp.hospitalName || '',
      hospitalType: emp.hospitalType || 'Super-Specialty Hospital',
      accreditation: emp.accreditation || 'NABH Accredited',
      city: emp.city || '',
      state: emp.state || '',
      bedCount: Number(emp.bedCount) || 50,
      contactPerson: emp.contactPerson || '',
      phone: emp.phone || '',
      email: emp.email || '',
      verificationStatus: emp.verificationStatus || 'pending',
    });
  };

  const handleSaveEmployerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editEmployerTarget) return;
    setModalActionError(null);
    const hospitalName = sanitizeStr(editEmployerForm.hospitalName, 160);
    const accreditation = sanitizeStr(editEmployerForm.accreditation, 80);
    const city = sanitizeStr(editEmployerForm.city, 80);
    const state = sanitizeStr(editEmployerForm.state, 80);
    const contactPerson = sanitizeStr(editEmployerForm.contactPerson, 120);
    const phone = sanitizeStr(editEmployerForm.phone, 20);
    const email = sanitizeStr(editEmployerForm.email, 160);

    if (hospitalName.length < 2 || accreditation.length < 2 || city.length < 2 || state.length < 2 || contactPerson.length < 2) {
      setModalActionError('Hospital Name, Accreditation, City, State, and Contact Person must each be at least 2 characters.');
      return;
    }
    if (!/^[+0-9\s-]{10,20}$/.test(phone)) {
      setModalActionError('Phone must be 10–20 digits/characters.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setModalActionError('Please enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      await updateDoc(doc(db, 'employers', editEmployerTarget.uid), {
        hospitalName,
        hospitalType: editEmployerForm.hospitalType,
        accreditation,
        city,
        state,
        bedCount: Math.max(1, Math.min(10000, Number(editEmployerForm.bedCount) || 50)),
        contactPerson,
        phone,
        email,
        verificationStatus: editEmployerForm.verificationStatus,
        updatedAt: serverTimestamp(),
      });
      setEditEmployerTarget(null);
      setNotice(`Hospital profile "${hospitalName}" updated successfully.`);
      await onRefreshData();
    } catch (err) {
      setModalActionError(
        logAndFormatFirestoreError(err, OperationType.UPDATE, `employers/${editEmployerTarget.uid}`)
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setJobModalError(null);

    const title = sanitizeStr(jobForm.title, 160);
    const hospitalName = sanitizeStr(jobForm.hospitalName, 160);
    const hospitalType = sanitizeStr(jobForm.hospitalType || 'Super-Specialty Hospital', 80);
    const accreditation = sanitizeStr(jobForm.accreditation || 'NABH Accredited', 80);
    const specialty = sanitizeStr(jobForm.specialty || 'Cardiology', 80);
    const qualification = sanitizeStr(jobForm.qualification || 'MD / MS', 100);
    const city = sanitizeStr(jobForm.city || 'Jaipur', 80);
    const state = sanitizeStr(jobForm.state || 'Rajasthan', 80);
    const description = sanitizeStr(jobForm.description, 6000);

    if (title.length < 4) {
      setJobModalError('Job Title must be at least 4 characters.');
      return;
    }
    if (hospitalName.length < 2) {
      setJobModalError('Hospital / Institution Name must be at least 2 characters.');
      return;
    }
    if (hospitalType.length < 2 || accreditation.length < 2 || specialty.length < 2 || qualification.length < 2 || city.length < 2 || state.length < 2) {
      setJobModalError('Hospital Type, Accreditation, Specialty, Qualification, City, and State must each be at least 2 characters.');
      return;
    }
    if (description.length < 20) {
      setJobModalError('Job Description must be at least 20 characters.');
      return;
    }

    const minExperience = Math.max(0, Math.min(50, Number(jobForm.minExperience) || 0));
    const maxExperience = Math.max(minExperience, Math.min(60, Number(jobForm.maxExperience) || minExperience));
    const minSalaryLpa = Math.max(1, Math.min(400, Number(jobForm.minSalaryLpa) || 12));
    const maxSalaryLpa = Math.max(minSalaryLpa, Math.min(500, Number(jobForm.maxSalaryLpa) || minSalaryLpa));
    const openingsCount = Math.max(1, Math.min(500, Number(jobForm.openingsCount) || 1));

    setBusy(true);
    try {
      const payload = {
        employerId: /^[a-zA-Z0-9_-]{1,128}$/.test(jobForm.employerId) ? jobForm.employerId : user.uid,
        hospitalName,
        hospitalType,
        accreditation,
        title,
        specialty,
        qualification,
        city,
        state,
        minExperience,
        maxExperience,
        minSalaryLpa,
        maxSalaryLpa,
        openingsCount,
        publishedDate: sanitizeStr(jobForm.publishedDate || new Date().toISOString().slice(0, 10), 40),
        employmentType: jobForm.employmentType,
        description,
        status: jobForm.status,
        targetPortal: jobForm.targetPortal,
        isUrgent: jobForm.isUrgent,
        ...JOBSNATH_PORTAL_TAGS,
      };

      const rawEditingId = jobForm.editingId;
      let savedJobId = rawEditingId ? toValidDocId(rawEditingId) : null;

      if (savedJobId) {
        const jobRef = doc(db, 'jobs', savedJobId);
        const existingSnap = await getDoc(jobRef);
        if (existingSnap.exists()) {
          await updateDoc(jobRef, {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(jobRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const ref = await addDoc(collection(db, 'jobs'), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedJobId = ref.id;
      }

      let nextHidden = [...hiddenJobIds];
      if (rawEditingId && savedJobId && rawEditingId !== savedJobId && !nextHidden.includes(rawEditingId)) {
        nextHidden.push(rawEditingId);
      }
      if (savedJobId && jobForm.status === 'active') {
        nextHidden = nextHidden.filter((id) => id !== savedJobId);
      } else if (savedJobId && jobForm.status !== 'active' && !nextHidden.includes(savedJobId)) {
        nextHidden.push(savedJobId);
      }
      if (
        nextHidden.length !== hiddenJobIds.length ||
        nextHidden.some((id, idx) => id !== hiddenJobIds[idx])
      ) {
        await updateHiddenJobIds(nextHidden);
      }

      if (savedJobId) {
        await syncJobToEcosystem({
          uid: user.uid,
          jobId: savedJobId,
          job: payload,
        }).catch(() => undefined);
        notifyJobChangeToIndexNow(savedJobId);
      }

      setJobModalOpen(false);
      setJobModalError(null);
      setNotice(
        rawEditingId
          ? `Job "${title}" updated live on Home Page & Job Board.`
          : `New Job "${title}" posted live to Home Page & Job Board.`
      );
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.WRITE, 'jobs');
      setJobModalError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleJobStatusAdmin = async (job: MedicalJob, nextStatus: 'active' | 'paused') => {
    setBusy(true);
    setErrorBanner(null);
    try {
      const targetId = toValidDocId(job.id);
      const existingSnap = await getDoc(doc(db, 'jobs', targetId));
      if (existingSnap.exists()) {
        await updateDoc(doc(db, 'jobs', targetId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      if (nextStatus === 'paused') {
        await updateHiddenJobIds([...hiddenJobIds, job.id]);
      } else {
        await updateHiddenJobIds(hiddenJobIds.filter((id) => id !== job.id));
      }
      notifyJobChangeToIndexNow(job.id);
      setNotice(`Job "${job.title}" is now ${nextStatus === 'active' ? 'Live / Active' : 'Paused / Hidden'}.`);
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.UPDATE, `jobs/${job.id}`));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleJobUrgent = async (job: MedicalJob) => {
    setBusy(true);
    setErrorBanner(null);
    try {
      const nextUrgent = !job.isUrgent;
      const targetId = toValidDocId(job.id);
      const existingSnap = await getDoc(doc(db, 'jobs', targetId));
      if (existingSnap.exists()) {
        await updateDoc(doc(db, 'jobs', targetId), {
          isUrgent: nextUrgent,
          updatedAt: serverTimestamp(),
        });
      } else {
        const rawDesc = sanitizeStr(job.description || job.jdSummary || '', 6000);
        const desc =
          rawDesc.length >= 20
            ? rawDesc
            : `${job.title} at ${job.hospitalName || 'Partner Hospital'} (${job.city || 'India'}, ${job.state || 'India'}).`;
        await setDoc(doc(db, 'jobs', targetId), {
          employerId: /^[a-zA-Z0-9_-]{1,128}$/.test(job.employerId || '') ? job.employerId : user.uid,
          hospitalName: sanitizeStr(job.hospitalName || job.companyName || 'Partner Hospital', 160),
          hospitalType: sanitizeStr(job.hospitalType || 'Super-Specialty Hospital', 80),
          accreditation: sanitizeStr(job.accreditation || 'NABH Accredited', 80),
          title: sanitizeStr(job.title || job.position || 'Specialist Consultant', 160),
          specialty: sanitizeStr(job.specialty || 'Cardiology', 80),
          qualification: sanitizeStr(job.qualification || 'MD / MS', 100),
          city: sanitizeStr(job.city || 'Jaipur', 80),
          state: sanitizeStr(job.state || 'Rajasthan', 80),
          minExperience: Math.max(0, Math.min(50, Number(job.minExperience) || 2)),
          maxExperience: Math.max(2, Math.min(60, Number(job.maxExperience) || 12)),
          minSalaryLpa: Math.max(1, Math.min(400, Number(job.minSalaryLpa) || 24)),
          maxSalaryLpa: Math.max(24, Math.min(500, Number(job.maxSalaryLpa) || 50)),
          employmentType: normalizeEmploymentType(job.employmentType),
          description: sanitizeStr(desc, 6000),
          status: 'active',
          targetPortal: 'jobsnath',
          isUrgent: nextUrgent,
          ...JOBSNATH_PORTAL_TAGS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (targetId !== job.id) {
          await updateHiddenJobIds([...hiddenJobIds, job.id]);
        }
      }
      setNotice(
        nextUrgent
          ? `"${job.title}" pinned to Home Page Urgent Vacancies Spotlight.`
          : `"${job.title}" removed from Urgent Vacancies Spotlight.`
      );
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.WRITE, `jobs/${job.id}`));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrHideJob = async (job: MedicalJob) => {
    setBusy(true);
    setErrorBanner(null);
    try {
      const isCatalogOrFeed =
        SHOWCASE_JOBS.some((s) => s.id === job.id) ||
        allCatalogAndFeedJobs.some((f) => f.id === job.id && !firestoreJobIdSet.has(f.id));
      const targetId = toValidDocId(job.id);
      const snap = await getDoc(doc(db, 'jobs', targetId));
      if (snap.exists()) {
        await deleteDoc(doc(db, 'jobs', targetId));
      }
      if (isCatalogOrFeed || !snap.exists() || targetId !== job.id) {
        await updateHiddenJobIds([...hiddenJobIds, job.id]);
      }
      notifyJobChangeToIndexNow(job.id);
      setConfirmDeleteKey(null);
      setNotice(`Removed "${job.title}" from Home Page & Job Board.`);
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.DELETE, `jobs/${job.id}`));
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreHiddenJob = async (jobId: string) => {
    setBusy(true);
    setErrorBanner(null);
    try {
      await updateHiddenJobIds(hiddenJobIds.filter((id) => id !== jobId));
      const targetId = toValidDocId(jobId);
      const snap = await getDoc(doc(db, 'jobs', targetId));
      if (snap.exists()) {
        await updateDoc(doc(db, 'jobs', targetId), {
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }
      notifyJobChangeToIndexNow(jobId);
      setNotice('Job restored to live Home Page & Job Board.');
      await onRefreshData();
    } catch (err) {
      setErrorBanner(
        logAndFormatFirestoreError(err, OperationType.UPDATE, 'portalSettings/catalogControl')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSeedShowcaseJobs = async () => {
    setBusy(true);
    setNotice(null);
    setErrorBanner(null);
    const path = 'jobs';
    try {
      const batch = writeBatch(db);
      SHOWCASE_JOBS.slice(0, 10).forEach((job) => {
        const ref = doc(db, 'jobs', job.id);
        batch.set(ref, {
          employerId: user.uid,
          hospitalName: job.hospitalName,
          hospitalType: job.hospitalType,
          accreditation: job.accreditation,
          title: job.title,
          specialty: job.specialty,
          qualification: job.qualification,
          city: job.city,
          state: job.state,
          minExperience: job.minExperience,
          maxExperience: job.maxExperience,
          minSalaryLpa: job.minSalaryLpa,
          maxSalaryLpa: job.maxSalaryLpa,
          employmentType: normalizeEmploymentType(job.employmentType),
          description: job.description,
          status: 'active',
          targetPortal: 'jobsnath',
          isUrgent: Boolean(job.isUrgent),
          ...JOBSNATH_PORTAL_TAGS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      setNotice('Published 10 Hospital Openings to live list.');
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.WRITE, path));
    } finally {
      setBusy(false);
    }
  };

  // Candidate Moderation + Comment/Reply
  const handleVerifyCandidateNmc = async (
    candidateId: string,
    nextStatus: 'verified' | 'rejected'
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      await updateDoc(doc(db, 'candidates', candidateId), {
        nmcVerificationStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice(`Doctor NMC status updated to "${nextStatus}".`);
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `candidates/${candidateId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCandidateAdminNotes = async (
    candidateId: string,
    comment: string,
    reply: string
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      const cleanComment = sanitizeStr(comment, 2000);
      const cleanReply = sanitizeStr(reply, 2000);
      await updateDoc(doc(db, 'candidates', candidateId), {
        adminComment: cleanComment,
        adminReply: cleanReply,
        ...(cleanReply ? { adminRepliedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      setNotice(
        cleanReply
          ? 'Saved internal comment and sent direct reply to Doctor Dashboard.'
          : 'Saved internal admin comment for candidate.'
      );
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `candidates/${candidateId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  // Employer Moderation + Comment/Reply
  const handleVerifyEmployer = async (
    employerId: string,
    nextStatus: 'verified' | 'rejected'
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      await updateDoc(doc(db, 'employers', employerId), {
        verificationStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice(`Hospital verification updated to "${nextStatus}".`);
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `employers/${employerId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEmployerAdminNotes = async (
    employerId: string,
    comment: string,
    reply: string
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      const cleanComment = sanitizeStr(comment, 2000);
      const cleanReply = sanitizeStr(reply, 2000);
      await updateDoc(doc(db, 'employers', employerId), {
        adminComment: cleanComment,
        adminReply: cleanReply,
        ...(cleanReply ? { adminRepliedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      setNotice(
        cleanReply
          ? 'Saved internal comment and sent direct reply to Employer Dashboard.'
          : 'Saved internal admin comment for hospital.'
      );
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `employers/${employerId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  // Application Stage + Comment/Reply
  const handleUpdateApplicationAdmin = async (
    appId: string,
    nextStatus: ApplicationStatus,
    comment?: string,
    reply?: string
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      const cleanComment = comment !== undefined ? sanitizeStr(comment, 2000) : undefined;
      const cleanReply = reply !== undefined ? sanitizeStr(reply, 2000) : undefined;
      await updateDoc(doc(db, 'applications', appId), {
        status: nextStatus,
        ...(cleanComment !== undefined ? { adminComment: cleanComment } : {}),
        ...(cleanReply !== undefined ? { adminReply: cleanReply } : {}),
        ...(cleanReply ? { adminRepliedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      setNotice(`Application updated to "${nextStatus.replace('_', ' ')}".`);
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `applications/${appId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  // Requirement Queries Status + Comment/Reply
  const handleSaveRequirementAdmin = async (
    reqId: string,
    nextStatus: 'new' | 'in_review' | 'fulfilled',
    comment?: string,
    reply?: string
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      const cleanComment = comment !== undefined ? sanitizeStr(comment, 2000) : undefined;
      const cleanReply = reply !== undefined ? sanitizeStr(reply, 2000) : undefined;
      await updateDoc(doc(db, 'requirementRequests', reqId), {
        status: nextStatus,
        ...(cleanComment !== undefined ? { adminComment: cleanComment } : {}),
        ...(cleanReply !== undefined ? { adminReply: cleanReply } : {}),
        ...(cleanReply ? { adminRepliedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      setNotice(`Hospital requirement updated (${nextStatus.replace('_', ' ')}).`);
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `requirementRequests/${reqId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRequirement = async (reqId: string) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      await deleteDoc(doc(db, 'requirementRequests', reqId));
      setInspectRequirement(null);
      setConfirmDeleteKey(null);
      setNotice('Hospital staffing requirement removed.');
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.DELETE, `requirementRequests/${reqId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  // Contact Us Enquiries Status + Comment/Reply
  const handleSaveInquiryAdmin = async (
    inquiryId: string,
    nextStatus: 'new' | 'in_review' | 'replied' | 'resolved',
    comment?: string,
    reply?: string
  ) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      const cleanComment = comment !== undefined ? sanitizeStr(comment, 2000) : undefined;
      const cleanReply = reply !== undefined ? sanitizeStr(reply, 2000) : undefined;
      await updateDoc(doc(db, 'contactInquiries', inquiryId), {
        status: nextStatus,
        ...(cleanComment !== undefined ? { adminComment: cleanComment } : {}),
        ...(cleanReply !== undefined ? { adminReply: cleanReply } : {}),
        ...(cleanReply ? { adminRepliedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      setNotice(`Contact enquiry updated (${nextStatus.replace('_', ' ')}).`);
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.UPDATE, `contactInquiries/${inquiryId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteInquiry = async (inquiryId: string) => {
    setBusy(true);
    setErrorBanner(null);
    setModalActionError(null);
    try {
      await deleteDoc(doc(db, 'contactInquiries', inquiryId));
      setInspectInquiry(null);
      setConfirmDeleteKey(null);
      setNotice('Contact inquiry removed.');
      await onRefreshData();
    } catch (err) {
      const msg = logAndFormatFirestoreError(err, OperationType.DELETE, `contactInquiries/${inquiryId}`);
      setModalActionError(msg);
      setErrorBanner(msg);
    } finally {
      setBusy(false);
    }
  };

  // Referrals handlers
  const phoneFrequency = allReferrals.reduce<Record<string, number>>((acc, rec) => {
    const d = normalizePhoneDigits(rec.referredPhone);
    if (d) acc[d] = (acc[d] || 0) + 1;
    return acc;
  }, {});

  const handleReferralAdminAction = async (
    rec: ReferralRecord,
    action: 'approve_pts' | 'mark_placed' | 'mark_paid' | 'flag_fake'
  ) => {
    const path = `referrals/${rec.id}`;
    setErrorBanner(null);
    try {
      if (action === 'approve_pts') {
        const pts = rec.referredType === 'hospital' ? 1000 : Math.max(100, rec.pointsAwarded || 100);
        await updateDoc(doc(db, 'referrals', rec.id), {
          pointsAwarded: pts,
          rewardApprovalStatus: 'approved',
          status: rec.referredType === 'hospital' ? 'reward_earned' : rec.status,
          updatedAt: serverTimestamp(),
        });
        setNotice(`Approved ${pts} points for ${rec.referrerCode} (${rec.referredName}).`);
      } else if (action === 'mark_placed') {
        await updateDoc(doc(db, 'referrals', rec.id), {
          status: 'placed',
          pointsAwarded: Math.max(2000, rec.pointsAwarded),
          cashRewardInr: 1000,
          rewardApprovalStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
        setNotice(`Marked ${rec.referredName} Placed · ₹1,000 Cash Reward approved for ${rec.referrerCode}.`);
      } else if (action === 'mark_paid') {
        await updateDoc(doc(db, 'referrals', rec.id), {
          status: 'reward_earned',
          rewardApprovalStatus: 'paid',
          cashRewardInr: rec.cashRewardInr || 1000,
          updatedAt: serverTimestamp(),
        });
        setNotice(`Marked ₹${rec.cashRewardInr || 1000} reward Paid for ${rec.referrerCode}.`);
      } else {
        await updateDoc(doc(db, 'referrals', rec.id), {
          status: 'rejected_fake',
          rewardApprovalStatus: 'flagged_fake',
          pointsAwarded: 0,
          cashRewardInr: 0,
          fakeCheckNote: 'Flagged as Duplicate / Unverified Referral',
          updatedAt: serverTimestamp(),
        });
        setNotice(`Referral ${rec.referredName} flagged as Fake / Rejected.`);
      }
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.UPDATE, path));
    }
  };

  const handleToggleTopReferrer = async (entry: ReferralCodePublic) => {
    const path = `referralCodes/${entry.code}`;
    setErrorBanner(null);
    try {
      await updateDoc(doc(db, 'referralCodes', entry.code), {
        isTopReferrer: !entry.isTopReferrer,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        `${entry.displayName} (${entry.code}) Top Referrer Badge ${!entry.isTopReferrer ? 'awarded' : 'removed'}.`
      );
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.UPDATE, path));
    }
  };

  const handleUpdateRedemption = async (
    red: RewardRedemption,
    nextStatus: 'approved' | 'paid' | 'rejected'
  ) => {
    const path = `rewardRedemptions/${red.id}`;
    setErrorBanner(null);
    try {
      await updateDoc(doc(db, 'rewardRedemptions', red.id), {
        status: nextStatus,
        payoutNote: `Updated to ${nextStatus} by VCS Admin`,
        updatedAt: serverTimestamp(),
      });
      setNotice(`Redemption (${red.rewardOption} for ${red.applicantName}) marked ${nextStatus}.`);
      await onRefreshData();
    } catch (err) {
      setErrorBanner(logAndFormatFirestoreError(err, OperationType.UPDATE, path));
    }
  };

  const pendingDoctorsCount = allCandidates.filter(
    (c) => c.nmcVerificationStatus === 'pending'
  ).length;
  const pendingEmployersCount = allEmployers.filter(
    (e) => e.verificationStatus === 'pending'
  ).length;
  const newMandatesCount = allRequirements.filter((r) => r.status === 'new').length;
  const liveJobsCount = combinedAdminJobs.filter(
    (j) => j.status === 'active' && !hiddenSet.has(j.id)
  ).length;

  const navItems: {
    id: AdminTab;
    label: string;
    count?: number;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'overview', label: 'Command Overview', icon: LayoutDashboard },
    { id: 'jobs', label: 'Home & Portal Jobs', count: liveJobsCount, icon: Briefcase },
    { id: 'candidates', label: 'Candidates & Resumes', count: allCandidates.length, icon: Users },
    { id: 'applications', label: 'Job Applications', count: allApplications.length, icon: FileText },
    { id: 'employers', label: 'Employers & Hospitals', count: allEmployers.length, icon: Building2 },
    {
      id: 'queries',
      label: 'Queries & Contact Us',
      count: allRequirements.length + allInquiries.length,
      icon: MessageSquare,
    },
    { id: 'dashboards', label: 'User Dashboards View', icon: UserCheck },
    { id: 'referrals', label: 'Referrals & Rewards', count: allReferrals.length, icon: Gift },
    { id: 'ecosystem', label: 'Resume Godam Sync', icon: ArrowLeftRight },
  ];

  return (
    <div className="bg-slate-50 min-h-[82vh] border-t border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {/* Top Utility Header */}
        <header className="bg-white border border-slate-200 rounded-xl px-5 py-4 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-[#0B4F8C]">Owner: {OWNER_NAME} · JobsNath.com Master Admin</span>
              <span>/</span>
              <span className="font-medium text-slate-900">
                {navItems.find((n) => n.id === tab)?.label}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
              Vardhman Consultancy Command Center
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Owner: <span className="font-semibold text-slate-900">{OWNER_NAME}</span>{' '}
              (<span className="font-mono font-semibold text-slate-800">{user.email}</span>)
              {' · '}Locked strictly as Owner Admin (never Candidate or Employer)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openCreateJobModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Post New Job
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRefreshData()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setSecCurrentPw('');
                setSecNewPw('');
                setSecConfirmPw('');
                setSecError(null);
                setSecInfo(null);
                setSecurityModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#0F766E]" />
              Password &amp; Security
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              View Public Home
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-red-200 bg-red-50 text-red-800 text-xs font-semibold rounded-lg hover:bg-red-100 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        {ownerTestRecordCount > 0 && onCleanupOwnerTestRecords && (
          <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-950">
              <p className="font-bold">
                Old test Candidate / Employer data found for {user.email} ({ownerTestRecordCount} record{ownerTestRecordCount > 1 ? 's' : ''})
              </p>
              <p className="mt-0.5 text-amber-900">
                Your account is already locked strictly as Owner ({OWNER_NAME}). Click the button to remove the old test record from the database.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorBanner(null);
                try {
                  await onCleanupOwnerTestRecords();
                  setNotice(`Old test candidate/employer records for ${user.email} have been removed. Your account is clean as Owner: ${OWNER_NAME}.`);
                } catch (err) {
                  setErrorBanner(err instanceof Error ? err.message : 'Unable to delete old test records.');
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-2 bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              Delete Old Test Data
            </button>
          </div>
        )}

        {notice && (
          <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-950 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              {notice}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorBanner && (
          <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-900 flex items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Sidebar + Main Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Navigation Rail */}
          <aside className="lg:col-span-3 xl:col-span-2 bg-white border border-slate-200 rounded-xl p-2 lg:sticky lg:top-20">
            <nav aria-label="Admin sections" className="flex lg:flex-col gap-1 overflow-x-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setConfirmDeleteKey(null);
                    }}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap text-left cursor-pointer ${
                      active
                        ? 'bg-[#0B4F8C] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span
                        className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:block mt-3 pt-3 border-t border-slate-200 px-1 space-y-1">
              <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Globe className="w-3 h-3" />
                Connected Portals
              </p>
              {ADMIN_ECOSYSTEM_PORTALS.map((portal) => (
                <a
                  key={portal.href}
                  href={portal.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-[#0B4F8C] transition-colors"
                >
                  <span className="truncate">{portal.name}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>
              ))}
            </div>
          </aside>

          {/* Main Workspace Area */}
          <div className="lg:col-span-9 xl:col-span-10 space-y-5 min-w-0">
            {/* TAB: OVERVIEW */}
            {tab === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
                  <button
                    type="button"
                    onClick={() => setTab('candidates')}
                    className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500">Registered Doctors</p>
                    <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {allCandidates.length}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-amber-700 tabular-nums">
                      {pendingDoctorsCount} pending NMC audit
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('employers')}
                    className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500">Registered Hospitals</p>
                    <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {allEmployers.length}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-amber-700 tabular-nums">
                      {pendingEmployersCount} pending approval
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('applications')}
                    className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500">Job Applications</p>
                    <p className="mt-1 font-display text-2xl font-bold text-[#0F766E] tabular-nums">
                      {allApplications.length}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">CVs attached</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('queries')}
                    className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500">Staffing Queries</p>
                    <p className="mt-1 font-display text-2xl font-bold text-[#0B4F8C] tabular-nums">
                      {allRequirements.length}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-amber-700 tabular-nums">
                      {newMandatesCount} new mandates
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setQuerySubTab('contact');
                      setTab('queries');
                    }}
                    className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500">Contact Enquiries</p>
                    <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {allInquiries.length}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Direct messages</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('jobs')}
                    className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500">Live Home/Board Jobs</p>
                    <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {liveJobsCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                      {hiddenJobIds.length} hidden
                    </p>
                  </button>
                </div>

                {/* Connected JobsNath Subdomain Portals */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Globe className="w-4 h-4 text-[#0B4F8C]" />
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Connected Admin Portals
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    {ADMIN_ECOSYSTEM_PORTALS.map((portal) => (
                      <a
                        key={portal.href}
                        href={portal.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 hover:border-[#0B4F8C] hover:bg-white transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900 group-hover:text-[#0B4F8C] truncate">
                              {portal.name}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {portal.description}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border shrink-0 ${portal.accent}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </span>
                        </div>
                        <p className="mt-2.5 text-[11px] font-mono text-slate-600 truncate">
                          {portal.host}
                        </p>
                      </a>
                    ))}
                  </div>
                </div>

                {/* Immediate Lead Email Dispatch Status */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        <Mail className="w-4 h-4 text-[#0B4F8C]" />
                        Immediate Lead Email Alerts (Candidates &amp; Employers)
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          emailAlertStatus?.configured
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {emailAlertStatus?.configured
                          ? `Live via ${emailAlertStatus.activeChannel.toUpperCase()}`
                          : 'Awaiting RESEND_API_KEY Secret'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Every job application, doctor CV, hospital registration, vacancy &amp; query automatically alerts{' '}
                      <span className="font-mono font-semibold text-slate-800">cvforvcs@gmail.com</span>
                      {emailAlertStatus?.sandboxOnly !== false ? (
                        <>
                          {' '}(from <span className="font-mono">onboarding@resend.dev</span>;{' '}
                          <span className="font-mono text-slate-700">info@vardhmanconsultancy.com</span> activates once domain is verified in Resend).
                        </>
                      ) : (
                        <>
                          {' '}and <span className="font-mono font-semibold text-slate-800">info@vardhmanconsultancy.com</span>.
                        </>
                      )}
                    </p>
                    {!emailAlertStatus?.configured && (
                      <p className="text-[11px] text-amber-800">
                        To send live emails directly, add <span className="font-mono font-semibold">RESEND_API_KEY</span>{' '}
                        (and optional <span className="font-mono font-semibold">RESEND_FROM</span>) in AI Studio Settings → Secrets.
                      </p>
                    )}
                    {emailTestFeedback && (
                      <p
                        className={`text-xs font-medium pt-1 ${
                          emailTestFeedback.ok ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {emailTestFeedback.text}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={emailTestBusy}
                    onClick={() => void handleSendTestLeadEmail()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 disabled:opacity-60 shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {emailTestBusy ? 'Sending Test Alert...' : 'Send Test Lead Email'}
                  </button>
                </div>

                {/* Google for Jobs SEO & Sitemap Status */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <Search className="w-4 h-4 text-[#0B4F8C]" />
                          Google Search &amp; Google for Jobs SEO Engine
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          Active · {liveJobsCount} JobPosting + City/Specialty + FAQPage
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Publishes server-rendered <span className="font-mono font-semibold text-slate-800">JobPosting</span>,{' '}
                        <span className="font-mono font-semibold text-slate-800">FAQPage</span>, and{' '}
                        <span className="font-mono font-semibold text-slate-800">BreadcrumbList</span> JSON-LD, programmatic
                        city &amp; specialty landing pages, and a live XML sitemap.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href="/sitemap.xml"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#0B4F8C]" />
                        sitemap.xml
                      </a>
                      <a
                        href="/robots.txt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50"
                      >
                        robots.txt
                      </a>
                      <a
                        href="https://search.google.com/search-console"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#0F766E] bg-emerald-50 text-[#0F766E] text-xs font-semibold rounded-lg hover:bg-emerald-100"
                      >
                        Google Search Console
                      </a>
                      <a
                        href={
                          typeof window !== 'undefined' &&
                          (window.location.hostname.toLowerCase() === 'jobsnath.com' ||
                            window.location.hostname.toLowerCase() === 'www.jobsnath.com')
                            ? `https://search.google.com/test/rich-results?url=${encodeURIComponent(`https://${window.location.hostname}`)}`
                            : `https://search.google.com/test/rich-results?url=${encodeURIComponent('https://jobsnath.com')}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f]"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Rich Results Test
                      </a>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                    <span>1. Connect your <strong className="text-slate-800">www.jobsnath.com</strong> custom domain</span>
                    <span>2. Add <span className="font-mono font-semibold text-slate-800">GOOGLE_SITE_VERIFICATION</span> in Secrets</span>
                    <span>3. Submit <span className="font-mono font-semibold text-slate-800">/sitemap.xml</span> in Google Search Console</span>
                  </div>
                </div>

                {/* Action Queues */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Recent Candidate Resumes &amp; Pending Audits
                        </h2>
                        <p className="text-xs text-slate-500">
                          Verify NMC numbers, inspect full forms, or reply directly.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('candidates')}
                        className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                      >
                        View All →
                      </button>
                    </div>
                    {allCandidates.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center">
                        No registered doctors yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {allCandidates.slice(0, 5).map((cand) => (
                          <div key={cand.uid} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {cand.fullName}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {cand.specialty} · {cand.currentCity} · {cand.completionPercent ?? 0}% Form
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openCandidateInExplorer(cand.uid)}
                                className="px-2.5 py-1 border border-slate-300 text-slate-700 text-xs font-semibold rounded hover:bg-slate-50 cursor-pointer"
                              >
                                Dashboard
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectCandidate(cand);
                                  setCommentDraft(cand.adminComment || '');
                                  setReplyDraft(cand.adminReply || '');
                                }}
                                className="px-2.5 py-1 bg-[#0B4F8C] text-white text-xs font-semibold rounded hover:bg-[#093e6f] cursor-pointer"
                              >
                                Review &amp; Reply
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Hospital Registrations &amp; Staffing Queries
                        </h2>
                        <p className="text-xs text-slate-500">
                          Approve hospital accounts or respond to new doctor requirements.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('employers')}
                        className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                      >
                        View Hospitals →
                      </button>
                    </div>
                    {allEmployers.length === 0 && allRequirements.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center">
                        No hospital registrations or mandates yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {allEmployers.slice(0, 3).map((emp) => (
                          <div key={emp.uid} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {emp.hospitalName}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {emp.city}, {emp.state} · Status: {emp.verificationStatus}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEmployerInExplorer(emp.uid)}
                                className="px-2.5 py-1 border border-slate-300 text-slate-700 text-xs font-semibold rounded hover:bg-slate-50 cursor-pointer"
                              >
                                Dashboard
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectEmployer(emp);
                                  setCommentDraft(emp.adminComment || '');
                                  setReplyDraft(emp.adminReply || '');
                                }}
                                className="px-2.5 py-1 bg-[#0F766E] text-white text-xs font-semibold rounded hover:bg-teal-800 cursor-pointer"
                              >
                                Approve / Reply
                              </button>
                            </div>
                          </div>
                        ))}
                        {allRequirements.slice(0, 2).map((req) => (
                          <div key={req.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                Query: {req.organizationName} ({req.specialtyNeeded})
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {req.city} · {req.positionsCount} pos · {req.status.replace('_', ' ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setInspectRequirement(req);
                                setCommentDraft(req.adminComment || '');
                                setReplyDraft(req.adminReply || '');
                              }}
                              className="px-2.5 py-1 border border-slate-300 text-slate-800 text-xs font-semibold rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                            >
                              Inspect Query
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Home & Board Jobs Quick Edit */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Live Home &amp; Job Board Openings (Quick Edit)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Directly edit any live job title, package, hospital, or complete JD without leaving Overview.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={openCreateJobModal}
                        className="px-3 py-1.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                      >
                        + Post New Job
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('jobs')}
                        className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                      >
                        Manage All ({combinedAdminJobs.length}) →
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {combinedAdminJobs.slice(0, 6).map((job) => (
                      <div key={job.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{job.title}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {job.hospitalName} · {job.specialty} · {job.city}, {job.state}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono text-emerald-700 font-semibold">
                            {formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditJobModal(job)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: HOME PAGE & PORTAL JOBS MANAGER */}
            {tab === 'jobs' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Home Page &amp; Portal Jobs Manager ({filteredJobs.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Post new jobs, edit/update any Home Page opening, pin to Urgent Vacancies Spotlight, pause, or delete.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSeedShowcaseJobs}
                      className="px-3 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Seed 10 Flagship Openings
                    </button>
                    <button
                      type="button"
                      onClick={openCreateJobModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Post New Job
                    </button>
                  </div>
                </div>

                {/* Search & Filter Strip */}
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={jobSearch}
                      onChange={(e) => setJobSearch(e.target.value)}
                      placeholder="Search job title, hospital, specialty, city..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {(
                      [
                        { id: 'all', label: `All (${combinedAdminJobs.length})` },
                        { id: 'active', label: `Live (${liveJobsCount})` },
                        {
                          id: 'urgent',
                          label: `Home Urgent (${combinedAdminJobs.filter((j) => j.isUrgent && !hiddenSet.has(j.id)).length})`,
                        },
                        { id: 'paused', label: 'Paused / Closed' },
                        { id: 'hidden', label: `Hidden (${hiddenJobIds.length})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setJobFilter(f.id)}
                        className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                          jobFilter === f.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredJobs.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No jobs match your current filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Job Title &amp; Hospital</th>
                          <th className="py-3 px-4">Specialty &amp; City</th>
                          <th className="py-3 px-4 text-right">Package / Exp</th>
                          <th className="py-3 px-4">Visibility</th>
                          <th className="py-3 px-4 text-right">Home &amp; Board Controls</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {filteredJobs.map((job) => {
                          const isHidden = hiddenSet.has(job.id);
                          const isFs = firestoreJobIdSet.has(job.id);
                          const isConfirming = confirmDeleteKey === `job_${job.id}`;
                          return (
                            <tr key={job.id} className="hover:bg-slate-50">
                              <td className="py-3.5 px-4 max-w-xs">
                                <p className="font-semibold text-slate-900">{job.title}</p>
                                <p className="text-slate-500 mt-0.5">{job.hospitalName}</p>
                                <span className="inline-block mt-1 text-[10px] font-mono text-slate-500">
                                  {isFs ? 'Firestore Live' : job.isCatalogMandate ? 'Home Catalog' : 'External Feed'}
                                  {job.isUrgent ? ' · Home Urgent Spotlight' : ''}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-medium text-slate-800">{job.specialty}</p>
                                <p className="text-slate-500">
                                  {job.city}, {job.state}
                                </p>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                <p className="font-semibold text-emerald-700">
                                  {formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa)}
                                </p>
                                <p className="text-slate-500">
                                  {formatExperienceRange(job.minExperience, job.maxExperience)}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                {isHidden ? (
                                  <span className="inline-block px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 font-semibold">
                                    Hidden
                                  </span>
                                ) : job.status === 'active' ? (
                                  <span className="inline-block px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold">
                                    Live
                                  </span>
                                ) : (
                                  <span className="inline-block px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 font-semibold capitalize">
                                    {job.status}
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  onClick={() => openEditJobModal(job)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-slate-800 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleJobUrgent(job)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold rounded cursor-pointer ${
                                    job.isUrgent
                                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <Sparkles className="w-3 h-3" />
                                  {job.isUrgent ? 'Urgent On' : 'Pin Urgent'}
                                </button>
                                {isHidden ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRestoreHiddenJob(job.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F766E] text-white font-semibold rounded hover:bg-teal-800 cursor-pointer"
                                  >
                                    Restore to Home
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleToggleJobStatusAdmin(
                                          job,
                                          job.status === 'active' ? 'paused' : 'active'
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-slate-700 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                                    >
                                      {job.status === 'active' ? (
                                        <>
                                          <EyeOff className="w-3 h-3" />
                                          Pause
                                        </>
                                      ) : (
                                        <>
                                          <Eye className="w-3 h-3" />
                                          Activate
                                        </>
                                      )}
                                    </button>
                                    {isConfirming ? (
                                      <span className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => void handleDeleteOrHideJob(job)}
                                          className="px-2.5 py-1 bg-red-600 text-white font-semibold rounded hover:bg-red-700 cursor-pointer"
                                        >
                                          Confirm Delete
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteKey(null)}
                                          className="px-2 py-1 border border-slate-300 text-slate-600 rounded cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(`job_${job.id}`)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 text-red-700 font-semibold rounded hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        Delete
                                      </button>
                                    )}
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: CANDIDATES & RESUMES */}
            {tab === 'candidates' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Registered Doctors, Complete Forms &amp; Resumes ({filteredCandidates.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Verify NMC credentials, read complete CV forms, write comments, send direct replies, or inspect any candidate dashboard.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={candSearch}
                        onChange={(e) => setCandSearch(e.target.value)}
                        placeholder="Search doctor, NMC, specialty..."
                        className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                      />
                    </div>
                    <select
                      value={candFilter}
                      onChange={(e) => setCandFilter(e.target.value as typeof candFilter)}
                      aria-label="Filter candidates by NMC status"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending Audit</option>
                      <option value="verified">Verified</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                </div>

                {filteredCandidates.length === 0 ? (
                  <div className="p-10 text-center">
                    <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                    <p className="text-sm font-semibold text-slate-900">No Matching Doctors Found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3.5 px-4">Doctor &amp; Contact</th>
                          <th className="py-3.5 px-4">Specialty &amp; NMC</th>
                          <th className="py-3.5 px-4">CTC / Notice</th>
                          <th className="py-3.5 px-4 text-right">Form %</th>
                          <th className="py-3.5 px-4">Audit</th>
                          <th className="py-3.5 px-4 text-right">Actions &amp; Reply</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {filteredCandidates.map((cand) => (
                          <tr key={cand.uid} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                {cand.photoDataUrl ? (
                                  <img
                                    src={cand.photoDataUrl}
                                    alt={cand.fullName}
                                    className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                                    {cand.fullName.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div>
                                  <p className="font-semibold text-slate-900 text-sm">{cand.fullName}</p>
                                  <p className="text-slate-500 font-mono">
                                    {cand.phone} · {cand.email}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-slate-900">{cand.specialty}</p>
                              <p className="text-slate-500">
                                {cand.qualification} · <span className="font-mono">{cand.nmcRegNo}</span>
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums">
                              ₹{cand.currentCtcLpa ?? 0}L → ₹{cand.expectedCtcLpa}L
                              <span className="block font-sans text-slate-500">
                                {cand.noticePeriod || 'N/A'} · {cand.currentCity}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-[#0B4F8C] tabular-nums">
                              {cand.completionPercent ?? 0}%
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-semibold capitalize ${
                                  cand.nmcVerificationStatus === 'verified'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : cand.nmcVerificationStatus === 'rejected'
                                    ? 'border-red-200 bg-red-50 text-red-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-800'
                                }`}
                              >
                                {cand.nmcVerificationStatus}
                              </span>
                              {cand.adminReply && (
                                <span className="block mt-1 text-[10px] text-[#0B4F8C] font-semibold">
                                  Replied
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openEditCandidateModal(cand)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-slate-800 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalActionError(null);
                                  setInspectCandidate(cand);
                                  setCommentDraft(cand.adminComment || '');
                                  setReplyDraft(cand.adminReply || '');
                                }}
                                className="px-2.5 py-1 bg-[#0B4F8C] text-white font-semibold rounded hover:bg-[#093e6f] cursor-pointer"
                              >
                                CV, Comment &amp; Reply
                              </button>
                              <button
                                type="button"
                                onClick={() => openCandidateInExplorer(cand.uid)}
                                className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                              >
                                Dashboard
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleVerifyCandidateNmc(cand.uid, 'verified')}
                                className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleVerifyCandidateNmc(cand.uid, 'rejected')}
                                className="font-semibold text-red-700 hover:underline cursor-pointer"
                              >
                                Reject
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: JOB APPLICATIONS */}
            {tab === 'applications' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Candidate Job Applications ({filteredApplications.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Inspect candidate resumes, advance hiring pipeline stages, and send direct feedback.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={appSearch}
                        onChange={(e) => setAppSearch(e.target.value)}
                        placeholder="Search doctor, job, hospital..."
                        className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                      />
                    </div>
                    <select
                      value={appFilter}
                      onChange={(e) => setAppFilter(e.target.value as typeof appFilter)}
                      aria-label="Filter applications by stage"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="all">All Stages</option>
                      {APPLICATION_STAGES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {filteredApplications.length === 0 ? (
                  <div className="p-10 text-center">
                    <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                    <p className="text-sm font-semibold text-slate-900">No Matching Applications</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3.5 px-4">Doctor &amp; NMC</th>
                          <th className="py-3.5 px-4">Applied Role &amp; Hospital</th>
                          <th className="py-3.5 px-4 text-right">Match</th>
                          <th className="py-3.5 px-4">Pipeline Stage</th>
                          <th className="py-3.5 px-4 text-right">Inspect &amp; Reply</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {filteredApplications.map((app) => (
                          <tr key={app.id} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-900 text-sm">{app.candidateName}</p>
                              <p className="text-slate-500 font-mono">
                                {app.candidatePhone} · {app.nmcRegNo}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-900">{app.jobTitle}</p>
                              <p className="text-slate-500">{app.hospitalName}</p>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-[#0B4F8C] tabular-nums">
                              {app.matchScore}%
                            </td>
                            <td className="py-3.5 px-4">
                              <select
                                value={app.status}
                                disabled={busy}
                                aria-label={`Stage for ${app.candidateName}`}
                                onChange={(e) =>
                                  void handleUpdateApplicationAdmin(
                                    app.id,
                                    e.target.value as ApplicationStatus
                                  )
                                }
                                className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white font-semibold"
                              >
                                {APPLICATION_STAGES.map((st) => (
                                  <option key={st.value} value={st.value}>
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectApplication(app);
                                  setCommentDraft(app.adminComment || '');
                                  setReplyDraft(app.adminReply || '');
                                }}
                                className="px-2.5 py-1 bg-[#0B4F8C] text-white font-semibold rounded hover:bg-[#093e6f] cursor-pointer"
                              >
                                Inspect CV &amp; Reply
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: EMPLOYERS & HOSPITALS */}
            {tab === 'employers' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Registered Hospitals &amp; Employers ({filteredEmployers.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Approve or reject hospital profiles, add comments/replies, or inspect their live Employer Dashboard.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Search hospital, city, contact..."
                        className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                      />
                    </div>
                    <select
                      value={empFilter}
                      onChange={(e) => setEmpFilter(e.target.value as typeof empFilter)}
                      aria-label="Filter hospitals by status"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending Approval</option>
                      <option value="verified">Verified</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                </div>

                {filteredEmployers.length === 0 ? (
                  <div className="p-10 text-center">
                    <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                    <p className="text-sm font-semibold text-slate-900">No Matching Hospitals</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3.5 px-4">Hospital &amp; Category</th>
                          <th className="py-3.5 px-4">Location &amp; Beds</th>
                          <th className="py-3.5 px-4">Contact Person</th>
                          <th className="py-3.5 px-4">Approval</th>
                          <th className="py-3.5 px-4 text-right">Actions &amp; Reply</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {filteredEmployers.map((emp) => (
                          <tr key={emp.uid} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-900 text-sm">{emp.hospitalName}</p>
                              <p className="text-slate-500">
                                {emp.hospitalType} · {emp.accreditation}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-slate-900">
                                {emp.city}, {emp.state}
                              </p>
                              <p className="font-mono text-slate-500 tabular-nums">{emp.bedCount} beds</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-slate-900">{emp.contactPerson}</p>
                              <p className="text-slate-500 font-mono">
                                {emp.phone} · {emp.email}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-semibold capitalize ${
                                  emp.verificationStatus === 'verified'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : emp.verificationStatus === 'rejected'
                                    ? 'border-red-200 bg-red-50 text-red-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-800'
                                }`}
                              >
                                {emp.verificationStatus}
                              </span>
                              {emp.adminReply && (
                                <span className="block mt-1 text-[10px] text-[#0F766E] font-semibold">
                                  Replied
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openEditEmployerModal(emp)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-slate-800 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalActionError(null);
                                  setInspectEmployer(emp);
                                  setCommentDraft(emp.adminComment || '');
                                  setReplyDraft(emp.adminReply || '');
                                }}
                                className="px-2.5 py-1 bg-[#0B4F8C] text-white font-semibold rounded hover:bg-[#093e6f] cursor-pointer"
                              >
                                Comment &amp; Reply
                              </button>
                              <button
                                type="button"
                                onClick={() => openEmployerInExplorer(emp.uid)}
                                className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                              >
                                Dashboard
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleVerifyEmployer(emp.uid, 'verified')}
                                className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleVerifyEmployer(emp.uid, 'rejected')}
                                className="font-semibold text-red-700 hover:underline cursor-pointer"
                              >
                                Reject
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: HOSPITAL STAFFING QUERIES & CONTACT US ENQUIRIES */}
            {tab === 'queries' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQuerySubTab('mandates')}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                        querySubTab === 'mandates'
                          ? 'bg-[#0B4F8C] text-white border-[#0B4F8C]'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Hospital Staffing Queries ({allRequirements.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuerySubTab('contact')}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                        querySubTab === 'contact'
                          ? 'bg-[#0B4F8C] text-white border-[#0B4F8C]'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Contact Us Enquiries ({allInquiries.length})
                    </button>
                  </div>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={querySearch}
                      onChange={(e) => setQuerySearch(e.target.value)}
                      placeholder="Search organization, name, phone..."
                      className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                    />
                  </div>
                </div>

                {querySubTab === 'mandates' ? (
                  filteredRequirements.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-500">
                      No hospital staffing requirements match your search.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-3.5 px-4">Organization &amp; Contact</th>
                            <th className="py-3.5 px-4">Phone &amp; Email</th>
                            <th className="py-3.5 px-4">Specialty &amp; Positions</th>
                            <th className="py-3.5 px-4">City · Budget</th>
                            <th className="py-3.5 px-4">Status</th>
                            <th className="py-3.5 px-4 text-right">Comment &amp; Reply</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {filteredRequirements.map((req) => (
                            <tr key={req.id} className="hover:bg-slate-50">
                              <td className="py-3.5 px-4">
                                <p className="font-semibold text-slate-900 text-sm">{req.organizationName}</p>
                                <p className="text-slate-500">{req.contactName}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-mono text-slate-900 tabular-nums">{req.phone}</p>
                                <p className="text-slate-500">{req.email}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-semibold text-slate-900">{req.specialtyNeeded}</p>
                                <p className="font-mono text-slate-500">{req.positionsCount} Pos · {req.urgency}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="text-slate-900">{req.city}</p>
                                <p className="font-mono text-slate-500">{req.packageRange}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="inline-block px-2 py-0.5 rounded border border-slate-200 bg-slate-50 font-semibold capitalize">
                                  {req.status.replace('_', ' ')}
                                </span>
                                {req.adminReply && (
                                  <span className="block mt-1 text-[10px] text-[#0F766E] font-semibold">
                                    Replied
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectRequirement(req);
                                    setCommentDraft(req.adminComment || '');
                                    setReplyDraft(req.adminReply || '');
                                  }}
                                  className="px-2.5 py-1 bg-[#0B4F8C] text-white font-semibold rounded hover:bg-[#093e6f] cursor-pointer"
                                >
                                  Review &amp; Reply
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : filteredInquiries.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No contact enquiries match your search.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3.5 px-4">Sender</th>
                          <th className="py-3.5 px-4">Phone &amp; Email</th>
                          <th className="py-3.5 px-4">Subject &amp; Message</th>
                          <th className="py-3.5 px-4">Status</th>
                          <th className="py-3.5 px-4 text-right">Reply / Delete</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {filteredInquiries.map((inq) => (
                          <tr key={inq.id} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4 font-semibold text-slate-900 text-sm">
                              {inq.name}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-mono text-slate-900 tabular-nums">{inq.phone}</p>
                              <p className="text-slate-500">{inq.email}</p>
                            </td>
                            <td className="py-3.5 px-4 max-w-md">
                              <p className="font-semibold text-slate-900">{inq.subject}</p>
                              <p className="text-slate-600 line-clamp-2 mt-0.5">{inq.message}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="inline-block px-2 py-0.5 rounded border border-slate-200 bg-slate-50 font-semibold capitalize">
                                {(inq.status || 'new').replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectInquiry(inq);
                                  setCommentDraft(inq.adminComment || '');
                                  setReplyDraft(inq.adminReply || '');
                                }}
                                className="px-2.5 py-1 bg-[#0B4F8C] text-white font-semibold rounded hover:bg-[#093e6f] cursor-pointer"
                              >
                                Reply / Comment
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: LIVE CANDIDATE & EMPLOYER DASHBOARDS EXPLORER */}
            {tab === 'dashboards' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      All Candidates &amp; Employers Dashboard Inspector
                    </h2>
                    <p className="text-xs text-slate-500">
                      Private Admin view of every Doctor Dashboard and every Hospital Dashboard (hidden from candidates &amp; employers).
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setExplorerMode('candidate')}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                        explorerMode === 'candidate'
                          ? 'bg-white text-[#0B4F8C] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Candidate Dashboards ({allCandidates.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerMode('employer')}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                        explorerMode === 'employer'
                          ? 'bg-white text-[#0F766E] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Employer Dashboards ({allEmployers.length})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Directory List */}
                  <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="p-3 border-b border-slate-200 bg-slate-50">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={explorerSearch}
                          onChange={(e) => setExplorerSearch(e.target.value)}
                          placeholder={
                            explorerMode === 'candidate'
                              ? 'Filter doctors by name, specialty...'
                              : 'Filter hospitals by name, city...'
                          }
                          className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                        />
                      </div>
                    </div>
                    <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-200">
                      {explorerMode === 'candidate' ? (
                        explorerCandidates.length === 0 ? (
                          <p className="p-6 text-xs text-slate-500 text-center">No doctors found.</p>
                        ) : (
                          explorerCandidates.map((cand) => {
                            const selected = activeExplorerCandidate?.uid === cand.uid;
                            return (
                              <button
                                key={cand.uid}
                                type="button"
                                onClick={() => {
                                  setSelectedCandidateUid(cand.uid);
                                  setExplorerComment(cand.adminComment || '');
                                  setExplorerReply(cand.adminReply || '');
                                }}
                                className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                                  selected ? 'bg-sky-50' : 'hover:bg-slate-50'
                                }`}
                              >
                                <p className="text-sm font-semibold text-slate-900">{cand.fullName}</p>
                                <p className="text-xs text-slate-600 truncate">
                                  {cand.specialty} · {cand.currentCity}
                                </p>
                                <p className="text-[11px] font-mono text-slate-500 mt-1">
                                  {cand.completionPercent ?? 0}% Form · NMC: {cand.nmcVerificationStatus}
                                </p>
                              </button>
                            );
                          })
                        )
                      ) : explorerEmployers.length === 0 ? (
                        <p className="p-6 text-xs text-slate-500 text-center">No hospitals found.</p>
                      ) : (
                        explorerEmployers.map((emp) => {
                          const selected = activeExplorerEmployer?.uid === emp.uid;
                          return (
                            <button
                              key={emp.uid}
                              type="button"
                              onClick={() => {
                                setSelectedEmployerUid(emp.uid);
                                setExplorerComment(emp.adminComment || '');
                                setExplorerReply(emp.adminReply || '');
                              }}
                              className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                                selected ? 'bg-teal-50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <p className="text-sm font-semibold text-slate-900">{emp.hospitalName}</p>
                              <p className="text-xs text-slate-600 truncate">
                                {emp.city}, {emp.state} · {emp.bedCount} beds
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 mt-1">
                                Status: {emp.verificationStatus}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Live Mirror Pane */}
                  <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                    {explorerMode === 'candidate' ? (
                      !activeExplorerCandidate ? (
                        <p className="text-sm text-slate-500 text-center py-12">
                          Select a doctor from the directory to view their complete dashboard.
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                            <div className="flex items-center gap-3.5">
                              {activeExplorerCandidate.photoDataUrl ? (
                                <img
                                  src={activeExplorerCandidate.photoDataUrl}
                                  alt={activeExplorerCandidate.fullName}
                                  className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-600 shrink-0">
                                  {activeExplorerCandidate.fullName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <h3 className="font-display text-xl font-bold text-slate-900">
                                  {activeExplorerCandidate.fullName}
                                </h3>
                                <p className="text-xs text-slate-600">
                                  {activeExplorerCandidate.specialty} · {activeExplorerCandidate.qualification} · NMC{' '}
                                  <span className="font-mono font-semibold">{activeExplorerCandidate.nmcRegNo}</span>
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => openEditCandidateModal(activeExplorerCandidate)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit Profile
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleVerifyCandidateNmc(activeExplorerCandidate.uid, 'verified')
                                }
                                className="px-3 py-1.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
                              >
                                Approve NMC
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleVerifyCandidateNmc(activeExplorerCandidate.uid, 'rejected')
                                }
                                className="px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50 cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <span className="text-slate-500 block">Form Completion</span>
                              <span className="font-mono text-base font-bold text-[#0B4F8C] tabular-nums">
                                {activeExplorerCandidate.completionPercent ?? 0}%
                              </span>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <span className="text-slate-500 block">Current → Exp CTC</span>
                              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                ₹{activeExplorerCandidate.currentCtcLpa ?? 0}L → ₹{activeExplorerCandidate.expectedCtcLpa}L
                              </span>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <span className="text-slate-500 block">Phone / Email</span>
                              <span className="font-mono font-semibold text-slate-900 block">
                                {activeExplorerCandidate.phone}
                              </span>
                              <span className="text-slate-600 truncate block">{activeExplorerCandidate.email}</span>
                            </div>
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              <span className="text-slate-500 block">Applications</span>
                              <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                                {activeCandApps.length}
                              </span>
                            </div>
                          </div>

                          {/* Submitted Job Applications on this Doctor's Dashboard */}
                          <div>
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                              Doctor&apos;s Job Applications ({activeCandApps.length})
                            </h4>
                            {activeCandApps.length === 0 ? (
                              <p className="text-xs text-slate-500 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                                No job applications submitted by this doctor yet.
                              </p>
                            ) : (
                              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                                {activeCandApps.map((app) => (
                                  <div key={app.id} className="p-3 flex items-center justify-between gap-3">
                                    <div>
                                      <p className="font-semibold text-slate-900">{app.jobTitle}</p>
                                      <p className="text-slate-500">
                                        {app.hospitalName} · Match {app.matchScore}%
                                      </p>
                                    </div>
                                    <select
                                      value={app.status}
                                      onChange={(e) =>
                                        void handleUpdateApplicationAdmin(
                                          app.id,
                                          e.target.value as ApplicationStatus
                                        )
                                      }
                                      className="px-2.5 py-1 border border-slate-300 rounded bg-white font-semibold"
                                    >
                                      {APPLICATION_STAGES.map((st) => (
                                        <option key={st.value} value={st.value}>
                                          {st.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Saved Resume / Application Summary */}
                          <div>
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                              Saved Resume &amp; Clinical Form ({activeExplorerCandidate.resumeFileName})
                            </h4>
                            <pre className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">
                              {activeExplorerCandidate.resumeSummaryText}
                            </pre>
                          </div>

                          {/* Inline Admin Comment & Direct Reply */}
                          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                              Admin Comment &amp; Direct Reply to Doctor
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Internal Admin Note (Private)
                                </label>
                                <textarea
                                  rows={2}
                                  value={explorerComment}
                                  onChange={(e) => setExplorerComment(e.target.value)}
                                  placeholder="Internal verification note..."
                                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Official Reply (Shown on Doctor Dashboard)
                                </label>
                                <textarea
                                  rows={2}
                                  value={explorerReply}
                                  onChange={(e) => setExplorerReply(e.target.value)}
                                  placeholder="Write a direct reply visible on this doctor's dashboard..."
                                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-2">
                                <a
                                  href={buildWhatsAppHref(
                                    activeExplorerCandidate.phone,
                                    `Hello Dr. ${activeExplorerCandidate.fullName}, regarding your profile on JobsNath.com (Vardhman Consultancy): ${explorerReply || 'We have reviewed your CV.'}`
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  WhatsApp Doctor
                                </a>
                                <a
                                  href={buildMailtoHref(
                                    activeExplorerCandidate.email,
                                    'JobsNath.com Profile Update – Vardhman Consultancy',
                                    explorerReply || 'Your JobsNath profile has been reviewed by our team.'
                                  )}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                  Email Doctor
                                </a>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleSaveCandidateAdminNotes(
                                    activeExplorerCandidate.uid,
                                    explorerComment,
                                    explorerReply
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Save Comment &amp; Send Reply
                              </button>
                            </div>
                          </div>
                        </>
                      )
                    ) : !activeExplorerEmployer ? (
                      <p className="text-sm text-slate-500 text-center py-12">
                        Select a hospital from the directory to view their complete Employer Dashboard.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                          <div>
                            <h3 className="font-display text-xl font-bold text-slate-900">
                              {activeExplorerEmployer.hospitalName}
                            </h3>
                            <p className="text-xs text-slate-600">
                              {activeExplorerEmployer.hospitalType} · {activeExplorerEmployer.accreditation} ·{' '}
                              {activeExplorerEmployer.city}, {activeExplorerEmployer.state} ({activeExplorerEmployer.bedCount} beds)
                            </p>
                            <p className="text-xs font-mono text-slate-500 mt-0.5">
                              {activeExplorerEmployer.contactPerson} · {activeExplorerEmployer.phone} ·{' '}
                              {activeExplorerEmployer.email}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openEditEmployerModal(activeExplorerEmployer)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit Hospital
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleVerifyEmployer(activeExplorerEmployer.uid, 'verified')
                              }
                              className="px-3 py-1.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
                            >
                              Approve Hospital
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleVerifyEmployer(activeExplorerEmployer.uid, 'rejected')
                              }
                              className="px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3 text-xs">
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                            <span className="text-slate-500 block">Posted Jobs</span>
                            <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                              {activeEmpJobs.length}
                            </span>
                          </div>
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                            <span className="text-slate-500 block">Doctor Applicants</span>
                            <span className="font-mono text-lg font-bold text-[#0B4F8C] tabular-nums">
                              {activeEmpApps.length}
                            </span>
                          </div>
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                            <span className="text-slate-500 block">Staffing Queries</span>
                            <span className="font-mono text-lg font-bold text-[#0F766E] tabular-nums">
                              {activeEmpReqs.length}
                            </span>
                          </div>
                        </div>

                        {/* Hospital Posted Jobs */}
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                            Hospital&apos;s Posted Jobs ({activeEmpJobs.length})
                          </h4>
                          {activeEmpJobs.length === 0 ? (
                            <p className="text-xs text-slate-500 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              This hospital has not posted any direct jobs yet.
                            </p>
                          ) : (
                            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                              {activeEmpJobs.map((job) => (
                                <div key={job.id} className="p-3 flex items-center justify-between gap-3">
                                  <div>
                                    <p className="font-semibold text-slate-900">{job.title}</p>
                                    <p className="text-slate-500">
                                      {job.specialty} · {job.city} · {job.status}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openEditJobModal(job)}
                                    className="px-2.5 py-1 border border-slate-300 text-slate-800 font-semibold rounded hover:bg-slate-50 cursor-pointer"
                                  >
                                    Edit Job
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Hospital Applicants */}
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                            Doctor Applicants on Hospital Jobs ({activeEmpApps.length})
                          </h4>
                          {activeEmpApps.length === 0 ? (
                            <p className="text-xs text-slate-500 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                              No doctor applicants yet.
                            </p>
                          ) : (
                            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                              {activeEmpApps.map((app) => (
                                <div key={app.id} className="p-3 flex items-center justify-between gap-3">
                                  <div>
                                    <p className="font-semibold text-slate-900">
                                      {app.candidateName} → {app.jobTitle}
                                    </p>
                                    <p className="text-slate-500">
                                      {app.qualification} · Match {app.matchScore}%
                                    </p>
                                  </div>
                                  <span className="font-semibold capitalize text-slate-700">
                                    {app.status.replace('_', ' ')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Inline Admin Comment & Direct Reply to Hospital */}
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Admin Comment &amp; Direct Reply to Hospital
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Internal Admin Note (Private)
                              </label>
                              <textarea
                                rows={2}
                                value={explorerComment}
                                onChange={(e) => setExplorerComment(e.target.value)}
                                placeholder="Internal hospital audit note..."
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Official Reply (Shown on Employer Dashboard)
                              </label>
                              <textarea
                                rows={2}
                                value={explorerReply}
                                onChange={(e) => setExplorerReply(e.target.value)}
                                placeholder="Write a direct reply visible on this hospital's dashboard..."
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-2">
                              <a
                                href={buildWhatsAppHref(
                                  activeExplorerEmployer.phone,
                                  `Hello ${activeExplorerEmployer.contactPerson} (${activeExplorerEmployer.hospitalName}), regarding your JobsNath.com Employer account: ${explorerReply || 'Your account has been updated.'}`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                              >
                                <Phone className="w-3.5 h-3.5" />
                                WhatsApp Hospital
                              </a>
                              <a
                                href={buildMailtoHref(
                                  activeExplorerEmployer.email,
                                  'JobsNath.com Employer Account Update – Vardhman Consultancy',
                                  explorerReply || 'Your JobsNath Employer account has been updated.'
                                )}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                Email Hospital
                              </a>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleSaveEmployerAdminNotes(
                                  activeExplorerEmployer.uid,
                                  explorerComment,
                                  explorerReply
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Save Comment &amp; Send Reply
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: REFERRALS & REWARDS */}
            {tab === 'referrals' && (
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      All Referrals &amp; Fake Referral Audit ({allReferrals.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Verify doctor CV or hospital onboarding, mark Job Placed (₹1,000), Pay Rewards, or Flag Fake/Duplicate phones.
                    </p>
                  </div>

                  {allReferrals.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-600">
                      No referral records recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-4">Referrer Code</th>
                            <th className="py-3 px-4">Referred Name &amp; Phone</th>
                            <th className="py-3 px-4">Type &amp; Fake Check</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Reward</th>
                            <th className="py-3 px-4 text-right">Admin Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {allReferrals.map((rec) => {
                            const digits = normalizePhoneDigits(rec.referredPhone);
                            const isDup = (phoneFrequency[digits] || 0) > 1;
                            return (
                              <tr key={rec.id} className="hover:bg-slate-50">
                                <td className="py-3 px-4">
                                  <span className="font-mono font-bold text-[#0B4F8C]">
                                    {rec.referrerCode}
                                  </span>
                                  <span className="block text-slate-500">{rec.referrerName}</span>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-slate-900">{rec.referredName}</p>
                                  <p className="font-mono text-slate-500">{rec.referredPhone}</p>
                                </td>
                                <td className="py-3 px-4">
                                  <span className="capitalize font-medium text-slate-800">
                                    {rec.referredType}
                                  </span>
                                  {isDup || rec.rewardApprovalStatus === 'flagged_fake' ? (
                                    <span className="block text-[11px] font-bold text-red-700 inline-flex items-center gap-1 mt-0.5">
                                      <ShieldAlert className="w-3 h-3" />
                                      {rec.rewardApprovalStatus === 'flagged_fake'
                                        ? 'Flagged Fake'
                                        : 'Duplicate Phone Alert'}
                                    </span>
                                  ) : (
                                    <span className="block text-[11px] text-[#0F766E]">Clean Check</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 capitalize font-semibold">
                                  {rec.status.replace('_', ' ')} ({rec.rewardApprovalStatus})
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums">
                                  <span className="font-bold text-[#0B4F8C] block">
                                    {rec.pointsAwarded} pts
                                  </span>
                                  <span className="text-emerald-700 font-bold">₹{rec.cashRewardInr}</span>
                                </td>
                                <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => void handleReferralAdminAction(rec, 'approve_pts')}
                                    className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                                  >
                                    Approve Pts
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleReferralAdminAction(rec, 'mark_placed')}
                                    className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                                  >
                                    Job Placed (₹1k)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleReferralAdminAction(rec, 'mark_paid')}
                                    className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
                                  >
                                    Pay Reward
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleReferralAdminAction(rec, 'flag_fake')}
                                    className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                                  >
                                    Flag Fake
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Points Redemption Payouts ({allRedemptions.length})
                      </h3>
                    </div>
                    {allRedemptions.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No redemption requests submitted yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                              <th className="py-3 px-4">Applicant &amp; Code</th>
                              <th className="py-3 px-4">Option</th>
                              <th className="py-3 px-4">Status</th>
                              <th className="py-3 px-4 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {allRedemptions.map((red) => (
                              <tr key={red.id}>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-slate-900">{red.applicantName}</p>
                                  <p className="font-mono text-slate-500">
                                    {red.referralCode} · {red.contactPhone}
                                  </p>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold">{red.rewardOption}</p>
                                  <p className="font-mono text-emerald-700">
                                    {red.pointsUsed} pts (₹{red.equivalentInr})
                                  </p>
                                </td>
                                <td className="py-3 px-4 capitalize font-semibold">{red.status}</td>
                                <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateRedemption(red, 'paid')}
                                    className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                                  >
                                    Mark Paid
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateRedemption(red, 'rejected')}
                                    className="font-semibold text-red-700 hover:underline cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Top Referrers &amp; Monthly Winner Badge ({allReferralCodes.length})
                      </h3>
                    </div>
                    {allReferralCodes.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No active referral codes registered yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                              <th className="py-3 px-4">Referrer</th>
                              <th className="py-3 px-4 text-right">Refs / Pts</th>
                              <th className="py-3 px-4 text-right">Top Badge</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {[...allReferralCodes]
                              .sort((a, b) => b.totalPoints - a.totalPoints)
                              .slice(0, 15)
                              .map((codeItem) => (
                                <tr key={codeItem.code}>
                                  <td className="py-3 px-4">
                                    <p className="font-semibold text-slate-900">{codeItem.displayName}</p>
                                    <p className="font-mono text-slate-500">
                                      {codeItem.code} · {codeItem.city}
                                    </p>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                                    {codeItem.successfulReferrals} refs · {codeItem.totalPoints} pts
                                  </td>
                                  <td className="py-3 px-4 text-right">
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleTopReferrer(codeItem)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                                        codeItem.isTopReferrer
                                          ? 'bg-amber-400 text-slate-950'
                                          : 'bg-slate-100 text-slate-700 hover:bg-amber-100'
                                      }`}
                                    >
                                      <Award className="w-3 h-3" />
                                      {codeItem.isTopReferrer ? 'Monthly Top Winner' : 'Award Top Badge'}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: ECOSYSTEM SYNC */}
            {tab === 'ecosystem' && (
              <EcosystemInterconnectPanel
                user={user}
                ecosystemConfig={ecosystemConfig}
                ecosystemJobs={ecosystemJobs}
                ecosystemResumes={ecosystemResumes}
                ecosystemQueries={ecosystemQueries}
                syncLogs={syncLogs}
                allCandidates={allCandidates}
                allEmployers={allEmployers}
                allRequirements={allRequirements}
                allInquiries={allInquiries}
                allFirestoreJobs={allFirestoreJobs}
                onConfigSaved={(cfg) => {
                  if (onEcosystemConfigSaved) onEcosystemConfigSaved(cfg);
                }}
                onRefreshData={onRefreshData}
              />
            )}
          </div>
        </div>
      </div>

      {/* MODAL: CREATE / EDIT HOME & PORTAL JOB */}
      {jobModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveJob}
            className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0B4F8C]">
                  JobsNath.com Home &amp; Job Board Editor
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {jobForm.editingId ? 'Edit / Modify Job Opening' : 'Post New Doctor Job Opening'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setJobModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close job editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Job Title *
                </label>
                <input
                  type="text"
                  required
                  value={jobForm.title}
                  onChange={(e) => setJobForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Senior Consultant – Interventional Cardiology"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Hospital / Institution Name *
                </label>
                <input
                  type="text"
                  required
                  list="admin-employer-names"
                  value={jobForm.hospitalName}
                  onChange={(e) => {
                    const name = e.target.value;
                    const matchedEmp = allEmployers.find((em) => em.hospitalName === name);
                    setJobForm((p) => ({
                      ...p,
                      hospitalName: name,
                      ...(matchedEmp
                        ? {
                            employerId: matchedEmp.uid,
                            hospitalType: matchedEmp.hospitalType,
                            accreditation: matchedEmp.accreditation,
                            city: matchedEmp.city,
                            state: matchedEmp.state,
                          }
                        : {}),
                    }));
                  }}
                  placeholder="Eternal Heart & Super-Specialty Hospital"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="admin-employer-names">
                  {allEmployers.map((em) => (
                    <option key={em.uid} value={em.hospitalName} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Specialty *
                </label>
                <input
                  type="text"
                  required
                  list="admin-specialty-options"
                  value={jobForm.specialty}
                  onChange={(e) => setJobForm((p) => ({ ...p, specialty: e.target.value }))}
                  placeholder="Cardiology / Radiology / Obstetrics & Gynecology"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="admin-specialty-options">
                  {MEDICAL_SPECIALTIES.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Hospital Type *
                </label>
                <input
                  type="text"
                  required
                  list="admin-hospital-type-options"
                  value={jobForm.hospitalType}
                  onChange={(e) => setJobForm((p) => ({ ...p, hospitalType: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="admin-hospital-type-options">
                  <option value="Super-Specialty Hospital" />
                  <option value="Multi-Specialty Hospital" />
                  <option value="Medical College & Teaching Hospital" />
                  <option value="Corporate Hospital Chain" />
                  <option value="Trauma & Critical Care Center" />
                  <option value="Specialty Clinic / IVF / Eye" />
                </datalist>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Accreditation *
                </label>
                <input
                  type="text"
                  required
                  value={jobForm.accreditation}
                  onChange={(e) => setJobForm((p) => ({ ...p, accreditation: e.target.value }))}
                  placeholder="NABH Accredited"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Qualification *
                </label>
                <input
                  type="text"
                  required
                  list="admin-qual-options"
                  value={jobForm.qualification}
                  onChange={(e) => setJobForm((p) => ({ ...p, qualification: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="admin-qual-options">
                  {MEDICAL_QUALIFICATIONS.map((q) => (
                    <option key={q} value={q} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Employment Type *
                </label>
                <select
                  value={jobForm.employmentType}
                  onChange={(e) =>
                    setJobForm((p) => ({ ...p, employmentType: e.target.value as EmploymentType }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ALLOWED_EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">City *</label>
                <input
                  type="text"
                  required
                  list="admin-hub-cities"
                  value={jobForm.city}
                  onChange={(e) => setJobForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="admin-hub-cities">
                  {INDIAN_MEDICAL_HUBS.filter((c) => !c.startsWith('Pan India')).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">State *</label>
                <input
                  type="text"
                  required
                  value={jobForm.state}
                  onChange={(e) => setJobForm((p) => ({ ...p, state: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Exp (Yrs)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={jobForm.minExperience}
                    onChange={(e) => setJobForm((p) => ({ ...p, minExperience: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Exp (Yrs)</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={jobForm.maxExperience}
                    onChange={(e) => setJobForm((p) => ({ ...p, maxExperience: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Salary (LPA)</label>
                  <input
                    type="number"
                    min={1}
                    max={400}
                    value={jobForm.minSalaryLpa}
                    onChange={(e) => setJobForm((p) => ({ ...p, minSalaryLpa: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Salary (LPA)</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={jobForm.maxSalaryLpa}
                    onChange={(e) => setJobForm((p) => ({ ...p, maxSalaryLpa: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vacancies</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={jobForm.openingsCount}
                    onChange={(e) => setJobForm((p) => ({ ...p, openingsCount: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={jobForm.status}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, status: e.target.value as JobFormState['status'] }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="active">Active (Live on Home)</option>
                    <option value="paused">Paused (Hidden)</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Portal</label>
                  <select
                    value={jobForm.targetPortal}
                    onChange={(e) =>
                      setJobForm((p) => ({
                        ...p,
                        targetPortal: e.target.value as JobFormState['targetPortal'],
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="jobsnath">JobsNath.com</option>
                    <option value="both">Both (JobsNath + Ecosystem)</option>
                    <option value="jobsnia">JobsNia Only</option>
                  </select>
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jobForm.isUrgent}
                      onChange={(e) => setJobForm((p) => ({ ...p, isUrgent: e.target.checked }))}
                      className="rounded border-slate-300"
                    />
                    Feature in Home Urgent Spotlight
                  </label>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Complete Job Description *
                </label>
                <textarea
                  rows={5}
                  required
                  value={jobForm.description}
                  onChange={(e) => setJobForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Full clinical role overview, responsibilities, department setup, candidate profile, and perks..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {jobModalError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-900">
                {jobModalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setJobModalError(null);
                  setJobModalOpen(false);
                }}
                className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : jobForm.editingId ? 'Save & Update Live Job' : 'Publish Live Job'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: FULL CANDIDATE FORM, CV, COMMENT & DIRECT REPLY */}
      {inspectCandidate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                {inspectCandidate.photoDataUrl && (
                  <img
                    src={inspectCandidate.photoDataUrl}
                    alt={inspectCandidate.fullName}
                    className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {inspectCandidate.fullName} ({inspectCandidate.completionPercent ?? 0}% Form)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {inspectCandidate.specialty} · {inspectCandidate.qualification} · NMC:{' '}
                    <span className="font-mono font-semibold">{inspectCandidate.nmcRegNo}</span> ({inspectCandidate.nmcVerificationStatus})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectCandidate(null)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close doctor profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Father&apos;s Name</span>
                <span className="font-semibold text-slate-900">
                  {inspectCandidate.fatherName || 'Not provided'}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Mobile &amp; Email</span>
                <span className="font-mono text-slate-900 block">{inspectCandidate.phone}</span>
                <span className="text-slate-700 break-all">{inspectCandidate.email}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Address &amp; City</span>
                <span className="text-slate-900">
                  {inspectCandidate.fullAddress || inspectCandidate.currentCity}
                  {inspectCandidate.pinCode ? ` - ${inspectCandidate.pinCode}` : ''}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Current &amp; Expected CTC</span>
                <span className="font-mono font-semibold text-slate-900">
                  ₹{inspectCandidate.currentCtcLpa ?? 0}L → ₹{inspectCandidate.expectedCtcLpa}L
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Notice Period &amp; Exp</span>
                <span className="font-semibold text-slate-900">
                  {inspectCandidate.noticePeriod || 'N/A'} · {inspectCandidate.experienceYears} yrs
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Hobbies &amp; Languages</span>
                <span className="text-slate-900">
                  {inspectCandidate.hobbies || 'N/A'} ({inspectCandidate.languagesKnown || 'N/A'})
                </span>
              </div>
            </div>

            {(inspectCandidate.currentEmployer || inspectCandidate.previousEmployers) && (
              <div className="text-xs space-y-1">
                <p className="font-bold uppercase tracking-wider text-slate-500">
                  Current &amp; Previous Employers
                </p>
                <p>
                  <strong>Current:</strong> {inspectCandidate.currentEmployer || 'Not listed'}
                </p>
                <p className="whitespace-pre-line">
                  <strong>Previous:</strong> {inspectCandidate.previousEmployers || 'Not listed'}
                </p>
              </div>
            )}

            {inspectCandidate.academicDegrees && (
              <div className="text-xs space-y-1">
                <p className="font-bold uppercase tracking-wider text-slate-500">
                  Academic Degrees &amp; Diplomas
                </p>
                <p className="whitespace-pre-line text-slate-800">{inspectCandidate.academicDegrees}</p>
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Full Resume / Application Summary ({inspectCandidate.resumeFileName})
              </h3>
              <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                {inspectCandidate.resumeSummaryText}
              </pre>
            </div>

            {/* Admin Approve, Comment & Direct Reply */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Admin Approval, Internal Comment &amp; Direct Reply
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyCandidateNmc(inspectCandidate.uid, 'verified')}
                    className="px-3 py-1 bg-[#0F766E] text-white text-xs font-semibold rounded hover:bg-teal-800 cursor-pointer"
                  >
                    Approve / Verify NMC
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyCandidateNmc(inspectCandidate.uid, 'rejected')}
                    className="px-3 py-1 border border-red-200 text-red-700 text-xs font-semibold rounded hover:bg-red-50 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Internal Admin Comment (Private)
                  </label>
                  <textarea
                    rows={3}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder="Private team notes about this doctor..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Official Reply (Sent to Candidate Dashboard)
                  </label>
                  <textarea
                    rows={3}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Message visible inside this candidate's dashboard..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppHref(
                      inspectCandidate.phone,
                      `Hello Dr. ${inspectCandidate.fullName}, regarding your profile on JobsNath.com: ${replyDraft || 'Our recruitment team has reviewed your application.'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    WhatsApp Reply
                  </a>
                  <a
                    href={buildMailtoHref(
                      inspectCandidate.email,
                      'JobsNath.com – Response from Vardhman Consultancy Desk',
                      replyDraft || 'We have reviewed your doctor application on JobsNath.com.'
                    )}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email Reply
                  </a>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleSaveCandidateAdminNotes(
                      inspectCandidate.uid,
                      commentDraft,
                      replyDraft
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Save Comment &amp; Send Reply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EMPLOYER APPROVAL, COMMENT & REPLY */}
      {inspectEmployer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0F766E]">
                  Hospital Registration Inspection
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {inspectEmployer.hospitalName}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {inspectEmployer.hospitalType} · {inspectEmployer.accreditation} ·{' '}
                  {inspectEmployer.city}, {inspectEmployer.state} ({inspectEmployer.bedCount} beds)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectEmployer(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close hospital modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block">Contact Person</span>
                <span className="font-semibold text-slate-900">{inspectEmployer.contactPerson}</span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block">Phone / WhatsApp</span>
                <span className="font-mono font-semibold text-slate-900">{inspectEmployer.phone}</span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block">Email</span>
                <span className="text-slate-900 break-all">{inspectEmployer.email}</span>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Approve Registration, Comment &amp; Reply
                </h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyEmployer(inspectEmployer.uid, 'verified')}
                    className="px-3 py-1 bg-[#0F766E] text-white text-xs font-semibold rounded hover:bg-teal-800 cursor-pointer"
                  >
                    Approve Hospital
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyEmployer(inspectEmployer.uid, 'rejected')}
                    className="px-3 py-1 border border-red-200 text-red-700 text-xs font-semibold rounded hover:bg-red-50 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Internal Admin Comment
                  </label>
                  <textarea
                    rows={3}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder="Internal verification note..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Official Reply (Shown on Employer Dashboard)
                  </label>
                  <textarea
                    rows={3}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Direct message visible on this hospital's dashboard..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppHref(
                      inspectEmployer.phone,
                      `Hello ${inspectEmployer.contactPerson} (${inspectEmployer.hospitalName}), regarding JobsNath.com: ${replyDraft || 'Your hospital registration has been reviewed.'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={buildMailtoHref(
                      inspectEmployer.email,
                      'JobsNath.com – Hospital Partner Update',
                      replyDraft || 'Your hospital registration has been reviewed.'
                    )}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </a>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleSaveEmployerAdminNotes(
                      inspectEmployer.uid,
                      commentDraft,
                      replyDraft
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Save Comment &amp; Send Reply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: APPLICATION INSPECT, STAGE, COMMENT & REPLY */}
      {inspectApplication && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0B4F8C]">
                  Application for {inspectApplication.jobTitle} · {inspectApplication.hospitalName}
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {inspectApplication.candidateName} ({inspectApplication.matchScore}% Match)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {inspectApplication.qualification} · {inspectApplication.specialty} · NMC{' '}
                  <span className="font-mono">{inspectApplication.nmcRegNo}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectApplication(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close application modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {inspectApplication.coverNote && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
                <strong className="block text-slate-600 mb-1">Cover Note:</strong>
                {inspectApplication.coverNote}
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Attached Resume ({inspectApplication.resumeFileName})
              </h3>
              <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans max-h-52 overflow-y-auto">
                {inspectApplication.resumeSummaryText}
              </pre>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Internal Admin Comment
                  </label>
                  <textarea
                    rows={2}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Official Reply (Visible on Candidate Applications Tab)
                  </label>
                  <textarea
                    rows={2}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppHref(
                      inspectApplication.candidatePhone,
                      `Hello Dr. ${inspectApplication.candidateName}, regarding your application for ${inspectApplication.jobTitle} at ${inspectApplication.hospitalName}: ${replyDraft || 'Your application is under review.'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={buildMailtoHref(
                      inspectApplication.candidateEmail,
                      `Application Update: ${inspectApplication.jobTitle}`,
                      replyDraft || 'Your application is under review by Vardhman Consultancy.'
                    )}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </a>
                </div>
                <div className="flex flex-wrap gap-2">
                  {APPLICATION_STAGES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleUpdateApplicationAdmin(
                          inspectApplication.id,
                          st.value,
                          commentDraft,
                          replyDraft
                        )
                      }
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        inspectApplication.status === st.value
                          ? 'bg-[#0B4F8C] text-white'
                          : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      Save as {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FULL HOSPITAL REQUIREMENT DETAIL + COMMENT & REPLY */}
      {inspectRequirement && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0B4F8C]">
                  Hospital Staffing Enquiry
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {inspectRequirement.organizationName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectRequirement(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close detail"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Contact Person</span>
                <span className="font-semibold text-slate-900">{inspectRequirement.contactName}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">City</span>
                <span className="font-semibold text-slate-900">{inspectRequirement.city}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Phone / WhatsApp</span>
                <span className="font-mono font-semibold text-slate-900">{inspectRequirement.phone}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Official Email</span>
                <span className="text-slate-900 break-all">{inspectRequirement.email}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Specialty &amp; Positions</span>
                <span className="font-semibold text-slate-900">
                  {inspectRequirement.specialtyNeeded} ({inspectRequirement.positionsCount})
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block">Package &amp; Timeline</span>
                <span className="font-semibold text-slate-900">
                  {inspectRequirement.packageRange} · {inspectRequirement.urgency}
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Mandate Notes &amp; Qualifications
              </h3>
              <p className="text-sm text-slate-700 whitespace-pre-line p-3 bg-slate-50 rounded-lg border border-slate-200">
                {inspectRequirement.notes || 'No extra notes entered.'}
              </p>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Internal Admin Comment
                  </label>
                  <textarea
                    rows={2}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Official Reply (Visible to Hospital)
                  </label>
                  <textarea
                    rows={2}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppHref(
                      inspectRequirement.phone,
                      `Hello ${inspectRequirement.contactName} (${inspectRequirement.organizationName}), regarding your ${inspectRequirement.specialtyNeeded} mandate on JobsNath.com: ${replyDraft || 'We are shortlisting specialists for your requirement.'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={buildMailtoHref(
                      inspectRequirement.email,
                      `JobsNath Staffing Mandate Update: ${inspectRequirement.specialtyNeeded}`,
                      replyDraft || 'We have received your staffing mandate.'
                    )}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </a>
                  {confirmDeleteKey === `req_${inspectRequirement.id}` ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteRequirement(inspectRequirement.id)}
                      className="px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(`req_${inspectRequirement.id}`)}
                      className="px-3 py-1.5 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleSaveRequirementAdmin(
                        inspectRequirement.id,
                        'in_review',
                        commentDraft,
                        replyDraft
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold bg-sky-50 border border-sky-200 text-[#0B4F8C] rounded-lg hover:bg-sky-100 cursor-pointer"
                  >
                    Save &amp; Mark In Review
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleSaveRequirementAdmin(
                        inspectRequirement.id,
                        'fulfilled',
                        commentDraft,
                        replyDraft
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                  >
                    Save &amp; Mark Fulfilled
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONTACT US ENQUIRY + COMMENT & REPLY */}
      {inspectInquiry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0B4F8C]">Contact Us Enquiry</p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {inspectInquiry.subject}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectInquiry(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close contact detail"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <p>
                <span className="text-slate-500">From: </span>
                <strong className="text-slate-900">{inspectInquiry.name}</strong>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#0B4F8C]" />
                <a href={`tel:${inspectInquiry.phone}`} className="font-mono font-semibold text-[#0B4F8C]">
                  {inspectInquiry.phone}
                </a>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#0B4F8C]" />
                <a href={`mailto:${inspectInquiry.email}`} className="text-[#0B4F8C] hover:underline">
                  {inspectInquiry.email}
                </a>
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
              {inspectInquiry.message}
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Internal Admin Comment
                  </label>
                  <textarea
                    rows={2}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Official Reply Note
                  </label>
                  <textarea
                    rows={2}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppHref(
                      inspectInquiry.phone,
                      `Hello ${inspectInquiry.name}, regarding your JobsNath.com enquiry (${inspectInquiry.subject}): ${replyDraft || 'Thank you for contacting Vardhman Consultancy.'}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={buildMailtoHref(
                      inspectInquiry.email,
                      `Re: ${inspectInquiry.subject} – JobsNath.com`,
                      replyDraft || 'Thank you for reaching out to Vardhman Consultancy.'
                    )}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </a>
                  {confirmDeleteKey === `inq_${inspectInquiry.id}` ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteInquiry(inspectInquiry.id)}
                      className="px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(`inq_${inspectInquiry.id}`)}
                      className="px-3 py-1.5 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleSaveInquiryAdmin(
                        inspectInquiry.id,
                        'replied',
                        commentDraft,
                        replyDraft
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold bg-[#0B4F8C] text-white rounded-lg hover:bg-[#093e6f] cursor-pointer"
                  >
                    Save &amp; Mark Replied
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleSaveInquiryAdmin(
                        inspectInquiry.id,
                        'resolved',
                        commentDraft,
                        replyDraft
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DIRECT EDIT CANDIDATE PROFILE */}
      {editCandidateTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCandidateEdit}
            className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0B4F8C]">Admin Candidate Editor</p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  Edit Doctor Profile: {editCandidateTarget.fullName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditCandidateTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close candidate editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editCandidateForm.fullName}
                  onChange={(e) => setEditCandidateForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mobile *</label>
                <input
                  type="text"
                  required
                  value={editCandidateForm.phone}
                  onChange={(e) => setEditCandidateForm((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={editCandidateForm.email}
                  onChange={(e) => setEditCandidateForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NMC Reg No *</label>
                <input
                  type="text"
                  required
                  value={editCandidateForm.nmcRegNo}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, nmcRegNo: e.target.value.toUpperCase() }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Specialty *</label>
                <input
                  type="text"
                  required
                  list="admin-specialty-options"
                  value={editCandidateForm.specialty}
                  onChange={(e) => setEditCandidateForm((p) => ({ ...p, specialty: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Qualification *</label>
                <input
                  type="text"
                  required
                  list="admin-qual-options"
                  value={editCandidateForm.qualification}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, qualification: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Current City *</label>
                <input
                  type="text"
                  required
                  value={editCandidateForm.currentCity}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, currentCity: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NMC Audit Status</label>
                <select
                  value={editCandidateForm.nmcVerificationStatus}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({
                      ...p,
                      nmcVerificationStatus: e.target.value as 'pending' | 'verified' | 'rejected',
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="pending">Pending Audit</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Experience (Years)</label>
                <input
                  type="number"
                  min={0}
                  max={65}
                  value={editCandidateForm.experienceYears}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, experienceYears: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Expected CTC (LPA ₹)</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={editCandidateForm.expectedCtcLpa}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, expectedCtcLpa: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Current Hospital</label>
                <input
                  type="text"
                  value={editCandidateForm.currentEmployer}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, currentEmployer: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notice Period</label>
                <input
                  type="text"
                  value={editCandidateForm.noticePeriod}
                  onChange={(e) =>
                    setEditCandidateForm((p) => ({ ...p, noticePeriod: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {modalActionError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-900">
                {modalActionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditCandidateTarget(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Doctor Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: DIRECT EDIT EMPLOYER PROFILE */}
      {editEmployerTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEmployerEdit}
            className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0F766E]">Admin Hospital Editor</p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  Edit Hospital Profile: {editEmployerTarget.hospitalName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditEmployerTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close hospital editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Hospital Name *</label>
                <input
                  type="text"
                  required
                  value={editEmployerForm.hospitalName}
                  onChange={(e) =>
                    setEditEmployerForm((p) => ({ ...p, hospitalName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category *</label>
                <select
                  value={editEmployerForm.hospitalType}
                  onChange={(e) =>
                    setEditEmployerForm((p) => ({
                      ...p,
                      hospitalType: e.target.value as EmployerProfile['hospitalType'],
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Super-Specialty Hospital">Super-Specialty Hospital</option>
                  <option value="Multi-Specialty Hospital">Multi-Specialty Hospital</option>
                  <option value="Medical College & Teaching Hospital">
                    Medical College &amp; Teaching Hospital
                  </option>
                  <option value="Corporate Hospital Chain">Corporate Hospital Chain</option>
                  <option value="Trauma & Critical Care Center">Trauma &amp; Critical Care Center</option>
                  <option value="Specialty Clinic / IVF / Eye">Specialty Clinic / IVF / Eye</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Accreditation *</label>
                <input
                  type="text"
                  required
                  value={editEmployerForm.accreditation}
                  onChange={(e) =>
                    setEditEmployerForm((p) => ({ ...p, accreditation: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">City *</label>
                <input
                  type="text"
                  required
                  value={editEmployerForm.city}
                  onChange={(e) => setEditEmployerForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">State *</label>
                <input
                  type="text"
                  required
                  value={editEmployerForm.state}
                  onChange={(e) => setEditEmployerForm((p) => ({ ...p, state: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Contact Person *</label>
                <input
                  type="text"
                  required
                  value={editEmployerForm.contactPerson}
                  onChange={(e) =>
                    setEditEmployerForm((p) => ({ ...p, contactPerson: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone *</label>
                <input
                  type="text"
                  required
                  value={editEmployerForm.phone}
                  onChange={(e) => setEditEmployerForm((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={editEmployerForm.email}
                  onChange={(e) => setEditEmployerForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bed Count</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={editEmployerForm.bedCount}
                    onChange={(e) =>
                      setEditEmployerForm((p) => ({ ...p, bedCount: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Verification</label>
                  <select
                    value={editEmployerForm.verificationStatus}
                    onChange={(e) =>
                      setEditEmployerForm((p) => ({
                        ...p,
                        verificationStatus: e.target.value as 'pending' | 'verified' | 'rejected',
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>
            </div>

            {modalActionError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-900">
                {modalActionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditEmployerTarget(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Hospital Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Admin Password & Security Modal */}
      {securityModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B4F8C]">
                  JobsNath.com Private Security
                </p>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Admin Password &amp; Session Lock
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close security modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <p>
                <strong className="text-slate-900">Active Admin:</strong>{' '}
                <span className="font-mono">{user.email}</span>
              </p>
              <p>
                <strong className="text-slate-900">Privacy Auto-Lock:</strong> Automatically signs
                out after 30 minutes of inactivity.
              </p>
            </div>

            {secInfo && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{secInfo}</span>
              </div>
            )}
            {secError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{secError}</span>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSecError(null);
                setSecInfo(null);
                if (secNewPw.length < 8) {
                  setSecError('New admin password must be at least 8 characters long.');
                  return;
                }
                if (secNewPw !== secConfirmPw) {
                  setSecError('New password and confirmation do not match.');
                  return;
                }
                const hasPasswordProvider = user.providerData.some(
                  (p) => p.providerId === 'password'
                );
                if (hasPasswordProvider && !secCurrentPw) {
                  setSecError('Please enter your current password to confirm this update.');
                  return;
                }
                setSecBusy(true);
                try {
                  if (hasPasswordProvider && user.email) {
                    const cred = EmailAuthProvider.credential(user.email, secCurrentPw);
                    await reauthenticateWithCredential(user, cred);
                    await updatePassword(user, secNewPw);
                  } else if (user.email) {
                    await reauthenticateWithPopup(user, googleProvider);
                    const cred = EmailAuthProvider.credential(user.email, secNewPw);
                    await linkWithCredential(user, cred);
                  }
                  setSecCurrentPw('');
                  setSecNewPw('');
                  setSecConfirmPw('');
                  setSecInfo(
                    'Admin password updated securely. You can now sign in with Email & Password or Google at www.jobsnath.com/#Admin-Dashboard.'
                  );
                } catch (err) {
                  const code = (err as { code?: string })?.code || '';
                  if (code === 'auth/operation-not-allowed') {
                    setSecError(
                      'Enable Email/Password in Firebase Console → Authentication → Sign-in method first, or use "Send Password Reset Email" below.'
                    );
                  } else {
                    setSecError(
                      err instanceof Error ? err.message : 'Unable to update admin password.'
                    );
                  }
                } finally {
                  setSecBusy(false);
                }
              }}
              className="space-y-3"
            >
              <h3 className="text-xs font-bold text-slate-900">
                {user.providerData.some((p) => p.providerId === 'password')
                  ? 'Change Admin Password'
                  : 'Set Direct Email/Password Login'}
              </h3>

              {user.providerData.some((p) => p.providerId === 'password') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={secCurrentPw}
                    onChange={(e) => setSecCurrentPw(e.target.value)}
                    placeholder="Enter current password"
                    autoComplete="current-password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Password (min 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={secNewPw}
                  onChange={(e) => setSecNewPw(e.target.value)}
                  placeholder="Enter strong new password"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={secConfirmPw}
                  onChange={(e) => setSecConfirmPw(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={secBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                {secBusy ? 'Updating Password...' : 'Save New Admin Password'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={secBusy || !user.email}
                onClick={async () => {
                  if (!user.email) return;
                  setSecError(null);
                  setSecInfo(null);
                  setSecBusy(true);
                  try {
                    await sendPasswordResetEmail(auth, user.email, {
                      url: 'https://www.jobsnath.com/#Admin-Dashboard',
                      handleCodeInApp: false,
                    });
                    setSecInfo(
                      `Password reset email sent to ${user.email}. Follow the link in your inbox to set a new password.`
                    );
                  } catch (err) {
                    setSecError(
                      err instanceof Error ? err.message : 'Unable to send reset email.'
                    );
                  } finally {
                    setSecBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-[#0F766E]" />
                Send Reset Link to Email
              </button>

              <button
                type="button"
                onClick={async () => {
                  setSecurityModalOpen(false);
                  await onSignOut();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
