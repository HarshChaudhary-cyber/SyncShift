'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AcademicCapIcon,
  BriefcaseIcon,
  SparklesIcon,
  ShieldCheckIcon,
  CalendarDaysIcon,
  BellIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { openSyncShiftAssistant } from '@/components/assistant/SyncShiftAssistant';

interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  gradient: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

const STEPS: OnboardingStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to SyncShift ✨',
    description: 'Your university schedule, work shifts, and study plans — all in one beautiful, social-media-inspired feed.',
    icon: <SparklesIcon className="w-8 h-8" />,
    gradient: 'var(--grad-primary)',
  },
  {
    id: 'stories',
    title: 'Story Highlights Bar',
    description: 'Top of your feed shows Today\'s Classes, Work Shifts, Conflict Alerts, and AI Assistant — just like Instagram Stories. Tap any to dive in.',
    icon: <CalendarDaysIcon className="w-8 h-8" />,
    gradient: 'var(--grad-warm)',
  },
  {
    id: 'feed',
    title: 'Instagram-Style Feed',
    description: 'Your schedule appears as beautiful cards: Up Next countdown, today\'s timeline, and study deadlines — with like, save, and share actions.',
    icon: <BriefcaseIcon className="w-8 h-8" />,
    gradient: 'var(--grad-fresh)',
  },
  {
    id: 'ai',
    title: 'Ask SyncShift AI',
    description: 'Tap the ✨ button anytime. AI auto-schedules study blocks, resolves conflicts, answers schedule questions, and optimizes your week.',
    icon: <SparklesIcon className="w-8 h-8" />,
    gradient: 'var(--grad-ocean)',
    action: {
      label: 'Try AI Assistant',
      onClick: () => openSyncShiftAssistant(),
    },
  },
  {
    id: 'privacy',
    title: 'Privacy by Design',
    description: 'Your work shifts, study tasks, and personal blocks are visible ONLY to you. University admins see only academic data — never your private life.',
    icon: <ShieldCheckIcon className="w-8 h-8" />,
    gradient: 'var(--grad-sunset)',
  },
  {
    id: 'complete',
    title: 'You\'re All Set! 🎉',
    description: 'Explore your feed, import your timetable, add events, and let AI keep your week running smoothly.',
    icon: <CheckCircleIcon className="w-8 h-8 text-emerald-500" />,
    gradient: 'var(--grad-primary)',
    action: {
      label: 'Start Exploring',
      onClick: () => {},
    },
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
  const [completed, setCompleted] = useState(false);

  // Check if user has seen onboarding
  useEffect(() => {
    const hasSeen = localStorage.getItem('syncshift-onboarding-v2');
    if (!hasSeen) {
      setTimeout(() => setIsOpen(true), 500);
    } else {
      setCompleted(true);
    }
  }, []);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    localStorage.setItem('syncshift-onboarding-v2', 'true');
    setCompleted(true);
    onComplete?.();
  }, [onComplete]);

  const handleNext = useCallback(() => {
    if (currentStep < STEPS.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      handleClose();
    }
  }, [currentStep, handleClose]);

  const handlePrev = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  }, [currentStep]);

  const step = STEPS[currentStep];
  const progress = ((currentStep + 1) / STEPS.length) * 100;

  if (!isOpen || completed) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      onClick={handleClose}
    >
      {/* Backdrop */}
      <motion.div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      />

      {/* Modal */}
      <motion.div
        className="relative w-full max-w-lg bg-[var(--bg-card)] rounded-3xl overflow-hidden shadow-2xl border border-[var(--border-color)]"
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 20 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Progress Bar */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-[var(--border-subtle)]">
          <motion.div
            className="h-full bg-gradient-primary"
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          />
        </div>

        {/* Close Button */}
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 z-10 p-1.5 rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          aria-label="Close onboarding"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>

        {/* Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step.id}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="p-8 text-center"
          >
            {/* Icon */}
            <motion.div
              initial={{ scale: 0, rotate: -180 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 200, damping: 20, delay: 0.1 }}
              className="inline-flex items-center justify-center w-20 h-20 rounded-2xl mb-6"
              style={{ background: step.gradient }}
            >
              <span className="text-white">{step.icon}</span>
            </motion.div>

            {/* Title */}
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-2xl font-bold text-[var(--text-primary)] mb-3"
            >
              {step.title}
            </motion.h2>

            {/* Description */}
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-[var(--text-secondary)] leading-relaxed mb-8 max-w-sm mx-auto"
            >
              {step.description}
            </motion.p>

            {/* Action Button */}
            {step.action && (
              <motion.button
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 }}
                onClick={() => {
                  step.action?.onClick();
                  if (step.id !== 'ai') handleNext();
                }}
                className="w-full px-6 py-3.5 rounded-2xl font-bold text-white transition-all"
                style={{ background: step.gradient }}
              >
                {step.action.label}
              </motion.button>
            )}

            {/* Navigation */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="flex items-center justify-between gap-4 mt-8 pt-6 border-t border-[var(--border-subtle)]"
            >
              <button
                onClick={handlePrev}
                disabled={currentStep === 0}
                className="flex-1 px-4 py-2.5 rounded-xl font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Back
              </button>

              {showSkip && currentStep < STEPS.length - 1 && (
                <button
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-xl font-semibold text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
                >
                  Skip
                </button>
              )}

              <button
                onClick={handleNext}
                className="flex-1 px-4 py-2.5 rounded-xl font-bold text-white transition-all"
                style={{ background: step.gradient }}
              >
                {currentStep === STEPS.length - 1 ? 'Get Started' : 'Next'}
                <ArrowRightIcon className="w-4 h-4 ml-1.5" />
              </button>
            </motion.div>

            {/* Step Indicators */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
              className="flex items-center justify-center gap-2 mt-6"
            >
              {STEPS.map((_, i) => (
                <motion.span
                  key={i}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.6 + i * 0.05, type: 'spring' }}
                  className={`w-2 h-2 rounded-full transition-all ${
                    i === currentStep
                      ? 'w-6 bg-[var(--brand)]'
                      : 'bg-[var(--border-color)]'
                  }`}
                />
              ))}
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}