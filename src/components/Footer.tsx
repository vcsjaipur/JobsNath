import React from 'react';
import { ExternalLink, Globe, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { COMPANY_INFO, CORE_HIRING_SERVICES, TOP_CITIES } from '../data/catalog';
import type { PageRoute } from '../types';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  onNavigate: (page: PageRoute) => void;
  onSelectLocation: (city: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate, onSelectLocation }) => {
  const go = (page: PageRoute) => {
    onNavigate(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goCity = (city: string) => {
    onSelectLocation(city);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-gradient-to-b from-[#071B36] via-[#081F3D] to-[#040E1D] text-slate-300 no-print">
      {/* Vibrant tricolor-inspired portal accent band matching VCS & JobsNath branding */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#0B4F8C] via-[#15803D] to-amber-500" />

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1.1fr_1fr_0.95fr_0.9fr_1.5fr] gap-8 xl:gap-9">
          <div className="space-y-4">
            <BrandLogo variant="vardhman" size="footer" />
            <p className="text-sm text-slate-300 leading-relaxed">
              Dedicated Pan-India Doctors & Hospital Staffing Portal powered by Vardhman
              Consultancy Services since 2012. Serving hospitals, nursing homes, and NMC medical
              colleges across 28 states.
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-amber-300 mb-4">
              Our Services
            </h3>
            <ul className="space-y-2.5 text-sm">
              {CORE_HIRING_SERVICES.map((svc) => (
                <li key={svc.title}>
                  <a
                    href="/?page=submit-requirements"
                    onClick={(e) => { e.preventDefault(); go('submit-requirements'); }}
                    className="hover:text-sky-300 transition-colors text-left"
                  >
                    {svc.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-emerald-300 mb-4">
              Top Cities
            </h3>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              {TOP_CITIES.map((c) => (
                <li key={c.name}>
                  <a
                    href={c.name === 'All India' ? '/?page=jobs' : `/?page=jobs&city=${encodeURIComponent(c.name)}`}
                    onClick={(e) => { e.preventDefault(); goCity(c.name); }}
                    className="hover:text-emerald-300 transition-colors text-left"
                  >
                    {c.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-sky-300 mb-4">
              Sitemap, FAQ & Legal
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="/" onClick={(e) => { e.preventDefault(); go('home'); }} className="hover:text-white transition-colors">
                  Home
                </a>
              </li>
              <li>
                <a href="/?page=jobs" onClick={(e) => { e.preventDefault(); go('jobs'); }} className="hover:text-white transition-colors">
                  Find Jobs
                </a>
              </li>
              <li>
                <a href="/?page=employer-register" onClick={(e) => { e.preventDefault(); go('employer-register'); }} className="hover:text-white transition-colors">
                  Post Jobs (Employers)
                </a>
              </li>
              <li>
                <a href="/?page=resume-builder" onClick={(e) => { e.preventDefault(); go('resume-builder'); }} className="hover:text-white transition-colors">
                  Create Your Resume
                </a>
              </li>
              <li>
                <a
                  href="/refer"
                  onClick={(e) => { e.preventDefault(); go('refer'); }}
                  className="text-amber-300 font-semibold hover:text-amber-200 transition-colors"
                >
                  Refer & Earn (₹1,000)
                </a>
              </li>
              <li>
                <a href="/?page=about" onClick={(e) => { e.preventDefault(); go('about'); }} className="hover:text-white transition-colors">
                  About Us & FAQ
                </a>
              </li>
              <li>
                <a href="/?page=blog" onClick={(e) => { e.preventDefault(); go('blog'); }} className="hover:text-white transition-colors">
                  Medical Blog
                </a>
              </li>
              <li>
                <a
                  href="/?page=privacy-policy"
                  onClick={(e) => { e.preventDefault(); go('privacy-policy'); }}
                  className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold hover:text-emerald-200 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Privacy Policy
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-white mb-4">
              Headquarters & Desk
            </h3>
            <ul className="space-y-3 text-sm text-slate-300">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{COMPANY_INFO.address}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                <a href={`tel:${COMPANY_INFO.mobileRaw}`} className="hover:text-white tabular-nums font-semibold">
                  {COMPANY_INFO.mobile}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                <a
                  href={`mailto:${COMPANY_INFO.email}`}
                  className="hover:text-white whitespace-nowrap text-[13px] sm:text-sm"
                >
                  {COMPANY_INFO.email}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="whitespace-nowrap">{COMPANY_INFO.domain}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ExternalLink className="w-4 h-4 text-emerald-400 shrink-0" />
                <a
                  href="https://www.JobsNia.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white font-semibold text-emerald-300 whitespace-nowrap"
                >
                  www.JobsNia.com
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <ExternalLink className="w-4 h-4 text-amber-400 shrink-0" />
                <a
                  href="https://www.vardhmanconsultancy.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white font-semibold text-amber-200 whitespace-nowrap text-[13px] sm:text-sm"
                >
                  www.vardhmanconsultancy.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Highlighted Official & Sister Websites Banner */}
        <div className="mt-10 rounded-xl bg-white/5 border border-white/15 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-bold text-white">
              Vardhman Consultancy Services — Official Portal Network
            </p>
            <p className="text-xs text-slate-300 mt-0.5">
              Visit our corporate recruitment hub and general Pan-India career portal:
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="https://www.vardhmanconsultancy.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B4F8C] hover:bg-[#0D62AF] text-white text-xs font-semibold border border-sky-400/30 transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-amber-300" />
              <span>www.vardhmanconsultancy.com</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
            <a
              href="https://www.JobsNia.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#118D83] text-white text-xs font-semibold border border-emerald-400/30 transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-200" />
              <span>www.JobsNia.com</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p className="text-slate-300 font-medium">
            Copyright 2026. JobsNath.com Vardhman Consultancy Services. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => go('privacy-policy')}
              className="text-slate-300 hover:text-white underline-offset-2 hover:underline cursor-pointer"
            >
              Privacy Policy
            </button>
            <span aria-hidden="true">·</span>
            <span>Pan-India Doctors, RMO, Specialist & Hospital Recruitment</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
