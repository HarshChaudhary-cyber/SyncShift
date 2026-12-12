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
  const studyBlocks = data.today.blocks.filter((b) => b.type === 'study');
  const personalBlocks = data.today.blocks.filter((b) => b.type === 'personal' || b.type === 'other');

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-28 animate-slide-up stagger">

      {/* 1. STORIES BAR */}
      <div className="card glass-strong mb-6 animate-spring-in">
        <div className="flex items-center justify-between mb-4 px-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse-ring" />
            <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Today's Stories
            </span>
          </div>
          <span className="text-xs font-bold text-text-muted bg-bg-secondary px-3 py-1 rounded-full">
            {todayStr}
          </span>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-2 pt-1 scrollbar-thin scrollbar-thumb-border-tertiary">
          <button
            onClick={() => {}}
            className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
          >
            <div className="story-ring active w-16 h-16 group-hover:scale-105 transition-spring">
              <div className="story-ring-inner w-full h-full text-primary-500">
                <AcademicCapIcon className="w-7 h-7" />
              </div>
            </div>
            <span className="text-xs font-semibold text-text-primary">
              Classes ({classBlocks.length})
            </span>
          </button>

          <button
            onClick={() => {}}
            className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
          >
            <div className="story-ring w-16 h-16 group-hover:scale-105 transition-spring" style={{ background: 'var(--gradient-emerald)' }}>
              <div className="story-ring-inner w-full h-full text-emerald-500">
                <BriefcaseIcon className="w-7 h-7" />
              </div>
            </div>
            <span className="text-xs font-semibold text-text-primary">
              Shifts ({data.week.total_shift_hours}h)
            </span>
          </button>

          <button
            onClick={() => {}}
            className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
          >
            <div className="story-ring w-16 h-16 group-hover:scale-105 transition-spring" style={{ background: 'var(--gradient-primary)' }}>
              <div className="story-ring-inner w-full h-full text-pink-500">
                <SparklesIcon className="w-7 h-7" />
              </div>
            </div>
            <span className="text-xs font-semibold text-text-primary">
              Study ({studyBlocks.length})
            </span>
          </button>

          <button
            onClick={() => {}}
            className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
          >
            <div className={`story-ring w-16 h-16 group-hover:scale-105 transition-spring ${data.today.conflicts.length > 0 ? 'conflict' : ''}`}>
              <div className="story-ring-inner w-full h-full text-rose-500">
                {data.today.conflicts.length > 0 ? (
                  <ExclamationTriangleIcon className="w-7 h-7 animate-wiggle" />
                ) : (
                  <ShieldCheckIcon className="w-7 h-7 text-emerald-500" />
                )}
              </div>
            </div>
            <span className="text-xs font-semibold text-text-primary">
              {data.today.conflicts.length > 0 ? `${data.today.conflicts.length} Alerts` : 'All Clear'}
            </span>
          </button>

          <button
            onClick={() => openSyncShiftAssistant()}
            className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
          >
            <div className="story-ring w-16 h-16 group-hover:scale-105 transition-spring" style={{ background: 'var(--gradient-sunset)' }}>
              <div className="story-ring-inner w-full h-full text-white">
                <SparklesIcon className="w-7 h-7 animate-spin" style={{ animationDuration: '6s' }} />
              </div>
            </div>
            <span className="text-xs font-semibold text-text-primary">
              Ask AI ✨
            </span>
          </button>

          <button
            onClick={onAddEvent}
            className="flex flex-col items-center gap-2 shrink-0 group cursor-pointer"
          >
            <div className="w-16 h-16 rounded-full border-2 border-dashed border-border-tertiary flex items-center justify-center bg-bg-secondary group-hover:border-primary-500 group-hover:bg-primary-50 dark:group-hover:bg-primary-900/30 transition-all group-hover:scale-105">
              <PlusIcon className="w-6 h-6 text-text-secondary group-hover:text-primary-500" />
            </div>
            <span className="text-xs font-semibold text-text-primary">
              Add Event
            </span>
          </button>
        </div>
      </div>

      {/* 2. PROFILE METRICS BAR */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className="card card-hover glass-strong p-5 text-center animate-spring-in" style={{ animationDelay: '50ms' }}>
          <span className="text-xs font-bold uppercase tracking-wider text-text-muted block mb-2">
            Classes / Week
          </span>
          <span className="text-2xl font-black text-primary-500">
            {data.week.total_class_hours} <small className="text-sm font-normal">hrs</small>
          </span>
        </div>

        <div className="card card-hover glass-strong p-5 text-center animate-spring-in" style={{ animationDelay: '100ms' }}>
          <span className="text-xs font-bold uppercase tracking-wider text-text-muted block mb-2">
            Work Shifts
          </span>
          <span className="text-2xl font-black text-emerald-500">
            {data.week.total_shift_hours} <small className="text-sm font-normal">/ {data.week.work_limit}h</small>
          </span>
        </div>

        <div className="card card-hover glass-strong p-5 text-center animate-spring-in" style={{ animationDelay: '150ms' }}>
          <span className="text-xs font-bold uppercase tracking-wider text-text-muted block mb-2">
            Study Planned
          </span>
          <span className="text-2xl font-black text-pink-500">
            {data.study?.planned_hours ?? 0} <small className="text-sm font-normal">hrs</small>
          </span>
        </div>
      </div>

      {/* 3. UP NEXT HERO CARD */}
      <div className="card card-hover glass-strong overflow-hidden mb-6 animate-spring-in" style={{ animationDelay: '200ms' }}>
        <div className="p-4 flex items-center justify-between border-b border-border-primary">
          <div className="flex items-center gap-3">
            <div className="avatar-md" style={{ background: 'var(--gradient-primary)' }}>
              {user?.display_name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-text-primary">
                  {user?.display_name || 'Student Portal'}
                </span>
                <span className="w-4 h-4 rounded-full bg-sky-500 text-white flex items-center justify-center text-[9px] font-bold">✓</span>
              </div>
              <span className="text-xs text-text-muted">
                {data.next_up ? data.next_up.label : 'Active Now · University Campus'}
              </span>
            </div>
          </div>
          <button className="btn-icon-sm text-text-muted hover:text-text-primary">
            <EllipsisHorizontalIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 bg-gradient-to-br from-primary-100/50 via-pink-100/30 to-transparent">
          {data.next_up ? (
            <div className="space-y-4">
              <div className="flex items-baseline justify-between">
                <span className="text-3xl sm:text-4xl font-black tracking-tighter text-text-primary">
                  {formatTimeDisplay(data.next_up.block.start_time, user?.time_format)}
                </span>
                <span className="px-3 py-1 rounded-full bg-primary-500 text-white text-xs font-bold shadow-sm">
                  {data.next_up.block.occurrence_date || 'Today'}
                </span>
              </div>

              <div className="glass-strong p-5 rounded-2xl border border-primary-200/50">
                <span className="text-xs font-black uppercase tracking-widest text-primary-500 block mb-2">
                  ⚡ Next On Your Schedule
                </span>
                <h2 className="text-xl font-bold text-text-primary">
                  {data.next_up.block.title}
                </h2>
                {data.next_up.block.location && (
                  <p className="text-xs text-text-secondary flex items-center gap-1.5 mt-2 font-medium">
                    <MapPinIcon className="w-4 h-4 text-primary-500 shrink-0" />
                    <span>{data.next_up.block.location}</span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center py-10 space-y-3">
              <span className="text-6xl">🌴</span>
              <h2 className="text-lg font-bold text-text-primary">
                You're all done for today!
              </h2>
              <p className="text-xs text-text-secondary max-w-xs mx-auto">
                No more events on your schedule. Enjoy your free time or schedule a study session.
              </p>
              <button
                onClick={onAddEvent}
                className="btn btn-primary mt-2 inline-flex items-center gap-2"
              >
                <PlusIcon className="w-4 h-4" /> Add personal block
              </button>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-border-primary bg-bg-primary/50">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-4">
              <button
                onClick={() => toggleLike('next')}
                className="text-text-primary hover:text-rose-500 transition-spring cursor-pointer"
              >
                {likes['next'] ? (
                  <HeartSolid className="w-6 h-6 text-rose-500 animate-spring-in" />
                ) : (
                  <HeartIcon className="w-6 h-6" />
                )}
              </button>
              <button
                onClick={() => openSyncShiftAssistant()}
                className="text-text-primary hover:text-primary-500 transition-spring cursor-pointer"
              >
                <ChatBubbleOvalLeftIcon className="w-6 h-6" />
              </button>
            </div>
            <button
              onClick={() => toggleSave('next')}
              className="text-text-primary hover:text-amber-500 transition-spring cursor-pointer"
            >
              <BookmarkIcon className={`w-6 h-6 ${saved['next'] ? 'fill-amber-500 text-amber-500' : ''}`} />
            </button>
          </div>

          <div className="text-xs space-y-1">
            <p className="font-bold text-text-primary">
              {likes['next'] ? '1 like' : 'Be the first to like this'}
            </p>
            <p className="text-text-secondary">
              <span className="font-bold text-text-primary mr-2">SyncShift AI</span>
              Smartly synchronized with your university timetable & work shifts.
            </p>
            <Link href="/student/calendar" className="text-xs font-bold text-primary-500 hover:underline inline-flex items-center gap-1 pt-1">
              View full calendar <ChevronRightIcon className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 4. TODAY'S TIMELINE */}
      <div className="card card-hover glass-strong overflow-hidden mb-6 animate-spring-in" style={{ animationDelay: '250ms' }}>
        <div className="p-4 flex items-center justify-between border-b border-border-primary">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-500 flex items-center justify-center font-bold">
              <CalendarDaysIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-text-primary">Today's Timeline</h3>
              <p className="text-xs text-text-muted">{data.today.blocks.length} total events</p>
            </div>
          </div>
          <Link href="/student/calendar" className="text-xs font-bold text-primary-500 hover:underline">
            Full view →
          </Link>
        </div>

        <div className="p-4 divide-y divide-border-primary">
          {data.today.blocks.length === 0 ? (
            <div className="text-center py-10 text-text-secondary text-xs">
              No events scheduled for today. Enjoy your day!
            </div>
          ) : (
            data.today.blocks.map((event, idx) => (
              <div key={`${event.id}-${idx}`} className="py-4 flex items-center gap-3 first:pt-0 last:pb-0">
                <div className={`w-2.5 h-12 rounded-full shrink-0 ${
                  event.type === 'shift' ? 'bg-emerald-500' :
                  event.type === 'study' ? 'bg-pink-500' :
                  event.type === 'class' ? 'bg-primary-500' :
                  'bg-amber-500'
                }`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-text-primary truncate">{event.title}</h4>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      event.type === 'shift' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' :
                      event.type === 'study' ? 'bg-pink-100 text-pink-700 dark:bg-pink-900 dark:text-pink-300' :
                      event.type === 'class' ? 'bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300' :
                      'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300'
                    }`}>
                      {event.type}
                    </span>
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    {formatTimeDisplay(event.start_time, user?.time_format)} – {formatTimeDisplay(event.end_time, user?.time_format)}
                    {event.location ? ` · ${event.location}` : ''}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 5. ALERTS BANNER */}
      {data.alerts.length > 0 && (
        <div className="card card-hover glass-strong overflow-hidden mb-6 animate-spring-in" style={{ animationDelay: '300ms', background: 'var(--gradient-sunset)' }}>
          <div className="p-4 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold shrink-0">
              <ExclamationTriangleIcon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-bold text-white">
                Schedule Attention Required ({data.alerts.length})
              </h3>
              <p className="text-xs text-white/80 mt-0.5 leading-relaxed">
                {data.alerts[0].message}
              </p>
            </div>
            <Link
              href="/student/calendar"
              className="px-4 py-2 bg-white/20 hover:bg-white/30 text-white text-xs font-bold rounded-xl transition-spring shrink-0 backdrop-blur"
            >
              Fix Now
            </Link>
          </div>
        </div>
      )}

      {/* 6. SMART PLANNER & DEADLINES */}
      <div className="card card-hover glass-strong overflow-hidden mb-6 animate-spring-in" style={{ animationDelay: '350ms' }}>
        <div className="p-4 flex items-center justify-between border-b border-border-primary">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-pink-100 text-pink-500 flex items-center justify-center font-bold">
              <SparklesIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-text-primary">Upcoming Deadlines & AI Planner</h3>
              <p className="text-xs text-text-muted">{pendingTasks.length} pending tasks</p>
            </div>
          </div>
          <Link href="/student/planner" className="text-xs font-bold text-primary-500 hover:underline">
            Planner →
          </Link>
        </div>

        <div className="p-4 divide-y divide-border-primary">
          {pendingTasks.length === 0 ? (
            <div className="text-center py-8 text-text-secondary text-xs">
              No pending deadlines. You're fully caught up! 🎉
            </div>
          ) : (
            pendingTasks.map((task) => (
              <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-text-primary">{task.title}</h4>
                  <p className="text-xs text-text-muted mt-0.5">
                    Due {task.deadline} · {task.total_hours_required} hrs needed
                  </p>
                </div>
                <button
                  onClick={() => onReplanStudy(task.id)}
                  className="btn btn-primary btn-sm"
                >
                  ✨ Auto-Schedule
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 7. QUICK ACTIONS BAR */}
      <div className="flex items-center justify-center gap-3 pt-2 animate-spring-in" style={{ animationDelay: '400ms' }}>
        <button
          onClick={onImport}
          className="btn btn-secondary btn-sm"
        >
          <ArrowUpTrayIcon className="w-4 h-4 text-primary-500" />
          <span>Import Timetable</span>
        </button>
        <button
          onClick={onAddEvent}
          className="btn btn-primary btn-sm"
        >
          <PlusIcon className="w-4 h-4" />
          <span>Add Event</span>
        </button>
      </div>

    </div>
  );
}