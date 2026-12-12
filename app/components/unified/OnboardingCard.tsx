'use client';

import React, { useEffect, useState } from 'react';
import { XMarkIcon, ChevronRightIcon, ChevronLeftIcon } from '@heroicons/react/24/outline';

interface OnboardingCardProps {
  steps: {
    title: string;
    description: string;
    icon?: React.ReactNode;
  }[];
  onComplete?: () => void;
  showSkip?: boolean;
  skipLabel?: string;
}

export default function OnboardingCard({
  steps,
  onComplete,
  showSkip = true,
  skipLabel = 'Skip',
}: OnboardingCardProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Auto-open on first visit for new users
    const hasSeenOnboarding = localStorage.getItem('syncshift-onboarding-complete');
    if (!hasSeenOnboarding) {
      setIsOpen(true);
      localStorage.setItem('syncshift-onboarding-complete', 'true');
    } else {
      setIsOpen(false);
    }
  }, []);

  const handleClose = () => {
    setIsOpen(false);
    localStorage.setItem('syncshift-onboarding-complete', 'true');
    onComplete?.();
  };

  const handleComplete = () => {
    localStorage.setItem('syncshift-onboarding-complete', 'true');
    onComplete?.();
    handleClose();
  };

  const step = steps[currentStep];

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-full max-w-md mx-4 sm:mx-auto">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-2xl p-5 animate-fade-slide-up">
        <button
          onClick={handleClose}
          className="absolute top-3 right-3 p-1 rounded-full hover:bg-[var(--bg-secondary)] transition cursor-pointer"
          aria-label="Close"
        >
          <XMarkIcon className="w-5 h-5 text-[var(--text-secondary)]" />
        </button>

        <div className="pt-6 pb-4 text-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-primary flex items-center justify-center text-white text-3xl mb-3">
            {step.icon || '📱'}
          </div>
          <h3 className="text-lg font-bold text-[var(--text-primary)] mb-2">
            {step.title}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-sm mx-auto">
            {step.description}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`w-2 h-2 rounded-full transition-all ${
                  idx === currentStep ? 'bg-indigo-600 w-6' : 'bg-[var(--border-color)]'
                }`}
              />
            ))}
          </div>

          <div className="flex gap-2">
            {currentStep > 0 && (
              <button
                onClick={() => setCurrentStep(currentStep - 1)}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-secondary)] text-xs font-semibold transition"
              >
                ← Prev
              </button>
            )}
            {currentStep < steps.length - 1 ? (
              <button
                onClick={() => setCurrentStep(currentStep + 1)}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition"
              >
                Next
              </button>
            ) : (
              <button
                onClick={handleComplete}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition"
              >
                Get Started
              </button>
            )}
          </div>
        </div>

        {showSkip && currentStep < steps.length - 1 && (
          <button
            onClick={handleClose}
            className="mt-3 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] font-semibold underline"
          >
            {skipLabel} anytime
          </button>
        )}
      </div>
    </div>
  );
}