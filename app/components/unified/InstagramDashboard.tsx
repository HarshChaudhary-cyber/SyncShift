'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CalendarDaysIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  SparklesIcon,
  PlusIcon,
  ArrowUpTrayIcon,
  BriefcaseIcon,
  AcademicCapIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  HeartIcon,
  ChatBubbleOvalLeftIcon,
  FireIcon,
  MapPinIcon,
  BookmarkIcon,
  EllipsisHorizontalIcon,
  ShieldCheckIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import { HeartIcon as HeartSolid } from '@heroicons/react/24/solid';
import { DashboardData, StudyTask } from '@/lib/api';
import { useAuthContext } from '@/context/AuthContext';
import { formatTimeDisplay } from '@/lib/preferences';
import { openSyncShiftAssistant } from '@/components/assistant/SyncShiftAssistant';

interface InstagramDashboardProps {
  data: DashboardData;
  tasks: StudyTask[];
  onAddEvent: () => void;
  onImport: () => void;
  onReplanStudy: (taskId: number) => void;
}

export default function InstagramDashboard({
  data,
  tasks,
  onAddEvent,
  onImport,
  onReplanStudy,
}: InstagramDashboardProps) {
  const { user } = useAuthContext();
  const [likes, setLikes] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [activeStoryModal, setActiveStoryModal] = useState<string | null>(null);

  const toggleLike = (key: string) => {
    setLikes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSave = (key: string) => {
    setSaved((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const pendingTasks = tasks
    .filter((t) => !['completed', 'done'].includes(t.status))
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .slice(0, 4);

  const todayStr = data.today.date
    ? new Date(data.today.date + 'T12:00:00').toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      })
    : 'Today';

  const classBlocks = data.today.blocks.filter((b) => b.type === 'class');
  const shiftBlocks = data.today.blocks.filter((b) => b.type === 'shift');

  return (
    <div className="max-w-xl mx-auto space-y-6 pb-28 animate-fade-slide-up">

      {/* ──────────────────────────────────────────────────────────
          1. INSTAGRAM STORIES BAR (Top Stories)
          ────────────────────────────────────────────────────────── */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl p-4 shadow-sm backdrop-blur-md">
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
            <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
              Campus Stories & Live Feed
            </span>
          </div>
          <span className="text-[11px] font-bold text-[var(--text-muted)] bg-[var(--bg-secondary)] px-2.5 py-0.5 rounded-full">
            {todayStr}
          </span>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-2 pt-1 scrollbar-none">
          {/* Story: Today's Classes */}
          <button
            onClick={() => setActiveStoryModal('classes')}
            className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
          >
            <div className="w-16 h-16 rounded-full story-ring p-0.5 group-hover:scale-105 transition-all">
              <div className="w-full h-full rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-indigo-500 dark:text-indigo-400">
                <AcademicCapIcon className="w-7 h-7" />
              </div>
            </div>
            <span className="text-[11px] font-bold text-[var(--text-primary)]">
              Classes ({classBlocks.length})
            </span>
          </button>

          {/* Story: Work Shifts */}
          <button
            onClick={() => setActiveStoryModal('shifts')}
            className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
          >
            <div className="w-16 h-16 rounded-full story-ring-active p-0.5 group-hover:scale-105 transition-all">
              <div className="w-full h-full rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-emerald-500 dark:text-emerald-400">
                <BriefcaseIcon className="w-7 h-7" />
              </div>
            </div>
            <span className="text-[11px] font-bold text-[var(--text-primary)]">
              Shifts ({data.week.total_shift_hours}h)
            </span>
          </button>

          {/* Story: Conflicts & AI Status */}
          <button
            onClick={() => setActiveStoryModal('status')}
            className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
          >
            <div className={`w-16 h-16 rounded-full p-0.5 group-hover:scale-105 transition-all ${
              data.today.conflicts.length > 0 ? 'story-ring-conflict' : 'story-ring'
            }`}>
              <div className="w-full h-full rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-rose-500">
                {data.today.conflicts.length > 0 ? (
                  <ExclamationTriangleIcon className="w-7 h-7 animate-bounce" />
                ) : (
                  <ShieldCheckIcon className="w-7 h-7 text-emerald-500" />
                )}
              </div>
            </div>
            <span className="text-[11px] font-bold text-[var(--text-primary)]">
              {data.today.conflicts.length > 0 ? `${data.today.conflicts.length} Clashes` : 'Safe ✓'}
            </span>
          </button>

          {/* Story: Ask AI Assistant */}
          <button
            onClick={() => openSyncShiftAssistant()}
            className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
          >
            <div className="w-16 h-16 rounded-full story-ring p-0.5 group-hover:scale-105 transition-all">
              <div className="w-full h-full rounded-full bg-gradient-primary flex items-center justify-center text-white shadow-md">
                <SparklesIcon className="w-7 h-7 animate-spin" style={{ animationDuration: '6s' }} />
              </div>
            </div>
            <span className="text-[11px] font-bold text-[var(--text-primary)]">
              Ask AI ✨
            </span>
          </button>

          {/* Story: Add Event Shortcut */}
          <button
            onClick={onAddEvent}
            className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
          >
            <div className="w-16 h-16 rounded-full border-2 border-dashed border-[var(--border-strong)] flex items-center justify-center bg-[var(--bg-secondary)] group-hover:border-[var(--brand-accent)] group-hover:bg-[var(--brand-soft)] transition-all">
              <PlusIcon className="w-6 h-6 text-[var(--text-secondary)] group-hover:text-[var(--brand-accent)]" />
            </div>
            <span className="text-[11px] font-bold text-[var(--text-primary)]">
              Add Event
            </span>
          </button>
        </div>
      </div>

      {/* ──────────────────────────────────────────────────────────
          2. INSTAGRAM PROFILE METRICS BAR (Bio Stats)
          ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-4 text-center shadow-xs card-lift">
          <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)] block mb-1">
            Classes / Week
          </span>
          <span className="text-xl font-black text-indigo-600 dark:text-indigo-400">
            {data.week.total_class_hours} <small className="text-xs font-normal">hrs</small>
          </span>
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-4 text-center shadow-xs card-lift">
          <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)] block mb-1">
            Work Shifts
          </span>
          <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">
            {data.week.total_shift_hours} <small className="text-xs font-normal">/ {data.week.work_limit}h</small>
          </span>
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-4 text-center shadow-xs card-lift">
          <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)] block mb-1">
            Study Planned
          </span>
          <span className="text-xl font-black text-violet-600 dark:text-violet-400">
            {data.study?.planned_hours ?? 0} <small className="text-xs font-normal">hrs</small>
          </span>
        </div>
      </div>

      {/* ──────────────────────────────────────────────────────────
          3. INSTAGRAM POST CARD #1: "UP NEXT" HERO
          ────────────────────────────────────────────────────────── */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl overflow-hidden shadow-lg card-lift">
        {/* Post Header */}
        <div className="p-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-primary flex items-center justify-center text-white font-black text-sm shadow-sm ring-2 ring-indigo-500/30">
              {user?.display_name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-[var(--text-primary)]">
                  {user?.display_name || 'Student Portal'}
                </span>
                <span className="w-3.5 h-3.5 rounded-full bg-blue-500 text-white flex items-center justify-center text-[9px] font-bold">✓</span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)]">
                {data.next_up ? data.next_up.label : 'Active Now · University Campus'}
              </span>
            </div>
          </div>
          <button className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1">
            <EllipsisHorizontalIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Post Visual Content (Instagram Photo/Card style) */}
        <div className="p-6 bg-gradient-to-br from-indigo-500/10 via-purple-500/5 to-transparent">
          {data.next_up ? (
            <div className="space-y-4">
              <div className="flex items-baseline justify-between">
                <span className="text-3xl sm:text-4xl font-black tracking-tighter text-[var(--text-primary)]">
                  {formatTimeDisplay(data.next_up.block.start_time, user?.time_format)}
                </span>
                <span className="px-3 py-1 rounded-full bg-indigo-600 text-white text-xs font-bold shadow-xs">
                  {data.next_up.block.occurrence_date || 'Today'}
                </span>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-indigo-500/20">
                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 block mb-1">
                  ⚡ Next On Your Schedule
                </span>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  {data.next_up.block.title}
                </h2>
                {data.next_up.block.location && (
                  <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 mt-2 font-medium">
                    <MapPinIcon className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span>{data.next_up.block.location}</span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center py-8 space-y-3">
              <span className="text-5xl">🌴</span>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                You're all done for today!
              </h2>
              <p className="text-xs text-[var(--text-secondary)] max-w-xs mx-auto">
                No more events on your schedule. Enjoy your free time or schedule a study session.
              </p>
              <button
                onClick={onAddEvent}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-md transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <PlusIcon className="w-4 h-4" /> Add personal block
              </button>
            </div>
          )}
        </div>

        {/* Post Actions Bar (Like, Comment, Save) */}
        <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/30">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-4">
              <button
                onClick={() => toggleLike('next')}
                className="text-[var(--text-primary)] hover:text-rose-500 transition cursor-pointer"
              >
                {likes['next'] ? (
                  <HeartSolid className="w-6 h-6 text-rose-500 animate-spring-in" />
                ) : (
                  <HeartIcon className="w-6 h-6" />
                )}
              </button>
              <button
                onClick={() => openSyncShiftAssistant()}
                className="text-[var(--text-primary)] hover:text-indigo-500 transition cursor-pointer"
              >
                <ChatBubbleOvalLeftIcon className="w-6 h-6" />
              </button>
            </div>
            <button
              onClick={() => toggleSave('next')}
              className="text-[var(--text-primary)] hover:text-amber-500 transition cursor-pointer"
            >
              <BookmarkIcon className={`w-6 h-6 ${saved['next'] ? 'fill-amber-500 text-amber-500' : ''}`} />
            </button>
          </div>

          <div className="text-xs space-y-1">
            <p className="font-bold text-[var(--text-primary)]">
              {likes['next'] ? '1 like' : 'Be the first to like this'}
            </p>
            <p className="text-[var(--text-secondary)]">
              <span className="font-bold text-[var(--text-primary)] mr-1.5">SyncShift AI</span>
              Smartly synchronized with your university timetable & work shifts.
            </p>
            <Link href="/student/calendar" className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 pt-1">
              View full calendar <ChevronRightIcon className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* ──────────────────────────────────────────────────────────
          4. INSTAGRAM POST CARD #2: TODAY'S TIMELINE FEED
          ────────────────────────────────────────────────────────── */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl overflow-hidden shadow-lg">
        <div className="p-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center font-black text-xs">
              📅
            </div>
            <div>
              <h3 className="text-xs font-black text-[var(--text-primary)]">Today’s Schedule Timeline</h3>
              <p className="text-[10px] text-[var(--text-muted)]">{data.today.blocks.length} total events</p>
            </div>
          </div>
          <Link href="/student/calendar" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
            Full view →
          </Link>
        </div>

        <div className="p-4 divide-y divide-[var(--border-subtle)]">
          {data.today.blocks.length === 0 ? (
            <div className="text-center py-8 text-[var(--text-secondary)] text-xs">
              No events scheduled for today. Enjoy your day!
            </div>
          ) : (
            data.today.blocks.map((event, idx) => (
              <div key={`${event.id}-${idx}`} className="py-3.5 flex items-center gap-3 first:pt-0 last:pb-0">
                <div className={`w-2 h-10 rounded-full shrink-0 ${
                  event.type === 'shift' ? 'bg-emerald-500' :
                  event.type === 'study' ? 'bg-violet-500' : 'bg-indigo-600'
                }`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-[var(--text-primary)] truncate">{event.title}</h4>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      event.type === 'shift' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' :
                      event.type === 'study' ? 'bg-violet-500/10 text-violet-600 dark:text-violet-400' :
                      'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                    }`}>
                      {event.type}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {formatTimeDisplay(event.start_time, user?.time_format)} – {formatTimeDisplay(event.end_time, user?.time_format)}
                    {event.location ? ` · ${event.location}` : ''}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ──────────────────────────────────────────────────────────
          5. INSTAGRAM POST CARD #3: SMART PLANNER & DEADLINES
          ────────────────────────────────────────────────────────── */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl overflow-hidden shadow-lg">
        <div className="p-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-violet-600 text-white flex items-center justify-center font-black text-xs">
              ⚡
            </div>
            <div>
              <h3 className="text-xs font-black text-[var(--text-primary)]">Upcoming Deadlines & Study AI</h3>
              <p className="text-[10px] text-[var(--text-muted)]">{pendingTasks.length} pending tasks</p>
            </div>
          </div>
          <Link href="/student/planner" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
            Planner →
          </Link>
        </div>

        <div className="p-4 divide-y divide-[var(--border-subtle)]">
          {pendingTasks.length === 0 ? (
            <div className="text-center py-6 text-[var(--text-secondary)] text-xs">
              No pending deadlines. You're fully caught up! 🎉
            </div>
          ) : (
            pendingTasks.map((task) => (
              <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-black text-[var(--text-primary)]">{task.title}</h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Due {task.deadline} · {task.total_hours_required} hrs needed
                  </p>
                </div>
                <button
                  onClick={() => onReplanStudy(task.id)}
                  className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold rounded-xl transition shrink-0 cursor-pointer shadow-xs"
                >
                  ✨ Auto-Schedule
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Floating Action Bar */}
      <div className="flex items-center justify-center gap-3 pt-2">
        <button
          onClick={onImport}
          className="px-4 py-2.5 bg-[var(--bg-secondary)] hover:bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-primary)] text-xs font-bold rounded-2xl transition flex items-center gap-2 cursor-pointer shadow-xs"
        >
          <ArrowUpTrayIcon className="w-4 h-4 text-indigo-500" />
          <span>Import Timetable</span>
        </button>
        <button
          onClick={onAddEvent}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-2xl transition flex items-center gap-2 cursor-pointer shadow-md glow-brand"
        >
          <PlusIcon className="w-4 h-4" />
          <span>Add Event</span>
        </button>
      </div>

    </div>
  );
}
