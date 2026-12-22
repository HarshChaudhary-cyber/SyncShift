'use client';

import React from 'react';
import Link from 'next/link';

type StatTone = 'neutral' | 'indigo' | 'teal' | 'amber' | 'rose';

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  detail?: string;
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  tone?: StatTone;
  href?: string;
}

const TONE_CLASSES: Record<StatTone, string> = {
  neutral: 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]',
  indigo: 'bg-[var(--accent-soft)] text-[var(--brand-accent)]',
  teal: 'bg-[var(--teal-soft)] text-[var(--accent-teal)]',
  amber: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
  rose: 'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]',
};

export default function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'neutral',
  href,
}: StatCardProps) {
  const content = (
    <div className="h-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 sm:p-5 shadow-xs hover:border-[var(--border-secondary)] transition-colors flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {label}
        </span>
        {Icon && (
          <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${TONE_CLASSES[tone]}`}>
            <Icon className="w-4 h-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <div>
        <div className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] leading-none">
          {value}
        </div>
        {detail && <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-snug">{detail}</p>}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block rounded-xl focus-visible:outline-none">
        {content}
      </Link>
    );
  }

  return content;
}
