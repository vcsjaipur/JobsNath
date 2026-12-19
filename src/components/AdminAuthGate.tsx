import React, { useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, primaryFirebaseConfig } from '../firebase';
import { validateEmail } from '../lib/validation';
import type { PageRoute } from '../types';

interface AdminAuthGateProps {
  user: User | null;
  justSignedOut?: boolean;
  externalAuthError?: string | null;
  onClearExternalAuthError?: () => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (page: PageRoute) => void;
}

function getResetActionUrl(): string {
  if (typeof window === 'undefined') return 'https://www.jobsnath.com/#Admin-Dashboard';
  const host = window.location.hostname.toLowerCase();
  if (host === 'jobsnath.com' || host === 'www.jobsnath.com') {
    return `https://${host}/#Admin-Dashboard`;
  }
  return 'https://www.jobsnath.com/#Admin-Dashboard';
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  user,
  justSignedOut = false,
  externalAuthError = null,
  onClearExternalAuthError,
  onGoogleSignIn,
  onSignOut,
  onNavigate,
}) => {
  const [view, setView] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(
    justSignedOut ? 'Signed out securely. All admin session data has been cleared.' : null
  );

  const isSignedInAsAdminEmail = Boolean(
    user && user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const needsEmailVerification = Boolean(user && isSignedInAsAdminEmail && !user.emailVerified);
  const isNonAdminSignedIn = Boolean(user && !isSignedInAsAdminEmail);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return `Email/Password sign-in is disabled in Firebase Console for Project "${primaryFirebaseConfig.projectId}" (Authentication → Sign-in method → Email/Password). Enable it in that exact project, or use Google Admin Sign-In once jobsnath.com is added to Authorized domains.`;
    }
    if (code === 'auth/unauthorized-domain') {
      return `Domain "${typeof window !== 'undefined' ? window.location.hostname : 'jobsnath.com'}" is not authorized in Firebase Project "${primaryFirebaseConfig.projectId}". Open Firebase Console for "${primaryFirebaseConfig.projectId}" → Authentication → Settings → Authorized domains and add both "jobsnath.com" and "www.jobsnath.com".`;
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Invalid admin credentials. Please verify your email/password or use Reset Password.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts detected. Please wait a few minutes or reset your password.';
    }
    const rawMsg = err instanceof Error ? err.message : '';
    if (code === 'auth/internal-error' && rawMsg.includes('DB_TIMEOUT')) {
      return 'Your browser storage timed out while saving the login session. Please hard-refresh the page (Ctrl+Shift+R) and sign in again.';
    }
    return rawMsg || 'Unable to authenticate. Please try again.';
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    onClearExternalAuthError?.();

    const trimmedEmail = email.trim();
    if (!validateEmail(trimmedEmail) || !password) {
      setErrorMsg('Please enter your authorized admin email address and password.');
      return;
    }

    setBusy(true);
    try {
      try {
        await setPersistence(
          auth,
          rememberDevice ? browserLocalPersistence : browserSessionPersistence
        );
      } catch {
        await setPersistence(auth, inMemoryPersistence).catch(() => undefined);
      }
      const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const loggedEmail = (cred.user.email || '').trim().toLowerCase();
      if (loggedEmail !== ADMIN_EMAIL.toLowerCase()) {
        await signOut(auth);
        setErrorMsg(
          'Access denied: This account does not have JobsNath.com Master Admin privileges.'
        );
        return;
      }
      setPassword('');
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    onClearExternalAuthError?.();

    const target = resetEmail.trim();
    if (!validateEmail(target)) {
      setErrorMsg('Please enter a valid admin email address.');
      return;
    }

    setBusy(true);
    try {
      if (target.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        await sendPasswordResetEmail(auth, target, {
          url: getResetActionUrl(),
          handleCodeInApp: false,
        });
      }
      setInfoMsg(
        'If this email is registered as the authorized JobsNath.com Master Administrator, a password reset link has been sent. Please check your inbox and spam folder.'
      );
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendVerification = async () => {
    if (!auth.currentUser) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      await sendEmailVerification(auth.currentUser, {
        url: getResetActionUrl(),
        handleCodeInApp: false,
      });
      setInfoMsg(
        'Verification email sent. Open the link in your inbox, then click "I Have Verified".'
      );
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReloadVerification = async () => {
    if (!auth.currentUser) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await reload(auth.currentUser);
      await auth.currentUser.getIdToken(true);
      if (auth.currentUser.emailVerified) {
        window.location.reload();
      } else {
        setErrorMsg('Email is still not marked verified. Please click the verification link sent to your inbox.');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[78vh] bg-slate-50 flex items-center justify-center px-4 sm:px-6 py-12">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm max-w-md w-full p-7 sm:p-8 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B4F8C]/10 border border-[#0B4F8C]/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#0B4F8C]" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B4F8C]">
                JobsNath.com Private Console
              </p>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {view === 'reset' ? 'Reset Admin Password' : 'Master Admin Login'}
              </h1>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-[10px] font-semibold text-slate-600 shrink-0">
            <Lock className="w-3 h-3 text-[#0F766E]" />
            Private · Noindex
          </span>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          {view === 'reset'
            ? 'Enter your authorized Master Admin email address to receive a secure password reset link from Firebase Authentication.'
            : '100% private administrative portal for Vardhman Consultancy Services. Strictly restricted to the authorized Master Administrator.'}
        </p>

        {infoMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {(errorMsg || externalAuthError) && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMsg || externalAuthError}</span>
            </div>
            {(errorMsg || externalAuthError || '').toLowerCase().includes('firebase console') && (
              <div className="pt-1.5 pl-6 space-y-1.5 text-[11px]">
                <p className="font-semibold text-red-950">
                  Required Firebase Project ID:{' '}
                  <code className="px-1.5 py-0.5 rounded bg-red-100 text-red-900 font-mono">
                    {primaryFirebaseConfig.projectId}
                  </code>
                </p>
                <div className="flex flex-wrap gap-3">
                  <a
                    href={`https://console.firebase.google.com/project/${primaryFirebaseConfig.projectId}/authentication/providers`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#0B4F8C] underline"
                  >
                    Open Sign-in Providers →
                  </a>
                  <a
                    href={`https://console.firebase.google.com/project/${primaryFirebaseConfig.projectId}/authentication/settings`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#0F766E] underline"
                  >
                    Open Authorized Domains →
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {isNonAdminSignedIn && (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
            <p className="font-semibold">
              Signed in as a standard portal account ({user?.email || 'unprivileged session'}).
            </p>
            <p>
              Candidate and Employer accounts cannot access Admin controls. Sign out to log in with
              your authorized Master Admin credentials.
            </p>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-900 text-white text-xs font-semibold rounded-md hover:bg-amber-950 cursor-pointer"
            >
              Sign Out Current Session
            </button>
          </div>
        )}

        {needsEmailVerification ? (
          <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-3 text-xs text-slate-800">
            <p className="font-semibold text-[#0B4F8C]">
              Email Verification Required Before Unlocking Admin Data
            </p>
            <p>
              For strict database security, your administrator email must be verified before
              private records can be accessed.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendVerification()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B4F8C] text-white text-xs font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                Send Verification Email
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReloadVerification()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                I Have Verified
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : view === 'login' ? (
          <>
            <form onSubmit={handlePasswordLogin} className="space-y-3.5" autoComplete="on">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Administrator Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter authorized admin email"
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setView('reset');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      onClearExternalAuthError?.();
                      setResetEmail(email);
                    }}
                    className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
                  >
                    Forgot / Reset Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter admin password"
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="rounded border-slate-300 text-[#0B4F8C]"
                />
                <span>Keep me signed in on this trusted device (uncheck on shared PCs)</span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {busy ? 'Authenticating...' : 'Sign In to Admin Console'}
              </button>
            </form>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Or Verified Google Admin
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setErrorMsg(null);
                setInfoMsg(null);
                onClearExternalAuthError?.();
                setBusy(true);
                try {
                  if (isNonAdminSignedIn) {
                    await onSignOut();
                  }
                  await onGoogleSignIn();
                } catch (err) {
                  setErrorMsg(mapAuthError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 border border-slate-300 bg-white text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#0B4F8C]" />
              {isNonAdminSignedIn
                ? 'Sign Out & Sign In with Google Admin'
                : 'Continue with Google Admin Account'}
            </button>
          </>
        ) : (
          <form onSubmit={handleSendResetEmail} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Authorized Admin Email
              </label>
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="Enter your authorized admin email"
                autoComplete="email"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {busy ? 'Sending Reset Link...' : 'Send Password Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => {
                setView('login');
                setErrorMsg(null);
                setInfoMsg(null);
                onClearExternalAuthError?.();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:text-[#0B4F8C] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Admin Login
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
          >
            ← Return to JobsNath.com
          </button>
          <span className="text-[11px] text-slate-400">Encrypted Firebase Auth</span>
        </div>
      </div>
    </div>
  );
};
