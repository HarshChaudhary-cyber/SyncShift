'use client';

import React, { useState } from 'react';
import { GoogleOAuthProvider, useGoogleLogin } from '@react-oauth/google';
import { api, ApiError, AuthResponseData, PublicInstitution } from '@/lib/api';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

export interface OAuthButtonsProps {
  institutionId?: number;
  requireInstitution?: boolean;
  captchaToken?: string;
  onAuthenticated: (data: AuthResponseData) => Promise<void> | void;
  onInstitutionSelectionRequired?: (payload: {
    email: string;
    selectionToken: string;
    institutions: PublicInstitution[];
  }) => void;
  onApprovalRequired?: (info: { code: string; message: string }) => void;
  onAccountLinkRequired?: (message: string) => void;
  onError?: (msg: string) => void;
  disabled?: boolean;
  label?: string;
}

function GoogleSignInButtonInner({
  institutionId,
  requireInstitution = true,
  captchaToken,
  onAuthenticated,
  onInstitutionSelectionRequired,
  onApprovalRequired,
  onAccountLinkRequired,
  onError,
  disabled = false,
  label = 'Continue with Google',
}: OAuthButtonsProps) {
  const [loading, setLoading] = useState(false);

  const triggerGoogleLogin = useGoogleLogin({
    flow: 'implicit',
    scope: 'openid email profile',
    prompt: 'select_account',
    onSuccess: async (tokenResponse) => {
      try {
        const res = await api.oauthGoogle(tokenResponse.access_token, captchaToken, {
          institution_id: institutionId,
          require_institution: requireInstitution,
        });
        if (res.requires_institution_selection && res.selection_token && res.institutions) {
          onInstitutionSelectionRequired?.({
            email: res.email,
            selectionToken: res.selection_token,
            institutions: res.institutions,
          });
          setLoading(false);
          return;
        }
        await onAuthenticated(res);
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          if (
            err.code === 'institution_approval_required' ||
            err.code === 'institution_approval_revoked' ||
            err.code === 'institutional_domain_required' ||
            err.code === 'institutional_domain_not_configured' ||
            err.code === 'institutional_domain_mismatch'
          ) {
            onApprovalRequired?.({
              code: err.code,
              message: err.message || 'Your institution must approve your email before you can access the student portal.',
            });
          } else if (err.status === 409 || err.code === 'email_exists') {
            onAccountLinkRequired?.(
              err.message || 'This email is already registered. Sign in with your existing method or verify your password to link Google.'
            );
          } else {
            onError?.(err.message || "Couldn't complete Google sign-in. Please try again.");
          }
        } else {
          onError?.(err instanceof Error ? err.message : "Couldn't connect with Google. Please try again.");
        }
      } finally {
        setLoading(false);
      }
    },
    onError: (errorResponse) => {
      setLoading(false);
      const errCode = (errorResponse as { error?: string })?.error;
      if (errCode === 'popup_closed_by_user' || errCode === 'access_denied') {
        onError?.('Google sign-in was canceled.');
      } else {
        onError?.("Couldn't connect with Google. Please try again.");
      }
    },
  });

  const handleClick = () => {
    if (disabled || loading) return;
    if (!GOOGLE_CLIENT_ID) {
      onError?.('Google sign-in is not configured on this client.');
      return;
    }
    setLoading(true);
    triggerGoogleLogin({ prompt: 'select_account' });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || loading}
      aria-label={label}
      className="w-full h-[46px] min-h-[46px] px-4 rounded-xl bg-white hover:bg-neutral-50 text-neutral-800 font-semibold text-sm border border-neutral-300 shadow-xs flex items-center justify-between transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
    >
      <span className="w-6 flex items-center justify-start shrink-0">
        <GoogleLogo />
      </span>
      <span className="flex-1 text-center font-semibold text-neutral-800">
        {loading ? 'Connecting to Google…' : label}
      </span>
      <span className="w-6 flex items-center justify-end shrink-0">
        {loading && <Spinner size={16} />}
      </span>
    </button>
  );
}

export function OAuthButtons(props: OAuthButtonsProps) {
  if (!GOOGLE_CLIENT_ID) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          disabled
          aria-label="Google sign-in requires NEXT_PUBLIC_GOOGLE_CLIENT_ID"
          className="w-full h-[46px] min-h-[46px] px-4 rounded-xl bg-[var(--bg-secondary)] text-[var(--text-muted)] font-semibold text-sm border border-[var(--border-color)] flex items-center justify-between opacity-70 cursor-not-allowed"
        >
          <span className="w-6 flex items-center justify-start shrink-0">
            <GoogleLogo />
          </span>
          <span className="flex-1 text-center">Continue with Google (Client ID not configured)</span>
          <span className="w-6" />
        </button>
        <p className="text-[11px] text-[var(--text-muted)] text-center">
          Configure <code className="font-mono">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> and <code className="font-mono">GOOGLE_CLIENT_ID</code> to enable Google Sign-In, or use email verification below.
        </p>
      </div>
    );
  }

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <GoogleSignInButtonInner {...props} />
    </GoogleOAuthProvider>
  );
}

export function OAuthDivider({ text = 'OR' }: { text?: string }) {
  return (
    <div className="relative w-full my-3 flex items-center justify-center">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-[var(--border-color)]" />
      </div>
      <div className="relative bg-[var(--bg-card)] px-3 text-[11px] font-medium tracking-wider text-[var(--text-muted)] uppercase select-none">
        {text}
      </div>
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.15C3.26 21.36 7.33 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.26C.46 8.16 0 9.94 0 12s.46 3.84 1.26 5.42l4.02-3.15z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.26 6.58l4.02 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </svg>
  );
}

function Spinner({ size = 16 }: { size?: number }) {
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
      className="animate-spin text-neutral-600"
      aria-hidden="true"
    >
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
    </svg>
  );
}

export default OAuthButtons;
