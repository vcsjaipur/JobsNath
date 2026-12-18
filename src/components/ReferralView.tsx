import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Award,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Instagram,
  Link2,
  Mail,
  MessageCircle,
  Phone,
  QrCode,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { COMPANY_INFO, PORTAL_IMAGES } from '../data/catalog';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../firebase';
import {
  buildDisplayReferralLink,
  buildEmailShareUrl,
  buildFacebookShareUrl,
  buildReferralUrl,
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  computeReferralStats,
  ensureReferralIdentity,
  generateQrDataUrl,
  isValidReferralCodeFormat,
  normalizePhoneDigits,
  renderReferralPosterPng,
  REWARD_CATALOG,
  syncPublicReferralMetrics,
  type PosterVariant,
} from '../lib/referral';
import { validatePhone } from '../lib/validation';
import type {
  CandidateProfile,
  EmployerProfile,
  PageRoute,
  ReferralCodePublic,
  ReferralRecord,
  ReferralStatus,
  RewardOption,
  RewardRedemption,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface ReferralViewProps {
  user: User | null;
  candidateProfile: CandidateProfile | null;
  employerProfile: EmployerProfile | null;
  inboundRefCode: string | null;
  onNavigate: (page: PageRoute) => void;
  onOpenAuthModal: (role: 'jobseeker' | 'employer') => void;
}

const STEPS = [
  {
    step: 'Step 1',
    title: 'Apna Unique Referral Link Banao',
    desc: 'Har Doctor ko unique JN2026-0001 link aur har Hospital ko JH2026-0001 link auto milta hai. Aapka Firebase ID hamesha confidential rehta hai.',
    accent: 'border-t-[#0B4F8C] bg-sky-50/60',
  },
  {
    step: 'Step 2',
    title: 'Link Share Karo',
    desc: 'WhatsApp, Instagram, Facebook, SMS aur Email se 1-Click me apne Referral Poster aur QR Code ke sath doston ko invite bhejo.',
    accent: 'border-t-[#0F766E] bg-emerald-50/60',
  },
  {
    step: 'Step 3',
    title: 'Dost Register Kare',
    desc: 'Dost aapke link se full application form bhare aur CV Upload kare. Without CV No Submit rule referral me bhi strict lagu rahega.',
    accent: 'border-t-amber-500 bg-amber-50/60',
  },
  {
    step: 'Step 4',
    title: 'Reward Pao (Live Track)',
    desc: 'Dost ka verified registration + CV upload hote hi Points credit honge, aur Job lagte hi ₹1,000 Cash Reward portal me live track hoga.',
    accent: 'border-t-indigo-600 bg-indigo-50/60',
  },
] as const;

const REWARD_TIERS = [
  {
    milestone: '1 Successful Referral',
    reward: '100 Points',
    detail: 'Verified doctor registration + CV upload par turant points',
    color: 'border-t-[#0B4F8C]',
  },
  {
    milestone: '5 Successful Referrals',
    reward: '500 Points + Jobsnath T-Shirt / Gift',
    detail: 'Official Jobsnath Gift hamper & T-Shirt dispatch',
    color: 'border-t-[#0F766E]',
  },
  {
    milestone: '10 Successful Referrals',
    reward: '1,000 Points + ₹500 Cash Reward',
    detail: 'Milestone cash bonus directly verified by Vardhman team',
    color: 'border-t-emerald-600',
  },
  {
    milestone: 'Dost Ki Job Lagte Hi',
    reward: '₹1,000 Cash Reward / 2,000 Points',
    detail: 'Hospital joining confirm hone par full placement reward',
    color: 'border-t-amber-500',
  },
  {
    milestone: 'Top Referrer of Month',
    reward: '₹5,000 + Certificate + Top Badge',
    detail: 'Monthly Jaipur / Rajasthan / All India Champion Award',
    color: 'border-t-rose-500',
  },
  {
    milestone: 'Hospital-to-Hospital Refer',
    reward: '1,000 Points per Verified Hospital',
    detail: 'Employer kisi doosre Hospital / Medical College ko refer kare',
    color: 'border-t-indigo-600',
  },
] as const;

const STATUS_BADGE: Record<ReferralStatus, { label: string; cls: string }> = {
  link_clicked: { label: 'Link Clicked', cls: 'bg-slate-100 text-slate-700' },
  registered: { label: 'Registered', cls: 'bg-sky-50 text-[#0B4F8C]' },
  cv_uploaded: { label: 'CV Uploaded', cls: 'bg-teal-50 text-[#0F766E]' },
  applied: { label: 'Applied', cls: 'bg-indigo-50 text-indigo-800' },
  placed: { label: 'Placed', cls: 'bg-amber-50 text-amber-800' },
  reward_earned: { label: 'Reward Earned', cls: 'bg-emerald-50 text-emerald-800' },
  rejected_fake: { label: 'Rejected / Fake', cls: 'bg-red-50 text-red-700' },
};

export const ReferralView: React.FC<ReferralViewProps> = ({
  user,
  candidateProfile,
  employerProfile,
  inboundRefCode,
  onNavigate,
  onOpenAuthModal,
}) => {
  const [myCode, setMyCode] = useState<string>('');
  const [myDisplayName, setMyDisplayName] = useState<string>('');
  const [referralRecords, setReferralRecords] = useState<ReferralRecord[]>([]);
  const [redemptions, setRedemptions] = useState<RewardRedemption[]>([]);
  const [leaderboard, setLeaderboard] = useState<ReferralCodePublic[]>([]);
  const [leaderboardFilter, setLeaderboardFilter] = useState<'All India' | 'Rajasthan' | 'Jaipur'>(
    'All India'
  );
  const [inboundReferrerInfo, setInboundReferrerInfo] = useState<ReferralCodePublic | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [activePoster, setActivePoster] = useState<PosterVariant>('poster1');
  const [downloadingPoster, setDownloadingPoster] = useState<PosterVariant | null>(null);

  // Invite Friends Form
  const [friendName, setFriendName] = useState('');
  const [friendPhone, setFriendPhone] = useState('');
  const [friendType, setFriendType] = useState<'doctor' | 'hospital'>('doctor');
  const [inviteSending, setInviteSending] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<{
    message: string;
    waUrl: string;
    smsUrl: string;
  } | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Points Redemption Form
  const [selectedReward, setSelectedReward] = useState<RewardOption>('Mobile Recharge');
  const [redeemPhone, setRedeemPhone] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemNotice, setRedeemNotice] = useState<string | null>(null);

  const previewCode = myCode || (employerProfile ? 'JH2026-0001' : 'JN2026-0001');
  const previewName =
    myDisplayName ||
    candidateProfile?.fullName ||
    employerProfile?.hospitalName ||
    user?.displayName ||
    'Dr. JobsNath Member';
  const shareUrl = useMemo(() => buildReferralUrl(previewCode), [previewCode]);

  const stats = useMemo(
    () => computeReferralStats(referralRecords, redemptions),
    [referralRecords, redemptions]
  );

  // Resolve inbound referrer public card (zero UID exposed)
  useEffect(() => {
    if (!inboundRefCode || !isValidReferralCodeFormat(inboundRefCode)) {
      setInboundReferrerInfo(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'referralCodes', inboundRefCode));
        if (!cancelled && snap.exists()) {
          setInboundReferrerInfo(snap.data() as ReferralCodePublic);
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [inboundRefCode]);

  // Generate QR code whenever shareUrl changes
  useEffect(() => {
    let active = true;
    void generateQrDataUrl(shareUrl).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  // Load Leaderboard from public referralCodes collection
  const loadLeaderboard = async () => {
    try {
      const snap = await getDocs(query(collection(db, 'referralCodes'), limit(25)));
      const rows = snap.docs.map((d) => d.data() as ReferralCodePublic);
      setLeaderboard(rows);
    } catch {
      // Public list fallback
    }
  };

  useEffect(() => {
    void loadLeaderboard();
  }, []);

  // Ensure signed-in user referral identity + load referrals & redemptions
  useEffect(() => {
    if (!user) {
      setMyCode('');
      setMyDisplayName('');
      setReferralRecords([]);
      setRedemptions([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const role: 'candidate' | 'employer' =
          employerProfile && !candidateProfile ? 'employer' : 'candidate';
        const displayName =
          candidateProfile?.fullName ||
          employerProfile?.hospitalName ||
          user.displayName ||
          'JobsNath Member';
        const city = candidateProfile?.currentCity || employerProfile?.city || 'Jaipur';
        const state = employerProfile?.state || 'Rajasthan';

        const { account } = await ensureReferralIdentity({
          uid: user.uid,
          role,
          displayName,
          city,
          state,
          photoDataUrl: candidateProfile?.photoDataUrl,
        });

        if (cancelled) return;
        setMyCode(account.referralCode);
        setMyDisplayName(account.displayName);
        if (candidateProfile?.phone || employerProfile?.phone) {
          setRedeemPhone((prev) => prev || candidateProfile?.phone || employerProfile?.phone || '');
        }

        const [refSnap, redSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'referrals'),
              where('referrerCode', '==', account.referralCode),
              limit(30)
            )
          ),
          getDocs(
            query(
              collection(db, 'rewardRedemptions'),
              where('uid', '==', user.uid),
              limit(20)
            )
          ),
        ]);

        if (cancelled) return;
        const recs: ReferralRecord[] = refSnap.docs.map((d) => ({
          ...(d.data() as Omit<ReferralRecord, 'id'>),
          id: d.id,
        }));
        const reds: RewardRedemption[] = redSnap.docs.map((d) => ({
          ...(d.data() as Omit<RewardRedemption, 'id'>),
          id: d.id,
        }));

        setReferralRecords(recs);
        setRedemptions(reds);

        if (recs.length > 0 || reds.length > 0) {
          const nextStats = computeReferralStats(recs, reds);
          await syncPublicReferralMetrics(account.referralCode, nextStats);
          await loadLeaderboard();
        }
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          handleFirestoreError(err, OperationType.GET, `referralAccounts/${user.uid}`);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, candidateProfile, employerProfile]);

  const filteredLeaderboard = useMemo(() => {
    return [...leaderboard]
      .filter((entry) => {
        if (leaderboardFilter === 'Jaipur') {
          return entry.city.toLowerCase().includes('jaipur');
        }
        if (leaderboardFilter === 'Rajasthan') {
          return (
            entry.state.toLowerCase().includes('rajasthan') ||
            ['jaipur', 'ajmer', 'kota', 'udaipur', 'jodhpur', 'bhilwara', 'alwar'].some((c) =>
              entry.city.toLowerCase().includes(c)
            )
          );
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.successfulReferrals - a.successfulReferrals ||
          b.totalPoints - a.totalPoints ||
          b.totalEarningsInr - a.totalEarningsInr
      )
      .slice(0, 10);
  }, [leaderboard, leaderboardFilter]);

  const shareMessage = `Aapke Dost ${previewName} ne aapko Jobsnath.com (By Vardhman Consultancy Services, Since 2012) pe Invite kiya hai! Doctor / Hospital Job ke liye mere Referral Link se register karein & apna CV upload karein: ${shareUrl} (Code: ${previewCode})`;

  const handleCopyLink = async (text = shareUrl, label = 'Referral link copied!') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(label);
      setTimeout(() => setCopiedMsg(null), 2600);
    } catch {
      setCopiedMsg(`Share URL: ${text}`);
    }
  };

  const handleDownloadPoster = async (variant: PosterVariant) => {
    setDownloadingPoster(variant);
    try {
      const png = await renderReferralPosterPng({
        variant,
        userName: previewName,
        referralCode: previewCode,
        referralUrl: shareUrl,
      });
      if (!png) return;
      const a = document.createElement('a');
      a.href = png;
      a.download = `JobsNath-Referral-${previewCode}-${variant}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloadingPoster(null);
    }
  };

  const handleInviteFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInviteFeedback(null);

    if (!user || !myCode) {
      onOpenAuthModal('jobseeker');
      return;
    }

    if (friendName.trim().length < 2) {
      setInviteError('Please enter your friend or hospital contact name.');
      return;
    }
    if (!validatePhone(friendPhone)) {
      setInviteError('Please enter a valid 10-digit mobile number.');
      return;
    }

    const digits = normalizePhoneDigits(friendPhone);
    const myPhoneDigits = normalizePhoneDigits(
      candidateProfile?.phone || employerProfile?.phone || ''
    );
    if (myPhoneDigits && digits === myPhoneDigits) {
      setInviteError('Self-referral not allowed: Cannot invite your own mobile number.');
      return;
    }

    setInviteSending(true);
    const docId = `${myCode}__${digits}`;
    try {
      const existingSnap = await getDoc(doc(db, 'referrals', docId));
      if (existingSnap.exists()) {
        setInviteError('One Mobile One Registration Rule: An invite for this mobile already exists.');
        setInviteSending(false);
        return;
      }

      const newRecord = {
        referrerCode: myCode,
        referrerName: previewName,
        createdByUid: user.uid,
        referredName: friendName.trim().slice(0, 120),
        referredPhone: friendPhone.trim().slice(0, 20),
        referredType: friendType,
        status: 'link_clicked' as const,
        pointsAwarded: 0,
        cashRewardInr: 0,
        rewardApprovalStatus: 'pending' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'referrals', docId), newRecord);

      setReferralRecords((prev) => [
        {
          id: docId,
          ...newRecord,
          createdAt: null,
          updatedAt: null,
        },
        ...prev,
      ]);

      const inviteText = `Namaste ${friendName.trim()}, Aapke Dost Ne Aapko Jobsnath.com pe Invite Kiya Hai! Register & Upload CV via ${shareUrl} (Code: ${myCode})`;
      setInviteFeedback({
        message: `Invite logged for ${friendName.trim()} (${friendPhone.trim()}). Click below to send instantly on WhatsApp or SMS:`,
        waUrl: buildWhatsAppShareUrl(inviteText, friendPhone),
        smsUrl: buildSmsShareUrl(inviteText, friendPhone),
      });
      setFriendName('');
      setFriendPhone('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `referrals/${docId}`);
    } finally {
      setInviteSending(false);
    }
  };

  const handleRedeemPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    setRedeemNotice(null);

    if (!user || !myCode) {
      onOpenAuthModal('jobseeker');
      return;
    }

    const catalogItem = REWARD_CATALOG.find((r) => r.option === selectedReward);
    if (!catalogItem) return;

    if (stats.availablePoints < catalogItem.minPoints) {
      setRedeemNotice(
        `You need ${catalogItem.minPoints} points for ${catalogItem.option}. Current available balance: ${stats.availablePoints} pts.`
      );
      return;
    }
    if (!validatePhone(redeemPhone)) {
      setRedeemNotice('Please enter a valid 10-digit UPI / Recharge mobile number.');
      return;
    }

    setRedeemBusy(true);
    try {
      const cleanPayload = {
        uid: user.uid,
        referralCode: myCode,
        applicantName: previewName,
        contactPhone: redeemPhone.trim().slice(0, 20),
        rewardOption: catalogItem.option,
        pointsUsed: catalogItem.minPoints,
        equivalentInr: catalogItem.equivalentInr,
        payoutNote: `Redeem ${catalogItem.option} on ${redeemPhone.trim()}`,
        status: 'pending' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const created = await addDoc(collection(db, 'rewardRedemptions'), cleanPayload);
      setRedemptions((prev) => [
        {
          id: created.id,
          uid: cleanPayload.uid,
          referralCode: cleanPayload.referralCode,
          applicantName: cleanPayload.applicantName,
          contactPhone: cleanPayload.contactPhone,
          rewardOption: cleanPayload.rewardOption,
          pointsUsed: cleanPayload.pointsUsed,
          equivalentInr: cleanPayload.equivalentInr,
          payoutNote: cleanPayload.payoutNote,
          status: 'pending',
          createdAt: null,
          updatedAt: null,
        },
        ...prev,
      ]);
      setRedeemNotice(
        `Redemption request submitted for ${catalogItem.option} (₹${catalogItem.equivalentInr}). Vardhman team will process within 24 hours.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'rewardRedemptions');
    } finally {
      setRedeemBusy(false);
    }
  };

  return (
    <div className="bg-slate-50">
      {/* Inbound Referral Code Welcome Banner */}
      {inboundRefCode && (
        <div className="bg-gradient-to-r from-amber-500 via-amber-400 to-emerald-400 text-slate-950 border-b border-amber-600/30">
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Gift className="w-6 h-6 text-[#061C3B] shrink-0 mt-0.5" />
              <div>
                <p className="font-display text-sm sm:text-base font-extrabold">
                  Invited via Referral Code{' '}
                  <span className="font-mono bg-white/80 px-2 py-0.5 rounded">
                    {inboundRefCode}
                  </span>
                  {inboundReferrerInfo
                    ? ` by ${inboundReferrerInfo.displayName} (${inboundReferrerInfo.city})`
                    : ''}
                </p>
                <p className="text-xs font-medium text-slate-900 mt-0.5">
                  Register & Upload Your CV (Without CV No Submit Rule) — your referrer earns Points
                  instantly and ₹1,000 Cash Reward upon your placement!
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('jobseeker-register')}
                className="px-4 py-2 bg-[#061C3B] text-white text-xs font-bold rounded-lg hover:bg-[#0B4F8C] cursor-pointer"
              >
                Register Doctor & Upload CV →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('employer-register')}
                className="px-4 py-2 bg-white text-slate-900 text-xs font-bold rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Register Hospital
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section: Blue + Green + Gold Premium */}
      <section className="relative bg-gradient-to-br from-[#061C3B] via-[#0B4F8C] to-[#0F766E] text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(245,158,11,0.22),transparent_48%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.22),transparent_48%)]"
        />

        <div className="relative max-w-[1380px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>JobsNath Refer & Earn · jobsnath.com/refer</span>
              </div>

              <h1 className="font-display text-[clamp(2.1rem,3.6vw,3.3rem)] font-extrabold tracking-tight leading-[1.08] text-balance">
                Refer Karo - Earn Karo -{' '}
                <span className="text-amber-300">Doctor Ko Job Dilao</span>
              </h1>

              <p className="text-base sm:text-xl font-semibold text-emerald-200 leading-snug">
                Aapka Ek Referral - Kisi Doctor Ka Future + Aapka Reward
              </p>

              <p className="text-sm text-sky-100 leading-relaxed max-w-2xl">
                By {COMPANY_INFO.parentCompany} · Since {COMPANY_INFO.establishedYear} ·{' '}
                {COMPANY_INFO.domain} — Earn 100 Points on every Doctor registration + CV upload,
                ₹1,000 Cash Reward when your friend gets placed, and 1,000 Points per Verified
                Hospital referral!
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="bg-white/10 border border-white/20 rounded-xl p-3.5">
                  <p className="font-display text-xl font-extrabold text-amber-300 tabular-nums">
                    100 Pts
                  </p>
                  <p className="text-[11px] text-sky-100 mt-0.5">Per Verified CV Referral</p>
                </div>
                <div className="bg-white/10 border border-white/20 rounded-xl p-3.5">
                  <p className="font-display text-xl font-extrabold text-emerald-300 tabular-nums">
                    ₹1,000
                  </p>
                  <p className="text-[11px] text-sky-100 mt-0.5">Dost Ki Job Lagte Hi</p>
                </div>
                <div className="bg-white/10 border border-white/20 rounded-xl p-3.5">
                  <p className="font-display text-xl font-extrabold text-white tabular-nums">
                    ₹5,000
                  </p>
                  <p className="text-[11px] text-sky-100 mt-0.5">Top Referrer of Month</p>
                </div>
                <div className="bg-white/10 border border-white/20 rounded-xl p-3.5">
                  <p className="font-display text-xl font-extrabold text-sky-300 tabular-nums">
                    1,000 Pts
                  </p>
                  <p className="text-[11px] text-sky-100 mt-0.5">Per Verified Hospital</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                {!user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenAuthModal('jobseeker')}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-amber-400 text-slate-950 text-sm font-extrabold rounded-lg hover:bg-amber-300 shadow-lg cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      Login to Get My JN2026 Referral Link
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuthModal('employer')}
                      className="inline-flex items-center gap-2 px-5 py-3 bg-white/15 border border-white/30 text-white text-sm font-bold rounded-lg hover:bg-white/25 cursor-pointer"
                    >
                      <Building2 className="w-4 h-4" />
                      Hospital Referrer Login (JH2026)
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCopyLink()}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-amber-400 text-slate-950 text-sm font-extrabold rounded-lg hover:bg-amber-300 shadow-lg cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                    Copy My Link ({previewCode})
                  </button>
                )}
              </div>
            </div>

            {/* Hero Image */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden border-2 border-amber-300/60 shadow-2xl relative aspect-[16/10]">
                <ResilientImage
                  src={PORTAL_IMAGES.heroDoctorReferral}
                  alt="Happy senior doctor referring a smiling colleague doctor inside a modern Indian super-specialty hospital"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-900/50 to-transparent p-5">
                  <p className="text-xs font-bold text-amber-300">
                    Privacy Guarantee: Firebase ID Confidential, Kabhi Out Nahi Hogi
                  </p>
                  <p className="text-sm font-bold text-white mt-0.5">
                    Share via Unique Code Only · {buildDisplayReferralLink(previewCode)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How Referral Works — 4 Steps */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 py-12">
        <div className="mb-7">
          <p className="text-xs font-bold text-[#0F766E]">Simple 4-Step Process</p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
            How Referral Works — 4 Steps Me Reward Paayein
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {STEPS.map((item) => (
            <div
              key={item.step}
              className={`border border-slate-200 border-t-4 ${item.accent} rounded-xl p-6 space-y-2 shadow-xs`}
            >
              <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#0B4F8C]">
                {item.step}
              </span>
              <h3 className="font-display text-lg font-bold text-slate-900">{item.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* My Referral Dashboard + Copy/Share Link + Live Metrics */}
      <section id="my-referral-hub" className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-12">
        <div className="bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="text-xs font-bold text-[#0F766E]">
                Live Referral Dashboard · {previewName}
              </p>
              <h2 className="font-display text-2xl font-extrabold text-slate-900 mt-0.5">
                My Referral Link, Points & Earnings
              </h2>
            </div>
            {user ? (
              <div className="flex items-center gap-2 font-mono text-xs bg-sky-50 border border-sky-200 px-3.5 py-2 rounded-lg text-[#0B4F8C] font-bold">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                <span>Your Confidential Code: {previewCode}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuthModal('jobseeker')}
                className="px-4 py-2 bg-[#0B4F8C] text-white text-xs font-bold rounded-lg hover:bg-[#093e6f] cursor-pointer"
              >
                Sign In to Activate Live Tracking
              </button>
            )}
          </div>

          {/* 5 KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-xl bg-sky-50/60 border border-sky-200">
              <p className="text-xs text-slate-600">Total Referrals</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#0B4F8C] tabular-nums">
                {stats.totalReferrals}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {stats.successfulReferrals} Verified CVs
              </p>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <p className="text-xs text-slate-600">Total Earnings</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700 tabular-nums">
                ₹{stats.totalCashEarningsInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {stats.placedReferrals} Placements
              </p>
            </div>
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200">
              <p className="text-xs text-slate-600">Total Points</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-amber-700 tabular-nums">
                {stats.availablePoints.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Earned: {stats.totalPointsEarned} · Used: {stats.redeemedPoints}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-600">Pending Rewards</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                ₹{stats.pendingCashInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Under Admin Review</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-600">Paid Rewards</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#0F766E] tabular-nums">
                ₹{stats.paidCashInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Settled by VCS</p>
            </div>
          </div>

          {/* 1. My Referral Link + 1-Click Share Buttons */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center bg-slate-50 border border-slate-200 rounded-xl p-5">
            <div className="lg:col-span-7 space-y-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                1. My Unique Referral Link (Doctor: JN2026 · Hospital: JH2026)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex-1 flex items-center gap-2 bg-white border border-slate-300 rounded-lg px-3.5 py-2.5">
                  <Link2 className="w-4 h-4 text-[#0B4F8C] shrink-0" />
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="My unique referral link"
                    className="w-full text-xs sm:text-sm font-mono text-slate-900 bg-transparent focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyLink()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-xs font-bold rounded-lg hover:bg-[#093e6f] whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </button>
              </div>
              {copiedMsg && (
                <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {copiedMsg}
                </p>
              )}

              {/* 1-Click Social Share Buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={buildWhatsAppShareUrl(shareMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-lg transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Share
                </a>
                <a
                  href="https://www.instagram.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    void handleCopyLink(
                      shareMessage,
                      'Referral link & caption copied! Paste directly in your Instagram Story or Bio.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-pink-600 to-amber-500 text-white text-xs font-bold rounded-lg hover:opacity-95 transition-opacity"
                >
                  <Instagram className="w-3.5 h-3.5" />
                  Instagram Share
                </a>
                <a
                  href={buildFacebookShareUrl(shareUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1877F2] hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Facebook Share
                </a>
                <a
                  href={buildSmsShareUrl(shareMessage)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  SMS Share
                </a>
                <a
                  href={buildEmailShareUrl(
                    'Doctor / Hospital Referral Invitation — JobsNath.com',
                    shareMessage
                  )}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold rounded-lg transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-[#0B4F8C]" />
                  Email Share
                </a>
              </div>
            </div>

            {/* Live Scannable QR Preview */}
            <div className="lg:col-span-5 flex items-center gap-4 bg-white border border-slate-200 rounded-xl p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code for ${previewCode}`}
                  className="w-24 h-24 rounded-lg border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-24 h-24 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <QrCode className="w-8 h-8 text-slate-400" />
                </div>
              )}
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-bold text-[#0F766E]">Auto-Generated Referral QR</p>
                <p className="font-mono text-sm font-extrabold text-slate-900">{previewCode}</p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Scan opens <span className="font-mono">{buildDisplayReferralLink(previewCode)}</span>{' '}
                  without exposing your Firebase ID.
                </p>
                <button
                  type="button"
                  onClick={() => void handleDownloadPoster('poster1')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B4F8C] hover:underline cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Poster With QR
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Reward Tiers + Redeem Points */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-12 space-y-8">
        <div>
          <p className="text-xs font-bold text-[#0B4F8C]">Live Reward Structure</p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
            Referral Reward System & Hospital Bonus
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {REWARD_TIERS.map((tier) => (
            <div
              key={tier.milestone}
              className={`bg-white border border-slate-200 border-t-4 ${tier.color} rounded-xl p-5 flex flex-col justify-between shadow-xs`}
            >
              <div>
                <p className="text-xs font-bold text-slate-500">{tier.milestone}</p>
                <p className="mt-1 font-display text-lg font-extrabold text-slate-900">
                  {tier.reward}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{tier.detail}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Points Redemption Center */}
        <div className="bg-gradient-to-r from-[#061C3B] via-[#0B4F8C] to-[#0F766E] text-white rounded-2xl p-6 sm:p-8 shadow-md">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-6 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                <Gift className="w-4 h-4" />
                <span>Points Se Reward Redeem Karein</span>
              </div>
              <h3 className="font-display text-2xl font-extrabold">
                Redeem Your {stats.availablePoints.toLocaleString('en-IN')} Available Points
              </h3>
              <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
                Convert earned referral points anytime into Amazon Vouchers, Mobile Recharge, Direct
                Cash Transfer (UPI/NEFT), or Free Jobsnath Premium Membership.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                {REWARD_CATALOG.map((item) => (
                  <button
                    key={item.option}
                    type="button"
                    onClick={() => setSelectedReward(item.option)}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      selectedReward === item.option
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                    }`}
                  >
                    <p className="text-xs font-extrabold">{item.option}</p>
                    <p
                      className={`text-[11px] font-mono mt-0.5 ${
                        selectedReward === item.option ? 'text-slate-900' : 'text-emerald-200'
                      }`}
                    >
                      {item.minPoints} Pts → ₹{item.equivalentInr} Value
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleRedeemPoints}
              className="lg:col-span-6 bg-white text-slate-900 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <h4 className="font-display text-lg font-bold text-slate-900">
                Claim: {selectedReward}
              </h4>
              <p className="text-xs text-slate-600">
                Selected reward requires{' '}
                <strong className="font-mono text-[#0B4F8C]">
                  {REWARD_CATALOG.find((r) => r.option === selectedReward)?.minPoints} Points
                </strong>
                . Verified payouts are settled within 24 hours by Vardhman Consultancy Services.
              </p>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mobile / UPI Number for Reward Delivery *
                </label>
                <input
                  type="tel"
                  required
                  value={redeemPhone}
                  onChange={(e) => setRedeemPhone(e.target.value)}
                  placeholder="+91 94627 89111"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              {redeemNotice && (
                <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs font-medium text-[#0B4F8C]">
                  {redeemNotice}
                </div>
              )}
              <button
                type="submit"
                disabled={redeemBusy}
                className="w-full py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-sm font-bold rounded-lg hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {redeemBusy ? 'Submitting Request...' : `Redeem ${selectedReward}`}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* 3 Beautiful Referral Posters + QR + Instant PNG Download */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-bold text-[#0F766E]">2. My Referral Posters (With Auto QR)</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              3 Ready-to-Share Posters Personalized With Your Name & QR Code
            </h2>
          </div>
          <div className="inline-flex gap-1 p-1 bg-slate-200/80 rounded-lg w-fit">
            {(['poster1', 'poster2', 'poster3'] as const).map((p, idx) => (
              <button
                key={p}
                type="button"
                onClick={() => setActivePoster(p)}
                className={`px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                  activePoster === p ? 'bg-white text-[#0B4F8C] shadow-xs' : 'text-slate-600'
                }`}
              >
                Poster {idx + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* POSTER 1 */}
          <article
            className={`rounded-2xl overflow-hidden border-2 transition-all flex flex-col justify-between bg-gradient-to-br from-[#061C3B] via-[#0B4F8C] to-[#0F766E] text-white shadow-lg ${
              activePoster === 'poster1' ? 'border-amber-400 ring-2 ring-amber-300/50' : 'border-slate-200'
            }`}
          >
            <div>
              <div className="p-4 flex items-center justify-between border-b border-white/15">
                <span className="text-xs font-extrabold text-amber-300">POSTER 1 · REFER & EARN</span>
                <span className="font-mono text-xs font-bold bg-white/15 px-2.5 py-0.5 rounded">
                  {previewCode}
                </span>
              </div>
              <div className="aspect-[16/10] w-full overflow-hidden">
                <ResilientImage
                  src={PORTAL_IMAGES.heroDoctorReferral}
                  alt="Refer Karo 1000 Rs Kamao Doctor Poster"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-amber-300">
                  Refer Karo - ₹1,000 Kamao
                </h3>
                <p className="text-xs text-sky-100 font-semibold">
                  Apne Dost Doctor Ko Jobsnath.com Pe Refer Karo
                </p>
              </div>
            </div>

            <div className="m-4 mt-0 bg-white text-slate-900 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${previewCode}`}
                    className="w-16 h-16 rounded border border-slate-200 shrink-0"
                  />
                )}
                <div className="min-w-0 text-[11px] space-y-0.5">
                  <p className="font-bold text-[#0B4F8C] truncate">{previewName}</p>
                  <p className="font-mono font-semibold text-slate-700 truncate">
                    {buildDisplayReferralLink(previewCode)}
                  </p>
                  <p className="text-slate-600">Call: {COMPANY_INFO.mobileRaw}</p>
                  <p className="text-slate-500 truncate">{COMPANY_INFO.email} · www.Jobsnath.com</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={downloadingPoster === 'poster1'}
                  onClick={() => void handleDownloadPoster('poster1')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-[#0B4F8C] text-white text-xs font-bold rounded-lg hover:bg-[#093e6f] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingPoster === 'poster1' ? 'Rendering...' : 'Download PNG'}
                </button>
                <a
                  href={buildWhatsAppShareUrl(shareMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-[#16A34A] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </a>
              </div>
            </div>
          </article>

          {/* POSTER 2 */}
          <article
            className={`rounded-2xl overflow-hidden border-2 transition-all flex flex-col justify-between bg-gradient-to-br from-[#064E3B] via-[#0F766E] to-[#0B4F8C] text-white shadow-lg ${
              activePoster === 'poster2' ? 'border-amber-400 ring-2 ring-amber-300/50' : 'border-slate-200'
            }`}
          >
            <div>
              <div className="p-4 flex items-center justify-between border-b border-white/15">
                <span className="text-xs font-extrabold text-emerald-200">
                  POSTER 2 · DOST KO JOB DILAO
                </span>
                <span className="font-mono text-xs font-bold bg-white/15 px-2.5 py-0.5 rounded">
                  {previewCode}
                </span>
              </div>
              <div className="aspect-[16/10] w-full overflow-hidden">
                <ResilientImage
                  src={PORTAL_IMAGES.posterDoctorsSmile}
                  alt="Two smiling Indian doctors referral poster"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-white">
                  Ek Dost Ki Job - Ek Aapka Reward
                </h3>
                <p className="text-xs text-emerald-100 font-semibold">
                  Share Your Referral Link · Pan-India Hospitals & Medical Colleges
                </p>
              </div>
            </div>

            <div className="m-4 mt-0 bg-white text-slate-900 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${previewCode}`}
                    className="w-16 h-16 rounded border border-slate-200 shrink-0"
                  />
                )}
                <div className="min-w-0 text-[11px] space-y-0.5">
                  <p className="font-bold text-[#0F766E] truncate">{previewName}</p>
                  <p className="font-mono font-semibold text-slate-700 truncate">
                    {buildDisplayReferralLink(previewCode)}
                  </p>
                  <p className="text-slate-600">Call: {COMPANY_INFO.mobileRaw}</p>
                  <p className="text-slate-500 truncate">{COMPANY_INFO.email} · www.Jobsnath.com</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={downloadingPoster === 'poster2'}
                  onClick={() => void handleDownloadPoster('poster2')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-[#0F766E] text-white text-xs font-bold rounded-lg hover:bg-teal-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingPoster === 'poster2' ? 'Rendering...' : 'Download PNG'}
                </button>
                <a
                  href={buildWhatsAppShareUrl(shareMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-[#16A34A] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </a>
              </div>
            </div>
          </article>

          {/* POSTER 3 */}
          <article
            className={`rounded-2xl overflow-hidden border-2 transition-all flex flex-col justify-between bg-gradient-to-br from-[#171238] via-[#0B4F8C] to-[#B45309] text-white shadow-lg ${
              activePoster === 'poster3' ? 'border-amber-400 ring-2 ring-amber-300/50' : 'border-slate-200'
            }`}
          >
            <div>
              <div className="p-4 flex items-center justify-between border-b border-white/15">
                <span className="text-xs font-extrabold text-amber-300">
                  POSTER 3 · TOP REFERRER
                </span>
                <span className="font-mono text-xs font-bold bg-white/15 px-2.5 py-0.5 rounded">
                  {previewCode}
                </span>
              </div>
              <div className="aspect-[16/10] w-full overflow-hidden">
                <ResilientImage
                  src={PORTAL_IMAGES.posterTopTrophy}
                  alt="Top Referrer of Month 5000 Rs Jeeto Trophy Poster"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-amber-300">
                  Top Referrer of Month - ₹5,000 Jeeto
                </h3>
                <p className="text-xs text-sky-100 font-semibold">
                  + Official Certificate + Top Referrer Badge + T-Shirt Gift
                </p>
              </div>
            </div>

            <div className="m-4 mt-0 bg-white text-slate-900 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${previewCode}`}
                    className="w-16 h-16 rounded border border-slate-200 shrink-0"
                  />
                )}
                <div className="min-w-0 text-[11px] space-y-0.5">
                  <p className="font-bold text-[#0B4F8C] truncate">{previewName}</p>
                  <p className="font-mono font-semibold text-slate-700 truncate">
                    {buildDisplayReferralLink(previewCode)}
                  </p>
                  <p className="text-slate-600">Call: {COMPANY_INFO.mobileRaw}</p>
                  <p className="text-slate-500 truncate">{COMPANY_INFO.email} · www.Jobsnath.com</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={downloadingPoster === 'poster3'}
                  onClick={() => void handleDownloadPoster('poster3')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-amber-500 text-slate-950 text-xs font-extrabold rounded-lg hover:bg-amber-400 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingPoster === 'poster3' ? 'Rendering...' : 'Download PNG'}
                </button>
                <a
                  href={buildWhatsAppShareUrl(shareMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-[#16A34A] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </a>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Leaderboard + Invite Friends Form Grid */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* 3. Referral Leaderboard Top 10 */}
        <div className="lg:col-span-7 bg-white border border-slate-200 border-t-4 border-t-amber-500 rounded-2xl p-6 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-6 h-6 text-amber-500" />
              <div>
                <p className="text-xs font-bold text-[#0F766E]">3. Referral Leaderboard (Top 10)</p>
                <h2 className="font-display text-xl font-extrabold text-slate-900">
                  Top Referrers — {leaderboardFilter}
                </h2>
              </div>
            </div>

            <div className="inline-flex gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Jaipur', 'Rajasthan', 'All India'] as const).map((region) => (
                <button
                  key={region}
                  type="button"
                  onClick={() => setLeaderboardFilter(region)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                    leaderboardFilter === region
                      ? 'bg-[#0B4F8C] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {region}
                </button>
              ))}
            </div>
          </div>

          {filteredLeaderboard.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600 bg-slate-50 rounded-xl">
              No referrers recorded in {leaderboardFilter} yet — sign in & send your first referral
              to claim #1 Spot (₹5,000 Monthly Prize)!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-3">Referrer & Code</th>
                    <th className="py-2.5 px-3">City</th>
                    <th className="py-2.5 px-3 text-right">Referrals</th>
                    <th className="py-2.5 px-3 text-right">Earnings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLeaderboard.map((entry, idx) => (
                    <tr key={entry.code} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-mono font-extrabold text-xs text-[#0B4F8C]">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          {entry.photoDataUrl ? (
                            <img
                              src={entry.photoDataUrl}
                              alt={entry.displayName}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center text-[11px] font-bold text-[#0B4F8C] shrink-0">
                              {entry.displayName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                              {entry.displayName}
                              {entry.isTopReferrer && (
                                <Award className="w-3.5 h-3.5 text-amber-500 inline ml-1" />
                              )}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {entry.code} · {entry.ownerRole === 'employer' ? 'Hospital' : 'Doctor'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">{entry.city}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {entry.successfulReferrals}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        ₹{entry.totalEarningsInr.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 5. Invite Friends Form */}
        <div className="lg:col-span-5 bg-white border border-slate-200 border-t-4 border-t-[#0F766E] rounded-2xl p-6 space-y-5 shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <UserPlus className="w-6 h-6 text-[#0F766E]" />
            <div>
              <p className="text-xs font-bold text-[#0B4F8C]">5. Direct Invite Form</p>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                Invite Friends via SMS & WhatsApp
              </h2>
            </div>
          </div>

          <form onSubmit={handleInviteFriend} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFriendType('doctor')}
                className={`py-2 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                  friendType === 'doctor' ? 'bg-white text-[#0B4F8C] shadow-xs' : 'text-slate-600'
                }`}
              >
                Refer Doctor (100+ Pts)
              </button>
              <button
                type="button"
                onClick={() => setFriendType('hospital')}
                className={`py-2 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                  friendType === 'hospital'
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Refer Hospital (1,000 Pts)
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {friendType === 'hospital' ? 'Hospital / Director Name *' : 'Dost Doctor Ka Naam *'}
              </label>
              <input
                type="text"
                required
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder={
                  friendType === 'hospital' ? 'e.g.Apex Multi-Specialty Hospital' : 'e.g. Dr. Rahul Sharma'
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Mobile Number *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={friendPhone}
                  onChange={(e) => setFriendPhone(e.target.value)}
                  placeholder="+91 98290 12345"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            {inviteError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {inviteError}
              </div>
            )}

            {inviteFeedback && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-2.5">
                <p className="font-semibold">{inviteFeedback.message}</p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={inviteFeedback.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#16A34A] text-white font-bold rounded-lg"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Send WhatsApp Invite
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={inviteFeedback.smsUrl}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white font-bold rounded-lg"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send SMS Invite
                  </a>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={inviteSending}
              className="w-full py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-sm font-bold rounded-lg hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {inviteSending
                ? 'Creating Tracked Invite...'
                : user
                  ? 'Generate WhatsApp & SMS Invite'
                  : 'Sign In to Send Tracked Invite'}
            </button>
          </form>
        </div>
      </section>

      {/* 4. Live Referral History Table */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-12">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0B4F8C]">4. Live Tracking Ledger</p>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                My Referral History ({referralRecords.length})
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Live Pipeline: Link Clicked → Registered → CV Uploaded → Applied → Placed → Reward Earned
            </p>
          </div>

          {referralRecords.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                {user ? 'No Referrals Tracked Yet' : 'Sign In to View Your Live Referral History'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Invite a doctor or hospital using the form above or share your referral poster to
                track every step live.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4">Referred Person / Hospital</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Job Applied</th>
                    <th className="py-3.5 px-4">Live Status</th>
                    <th className="py-3.5 px-4 text-right">Points</th>
                    <th className="py-3.5 px-4 text-right">Cash Reward</th>
                    <th className="py-3.5 px-4">VCS Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {referralRecords.map((rec) => {
                    const st = STATUS_BADGE[rec.status];
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">{rec.referredName}</p>
                          <p className="text-xs font-mono text-slate-500">{rec.referredPhone}</p>
                        </td>
                        <td className="py-3.5 px-4 text-xs capitalize text-slate-700">
                          {rec.referredType}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700">
                          {rec.appliedJobTitle || 'Pending application'}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2.5 py-1 text-xs font-bold rounded-md ${st.cls}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-[#0B4F8C] tabular-nums">
                          {rec.pointsAwarded} pts
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums">
                          ₹{rec.cashRewardInr}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold capitalize text-slate-600">
                          {rec.rewardApprovalStatus.replace('_', ' ')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 6. Referral Terms & 7. Employer Referral Section */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-16 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0B4F8C]">
            <ShieldCheck className="w-4 h-4" />
            <span>6. Referral Terms & Anti-Fraud Policy</span>
          </div>
          <h3 className="font-display text-xl font-extrabold text-slate-900">
            Referral Rules & Verification Policy
          </h3>
          <ul className="space-y-2.5 text-sm text-slate-700">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <span>
                <strong>One Mobile One Registration Rule:</strong> Ek mobile number sirf ek hi
                referral account me count hoga. Duplicate mobile referrals reject honge.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <span>
                <strong>Without CV No Submit Rule:</strong> Doctor ko full form (25% min) aur
                mandatory CV Upload karna zaroori hai tabhi referral Points unlock honge.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <span>
                <strong>No Self / Fake Referral:</strong> Apna link khud use karna ya fake entries
                daalna Firestore security rules aur Admin audit dwara block kiya jata hai.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <span>
                <strong>Firebase ID Confidentiality:</strong> Aapka referral link sirf aapke unique
                JN2026/JH2026 number se chalta hai — Firebase ID kabhi public nahi hoti.
              </span>
            </li>
          </ul>
        </div>

        <div className="bg-gradient-to-br from-emerald-50 via-white to-sky-50 border border-emerald-200 border-t-4 border-t-[#0F766E] rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F766E]">
              <Building2 className="w-4 h-4" />
              <span>7. Employer Hospital-to-Hospital Referral</span>
            </div>
            <h3 className="font-display text-xl font-extrabold text-slate-900">
              Hospital Dusre Hospital Ko Refer Kare = 1,000 Points
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every verified Hospital, Nursing Home, or Medical College receives its own{' '}
              <span className="font-mono font-bold text-[#0F766E]">JH2026-XXXX</span> link. Share it
              with sister hospitals, medical directors, or HR teams — earn{' '}
              <strong>1,000 Points</strong> on each verified hospital onboarding!
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('employer-register')}
              className="px-5 py-2.5 bg-[#0F766E] text-white text-xs font-bold rounded-lg hover:bg-teal-800 cursor-pointer"
            >
              Open Employer Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('jobseeker-register')}
              className="px-5 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-bold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Open Candidate Dashboard
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
