'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PlusIcon, ArrowUpTrayIcon } from '@heroicons/react/24/outline';
import { api, DashboardData, StudyTask } from '@/lib/api';
import { useAuthContext } from '@/context/AuthContext';
import { CalendarProvider } from '@/context/CalendarContext';
import BlockModal from '@/components/calendar/BlockModal';
import ImportModal from '@/components/calendar/ImportModal';
import { showSuccessToast, showErrorToast } from '@/lib/toast';
import TeachingDashboard from './TeachingDashboard';
import AdminArea from './AdminArea';
import UniversityDashboardPage from '@/app/university/page';
import InstagramDashboard from './InstagramDashboard';
import OnboardingFlow from './OnboardingFlow';
import { isProfessor } from '@/lib/academic';
import { isAdminRole } from '@/components/RoleGuard';

function DashboardContent() {
  const { user } = useAuthContext();
  const [data, setData] = useState<DashboardData | null>(null);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [eventOpen, setEventOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overview, deadlines] = await Promise.all([api.getDashboard(), api.getTasks()]);
      setData(overview);
      setTasks(deadlines);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('syncshift:schedule-updated', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('syncshift:schedule-updated', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [load]);

  const handleReplanStudy = async (taskId: number) => {
    try {
      const res = await api.replanTask(taskId);
      if (res.suggested && res.suggested.length > 0) {
        await api.confirmTaskPlan(taskId, { approved_blocks: res.suggested });
        showSuccessToast('Study slot automatically rescheduled!');
        await load();
      } else {
        showErrorToast('No free slots found before deadline.');
      }
    } catch (err: unknown) {
      showErrorToast((err as Error).message || 'Failed to replan study slot');
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 pb-20">
      {/* Header */}
      <header className="mb-8">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand)] mb-1">
              {data ? new Date(data.today.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) : 'Today'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Hey, {user?.display_name ? user.display_name.split(' ')[0] : 'there'} 👋
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Your university schedule & personal life, in one social feed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setImportOpen(true)}
              className="btn btn-secondary btn-sm"
            >
              <ArrowUpTrayIcon className="w-4 h-4" /> Import
            </button>
            <button
              onClick={() => setEventOpen(true)}
              className="btn btn-primary btn-sm"
            >
              <PlusIcon className="w-4 h-4" /> Add Event
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="mb-6 p-4 rounded-2xl border border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)] flex items-center justify-between gap-4 animate-slide-up">
          <span className="text-sm font-medium">{error}</span>
          <button onClick={load} className="text-sm font-semibold underline hover:text-[var(--rose-hover)]">
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4 animate-fade-in">
          <div className="w-10 h-10 border-4 border-[var(--brand)] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-[var(--text-secondary)]">Loading your social feed…</p>
        </div>
      ) : (
        data && (
          <InstagramDashboard
            data={data}
            tasks={tasks}
            onAddEvent={() => setEventOpen(true)}
            onImport={() => setImportOpen(true)}
            onReplanStudy={handleReplanStudy}
          />
        )
      )}

      {/* Modals */}
      <BlockModal isOpen={eventOpen} onClose={() => { setEventOpen(false); void load(); }} defaultType="shift" />
      <ImportModal isOpen={importOpen} onClose={() => { setImportOpen(false); void load(); }} onToast={showSuccessToast} />

      {/* First-time Onboarding Flow */}
      <OnboardingFlow />
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuthContext();
  if (user?.institution_role === 'super_admin') return <AdminArea />;
  if (isAdminRole(user?.institution_role)) return <UniversityDashboardPage />;
  if (isProfessor(user?.institution_role)) return <TeachingDashboard />;
  return (
    <CalendarProvider>
      <DashboardContent />
    </CalendarProvider>
  );
}