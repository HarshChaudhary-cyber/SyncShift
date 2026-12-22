'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  UsersIcon,
  AcademicCapIcon,
  BuildingLibraryIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  ClipboardDocumentListIcon,
} from '@heroicons/react/24/outline';
import { useAuthContext } from '@/context/AuthContext';
import { academicRequest, api, AcademicSection, Department } from '@/lib/api';
import { PageHeader, StatCard, EmptyState, ListSkeleton } from '@/components/ui';
import Modal from './Modal';

type Member = {
  id: number;
  name: string;
  email: string;
  role: string;
  status: string;
};

type UsersResponse = {
  total: number;
  page: number;
  students: number;
  professors: number;
  users: Member[];
};

type HistoryItem = {
  id: number;
  action: string;
  detail: string;
  created_at: string;
  actor_id: number;
};

export default function AdminArea() {
  const { user, refreshUser } = useAuthContext();
  const id = user?.institution_id;
  const allowed = user?.institution_role === 'super_admin';

  const [data, setData] = useState<UsersResponse>();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<'invite' | 'member' | 'academic' | 'assign' | null>(null);
  const [selected, setSelected] = useState<Member>();
  const [role, setRole] = useState('student');
  const [status, setStatus] = useState('active');
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');

  const [sections, setSections] = useState<AcademicSection[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [section, setSection] = useState('');
  const [active, setActive] = useState(true);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [logs, setLogs] = useState<HistoryItem[]>([]);
  const [auditPage, setAuditPage] = useState(1);

  const load = useCallback(async () => {
    if (!allowed || !id) return;
    try {
      const [d, s, dp, l] = await Promise.all([
        academicRequest<UsersResponse>(`/academic-admin/${id}/users?q=${encodeURIComponent(q)}&page=${page}`),
        api.getSections(id),
        api.getDepartments(id),
        academicRequest<HistoryItem[]>(`/academic-admin/${id}/history?page=${auditPage}`),
      ]);
      setData(d);
      setSections(s);
      setDepartments(dp);
      setLogs(l);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Could not load administration workspace.');
    }
  }, [id, allowed, q, page, auditPage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'invite') {
        const r = await academicRequest<{ token: string }>(`/academic-admin/${id}/invitations`, 'POST', {
          email,
          role,
        });
        setLink(`${window.location.origin}/invitation?token=${encodeURIComponent(r.token)}`);
      } else if (mode === 'member') {
        await academicRequest(`/academic-admin/${id}/users/${selected?.id}`, 'PATCH', { role, status });
        setMode(null);
        await refreshUser();
      } else if (mode === 'assign') {
        await academicRequest(`/academic-admin/${id}/assignments`, 'POST', {
          user_id: selected?.id,
          section_id: Number(section),
          active,
        });
        setMode(null);
      } else {
        const body: Record<string, unknown> = { ...fields };
        for (const k of ['department_id', 'year_of_study']) {
          if (k in body) body[k] = body[k] ? Number(body[k]) : null;
        }
        await academicRequest(`/academic-admin/${id}/users/${selected?.id}/academic`, 'PATCH', body);
        setMode(null);
      }
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <EmptyState
          icon={BuildingLibraryIcon}
          title="Administration access required"
          description="This portal area is available exclusively to verified university super administrators."
          actionLabel="Return to dashboard"
          actionHref="/dashboard"
        />
      </div>
    );
  }

  const quickLinks = [
    ['Members & Roles', '/university/members'],
    ['Admissions, CSV & Email Changes', '/university/admissions'],
    ['Faculty Directory', '/university/faculty'],
    ['Departments', '/university/departments'],
    ['Courses & Credits', '/university/courses'],
    ['Sections & Assignments', '/university/sections'],
    ['Academic Terms', '/university/terms'],
    ['University Timetables', '/university/timetables'],
    ['Rooms & Venues', '/university/rooms'],
    ['Institutional Settings', '/university/settings'],
    ['Audit History', '/university/audit-logs'],
    ['Teaching Load Analytics', '/university/analytics'],
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      <PageHeader
        eyebrow="Super Admin · Institutional Governance"
        title="University Administration"
        description="Manage institutional memberships, academic structure, and invitations. Private student work shifts and tasks remain hidden."
        actions={
          <>
            <Link href="/university/timetables" className="btn btn-secondary btn-sm">
              Timetables
            </Link>
            <button
              type="button"
              onClick={() => {
                setMode('invite');
                setRole('student');
                setEmail('');
                setLink('');
              }}
              className="btn btn-primary btn-sm"
            >
              <PlusIcon className="w-4 h-4" aria-hidden="true" />
              <span>Invite user</span>
            </button>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="btn btn-secondary btn-sm">
            Retry
          </button>
        </div>
      )}

      {/* Navigation Shortcuts */}
      <nav aria-label="Academic administration modules" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {quickLinks.map(([name, href]) => (
          <Link
            key={href}
            href={href}
            className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--brand-accent)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between transition-colors shadow-xs"
          >
            <span className="truncate">{name}</span>
            <span className="text-[var(--brand-accent)] shrink-0 ml-2">→</span>
          </Link>
        ))}
      </nav>

      {data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard label="Active Students" value={data.students} icon={UsersIcon} tone="indigo" />
            <StatCard label="Active Professors" value={data.professors} icon={AcademicCapIcon} tone="teal" />
            <StatCard
              label="Matching Accounts"
              value={data.total}
              icon={ClipboardDocumentListIcon}
              tone="neutral"
            />
          </div>

          {/* User Directory Table */}
          <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-sm overflow-hidden">
            <div className="p-5 border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">Institutional Directory</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Search, update membership roles, edit academic records, and assign sections.
                </p>
              </div>
              <label className="relative w-full sm:w-72 block">
                <span className="sr-only">Search university users</span>
                <MagnifyingGlassIcon
                  className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by name or email..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-[var(--text-primary)]"
                />
              </label>
            </div>

            <div className="ws-scroll" tabIndex={0} role="region" aria-label="Scrollable directory table">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th className="pl-5">User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="pr-5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--bg-hover)]/50 transition-colors">
                      <td className="pl-5">
                        <div className="font-semibold text-[var(--text-primary)]">{m.name || 'Unnamed account'}</div>
                        <div className="text-xs text-[var(--text-secondary)]">{m.email}</div>
                      </td>
                      <td>
                        <span className="badge badge-primary capitalize">{m.role.replaceAll('_', ' ')}</span>
                      </td>
                      <td>
                        <span className={`badge ${m.status === 'active' ? 'badge-emerald' : 'badge-amber'} capitalize`}>
                          {m.status}
                        </span>
                      </td>
                      <td className="pr-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="text-xs font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                            onClick={() => {
                              setSelected(m);
                              setRole(m.role === 'faculty' ? 'professor' : m.role);
                              setStatus(m.status);
                              setMode('member');
                            }}
                          >
                            Role &amp; access
                          </button>
                          {['student', 'professor', 'faculty'].includes(m.role) && (
                            <>
                              <button
                                type="button"
                                className="text-xs font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                                onClick={() => {
                                  setSelected(m);
                                  setFields({});
                                  setMode('academic');
                                  academicRequest<Record<string, unknown>>(
                                    `/academic-admin/${id}/users/${m.id}/academic`
                                  )
                                    .then((d) =>
                                      setFields(
                                        Object.fromEntries(
                                          Object.entries(d).map(([k, v]) => [k, v == null ? '' : String(v)])
                                        )
                                      )
                                    )
                                    .catch((err) => setError(err.message));
                                }}
                              >
                                Academic record
                              </button>
                              <button
                                type="button"
                                className="text-xs font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
                                onClick={() => {
                                  setSelected(m);
                                  setSection('');
                                  setActive(true);
                                  setMode('assign');
                                }}
                              >
                                Assign
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!data.users.length && (
              <div className="p-6">
                <EmptyState
                  icon={UsersIcon}
                  title="No matching university accounts"
                  description="Try clearing or refining your search filter."
                />
              </div>
            )}

            <div className="px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between text-xs">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous page
              </button>
              <span className="font-medium text-[var(--text-secondary)]">Page {page}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page * 20 >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next page
              </button>
            </div>
          </section>

          {/* Audit History */}
          <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">Academic Audit History</h2>
                <p className="text-xs text-[var(--text-secondary)]">Recent institutional configuration and access events</p>
              </div>
              <Link href="/university/audit-logs" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                Full audit log →
              </Link>
            </div>

            {!logs.length ? (
              <p className="text-xs text-[var(--text-muted)] py-4">No recorded changes on this page.</p>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {logs.map((l) => (
                  <div key={l.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <strong className="text-xs font-semibold text-[var(--text-primary)] capitalize">
                        {l.action.replaceAll('_', ' ')}
                      </strong>
                      <p className="text-xs text-[var(--text-secondary)]">{l.detail}</p>
                    </div>
                    <small className="text-[11px] text-[var(--text-muted)] shrink-0">
                      {l.created_at} · Actor #{l.actor_id}
                    </small>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={auditPage === 1}
                onClick={() => setAuditPage(auditPage - 1)}
              >
                Newer history
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={logs.length < 30}
                onClick={() => setAuditPage(auditPage + 1)}
              >
                Older history
              </button>
            </div>
          </section>
        </>
      ) : (
        <ListSkeleton rows={5} />
      )}

      {mode && (
        <Modal
          title={mode === 'invite' ? 'Invite university user' : `${selected?.name || selected?.email} · ${mode}`}
          onClose={() => setMode(null)}
        >
          <form className="ws-form" onSubmit={submit}>
            {(mode === 'invite' || mode === 'member') && (
              <>
                <label>
                  Role
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="student">Student</option>
                    <option value="professor">Professor</option>
                    {mode === 'member' && <option value="super_admin">Super admin</option>}
                  </select>
                </label>
                {mode === 'invite' ? (
                  <>
                    <label>
                      Email
                      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    </label>
                    <p className="ws-muted text-xs">
                      The user registers or signs in with this email and accepts the one-time invitation. No password is issued.
                    </p>
                    {link && (
                      <label>
                        Share this invitation privately
                        <textarea readOnly value={link} onFocus={(e) => e.target.select()} />
                      </label>
                    )}
                  </>
                ) : (
                  <label>
                    University access
                    <select value={status} onChange={(e) => setStatus(e.target.value)}>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </label>
                )}
              </>
            )}

            {mode === 'assign' && (
              <>
                <label>
                  Section
                  <select required value={section} onChange={(e) => setSection(e.target.value)}>
                    <option value="">Select section</option>
                    {sections.map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.section_code} · {s.course_name || s.course_id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ws-check">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                  <span>Active assignment (uncheck to remove)</span>
                </label>
              </>
            )}

            {mode === 'academic' && (
              <>
                <p className="ws-muted text-xs">Only edited fields will change. Existing values remain intact.</p>
                <label>
                  Department
                  <select
                    value={fields.department_id || ''}
                    onChange={(e) => setFields({ ...fields, department_id: e.target.value })}
                  >
                    <option value="" disabled>
                      Select department to update
                    </option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                {(selected?.role === 'student'
                  ? ['student_number', 'program', 'year_of_study']
                  : ['employee_code', 'title']
                ).map((k) => (
                  <label key={k}>
                    {k.replaceAll('_', ' ')}
                    <input
                      value={fields[k] || ''}
                      onChange={(e) => setFields({ ...fields, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </>
            )}

            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary btn-md" disabled={busy}>
              {busy ? 'Saving…' : mode === 'invite' ? 'Create invitation' : 'Save changes'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
