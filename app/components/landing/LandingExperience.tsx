'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRightIcon,
  SunIcon,
  MoonIcon,
  AcademicCapIcon,
  BriefcaseIcon,
  BookOpenIcon,
  ExclamationTriangleIcon,
  ShieldCheckIcon,
  CalendarDaysIcon,
  SparklesIcon,
  BuildingLibraryIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  Bars3Icon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import Brand from '@/components/ui/Brand';
import { useThemeContext } from '@/context/ThemeContext';
import { useCampusReducedMotion } from './useCampusPreferences';
import type { CampusRole } from './campus-model';
import CampusIllustration from './CampusIllustration';
import './landing.css';

type HeroTimetableItem = {
  title: string;
  meta: string;
  kind: 'class' | 'shift' | 'study';
  conflict?: boolean;
};

const HERO_TIMETABLE_DAYS: { day: string; items: HeroTimetableItem[] }[] = [
  {
    day: 'Mon',
    items: [
      {
        title: 'CS201 Algorithms',
        meta: '09:00 – 10:30 · Hall B',
        kind: 'class' as const,
      },
      {
        title: 'Algorithms Problem Set',
        meta: '14:00 – 15:30 · Study task',
        kind: 'study' as const,
      },
    ],
  },
  {
    day: 'Tue',
    items: [
      {
        title: 'CS201-B Lab',
        meta: '14:00 – 15:30 · Lab 3',
        kind: 'class' as const,
      },
      {
        title: 'Library Circulation Desk',
        meta: '15:00 – 18:00 · Work shift',
        kind: 'shift' as const,
        conflict: true,
      },
    ],
  },
  {
    day: 'Wed',
    items: [
      {
        title: 'MATH210 Linear Algebra',
        meta: '10:00 – 11:30 · Room 204',
        kind: 'class' as const,
      },
      {
        title: 'Exam Prep Block',
        meta: '16:00 – 17:30 · AI plan',
        kind: 'study' as const,
      },
    ],
  },
  {
    day: 'Thu',
    items: [
      {
        title: 'Campus Cafe Shift',
        meta: '12:00 – 16:00 · Work shift',
        kind: 'shift' as const,
      },
    ],
  },
];

const CORE_BENEFITS = [
  {
    title: 'One unified weekly schedule',
    description:
      'Official university classes, assigned teaching sessions, part-time shifts, and study blocks appear together in a single timeline.',
    icon: CalendarDaysIcon,
  },
  {
    title: 'Automatic conflict & hour checks',
    description:
      'Detect overlapping commitments and track weekly work-hour limits before accepting an extra shift or publishing changes.',
    icon: ExclamationTriangleIcon,
  },
  {
    title: 'Review-first study planner & AI help',
    description:
      'Request study slot recommendations around your existing calendar and inspect proposed edits before applying anything.',
    icon: SparklesIcon,
  },
  {
    title: 'Role & privacy boundaries by design',
    description:
      'Personal work shifts and study tasks stay strictly scoped to you while university administrators coordinate shared academic timetables.',
    icon: ShieldCheckIcon,
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Administrators coordinate structure',
    description:
      'Departments, courses, sections, rooms, and academic terms live in one institutional workspace with draft and publish controls.',
  },
  {
    step: '02',
    title: 'Faculty manage assigned teaching',
    description:
      'Professors review their assigned sections, publish class events and announcements, and track private preparation tasks separately.',
  },
  {
    step: '03',
    title: 'Students see classes automatically',
    description:
      'Published timetable updates sync into each enrolled student calendar without manual re-entry or outdated spreadsheets.',
  },
  {
    step: '04',
    title: 'Personal time stays protected',
    description:
      'Add work shifts, deadlines, and personal blocks around classes while automated conflict and weekly limit checks keep your week sustainable.',
  },
];

const ROLE_EXPERIENCES: {
  id: CampusRole;
  badge: string;
  heading: string;
  summary: string;
  highlights: string[];
  boundaryNote: string;
}[] = [
  {
    id: 'student',
    badge: 'Student experience',
    heading: 'Balance classes, shifts, and study deadlines.',
    summary:
      'Keep published academic timetables locked in place while organizing part-time shifts, personal tasks, and conflict-free study sessions around them.',
    highlights: [
      'Published course sections and room locations synced to your calendar',
      'Weekly work-hour cap tracking with overlap and conflict alerts',
      'Smart Planner suggestions you preview and approve before saving',
    ],
    boundaryNote: 'Private shifts and tasks are visible only to your account.',
  },
  {
    id: 'professor',
    badge: 'Professor experience',
    heading: 'Keep lectures, sections, and prep aligned.',
    summary:
      'View teaching schedules across assigned sections, post class announcements, manage class events, and maintain personal prep tasks separately.',
    highlights: [
      'Assigned teaching schedule across terms, courses, and sections',
      'Class event drafting, publishing, and lecture progress tracking',
      'Private task planning kept isolated from student and admin views',
    ],
    boundaryNote: 'Teaching permissions follow your verified institutional membership.',
  },
  {
    id: 'administration',
    badge: 'University administration',
    heading: 'Plan and publish campus timetables with confidence.',
    summary:
      'Manage departments, rooms, faculty loads, enrollments, impact analysis, and versioned timetable publication across one isolated university tenant.',
    highlights: [
      'Department, course, section, room, faculty, and term management',
      'Draft-to-publish timetable workflow with impact analysis checks',
      'Institutional analytics and role-scoped academic audit logging',
    ],
    boundaryNote: 'University administration does not grant access to student work shifts or personal tasks.',
  },
];

const FAQS = [
  {
    q: 'How are student, teacher, and administrator roles assigned?',
    a: 'Public signup creates a personal workspace only and requires email verification. University administrator, professor, and student institutional memberships are assigned separately by authorized university administrators.',
  },
  {
    q: 'Can university administrators see my work shifts or private study tasks?',
    a: 'No. Personal work shifts, study tasks, and private calendar blocks are scoped strictly to the owning account. Academic administration views only institutional resources, sections, enrollments, and published academic schedules.',
  },
  {
    q: 'Does SyncShift require a live AI key to work?',
    a: 'No. Calendar scheduling, conflict detection, work-hour limits, university timetable publishing, and study planning work directly without an external AI key. When Ask SyncShift AI is configured, proposals still validate conflicts before saving.',
  },
  {
    q: 'How do official timetable updates appear for students and faculty?',
    a: 'When administrators publish an approved timetable version, updates reflect in assigned teaching views and enrolled student calendars, paired with in-app and configured notification preferences.',
  },
];

export default function LandingExperience() {
  const { resolvedTheme, toggleTheme } = useThemeContext();
  const reducedMotion = useCampusReducedMotion();
  const [activeRole, setActiveRole] = useState<CampusRole>('student');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const roleTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const fadeUp = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.15 },
        transition: { duration: 0.4, ease: 'easeOut' as const },
      };

  const selectedRoleExperience = ROLE_EXPERIENCES.find((item) => item.id === activeRole) ?? ROLE_EXPERIENCES[0];

  const handleRoleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = e.key === 'ArrowRight' ? (idx + 1) % ROLE_EXPERIENCES.length : (idx - 1 + ROLE_EXPERIENCES.length) % ROLE_EXPERIENCES.length;
      setActiveRole(ROLE_EXPERIENCES[next].id);
      roleTabRefs.current[next]?.focus();
    }
  };

  return (
    <div className="ss-landing bg-canvas">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      {/* Header */}
      <header className="ss-header-wrap">
        <div className="ss-container ss-header">
          <Brand />

          <nav className="ss-nav" aria-label="Main navigation">
            <a href="#product-overview">Product overview</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="ss-header-actions">
            <button
              type="button"
              onClick={toggleTheme}
              className="btn-icon"
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {resolvedTheme === 'dark' ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
            </button>
            <Link href="/login" className="btn btn-ghost ss-desktop-only">
              Sign in
            </Link>
            <Link href="/signup" className="btn btn-primary ss-desktop-only">
              Get started
            </Link>
            <button
              type="button"
              className="btn-icon ss-mobile-only"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileMenuOpen ? <XMarkIcon aria-hidden="true" /> : <Bars3Icon aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="ss-mobile-menu">
            <div className="ss-container ss-mobile-menu-inner">
              <a href="#product-overview" onClick={() => setMobileMenuOpen(false)}>Product overview</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
              <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
              <div className="ss-mobile-menu-ctas">
                <Link href="/login" className="btn btn-ghost" onClick={() => setMobileMenuOpen(false)}>
                  Sign in
                </Link>
                <Link href="/signup" className="btn btn-primary" onClick={() => setMobileMenuOpen(false)}>
                  Get started
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      <main id="main">
        {/* 1. Hero and Product Preview */}
        <section id="product-overview" className="ss-section ss-hero-section">
          <div className="ss-container ss-hero-grid">
            <div className="ss-hero-copy">
              <span className="ss-eyebrow">Academic &amp; Personal Scheduling Platform</span>
              <h1 className="ss-hero-title">Connect your university day.</h1>
              <p className="ss-hero-subtitle">
                Classes, teaching schedules, work shifts, and study plans — together in one workspace.
              </p>
              <p className="ss-hero-desc">
                SyncShift brings institutional timetables, faculty sessions, student shifts, and conflict-checked study
                planning into a single dependable schedule with strict privacy boundaries.
              </p>

              <div className="ss-hero-ctas">
                <Link href="/signup" className="btn btn-primary btn-lg">
                  <span>Explore SyncShift</span>
                  <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link href="/login" className="btn btn-outline btn-lg">
                  Sign in
                </Link>
              </div>

              <div className="ss-hero-meta">
                <span>Role-based workspaces</span>
                <span aria-hidden="true">·</span>
                <span>Email-verified accounts</span>
                <span aria-hidden="true">·</span>
                <span>Light &amp; Dark ready</span>
              </div>
            </div>

            {/* Product Preview Card */}
            <div className="ss-preview-card card glass-strong" aria-label="Illustrative weekly schedule product preview">
              <div className="ss-preview-topbar">
                <div className="ss-preview-title-group">
                  <CalendarDaysIcon className="w-4 h-4 text-primary-500" aria-hidden="true" />
                  <span>Weekly Workspace Preview</span>
                </div>
                <span className="badge badge-primary">Illustrative example · Synthetic data</span>
              </div>

              {/* Conflict & Work Cap Insight Banner */}
              <div className="ss-insight-row">
                <div className="badge badge-rose" style={{ fontSize: '12px', padding: '8px 12px' }}>
                  <ExclamationTriangleIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Schedule conflict detected: CS201-B Lab overlaps Tuesday shift by 30m</span>
                </div>
                <div className="badge badge-emerald" style={{ fontSize: '12px', padding: '8px 12px' }}>
                  <span>Work hours: 14h / 20h cap</span>
                </div>
              </div>

              {/* Weekly Columns */}
              <div className="ss-week-grid">
                {HERO_TIMETABLE_DAYS.map((col) => (
                  <div key={col.day} className="ss-week-col card">
                    <div className="ss-week-day">{col.day}</div>
                    <div className="ss-week-items">
                      {col.items.map((item) => (
                        <div
                          key={`${col.day}-${item.title}`}
                          className={`ss-block ss-block-${item.kind}${item.conflict ? ' ss-block-has-conflict' : ''}`}
                        >
                          <div className="ss-block-head">
                            {item.kind === 'class' && <AcademicCapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                            {item.kind === 'shift' && <BriefcaseIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                            {item.kind === 'study' && <BookOpenIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                            <span className="ss-block-title">{item.title}</span>
                          </div>
                          <div className="ss-block-meta">{item.meta}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="ss-preview-legend">
                <span><i className="ss-dot ss-dot-class" /> University class</span>
                <span><i className="ss-dot ss-dot-shift" /> Work shift</span>
                <span><i className="ss-dot ss-dot-study" /> Study task</span>
                <span><i className="ss-dot ss-dot-conflict" /> Conflict alert</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Core Benefits */}
        <section id="features" className="ss-section ss-section-alt">
          <div className="ss-container">
            <motion.div className="ss-section-header" {...fadeUp}>
              <span className="ss-eyebrow">Core benefits</span>
              <h2 className="ss-section-title">Designed for real campus complexity.</h2>
              <p className="ss-section-desc">
                One system that supports academic structure while keeping individual work shifts and study planning flexible.
              </p>
            </motion.div>

            <div className="ss-benefits-grid grid-4">
              {CORE_BENEFITS.map((benefit) => {
                const Icon = benefit.icon;
                return (
                  <motion.div key={benefit.title} className="card card-hover glass-strong" {...fadeUp}>
                    <div className="ss-card-icon" style={{ background: 'var(--gradient-primary)' }}>
                      <Icon className="w-5 h-5 text-white" aria-hidden="true" />
                    </div>
                    <h3 className="ss-card-title">{benefit.title}</h3>
                    <p className="ss-card-text">{benefit.description}</p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. How SyncShift works */}
        <section id="how-it-works" className="ss-section">
          <div className="ss-container">
            <motion.div className="ss-section-header" {...fadeUp}>
              <span className="ss-eyebrow">How it works</span>
              <h2 className="ss-section-title">From institutional timetable to personal week.</h2>
              <p className="ss-section-desc">
                Four connected stages ensure students, professors, and administrators always work from accurate schedules.
              </p>
            </motion.div>

            <div className="ss-steps-grid grid-4">
              {HOW_IT_WORKS.map((item) => (
                <motion.div key={item.step} className="card card-hover glass-strong" {...fadeUp}>
                  <span className="ss-step-num" style={{ background: 'var(--gradient-primary)' }}>{item.step}</span>
                  <h3 className="ss-card-title">{item.title}</h3>
                  <p className="ss-card-text">{item.description}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* 4, 5, 6. Student, Professor, and University Administration Experiences */}
        <section id="experiences" className="ss-section ss-section-alt">
          <div className="ss-container">
            <motion.div className="ss-section-header" {...fadeUp}>
              <span className="ss-eyebrow">Role-specific workspaces</span>
              <h2 className="ss-section-title">Built for students, professors, and administration.</h2>
              <p className="ss-section-desc">
                Select a role below to see how SyncShift organizes tools, schedules, and permissions for every member of campus.
              </p>
            </motion.div>

            {/* Accessible Interactive Role Switcher */}
            <div className="ss-role-tabs" role="tablist" aria-label="Workspace roles">
              {ROLE_EXPERIENCES.map((item, idx) => {
                const isSelected = activeRole === item.id;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      roleTabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${item.id}`}
                    aria-selected={isSelected}
                    aria-controls={`panel-${item.id}`}
                    onClick={() => setActiveRole(item.id)}
                    onKeyDown={(e) => handleRoleKeyDown(e, idx)}
                    className={`ss-role-tab${isSelected ? ' ss-role-tab-active' : ''}`}
                  >
                    {item.id === 'student' ? 'Students' : item.id === 'professor' ? 'Professors' : 'University Administration'}
                  </button>
                );
              })}
            </div>

            <div
              id={`panel-${selectedRoleExperience.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${selectedRoleExperience.id}`}
              className="ss-role-showcase card glass-strong"
            >
              <div className="ss-role-info">
                <span className="ss-role-badge">{selectedRoleExperience.badge}</span>
                <h3 className="ss-role-heading">{selectedRoleExperience.heading}</h3>
                <p className="ss-role-summary">{selectedRoleExperience.summary}</p>
                <ul className="ss-role-list">
                  {selectedRoleExperience.highlights.map((pt) => (
                    <li key={pt}>
                      <CheckCircleIcon className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <p className="ss-role-boundary">{selectedRoleExperience.boundaryNote}</p>
              </div>

              <div className="ss-role-visual" aria-hidden="true">
                <CampusIllustration role={selectedRoleExperience.id} />
              </div>
            </div>

            {/* Dedicated 3-column summary cards for Student, Professor, and Administration scanability */}
            <div className="ss-three-portals grid-3">
              <article className="card card-hover glass-strong">
                <div className="ss-portal-label">
                  <AcademicCapIcon className="w-4 h-4 text-primary-500" aria-hidden="true" />
                  <span>Student experience</span>
                </div>
                <h3 className="ss-card-title">Courses, shifts &amp; smart planning</h3>
                <p className="ss-card-text">
                  Track university courses, part-time work shifts, deadlines, conflict alerts, and AI-assisted study blocks in one personal view.
                </p>
              </article>

              <article className="card card-hover glass-strong">
                <div className="ss-portal-label">
                  <CalendarDaysIcon className="w-4 h-4 text-sky-500" aria-hidden="true" />
                  <span>Professor experience</span>
                </div>
                <h3 className="ss-card-title">Teaching schedule &amp; sections</h3>
                <p className="ss-card-text">
                  Manage assigned lectures, section announcements, and class events alongside private preparation tasks without administrative clutter.
                </p>
              </article>

              <article className="card card-hover glass-strong">
                <div className="ss-portal-label">
                  <BuildingLibraryIcon className="w-4 h-4 text-teal-500" aria-hidden="true" />
                  <span>University administration</span>
                </div>
                <h3 className="ss-card-title">Timetables, impact &amp; audit logs</h3>
                <p className="ss-card-text">
                  Configure departments, courses, rooms, and terms, test schedule changes with impact analysis, and publish versioned timetables.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 7. Privacy, security & FAQ */}
        <section id="privacy" className="ss-section">
          <div className="ss-container ss-privacy-faq-grid">
            <motion.div className="card card-hover glass-strong ss-privacy-card" {...fadeUp}>
              <span className="ss-eyebrow">Privacy &amp; security</span>
              <h2 className="ss-section-title">Clear boundaries across every institution.</h2>
              <p className="ss-section-desc">
                Institutional isolation and verified email authentication protect student privacy and university timetable integrity.
              </p>

              <ul className="ss-privacy-points">
                <li>
                  <ShieldCheckIcon className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
                  <div>
                    <strong>Verified email onboarding</strong>
                    <p>New email registrations require single-use token verification before sign-in access is granted.</p>
                  </div>
                </li>
                <li>
                  <ShieldCheckIcon className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
                  <div>
                    <strong>Private shift &amp; task isolation</strong>
                    <p>Student work shifts, personal events, and study tasks are never exposed to administrators or professors.</p>
                  </div>
                </li>
                <li>
                  <ShieldCheckIcon className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
                  <div>
                    <strong>Server-side role enforcement</strong>
                    <p>Every endpoint validates active session version, membership role, and university tenant ownership.</p>
                  </div>
                </li>
              </ul>
            </motion.div>

            <div id="faq" className="ss-faq-wrap">
              <span className="ss-eyebrow">Questions</span>
              <h2 className="ss-section-title">Frequently asked questions</h2>
              <div className="ss-faq-list">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q} className="card ss-faq-item">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="ss-faq-trigger"
                      >
                        <span>{item.q}</span>
                        <ChevronDownIcon
                          className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpen && <p className="ss-faq-answer">{item.a}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 8. Final CTA */}
        <section className="ss-section ss-cta-section">
          <div className="ss-container ss-cta-box card glass-strong" style={{ background: 'var(--gradient-primary)' }}>
            <div>
              <h2 className="ss-cta-title" style={{ color: 'white' }}>Ready to bring your week together?</h2>
              <p className="ss-cta-desc" style={{ color: 'rgba(255,255,255,0.9)' }}>
                Create a personal account or sign in with your existing university credentials.
              </p>
            </div>
            <div className="ss-cta-actions">
              <Link href="/signup" className="btn btn-lg" style={{ background: 'white', color: 'var(--primary-600)' }}>
                <span>Explore SyncShift</span>
                <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link href="/login" className="btn btn-lg" style={{ background: 'rgba(255,255,255,0.15)', color: 'white', borderColor: 'rgba(255,255,255,0.3)' }}>
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* 9. Footer */}
      <footer className="ss-footer">
        <div className="ss-container ss-footer-inner">
          <div className="ss-footer-brand">
            <Brand />
            <p className="ss-footer-note">
              Academic timetabling, teaching schedules, and private study &amp; shift planning in one workspace.
            </p>
          </div>
          <div className="ss-footer-links">
            <a href="#product-overview">Product overview</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQ</a>
            <Link href="/login">Sign in</Link>
            <Link href="/signup">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}