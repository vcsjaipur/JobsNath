import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, MapPin, Menu, X } from 'lucide-react';
import { TOP_CITIES } from '../data/catalog';
import type { PageRoute } from '../types';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  currentPage: PageRoute;
  selectedCity: string;
  onNavigate: (page: PageRoute) => void;
  onSelectLocation: (city: string) => void;
}

const NAV_ITEMS: { label: string; page: PageRoute }[] = [
  { label: 'Home', page: 'home' },
  { label: 'About Us', page: 'about' },
  { label: 'Jobs', page: 'jobs' },
  { label: 'Blog', page: 'blog' },
  { label: 'Refer & Earn', page: 'refer' },
  { label: 'Employers', page: 'employer-register' },
  { label: 'Jobseekers', page: 'jobseeker-register' },
  { label: 'Contact Us', page: 'contact' },
];

export const Header: React.FC<HeaderProps> = ({
  currentPage,
  selectedCity,
  onNavigate,
  onSelectLocation,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [locationsOpen, setLocationsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setLocationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleNav = (page: PageRoute) => {
    onNavigate(page);
    setMobileOpen(false);
    setLocationsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCityClick = (city: string) => {
    onSelectLocation(city);
    setLocationsOpen(false);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 bg-white bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs no-print">
      <div className="h-1 w-full bg-gradient-to-r from-[#0B4F8C] via-[#15803D] to-amber-500" />
      <div className="max-w-[1380px] mx-auto px-3 sm:px-5 lg:px-6 h-[68px] flex items-center justify-between gap-3 lg:gap-4 2xl:gap-6">
        {/* Zone 1: Jobsnath.com Top Brand Logo */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="text-left focus-visible:outline-2 focus-visible:outline-[#0B4F8C] rounded-md shrink-0 cursor-pointer"
          aria-label="JobsNath.com Home"
        >
          <BrandLogo variant="jobsnath" size="header" />
        </button>

        {/* Zone 2: Single-line Navigation Links + Locations Picker */}
        <nav
          aria-label="Primary Navigation"
          className="hidden xl:flex items-center gap-3.5 2xl:gap-5 text-[13px] font-medium text-slate-700 min-w-0"
        >
          {NAV_ITEMS.slice(0, 3).map((item) => {
            const active = currentPage === item.page;
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => handleNav(item.page)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#0B4F8C] border-[#0B4F8C] font-bold'
                    : 'border-transparent hover:text-[#0B4F8C] hover:border-sky-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          {/* Header Locations Selector */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setLocationsOpen((prev) => !prev)}
              aria-expanded={locationsOpen}
              className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                currentPage === 'jobs' && selectedCity !== 'All'
                  ? 'text-[#0F766E] border-[#0F766E] font-bold'
                  : 'border-transparent hover:text-[#0F766E] hover:border-emerald-300'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>
                {currentPage === 'jobs' && selectedCity !== 'All'
                  ? `Locations: ${selectedCity}`
                  : 'Locations'}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {locationsOpen && (
              <div className="absolute left-0 top-full mt-2 w-[540px] bg-white border border-slate-200 rounded-xl shadow-xl p-5 z-50">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                  <span className="font-display text-xs font-bold text-[#0B4F8C]">
                    Select City or Region for Doctor Jobs
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCityClick('All India')}
                    className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
                  >
                    View All India →
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {TOP_CITIES.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => handleCityClick(c.name)}
                      className={`text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                        selectedCity === c.name
                          ? 'bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white font-semibold'
                          : 'hover:bg-sky-50 text-slate-700'
                      }`}
                    >
                      <span className="block font-semibold">{c.name}</span>
                      <span
                        className={`block text-[11px] truncate ${
                          selectedCity === c.name ? 'text-sky-100' : 'text-slate-500'
                        }`}
                      >
                        {c.state}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {NAV_ITEMS.slice(3).map((item) => {
            const active = currentPage === item.page;
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => handleNav(item.page)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#0B4F8C] border-[#0B4F8C] font-bold'
                    : 'border-transparent hover:text-[#0B4F8C] hover:border-sky-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('submit-requirements')}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-[13px] font-semibold rounded-lg hover:from-[#094377] hover:to-[#0C615A] transition-all shadow-xs whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B4F8C]"
          >
            Submit Requirements
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="xl:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile/Tablet Navigation Drawer */}
      {mobileOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-4 max-h-[80vh] overflow-y-auto">
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = currentPage === item.page;
              return (
                <button
                  key={item.page}
                  type="button"
                  onClick={() => handleNav(item.page)}
                  className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sky-50 text-[#0B4F8C] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            <div className="mt-3 pt-3 border-t border-slate-100">
              <p className="px-3 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Top Medical Locations
              </p>
              <div className="grid grid-cols-2 gap-1.5 px-2">
                {TOP_CITIES.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => handleCityClick(c.name)}
                    className="text-left px-2.5 py-2 rounded-md text-xs font-medium bg-slate-50 text-slate-700 hover:bg-sky-50 hover:text-[#0B4F8C]"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleNav('submit-requirements')}
              className="mt-3 px-4 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg text-center whitespace-nowrap"
            >
              Submit Requirements
            </button>
          </nav>
        </div>
      )}
    </header>
  );
};
