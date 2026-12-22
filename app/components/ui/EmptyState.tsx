'use client';

import React from 'react';
import Link from 'next/link';

interface EmptyStateProps {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
}

export default function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionHref,
}: EmptyStateProps) {
  return (
    <div className="py-10 px-6 text-center rounded-xl border border-dashed border-[var(--border-secondary)] bg-[var(--bg-secondary)]/45 space-y-3">
      <div className="w-11 h-11 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] flex items-center justify-center mx-auto shadow-xs">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{description}</p>
      </div>
      {actionLabel && actionHref && (
        <div className="pt-1">
          <Link href={actionHref} className="btn btn-primary btn-sm">
            {actionLabel}
          </Link>
        </div>
      )}
      {actionLabel && onAction && !actionHref && (
        <div className="pt-1">
          <button type="button" onClick={onAction} className="btn btn-primary btn-sm">
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
