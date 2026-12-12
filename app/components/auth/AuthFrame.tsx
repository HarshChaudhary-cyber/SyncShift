'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { MoonIcon, SunIcon, ArrowLeftIcon } from '@heroicons/react/24/outline';
import { useThemeContext } from '@/context/ThemeContext';
import Brand from '@/components/ui/Brand';
import './auth.css';

export default function AuthFrame({ children }: { children: ReactNode }) {
  const { resolvedTheme, toggleTheme } = useThemeContext();
  return (
    <div className="auth-page">
      <header className="auth-header">
        <Brand />
        <div className="auth-header-actions">
          <Link href="/" className="auth-home">
            <ArrowLeftIcon aria-hidden="true" />
            <span>Back to home</span>
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="auth-theme-btn"
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {resolvedTheme === 'dark' ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
          </button>
        </div>
      </header>
      <main className="auth-main">
        <section className="auth-panel" aria-label="Account access">
          {children}
        </section>
      </main>
      <footer className="auth-footer">
        <span>Students · Faculty · University administration</span>
      </footer>
    </div>
  );
}
