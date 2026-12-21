'use client';

import React, { useState } from 'react';
import { GoogleOAuthProvider, useGoogleLogin } from '@react-oauth/google';
import { api, ApiError } from '@/lib/api';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

function LinkGoogleInner({
  onLinked,
  onError,
}: {
  onLinked: () => void;
  onError: (msg: string) => void;
}) {
  const [linking, setLinking] = useState(false);

  const triggerLink = useGoogleLogin({
    flow: 'implicit',
    scope: 'openid email profile',
    prompt: 'select_account',
    onSuccess: async (tokenResponse) => {
      try {
        await api.linkGoogleAuthenticated(tokenResponse.access_token);
        onLinked();
      } catch (err: unknown) {
        onError(err instanceof ApiError ? err.message : 'Unable to link Google account.');
      } finally {
        setLinking(false);
      }
    },
    onError: () => {
      setLinking(false);
      onError('Google sign-in was canceled or failed.');
    },
  });

  return (
    <button
      type="button"
      disabled={linking}
      onClick={() => {
        setLinking(true);
        triggerLink({ prompt: 'select_account' });
      }}
      className="ws-button"
    >
      {linking ? 'Linking Google…' : 'Link Google account'}
    </button>
  );
}

export default function LinkGoogleButton({
  onLinked,
  onError,
}: {
  onLinked: () => void;
  onError: (msg: string) => void;
}) {
  if (!GOOGLE_CLIENT_ID) {
    return (
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        Google OAuth client ID not configured
      </span>
    );
  }
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <LinkGoogleInner onLinked={onLinked} onError={onError} />
    </GoogleOAuthProvider>
  );
}
