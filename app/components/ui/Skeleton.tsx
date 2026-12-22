'use client';

import React from 'react';

export function CardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true" aria-label="Loading summary">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-5 space-y-3"
        >
          <div className="h-3.5 w-24 rounded animate-shimmer" />
          <div className="h-7 w-16 rounded animate-shimmer" />
          <div className="h-3 w-32 rounded animate-shimmer" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading schedule items">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex items-center justify-between gap-4"
        >
          <div className="space-y-2 flex-1">
            <div className="h-4 w-48 rounded animate-shimmer" />
            <div className="h-3 w-32 rounded animate-shimmer" />
          </div>
          <div className="h-6 w-20 rounded-full animate-shimmer" />
        </div>
      ))}
    </div>
  );
}
