import React, { useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  updatePassword,
  type ConfirmationResult,
} from 'firebase/auth';
import { CheckCircle2, KeyRound, Lock, Phone, ShieldCheck, X } from 'lucide-react';
import { auth, isOwnerEmail } from '../firebase';
import { validateEmail, validatePhone } from '../lib/validation';
import type { PageRoute } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  initialRole?: 'jobseeker' | 'employer';
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  onNavigate: (page: PageRoute) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialRole = 'jobseeker',
  onClose,
  onGoogleSignIn,
  onNavigate,
}) => {
  const [role, setRole] = useState<'jobseeker' | 'employer'>(initialRole);
  const [view, setView] = useState<'login' | 'forgot' | 'otp-verify'>('login');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // OTP Reset state
  const [resetPhone, setResetPhone] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRole(initialRole);
      setView('login');
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [isOpen, initialRole]);

  if (!isOpen) return null;

  const formatIndianPhone = (raw: string): string => {
    const digits = raw.replace(/\D/g, '');
    if (raw.trim().startsWith('+')) return raw.trim();
    if (digits.length === 10) return `+91${digits}`;
    return `+${digits}`;
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!phoneOrEmail.trim() || !password) {
      setErrorMsg('Please enter your Phone Number (or Email) and Password.');
      return;
    }

    setBusy(true);
    try {
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
      } catch {
        await setPersistence(auth, inMemoryPersistence).catch(() => undefined);
      }

      if (validateEmail(phoneOrEmail)) {
        const cred = await signInWithEmailAndPassword(auth, phoneOrEmail.trim(), password);
        onClose();
        onNavigate(
          isOwnerEmail(cred.user.email)
            ? 'vcs-admin'
            : role === 'employer'
              ? 'employer-register'
              : 'jobseeker-register'
        );
      } else if (validatePhone(phoneOrEmail)) {
        // Map phone number login cleanly to Email/Phone auth guidance or synthetic domain if configured
        const digits = phoneOrEmail.replace(/\D/g, '').slice(-10);
        const cred = await signInWithEmailAndPassword(auth, `${digits}@jobsnath.portal`, password);
        onClose();
        onNavigate(
          isOwnerEmail(cred.user.email)
            ? 'vcs-admin'
            : role === 'employer'
              ? 'employer-register'
              : 'jobseeker-register'
        );
      } else {
        setErrorMsg('Enter a valid 10-digit mobile number or registered email.');
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/invalid-credential') {
        setErrorMsg(
          'Password sign-in requires Email/Password & Phone Auth enabled in Firebase Console (Authentication → Sign-in method), or sign in instantly with Google below.'
        );
      } else if (code === 'auth/user-not-found') {
        setErrorMsg('Account not found for these credentials. Please register or continue with Google.');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!validatePhone(resetPhone)) {
      setErrorMsg('Please enter a valid 10-digit mobile number to receive OTP.');
      return;
    }

    setBusy(true);
    try {
      const verifier = new RecaptchaVerifier(auth, 'jobsnath-recaptcha-container', {
        size: 'invisible',
      });
      const e164 = formatIndianPhone(resetPhone);
      const confirmation = await signInWithPhoneNumber(auth, e164, verifier);
      setConfirmationResult(confirmation);
      setView('otp-verify');
      setInfoMsg(`6-digit OTP sent via SMS to ${e164}.`);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/billing-not-enabled') {
        setErrorMsg(
          'Mobile SMS OTP requires enabling the Phone provider in Firebase Console → Authentication → Sign-in method. You can also reset via Email below or sign in with Google.'
        );
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Could not send mobile OTP. Please verify Firebase Phone Auth setup.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtpAndReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (otpCode.trim().length < 6) {
      setErrorMsg('Please enter the 6-digit OTP sent to your mobile.');
      return;
    }
    if (newPassword.length < 6 || newPassword !== confirmPassword) {
      setErrorMsg('New password must be at least 6 characters and match confirmation.');
      return;
    }
    if (!confirmationResult) {
      setErrorMsg('OTP session expired. Please request a new OTP.');
      return;
    }

    setBusy(true);
    try {
      const cred = await confirmationResult.confirm(otpCode.trim());
      try {
        await updatePassword(cred.user, newPassword);
      } catch {
        // Phone-only users without email credential stay authenticated via OTP
      }
      setInfoMsg('Mobile OTP verified and account signed in.');
      setTimeout(() => {
        onClose();
        onNavigate(
          isOwnerEmail(cred.user.email)
            ? 'vcs-admin'
            : role === 'employer'
              ? 'employer-register'
              : 'jobseeker-register'
        );
      }, 900);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid OTP code. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEmailReset = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!validateEmail(resetEmail)) {
      setErrorMsg('Enter a valid email address to send a password reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, resetEmail.trim());
      setInfoMsg(`Password reset link sent to ${resetEmail.trim()}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to send reset email. Ensure Email/Password auth is enabled in Firebase Console.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 sm:p-7 relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Role Switcher */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
          <button
            type="button"
            onClick={() => setRole('jobseeker')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              role === 'jobseeker'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Job Seeker
          </button>
          <button
            type="button"
            onClick={() => setRole('employer')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              role === 'employer'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Employer
          </button>
        </div>

        <h2 className="font-display text-2xl font-bold text-slate-900">
          {view === 'login'
            ? role === 'employer'
              ? 'Sign In as Employer'
              : 'Sign In as Job Seeker'
            : 'Reset Password via Mobile OTP'}
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {view === 'login'
            ? 'Access your JobsNath dashboard, resume, and applications.'
            : 'Verify your registered mobile number with OTP or request an email reset link.'}
        </p>

        {errorMsg && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}

        {view === 'login' && (
          <form onSubmit={handlePasswordLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Phone Number or Email *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={phoneOrEmail}
                  onChange={(e) => setPhoneOrEmail(e.target.value)}
                  placeholder="Apna mobile number likho or email"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B4F8C]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-[#0B4F8C]"
                />
                <span>Remember Me</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setView('forgot');
                }}
                className="font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
              >
                Lost your password?
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy ? 'Signing In...' : 'Log In'}
            </button>

            <div className="relative py-2 flex items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="px-3 text-[11px] text-slate-400 uppercase font-semibold">or</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={async () => {
                await onGoogleSignIn();
                onClose();
                if (isOwnerEmail(auth.currentUser?.email)) {
                  onNavigate('vcs-admin');
                } else {
                  onNavigate(role === 'employer' ? 'employer-register' : 'jobseeker-register');
                }
              }}
              className="w-full py-2.5 border border-slate-300 bg-white text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#0B4F8C]" />
              Continue Instantly with Google
            </button>

            <p className="text-center text-xs text-slate-600 pt-2">
              Don't Have an Account?{' '}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate(role === 'employer' ? 'employer-register' : 'jobseeker-register');
                }}
                className="font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
              >
                {role === 'employer' ? 'Register Hospital' : 'Register as Doctor'}
              </button>
            </p>
          </form>
        )}

        {view === 'forgot' && (
          <div className="mt-5 space-y-5">
            <form onSubmit={handleSendOtp} className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Registered Mobile Number (OTP Reset) *
              </label>
              <input
                type="tel"
                required
                value={resetPhone}
                onChange={(e) => setResetPhone(e.target.value)}
                placeholder="Apna mobile number likho"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Sending OTP...' : 'Send Mobile OTP'}
              </button>
            </form>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Or Reset Password via Registered Email
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="doctor@hospital.in"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleEmailReset}
                  className="px-4 py-2 border border-slate-300 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Send Link
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setView('login')}
              className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
            >
              ← Back to Log In
            </button>
          </div>
        )}

        {view === 'otp-verify' && (
          <form onSubmit={handleVerifyOtpAndReset} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                6-Digit Mobile OTP *
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                New Password *
              </label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm New Password *
              </label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#0B4F8C] text-white text-sm font-semibold rounded-lg hover:bg-[#093e6f] cursor-pointer"
            >
              {busy ? 'Verifying OTP...' : 'Verify OTP & Reset Password'}
            </button>
            <button
              type="button"
              onClick={() => setView('forgot')}
              className="text-xs font-semibold text-[#0B4F8C] hover:underline cursor-pointer"
            >
              ← Resend OTP
            </button>
          </form>
        )}

        <div id="jobsnath-recaptcha-container" />
      </div>
    </div>
  );
};
