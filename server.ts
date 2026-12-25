import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import {
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
  getPublicOrigin,
  injectGoogleForJobsSeoIntoHtml,
  invalidateSeoJobsCache,
} from './serverSeo.ts';
import { INDEXNOW_KEY, INDEXNOW_KEY_FILENAME, INDEXNOW_KEY_LOCATION, INDEXNOW_ORIGIN } from './src/lib/indexNow.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PRIMARY_TEST_RECIPIENT = 'cvforvcs@gmail.com';
const ALL_LEAD_RECIPIENTS = ['cvforvcs@gmail.com', 'info@vardhmanconsultancy.com'] as const;

interface LeadEmailPayload {
  leadType: 'candidate_application' | 'candidate_registration' | 'employer_registration' | 'employer_job' | 'employer_query' | 'contact_inquiry' | 'test';
  leadId?: string;
  titleOrRole?: string;
  name: string;
  phone: string;
  email?: string;
  city?: string;
  organizationOrEmployer?: string;
  specialty?: string;
  qualification?: string;
  experience?: string;
  salaryOrBudget?: string;
  nmcRegNo?: string;
  resumeFileName?: string;
  resumeSummary?: string;
  message?: string;
  sourceUrl?: string;
}

const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 25;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  return false;
}

function cleanLine(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanBlock(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function getEmailChannelConfig() {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const resendFrom =
    (process.env.RESEND_FROM || '').trim() ||
    'JobsNath.com Lead Desk <onboarding@resend.dev>';

  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim() || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  const smtpSecure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE.toLowerCase() === 'true'
      : smtpPort === 465;
  const smtpFrom =
    (process.env.SMTP_FROM || '').trim() ||
    (smtpUser ? `JobsNath.com Lead Desk <${smtpUser}>` : 'JobsNath.com Lead Desk <noreply@jobsnath.com>');

  if (resendKey) {
    return {
      configured: true,
      activeChannel: 'resend' as const,
      resendKey,
      resendFrom,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
      smtpFrom,
    };
  }
  if (smtpUser && smtpPass) {
    return {
      configured: true,
      activeChannel: 'smtp' as const,
      resendKey,
      resendFrom,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass,
      smtpFrom,
    };
  }
  return {
    configured: false,
    activeChannel: 'none' as const,
    resendKey,
    resendFrom,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFrom,
  };
}

const LEAD_TYPE_LABELS: Record<LeadEmailPayload['leadType'], string> = {
  candidate_application: 'New Candidate Job Application',
  candidate_registration: 'New Candidate / Doctor Profile Registration',
  employer_registration: 'New Employer / Hospital Registration',
  employer_job: 'New Hospital Vacancy Posted',
  employer_query: 'New Employer Staffing Requirement / Mandate',
  contact_inquiry: 'New Portal Contact / Query Lead',
  test: 'JobsNath Lead Email Alert System Test',
};

function isResendOnboardingSandbox(cfg: ReturnType<typeof getEmailChannelConfig>): boolean {
  return cfg.activeChannel === 'resend' && cfg.resendFrom.toLowerCase().includes('onboarding@resend.dev');
}

function getTargetRecipients(
  leadType: LeadEmailPayload['leadType'],
  cfg: ReturnType<typeof getEmailChannelConfig>
): string[] {
  if (leadType === 'test' || isResendOnboardingSandbox(cfg)) {
    return [PRIMARY_TEST_RECIPIENT];
  }
  return [...ALL_LEAD_RECIPIENTS];
}

function buildLeadEmailContent(lead: LeadEmailPayload, targetRecipients: string[]) {
  const label = LEAD_TYPE_LABELS[lead.leadType] || 'New JobsNath.com Portal Lead';
  const subjectRole = cleanLine(lead.titleOrRole || lead.specialty || lead.organizationOrEmployer || lead.name, 110);
  const subject = `[JobsNath Lead] ${label}: ${subjectRole} (${cleanLine(lead.city || 'India', 40)})`;

  const fields: { label: string; value: string }[] = [
    { label: 'Lead Category', value: label },
    { label: 'Reference ID', value: cleanLine(lead.leadId || 'Auto-Generated', 80) },
    { label: 'Name / Contact Person', value: cleanLine(lead.name, 150) },
    { label: 'Mobile / WhatsApp', value: cleanLine(lead.phone, 30) },
    { label: 'Email ID', value: cleanLine(lead.email || 'Not provided', 160) },
    { label: 'Role / Subject', value: cleanLine(lead.titleOrRole || '—', 200) },
    { label: 'Hospital / Current Employer', value: cleanLine(lead.organizationOrEmployer || '—', 200) },
    { label: 'Specialty / Department', value: cleanLine(lead.specialty || '—', 140) },
    { label: 'Qualification / Type', value: cleanLine(lead.qualification || '—', 200) },
    { label: 'Location / City', value: cleanLine(lead.city || '—', 120) },
    { label: 'Experience', value: cleanLine(lead.experience || '—', 60) },
    { label: 'Package / CTC Budget', value: cleanLine(lead.salaryOrBudget || '—', 100) },
    { label: 'NMC / Medical Reg No.', value: cleanLine(lead.nmcRegNo || '—', 60) },
    { label: 'Resume File Attached', value: cleanLine(lead.resumeFileName || '—', 200) },
    { label: 'Timestamp (IST)', value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
  ];

  const textLines = [
    `JOBSNATH.COM — IMMEDIATE LEAD NOTIFICATION`,
    `============================================================`,
    ...fields.map((f) => `${f.label}: ${f.value}`),
    '',
    lead.message ? `Message / Cover Note:\n${cleanBlock(lead.message, 3000)}\n` : '',
    lead.resumeSummary ? `Resume / Profile Summary:\n${cleanBlock(lead.resumeSummary, 6000)}\n` : '',
    lead.sourceUrl ? `Submitted From: ${cleanLine(lead.sourceUrl, 300)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const rowsHtml = fields
    .map(
      (f) =>
        `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#334155;width:210px;vertical-align:top;">${escapeHtml(f.label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;vertical-align:top;">${escapeHtml(f.value)}</td>
        </tr>`
    )
    .join('');

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
    <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-top:4px solid #0B4F8C;border-radius:10px;overflow:hidden;">
      <div style="padding:18px 24px;background:linear-gradient(90deg,#071D3C,#0B4F8C,#0F766E);color:#ffffff;">
        <p style="margin:0;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#fde68a;font-weight:700;">JobsNath.com · Vardhman Consultancy Services</p>
        <h2 style="margin:6px 0 0;font-size:20px;line-height:1.3;">${escapeHtml(label)}</h2>
      </div>
      <div style="padding:20px 24px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">${rowsHtml}</table>
        ${
          lead.message
            ? `<div style="margin-top:16px;padding:12px 14px;background:#f1f5f9;border-radius:8px;font-size:13px;">
                <strong style="display:block;margin-bottom:4px;color:#0B4F8C;">Query / Message:</strong>
                <div style="white-space:pre-line;color:#1e293b;">${escapeHtml(cleanBlock(lead.message, 3000))}</div>
              </div>`
            : ''
        }
        ${
          lead.resumeSummary
            ? `<div style="margin-top:14px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;">
                <strong style="display:block;margin-bottom:4px;color:#0F766E;">Resume / Profile Highlights:</strong>
                <div style="white-space:pre-line;color:#334155;">${escapeHtml(cleanBlock(lead.resumeSummary, 6000))}</div>
              </div>`
            : ''
        }
      </div>
      <div style="padding:12px 24px;background:#f1f5f9;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;">
        Automatic real-time lead alert sent to ${escapeHtml(targetRecipients.join(' and '))}
      </div>
    </div>
  </div>`;

  return { subject, text: textLines, html };
}

async function dispatchLeadEmail(lead: LeadEmailPayload): Promise<{
  delivered: boolean;
  channel: 'resend' | 'smtp' | 'logged_unconfigured';
  recipients: string[];
  detail: string;
}> {
  const cfg = getEmailChannelConfig();
  const targetRecipients = getTargetRecipients(lead.leadType, cfg);
  const { subject, text, html } = buildLeadEmailContent(lead, targetRecipients);
  const replyToEmail = cleanLine(lead.email || '', 160);
  const validReplyTo = isValidEmailAddress(replyToEmail) ? replyToEmail : undefined;

  if (cfg.activeChannel === 'resend') {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.resendFrom,
        to: targetRecipients,
        ...(validReplyTo ? { reply_to: validReplyTo } : {}),
        subject,
        text,
        html,
      }),
    });
    if (!resendRes.ok) {
      const errBody = await resendRes.text().catch(() => resendRes.statusText);
      throw new Error(`Resend delivery error: ${errBody.slice(0, 250)}`);
    }
    return {
      delivered: true,
      channel: 'resend',
      recipients: targetRecipients,
      detail: `Email delivered via Resend (${cfg.resendFrom}) to ${targetRecipients.join(' & ')}`,
    };
  }

  if (cfg.activeChannel === 'smtp') {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure,
      auth: {
        user: cfg.smtpUser,
        pass: cfg.smtpPass,
      },
    });

    await transporter.sendMail({
      from: cfg.smtpFrom,
      to: targetRecipients.join(', '),
      replyTo: validReplyTo,
      subject,
      text,
      html,
    });

    return {
      delivered: true,
      channel: 'smtp',
      recipients: targetRecipients,
      detail: `Email delivered via SMTP (${cfg.smtpHost}) to ${targetRecipients.join(' & ')}`,
    };
  }

  console.info(
    `[JobsNath Lead Email Pending Resend Key] To: ${targetRecipients.join(', ')} | Subject: ${subject}`
  );
  return {
    delivered: false,
    channel: 'logged_unconfigured',
    recipients: targetRecipients,
    detail:
      'Lead captured on server. Add RESEND_API_KEY (or SMTP_USER & SMTP_PASS) in AI Studio Secrets to dispatch emails directly.',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/robots.txt', (req: Request, res: Response) => {
    res
      .status(200)
      .set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=1800',
      })
      .send(buildRobotsTxt(getPublicOrigin(req)));
  });

  app.get(`/${INDEXNOW_KEY_FILENAME}`, (_req: Request, res: Response) => {
    res
      .status(200)
      .set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
      })
      .send(INDEXNOW_KEY);
  });

  app.get('/llms.txt', async (req: Request, res: Response) => {
    try {
      const txt = await buildLlmsTxt(getPublicOrigin(req));
      res
        .status(200)
        .set({
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=1800',
        })
        .send(txt);
    } catch {
      res.status(500).type('text/plain').send('Could not generate llms.txt.');
    }
  });

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    try {
      const xml = await buildSitemapXml(getPublicOrigin(req));
      res
        .status(200)
        .set({
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=1800',
        })
        .send(xml);
    } catch {
      res.status(500).type('text/plain').send('Could not generate sitemap.');
    }
  });

  app.post('/api/indexnow/submit', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ ok: false, error: 'Too many requests.' });
      return;
    }

    const body = req.body as { urls?: unknown } | null;
    const rawUrls = Array.isArray(body?.urls) ? body.urls : [];
    const safeUrls = Array.from(
      new Set(
        rawUrls
          .map((u) => String(u ?? '').trim())
          .filter((u) => u.startsWith(`${INDEXNOW_ORIGIN}/`) && u.length <= 500)
      )
    ).slice(0, 100);

    if (safeUrls.length === 0) {
      res.status(400).json({ ok: false, error: 'Provide at least one valid https://jobsnath.com/ URL.' });
      return;
    }

    invalidateSeoJobsCache();

    try {
      const indexNowRes = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: 'jobsnath.com',
          key: INDEXNOW_KEY,
          keyLocation: INDEXNOW_KEY_LOCATION,
          urlList: safeUrls,
        }),
        signal: AbortSignal.timeout(10000),
      });
      res.status(200).json({
        ok: indexNowRes.ok || indexNowRes.status === 202,
        status: indexNowRes.status,
        submitted: safeUrls.length,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'IndexNow submission error';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.get('/api/notify-lead/status', (_req: Request, res: Response) => {
    const cfg = getEmailChannelConfig();
    const sandboxOnly = isResendOnboardingSandbox(cfg);
    res.json({
      configured: cfg.configured,
      activeChannel: cfg.activeChannel,
      fromAddress: cfg.activeChannel === 'resend' ? cfg.resendFrom : cfg.smtpFrom,
      sandboxOnly,
      recipients: sandboxOnly ? [PRIMARY_TEST_RECIPIENT] : [...ALL_LEAD_RECIPIENTS],
    });
  });

  app.post('/api/notify-lead', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        delivered: false,
        error: 'Too many requests. Please wait a moment before submitting again.',
      });
      return;
    }

    const body = req.body as Partial<LeadEmailPayload> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, delivered: false, error: 'Invalid lead payload.' });
      return;
    }

    const allowedTypes = new Set<LeadEmailPayload['leadType']>([
      'candidate_application',
      'candidate_registration',
      'employer_registration',
      'employer_job',
      'employer_query',
      'contact_inquiry',
      'test',
    ]);
    const leadType = allowedTypes.has(body.leadType as LeadEmailPayload['leadType'])
      ? (body.leadType as LeadEmailPayload['leadType'])
      : 'employer_query';

    const name = cleanLine(body.name, 150);
    const phone = cleanLine(body.phone, 30);
    const email = cleanLine(body.email, 160);

    if (name.length < 2 || (!phone && !isValidEmailAddress(email))) {
      res.status(400).json({
        ok: false,
        delivered: false,
        error: 'Lead name and at least a phone number or valid email are required.',
      });
      return;
    }

    const sanitizedLead: LeadEmailPayload = {
      leadType,
      leadId: cleanLine(body.leadId, 80),
      titleOrRole: cleanLine(body.titleOrRole, 200),
      name,
      phone,
      email,
      city: cleanLine(body.city, 120),
      organizationOrEmployer: cleanLine(body.organizationOrEmployer, 200),
      specialty: cleanLine(body.specialty, 140),
      qualification: cleanLine(body.qualification, 200),
      experience: cleanLine(body.experience, 60),
      salaryOrBudget: cleanLine(body.salaryOrBudget, 100),
      nmcRegNo: cleanLine(body.nmcRegNo, 60),
      resumeFileName: cleanLine(body.resumeFileName, 200),
      resumeSummary: cleanBlock(body.resumeSummary, 6000),
      message: cleanBlock(body.message, 3000),
      sourceUrl: cleanLine(body.sourceUrl, 300),
    };

    try {
      const result = await dispatchLeadEmail(sanitizedLead);
      res.json({
        ok: true,
        delivered: result.delivered,
        channel: result.channel,
        recipients: result.recipients,
        message: result.detail,
      });
    } catch (err) {
      const cfg = getEmailChannelConfig();
      const targetRecipients = getTargetRecipients(sanitizedLead.leadType, cfg);
      const msg = err instanceof Error ? err.message : 'Email dispatch failed.';
      console.error('[JobsNath Lead Email Error]', msg);
      res.status(502).json({
        ok: false,
        delivered: false,
        recipients: targetRecipients,
        error: msg,
      });
    }
  });

  const isHtmlPageRequest = (req: Request): boolean => {
    if (req.method !== 'GET') return false;
    const reqPath = (req.path || '/').toLowerCase();
    if (
      reqPath.startsWith('/api/') ||
      reqPath.startsWith('/src/') ||
      reqPath.startsWith('/assets/') ||
      reqPath.startsWith('/@') ||
      reqPath.startsWith('/node_modules/')
    ) {
      return false;
    }
    if (/\.[a-z0-9]{1,8}$/i.test(reqPath)) return false;
    const accept = String(req.headers.accept || '');
    return !accept || accept.includes('text/html') || accept.includes('*/*');
  };

  const applyAdminPrivacyHeaders = (req: Request, res: Response) => {
    const reqPath = (req.path || '/').toLowerCase().replace(/\/+$/, '');
    const portalParam = String(req.query?.portal || '').toLowerCase();
    if (
      reqPath === '/admin-dashboard' ||
      reqPath === '/admin' ||
      reqPath === '/vcs-admin' ||
      reqPath === '/admin-login' ||
      portalParam === 'admin-dashboard' ||
      portalParam === 'admin' ||
      portalParam === 'vcs-admin'
    ) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('X-Frame-Options', 'DENY');
    }
  };

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(async (req: Request, res: Response, next) => {
      if (!isHtmlPageRequest(req)) {
        next();
        return;
      }
      try {
        applyAdminPrivacyHeaders(req, res);
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const seoHtml = await injectGoogleForJobsSeoIntoHtml(rawHtml, req);
        const transformed = await vite.transformIndexHtml(req.originalUrl, seoHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtml)) {
        res.status(404).send('Build output not found.');
        return;
      }
      try {
        applyAdminPrivacyHeaders(req, res);
        const rawHtml = fs.readFileSync(indexHtml, 'utf-8');
        const seoHtml = await injectGoogleForJobsSeoIntoHtml(rawHtml, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(seoHtml);
      } catch {
        res.sendFile(indexHtml);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.info(`JobsNath server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
