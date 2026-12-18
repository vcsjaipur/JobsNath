import React from 'react';
import { Trash2, X } from 'lucide-react';
import { formatExperienceRange, formatSalaryRange } from '../lib/validation';
import type { MedicalJob } from '../types';

interface JobCompareModalProps {
  jobs: MedicalJob[];
  onClose: () => void;
  onRemoveJob: (jobId: string) => void;
  onSelectForApply: (job: MedicalJob) => void;
}

export const JobCompareModal: React.FC<JobCompareModalProps> = ({
  jobs,
  onClose,
  onRemoveJob,
  onSelectForApply,
}) => {
  if (jobs.length === 0) return null;

  const rows: {
    label: string;
    render: (job: MedicalJob) => React.ReactNode;
  }[] = [
    {
      label: 'Hospital / Institution',
      render: (j) => (
        <div>
          <p className="font-semibold text-slate-900">{j.companyName || j.hospitalName}</p>
          {j.hospitalType && <p className="text-[11px] text-slate-500">{j.hospitalType}</p>}
          {j.accreditation && <p className="text-[11px] text-[#0F766E]">{j.accreditation}</p>}
        </div>
      ),
    },
    {
      label: 'Specialty / Department',
      render: (j) => j.specialty || j.department || '—',
    },
    {
      label: 'Location',
      render: (j) =>
        j.location || (j.state && j.state !== 'India' ? `${j.city}, ${j.state}` : j.city),
    },
    {
      label: 'Compensation / CTC',
      render: (j) => (
        <span className="font-mono font-bold text-emerald-700 tabular-nums">
          {j.ctcBudget || j.salary || formatSalaryRange(j.minSalaryLpa, j.maxSalaryLpa)}
        </span>
      ),
    },
    {
      label: 'Experience Required',
      render: (j) => (
        <span className="tabular-nums">
          {j.experienceRequired ||
            j.experience ||
            formatExperienceRange(j.minExperience, j.maxExperience)}
        </span>
      ),
    },
    {
      label: 'Qualification',
      render: (j) => (
        <span className="text-xs leading-relaxed">
          {j.structuredJd?.candidateProfile || j.qualification || '—'}
        </span>
      ),
    },
    {
      label: 'Vacancies & Freshness',
      render: (j) => {
        const count = j.openingsCount || j.vacancies;
        const posted = j.publishedDateFormatted || j.publishedDate;
        return (
          <div className="space-y-0.5 text-xs">
            {count && (
              <p className="font-semibold text-slate-900 tabular-nums">
                {count} {count === 1 ? 'Vacancy' : 'Vacancies'}
              </p>
            )}
            {j.jobFreshnessLabel && (
              <p className={j.isOldJob ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                {j.jobFreshnessLabel}
              </p>
            )}
            {posted && <p className="text-slate-500">Posted: {posted}</p>}
          </div>
        );
      },
    },
    {
      label: 'Employment Type',
      render: (j) => j.structuredJd?.employmentType || j.employmentType || 'Full-Time',
    },
    {
      label: 'Key Clinical Skills',
      render: (j) => {
        const skills = j.structuredJd?.keySkills?.length ? j.structuredJd.keySkills : j.keySkills || [];
        return skills.length > 0 ? (
          <p className="text-xs font-medium text-[#0B4F8C] leading-relaxed">{skills.join(' · ')}</p>
        ) : (
          <span className="text-slate-400">—</span>
        );
      },
    },
    {
      label: 'Perks & Benefits',
      render: (j) =>
        j.structuredJd?.perks || j.perks ? (
          <p className="text-xs text-slate-700 whitespace-pre-line">
            {j.structuredJd?.perks || j.perks}
          </p>
        ) : (
          <span className="text-slate-400">As per hospital policy</span>
        ),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-bold text-[#0B4F8C]">Side-by-Side Offer &amp; Role Comparison</p>
            <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
              Compare {jobs.length} Medical Vacancies
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
            aria-label="Close comparison"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="py-3 px-4 w-44 text-xs font-semibold text-slate-600 align-top">
                  Comparison Criteria
                </th>
                {jobs.map((job) => (
                  <th key={job.id} className="py-3 px-4 min-w-[220px] align-top">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-slate-900 leading-snug">
                          {job.position || job.title || job.jobTitle}
                        </p>
                        {job.mandateCode && (
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {job.mandateCode}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveJob(job.id)}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        aria-label="Remove from comparison"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs text-slate-700">
              {rows.map((row) => (
                <tr key={row.label} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900 align-top bg-slate-50/40">
                    {row.label}
                  </td>
                  {jobs.map((job) => (
                    <td key={`${row.label}-${job.id}`} className="py-3 px-4 align-top">
                      {row.render(job)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="py-3.5 px-4 font-semibold text-slate-900 bg-slate-50/40">
                  Action
                </td>
                {jobs.map((job) => (
                  <td key={`action-${job.id}`} className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectForApply(job);
                      }}
                      className="w-full px-3.5 py-2 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
                    >
                      View Full JD &amp; Apply →
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
