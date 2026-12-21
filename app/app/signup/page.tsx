'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthContext } from '@/context/AuthContext';
import { api, ApiError } from '@/lib/api';
import {
  ExclamationTriangleIcon,
  EyeIcon,
  EyeSlashIcon,
  EnvelopeIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline';
import AuthFrame from '@/components/auth/AuthFrame';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { safeReturnUrl, getPortalRedirect } from '@/lib/session-policy.mjs';
import CustomSelect from '@/components/ui/CustomSelect';
import { TIMEZONE_OPTIONS } from '@/lib/timezones';

export default function SignupPage() {
  const router = useRouter();
  const { status, user, error: sessionError, refreshUser, logout, register: authRegister } = useAuthContext();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [timezone, setTimezone] = useState('Europe/London');
  const [weeklyLimit, setWeeklyLimit] = useState(20);
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string>('');
  const [captchaAttempt, setCaptchaAttempt] = useState(0);

  const [pendingVerification, setPendingVerification] = useState<{
    email: string;
    emailSent: boolean;
    message?: string | null;
  } | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlError = params.get('error');
      if (urlError) {
        setError(urlError);
      }
    }
  }, []);

  useEffect(() => {
    if (status === 'authenticated' && user) {
      const returnTo = new URLSearchParams(window.location.search).get('returnTo');
      router.replace(safeReturnUrl(returnTo, getPortalRedirect(user.institution_role)));
    }
  }, [status, user, router]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  const passwordCriteria = useMemo(() => {
    return {
      hasMinLength: password.length >= 8,
      hasUppercase: /[A-Z]/.test(password),
      hasNumber: /\d/.test(password),
    };
  }, [password]);

  const passwordScore = useMemo(() => {
    let score = 0;
    if (passwordCriteria.hasMinLength) score++;
    if (passwordCriteria.hasUppercase) score++;
    if (passwordCriteria.hasNumber) score++;
    return score;
  }, [passwordCriteria]);

  const passwordsMatch = useMemo(() => {
    if (!confirmPassword) return null;
    return password === confirmPassword;
  }, [password, confirmPassword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    if (passwordScore < 3) {
      setError('Password must be at least 8 characters long, contain at least 1 uppercase letter and 1 number');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (!timezone) {
      setError('Please select a valid timezone');
      return;
    }

    if (!weeklyLimit || weeklyLimit <= 0) {
      setError('Weekly work hour limit must be greater than 0');
      return;
    }

    if (!agreeTerms) {
      setError('You must agree to the terms to create an account');
      return;
    }

    setLoading(true);

    try {
      const res = await authRegister(cleanEmail, password, timezone, weeklyLimit, captchaToken);
      setPendingVerification({
        email: res.email || cleanEmail,
        emailSent: Boolean(res.verification_email_sent),
        message: res.message,
      });
      if (res.verification_email_sent) {
        setResendCooldown(60);
      }
    } catch (err: unknown) {
      setCaptchaAttempt((v) => v + 1);
      if (err instanceof ApiError) {
        if (err.status === 409 || err.code === 'email_exists') {
          setError('Email already registered');
        } else {
          setError(err.message || 'Registration failed. Please check your details.');
        }
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!pendingVerification || resendCooldown > 0) return;
    setResendLoading(true);
    setResendFeedback(null);
    setError(null);
    try {
      const res = await api.resendVerification(pendingVerification.email);
      setPendingVerification((prev) => (prev ? { ...prev, emailSent: true } : prev));
      setResendFeedback(res.message || 'Verification email sent. Check your inbox and spam folder.');
      setResendCooldown(60);
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Unable to send verification email.';
      setError(msg);
    } finally {
      setResendLoading(false);
    }
  };

  if (status === 'error') {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-[var(--bg-primary)] text-[var(--text-primary)]">
        <h1 className="text-xl font-semibold">Verify your account</h1>
        <p role="alert" className="text-sm text-[var(--text-secondary)]">{sessionError}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => void refreshUser()}
            className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
          >
            Retry verification
          </button>
          <button
            type="button"
            onClick={logout}
            className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm font-medium"
          >
            Return to sign in
          </button>
        </div>
      </main>
    );
  }

  if (status === 'checking') {
    return (
      <div className="min-h-screen bg-[var(--bg-primary)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Spinner size={32} />
          <p className="text-[var(--text-secondary)] text-sm">Checking your session…</p>
        </div>
      </div>
    );
  }

  if (pendingVerification) {
    return (
      <AuthFrame>
        <motion.div
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          className="auth-card p-6 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
              <EnvelopeIcon className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">Verify your email address</h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Verification is required before signing in.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 space-y-2 text-sm">
            <p className="text-[var(--text-secondary)]">
              Account created for{' '}
              <span className="font-semibold text-[var(--text-primary)]">{pendingVerification.email}</span>.
            </p>
            {pendingVerification.emailSent ? (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Open the verification link sent to your inbox to activate your account. Each link works once and expires after 24 hours.
              </p>
            ) : (
              <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                {pendingVerification.message ||
                  'Email delivery is currently unavailable or unconfigured on this server. Your account stays unverified until an administrator configures SMTP or verifies delivery.'}
              </p>
            )}
          </div>

          {resendFeedback && (
            <div className="flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 rounded-lg px-3.5 py-2.5">
              <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{resendFeedback}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-2.5"
            >
              <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleResend}
              disabled={resendLoading || resendCooldown > 0}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text-primary)] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              {resendLoading
                ? 'Sending verification email…'
                : resendCooldown > 0
                ? `Resend available in ${resendCooldown}s`
                : 'Resend verification email'}
            </button>

            <Link
              href="/login"
              className="w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white transition-colors"
            >
              Go to Sign in
            </Link>
          </div>
        </motion.div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <motion.div
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="auth-card"
      >
        <div className="px-6 pt-6 pb-2">
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">Personal workspace signup</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5">
            University students do not need a password—use{' '}
            <Link href="/login" className="text-[var(--brand-accent)] font-semibold hover:underline">
              Continue with Google or Email Code
            </Link>{' '}
            once your school approves your email, or{' '}
            <Link href="/request-access" className="text-[var(--brand-accent)] font-semibold hover:underline">
              request institutional access
            </Link>
            .
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="email" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="name@university.edu"
              className="w-full px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Password
            </label>
            <div className="relative w-full">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Min. 8 characters"
                className="w-full pl-3.5 pr-11 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-2 rounded-md transition cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeSlashIcon className="w-4 h-4" aria-hidden="true" /> : <EyeIcon className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>

            {password.length > 0 && (
              <div className="space-y-1 pt-1">
                <div className="flex gap-1.5 h-1">
                  <div
                    className={`flex-1 rounded-full transition-colors ${
                      passwordScore >= 1
                        ? passwordScore === 1
                          ? 'bg-rose-500'
                          : passwordScore === 2
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                        : 'bg-[var(--bg-secondary)]'
                    }`}
                  />
                  <div
                    className={`flex-1 rounded-full transition-colors ${
                      passwordScore >= 2
                        ? passwordScore === 2
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                        : 'bg-[var(--bg-secondary)]'
                    }`}
                  />
                  <div
                    className={`flex-1 rounded-full transition-colors ${
                      passwordScore === 3 ? 'bg-emerald-500' : 'bg-[var(--bg-secondary)]'
                    }`}
                  />
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className={passwordCriteria.hasMinLength ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-[var(--text-muted)]'}>
                    {passwordCriteria.hasMinLength ? '✓' : '•'} 8+ chars
                  </span>
                  <span className={passwordCriteria.hasUppercase ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-[var(--text-muted)]'}>
                    {passwordCriteria.hasUppercase ? '✓' : '•'} 1 uppercase
                  </span>
                  <span className={passwordCriteria.hasNumber ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-[var(--text-muted)]'}>
                    {passwordCriteria.hasNumber ? '✓' : '•'} 1 number
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="confirmPassword" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Confirm Password
              </label>
              {passwordsMatch !== null && (
                <span
                  className={`text-[11px] font-medium ${
                    passwordsMatch ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                </span>
              )}
            </div>
            <div className="relative w-full">
              <input
                id="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter password"
                className={`w-full pl-3.5 pr-11 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 transition ${
                  passwordsMatch === false
                    ? 'border-rose-500/80 focus:ring-rose-500/40'
                    : 'focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-2 rounded-md transition cursor-pointer"
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirmPassword ? <EyeSlashIcon className="w-4 h-4" aria-hidden="true" /> : <EyeIcon className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="timezone" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Timezone
              </label>
              <CustomSelect
                id="timezone"
                options={TIMEZONE_OPTIONS}
                value={timezone}
                onChange={(val) => setTimezone(String(val))}
                searchable={true}
                size="sm"
                placeholder="Select timezone..."
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="weeklyLimit" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Weekly work limit
                </label>
                <span className="text-[11px] font-semibold text-[var(--brand-accent)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-md">
                  {weeklyLimit}h/wk
                </span>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <input
                  id="weeklyLimit"
                  type="range"
                  min={1}
                  max={40}
                  step={1}
                  value={weeklyLimit}
                  onChange={(e) => setWeeklyLimit(Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)] cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 pt-1">
            <input
              id="terms"
              type="checkbox"
              required
              checked={agreeTerms}
              onChange={(e) => {
                setAgreeTerms(e.target.checked);
                if (error) setError(null);
              }}
              className="mt-0.5 h-4 w-4 rounded border-[var(--border-color)] bg-[var(--bg-input)] accent-[var(--accent-primary)] cursor-pointer shrink-0"
            />
            <label htmlFor="terms" className="text-xs text-[var(--text-secondary)] select-none cursor-pointer">
              I agree to the terms and privacy policy. I understand public signup does not grant administrator or faculty access.
            </label>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                role="alert"
                className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-2.5 break-words"
              >
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <TurnstileWidget onVerify={setCaptchaToken} resetKey={captchaAttempt} />

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px]"
          >
            {loading ? (
              <>
                <Spinner size={16} />
                <span>Creating account…</span>
              </>
            ) : (
              <span>Create account</span>
            )}
          </button>
        </form>

        <div className="px-6 py-4 text-center border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/50">
          <p className="text-xs text-[var(--text-secondary)]">
            Already have an account?{' '}
            <Link href="/login" className="text-[var(--brand-accent)] hover:underline font-semibold cursor-pointer">
              Sign in
            </Link>
          </p>
        </div>
      </motion.div>
    </AuthFrame>
  );
}

function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="animate-spin text-current"
      aria-hidden="true"
    >
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
    </svg>
  );
}
