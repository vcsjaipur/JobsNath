import React from 'react';

interface BrandLogoProps {
  variant?: 'jobsnath' | 'vardhman';
  size?: 'header' | 'hero' | 'footer';
  showPunchLine?: boolean;
  inverted?: boolean;
}

export const JOBSNATH_LOGO_SRC = '/assets/aistudio/IMG-20261220-WA0563_15c1f465.jpg';
export const VARDHMAN_LOGO_SRC = '/assets/aistudio/Vardhman_consultancy_services_logo_cad2eabb.jpg';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'jobsnath',
  size = 'header',
}) => {
  if (variant === 'vardhman') {
    return (
      <div className="inline-flex items-center bg-white rounded-xl p-2.5 border border-slate-200/90 shadow-xs shrink-0">
        <img
          src={VARDHMAN_LOGO_SRC}
          alt="VCS — Vardhman Consultancy Services, India's Leading Executive Search Firm"
          className="h-24 sm:h-28 w-auto object-contain rounded-lg"
          loading="lazy"
        />
      </div>
    );
  }

  const heightClass =
    size === 'hero'
      ? 'h-16 sm:h-20'
      : 'h-11 sm:h-12';

  return (
    <div className="inline-flex items-center shrink-0">
      <img
        src={JOBSNATH_LOGO_SRC}
        alt="JobsNath.com — Your Career Partner Across India | Find Jobs, Grow Career, Build a Better Future"
        className={`${heightClass} w-auto max-w-[320px] sm:max-w-[380px] object-contain mix-blend-multiply`}
      />
    </div>
  );
};

