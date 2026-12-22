'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  EyeIcon,
  EyeSlashIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  BuildingLibraryIcon,
  KeyIcon,
  ArrowRightIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { useAuthContext } from '@/context/AuthContext';
import { api, ApiError, AuthResponseData, PublicInstitution } from '@/lib/api';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { safeReturnUrl, getPortalRedirect } from '@/lib/session-policy.mjs';
import AuthFrame from '@/components/auth/AuthFrame';
import OAuthButtons, { OAuthDivider } from '@/components/auth/OAuthButtons';
import Modal from '@/components/unified/Modal';

type AuthMode = 'passwordless' | 'password';

export default function LoginPage() {
  const router = useRouter();
  const { status, user, login, loginWithOAuthData, refreshUser, error: sessionError, logout } = useAuthContext();

  const [authMode, setAuthMode] = useState<AuthMode>('passwordless');
  const [institutions, setInstitutions] = useState<PublicInstitution[]>([]);
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<number | undefined>(undefined);

  // Passwordless Email Fallback State
  const [emailInput, setEmailInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpStep, setOtpStep] = useState<'request' | 'enter_code' | 'verifying_link'>('request');
  const [emailSending, setEmailSending] = useState(false);
  const [emailVerifying, setEmailVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Legacy / Staff / Enrollment Password State
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [resendState, setResendState] = useState<{ status: 'idle' | 'sending' | 'sent' | 'error'; message?: string }>({ status: 'idle' });

  // Multi-institution Selection State
  const [institutionPicker, setInstitutionPicker] = useState<{
    email: string;
    selectionToken: string;
    institutions: PublicInstitution[];
  } | null>(null);
  const [selectingInstitution, setSelectingInstitution] = useState(false);

  // Approval / Error State
  const [error, setError] = useState<string | null>(null);
  const [approvalRequiredInfo, setApprovalRequiredInfo] = useState<{ code: string; message: string } | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string>('');
  const [captchaAttempt, setCaptchaAttempt] = useState(0);

  // Password Recovery / Setup Modal State
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'reset'>('request');
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverySuccess, setRecoverySuccess] = useState<string | null>(null);

  const completeAuthenticatedSession = useCallback(
    async (data: AuthResponseData) => {
      if (data.requires_institution_selection && data.selection_token && data.institutions) {
        setInstitutionPicker({
          email: data.email,
          selectionToken: data.selection_token,
          institutions: data.institutions,
        });
        return;
      }
      const profile = await loginWithOAuthData(data);
      const returnTo = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('returnTo') : null;
      router.replace(safeReturnUrl(returnTo, getPortalRedirect(profile?.institution_role ?? data.institution_role)));
    },
    [loginWithOAuthData, router]
  );

  // Handle URL parameters (?magic_token=..., ?reset_token=..., ?error=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlError = params.get('error');
    if (urlError) {
      setError(urlError);
    }
    const resetToken = params.get('reset_token');
    if (resetToken) {
      setRecoveryToken(resetToken);
      setRecoveryStep('reset');
      setRecoveryOpen(true);
      window.history.replaceState({}, '', '/login');
      return;
    }
    const magicToken = params.get('magic_token');
    if (magicToken) {
      window.history.replaceState({}, '', '/login');
      setAuthMode('passwordless');
      setOtpStep('verifying_link');
      setError(null);
      setApprovalRequiredInfo(null);
      api
        .verifyPasswordlessLogin({ token: magicToken })
        .then(completeAuthenticatedSession)
        .catch((err: unknown) => {
          setOtpStep('request');
          if (err instanceof ApiError) {
            if (
              err.code === 'institution_approval_required' ||
              err.code === 'institutional_domain_required' ||
              err.code === 'institutional_domain_not_configured'
            ) {
              setApprovalRequiredInfo({ code: err.code, message: err.message });
            } else {
              setError(err.message || 'This sign-in link is invalid or expired.');
            }
          } else {
            setError('Could not verify your sign-in link. Request a new one below.');
          }
        });
    }
  }, [completeAuthenticatedSession]);

  useEffect(() => {
    let active = true;
    api
      .getPublicInstitutions()
      .then((data) => {
        if (active && Array.isArray(data)) {
          setInstitutions(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status === 'authenticated' && user) {
      const returnTo = new URLSearchParams(window.location.search).get('returnTo');
      router.replace(safeReturnUrl(returnTo, getPortalRedirect(user.institution_role)));
    }
  }, [status, user, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const handleRequestPasswordless = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setApprovalRequiredInfo(null);

    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    setEmailSending(true);
    try {
      const res = await api.requestPasswordlessLogin(cleanEmail, selectedInstitutionId, captchaToken || undefined);
      setInfoMessage(
        res.message || 'If this email is approved for sign-in, a verification link and 6-digit code have been sent.'
      );
      setOtpStep('enter_code');
      setCooldown(res.cooldown_seconds || 60);
    } catch (err: unknown) {
      setCaptchaAttempt((v) => v + 1);
      if (err instanceof ApiError) {
        setError(err.message || 'Unable to send verification code right now.');
      } else {
        setError('Unable to send verification code right now.');
      }
    } finally {
      setEmailSending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setApprovalRequiredInfo(null);
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanOtp = otpInput.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Enter the 6-digit verification code from your email.');
      return;
    }

    setEmailVerifying(true);
    try {
      const res = await api.verifyPasswordlessLogin({
        email: cleanEmail,
        otp: cleanOtp,
        institution_id: selectedInstitutionId,
      });
      await completeAuthenticatedSession(res);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (
          err.code === 'institution_approval_required' ||
          err.code === 'institutional_domain_required' ||
          err.code === 'institutional_domain_not_configured'
        ) {
          setApprovalRequiredInfo({ code: err.code, message: err.message });
        } else {
          setError(err.message || 'Invalid or expired verification code.');
        }
      } else {
        setError('Verification failed. Please request a new code.');
      }
    } finally {
      setEmailVerifying(false);
    }
  };

  const handleSelectInstitutionChoice = async (instId: number) => {
    if (!institutionPicker || selectingInstitution) return;
    setSelectingInstitution(true);
    setError(null);
    setApprovalRequiredInfo(null);
    try {
      const res = await api.selectInstitutionAfterAuth(institutionPicker.selectionToken, instId);
      setInstitutionPicker(null);
      await completeAuthenticatedSession(res);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (
          err.code === 'institution_approval_required' ||
          err.code === 'institutional_domain_required' ||
          err.code === 'institutional_domain_not_configured'
        ) {
          setInstitutionPicker(null);
          setApprovalRequiredInfo({ code: err.code, message: err.message });
        } else {
          setError(err.message || 'Could not complete institution sign-in.');
        }
      } else {
        setError('Could not complete institution sign-in.');
      }
    } finally {
      setSelectingInstitution(false);
    }
  };

  const isEnrollmentLogin = identifier.trim().length > 0 && !identifier.includes('@');

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setApprovalRequiredInfo(null);
    setVerificationRequired(false);
    setResendState({ status: 'idle' });

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError('University email or enrollment/roll number is required');
      return;
    }
    if (!password) {
      setError('Password is required');
      return;
    }
    if (isEnrollmentLogin && !selectedInstitutionId) {
      setError('Please select your university.');
      return;
    }

    setLoading(true);

    try {
      const profile = await login(cleanId, password, captchaToken, isEnrollmentLogin ? selectedInstitutionId : undefined);
      const returnTo = new URLSearchParams(window.location.search).get('returnTo');
      router.replace(safeReturnUrl(returnTo, getPortalRedirect(profile?.institution_role)));
    } catch (err: unknown) {
      setCaptchaAttempt((value) => value + 1);
      if (err instanceof ApiError) {
        if (err.code === 'email_not_verified') {
          setVerificationRequired(true);
          setError(err.message || 'Please verify your email address before signing in.');
        } else if (err.code === 'institution_selection_required') {
          setError(err.message || 'Please select your university.');
        } else if (err.status === 401) {
          setError('The email or enrollment number and password did not match. Check your university selection or use password recovery.');
        } else {
          setError(err.message || 'Invalid login details');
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

  const handleResendVerification = async () => {
    const emailTarget = identifier.trim();
    if (!emailTarget.includes('@')) {
      router.push('/verify-email');
      return;
    }
    setResendState({ status: 'sending' });
    try {
      const res = await api.resendVerification(emailTarget, captchaToken || undefined);
      setResendState({ status: 'sent', message: res.message || 'If your account is unverified, a verification email has been sent.' });
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Unable to send verification email right now.';
      setResendState({ status: 'error', message: msg });
    }
  };

  const handleRequestRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    setRecoverySuccess(null);
    if (!recoveryEmail.trim()) {
      setRecoveryError('Please provide your university account email address.');
      return;
    }

    setRecoveryLoading(true);
    try {
      await api.forgotPassword(recoveryEmail.trim());
      setRecoverySuccess(
        'If an eligible account exists, password recovery instructions will arrive by email when delivery is configured. Contact your university administrator if you cannot access your account.'
      );
    } catch (err: unknown) {
      setRecoveryError(err instanceof Error ? err.message : 'Unable to request password recovery. Please try again.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    if (!recoveryToken.trim()) {
      setRecoveryError('Reset authorization token is required.');
      return;
    }
    if (recoveryNewPassword.length < 8) {
      setRecoveryError('Password must be at least 8 characters long.');
      return;
    }
    if (!/[A-Z]/.test(recoveryNewPassword) || !/\d/.test(recoveryNewPassword)) {
      setRecoveryError('Password must contain at least one uppercase letter and one number.');
      return;
    }

    setRecoveryLoading(true);
    try {
      await api.resetPassword(recoveryToken.trim(), recoveryNewPassword);
      setRecoverySuccess('Your password has been updated. You can now sign in.');
      setTimeout(() => {
        setRecoveryOpen(false);
        setRecoveryStep('request');
        setRecoveryEmail('');
        setRecoveryToken('');
        setRecoveryNewPassword('');
        setRecoverySuccess(null);
      }, 2000);
    } catch (err: unknown) {
      setRecoveryError(err instanceof Error ? err.message : 'Password update failed. The token may be expired or invalid.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  if (status === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div role="alert" className="space-y-5 max-w-md">
          <h1 className="text-xl">Session verification unavailable</h1>
          <p>{sessionError}</p>
          <button onClick={refreshUser} className="underline mr-6">Retry verification</button>
          <button onClick={logout} className="underline">Return to sign in</button>
        </div>
      </div>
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

  const requestAccessHref = `/request-access${
    emailInput.trim() || selectedInstitutionId
      ? `?${new URLSearchParams({
          ...(emailInput.trim() ? { email: emailInput.trim() } : {}),
          ...(selectedInstitutionId ? { institution_id: String(selectedInstitutionId) } : {}),
        }).toString()}`
      : ''
  }`;

  return (
    <AuthFrame>
      <motion.div
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="auth-card"
      >
        <div className="px-6 pt-6 pb-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--brand-accent)] text-[11px] font-semibold mb-2">
            <ShieldCheckIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Institution-Approved Access</span>
          </div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">Sign in to SyncShift</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Students sign in passwordlessly with an approved Google or email address.
          </p>
        </div>

        <div className="p-6 pt-3 space-y-4">
          {/* Multi-Institution Picker after verification */}
          {institutionPicker ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Select your university for {institutionPicker.email}
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Your email is approved at more than one institution. Choose which portal to open.
                </p>
              </div>
              <div className="space-y-2">
                {institutionPicker.institutions.map((inst) => (
                  <button
                    key={inst.id}
                    type="button"
                    disabled={selectingInstitution}
                    onClick={() => handleSelectInstitutionChoice(inst.id)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-secondary)] transition text-left cursor-pointer disabled:opacity-50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <BuildingLibraryIcon className="w-5 h-5 text-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{inst.name}</p>
                        <p className="text-xs text-[var(--text-muted)] font-mono">{inst.code}</p>
                      </div>
                    </div>
                    <ArrowRightIcon className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setInstitutionPicker(null)}
                className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                ← Use another account
              </button>
            </div>
          ) : (
            <>
              {/* Institution Selector (optional for auto-detection, helpful when picking a campus) */}
              {institutions.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="institution-selector" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    University / Institution {authMode === 'password' && isEnrollmentLogin ? '(required for enrollment ID)' : '(optional)'}
                  </label>
                  <select
                    id="institution-selector"
                    value={selectedInstitutionId ?? ''}
                    onChange={(e) => {
                      setSelectedInstitutionId(e.target.value ? Number(e.target.value) : undefined);
                      setApprovalRequiredInfo(null);
                    }}
                    className="w-full px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                  >
                    <option value="">Auto-detect from my approved email</option>
                    {institutions.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.name} ({inst.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Primary Method: Continue with Google */}
              <OAuthButtons
                institutionId={selectedInstitutionId}
                requireInstitution={true}
                captchaToken={captchaToken || undefined}
                onAuthenticated={completeAuthenticatedSession}
                onInstitutionSelectionRequired={(payload) => {
                  setError(null);
                  setApprovalRequiredInfo(null);
                  setInstitutionPicker(payload);
                }}
                onApprovalRequired={(info) => {
                  setError(null);
                  setApprovalRequiredInfo(info);
                }}
                onAccountLinkRequired={(msg) => {
                  setApprovalRequiredInfo(null);
                  setAuthMode('password');
                  setError(msg);
                }}
                onError={(msg) => {
                  setApprovalRequiredInfo(null);
                  setError(msg);
                }}
              />

              <OAuthDivider text="OR" />

              {/* Method Switcher: Email Verification (default fallback) vs Password (staff/demo/legacy) */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)]" role="tablist" aria-label="Sign-in method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'passwordless'}
                  onClick={() => {
                    setAuthMode('passwordless');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    authMode === 'passwordless'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <EnvelopeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Email code / link</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'password'}
                  onClick={() => {
                    setAuthMode('password');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    authMode === 'password'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <KeyIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Staff / Password</span>
                </button>
              </div>

              {authMode === 'passwordless' ? (
                otpStep === 'verifying_link' ? (
                  <div className="py-6 text-center space-y-2">
                    <Spinner size={24} />
                    <p className="text-sm font-medium text-[var(--text-primary)]">Verifying your one-time sign-in link…</p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <form onSubmit={handleRequestPasswordless} className="space-y-3">
                      <div className="space-y-1.5">
                        <label htmlFor="passwordless-email" className="block text-xs font-semibold text-[var(--text-secondary)]">
                          Approved email address (Gmail, Outlook, or university email)
                        </label>
                        <input
                          id="passwordless-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={emailInput}
                          onChange={(e) => {
                            setEmailInput(e.target.value);
                            if (error) setError(null);
                            if (approvalRequiredInfo) setApprovalRequiredInfo(null);
                          }}
                          placeholder="student@gmail.com or name@university.edu"
                          className="w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                        />
                      </div>

                      <TurnstileWidget onVerify={setCaptchaToken} resetKey={captchaAttempt} />

                      <button
                        type="submit"
                        disabled={emailSending || cooldown > 0}
                        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px]"
                      >
                        {emailSending ? (
                          <>
                            <Spinner size={16} color="text-white" />
                            <span>Sending verification…</span>
                          </>
                        ) : cooldown > 0 ? (
                          <span>Resend available in {cooldown}s</span>
                        ) : (
                          <span>Send sign-in link &amp; code</span>
                        )}
                      </button>
                    </form>

                    {infoMessage && (
                      <div className="flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 rounded-lg px-3.5 py-2.5">
                        <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{infoMessage}</span>
                      </div>
                    )}

                    {otpStep === 'enter_code' && (
                      <form onSubmit={handleVerifyOtp} className="pt-2 border-t border-[var(--border-color)] space-y-3">
                        <div className="space-y-1.5">
                          <label htmlFor="otp-code" className="block text-xs font-semibold text-[var(--text-secondary)]">
                            Enter 6-digit verification code
                          </label>
                          <input
                            id="otp-code"
                            type="text"
                            inputMode="numeric"
                            pattern="\d{6}"
                            maxLength={6}
                            required
                            value={otpInput}
                            onChange={(e) => {
                              setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                              if (error) setError(null);
                            }}
                            placeholder="123456"
                            className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest text-center text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={emailVerifying || otpInput.length !== 6}
                          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[var(--brand-accent)] bg-[var(--accent-soft)] hover:bg-[var(--brand-accent)] hover:text-white text-[var(--brand-accent)] disabled:opacity-50 text-sm font-semibold transition-colors cursor-pointer min-h-[44px]"
                        >
                          {emailVerifying ? 'Verifying code…' : 'Verify code & sign in'}
                        </button>
                      </form>
                    )}
                  </div>
                )
              ) : (
                <form onSubmit={handlePasswordSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="identifier" className="block text-xs font-semibold text-[var(--text-secondary)]">
                      University email or enrollment number
                    </label>
                    <input
                      id="identifier"
                      type="text"
                      autoComplete="username"
                      required
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (error) {
                          setError(null);
                          setVerificationRequired(false);
                        }
                      }}
                      placeholder="name@university.edu or enrollment number"
                      className="w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="password" className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryEmail(identifier.includes('@') ? identifier.trim() : '');
                          setRecoveryError(null);
                          setRecoverySuccess(null);
                          setRecoveryStep('request');
                          setRecoveryOpen(true);
                        }}
                        className="text-xs font-medium text-[var(--brand-accent)] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative w-full">
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) {
                            setError(null);
                            setVerificationRequired(false);
                          }
                        }}
                        placeholder="Enter your password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-2 rounded-md transition cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeSlashIcon className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <EyeIcon className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <TurnstileWidget onVerify={setCaptchaToken} resetKey={captchaAttempt} />

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px]"
                  >
                    {loading ? (
                      <>
                        <Spinner size={16} color="text-white" />
                        <span>Signing in…</span>
                      </>
                    ) : (
                      <span>Sign in with password</span>
                    )}
                  </button>
                </form>
              )}

              {/* Institution Approval Required Banner + Request Access Route */}
              <AnimatePresence>
                {approvalRequiredInfo && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    role="alert"
                    className="space-y-2.5 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 py-3"
                  >
                    <div className="flex items-start gap-2">
                      <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1">
                        <p className="font-semibold">Institution approval required</p>
                        <p>{approvalRequiredInfo.message}</p>
                      </div>
                    </div>
                    <div className="pl-6">
                      <Link
                        href={requestAccessHref}
                        className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand-accent)] hover:underline"
                      >
                        <span>Request access from your institution</span>
                        <ArrowRightIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Generic Error Alert */}
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    role="alert"
                    className="space-y-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-2.5 break-words"
                  >
                    <div className="flex items-start gap-2">
                      <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                    {verificationRequired && (
                      <div className="pl-6 flex flex-wrap items-center gap-3 pt-1">
                        {identifier.includes('@') && (
                          <button
                            type="button"
                            onClick={handleResendVerification}
                            disabled={resendState.status === 'sending'}
                            className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer disabled:opacity-60"
                          >
                            <EnvelopeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {resendState.status === 'sending' ? 'Sending...' : 'Resend verification email'}
                          </button>
                        )}
                        <Link
                          href={`/verify-email${identifier.includes('@') ? `?email=${encodeURIComponent(identifier.trim())}` : ''}`}
                          className="font-semibold text-[var(--brand-accent)] hover:underline"
                        >
                          Open verification page
                        </Link>
                      </div>
                    )}
                    {resendState.message && (
                      <p className="pl-6 text-[var(--text-secondary)]">{resendState.message}</p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>

        <div className="px-6 py-4 text-center border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-1.5">
          <p className="text-xs text-[var(--text-secondary)]">
            Not on your university&apos;s approved student list yet?{' '}
            <Link href={requestAccessHref} className="text-[var(--brand-accent)] hover:underline font-semibold">
              Request access
            </Link>
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Want a standalone personal planner without a university?{' '}
            <Link href="/signup" className="text-[var(--brand-accent)] hover:underline font-medium">
              Personal workspace signup
            </Link>
          </p>
        </div>
      </motion.div>

      {/* Password Setup & Recovery Modal */}
      {recoveryOpen && (
        <Modal title={recoveryStep === 'request' ? 'Password setup & recovery' : 'Create new password'} onClose={() => setRecoveryOpen(false)}>
          <div className="space-y-4">
            {recoveryError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{recoveryError}</span>
              </div>
            )}

            {recoverySuccess && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
                <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{recoverySuccess}</span>
              </div>
            )}

            {recoveryStep === 'request' ? (
              <form onSubmit={handleRequestRecovery} className="space-y-4">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Enter your account email address to request a password recovery link. Your university administrator can help if email delivery is unavailable.
                </p>
                <div>
                  <label htmlFor="recoveryEmail" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    University Email
                  </label>
                  <input
                    id="recoveryEmail"
                    type="email"
                    required
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="user@university.edu"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRecoveryOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={recoveryLoading || !recoveryEmail.trim()}
                    className="px-4 py-2 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    {recoveryLoading ? 'Processing…' : 'Continue'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label htmlFor="recoveryToken" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Reset Token
                  </label>
                  <input
                    id="recoveryToken"
                    type="text"
                    required
                    value={recoveryToken}
                    onChange={(e) => setRecoveryToken(e.target.value)}
                    placeholder="Paste the reset token from your recovery email"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-xs"
                  />
                  <span className="text-[11px] text-[var(--text-muted)] mt-1 block">
                    The token was sent to your email. Contact your administrator if you didn&apos;t receive it.
                  </span>
                </div>
                <div>
                  <label htmlFor="recoveryNewPassword" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    New Password
                  </label>
                  <input
                    id="recoveryNewPassword"
                    type="password"
                    required
                    value={recoveryNewPassword}
                    onChange={(e) => setRecoveryNewPassword(e.target.value)}
                    placeholder="At least 8 chars, 1 uppercase, 1 number"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="text-[11px] text-[var(--text-muted)] mt-1 block">
                    Must contain at least 8 characters, one uppercase letter, and one number.
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRecoveryStep('request')}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={recoveryLoading || !recoveryNewPassword || !recoveryToken.trim()}
                    className="px-4 py-2 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    {recoveryLoading ? 'Saving…' : 'Save New Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      )}
    </AuthFrame>
  );
}

function Spinner({ size = 20, color = 'text-[var(--brand-accent)]' }: { size?: number; color?: string }) {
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
      className={`animate-spin ${color}`}
      aria-hidden="true"
    >
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
    </svg>
  );
}
