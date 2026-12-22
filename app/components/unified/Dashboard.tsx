'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  PlusIcon,
  ArrowUpTrayIcon,
  CalendarDaysIcon,
  BriefcaseIcon,
  AcademicCapIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  SparklesIcon,
  MapPinIcon,
  ShieldCheckIcon,
  BookOpenIcon,
  ArrowRightIcon,
} from '@heroicons/react/24/outline';
import { api, DashboardData, StudyTask } from '@/lib/api';
import { useAuthContext } from '@/context/AuthContext';
import { CalendarProvider } from '@/context/CalendarContext';
import BlockModal from '@/components/calendar/BlockModal';
import ImportModal from '@/components/calendar/ImportModal';
import { openSyncShiftAssistant } from '@/components/assistant/SyncShiftAssistant';
import { showSuccessToast, showErrorToast } from '@/lib/toast';
import { formatTimeDisplay } from '@/lib/preferences';
import { PageHeader, StatCard, EmptyState, CardSkeleton, ListSkeleton } from '@/components/ui';
import TeachingDashboard from './TeachingDashboard';
import AdminArea from './AdminArea';
import UniversityDashboardPage from '@/app/university/page';
import OnboardingFlow from './OnboardingFlow';
import { isProfessor } from '@/lib/academic';
import { isAdminRole } from '@/components/RoleGuard';

const BLOCK_TYPE_STYLES: Record<string, { border: string; badge: string; label: string }> = {
  class: {
    border: 'border-l-[var(--event-class)]',
    badge: 'bg-[var(--accent-soft)] text-[var(--brand-accent)]',
    label: 'Class',
  },
  shift: {
    border: 'border-l-[var(--event-shift)]',
    badge: 'bg-[var(--teal-soft)] text-[var(--accent-teal)]',
    label: 'Work shift',
  },
  study: {
    border: 'border-l-[var(--event-study)]',
    badge: 'bg-[var(--study-bg)] text-[var(--study-text)]',
    label: 'Study block',
  },
  personal: {
    border: 'border-l-[var(--event-personal)]',
    badge: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
    label: 'Personal',
  },
};

function DashboardContent() {
  const { user } = useAuthContext();
  const [data, setData] = useState<DashboardData | null>(null);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [eventOpen, setEventOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overview, deadlines] = await Promise.all([api.getDashboard(), api.getTasks()]);
      setData(overview);
      setTasks(deadlines);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('syncshift:schedule-updated', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('syncshift:schedule-updated', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [load]);

  const handleReplanStudy = async (taskId: number) => {
    try {
      const res = await api.replanTask(taskId);
      if (res.suggested && res.suggested.length > 0) {
        await api.confirmTaskPlan(taskId, { approved_blocks: res.suggested });
        showSuccessToast('Study slot scheduled into an available gap.');
        await load();
      } else {
        showErrorToast('No open time slots found before this deadline.');
      }
    } catch (err: unknown) {
      showErrorToast((err as Error).message || 'Failed to schedule study slot');
    }
  };

  const firstName = user?.display_name ? user.display_name.split(' ')[0] : null;
  const formattedToday = data?.today?.date
    ? new Date(`${data.today.date}T12:00:00`).toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })
    : new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      });

  const pendingTasks = tasks
    .filter((t) => !['completed', 'done'].includes(t.status))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));

  const todayBlocks = data?.today?.blocks ?? [];
  const todayClassCount = todayBlocks.filter((b) => b.type === 'class').length;
  const todayShiftCount = todayBlocks.filter((b) => b.type === 'shift').length;
  const conflictCount = data?.week?.conflict_count ?? data?.today?.conflicts?.length ?? 0;
  const workLimit = data?.week?.work_limit ?? user?.weekly_work_hour_limit ?? 20;
  const workHours = data?.week?.total_shift_hours ?? 0;
  const workPct = workLimit > 0 ? Math.min(100, Math.round((workHours / workLimit) * 100)) : 0;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      <PageHeader
        eyebrow={formattedToday}
        title={firstName ? `Welcome back, ${firstName}` : 'Student Schedule Overview'}
        description="Coordinate your university timetable, employment shifts, and coursework deadlines in one place."
        actions={
          <>
            <button type="button" onClick={() => setImportOpen(true)} className="btn btn-secondary btn-sm">
              <ArrowUpTrayIcon className="w-4 h-4" aria-hidden="true" />
              <span>Import timetable</span>
            </button>
            <button type="button" onClick={() => openSyncShiftAssistant()} className="btn btn-secondary btn-sm">
              <SparklesIcon className="w-4 h-4 text-[var(--brand-accent)]" aria-hidden="true" />
              <span>Ask SyncShift</span>
            </button>
            <button type="button" onClick={() => setEventOpen(true)} className="btn btn-primary btn-sm">
              <PlusIcon className="w-4 h-4" aria-hidden="true" />
              <span>Add event</span>
            </button>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-sm font-medium">{error}</span>
          <button type="button" onClick={load} className="btn btn-secondary btn-sm">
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
            {/* Alerts Row (Conflicts or Work Cap) */}
            {(data.alerts.length > 0 || data.week.over_work_limit) && (
              <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-[var(--status-warning-bg)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-sm text-[var(--status-warning-text)]">
                  <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">Attention needed: </span>
                    <span>
                      {data.alerts[0]?.message ||
                        `Weekly work shifts (${workHours}h) exceed your ${workLimit}h target cap.`}
                    </span>
                  </div>
                </div>
                <Link href="/student/conflicts" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                  Review conflicts →
                </Link>
              </div>
            )}

            {/* KPI Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Today's sessions"
                value={todayBlocks.length}
                detail={`${todayClassCount} classes · ${todayShiftCount} work shifts`}
                icon={CalendarDaysIcon}
                tone="indigo"
                href="/student/calendar"
              />
              <StatCard
                label="Class hours (week)"
                value={`${data.week.total_class_hours}h`}
                detail="University-scheduled & added classes"
                icon={AcademicCapIcon}
                tone="neutral"
                href="/student/academics"
              />
              <StatCard
                label="Work hours (week)"
                value={`${workHours}h / ${workLimit}h`}
                detail={data.week.over_work_limit ? 'Exceeds weekly limit' : `${workPct}% of weekly cap`}
                icon={BriefcaseIcon}
                tone={data.week.over_work_limit ? 'rose' : workPct >= 85 ? 'amber' : 'teal'}
                href="/student/shifts"
              />
              <StatCard
                label="Schedule conflicts"
                value={conflictCount}
                detail={conflictCount > 0 ? 'Overlapping events detected' : 'No overlaps this week'}
                icon={conflictCount > 0 ? ExclamationTriangleIcon : CheckCircleIcon}
                tone={conflictCount > 0 ? 'rose' : 'teal'}
                href="/student/conflicts"
              />
            </div>

            {/* Focus Next-Up Card with Subtle Photographic Accent */}
            <section
              aria-label="Up next and quick orientation"
              className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5"
            >
              <div className="flex items-start gap-4 min-w-0">
                <div className="hidden sm:block w-28 h-20 rounded-lg overflow-hidden border border-[var(--border-color)] shrink-0 bg-[var(--bg-secondary)]">
                  <Image
                    src="/images/student-study-space.webp"
                    alt="Quiet university student study desk"
                    width={240}
                    height={160}
                    loading="eager"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-accent)] block">
                    {data.next_up ? data.next_up.label : 'Schedule Status'}
                  </span>
                  {data.next_up ? (
                    <>
                      <h2 className="text-lg font-bold text-[var(--text-primary)] truncate">
                        {data.next_up.block.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <ClockIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          {formatTimeDisplay(data.next_up.block.start_time, user?.time_format)}
                          {data.next_up.block.end_time
                            ? ` – ${formatTimeDisplay(data.next_up.block.end_time, user?.time_format)}`
                            : ''}
                        </span>
                        {data.next_up.block.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPinIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {data.next_up.block.location}
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <h2 className="text-lg font-bold text-[var(--text-primary)]">
                        {todayBlocks.length > 0 ? 'All remaining today blocks complete' : 'Clear schedule today'}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Use Smart Planner to allocate study sessions into open blocks this week.
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link href="/student/calendar" className="btn btn-primary btn-sm">
                  <span>View Calendar</span>
                  <ArrowRightIcon className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
                <Link href="/student/planner" className="btn btn-secondary btn-sm">
                  <span>Smart Planner</span>
                </Link>
              </div>
            </section>

            {/* Main Two-Column Content */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 7 Cols: Today's Schedule Timeline & Weekly Balance */}
              <div className="lg:col-span-7 space-y-6">
                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">Today&apos;s Schedule</h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {todayBlocks.length} {todayBlocks.length === 1 ? 'event' : 'events'} on {formattedToday}
                      </p>
                    </div>
                    <Link href="/student/calendar" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                      Open weekly calendar →
                    </Link>
                  </div>

                  <div className="p-4 space-y-2.5">
                    {todayBlocks.length === 0 ? (
                      <EmptyState
                        icon={CalendarDaysIcon}
                        title="No events scheduled today"
                        description="Add a class, work shift, or study session, or import your university timetable."
                        actionLabel="Add event"
                        onAction={() => setEventOpen(true)}
                      />
                    ) : (
                      todayBlocks.map((block, idx) => {
                        const style = BLOCK_TYPE_STYLES[block.type] || BLOCK_TYPE_STYLES.personal;
                        return (
                          <div
                            key={`${block.id}-${idx}`}
                            className={`rounded-lg border border-[var(--border-color)] border-l-4 ${style.border} bg-[var(--bg-primary)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${style.badge}`}>
                                  {style.label}
                                </span>
                                {block.is_now && (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--status-success-bg)] text-[var(--status-success-text)]">
                                    In progress
                                  </span>
                                )}
                                <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                  {block.title}
                                </h3>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                                <span>
                                  {formatTimeDisplay(block.start_time, user?.time_format)} –{' '}
                                  {formatTimeDisplay(block.end_time, user?.time_format)}
                                </span>
                                {block.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPinIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    {block.location}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* Weekly Distribution Card */}
                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">Weekly Allocation</h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {data.week.start} to {data.week.end}
                      </p>
                    </div>
                    <Link href="/student/shifts" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                      Manage shifts →
                    </Link>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[var(--text-secondary)]">Weekly Work-Hour Limit</span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {workHours}h / {workLimit}h ({workPct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            data.week.over_work_limit
                              ? 'bg-rose-500'
                              : workPct >= 85
                              ? 'bg-amber-500'
                              : 'bg-[var(--accent-teal)]'
                          }`}
                          style={{ width: `${workPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 pt-1 text-center">
                      <div className="rounded-lg bg-[var(--bg-secondary)] p-3">
                        <span className="text-[11px] font-medium text-[var(--text-muted)] block">Classes</span>
                        <span className="text-base font-bold text-[var(--text-primary)]">
                          {data.week.total_class_hours}h
                        </span>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-secondary)] p-3">
                        <span className="text-[11px] font-medium text-[var(--text-muted)] block">Shifts</span>
                        <span className="text-base font-bold text-[var(--text-primary)]">
                          {workHours}h
                        </span>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-secondary)] p-3">
                        <span className="text-[11px] font-medium text-[var(--text-muted)] block">Study Planned</span>
                        <span className="text-base font-bold text-[var(--text-primary)]">
                          {data.study?.planned_hours ?? 0}h
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {/* Right 5 Cols: Study Tasks & Privacy Boundary */}
              <div className="lg:col-span-5 space-y-6">
                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">Study Tasks &amp; Deadlines</h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {pendingTasks.length} pending {pendingTasks.length === 1 ? 'task' : 'tasks'}
                      </p>
                    </div>
                    <Link href="/student/tasks" className="text-xs font-semibold text-[var(--brand-accent)] hover:underline">
                      All tasks →
                    </Link>
                  </div>

                  <div className="p-4 space-y-2.5">
                    {pendingTasks.length === 0 ? (
                      <EmptyState
                        icon={BookOpenIcon}
                        title="No pending study tasks"
                        description="Create a task with a deadline and target hours to generate recommended study blocks."
                        actionLabel="Open Study Tasks"
                        actionHref="/student/tasks"
                      />
                    ) : (
                      pendingTasks.slice(0, 5).map((task) => (
                        <div
                          key={task.id}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3.5 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {task.title}
                            </h3>
                            <p className="text-xs text-[var(--text-secondary)]">
                              Due {task.deadline} · {task.total_hours_required}h target
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleReplanStudy(task.id)}
                            className="btn btn-secondary btn-sm shrink-0"
                          >
                            Schedule
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                {/* Quick Actions & Privacy Boundary */}
                <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <ShieldCheckIcon className="w-4 h-4 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                    <span>Personal Workspace Privacy</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Your part-time employment shifts, study tasks, and personal blocks remain visible exclusively to your account and are never shared with university staff.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link href="/student/shifts" className="btn btn-secondary btn-sm">
                      Add Work Shift
                    </Link>
                    <Link href="/student/academics" className="btn btn-secondary btn-sm">
                      My Academics
                    </Link>
                  </div>
                </section>
              </div>
            </div>
          </>
        )
      )}

      <BlockModal isOpen={eventOpen} onClose={() => { setEventOpen(false); void load(); }} defaultType="shift" />
      <ImportModal isOpen={importOpen} onClose={() => { setImportOpen(false); void load(); }} onToast={showSuccessToast} />
      <OnboardingFlow />
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuthContext();
  if (user?.institution_role === 'super_admin') return <AdminArea />;
  if (isAdminRole(user?.institution_role)) return <UniversityDashboardPage />;
  if (isProfessor(user?.institution_role)) return <TeachingDashboard />;
  return (
    <CalendarProvider>
      <DashboardContent />
    </CalendarProvider>
  );
}
