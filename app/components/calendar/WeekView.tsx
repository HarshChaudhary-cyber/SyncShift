'use client';

import ScheduleIcon from "@/components/ui/ScheduleIcon";

import React, { useState } from 'react';
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragOverlay,
} from '@dnd-kit/core';
import { addDays, parseISO, format } from 'date-fns';
import { useCalendar } from '@/context/CalendarContext';
import { useAuthContext } from '@/context/AuthContext';
import { BlockOut } from '@/lib/api';
import DayColumn from './DayColumn';
import TimeGutter from './TimeGutter';
import ClientOnlyDnd from '@/components/ClientOnlyDnd';
import { resolveMobileDayIndex } from '@/lib/frontend-helpers.mjs';

interface WeekViewProps {
  onBlockClick: (block: BlockOut) => void;
  onSlotClick?: (dayIndex: number, startTime: string, endTime: string) => void;
  onReplanStudy?: (taskId: number) => Promise<void> | void;
}

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 76;

const ALL_DAYS_MONDAY = [
  { index: 1, name: 'Monday', short: 'Mon' },
  { index: 2, name: 'Tuesday', short: 'Tue' },
  { index: 3, name: 'Wednesday', short: 'Wed' },
  { index: 4, name: 'Thursday', short: 'Thu' },
  { index: 5, name: 'Friday', short: 'Fri' },
  { index: 6, name: 'Saturday', short: 'Sat' },
  { index: 0, name: 'Sunday', short: 'Sun' },
];

const ALL_DAYS_SUNDAY = [
  { index: 0, name: 'Sunday', short: 'Sun' },
  { index: 1, name: 'Monday', short: 'Mon' },
  { index: 2, name: 'Tuesday', short: 'Tue' },
  { index: 3, name: 'Wednesday', short: 'Wed' },
  { index: 4, name: 'Thursday', short: 'Thu' },
  { index: 5, name: 'Friday', short: 'Fri' },
  { index: 6, name: 'Saturday', short: 'Sat' },
];

/**
 * Returns today's YYYY-MM-DD in the user's timezone.
 */
function getTodayDateStr(timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function WeekView({ onBlockClick, onSlotClick, onReplanStudy }: WeekViewProps) {
  const { blocks, conflicts, weekStart, moveBlock, resizeBlock, deleteBlock, viewMode, weekStartsOn } =
    useCalendar();
  const { user } = useAuthContext();
  const timezone =
    user?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');

  const [activeDragBlock, setActiveDragBlock] = useState<BlockOut | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const parseMinutes = (t: string) => {
    const p = t.split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  };

  const toTimeString = (m: number) => {
    const h = Math.floor(m / 60);
    const min = m % 60;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragBlock(null);
    const { active, over, delta } = event;
    if (!active?.data?.current?.block) return;

    const block = active.data.current.block as BlockOut;
    if (block.id < 0) return;
    const targetDayIndex =
      over?.data?.current?.dayIndex !== undefined
        ? over.data.current.dayIndex
        : block.day_of_week;

    const origStart = parseMinutes(block.start_time);
    const origEnd = parseMinutes(block.end_time);
    const duration = origEnd - origStart;

    const deltaMinutes = Math.round(((delta.y / HOUR_HEIGHT) * 60) / 15) * 15;
    const minAllowed = START_HOUR * 60;
    const maxAllowed = END_HOUR * 60 - duration;
    const newStartMins = Math.max(minAllowed, Math.min(maxAllowed, origStart + deltaMinutes));
    const newEndMins = newStartMins + duration;

    const newStartStr = toTimeString(newStartMins);
    const newEndStr = toTimeString(newEndMins);

    if (
      targetDayIndex !== block.day_of_week ||
      newStartStr !== block.start_time.slice(0, 5) ||
      newEndStr !== block.end_time.slice(0, 5)
    ) {
      try {
        await moveBlock(
        block.id,
        targetDayIndex,
        newStartStr,
        newEndStr,
        block.occurrence_date || undefined,
        'this'
      );
      } catch {
        // CalendarContext restores the calendar and displays the API error.
      }
    }
  };

  const baseDate = parseISO(weekStart);
  const allDays = weekStartsOn === 0 ? ALL_DAYS_SUNDAY : ALL_DAYS_MONDAY;
  const activeDays = viewMode === '5day' ? allDays.slice(0, 5) : allDays;
  const todayStr = getTodayDateStr(timezone);

  const [mobileDayIdx, setMobileDayIdx] = useState<number>(() => {
    const todayMatch = activeDays.find((d, i) => format(addDays(baseDate, i), 'yyyy-MM-dd') === todayStr);
    return todayMatch ? todayMatch.index : activeDays[0]?.index ?? 1;
  });
  const [showMobileGrid, setShowMobileGrid] = useState(false);

  const resolvedMobileDayIdx = resolveMobileDayIndex(activeDays, mobileDayIdx);
  const selectedMobileDayPos = Math.max(0, activeDays.findIndex((d) => d.index === resolvedMobileDayIdx));
  const selectedMobileDay = activeDays[selectedMobileDayPos] || activeDays[0];
  const selectedMobileBlocks = blocks
    .filter((b) => b.day_of_week === selectedMobileDay?.index && !b.deleted)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  return (
    <ClientOnlyDnd>
      <DndContext
        sensors={sensors}
        onDragStart={(e) => setActiveDragBlock(e.active.data.current?.block || null)}
        onDragEnd={handleDragEnd}
      >
        <div className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-sm overflow-hidden flex flex-col text-[var(--text-primary)] transition-all">
          <div className="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-bold text-[var(--text-muted)] text-[11px] uppercase tracking-wider">
                Categories:
              </span>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--event-class)]" />
                <span className="font-semibold text-[var(--class-text)]">Class</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--event-shift)]" />
                <span className="font-semibold text-[var(--shift-text)]">Work Shift</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--event-study)]" />
                <span className="font-semibold text-[var(--study-text)]">Study</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--event-conflict)]" />
                <span className="font-bold text-[var(--status-danger-text)]">Conflict</span>
              </div>
            </div>

            <div className="text-[11px] text-[var(--text-muted)] hidden md:block">
              Click empty slot to add · Drag to reschedule · Drag bottom to resize
            </div>
            <button
              type="button"
              onClick={() => setShowMobileGrid((prev) => !prev)}
              className="md:hidden text-[11px] font-semibold text-[var(--brand-accent)] hover:underline cursor-pointer"
            >
              {showMobileGrid ? 'Switch to day agenda' : 'View scrollable grid'}
            </button>
          </div>

          {!showMobileGrid && selectedMobileDay && (
            <div className="md:hidden p-3 space-y-3">
              <div className="grid grid-cols-7 gap-1 bg-[var(--bg-secondary)] p-1 rounded-xl">
                {activeDays.map((d, i) => {
                  const dayDate = addDays(baseDate, i);
                  const dateIso = format(dayDate, 'yyyy-MM-dd');
                  const isToday = dateIso === todayStr;
                  const isSelected = d.index === selectedMobileDay.index;
                  const hasBlocks = blocks.some((b) => b.day_of_week === d.index && !b.deleted);
                  return (
                    <button
                      key={d.index}
                      type="button"
                      onClick={() => setMobileDayIdx(d.index)}
                      className={`py-2 px-1 rounded-lg flex flex-col items-center gap-0.5 text-center transition cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                          : isToday
                          ? 'bg-[var(--bg-card)] text-[var(--brand-accent)] font-semibold'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="text-[10px] uppercase">{d.short}</span>
                      <span className="text-xs font-bold">{format(dayDate, 'd')}</span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          hasBlocks
                            ? isSelected
                              ? 'bg-white'
                              : 'bg-[var(--brand-accent)]'
                            : 'bg-transparent'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {selectedMobileDay.name}, {format(addDays(baseDate, selectedMobileDayPos), 'MMM d')}
                </h3>
                {onSlotClick && (
                  <button
                    type="button"
                    onClick={() => onSlotClick(selectedMobileDay.index, '09:00', '10:00')}
                    className="btn btn-secondary btn-sm"
                  >
                    + Add block
                  </button>
                )}
              </div>

              {selectedMobileBlocks.length === 0 ? (
                <div className="py-8 px-4 text-center rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-primary)]">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">No events scheduled on this day.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedMobileBlocks.map((block) => {
                    const hasConflict = conflicts.some(
                      (c) => c.block_a_id === block.id || c.block_b_id === block.id
                    );
                    const toneBorder = hasConflict
                      ? 'border-l-[var(--event-conflict)] bg-[var(--status-danger-bg)]'
                      : block.type === 'shift'
                      ? 'border-l-[var(--event-shift)] bg-[var(--bg-primary)]'
                      : block.type === 'study'
                      ? 'border-l-[var(--event-study)] bg-[var(--bg-primary)]'
                      : 'border-l-[var(--event-class)] bg-[var(--bg-primary)]';
                    return (
                      <button
                        key={block.id}
                        type="button"
                        onClick={() => onBlockClick(block)}
                        className={`w-full text-left rounded-xl border border-[var(--border-color)] border-l-4 ${toneBorder} p-3 space-y-1 cursor-pointer`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {block.title}
                          </span>
                          <span className="text-[11px] font-medium uppercase text-[var(--text-muted)] shrink-0">
                            {hasConflict ? 'Conflict' : block.type}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          {block.start_time.slice(0, 5)} – {block.end_time.slice(0, 5)}
                          {block.location ? ` · ${block.location}` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div
            className={`${showMobileGrid ? 'block' : 'hidden md:block'} calendar-scroll overflow-x-auto w-full min-w-0`}
            tabIndex={0}
            role="region"
            aria-label="Weekly calendar, scroll horizontally for more days"
          >
            <div
              style={{
                minWidth: viewMode === '5day' ? '760px' : '1020px',
              }}
              className="flex"
            >
              {/* Sticky Time Gutter Column */}
              <TimeGutter
                startHour={START_HOUR}
                endHour={END_HOUR}
                hourHeight={HOUR_HEIGHT}
              />

              {/* Day Columns */}
              <div className="flex-1 flex divide-x divide-[var(--border-color)]">
                {activeDays.map((d, i) => {
                  const dayDate = addDays(baseDate, i);
                  const dateIso = format(dayDate, 'yyyy-MM-dd');
                  const isToday = dateIso === todayStr;
                  const dayBlocks = blocks.filter(
                    (b) => b.day_of_week === d.index && !b.deleted
                  );

                  return (
                    <DayColumn
                      key={d.index}
                      dayIndex={d.index}
                      dayName={d.short}
                      dateStr={format(dayDate, 'MMM d')}
                      dayNumber={format(dayDate, 'd')}
                      isToday={isToday}
                      blocks={dayBlocks}
                      allBlocks={blocks}
                      conflicts={conflicts}
                      startHour={START_HOUR}
                      endHour={END_HOUR}
                      hourHeight={HOUR_HEIGHT}
                      onBlockClick={onBlockClick}
                      onBlockDelete={deleteBlock}
                      onBlockResize={resizeBlock}
                      onSlotClick={onSlotClick}
                      onReplanStudy={onReplanStudy}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Elevated Drag Overlay preview */}
        <DragOverlay>
          {activeDragBlock && (
            <div
              className={`rounded-lg border-2 px-3 py-2 shadow-2xl scale-[1.03] opacity-95 text-xs font-bold ring-2 ring-indigo-500/60 ${
                activeDragBlock.type === 'shift'
                  ? 'border-[var(--shift-border)] bg-[var(--shift-bg)] text-[var(--shift-text)]'
                  : activeDragBlock.type === 'study'
                  ? 'border-[var(--study-border)] bg-[var(--study-bg)] text-[var(--study-text)]'
                  : 'border-[var(--class-border)] bg-[var(--class-bg)] text-[var(--class-text)]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span>
                  {activeDragBlock.type === 'shift'
                    ? <ScheduleIcon name="work" />
                    : activeDragBlock.type === 'study'
                    ? <ScheduleIcon name="study" />
                    : <ScheduleIcon name="study" />}
                </span>
                <span>{activeDragBlock.title}</span>
              </div>
              <div className="text-[10px] font-mono mt-0.5 opacity-80">
                {activeDragBlock.start_time.slice(0, 5)} – {activeDragBlock.end_time.slice(0, 5)}
              </div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </ClientOnlyDnd>
  );
}
