export const VALIDATION_RULES = {
  emailRegex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phoneRegex: /^[+0-9\s-]{10,20}$/,
  nmcRegex: /^[A-Z0-9-/]{4,40}$/,
  idRegex: /^[a-zA-Z0-9_-]+$/,
  maxNameLen: 120,
  maxHospitalLen: 160,
  maxTitleLen: 160,
  maxCityLen: 80,
  maxSpecialtyLen: 80,
  maxQualificationLen: 100,
  maxJobDescriptionLen: 6000,
  minResumeSummaryLen: 30,
  maxResumeSummaryLen: 15000,
  maxCoverNoteLen: 2000,
  maxNotesLen: 3000,
  maxPhotoDataUrlLen: 65000,
} as const;

export function sanitizeStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function normalizeNmcReg(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9-/]/g, '').slice(0, 40);
}

export function validateEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length >= 5 && trimmed.length <= 160 && VALIDATION_RULES.emailRegex.test(trimmed);
}

export function validatePhone(phone: string): boolean {
  const trimmed = phone.trim();
  return trimmed.length >= 10 && trimmed.length <= 20 && VALIDATION_RULES.phoneRegex.test(trimmed);
}

export function validateNmcReg(reg: string): boolean {
  const normalized = normalizeNmcReg(reg);
  return normalized.length >= 4 && normalized.length <= 40 && VALIDATION_RULES.nmcRegex.test(normalized);
}

export function formatSalaryRange(minLpa: number, maxLpa: number): string {
  if (minLpa <= 0 && maxLpa <= 0) return 'As per market (Negotiable)';
  if (minLpa === maxLpa) return `₹${minLpa}L / yr`;
  return `₹${minLpa}L – ₹${maxLpa}L / yr`;
}

export function formatExperienceRange(minExp: number, maxExp: number): string {
  if (minExp === 0 && maxExp <= 2) return '0 – 2 yrs';
  return `${minExp} – ${maxExp} yrs`;
}

export function formatCardJdPreview(rawText?: string): string {
  const source = String(rawText || '').trim();
  if (!source) return '';
  const withoutHeadings = source
    .replace(
      /(?:^|\n)\s*(?:Role Overview|Roles\s*&\s*Responsibilities|Key Responsibilities|Desired Candidate Profile(?:\s*&\s*Qualification)?|Qualification(?:s)?|Key Skills|Employment Type|Work Mode|Perks\s*&\s*Benefits)\s*:\s*/gi,
      ' '
    )
    .replace(/(?:^|\n)\s*[-*•]+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutHeadings;
}

export interface ProfileCompletionInput {
  fullName: string;
  fatherName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  fullAddress: string;
  photoDataUrl: string;
  specialty: string;
  academicDegrees: string;
  educationSummary: string;
  nmcRegNo: string;
  currentEmployer: string;
  previousEmployers: string;
  currentCtcLpa: number;
  expectedCtcLpa: number;
  noticePeriod: string;
  skillsSummary: string;
  hobbies: string;
  resumeSummaryText: string;
  hasResumeFileOrBuilt: boolean;
}

export interface CompletionSectionStatus {
  id: string;
  label: string;
  earned: number;
  max: number;
  completed: boolean;
  missingTip: string;
}

export interface ProfileCompletionResult {
  percent: number;
  meetsMinimum25: boolean;
  hasMandatoryResume: boolean;
  canSubmit: boolean;
  sections: CompletionSectionStatus[];
}

export function computeCandidateCompletion(
  input: ProfileCompletionInput
): ProfileCompletionResult {
  const sections: CompletionSectionStatus[] = [
    {
      id: 'contact',
      label: 'Doctor Name, Mobile & Email',
      earned:
        (input.fullName.trim().length >= 2 ? 6 : 0) +
        (validateEmail(input.email) ? 6 : 0) +
        (validatePhone(input.phone) ? 6 : 0),
      max: 18,
      completed:
        input.fullName.trim().length >= 2 &&
        validateEmail(input.email) &&
        validatePhone(input.phone),
      missingTip: 'Add Full Name, valid Mobile No. & Email ID',
    },
    {
      id: 'family',
      label: "Father's Name & DOB",
      earned:
        (input.fatherName.trim().length >= 2 ? 6 : 0) +
        (input.dateOfBirth.trim().length >= 4 ? 4 : 0),
      max: 10,
      completed:
        input.fatherName.trim().length >= 2 && input.dateOfBirth.trim().length >= 4,
      missingTip: "Add Father's Name & Date of Birth",
    },
    {
      id: 'address',
      label: 'Residential Address',
      earned: input.fullAddress.trim().length >= 8 ? 7 : 0,
      max: 7,
      completed: input.fullAddress.trim().length >= 8,
      missingTip: 'Add Full Address & PIN Code',
    },
    {
      id: 'photo',
      label: 'Profile Portrait Photo',
      earned: input.photoDataUrl.trim().length > 20 ? 8 : 0,
      max: 8,
      completed: input.photoDataUrl.trim().length > 20,
      missingTip: 'Upload Doctor Profile Photo',
    },
    {
      id: 'academic',
      label: 'Academic, Degree / Diploma & NMC',
      earned:
        (validateNmcReg(input.nmcRegNo) ? 8 : 0) +
        (input.academicDegrees.trim().length >= 6 || input.educationSummary.trim().length >= 15
          ? 8
          : 0) +
        (input.specialty.trim().length >= 2 ? 5 : 0),
      max: 21,
      completed:
        validateNmcReg(input.nmcRegNo) &&
        (input.academicDegrees.trim().length >= 6 || input.educationSummary.trim().length >= 15) &&
        input.specialty.trim().length >= 2,
      missingTip: 'Add NMC Reg. No., Degrees/Diplomas & Specialty',
    },
    {
      id: 'employment',
      label: 'Current & Previous Employers',
      earned:
        (input.currentEmployer.trim().length >= 2 ? 4 : 0) +
        (input.previousEmployers.trim().length >= 4 ? 4 : 0),
      max: 8,
      completed:
        input.currentEmployer.trim().length >= 2 && input.previousEmployers.trim().length >= 4,
      missingTip: 'Add Current & Previous Hospital Employers',
    },
    {
      id: 'ctc_notice',
      label: 'Current / Expected CTC & Notice Period',
      earned:
        (input.currentCtcLpa > 0 && input.expectedCtcLpa > 0 ? 6 : input.expectedCtcLpa > 0 ? 3 : 0) +
        (input.noticePeriod.trim().length >= 2 ? 4 : 0),
      max: 10,
      completed:
        input.currentCtcLpa > 0 &&
        input.expectedCtcLpa > 0 &&
        input.noticePeriod.trim().length >= 2,
      missingTip: 'Add Current CTC, Expected CTC & Notice Period',
    },
    {
      id: 'skills_hobbies',
      label: 'Clinical Skills, Hobbies & Summary',
      earned:
        (input.skillsSummary.trim().length >= 10 ? 3 : 0) +
        (input.hobbies.trim().length >= 3 ? 3 : 0) +
        (input.resumeSummaryText.trim().length >= 30 ? 6 : 0),
      max: 12,
      completed:
        input.skillsSummary.trim().length >= 10 &&
        input.hobbies.trim().length >= 3 &&
        input.resumeSummaryText.trim().length >= 30,
      missingTip: 'Add Skills, Hobbies & Academic Resume Summary',
    },
    {
      id: 'resume',
      label: 'Mandatory Resume Attached / Built',
      earned: input.hasResumeFileOrBuilt ? 6 : 0,
      max: 6,
      completed: input.hasResumeFileOrBuilt,
      missingTip: 'Upload PDF/DOCX Resume or Build CV Online',
    },
  ];

  const totalEarned = sections.reduce((sum, s) => sum + s.earned, 0);
  const percent = Math.min(100, Math.max(0, Math.round(totalEarned)));
  const meetsMinimum25 = percent >= 25;
  const hasMandatoryResume = input.hasResumeFileOrBuilt && input.resumeSummaryText.trim().length >= 30;

  return {
    percent,
    meetsMinimum25,
    hasMandatoryResume,
    canSubmit: meetsMinimum25 && hasMandatoryResume,
    sections,
  };
}

export function compressPortraitImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid JPG, PNG, or WebP portrait image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file format.'));
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas unavailable for portrait resizing.'));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > VALIDATION_RULES.maxPhotoDataUrlLen) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
