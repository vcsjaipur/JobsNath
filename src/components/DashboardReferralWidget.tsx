import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Building2,
  CheckCircle2,
  Copy,
  Gift,
  Instagram,
  Link2,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../firebase';
import {
  buildEmailShareUrl,
  buildFacebookShareUrl,
  buildReferralUrl,
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  computeReferralStats,
  ensureReferralIdentity,
  syncPublicReferralMetrics,
} from '../lib/referral';
import type { PageRoute, ReferralRecord, RewardRedemption } from '../types';

interface DashboardReferralWidgetProps {
  user: User;
  role: 'candidate' | 'employer';
  displayName: string;
  city: string;
  state: string;
  photoDataUrl?: string;
  onNavigate?: (page: PageRoute) => void;
}

export const DashboardReferralWidget: React.FC<DashboardReferralWidgetProps> = ({
  user,
  role,
  displayName,
  city,
  state,
  photoDataUrl,
  onNavigate,
}) => {
  const [myCode, setMyCode] = useState('');
  const [records, setRecords] = useState<ReferralRecord[]>([]);
  const [redemptions, setRedemptions] = useState<RewardRedemption[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { account } = await ensureReferralIdentity({
          uid: user.uid,
          role,
          displayName,
          city,
          state,
          photoDataUrl,
        });
        if (cancelled) return;
        setMyCode(account.referralCode);

        const [refSnap, redSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'referrals'),
              where('referrerCode', '==', account.referralCode),
              limit(25)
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

        const recs = refSnap.docs.map((d) => ({
          ...(d.data() as Omit<ReferralRecord, 'id'>),
          id: d.id,
        }));
        const reds = redSnap.docs.map((d) => ({
          ...(d.data() as Omit<RewardRedemption, 'id'>),
          id: d.id,
        }));
        setRecords(recs);
        setRedemptions(reds);

        if (recs.length > 0 || reds.length > 0) {
          const computed = computeReferralStats(recs, reds);
          await syncPublicReferralMetrics(account.referralCode, computed);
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
  }, [user.uid, role, displayName, city, state, photoDataUrl]);

  const stats = useMemo(() => computeReferralStats(records, redemptions), [records, redemptions]);
  const referralUrl = buildReferralUrl(myCode || (role === 'employer' ? 'JH2026-0001' : 'JN2026-0001'));
  const shareText = `Join JobsNath.com (By Vardhman Consultancy Services, Since 2012) via my referral link: ${referralUrl} (Code: ${myCode})`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-[#061C3B] via-[#0B4F8C] to-[#0F766E] text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Sparkles className="w-3.5 h-3.5" />
            {role === 'employer'
              ? 'Hospital Refer & Earn · 1,000 Points Per Verified Hospital'
              : 'Doctor Refer & Earn · 100 Pts on CV + ₹1,000 Cash on Placement'}
          </p>
          <h2 className="font-display text-2xl font-extrabold">
            {role === 'employer'
              ? `Hospital Referral Hub (${myCode || 'Loading...'})`
              : `My Referral Link & Rewards (${myCode || 'Loading...'})`}
          </h2>
          <p className="text-xs text-sky-100">
            Firebase UID stays confidential — share only your unique JobsNath referral ID.
          </p>
        </div>

        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('refer')}
            className="px-4 py-2.5 bg-amber-400 text-slate-950 text-xs font-extrabold rounded-lg hover:bg-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open QR Posters, Leaderboard & Redeem →
          </button>
        )}
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {role === 'employer' ? 'Verified Hospitals Referred' : 'Total Referrals'}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-[#0B4F8C] tabular-nums">
            {role === 'employer' ? stats.verifiedHospitalsReferred : stats.totalReferrals}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {role === 'employer' ? 'Hospital Referral Earnings' : 'My Earnings'}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            ₹{stats.totalCashEarningsInr.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">My Points Balance</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {stats.availablePoints.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Pending / Paid Cash</p>
          <p className="mt-1 font-display text-base font-bold text-slate-900 tabular-nums">
            ₹{stats.pendingCashInr} Pending · ₹{stats.paidCashInr} Paid
          </p>
        </div>
      </div>

      {/* My Referral Link & Share Buttons */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
          My Referral Link
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5">
            <Link2 className="w-4 h-4 text-[#0B4F8C] shrink-0" />
            <input
              type="text"
              readOnly
              value={referralUrl}
              aria-label="Personal referral URL"
              className="w-full text-xs sm:text-sm font-mono text-slate-900 bg-transparent focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-[#0B4F8C] text-white text-xs font-bold rounded-lg hover:bg-[#093e6f] whitespace-nowrap cursor-pointer"
          >
            {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied!' : 'Copy Link'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={buildWhatsAppShareUrl(shareText)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#16A34A] text-white text-xs font-bold rounded-lg"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </a>
          <a
            href="https://www.instagram.com/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void copyLink()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-pink-600 to-amber-500 text-white text-xs font-bold rounded-lg"
          >
            <Instagram className="w-3.5 h-3.5" />
            Instagram
          </a>
          <a
            href={buildFacebookShareUrl(referralUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1877F2] text-white text-xs font-bold rounded-lg"
          >
            <Share2 className="w-3.5 h-3.5" />
            Facebook
          </a>
          <a
            href={buildSmsShareUrl(shareText)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 text-white text-xs font-bold rounded-lg"
          >
            <Send className="w-3.5 h-3.5" />
            SMS / Email
          </a>
          <a
            href={buildEmailShareUrl('JobsNath.com Referral Invitation', shareText)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 text-slate-800 text-xs font-bold rounded-lg hover:bg-slate-50"
          >
            <Gift className="w-3.5 h-3.5 text-[#0B4F8C]" />
            Email Invite
          </a>
        </div>
      </div>

      {/* Referral History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900">
            Referral History ({records.length})
          </h3>
          {role === 'employer' && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
              <Building2 className="w-3.5 h-3.5" />
              1 Verified Hospital = 1,000 Points
            </span>
          )}
        </div>
        {records.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-600">
            No referrals recorded yet. Share your link above to track live referrals.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Referred Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Points</th>
                  <th className="py-3 px-4 text-right">Cash Reward</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {records.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {r.referredName}
                      <span className="block font-mono text-slate-500 font-normal">
                        {r.referredPhone}
                      </span>
                    </td>
                    <td className="py-3 px-4 capitalize">{r.referredType}</td>
                    <td className="py-3 px-4 capitalize font-semibold text-[#0B4F8C]">
                      {r.status.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                      {r.pointsAwarded} pts
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      ₹{r.cashRewardInr}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
