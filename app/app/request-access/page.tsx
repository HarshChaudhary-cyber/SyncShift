'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  BuildingLibraryIcon,
  ArrowLeftIcon,
} from '@heroicons/react/24/outline';
import AuthFrame from '@/components/auth/AuthFrame';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { api, ApiError, PublicInstitution } from '@/lib/api';

export default function RequestAccessPage() {
  const [institutions, setInstitutions] = useState<PublicInstitution[]>([]);
  const [institutionId, setInstitutionId] = useState<number | ''>('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [studentNumber, setStudentNumber] = useState('');
  const [program, setProgram] = useState('');
  const [note, setNote] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaAttempt, setCaptchaAttempt] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const emailParam = params.get('email');
      const instParam = params.get('institution_id');
      if (emailParam) setEmail(emailParam);
      if (instParam && /^\d+$/.test(instParam)) setInstitutionId(Number(instParam));
    }
    api
      .getPublicInstitutions()
      .then((list) => {
        if (Array.isArray(list)) {
          setInstitutions(list);
          setInstitutionId((prev) => (prev === '' && list.length === 1 ? list[0].id : prev));
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!institutionId) {
      setError('Please select your university or college.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitAccessRequest({
        institution_id: Number(institutionId),
        email: cleanEmail,
        full_name: fullName.trim() || undefined,
        student_number: studentNumber.trim() || undefined,
        program: program.trim() || undefined,
        note: note.trim() || undefined,
        captcha_token: captchaToken || undefined,
      });
      setSubmittedMessage(
        res.message || 'Your access request has been submitted to the institution administrator for review.'
      );
    } catch (err: unknown) {
      setCaptchaAttempt((v) => v + 1);
      setError(err instanceof ApiError ? err.message : 'Unable to submit access request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame>
      <div className="auth-card p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <BuildingLibraryIcon className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
              Request Student Portal Access
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Your school or college must approve your email address before you can sign in to their student portal.
            </p>
          </div>
        </div>

        {submittedMessage ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Request submitted</p>
                <p>{submittedMessage}</p>
                <p className="text-[var(--text-secondary)]">
                  Once your administrator approves your email, return to the sign-in page and choose Continue with Google or Email Verification.
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white transition-colors"
            >
              <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
              <span>Return to Sign in</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="req-institution" className="block text-xs font-semibold text-[var(--text-secondary)]">
                University / Institution <span className="text-rose-500">*</span>
              </label>
              <select
                id="req-institution"
                required
                value={institutionId}
                onChange={(e) => setInstitutionId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
              >
                <option value="">Choose your institution</option>
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="req-email" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Email Address <span className="text-rose-500">*</span>
              </label>
              <input
                id="req-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@gmail.com or student@university.edu"
                className="w-full px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="req-name" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Full Name
                </label>
                <input
                  id="req-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="req-sn" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Student Number (optional)
                </label>
                <input
                  id="req-sn"
                  type="text"
                  value={studentNumber}
                  onChange={(e) => setStudentNumber(e.target.value)}
                  placeholder="e.g. 2026001"
                  className="w-full px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="req-program" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Program / Department (optional)
              </label>
              <input
                id="req-program"
                type="text"
                value={program}
                onChange={(e) => setProgram(e.target.value)}
                placeholder="e.g. B.Sc. Computer Science"
                className="w-full px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="req-note" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Note for Administrator (optional)
              </label>
              <textarea
                id="req-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Enrollment term or verification details"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/35 focus:border-[var(--brand-accent)] transition"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 rounded-lg px-3.5 py-2.5"
              >
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <TurnstileWidget onVerify={setCaptchaToken} resetKey={captchaAttempt} />

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white disabled:opacity-60 cursor-pointer transition-colors"
            >
              {submitting ? 'Submitting request…' : 'Submit access request'}
            </button>

            <div className="pt-2 border-t border-[var(--border-color)] text-center">
              <Link href="/login" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                Back to Sign in
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthFrame>
  );
}
