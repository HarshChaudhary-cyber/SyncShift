import type { UserProfile, ClassSummary } from './api';

export function normalizeRole(role?: string | null): string;
export function isUniversityRole(role?: string | null): boolean;
export function isAdminRole(role?: string | null): boolean;
export function isSuperAdminRole(role?: string | null): boolean;
export function isProfessorRole(role?: string | null): boolean;
export function isStudentRole(role?: string | null): boolean;
export function getPortalRedirect(role?: string | null): string;
export function isPortalAllowed(
  role: string | null | undefined,
  allowedPortal?: 'student' | 'university' | 'professor' | 'admin' | 'super_admin' | string
): boolean;
export function safeReturnUrl(value: unknown, fallback?: string): string;
export function verifySession(
  getProfile: () => Promise<UserProfile>,
  getMemberships: () => Promise<ClassSummary[]>,
  previous?: { user: UserProfile | null; memberships: ClassSummary[] } | null
): Promise<{
  status: 'authenticated' | 'unauthenticated' | 'error';
  user: UserProfile | null;
  memberships: ClassSummary[];
  error: string | null;
  verified: boolean;
}>;
