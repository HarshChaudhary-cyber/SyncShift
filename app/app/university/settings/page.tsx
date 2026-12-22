'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUniversity } from '../layout';
import { api, InstitutionUpdatePayload } from '@/lib/api';
import { showSuccessToast, showErrorToast } from '@/lib/toast';
import { Cog6ToothIcon, ShieldCheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

export default function UniversitySettingsPage() {
  const { institution, isAdmin, refresh } = useUniversity();

  const [form, setForm] = useState<InstitutionUpdatePayload>({
    name: '',
    description: '',
    country: '',
    timezone: 'Europe/London',
    email_domain: '',
    email_registration_policy: 'approved_emails',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (institution) {
      setForm({
        name: institution.name || '',
        description: institution.description || '',
        country: institution.country || '',
        timezone: institution.timezone || 'Europe/London',
        email_domain: institution.email_domain || '',
        email_registration_policy:
          institution.email_registration_policy === 'institutional_domain_only'
            ? 'institutional_domain_only'
            : 'approved_emails',
      });
    }
  }, [institution]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution || !isAdmin) return;

    if (form.email_registration_policy === 'institutional_domain_only' && !(form.email_domain || '').trim()) {
      showErrorToast('Enter a valid Official Email Domain (e.g. university.edu) before enabling Official Institutional Email Only mode.');
      return;
    }

    try {
      setSaving(true);
      await api.updateInstitution(institution.id, form);
      await refresh();
      showSuccessToast('Institution settings updated successfully!');
    } catch (err: unknown) {
      showErrorToast(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (!institution) {
    return (
      <div className="py-20 text-center text-xs text-[var(--text-secondary)]">
        No institution loaded.
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="py-20 text-center text-xs text-red-500 font-medium">
        Administrator access required.
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <Cog6ToothIcon className="w-6 h-6 text-emerald-500 flex-shrink-0" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
              University Settings
            </h1>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Manage institutional identity, campus timezone, official email domain, and student email registration policy.
          </p>
        </div>
        <Link href="/university/admissions" className="btn btn-secondary btn-sm self-start sm:self-auto">
          Student Admissions &amp; CSV Import →
        </Link>
      </div>

      {/* Form */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Institution Name
              </label>
              <input
                type="text"
                required
                value={form.name || ''}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Institution Code
              </label>
              <input
                type="text"
                disabled
                value={institution.code}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-muted)] cursor-not-allowed font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Description / Bio
            </label>
            <textarea
              rows={3}
              value={form.description || ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Country
              </label>
              <input
                type="text"
                value={form.country || ''}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Campus Timezone
              </label>
              <input
                type="text"
                value={form.timezone || 'Europe/London'}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Official Institutional Email Domain
              </label>
              <input
                type="text"
                placeholder="e.g. university.edu"
                value={form.email_domain || ''}
                onChange={(e) => setForm({ ...form, email_domain: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Student Email Registration Policy */}
          <div className="pt-4 border-t border-[var(--border-color)] space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheckIcon className="w-5 h-5 text-emerald-500" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Student Email Registration Policy
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Students always require administrator approval before gaining portal access. Choose which email providers may be approved.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                className={`p-4 rounded-xl border cursor-pointer transition ${
                  form.email_registration_policy === 'approved_emails'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="email_registration_policy"
                    value="approved_emails"
                    checked={form.email_registration_policy === 'approved_emails'}
                    onChange={() => setForm({ ...form, email_registration_policy: 'approved_emails' })}
                    className="mt-1 accent-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      Option A: Approved email addresses (Recommended default)
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                      Allows both approved personal emails (Gmail, Outlook, etc.) and official university emails. Exact normalized email must be approved by an administrator.
                    </p>
                  </div>
                </div>
              </label>

              <label
                className={`p-4 rounded-xl border cursor-pointer transition ${
                  form.email_registration_policy === 'institutional_domain_only'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="email_registration_policy"
                    value="institutional_domain_only"
                    checked={form.email_registration_policy === 'institutional_domain_only'}
                    onChange={() => setForm({ ...form, email_registration_policy: 'institutional_domain_only' })}
                    className="mt-1 accent-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      Option B: Official institutional email only
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                      Allows only approved emails whose domain exact-matches your configured Official Institutional Email Domain above. Personal Gmail/Outlook addresses are rejected.
                    </p>
                  </div>
                </div>
              </label>
            </div>

            {form.email_registration_policy === 'institutional_domain_only' && !(form.email_domain || '').trim() && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-xs">
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Official Institutional Email Only requires an Official Email Domain above; otherwise student onboarding fails closed.
                </span>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-4 border-t border-[var(--border-color)]">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-md shadow-emerald-950/20 cursor-pointer"
            >
              {saving ? 'Saving changes…' : 'Save Institutional Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
