'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useUniversity } from './layout';
import {
  BuildingLibraryIcon,
  CalendarDaysIcon,
  ClockIcon,
  BookOpenIcon,
  UsersIcon,
  ChartBarIcon,
} from '@heroicons/react/24/outline';
import { api, UniversityDashboardData, Timetable } from '@/lib/api';
import { StatCard, CardSkeleton } from '@/components/ui';

export default function UniversityDashboardPage() {
  const { status, loading: contextLoading, institution } = useUniversity();
  const [dashboardData, setDashboardData] = useState<UniversityDashboardData | null>(null);
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!institution) return;
    let cancelled = false;

    async function loadDashboard() {
      try {
        setLoadingData(true);
        setError(null);
        const [dash, ttList] = await Promise.allSettled([
          api.getUniversityDashboard(institution!.id),
          api.getTimetables(institution!.id),
        ]);

        if (!cancelled) {
          if (dash.status === 'fulfilled') setDashboardData(dash.value);
          if (ttList.status === 'fulfilled') setTimetables(ttList.value);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load university overview data');
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }

    void loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [institution]);

  if (contextLoading) {
    return (
      <div className="max-w-6xl mx-auto py-8">
        <CardSkeleton count={4} />
      </div>
    );
  }

  if (!status?.has_institution) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[var(--brand-soft)] border border-[var(--border-color)] mx-auto">
            <BuildingLibraryIcon className="w-6 h-6 text-[var(--brand-accent)]" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            University Onboarding Required
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            New university tenants are provisioned through operator verification to prevent unauthorized administration access.
            If your institution sent you an invitation link, you can accept it below.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href="/invitation" className="btn btn-primary btn-md">
              Accept University Invitation
            </Link>
            <Link href="/dashboard" className="btn btn-secondary btn-md">
              Return to Personal Workspace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeTimetable = timetables.find((t) => t.status === 'active') || timetables[0] || null;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[var(--status-danger-bg)] border border-rose-300 dark:border-rose-800 text-[var(--status-danger-text)] text-sm"
        >
          {error}
        </div>
      )}

      {/* Architectural Photographic Timetable Centerpiece */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[#141918] text-white p-6 sm:p-8 shadow-md">
        <Image
          src="/images/university-auditorium.webp"
          alt="University auditorium"
          fill
          loading="eager"
          sizes="(max-width: 1200px) 100vw, 1152px"
          className="object-cover object-center opacity-40"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(16, 20, 18, 0.90) 0%, rgba(20, 25, 23, 0.80) 55%, rgba(22, 26, 24, 0.68) 100%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-white/10 text-emerald-200 border border-white/15">
                Official University Timetable
              </span>
              {activeTimetable?.status === 'active' && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                  Active Baseline Schedule
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {activeTimetable ? activeTimetable.name : 'University Timetable Schedule'}
            </h1>

            <p className="text-sm text-slate-200 leading-relaxed">
              {activeTimetable
                ? `Manage your university's official class schedule. Published meetings appear automatically on enrolled student calendars and enforce room and instructor availability.`
                : `Create your university's baseline timetable to schedule courses, assign rooms, and publish authoritative student calendars.`}
            </p>

            {activeTimetable && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs text-slate-200">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15">
                  <CalendarDaysIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {activeTimetable.term_name || dashboardData?.active_term?.name || 'Academic Term'}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 font-medium">
                  <strong>{activeTimetable.meetings_count || 0}</strong> Scheduled Classes
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 font-medium">
                  <strong>{activeTimetable.sections_count || 0}</strong> Sections Covered
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            {activeTimetable ? (
              <>
                <Link href={`/university/timetables/${activeTimetable.id}`} className="btn btn-primary btn-md">
                  <span>Open Timetable Grid →</span>
                </Link>
                <Link
                  href="/university/timetables"
                  className="btn btn-md bg-white/10 hover:bg-white/20 text-white border border-white/25"
                >
                  All Timetables
                </Link>
              </>
            ) : (
              <Link href="/university/timetables" className="btn btn-primary btn-md">
                + Create First Timetable
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Active Term"
          value={loadingData ? '…' : dashboardData?.active_term?.name || 'No Active Term'}
          detail={
            dashboardData?.active_term
              ? `${dashboardData.active_term.academic_year} (${dashboardData.active_term.term_type})`
              : 'Configure instructional periods'
          }
          icon={CalendarDaysIcon}
          tone="teal"
          href="/university/terms"
        />
        <StatCard
          label="Departments"
          value={loadingData ? '…' : dashboardData?.department_count ?? 0}
          detail="Academic departments registered"
          icon={BuildingLibraryIcon}
          tone="indigo"
          href="/university/departments"
        />
        <StatCard
          label="Campus Members"
          value={loadingData ? '…' : dashboardData?.member_count ?? 1}
          detail="Enrolled students & faculty"
          icon={UsersIcon}
          tone="neutral"
          href="/university/members"
        />
        <StatCard
          label="University Insights"
          value="Analytics"
          detail="Room capacity & student impact"
          icon={ChartBarIcon}
          tone="indigo"
          href="/university/insights"
        />
      </div>

      {/* Quick Actions */}
      <section className="p-5 sm:p-6 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-primary)]">
            Operational Shortcuts
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Direct workflows for timetable coordination and academic catalog maintenance.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { href: '/university/timetables', icon: CalendarDaysIcon, title: 'View Timetable', sub: 'Weekly master grid' },
            {
              href: activeTimetable ? `/university/timetables/${activeTimetable.id}` : '/university/timetables',
              icon: ClockIcon,
              title: 'Add Class Meeting',
              sub: 'Schedule time & room',
            },
            { href: '/university/resources', icon: BookOpenIcon, title: 'Academic Resources', sub: 'Courses, rooms & staff' },
            { href: '/university/students', icon: UsersIcon, title: 'View Students', sub: 'Directory & enrollments' },
            { href: '/university/insights', icon: ChartBarIcon, title: 'University Insights', sub: 'Capacity & impact' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.title}
                href={item.href}
                className="flex flex-col items-start p-3.5 rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] hover:border-[var(--brand-accent)] transition-colors"
              >
                <Icon className="w-5 h-5 text-[var(--brand-accent)] mb-2" aria-hidden="true" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">{item.title}</span>
                <span className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.sub}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Institutional Profile */}
      <section className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-6 shadow-xs">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-4">
          Institution Profile
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 text-sm">
          <div>
            <span className="text-xs text-[var(--text-muted)] block">Institution Code</span>
            <span className="font-semibold text-[var(--text-primary)]">{institution?.code}</span>
          </div>
          <div>
            <span className="text-xs text-[var(--text-muted)] block">Campus Timezone</span>
            <span className="font-semibold text-[var(--text-primary)]">{institution?.timezone}</span>
          </div>
          <div>
            <span className="text-xs text-[var(--text-muted)] block">Country</span>
            <span className="font-semibold text-[var(--text-primary)]">{institution?.country || 'Global'}</span>
          </div>
          <div>
            <span className="text-xs text-[var(--text-muted)] block">Email Domain</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {institution?.email_domain || 'Configured for campus users'}
            </span>
          </div>
        </div>
        {institution?.description && (
          <div className="mt-4 pt-4 border-t border-[var(--border-color)] text-xs text-[var(--text-secondary)] leading-relaxed">
            {institution.description}
          </div>
        )}
      </section>
    </div>
  );
}
