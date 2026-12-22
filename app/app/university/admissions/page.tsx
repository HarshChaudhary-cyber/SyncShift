'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircleIcon,
  DocumentArrowDownIcon,
  DocumentArrowUpIcon,
  EnvelopeIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
  UserPlusIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useUniversity } from '../layout';
import {
  AccessRequestRecord,
  AdminEmailChangeRequestRecord,
  api,
  ApiError,
  ApprovedEmailRecord,
  CsvImportRowInput,
  CsvImportSummary,
  CsvPreviewResponse,
} from '@/lib/api';
import { showErrorToast, showSuccessToast } from '@/lib/toast';
import Modal from '@/components/unified/Modal';

type AdmissionsTab = 'roster' | 'csv' | 'access_requests' | 'email_changes';

interface EditablePreviewRow extends CsvImportRowInput {
  row_number: number;
  status: string;
  errors: string[];
}

export default function UniversityAdmissionsPage() {
  const { institution, isAdmin } = useUniversity();
  const [activeTab, setActiveTab] = useState<AdmissionsTab>('roster');

  // Approved Roster State
  const [approvedList, setApprovedList] = useState<ApprovedEmailRecord[]>([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterStatusFilter, setRosterStatusFilter] = useState('');
  const [loadingRoster, setLoadingRoster] = useState(false);

  // Add Single Approved Email Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'student' | 'professor'>('student');
  const [newStudentNumber, setNewStudentNumber] = useState('');
  const [newProgram, setNewProgram] = useState('');
  const [newYear, setNewYear] = useState('');
  const [addingRecord, setAddingRecord] = useState(false);

  // CSV Bulk Import State
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResponse | null>(null);
  const [editableRows, setEditableRows] = useState<EditablePreviewRow[]>([]);
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvCommitting, setCsvCommitting] = useState(false);
  const [csvSummary, setCsvSummary] = useState<CsvImportSummary | null>(null);

  // Access Requests State
  const [accessRequests, setAccessRequests] = useState<AccessRequestRecord[]>([]);
  const [loadingAccessRequests, setLoadingAccessRequests] = useState(false);

  // Email Change Requests State
  const [emailChangeRequests, setEmailChangeRequests] = useState<AdminEmailChangeRequestRecord[]>([]);
  const [emailChangeFilter, setEmailChangeFilter] = useState<'pending' | 'decided' | 'all'>('all');
  const [loadingEmailChanges, setLoadingEmailChanges] = useState(false);

  // Decision Modal (for Access Requests & Email Change Requests)
  const [decisionModal, setDecisionModal] = useState<{
    kind: 'access' | 'email_change';
    id: number;
    decision: 'approve' | 'reject';
    label: string;
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const loadRoster = useCallback(async () => {
    if (!institution || !isAdmin) return;
    setLoadingRoster(true);
    try {
      const list = await api.getApprovedEmails(
        institution.id,
        rosterSearch.trim() || undefined,
        rosterStatusFilter || undefined
      );
      setApprovedList(list);
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to load approved emails');
    } finally {
      setLoadingRoster(false);
    }
  }, [institution, isAdmin, rosterSearch, rosterStatusFilter]);

  const loadAccessRequests = useCallback(async () => {
    if (!institution || !isAdmin) return;
    setLoadingAccessRequests(true);
    try {
      const list = await api.getAccessRequests(institution.id);
      setAccessRequests(list);
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to load access requests');
    } finally {
      setLoadingAccessRequests(false);
    }
  }, [institution, isAdmin]);

  const loadEmailChanges = useCallback(async () => {
    if (!institution || !isAdmin) return;
    setLoadingEmailChanges(true);
    try {
      const list = await api.getAdminEmailChangeRequests(
        institution.id,
        emailChangeFilter === 'all' ? undefined : emailChangeFilter
      );
      setEmailChangeRequests(list);
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to load email change requests');
    } finally {
      setLoadingEmailChanges(false);
    }
  }, [institution, isAdmin, emailChangeFilter]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    void loadAccessRequests();
  }, [loadAccessRequests]);

  useEffect(() => {
    void loadEmailChanges();
  }, [loadEmailChanges]);

  const pendingAccessCount = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending').length,
    [accessRequests]
  );
  const pendingEmailChangeCount = useMemo(
    () => emailChangeRequests.filter((r) => r.approval_status === 'pending').length,
    [emailChangeRequests]
  );

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution) return;
    setAddingRecord(true);
    try {
      await api.createApprovedEmail(institution.id, {
        email: newEmail.trim().toLowerCase(),
        approved_role: newRole,
        student_number: newStudentNumber.trim() || undefined,
        program: newProgram.trim() || undefined,
        year_of_study: newYear ? Number(newYear) : undefined,
      });
      showSuccessToast(`Approved ${newEmail.trim().toLowerCase()} for ${institution.name}`);
      setAddModalOpen(false);
      setNewEmail('');
      setNewStudentNumber('');
      setNewProgram('');
      setNewYear('');
      await loadRoster();
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Could not add approved email');
    } finally {
      setAddingRecord(false);
    }
  };

  const handleToggleRevoke = async (rec: ApprovedEmailRecord) => {
    if (!institution) return;
    const nextStatus = rec.status === 'revoked' ? 'approved' : 'revoked';
    try {
      await api.updateApprovedEmail(institution.id, rec.id, { status: nextStatus });
      showSuccessToast(
        nextStatus === 'revoked' ? `Revoked access for ${rec.email}` : `Re-approved ${rec.email}`
      );
      await loadRoster();
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to update status');
    }
  };

  const handleDeleteApproved = async (rec: ApprovedEmailRecord) => {
    if (!institution) return;
    try {
      await api.deleteApprovedEmail(institution.id, rec.id);
      showSuccessToast(`Removed ${rec.email} from approved list`);
      await loadRoster();
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to remove record');
    }
  };

  const handleDownloadTemplate = async () => {
    if (!institution) return;
    try {
      const csvText = await api.downloadApprovedEmailsCsvTemplate(institution.id);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'syncshift-student-import-template.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to download template');
    }
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !institution) return;
    setCsvUploading(true);
    setCsvSummary(null);
    try {
      const preview = await api.previewApprovedEmailsCsv(institution.id, file);
      setCsvPreview(preview);
      setEditableRows(
        preview.rows.map((r) => ({
          row_number: r.row_number,
          email: r.email,
          student_number: r.student_number || '',
          program: r.program || '',
          year_of_study: r.year_of_study ?? undefined,
          status: r.status,
          errors: r.errors,
        }))
      );
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Failed to parse CSV file');
    } finally {
      setCsvUploading(false);
      e.target.value = '';
    }
  };

  const handleRemovePreviewRow = (rowNum: number) => {
    setEditableRows((prev) => prev.filter((r) => r.row_number !== rowNum));
  };

  const handleEditPreviewRow = (rowNum: number, field: keyof EditablePreviewRow, val: string) => {
    setEditableRows((prev) =>
      prev.map((r) => {
        if (r.row_number !== rowNum) return r;
        if (field === 'year_of_study') {
          return { ...r, year_of_study: val ? Number(val) : undefined };
        }
        return { ...r, [field]: val };
      })
    );
  };

  const handleConfirmCsvImport = async () => {
    if (!institution || editableRows.length === 0) return;
    setCsvCommitting(true);
    try {
      const payloadRows: CsvImportRowInput[] = editableRows.map((r) => ({
        email: r.email.trim(),
        student_number: r.student_number?.trim() || null,
        program: r.program?.trim() || null,
        year_of_study: r.year_of_study || null,
      }));
      const summary = await api.importApprovedEmailsRows(institution.id, payloadRows);
      setCsvSummary(summary);
      setCsvPreview(null);
      setEditableRows([]);
      showSuccessToast(
        `Imported ${summary.imported_count} student(s) (${summary.skipped_existing_count} already approved).`
      );
      await loadRoster();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.details && typeof err.details === 'object' && 'preview' in err.details) {
        const latestPreview = (err.details as { preview: CsvPreviewResponse }).preview;
        setCsvPreview(latestPreview);
        setEditableRows(
          latestPreview.rows.map((r) => ({
            row_number: r.row_number,
            email: r.email,
            student_number: r.student_number || '',
            program: r.program || '',
            year_of_study: r.year_of_study ?? undefined,
            status: r.status,
            errors: r.errors,
          }))
        );
      }
      showErrorToast(err instanceof ApiError ? err.message : 'CSV import failed validation');
    } finally {
      setCsvCommitting(false);
    }
  };

  const handleConfirmDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution || !decisionModal) return;
    setSubmittingDecision(true);
    try {
      if (decisionModal.kind === 'access') {
        await api.decideAccessRequest(
          institution.id,
          decisionModal.id,
          decisionModal.decision,
          decisionReason.trim() || undefined
        );
        showSuccessToast(
          decisionModal.decision === 'approve'
            ? 'Access request approved and student added to approved list.'
            : 'Access request rejected.'
        );
        await Promise.all([loadAccessRequests(), loadRoster()]);
      } else {
        await api.decideEmailChangeRequest(
          institution.id,
          decisionModal.id,
          decisionModal.decision,
          decisionReason.trim() || undefined
        );
        showSuccessToast(
          decisionModal.decision === 'approve'
            ? 'Email change decision recorded.'
            : 'Email change request rejected.'
        );
        await Promise.all([loadEmailChanges(), loadRoster()]);
      }
      setDecisionModal(null);
      setDecisionReason('');
    } catch (err: unknown) {
      showErrorToast(err instanceof ApiError ? err.message : 'Unable to process decision');
    } finally {
      setSubmittingDecision(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="text-center py-16 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)]">
        <LockClosedIcon className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-2" aria-hidden="true" />
        <h3 className="text-base font-bold text-[var(--text-primary)]">Restricted Access</h3>
        <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-sm mx-auto">
          Student admissions, CSV roster import, and email-change approvals are restricted to institution administrators.
        </p>
      </div>
    );
  }

  const policyLabel =
    institution?.email_registration_policy === 'institutional_domain_only'
      ? `Option B · Official domain only (@${institution.email_domain || 'unconfigured'})`
      : 'Option A · Approved email addresses (personal & institutional)';

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="w-6 h-6 text-emerald-500 shrink-0" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
              Student Admissions &amp; Email Governance
            </h1>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Approve student email addresses, import CSV rosters, review access requests, and approve registered email changes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/university/settings" className="btn btn-secondary btn-sm">
            Policy: {policyLabel}
          </Link>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="btn btn-primary btn-sm"
          >
            <PlusIcon className="w-4 h-4" aria-hidden="true" />
            <span>Approve Student Email</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-color)] pb-2" role="tablist">
        {[
          { key: 'roster' as const, label: `Approved Roster (${approvedList.length})` },
          { key: 'csv' as const, label: 'CSV Bulk Import' },
          {
            key: 'access_requests' as const,
            label: `Access Requests${pendingAccessCount > 0 ? ` (${pendingAccessCount} pending)` : ''}`,
          },
          {
            key: 'email_changes' as const,
            label: `Email Change Requests${pendingEmailChangeCount > 0 ? ` (${pendingEmailChangeCount} pending)` : ''}`,
          },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
              activeTab === tab.key
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: APPROVED ROSTER */}
      {activeTab === 'roster' && (
        <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm">
          <div className="p-5 border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <MagnifyingGlassIcon
                className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search email, student number, or program..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-[var(--text-primary)]"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={rosterStatusFilter}
                onChange={(e) => setRosterStatusFilter(e.target.value)}
                aria-label="Filter approved records by status"
                className="px-3 py-2 text-xs rounded-xl bg-[var(--bg-input)] border border-[var(--border-color)] text-[var(--text-primary)]"
              >
                <option value="">All statuses</option>
                <option value="approved">Approved (pending login)</option>
                <option value="active">Active (activated)</option>
                <option value="revoked">Revoked</option>
              </select>
            </div>
          </div>

          {loadingRoster ? (
            <div className="p-10 text-center text-xs text-[var(--text-secondary)]">Loading approved roster…</div>
          ) : approvedList.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <UserPlusIcon className="w-10 h-10 text-[var(--text-muted)] mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">No approved student email records yet</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Add student emails individually or upload a CSV roster to authorize passwordless sign-in.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Approved student email records">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-color)] text-[var(--text-muted)] uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Student #</th>
                    <th className="py-3 px-4">Program / Year</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)] text-[var(--text-primary)]">
                  {approvedList.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[var(--bg-hover)]/40">
                      <td className="py-3 px-4 font-mono font-medium">{rec.email}</td>
                      <td className="py-3 px-4 capitalize">{rec.approved_role}</td>
                      <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{rec.student_number || '—'}</td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">
                        {rec.program || '—'}
                        {rec.year_of_study ? ` · Yr ${rec.year_of_study}` : ''}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                            rec.status === 'active'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : rec.status === 'revoked'
                              ? 'bg-rose-500/15 text-rose-500'
                              : 'bg-indigo-500/15 text-indigo-400'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-muted)]">{rec.source.replaceAll('_', ' ')}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleRevoke(rec)}
                            className="font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                          >
                            {rec.status === 'revoked' ? 'Re-approve' : 'Revoke'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${rec.email}`}
                            onClick={() => handleDeleteApproved(rec)}
                            className="text-rose-500 hover:text-rose-400 cursor-pointer p-1"
                          >
                            <TrashIcon className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: CSV BULK IMPORT */}
      {activeTab === 'csv' && (
        <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Bulk Student CSV Import</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Required column: <code className="font-mono">email</code>. Optional: <code className="font-mono">student_number</code>, <code className="font-mono">program</code>, <code className="font-mono">year_of_study</code>. All rows are bound to {institution?.name} as <code className="font-mono">student</code>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleDownloadTemplate} className="btn btn-secondary btn-sm">
                <DocumentArrowDownIcon className="w-4 h-4" aria-hidden="true" />
                <span>Download CSV Template</span>
              </button>
              <label className="btn btn-primary btn-sm cursor-pointer">
                <DocumentArrowUpIcon className="w-4 h-4" aria-hidden="true" />
                <span>{csvUploading ? 'Validating…' : 'Upload CSV File'}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileSelected}
                  disabled={csvUploading}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {csvSummary && (
            <div className="flex items-start gap-2.5 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-300">
              <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">CSV import completed</p>
                <p className="mt-0.5">
                  Imported {csvSummary.imported_count} new approved student(s). Skipped {csvSummary.skipped_existing_count} already approved record(s). Total processed: {csvSummary.total_processed}.
                </p>
              </div>
            </div>
          )}

          {csvPreview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <div className="text-[var(--text-secondary)]">Valid New Rows</div>
                  <div className="text-lg font-bold text-emerald-500">{csvPreview.valid_count}</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                  <div className="text-[var(--text-secondary)]">Invalid Rows</div>
                  <div className="text-lg font-bold text-rose-500">{csvPreview.invalid_count}</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <div className="text-[var(--text-secondary)]">Duplicates in CSV</div>
                  <div className="text-lg font-bold text-amber-500">{csvPreview.duplicate_count}</div>
                </div>
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                  <div className="text-[var(--text-secondary)]">Already Approved</div>
                  <div className="text-lg font-bold text-indigo-400">{csvPreview.already_approved_count}</div>
                </div>
              </div>

              {(csvPreview.invalid_count > 0 || csvPreview.duplicate_count > 0) && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
                  <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Correct invalid fields inline or remove invalid/duplicate rows below before confirming the transactional import.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto border border-[var(--border-color)] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-color)] text-[var(--text-muted)] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Student #</th>
                      <th className="py-2.5 px-3">Program</th>
                      <th className="py-2.5 px-3">Year</th>
                      <th className="py-2.5 px-3">Validation</th>
                      <th className="py-2.5 px-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {editableRows.map((row) => (
                      <tr key={row.row_number} className={row.errors.length > 0 ? 'bg-rose-500/5' : ''}>
                        <td className="py-2 px-3 font-mono text-[var(--text-muted)]">{row.row_number}</td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.email}
                            onChange={(e) => handleEditPreviewRow(row.row_number, 'email', e.target.value)}
                            className="w-full min-w-[180px] px-2 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-xs font-mono"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.student_number || ''}
                            onChange={(e) => handleEditPreviewRow(row.row_number, 'student_number', e.target.value)}
                            className="w-full min-w-[100px] px-2 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-xs font-mono"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.program || ''}
                            onChange={(e) => handleEditPreviewRow(row.row_number, 'program', e.target.value)}
                            className="w-full min-w-[130px] px-2 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={row.year_of_study ?? ''}
                            onChange={(e) => handleEditPreviewRow(row.row_number, 'year_of_study', e.target.value)}
                            className="w-16 px-2 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          {row.errors.length > 0 ? (
                            <span className="text-rose-500 font-medium">{row.errors.join(' ')}</span>
                          ) : (
                            <span className="text-emerald-500 font-semibold capitalize">
                              {row.status.replaceAll('_', ' ')}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewRow(row.row_number)}
                            aria-label={`Remove row ${row.row_number}`}
                            className="text-rose-500 hover:text-rose-400 cursor-pointer p-1"
                          >
                            <XMarkIcon className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setCsvPreview(null);
                    setEditableRows([]);
                  }}
                  className="btn btn-secondary btn-sm"
                >
                  Discard Preview
                </button>
                <button
                  type="button"
                  disabled={csvCommitting || editableRows.length === 0}
                  onClick={handleConfirmCsvImport}
                  className="btn btn-primary btn-sm"
                >
                  {csvCommitting ? 'Importing…' : `Confirm Import (${editableRows.length} rows)`}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: ACCESS REQUESTS */}
      {activeTab === 'access_requests' && (
        <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm">
          {loadingAccessRequests ? (
            <div className="p-10 text-center text-xs text-[var(--text-secondary)]">Loading access requests…</div>
          ) : accessRequests.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <EnvelopeIcon className="w-10 h-10 text-[var(--text-muted)] mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">No student access requests</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Unapproved students who submit the Request Access form appear here for review.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Student access requests">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-color)] text-[var(--text-muted)] uppercase">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Student # / Program</th>
                    <th className="py-3 px-4">Note</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Submitted</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {accessRequests.map((req) => (
                    <tr key={req.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--text-primary)]">{req.full_name || 'Student'}</div>
                        <div className="font-mono text-[var(--text-secondary)]">{req.email}</div>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">
                        {req.student_number || '—'} · {req.program || '—'}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)] max-w-xs truncate">{req.note || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : req.status === 'rejected'
                              ? 'bg-rose-500/15 text-rose-500'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-muted)]">
                        {new Date(req.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {req.status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionReason('');
                                setDecisionModal({
                                  kind: 'access',
                                  id: req.id,
                                  decision: 'approve',
                                  label: `Approve access for ${req.email}`,
                                });
                              }}
                              className="font-semibold text-emerald-500 hover:underline cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionReason('');
                                setDecisionModal({
                                  kind: 'access',
                                  id: req.id,
                                  decision: 'reject',
                                  label: `Reject access for ${req.email}`,
                                });
                              }}
                              className="font-semibold text-rose-500 hover:underline cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)]">{req.decision_reason || 'Decided'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: EMAIL CHANGE REQUESTS */}
      {activeTab === 'email_changes' && (
        <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm">
          <div className="p-5 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Email Change Requests</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Students cannot directly edit their registered email. Only verified new email addresses can be approved.
              </p>
            </div>
            <div className="flex gap-2">
              {(['all', 'pending', 'decided'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setEmailChangeFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    emailChangeFilter === f
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {loadingEmailChanges ? (
            <div className="p-10 text-center text-xs text-[var(--text-secondary)]">Loading email change requests…</div>
          ) : emailChangeRequests.length === 0 ? (
            <div className="p-10 text-center text-xs text-[var(--text-secondary)]">
              No email change requests match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Email change requests">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-color)] text-[var(--text-muted)] uppercase">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Current → Proposed Email</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Requested</th>
                    <th className="py-3 px-4 text-right">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {emailChangeRequests.map((req) => (
                    <tr key={req.approval_id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {req.user_name || `User #${req.user_id}`}
                        </div>
                        {req.reason && <div className="text-[11px] text-[var(--text-muted)]">{req.reason}</div>}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        <div className="text-[var(--text-secondary)]">{req.current_email}</div>
                        <div className="text-[var(--text-primary)] font-semibold">→ {req.proposed_email}</div>
                        {req.total_institutions_required > 1 && (
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 font-sans">
                            Multi-institution: {req.approved_institutions_count}/{req.total_institutions_required} approved
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            req.new_email_verified
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          {req.new_email_verified ? 'New email verified' : 'Awaiting verification'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize bg-[var(--bg-secondary)]">
                          {req.approval_status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-muted)]">
                        {new Date(req.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {req.approval_status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!req.new_email_verified}
                              title={
                                req.new_email_verified
                                  ? 'Approve email change'
                                  : 'Student must verify ownership of the new email first'
                              }
                              onClick={() => {
                                setDecisionReason('');
                                setDecisionModal({
                                  kind: 'email_change',
                                  id: req.request_id,
                                  decision: 'approve',
                                  label: `Approve changing ${req.current_email} to ${req.proposed_email}`,
                                });
                              }}
                              className="font-semibold text-emerald-500 hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionReason('');
                                setDecisionModal({
                                  kind: 'email_change',
                                  id: req.request_id,
                                  decision: 'reject',
                                  label: `Reject changing ${req.current_email} to ${req.proposed_email}`,
                                });
                              }}
                              className="font-semibold text-rose-500 hover:underline cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)]">{req.decision_reason || 'Recorded'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Modal: Approve Single Email */}
      {addModalOpen && (
        <Modal title="Approve Student / Faculty Email" onClose={() => setAddModalOpen(false)}>
          <form onSubmit={handleAddSingle} className="ws-form">
            <label>
              <span>Email Address *</span>
              <input
                type="email"
                required
                placeholder="student@gmail.com or student@university.edu"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </label>
            <label>
              <span>Approved Institutional Role</span>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'student' | 'professor')}
              >
                <option value="student">Student</option>
                <option value="professor">Professor</option>
              </select>
            </label>
            {newRole === 'student' && (
              <>
                <label>
                  <span>Student Number (optional)</span>
                  <input
                    type="text"
                    placeholder="e.g. 2026001"
                    value={newStudentNumber}
                    onChange={(e) => setNewStudentNumber(e.target.value)}
                  />
                </label>
                <div className="ws-form-row">
                  <label>
                    <span>Program (optional)</span>
                    <input
                      type="text"
                      placeholder="Computer Science"
                      value={newProgram}
                      onChange={(e) => setNewProgram(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Year of Study (optional)</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      placeholder="1"
                      value={newYear}
                      onChange={(e) => setNewYear(e.target.value)}
                    />
                  </label>
                </div>
              </>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddModalOpen(false)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <button type="submit" disabled={addingRecord} className="btn btn-primary btn-sm">
                {addingRecord ? 'Saving…' : 'Approve Email'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Decision Reason */}
      {decisionModal && (
        <Modal
          title={decisionModal.decision === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
          onClose={() => setDecisionModal(null)}
        >
          <form onSubmit={handleConfirmDecision} className="ws-form">
            <p className="text-xs text-[var(--text-secondary)]">{decisionModal.label}</p>
            <label>
              <span>Decision Reason (optional)</span>
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Optional note recorded in audit logs and visible to the student"
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDecisionModal(null)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingDecision}
                className={`btn btn-sm ${
                  decisionModal.decision === 'approve' ? 'btn-primary' : 'bg-rose-600 text-white hover:bg-rose-500'
                }`}
              >
                {submittingDecision
                  ? 'Processing…'
                  : decisionModal.decision === 'approve'
                  ? 'Confirm Approval'
                  : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
