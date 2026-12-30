import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { JobBoardView } from './components/JobBoardView';
import { JobseekerPortal } from './components/JobseekerPortal';
import { EmployerPortal } from './components/EmployerPortal';
import { ResumeBuilderView } from './components/ResumeBuilderView';
import { ReferralView } from './components/ReferralView';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import {
  AboutPage,
  BlogPage,
  ContactPage,
  PrivacyPolicyPage,
  SubmitRequirementsPage,
} from './components/ContentPages';
import { PORTAL_FAQS, SHOWCASE_JOBS } from './data/catalog';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isOwnerEmail,
  isQuotaExceededError,
  OperationType,
  OWNER_NAME,
  primaryFirebaseConfig,
} from './firebase';
import {
  loadEcosystemConfig,
  subscribeEcosystemJobs,
  subscribeEcosystemResumesAndQueries,
} from './lib/ecosystemSync';
import {
  submitDoctorApplicationToOpsPortal,
  subscribeJobsNathLiveJobs,
} from './lib/opsPortalBridge';
import { applyDynamicGoogleForJobsSeo } from './lib/googleForJobsSeo';
import { mapOpsPortalJobToMedicalJob } from './lib/opsPortalMapper';
import { postToResumeGodamWebhook } from './lib/resumeGodamApi';
import {
  fetchVcsCommandCenterApiJobs,
  fetchVcsCommandCenterFirestoreJobsOnce,
  getCachedVcsCommandCenterApiJobs,
  getCachedVcsFirestoreJobs,
  mergeAndDeduplicateJobs,
  subscribeVcsCommandCenterFirestoreJobs,
} from './lib/vcsCommandCenterFeed';
import {
  extractReferralRouteFromLocation,
  getInboundRefCode,
  saveInboundRefCode,
} from './lib/referral';
import type {
  CandidateProfile,
  ContactInquiry,
  EcosystemConfig,
  EcosystemQueryItem,
  EcosystemResumeItem,
  EcosystemSyncLog,
  EmployerProfile,
  JobApplication,
  MedicalJob,
  PageRoute,
  ReferralCodePublic,
  ReferralRecord,
  RequirementRequest,
  RewardRedemption,
} from './types';

function isAdminUrlRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const rawHash = window.location.hash.toLowerCase();
  const normalizedHash = decodeURIComponent(rawHash).replace(/\s+/g, '');
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const portalParam = (new URLSearchParams(window.location.search).get('portal') || '').toLowerCase();
  return (
    normalizedHash === '#admin-dashboard' ||
    normalizedHash === '#admin_dashboard' ||
    normalizedHash === '#vcs-admin' ||
    normalizedHash === '#admin' ||
    portalParam === 'admin-dashboard' ||
    portalParam === 'vcs-admin' ||
    portalParam === 'admin' ||
    path === '/admin-dashboard' ||
    path === '/admin' ||
    path === '/vcs-admin' ||
    path === '/admin-login'
  );
}

function getInitialRouteState(): {
  initialPage: PageRoute;
  initialRefCode: string | null;
  initialJobId?: string;
  initialCity?: string;
  initialSpecialty?: string;
  initialQuery?: string;
} {
  if (typeof window === 'undefined') {
    return { initialPage: 'home', initialRefCode: null };
  }
  if (isAdminUrlRequested()) {
    return { initialPage: 'vcs-admin', initialRefCode: getInboundRefCode() };
  }
  const pathMatch = window.location.pathname.match(/^\/jobs\/([^/]+)\/?$/i);
  const staticJobMeta =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLMetaElement>('meta[name="jobsnath-static-job"]')?.content?.trim()
      : '';
  const isJobsDirPath = /^\/jobs\/?$/i.test(window.location.pathname);
  const params = new URLSearchParams(window.location.search);
  const jobIdParam = (staticJobMeta || (pathMatch ? decodeURIComponent(pathMatch[1]) : '') || params.get('jobId') || '').trim();
  const pageParam = (params.get('page') || '').trim().toLowerCase() as PageRoute;
  if (isJobsDirPath && !jobIdParam) {
    return {
      initialPage: 'jobs',
      initialRefCode: getInboundRefCode(),
    };
  }
  const cityParam = (params.get('city') || '').trim();
  const specialtyParam = (params.get('specialty') || '').trim();
  const qParam = (params.get('q') || '').trim();
  const allowedPages = new Set<PageRoute>([
    'home',
    'about',
    'jobs',
    'blog',
    'employer-register',
    'jobseeker-register',
    'contact',
    'submit-requirements',
    'resume-builder',
    'refer',
    'privacy-policy',
  ]);
  const refRoute = extractReferralRouteFromLocation();
  if (refRoute.refCode) {
    saveInboundRefCode(refRoute.refCode);
  }
  if (jobIdParam || cityParam || specialtyParam || qParam) {
    return {
      initialPage: 'jobs',
      initialRefCode: refRoute.refCode || getInboundRefCode(),
      initialJobId: jobIdParam || undefined,
      initialCity: cityParam || undefined,
      initialSpecialty: specialtyParam || undefined,
      initialQuery: qParam || undefined,
    };
  }
  if (refRoute.isReferPage) {
    return {
      initialPage: 'refer',
      initialRefCode: refRoute.refCode || getInboundRefCode(),
    };
  }
  return {
    initialPage: allowedPages.has(pageParam) ? pageParam : 'home',
    initialRefCode: refRoute.refCode || getInboundRefCode(),
  };
}

function PortalShell() {
  const initialRoute = useMemo(() => getInitialRouteState(), []);
  const [currentPage, setCurrentPage] = useState<PageRoute>(initialRoute.initialPage);
  const [inboundRefCode, setInboundRefCode] = useState<string | null>(initialRoute.initialRefCode);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [firestoreJobs, setFirestoreJobs] = useState<MedicalJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);

  const [candidateProfile, setCandidateProfile] = useState<CandidateProfile | null>(null);
  const [employerProfile, setEmployerProfile] = useState<EmployerProfile | null>(null);
  const [candidateApplications, setCandidateApplications] = useState<JobApplication[]>([]);
  const [employerJobs, setEmployerJobs] = useState<MedicalJob[]>([]);
  const [employerApplications, setEmployerApplications] = useState<JobApplication[]>([]);
  const [employerRequirements, setEmployerRequirements] = useState<RequirementRequest[]>([]);

  // Vardhman Consultancy Services Private Admin datasets
  const [allCandidatesAdmin, setAllCandidatesAdmin] = useState<CandidateProfile[]>([]);
  const [allEmployersAdmin, setAllEmployersAdmin] = useState<EmployerProfile[]>([]);
  const [allRequirementsAdmin, setAllRequirementsAdmin] = useState<RequirementRequest[]>([]);
  const [allInquiriesAdmin, setAllInquiriesAdmin] = useState<ContactInquiry[]>([]);
  const [allApplicationsAdmin, setAllApplicationsAdmin] = useState<JobApplication[]>([]);
  const [allJobsAdmin, setAllJobsAdmin] = useState<MedicalJob[]>([]);
  const [hiddenJobIds, setHiddenJobIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('jobsnath_hidden_jobs_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read issues
    }
    return [];
  });
  const [allReferralsAdmin, setAllReferralsAdmin] = useState<ReferralRecord[]>([]);
  const [allRedemptionsAdmin, setAllRedemptionsAdmin] = useState<RewardRedemption[]>([]);
  const [allReferralCodesAdmin, setAllReferralCodesAdmin] = useState<ReferralCodePublic[]>([]);

  // Ecosystem Interconnect state (Resume Godam · CRM · JobsNia.com)
  const [ecosystemConfig, setEcosystemConfig] = useState<EcosystemConfig | null>(null);
  const [ecosystemJobs, setEcosystemJobs] = useState<MedicalJob[]>([]);
  const [opsPortalJobs, setOpsPortalJobs] = useState<MedicalJob[]>(() => {
    try {
      const raw = localStorage.getItem('jobsnath_ops_jobs_cache_v2');
      if (raw) {
        const parsed = JSON.parse(raw) as { jobs?: MedicalJob[] };
        if (Array.isArray(parsed.jobs)) return parsed.jobs;
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });
  const [vcsFirestoreJobs, setVcsFirestoreJobs] = useState<MedicalJob[]>(() =>
    getCachedVcsFirestoreJobs()
  );
  const [vcsApiJobs, setVcsApiJobs] = useState<MedicalJob[]>(() =>
    getCachedVcsCommandCenterApiJobs()
  );
  const [ecosystemResumes, setEcosystemResumes] = useState<EcosystemResumeItem[]>([]);
  const [ecosystemQueries, setEcosystemQueries] = useState<EcosystemQueryItem[]>([]);
  const [syncLogsAdmin, setSyncLogsAdmin] = useState<EcosystemSyncLog[]>([]);

  const adminDismissedAutoRouteRef = useRef(false);

  // Hero & Header Location search state passed to JobBoardView
  const [searchSeed, setSearchSeed] = useState<{
    query: string;
    specialty: string;
    city: string;
    urgentOnly: boolean;
    jobId?: string;
  }>({
    query: initialRoute.initialQuery || '',
    specialty: initialRoute.initialSpecialty || 'All',
    city: initialRoute.initialCity || 'All',
    urgentOnly: false,
    jobId: initialRoute.initialJobId,
  });
  const [activeSeoJob, setActiveSeoJob] = useState<MedicalJob | null>(null);

  const [authModalState, setAuthModalState] = useState<{
    open: boolean;
    role: 'jobseeker' | 'employer';
  }>({ open: false, role: 'jobseeker' });

  const openAuthModal = useCallback((role: 'jobseeker' | 'employer') => {
    setAuthModalState({ open: true, role });
  }, []);

  const [adminSignedOut, setAdminSignedOut] = useState(false);
  const [ownerTestRecordCount, setOwnerTestRecordCount] = useState(0);

  const isAdmin = Boolean(user && isOwnerEmail(user.email) && user.emailVerified);

  // Listen for private #Admin-Dashboard / #vcs-admin hash navigation and /refer URL changes
  useEffect(() => {
    const syncUrlRoute = () => {
      if (isAdminUrlRequested()) {
        setCurrentPage('vcs-admin');
        if (window.location.hash !== '#Admin-Dashboard') {
          window.history.replaceState({}, '', '/#Admin-Dashboard');
        }
        return;
      }
      const jobPathMatch = window.location.pathname.match(/^\/jobs\/([^/]+)\/?$/i);
      if (jobPathMatch) {
        const slugId = decodeURIComponent(jobPathMatch[1]);
        setSearchSeed((prev) => ({ ...prev, jobId: slugId }));
        setCurrentPage('jobs');
        return;
      }
      const refRoute = extractReferralRouteFromLocation();
      if (refRoute.refCode) {
        saveInboundRefCode(refRoute.refCode);
        setInboundRefCode(refRoute.refCode);
      }
      if (refRoute.isReferPage) {
        setCurrentPage('refer');
      }
    };
    window.addEventListener('hashchange', syncUrlRoute);
    window.addEventListener('popstate', syncUrlRoute);
    return () => {
      window.removeEventListener('hashchange', syncUrlRoute);
      window.removeEventListener('popstate', syncUrlRoute);
    };
  }, []);

  // SEO effect moved below mergedJobs declaration for live Google for Jobs JobPosting schema injection

  const isJobsNathScopedJob = useCallback((job: MedicalJob): boolean => {
    const tp = String(job.targetPortal || '').trim().toLowerCase();
    return tp === 'jobsnath' || tp === 'both';
  }, []);

  const loadCatalogControl = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'portalSettings', 'catalogControl'));
      if (snap.exists()) {
        const data = snap.data() as { hiddenJobIds?: unknown };
        const ids = Array.isArray(data.hiddenJobIds)
          ? data.hiddenJobIds.filter((x): x is string => typeof x === 'string')
          : [];
        setHiddenJobIds(ids);
        try {
          localStorage.setItem('jobsnath_hidden_jobs_v1', JSON.stringify(ids));
        } catch {
          // Ignore storage write issues
        }
      }
    } catch {
      // Public catalog control optional if not created yet
    }
  }, []);

  const loadPublicJobs = useCallback(async (forceRefresh = false) => {
    setJobsLoading(true);
    const cacheKey = 'jobsnath_jobs_cache_v2';
    const cacheTtlMs = 10 * 60 * 1000;

    if (!forceRefresh) {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { ts: number; jobs: MedicalJob[] };
          if (Date.now() - parsed.ts < cacheTtlMs && Array.isArray(parsed.jobs)) {
            setFirestoreJobs(parsed.jobs.filter(isJobsNathScopedJob));
            setJobsLoading(false);
            return;
          }
        }
      } catch {
        // Ignore storage read issues
      }
    }

    try {
      let snap;
      try {
        snap = await getDocs(
          query(
            collection(db, 'jobs'),
            where('status', '==', 'active'),
            where('targetPortal', 'in', ['jobsnath', 'both']),
            limit(30)
          )
        );
      } catch (indexErr) {
        const msg = indexErr instanceof Error ? indexErr.message.toLowerCase() : '';
        if (msg.includes('failed-precondition') || msg.includes('index')) {
          snap = await getDocs(
            query(
              collection(db, 'jobs'),
              where('status', '==', 'active'),
              limit(50)
            )
          );
        } else {
          throw indexErr;
        }
      }

      const toMillis = (ts?: { toMillis?: () => number; seconds?: number } | null): number => {
        if (!ts) return 0;
        if (typeof ts.toMillis === 'function') return ts.toMillis();
        if (typeof ts.seconds === 'number') return ts.seconds * 1000;
        return 0;
      };

      const loaded: MedicalJob[] = snap.docs
        .map((d) => ({
          ...(d.data() as Omit<MedicalJob, 'id'>),
          id: d.id,
          isCatalogMandate: false,
        }))
        .filter(isJobsNathScopedJob)
        .sort(
          (a, b) =>
            Math.max(toMillis(b.updatedAt), toMillis(b.createdAt)) -
            Math.max(toMillis(a.updatedAt), toMillis(a.createdAt))
        );
      setFirestoreJobs(loaded);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), jobs: loaded }));
      } catch {
        // Ignore storage write issues
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        // Silently fall back to cached jobs — never display quota notices to users
        try {
          const raw = localStorage.getItem(cacheKey);
          if (raw) {
            const parsed = JSON.parse(raw) as { jobs?: MedicalJob[] };
            if (Array.isArray(parsed.jobs)) {
              setFirestoreJobs(parsed.jobs.filter(isJobsNathScopedJob));
            }
          }
        } catch {
          // Showcase jobs remain visible via mergedJobs
        }
      } else {
        handleFirestoreError(err, OperationType.LIST, 'jobs');
      }
    } finally {
      setJobsLoading(false);
    }
  }, [isJobsNathScopedJob]);

  const loadUserWorkspace = useCallback(
    async (activeUser: User) => {
      const uid = activeUser.uid;
      try {
        const activeIsAdmin = Boolean(isOwnerEmail(activeUser.email) && activeUser.emailVerified);

        if (activeIsAdmin) {
          // Owner (Vikas Jain) must NEVER be loaded as a Candidate or Employer
          setCandidateProfile(null);
          setEmployerProfile(null);
          setCandidateApplications([]);
          setEmployerJobs([]);
          setEmployerApplications([]);
          setEmployerRequirements([]);

          // Check whether leftover test records exist under the owner UID so they can be cleaned up in 1 click
          const ownerDocChecks = await Promise.allSettled([
            getDoc(doc(db, 'candidates', uid)),
            getDoc(doc(db, 'employers', uid)),
            getDoc(doc(db, 'resume_godam', uid)),
            getDoc(doc(db, 'users', uid)),
          ]);
          const leftoverCount = ownerDocChecks.filter(
            (r) => r.status === 'fulfilled' && r.value.exists()
          ).length;
          setOwnerTestRecordCount(leftoverCount);
        } else {
          const [candSnap, empSnap] = await Promise.all([
            getDoc(doc(db, 'candidates', uid)),
            getDoc(doc(db, 'employers', uid)),
          ]);

          setCandidateProfile(
            candSnap.exists() ? (candSnap.data() as CandidateProfile) : null
          );
          setEmployerProfile(
            empSnap.exists() ? (empSnap.data() as EmployerProfile) : null
          );

          const [candAppsSnap, empJobsSnap, empAppsSnap, empReqsSnap] = await Promise.all([
            getDocs(
              query(
                collection(db, 'applications'),
                where('candidateId', '==', uid),
                limit(25)
              )
            ),
            getDocs(
              query(
                collection(db, 'jobs'),
                where('employerId', '==', uid),
                limit(25)
              )
            ),
            getDocs(
              query(
                collection(db, 'applications'),
                where('employerId', '==', uid),
                limit(25)
              )
            ),
            getDocs(
              query(
                collection(db, 'requirementRequests'),
                where('createdByUid', '==', uid),
                limit(25)
              )
            ),
          ]);

          setCandidateApplications(
            candAppsSnap.docs.map((d) => ({
              ...(d.data() as Omit<JobApplication, 'id'>),
              id: d.id,
            }))
          );
          setEmployerJobs(
            empJobsSnap.docs.map((d) => ({
              ...(d.data() as Omit<MedicalJob, 'id'>),
              id: d.id,
            }))
          );
          setEmployerApplications(
            empAppsSnap.docs.map((d) => ({
              ...(d.data() as Omit<JobApplication, 'id'>),
              id: d.id,
            }))
          );
          setEmployerRequirements(
            empReqsSnap.docs.map((d) => ({
              ...(d.data() as Omit<RequirementRequest, 'id'>),
              id: d.id,
            }))
          );
          setOwnerTestRecordCount(0);
        }

        if (activeIsAdmin) {
          const adminResults = await Promise.allSettled([
            getDocs(query(collection(db, 'candidates'), limit(80))),
            getDocs(query(collection(db, 'employers'), limit(80))),
            getDocs(query(collection(db, 'requirementRequests'), limit(80))),
            getDocs(query(collection(db, 'contactInquiries'), limit(80))),
            getDocs(query(collection(db, 'applications'), limit(80))),
            getDocs(query(collection(db, 'jobs'), limit(80))),
            getDocs(query(collection(db, 'referrals'), limit(60))),
            getDocs(query(collection(db, 'rewardRedemptions'), limit(60))),
            getDocs(query(collection(db, 'referralCodes'), limit(60))),
            getDocs(query(collection(db, 'ecosystemSyncLogs'), limit(50))),
          ]);

          const [
            allCandsRes,
            allEmpsRes,
            allReqsRes,
            allInqRes,
            allAppsRes,
            allJobsRes,
            allRefsRes,
            allRedsRes,
            allCodesRes,
            syncLogsRes,
          ] = adminResults;

          if (allCandsRes.status === 'fulfilled') {
            setAllCandidatesAdmin(
              allCandsRes.value.docs
                .map((d) => d.data() as CandidateProfile)
                .filter((c) => !isOwnerEmail(c.email))
            );
          }
          if (allEmpsRes.status === 'fulfilled') {
            setAllEmployersAdmin(
              allEmpsRes.value.docs
                .map((d) => d.data() as EmployerProfile)
                .filter((e) => !isOwnerEmail(e.email))
            );
          }
          if (allReqsRes.status === 'fulfilled') {
            setAllRequirementsAdmin(
              allReqsRes.value.docs.map((d) => ({
                ...(d.data() as Omit<RequirementRequest, 'id'>),
                id: d.id,
              }))
            );
          }
          if (allInqRes.status === 'fulfilled') {
            setAllInquiriesAdmin(
              allInqRes.value.docs.map((d) => ({
                ...(d.data() as Omit<ContactInquiry, 'id'>),
                id: d.id,
              }))
            );
          }
          if (allAppsRes.status === 'fulfilled') {
            setAllApplicationsAdmin(
              allAppsRes.value.docs.map((d) => ({
                ...(d.data() as Omit<JobApplication, 'id'>),
                id: d.id,
              }))
            );
          }
          if (allJobsRes.status === 'fulfilled') {
            setAllJobsAdmin(
              allJobsRes.value.docs.map((d) => ({
                ...(d.data() as Omit<MedicalJob, 'id'>),
                id: d.id,
                isCatalogMandate: false,
              }))
            );
          }
          if (allRefsRes.status === 'fulfilled') {
            setAllReferralsAdmin(
              allRefsRes.value.docs.map((d) => ({
                ...(d.data() as Omit<ReferralRecord, 'id'>),
                id: d.id,
              }))
            );
          }
          if (allRedsRes.status === 'fulfilled') {
            setAllRedemptionsAdmin(
              allRedsRes.value.docs.map((d) => ({
                ...(d.data() as Omit<RewardRedemption, 'id'>),
                id: d.id,
              }))
            );
          }
          if (allCodesRes.status === 'fulfilled') {
            setAllReferralCodesAdmin(
              allCodesRes.value.docs.map((d) => d.data() as ReferralCodePublic)
            );
          }
          if (syncLogsRes.status === 'fulfilled') {
            setSyncLogsAdmin(
              syncLogsRes.value.docs.map((d) => ({
                ...(d.data() as Omit<EcosystemSyncLog, 'id'>),
                id: d.id,
              }))
            );
          }

        }
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          handleFirestoreError(err, OperationType.GET, `workspace/${uid}`);
        }
      }
    },
    []
  );

  useEffect(() => {
    void loadPublicJobs(false);
    void loadCatalogControl();
    void fetchVcsCommandCenterApiJobs().then((apiJobs) => {
      if (apiJobs.length > 0) setVcsApiJobs(apiJobs);
    });
    const ecoCacheKey = 'jobsnath_eco_cfg_v1';
    let usedCache = false;
    try {
      const raw = sessionStorage.getItem(ecoCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { ts: number; cfg: EcosystemConfig | null };
        if (Date.now() - parsed.ts < 5 * 60 * 1000) {
          if (parsed.cfg) setEcosystemConfig(parsed.cfg);
          usedCache = true;
        }
      }
    } catch {
      // Ignore sessionStorage errors
    }
    if (!usedCache) {
      void loadEcosystemConfig().then((cfg) => {
        if (cfg) setEcosystemConfig(cfg);
        try {
          sessionStorage.setItem(ecoCacheKey, JSON.stringify({ ts: Date.now(), cfg }));
        } catch {
          // Ignore sessionStorage errors
        }
      });
    }

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setAuthError(null);
        setAdminSignedOut(false);
        void loadUserWorkspace(nextUser);
        if (
          isOwnerEmail(nextUser.email) &&
          nextUser.emailVerified &&
          !adminDismissedAutoRouteRef.current
        ) {
          setCurrentPage('vcs-admin');
          if (typeof window !== 'undefined' && window.location.hash !== '#Admin-Dashboard') {
            window.history.replaceState({}, '', '/#Admin-Dashboard');
          }
        }
      } else {
        adminDismissedAutoRouteRef.current = false;
        setOwnerTestRecordCount(0);
        setCandidateProfile(null);
        setEmployerProfile(null);
        setCandidateApplications([]);
        setEmployerJobs([]);
        setEmployerApplications([]);
        setEmployerRequirements([]);
        setAllCandidatesAdmin([]);
        setAllEmployersAdmin([]);
        setAllRequirementsAdmin([]);
        setAllInquiriesAdmin([]);
        setAllApplicationsAdmin([]);
        setAllJobsAdmin([]);
        setAllReferralsAdmin([]);
        setAllRedemptionsAdmin([]);
        setAllReferralCodesAdmin([]);
        setSyncLogsAdmin([]);
      }
    });
    return () => unsub();
  }, [loadPublicJobs, loadCatalogControl, loadUserWorkspace]);

  // Live Doctor & Hospital Jobs from VCS Ops Portal (publishedJobs where portalSource == 'jobsnath' | 'both')
  useEffect(() => {
    try {
      return subscribeJobsNathLiveJobs((rawJobs) => {
        const mapped = rawJobs.map((raw, idx) =>
          mapOpsPortalJobToMedicalJob((raw || {}) as Record<string, unknown>, idx)
        );
        setOpsPortalJobs(mapped);
        try {
          localStorage.setItem(
            'jobsnath_ops_jobs_cache_v2',
            JSON.stringify({ ts: Date.now(), jobs: mapped })
          );
        } catch {
          // Ignore storage write errors
        }
      });
    } catch {
      return undefined;
    }
  }, []);

  // Live Doctor & Hospital Jobs from VCS Command Center Firestore ("ai-studio-remixremixvardhm-67eea69c-5947-4aa9-960a-36c84f86e3c5")
  // with automatic fallback to published VCS Command Center URL /api/external/jobs?portal=jobsnath
  useEffect(() => {
    try {
      return subscribeVcsCommandCenterFirestoreJobs(
        (jobs) => {
          setVcsFirestoreJobs(jobs);
          if (jobs.length === 0) {
            void fetchVcsCommandCenterApiJobs().then((apiJobs) => {
              if (apiJobs.length > 0) setVcsApiJobs(apiJobs);
            });
          }
        },
        () => {
          // Silently fall back to cached VCS Firestore jobs + API feed on any error/quota limit
          void fetchVcsCommandCenterApiJobs().then((apiJobs) => {
            if (apiJobs.length > 0) setVcsApiJobs(apiJobs);
          });
        }
      );
    } catch {
      return undefined;
    }
  }, []);

  // Live Ecosystem Subscription: Inbound Jobs from Resume Godam, CRM & JobsNia.com
  useEffect(() => {
    if (!ecosystemConfig?.enabled) {
      setEcosystemJobs([]);
      return;
    }
    return subscribeEcosystemJobs(ecosystemConfig, setEcosystemJobs);
  }, [ecosystemConfig]);

  // Live Ecosystem Subscription for Vardhman Admin: Inbound Resumes & Client Queries
  useEffect(() => {
    if (!isAdmin || !ecosystemConfig?.enabled) {
      setEcosystemResumes([]);
      setEcosystemQueries([]);
      return;
    }
    return subscribeEcosystemResumesAndQueries(
      ecosystemConfig,
      setEcosystemResumes,
      setEcosystemQueries
    );
  }, [isAdmin, ecosystemConfig]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (isOwnerEmail(cred.user.email) && cred.user.emailVerified) {
        adminDismissedAutoRouteRef.current = false;
        setCurrentPage('vcs-admin');
        if (typeof window !== 'undefined' && window.location.hash !== '#Admin-Dashboard') {
          window.history.replaceState({}, '', '/#Admin-Dashboard');
        }
      }
    } catch (err) {
      if (auth.currentUser) {
        return;
      }
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : '';
      let msg = rawMsg || 'Google sign-in was cancelled.';
      if (code === 'auth/unauthorized-domain') {
        msg = `Domain "${window.location.hostname}" is not authorized in Firebase Project "${primaryFirebaseConfig.projectId}". Open Firebase Console for "${primaryFirebaseConfig.projectId}" → Authentication → Settings → Authorized domains and add "${window.location.hostname}" and "www.jobsnath.com".`;
      } else if (code === 'auth/popup-blocked') {
        msg = 'Browser blocked the Google sign-in popup. Please allow popups for this site and click Sign In again.';
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'Google Sign-In is disabled in Firebase Console → Authentication → Sign-in method.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = 'Google sign-in window was closed before completing login. Please try again.';
      } else if (code === 'auth/internal-error' && rawMsg.includes('DB_TIMEOUT')) {
        msg = 'Your browser storage timed out while saving the login session. Please hard-refresh the page (Ctrl+Shift+R) and try signing in again.';
      }
      setAuthError(msg);
    }
  };

  const handleSignOut = async () => {
    adminDismissedAutoRouteRef.current = true;
    try {
      sessionStorage.removeItem('jobsnath_eco_cfg_v1');
    } catch {
      // Ignore storage cleanup issues
    }
    await signOut(auth);
    setAdminSignedOut(true);
  };

  const handleCleanupOwnerTestRecords = async () => {
    if (!user || !isAdmin) return;
    const uid = user.uid;
    await Promise.allSettled([
      deleteDoc(doc(db, 'candidates', uid)),
      deleteDoc(doc(db, 'employers', uid)),
      deleteDoc(doc(db, 'resume_godam', uid)),
      deleteDoc(doc(db, 'users', uid)),
    ]);
    setOwnerTestRecordCount(0);
    setCandidateProfile(null);
    setEmployerProfile(null);
    await loadUserWorkspace(user);
  };

  const refreshAll = async () => {
    await Promise.all([
      loadPublicJobs(true),
      loadCatalogControl(),
      fetchVcsCommandCenterFirestoreJobsOnce().then((res) => {
        if (res.jobs.length > 0 || !res.error) {
          setVcsFirestoreJobs(res.jobs);
        }
      }),
      fetchVcsCommandCenterApiJobs().then((apiJobs) => {
        if (apiJobs.length > 0) setVcsApiJobs(apiJobs);
      }),
    ]);
    if (user) {
      await loadUserWorkspace(user);
    }
  };

  const handleNavigate = useCallback((page: PageRoute) => {
    if (page !== 'vcs-admin') {
      adminDismissedAutoRouteRef.current = true;
    } else {
      adminDismissedAutoRouteRef.current = false;
    }
    setCurrentPage(page);
    if (page !== 'home' && page !== 'jobs') {
      setActiveSeoJob(null);
    }
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname.toLowerCase().replace(/\/+$/, '');
      const currentHash = window.location.hash.toLowerCase();
      if (page === 'vcs-admin') {
        if (window.location.hash !== '#Admin-Dashboard' || currentPath !== '') {
          window.history.pushState({}, '', '/#Admin-Dashboard');
        }
      } else if (page === 'refer' && !window.location.pathname.startsWith('/refer')) {
        window.history.pushState({}, '', '/refer');
      } else if (
        page !== 'refer' &&
        (window.location.pathname.startsWith('/refer') ||
          currentPath === '/admin-dashboard' ||
          currentPath === '/admin' ||
          currentPath === '/vcs-admin' ||
          currentPath === '/admin-login' ||
          currentHash.includes('admin') ||
          window.location.search.includes('portal=admin-dashboard') ||
          window.location.search.includes('portal=vcs-admin') ||
          window.location.search.includes('portal=admin') ||
          (page !== 'jobs' && window.location.search.includes('jobId=')))
      ) {
        window.history.pushState({}, '', '/');
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const liveExternalJobs = useMemo(
    () =>
      mergeAndDeduplicateJobs([
        opsPortalJobs,
        vcsFirestoreJobs,
        vcsApiJobs,
        ecosystemJobs,
      ]),
    [opsPortalJobs, vcsFirestoreJobs, vcsApiJobs, ecosystemJobs]
  );

  const hiddenJobIdSet = useMemo(() => new Set(hiddenJobIds), [hiddenJobIds]);

  const rawMergedJobs = useMemo(
    () =>
      mergeAndDeduplicateJobs([
        firestoreJobs,
        opsPortalJobs,
        vcsFirestoreJobs,
        vcsApiJobs,
        ecosystemJobs,
        SHOWCASE_JOBS,
      ]),
    [firestoreJobs, opsPortalJobs, vcsFirestoreJobs, vcsApiJobs, ecosystemJobs]
  );

  const mergedJobs = useMemo(
    () =>
      rawMergedJobs
        .filter((job) => !hiddenJobIdSet.has(job.id) && job.status === 'active')
        .map((job) => ({
          ...job,
          hospitalName: 'Vardhman Consultancy Services Associated Hospital',
          companyName: 'Vardhman Consultancy Services Associated Hospital',
        })),
    [rawMergedJobs, hiddenJobIdSet]
  );

  // Sync Google for Jobs JobPosting JSON-LD, page title, meta tags & canonical URL dynamically
  useEffect(() => {
    const deepLinkedJob =
      !activeSeoJob && searchSeed.jobId
        ? mergedJobs.find((j) => j.id === searchSeed.jobId) || null
        : activeSeoJob;
    applyDynamicGoogleForJobsSeo({
      page: currentPage,
      jobs: mergedJobs,
      activeJob: deepLinkedJob,
      city: searchSeed.city,
      specialty: searchSeed.specialty,
      query: searchSeed.query,
      faqs: PORTAL_FAQS,
    });
  }, [
    currentPage,
    mergedJobs,
    activeSeoJob,
    searchSeed.jobId,
    searchSeed.city,
    searchSeed.specialty,
    searchSeed.query,
  ]);

  const appliedJobIds = useMemo(
    () => new Set(candidateApplications.map((a) => a.jobId)),
    [candidateApplications]
  );

  const handleHeroSearch = (
    queryStr: string,
    specialty: string,
    city: string,
    urgentOnly = false
  ) => {
    setSearchSeed({
      query: queryStr,
      specialty,
      city: city === 'All India' ? 'All' : city,
      urgentOnly,
      jobId: undefined,
    });
    handleNavigate('jobs');
  };

  const handleSelectLocation = (city: string) => {
    const normalized = city === 'All India' ? 'All' : city;
    setSearchSeed((prev) => ({
      ...prev,
      query: '',
      specialty: 'All',
      city: normalized,
      urgentOnly: false,
      jobId: undefined,
    }));
    handleNavigate('jobs');
  };

  const handleOpenJobFromHome = (job: MedicalJob) => {
    setSearchSeed({
      query: '',
      specialty: 'All',
      city: 'All',
      urgentOnly: false,
      jobId: job.id,
    });
    handleNavigate('jobs');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Visible strictly to signed-in Vardhman Admin when previewing public portal pages */}
      {isAdmin && currentPage !== 'vcs-admin' && (
        <div className="bg-slate-900 text-white text-xs px-4 py-2 flex flex-wrap items-center justify-between gap-2 no-print">
          <span>
            Owner: {OWNER_NAME} ({user?.email || ADMIN_EMAIL})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleNavigate('vcs-admin')}
              className="px-3 py-1 bg-[#0B4F8C] hover:bg-[#093e6f] text-white font-semibold rounded cursor-pointer"
            >
              Return to Owner Admin Dashboard
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="px-3 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold rounded cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      <Header
        currentPage={currentPage}
        selectedCity={searchSeed.city}
        onNavigate={handleNavigate}
        onSelectLocation={handleSelectLocation}
      />

      {authError && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2.5 text-center text-xs font-medium text-red-800 no-print">
          {authError}
        </div>
      )}

      <main className="flex-1">
        {!authReady &&
        currentPage !== 'home' &&
        currentPage !== 'jobs' &&
        currentPage !== 'refer' ? (
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-16">
            <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        ) : (
          <>
            {currentPage === 'home' && (
              <HomeView
                jobs={mergedJobs}
                candidateProfile={candidateProfile}
                onNavigate={handleNavigate}
                onOpenAuthModal={openAuthModal}
                onSearchJobs={handleHeroSearch}
                onOpenJobInBoard={handleOpenJobFromHome}
                onActiveJobChange={setActiveSeoJob}
              />
            )}

            {currentPage === 'about' && (
              <AboutPage onNavigate={handleNavigate} />
            )}

            {currentPage === 'jobs' && (
              <JobBoardView
                key={`${searchSeed.query}-${searchSeed.specialty}-${searchSeed.city}-${searchSeed.urgentOnly}-${searchSeed.jobId || ''}`}
                jobs={mergedJobs}
                loading={jobsLoading}
                user={user}
                candidateProfile={candidateProfile}
                appliedJobIds={appliedJobIds}
                initialQuery={searchSeed.query}
                initialSpecialty={searchSeed.specialty}
                initialCity={searchSeed.city}
                initialUrgentOnly={searchSeed.urgentOnly}
                initialJobId={searchSeed.jobId}
                onSignIn={handleSignIn}
                onOpenAuthModal={openAuthModal}
                onNavigate={handleNavigate}
                onApplicationSubmitted={refreshAll}
                onSelectLocation={(city) =>
                  setSearchSeed((prev) => ({ ...prev, city, jobId: undefined }))
                }
                onActiveJobChange={setActiveSeoJob}
              />
            )}

            {currentPage === 'blog' && <BlogPage />}

            {currentPage === 'employer-register' && (
              <EmployerPortal
                user={user}
                isAdmin={isAdmin}
                employerProfile={employerProfile}
                employerJobs={employerJobs}
                employerApplications={employerApplications}
                employerRequirements={employerRequirements}
                inboundRefCode={inboundRefCode}
                onSignIn={handleSignIn}
                onOpenAuthModal={openAuthModal}
                onSignOut={handleSignOut}
                onEmployerSaved={(profile) => setEmployerProfile(profile)}
                onRefreshData={refreshAll}
                onNavigate={handleNavigate}
              />
            )}

            {currentPage === 'jobseeker-register' && (
              <JobseekerPortal
                user={user}
                isAdmin={isAdmin}
                candidateProfile={candidateProfile}
                applications={candidateApplications}
                jobs={mergedJobs}
                inboundRefCode={inboundRefCode}
                onSignIn={handleSignIn}
                onOpenAuthModal={openAuthModal}
                onSignOut={handleSignOut}
                onProfileSaved={(profile) => setCandidateProfile(profile)}
                onNavigate={handleNavigate}
                onOpenJobInBoard={handleOpenJobFromHome}
              />
            )}

            {currentPage === 'refer' && (
              <ReferralView
                user={user}
                candidateProfile={candidateProfile}
                employerProfile={employerProfile}
                inboundRefCode={inboundRefCode}
                onNavigate={handleNavigate}
                onOpenAuthModal={openAuthModal}
              />
            )}

            {currentPage === 'resume-builder' && (
              <ResumeBuilderView
                initialProfile={candidateProfile}
                userEmail={user?.email}
                userName={user?.displayName}
                onProceedToRegistration={(draft) => {
                  void submitDoctorApplicationToOpsPortal({
                    appliedPosition:
                      draft.profileHeadline ||
                      `${draft.specialty} Doctor Profile (JobsNath CV Builder)`,
                    specialty: draft.specialty,
                    medicalRegNo: draft.nmcRegNo,
                    candidateName: draft.fullName,
                    mobile: draft.phone,
                    whatsapp: draft.phone,
                    email: draft.email,
                    dob: draft.dateOfBirth,
                    location: draft.currentCity,
                    address: [draft.fullAddress, draft.pinCode].filter(Boolean).join(' - '),
                    photoUrl: draft.photoDataUrl,
                    photoFile: draft.photoFile || null,
                    qualification: draft.academicDegrees
                      ? `${draft.qualification} (${draft.academicDegrees})`
                      : draft.qualification,
                    experienceYears: String(draft.experienceYears ?? ''),
                    currentCompany: draft.currentEmployer,
                    currentDesignation: draft.profileHeadline || draft.specialty,
                    currentCtc: draft.currentCtcLpa ? `${draft.currentCtcLpa} LPA` : '',
                    expectedCtc: draft.expectedCtcLpa ? `${draft.expectedCtcLpa} LPA` : '',
                    noticePeriod: draft.noticePeriod,
                    skills: draft.skillsSummary,
                    careerSummary: [
                      draft.educationSummary,
                      draft.experienceSummary,
                      draft.publicationsSummary,
                    ]
                      .filter(Boolean)
                      .join('\n\n'),
                    resumeFile: draft.resumeFile || null,
                    resumeText: draft.resumeSummaryText,
                    leadType: 'candidate_registration',
                    message: `Submitted via Standalone JobsNath CV Studio (${draft.completionPercent}% complete)`,
                  }).catch(() => '');
                  void postToResumeGodamWebhook('doctor_resume', {
                    fullName: draft.fullName,
                    email: draft.email,
                    phone: draft.phone,
                    specialty: draft.specialty,
                    qualification: draft.qualification,
                    nmcRegNo: draft.nmcRegNo,
                    currentCity: draft.currentCity,
                    experienceYears: draft.experienceYears,
                    expectedCtcLpa: draft.expectedCtcLpa,
                    resumeFileName: draft.resumeFileName,
                    resumeSummaryText: draft.resumeSummaryText,
                    resumeFile: draft.resumeFile || null,
                  }).catch(() => false);
                  handleNavigate('jobseeker-register');
                }}
                standalone={true}
              />
            )}

            {currentPage === 'submit-requirements' && (
              <SubmitRequirementsPage
                user={user}
                onSignIn={handleSignIn}
                onSubmitted={refreshAll}
              />
            )}

            {currentPage === 'contact' && (
              <ContactPage
                user={user}
                onSignIn={handleSignIn}
                onSubmitted={refreshAll}
              />
            )}

            {currentPage === 'privacy-policy' && (
              <PrivacyPolicyPage onNavigate={handleNavigate} />
            )}

            {currentPage === 'vcs-admin' && (
              <AdminDashboard
                user={user}
                isAdmin={isAdmin}
                ownerTestRecordCount={ownerTestRecordCount}
                onCleanupOwnerTestRecords={handleCleanupOwnerTestRecords}
                justSignedOut={adminSignedOut}
                externalAuthError={authError}
                onClearExternalAuthError={() => setAuthError(null)}
                allCandidates={allCandidatesAdmin}
                allEmployers={allEmployersAdmin}
                allRequirements={allRequirementsAdmin}
                allInquiries={allInquiriesAdmin}
                allApplications={allApplicationsAdmin}
                allJobsAdmin={allJobsAdmin}
                allCatalogAndFeedJobs={rawMergedJobs}
                hiddenJobIds={hiddenJobIds}
                allReferrals={allReferralsAdmin}
                allRedemptions={allRedemptionsAdmin}
                allReferralCodes={allReferralCodesAdmin}
                allFirestoreJobs={firestoreJobs}
                ecosystemConfig={ecosystemConfig}
                ecosystemJobs={liveExternalJobs}
                ecosystemResumes={ecosystemResumes}
                ecosystemQueries={ecosystemQueries}
                syncLogs={syncLogsAdmin}
                onEcosystemConfigSaved={(cfg) => {
                  setEcosystemConfig(cfg);
                  try {
                    sessionStorage.setItem(
                      'jobsnath_eco_cfg_v1',
                      JSON.stringify({ ts: Date.now(), cfg })
                    );
                  } catch {
                    // Ignore sessionStorage errors
                  }
                }}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onNavigate={handleNavigate}
                onRefreshData={refreshAll}
              />
            )}
          </>
        )}
      </main>

      <Footer
        onNavigate={handleNavigate}
        onSelectLocation={handleSelectLocation}
      />

      <a
        href="https://www.vardhmanconsultancy.com"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-3 right-3 z-30 no-print inline-flex items-center gap-1.5 bg-neutral-950 hover:bg-neutral-900 text-neutral-100 border border-neutral-800 rounded-md px-2.5 py-1 text-[11px] font-medium shadow-md transition-colors"
      >
        <span className="w-1.5 h-1.5 rounded-sm bg-emerald-400 shrink-0" aria-hidden="true" />
        <span>Powered by Vardhman Consultancy Services</span>
      </a>

      <AuthModal
        isOpen={authModalState.open}
        initialRole={authModalState.role}
        onClose={() => setAuthModalState((prev) => ({ ...prev, open: false }))}
        onGoogleSignIn={handleSignIn}
        onNavigate={handleNavigate}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalShell />
    </ErrorBoundary>
  );
}
