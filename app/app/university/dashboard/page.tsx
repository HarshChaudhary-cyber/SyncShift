'use client';

import { useAuthContext } from '@/context/AuthContext';
import { isProfessorRole } from '@/components/RoleGuard';
import TeachingDashboard from '@/components/unified/TeachingDashboard';
import UniversityDashboardPage from '../page';

export default function UniversityDashboardRoute() {
  const { user } = useAuthContext();

  if (isProfessorRole(user?.institution_role)) {
    return <TeachingDashboard />;
  }

  return <UniversityDashboardPage />;
}
