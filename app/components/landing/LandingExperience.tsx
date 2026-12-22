'use client';

import { useState, useRef } from 'react';
import Image from 'next/image';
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
  ClockIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline';
import Brand from '@/components/ui/Brand';
import { useThemeContext } from '@/context/ThemeContext';
import { useCampusReducedMotion } from './useCampusPreferences';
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
      { title: 'CS201 Algorithms', meta: '09:00 – 10:30 · Hall B', kind: 'class' },
      { title: 'Algorithms Problem Set', meta: '14:00 – 15:30 · Study block', kind: 'study' },
    ],
  },
  {
    day: 'Tue',
    items: [
      { title: 'CS201-B Lab', meta: '14:00 – 15:30 · Lab 3', kind: 'class' },
      { title: 'Library Circulation Desk', meta: '15:00 – 18:00 · Shift', kind: 'shift', conflict: true },
    ],
  },
  {
    day: 'Wed',
    items: [
      { title: 'MATH210 Linear Algebra', meta: '10:00 – 11:30 · Rm 204', kind: 'class' },
      { title: 'Exam Review Block', meta: '16:00 – 17:30 · Planned', kind: 'study' },
    ],
  },
  {
    day: 'Thu',
    items: [
      { title: 'Campus Bookstore Shift', meta: '12:00 – 16:00 · Shift', kind: 'shift' },
    ],
  },
];

const CORE_FEATURES = [
  {
    title: 'Unified Academic & Personal Calendar',
    description:
      'Published university lectures, assigned sections, part-time work shifts, and study deadlines share a single conflict-aware timeline.',
    icon: CalendarDaysIcon,
    accent: 'indigo',
  },
  {
    title: 'Automated Overlap & Work-Hour Guards',
    description:
      'SyncShift flags overlapping meetings and tracks weekly employment caps before you commit to extra shifts or reschedule study blocks.',
    icon: ExclamationTriangleIcon,
    accent: 'amber',
  },
  {
    title: 'Review-First Smart Study Planner',
    description:
      'Break coursework deadlines into realistic sessions inside free calendar windows, inspecting and adjusting every slot before saving.',
    icon: ClockIcon,
    accent: 'teal',
  },
  {
    title: 'Ask SyncShift AI Assistant',
    description:
      'Query conflicts, room locations, and free study gaps in plain language — while respecting permissions and requiring validation before edits.',
    icon: SparklesIcon,
    accent: 'indigo',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Establish institutional structure',
    description: 'Administrators configure departments, courses, sections, rooms, and academic terms with draft-to-publish controls.',
  },
  {
    step: '02',
    title: 'Coordinate faculty teaching loads',
    description: 'Professors review assigned sections, post class announcements, manage class events, and organize private preparation tasks.',
  },
  {
    step: '03',
    title: 'Synchronize student timetables',
    description: 'Published academic timetable updates flow automatically into enrolled student calendars without manual data entry.',
  },
  {
    step: '04',
    title: 'Protect work shifts & study time',
    description: 'Students add employment shifts and deadlines while conflict checks and weekly hour caps keep personal schedules sustainable.',
  },
];

const FAQS = [
  {
    q: 'How are student, professor, and administrator roles assigned?',
    a: 'Public registration creates a personal workspace only and requires email ownership verification. Student, professor, and administrator institutional roles are provisioned and verified separately by authorized university administrators.',
  },
  {
    q: 'Can university administrators view student work shifts or private study tasks?',
    a: 'No. Work shifts, personal calendar blocks, and study tasks belong exclusively to the owning user. University administrators access institutional structure, section rosters, and academic timetables only.',
  },
  {
    q: 'Does SyncShift depend on an external AI key to operate?',
    a: 'No. Timetabling, weekly calendars, shift tracking, conflict detection, and deterministic study planning all run natively without an AI API key. The conversational AI assistant activates when configured and always validates schedule rules.',
  },
  {
    q: 'How are email ownership and sessions secured?',
    a: 'New email registrations verify ownership via single-use SHA-256 hashed tokens with expiration and rate limiting. Password changes and resets revoke existing active sessions via session-version validation.',
  },
];

export default function LandingExperience() {
  const { resolvedTheme, toggleTheme } = useThemeContext();
  const reducedMotion = useCampusReducedMotion();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileToggleRef = useRef<HTMLButtonElement | null>(null);

  const reveal = reducedMotion
    ? {}
    : {
      initial: { opacity: 0, y: 14 },
      whileInView: { opacity: 1, y: 0 },
      viewport: { once: true, amount: 0.15 },
      transition: { duration: 0.35, ease: 'easeOut' as const },
    };

  return (
    <div className="ss-landing">
      <a className="ss-skip" href="#main">
        Skip to main content
      </a>

      {/* Sticky Navigation Header */}
      <header className="ss-header-wrap">
        <div className="ss-container ss-header">
          <Brand />

          <nav className="ss-nav" aria-label="Primary navigation">
            <a href="#product">Product</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#for-universities">For universities</a>
          </nav>

          <div className="ss-header-actions">
            <button
              type="button"
              onClick={toggleTheme}
              className="ss-icon-btn"
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {resolvedTheme === 'dark' ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
            </button>
            <Link href="/login" className="ss-btn ss-btn-ghost ss-desktop-only">
              Sign in
            </Link>
            <Link href="/signup" className="ss-btn ss-btn-primary ss-desktop-only">
              Get started
            </Link>
            <button
              ref={mobileToggleRef}
              type="button"
              className="ss-icon-btn ss-mobile-only"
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
            <nav className="ss-container ss-mobile-menu-inner" aria-label="Mobile navigation">
              <a href="#product" onClick={() => setMobileMenuOpen(false)}>Product</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
              <a href="#for-universities" onClick={() => setMobileMenuOpen(false)}>For universities</a>
              <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
              <div className="ss-mobile-menu-ctas">
                <Link href="/login" className="ss-btn ss-btn-outline" onClick={() => setMobileMenuOpen(false)}>
                  Sign in
                </Link>
                <Link href="/signup" className="ss-btn ss-btn-primary" onClick={() => setMobileMenuOpen(false)}>
                  Get started
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="main">
        {/* Hero Composition with Editorial Campus Photography + Floating Product Preview */}
        <section className="ss-hero-wrap" aria-labelledby="hero-heading">
          <div className="ss-hero-media" aria-hidden="true">
            <Image
              src="/images/campus-hero.webp"
              alt=""
              fill
              priority
              sizes="100vw"
              className="ss-hero-img"
            />
            <div className="ss-hero-scrim" />
          </div>

          <div className="ss-container ss-hero-grid">
            <div className="ss-hero-copy">
              <span className="ss-hero-kicker">Academic &amp; Personal Scheduling Platform</span>
              <h1 id="hero-heading" className="ss-hero-title">
                Your university life, perfectly in sync.
              </h1>
              <p className="ss-hero-subtitle">
                Bring academic timetables, teaching schedules, work shifts and study plans together in one intelligent scheduling platform.
              </p>

              <div className="ss-hero-ctas">
                <Link href="/signup" className="ss-btn ss-btn-primary ss-btn-lg">
                  <span>Get started</span>
                  <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link href="/login" className="ss-btn ss-btn-hero-secondary ss-btn-lg">
                  Sign in to workspace
                </Link>
              </div>

              <ul className="ss-hero-pillars" aria-label="Platform capabilities">
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Published university timetables</span>
                </li>
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Work-hour &amp; conflict detection</span>
                </li>
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Private shifts &amp; study planning</span>
                </li>
              </ul>
            </div>

            {/* Realistic Product Schedule Overview Preview */}
            <div className="ss-preview-card" aria-label="Illustrative SyncShift weekly workspace preview">
              <div className="ss-preview-topbar">
                <div className="ss-preview-title-group">
                  <CalendarDaysIcon className="w-4 h-4 text-[var(--brand-accent)]" aria-hidden="true" />
                  <span>Weekly Schedule Overview</span>
                </div>
                <span className="ss-sample-badge">Illustrative preview · Synthetic data</span>
              </div>

              <div className="ss-insight-row">
                <div className="ss-conflict-pill">
                  <ExclamationTriangleIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Overlap alert: CS201-B Lab &amp; Tue Shift (30m)</span>
                </div>
                <div className="ss-hours-pill">Work hours: 14h / 20h cap</div>
              </div>

              <div className="ss-week-grid">
                {HERO_TIMETABLE_DAYS.map((col) => (
                  <div key={col.day} className="ss-week-col">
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
                <span><i className="ss-dot ss-dot-class" /> Class</span>
                <span><i className="ss-dot ss-dot-shift" /> Work shift</span>
                <span><i className="ss-dot ss-dot-study" /> Study block</span>
                <span><i className="ss-dot ss-dot-conflict" /> Conflict</span>
              </div>
            </div>
          </div>
        </section>

        {/* 1. Product Introduction — Photographic Split */}
        <section id="product" className="ss-section">
          <div className="ss-container ss-split-intro">
            <motion.div className="ss-intro-photo-frame" {...reveal}>
              <Image
                src="/images/student-study-space.webp"
                alt="Sunlit university study room with wooden desk, notebooks, and glass seminar space"
                width={1200}
                height={800}
                className="ss-cover-img"
              />
            </motion.div>

            <motion.div className="ss-intro-copy" {...reveal}>
              <span className="ss-eyebrow">Product introduction</span>
              <h2 className="ss-section-title">Designed for the reality of campus schedules.</h2>
              <p className="ss-section-desc">
                Academic terms rarely exist in isolation. Students balance lectures against part-time jobs; professors coordinate seminars alongside preparation and research; administrators keep rooms, faculty, and sections conflict-free.
              </p>
              <p className="ss-section-desc">
                SyncShift separates institutional authority from personal planning privacy — synchronizing university-published schedules while keeping private work shifts and tasks strictly in each user&apos;s own workspace.
              </p>
              <div className="ss-intro-stats">
                <div>
                  <strong>Role-scoped</strong>
                  <span>Student, Teaching, and Admin workspaces</span>
                </div>
                <div>
                  <strong>Tenant-isolated</strong>
                  <span>Strict institution boundaries enforced server-side</span>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 2. Core Features */}
        <section id="features" className="ss-section ss-section-alt">
          <div className="ss-container">
            <motion.div className="ss-section-header" {...reveal}>
              <span className="ss-eyebrow">Core features</span>
              <h2 className="ss-section-title">Precision scheduling without manual spreadsheets.</h2>
              <p className="ss-section-desc">
                Every workflow in SyncShift connects back to real conflict checks, institutional timetables, and review-before-apply study plans.
              </p>
            </motion.div>

            <div className="ss-features-bento">
              {CORE_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <motion.article key={feat.title} className="ss-feature-card" {...reveal}>
                    <div className={`ss-feature-icon ss-icon-${feat.accent}`}>
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3>{feat.title}</h3>
                    <p>{feat.description}</p>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3 & 4. Student Experience & Professor Experience (Contrasting Two-Column Layout) */}
        <section className="ss-section">
          <div className="ss-container ss-two-experiences">
            <motion.article className="ss-exp-panel" {...reveal}>
              <div className="ss-exp-tag">
                <AcademicCapIcon className="w-4 h-4 text-[var(--brand-accent)]" aria-hidden="true" />
                <span>Student experience</span>
              </div>
              <h2 className="ss-exp-title">Stay ahead of classes, shifts, and coursework.</h2>
              <p className="ss-exp-desc">
                See published course sections alongside part-time shifts and study blocks in a clear day-by-day and weekly view.
              </p>
              <ul className="ss-check-list">
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                  <span>Automatic class schedule sync from university timetable releases</span>
                </li>
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                  <span>Weekly work-hour cap meter with shift overlap notifications</span>
                </li>
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                  <span>Smart study task splitting with conflict-checked slot previews</span>
                </li>
              </ul>
            </motion.article>

            <motion.article className="ss-exp-panel ss-exp-panel-subtle" {...reveal}>
              <div className="ss-exp-tag">
                <BookOpenIcon className="w-4 h-4 text-[var(--accent-teal)]" aria-hidden="true" />
                <span>Professor experience</span>
              </div>
              <h2 className="ss-exp-title">Assigned teaching and preparation in clear focus.</h2>
              <p className="ss-exp-desc">
                Access assigned sections, manage class announcements and lecture events, and plan personal grading or research privately.
              </p>
              <ul className="ss-check-list">
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                  <span>Today&apos;s assigned lectures and recorded teaching progress</span>
                </li>
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                  <span>Draft and published shared class events with section announcements</span>
                </li>
                <li>
                  <CheckCircleIcon className="w-4 h-4 text-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                  <span>Private calendar &amp; prep tasks isolated from student records</span>
                </li>
              </ul>
            </motion.article>
          </div>
        </section>

        {/* 5. University Administration Experience (Full Editorial Photographic Feature) */}
        <section id="for-universities" className="ss-section ss-section-alt">
          <div className="ss-container ss-admin-feature">
            <motion.div className="ss-admin-copy" {...reveal}>
              <span className="ss-eyebrow">University administration</span>
              <h2 className="ss-section-title">Publish master timetables with room, faculty, and student impact clarity.</h2>
              <p className="ss-section-desc">
                Manage academic departments, courses, sections, instructors, rooms, and student enrollments inside one structured institutional portal.
              </p>
              <div className="ss-admin-grid-mini">
                <div>
                  <strong>Draft &amp; publish workflow</strong>
                  <p>Test schedule modifications with room/instructor conflict checks and impact analysis before publishing.</p>
                </div>
                <div>
                  <strong>Governance &amp; audit logs</strong>
                  <p>Role-gated management actions with full institutional audit history and controlled member invitations.</p>
                </div>
              </div>
              <div className="pt-2">
                <Link href="/login" className="ss-btn ss-btn-primary">
                  <span>Access university portal</span>
                  <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </motion.div>

            <motion.div className="ss-admin-photo-frame" {...reveal}>
              <Image
                src="/images/university-auditorium.webp"
                alt="Modern university lecture auditorium with warm timber seating and natural clerestory daylight"
                width={1344}
                height={756}
                loading="eager"
                className="ss-cover-img"
              />
            </motion.div>
          </div>
        </section>

        {/* 6. How SyncShift Works */}
        <section id="how-it-works" className="ss-section">
          <div className="ss-container">
            <motion.div className="ss-section-header" {...reveal}>
              <span className="ss-eyebrow">How it works</span>
              <h2 className="ss-section-title">Four connected steps from catalog to daily calendar.</h2>
            </motion.div>

            <div className="ss-timeline">
              {WORKFLOW_STEPS.map((item) => (
                <motion.div key={item.step} className="ss-timeline-item" {...reveal}>
                  <span className="ss-step-badge">{item.step}</span>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* 7. Security & Privacy + 8. FAQ */}
        <section id="faq" className="ss-section ss-section-alt">
          <div className="ss-container ss-privacy-faq-grid">
            <motion.div className="ss-security-box" {...reveal}>
              <span className="ss-eyebrow">Security &amp; privacy</span>
              <h2 className="ss-section-title">Built around strict access and data boundaries.</h2>
              <p className="ss-section-desc">
                Academic management never exposes personal employment shifts or private study notes. Every request validates authentication, email verification, and tenant membership on the server.
              </p>

              <ul className="ss-security-list">
                <li>
                  <ShieldCheckIcon className="w-5 h-5 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                  <div>
                    <strong>Single-use email verification</strong>
                    <p>Registrations require cryptographically hashed verification links before active login is permitted.</p>
                  </div>
                </li>
                <li>
                  <LockClosedIcon className="w-5 h-5 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                  <div>
                    <strong>Session-version revocation</strong>
                    <p>Password resets and password changes automatically invalidate earlier access tokens.</p>
                  </div>
                </li>
                <li>
                  <BuildingLibraryIcon className="w-5 h-5 text-[var(--accent-teal)] shrink-0" aria-hidden="true" />
                  <div>
                    <strong>Multi-university tenant isolation</strong>
                    <p>Departments, timetables, rosters, and audit logs remain strictly isolated per university.</p>
                  </div>
                </li>
              </ul>
            </motion.div>

            <div className="ss-faq-box">
              <span className="ss-eyebrow">Questions</span>
              <h2 className="ss-section-title">Frequently asked questions</h2>
              <div className="ss-faq-list">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q} className="ss-faq-item">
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

        {/* 9. Final CTA */}
        <section className="ss-final-cta-wrap">
          <div className="ss-container">
            <div className="ss-final-cta">
              <div className="ss-final-cta-bg" aria-hidden="true">
                <Image
                  src="/images/campus-hero.webp"
                  alt=""
                  fill
                  loading="eager"
                  sizes="(max-width: 1200px) 100vw, 1200px"
                  className="ss-hero-img"
                />
                <div className="ss-final-scrim" />
              </div>
              <div className="ss-final-cta-content">
                <h2>Ready to organize your academic term?</h2>
                <p>
                  Create a verified account or sign in with your university email or enrollment number.
                </p>
                <div className="ss-final-actions">
                  <Link href="/signup" className="ss-btn ss-btn-primary ss-btn-lg">
                    <span>Get started</span>
                    <ArrowRightIcon className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link href="/login" className="ss-btn ss-btn-hero-secondary ss-btn-lg">
                    Sign in
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 10. Professional Footer */}
      <footer className="ss-footer">
        <div className="ss-container ss-footer-grid">
          <div className="ss-footer-brand">
            <Brand />
            <p className="ss-footer-note">
              University timetabling, faculty teaching schedules, work-hour conflict protection, and personal study planning in one platform.
            </p>
          </div>
          <div className="ss-footer-cols">
            <div>
              <h4>Platform</h4>
              <a href="#product">Product overview</a>
              <a href="#features">Core features</a>
              <a href="#how-it-works">How it works</a>
              <a href="#for-universities">For universities</a>
            </div>
            <div>
              <h4>Access</h4>
              <Link href="/login">Sign in</Link>
              <Link href="/signup">Create account</Link>
              <Link href="/verify-email">Email verification</Link>
              <a href="#faq">FAQ</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
