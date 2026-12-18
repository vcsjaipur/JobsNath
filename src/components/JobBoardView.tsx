import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileWarning,
  MapPin,
  MessageSquare,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  COMPANY_INFO,
  JOB_CATEGORIES,
  MEDICAL_SPECIALTIES,
  TOP_CITIES,
} from '../data/catalog';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../firebase';
import {
  syncApplicationToEcosystem,
  syncCandidateResumeToEcosystem,
} from '../lib/ecosystemSync';
import { submitDoctorApplicationToOpsPortal } from '../lib/opsPortalBridge';
import { JOBSNATH_PORTAL_TAGS, postToResumeGodamWebhook } from '../lib/resumeGodamApi';
import { computeDoctorJobMatch } from '../lib/matchingEngine';
import { updateReferralStatusOnApply } from '../lib/referral';
import {
  buildJobShareUrl,
  buildWhatsAppShareUrl,
  estimateEffectiveMaxLpa,
  getSavedJobIds,
  subscribeSavedJobIds,
  toggleSavedJobId,
} from '../lib/savedJobs';
import {
  formatCardJdPreview,
  formatExperienceRange,
  formatSalaryRange,
  normalizeNmcReg,
  sanitizeStr,
  validateEmail,
  validatePhone,
} from '../lib/validation';
import type { CandidateProfile, JobAlert, MedicalJob, PageRoute } from '../types';
import { JobCompareModal } from './JobCompareModal';

interface JobBoardViewProps {
  jobs: MedicalJob[];
  loading: boolean;
  user: User | null;
  candidateProfile: CandidateProfile | null;
  appliedJobIds: Set<string>;
  initialQuery?: string;
  initialSpecialty?: string;
  initialCity?: string;
  initialUrgentOnly?: boolean;
  initialJobId?: string;
  onSignIn: () => Promise<void>;
  onOpenAuthModal: (role: 'jobseeker' | 'employer') => void;
  onNavigate: (page: PageRoute) => void;
  onApplicationSubmitted: () => Promise<void>;
  onSelectLocation?: (city: string) => void;
  onActiveJobChange?: (job: MedicalJob | null) => void;
}

const RAJASTHAN_CITIES = new Set([
  'jaipur',
  'ajmer',
  'kota',
  'udaipur',
  'jodhpur',
  'bhilwara',
  'alwar',
  'bikaner',
  'sikar',
]);

const LOCAL_ALERTS_KEY = 'jobsnath_saved_job_alerts_v1';

export const JobBoardView: React.FC<JobBoardViewProps> = ({
  jobs,
  loading,
  user,
  candidateProfile,
  appliedJobIds,
  initialQuery = '',
  initialSpecialty = 'All',
  initialCity = 'All',
  initialUrgentOnly = false,
  initialJobId,
  onSignIn,
  onOpenAuthModal,
  onNavigate,
  onApplicationSubmitted,
  onSelectLocation,
  onActiveJobChange,
}) => {
  const [searchText, setSearchText] = useState(initialQuery);
  const [countryFilter, setCountryFilter] = useState('India');
  const [stateFilter, setStateFilter] = useState('All');
  const [cityFilter, setCityFilter] = useState(initialCity);
  const [specialtyFilter, setSpecialtyFilter] = useState(initialSpecialty);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [companyFilter, setCompanyFilter] = useState<string>('All');
  const [urgentOnly, setUrgentOnly] = useState<boolean>(initialUrgentOnly);
  const [savedOnly, setSavedOnly] = useState<boolean>(false);
  const [minSalaryFilter, setMinSalaryFilter] = useState<number>(0);
  const [freshnessFilter, setFreshnessFilter] = useState<'all' | 'active' | 'last7' | 'last30'>('all');
  const [sortBy, setSortBy] = useState<'match' | 'salary'>(
    candidateProfile ? 'match' : 'salary'
  );

  // Saved Jobs & Side-by-Side Comparison state
  const [savedJobIds, setSavedJobIds] = useState<string[]>(() => getSavedJobIds());
  const [compareJobIds, setCompareJobIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);

  // Job Alert Widget state
  const [alertEmail, setAlertEmail] = useState(user?.email || '');
  const [alertFreq, setAlertFreq] = useState<'Daily' | 'Weekly' | 'Instant'>('Weekly');
  const [savedAlerts, setSavedAlerts] = useState<JobAlert[]>([]);
  const [showManageAlerts, setShowManageAlerts] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);

  // Apply modal & inline JD expand state
  const [selectedJob, setSelectedJob] = useState<MedicalJob | null>(null);
  const [expandedJobIds, setExpandedJobIds] = useState<Set<string>>(() => new Set());
  const [handledInitialJobId, setHandledInitialJobId] = useState<string | null>(null);
  const [coverNote, setCoverNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [applySuccess, setApplySuccess] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  // Instant Direct Apply (No-Login Mode) fields
  const [directName, setDirectName] = useState('');
  const [directPhone, setDirectPhone] = useState('');
  const [directEmail, setDirectEmail] = useState('');
  const [directNmc, setDirectNmc] = useState('');
  const [directResumeFile, setDirectResumeFile] = useState('');
  const [directResumeFileObj, setDirectResumeFileObj] = useState<File | null>(null);
  const [directResumeNotes, setDirectResumeNotes] = useState('');
  const [whatsappLink, setWhatsappLink] = useState<string | null>(null);

  useEffect(() => subscribeSavedJobIds(setSavedJobIds), []);

  useEffect(() => {
    if (!onActiveJobChange) return;
    onActiveJobChange(selectedJob);
    return () => {
      onActiveJobChange(null);
    };
  }, [selectedJob, onActiveJobChange]);

  useEffect(() => {
    if (!initialJobId || handledInitialJobId === initialJobId) return;
    const target = jobs.find((j) => j.id === initialJobId);
    if (target) {
      setSelectedJob(target);
      setHandledInitialJobId(initialJobId);
    }
  }, [initialJobId, jobs, handledInitialJobId]);

  const toggleExpandJd = (jobId: string) => {
    setExpandedJobIds((prev) => {
      const next = new Set(prev);
      if (next.has(jobId)) {
        next.delete(jobId);
      } else {
        next.add(jobId);
      }
      return next;
    });
  };

  const toggleCompareJob = (jobId: string) => {
    setCompareJobIds((prev) => {
      if (prev.includes(jobId)) return prev.filter((id) => id !== jobId);
      if (prev.length >= 3) return [...prev.slice(1), jobId];
      return [...prev, jobId];
    });
  };

  const handleCopyShareLink = async (jobId: string) => {
    try {
      await navigator.clipboard.writeText(buildJobShareUrl(jobId));
      setCopiedJobId(jobId);
      setTimeout(() => setCopiedJobId((prev) => (prev === jobId ? null : prev)), 2200);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  useEffect(() => {
    const loadAlerts = async () => {
      if (user) {
        try {
          const snap = await getDocs(
            query(
              collection(db, 'jobAlerts'),
              where('createdByUid', '==', user.uid),
              limit(20)
            )
          );
          setSavedAlerts(
            snap.docs.map((d) => ({
              ...(d.data() as Omit<JobAlert, 'id'>),
              id: d.id,
            }))
          );
        } catch (err) {
          if (isQuotaExceededError(err)) {
            try {
              const raw = localStorage.getItem(LOCAL_ALERTS_KEY);
              if (raw) setSavedAlerts(JSON.parse(raw) as JobAlert[]);
            } catch {
              setSavedAlerts([]);
            }
          } else {
            handleFirestoreError(err, OperationType.LIST, 'jobAlerts');
          }
        }
      } else {
        try {
          const raw = localStorage.getItem(LOCAL_ALERTS_KEY);
          if (raw) setSavedAlerts(JSON.parse(raw) as JobAlert[]);
        } catch {
          setSavedAlerts([]);
        }
      }
    };
    void loadAlerts();
  }, [user]);

  const distinctStates = useMemo(
    () => Array.from(new Set(jobs.map((j) => j.state).filter(Boolean))).sort(),
    [jobs]
  );

  const distinctCompanies = useMemo(
    () =>
      Array.from(
        new Set(jobs.map((j) => j.companyName || j.hospitalName).filter(Boolean))
      ).sort(),
    [jobs]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cat of JOB_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const job of jobs) {
      const cat = job.jobCategory || 'Doctor';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [jobs]);

  const matchesLocation = (job: MedicalJob, loc: string): boolean => {
    const clean = loc.trim().toLowerCase();
    if (!clean || clean === 'all' || clean === 'all india' || clean === 'pan india') {
      return true;
    }
    const locStr = (job.location || '').toLowerCase();
    if (clean === 'all rajasthan' || clean === 'rajasthan') {
      return (
        job.state.toLowerCase().includes('rajasthan') ||
        locStr.includes('rajasthan') ||
        RAJASTHAN_CITIES.has(job.city.toLowerCase()) ||
        RAJASTHAN_CITIES.has(locStr)
      );
    }
    return (
      job.city.toLowerCase().includes(clean) ||
      job.state.toLowerCase().includes(clean) ||
      locStr.includes(clean) ||
      (job.district ? job.district.toLowerCase().includes(clean) : false)
    );
  };

  const enrichedJobs = useMemo(() => {
    return jobs
      .map((job) => ({
        job,
        match: computeDoctorJobMatch(candidateProfile, job),
      }))
      .filter(({ job }) => {
        const q = searchText.trim().toLowerCase();
        const titleStr = (job.position || job.title || job.jobTitle || '').toLowerCase();
        const hospStr = (job.companyName || job.hospitalName || '').toLowerCase();
        const specStr = (job.specialty || job.department || '').toLowerCase();
        const qualStr = (job.structuredJd?.candidateProfile || job.qualification || '').toLowerCase();
        const locStr = (job.location || `${job.city} ${job.state}`).toLowerCase();
        const jdStr = (job.jdSummary || job.description || '').toLowerCase();
        const skillsStr = (job.structuredJd?.keySkills || job.keySkills || []).join(' ').toLowerCase();
        const matchesQ =
          !q ||
          titleStr.includes(q) ||
          hospStr.includes(q) ||
          specStr.includes(q) ||
          qualStr.includes(q) ||
          locStr.includes(q) ||
          jdStr.includes(q) ||
          skillsStr.includes(q) ||
          (job.mandateCode ? job.mandateCode.toLowerCase().includes(q) : false);
        const matchesCountry =
          countryFilter === 'All' ||
          (job.country || 'India').toLowerCase() === countryFilter.toLowerCase();
        const matchesState =
          stateFilter === 'All' || job.state.toLowerCase() === stateFilter.toLowerCase();
        const matchesSpec =
          specialtyFilter === 'All' ||
          (job.specialty || job.department || '') === specialtyFilter;
        const matchesCategory =
          categoryFilter === 'All' || (job.jobCategory || 'Doctor') === categoryFilter;
        const matchesCity = matchesLocation(job, cityFilter);
        const matchesType =
          typeFilter === 'All' ||
          String(job.employmentType || '').toLowerCase().includes(typeFilter.toLowerCase());
        const matchesCompany =
          companyFilter === 'All' ||
          (job.companyName || job.hospitalName) === companyFilter;
        const matchesUrgent = !urgentOnly || Boolean(job.isUrgent);
        const matchesSaved = !savedOnly || savedJobIds.includes(job.id);
        const matchesSalary =
          minSalaryFilter <= 0 || estimateEffectiveMaxLpa(job) >= minSalaryFilter;
        const matchesFreshness = (() => {
          if (freshnessFilter === 'all') return true;
          if (freshnessFilter === 'active') return job.isOldJob !== true;
          if (freshnessFilter === 'last7') {
            return typeof job.daysOld === 'number' ? job.daysOld <= 7 : job.isOldJob !== true;
          }
          if (freshnessFilter === 'last30') {
            return typeof job.daysOld === 'number' ? job.daysOld <= 30 : job.isOldJob !== true;
          }
          return true;
        })();

        return (
          matchesQ &&
          matchesCountry &&
          matchesState &&
          matchesSpec &&
          matchesCategory &&
          matchesCity &&
          matchesType &&
          matchesCompany &&
          matchesUrgent &&
          matchesSaved &&
          matchesSalary &&
          matchesFreshness
        );
      })
      .sort((a, b) => {
        const aLive = a.job.isOpsPortalJob ? 2 : !a.job.isCatalogMandate ? 1 : 0;
        const bLive = b.job.isOpsPortalJob ? 2 : !b.job.isCatalogMandate ? 1 : 0;
        if (aLive !== bLive) return bLive - aLive;
        if (sortBy === 'match' && a.match && b.match) {
          return b.match.score - a.match.score;
        }
        return estimateEffectiveMaxLpa(b.job) - estimateEffectiveMaxLpa(a.job);
      });
  }, [
    jobs,
    candidateProfile,
    searchText,
    countryFilter,
    stateFilter,
    specialtyFilter,
    categoryFilter,
    cityFilter,
    typeFilter,
    companyFilter,
    urgentOnly,
    savedOnly,
    savedJobIds,
    minSalaryFilter,
    freshnessFilter,
    sortBy,
  ]);

  const compareJobs = useMemo(
    () =>
      compareJobIds
        .map((id) => jobs.find((j) => j.id === id))
        .filter((j): j is MedicalJob => Boolean(j)),
    [compareJobIds, jobs]
  );

  const marketPeakLpa = useMemo(() => {
    if (enrichedJobs.length === 0) return 0;
    return Math.max(...enrichedJobs.map(({ job }) => estimateEffectiveMaxLpa(job)));
  }, [enrichedJobs]);

  const activeLocationInfo = useMemo(() => {
    return TOP_CITIES.find(
      (c) => c.name.toLowerCase() === cityFilter.toLowerCase()
    );
  }, [cityFilter]);

  const handleCitySelect = (cityName: string) => {
    setCityFilter(cityName);
    if (onSelectLocation) {
      onSelectLocation(cityName);
    }
  };

  const resetAllFilters = () => {
    setSearchText('');
    setCountryFilter('India');
    setStateFilter('All');
    handleCitySelect('All');
    setSpecialtyFilter('All');
    setCategoryFilter('All');
    setTypeFilter('All');
    setCompanyFilter('All');
    setUrgentOnly(false);
    setSavedOnly(false);
    setMinSalaryFilter(0);
    setFreshnessFilter('all');
  };

  const handleCreateJobAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertError(null);
    setAlertFeedback(null);

    if (!validateEmail(alertEmail)) {
      setAlertError('Please enter a valid email address to receive Doctor Job Alerts.');
      return;
    }

    const alertPayload = {
      email: sanitizeStr(alertEmail, 160),
      frequency: alertFreq,
      category: sanitizeStr(categoryFilter, 80),
      city: sanitizeStr(cityFilter, 80),
      state: sanitizeStr(stateFilter, 80),
      jobType: sanitizeStr(typeFilter, 80),
    };

    if (user) {
      const path = 'jobAlerts';
      try {
        const ref = await addDoc(collection(db, 'jobAlerts'), {
          ...alertPayload,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        setSavedAlerts((prev) => [
          { id: ref.id, ...alertPayload, createdByUid: user.uid },
          ...prev,
        ]);
        setAlertFeedback(
          `Alert created (${alertFreq}) for ${alertPayload.category} jobs in ${alertPayload.city === 'All' ? 'All India' : alertPayload.city}.`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    } else {
      const localAlert: JobAlert = {
        id: `local-${Date.now()}`,
        ...alertPayload,
        createdAtLabel: new Date().toLocaleDateString(),
      };
      const next = [localAlert, ...savedAlerts];
      setSavedAlerts(next);
      localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(next));
      setAlertFeedback(
        `Job Alert saved (${alertFreq}) for ${alertPayload.email}. Sign in anytime to sync alerts across devices.`
      );
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    if (user && !alertId.startsWith('local-')) {
      try {
        await deleteDoc(doc(db, 'jobAlerts', alertId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `jobAlerts/${alertId}`);
      }
    }
    const next = savedAlerts.filter((a) => a.id !== alertId);
    setSavedAlerts(next);
    if (!user) {
      localStorage.setItem(LOCAL_ALERTS_KEY, JSON.stringify(next));
    }
  };

  const handleDirectFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setApplyError(null);
    if (!/\.(pdf|doc|docx|jpg|jpeg|png|txt)$/i.test(file.name)) {
      setApplyError('Please upload a valid .PDF, .DOC, .DOCX, .JPG, .PNG, or .TXT resume file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setApplyError('Resume file size must be under 8 MB.');
      return;
    }
    setDirectResumeFileObj(file);
    setDirectResumeFile(sanitizeStr(file.name, 160));
    if (!directResumeNotes) {
      setDirectResumeNotes(
        `Attached CV: ${file.name}. Applying for ${selectedJob?.title || 'Doctor Role'}.`
      );
    }
  };

  const handleInstantDirectApply = async (channel: 'instant' | 'whatsapp') => {
    if (!selectedJob) return;
    setApplyError(null);
    setApplySuccess(null);

    if (directName.trim().length < 2) {
      setApplyError('Please enter your full name (e.g., Dr. Amitabh Sharma).');
      return;
    }
    if (!validatePhone(directPhone)) {
      setApplyError('Please enter a valid 10–15 digit mobile number.');
      return;
    }
    if (directEmail.trim() && !validateEmail(directEmail)) {
      setApplyError('Please enter a valid email address.');
      return;
    }
    if (!directResumeFile && directResumeNotes.trim().length < 20) {
      setApplyError(
        'Resume is mandatory: please attach a CV file (.PDF/.DOCX) or enter your clinical resume summary (min 20 characters).'
      );
      return;
    }

    setSubmitting(true);
    let refId = `JN-${Date.now().toString().slice(-6)}`;
    try {
      const [opsAppId] = await Promise.all([
        submitDoctorApplicationToOpsPortal({
          jobId: selectedJob.id,
          mandateCode: selectedJob.mandateCode || '',
          appliedPosition: selectedJob.title,
          specialty: selectedJob.specialty,
          medicalRegNo: normalizeNmcReg(directNmc),
          candidateName: sanitizeStr(directName, 120),
          mobile: sanitizeStr(directPhone, 20),
          whatsapp: sanitizeStr(directPhone, 20),
          email: sanitizeStr(directEmail, 150),
          location: selectedJob.city,
          qualification: selectedJob.qualification,
          currentCompany: selectedJob.hospitalName,
          salaryOrBudget: formatSalaryRange(selectedJob.minSalaryLpa, selectedJob.maxSalaryLpa),
          resumeFile: directResumeFileObj,
          resumeText: sanitizeStr(directResumeNotes, 15000),
          leadType: 'candidate_application',
          message: `Direct Doctor Application via JobsNath.com for ${selectedJob.title} at ${selectedJob.hospitalName} (${selectedJob.city})`,
        }),
        postToResumeGodamWebhook('doctor_application', {
          jobId: selectedJob.id,
          jobTitle: selectedJob.title,
          hospitalName: selectedJob.hospitalName,
          candidateName: sanitizeStr(directName, 120),
          phone: sanitizeStr(directPhone, 20),
          email: sanitizeStr(directEmail, 150),
          nmcRegNo: normalizeNmcReg(directNmc),
          specialty: selectedJob.specialty,
          qualification: selectedJob.qualification,
          currentCity: selectedJob.city,
          resumeFileName: directResumeFile || 'Direct_Summary.txt',
          resumeSummaryText: sanitizeStr(directResumeNotes, 15000),
          resumeFile: directResumeFileObj,
        }).catch(() => false),
      ]);
      if (opsAppId) refId = opsAppId;
    } catch {
      // Allow WhatsApp / direct confirmation flow to remain available offline
    } finally {
      setSubmitting(false);
    }

    if (channel === 'whatsapp') {
      const msg = encodeURIComponent(
        `JobsNath Direct Doctor Application (${refId})\nRole: ${selectedJob.title}\nHospital: ${selectedJob.hospitalName} (${selectedJob.city})\nDoctor: ${directName}\nMobile: ${directPhone}\nNMC Reg: ${normalizeNmcReg(directNmc) || 'Provided on call'}\nResume: ${directResumeFile || 'Included in summary'}\nSummary: ${directResumeNotes}`
      );
      setWhatsappLink(`https://wa.me/91${COMPANY_INFO.mobileRaw}?text=${msg}`);
    } else {
      setWhatsappLink(null);
    }

    setApplySuccess(
      `Direct Application (${refId}) submitted to Vardhman Consultancy & Resume Godam for ${selectedJob.title} (${selectedJob.city}). Our Jaipur medical recruitment desk (+91 ${COMPANY_INFO.mobileRaw}) connects directly with ${selectedJob.hospitalName}.`
    );
  };

  const handleApplyToJob = async () => {
    if (!selectedJob) return;
    setApplyError(null);
    setApplySuccess(null);

    if (!user) {
      await onSignIn();
      return;
    }

    if (!candidateProfile || !candidateProfile.hasResume) {
      setApplyError(
        'Mandatory Resume Missing: You cannot submit a Cloud Portal application without a valid Clinical Resume on your profile.'
      );
      return;
    }

    if (selectedJob.isCatalogMandate) {
      onNavigate('submit-requirements');
      return;
    }

    const match = computeDoctorJobMatch(candidateProfile, selectedJob);
    setSubmitting(true);
    const path = 'applications';
    const appPayload = {
      jobId: selectedJob.id,
      jobTitle: sanitizeStr(selectedJob.title, 160),
      hospitalName: sanitizeStr(selectedJob.hospitalName, 160),
      employerId: selectedJob.employerId,
      candidateId: user.uid,
      candidateName: sanitizeStr(candidateProfile.fullName, 120),
      candidateEmail: sanitizeStr(candidateProfile.email, 160),
      candidatePhone: sanitizeStr(candidateProfile.phone, 20),
      specialty: sanitizeStr(candidateProfile.specialty, 80),
      qualification: sanitizeStr(candidateProfile.qualification, 80),
      nmcRegNo: candidateProfile.nmcRegNo,
      nmcVerificationStatus: candidateProfile.nmcVerificationStatus,
      experienceYears: candidateProfile.experienceYears,
      currentCity: sanitizeStr(candidateProfile.currentCity, 80),
      resumeType: candidateProfile.resumeType,
      resumeFileName: sanitizeStr(candidateProfile.resumeFileName, 160),
      resumeSummaryText: sanitizeStr(candidateProfile.resumeSummaryText, 15000),
      matchScore: match?.score ?? 70,
      coverNote: sanitizeStr(coverNote, 2000),
      status: 'submitted' as const,
      ...JOBSNATH_PORTAL_TAGS,
    };

    try {
      let appId = `eco_app_${Date.now()}`;
      if (!selectedJob.isEcosystemJob && !selectedJob.isOpsPortalJob) {
        const appRef = await addDoc(collection(db, 'applications'), {
          ...appPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        appId = appRef.id;
      }

      await Promise.all([
        syncApplicationToEcosystem({
          uid: user.uid,
          applicationId: appId,
          application: appPayload,
        }),
        syncCandidateResumeToEcosystem({
          uid: user.uid,
          profile: candidateProfile,
        }),
        submitDoctorApplicationToOpsPortal({
          jobId: selectedJob.id,
          mandateCode: selectedJob.mandateCode || '',
          appliedPosition: selectedJob.title,
          specialty: candidateProfile.specialty,
          medicalRegNo: candidateProfile.nmcRegNo,
          candidateName: candidateProfile.fullName,
          mobile: candidateProfile.phone,
          whatsapp: candidateProfile.phone,
          email: candidateProfile.email,
          dob: candidateProfile.dateOfBirth,
          location: candidateProfile.currentCity,
          address: [candidateProfile.fullAddress, candidateProfile.pinCode].filter(Boolean).join(' - '),
          photoUrl: candidateProfile.photoDataUrl,
          qualification: candidateProfile.academicDegrees
            ? `${candidateProfile.qualification} (${candidateProfile.academicDegrees})`
            : candidateProfile.qualification,
          experienceYears: String(candidateProfile.experienceYears ?? ''),
          currentCompany: candidateProfile.currentEmployer,
          currentDesignation: candidateProfile.profileHeadline || candidateProfile.specialty,
          currentCtc: candidateProfile.currentCtcLpa ? `${candidateProfile.currentCtcLpa} LPA` : '',
          expectedCtc: candidateProfile.expectedCtcLpa ? `${candidateProfile.expectedCtcLpa} LPA` : '',
          noticePeriod: candidateProfile.noticePeriod,
          skills: candidateProfile.skillsSummary,
          careerSummary: [
            candidateProfile.educationSummary,
            candidateProfile.experienceSummary,
            candidateProfile.publicationsSummary,
          ]
            .filter(Boolean)
            .join('\n\n'),
          resumeText: candidateProfile.resumeSummaryText,
          leadType: 'candidate_application',
          message: sanitizeStr(coverNote, 2000) || `Applied to ${selectedJob.hospitalName} via JobsNath.com`,
        }).catch(() => ''),
        postToResumeGodamWebhook('doctor_application', {
          applicationId: appId,
          ...appPayload,
        }).catch(() => false),
        updateReferralStatusOnApply(user.uid, sanitizeStr(selectedJob.title, 160)),
      ]);

      setCoverNote('');
      setApplySuccess(
        `Application submitted to ${selectedJob.hospitalName} with attached CV (${candidateProfile.resumeFileName}) & synced to Resume Godam / CRM.`
      );
      await onApplicationSubmitted();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-12">
      {/* Vibrant Gradient Page Banner */}
      <section className="bg-gradient-to-r from-[#071D3C] via-[#0B4F8C] to-[#0F766E] text-white">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-8 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-amber-300 mb-1">
              {activeLocationInfo
                ? `${activeLocationInfo.name} (${activeLocationInfo.state}) · ${activeLocationInfo.tag}`
                : 'Pan-India Medical Openings · www.JobsNath.com'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              {cityFilter && cityFilter !== 'All' && cityFilter !== 'All India'
                ? `Find the Latest Doctor Job Vacancies in ${cityFilter}`
                : 'Find the Latest Doctor Job Vacancies'}
            </h1>
            <p className="mt-2 text-sm text-sky-100 max-w-2xl">
              No login required to browse or apply directly. Refine by country, city, state, job
              category, hospital, or urgent requirements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={() => onOpenAuthModal('jobseeker')}
                className="px-4 py-2 bg-white/15 border border-white/30 text-white text-xs font-semibold rounded-lg hover:bg-white hover:text-[#0B4F8C] transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign In (Job Seeker / Employer)
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('resume-builder')}
              className="px-4 py-2 bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg hover:bg-emerald-300 whitespace-nowrap cursor-pointer"
            >
              Create Your Resume
            </button>
            <button
              type="button"
              onClick={() => onNavigate('employer-register')}
              className="px-4 py-2 bg-amber-400 text-slate-950 text-xs font-bold rounded-lg hover:bg-amber-300 whitespace-nowrap cursor-pointer"
            >
              Post Jobs
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-8">
        {/* Top Search Bar */}
        <div className="bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-2xl p-4 mb-6 space-y-4 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search className="w-4 h-4 text-[#0B4F8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search job title or location"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#0B4F8C]"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={specialtyFilter}
                onChange={(e) => setSpecialtyFilter(e.target.value)}
                aria-label="Filter by specialty"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
              >
                <option value="All">All Specialties</option>
                {MEDICAL_SPECIALTIES.map((spec) => (
                  <option key={spec} value={spec}>
                    {spec}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'match' | 'salary')}
                aria-label="Sort jobs"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
              >
                <option value="salary">Sort: Highest Package</option>
                <option value="match">Sort: Best Match Score</option>
              </select>
            </div>
          </div>

          {/* Top Cities & Quick Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#0F766E] mr-1 inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                Top Cities:
              </span>
              {TOP_CITIES.map((c) => {
                const isActive =
                  cityFilter.toLowerCase() === c.name.toLowerCase() ||
                  (cityFilter === 'All' && c.name === 'All India');
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => handleCitySelect(c.name === 'All India' ? 'All' : c.name)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white shadow-xs'
                        : 'bg-sky-50/70 text-slate-700 hover:bg-sky-100 hover:text-[#0B4F8C]'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSavedOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                savedOnly
                  ? 'bg-[#0B4F8C] text-white border-[#0B4F8C]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0B4F8C] hover:text-[#0B4F8C]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${savedOnly ? 'fill-white' : 'text-[#0B4F8C]'}`} />
              <span>Saved Jobs ({savedJobIds.length})</span>
            </button>
          </div>
        </div>

      {/* Main 2-Column Layout: Refine Your Search Sidebar + Job Listings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Sidebar: Refine Your Search & Create Job Alert */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-xl p-5 space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Refine Your Search
              </h2>
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
              >
                Reset All
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Country
                </label>
                <select
                  value={countryFilter}
                  onChange={(e) => setCountryFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="India">India</option>
                  <option value="All">All Countries</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  State / Province
                </label>
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All States / Provinces</option>
                  {distinctStates.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  City
                </label>
                <select
                  value={cityFilter}
                  onChange={(e) => handleCitySelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Cities</option>
                  {TOP_CITIES.filter((c) => c.name !== 'All India').map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Job Category
                </label>
                <div className="max-h-60 overflow-y-auto pr-1 space-y-1 border border-slate-200 rounded-lg p-2 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('All')}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs text-left cursor-pointer ${
                      categoryFilter === 'All'
                        ? 'bg-[#0B4F8C] text-white font-semibold'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    <span>All Categories</span>
                    <span className="font-mono tabular-nums">{jobs.length}</span>
                  </button>
                  {JOB_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs text-left cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-[#0B4F8C] text-white font-semibold'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      <span className="truncate pr-2">{cat}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {categoryCounts[cat] || 0}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Job Type
                </label>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Job Types</option>
                  <option value="Full-Time Consultant">Full-Time Consultant</option>
                  <option value="Medical Faculty">Medical Faculty</option>
                  <option value="Senior Resident">Senior Resident / RMO</option>
                  <option value="Fellowship / Registrar">Fellowship / Registrar</option>
                  <option value="Visiting / Locum">Visiting / Locum</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Company / Hospital
                </label>
                <select
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Hospitals & Institutions</option>
                  {distinctCompanies.map((comp) => (
                    <option key={comp} value={comp}>
                      {comp}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Minimum Compensation (CTC)
                </label>
                <select
                  value={minSalaryFilter}
                  onChange={(e) => setMinSalaryFilter(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value={0}>Any Compensation</option>
                  <option value={12}>₹12L+ / yr</option>
                  <option value={24}>₹24L+ / yr</option>
                  <option value={36}>₹36L+ / yr</option>
                  <option value={60}>₹60L+ / yr</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Job Freshness
                </label>
                <select
                  value={freshnessFilter}
                  onChange={(e) =>
                    setFreshnessFilter(e.target.value as 'all' | 'active' | 'last7' | 'last30')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">All Dates</option>
                  <option value="active">Active Mandates Only</option>
                  <option value="last7">Posted in Last 7 Days</option>
                  <option value="last30">Posted in Last 30 Days</option>
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-amber-800 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={urgentOnly}
                  onChange={(e) => setUrgentOnly(e.target.checked)}
                  className="rounded border-slate-300 text-amber-700"
                />
                <span>Urgent Vacancies Only (Immediate Joining)</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#0B4F8C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={savedOnly}
                  onChange={(e) => setSavedOnly(e.target.checked)}
                  className="rounded border-slate-300 text-[#0B4F8C]"
                />
                <span>Saved / Bookmarked Jobs Only ({savedJobIds.length})</span>
              </label>
            </div>
          </div>

          {/* Create Job Alert Card */}
          <div className="bg-gradient-to-br from-sky-50 via-white to-emerald-50 border border-sky-200 border-t-4 border-t-[#0F766E] rounded-xl p-5 space-y-4 shadow-xs">
            <div className="flex items-start gap-2.5">
              <Bell className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Create Job Alert
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  NOTE: Use the refine search filters above to get better Doctors job alerts
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateJobAlert} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address * (Required)
                </label>
                <input
                  type="email"
                  required
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  placeholder="Your email address"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  You&apos;ll get emails * (Required)
                </label>
                <select
                  value={alertFreq}
                  onChange={(e) =>
                    setAlertFreq(e.target.value as 'Daily' | 'Weekly' | 'Instant')
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Weekly">Weekly</option>
                  <option value="Daily">Daily</option>
                  <option value="Instant">Instant (Urgent Vacancies)</option>
                </select>
              </div>

              {alertError && (
                <p className="text-xs text-red-700 font-medium">{alertError}</p>
              )}
              {alertFeedback && (
                <p className="text-xs text-emerald-800 font-medium bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                  {alertFeedback}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
              >
                Create Job Alert
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => setShowManageAlerts((prev) => !prev)}
                className="font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
              >
                Manage alerts ({savedAlerts.length})
              </button>
              <span className="text-slate-500">
                {categoryFilter !== 'All' ? categoryFilter : 'All Categories'}
              </span>
            </div>

            {showManageAlerts && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                {savedAlerts.length === 0 ? (
                  <p className="text-xs text-slate-500">No active job alerts saved yet.</p>
                ) : (
                  savedAlerts.map((al) => (
                    <div
                      key={al.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{al.email}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {al.frequency} · {al.category} · {al.city === 'All' ? 'All India' : al.city}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteAlert(al.id)}
                        className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer"
                        aria-label="Delete alert"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Right Column: Job Results */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900 tabular-nums">
                {enrichedJobs.length} Doctor &amp; Healthcare Vacancies
              </span>
              {marketPeakLpa > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    Packages up to ₹{marketPeakLpa}L / yr
                  </span>
                </>
              )}
              {compareJobs.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setCompareOpen(true)}
                    className="font-bold text-[#0B4F8C] hover:underline cursor-pointer"
                  >
                    Compare Selected ({compareJobs.length}/3) →
                  </button>
                </>
              )}
            </div>
            {candidateProfile ? (
              <span>
                Match Scores active for{' '}
                <strong className="text-slate-900">{candidateProfile.fullName}</strong>
              </span>
            ) : (
              <span className="text-slate-500">Select up to 3 jobs to compare side-by-side</span>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : enrichedJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h3 className="font-display text-lg font-bold text-slate-900">
                No Openings Match Current Filters
              </h3>
              <p className="mt-1 text-sm text-slate-600 max-w-lg mx-auto">
                Create a Job Alert on the left or reset your filters to view all active openings
                across Rajasthan and India.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-5 px-5 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {enrichedJobs.map(({ job, match }, idx) => {
                const alreadyApplied = appliedJobIds.has(job.id);
                const topAccent = job.isUrgent
                  ? 'border-t-amber-500'
                  : idx % 2 === 0
                  ? 'border-t-[#0B4F8C]'
                  : 'border-t-[#0F766E]';
                const jobTitle = job.position || job.title || job.jobTitle || '';
                const hospitalName = job.companyName || job.hospitalName;
                const specialty = job.specialty || job.department;
                const qualification = job.structuredJd?.candidateProfile || job.qualification;
                const locationText =
                  job.location ||
                  (job.state && job.state !== 'India' ? `${job.city}, ${job.state}` : job.city);
                const experienceText =
                  job.experienceRequired ||
                  job.experience ||
                  formatExperienceRange(job.minExperience, job.maxExperience);
                const salaryText =
                  job.ctcBudget ||
                  job.salary ||
                  formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa);
                const vacanciesCount = job.openingsCount || job.vacancies;
                const postedDateText = job.publishedDateFormatted || job.publishedDate;
                const sjd = job.structuredJd;
                const hasStructuredContent = Boolean(
                  sjd &&
                    (sjd.overview ||
                      sjd.responsibilities ||
                      sjd.candidateProfile ||
                      (sjd.keySkills && sjd.keySkills.length > 0) ||
                      sjd.perks)
                );
                const rawFullJd = job.jdSummary || job.description || '';
                const compactJdPreview = formatCardJdPreview(sjd?.overview || rawFullJd);
                const allSkills = sjd?.keySkills && sjd.keySkills.length > 0 ? sjd.keySkills : job.keySkills || [];
                const previewSkills = allSkills.slice(0, 5);
                const extraSkillsCount = Math.max(0, allSkills.length - previewSkills.length);
                const isExpanded = expandedJobIds.has(job.id);

                return (
                  <article
                    key={job.id}
                    className={`bg-white border border-slate-200 border-t-4 ${topAccent} rounded-xl p-5 sm:p-6 flex flex-col justify-between hover:shadow-md transition-all duration-200`}
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0B4F8C]">
                            <span>{hospitalName}</span>
                            {specialty && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#0F766E]">{specialty}</span>
                              </>
                            )}
                            {job.mandateCode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-slate-600">{job.mandateCode}</span>
                              </>
                            )}
                            {job.isUrgent && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 font-bold">Urgent Vacancy</span>
                              </>
                            )}
                          </div>
                          <h2 className="mt-1 font-display text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                            {jobTitle}
                          </h2>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {job.jobFreshnessLabel && (
                            <span
                              className={`text-xs font-bold ${
                                job.isOldJob === true ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {job.jobFreshnessLabel}
                            </span>
                          )}
                          {match && (
                            <div className="text-right">
                              <span className="font-mono text-sm font-bold text-[#0F766E] tabular-nums">
                                {match.score}% Match
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                {match.tierLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                          {locationText}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{experienceText}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-bold text-emerald-700 tabular-nums">
                          {salaryText}
                        </span>
                        {vacanciesCount && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {vacanciesCount} {vacanciesCount === 1 ? 'Vacancy' : 'Vacancies'}
                            </span>
                          </>
                        )}
                        {postedDateText && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">Posted: {postedDateText}</span>
                          </>
                        )}
                      </div>

                      {qualification && (
                        <p
                          className={`mt-2 text-xs text-slate-700 ${
                            isExpanded ? '' : 'line-clamp-1'
                          }`}
                        >
                          <strong className="text-slate-900">Qualification:</strong> {qualification}
                        </p>
                      )}

                      {!isExpanded ? (
                        <>
                          {compactJdPreview && (
                            <p className="mt-2.5 text-sm text-slate-600 leading-relaxed line-clamp-2">
                              {compactJdPreview}
                            </p>
                          )}
                          {previewSkills.length > 0 && (
                            <p className="mt-2 text-xs font-medium text-[#0B4F8C] line-clamp-1">
                              <span className="text-slate-500 font-semibold">Key Skills: </span>
                              {previewSkills.join(' · ')}
                              {extraSkillsCount > 0 ? ` · +${extraSkillsCount} more` : ''}
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 text-sm text-slate-700">
                          {hasStructuredContent && sjd ? (
                            <>
                              {sjd.overview && (
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                    Role Overview
                                  </p>
                                  <p className="leading-relaxed whitespace-pre-line">{sjd.overview}</p>
                                </div>
                              )}
                              {sjd.responsibilities && (
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                    Roles &amp; Responsibilities
                                  </p>
                                  <p className="leading-relaxed whitespace-pre-line">
                                    {sjd.responsibilities}
                                  </p>
                                </div>
                              )}
                              {sjd.candidateProfile && (
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                    Desired Candidate Profile &amp; Qualification
                                  </p>
                                  <p className="leading-relaxed whitespace-pre-line">
                                    {sjd.candidateProfile}
                                  </p>
                                </div>
                              )}
                              {sjd.keySkills && sjd.keySkills.length > 0 && (
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                    Key Skills
                                  </p>
                                  <p className="text-xs font-medium text-[#0B4F8C] leading-relaxed">
                                    {sjd.keySkills.join(' · ')}
                                  </p>
                                </div>
                              )}
                              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600">
                                {(sjd.employmentType || job.employmentType) && (
                                  <span>
                                    <strong className="text-slate-800">Employment Type:</strong>{' '}
                                    {sjd.employmentType || job.employmentType}
                                  </span>
                                )}
                                {sjd.perks && (
                                  <span className="whitespace-pre-line">
                                    <strong className="text-slate-800">Perks &amp; Benefits:</strong>{' '}
                                    {sjd.perks}
                                  </span>
                                )}
                              </div>
                              {!sjd.overview &&
                                !sjd.responsibilities &&
                                !sjd.candidateProfile &&
                                rawFullJd && (
                                  <p className="leading-relaxed whitespace-pre-line">{rawFullJd}</p>
                                )}
                            </>
                          ) : (
                            rawFullJd && (
                              <p className="leading-relaxed whitespace-pre-line">{rawFullJd}</p>
                            )
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {job.structuredJd?.employmentType || job.employmentType} · No login required to apply
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button
                          type="button"
                          onClick={() => setSavedJobIds(toggleSavedJobId(job.id))}
                          aria-label={savedJobIds.includes(job.id) ? 'Remove from saved jobs' : 'Save job'}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 border text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            savedJobIds.includes(job.id)
                              ? 'border-sky-300 bg-sky-50 text-[#0B4F8C]'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:text-[#0B4F8C]'
                          }`}
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${savedJobIds.includes(job.id) ? 'fill-[#0B4F8C]' : ''}`}
                          />
                          <span className="hidden sm:inline">
                            {savedJobIds.includes(job.id) ? 'Saved' : 'Save'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompareJob(job.id)}
                          aria-label={
                            compareJobIds.includes(job.id)
                              ? 'Remove from job comparison'
                              : 'Add to side-by-side comparison'
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 border text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            compareJobIds.includes(job.id)
                              ? 'border-teal-300 bg-teal-50 text-[#0F766E]'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-[#0F766E]'
                          }`}
                        >
                          <Scale className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">
                            {compareJobIds.includes(job.id) ? 'Added' : 'Compare'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleExpandJd(job.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 hover:border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              Hide Full JD
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              Expand Full JD
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                        {alreadyApplied ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
                            <CheckCircle2 className="w-4 h-4" />
                            Applied
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedJob(job);
                              setDirectResumeFileObj(null);
                              setApplySuccess(null);
                              setApplyError(null);
                              setWhatsappLink(null);
                            }}
                            className="px-4 py-1.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            View Full JD &amp; Apply →
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Job Detail & Instant Direct Apply Modal */}
      {selectedJob && (() => {
        const modalTitle = selectedJob.position || selectedJob.title || selectedJob.jobTitle || '';
        const modalHospital = selectedJob.companyName || selectedJob.hospitalName;
        const modalSpecialty = selectedJob.specialty || selectedJob.department;
        const modalQualification =
          selectedJob.structuredJd?.candidateProfile || selectedJob.qualification;
        const modalLocation =
          selectedJob.location ||
          (selectedJob.state && selectedJob.state !== 'India'
            ? `${selectedJob.city}, ${selectedJob.state}`
            : selectedJob.city);
        const modalExperience =
          selectedJob.experienceRequired ||
          selectedJob.experience ||
          formatExperienceRange(selectedJob.minExperience, selectedJob.maxExperience);
        const modalSalary =
          selectedJob.ctcBudget ||
          selectedJob.salary ||
          formatSalaryRange(selectedJob.minSalaryLpa, selectedJob.maxSalaryLpa);
        const modalVacancies = selectedJob.openingsCount || selectedJob.vacancies;
        const modalPostedDate = selectedJob.publishedDateFormatted || selectedJob.publishedDate;
        const modalSjd = selectedJob.structuredJd;
        const modalRawFullJd = selectedJob.jdSummary || selectedJob.description || '';
        const modalHasStructured = Boolean(
          modalSjd &&
            (modalSjd.overview ||
              modalSjd.responsibilities ||
              modalSjd.candidateProfile ||
              (modalSjd.keySkills && modalSjd.keySkills.length > 0) ||
              modalSjd.perks)
        );

        return (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                  <span className="font-semibold text-[#0B4F8C]">{modalHospital}</span>
                  {modalSpecialty && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{modalSpecialty}</span>
                    </>
                  )}
                  {selectedJob.jobFreshnessLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`text-xs font-bold ${
                          selectedJob.isOldJob === true ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {selectedJob.jobFreshnessLabel}
                      </span>
                    </>
                  )}
                </div>
                <h2 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
                  {modalTitle}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                  <span>{modalLocation}</span>
                  <span aria-hidden="true">·</span>
                  <span>{modalExperience}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {modalSalary}
                  </span>
                  {modalVacancies && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {modalVacancies} {modalVacancies === 1 ? 'Vacancy' : 'Vacancies'}
                      </span>
                    </>
                  )}
                  {modalPostedDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Posted: {modalPostedDate}</span>
                    </>
                  )}
                </div>
                {modalQualification && (
                  <p className="mt-1.5 text-xs text-slate-700">
                    <strong className="text-slate-900">Qualification:</strong> {modalQualification}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                aria-label="Close job details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Complete Job Description
              </h3>

              {modalHasStructured && modalSjd ? (
                <div className="space-y-3 text-sm text-slate-700">
                  {modalSjd.overview && (
                    <div>
                      <p className="text-xs font-bold text-slate-900 mb-1">Role Overview</p>
                      <p className="leading-relaxed whitespace-pre-line">{modalSjd.overview}</p>
                    </div>
                  )}
                  {modalSjd.responsibilities && (
                    <div>
                      <p className="text-xs font-bold text-slate-900 mb-1">
                        Roles &amp; Responsibilities
                      </p>
                      <p className="leading-relaxed whitespace-pre-line">
                        {modalSjd.responsibilities}
                      </p>
                    </div>
                  )}
                  {modalSjd.candidateProfile && (
                    <div>
                      <p className="text-xs font-bold text-slate-900 mb-1">
                        Desired Candidate Profile &amp; Qualification
                      </p>
                      <p className="leading-relaxed whitespace-pre-line">
                        {modalSjd.candidateProfile}
                      </p>
                    </div>
                  )}
                  {modalSjd.keySkills && modalSjd.keySkills.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-slate-900 mb-1">Key Skills</p>
                      <p className="text-xs font-medium text-[#0B4F8C] leading-relaxed">
                        {modalSjd.keySkills.join(' · ')}
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                    {(modalSjd.employmentType || selectedJob.employmentType) && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="block font-bold text-slate-900 mb-0.5">
                          Employment Type
                        </span>
                        <span>{modalSjd.employmentType || selectedJob.employmentType}</span>
                      </div>
                    )}
                    {modalSjd.perks && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="block font-bold text-slate-900 mb-0.5">
                          Perks &amp; Benefits
                        </span>
                        <span className="whitespace-pre-line">{modalSjd.perks}</span>
                      </div>
                    )}
                  </div>
                  {!modalSjd.overview &&
                    !modalSjd.responsibilities &&
                    !modalSjd.candidateProfile &&
                    modalRawFullJd && (
                      <p className="leading-relaxed whitespace-pre-line">{modalRawFullJd}</p>
                    )}
                </div>
              ) : (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {modalRawFullJd}
                </p>
              )}
            </div>

            {candidateProfile && (() => {
              const breakdown = computeDoctorJobMatch(candidateProfile, selectedJob);
              if (!breakdown) return null;
              return (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Clinical Compatibility Analysis
                    </span>
                    <span className="font-mono text-sm font-bold text-[#0B4F8C] tabular-nums">
                      {breakdown.score}% · {breakdown.tierLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    {breakdown.factors.map((f) => (
                      <div key={f.label} className="bg-white border border-slate-200 rounded-lg p-2">
                        <span className="block text-slate-500">{f.label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {f.points}/{f.maxPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {user && candidateProfile?.hasResume && !selectedJob.isCatalogMandate ? (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#0F766E] font-semibold">
                    <ShieldCheck className="w-4 h-4" />
                    Resume Attached: {candidateProfile.resumeFileName}
                  </span>
                  <span className="font-mono text-slate-600">
                    NMC: {candidateProfile.nmcRegNo}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Brief Note to Hospital Medical Director (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={coverNote}
                    onChange={(e) => setCoverNote(e.target.value)}
                    placeholder="Notice period, procedural highlights, or preferred interview availability..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Instant Direct Application (No Login Required)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Attach your resume and apply directly in seconds, or sign in to save in Cloud Portal.
                    </p>
                  </div>
                  {!user && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedJob(null);
                        onOpenAuthModal('jobseeker');
                      }}
                      className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                    >
                      Have an account? Sign In →
                    </button>
                  )}
                </div>

                {user && !candidateProfile?.hasResume && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <FileWarning className="w-4 h-4 shrink-0" />
                      Your Cloud Profile has no saved CV yet — attach CV below or open Resume Builder.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedJob(null);
                        onNavigate('jobseeker-register');
                      }}
                      className="font-semibold underline shrink-0 cursor-pointer"
                    >
                      Resume Builder
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={directName}
                    onChange={(e) => setDirectName(e.target.value)}
                    placeholder="Doctor Full Name (Dr. ...) *"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="tel"
                    value={directPhone}
                    onChange={(e) => setDirectPhone(e.target.value)}
                    placeholder="Mobile / WhatsApp Number *"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                  <input
                    type="email"
                    value={directEmail}
                    onChange={(e) => setDirectEmail(e.target.value)}
                    placeholder="Email Address (Optional)"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={directNmc}
                    onChange={(e) => setDirectNmc(e.target.value.toUpperCase())}
                    placeholder="NMC / State Council Reg. No."
                    className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                    <Upload className="w-4 h-4 text-[#0B4F8C]" />
                    {directResumeFile
                      ? `Attached CV: ${directResumeFile}`
                      : 'Upload Resume / CV (.PDF, .DOC, .DOCX, .JPG, .PNG) *'}
                  </span>
                  <span className="text-[11px] font-semibold text-[#0B4F8C]">Browse File</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt"
                    onChange={handleDirectFileSelect}
                    className="sr-only"
                  />
                </label>

                <textarea
                  rows={2}
                  value={directResumeNotes}
                  onChange={(e) => setDirectResumeNotes(e.target.value)}
                  placeholder="Qualification, current hospital, & brief resume summary (Required if no file uploaded)..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            {applyError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                {applyError}
              </div>
            )}
            {applySuccess && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium space-y-2.5">
                <p>{applySuccess}</p>
                {whatsappLink && (
                  <a
                    href={whatsappLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Send Application on WhatsApp Desk →
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSavedJobIds(toggleSavedJobId(selectedJob.id))}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-lg cursor-pointer ${
                    savedJobIds.includes(selectedJob.id)
                      ? 'border-sky-300 bg-sky-50 text-[#0B4F8C]'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      savedJobIds.includes(selectedJob.id) ? 'fill-[#0B4F8C]' : ''
                    }`}
                  />
                  {savedJobIds.includes(selectedJob.id) ? 'Saved' : 'Save Job'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyShareLink(selectedJob.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {copiedJobId === selectedJob.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="text-emerald-700">Copied</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5 text-[#0B4F8C]" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
                <a
                  href={buildWhatsAppShareUrl(selectedJob)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-lg hover:bg-emerald-100"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Share JD
                </a>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedJob(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>

                {user && candidateProfile?.hasResume && !selectedJob.isCatalogMandate && !applySuccess && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleApplyToJob}
                    className="px-5 py-2.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit Cloud Application'}
                  </button>
                )}

                {(!user || !candidateProfile?.hasResume || selectedJob.isCatalogMandate) &&
                  !applySuccess && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleInstantDirectApply('whatsapp')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Apply via WhatsApp (+91 9462789111)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInstantDirectApply('instant')}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Apply Directly in Seconds
                      </button>
                    </>
                  )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Compact Sticky Comparison Bar (max 3 selected roles) */}
      {compareJobs.length > 0 && !compareOpen && (
        <div className="fixed bottom-4 right-4 z-40 max-w-md w-[calc(100%-2rem)] bg-slate-900 text-white border border-slate-700 rounded-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-amber-300 tabular-nums">
              {compareJobs.length} / 3 Roles Selected to Compare
            </p>
            <p className="text-[11px] text-slate-300 truncate">
              {compareJobs.map((j) => j.position || j.title).join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCompareJobIds([])}
              className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="px-3.5 py-1.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg hover:opacity-95 cursor-pointer whitespace-nowrap"
            >
              Compare Now →
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Job Comparison Modal */}
      {compareOpen && (
        <JobCompareModal
          jobs={compareJobs}
          onClose={() => setCompareOpen(false)}
          onRemoveJob={(id) =>
            setCompareJobIds((prev) => prev.filter((item) => item !== id))
          }
          onSelectForApply={(job) => {
            setSelectedJob(job);
            setDirectResumeFileObj(null);
            setApplySuccess(null);
            setApplyError(null);
            setWhatsappLink(null);
          }}
        />
      )}
    </div>
  );
};
