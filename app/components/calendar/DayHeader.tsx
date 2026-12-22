'use client';

import React from 'react';
import { BlockOut } from '@/lib/api';

interface DayHeaderProps {
  dayName: string;
  dateStr: string;
  dayNumber: string;
  isToday: boolean;
  dayBlocks: BlockOut[];
}

export default function DayHeader({
  dayName,
  dateStr,
  dayNumber,
  isToday,
  dayBlocks,
}: DayHeaderProps) {
  const totalMinutes = dayBlocks.reduce((acc, b) => {
    const sParts = b.start_time.split(':');
    const eParts = b.end_time.split(':');
    const s = parseInt(sParts[0], 10) * 60 + parseInt(sParts[1], 10);
    const e = parseInt(eParts[0], 10) * 60 + parseInt(eParts[1], 10);
    return acc + Math.max(0, e - s);
  }, 0);

  const totalHours = (totalMinutes / 60).toFixed(1);
  const hasWorkload = totalMinutes > 0;

  const workloadColor =
    totalMinutes >= 7 * 60
      ? 'text-[var(--status-warning-text)] bg-[var(--status-warning-bg)] border-amber-500/30'
      : totalMinutes >= 4 * 60
      ? 'text-[var(--brand-accent)] bg-[var(--accent-soft)] border-[var(--brand-accent)]/30'
      : 'text-[var(--text-muted)] bg-[var(--bg-secondary)] border-[var(--border-color)]';

  return (
    <div
      title={dateStr}
      className={`h-[76px] py-1.5 px-1 sm:px-2 text-center border-b border-[var(--border-color)] sticky top-0 z-20 backdrop-blur-md transition-colors flex flex-col justify-center ${
        isToday
          ? 'bg-[var(--accent-soft)]/60'
          : 'bg-[var(--bg-card)]/95'
      }`}
    >
      <p
        className={`text-[11px] uppercase tracking-wider font-bold leading-none ${
          isToday ? 'text-[var(--brand-accent)]' : 'text-[var(--text-secondary)]'
        }`}
      >
        {dayName}
      </p>

      <div className="flex items-center justify-center gap-1.5 my-1">
        <span
          className={`inline-flex items-center justify-center w-7 h-7 text-sm font-bold rounded-full transition ${
            isToday
              ? 'bg-[var(--accent-primary)] text-white shadow-xs'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
          }`}
        >
          {dayNumber}
        </span>
        {isToday && (
          <span className="hidden sm:inline-block text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--brand-accent)] border border-[var(--brand-accent)]/30 leading-none">
            Today
          </span>
        )}
      </div>

      <div className="flex items-center justify-center">
        {hasWorkload ? (
          <span
            title={`${totalHours} hours scheduled on ${dayName}`}
            className={`text-[10px] px-1.5 py-0.5 rounded-full border inline-flex items-center gap-1 leading-none font-medium tabular-nums ${workloadColor}`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                totalMinutes >= 7 * 60
                  ? 'bg-amber-500'
                  : totalMinutes >= 4 * 60
                  ? 'bg-[var(--brand-accent)]'
                  : 'bg-[var(--text-muted)]'
              }`}
            />
            <span>{totalHours}h</span>
          </span>
        ) : (
          <span className="text-[10px] text-[var(--text-muted)] leading-none opacity-60 tabular-nums">
            0h
          </span>
        )}
      </div>
    </div>
  );
}
