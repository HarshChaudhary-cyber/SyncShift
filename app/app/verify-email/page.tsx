'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircleIcon,
  EnvelopeIcon,
  ExclamationTriangleIcon,
  ArrowRightIcon,
} from '@heroicons/react/24/outline';
import AuthFrame from '@/components/auth/AuthFrame';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { api, ApiError } from '@/lib/api';

type VerifyViewState = 'pending' | 'verifying' | 'verified' | 'expired' | 'invalid';

export default function VerifyEmailPage() {
  const [viewState, setViewState] = useState<VerifyViewState>('pending');
  const [email, setEmail] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaAttempt, setCaptchaAttempt] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const emailParam = params.get('email');
    const tokenParam = params.get('token');
    if (emailParam) {
      setEmail(emailParam);
    }
    if (tokenParam) {
      // Remove token from address bar/history before verifying
      window.history.replaceState({}, '', emailParam ? `/verify-email?email=${encodeURIComponent(emailParam)}` : '/verify-email');
      setViewState('verifying');
      api.verifyEmail(tokenParam)
        .then((res) => {
          setViewState('verified');
          setStatusMessage(res.message || 'Your email address has been verified. You can now sign in.');
        })
        .catch((err: unknown) => {
          if (err instanceof ApiError) {
            const msg = err.message || 'Verification failed.';
            if (err.code === 'verification_token_expired' || /expired/i.test(msg)) {
              setViewState('expired');
              setStatusMessage(msg);
            } else {
              setViewState('invalid');
              setStatusMessage(msg);
            }
          } else {
            setViewState('invalid');
            setStatusMessage('Verification link is invalid or could not be verified.');
          }
        });
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setResendMessage(null);
    setResendError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setResendError('Enter a valid email address.');
      return;
    }

    setResendLoading(true);
    try {
      const res = await api.resendVerification(cleanEmail, captchaToken || undefined);
      setResendMessage(res.message || 'If the account requires verification, a new email has been sent.');
      setCooldown(60);
    } catch (err: unknown) {
      setCaptchaAttempt((v) => v + 1);
      setResendError(err instanceof ApiError ? err.message : 'Unable to send verification email right now.');
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <AuthFrame>
      <div className="auth-card p-6 space-y-5">
        {viewState === 'verifying' && (
          <div className="space-y-3 text-center py-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--brand-accent)] flex items-center justify-center mx-auto">
              <EnvelopeIcon className="w-6 h-6 animate-pulse" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">Verifying your email…</h1>
            <p className="text-sm text-[var(--text-secondary)]">Checking your one-time verification link.</p>
          </div>
        )}

        {viewState === 'verified' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircleIcon className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">Email verified</h1>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">Your SyncShift account is now active.</p>
              </div>
            </div>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{statusMessage}</p>
            <Link
              href="/login"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white transition-colors"
            >
              <span>Sign in to your account</span>
              <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        )}

        {(viewState === 'pending' || viewState === 'expired' || viewState === 'invalid') && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  viewState === 'pending'
                    ? 'bg-[var(--accent-soft)] text-[var(--brand-accent)]'
                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                }`}
              >
                {viewState === 'pending' ? (
                  <EnvelopeIcon className="w-6 h-6" aria-hidden="true" />
                ) : (
                  <ExclamationTriangleIcon className="w-6 h-6" aria-hidden="true" />
                )}
              </div>
              <div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                  {viewState === 'expired'
                    ? 'Verification link expired'
                    : viewState === 'invalid'
                    ? 'Invalid verification link'
                    : 'Email verification'}
                </h1>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {viewState === 'pending'
                    ? 'Request a new single-use verification link below.'
                    : 'Verification links expire after 24 hours and can only be used once.'}
                </p>
              </div>
            </div>

            {statusMessage && (
              <div
                role="alert"
                className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-2.5"
              >
                {statusMessage}
              </div>
            )}

            <form onSubmit={handleResend} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="verifyEmailInput" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Account email address
                </label>
                <input
                  id="verifyEmailInput"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@university.edu"
                  className="w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                />
              </div>

              {resendMessage && (
                <div className="flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 rounded-lg px-3.5 py-2.5">
                  <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{resendMessage}</span>
                </div>
              )}

              {resendError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-2.5"
                >
                  <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{resendError}</span>
                </div>
              )}

              <TurnstileWidget onVerify={setCaptchaToken} resetKey={captchaAttempt} />

              <button
                type="submit"
                disabled={resendLoading || cooldown > 0}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                {resendLoading
                  ? 'Sending…'
                  : cooldown > 0
                  ? `Resend available in ${cooldown}s`
                  : 'Send verification email'}
              </button>
            </form>

            <div className="pt-2 border-t border-[var(--border-color)] text-center">
              <Link href="/login" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                Back to Sign in
              </Link>
            </div>
          </div>
        )}
      </div>
    </AuthFrame>
  );
}
