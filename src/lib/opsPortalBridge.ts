import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { dispatchLeadEmailAlert, type LeadEmailType } from './leadEmailAlert';

const opsPortalConfig = {
  apiKey: "AIzaSyBVrqMN8Ia5sgKzsQMOhEHjd0PGdn_HW5g",
  authDomain: "gen-lang-client-0995205990.firebaseapp.com",
  projectId: "gen-lang-client-0995205990",
  storageBucket: "gen-lang-client-0995205990.firebasestorage.app",
  messagingSenderId: "79800413779",
  appId: "1:79800413779:web:57c12df9c96dd75b04e0a6"
};

const existingOpsApp = getApps().find((a) => a.name === 'vcsOpsPortal');
const opsApp = existingOpsApp || initializeApp(opsPortalConfig, 'vcsOpsPortal');

export const opsDb = getFirestore(opsApp, "ai-studio-4c14a740-576a-4f7b-a347-eaa56d111480");
export const opsStorage = getStorage(opsApp);

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getPostedDateAndFreshness(dateStr?: string, isActive = true) {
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

function parseStructuredJobDescription(jdSummary?: string) {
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

// 1. Live Doctor & Hospital Jobs (Ops Portal -> JobsNath.com — Full JD + Canonical & Alias Fields)
export function subscribeJobsNathLiveJobs(callback: (jobs: any[]) => void) {
  const q = query(collection(opsDb, 'publishedJobs'), where('isActive', '==', true));
  return onSnapshot(q, (snap) => {
    const jobs = snap.docs
      .map((d) => {
        const data = d.data() as Record<string, any>;
        const dateInfo = getPostedDateAndFreshness(data.publishedDate, data.isActive !== false);
        const fullJdText = String(data.jdSummary || data.description || data.jobDescription || '').trim();
        const structuredJd = parseStructuredJobDescription(fullJdText);
        const jobTitle = String(data.position || data.title || data.jobTitle || '').trim();
        const hospitalName = String(data.companyName || data.hospitalName || 'Multi-Specialty Hospital').trim();
        const location = String(data.location || data.city || 'India').trim();
        const experience = String(data.experienceRequired || data.experience || '2 - 10 Years').trim();
        const salary = String(data.ctcBudget || data.salary || 'Best in Healthcare').trim();
        const specialty = String(data.specialty || data.department || '').trim();
        const openings = Math.max(1, Number(data.openingsCount || data.vacancies || 1));
        const qualification = String(structuredJd.candidateProfile || specialty || 'Medical Graduate / Specialist').trim();

        return {
          ...data,
          id: d.id,
          mandateCode: String(data.mandateCode || '').trim(),
          position: jobTitle,
          title: jobTitle,
          jobTitle,
          role: jobTitle,
          designation: jobTitle,
          companyName: hospitalName,
          hospitalName,
          hospital: hospitalName,
          employerName: hospitalName,
          specialty,
          department: specialty,
          category: specialty || 'Doctor',
          qualification,
          location,
          city: location,
          experienceRequired: experience,
          experience,
          ctcBudget: salary,
          salary,
          package: salary,
          openingsCount: openings,
          vacancies: openings,
          openings,
          jdSummary: fullJdText,
          description: fullJdText,
          jobDescription: fullJdText,
          fullDescription: fullJdText,
          summary: structuredJd.overview || fullJdText,
          responsibilities: structuredJd.responsibilities,
          candidateProfile: structuredJd.candidateProfile,
          skills: structuredJd.keySkills,
          keySkills: structuredJd.keySkills,
          employmentType: structuredJd.employmentType,
          perks: structuredJd.perks,
          publishedDate: String(data.publishedDate || ''),
          postedDate: dateInfo.publishedDateFormatted || String(data.publishedDate || ''),
          ...dateInfo,
          structuredJd,
        };
      })
      .filter((j: any) => j.portalSource === 'jobsnath' || j.portalSource === 'both')
      .sort((a: any, b: any) => {
        const dateCmp = String(b.publishedDate || '').localeCompare(String(a.publishedDate || ''));
        if (dateCmp !== 0) return dateCmp;
        return String(b.mandateCode || b.id).localeCompare(String(a.mandateCode || a.id));
      });
    callback(jobs);
  });
}

// 2. Doctor Application Form + Resume PDF/Word/Photo (JobsNath.com -> Ops Portal & Resume Godam)
export async function submitDoctorApplicationToOpsPortal(input: {
  jobId?: string;
  mandateCode?: string;
  appliedPosition: string;
  specialty?: string;
  medicalRegNo?: string;
  candidateName: string;
  mobile: string;
  whatsapp?: string;
  email: string;
  age?: string;
  dob?: string;
  location?: string;
  address?: string;
  photoUrl?: string;
  photoFile?: File | null;
  qualification?: string;
  experienceYears?: string;
  currentCompany?: string;
  currentDesignation?: string;
  currentCtc?: string;
  expectedCtc?: string;
  noticePeriod?: string;
  reasonForJobChange?: string;
  skills?: string;
  careerSummary?: string;
  resumeLink?: string;
  resumeFile?: File | null;
  resumeDataUrl?: string;
  resumeText?: string;
  message?: string;
  leadType?: Extract<LeadEmailType, 'candidate_application' | 'candidate_registration'>;
  salaryOrBudget?: string;
}) {
  const id = `wapp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let finalResumeLink = input.resumeLink || '';
  let finalResumeDataUrl = input.resumeDataUrl || '';
  let finalResumeFileName = input.resumeFile?.name || '';
  let finalResumeMimeType = input.resumeFile?.type || '';
  let finalPhotoUrl = input.photoUrl || '';

  if (input.resumeFile) {
    try {
      const dataUrl = await fileToDataUrl(input.resumeFile);
      if (dataUrl.length <= 680000) {
        finalResumeDataUrl = dataUrl;
      } else {
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        const chunkSize = 500000;
        const totalChunks = Math.max(1, Math.ceil(base64.length / chunkSize));
        if (totalChunks <= 50) {
          const fileId = `file_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const mime = finalResumeMimeType || 'application/pdf';
          for (let idx = 0; idx < totalChunks; idx += 1) {
            const chunkId = `${fileId}_c${idx}`;
            await setDoc(doc(opsDb, 'resumeFileChunks', chunkId), {
              id: chunkId,
              fileId,
              ownerId: '',
              chunkIndex: idx,
              totalChunks,
              fileName: finalResumeFileName.slice(0, 255),
              mimeType: mime.slice(0, 100),
              data: base64.slice(idx * chunkSize, (idx + 1) * chunkSize),
              createdAt: serverTimestamp(),
            });
          }
          finalResumeLink = `vcs-file://${fileId}`;
        }
      }
    } catch {}
    if (!finalResumeLink && !finalResumeDataUrl) {
      try {
        const storageRef = ref(opsStorage, `websiteResumes/${id}_${input.resumeFile.name}`);
        await uploadBytes(storageRef, input.resumeFile);
        finalResumeLink = await getDownloadURL(storageRef);
      } catch {}
    }
  }

  if (input.photoFile && !finalPhotoUrl) {
    try {
      const photoData = await fileToDataUrl(input.photoFile);
      if (photoData.length <= 145000) finalPhotoUrl = photoData;
    } catch {}
  }

  const salarySummary =
    input.salaryOrBudget ||
    [
      input.currentCtc ? `Current: ${input.currentCtc}` : '',
      input.expectedCtc ? `Expected: ${input.expectedCtc}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

  const resumeSummaryCombined = [input.resumeText, input.careerSummary, input.skills ? `Skills: ${input.skills}` : '']
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 6000);

  const opsWritePromise = setDoc(doc(opsDb, 'websiteApplications', id), {
    id,
    ownerId: '',
    portalSource: 'jobsnath',
    jobId: String(input.jobId || '').slice(0, 128),
    mandateCode: String(input.mandateCode || '').slice(0, 40),
    appliedPosition: String(input.appliedPosition || 'Doctor / Medical Application').slice(0, 200),
    specialty: String(input.specialty || '').slice(0, 150),
    medicalRegNo: String(input.medicalRegNo || '').slice(0, 80),
    candidateName: String(input.candidateName || '').slice(0, 150),
    mobile: String(input.mobile || '').slice(0, 30),
    whatsapp: String(input.whatsapp || input.mobile || '').slice(0, 30),
    email: String(input.email || '').slice(0, 150),
    age: String(input.age || '').slice(0, 20),
    dob: String(input.dob || '').slice(0, 30),
    location: String(input.location || '').slice(0, 120),
    address: String(input.address || '').slice(0, 400),
    photoUrl: String(finalPhotoUrl || '').slice(0, 150000),
    qualification: String(input.qualification || '').slice(0, 200),
    experienceYears: String(input.experienceYears || '').slice(0, 30),
    currentCompany: String(input.currentCompany || '').slice(0, 150),
    currentDesignation: String(input.currentDesignation || '').slice(0, 150),
    currentCtc: String(input.currentCtc || '').slice(0, 50),
    expectedCtc: String(input.expectedCtc || '').slice(0, 50),
    noticePeriod: String(input.noticePeriod || '').slice(0, 60),
    reasonForJobChange: String(input.reasonForJobChange || '').slice(0, 500),
    skills: String(input.skills || '').slice(0, 1500),
    careerSummary: String(input.careerSummary || '').slice(0, 4000),
    resumeLink: String(finalResumeLink || '').slice(0, 2000),
    resumeFileName: String(finalResumeFileName || '').slice(0, 255),
    resumeMimeType: String(finalResumeMimeType || '').slice(0, 100),
    resumeDataUrl: String(finalResumeDataUrl || '').slice(0, 700000),
    resumeText: String(input.resumeText || '').slice(0, 80000),
    message: String(input.message || '').slice(0, 2000),
    status: 'New',
    importedCvId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const emailPromise = dispatchLeadEmailAlert({
    leadType: input.leadType || (input.jobId ? 'candidate_application' : 'candidate_registration'),
    leadId: id,
    titleOrRole: input.appliedPosition,
    name: input.candidateName,
    phone: input.mobile || input.whatsapp || '',
    email: input.email,
    city: input.location,
    organizationOrEmployer: input.currentCompany || input.currentDesignation,
    specialty: input.specialty,
    qualification: input.qualification,
    experience: input.experienceYears ? `${input.experienceYears} yrs` : '',
    salaryOrBudget: salarySummary,
    nmcRegNo: input.medicalRegNo,
    resumeFileName: finalResumeFileName || (finalResumeLink ? 'Cloud Resume Link' : ''),
    resumeSummary: resumeSummaryCombined,
    message: input.message,
  });

  const [opsResult] = await Promise.allSettled([opsWritePromise, emailPromise]);
  if (opsResult.status === 'rejected') {
    throw opsResult.reason;
  }
  return id;
}

// 3. Hospital & Clinic Hiring Queries (JobsNath.com -> Ops Portal)
export async function submitHospitalQueryToOpsPortal(input: {
  companyName: string; // Hospital / Medical Centre / Clinic Name
  hospitalType?: string; // e.g., Multi-Specialty Hospital, Medical College, Clinic
  contactPerson: string;
  mobile: string;
  email?: string;
  location?: string;
  positionRequired: string; // e.g., Consultant Cardiologist, MBBS Medical Officer, ICU Nurse
  openingsCount?: number;
  ctcBudget?: string;
  message?: string;
  leadType?: Extract<LeadEmailType, 'employer_registration' | 'employer_job' | 'employer_query' | 'contact_inquiry'>;
}) {
  const id = `wcq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const opsWritePromise = setDoc(doc(opsDb, 'websiteClientQueries', id), {
    id,
    ownerId: '',
    portalSource: 'jobsnath',
    companyName: String(input.companyName || '').slice(0, 200),
    hospitalType: String(input.hospitalType || 'Hospital / Healthcare').slice(0, 150),
    contactPerson: String(input.contactPerson || '').slice(0, 150),
    mobile: String(input.mobile || '').slice(0, 30),
    email: String(input.email || '').slice(0, 150),
    location: String(input.location || '').slice(0, 150),
    positionRequired: String(input.positionRequired || '').slice(0, 200),
    openingsCount: Math.max(1, Number(input.openingsCount) || 1),
    ctcBudget: String(input.ctcBudget || '').slice(0, 80),
    message: String(input.message || '').slice(0, 4000),
    status: 'New',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const emailPromise = dispatchLeadEmailAlert({
    leadType: input.leadType || 'employer_query',
    leadId: id,
    titleOrRole: input.positionRequired,
    name: input.contactPerson || input.companyName,
    phone: input.mobile,
    email: input.email,
    city: input.location,
    organizationOrEmployer: input.companyName,
    specialty: input.positionRequired,
    qualification: input.hospitalType || 'Hospital / Healthcare',
    experience: input.openingsCount ? `${input.openingsCount} opening(s)` : '',
    salaryOrBudget: input.ctcBudget,
    message: input.message,
  });

  const [opsResult] = await Promise.allSettled([opsWritePromise, emailPromise]);
  if (opsResult.status === 'rejected') {
    throw opsResult.reason;
  }
  return id;
}
