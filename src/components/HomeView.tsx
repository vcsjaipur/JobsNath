import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
  Search,
  Share2,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  COMPANY_INFO,
  CORE_HIRING_SERVICES,
  MEDICAL_SPECIALTIES,
  PORTAL_FAQS,
  PORTAL_IMAGES,
  RECRUITMENT_SERVICES,
  STATE_DISTRICT_DIRECTORY,
  TESTIMONIALS,
  TOP_CITIES,
} from '../data/catalog';
import { computeDoctorJobMatch } from '../lib/matchingEngine';
import {
  buildJobShareUrl,
  buildWhatsAppShareUrl,
  getSavedJobIds,
  subscribeSavedJobIds,
  toggleSavedJobId,
} from '../lib/savedJobs';
import {
  formatCardJdPreview,
  formatExperienceRange,
  formatSalaryRange,
} from '../lib/validation';
import type { CandidateProfile, MedicalJob, PageRoute } from '../types';
import { BrandLogo } from './BrandLogo';
import { ResilientImage } from './ResilientImage';

interface HomeViewProps {
  jobs: MedicalJob[];
  candidateProfile: CandidateProfile | null;
  onNavigate: (page: PageRoute) => void;
  onOpenAuthModal: (role: 'jobseeker' | 'employer') => void;
  onSearchJobs: (
    query: string,
    specialty: string,
    city: string,
    urgentOnly?: boolean
  ) => void;
  onOpenJobInBoard?: (job: MedicalJob) => void;
  onActiveJobChange?: (job: MedicalJob | null) => void;
}

const FEATURED_SPECIALTIES = [
  { name: 'Cardiology', accent: 'text-rose-600', bg: 'bg-rose-50 hover:border-rose-400', bar: 'border-t-rose-500' },
  { name: 'Critical Care & ICU', accent: 'text-emerald-700', bg: 'bg-emerald-50/70 hover:border-emerald-400', bar: 'border-t-emerald-600' },
  { name: 'Obstetrics & Gynaecology', accent: 'text-pink-700', bg: 'bg-pink-50/70 hover:border-pink-400', bar: 'border-t-pink-500' },
  { name: 'Orthopaedics & Joint Replacement', accent: 'text-amber-700', bg: 'bg-amber-50/70 hover:border-amber-400', bar: 'border-t-amber-500' },
  { name: 'Pediatrics & Neonatology (NICU)', accent: 'text-sky-700', bg: 'bg-sky-50/80 hover:border-sky-400', bar: 'border-t-sky-600' },
  { name: 'Neurology & Neurosurgery', accent: 'text-indigo-700', bg: 'bg-indigo-50/70 hover:border-indigo-400', bar: 'border-t-indigo-600' },
  { name: 'Medical & Surgical Oncology', accent: 'text-teal-700', bg: 'bg-teal-50/70 hover:border-teal-400', bar: 'border-t-teal-600' },
  { name: 'Radiology & Interventional Imaging', accent: 'text-cyan-700', bg: 'bg-cyan-50/70 hover:border-cyan-400', bar: 'border-t-cyan-600' },
  { name: 'RMO / Medical Officer (MBBS)', accent: 'text-[#0B4F8C]', bg: 'bg-blue-50/70 hover:border-blue-400', bar: 'border-t-[#0B4F8C]' },
  { name: 'Medical College Faculty (Pre/Para-Clinical)', accent: 'text-orange-700', bg: 'bg-orange-50/70 hover:border-orange-400', bar: 'border-t-orange-500' },
] as const;

const CARD_TOP_ACCENTS = [
  'border-t-[#0B4F8C]',
  'border-t-[#0F766E]',
  'border-t-amber-500',
  'border-t-indigo-600',
  'border-t-emerald-600',
  'border-t-rose-500',
] as const;

const MARQUEE_HUBS = [
  { city: 'Jaipur', role: 'Cardiology & Cath Lab Mandates' },
  { city: 'Delhi', role: 'DM Critical Care & ICU Heads' },
  { city: 'Mumbai', role: 'Surgical Oncology & Robotic Surgery' },
  { city: 'Bangalore', role: 'Neurosurgery & Spine Consultants' },
  { city: 'Ajmer', role: 'NMC Medical College Professors' },
  { city: 'Kota', role: 'Trauma, ICU & Nursing Home Hiring' },
  { city: 'Udaipur', role: 'NICU Pediatrics & Gynaecology' },
  { city: 'Jodhpur', role: 'Orthopaedic Joint Replacement' },
  { city: 'Gurgaon', role: 'JCI Super-Specialty Consultants' },
  { city: 'Ahmedabad', role: '3T MRI & Interventional Radiology' },
] as const;

export const HomeView: React.FC<HomeViewProps> = ({
  jobs,
  candidateProfile,
  onNavigate,
  onOpenAuthModal,
  onSearchJobs,
  onOpenJobInBoard,
  onActiveJobChange,
}) => {
  const [heroMode, setHeroMode] = useState<'jobseeker' | 'employer'>('jobseeker');
  const [queryText, setQueryText] = useState('');
  const [locationInput, setLocationInput] = useState('');
  const [specialty, setSpecialty] = useState('All');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [previewJob, setPreviewJob] = useState<MedicalJob | null>(null);
  const [savedJobIds, setSavedJobIds] = useState<string[]>(() => getSavedJobIds());
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);

  useEffect(() => subscribeSavedJobIds(setSavedJobIds), []);

  useEffect(() => {
    if (!onActiveJobChange) return;
    onActiveJobChange(previewJob);
    return () => {
      onActiveJobChange(null);
    };
  }, [previewJob, onActiveJobChange]);

  const handleCopyShareLink = async (jobId: string) => {
    try {
      await navigator.clipboard.writeText(buildJobShareUrl(jobId));
      setCopiedJobId(jobId);
      setTimeout(() => setCopiedJobId((prev) => (prev === jobId ? null : prev)), 2200);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchJobs(queryText, specialty, locationInput.trim() || 'All', false);
  };

  const urgentJobs = jobs.filter((j) => j.isUrgent).slice(0, 4);
  const featuredJobs = jobs.slice(0, 6);

  return (
    <div className="bg-slate-50">
      {/* Dynamic High-Impact Gradient Hero Section */}
      <section className="relative bg-gradient-to-br from-[#061C3B] via-[#0B4F8C] to-[#0D6E6E] text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(245,158,11,0.18),transparent_45%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.2),transparent_45%)]"
        />

        <div className="relative max-w-[1380px] mx-auto px-4 sm:px-6 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left Proposition & Luminous Dual-Mode Search */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div>
                <div className="mb-4 inline-block bg-white rounded-xl px-3.5 py-2 shadow-lg">
                  <BrandLogo variant="jobsnath" size="hero" />
                </div>
                <h1 className="font-display text-[clamp(2.2rem,3.7vw,3.45rem)] font-extrabold text-white tracking-tight leading-[1.08] text-balance max-w-2xl">
                  Find Your Perfect{' '}
                  <span className="text-amber-300">Doctor Job</span> Instantly
                </h1>
                <p className="mt-3 text-base font-bold text-emerald-300">
                  No login. Apply directly in seconds across India&apos;s top hospitals.
                </p>
                <p className="mt-2 text-sm sm:text-base text-sky-100 leading-relaxed max-w-2xl">
                  Doctors Recruitment Services in India — Specialist and Hospital Staffing across
                  super-specialty hospitals, medical colleges, and nursing homes.
                </p>
              </div>

              {/* Elevated Crisp White Search Engine Console */}
              <div className="bg-white text-slate-900 border border-white/80 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xl">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setHeroMode('jobseeker')}
                    className={`px-4 py-2 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      heroMode === 'jobseeker'
                        ? 'bg-[#0B4F8C] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    I am looking for a Job
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroMode('employer')}
                    className={`px-4 py-2 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      heroMode === 'employer'
                        ? 'bg-[#0F766E] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    I am Hiring for Hospital
                  </button>
                </div>

                {heroMode === 'jobseeker' ? (
                  <form onSubmit={handleHeroSearch} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Professional Doctor
                        </label>
                        <div className="relative">
                          <Search className="w-4 h-4 text-[#0B4F8C] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={queryText}
                            onChange={(e) => setQueryText(e.target.value)}
                            placeholder="Job Title, Skills..."
                            className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#0B4F8C]"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Location
                        </label>
                        <div className="relative">
                          <MapPin className="w-4 h-4 text-[#0F766E] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            list="jobsnath-city-options"
                            value={locationInput}
                            onChange={(e) => setLocationInput(e.target.value)}
                            placeholder="City or State..."
                            className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#0F766E]"
                          />
                          <datalist id="jobsnath-city-options">
                            {TOP_CITIES.map((c) => (
                              <option key={c.name} value={c.name} />
                            ))}
                          </datalist>
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Specialty
                        </label>
                        <select
                          value={specialty}
                          onChange={(e) => setSpecialty(e.target.value)}
                          aria-label="Specialty"
                          className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white"
                        >
                          <option value="All">All Specialties</option>
                          {MEDICAL_SPECIALTIES.map((spec) => (
                            <option key={spec} value={spec}>
                              {spec}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <button
                          type="button"
                          onClick={() => onSearchJobs('', 'All', 'All', false)}
                          className="font-bold text-slate-900 hover:text-[#0B4F8C] cursor-pointer"
                        >
                          Find Jobs
                        </button>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => onNavigate('resume-builder')}
                          className="font-bold text-[#0F766E] hover:underline cursor-pointer"
                        >
                          Create Your Resume
                        </button>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => onSearchJobs('', 'All', 'All', true)}
                          className="font-bold text-amber-700 hover:underline cursor-pointer"
                        >
                          Urgent Vacancies
                        </button>
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#0B4F8C] via-[#0284C7] to-[#0F766E] text-white text-sm font-bold rounded-lg hover:from-[#094377] hover:to-[#0C615A] shadow-md transition-all whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Search Jobs
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-700 leading-relaxed">
                      Hiring Consultants, RMOs, DM/MCh Super-Specialists, or Medical College
                      Faculty? Post live jobs directly in your Hospital Dashboard or submit a fast
                      manpower requirement to our Jaipur desk.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => onNavigate('employer-register')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-[#0F766E] to-[#15803D] text-white text-sm font-bold rounded-lg hover:opacity-95 shadow-sm cursor-pointer"
                      >
                        Post Jobs (Employer Dashboard)
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('submit-requirements')}
                        className="px-5 py-2.5 bg-amber-500 text-slate-950 text-sm font-bold rounded-lg hover:bg-amber-400 cursor-pointer"
                      >
                        Submit Requirements
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenAuthModal('employer')}
                        className="px-4 py-2.5 text-[#0B4F8C] text-sm font-bold hover:underline cursor-pointer"
                      >
                        Sign In as Employer →
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Highlighted Portal Action Strip */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onSearchJobs('', 'All', 'All', false)}
                  className="px-3.5 py-2 bg-white/15 border border-white/25 rounded-lg font-semibold text-white hover:bg-white hover:text-[#0B4F8C] transition-colors cursor-pointer"
                >
                  Find Jobs
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('employer-register')}
                  className="px-3.5 py-2 bg-white/15 border border-white/25 rounded-lg font-semibold text-white hover:bg-white hover:text-[#0F766E] transition-colors cursor-pointer"
                >
                  Post Jobs
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('resume-builder')}
                  className="px-3.5 py-2 bg-emerald-500 border border-emerald-400 rounded-lg font-bold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
                >
                  Create Your Resume
                </button>
                <button
                  type="button"
                  onClick={() => onSearchJobs('', 'All', 'All', true)}
                  className="px-3.5 py-2 bg-amber-400 border border-amber-300 rounded-lg font-bold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
                >
                  Urgent Vacancies
                </button>
                <a
                  href="#top-specialties"
                  className="px-3.5 py-2 bg-white/15 border border-white/25 rounded-lg font-semibold text-white hover:bg-white hover:text-[#0B4F8C] transition-colors"
                >
                  Top Specialties
                </a>
                <button
                  type="button"
                  onClick={() => onNavigate('refer')}
                  className="px-3.5 py-2 bg-gradient-to-r from-amber-400 to-emerald-400 rounded-lg font-extrabold text-slate-950 hover:opacity-95 transition-opacity cursor-pointer"
                >
                  Refer & Earn ₹1,000
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('jobseeker')}
                  className="px-3.5 py-2 bg-white text-[#0B4F8C] rounded-lg font-bold hover:bg-sky-50 transition-colors shadow-sm cursor-pointer"
                >
                  Doctor / Employer Login
                </button>
              </div>
            </div>

            {/* Right Dominant Editorial Hospital Photograph */}
            <div className="lg:col-span-5">
              <div className="h-full min-h-[340px] rounded-2xl overflow-hidden border-2 border-white/30 shadow-2xl relative">
                <ResilientImage
                  src={PORTAL_IMAGES.heroDoctors}
                  alt="Senior Indian specialist doctors walking through a modern super-specialty hospital atrium"
                  className="w-full h-full lg:h-full object-cover"
                  fallbackTitle="Pan-India Specialist Doctors Network"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-900/55 to-transparent p-6 text-white">
                  <p className="text-xs font-bold text-amber-300">
                    {COMPANY_INFO.shortAddress} · {COMPANY_INFO.mobile}
                  </p>
                  <p className="font-display text-lg font-bold mt-1">
                    NMC-Verified Doctor Matching & Turnkey Hospital Staffing
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Vibrant Proof Strip */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <p className="font-display text-2xl sm:text-3xl font-extrabold text-amber-300 tabular-nums">
                Since 2012
              </p>
              <p className="mt-1 text-xs sm:text-sm text-sky-100">
                Vardhman Consultancy Services Legacy
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <p className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-300 tabular-nums">
                450+
              </p>
              <p className="mt-1 text-xs sm:text-sm text-sky-100">
                Partner NABH Hospitals & Medical Colleges
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <p className="font-display text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                12,000+
              </p>
              <p className="mt-1 text-xs sm:text-sm text-sky-100">
                Super-Specialist, Consultant & RMO Placements
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <p className="font-display text-2xl sm:text-3xl font-extrabold text-sky-300 tabular-nums">
                28 States
              </p>
              <p className="mt-1 text-xs sm:text-sm text-sky-100">
                All Rajasthan & Pan-India Coverage
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Interactive Pan-India Mandate Ticker */}
      <section
        aria-label="Active Hiring Cities & Specialties Ticker"
        className="bg-[#061529] text-white border-b border-slate-800 py-3 overflow-hidden jobs-marquee-wrapper"
      >
        <div className="jobs-marquee-track items-center gap-8 px-4">
          {[...MARQUEE_HUBS, ...MARQUEE_HUBS].map((item, idx) => (
            <button
              key={`${item.city}-${idx}`}
              type="button"
              onClick={() => onSearchJobs('', 'All', item.city, false)}
              className="inline-flex items-center gap-2 text-xs whitespace-nowrap shrink-0 text-slate-200 hover:text-amber-300 transition-colors cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-bold text-white">{item.city}:</span>
              <span className="text-sky-200">{item.role}</span>
              <span aria-hidden="true" className="text-slate-600 ml-4">
                |
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Top Cities Section */}
      <section id="top-cities" className="max-w-[1380px] mx-auto px-4 sm:px-6 py-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-bold text-[#0F766E]">Location-Wise Job Portals</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
              Top Cities for Doctors & Hospital Hiring
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSearchJobs('', 'All', 'All India', false)}
            className="text-sm font-bold text-[#0B4F8C] hover:underline whitespace-nowrap cursor-pointer"
          >
            Explore All India Jobs →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {TOP_CITIES.map((cityItem, idx) => {
            const borderColor = CARD_TOP_ACCENTS[idx % CARD_TOP_ACCENTS.length];
            return (
              <button
                key={cityItem.name}
                type="button"
                onClick={() =>
                  onSearchJobs(
                    '',
                    'All',
                    cityItem.name === 'All India' ? 'All' : cityItem.name,
                    false
                  )
                }
                className={`text-left bg-white border border-slate-200 border-t-4 ${borderColor} rounded-xl p-4 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 cursor-pointer group`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display text-sm font-bold text-slate-900 group-hover:text-[#0B4F8C]">
                    {cityItem.name}
                  </span>
                  <MapPin className="w-3.5 h-3.5 text-[#0F766E] group-hover:text-[#0B4F8C] shrink-0" />
                </div>
                <span className="mt-1 block text-[11px] font-medium text-slate-500">
                  {cityItem.state}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Urgent Vacancies Spotlight */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-12">
        <div className="bg-gradient-to-br from-amber-50 via-white to-orange-50/70 border border-amber-200 border-t-4 border-t-amber-500 rounded-2xl p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-amber-200/70 pb-5 mb-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800">
                <Clock className="w-4 h-4 text-amber-600" />
                Immediate Joining · 7-Day Fast-Track Shortlist
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
                Urgent Vacancies Across Hospitals
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSearchJobs('', 'All', 'All', true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer transition-colors"
            >
              View All Urgent Vacancies
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {urgentJobs.map((job) => {
              const jobTitle = job.position || job.title || job.jobTitle || '';
              const hospitalName = job.companyName || job.hospitalName;
              const specialtyDept = job.specialty || job.department;
              const locationText =
                job.location ||
                (job.state && job.state !== 'India' ? `${job.city}, ${job.state}` : job.city);
              const salaryDisplay =
                job.ctcBudget || job.salary || formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa);
              const postedDate = job.publishedDateFormatted || job.publishedDate;
              const vacanciesCount = job.openingsCount || job.vacancies;

              return (
                <div
                  key={job.id}
                  className="bg-white border border-amber-200/80 border-t-4 border-t-orange-500 rounded-xl p-5 flex flex-col justify-between hover:-translate-y-0.5 hover:shadow-md transition-all duration-200"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-[11px] font-bold text-orange-700 truncate">
                        Urgent · {locationText}
                      </p>
                      {job.jobFreshnessLabel && (
                        <span
                          className={`text-[11px] font-bold shrink-0 ${
                            job.isOldJob ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {job.jobFreshnessLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 leading-snug line-clamp-2">
                      {jobTitle}
                    </h3>
                    <p className="mt-1 text-xs font-medium text-slate-700 truncate">
                      {hospitalName}
                    </p>
                    {specialtyDept && (
                      <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                        {specialtyDept}
                      </p>
                    )}
                    <p className="mt-2 font-mono text-xs font-bold text-emerald-700 tabular-nums">
                      {salaryDisplay}
                    </p>
                    {(vacanciesCount || postedDate) && (
                      <p className="mt-1 text-[11px] text-slate-500 tabular-nums truncate">
                        {vacanciesCount ? `${vacanciesCount} ${vacanciesCount === 1 ? 'Vacancy' : 'Vacancies'}` : ''}
                        {vacanciesCount && postedDate ? ' · ' : ''}
                        {postedDate ? `Posted ${postedDate}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewJob(job)}
                      className="text-left text-xs font-bold text-[#0B4F8C] hover:underline cursor-pointer"
                    >
                      View Full JD &amp; Apply →
                    </button>
                    <button
                      type="button"
                      onClick={() => setSavedJobIds(toggleSavedJobId(job.id))}
                      aria-label={savedJobIds.includes(job.id) ? 'Remove from saved jobs' : 'Save job'}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        savedJobIds.includes(job.id)
                          ? 'text-[#0B4F8C] bg-sky-50'
                          : 'text-slate-500 hover:text-[#0B4F8C] hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${savedJobIds.includes(job.id) ? 'fill-[#0B4F8C]' : ''}`}
                      />
                      <span>{savedJobIds.includes(job.id) ? 'Saved' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured Pan-India Doctor Jobs */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-bold text-[#0B4F8C]">Curated Hospital Mandates</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
              Featured Jobs — Specialists, RMOs & Medical Faculty
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F766E] hover:underline whitespace-nowrap cursor-pointer"
          >
            View All Pan-India Jobs
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {featuredJobs.map((job, idx) => {
            const match = computeDoctorJobMatch(candidateProfile, job);
            const topAccent = CARD_TOP_ACCENTS[idx % CARD_TOP_ACCENTS.length];
            const jobTitle = job.position || job.title || job.jobTitle || '';
            const hospitalName = job.companyName || job.hospitalName;
            const specialtyDept = job.specialty || job.department;
            const qualificationText = job.structuredJd?.candidateProfile || job.qualification;
            const locationText =
              job.location ||
              (job.state && job.state !== 'India' ? `${job.city}, ${job.state}` : job.city);
            const expDisplay =
              job.experienceRequired ||
              job.experience ||
              formatExperienceRange(job.minExperience, job.maxExperience);
            const salaryDisplay =
              job.ctcBudget || job.salary || formatSalaryRange(job.minSalaryLpa, job.maxSalaryLpa);
            const vacanciesCount = job.openingsCount || job.vacancies;
            const postedDate = job.publishedDateFormatted || job.publishedDate;
            const jdPreview = formatCardJdPreview(
              job.structuredJd?.overview || job.jdSummary || job.description
            );
            const previewSkills = (job.structuredJd?.keySkills || job.keySkills || []).slice(0, 3);

            return (
              <article
                key={job.id}
                className={`bg-white border border-slate-200 border-t-4 ${topAccent} rounded-xl p-5 flex flex-col justify-between hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B4F8C] line-clamp-1">
                      {hospitalName}
                      {specialtyDept ? ` · ${specialtyDept}` : ''}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      {job.jobFreshnessLabel && (
                        <span
                          className={`text-[11px] font-bold ${
                            job.isOldJob ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {job.jobFreshnessLabel}
                        </span>
                      )}
                      {match && (
                        <span className="font-mono text-xs font-bold text-[#0F766E] tabular-nums">
                          {match.score}%
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-1.5 font-display text-lg font-bold text-slate-900 leading-snug line-clamp-2">
                    {jobTitle}
                  </h3>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                      <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                      {locationText}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{expDisplay}</span>
                    {vacanciesCount && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {vacanciesCount} {vacanciesCount === 1 ? 'Vacancy' : 'Vacancies'}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-sm font-extrabold text-emerald-700 tabular-nums">
                      {salaryDisplay}
                    </p>
                    {postedDate && (
                      <span className="text-[11px] font-medium text-slate-500">
                        Posted {postedDate}
                      </span>
                    )}
                  </div>

                  {qualificationText && (
                    <p className="mt-2 text-xs text-slate-700 line-clamp-1">
                      <span className="font-semibold text-slate-900">Qualification:</span>{' '}
                      {qualificationText}
                    </p>
                  )}

                  {jdPreview && (
                    <p className="mt-2 text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {jdPreview}
                    </p>
                  )}

                  {previewSkills.length > 0 && (
                    <p className="mt-2 text-[11px] font-medium text-[#0B4F8C] line-clamp-1">
                      {previewSkills.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 truncate">
                    {job.structuredJd?.employmentType || job.employmentType}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSavedJobIds(toggleSavedJobId(job.id))}
                      aria-label={savedJobIds.includes(job.id) ? 'Remove from saved jobs' : 'Save job'}
                      className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        savedJobIds.includes(job.id)
                          ? 'border-sky-200 bg-sky-50 text-[#0B4F8C]'
                          : 'border-slate-200 text-slate-500 hover:text-[#0B4F8C] hover:border-sky-200'
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${savedJobIds.includes(job.id) ? 'fill-[#0B4F8C]' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewJob(job)}
                      className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold hover:opacity-95 transition-opacity cursor-pointer shrink-0"
                    >
                      View Full JD &amp; Apply →
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Top Specialties Colour-Coded Grid */}
      <section id="top-specialties" className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
          <div className="mb-8">
            <p className="text-xs font-bold text-[#0F766E]">Browse By Clinical Department</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
              Top Medical Specialties Hiring Now
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {FEATURED_SPECIALTIES.map((spec) => (
              <button
                key={spec.name}
                type="button"
                onClick={() => onSearchJobs('', spec.name, 'All', false)}
                className={`text-left ${spec.bg} border border-slate-200 border-t-4 ${spec.bar} rounded-xl p-4 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 cursor-pointer`}
              >
                <Stethoscope className={`w-5 h-5 ${spec.accent} mb-2`} />
                <p className="font-display text-sm font-bold text-slate-900 leading-snug">
                  {spec.name}
                </p>
                <span className={`mt-1.5 block text-xs ${spec.accent} font-bold`}>
                  View Openings →
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Our Services (6 Highlighted Verticals + 8 Comprehensive Recruitment Services) */}
      <section
        id="our-services"
        className="bg-gradient-to-b from-sky-50/70 via-slate-50 to-emerald-50/40 border-b border-slate-200 py-16"
      >
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start mb-10">
            <div className="lg:col-span-7">
              <p className="text-xs font-bold text-[#0B4F8C]">
                Our Services · Vardhman Consultancy Services (Since 2012)
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight text-balance">
                Comprehensive Medical Recruitment Services Across India
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                Specialized hiring divisions dedicated to Consultants Hiring, RMO Hiring, Hospitals
                Staffing, Specialist Doctors Hiring, Medical Colleges Hiring, and Nursing Home
                Hiring.
              </p>
            </div>
            <div className="lg:col-span-5 grid grid-cols-2 gap-4">
              <div className="rounded-xl overflow-hidden border-2 border-sky-200 shadow-sm aspect-[4/3]">
                <ResilientImage
                  src={PORTAL_IMAGES.serviceSpecialist}
                  alt="Indian super-specialist doctors reviewing diagnostic scans in hospital"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="rounded-xl overflow-hidden border-2 border-emerald-200 shadow-sm aspect-[4/3]">
                <ResilientImage
                  src={PORTAL_IMAGES.serviceCollege}
                  alt="Senior medical college professor teaching postgraduate resident doctors"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 6 Highlighted Core Services */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
            {CORE_HIRING_SERVICES.map((svc, idx) => (
              <div
                key={svc.title}
                className={`bg-white border border-slate-200 border-t-4 ${
                  CARD_TOP_ACCENTS[idx % CARD_TOP_ACCENTS.length]
                } rounded-xl p-6 flex flex-col justify-between hover:shadow-md transition-shadow`}
              >
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">{svc.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{svc.summary}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => onSearchJobs('', 'All', 'All', false)}
                    className="font-bold text-[#0B4F8C] hover:underline cursor-pointer"
                  >
                    Browse Openings
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('submit-requirements')}
                    className="font-bold text-[#0F766E] hover:underline cursor-pointer"
                  >
                    Hire For This →
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Detailed 8-Vertical Recruitment Standards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {RECRUITMENT_SERVICES.map((svc, idx) => (
              <div
                key={svc.index}
                className={`bg-white border border-slate-200 border-t-4 ${
                  idx % 2 === 0 ? 'border-t-[#0B4F8C]' : 'border-t-[#0F766E]'
                } rounded-xl p-6 flex flex-col justify-between hover:shadow-md transition-shadow`}
              >
                <div>
                  <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                    <span className="font-semibold text-[#0F766E]">{svc.audience}</span>
                    <span className="font-mono font-bold text-amber-700">{svc.turnaround}</span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                    {svc.index}. {svc.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{svc.summary}</p>
                  <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                    {svc.deliverables.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Jobs By State & District */}
      <section id="jobs-by-state" className="max-w-[1380px] mx-auto px-4 sm:px-6 py-14">
        <div className="mb-8">
          <p className="text-xs font-bold text-[#0B4F8C]">Pan-India Geographic Coverage</p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
            Jobs By State & District
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {STATE_DISTRICT_DIRECTORY.map((group, idx) => (
            <div
              key={group.state}
              className={`bg-white border border-slate-200 border-t-4 ${
                CARD_TOP_ACCENTS[idx % CARD_TOP_ACCENTS.length]
              } rounded-xl p-5 hover:shadow-md transition-shadow`}
            >
              <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                {group.state}
              </h3>
              <div className="flex flex-wrap gap-2">
                {group.districts.map((dist) => (
                  <button
                    key={dist}
                    type="button"
                    onClick={() => onSearchJobs('', 'All', dist, false)}
                    className="px-3 py-1.5 bg-sky-50/70 border border-sky-200/80 rounded-md text-xs font-semibold text-slate-800 hover:bg-[#0B4F8C] hover:text-white hover:border-[#0B4F8C] transition-colors cursor-pointer"
                  >
                    Doctors Jobs in {dist}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Dual Conversion Band */}
      <section className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 bg-white border border-slate-200 border-t-4 border-t-[#0B4F8C] rounded-2xl overflow-hidden flex flex-col shadow-sm">
            <div className="aspect-[16/9] w-full overflow-hidden">
              <ResilientImage
                src={PORTAL_IMAGES.hospitalCampus}
                alt="Modern NABH-accredited super-specialty hospital campus in India"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-7 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-[#0B4F8C]">
                  <Building2 className="w-4 h-4" />
                  For Hospitals & Medical Colleges
                </div>
                <h3 className="mt-2 font-display text-2xl font-extrabold text-slate-900">
                  Submit Doctor Staffing Mandates & Access Pre-Vetted Talent
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Post vacancies directly in your Hospital Dashboard or submit a confidential
                  manpower requirement to our Jaipur recruitment desk.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('submit-requirements')}
                  className="px-5 py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-sm font-bold rounded-lg hover:opacity-95 cursor-pointer"
                >
                  Submit Requirements
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('employer-register')}
                  className="px-5 py-2.5 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Employer Registration
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-gradient-to-br from-[#071D3C] via-[#0B4F8C] to-[#0F766E] text-white rounded-2xl p-8 lg:p-10 flex flex-col justify-between shadow-lg">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <FileText className="w-4 h-4" />
                For Doctors & Super-Specialists
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight text-balance">
                Create Your Clinical Resume & Register With Mandatory CV Verification
              </h3>
              <p className="text-sm text-sky-100 leading-relaxed">
                Every registered doctor profile on JobsNath.com includes an NMC-structured Clinical
                Resume, portrait photo & automatic job-compatibility matching across India.
              </p>
              <ul className="space-y-2.5 text-sm text-white pt-2">
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>Weighted Specialty, Qualification & Location Match Engine</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>Full Naukri-Style Doctor Application Form + Photo Saved to Dashboard</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>NMC / State Medical Council Registration Verification</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('jobseeker-register')}
                className="px-5 py-2.5 bg-amber-400 text-slate-950 text-sm font-bold rounded-lg hover:bg-amber-300 cursor-pointer"
              >
                Jobseekers Registration
              </button>
              <button
                type="button"
                onClick={() => onNavigate('resume-builder')}
                className="px-5 py-2.5 bg-white/15 border border-white/30 text-white text-sm font-semibold rounded-lg hover:bg-white/25 cursor-pointer"
              >
                Create Your Resume
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Doctor Testimonials */}
      <section className="bg-white border-t border-slate-200 py-14">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
          <div className="mb-8">
            <p className="text-xs font-bold text-[#0F766E]">Verified Placement Outcomes</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
              Trusted by Senior Consultants & Medical Directors Across India
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {TESTIMONIALS.map((t, idx) => (
              <div
                key={t.name}
                className={`bg-slate-50 border border-slate-200 border-t-4 ${
                  idx % 2 === 0 ? 'border-t-[#0B4F8C]' : 'border-t-[#0F766E]'
                } rounded-xl p-6 flex flex-col sm:flex-row gap-5 items-start`}
              >
                <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#0B4F8C] shrink-0">
                  <ResilientImage
                    src={t.avatar}
                    alt={t.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <p className="text-sm text-slate-700 leading-relaxed">“{t.outcome}”</p>
                  <p className="mt-3 font-display text-sm font-bold text-slate-900">{t.name}</p>
                  <p className="text-xs text-[#0B4F8C] font-semibold">
                    {t.role} · {t.organization}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions (FAQ) */}
      <section id="faq" className="bg-slate-50 border-t border-slate-200 py-14">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
          <div className="mb-8">
            <p className="text-xs font-bold text-[#0B4F8C]">Help & Portal Guide</p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-3 max-w-4xl">
            {PORTAL_FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  className={`bg-white border rounded-xl overflow-hidden transition-colors ${
                    isOpen ? 'border-[#0B4F8C] shadow-xs' : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-display text-base font-bold text-slate-900 cursor-pointer"
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#0B4F8C] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Portal Sitemap Directory */}
      <section id="sitemap" className="bg-white border-t border-slate-200 py-12">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6">
          <h2 className="font-display text-lg font-extrabold text-slate-900 mb-6">
            JobsNath.com Portal Sitemap
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            <div>
              <h3 className="font-bold text-[#0B4F8C] mb-3">Main Sections</h3>
              <ul className="space-y-2 text-slate-600">
                <li>
                  <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('home'); }} className="hover:text-[#0B4F8C]">
                    Home
                  </a>
                </li>
                <li>
                  <a href="/?page=about" onClick={(e) => { e.preventDefault(); onNavigate('about'); }} className="hover:text-[#0B4F8C]">
                    About Vardhman Consultancy
                  </a>
                </li>
                <li>
                  <a href="/?page=jobs" onClick={(e) => { e.preventDefault(); onNavigate('jobs'); }} className="hover:text-[#0B4F8C]">
                    Find Jobs Across India
                  </a>
                </li>
                <li>
                  <a href="/?page=resume-builder" onClick={(e) => { e.preventDefault(); onNavigate('resume-builder'); }} className="hover:text-[#0B4F8C]">
                    Create Your Resume
                  </a>
                </li>
                <li>
                  <a href="/?page=blog" onClick={(e) => { e.preventDefault(); onNavigate('blog'); }} className="hover:text-[#0B4F8C]">
                    Medical Staffing Blog
                  </a>
                </li>
                <li>
                  <a href="/?page=contact" onClick={(e) => { e.preventDefault(); onNavigate('contact'); }} className="hover:text-[#0B4F8C]">
                    Contact Us (Jaipur HQ)
                  </a>
                </li>
                <li>
                  <a href="/?page=privacy-policy" onClick={(e) => { e.preventDefault(); onNavigate('privacy-policy'); }} className="font-semibold text-[#0F766E] hover:underline">
                    Privacy Policy
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-[#0F766E] mb-3">Our Services</h3>
              <ul className="space-y-2 text-slate-600">
                {CORE_HIRING_SERVICES.map((svc) => (
                  <li key={svc.title}>
                    <a
                      href="/?page=submit-requirements"
                      onClick={(e) => { e.preventDefault(); onNavigate('submit-requirements'); }}
                      className="hover:text-[#0B4F8C]"
                    >
                      {svc.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-amber-700 mb-3">Top Cities</h3>
              <ul className="grid grid-cols-2 gap-y-2 gap-x-3 text-slate-600">
                {TOP_CITIES.map((c) => (
                  <li key={c.name}>
                    <a
                      href={c.name === 'All India' ? '/?page=jobs' : `/?page=jobs&city=${encodeURIComponent(c.name)}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onSearchJobs('', 'All', c.name === 'All India' ? 'All' : c.name, false);
                      }}
                      className="hover:text-[#0B4F8C] text-left"
                    >
                      {c.name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-indigo-700 mb-3">Portals & Sister Sites</h3>
              <ul className="space-y-2 text-slate-600">
                <li>
                  <a href="/?page=jobseeker-register" onClick={(e) => { e.preventDefault(); onNavigate('jobseeker-register'); }} className="hover:text-[#0B4F8C]">
                    Jobseekers Registration (Doctors)
                  </a>
                </li>
                <li>
                  <a href="/?page=employer-register" onClick={(e) => { e.preventDefault(); onNavigate('employer-register'); }} className="hover:text-[#0B4F8C]">
                    Employer Registration (Post Jobs)
                  </a>
                </li>
                <li>
                  <a href="/?page=submit-requirements" onClick={(e) => { e.preventDefault(); onNavigate('submit-requirements'); }} className="hover:text-[#0B4F8C]">
                    Submit Requirements
                  </a>
                </li>
                <li>
                  <a href="/?page=jobs" onClick={(e) => { e.preventDefault(); onSearchJobs('', 'All', 'All', true); }} className="hover:text-[#0B4F8C]">
                    Urgent Vacancies
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.vardhmanconsultancy.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#0B4F8C] hover:underline"
                  >
                    www.vardhmanconsultancy.com
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.JobsNia.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#0F766E] hover:underline"
                  >
                    www.JobsNia.com
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Complete Full JD Quick-View Modal on Home Page */}
      {previewJob && (() => {
        const modalTitle = previewJob.position || previewJob.title || previewJob.jobTitle || '';
        const modalHospital = previewJob.companyName || previewJob.hospitalName;
        const modalSpecialty = previewJob.specialty || previewJob.department;
        const modalQualification =
          previewJob.structuredJd?.candidateProfile || previewJob.qualification;
        const modalLocation =
          previewJob.location ||
          (previewJob.state && previewJob.state !== 'India'
            ? `${previewJob.city}, ${previewJob.state}`
            : previewJob.city);
        const modalExperience =
          previewJob.experienceRequired ||
          previewJob.experience ||
          formatExperienceRange(previewJob.minExperience, previewJob.maxExperience);
        const modalSalary =
          previewJob.ctcBudget ||
          previewJob.salary ||
          formatSalaryRange(previewJob.minSalaryLpa, previewJob.maxSalaryLpa);
        const modalVacancies = previewJob.openingsCount || previewJob.vacancies;
        const modalPostedDate = previewJob.publishedDateFormatted || previewJob.publishedDate;
        const modalSjd = previewJob.structuredJd;
        const modalRawFullJd = previewJob.jdSummary || previewJob.description || '';
        const modalHasStructured = Boolean(
          modalSjd &&
            (modalSjd.overview ||
              modalSjd.responsibilities ||
              modalSjd.candidateProfile ||
              (modalSjd.keySkills && modalSjd.keySkills.length > 0) ||
              modalSjd.perks)
        );
        const modalMatch = computeDoctorJobMatch(candidateProfile, previewJob);

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                    <span className="font-semibold text-[#0B4F8C]">{modalHospital}</span>
                    {modalSpecialty && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0F766E] font-semibold">{modalSpecialty}</span>
                      </>
                    )}
                    {previewJob.mandateCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500">{previewJob.mandateCode}</span>
                      </>
                    )}
                    {previewJob.jobFreshnessLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-bold ${
                            previewJob.isOldJob === true ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {previewJob.jobFreshnessLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-slate-900">
                    {modalTitle}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                      <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                      {modalLocation}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{modalExperience}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {modalSalary}
                    </span>
                    {modalVacancies && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {modalVacancies} {modalVacancies === 1 ? 'Vacancy' : 'Vacancies'}
                        </span>
                      </>
                    )}
                    {modalPostedDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Posted: {modalPostedDate}</span>
                      </>
                    )}
                    {modalMatch && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-bold text-[#0F766E] tabular-nums">
                          {modalMatch.score}% Match
                        </span>
                      </>
                    )}
                  </div>
                  {modalQualification && (
                    <p className="mt-1.5 text-xs text-slate-700">
                      <strong className="text-slate-900">Qualification:</strong>{' '}
                      {modalQualification}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewJob(null)}
                  className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                  aria-label="Close job details"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Complete Job Description
                </h3>

                {modalHasStructured && modalSjd ? (
                  <div className="space-y-3.5 text-sm text-slate-700">
                    {modalSjd.overview && (
                      <div>
                        <p className="text-xs font-bold text-slate-900 mb-1">Role Overview</p>
                        <p className="leading-relaxed whitespace-pre-line">{modalSjd.overview}</p>
                      </div>
                    )}
                    {modalSjd.responsibilities && (
                      <div>
                        <p className="text-xs font-bold text-slate-900 mb-1">
                          Roles &amp; Responsibilities
                        </p>
                        <p className="leading-relaxed whitespace-pre-line">
                          {modalSjd.responsibilities}
                        </p>
                      </div>
                    )}
                    {modalSjd.candidateProfile && (
                      <div>
                        <p className="text-xs font-bold text-slate-900 mb-1">
                          Desired Candidate Profile &amp; Qualification
                        </p>
                        <p className="leading-relaxed whitespace-pre-line">
                          {modalSjd.candidateProfile}
                        </p>
                      </div>
                    )}
                    {modalSjd.keySkills && modalSjd.keySkills.length > 0 && (
                      <div>
                        <p className="text-xs font-bold text-slate-900 mb-1">Key Skills</p>
                        <p className="text-xs font-medium text-[#0B4F8C] leading-relaxed">
                          {modalSjd.keySkills.join(' · ')}
                        </p>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                      {(modalSjd.employmentType || previewJob.employmentType) && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="block font-bold text-slate-900 mb-0.5">
                            Employment Type
                          </span>
                          <span>{modalSjd.employmentType || previewJob.employmentType}</span>
                        </div>
                      )}
                      {modalSjd.perks && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="block font-bold text-slate-900 mb-0.5">
                            Perks &amp; Benefits
                          </span>
                          <span className="whitespace-pre-line">{modalSjd.perks}</span>
                        </div>
                      )}
                    </div>
                    {!modalSjd.overview &&
                      !modalSjd.responsibilities &&
                      !modalSjd.candidateProfile &&
                      modalRawFullJd && (
                        <p className="leading-relaxed whitespace-pre-line">{modalRawFullJd}</p>
                      )}
                  </div>
                ) : (
                  modalRawFullJd && (
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {modalRawFullJd}
                    </p>
                  )
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSavedJobIds(toggleSavedJobId(previewJob.id))}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 border text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      savedJobIds.includes(previewJob.id)
                        ? 'border-sky-300 bg-sky-50 text-[#0B4F8C]'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${
                        savedJobIds.includes(previewJob.id) ? 'fill-[#0B4F8C]' : ''
                      }`}
                    />
                    {savedJobIds.includes(previewJob.id) ? 'Saved Job' : 'Save Job'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(previewJob.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 text-slate-700 text-xs font-bold rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedJobId === previewJob.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="text-emerald-700">Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5 text-[#0B4F8C]" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(previewJob)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold rounded-lg hover:bg-emerald-100"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Share on WhatsApp
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewJob(null)}
                    className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-bold rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewJob;
                      setPreviewJob(null);
                      if (onOpenJobInBoard) {
                        onOpenJobInBoard(target);
                      } else {
                        onSearchJobs(modalTitle, 'All', target.city, Boolean(target.isUrgent));
                      }
                    }}
                    className="px-5 py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs sm:text-sm font-bold rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    Apply Now (Direct / No Login Needed) →
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
