'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { api, ApiError, EmailChangeRequestRecord, UserProfile } from '@/lib/api';

interface EmailChangeSectionProps {
  user: UserProfile | null;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export default function EmailChangeSection({ user, onToast }: EmailChangeSectionProps) {
  const onToastRef = useRef(onToast);
  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);
  const [requests, setRequests] = useState<EmailChangeRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [proposedEmail, setProposedEmail] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [otp, setOtp] = useState('');
  const [verifying, setVerifying] = useState(false);

  const loadRequests = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await api.getMyEmailChangeRequests();
      setRequests(list);
    } catch {
      // Silently ignore if unavailable
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const ecToken = params.get('email_change_token');
      if (ecToken) {
        window.history.replaceState({}, '', '/settings?category=account');
        api
          .verifyEmailChangeRequest({ token: ecToken })
          .then(() => {
            onToastRef.current('New email verified. Your request is now awaiting administrator approval.', 'success');
            return loadRequests();
          })
          .catch((err: unknown) => {
            onToastRef.current(err instanceof ApiError ? err.message : 'Invalid or expired email verification link.', 'error');
          });
        return;
      }
    }
    void loadRequests();
  }, [user, loadRequests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = proposedEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      onToast('Enter a valid proposed email address', 'error');
      return;
    }
    try {
      setSubmitting(true);
      const created = await api.createEmailChangeRequest(clean, reason.trim() || undefined);
      setRequests((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setProposedEmail('');
      setReason('');
      setOtp('');
      onToast('Verification code sent to your proposed email. Enter the 6-digit code to submit for admin approval.', 'success');
    } catch (err: unknown) {
      onToast(err instanceof ApiError ? err.message : 'Unable to create email change request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (requestId: number) => {
    if (!/^\d{6}$/.test(otp.trim())) {
      onToast('Enter the 6-digit verification code sent to your new email', 'error');
      return;
    }
    try {
      setVerifying(true);
      const updated = await api.verifyEmailChangeRequest({ request_id: requestId, otp: otp.trim() });
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setOtp('');
      onToast('New email verified. Your request is now pending administrator approval.', 'success');
    } catch (err: unknown) {
      onToast(err instanceof ApiError ? err.message : 'Invalid verification code', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleCancel = async (requestId: number) => {
    try {
      await api.cancelEmailChangeRequest(requestId);
      await loadRequests();
      onToast('Email change request cancelled', 'success');
    } catch (err: unknown) {
      onToast(err instanceof ApiError ? err.message : 'Could not cancel request', 'error');
    }
  };

  return (
    <section className="ws-panel">
      <div className="ws-panel-header">
        <div>
          <h2>Registered Email &amp; Change Requests</h2>
          <p className="ws-muted" style={{ fontSize: 12, marginTop: 4 }}>
            Your registered email ({user?.email}) cannot be modified directly. Email changes require verifying the new address and approval from your institution administrator.
          </p>
        </div>
        <span className="ws-badge">
          {user?.email_verified !== false ? 'Verified' : 'Unverified'}
        </span>
      </div>

      {user?.institution_id ? (
        <div className="space-y-4">
          <form onSubmit={handleSubmit} className="ws-form">
            <div className="ws-form-row">
              <label>
                <span>Proposed New Email Address</span>
                <input
                  type="email"
                  required
                  placeholder="new.email@example.com"
                  value={proposedEmail}
                  onChange={(e) => setProposedEmail(e.target.value)}
                />
              </label>
              <label>
                <span>Reason (optional)</span>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="e.g. Updated official university email"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" disabled={submitting} className="ws-button primary">
                {submitting ? 'Submitting…' : 'Request email change'}
              </button>
            </div>
          </form>

          {loading ? (
            <p className="ws-muted" style={{ fontSize: 12 }}>Loading email change requests…</p>
          ) : requests.length > 0 ? (
            <div className="space-y-3 pt-2 border-t border-[var(--border-color)]">
              <h3 style={{ fontSize: 13, fontWeight: 600 }}>Request History</h3>
              {requests.map((req) => (
                <div
                  key={req.id}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ fontSize: 13 }}>
                      <strong>{req.current_email}</strong> → <strong>{req.proposed_email}</strong>
                    </div>
                    <span className="ws-badge accent" style={{ textTransform: 'capitalize' }}>
                      {req.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                  {req.reason && (
                    <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Reason: {req.reason}</p>
                  )}
                  {req.decision_reason && (
                    <p style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                      Administrator note: <strong>{req.decision_reason}</strong>
                    </p>
                  )}
                  {req.approvals && req.approvals.length > 1 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                      {req.approvals.map((a) => (
                        <span key={a.institution_id} className="ws-badge">
                          {a.institution_name || `Institution #${a.institution_id}`}: {a.status}
                        </span>
                      ))}
                    </div>
                  )}
                  {req.status === 'pending_verification' && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 4 }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="6-digit code"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        style={{ width: 140 }}
                      />
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={() => handleVerifyOtp(req.id)}
                        className="ws-button primary"
                      >
                        {verifying ? 'Verifying…' : 'Verify new email'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(req.id)}
                        className="ws-button"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  {req.status === 'pending_approval' && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        New email verified. Waiting for institution administrator approval.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCancel(req.id)}
                        className="ws-button"
                      >
                        Cancel request
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          Email changes are approved by institution administrators once your account is enrolled at a school or college.
        </p>
      )}
    </section>
  );
}
