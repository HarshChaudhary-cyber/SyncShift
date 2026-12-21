'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import { MotionConfig } from 'framer-motion';
import {
  Squares2X2Icon,
  CalendarDaysIcon,
  AcademicCapIcon,
  ClipboardDocumentListIcon,
  BellIcon,
  SparklesIcon,
  Bars3Icon,
  XMarkIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Cog6ToothIcon,
  UsersIcon,
  BuildingOfficeIcon,
  BuildingOffice2Icon,
  DocumentTextIcon,
  BriefcaseIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ShieldCheckIcon,
  ChartBarIcon,
  BoltIcon,
  BookOpenIcon,
  SunIcon,
  MoonIcon,
} from '@heroicons/react/24/outline';
import { useAuthContext } from '@/context/AuthContext';
import { useThemeContext } from '@/context/ThemeContext';
import ProtectedRoute from '@/components/ProtectedRoute';
import { openSyncShiftAssistant } from '@/components/assistant/SyncShiftAssistant';
import { isReducedMotionActive } from '@/lib/preferences';
import {
  getPortalRedirect,
  isAdminRole,
  isProfessorRole,
  isSuperAdminRole,
} from '@/components/RoleGuard';
import Brand from '@/components/ui/Brand';
import './workspace.css';

type NavEntry = {
  label: string;
  href: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  exact?: boolean;
};

type NavGroup = {
  group: string;
  items: NavEntry[];
};

function getNavGroupsForRole(role?: string | null): { portalTitle: string; groups: NavGroup[] } {
  if (isAdminRole(role)) {
    const isSuper = isSuperAdminRole(role);
    return {
      portalTitle: isSuper ? 'University Super Admin' : 'University Administration',
      groups: [
        {
          group: 'Overview',
          items: [
            { label: 'University Dashboard', href: '/university/dashboard', icon: Squares2X2Icon, exact: true },
            ...(isSuper ? [{ label: 'Users & Roles', href: '/admin', icon: UsersIcon }] : []),
          ],
        },
        {
          group: 'Academic Structure',
          items: [
            { label: 'Departments', href: '/university/departments', icon: BuildingOffice2Icon },
            { label: 'Courses', href: '/university/courses', icon: BookOpenIcon },
            { label: 'Sections', href: '/university/sections', icon: ClipboardDocumentListIcon },
            { label: 'Faculty', href: '/university/faculty', icon: AcademicCapIcon },
            { label: 'Students', href: '/university/students', icon: UsersIcon },
            { label: 'Admissions & Roster', href: '/university/admissions', icon: ShieldCheckIcon },
            { label: 'Rooms', href: '/university/rooms', icon: BuildingOfficeIcon },
            { label: 'Academic Terms', href: '/university/terms', icon: CalendarDaysIcon },
          ],
        },
        {
          group: 'Scheduling & Insights',
          items: [
            { label: 'Timetables', href: '/university/timetables', icon: CalendarDaysIcon },
            { label: 'Impact Analysis', href: '/university/impact-analysis', icon: BoltIcon },
            { label: 'Analytics', href: '/university/analytics', icon: ChartBarIcon },
          ],
        },
        {
          group: 'Governance & Account',
          items: [
            { label: 'Notifications', href: '/notifications', icon: BellIcon },
            ...(isSuper ? [{ label: 'Audit Logs', href: '/university/audit-logs', icon: DocumentTextIcon }] : []),
            { label: 'University Settings', href: '/university/settings', icon: Cog6ToothIcon },
            { label: 'Account Settings', href: '/settings', icon: Cog6ToothIcon, exact: true },
          ],
        },
      ],
    };
  }

  if (isProfessorRole(role)) {
    return {
      portalTitle: 'Teaching Workspace',
      groups: [
        {
          group: 'Teaching',
          items: [
            { label: 'Teaching Overview', href: '/university/dashboard', icon: Squares2X2Icon, exact: true },
            { label: 'Assigned Classes', href: '/classes', icon: AcademicCapIcon },
            { label: 'University Timetables', href: '/university/timetables', icon: CalendarDaysIcon },
            { label: 'Impact Analysis', href: '/university/impact-analysis', icon: BoltIcon },
          ],
        },
        {
          group: 'Personal Schedule',
          items: [
            { label: 'My Calendar', href: '/calendar', icon: CalendarDaysIcon },
            { label: 'Private Planner', href: '/planner', icon: ClipboardDocumentListIcon },
          ],
        },
        {
          group: 'Account',
          items: [
            { label: 'Notifications', href: '/notifications', icon: BellIcon },
            { label: 'Settings', href: '/settings', icon: Cog6ToothIcon, exact: true },
          ],
        },
      ],
    };
  }

  if ((role || '').toLowerCase().trim() === 'student') {
    return {
      portalTitle: 'Student Portal',
      groups: [
        {
          group: 'Overview',
          items: [
            { label: 'Dashboard', href: '/student/dashboard', icon: Squares2X2Icon, exact: true },
            { label: 'My Calendar', href: '/student/calendar', icon: CalendarDaysIcon },
          ],
        },
        {
          group: 'Academics',
          items: [
            { label: 'My Courses', href: '/classes', icon: AcademicCapIcon },
            { label: 'Timetable & Enrollment', href: '/student/academics', icon: BookOpenIcon },
            { label: 'Conflicts', href: '/student/conflicts', icon: ExclamationTriangleIcon },
          ],
        },
        {
          group: 'Personal Planning',
          items: [
            { label: 'Work Shifts', href: '/student/shifts', icon: BriefcaseIcon },
            { label: 'Study Tasks', href: '/student/tasks', icon: CheckCircleIcon },
            { label: 'Smart Planner', href: '/student/planner', icon: ClipboardDocumentListIcon },
          ],
        },
        {
          group: 'Account',
          items: [
            { label: 'Notifications', href: '/notifications', icon: BellIcon },
            { label: 'Settings', href: '/settings', icon: Cog6ToothIcon, exact: true },
          ],
        },
      ],
    };
  }

  // Standalone user (no university affiliation)
  return {
    portalTitle: 'Personal Workspace',
    groups: [
      {
        group: 'Overview',
        items: [
          { label: 'Dashboard', href: '/dashboard', icon: Squares2X2Icon, exact: true },
          { label: 'Calendar', href: '/calendar', icon: CalendarDaysIcon },
          { label: 'Classes', href: '/classes', icon: AcademicCapIcon },
        ],
      },
      {
        group: 'Planning',
        items: [
          { label: 'Work Shifts', href: '/student/shifts', icon: BriefcaseIcon },
          { label: 'Study Tasks', href: '/student/tasks', icon: CheckCircleIcon },
          { label: 'Smart Planner', href: '/planner', icon: ClipboardDocumentListIcon },
        ],
      },
      {
        group: 'Account',
        items: [
          { label: 'Notifications', href: '/notifications', icon: BellIcon },
          { label: 'Settings', href: '/settings', icon: Cog6ToothIcon, exact: true },
        ],
      },
    ],
  };
}

const SEGMENT_LABELS: Record<string, string> = {
  student: 'Student',
  university: 'University',
  dashboard: 'Dashboard',
  calendar: 'Calendar',
  classes: 'Classes',
  planner: 'Planner',
  notifications: 'Notifications',
  settings: 'Settings',
  profile: 'Profile',
  admin: 'Administration',
  academics: 'Academics',
  shifts: 'Work Shifts',
  tasks: 'Study Tasks',
  conflicts: 'Conflicts',
  departments: 'Departments',
  courses: 'Courses',
  sections: 'Sections',
  faculty: 'Faculty',
  students: 'Students',
  admissions: 'Admissions & Roster',
  rooms: 'Rooms',
  terms: 'Academic Terms',
  timetables: 'Timetables',
  'impact-analysis': 'Impact Analysis',
  analytics: 'Analytics',
  'audit-logs': 'Audit Logs',
  appointments: 'Appointments',
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { user, logout, error, refreshUser } = useAuthContext();
  const { resolvedTheme, toggleTheme } = useThemeContext();
  const [isReduced, setIsReduced] = useState(() => isReducedMotionActive(user?.reduced_motion));

  useEffect(() => {
    setIsReduced(isReducedMotionActive(user?.reduced_motion));
    const handleMotionChange = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail?.active === 'boolean') {
        setIsReduced(detail.active);
      }
    };
    window.addEventListener('syncshift:reduced-motion-change', handleMotionChange);
    return () => window.removeEventListener('syncshift:reduced-motion-change', handleMotionChange);
  }, [user?.reduced_motion]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const homeHref = getPortalRedirect(user?.institution_role);
  const { portalTitle, groups } = useMemo(
    () => getNavGroupsForRole(user?.institution_role),
    [user?.institution_role]
  );

  const breadcrumbs = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length <= 1) return [];
    return parts.map((seg, idx) => ({
      label: SEGMENT_LABELS[seg] || (/^\d+$/.test(seg) ? `#${seg}` : seg.replace(/-/g, ' ')),
      href: '/' + parts.slice(0, idx + 1).join('/'),
      isLast: idx === parts.length - 1,
    }));
  }, [pathname]);

  const isNavItemActive = (item: NavEntry) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  return (
    <ProtectedRoute>
      <MotionConfig reducedMotion={isReduced ? 'always' : 'never'}>
        <div className="workspace-app">
          <a className="skip-link" href="#workspace-content">
            Skip to content
          </a>
          <header className="mobile-bar">
            <Brand href={homeHref} label="SyncShift dashboard" />
            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              {mobileOpen ? <XMarkIcon /> : <Bars3Icon />}
            </button>
          </header>
          {mobileOpen && (
            <button
              type="button"
              className="nav-scrim"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
            />
          )}
          <aside className={`workspace-sidebar ${mobileOpen ? 'is-open' : ''} ${collapsed ? 'is-collapsed' : ''}`}>
            <div className="workspace-sidebar-head">
              {collapsed ? (
                <Link href={homeHref} aria-label="SyncShift home" className="syncshift-brand">
                  <span className="syncshift-mark" aria-hidden="true" style={{ marginRight: 0 }}>
                    <i /><i /><i />
                  </span>
                </Link>
              ) : (
                <Brand href={homeHref} label="SyncShift dashboard" />
              )}
              <button
                type="button"
                className="sidebar-collapse-btn"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
              </button>
            </div>

            <div className="sidebar-role-badge">{portalTitle}</div>

            <div className="ws-nav-groups">
              {groups.map((grp) => (
                <div key={grp.group}>
                  <p className="ws-nav-group-label">{grp.group}</p>
                  <nav aria-label={grp.group}>
                    {grp.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          title={collapsed ? item.label : undefined}
                          aria-current={isNavItemActive(item) ? 'page' : undefined}
                          onClick={() => setMobileOpen(false)}
                        >
                          <Icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </nav>
                </div>
              ))}
            </div>

            <div className="sidebar-bottom">
              <button
                type="button"
                className="assistant-entry"
                title={collapsed ? 'Ask SyncShift' : undefined}
                onClick={() => {
                  openSyncShiftAssistant();
                  setMobileOpen(false);
                }}
              >
                <SparklesIcon aria-hidden="true" />
                <span>Ask SyncShift</span>
                <kbd>AI</kbd>
              </button>

              <button
                type="button"
                className="sidebar-theme-btn"
                onClick={toggleTheme}
                aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
                title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
              >
                {resolvedTheme === 'dark' ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
                <span>{resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
              </button>

              <details className="account-menu">
                <summary>
                  <span className="avatar">
                    {(user?.display_name || user?.email || 'S').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="account-name">
                    {user?.display_name || 'Your account'}
                    <small>{user?.email}</small>
                  </span>
                  <ChevronDownIcon aria-hidden="true" />
                </summary>
                <div>
                  <Link href="/profile" onClick={() => setMobileOpen(false)}>
                    My profile
                  </Link>
                  <Link href="/settings" onClick={() => setMobileOpen(false)}>
                    Account settings
                  </Link>
                  <Link href="/settings?tab=preferences" onClick={() => setMobileOpen(false)}>
                    Preferences
                  </Link>
                  <button type="button" onClick={logout}>
                    Sign out
                  </button>
                </div>
              </details>
            </div>
          </aside>

          <main
            id="workspace-content"
            className={`workspace-content ${collapsed ? 'is-collapsed' : ''}`}
            tabIndex={-1}
          >
            {breadcrumbs.length > 0 && (
              <nav className="ws-breadcrumbs" aria-label="Breadcrumb">
                <Link href={homeHref}>Home</Link>
                {breadcrumbs.map((crumb) => (
                  <span key={crumb.href} className="inline-flex items-center gap-2">
                    <span aria-hidden="true">/</span>
                    {crumb.isLast ? (
                      <span aria-current="page" className="capitalize">
                        {crumb.label}
                      </span>
                    ) : (
                      <Link href={crumb.href} className="capitalize">
                        {crumb.label}
                      </Link>
                    )}
                  </span>
                ))}
              </nav>
            )}
            {error && (
              <div className="notice" role="status">
                {error}
                <button type="button" onClick={refreshUser}>
                  Retry verification
                </button>
              </div>
            )}
            {children}
          </main>
        </div>
      </MotionConfig>
    </ProtectedRoute>
  );
}

export function ApplicationBoundary({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const unified = [
    '/dashboard',
    '/calendar',
    '/classes',
    '/planner',
    '/notifications',
    '/settings',
    '/student',
    '/profile',
    '/professors',
    '/admin',
    '/appointments',
    '/invitation',
  ].some((prefix) => path === prefix || path.startsWith(prefix + '/'));
  return unified ? <AppShell>{children}</AppShell> : <>{children}</>;
}
