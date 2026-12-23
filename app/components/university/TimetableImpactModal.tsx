'use client';

import React, { useEffect, useState } from 'react';
import {
  TimetableImpactResponse,
  StudentImpactDetail,
} from '@/lib/api';
import CustomSelect from '@/components/ui/CustomSelect';
import {
  XMarkIcon,
  ExclamationTriangleIcon,
  ExclamationCircleIcon,
  BuildingOfficeIcon,
  AcademicCapIcon,
  UsersIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline';

interface TimetableImpactModalProps {
  isOpen: boolean;
  isLoading: boolean;
  impactData: TimetableImpactResponse | null;
  staleError: string | null;
  isApplying: boolean;
  onApply: () => void;
  onCancel: () => void;
  onRefresh?: () => void;
}

export default function TimetableImpactModal({
  isOpen,
  isLoading,
  impactData,
  staleError,
  isApplying,
  onApply,
  onCancel,
  onRefresh,
}: TimetableImpactModalProps) {
  const [activeTab, setActiveTab] = useState<'students' | 'room' | 'faculty'>('students');
  const [conflictFilter, setConflictFilter] = useState<string>('all');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isApplying) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isApplying, onCancel]);

  if (!isOpen) return null;

  const isBlocked = impactData?.is_blocked ?? false;
  const summary = impactData?.summary;
  const before = impactData?.before;
  const after = impactData?.after;
  const students = impactData?.student_impacts || [];

  // Filter students
  const filteredStudents = students.filter((s: StudentImpactDetail) => {
    if (conflictFilter === 'all') return true;
    if (conflictFilter === 'conflicts_only') return s.conflict_type !== 'none' && !s.is_resolved_conflict;
    if (conflictFilter === 'work') return s.conflict_type === 'work_shift';
    if (conflictFilter === 'class') return s.conflict_type === 'other_class';
    if (conflictFilter === 'availability') return s.conflict_type === 'unavailable' || s.conflict_type === 'hard_constraint';
    if (conflictFilter === 'resolved') return s.is_resolved_conflict;
    return true;
  });

  const getSeverityBadge = (severity?: string) => {
    switch (severity?.toUpperCase()) {
      case 'BLOCKED':
        return {
          label: 'BLOCKED',
          bg: 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
          dot: 'bg-rose-500',
        };
      case 'HIGH':
        return {
          label: 'HIGH IMPACT',
          bg: 'bg-orange-50 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30',
          dot: 'bg-orange-500',
        };
      case 'MEDIUM':
        return {
          label: 'MEDIUM IMPACT',
          bg: 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
          dot: 'bg-amber-500',
        };
      case 'LOW':
      default:
        return {
          label: 'LOW IMPACT',
          bg: 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
          dot: 'bg-emerald-500',
        };
    }
  };

  const badgeInfo = getSeverityBadge(summary?.severity);

  return (
    <div
      className="viewport-overlay fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[var(--modal-overlay)] backdrop-blur-sm animate-fade-in"
      onClick={() => {
        if (!isApplying) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="impact-modal-title"
        className="relative w-full max-w-3xl bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-2xl shadow-2xl overflow-hidden flex flex-col flex-nowrap min-w-0 max-h-[calc(var(--visible-viewport-height,100dvh)-1rem)] sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider rounded-md bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                Review Timetable Change
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border ${badgeInfo.bg}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${badgeInfo.dot}`}></span>
                {badgeInfo.label}
              </span>
            </div>
            <h2 id="impact-modal-title" className="text-lg sm:text-xl font-bold text-[var(--text-primary)] mt-2 break-words">
              {before?.course_code || 'Course'} {before?.section_code ? `(${before.section_code})` : ''}
              {before?.course_name ? ` — ${before.course_name}` : ''}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Review affected students, rooms, and instructor schedules before applying this change.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isApplying}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--bg-hover)] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            aria-label="Close dialog"
          >
            <XMarkIcon className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 sm:space-y-6 flex-1 min-h-0">
          {isLoading ? (
            <div className="py-16 text-center space-y-3">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div>
              <p className="text-sm text-slate-700 dark:text-slate-300 font-medium">Analyzing timetable impact...</p>
              <p className="text-xs text-slate-500">Evaluating academic schedules and room availability</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-[var(--text-secondary)]">Private shifts, study tasks and availability are excluded from this report. Members review their own conflicts in Calendar.</p>
              {/* Stale Concurrency Warning */}
              {staleError && (
                <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-600/50 rounded-xl text-amber-900 dark:text-amber-200 text-sm space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-300">
                    <ExclamationTriangleIcon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    <span>Timetable Changed Concurrently</span>
                  </div>
                  <p>{staleError}</p>
                  {onRefresh && (
                    <button
                      onClick={onRefresh}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Refresh Timetable & Review Again
                    </button>
                  )}
                </div>
              )}

              {/* Blocked Alert Container */}
              {isBlocked && (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-600/60 rounded-xl text-rose-900 dark:text-rose-200 text-sm space-y-2">
                  <div className="flex items-center gap-2 font-bold text-rose-900 dark:text-rose-300 text-base">
                    <ExclamationCircleIcon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                    <span>Can&apos;t Make This Change</span>
                  </div>
                  <p className="text-xs text-rose-800 dark:text-rose-200/90">
                    This proposed timetable change violates official university scheduling constraints:
                  </p>
                  <ul className="list-disc list-inside text-xs space-y-1 text-rose-800 dark:text-rose-300 font-medium">
                    {summary?.blocked_reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                    Please choose another time slot, assign another room, or cancel this change.
                  </p>
                </div>
              )}

              {/* Before vs After Comparison Card */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-secondary)] p-4 rounded-xl border border-[var(--border-color)]">
                {/* BEFORE */}
                <div className="space-y-2 border-b md:border-b-0 md:border-r border-[var(--border-color)] pb-3 md:pb-0 md:pr-4 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Current Schedule (Before)</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-secondary)] font-medium shrink-0">Saved</span>
                  </div>
                  <div className="text-base font-semibold text-[var(--text-primary)]">
                    {before?.day_name} • {before?.start_time} – {before?.end_time}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <BuildingOfficeIcon className="w-3.5 h-3.5 text-[var(--text-muted)] flex-shrink-0" aria-hidden="true" />
                      <span className="text-[var(--text-primary)] font-medium truncate">{before?.room_label || 'No room assigned'}</span>
                      {before?.room_capacity && <span className="shrink-0">(Capacity: {before.room_capacity})</span>}
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AcademicCapIcon className="w-3.5 h-3.5 text-[var(--text-muted)] flex-shrink-0" aria-hidden="true" />
                      <span className="text-[var(--text-primary)] font-medium truncate">{before?.faculty_name || 'No instructor override'}</span>
                    </div>
                  </div>
                </div>

                {/* AFTER */}
                <div className="space-y-2 md:pl-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Proposed Change (After)</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 font-medium shrink-0">
                      Pending
                    </span>
                  </div>
                  <div className="text-base font-bold text-indigo-700 dark:text-indigo-300">
                    {after?.day_name} • {after?.start_time} – {after?.end_time}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <BuildingOfficeIcon className="w-3.5 h-3.5 text-[var(--text-muted)] flex-shrink-0" aria-hidden="true" />
                      <span className="text-[var(--text-primary)] font-medium truncate">{after?.room_label || 'No room assigned'}</span>
                      {after?.room_capacity && <span className="shrink-0">(Capacity: {after.room_capacity})</span>}
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AcademicCapIcon className="w-3.5 h-3.5 text-[var(--text-muted)] flex-shrink-0" aria-hidden="true" />
                      <span className="text-[var(--text-primary)] font-medium truncate">{after?.faculty_name || 'No instructor override'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Aggregate Impact Summary Cards (Aggregate First) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">Students Affected</p>
                  <p className="text-2xl font-bold text-[var(--text-primary)] mt-0.5">{summary?.students_affected ?? 0}</p>
                  <p className="text-[10px] text-[var(--text-muted)] mt-0.5">Enrolled in section</p>
                </div>

                <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">New Conflicts</p>
                  <p
                    className={`text-2xl font-bold mt-0.5 ${
                      (summary?.new_conflicts ?? 0) > 0 ? 'text-orange-600 dark:text-orange-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {summary?.new_conflicts ?? 0}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                    Academic clashes only; private schedules excluded
                  </p>
                </div>

                <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">Resolved Conflicts</p>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{summary?.resolved_conflicts ?? 0}</p>
                  <p className="text-[10px] text-[var(--text-muted)] mt-0.5">Cleared by move</p>
                </div>

                <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">Room & Faculty</p>
                  <p
                    className={`text-base font-bold mt-1 ${
                      isBlocked ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {isBlocked ? 'Issue Detected' : 'All Clear'}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                    {summary?.room_issues.length ? 'Room overlap/cap' : 'Zero collisions'}
                  </p>
                </div>
              </div>

              {/* Tabs for Details */}
              <div className="border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 sm:pb-0">
                <div role="tablist" aria-label="Impact details" className="flex flex-wrap gap-1 sm:gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'students'}
                    onClick={() => setActiveTab('students')}
                    className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                      activeTab === 'students'
                        ? 'border-indigo-600 dark:border-indigo-500 text-indigo-700 dark:text-indigo-300'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <UsersIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Affected Students ({students.length})</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'room'}
                    onClick={() => setActiveTab('room')}
                    className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                      activeTab === 'room'
                        ? 'border-indigo-600 dark:border-indigo-500 text-indigo-700 dark:text-indigo-300'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <BuildingOfficeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Room Capacity & Details</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'faculty'}
                    onClick={() => setActiveTab('faculty')}
                    className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                      activeTab === 'faculty'
                        ? 'border-indigo-600 dark:border-indigo-500 text-indigo-700 dark:text-indigo-300'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <AcademicCapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Faculty Schedule</span>
                  </button>
                </div>

                {activeTab === 'students' && (
                  <div className="w-full sm:w-64 shrink-0 sm:pb-2">
                    <CustomSelect
                      options={[
                        { value: 'all', label: `All Students (${students.length})` },
                        { value: 'conflicts_only', label: `New Conflicts Only (${summary?.new_conflicts ?? 0})` },
                        { value: 'class', label: `Class Clashes (${summary?.class_conflicts ?? 0})` },
                        { value: 'resolved', label: `Resolved (${summary?.resolved_conflicts ?? 0})` },
                      ]}
                      value={conflictFilter}
                      onChange={(val) => setConflictFilter(String(val))}
                      size="sm"
                      portalTheme="university"
                    />
                  </div>
                )}
              </div>

              {/* Tab 1: Affected Students List */}
              {activeTab === 'students' && (
                <div className="space-y-2">
                  {filteredStudents.length === 0 ? (
                    <div className="py-8 text-center text-[var(--text-muted)] text-xs">
                      No student records match the selected filter.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-color)] max-h-56 overflow-y-auto pr-1">
                      {filteredStudents.map((s, idx) => (
                        <div key={idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] flex items-center justify-center text-[10px] font-semibold shrink-0">
                              {s.student_id}
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-[var(--text-primary)] truncate">{s.student_name}</p>
                              <p className="text-[var(--text-secondary)] text-[11px] break-words">{s.conflict_description}</p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {s.conflict_type === 'none' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                Shifted (OK)
                              </span>
                            ) : s.is_resolved_conflict ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-medium inline-flex items-center gap-1">
                                <CheckCircleIcon className="w-3 h-3" aria-hidden="true" />
                                <span>Resolved</span>
                              </span>
                            ) : s.conflict_type === 'work_shift' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-orange-50 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-500/30 font-medium">
                                Work Clash {s.overlap_time ? `(${s.overlap_time})` : ''}
                              </span>
                            ) : s.conflict_type === 'unavailable' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 font-medium">
                                Blackout {s.overlap_time ? `(${s.overlap_time})` : ''}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 font-medium">
                                Class Clash {s.overlap_time ? `(${s.overlap_time})` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Room Capacity & Details */}
              {activeTab === 'room' && (
                <div className="space-y-4 p-1 sm:p-2 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl space-y-1">
                      <p className="text-[var(--text-muted)] uppercase font-semibold text-[10px]">Assigned Room</p>
                      <p className="text-sm font-bold text-[var(--text-primary)]">{after?.room_label || 'None assigned'}</p>
                      <p className="text-[var(--text-secondary)]">
                        Room Capacity: <span className="text-[var(--text-primary)] font-semibold">{after?.room_capacity ?? 'N/A'}</span>
                      </p>
                    </div>
                    <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl space-y-1">
                      <p className="text-[var(--text-muted)] uppercase font-semibold text-[10px]">Section Enrollment</p>
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {before?.section_capacity ? `${summary?.students_affected || 0} / ${before.section_capacity} enrolled` : `${summary?.students_affected || 0} enrolled`}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        Room Fit:{' '}
                        {after?.room_capacity && before?.section_capacity ? (
                          after.room_capacity >= before.section_capacity ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                              <CheckCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Capacity Sufficient</span>
                            </span>
                          ) : (
                            <span className="text-rose-700 dark:text-rose-400 font-semibold inline-flex items-center gap-1">
                              <ExclamationTriangleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Undersized Room</span>
                            </span>
                          )
                        ) : (
                          <span className="text-[var(--text-muted)]">Unrestricted</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {summary?.room_issues && summary.room_issues.length > 0 && (
                    <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 rounded-xl text-rose-800 dark:text-rose-300 space-y-1">
                      <p className="font-semibold">Room Issues Identified:</p>
                      <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                        {summary.room_issues.map((issue, idx) => (
                          <li key={idx}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Faculty Schedule */}
              {activeTab === 'faculty' && (
                <div className="space-y-3 p-1 sm:p-2 text-xs">
                  <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl space-y-1">
                    <p className="text-[var(--text-muted)] uppercase font-semibold text-[10px]">Assigned Faculty</p>
                    <p className="text-sm font-bold text-[var(--text-primary)]">{after?.faculty_name || 'No instructor assigned'}</p>
                    <p className="text-[var(--text-secondary)]">
                      Status:{' '}
                      {summary?.faculty_issues.length === 0 ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                          <CheckCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>No teaching overlap at this time</span>
                        </span>
                      ) : (
                        <span className="text-rose-700 dark:text-rose-400 font-semibold inline-flex items-center gap-1">
                          <ExclamationTriangleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Teaching overlap conflict</span>
                        </span>
                      )}
                    </p>
                  </div>

                  {summary?.faculty_issues && summary.faculty_issues.length > 0 && (
                    <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 rounded-xl text-rose-800 dark:text-rose-300 space-y-1">
                      <p className="font-semibold">Instructor Issues Identified:</p>
                      <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                        {summary.faculty_issues.map((issue, idx) => (
                          <li key={idx}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[var(--text-secondary)]">
            {isBlocked ? (
              <span className="text-rose-600 dark:text-rose-400 font-medium">Resolving blocking constraints is required to apply.</span>
            ) : (
              <span>This change will update the authoritative university timetable for all enrolled students.</span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={onCancel}
              disabled={isApplying}
              className="px-4 py-2 bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>

            {!isBlocked && (
              <button
                type="button"
                onClick={onApply}
                disabled={isApplying || isLoading}
                className="px-5 py-2 bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white rounded-xl text-xs font-semibold shadow-md hover:shadow-indigo-500/25 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isApplying ? (
                  <>
                    <span className="animate-spin h-3 w-3 border-b-2 border-white rounded-full"></span>
                    <span>Applying...</span>
                  </>
                ) : (
                  <span>Apply Change</span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
