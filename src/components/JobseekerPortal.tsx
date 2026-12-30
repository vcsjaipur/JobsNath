import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  Gift,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { COMPANY_INFO } from '../data/catalog';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, isOwnerEmail, OperationType, OWNER_NAME } from '../firebase';
import { syncCandidateResumeToEcosystem } from '../lib/ecosystemSync';
import { submitDoctorApplicationToOpsPortal } from '../lib/opsPortalBridge';
import { JOBSNATH_PORTAL_TAGS, postToResumeGodamWebhook } from '../lib/resumeGodamApi';
import { attributeInboundReferral, ensureReferralIdentity, getInboundRefCode } from '../lib/referral';
import { getSavedJobIds, subscribeSavedJobIds, toggleSavedJobId } from '../lib/savedJobs';
import {
  compressPortraitImage,
  computeCandidateCompletion,
  formatSalaryRange,
} from '../lib/validation';
import type { CandidateProfile, JobApplication, MedicalJob, PageRoute } from '../types';
import { DashboardReferralWidget } from './DashboardReferralWidget';
import { ResumeBuilderView, type ResumeDraft } from './ResumeBuilderView';

interface JobseekerPortalProps {
  user: User | null;
  isAdmin?: boolean;
  candidateProfile: CandidateProfile | null;
  applications: JobApplication[];
  jobs?: MedicalJob[];
  inboundRefCode?: string | null;
  onSignIn: () => Promise<void>;
  onOpenAuthModal: (role: 'jobseeker' | 'employer') => void;
  onSignOut: () => Promise<void>;
  onProfileSaved: (profile: CandidateProfile) => void;
  onNavigate: (page: PageRoute) => void;
  onOpenJobInBoard?: (job: MedicalJob) => void;
}

const STATUS_LABELS: Record<JobApplication['status'], { label: string; style: string; stepIndex: number }> = {
  submitted: { label: 'Submitted', style: 'text-slate-700 bg-slate-100', stepIndex: 1 },
  shortlisted: { label: 'Shortlisted', style: 'text-sky-800 bg-sky-50', stepIndex: 2 },
  interview_scheduled: { label: 'Interview Scheduled', style: 'text-amber-800 bg-amber-50', stepIndex: 3 },
  offered: { label: 'Offer Extended', style: 'text-emerald-800 bg-emerald-50', stepIndex: 4 },
  rejected: { label: 'Not Selected', style: 'text-red-800 bg-red-50', stepIndex: 0 },
};

const PIPELINE_STEPS = ['Applied', 'Shortlisted', 'Interview', 'Offer'] as const;

export const JobseekerPortal: React.FC<JobseekerPortalProps> = ({
  user,
  isAdmin = false,
  candidateProfile,
  applications,
  jobs = [],
  inboundRefCode,
  onSignIn,
  onOpenAuthModal,
  onSignOut,
  onProfileSaved,
  onNavigate,
  onOpenJobInBoard,
}) => {
  const [saving, setSaving] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'resume' | 'applications' | 'saved' | 'referral'>('resume');
  const [savedJobIds, setSavedJobIds] = useState<string[]>(() => getSavedJobIds());

  useEffect(() => subscribeSavedJobIds(setSavedJobIds), []);

  const savedJobsList = useMemo(
    () =>
      savedJobIds
        .map((id) => jobs.find((j) => j.id === id))
        .filter((j): j is MedicalJob => Boolean(j)),
    [savedJobIds, jobs]
  );

  const isOwnerAccount = Boolean(user && (isAdmin || isOwnerEmail(user.email)));

  const handleSaveProfile = async (draft: ResumeDraft) => {
    if (!user || isOwnerAccount) return;
    setSaving(true);
    const path = `candidates/${user.uid}`;
    const activeInboundRef =
      candidateProfile?.referredByCode || inboundRefCode || getInboundRefCode() || '';
    try {
      const payload = {
        uid: user.uid,
        fullName: draft.fullName,
        fatherName: draft.fatherName,
        email: draft.email,
        phone: draft.phone,
        dateOfBirth: draft.dateOfBirth,
        gender: draft.gender,
        maritalStatus: draft.maritalStatus,
        fullAddress: draft.fullAddress,
        pinCode: draft.pinCode,
        specialty: draft.specialty,
        qualification: draft.qualification,
        academicDegrees: draft.academicDegrees,
        nmcRegNo: draft.nmcRegNo,
        nmcCouncil: draft.nmcCouncil,
        nmcVerificationStatus: 'pending' as const,
        experienceYears: draft.experienceYears,
        currentEmployer: draft.currentEmployer,
        previousEmployers: draft.previousEmployers,
        currentCity: draft.currentCity,
        preferredCities: draft.preferredCities,
        currentCtcLpa: draft.currentCtcLpa,
        expectedCtcLpa: draft.expectedCtcLpa,
        noticePeriod: draft.noticePeriod,
        profileHeadline: draft.profileHeadline,
        hobbies: draft.hobbies,
        languagesKnown: draft.languagesKnown,
        photoDataUrl: draft.photoDataUrl,
        completionPercent: draft.completionPercent,
        hasResume: true,
        resumeType: draft.resumeType,
        resumeFileName: draft.resumeFileName,
        resumeSummaryText: draft.resumeSummaryText,
        skillsSummary: draft.skillsSummary,
        educationSummary: draft.educationSummary,
        experienceSummary: draft.experienceSummary,
        publicationsSummary: draft.publicationsSummary,
        ...(activeInboundRef ? { referredByCode: activeInboundRef } : {}),
        ...(candidateProfile?.adminComment ? { adminComment: candidateProfile.adminComment } : {}),
        ...(candidateProfile?.adminReply ? { adminReply: candidateProfile.adminReply } : {}),
        ...(candidateProfile?.adminRepliedAt ? { adminRepliedAt: candidateProfile.adminRepliedAt } : {}),
        ...JOBSNATH_PORTAL_TAGS,
        createdAt: candidateProfile?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'candidates', user.uid), payload);

      const syncMirrors = async () => {
        try {
          const [rgSnap, usrSnap] = await Promise.all([
            getDoc(doc(db, 'resume_godam', user.uid)).catch(() => null),
            getDoc(doc(db, 'users', user.uid)).catch(() => null),
          ]);
          const rgCreatedAt =
            rgSnap && rgSnap.exists()
              ? rgSnap.data().createdAt || serverTimestamp()
              : serverTimestamp();
          const usrCreatedAt =
            usrSnap && usrSnap.exists()
              ? usrSnap.data().createdAt || serverTimestamp()
              : serverTimestamp();

          await Promise.all([
            setDoc(doc(db, 'resume_godam', user.uid), {
              uid: user.uid,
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
              ...JOBSNATH_PORTAL_TAGS,
              createdAt: rgCreatedAt,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
            setDoc(doc(db, 'users', user.uid), {
              uid: user.uid,
              role: 'candidate',
              displayName: draft.fullName,
              email: draft.email,
              phone: draft.phone,
              city: draft.currentCity,
              ...JOBSNATH_PORTAL_TAGS,
              createdAt: usrCreatedAt,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          ]);
        } catch {
          // Non-blocking mirror sync
        }
      };

      const { createdAt: _c, updatedAt: _u, ...syncableProfile } = payload;
      const [ecoRes] = await Promise.all([
        syncCandidateResumeToEcosystem({
          uid: user.uid,
          profile: syncableProfile,
        }),
        syncMirrors(),
        postToResumeGodamWebhook('doctor_resume', {
          ...syncableProfile,
          resumeFile: draft.resumeFile || null,
        }).catch(() => false),
        submitDoctorApplicationToOpsPortal({
          appliedPosition:
            draft.profileHeadline || `${draft.specialty} Doctor Profile (JobsNath Registration)`,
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
          careerSummary: [draft.educationSummary, draft.experienceSummary, draft.publicationsSummary]
            .filter(Boolean)
            .join('\n\n'),
          resumeFile: draft.resumeFile || null,
          resumeText: draft.resumeSummaryText,
          leadType: 'candidate_registration',
          message: `Doctor Dashboard Profile & CV (${draft.completionPercent}% complete) · Council: ${draft.nmcCouncil}`,
        }).catch(() => ''),
      ]);
      if (ecoRes.synced) {
        setPhotoMsg('Profile & Resume saved + synced immediately to Resume Godam, CRM & JobsNia.com.');
      }

      await ensureReferralIdentity({
        uid: user.uid,
        role: 'candidate',
        displayName: draft.fullName,
        city: draft.currentCity,
        state: 'Rajasthan',
        photoDataUrl: draft.photoDataUrl,
      });

      if (activeInboundRef) {
        const refRes = await attributeInboundReferral({
          inboundCode: activeInboundRef,
          referredUid: user.uid,
          referredName: draft.fullName,
          referredPhone: draft.phone,
          referredCity: draft.currentCity,
          referredType: 'doctor',
          hasCvUploaded: true,
        });
        if (refRes.message) {
          setPhotoMsg(refRes.message);
        }
      }

      onProfileSaved({
        ...payload,
        createdAt: candidateProfile?.createdAt || null,
        updatedAt: null,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickDashboardPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user || !candidateProfile) return;
    setPhotoMsg(null);
    setSaving(true);
    const path = `candidates/${user.uid}`;
    try {
      const photoDataUrl = await compressPortraitImage(file);
      const nextCompletion = computeCandidateCompletion({
        fullName: candidateProfile.fullName,
        fatherName: candidateProfile.fatherName || '',
        email: candidateProfile.email,
        phone: candidateProfile.phone,
        dateOfBirth: candidateProfile.dateOfBirth || '',
        fullAddress: candidateProfile.fullAddress || '',
        photoDataUrl,
        specialty: candidateProfile.specialty,
        academicDegrees: candidateProfile.academicDegrees || '',
        educationSummary: candidateProfile.educationSummary || '',
        nmcRegNo: candidateProfile.nmcRegNo,
        currentEmployer: candidateProfile.currentEmployer || '',
        previousEmployers: candidateProfile.previousEmployers || '',
        currentCtcLpa: candidateProfile.currentCtcLpa ?? 0,
        expectedCtcLpa: candidateProfile.expectedCtcLpa,
        noticePeriod: candidateProfile.noticePeriod || '',
        skillsSummary: candidateProfile.skillsSummary || '',
        hobbies: candidateProfile.hobbies || '',
        resumeSummaryText: candidateProfile.resumeSummaryText,
        hasResumeFileOrBuilt: candidateProfile.hasResume,
      }).percent;

      await updateDoc(doc(db, 'candidates', user.uid), {
        photoDataUrl,
        completionPercent: nextCompletion,
        nmcVerificationStatus: 'pending',
        ...JOBSNATH_PORTAL_TAGS,
        updatedAt: serverTimestamp(),
      });

      const updatedProfile: CandidateProfile = {
        ...candidateProfile,
        photoDataUrl,
        completionPercent: nextCompletion,
        nmcVerificationStatus: 'pending',
      };
      await syncCandidateResumeToEcosystem({
        uid: user.uid,
        profile: updatedProfile,
      });

      onProfileSaved(updatedProfile);
      setPhotoMsg(`Doctor photo updated! Profile is now ${nextCompletion}% complete.`);
    } catch (err) {
      if (err instanceof Error && !err.message.startsWith('{')) {
        setPhotoMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    } finally {
      setSaving(false);
    }
  };

  const savedPercent = candidateProfile?.completionPercent ?? 0;

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-6 mb-8 no-print">
        <div>
          <p className="text-xs font-semibold text-[#0B4F8C] mb-1">
            Doctor Dashboard · JobsNath
          </p>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
            Doctor Profile Banao — Direct Hospital Job Pao
          </h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            Bas naam, number aur CV de do, baaki baad me. Family, Hobbies, aur Address optional hai.
          </p>
        </div>

        {user ? (
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-sm font-semibold text-slate-900">
                {isOwnerAccount
                  ? `Owner: ${OWNER_NAME}`
                  : candidateProfile?.fullName || user.displayName || user.email}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {isOwnerAccount
                  ? `${user.email} · Owner Admin`
                  : candidateProfile?.hasResume
                    ? `Profile ${savedPercent}% Complete · CV Saved`
                    : 'Bas naam, number aur CV de do, baaki baad me.'}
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
            onClick={() => onOpenAuthModal('jobseeker')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Sign In as Job Seeker
          </button>
        )}
      </div>

      {!user ? (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900">
                Login se pehle direct baat karni hai?
              </p>
              <p className="text-xs text-slate-600">
                Apna naam, speciality aur CV seedhe WhatsApp par bhej sakte ho.
              </p>
            </div>
            <a
              href={`https://wa.me/91${COMPANY_INFO.mobileRaw}?text=${encodeURIComponent(
                'Namaste JobsNath, mujhe doctor job ke baare me baat karni hai.'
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
            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Sign In to Your Doctor Profile
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Save your Doctor Profile, photo, degrees, experience, and CV in one place — aur
                kabhi bhi update karo.
              </p>
              <ul className="space-y-2.5 text-sm text-slate-700 pt-2">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <span>Add or update your Doctor Photo, Family &amp; Address anytime (optional)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <span>Track Current/Previous Employers, Current &amp; Expected CTC, Notice Period</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <span>Bas naam, number aur CV de do, baaki baad me.</span>
                </li>
              </ul>
              <div className="pt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('jobseeker')}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In with Phone / Password / OTP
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

            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldAlert className="w-5 h-5 text-amber-700" />
                Simple Doctor Profile
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Bas naam, number aur CV de do, baaki baad me. Only Name, Mobile Number, Speciality,
                and CV are required.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('resume-builder')}
                className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
              >
                Open Doctor Profile &amp; Resume Builder →
              </button>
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
            This email ID is permanently locked as the <strong>Owner &amp; Master Admin</strong> of JobsNath.com. It cannot be used as a Candidate / Doctor profile so your dashboard never gets mixed up.
          </p>
          <p className="text-xs text-slate-500">
            To test the website as a Doctor / Job Seeker, sign out first and log in with a different email address (or open an incognito window).
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('vcs-admin')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
            >
              Open Owner Admin Dashboard
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-slate-300 bg-white text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out to Test as Doctor
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Doctor Identity & Photo Quick-Action Header Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center no-print">
            <div className="lg:col-span-5 flex items-center gap-4">
              <div className="w-20 h-20 rounded-full overflow-hidden border border-slate-300 bg-slate-50 flex items-center justify-center shrink-0">
                {candidateProfile?.photoDataUrl ? (
                  <img
                    src={candidateProfile.photoDataUrl}
                    alt={candidateProfile.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Camera className="w-7 h-7 text-slate-400" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                  {candidateProfile?.fullName || user.displayName || 'New Candidate Profile'}
                </h2>
                <p className="text-xs text-slate-600 truncate">
                  {candidateProfile
                    ? `${candidateProfile.specialty} · ${candidateProfile.qualification}`
                    : 'Complete your application form below to activate your dashboard'}
                </p>
                {candidateProfile && (
                  <label className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    {candidateProfile.photoDataUrl ? 'Update Doctor Photo' : 'Add Photo Now (+8%)'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleQuickDashboardPhoto}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">Form Completion</p>
                <p className="mt-1 font-display text-xl font-bold text-[#0B4F8C] tabular-nums">
                  {savedPercent}%
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {candidateProfile?.hasResume ? 'Resume Saved' : '25% + CV Required'}
                </p>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">NMC / Council Audit</p>
                <div className="mt-1 flex items-center gap-1.5">
                  {candidateProfile?.nmcVerificationStatus === 'verified' ? (
                    <>
                      <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
                      <span className="font-display text-sm font-bold text-[#0F766E] truncate">
                        Verified
                      </span>
                    </>
                  ) : candidateProfile ? (
                    <>
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="font-display text-sm font-bold text-slate-900 truncate">
                        Pending ({candidateProfile.nmcRegNo})
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-slate-500">Not Submitted</span>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">Job Applications</p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-display text-xl font-bold text-slate-900 tabular-nums">
                    {applications.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('jobs')}
                    className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                  >
                    Browse Jobs →
                  </button>
                </div>
              </div>
            </div>
          </div>

          {photoMsg && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2 no-print">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{photoMsg}</span>
            </div>
          )}

          {candidateProfile?.adminReply && (
            <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-slate-900 flex items-start gap-3 no-print">
              <MessageSquare className="w-5 h-5 text-[#0B4F8C] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-[#0B4F8C] uppercase tracking-wider text-[11px]">
                  Official Message from JobsNath Admin Desk
                </p>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">
                  {candidateProfile.adminReply}
                </p>
              </div>
            </div>
          )}

          {/* Segmented Workspace Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveTab('resume')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'resume'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {candidateProfile?.hasResume
                  ? `Saved Application Form & Photo (${savedPercent}%)`
                  : 'Complete Application Form & Resume'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('applications')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'applications'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Applications ({applications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('saved')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'saved'
                    ? 'bg-white text-[#0B4F8C] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 text-[#0B4F8C]" />
                Saved Jobs ({savedJobsList.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('referral')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'referral'
                    ? 'bg-white text-[#0F766E] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Gift className="w-3.5 h-3.5 text-amber-500" />
                Refer & Earn
              </button>
            </div>

            {activeTab === 'resume' && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#0B4F8C]" />
                Print / Download CV PDF
              </button>
            )}
          </div>

          {activeTab === 'resume' ? (
            <ResumeBuilderView
              key={`${user.uid}-${candidateProfile?.updatedAt ? 'saved' : 'draft'}`}
              initialProfile={candidateProfile}
              userEmail={user.email}
              userName={user.displayName}
              onSaveResume={handleSaveProfile}
              saving={saving}
              standalone={false}
            />
          ) : activeTab === 'saved' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              {savedJobsList.length === 0 ? (
                <div className="py-8 text-center">
                  <Bookmark className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    No Saved Doctor Vacancies Yet
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                    Click the Save bookmark icon on any opening across JobsNath.com to shortlist
                    hospitals and apply when ready.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('jobs')}
                    className="mt-5 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                  >
                    Browse All Doctor Vacancies
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {savedJobsList.map((job) => {
                    const jobTitle = job.position || job.title || job.jobTitle || '';
                    const hospitalName = job.companyName || job.hospitalName;
                    const locationText =
                      job.location ||
                      (job.state && job.state !== 'India' ? `${job.city}, ${job.state}` : job.city);
                    const salaryText =
                      job.ctcBudget ||
                      job.salary ||
                      formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa);

                    return (
                      <div
                        key={job.id}
                        className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:shadow-sm transition-shadow"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-[#0B4F8C]">
                              {hospitalName}
                              {job.specialty ? ` · ${job.specialty}` : ''}
                            </p>
                            <button
                              type="button"
                              onClick={() => setSavedJobIds(toggleSavedJobId(job.id))}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                              aria-label="Remove saved job"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          <h3 className="mt-1 font-display text-base font-bold text-slate-900 leading-snug">
                            {jobTitle}
                          </h3>
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                              <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                              {locationText}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-bold text-emerald-700 tabular-nums">
                              {salaryText}
                            </span>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500">
                            {job.publishedDateFormatted || job.publishedDate || 'Open Job'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenJobInBoard ? onOpenJobInBoard(job) : onNavigate('jobs')
                            }
                            className="px-3.5 py-1.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg hover:opacity-95 cursor-pointer"
                          >
                            View Full JD &amp; Apply →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'referral' ? (
            <DashboardReferralWidget
              user={user}
              role="candidate"
              displayName={candidateProfile?.fullName || user.displayName || 'Doctor'}
              city={candidateProfile?.currentCity || 'Jaipur'}
              state="Rajasthan"
              photoDataUrl={candidateProfile?.photoDataUrl}
              onNavigate={onNavigate}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {applications.length === 0 ? (
                <div className="p-10 text-center">
                  <Briefcase className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    No Hospital Applications Submitted Yet
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                    {candidateProfile?.hasResume
                      ? 'Your CV and Doctor Profile are saved. Explore live doctor jobs and apply in one click.'
                      : 'Bas naam, number aur CV de do, baaki baad me.'}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      candidateProfile?.hasResume ? onNavigate('jobs') : setActiveTab('resume')
                    }
                    className="mt-5 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                  >
                    {candidateProfile?.hasResume ? 'Explore Doctor Jobs' : 'Complete Doctor Profile'}
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-4">Role &amp; Hospital</th>
                        <th className="py-3.5 px-4">Specialty</th>
                        <th className="py-3.5 px-4 text-right">Match</th>
                        <th className="py-3.5 px-4">Resume Attached</th>
                        <th className="py-3.5 px-4">Application List</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {applications.map((app) => {
                        const st = STATUS_LABELS[app.status];
                        return (
                          <tr key={app.id} className="hover:bg-slate-50">
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-900">{app.jobTitle}</p>
                              <p className="text-xs text-slate-500">{app.hospitalName}</p>
                              {app.adminReply && (
                                <p className="mt-1.5 p-2 rounded bg-sky-50 border border-sky-200 text-xs text-slate-800 whitespace-pre-line">
                                  <strong className="text-[#0B4F8C]">Admin Reply:</strong> {app.adminReply}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-slate-700">{app.specialty}</td>
                            <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0B4F8C] tabular-nums">
                              {app.matchScore}%
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600 font-mono">
                              <span className="inline-flex items-center gap-1.5">
                                <FileCheck2 className="w-3.5 h-3.5 text-[#0F766E]" />
                                {app.resumeFileName}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-md ${st.style}`}
                              >
                                {st.label}
                              </span>
                              {st.stepIndex > 0 && (
                                <div className="mt-2 flex items-center gap-1 text-[11px]">
                                  {PIPELINE_STEPS.map((stepLabel, idx) => {
                                    const completed = idx + 1 <= st.stepIndex;
                                    return (
                                      <React.Fragment key={stepLabel}>
                                        <span
                                          className={
                                            completed
                                              ? 'font-semibold text-[#0F766E]'
                                              : 'text-slate-400'
                                          }
                                        >
                                          {stepLabel}
                                        </span>
                                        {idx < PIPELINE_STEPS.length - 1 && (
                                          <span aria-hidden="true" className="text-slate-300">
                                            →
                                          </span>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}
                                </div>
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
        </div>
      )}
    </div>
  );
};
