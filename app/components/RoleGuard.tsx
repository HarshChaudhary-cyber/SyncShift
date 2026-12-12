'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthContext } from '@/context/AuthContext';
import {
  isUniversityRole as policyIsUniversityRole,
  isStudentRole as policyIsStudentRole,
  isAdminRole as policyIsAdminRole,
  isSuperAdminRole as policyIsSuperAdminRole,
  isProfessorRole as policyIsProfessorRole,
  getPortalRedirect as policyGetPortalRedirect,
  isPortalAllowed as policyIsPortalAllowed,
} from '@/lib/session-policy.mjs';

export type PortalRole = 'student' | 'faculty' | 'professor' | 'admin' | 'super_admin';
export type AllowedPortal = 'student' | 'university' | 'professor' | 'admin' | 'super_admin';

export function isUniversityRole(role?: string | null): boolean {
  return policyIsUniversityRole(role);
}

export function isStudentRole(role?: string | null): boolean {
  return policyIsStudentRole(role);
}

export function isAdminRole(role?: string | null): boolean {
  return policyIsAdminRole(role);
}

export function isSuperAdminRole(role?: string | null): boolean {
  return policyIsSuperAdminRole(role);
}

export function isProfessorRole(role?: string | null): boolean {
  return policyIsProfessorRole(role);
}

export function getPortalRedirect(role?: string | null): string {
  return policyGetPortalRedirect(role);
}

export default function RoleGuard({
  children,
  allowedPortal,
}: {
  children: React.ReactNode;
  allowedPortal: AllowedPortal;
}) {
  const { status, user } = useAuthContext();
  const router = useRouter();
  const allowed = policyIsPortalAllowed(user?.institution_role, allowedPortal);

  useEffect(() => {
    if (status === 'authenticated' && !allowed) {
      router.replace(getPortalRedirect(user?.institution_role));
    }
  }, [status, allowed, user?.institution_role, router]);

  return status === 'authenticated' && allowed ? <>{children}</> : null;
}
