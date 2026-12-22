'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { MoonIcon, SunIcon, ArrowLeftIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { useThemeContext } from '@/context/ThemeContext';
import Brand from '@/components/ui/Brand';
import './auth.css';

export default function AuthFrame({ children }: { children: ReactNode }) {
  const { resolvedTheme, toggleTheme } = useThemeContext();
  return (
    <div className="auth-shell">
      {/* Left Visual Split Panel */}
      <aside className="auth-media-panel" aria-label="SyncShift platform overview">
        <Image
          src="/images/auth-library.webp"
          alt="Calm sunlit timber university library reading hall"
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 48vw"
          className="auth-media-img"
        />
        <div className="auth-media-scrim" />

        <div className="auth-media-inner">
          <div className="auth-media-top">
            <Link href="/" className="auth-brand-light">
              <span className="syncshift-mark" aria-hidden="true">
                <i className="w-1 h-4 bg-white rounded-sm inline-block" />
                <i className="w-1 h-5 bg-emerald-300 rounded-sm inline-block mx-0.5" />
                <i className="w-1 h-3 bg-white rounded-sm inline-block" />
              </span>
              <span className="font-bold text-lg tracking-tight text-white">SyncShift.</span>
            </Link>
          </div>

          <div className="auth-media-copy">
            <p className="auth-media-kicker">Academic &amp; Personal Workspace</p>
            <h2>Every class, teaching block, and shift in clear view.</h2>
            <p className="auth-media-sub">
              University-managed schedules stay authoritative while personal work shifts and study plans remain completely private to you.
            </p>
            <div className="auth-media-trust">
              <ShieldCheckIcon className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Email-verified onboarding &amp; role-scoped institutional access</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form Column */}
      <div className="auth-form-panel">
        <header className="auth-topbar">
          <div className="auth-topbar-brand-mobile">
            <Brand />
          </div>
          <div className="auth-topbar-actions">
            <Link href="/" className="auth-home-link">
              <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
              <span>Back to home</span>
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="auth-theme-btn"
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {resolvedTheme === 'dark' ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
            </button>
          </div>
        </header>

        <main className="auth-main">
          <section className="auth-container" aria-label="Account authentication">
            {children}
          </section>
        </main>

        <footer className="auth-footer">
          <span>Students · Faculty · University Administration</span>
        </footer>
      </div>
    </div>
  );
}
