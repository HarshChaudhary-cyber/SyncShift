'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  AcademicCapIcon,
  BriefcaseIcon,
  SparklesIcon,
  ShieldCheckIcon,
  CalendarDaysIcon,
  ArrowRightIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { openSyncShiftAssistant } from '@/components/assistant/SyncShiftAssistant';

interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  actionLabel?: string;
  onAction?: () => void;
}

const STEPS: OnboardingStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to SyncShift',
    description:
      'Your unified workspace for university classes, part-time work shifts, and coursework deadlines.',
    icon: CalendarDaysIcon,
  },
  {
    id: 'conflicts',
    title: 'Conflict & Work-Hour Guards',
    description:
      'SyncShift alerts you immediately when a work shift overlaps a published lecture or approaches your weekly limit.',
    icon: BriefcaseIcon,
  },
  {
    id: 'planner',
    title: 'Review-First Study Planner & AI',
    description:
      'Ask SyncShift or Smart Planner to propose study blocks around your fixed commitments before confirming changes.',
    icon: SparklesIcon,
    actionLabel: 'Open AI Assistant',
    onAction: () => openSyncShiftAssistant(),
  },
  {
    id: 'privacy',
    title: 'Private Planning Boundaries',
    description:
      'Official university classes are managed by academic staff. Your personal work shifts and tasks remain strictly visible only to you.',
    icon: ShieldCheckIcon,
  },
];

export default function OnboardingFlow({
  onComplete,
  showSkip = true,
}: {
  onComplete?: () => void;
  showSkip?: boolean;
}) {
  const [currentStep, setCurrentStep] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const hasSeen =
      typeof window !== 'undefined' &&
      (localStorage.getItem('syncshift-onboarding-v3') || localStorage.getItem('syncshift-onboarding-v2'));
    if (!hasSeen) {
      const timer = setTimeout(() => setIsOpen(true), 450);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('syncshift-onboarding-v3', 'true');
    }
    onComplete?.();
  }, [onComplete]);

  const handleNext = useCallback(() => {
    if (currentStep < STEPS.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      handleClose();
    }
  }, [currentStep, handleClose]);

  const handlePrev = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  }, [currentStep]);

  if (!isOpen) return null;

  const step = STEPS[currentStep];
  const Icon = step.icon;
  const progress = ((currentStep + 1) / STEPS.length) * 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-[var(--bg-overlay)] backdrop-blur-xs"
      onClick={handleClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="relative w-full max-w-md bg-[var(--bg-card)] rounded-2xl overflow-hidden shadow-xl border border-[var(--border-color)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 bg-[var(--bg-secondary)]">
          <div
            className="h-full bg-[var(--accent-primary)] transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="relative h-32 w-full bg-[var(--bg-secondary)] overflow-hidden">
          <Image
            src="/images/student-study-space.webp"
            alt="University workspace desk"
            fill
            sizes="460px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-card)] via-[var(--bg-card)]/25 to-black/25" />
          {showSkip && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close orientation"
              className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-[var(--bg-card)]/90 text-[var(--text-primary)] flex items-center justify-center border border-[var(--border-color)] cursor-pointer"
            >
              <XMarkIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Step {currentStep + 1} of {STEPS.length}
              </span>
              <h2 id="onboarding-title" className="text-lg font-bold text-[var(--text-primary)]">
                {step.title}
              </h2>
            </div>
          </div>

          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {step.description}
          </p>

          {step.actionLabel && step.onAction && (
            <button
              type="button"
              onClick={() => {
                step.onAction?.();
                handleClose();
              }}
              className="btn btn-secondary btn-sm w-full"
            >
              <AcademicCapIcon className="w-4 h-4" aria-hidden="true" />
              <span>{step.actionLabel}</span>
            </button>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-color)]">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentStep === 0}
              className="btn btn-secondary btn-sm"
            >
              Back
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="btn btn-primary btn-sm"
            >
              <span>{currentStep === STEPS.length - 1 ? 'Start using SyncShift' : 'Next'}</span>
              <ArrowRightIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
