import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  BLOG_ARTICLES,
  COMPANY_INFO,
  PORTAL_IMAGES,
  RECRUITMENT_SERVICES,
} from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { syncClientQueryToEcosystem } from '../lib/ecosystemSync';
import { submitHospitalQueryToOpsPortal } from '../lib/opsPortalBridge';
import { JOBSNATH_PORTAL_TAGS, postToResumeGodamWebhook } from '../lib/resumeGodamApi';
import { sanitizeStr, validateEmail, validatePhone } from '../lib/validation';
import type { BlogArticle, PageRoute } from '../types';
import { BrandLogo } from './BrandLogo';
import { ResilientImage } from './ResilientImage';

export const AboutPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({
  onNavigate,
}) => {
  return (
    <div className="space-y-12 pb-16">
      <section className="bg-gradient-to-br from-[#061D3D] via-[#0B4F8C] to-[#0D6E6E] text-white">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-block bg-white rounded-xl px-3.5 py-2 shadow-md">
              <BrandLogo variant="jobsnath" size="header" />
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-balance">
              India's Dedicated Doctors & Hospital Recruitment Partner{' '}
              <span className="text-amber-300">Since 2012</span>
            </h1>
            <p className="text-base text-sky-100 leading-relaxed">
              Founded in 2012 in Vaishali Nagar, Jaipur, Vardhman Consultancy Services operates{' '}
              <strong className="text-white">www.JobsNath.com</strong> exclusively for the Indian
              healthcare ecosystem. Every workflow—from NMC registration verification to
              structured Clinical Resume building—is engineered for doctors, super-specialists,
              medical colleges, and NABH hospitals.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('jobs')}
                className="px-5 py-2.5 bg-amber-400 text-slate-950 text-sm font-bold rounded-lg hover:bg-amber-300 transition-colors cursor-pointer"
              >
                Explore Pan-India Jobs
              </button>
              <button
                type="button"
                onClick={() => onNavigate('submit-requirements')}
                className="px-5 py-2.5 bg-white/15 border border-white/30 text-white text-sm font-semibold rounded-lg hover:bg-white/25 transition-colors cursor-pointer"
              >
                Partner With Our Desk
              </button>
            </div>
          </div>
          <div className="lg:col-span-5 rounded-2xl overflow-hidden border-2 border-white/25 shadow-xl aspect-[16/10]">
            <ResilientImage
              src={PORTAL_IMAGES.hospitalCampus}
              alt="Partner NABH Hospital Campus in India"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-xl p-6 shadow-xs">
            <ShieldCheck className="w-7 h-7 text-[#0B4F8C] mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              NMC & Clinical Verification
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Every doctor profile tracks NMC / State Medical Council registration numbers, surgical
              fellowships, and mandatory clinical CVs before hospital shortlisting.
            </p>
          </div>
          <div className="bg-white border border-slate-200 border-t-4 border-t-[#0F766E] rounded-xl p-6 shadow-xs">
            <MapPin className="w-7 h-7 text-[#0F766E] mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              28-State Recruitment Reach
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Active specialist placements across Delhi NCR, Jaipur, Mumbai, Bengaluru, Hyderabad,
              Chennai, Pune, Ahmedabad, Lucknow, Indore, and emerging Tier-2/3 hubs.
            </p>
          </div>
          <div className="bg-white border border-slate-200 border-t-4 border-t-amber-500 rounded-xl p-6 shadow-xs">
            <Clock className="w-7 h-7 text-amber-600 mb-3" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Rapid Mandate Turnaround
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Targeted consultant shortlists in 10–18 days and urgent critical care / ICU coverage
              mobilization within 5–10 days from our Jaipur headquarters.
            </p>
          </div>
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 mb-6">
            Our 8 Core Medical Staffing Verticals
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {RECRUITMENT_SERVICES.map((svc, idx) => {
              const topBorders = [
                'border-t-[#0B4F8C]',
                'border-t-[#0F766E]',
                'border-t-amber-500',
                'border-t-indigo-600',
              ];
              return (
                <div
                  key={svc.index}
                  className={`bg-white border border-slate-200 border-t-4 ${topBorders[idx % 4]} rounded-xl p-5 hover:shadow-md transition-shadow`}
                >
                  <p className="font-mono text-xs font-bold text-[#0B4F8C]">{svc.index}</p>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900">{svc.title}</h3>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">{svc.summary}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const BlogPage: React.FC = () => {
  const [activeArticle, setActiveArticle] = useState<BlogArticle | null>(null);

  return (
    <div className="pb-14">
      <section className="bg-gradient-to-r from-[#071D3C] via-[#0B4F8C] to-[#0F766E] text-white mb-10">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-10">
          <p className="text-xs font-bold text-amber-300">
            Healthcare Career & Staffing Insights · JobsNath.com
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
            Medical Recruitment Blog & NMC Advisory
          </h1>
          <p className="mt-2 text-sm text-sky-100 max-w-2xl">
            Compensation benchmarks, NMC medical college faculty compliance guides, and clinical CV
            best practices from Vardhman Consultancy Services.
          </p>
        </div>
      </section>

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {BLOG_ARTICLES.map((article, idx) => (
            <article
              key={article.id}
              className={`bg-white border border-slate-200 border-t-4 ${
                idx % 2 === 0 ? 'border-t-[#0B4F8C]' : 'border-t-[#0F766E]'
              } rounded-xl overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow`}
            >
              <div>
                {article.imageUrl && (
                  <div className="aspect-[16/9] w-full overflow-hidden">
                    <ResilientImage
                      src={article.imageUrl}
                      alt={article.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-6">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-bold text-[#0B4F8C]">{article.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.publishedDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.readTime}</span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold text-slate-900 leading-snug">
                    {article.title}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{article.summary}</p>
                </div>
              </div>
              <div className="px-6 pb-6 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">{article.author}</span>
                <button
                  type="button"
                  onClick={() => setActiveArticle(article)}
                  className="font-bold text-[#0F766E] hover:underline cursor-pointer"
                >
                  Read Full Guide →
                </button>
              </div>
            </article>
          ))}
        </div>

        {activeArticle && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#0B4F8C]">
                    {activeArticle.category} · {activeArticle.publishedDate}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-slate-900">
                    {activeArticle.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    By {activeArticle.author} ({activeArticle.authorRole})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveArticle(null)}
                  className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                  aria-label="Close article"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-slate-700 font-medium leading-relaxed">
                {activeArticle.summary}
              </p>
              {activeArticle.sections.map((sec) => (
                <div key={sec.heading} className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-slate-900">{sec.heading}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{sec.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface MandateFormProps {
  user: User | null;
  onSignIn: () => Promise<void>;
  onSubmitted?: () => Promise<void>;
}

export const SubmitRequirementsPage: React.FC<MandateFormProps> = ({
  user,
  onSignIn,
  onSubmitted,
}) => {
  const [organizationName, setOrganizationName] = useState('');
  const [contactName, setContactName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [city, setCity] = useState('Jaipur');
  const [specialtyNeeded, setSpecialtyNeeded] = useState('Cardiology (DM / Interventional)');
  const [positionsCount, setPositionsCount] = useState(1);
  const [urgency, setUrgency] = useState<
    'Immediate (7 Days)' | 'Within 30 Days' | 'Campus Expansion / Planned'
  >('Immediate (7 Days)');
  const [packageRange, setPackageRange] = useState('₹40L – ₹75L / yr');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!user) {
      await onSignIn();
      return;
    }

    if (organizationName.trim().length < 2) {
      setError('Please enter your Hospital or Medical College name.');
      return;
    }
    if (!validatePhone(phone) || !validateEmail(email)) {
      setError('Please provide a valid phone number and official email address.');
      return;
    }

    setSubmitting(true);
    const path = 'requirementRequests';
    try {
      const reqPayload = {
        createdByUid: user.uid,
        organizationName: sanitizeStr(organizationName, 160),
        contactName: sanitizeStr(contactName, 120),
        phone: sanitizeStr(phone, 20),
        email: sanitizeStr(email, 160),
        city: sanitizeStr(city, 80),
        specialtyNeeded: sanitizeStr(specialtyNeeded, 120),
        positionsCount: Math.max(1, Math.min(200, Number(positionsCount) || 1)),
        urgency,
        packageRange: sanitizeStr(packageRange, 100),
        notes: sanitizeStr(notes, 3000),
        status: 'new',
        ...JOBSNATH_PORTAL_TAGS,
      };
      const reqRef = await addDoc(collection(db, 'requirementRequests'), {
        ...reqPayload,
        createdAt: serverTimestamp(),
      });
      await Promise.all([
        setDoc(doc(db, 'company_requirements', reqRef.id), {
          ...reqPayload,
          createdAt: serverTimestamp(),
        }).catch(() => undefined),
        postToResumeGodamWebhook('hospital_requirement', {
          requirementId: reqRef.id,
          ...reqPayload,
        }).catch(() => false),
        syncClientQueryToEcosystem({
          uid: user.uid,
          queryId: reqRef.id,
          queryType: 'hospital_requirement',
          organizationName: reqPayload.organizationName,
          contactName: reqPayload.contactName,
          phone: reqPayload.phone,
          email: reqPayload.email,
          city: reqPayload.city,
          subjectOrSpecialty: reqPayload.specialtyNeeded,
          notes: reqPayload.notes,
          positionsCount: reqPayload.positionsCount,
          urgency: reqPayload.urgency,
          packageRange: reqPayload.packageRange,
        }),
        submitHospitalQueryToOpsPortal({
          companyName: reqPayload.organizationName,
          hospitalType: 'Hospital / Medical College',
          contactPerson: reqPayload.contactName,
          mobile: reqPayload.phone,
          email: reqPayload.email,
          location: reqPayload.city,
          positionRequired: reqPayload.specialtyNeeded,
          openingsCount: reqPayload.positionsCount,
          ctcBudget: reqPayload.packageRange,
          leadType: 'employer_query',
          message: `Timeline: ${reqPayload.urgency}${reqPayload.notes ? ` | ${reqPayload.notes}` : ''}`,
        }).catch(() => ''),
      ]);
      setSuccess(true);
      setOrganizationName('');
      setNotes('');
      if (onSubmitted) {
        await onSubmitted();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-14">
      <section className="bg-gradient-to-r from-[#071D3C] via-[#0B4F8C] to-[#0F766E] text-white mb-10">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-10">
          <p className="text-xs font-bold text-amber-300">
            Hospital Staffing Mandate Desk · Pan-India Response in 4 Hours
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
            Submit Doctor Staffing Requirements
          </h1>
          <p className="mt-2 text-sm text-sky-100 max-w-2xl">
            Share your department-wise specialist, ICU, RMO, or NMC medical college faculty needs
            directly with Vardhman Consultancy Services.
          </p>
        </div>
      </section>

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white border border-slate-200 border-t-4 border-t-[#0F766E] rounded-xl p-6 space-y-4 text-sm shadow-xs">
              <p className="font-display text-lg font-bold text-slate-900">
                Direct Recruitment Desk (Since 2012)
              </p>
              <p className="text-slate-600 text-xs leading-relaxed">
                Your enquiry goes straight to our Jaipur Head Office mandate review desk with instant
                SMS/email follow-up support.
              </p>
              <p className="flex items-center gap-2.5 text-slate-800">
                <Phone className="w-4 h-4 text-[#0F766E]" />
                <span className="tabular-nums font-bold">{COMPANY_INFO.mobile}</span>
              </p>
              <p className="flex items-center gap-2.5 text-slate-800">
                <Mail className="w-4 h-4 text-[#0B4F8C]" />
                <span className="font-medium">{COMPANY_INFO.email}</span>
              </p>
              <p className="flex items-start gap-2.5 text-slate-700">
                <MapPin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{COMPANY_INFO.address}</span>
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hospital / Medical College / Group Name *
                </label>
                <input
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="e.g., Apex Super-Specialty Hospital"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  HR / Medical Director Name *
                </label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Phone / WhatsApp Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 94627 89111"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Official Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hospital City *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Specialty / Department Required *
                </label>
                <input
                  type="text"
                  required
                  value={specialtyNeeded}
                  onChange={(e) => setSpecialtyNeeded(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  No. of Doctor Positions *
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={positionsCount}
                  onChange={(e) => setPositionsCount(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hiring Timeline *
                </label>
                <select
                  value={urgency}
                  onChange={(e) =>
                    setUrgency(
                      e.target.value as
                        | 'Immediate (7 Days)'
                        | 'Within 30 Days'
                        | 'Campus Expansion / Planned'
                    )
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Immediate (7 Days)">Immediate (7 Days)</option>
                  <option value="Within 30 Days">Within 30 Days</option>
                  <option value="Campus Expansion / Planned">Campus Expansion / Planned</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Compensation Budget Range *
                </label>
                <input
                  type="text"
                  required
                  value={packageRange}
                  onChange={(e) => setPackageRange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Specific Qualifications, NMC Norms, or Shift Details
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="DM/MCh experience, bed capacity, accommodation provided, or revenue-share preferences..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                {error}
              </div>
            )}
            {success && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Requirement mandate saved to Vardhman Consultancy Services. Our Jaipur
                  recruitment desk will contact you shortly.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-sm font-semibold rounded-lg hover:from-[#094275] hover:to-[#0C615A] disabled:opacity-60 cursor-pointer"
            >
              {!user && <LogIn className="w-4 h-4" />}
              {submitting
                ? 'Submitting Mandate...'
                : user
                ? 'Submit Staffing Requirement'
                : 'Sign in with Google & Submit Requirement'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC<MandateFormProps> = ({
  user,
  onSignIn,
  onSubmitted,
}) => {
  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('Doctor / Hospital Recruitment Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!user) {
      await onSignIn();
      return;
    }

    if (!validateEmail(email) || !validatePhone(phone) || message.trim().length < 10) {
      setError('Please enter a valid email, phone number, and message (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    const path = 'contactInquiries';
    try {
      const inqPayload = {
        createdByUid: user.uid,
        name: sanitizeStr(name, 120),
        email: sanitizeStr(email, 160),
        phone: sanitizeStr(phone, 20),
        subject: sanitizeStr(subject, 160),
        message: sanitizeStr(message, 3000),
        ...JOBSNATH_PORTAL_TAGS,
      };
      const inqRef = await addDoc(collection(db, 'contactInquiries'), {
        ...inqPayload,
        createdAt: serverTimestamp(),
      });
      await Promise.all([
        setDoc(doc(db, 'client_queries', inqRef.id), {
          ...inqPayload,
          createdAt: serverTimestamp(),
        }).catch(() => undefined),
        postToResumeGodamWebhook('hospital_query', {
          inquiryId: inqRef.id,
          ...inqPayload,
        }).catch(() => false),
        syncClientQueryToEcosystem({
          uid: user.uid,
          queryId: inqRef.id,
          queryType: 'contact_inquiry',
          organizationName: inqPayload.name,
          contactName: inqPayload.name,
          phone: inqPayload.phone,
          email: inqPayload.email,
          city: 'Jaipur / Pan-India',
          subjectOrSpecialty: inqPayload.subject,
          notes: inqPayload.message,
        }),
        submitHospitalQueryToOpsPortal({
          companyName: inqPayload.name,
          hospitalType: 'Hospital / Healthcare Inquiry',
          contactPerson: inqPayload.name,
          mobile: inqPayload.phone,
          email: inqPayload.email,
          location: 'Jaipur / Pan-India',
          positionRequired: inqPayload.subject,
          openingsCount: 1,
          leadType: 'contact_inquiry',
          message: inqPayload.message,
        }).catch(() => ''),
      ]);
      setSuccess(true);
      setMessage('');
      if (onSubmitted) {
        await onSubmitted();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-14">
      <section className="bg-gradient-to-r from-[#071D3C] via-[#0B4F8C] to-[#0F766E] text-white mb-10">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-10">
          <p className="text-xs font-bold text-amber-300">
            {COMPANY_INFO.parentCompany} · Since {COMPANY_INFO.establishedYear}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
            Contact Us — Jaipur Headquarters
          </h1>
          <p className="mt-2 text-sm text-sky-100 max-w-2xl">
            Reach our Pan-India medical recruitment desk for confidential doctor placements,
            medical college faculty mandates, or portal verification assistance.
          </p>
        </div>
      </section>

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 border-t-4 border-t-[#0F766E] rounded-xl p-6 space-y-4 text-sm shadow-xs">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Office Address</p>
                  <p className="text-slate-600">{COMPANY_INFO.address}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Mobile / Recruitment Helpline</p>
                  <a
                    href={`tel:${COMPANY_INFO.mobileRaw}`}
                    className="text-[#0B4F8C] font-bold tabular-nums hover:underline"
                  >
                    {COMPANY_INFO.mobile}
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#0B4F8C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Official Email</p>
                  <a
                    href={`mailto:${COMPANY_INFO.email}`}
                    className="text-[#0B4F8C] font-semibold hover:underline"
                  >
                    {COMPANY_INFO.email}
                  </a>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                <p className="font-semibold text-slate-900">Group Websites:</p>
                <p>
                  <a
                    href="https://www.vardhmanconsultancy.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0B4F8C] font-semibold hover:underline"
                  >
                    www.vardhmanconsultancy.com
                  </a>{' '}
                  ·{' '}
                  <a
                    href="https://www.JobsNia.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0F766E] font-semibold hover:underline"
                  >
                    www.JobsNia.com
                  </a>
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs"
          >
            <h2 className="font-display text-xl font-bold text-slate-900">Send a Direct Message</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 94627 89111"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Message *
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="How can our medical recruitment team assist your hospital or clinical career?"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                {error}
              </div>
            )}
            {success && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Message delivered to Vardhman Consultancy Services, Jaipur.</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-sm font-semibold rounded-lg hover:from-[#094275] hover:to-[#0C615A] disabled:opacity-60 cursor-pointer"
            >
              {!user && <LogIn className="w-4 h-4" />}
              {submitting
                ? 'Sending Message...'
                : user
                ? 'Send Inquiry'
                : 'Sign in with Google & Send Inquiry'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export const PrivacyPolicyPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({
  onNavigate,
}) => {
  return (
    <div className="pb-16">
      <section className="bg-gradient-to-r from-[#061D3D] via-[#0B4F8C] to-[#0F766E] text-white mb-10">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-12">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Lock className="w-3.5 h-3.5" />
            Confidentiality & Data Protection · www.JobsNath.com
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight mt-2">
            Privacy Policy — JobsNath.com & Vardhman Consultancy Services
          </h1>
          <p className="mt-2 text-sm text-sky-100 max-w-3xl">
            Last Updated: December 2026 · Applicable to all Doctors, Medical Professionals,
            Hospitals, Medical Colleges, and visitors on www.JobsNath.com operated by Vardhman
            Consultancy Services (Jaipur, India).
          </p>
        </div>
      </section>

      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-xl p-6 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed shadow-xs">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              1. Information We Collect
            </h2>
            <p className="mt-2">
              To facilitate genuine Pan-India healthcare recruitment, JobsNath.com collects only the
              information voluntarily submitted by Doctors, Candidates, and Hospital Employers:
            </p>
            <ul className="mt-2 list-disc pl-5 space-y-1.5">
              <li>
                <strong>Doctor & Candidate Profiles:</strong> Full Name, Father&apos;s Name, Email,
                Mobile Number, Residential Address, Date of Birth, NMC / State Medical Council
                Registration ID, Academic Degrees/Diplomas, Current & Previous Employers,
                Compensation (Current/Expected CTC), Notice Period, Profile Photo, and uploaded or
                built Clinical Resumes (CV).
              </li>
              <li>
                <strong>Hospital & Employer Mandates:</strong> Hospital / Medical College Name, NABH /
                NMC Accreditation, Bed Capacity, Official Contact Person, Department Requirements,
                and Posted Job Openings.
              </li>
              <li>
                <strong>Enquiries & Alerts:</strong> Staffing requirement submissions, Contact Us
                messages, and Job Alert email preferences.
              </li>
            </ul>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              2. How Your Data Is Used
            </h2>
            <p className="mt-2">
              Vardhman Consultancy Services uses your profile strictly for legitimate medical
              staffing, candidate-to-hospital shortlisting, NMC credential verification, and direct
              interview coordination. We never sell, rent, or trade doctors&apos; contact numbers,
              resumes, or family details to unrelated third-party marketers or spam networks.
            </p>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              3. Resume Visibility & Employer Access
            </h2>
            <p className="mt-2">
              Your complete application form, portrait photo, and CV are saved privately in your
              own Doctor Dashboard so you can edit or complete them anytime across logins. Only
              verified partner hospitals to which you apply—and authorized recruitment specialists at
              Vardhman Consultancy Services—can inspect your clinical credentials for relevant
              mandates.
            </p>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              4. Cloud Security & Storage
            </h2>
            <p className="mt-2">
              Application records, resumes, and hospital mandates are stored using encrypted Google
              Firebase Cloud infrastructure with role-based access rules so only you and authorized
              placement personnel can access private account records.
            </p>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              5. Official Sister Portals & Third-Party Links
            </h2>
            <p className="mt-2">
              JobsNath.com is part of the Vardhman Consultancy Services recruitment group alongside{' '}
              <a
                href="https://www.vardhmanconsultancy.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0B4F8C] font-semibold hover:underline"
              >
                www.vardhmanconsultancy.com
              </a>{' '}
              and{' '}
              <a
                href="https://www.JobsNia.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0F766E] font-semibold hover:underline"
              >
                www.JobsNia.com
              </a>
              . When navigating to external partner or sister websites, please review each site&apos;s
              respective terms.
            </p>
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              6. Data Corrections, Deletion & Grievance Redressal
            </h2>
            <p className="mt-2">
              Doctors and employers may update their profile details anytime from their respective
              dashboards or request permanent profile removal by contacting our Jaipur headquarters:
            </p>
            <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
              <p className="font-bold text-slate-900">
                Vardhman Consultancy Services (Data Protection Desk)
              </p>
              <p>Address: {COMPANY_INFO.address}</p>
              <p>
                Helpline:{' '}
                <a href={`tel:${COMPANY_INFO.mobileRaw}`} className="text-[#0B4F8C] font-bold">
                  {COMPANY_INFO.mobile}
                </a>{' '}
                · Email:{' '}
                <a href={`mailto:${COMPANY_INFO.email}`} className="text-[#0B4F8C] font-bold">
                  {COMPANY_INFO.email}
                </a>
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="px-5 py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              Browse Latest Doctor Jobs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="px-5 py-2.5 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Contact Recruitment Desk
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

