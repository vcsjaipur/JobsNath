import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Building2,
  CheckCircle2,
  FileText,
  Gift,
  LogIn,
  LogOut,
  MessageCircle,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  COMPANY_INFO,
  INDIAN_MEDICAL_HUBS,
  MEDICAL_QUALIFICATIONS,
  MEDICAL_SPECIALTIES,
} from '../data/catalog';
import { db, handleFirestoreError, isOwnerEmail, OperationType, OWNER_NAME } from '../firebase';
import { syncClientQueryToEcosystem, syncJobToEcosystem } from '../lib/ecosystemSync';
import { notifyJobChangeToIndexNow } from '../lib/indexNow';
import { submitHospitalQueryToOpsPortal } from '../lib/opsPortalBridge';
import { JOBSNATH_PORTAL_TAGS, postToResumeGodamWebhook } from '../lib/resumeGodamApi';
import { attributeInboundReferral, ensureReferralIdentity, getInboundRefCode } from '../lib/referral';
import { formatExperienceRange, formatSalaryRange, sanitizeStr, validateEmail, validatePhone } from '../lib/validation';
import type {
  ApplicationStatus,
  EmployerProfile,
  EmploymentType,
  HospitalType,
  JobApplication,
  MedicalJob,
  PageRoute,
  RequirementRequest,
} from '../types';
import { DashboardReferralWidget } from './DashboardReferralWidget';

interface EmployerPortalProps {
  user: User | null;
  isAdmin?: boolean;
  employerProfile: EmployerProfile | null;
  employerJobs: MedicalJob[];
  employerApplications: JobApplication[];
  employerRequirements: RequirementRequest[];
  inboundRefCode?: string | null;
  onSignIn: () => Promise<void>;
  onOpenAuthModal: (role: 'jobseeker' | 'employer') => void;
  onSignOut: () => Promise<void>;
  onEmployerSaved: (profile: EmployerProfile) => void;
  onRefreshData: () => Promise<void>;
  onNavigate?: (page: PageRoute) => void;
}

const HOSPITAL_TYPES: HospitalType[] = [
  'Super-Specialty Hospital',
  'Multi-Specialty Hospital',
  'Medical College & Teaching Hospital',
  'Corporate Hospital Chain',
  'Trauma & Critical Care Center',
  'Specialty Clinic / IVF / Eye',
];

const EMPLOYMENT_TYPES: EmploymentType[] = [
  'Full-Time Consultant',
  'Medical Faculty',
  'Senior Resident',
  'Fellowship / Registrar',
  'Visiting / Locum',
];

export const EmployerPortal: React.FC<EmployerPortalProps> = ({
  user,
  isAdmin = false,
  employerProfile,
  employerJobs,
  employerApplications,
  employerRequirements,
  inboundRefCode,
  onSignIn,
  onOpenAuthModal,
  onSignOut,
  onEmployerSaved,
  onRefreshData,
  onNavigate,
}) => {
  const [tab, setTab] = useState<
    'post' | 'jobs' | 'applicants' | 'enquiries' | 'profile' | 'referral'
  >(employerProfile ? 'applicants' : 'profile');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inspectingApp, setInspectingApp] = useState<JobApplication | null>(null);

  // Hospital registration form state
  const [hospitalName, setHospitalName] = useState(employerProfile?.hospitalName || '');
  const [hospitalType, setHospitalType] = useState<HospitalType>(
    employerProfile?.hospitalType || 'Super-Specialty Hospital'
  );
  const [accreditation, setAccreditation] = useState(
    employerProfile?.accreditation || 'NABH Accredited'
  );
  const [city, setCity] = useState(employerProfile?.city || 'Jaipur');
  const [stateName, setStateName] = useState(employerProfile?.state || 'Rajasthan');
  const [bedCount, setBedCount] = useState<number>(employerProfile?.bedCount ?? 250);
  const [contactPerson, setContactPerson] = useState(
    employerProfile?.contactPerson || user?.displayName || ''
  );
  const [phone, setPhone] = useState(employerProfile?.phone || '');
  const [email, setEmail] = useState(employerProfile?.email || user?.email || '');

  // Post job form state
  const [jobTitle, setJobTitle] = useState('');
  const [jobSpecialty, setJobSpecialty] = useState<string>(MEDICAL_SPECIALTIES[0]);
  const [jobQualification, setJobQualification] = useState<string>(MEDICAL_QUALIFICATIONS[0]);
  const [jobCity, setJobCity] = useState(employerProfile?.city || 'Jaipur');
  const [jobState, setJobState] = useState(employerProfile?.state || 'Rajasthan');
  const [minExp, setMinExp] = useState<number>(3);
  const [maxExp, setMaxExp] = useState<number>(15);
  const [minSal, setMinSal] = useState<number>(30);
  const [maxSal, setMaxSal] = useState<number>(60);
  const [employmentType, setEmploymentType] = useState<EmploymentType>('Full-Time Consultant');
  const [jobDescription, setJobDescription] = useState('');

  // Edit existing job modal state (My Openings tab)
  const [editingJob, setEditingJob] = useState<MedicalJob | null>(null);
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [editJobForm, setEditJobForm] = useState({
    title: '',
    specialty: MEDICAL_SPECIALTIES[0] as string,
    qualification: MEDICAL_QUALIFICATIONS[0] as string,
    employmentType: 'Full-Time Consultant' as EmploymentType,
    city: 'Jaipur',
    state: 'Rajasthan',
    minExperience: 3,
    maxExperience: 15,
    minSalaryLpa: 30,
    maxSalaryLpa: 60,
    status: 'active' as 'active' | 'paused' | 'closed',
    description: '',
  });

  const isOwnerAccount = Boolean(user && (isAdmin || isOwnerEmail(user.email)));

  const handleSaveHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isOwnerAccount) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (hospitalName.trim().length < 2) {
      setErrorMsg('Please enter the Hospital or Medical College name.');
      return;
    }
    if (!validatePhone(phone)) {
      setErrorMsg('Please enter a valid 10–15 digit contact number.');
      return;
    }
    if (!validateEmail(email)) {
      setErrorMsg('Please enter a valid official hospital email address.');
      return;
    }

    setSaving(true);
    const path = `employers/${user.uid}`;
    const activeInboundRef =
      employerProfile?.referredByCode || inboundRefCode || getInboundRefCode() || '';
    try {
      const payload = {
        uid: user.uid,
        hospitalName: sanitizeStr(hospitalName, 160),
        hospitalType,
        accreditation: sanitizeStr(accreditation, 80),
        city: sanitizeStr(city, 80),
        state: sanitizeStr(stateName, 80),
        bedCount: Math.max(1, Math.min(10000, Number(bedCount) || 50)),
        contactPerson: sanitizeStr(contactPerson, 120),
        phone: sanitizeStr(phone, 20),
        email: sanitizeStr(email, 160),
        verificationStatus: employerProfile?.verificationStatus || ('pending' as const),
        ...(activeInboundRef ? { referredByCode: activeInboundRef } : {}),
        ...(employerProfile?.adminComment ? { adminComment: employerProfile.adminComment } : {}),
        ...(employerProfile?.adminReply ? { adminReply: employerProfile.adminReply } : {}),
        ...(employerProfile?.adminRepliedAt ? { adminRepliedAt: employerProfile.adminRepliedAt } : {}),
        ...JOBSNATH_PORTAL_TAGS,
        createdAt: employerProfile?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'employers', user.uid), payload);

      const syncEmployerMirrors = async () => {
        try {
          const [usrSnap, qrySnap] = await Promise.all([
            getDoc(doc(db, 'users', user.uid)).catch(() => null),
            getDoc(doc(db, 'client_queries', `emp_${user.uid}`)).catch(() => null),
          ]);
          const usrCreatedAt =
            usrSnap && usrSnap.exists()
              ? usrSnap.data().createdAt || serverTimestamp()
              : serverTimestamp();
          const qryCreatedAt =
            qrySnap && qrySnap.exists()
              ? qrySnap.data().createdAt || serverTimestamp()
              : serverTimestamp();

          await Promise.all([
            setDoc(doc(db, 'users', user.uid), {
              uid: user.uid,
              role: 'employer',
              displayName: payload.hospitalName,
              email: payload.email,
              phone: payload.phone,
              city: payload.city,
              ...JOBSNATH_PORTAL_TAGS,
              createdAt: usrCreatedAt,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
            setDoc(doc(db, 'client_queries', `emp_${user.uid}`), {
              createdByUid: user.uid,
              name: `${payload.hospitalName} (${payload.contactPerson})`,
              email: payload.email,
              phone: payload.phone,
              subject: `Hospital Registration · ${payload.hospitalType} (${payload.bedCount} beds)`,
              message: `City: ${payload.city}, ${payload.state} | Accreditation: ${payload.accreditation}. Registered via JobsNath.com Employer Portal.`,
              ...JOBSNATH_PORTAL_TAGS,
              createdAt: qryCreatedAt,
            }).catch(() => undefined),
          ]);
        } catch {
          // Non-blocking mirror sync
        }
      };

      await Promise.all([
        syncEmployerMirrors(),
        postToResumeGodamWebhook('hospital_query', {
          queryType: 'employer_registration',
          uid: user.uid,
          hospitalName: payload.hospitalName,
          hospitalType: payload.hospitalType,
          contactPerson: payload.contactPerson,
          phone: payload.phone,
          email: payload.email,
          city: payload.city,
          state: payload.state,
          bedCount: payload.bedCount,
          accreditation: payload.accreditation,
        }).catch(() => false),
        syncClientQueryToEcosystem({
          uid: user.uid,
          queryId: `emp_${user.uid}`,
          queryType: 'employer_registration',
          organizationName: payload.hospitalName,
          contactName: payload.contactPerson,
          phone: payload.phone,
          email: payload.email,
          city: `${payload.city}, ${payload.state}`,
          subjectOrSpecialty: `${payload.hospitalType} (${payload.bedCount} beds)`,
          notes: `Accreditation: ${payload.accreditation}. Registered via JobsNath.com Employer Portal.`,
        }),
        submitHospitalQueryToOpsPortal({
          companyName: payload.hospitalName,
          hospitalType: payload.hospitalType,
          contactPerson: payload.contactPerson,
          mobile: payload.phone,
          email: payload.email,
          location: `${payload.city}, ${payload.state}`,
          positionRequired: `Hospital Registration (${payload.bedCount} beds, ${payload.accreditation})`,
          openingsCount: 1,
          leadType: 'employer_registration',
          message: `Accreditation: ${payload.accreditation}. Registered via JobsNath.com Employer Portal.`,
        }).catch(() => ''),
      ]);

      await ensureReferralIdentity({
        uid: user.uid,
        role: 'employer',
        displayName: payload.hospitalName,
        city: payload.city,
        state: payload.state,
      });

      if (activeInboundRef) {
        await attributeInboundReferral({
          inboundCode: activeInboundRef,
          referredUid: user.uid,
          referredName: payload.hospitalName,
          referredPhone: payload.phone,
          referredCity: payload.city,
          referredType: 'hospital',
        });
      }

      onEmployerSaved({
        ...payload,
        createdAt: employerProfile?.createdAt || null,
        updatedAt: null,
      });
      setStatusMsg('Hospital profile registered. You can now post doctor vacancies.');
      setTab('post');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSaving(false);
    }
  };

  const handlePostJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !employerProfile) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (jobTitle.trim().length < 4) {
      setErrorMsg('Job title must be at least 4 characters.');
      return;
    }
    if (jobDescription.trim().length < 20) {
      setErrorMsg('Please enter a clinical job description (minimum 20 characters).');
      return;
    }
    if (maxExp < minExp || maxSal < minSal) {
      setErrorMsg('Maximum experience/salary must be greater than or equal to minimum.');
      return;
    }

    setSaving(true);
    const path = 'jobs';
    try {
      const jobPayload = {
        employerId: user.uid,
        hospitalName: employerProfile.hospitalName,
        hospitalType: employerProfile.hospitalType,
        accreditation: employerProfile.accreditation,
        title: sanitizeStr(jobTitle, 160),
        specialty: sanitizeStr(jobSpecialty, 80),
        qualification: sanitizeStr(jobQualification, 100),
        city: sanitizeStr(jobCity, 80),
        state: sanitizeStr(jobState, 80),
        minExperience: Math.max(0, Math.min(50, Number(minExp) || 0)),
        maxExperience: Math.max(0, Math.min(60, Number(maxExp) || 1)),
        minSalaryLpa: Math.max(1, Math.min(400, Number(minSal) || 12)),
        maxSalaryLpa: Math.max(1, Math.min(500, Number(maxSal) || 24)),
        employmentType,
        description: sanitizeStr(jobDescription, 6000),
        status: 'active' as const,
        targetPortal: 'jobsnath' as const,
        ...JOBSNATH_PORTAL_TAGS,
      };
      const jobRef = await addDoc(collection(db, 'jobs'), {
        ...jobPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const [ecoJobRes] = await Promise.all([
        syncJobToEcosystem({
          uid: user.uid,
          jobId: jobRef.id,
          job: jobPayload,
        }),
        postToResumeGodamWebhook('hospital_requirement', {
          jobId: jobRef.id,
          ...jobPayload,
        }).catch(() => false),
        submitHospitalQueryToOpsPortal({
          companyName: employerProfile.hospitalName,
          hospitalType: employerProfile.hospitalType,
          contactPerson: employerProfile.contactPerson,
          mobile: employerProfile.phone,
          email: employerProfile.email,
          location: `${jobPayload.city}, ${jobPayload.state}`,
          positionRequired: `${jobPayload.title} (${jobPayload.specialty} · ${jobPayload.qualification})`,
          openingsCount: 1,
          ctcBudget: `₹${jobPayload.minSalaryLpa}L – ₹${jobPayload.maxSalaryLpa}L / yr`,
          leadType: 'employer_job',
          message: `${jobPayload.employmentType} | Exp: ${jobPayload.minExperience}-${jobPayload.maxExperience} yrs | ${jobPayload.description}`,
        }).catch(() => ''),
      ]);
      notifyJobChangeToIndexNow(jobRef.id);
      setJobTitle('');
      setJobDescription('');
      setStatusMsg(
        ecoJobRes.synced
          ? 'Doctor vacancy published live to JobsNath.com AND synced immediately to Resume Godam, CRM & JobsNia.com!'
          : 'Doctor vacancy published live to JobsNath.'
      );
      await onRefreshData();
      setTab('jobs');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSaving(false);
    }
  };

  const openEditJobModal = (job: MedicalJob) => {
    setEditModalError(null);
    setErrorMsg(null);
    setStatusMsg(null);
    setEditingJob(job);
    setEditJobForm({
      title: job.title || '',
      specialty: job.specialty || MEDICAL_SPECIALTIES[0],
      qualification: job.qualification || MEDICAL_QUALIFICATIONS[0],
      employmentType:
        EMPLOYMENT_TYPES.find((t) => t === job.employmentType) || 'Full-Time Consultant',
      city: job.city || 'Jaipur',
      state: job.state || 'Rajasthan',
      minExperience: Number.isFinite(job.minExperience) ? job.minExperience : 2,
      maxExperience: Number.isFinite(job.maxExperience) ? job.maxExperience : 12,
      minSalaryLpa: Number.isFinite(job.minSalaryLpa) ? Math.max(1, job.minSalaryLpa) : 20,
      maxSalaryLpa: Number.isFinite(job.maxSalaryLpa) ? Math.max(1, job.maxSalaryLpa) : 50,
      status: job.status || 'active',
      description: job.description || job.jdSummary || '',
    });
  };

  const handleSaveEditedJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingJob) return;
    setEditModalError(null);

    const title = sanitizeStr(editJobForm.title, 160);
    const specialty = sanitizeStr(editJobForm.specialty, 80);
    const qualification = sanitizeStr(editJobForm.qualification, 100);
    const city = sanitizeStr(editJobForm.city, 80);
    const state = sanitizeStr(editJobForm.state, 80);
    const description = sanitizeStr(editJobForm.description, 6000);

    if (title.length < 4) {
      setEditModalError('Job title must be at least 4 characters.');
      return;
    }
    if (specialty.length < 2 || qualification.length < 2 || city.length < 2 || state.length < 2) {
      setEditModalError('Specialty, Qualification, City, and State must each be at least 2 characters.');
      return;
    }
    if (description.length < 20) {
      setEditModalError('Please enter a clinical job description (minimum 20 characters).');
      return;
    }

    const minExperience = Math.max(0, Math.min(50, Number(editJobForm.minExperience) || 0));
    const maxExperience = Math.max(minExperience, Math.min(60, Number(editJobForm.maxExperience) || minExperience));
    const minSalaryLpa = Math.max(1, Math.min(400, Number(editJobForm.minSalaryLpa) || 12));
    const maxSalaryLpa = Math.max(minSalaryLpa, Math.min(500, Number(editJobForm.maxSalaryLpa) || minSalaryLpa));

    setSaving(true);
    try {
      const updates = {
        title,
        specialty,
        qualification,
        city,
        state,
        minExperience,
        maxExperience,
        minSalaryLpa,
        maxSalaryLpa,
        employmentType: editJobForm.employmentType,
        description,
        status: editJobForm.status,
        targetPortal: editingJob.targetPortal || ('jobsnath' as const),
        ...JOBSNATH_PORTAL_TAGS,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'jobs', editingJob.id), updates);
      await syncJobToEcosystem({
        uid: user.uid,
        jobId: editingJob.id,
        job: { ...editingJob, ...updates },
      }).catch(() => undefined);
      notifyJobChangeToIndexNow(editingJob.id);
      setEditingJob(null);
      setStatusMsg(`Opening "${title}" updated successfully.`);
      await onRefreshData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update opening.';
      setEditModalError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleJobStatus = async (job: MedicalJob, nextStatus: 'active' | 'paused' | 'closed') => {
    const path = `jobs/${job.id}`;
    try {
      await updateDoc(doc(db, 'jobs', job.id), {
        status: nextStatus,
        targetPortal: job.targetPortal || ('jobsnath' as const),
        ...JOBSNATH_PORTAL_TAGS,
        updatedAt: serverTimestamp(),
      });
      if (user) {
        await syncJobToEcosystem({
          uid: user.uid,
          jobId: job.id,
          job: { ...job, status: nextStatus },
        });
      }
      notifyJobChangeToIndexNow(job.id);
      await onRefreshData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleUpdateApplicationStatus = async (app: JobApplication, nextStatus: ApplicationStatus) => {
    const path = `applications/${app.id}`;
    try {
      await updateDoc(doc(db, 'applications', app.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setInspectingApp(null);
      await onRefreshData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-6 mb-8">
        <div>
          <p className="text-xs font-semibold text-[#0B4F8C] mb-1">
            Hospitals &amp; Medical Colleges · JobsNath
          </p>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
            Hospital ke Liye Doctor Hire Karo — Jobs Post Karo
          </h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            Apna hospital register karo, doctor vacancy post karo, aur checked doctor profiles dekho.
          </p>
        </div>

        {user ? (
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-sm font-semibold text-slate-900">
                {isOwnerAccount
                  ? `Owner: ${OWNER_NAME}`
                  : employerProfile?.hospitalName || user.displayName || user.email}
              </p>
              <p className="text-xs text-slate-500">
                {isOwnerAccount
                  ? `${user.email} · Owner Admin`
                  : employerProfile
                    ? `${employerProfile.city} · ${employerProfile.accreditation}`
                    : 'Complete Hospital Registration'}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenAuthModal('employer')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Sign In as Employer
          </button>
        )}
      </div>

      {!user ? (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900">
                Hospital hiring ke liye seedhe baat karni hai?
              </p>
              <p className="text-xs text-slate-600">
                Login se pehle hi apni doctor requirement WhatsApp par bhej sakte ho.
              </p>
            </div>
            <a
              href={`https://wa.me/91${COMPANY_INFO.mobileRaw}?text=${encodeURIComponent(
                'Namaste JobsNath, mujhe hospital ke liye doctor hire karna hai.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold rounded-lg whitespace-nowrap shrink-0 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp par baat karo
            </a>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-8 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-4">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Rajasthan ke Hospitalo ke Liye Doctor Hiring
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Rajasthan ke hospitalo ke liye doctor, aur doctoro ke liye Rajasthan me job. Sign in
                to post vacancies and review checked doctor resumes.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="font-display text-lg font-bold text-slate-900">Hospitals &amp; Clinics</p>
                  <p className="text-xs text-slate-600">Direct Doctor Hiring</p>
                </div>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="font-display text-lg font-bold text-slate-900">With CV</p>
                  <p className="text-xs text-slate-600">Doctor Applications With Resume</p>
                </div>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="font-display text-lg font-bold text-slate-900 tabular-nums">Since 2012</p>
                  <p className="text-xs text-slate-600">Jaipur, Rajasthan</p>
                </div>
              </div>
              <div className="pt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('employer')}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In as Employer (Phone / Password / OTP)
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-5 py-3 border border-slate-300 bg-white text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Continue with Google
                </button>
              </div>
            </div>
            <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3">
              <Building2 className="w-6 h-6 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Need Doctor Hiring Support?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Our Jaipur, Rajasthan team helps with specialist doctor and medical college faculty
                hiring. Call {COMPANY_INFO.mobile} directly for urgent jobs.
              </p>
            </div>
          </div>
        </div>
      ) : isOwnerAccount ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B4F8C]/10 border border-[#0B4F8C]/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-[#0B4F8C]" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F8C]">
                Owner Account Protected
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Owner: {OWNER_NAME} ({user.email})
              </h2>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            This email ID is permanently locked as the <strong>Owner &amp; Master Admin</strong> of JobsNath.com. It cannot be converted into an Employer account.
          </p>
          <p className="text-xs text-slate-500">
            To test the website as an Employer, sign out first and log in with a different email address (or open an incognito window).
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('vcs-admin')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
              >
                Open Owner Admin Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-slate-300 bg-white text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out to Test as Employer
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Active Job Postings</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {employerJobs.filter((j) => j.status === 'active').length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total Doctor Applicants</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {employerApplications.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Shortlisted / Offered</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#0F766E] tabular-nums">
                {
                  employerApplications.filter((a) =>
                    ['shortlisted', 'interview_scheduled', 'offered'].includes(a.status)
                  ).length
                }
              </p>
            </div>
          </div>

          {/* Workspace Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setTab('applicants')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'applicants' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Applicant List ({employerApplications.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('jobs')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'jobs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Openings ({employerJobs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('post')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'post' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Post Doctor Vacancy
            </button>
            <button
              type="button"
              onClick={() => setTab('enquiries')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'enquiries' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Submitted Enquiries ({employerRequirements.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('profile')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'profile' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hospital Profile
            </button>
            <button
              type="button"
              onClick={() => setTab('referral')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'referral' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Gift className="w-3.5 h-3.5 text-amber-500" />
              Refer & Earn (1,000 Pts)
            </button>
          </div>

          {statusMsg && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
          {employerProfile?.adminReply && (
            <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-slate-900 flex items-start gap-3">
              <MessageSquare className="w-5 h-5 text-[#0B4F8C] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-[#0B4F8C] uppercase tracking-wider text-[11px]">
                  Official Message from JobsNath Admin Desk
                </p>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">
                  {employerProfile.adminReply}
                </p>
              </div>
            </div>
          )}
          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {errorMsg}
            </div>
          )}

          {/* Tab: Hospital Profile Registration */}
          {tab === 'profile' && (
            <form
              onSubmit={handleSaveHospital}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl"
            >
              <h2 className="font-display text-xl font-bold text-slate-900">
                Hospital / Medical Institution Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Hospital / Medical College Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={hospitalName}
                    onChange={(e) => setHospitalName(e.target.value)}
                    placeholder="Eternal Heart & Super-Specialty Hospital"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Institution Category *
                  </label>
                  <select
                    value={hospitalType}
                    onChange={(e) => setHospitalType(e.target.value as HospitalType)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {HOSPITAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Accreditation (NABH / NABL / NMC) *
                  </label>
                  <input
                    type="text"
                    required
                    value={accreditation}
                    onChange={(e) => setAccreditation(e.target.value)}
                    placeholder="NABH Accredited"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">City *</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">State *</label>
                  <input
                    type="text"
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Bed Capacity *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={bedCount}
                    onChange={(e) => setBedCount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Medical Director / HR Contact *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Official Contact Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Apna mobile number likho"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Official Recruitment Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving Hospital Profile...' : 'Save Hospital Registration'}
              </button>
            </form>
          )}

          {/* Tab: Post Job */}
          {tab === 'post' && (
            !employerProfile ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <p className="text-sm text-slate-700 font-medium">
                  Please register your Hospital Profile first before posting doctor openings.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="mt-4 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Complete Hospital Profile
                </button>
              </div>
            ) : (
              <form
                onSubmit={handlePostJob}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl"
              >
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Post Specialist Doctor Vacancy ({employerProfile.hospitalName})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Position Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="Senior Consultant – Interventional Cardiology"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Specialty *
                    </label>
                    <select
                      value={jobSpecialty}
                      onChange={(e) => setJobSpecialty(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {MEDICAL_SPECIALTIES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Required Qualification *
                    </label>
                    <select
                      value={jobQualification}
                      onChange={(e) => setJobQualification(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {MEDICAL_QUALIFICATIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Engagement Type *
                    </label>
                    <select
                      value={employmentType}
                      onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {EMPLOYMENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Job City *
                    </label>
                    <select
                      value={jobCity}
                      onChange={(e) => setJobCity(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {INDIAN_MEDICAL_HUBS.filter((c) => !c.startsWith('Pan India')).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      State *
                    </label>
                    <input
                      type="text"
                      required
                      value={jobState}
                      onChange={(e) => setJobState(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Min Exp (Yrs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={minExp}
                        onChange={(e) => setMinExp(Number(e.target.value))}
                        className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Max Exp (Yrs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={maxExp}
                        onChange={(e) => setMaxExp(Number(e.target.value))}
                        className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Min Salary (LPA ₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={400}
                        value={minSal}
                        onChange={(e) => setMinSal(Number(e.target.value))}
                        className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Max Salary (LPA ₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={maxSal}
                        onChange={(e) => setMaxSal(Number(e.target.value))}
                        className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Clinical Responsibilities, OT / Cath Lab / ICU Details *
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={jobDescription}
                      onChange={(e) => setJobDescription(e.target.value)}
                      placeholder="Describe clinical department capacity, shift schedule, registrar support, and compensation model..."
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Publishing Opening...' : 'Publish Live Opening'}
                </button>
              </form>
            )
          )}

          {/* Tab: Posted Jobs */}
          {tab === 'jobs' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {employerJobs.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm text-slate-600">No vacancies posted yet.</p>
                  <button
                    type="button"
                    onClick={() => setTab('post')}
                    className="mt-4 px-5 py-2 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Post First Vacancy
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-4">Role & Specialty</th>
                        <th className="py-3.5 px-4">Location</th>
                        <th className="py-3.5 px-4 text-right">Experience</th>
                        <th className="py-3.5 px-4 text-right">Package</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {employerJobs.map((job) => (
                        <tr key={job.id} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900">{job.title}</p>
                            <p className="text-xs text-slate-500">
                              {job.specialty} · {job.qualification}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">
                            {job.city}, {job.state}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                            {formatExperienceRange(job.minExperience, job.maxExperience)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                            {formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa)}
                          </td>
                          <td className="py-3.5 px-4 capitalize font-medium text-xs">
                            {job.status}
                          </td>
                          <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditJobModal(job)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded hover:bg-slate-50 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            {job.status !== 'active' && (
                              <button
                                type="button"
                                onClick={() => handleToggleJobStatus(job, 'active')}
                                className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                              >
                                Activate
                              </button>
                            )}
                            {job.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => handleToggleJobStatus(job, 'paused')}
                                className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                              >
                                Pause
                              </button>
                            )}
                            {job.status !== 'closed' && (
                              <button
                                type="button"
                                onClick={() => handleToggleJobStatus(job, 'closed')}
                                className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                              >
                                Close
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab: Applicant List */}
          {tab === 'applicants' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {employerApplications.length === 0 ? (
                <div className="p-10 text-center">
                  <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    No Doctor Applications Received Yet
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                    Once doctors apply to your active openings with their attached resumes, their
                    match scores and NMC credentials will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-4">Doctor & NMC Reg.</th>
                        <th className="py-3.5 px-4">Applied Role</th>
                        <th className="py-3.5 px-4 text-right">Match</th>
                        <th className="py-3.5 px-4">NMC Audit</th>
                        <th className="py-3.5 px-4">Stage</th>
                        <th className="py-3.5 px-4 text-right">Inspect CV</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {employerApplications.map((app) => (
                        <tr key={app.id} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900">{app.candidateName}</p>
                            <p className="text-xs text-slate-500 font-mono">
                              {app.qualification} · {app.nmcRegNo}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">{app.jobTitle}</td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0B4F8C] tabular-nums">
                            {app.matchScore}%
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium capitalize">
                            {app.nmcVerificationStatus === 'verified' ? (
                              <span className="text-[#0F766E] font-semibold">NMC Verified</span>
                            ) : (
                              <span className="text-amber-700">{app.nmcVerificationStatus}</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium capitalize text-slate-800">
                            {app.status.replace('_', ' ')}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setInspectingApp(app)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Review Resume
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

          {/* Tab: Submitted Hospital Enquiries */}
          {tab === 'enquiries' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {employerRequirements.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm text-slate-600">
                    No hiring requirements submitted from this account yet.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Organization</th>
                        <th className="py-3 px-4">Specialty & Positions</th>
                        <th className="py-3 px-4">City</th>
                        <th className="py-3 px-4">Timeline</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {employerRequirements.map((req) => (
                        <tr key={req.id}>
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {req.organizationName}
                            {req.adminReply && (
                              <p className="mt-1.5 p-2 rounded bg-sky-50 border border-sky-200 text-xs font-normal text-slate-800 whitespace-pre-line">
                                <strong className="text-[#0B4F8C]">Admin Reply:</strong> {req.adminReply}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {req.specialtyNeeded} ({req.positionsCount} pos.)
                          </td>
                          <td className="py-3 px-4 text-xs">{req.city}</td>
                          <td className="py-3 px-4 text-xs">{req.urgency}</td>
                          <td className="py-3 px-4 text-xs font-semibold capitalize">
                            {req.status.replace('_', ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab: Hospital Referral Hub */}
          {tab === 'referral' && (
            <DashboardReferralWidget
              user={user}
              role="employer"
              displayName={employerProfile?.hospitalName || user.displayName || 'Hospital Partner'}
              city={employerProfile?.city || 'Jaipur'}
              state={employerProfile?.state || 'Rajasthan'}
              onNavigate={onNavigate}
            />
          )}
        </div>
      )}

      {/* Inspect Candidate Resume Modal */}
      {inspectingApp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  {inspectingApp.candidateName}
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {inspectingApp.qualification} · {inspectingApp.specialty} · NMC:{' '}
                  <span className="font-mono">{inspectingApp.nmcRegNo}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingApp(null)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close resume drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg">
                <span className="text-slate-500 block">Match Score</span>
                <span className="font-mono font-bold text-[#0B4F8C] text-base tabular-nums">
                  {inspectingApp.matchScore}%
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg">
                <span className="text-slate-500 block">Experience</span>
                <span className="font-mono font-bold text-slate-900 text-base tabular-nums">
                  {inspectingApp.experienceYears} yrs
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg">
                <span className="text-slate-500 block">City</span>
                <span className="font-semibold text-slate-900">{inspectingApp.currentCity}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg">
                <span className="text-slate-500 block">Phone</span>
                <span className="font-mono text-slate-900">{inspectingApp.candidatePhone}</span>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Attached Resume ({inspectingApp.resumeFileName})
              </h4>
              <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                {inspectingApp.resumeSummaryText}
              </pre>
            </div>

            {inspectingApp.coverNote && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Candidate Cover Note
                </h4>
                <p className="text-sm text-slate-700">{inspectingApp.coverNote}</p>
              </div>
            )}

            {!['offered', 'rejected'].includes(inspectingApp.status) && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => handleUpdateApplicationStatus(inspectingApp, 'shortlisted')}
                  className="px-4 py-2 text-xs font-semibold bg-sky-50 text-[#0B4F8C] rounded-lg hover:bg-sky-100 cursor-pointer"
                >
                  Shortlist Candidate
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateApplicationStatus(inspectingApp, 'interview_scheduled')
                  }
                  className="px-4 py-2 text-xs font-semibold bg-amber-50 text-amber-800 rounded-lg hover:bg-amber-100 cursor-pointer"
                >
                  Schedule Interview
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateApplicationStatus(inspectingApp, 'offered')}
                  className="px-4 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                >
                  Extend Offer
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateApplicationStatus(inspectingApp, 'rejected')}
                  className="px-4 py-2 text-xs font-semibold bg-red-50 text-red-700 rounded-lg hover:bg-red-100 cursor-pointer"
                >
                  Not Selected
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Existing Job Modal */}
      {editingJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedJob}
            className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0B4F8C]">Edit Hospital Vacancy</p>
                <h3 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {editingJob.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingJob(null)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close edit opening modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Position Title *</label>
                <input
                  type="text"
                  required
                  value={editJobForm.title}
                  onChange={(e) => setEditJobForm((p) => ({ ...p, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Specialty *</label>
                <input
                  type="text"
                  required
                  list="emp-edit-specialty-list"
                  value={editJobForm.specialty}
                  onChange={(e) => setEditJobForm((p) => ({ ...p, specialty: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="emp-edit-specialty-list">
                  {MEDICAL_SPECIALTIES.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Qualification *</label>
                <input
                  type="text"
                  required
                  list="emp-edit-qual-list"
                  value={editJobForm.qualification}
                  onChange={(e) => setEditJobForm((p) => ({ ...p, qualification: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="emp-edit-qual-list">
                  {MEDICAL_QUALIFICATIONS.map((q) => (
                    <option key={q} value={q} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Engagement Type *</label>
                <select
                  value={editJobForm.employmentType}
                  onChange={(e) =>
                    setEditJobForm((p) => ({
                      ...p,
                      employmentType: e.target.value as EmploymentType,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Status *</label>
                <select
                  value={editJobForm.status}
                  onChange={(e) =>
                    setEditJobForm((p) => ({
                      ...p,
                      status: e.target.value as 'active' | 'paused' | 'closed',
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">City *</label>
                <input
                  type="text"
                  required
                  list="emp-edit-city-list"
                  value={editJobForm.city}
                  onChange={(e) => setEditJobForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="emp-edit-city-list">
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
                  value={editJobForm.state}
                  onChange={(e) => setEditJobForm((p) => ({ ...p, state: e.target.value }))}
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
                    value={editJobForm.minExperience}
                    onChange={(e) =>
                      setEditJobForm((p) => ({ ...p, minExperience: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Exp (Yrs)</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={editJobForm.maxExperience}
                    onChange={(e) =>
                      setEditJobForm((p) => ({ ...p, maxExperience: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Salary (LPA ₹)</label>
                  <input
                    type="number"
                    min={1}
                    max={400}
                    value={editJobForm.minSalaryLpa}
                    onChange={(e) =>
                      setEditJobForm((p) => ({ ...p, minSalaryLpa: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Salary (LPA ₹)</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={editJobForm.maxSalaryLpa}
                    onChange={(e) =>
                      setEditJobForm((p) => ({ ...p, maxSalaryLpa: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Clinical Description *
                </label>
                <textarea
                  rows={4}
                  required
                  value={editJobForm.description}
                  onChange={(e) => setEditJobForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {editModalError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-900">
                {editModalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingJob(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving Changes...' : 'Save Vacancy Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
