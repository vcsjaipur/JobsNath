import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  ArrowLeftRight,
  Briefcase,
  CheckCircle2,
  Copy,
  Database,
  FileText,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Zap,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  INDIAN_MEDICAL_HUBS,
  MEDICAL_QUALIFICATIONS,
  MEDICAL_SPECIALTIES,
} from '../data/catalog';
import {
  db,
  handleFirestoreError,
  OperationType,
  primaryFirebaseConfig,
  VCS_COMMAND_CENTER_DB_ID,
} from '../firebase';
import {
  DEFAULT_ECOSYSTEM_CONFIG,
  pushAllExistingToEcosystem,
  saveEcosystemConfig,
  syncJobToEcosystem,
  testEcosystemConnection,
} from '../lib/ecosystemSync';
import {
  getVcsCommandCenterBaseUrl,
  getVcsCommandCenterJobsUrl,
  JOBSNATH_PORTAL_TAGS,
  postToResumeGodamWebhook,
  setVcsCommandCenterBaseUrl,
} from '../lib/resumeGodamApi';
import { sanitizeStr } from '../lib/validation';
import type {
  CandidateProfile,
  ContactInquiry,
  EcosystemConfig,
  EcosystemQueryItem,
  EcosystemResumeItem,
  EcosystemSyncLog,
  EmployerProfile,
  EmploymentType,
  MedicalJob,
  RequirementRequest,
} from '../types';

interface EcosystemInterconnectPanelProps {
  user: User;
  ecosystemConfig: EcosystemConfig | null;
  ecosystemJobs: MedicalJob[];
  ecosystemResumes: EcosystemResumeItem[];
  ecosystemQueries: EcosystemQueryItem[];
  syncLogs: EcosystemSyncLog[];
  allCandidates: CandidateProfile[];
  allEmployers: EmployerProfile[];
  allRequirements: RequirementRequest[];
  allInquiries: ContactInquiry[];
  allFirestoreJobs: MedicalJob[];
  onConfigSaved: (cfg: EcosystemConfig) => void;
  onRefreshData: () => Promise<void>;
}

export const EcosystemInterconnectPanel: React.FC<EcosystemInterconnectPanelProps> = ({
  user,
  ecosystemConfig,
  ecosystemJobs,
  ecosystemResumes,
  ecosystemQueries,
  syncLogs,
  allCandidates,
  allEmployers,
  allRequirements,
  allInquiries,
  allFirestoreJobs,
  onConfigSaved,
  onRefreshData,
}) => {
  const initial = ecosystemConfig || DEFAULT_ECOSYSTEM_CONFIG;

  const [enabled, setEnabled] = useState<boolean>(initial.enabled);
  const [projectId, setProjectId] = useState<string>(initial.projectId);
  const [firestoreDatabaseId, setFirestoreDatabaseId] = useState<string>(
    initial.firestoreDatabaseId
  );
  const [apiKey, setApiKey] = useState<string>(initial.apiKey || primaryFirebaseConfig.apiKey);
  const [appId, setAppId] = useState<string>(initial.appId || primaryFirebaseConfig.appId);
  const [authDomain, setAuthDomain] = useState<string>(
    initial.authDomain || primaryFirebaseConfig.authDomain
  );
  const [jobsCollections, setJobsCollections] = useState<string>(initial.jobsCollections);
  const [resumesCollections, setResumesCollections] = useState<string>(
    initial.resumesCollections
  );
  const [queriesCollections, setQueriesCollections] = useState<string>(
    initial.queriesCollections
  );
  const [applicationsCollections, setApplicationsCollections] = useState<string>(
    initial.applicationsCollections
  );
  const [syncJobsInbound, setSyncJobsInbound] = useState<boolean>(initial.syncJobsInbound);
  const [syncJobsOutbound, setSyncJobsOutbound] = useState<boolean>(initial.syncJobsOutbound);
  const [syncResumesOutbound, setSyncResumesOutbound] = useState<boolean>(
    initial.syncResumesOutbound
  );
  const [syncQueriesOutbound, setSyncQueriesOutbound] = useState<boolean>(
    initial.syncQueriesOutbound
  );

  const [jsonPaste, setJsonPaste] = useState('');
  const [showJsonPaste, setShowJsonPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedDbId, setCopiedDbId] = useState(false);
  const [vcsFeedBaseUrl, setVcsFeedBaseUrl] = useState<string>(() =>
    getVcsCommandCenterBaseUrl()
  );

  const [feedTab, setFeedTab] = useState<'resumes' | 'queries' | 'jobs' | 'logs' | 'broadcast'>(
    'resumes'
  );

  // Quick Broadcast Job form (JobsNath + JobsNia + Resume Godam + CRM)
  const [jobTitle, setJobTitle] = useState('');
  const [hospitalName, setHospitalName] = useState('');
  const [specialty, setSpecialty] = useState<string>(MEDICAL_SPECIALTIES[0]);
  const [qualification, setQualification] = useState<string>(MEDICAL_QUALIFICATIONS[0]);
  const [city, setCity] = useState('Jaipur');
  const [stateName, setStateName] = useState('Rajasthan');
  const [minSal, setMinSal] = useState(30);
  const [maxSal, setMaxSal] = useState(65);
  const [employmentType, setEmploymentType] = useState<EmploymentType>('Full-Time Consultant');
  const [jobDesc, setJobDesc] = useState('');

  useEffect(() => {
    if (!ecosystemConfig) return;
    setEnabled(ecosystemConfig.enabled);
    setProjectId(ecosystemConfig.projectId);
    setFirestoreDatabaseId(ecosystemConfig.firestoreDatabaseId);
    setApiKey(ecosystemConfig.apiKey || primaryFirebaseConfig.apiKey);
    setAppId(ecosystemConfig.appId || primaryFirebaseConfig.appId);
    setAuthDomain(ecosystemConfig.authDomain || primaryFirebaseConfig.authDomain);
    setJobsCollections(ecosystemConfig.jobsCollections);
    setResumesCollections(ecosystemConfig.resumesCollections);
    setQueriesCollections(ecosystemConfig.queriesCollections);
    setApplicationsCollections(ecosystemConfig.applicationsCollections);
    setSyncJobsInbound(ecosystemConfig.syncJobsInbound);
    setSyncJobsOutbound(ecosystemConfig.syncJobsOutbound);
    setSyncResumesOutbound(ecosystemConfig.syncResumesOutbound);
    setSyncQueriesOutbound(ecosystemConfig.syncQueriesOutbound);
  }, [ecosystemConfig]);

  const currentConfigDraft: EcosystemConfig = {
    enabled,
    projectId: projectId.trim() || primaryFirebaseConfig.projectId,
    apiKey: apiKey.trim() || primaryFirebaseConfig.apiKey,
    appId: appId.trim() || primaryFirebaseConfig.appId,
    authDomain: authDomain.trim() || primaryFirebaseConfig.authDomain,
    firestoreDatabaseId: firestoreDatabaseId.trim() || '(default)',
    jobsCollections: jobsCollections.trim() || 'jobs',
    resumesCollections: resumesCollections.trim() || 'resumes,candidates',
    queriesCollections: queriesCollections.trim() || 'client_queries,inquiries',
    applicationsCollections: applicationsCollections.trim() || 'applications',
    syncJobsInbound,
    syncJobsOutbound,
    syncResumesOutbound,
    syncQueriesOutbound,
    updatedByUid: user.uid,
  };

  const handleApplyJsonConfig = () => {
    try {
      const parsed = JSON.parse(jsonPaste) as Record<string, unknown>;
      if (typeof parsed.projectId === 'string') setProjectId(parsed.projectId);
      if (typeof parsed.apiKey === 'string') setApiKey(parsed.apiKey);
      if (typeof parsed.appId === 'string') setAppId(parsed.appId);
      if (typeof parsed.authDomain === 'string') setAuthDomain(parsed.authDomain);
      if (typeof parsed.firestoreDatabaseId === 'string') {
        setFirestoreDatabaseId(parsed.firestoreDatabaseId);
      } else if (typeof parsed.databaseId === 'string') {
        setFirestoreDatabaseId(parsed.databaseId);
      }
      setShowJsonPaste(false);
      setJsonPaste('');
      setFeedback({
        ok: true,
        text: 'Shared Firebase config imported! Click "Test Connection" or "Save & Activate Live Sync".',
      });
    } catch {
      setFeedback({
        ok: false,
        text: 'Invalid JSON. Paste the exact firebase-applet-config.json object from Resume Godam / CRM / JobsNia.com.',
      });
    }
  };

  const handleTestConnection = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await testEcosystemConnection(currentConfigDraft);
    setFeedback({ ok: res.ok, text: res.summary });
    setBusy(false);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      setVcsCommandCenterBaseUrl(vcsFeedBaseUrl);
      const saved = await saveEcosystemConfig(user.uid, currentConfigDraft);
      onConfigSaved(saved);
      setFeedback({
        ok: true,
        text: saved.enabled
          ? `Live Bidirectional Sync ACTIVATED with ${saved.projectId} (${saved.firestoreDatabaseId}). Jobs, Resumes & Client Queries now sync immediately across JobsNath.com, Resume Godam, CRM & JobsNia.com!`
          : 'Ecosystem configuration saved (Paused).',
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save ecosystem config.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePushAllNow = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await pushAllExistingToEcosystem({
        uid: user.uid,
        config: { ...currentConfigDraft, enabled: true },
        candidates: allCandidates,
        jobs: allFirestoreJobs,
        requirements: allRequirements,
        inquiries: allInquiries,
        employers: allEmployers,
      });
      setFeedback({
        ok: true,
        text: `Batch Sync Complete: Pushed ${result.pushedJobs} Jobs, ${result.pushedResumes} Doctor Resumes, and ${result.pushedQueries} Client Queries to ${currentConfigDraft.firestoreDatabaseId}.`,
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Batch sync failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcastJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (jobTitle.trim().length < 4 || hospitalName.trim().length < 2 || jobDesc.trim().length < 20) {
      setFeedback({
        ok: false,
        text: 'Enter job title (min 4 chars), hospital name, and clinical description (min 20 chars).',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const path = 'jobs';
    try {
      const payload = {
        employerId: user.uid,
        hospitalName: sanitizeStr(hospitalName, 160),
        hospitalType: 'Super-Specialty Hospital',
        accreditation: 'NABH / Vardhman Verified',
        title: sanitizeStr(jobTitle, 160),
        specialty: sanitizeStr(specialty, 80),
        qualification: sanitizeStr(qualification, 100),
        city: sanitizeStr(city, 80),
        state: sanitizeStr(stateName, 80),
        minExperience: 2,
        maxExperience: 18,
        minSalaryLpa: Math.max(1, Number(minSal) || 24),
        maxSalaryLpa: Math.max(1, Number(maxSal) || 50),
        employmentType,
        description: sanitizeStr(jobDesc, 6000),
        status: 'active' as const,
        targetPortal: 'jobsnath' as const,
        ...JOBSNATH_PORTAL_TAGS,
      };
      const jobRef = await addDoc(collection(db, 'jobs'), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const [ecoRes] = await Promise.all([
        syncJobToEcosystem({
          uid: user.uid,
          jobId: jobRef.id,
          job: payload,
          config: currentConfigDraft.enabled ? currentConfigDraft : null,
        }),
        postToResumeGodamWebhook('hospital_requirement', {
          jobId: jobRef.id,
          ...payload,
        }).catch(() => false),
      ]);
      setJobTitle('');
      setHospitalName('');
      setJobDesc('');
      setFeedback({
        ok: true,
        text: ecoRes.synced
          ? `Job "${payload.title}" published LIVE on JobsNath.com AND synced immediately to Resume Godam, CRM & JobsNia.com!`
          : `Job "${payload.title}" published live on JobsNath.com! (${ecoRes.detail})`,
      });
      await onRefreshData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live 4-Portal Interconnection Banner */}
      <div className="bg-gradient-to-r from-[#071D3C] via-[#0B4F8C] to-[#0F766E] text-white rounded-xl p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              Same Firebase Project ({primaryFirebaseConfig.projectId}) · Same Admin (cvforvcs@gmail.com)
            </p>
            <h2 className="font-display text-2xl font-extrabold mt-1">
              JobsNath.com ↔ JobsNia.com ↔ Resume Godam ↔ CRM Live Interconnect
            </h2>
            <p className="text-xs text-sky-100 mt-1 max-w-3xl">
              Resumes & Client Queries submitted on JobsNath.com automatically flow to Resume Godam,
              CRM & Dashboard—and jobs posted in Resume Godam, CRM, or JobsNia.com automatically
              publish live on JobsNath.com in real time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                enabled
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-amber-300 text-slate-950'
              }`}
            >
              {enabled ? 'LIVE SYNC ACTIVE' : 'BRIDGE READY TO ACTIVATE'}
            </span>
          </div>
        </div>

        {/* JobsNath Database ID Reference Card */}
        <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-sky-100">
            <Database className="w-4 h-4 text-amber-300" />
            <span>JobsNath.com Firestore Database ID:</span>
            <code className="px-2 py-0.5 rounded bg-black/30 font-mono text-white">
              {primaryFirebaseConfig.firestoreDatabaseId}
            </code>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(primaryFirebaseConfig.firestoreDatabaseId);
              setCopiedDbId(true);
              setTimeout(() => setCopiedDbId(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            {copiedDbId ? 'Copied!' : 'Copy JobsNath DB ID'}
          </button>
        </div>
      </div>

      {/* Shared Firebase Target Configuration */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Shared Firebase Database Target (Resume Godam · CRM · JobsNia.com)
            </h3>
            <p className="text-xs text-slate-500">
              Enter the Shared Firestore Database ID (e.g. <code>(default)</code> or your{' '}
              <code>ai-studio-...</code> ID) and collection names used by Resume Godam, CRM &
              JobsNia.com.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setProjectId(primaryFirebaseConfig.projectId);
                setFirestoreDatabaseId(VCS_COMMAND_CENTER_DB_ID);
              }}
              className="px-3 py-1.5 text-xs font-semibold border border-[#0F766E] text-[#0F766E] rounded-lg hover:bg-emerald-50 cursor-pointer"
            >
              Use VCS Command Center DB
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectId(primaryFirebaseConfig.projectId);
                setFirestoreDatabaseId('(default)');
              }}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Use Same Project (default) DB
            </button>
            <button
              type="button"
              onClick={() => setShowJsonPaste((p) => !p)}
              className="px-3 py-1.5 text-xs font-semibold border border-[#0B4F8C] text-[#0B4F8C] rounded-lg hover:bg-sky-50 cursor-pointer"
            >
              {showJsonPaste ? 'Hide JSON Paste' : 'Paste Config JSON'}
            </button>
          </div>
        </div>

        {showJsonPaste && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Paste <code>firebase-applet-config.json</code> from Resume Godam / CRM / JobsNia.com:
            </label>
            <textarea
              rows={4}
              value={jsonPaste}
              onChange={(e) => setJsonPaste(e.target.value)}
              placeholder='{"projectId": "gen-lang-client-0995205990", "firestoreDatabaseId": "..."}'
              className="w-full p-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="button"
              onClick={handleApplyJsonConfig}
              className="px-4 py-1.5 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Apply JSON Config
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shared Firebase Project ID
            </label>
            <input
              type="text"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shared Firestore Database ID (Resume Godam / CRM / JobsNia)
            </label>
            <input
              type="text"
              value={firestoreDatabaseId}
              onChange={(e) => setFirestoreDatabaseId(e.target.value)}
              placeholder="(default) or ai-studio-xxxxxxxx-xxxx-..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2.5 p-2.5 w-full rounded-lg border border-slate-300 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span className="text-xs font-bold text-slate-900">Enable Live Interconnect</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Jobs Collection(s)
            </label>
            <input
              type="text"
              value={jobsCollections}
              onChange={(e) => setJobsCollections(e.target.value)}
              placeholder="jobs"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Resumes Collection(s)
            </label>
            <input
              type="text"
              value={resumesCollections}
              onChange={(e) => setResumesCollections(e.target.value)}
              placeholder="resumes,candidates"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Client Queries / CRM Leads Collection(s)
            </label>
            <input
              type="text"
              value={queriesCollections}
              onChange={(e) => setQueriesCollections(e.target.value)}
              placeholder="client_queries,inquiries"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Applications Collection(s)
            </label>
            <input
              type="text"
              value={applicationsCollections}
              onChange={(e) => setApplicationsCollections(e.target.value)}
              placeholder="applications"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Published VCS Command Center URL (Live Feed: <code>/api/external/jobs?portal=jobsnath</code>)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={vcsFeedBaseUrl}
                onChange={(e) => setVcsFeedBaseUrl(e.target.value)}
                placeholder="https://ais-pre-....asia-southeast1.run.app"
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={async () => {
                  const updated = setVcsCommandCenterBaseUrl(vcsFeedBaseUrl);
                  setVcsFeedBaseUrl(updated);
                  setBusy(true);
                  try {
                    await onRefreshData();
                    setFeedback({
                      ok: true,
                      text: `Refreshed live VCS Command Center feed (${getVcsCommandCenterJobsUrl()}) & Firestore (${VCS_COMMAND_CENTER_DB_ID}).`,
                    });
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
              >
                Save URL & Refresh Feed
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={syncJobsInbound}
              onChange={(e) => setSyncJobsInbound(e.target.checked)}
              className="accent-[#0B4F8C]"
            />
            <span>Inbound: CRM & Resume Godam Jobs → JobsNath</span>
          </label>
          <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={syncJobsOutbound}
              onChange={(e) => setSyncJobsOutbound(e.target.checked)}
              className="accent-[#0B4F8C]"
            />
            <span>Outbound: JobsNath Jobs → CRM & Resume Godam</span>
          </label>
          <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={syncResumesOutbound}
              onChange={(e) => setSyncResumesOutbound(e.target.checked)}
              className="accent-[#0B4F8C]"
            />
            <span>Outbound: Doctor Resumes → Resume Godam & CRM</span>
          </label>
          <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={syncQueriesOutbound}
              onChange={(e) => setSyncQueriesOutbound(e.target.checked)}
              className="accent-[#0B4F8C]"
            />
            <span>Outbound: Client Queries → CRM & Resume Godam</span>
          </label>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
              feedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-xs font-bold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Save & Activate Live Sync
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleTestConnection}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5 text-[#0F766E]" />
            Test Shared Firebase Connection
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePushAllNow}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Push All Existing JobsNath Resumes, Queries & Jobs Now
          </button>
        </div>
      </form>

      {/* Sub-Tabs for Live Ecosystem Feeds + Simultaneous Broadcast */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setFeedTab('resumes')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            feedTab === 'resumes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <FileText className="w-3.5 h-3.5 text-[#0B4F8C]" />
          Live Ecosystem Resumes ({ecosystemResumes.length + allCandidates.length})
        </button>
        <button
          type="button"
          onClick={() => setFeedTab('queries')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            feedTab === 'queries' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 text-[#0F766E]" />
          Live Client Queries ({ecosystemQueries.length + allRequirements.length + allInquiries.length})
        </button>
        <button
          type="button"
          onClick={() => setFeedTab('jobs')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            feedTab === 'jobs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5 text-amber-600" />
          Live Jobs From CRM / Resume Godam ({ecosystemJobs.length})
        </button>
        <button
          type="button"
          onClick={() => setFeedTab('broadcast')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            feedTab === 'broadcast' ? 'bg-white text-[#0B4F8C] shadow-sm' : 'text-slate-600'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          Post Job to All 4 Portals
        </button>
        <button
          type="button"
          onClick={() => setFeedTab('logs')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            feedTab === 'logs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          Sync Logs ({syncLogs.length})
        </button>
      </div>

      {/* Feed 1: Live Resumes */}
      {feedTab === 'resumes' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-bold text-slate-900">
              Unified Doctor Resumes (JobsNath.com + Resume Godam + JobsNia.com)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-3 px-4">Source Portal</th>
                  <th className="py-3 px-4">Doctor Name & Contact</th>
                  <th className="py-3 px-4">Specialty & Degree</th>
                  <th className="py-3 px-4">City · Exp</th>
                  <th className="py-3 px-4">Resume File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {allCandidates.map((cand) => (
                  <tr key={`jn_${cand.uid}`} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-sky-100 text-[#0B4F8C] font-bold">
                        JobsNath.com
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{cand.fullName}</p>
                      <p className="font-mono text-slate-500">
                        {cand.phone} · {cand.email}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium">{cand.specialty}</p>
                      <p className="text-slate-500">{cand.qualification}</p>
                    </td>
                    <td className="py-3 px-4">
                      {cand.currentCity} · {cand.experienceYears} yrs
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{cand.resumeFileName}</td>
                  </tr>
                ))}
                {ecosystemResumes.map((res) => (
                  <tr key={`eco_${res.id}`} className="hover:bg-slate-50 bg-emerald-50/30">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-[#0F766E] font-bold">
                        {res.sourcePortal}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{res.fullName}</p>
                      <p className="font-mono text-slate-500">
                        {res.phone} · {res.email}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium">{res.specialty}</p>
                      <p className="text-slate-500">{res.qualification}</p>
                    </td>
                    <td className="py-3 px-4">
                      {res.currentCity} · {res.experienceYears} yrs
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{res.resumeFileName}</td>
                  </tr>
                ))}
                {allCandidates.length === 0 && ecosystemResumes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No resumes recorded or synced yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Feed 2: Live Client Queries */}
      {feedTab === 'queries' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-bold text-slate-900">
              Unified Client Queries (JobsNath.com + CRM + Resume Godam + JobsNia.com)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Organization / Client</th>
                  <th className="py-3 px-4">Phone & Email</th>
                  <th className="py-3 px-4">Requirement / Subject</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {allRequirements.map((req) => (
                  <tr key={`req_${req.id}`} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-sky-100 text-[#0B4F8C] font-bold">
                        JobsNath Mandate
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{req.organizationName}</p>
                      <p className="text-slate-500">
                        {req.contactName} · {req.city}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <p>{req.phone}</p>
                      <p className="text-slate-500">{req.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      {req.specialtyNeeded} ({req.positionsCount} pos.)
                    </td>
                    <td className="py-3 px-4 capitalize font-semibold">{req.status}</td>
                  </tr>
                ))}
                {allInquiries.map((inq) => (
                  <tr key={`inq_${inq.id}`} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">
                        JobsNath Contact
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{inq.name}</td>
                    <td className="py-3 px-4 font-mono">
                      <p>{inq.phone}</p>
                      <p className="text-slate-500">{inq.email}</p>
                    </td>
                    <td className="py-3 px-4">{inq.subject}</td>
                    <td className="py-3 px-4 font-semibold">Received</td>
                  </tr>
                ))}
                {ecosystemQueries.map((q) => (
                  <tr key={`eco_q_${q.id}`} className="hover:bg-slate-50 bg-emerald-50/30">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-[#0F766E] font-bold">
                        {q.sourcePortal}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{q.organizationName}</p>
                      <p className="text-slate-500">
                        {q.contactName} · {q.city}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <p>{q.phone}</p>
                      <p className="text-slate-500">{q.email}</p>
                    </td>
                    <td className="py-3 px-4">{q.subjectOrSpecialty}</td>
                    <td className="py-3 px-4 capitalize font-semibold">{q.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Feed 3: Live Inbound Jobs from CRM / Resume Godam / JobsNia.com */}
      {feedTab === 'jobs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-bold text-slate-900">
              Live Jobs Published on JobsNath.com From Resume Godam, CRM & JobsNia.com
            </h3>
          </div>
          {ecosystemJobs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No external active jobs synced yet. Once Shared Firebase Database ID is active, jobs
              posted in Resume Godam, CRM, or JobsNia.com appear here and on JobsNath.com Job Board
              automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="py-3 px-4">Posted From</th>
                    <th className="py-3 px-4">Job Title & Hospital</th>
                    <th className="py-3 px-4">Specialty</th>
                    <th className="py-3 px-4">City · State</th>
                    <th className="py-3 px-4">Salary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ecosystemJobs.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                          {job.sourcePortal || 'CRM / Resume Godam'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{job.title}</p>
                        <p className="text-slate-500">{job.hospitalName}</p>
                      </td>
                      <td className="py-3 px-4">{job.specialty}</td>
                      <td className="py-3 px-4">
                        {job.city}, {job.state}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        ₹{job.minSalaryLpa}L–₹{job.maxSalaryLpa}L
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Feed 4: Post Job Simultaneously to All 4 Portals */}
      {feedTab === 'broadcast' && (
        <form
          onSubmit={handleBroadcastJob}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-3xl"
        >
          <h3 className="font-display text-lg font-bold text-slate-900">
            Post Job Simultaneously to JobsNath.com + Resume Godam + CRM + JobsNia.com
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Job Title (e.g. Senior Consultant Cardiologist) *"
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
              placeholder="Hospital / Medical College Name *"
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {MEDICAL_SPECIALTIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {MEDICAL_QUALIFICATIONS.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {INDIAN_MEDICAL_HUBS.filter((c) => !c.startsWith('Pan India')).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              placeholder="State *"
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
              className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {[
                'Full-Time Consultant',
                'Medical Faculty',
                'Senior Resident',
                'Fellowship / Registrar',
                'Visiting / Locum',
              ].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={minSal}
                onChange={(e) => setMinSal(Number(e.target.value))}
                placeholder="Min LPA"
                className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
              <input
                type="number"
                value={maxSal}
                onChange={(e) => setMaxSal(Number(e.target.value))}
                placeholder="Max LPA"
                className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <textarea
              rows={3}
              required
              value={jobDesc}
              onChange={(e) => setJobDesc(e.target.value)}
              placeholder="Clinical responsibilities, OT/ICU setup, and compensation details (min 20 characters)..."
              className="sm:col-span-2 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#0B4F8C] to-[#0F766E] text-white text-xs font-bold rounded-lg cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Publish & Sync to All Portals Immediately
          </button>
        </form>
      )}

      {/* Feed 5: Sync Activity Logs */}
      {feedTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-bold text-slate-900">
              Real-Time Sync Activity Log ({syncLogs.length})
            </h3>
          </div>
          {syncLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Sync events appear here automatically whenever a resume, job, or client query is
              submitted.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Record</th>
                    <th className="py-3 px-4">Targets</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {syncLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 uppercase font-bold text-[#0B4F8C]">
                        {log.entityType.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{log.recordTitle}</td>
                      <td className="py-3 px-4 text-slate-600">{log.targetPortals.join(', ')}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded font-bold uppercase ${
                            log.status === 'synced'
                              ? 'bg-emerald-100 text-emerald-800'
                              : log.status === 'error'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-md">{log.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
