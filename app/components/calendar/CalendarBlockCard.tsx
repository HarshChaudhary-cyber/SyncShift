'use client';

import { useRouter } from 'next/navigation';
import React, { useState, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import {
  BriefcaseIcon,
  BookOpenIcon,
  AcademicCapIcon,
  LockClosedIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { BlockOut, ConflictItem } from '@/lib/api';
import EventHoverCard from './EventHoverCard';
import { showErrorToast } from '@/lib/toast';
import { useCalendar } from '@/context/CalendarContext';
import { formatTimeRangeDisplay } from '@/lib/preferences';

interface CalendarBlockCardProps {
  block: BlockOut;
  allBlocks?: BlockOut[];
  conflicts: ConflictItem[];
  hourHeight: number;
  startHour: number;
  onClick: (block: BlockOut) => void;
  onDelete?: (id: number, scope?: 'this' | 'future' | 'all', occurrenceDate?: string) => void;
  onResizeEnd: (id: number, newEndTime: string, occurrenceDate?: string) => void;
  onReplanStudy?: (taskId: number) => Promise<void> | void;
}

export default function CalendarBlockCard({
  block,
  allBlocks,
  conflicts,
  hourHeight,
  startHour,
  onClick,
  onDelete,
  onResizeEnd,
  onReplanStudy,
}: CalendarBlockCardProps) {
  const router = useRouter();
  const { timeFormat } = useCalendar();
  const [isHovered, setIsHovered] = useState(false);
  const isOfficial = block.id < 0;
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const openBlock = () => {
    if (block.appointment_id && block.can_manage_appointment) {
      router.push('/appointments');
      return;
    }
    if (isOfficial) {
      if (block.class_id) router.push(`/classes/${block.class_id}`);
      else showErrorToast('This shared event is managed in its class timetable.');
    } else {
      onClick(block);
    }
  };

  const draggableId = block.occurrence_date
    ? `block-${block.id}-${block.occurrence_date}`
    : `block-${block.id}`;

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: draggableId,
    data: { block },
    disabled: isOfficial || Boolean(block.isSaving),
  });

  const parseToMinutes = (timeStr: string) => {
    const parts = timeStr.split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  };

  const formatMinutes = (minutes: number) => {
    const clamped = Math.max(0, Math.min(24 * 60 - 1, minutes));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const startMins = parseToMinutes(block.start_time);
  const endMins = parseToMinutes(block.end_time);
  const duration = Math.max(15, endMins - startMins);
  const top = ((startMins - startHour * 60) / 60) * hourHeight;
  const height = (duration / 60) * hourHeight;

  const activeConflict = conflicts.find(
    (c) => c.block_a_id === block.id || c.block_b_id === block.id
  );

  const conflictingBlockId = activeConflict
    ? activeConflict.block_a_id === block.id
      ? activeConflict.block_b_id
      : activeConflict.block_a_id
    : null;

  const conflictingBlock = allBlocks?.find((b) => b.id === conflictingBlockId);

  const studyTaskId =
    (block.type === 'study' ? block.study_task_id : null) ||
    (conflictingBlock?.type === 'study' ? conflictingBlock?.study_task_id : null);

  const style: React.CSSProperties = {
    top: `${Math.max(0, top)}px`,
    height: `${Math.max(30, height)}px`,
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    zIndex: isDragging ? 50 : isHovered ? 40 : 10,
    opacity: isDragging ? 0.8 : block.isSaving ? 0.65 : 1,
  };

  const handleMouseEnter = () => {
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(true);
    }, 150);
  };

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    setIsHovered(false);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isOfficial) return;
    if (confirm(`Delete "${block.title}"?`)) {
      onDelete?.(block.id, block.is_recurring ? 'this' : 'all', block.occurrence_date || undefined);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openBlock();
    }
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const initialHeight = height;

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener('mouseup', onMouseUp);
      const deltaY = upEvent.clientY - startY;
      const newHeight = Math.max(24, initialHeight + deltaY);
      const newDuration = Math.round(((newHeight / hourHeight) * 60) / 15) * 15;
      const targetEndMins = startMins + Math.max(15, newDuration);
      onResizeEnd(block.id, formatMinutes(targetEndMins), block.occurrence_date || undefined);
    };

    window.addEventListener('mouseup', onMouseUp);
  };

  const baseCategoryStyle =
    block.type === 'shift'
      ? 'border-[var(--shift-border)] bg-[var(--shift-bg)] text-[var(--shift-text)]'
      : block.type === 'study'
        ? 'border-[var(--study-border)] bg-[var(--study-bg)] text-[var(--study-text)]'
        : 'border-[var(--class-border)] bg-[var(--class-bg)] text-[var(--class-text)]';

  const conflictModifier = activeConflict
    ? '!border-rose-500 ring-2 ring-rose-500/70 shadow-md shadow-rose-500/20'
    : 'shadow-xs hover:shadow-md';

  const isShortBlock = duration <= 35;
  const canShowTwoLineTitle = height >= 82;
  const canShowLocation = Boolean(block.location) && height >= 78 && !activeConflict;

  const formattedTime = formatTimeRangeDisplay(block.start_time, block.end_time, timeFormat);
  const ariaLabel = `${block.title}, ${block.type} event, ${formattedTime}${
    block.location ? `, at ${block.location}` : ''
  }${activeConflict ? `, conflicting: ${activeConflict.overlap_minutes} minutes overlap` : ''}`;

  return (
    <div
      ref={setNodeRef}
      aria-label={ariaLabel}
      style={style}
      data-block-card="true"
      {...attributes}
      {...listeners}
      aria-disabled={Boolean(block.isSaving)}
      onClick={openBlock}
      title={`${block.title} · ${formattedTime}${block.location ? ` · ${block.location}` : ''}`}
      onKeyDown={handleKeyDown}
      onContextMenu={handleContextMenu}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`group absolute left-1 right-1 rounded-lg border px-2 py-1.5 overflow-hidden flex flex-col justify-between select-none transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] ${
        block.isSaving
          ? 'pointer-events-none ring-1 ring-[var(--brand-accent)]/50'
          : isOfficial
            ? 'cursor-pointer'
            : isDragging
              ? 'cursor-grabbing shadow-2xl scale-[1.02]'
              : 'cursor-grab active:cursor-grabbing hover:-translate-y-0.5'
      } ${baseCategoryStyle} ${conflictModifier}`}
    >
      <div className="min-w-0 space-y-0.5">
        {/* Title Row */}
        <div className="flex items-start justify-between gap-1 min-w-0">
          <div className="flex items-start gap-1 min-w-0 flex-1">
            {block.type === 'shift' && (
              <BriefcaseIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-85" aria-hidden="true" />
            )}
            {block.type === 'study' && (
              <BookOpenIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-85" aria-hidden="true" />
            )}
            {block.type === 'class' && (
              <AcademicCapIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-85" aria-hidden="true" />
            )}
            <span
              className={`font-semibold text-[11.5px] leading-[1.25] min-w-0 ${
                canShowTwoLineTitle ? 'line-clamp-2' : 'truncate'
              }`}
            >
              {block.title}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
            {block.isSaving && (
              <span className="text-[8px] font-bold px-1 py-0.5 bg-[var(--accent-primary)] text-white rounded animate-pulse leading-none">
                SAVING
              </span>
            )}
            {activeConflict && (
              <span className="text-[8px] font-bold px-1 py-0.5 bg-rose-600 text-white rounded flex items-center gap-0.5 leading-none">
                <ExclamationTriangleIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                {!isShortBlock && <span>CLASH</span>}
              </span>
            )}
            {isOfficial && !activeConflict && (
              <LockClosedIcon
                className="w-3 h-3 shrink-0 opacity-65"
                title="Managed in class workspace"
                aria-label="Shared class, read-only here"
              />
            )}
            {block.is_recurring && !activeConflict && (
              <ArrowPathIcon
                className="w-3 h-3 shrink-0 opacity-65"
                title={block.recurrence_interval === 2 ? 'Repeats every 2 weeks' : 'Repeats weekly'}
                aria-hidden="true"
              />
            )}
            {block.is_exception && (
              <span
                className="shrink-0 text-[8px] px-1 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30 leading-none"
                title="Modified occurrence"
              >
                mod
              </span>
            )}
          </div>
        </div>

        {/* Dedicated Single-Line Time Row */}
        {!isShortBlock && (
          <div className="text-[10.5px] leading-tight opacity-90 whitespace-nowrap truncate tabular-nums">
            {formattedTime}
          </div>
        )}

        {/* Dedicated Location Row */}
        {canShowLocation && (
          <div className="text-[10px] leading-tight opacity-75 truncate">
            {block.location}
          </div>
        )}
      </div>

      {/* Conflict Replan Footer */}
      {activeConflict && !isShortBlock && (
        <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-rose-600 dark:text-rose-400 pt-0.5">
          <span className="truncate">{activeConflict.overlap_minutes}m overlap</span>
          {studyTaskId && onReplanStudy && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReplanStudy(studyTaskId);
              }}
              className="px-1.5 py-0.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white rounded text-[9px] font-semibold transition cursor-pointer shrink-0 leading-none"
              title="Move study session into an open free gap"
            >
              Replan
            </button>
          )}
        </div>
      )}

      {!isOfficial && (
        <div
          onMouseDown={handleResizeStart}
          title="Drag edge to resize duration"
          aria-label="Resize duration"
          className="absolute bottom-0 left-0 right-0 h-2 cursor-s-resize hover:bg-black/15 dark:hover:bg-white/20 rounded-b-lg transition"
        />
      )}

      {isHovered && !isDragging && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-[calc(100%+8px)] hidden md:block">
          <EventHoverCard
            block={block}
            activeConflict={activeConflict}
            conflictingBlock={conflictingBlock}
            durationMinutes={duration}
          />
        </div>
      )}
    </div>
  );
}
