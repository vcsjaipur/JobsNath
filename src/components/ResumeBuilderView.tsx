import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Camera,
  CheckCircle2,
  FileText,
  GraduationCap,
  Heart,
  MapPin,
  Printer,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import {
  INDIAN_MEDICAL_HUBS,
  MEDICAL_QUALIFICATIONS,
  MEDICAL_SPECIALTIES,
} from '../data/catalog';
import {
  compressPortraitImage,
  computeCandidateCompletion,
  normalizeNmcReg,
  sanitizeStr,
  validateEmail,
  validateNmcReg,
  validatePhone,
} from '../lib/validation';
import type { CandidateProfile } from '../types';

export interface ResumeDraft {
  fullName: string;
  fatherName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  maritalStatus: string;
  fullAddress: string;
  pinCode: string;
  specialty: string;
  qualification: string;
  academicDegrees: string;
  nmcRegNo: string;
  nmcCouncil: string;
  experienceYears: number;
  currentEmployer: string;
  previousEmployers: string;
  currentCity: string;
  preferredCities: string[];
  currentCtcLpa: number;
  expectedCtcLpa: number;
  noticePeriod: string;
  profileHeadline: string;
  hobbies: string;
  languagesKnown: string;
  photoDataUrl: string;
  completionPercent: number;
  resumeType: 'built' | 'uploaded';
  resumeFileName: string;
  educationSummary: string;
  experienceSummary: string;
  skillsSummary: string;
  publicationsSummary: string;
  resumeSummaryText: string;
  resumeFile?: File | null;
  photoFile?: File | null;
}

interface ResumeBuilderViewProps {
  initialProfile?: CandidateProfile | null;
  userEmail?: string | null;
  userName?: string | null;
  onSaveResume?: (draft: ResumeDraft) => Promise<void>;
  onProceedToRegistration?: (draft: ResumeDraft) => void;
  saving?: boolean;
  standalone?: boolean;
}

const NOTICE_PERIOD_OPTIONS = [
  'Immediate Joining',
  '15 Days',
  '1 Month',
  '2 Months',
  '3 Months',
] as const;

export const ResumeBuilderView: React.FC<ResumeBuilderViewProps> = ({
  initialProfile,
  userEmail,
  userName,
  onSaveResume,
  onProceedToRegistration,
  saving = false,
  standalone = true,
}) => {
  const [mode, setMode] = useState<'built' | 'uploaded'>(
    initialProfile?.resumeType || 'built'
  );

  // Personal, Family & Photo
  const [photoDataUrl, setPhotoDataUrl] = useState(initialProfile?.photoDataUrl || '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [fullName, setFullName] = useState(
    initialProfile?.fullName || (userName ? `Dr. ${userName.replace(/^Dr\.?\s*/i, '')}` : '')
  );
  const [fatherName, setFatherName] = useState(initialProfile?.fatherName || '');
  const [email, setEmail] = useState(initialProfile?.email || userEmail || '');
  const [phone, setPhone] = useState(initialProfile?.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(initialProfile?.dateOfBirth || '');
  const [gender, setGender] = useState(initialProfile?.gender || 'Male');
  const [maritalStatus, setMaritalStatus] = useState(initialProfile?.maritalStatus || 'Married');

  // Address & Locations
  const [fullAddress, setFullAddress] = useState(initialProfile?.fullAddress || '');
  const [pinCode, setPinCode] = useState(initialProfile?.pinCode || '');
  const [currentCity, setCurrentCity] = useState(initialProfile?.currentCity || 'Jaipur');
  const [preferredCity, setPreferredCity] = useState(
    initialProfile?.preferredCities?.[0] || 'Pan India (Open to Relocate)'
  );

  // Academic & Credentials
  const [specialty, setSpecialty] = useState(
    initialProfile?.specialty || MEDICAL_SPECIALTIES[0]
  );
  const [qualification, setQualification] = useState(
    initialProfile?.qualification || MEDICAL_QUALIFICATIONS[1]
  );
  const [academicDegrees, setAcademicDegrees] = useState(
    initialProfile?.academicDegrees || ''
  );
  const [nmcRegNo, setNmcRegNo] = useState(initialProfile?.nmcRegNo || '');
  const [nmcCouncil, setNmcCouncil] = useState(
    initialProfile?.nmcCouncil || 'National Medical Commission (NMC)'
  );
  const [educationSummary, setEducationSummary] = useState(
    initialProfile?.educationSummary || ''
  );
  const [publicationsSummary, setPublicationsSummary] = useState(
    initialProfile?.publicationsSummary || ''
  );

  // Professional, Employers, CTC & Notice Period
  const [profileHeadline, setProfileHeadline] = useState(
    initialProfile?.profileHeadline || ''
  );
  const [experienceYears, setExperienceYears] = useState<number>(
    initialProfile?.experienceYears ?? 4
  );
  const [currentEmployer, setCurrentEmployer] = useState(
    initialProfile?.currentEmployer || ''
  );
  const [previousEmployers, setPreviousEmployers] = useState(
    initialProfile?.previousEmployers || ''
  );
  const [currentCtcLpa, setCurrentCtcLpa] = useState<number>(
    initialProfile?.currentCtcLpa ?? 0
  );
  const [expectedCtcLpa, setExpectedCtcLpa] = useState<number>(
    initialProfile?.expectedCtcLpa ?? 24
  );
  const [noticePeriod, setNoticePeriod] = useState(
    initialProfile?.noticePeriod || '1 Month'
  );
  const [experienceSummary, setExperienceSummary] = useState(
    initialProfile?.experienceSummary || ''
  );
  const [skillsSummary, setSkillsSummary] = useState(
    initialProfile?.skillsSummary || ''
  );
  const [hobbies, setHobbies] = useState(initialProfile?.hobbies || '');
  const [languagesKnown, setLanguagesKnown] = useState(
    initialProfile?.languagesKnown || 'English, Hindi'
  );

  // Mandatory Resume Upload / Summary
  const [uploadedFileName, setUploadedFileName] = useState(
    initialProfile?.resumeFileName && initialProfile?.resumeType === 'uploaded'
      ? initialProfile.resumeFileName
      : ''
  );
  const [uploadedResumeText, setUploadedResumeText] = useState(
    initialProfile?.resumeType === 'uploaded' ? initialProfile.resumeSummaryText : ''
  );
  const [builtSummaryNote, setBuiltSummaryNote] = useState(
    initialProfile?.resumeType === 'built' ? initialProfile.resumeSummaryText : ''
  );

  const [uploadedFileObj, setUploadedFileObj] = useState<File | null>(null);
  const [photoFileObj, setPhotoFileObj] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const composedBuiltText = useMemo(() => {
    const parts = [
      `CLINICAL APPLICATION & CV — ${fullName || 'Doctor Profile'}`,
      profileHeadline ? `Headline: ${profileHeadline}` : '',
      `Specialty: ${specialty} | Primary Degree/Diploma: ${qualification}`,
      `NMC / Council Reg: ${normalizeNmcReg(nmcRegNo) || 'Pending'} (${nmcCouncil})`,
      `Experience: ${experienceYears} Years | Current Employer: ${currentEmployer || 'Not specified'} | Notice Period: ${noticePeriod}`,
      `Current CTC: ₹${currentCtcLpa} LPA | Expected CTC: ₹${expectedCtcLpa} LPA`,
      `Current City: ${currentCity} | Preferred Location: ${preferredCity}`,
      fatherName ? `Father's Name: ${fatherName}${dateOfBirth ? ` | DOB: ${dateOfBirth}` : ''}` : '',
      fullAddress ? `Address: ${fullAddress}${pinCode ? ` - ${pinCode}` : ''}` : '',
      academicDegrees ? `DEGREES & DIPLOMAS:\n${academicDegrees}` : '',
      educationSummary ? `ACADEMIC SUMMARY:\n${educationSummary}` : '',
      previousEmployers ? `PREVIOUS EMPLOYERS:\n${previousEmployers}` : '',
      experienceSummary ? `CLINICAL EXPERIENCE:\n${experienceSummary}` : '',
      skillsSummary ? `PROCEDURES & SKILLS:\n${skillsSummary}` : '',
      publicationsSummary ? `PUBLICATIONS:\n${publicationsSummary}` : '',
      hobbies ? `HOBBIES & INTERESTS: ${hobbies}` : '',
      builtSummaryNote && !builtSummaryNote.startsWith('CLINICAL APPLICATION')
        ? `ADDITIONAL SUMMARY:\n${builtSummaryNote}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 14500);
    return parts;
  }, [
    fullName,
    profileHeadline,
    specialty,
    qualification,
    nmcRegNo,
    nmcCouncil,
    experienceYears,
    currentEmployer,
    noticePeriod,
    currentCtcLpa,
    expectedCtcLpa,
    currentCity,
    preferredCity,
    fatherName,
    dateOfBirth,
    fullAddress,
    pinCode,
    academicDegrees,
    educationSummary,
    previousEmployers,
    experienceSummary,
    skillsSummary,
    publicationsSummary,
    hobbies,
    builtSummaryNote,
  ]);

  const effectiveResumeText =
    mode === 'uploaded' ? uploadedResumeText.trim() : composedBuiltText.trim();

  const hasResumeFileOrBuilt =
    mode === 'uploaded'
      ? Boolean(uploadedFileName.trim())
      : Boolean(
          fullName.trim().length >= 2 &&
            (educationSummary.trim().length >= 10 ||
              experienceSummary.trim().length >= 10 ||
              academicDegrees.trim().length >= 6 ||
              skillsSummary.trim().length >= 8)
        );

  const completion = useMemo(
    () =>
      computeCandidateCompletion({
        fullName,
        fatherName,
        email,
        phone,
        dateOfBirth,
        fullAddress,
        photoDataUrl,
        specialty,
        academicDegrees,
        educationSummary,
        nmcRegNo,
        currentEmployer,
        previousEmployers,
        currentCtcLpa,
        expectedCtcLpa,
        noticePeriod,
        skillsSummary,
        hobbies,
        resumeSummaryText: effectiveResumeText,
        hasResumeFileOrBuilt,
      }),
    [
      fullName,
      fatherName,
      email,
      phone,
      dateOfBirth,
      fullAddress,
      photoDataUrl,
      specialty,
      academicDegrees,
      educationSummary,
      nmcRegNo,
      currentEmployer,
      previousEmployers,
      currentCtcLpa,
      expectedCtcLpa,
      noticePeriod,
      skillsSummary,
      hobbies,
      effectiveResumeText,
      hasResumeFileOrBuilt,
    ]
  );

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setPhotoBusy(true);
    try {
      setPhotoFileObj(file);
      const compressed = await compressPortraitImage(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleResumeFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedExt = /\.(pdf|doc|docx|jpg|jpeg|png|txt)$/i;
    if (!allowedExt.test(file.name)) {
      setErrorMsg('Please upload a valid medical CV file (.PDF, .DOC, .DOCX, .JPG, .PNG, or .TXT).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Resume file size must be under 8 MB.');
      return;
    }

    setUploadedFileObj(file);
    setUploadedFileName(sanitizeStr(file.name, 160));
    if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) {
      const reader = new FileReader();
      reader.onload = () => {
        const txt = typeof reader.result === 'string' ? reader.result : '';
        setUploadedResumeText(sanitizeStr(txt || `Uploaded CV: ${file.name}`, 14500));
      };
      reader.readAsText(file);
    } else {
      const autoSummary = [
        `Uploaded Medical CV File: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
        `Doctor: ${fullName || 'Registered Candidate'}${fatherName ? ` | S/o / D/o: ${fatherName}` : ''}`,
        `Specialty: ${specialty} | Degree/Diploma: ${qualification}`,
        `NMC / State Council Reg: ${normalizeNmcReg(nmcRegNo) || 'Provided on Profile'}`,
        `Experience: ${experienceYears} yrs | Current Employer: ${currentEmployer || 'N/A'} | Notice Period: ${noticePeriod}`,
        `Current CTC: ₹${currentCtcLpa} LPA | Expected CTC: ₹${expectedCtcLpa} LPA`,
        academicDegrees ? `Academic Degrees: ${academicDegrees}` : '',
        experienceSummary ? `Summary: ${experienceSummary}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      setUploadedResumeText(sanitizeStr(autoSummary, 14500));
    }
  };

  const buildValidatedDraft = (): ResumeDraft | null => {
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name (e.g., Dr. Vikram Mehta).');
      return null;
    }
    if (!validateEmail(email)) {
      setErrorMsg('Please enter a valid Email ID.');
      return null;
    }
    if (!validatePhone(phone)) {
      setErrorMsg('Please enter a valid 10–15 digit Mobile Number.');
      return null;
    }
    if (!validateNmcReg(nmcRegNo)) {
      setErrorMsg(
        'Please enter a valid NMC / State Medical Council Registration Number (4–40 alphanumeric chars).'
      );
      return null;
    }
    if (mode === 'uploaded' && !uploadedFileName) {
      setErrorMsg(
        'Mandatory Resume Missing: Please upload your PDF/DOC/DOCX resume file or switch to Build Clinical CV Online.'
      );
      return null;
    }
    if (!hasResumeFileOrBuilt || effectiveResumeText.length < 30) {
      setErrorMsg(
        'Please complete your Resume Summary (minimum 30 characters) and attach or build your Clinical CV before submitting.'
      );
      return null;
    }
    if (!completion.meetsMinimum25) {
      setErrorMsg(
        `Profile completion is ${completion.percent}%. Minimum 25% of the application form + Resume upload is required to submit.`
      );
      return null;
    }

    return {
      fullName: sanitizeStr(fullName, 120),
      fatherName: sanitizeStr(fatherName, 120),
      email: sanitizeStr(email, 160),
      phone: sanitizeStr(phone, 20),
      dateOfBirth: sanitizeStr(dateOfBirth, 30),
      gender: sanitizeStr(gender, 30),
      maritalStatus: sanitizeStr(maritalStatus, 30),
      fullAddress: sanitizeStr(fullAddress, 400),
      pinCode: sanitizeStr(pinCode, 16),
      specialty: sanitizeStr(specialty, 80),
      qualification: sanitizeStr(qualification, 80),
      academicDegrees: sanitizeStr(academicDegrees, 1000),
      nmcRegNo: normalizeNmcReg(nmcRegNo),
      nmcCouncil: sanitizeStr(nmcCouncil, 100),
      experienceYears: Math.max(0, Math.min(65, Number(experienceYears) || 0)),
      currentEmployer: sanitizeStr(currentEmployer, 200),
      previousEmployers: sanitizeStr(previousEmployers, 1000),
      currentCity: sanitizeStr(currentCity, 80),
      preferredCities: [sanitizeStr(preferredCity, 80)],
      currentCtcLpa: Math.max(0, Math.min(500, Number(currentCtcLpa) || 0)),
      expectedCtcLpa: Math.max(0, Math.min(500, Number(expectedCtcLpa) || 0)),
      noticePeriod: sanitizeStr(noticePeriod, 60),
      profileHeadline: sanitizeStr(profileHeadline, 240),
      hobbies: sanitizeStr(hobbies, 500),
      languagesKnown: sanitizeStr(languagesKnown, 200),
      photoDataUrl: sanitizeStr(photoDataUrl, 64000),
      completionPercent: completion.percent,
      resumeType: mode,
      resumeFileName:
        mode === 'built'
          ? sanitizeStr(`${fullName.replace(/\s+/g, '_')}_Clinical_CV.pdf`, 160)
          : sanitizeStr(uploadedFileName, 160),
      educationSummary: sanitizeStr(educationSummary, 2000),
      experienceSummary: sanitizeStr(experienceSummary, 4000),
      skillsSummary: sanitizeStr(skillsSummary, 1000),
      publicationsSummary: sanitizeStr(publicationsSummary, 2000),
      resumeSummaryText: sanitizeStr(effectiveResumeText, 15000),
      resumeFile: uploadedFileObj,
      photoFile: photoFileObj,
    };
  };

  const handleAction = async () => {
    setSavedNotice(null);
    const draft = buildValidatedDraft();
    if (!draft) return;

    if (onSaveResume) {
      await onSaveResume(draft);
      setSavedNotice(
        `Application Form (${draft.completionPercent}% complete) & Resume saved to your Doctor Dashboard.`
      );
    } else if (onProceedToRegistration) {
      onProceedToRegistration(draft);
    }
  };

  return (
    <div className={standalone ? 'max-w-[1380px] mx-auto px-4 sm:px-6 py-10' : ''}>
      {standalone && (
        <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6 no-print">
          <div>
            <p className="text-xs font-semibold text-[#0B4F8C] mb-1">
              Doctor Application & Clinical CV Studio · JobsNath.com
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
              Complete Doctor Application Form & Resume Builder
            </h1>
            <p className="mt-2 text-sm text-slate-600 max-w-2xl">
              Fill at least 25% of your Naukri-style clinical & personal profile and upload your
              resume to submit. You can save and return anytime to add your photo and reach 100%.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-300 bg-white text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#0B4F8C]" />
            Print / Save as PDF
          </button>
        </div>
      )}

      {/* Percent-Wise Application Progress Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 mb-6 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Application Form Completion:{' '}
                <span className="font-mono text-[#0B4F8C] tabular-nums">
                  {completion.percent}%
                </span>
              </h2>
              <span
                className={`text-xs font-semibold ${
                  completion.canSubmit ? 'text-[#0F766E]' : 'text-amber-700'
                }`}
              >
                {completion.canSubmit
                  ? 'Ready to Submit (25%+ & Resume Verified)'
                  : 'Minimum 25% Form + Resume Required to Submit'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Complete your photo, family, address, academic degrees/diplomas, current & previous
              employers, CTC, notice period, and hobbies for higher hospital shortlisting.
            </p>
          </div>

          <div className="w-full lg:w-72 shrink-0">
            <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
              <div
                className={`h-full transition-all duration-300 ${
                  completion.canSubmit ? 'bg-[#0F766E]' : 'bg-[#0B4F8C]'
                }`}
                style={{ width: `${completion.percent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
              <span>0%</span>
              <span className={completion.meetsMinimum25 ? 'text-[#0F766E] font-semibold' : ''}>
                25% Min Gate
              </span>
              <span>100%</span>
            </div>
          </div>
        </div>

        {/* Section-by-Section Completion Breakdown */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
          {completion.sections.map((sec) => (
            <div key={sec.id} className="flex items-center justify-between gap-2 py-1">
              <span
                className={`inline-flex items-center gap-1.5 truncate ${
                  sec.completed ? 'text-slate-900 font-medium' : 'text-slate-500'
                }`}
              >
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    sec.completed ? 'text-[#0F766E]' : 'text-slate-300'
                  }`}
                />
                <span className="truncate">{sec.label}</span>
              </span>
              <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                {sec.earned}/{sec.max}%
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6 no-print">
        <button
          type="button"
          onClick={() => setMode('built')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'built'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Build Clinical CV Online
        </button>
        <button
          type="button"
          onClick={() => setMode('uploaded')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'uploaded'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Resume (PDF / DOCX)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Complete Naukri.com Style Multi-Section Application Form */}
        <div className="lg:col-span-7 space-y-6 no-print">
          {/* Section 1: Doctor Photo + Personal & Family Details */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserCheck className="w-4 h-4 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                1. Profile Photo, Personal & Family Details
              </h3>
            </div>

            {/* Photo Upload Row */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="w-20 h-20 rounded-full overflow-hidden border border-slate-300 bg-white flex items-center justify-center shrink-0">
                {photoDataUrl ? (
                  <img
                    src={photoDataUrl}
                    alt={fullName || 'Doctor Portrait'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Camera className="w-7 h-7 text-slate-400" />
                )}
              </div>
              <div className="space-y-1.5 flex-1">
                <p className="text-xs font-semibold text-slate-900">
                  Doctor Profile Photograph (+8% Profile Score)
                </p>
                <p className="text-xs text-slate-500">
                  Add your formal headshot now or anytime later from your Doctor Dashboard. Saved
                  automatically across logins.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    {photoBusy ? 'Processing Photo...' : photoDataUrl ? 'Change Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl('')}
                      className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Doctor Full Name *
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Rajesh Sharma"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Father's Name
                </label>
                <input
                  type="text"
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value)}
                  placeholder="Shri Mahendra Sharma"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98290 00000"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email ID *
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="doctor@hospital.in"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Gender
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Marital Status
                  </label>
                  <select
                    value={maritalStatus}
                    onChange={(e) => setMaritalStatus(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Married">Married</option>
                    <option value="Single">Single</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: Address & Preferred Work Locations */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <MapPin className="w-4 h-4 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                2. Complete Address & Preferred Locations
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Residential / Clinic Address
                </label>
                <input
                  type="text"
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="House / Flat No., Street, Colony, Landmark, City, State"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  PIN Code
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="302021"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current City *
                </label>
                <select
                  value={currentCity}
                  onChange={(e) => setCurrentCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {INDIAN_MEDICAL_HUBS.filter((c) => !c.startsWith('Pan India')).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Preferred Relocation / Target City
                </label>
                <select
                  value={preferredCity}
                  onChange={(e) => setPreferredCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {INDIAN_MEDICAL_HUBS.map((hub) => (
                    <option key={hub} value={hub}>
                      {hub}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Section 3: Academic Degrees, Diplomas & NMC Verification */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <GraduationCap className="w-4 h-4 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                3. Academic Summary, Degrees / Diplomas & NMC Registration
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Primary Clinical Specialty *
                </label>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {MEDICAL_SPECIALTIES.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Highest Degree / Diploma *
                </label>
                <select
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {MEDICAL_QUALIFICATIONS.map((qual) => (
                    <option key={qual} value={qual}>
                      {qual}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  NMC / State Medical Reg. No. *
                </label>
                <input
                  type="text"
                  value={nmcRegNo}
                  onChange={(e) => setNmcRegNo(e.target.value.toUpperCase())}
                  placeholder="RMC-45921"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Medical Council Body *
                </label>
                <input
                  type="text"
                  value={nmcCouncil}
                  onChange={(e) => setNmcCouncil(e.target.value)}
                  placeholder="Rajasthan Medical Council / NMC"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  All Medical Degrees, Diplomas, Medical College & Passing Years
                </label>
                <textarea
                  rows={2}
                  value={academicDegrees}
                  onChange={(e) => setAcademicDegrees(e.target.value)}
                  placeholder="e.g., MBBS (SMS Medical College Jaipur, 2014) · MD General Medicine (AIIMS Jodhpur, 2018) · Diploma / Fellowship in Critical Care (2020)"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Academic Summary & Gold Medals / Fellowships
                </label>
                <textarea
                  rows={2}
                  value={educationSummary}
                  onChange={(e) => setEducationSummary(e.target.value)}
                  placeholder="Highlight academic achievements, thesis topic, fellowships, ACLS/ATLS certifications..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Research Papers & NMC Indexed Publications
                </label>
                <textarea
                  rows={2}
                  value={publicationsSummary}
                  onChange={(e) => setPublicationsSummary(e.target.value)}
                  placeholder="PubMed / Scopus indexed publications, original articles, conference presentations..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* Section 4: Professional Employment, Current & Previous Employers, CTC & Notice Period */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Briefcase className="w-4 h-4 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                4. Professional History, Current / Previous Employers, CTC & Notice Period
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Professional Resume Headline
                </label>
                <input
                  type="text"
                  value={profileHeadline}
                  onChange={(e) => setProfileHeadline(e.target.value)}
                  placeholder="e.g., DM Interventional Cardiologist with 8+ Yrs High-Volume Cath Lab & TAVI Experience"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current Hospital / Employer
                </label>
                <input
                  type="text"
                  value={currentEmployer}
                  onChange={(e) => setCurrentEmployer(e.target.value)}
                  placeholder="e.g., Fortis Escorts Hospital, Jaipur"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Total Clinical Experience (Years)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Previous Employers / Hospitals Served (with Tenure & Role)
                </label>
                <textarea
                  rows={2}
                  value={previousEmployers}
                  onChange={(e) => setPreviousEmployers(e.target.value)}
                  placeholder="e.g., Medanta Medicity Gurugram (2019–2022, Associate Consultant) · Max Super-Specialty Delhi (2017–2019, Senior Resident)"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current CTC (LPA ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={currentCtcLpa}
                  onChange={(e) => setCurrentCtcLpa(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Expected CTC (LPA ₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={expectedCtcLpa}
                  onChange={(e) => setExpectedCtcLpa(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Notice Period *
                </label>
                <select
                  value={noticePeriod}
                  onChange={(e) => setNoticePeriod(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {NOTICE_PERIOD_OPTIONS.map((np) => (
                    <option key={np} value={np}>
                      {np}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Clinical Responsibilities, Case Volume & Department Highlights
                </label>
                <textarea
                  rows={3}
                  value={experienceSummary}
                  onChange={(e) => setExperienceSummary(e.target.value)}
                  placeholder="OPD volume, ICU / OT / Cath Lab procedures performed independently, team leadership..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* Section 5: Skills, Hobbies & Languages */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Heart className="w-4 h-4 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                5. Clinical Skills, Hobbies & Languages
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Core Procedures & Clinical Skills
                </label>
                <textarea
                  rows={2}
                  value={skillsSummary}
                  onChange={(e) => setSkillsSummary(e.target.value)}
                  placeholder="Laparoscopic Surgery, Critical Care Ventilation, Diagnostics, NABH Clinical Audits..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hobbies & Personal Interests
                </label>
                <input
                  type="text"
                  value={hobbies}
                  onChange={(e) => setHobbies(e.target.value)}
                  placeholder="Medical Teaching, Community Health Camps, Reading, Marathon"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Languages Known
                </label>
                <input
                  type="text"
                  value={languagesKnown}
                  onChange={(e) => setLanguagesKnown(e.target.value)}
                  placeholder="English, Hindi, Rajasthani"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* Section 6: Mandatory Resume Upload / Built CV Gate */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <FileText className="w-4 h-4 text-[#0B4F8C]" />
              <h3 className="font-display text-base font-bold text-slate-900">
                6. Mandatory Resume Upload / CV Summary & Submit
              </h3>
            </div>

            {mode === 'uploaded' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Upload Medical CV / Resume File (.PDF, .DOC, .DOCX) *
                  </label>
                  <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-xl p-6 bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer">
                    <Upload className="w-6 h-6 text-[#0B4F8C] mb-2" />
                    <span className="text-sm font-medium text-slate-800">
                      {uploadedFileName
                        ? `Attached Resume: ${uploadedFileName}`
                        : 'Click to Upload Resume PDF / DOC / DOCX / JPG / PNG (max 8 MB)'}
                    </span>
                    <span className="text-xs text-slate-500 mt-1">
                      Minimum 25% application form completion + Resume upload required to submit
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt"
                      onChange={handleResumeFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Resume Summary / Key Highlights (Min 30 characters) *
                  </label>
                  <textarea
                    rows={4}
                    value={uploadedResumeText}
                    onChange={(e) => setUploadedResumeText(e.target.value)}
                    placeholder="Key qualifications, hospitals served, clinical procedures, and NMC registration details..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Online Clinical CV Builder is active. Fill your Academic Degrees / Clinical
                  Experience / Skills above (and optional extra executive summary below) so your
                  formatted CV generates automatically.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Executive Career & Academic Resume Summary (Optional Extra Note)
                  </label>
                  <textarea
                    rows={3}
                    value={builtSummaryNote}
                    onChange={(e) => setBuiltSummaryNote(e.target.value)}
                    placeholder="Add any additional clinical achievements or academic statement..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            {savedNotice && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                {completion.canSubmit
                  ? `Ready (${completion.percent}% complete · Resume attached)`
                  : `Need 25%+ completion (${completion.percent}% now) & Resume`}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={handleAction}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saving
                  ? 'Saving to Doctor Dashboard...'
                  : onSaveResume
                  ? 'Save Application & Resume to Dashboard'
                  : 'Continue to Registration'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        </div>

        {/* Right: Live Print-Ready Executive Clinical CV Sheet */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-7 print-only-sheet sticky top-20">
          <div className="border-b border-slate-200 pb-4 mb-5">
            <div className="flex items-start gap-4">
              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt={fullName || 'Doctor Portrait'}
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-slate-900 leading-tight">
                    {fullName || 'Dr. Candidate Name'}
                  </h2>
                  <span className="text-[11px] font-mono text-[#0B4F8C] font-semibold whitespace-nowrap tabular-nums">
                    {completion.percent}% Profile
                  </span>
                </div>
                <p className="text-sm font-semibold text-[#0B4F8C] mt-0.5">
                  {specialty} · {qualification}
                </p>
                {profileHeadline && (
                  <p className="text-xs text-slate-600 mt-1">{profileHeadline}</p>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate-600">
              <span>{phone || '+91 XXXXX XXXXX'}</span>
              <span aria-hidden="true">·</span>
              <span>{email || 'doctor@hospital.in'}</span>
              <span aria-hidden="true">·</span>
              <span>{currentCity}</span>
            </div>
            <p className="mt-1.5 text-xs font-mono text-slate-700">
              NMC Reg: {normalizeNmcReg(nmcRegNo) || 'PENDING'} ({nmcCouncil})
            </p>
          </div>

          <div className="space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <span className="text-slate-500 block">Current / Expected CTC</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  ₹{currentCtcLpa}L → ₹{expectedCtcLpa}L / yr
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Experience & Notice</span>
                <span className="font-semibold text-slate-900">
                  {experienceYears} yrs · {noticePeriod}
                </span>
              </div>
            </div>

            {(fatherName || fullAddress || dateOfBirth) && (
              <div>
                <h3 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
                  Personal & Family Details
                </h3>
                {fatherName && <p>Father's Name: {fatherName}</p>}
                {(dateOfBirth || gender) && (
                  <p>
                    {dateOfBirth ? `DOB: ${dateOfBirth}` : ''}
                    {dateOfBirth && gender ? ' · ' : ''}
                    {gender ? `${gender} (${maritalStatus})` : ''}
                  </p>
                )}
                {fullAddress && (
                  <p>
                    Address: {fullAddress}
                    {pinCode ? ` - ${pinCode}` : ''}
                  </p>
                )}
              </div>
            )}

            {(academicDegrees || educationSummary) && (
              <div>
                <h3 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
                  Academic Degrees & Diplomas
                </h3>
                {academicDegrees && <p className="whitespace-pre-line">{academicDegrees}</p>}
                {educationSummary && <p className="whitespace-pre-line mt-1">{educationSummary}</p>}
              </div>
            )}

            {(currentEmployer || previousEmployers || experienceSummary) && (
              <div>
                <h3 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
                  Employers & Clinical Experience
                </h3>
                {currentEmployer && <p className="font-semibold">Current: {currentEmployer}</p>}
                {previousEmployers && (
                  <p className="whitespace-pre-line mt-1">Previous: {previousEmployers}</p>
                )}
                {experienceSummary && <p className="whitespace-pre-line mt-1">{experienceSummary}</p>}
              </div>
            )}

            {skillsSummary && (
              <div>
                <h3 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
                  Clinical Skills & Procedures
                </h3>
                <p className="whitespace-pre-line">{skillsSummary}</p>
              </div>
            )}

            {publicationsSummary && (
              <div>
                <h3 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
                  Research & Publications
                </h3>
                <p className="whitespace-pre-line">{publicationsSummary}</p>
              </div>
            )}

            {(hobbies || languagesKnown) && (
              <div>
                <h3 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">
                  Hobbies & Languages
                </h3>
                {hobbies && <p>Hobbies: {hobbies}</p>}
                {languagesKnown && <p>Languages: {languagesKnown}</p>}
              </div>
            )}

            {mode === 'uploaded' && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="font-semibold text-slate-900">Attached Resume File</p>
                <p className="mt-1 font-mono text-[#0B4F8C]">
                  {uploadedFileName || 'No file uploaded yet (Required)'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
