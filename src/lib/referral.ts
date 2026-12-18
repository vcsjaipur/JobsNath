import QRCode from 'qrcode';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { COMPANY_INFO, PORTAL_IMAGES } from '../data/catalog';
import { db } from '../firebase';
import type {
  ReferralAccount,
  ReferralCodePublic,
  ReferralRecord,
  ReferralStatus,
  RewardOption,
  RewardRedemption,
} from '../types';

const INBOUND_REF_STORAGE_KEY = 'jobsnath_inbound_ref_code';

export const REF_CODE_REGEX = /^J[NH]2026-\d{4,8}$/;

export function isValidReferralCodeFormat(code: string | null | undefined): code is string {
  return Boolean(code && REF_CODE_REGEX.test(code.trim().toUpperCase()));
}

/**
 * Generates an opaque, human-readable JobsNath Referral ID (JN2026-XXXX for Doctors,
 * JH2026-XXXX for Hospitals) without ever exposing the raw Firebase Auth UID.
 */
export function generateOpaqueReferralCode(
  uid: string,
  role: 'candidate' | 'employer'
): string {
  const prefix = role === 'employer' ? 'JH2026' : 'JN2026';
  let hash = 2166136261;
  const salted = `JobsNath::${role}::${uid}::VCS2012`;
  for (let i = 0; i < salted.length; i++) {
    hash ^= salted.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash >>> 0) % 9000) + 1000;
  return `${prefix}-${num}`;
}

export function buildReferralUrl(code: string): string {
  if (typeof window === 'undefined') {
    return `https://jobsnath.com/refer/${code}`;
  }
  const hostname = window.location.hostname.toLowerCase();
  const origin =
    hostname === 'jobsnath.com' || hostname === 'www.jobsnath.com'
      ? `https://${hostname}`
      : 'https://jobsnath.com';
  return `${origin}/refer/${code}`;
}

export function buildDisplayReferralLink(code: string): string {
  return `jobsnath.com/refer/${code}`;
}

export function extractReferralRouteFromLocation(): {
  isReferPage: boolean;
  refCode: string | null;
} {
  if (typeof window === 'undefined') {
    return { isReferPage: false, refCode: null };
  }

  const pathname = window.location.pathname || '/';
  const hash = window.location.hash || '';
  const params = new URLSearchParams(window.location.search);

  const pathMatch = pathname.match(/^\/refer(?:\/(J[NH]2026-\d{4,8}))?\/?$/i);
  if (pathMatch) {
    return {
      isReferPage: true,
      refCode: pathMatch[1] ? pathMatch[1].toUpperCase() : null,
    };
  }

  const hashMatch = hash.match(/^#refer(?:\/(J[NH]2026-\d{4,8}))?\/?$/i);
  if (hashMatch) {
    return {
      isReferPage: true,
      refCode: hashMatch[1] ? hashMatch[1].toUpperCase() : null,
    };
  }

  const queryRef = params.get('ref');
  if (queryRef && isValidReferralCodeFormat(queryRef)) {
    return {
      isReferPage: params.get('page') === 'refer',
      refCode: queryRef.toUpperCase(),
    };
  }

  return { isReferPage: false, refCode: null };
}

export function saveInboundRefCode(code: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = code.trim().toUpperCase();
  if (isValidReferralCodeFormat(cleaned)) {
    window.localStorage.setItem(INBOUND_REF_STORAGE_KEY, cleaned);
  }
}

export function getInboundRefCode(): string | null {
  if (typeof window === 'undefined') return null;
  const saved = window.localStorage.getItem(INBOUND_REF_STORAGE_KEY);
  return isValidReferralCodeFormat(saved) ? saved.toUpperCase() : null;
}

export function clearInboundRefCode(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(INBOUND_REF_STORAGE_KEY);
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(-10);
}

export interface ComputedReferralStats {
  totalReferrals: number;
  successfulReferrals: number;
  placedReferrals: number;
  verifiedHospitalsReferred: number;
  totalPointsEarned: number;
  redeemedPoints: number;
  availablePoints: number;
  pendingCashInr: number;
  paidCashInr: number;
  totalCashEarningsInr: number;
  milestoneBonusPoints: number;
  milestoneCashBonusInr: number;
  unlockedTshirtGift: boolean;
  unlocked10RefBonus: boolean;
}

export function computeReferralStats(
  records: ReferralRecord[],
  redemptions: RewardRedemption[]
): ComputedReferralStats {
  const validRecords = records.filter(
    (r) => r.status !== 'rejected_fake' && r.rewardApprovalStatus !== 'flagged_fake'
  );

  const successfulRecords = validRecords.filter((r) =>
    ['cv_uploaded', 'applied', 'placed', 'reward_earned'].includes(r.status)
  );
  const placedRecords = validRecords.filter(
    (r) => r.status === 'placed' || r.status === 'reward_earned'
  );
  const verifiedHospitals = validRecords.filter(
    (r) =>
      r.referredType === 'hospital' &&
      (r.status === 'reward_earned' ||
        r.rewardApprovalStatus === 'approved' ||
        r.rewardApprovalStatus === 'paid' ||
        r.pointsAwarded >= 1000)
  );

  let basePoints = 0;
  let pendingCashInr = 0;
  let paidCashInr = 0;

  validRecords.forEach((r) => {
    const defaultPts =
      r.referredType === 'hospital'
        ? r.pointsAwarded
        : ['cv_uploaded', 'applied', 'placed', 'reward_earned'].includes(r.status)
          ? Math.max(100, r.pointsAwarded)
          : 0;
    basePoints += defaultPts;

    const cash = r.cashRewardInr || (r.status === 'placed' || r.status === 'reward_earned' ? 1000 : 0);
    if (r.rewardApprovalStatus === 'paid') {
      paidCashInr += cash;
    } else if (cash > 0) {
      pendingCashInr += cash;
    }
  });

  const count = successfulRecords.length;
  const unlockedTshirtGift = count >= 5;
  const unlocked10RefBonus = count >= 10;
  const milestoneBonusPoints = count >= 10 ? 1000 : count >= 5 ? 500 : 0;
  const milestoneCashBonusInr = count >= 10 ? 500 : 0;

  const redeemedPoints = redemptions
    .filter((red) => red.status !== 'rejected')
    .reduce((acc, red) => acc + (red.pointsUsed || 0), 0);

  const totalPointsEarned = basePoints;
  const availablePoints = Math.max(0, totalPointsEarned - redeemedPoints);

  return {
    totalReferrals: validRecords.length,
    successfulReferrals: count,
    placedReferrals: placedRecords.length,
    verifiedHospitalsReferred: verifiedHospitals.length,
    totalPointsEarned,
    redeemedPoints,
    availablePoints,
    pendingCashInr,
    paidCashInr,
    totalCashEarningsInr: pendingCashInr + paidCashInr + milestoneCashBonusInr,
    milestoneBonusPoints,
    milestoneCashBonusInr,
    unlockedTshirtGift,
    unlocked10RefBonus,
  };
}

/**
 * Ensures the signed-in user has a private ReferralAccount (keyed by uid)
 * and a public ReferralCodePublic doc (keyed by JN2026-XXXX / JH2026-XXXX with ZERO uid PII).
 */
export async function ensureReferralIdentity(params: {
  uid: string;
  role: 'candidate' | 'employer';
  displayName: string;
  city: string;
  state: string;
  photoDataUrl?: string;
}): Promise<{ account: ReferralAccount; publicCode: ReferralCodePublic }> {
  const accountRef = doc(db, 'referralAccounts', params.uid);
  const existingAccSnap = await getDoc(accountRef);

  const safeName = (params.displayName || 'JobsNath Member').trim().slice(0, 120) || 'JobsNath Member';
  const safeCity = (params.city || 'Jaipur').trim().slice(0, 80) || 'Jaipur';
  const safeState = (params.state || 'Rajasthan').trim().slice(0, 80) || 'Rajasthan';

  let code: string;
  let accountData: ReferralAccount;

  if (existingAccSnap.exists()) {
    accountData = existingAccSnap.data() as ReferralAccount;
    code = accountData.referralCode;
    if (
      accountData.displayName !== safeName ||
      accountData.city !== safeCity ||
      accountData.state !== safeState
    ) {
      await updateDoc(accountRef, {
        displayName: safeName,
        city: safeCity,
        state: safeState,
        updatedAt: serverTimestamp(),
      });
      accountData = {
        ...accountData,
        displayName: safeName,
        city: safeCity,
        state: safeState,
      };
    }
  } else {
    code = generateOpaqueReferralCode(params.uid, params.role);
    const baseAccount = {
      uid: params.uid,
      referralCode: code,
      ownerRole: params.role,
      displayName: safeName,
      city: safeCity,
      state: safeState,
      totalReferrals: 0,
      successfulReferrals: 0,
      totalPoints: 0,
      redeemedPoints: 0,
      pendingCashInr: 0,
      paidCashInr: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(accountRef, baseAccount);
    accountData = {
      ...baseAccount,
      createdAt: null,
      updatedAt: null,
    };
  }

  const publicRef = doc(db, 'referralCodes', code);
  const existingPubSnap = await getDoc(publicRef);

  let publicData: ReferralCodePublic;
  if (existingPubSnap.exists()) {
    publicData = existingPubSnap.data() as ReferralCodePublic;
    const needsSync =
      publicData.displayName !== safeName ||
      publicData.city !== safeCity ||
      publicData.state !== safeState ||
      (params.photoDataUrl && params.photoDataUrl !== publicData.photoDataUrl);
    if (needsSync) {
      const updateFields: Record<string, unknown> = {
        displayName: safeName,
        city: safeCity,
        state: safeState,
        updatedAt: serverTimestamp(),
      };
      if (params.photoDataUrl && params.photoDataUrl.length <= 65000) {
        updateFields.photoDataUrl = params.photoDataUrl;
      }
      await updateDoc(publicRef, updateFields);
      publicData = {
        ...publicData,
        displayName: safeName,
        city: safeCity,
        state: safeState,
        ...(params.photoDataUrl ? { photoDataUrl: params.photoDataUrl } : {}),
      };
    }
  } else {
    const basePublic: Record<string, unknown> = {
      code,
      ownerRole: accountData.ownerRole,
      displayName: safeName,
      city: safeCity,
      state: safeState,
      totalReferrals: 0,
      successfulReferrals: 0,
      totalPoints: 0,
      totalEarningsInr: 0,
      isTopReferrer: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.photoDataUrl && params.photoDataUrl.length <= 65000) {
      basePublic.photoDataUrl = params.photoDataUrl;
    }
    await setDoc(publicRef, basePublic);
    publicData = {
      code,
      ownerRole: accountData.ownerRole,
      displayName: safeName,
      city: safeCity,
      state: safeState,
      photoDataUrl: params.photoDataUrl,
      totalReferrals: 0,
      successfulReferrals: 0,
      totalPoints: 0,
      totalEarningsInr: 0,
      isTopReferrer: false,
      createdAt: null,
      updatedAt: null,
    };
  }

  return { account: accountData, publicCode: publicData };
}

/**
 * Syncs live referral metrics into the public leaderboard document (no PII/UID).
 */
export async function syncPublicReferralMetrics(
  code: string,
  stats: ComputedReferralStats
): Promise<void> {
  if (!isValidReferralCodeFormat(code)) return;
  try {
    await updateDoc(doc(db, 'referralCodes', code), {
      totalReferrals: Math.min(10000, stats.totalReferrals),
      successfulReferrals: Math.min(10000, stats.successfulReferrals),
      totalPoints: Math.min(1000000, stats.totalPointsEarned),
      totalEarningsInr: Math.min(1000000, stats.totalCashEarningsInr),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal leaderboard counter sync
  }
}

/**
 * Attributes an inbound referral (from jobsnath.com/refer/JN2026-XXXX) when a doctor
 * completes their form + CV upload or a hospital registers.
 * Enforces: No Self Referral & One Mobile One Registration.
 */
export async function attributeInboundReferral(params: {
  inboundCode: string | null | undefined;
  referredUid: string;
  referredName: string;
  referredPhone: string;
  referredCity: string;
  referredType: 'doctor' | 'hospital';
  hasCvUploaded?: boolean;
}): Promise<{ attributed: boolean; message?: string }> {
  const code = params.inboundCode?.trim().toUpperCase();
  if (!code || !isValidReferralCodeFormat(code)) {
    return { attributed: false };
  }

  try {
    // Prevent self-referral
    const myAccSnap = await getDoc(doc(db, 'referralAccounts', params.referredUid));
    if (myAccSnap.exists() && myAccSnap.data().referralCode === code) {
      return { attributed: false, message: 'Self-referral is not permitted under referral terms.' };
    }

    // Confirm valid referrer code exists publicly
    const pubSnap = await getDoc(doc(db, 'referralCodes', code));
    if (!pubSnap.exists()) {
      return { attributed: false };
    }
    const pubData = pubSnap.data() as ReferralCodePublic;

    const phoneDigits = normalizePhoneDigits(params.referredPhone);
    if (phoneDigits.length < 10) {
      return { attributed: false };
    }

    const referralDocId = `${code}__${phoneDigits}`;
    const refDocRef = doc(db, 'referrals', referralDocId);
    const existingRefSnap = await getDoc(refDocRef);
    if (existingRefSnap.exists()) {
      // One mobile one registration rule already attributed for this referrer
      clearInboundRefCode();
      return { attributed: false };
    }

    const status: ReferralStatus =
      params.referredType === 'doctor' && params.hasCvUploaded ? 'cv_uploaded' : 'registered';
    const initialPoints =
      params.referredType === 'doctor' && params.hasCvUploaded ? 100 : 0;

    await setDoc(refDocRef, {
      referrerCode: code,
      referrerName: pubData.displayName || 'JobsNath Referrer',
      createdByUid: params.referredUid,
      referredUid: params.referredUid,
      referredName: params.referredName.trim().slice(0, 120),
      referredPhone: params.referredPhone.trim().slice(0, 20),
      referredType: params.referredType,
      referredCity: params.referredCity.trim().slice(0, 80),
      status,
      pointsAwarded: initialPoints,
      cashRewardInr: 0,
      rewardApprovalStatus: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    clearInboundRefCode();
    return {
      attributed: true,
      message:
        params.referredType === 'doctor'
          ? `Referral ${code} linked! Referrer awarded 100 Points on your CV upload.`
          : `Hospital referral ${code} recorded! Referrer will earn 1,000 Points upon verification.`,
    };
  } catch {
    return { attributed: false };
  }
}

/**
 * Updates a referred candidate's referral status to "applied" when they submit a job application.
 */
export async function updateReferralStatusOnApply(
  referredUid: string,
  jobTitle: string
): Promise<void> {
  try {
    const q = query(
      collection(db, 'referrals'),
      where('referredUid', '==', referredUid),
      limit(3)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as ReferralRecord;
      if (['registered', 'cv_uploaded'].includes(data.status)) {
        await updateDoc(doc(db, 'referrals', d.id), {
          status: 'applied',
          appliedJobTitle: jobTitle.slice(0, 160),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-blocking status progression
  }
}

export function buildWhatsAppShareUrl(message: string, targetPhone?: string): string {
  const encoded = encodeURIComponent(message);
  if (targetPhone) {
    const digits = normalizePhoneDigits(targetPhone);
    if (digits.length === 10) {
      return `https://wa.me/91${digits}?text=${encoded}`;
    }
  }
  return `https://wa.me/?text=${encoded}`;
}

export function buildSmsShareUrl(message: string, targetPhone?: string): string {
  const encoded = encodeURIComponent(message);
  if (targetPhone) {
    const digits = normalizePhoneDigits(targetPhone);
    if (digits.length === 10) {
      return `sms:+91${digits}?body=${encoded}`;
    }
  }
  return `sms:?body=${encoded}`;
}

export function buildEmailShareUrl(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildFacebookShareUrl(referralUrl: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralUrl)}`;
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 320,
    margin: 1,
    color: {
      dark: '#061C3B',
      light: '#FFFFFF',
    },
  });
}

export const REWARD_CATALOG: {
  option: RewardOption;
  minPoints: number;
  equivalentInr: number;
  tagline: string;
}[] = [
  {
    option: 'Mobile Recharge',
    minPoints: 200,
    equivalentInr: 100,
    tagline: 'Instant prepaid / postpaid recharge pack',
  },
  {
    option: 'Amazon Voucher',
    minPoints: 500,
    equivalentInr: 250,
    tagline: 'Digital Amazon Pay e-Gift Card',
  },
  {
    option: 'Cash Transfer',
    minPoints: 1000,
    equivalentInr: 500,
    tagline: 'Direct UPI / Bank transfer verified by VCS',
  },
  {
    option: 'Jobsnath Premium Membership Free',
    minPoints: 500,
    equivalentInr: 500,
    tagline: 'Priority Headhunter & Featured Doctor Spotlight (6 Months)',
  },
];

export type PosterVariant = 'poster1' | 'poster2' | 'poster3';

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a crisp 1080x1350 downloadable PNG referral poster with User's Name,
 * Unique Referral Code (JN2026/JH2026), scannable QR code, and Vardhman contact footer.
 */
export async function renderReferralPosterPng(params: {
  variant: PosterVariant;
  userName: string;
  referralCode: string;
  referralUrl: string;
}): Promise<string> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const theme =
    params.variant === 'poster1'
      ? {
          bgStart: '#061C3B',
          bgMid: '#0B4F8C',
          bgEnd: '#0F766E',
          badge: 'JOBSNATH REFER & EARN PROGRAM',
          headline: 'Refer Karo - ₹1,000 Kamao',
          sub: 'Apne Dost Doctor Ko Jobsnath.com Pe Refer Karo',
          highlight: '100 Pts on CV Upload · ₹1,000 Cash on Placement',
          imgSrc: PORTAL_IMAGES.heroDoctorReferral,
        }
      : params.variant === 'poster2'
        ? {
            bgStart: '#064E3B',
            bgMid: '#0F766E',
            bgEnd: '#0B4F8C',
            badge: 'DOST KO JOB DILAO · PAN-INDIA HOSPITALS',
            headline: 'Ek Dost Ki Job - Ek Aapka Reward',
            sub: 'Share Your Referral Link · Built for Indian Doctors & Hospitals',
            highlight: 'MBBS, MD, MS, DM, MCh, DNB & RMO Openings Across 28 States',
            imgSrc: PORTAL_IMAGES.posterDoctorsSmile,
          }
        : {
            bgStart: '#171238',
            bgMid: '#0B4F8C',
            bgEnd: '#B45309',
            badge: 'MONTHLY CHAMPION RECOGNITION',
            headline: 'Top Referrer of Month - ₹5,000 Jeeto',
            sub: 'Certificate + Jobsnath Top Referrer Badge + Gift Hamper',
            highlight: '5 Referrals = Jobsnath T-Shirt · 10 Referrals = ₹500 Bonus',
            imgSrc: PORTAL_IMAGES.posterTopTrophy,
          };

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bgStart);
  grad.addColorStop(0.55, theme.bgMid);
  grad.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Gold top stripe
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 0, W, 14);

  // Brand Top Bar
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 36px sans-serif';
  ctx.fillText('www.JobsNath.com', 64, 86);
  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 22px sans-serif';
  ctx.fillText('By Vardhman Consultancy Services · Since 2012', 64, 122);

  // Top Right Code Tag
  drawRoundedRect(ctx, W - 360, 48, 296, 78, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.strokeStyle = '#FCD34D';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#FDE68A';
  ctx.font = '700 18px sans-serif';
  ctx.fillText('REFERRAL CODE', W - 332, 78);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 28px monospace';
  ctx.fillText(params.referralCode, W - 332, 112);

  // Photo Card
  const photoImg = await loadImageElement(theme.imgSrc);
  ctx.save();
  drawRoundedRect(ctx, 64, 160, W - 128, 490, 26);
  ctx.clip();
  if (photoImg) {
    const scale = Math.max((W - 128) / photoImg.width, 490 / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    ctx.drawImage(photoImg, 64 + (W - 128 - dw) / 2, 160 + (490 - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(64, 160, W - 128, 490);
  }
  ctx.restore();

  // Headline Block
  ctx.fillStyle = '#FCD34D';
  ctx.font = '700 22px sans-serif';
  ctx.fillText(theme.badge, 64, 710);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 52px sans-serif';
  ctx.fillText(theme.headline, 64, 778);

  ctx.fillStyle = '#E0F2FE';
  ctx.font = '600 28px sans-serif';
  ctx.fillText(theme.sub, 64, 830);

  // Highlight Band
  drawRoundedRect(ctx, 64, 864, W - 128, 68, 14);
  ctx.fillStyle = 'rgba(16,185,129,0.22)';
  ctx.fill();
  ctx.strokeStyle = '#34D399';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ECFDF5';
  ctx.font = '700 24px sans-serif';
  ctx.fillText(theme.highlight, 92, 906);

  // White Referral Card Footer with QR + User Name + Link
  drawRoundedRect(ctx, 64, 964, W - 128, 326, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  const qrDataUrl = await generateQrDataUrl(params.referralUrl);
  const qrImg = await loadImageElement(qrDataUrl);
  if (qrImg) {
    ctx.drawImage(qrImg, 96, 996, 240, 240);
  }
  ctx.fillStyle = '#475569';
  ctx.font = '700 17px sans-serif';
  ctx.fillText('SCAN TO REGISTER', 124, 1262);

  // Details to right of QR
  ctx.fillStyle = '#0F766E';
  ctx.font = '700 20px sans-serif';
  ctx.fillText('INVITED BY', 376, 1020);

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 36px sans-serif';
  ctx.fillText(params.userName.slice(0, 28), 376, 1064);

  ctx.fillStyle = '#0B4F8C';
  ctx.font = '700 25px monospace';
  ctx.fillText(buildDisplayReferralLink(params.referralCode), 376, 1112);

  ctx.fillStyle = '#334155';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(`Helpline: ${COMPANY_INFO.mobile} (Jaipur HQ)`, 376, 1168);
  ctx.fillText(`Email: ${COMPANY_INFO.email}`, 376, 1204);
  ctx.fillStyle = '#0B4F8C';
  ctx.font = '700 22px sans-serif';
  ctx.fillText('www.Jobsnath.com · Mandatory CV Portal', 376, 1246);

  return canvas.toDataURL('image/png');
}
