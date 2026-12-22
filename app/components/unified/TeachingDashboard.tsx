'use client';

import { useEffect, useState, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AcademicCapIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  ClipboardDocumentListIcon,
  BookOpenIcon,
  BellIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { academicRequest, api, StudyTask } from '@/lib/api';
import { Teaching, Lecture } from '@/lib/academic';
import { useAuthContext } from '@/context/AuthContext';
import { formatTimeDisplay } from '@/lib/preferences';
import { PageHeader, StatCard, EmptyState, CardSkeleton, ListSkeleton } from '@/components/ui';

export default function TeachingDashboard() {
  const { user } = useAuthContext();
  const [data, setData] = useState<Teaching>();
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [d, t] = await Promise.all([
        academicRequest<Teaching>('/academic/teaching'),
        api.getTasks(),
      ]);
      setData(d);
      setTasks(t);
      setError('');
    } catch (e) {
      setError((e as Error).message || 'Could not load teaching schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [load]);

  const pendingTasks = tasks
    .filter((t) => !['done', 'completed'].includes(t.status))
    .slice(0, 6);

  const renderSessions = (sessions: Lecture[], emptyTitle: string, emptyDesc: string) => {
    if (!sessions.length) {
      return (
        <EmptyState
          icon={CalendarDaysIcon}
          title={emptyTitle}
          description={emptyDesc}
          actionLabel="Manage classes"
          actionHref="/classes"
        />
      );
    }

    return (
      <div className="space-y-2.5">
        {sessions.map((s) => (
          <Link
            key={`${s.class_id}-${s.event_key}-${s.date}`}
            href={`/classes/${s.class_id}`}
            className="rounded-lg border border-[var(--border-color)] border-l-4 border-l-[var(--accent-teal)] bg-[var(--bg-primary)] hover:bg-[var(--bg-hover)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{s.title}</h3>
                <span className="badge badge-primary capitalize">{s.status}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {s.date} · {s.class_name}
              </p>
            </div>
            <div className="text-xs font-semibold text-[var(--text-primary)] shrink-0">
              {formatTimeDisplay(s.start_time, user?.time_format)} –{' '}
              {formatTimeDisplay(s.end_time, user?.time_format)}
            </div>
          </Link>
        ))}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      <PageHeader
        eyebrow="Professor Workspace"
        title="Teaching Schedule & Sections"
        description={
          data
            ? `${data.today} · ${data.timezone} · Completion records are maintained by assigned faculty.`
            : 'View assigned lectures, section announcements, and private preparation tasks.'
        }
        actions={
          <>
            <Link href="/calendar" className="btn btn-secondary btn-sm">
              <CalendarDaysIcon className="w-4 h-4" aria-hidden="true" />
              <span>My Calendar</span>
            </Link>
            <Link href="/classes" className="btn btn-primary btn-sm">
              <AcademicCapIcon className="w-4 h-4" aria-hidden="true" />
              <span>Manage Classes</span>
            </Link>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-sm font-medium">{error}</span>
          <button type="button" onClick={() => void load()} className="btn btn-secondary btn-sm">
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-6">
          <CardSkeleton count={4} />
          <ListSkeleton rows={4} />
        </div>
      ) : (
        data && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Delivered today"
                value={data.completed_today}
                detail="Recorded teaching sessions"
                icon={CheckCircleIcon}
                tone="teal"
              />
              <StatCard
                label="Remaining today"
                value={data.remaining_today}
                detail="Scheduled classes left today"
                icon={ClockIcon}
                tone="indigo"
              />
              <StatCard
                label="Assigned classes"
                value={data.classes.length}
                detail="Active teaching workspaces"
                icon={AcademicCapIcon}
                tone="neutral"
                href="/classes"
              />
              <StatCard
                label="Prep & private tasks"
                value={pendingTasks.length}
                detail="Visible only to you"
                icon={ClipboardDocumentListIcon}
                tone="amber"
                href="/planner"
              />
            </div>

            {/* Subtle Lecture Hall Context Strip */}
            <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <div className="hidden sm:block w-28 h-20 rounded-lg overflow-hidden border border-[var(--border-color)] shrink-0 bg-[var(--bg-secondary)]">
                  <Image
                    src="/images/university-auditorium.webp"
                    alt="Collegiate lecture auditorium"
                    width={240}
                    height={135}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-teal)] block">
                    Faculty Schedule &amp; Announcements
                  </span>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Official timetables sync automatically with your private planner
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Post section announcements and class updates inside Managed Classes while keeping personal prep private.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Link href="/university/timetables" className="btn btn-secondary btn-sm">
                  Timetables
                </Link>
                <Link href="/notifications" className="btn btn-secondary btn-sm">
                  <BellIcon className="w-4 h-4" aria-hidden="true" />
                  <span>Notifications</span>
                </Link>
              </div>
            </section>

            {/* Two-Column Teaching & Preparation */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-6">
                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">Today&apos;s Assigned Lectures</h2>
                  {renderSessions(
                    data.today_sessions,
                    'No lectures scheduled today',
                    'You have no assigned lectures on today’s schedule.'
                  )}
                </section>

                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">Upcoming Teaching</h2>
                  {renderSessions(
                    data.upcoming,
                    'No upcoming lectures in this window',
                    'Upcoming scheduled sessions for your assigned sections will appear here.'
                  )}
                </section>
              </div>

              <aside className="lg:col-span-5 space-y-6">
                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">Preparation &amp; Private Tasks</h2>
                    <Link href="/planner" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                      Open planner →
                    </Link>
                  </div>
                  {pendingTasks.length === 0 ? (
                    <EmptyState
                      icon={BookOpenIcon}
                      title="No preparation tasks"
                      description="Add grading, lecture prep, or personal tasks in Private Planner."
                      actionLabel="Open Private Planner"
                      actionHref="/planner"
                    />
                  ) : (
                    <div className="space-y-2">
                      {pendingTasks.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{t.title}</p>
                            <p className="text-xs text-[var(--text-secondary)]">
                              Due {t.deadline} · {t.total_hours_required}h
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <ShieldCheckIcon className="w-4 h-4 text-[var(--accent-teal)]" aria-hidden="true" />
                    <span>Faculty Access Scope</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Your personal prep tasks and calendar blocks are visible only to you. Student private work shifts remain strictly hidden.
                  </p>
                </section>
              </aside>
            </div>

            {/* Assigned Subjects & Teaching Progress */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Assigned Courses &amp; Teaching Progress
                </h2>
                <Link href="/classes" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                  View all courses →
                </Link>
              </div>
              {data.classes.length === 0 ? (
                <EmptyState
                  icon={AcademicCapIcon}
                  title="No assigned classes yet"
                  description="Course workspaces appear once university administration assigns your teaching sections."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.classes.map((c) => (
                    <Link
                      key={c.id}
                      href={`/classes/${c.id}`}
                      className="bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--brand-accent)] rounded-xl p-5 shadow-xs transition-colors flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {c.subject.term || 'Active Term'}
                        </span>
                        <h3 className="text-base font-semibold text-[var(--text-primary)]">{c.name}</h3>
                      </div>
                      <div className="pt-2 border-t border-[var(--border-color)] text-xs space-y-1">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {c.progress.delivered_lectures} delivered · {c.progress.remaining_lectures} remaining
                        </p>
                        <p className="text-[var(--text-secondary)]">
                          {c.progress.delivered_hours}h recorded / {c.progress.planned_hours}h planned
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
