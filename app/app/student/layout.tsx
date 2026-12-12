'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import RoleGuard from '@/components/RoleGuard';
import { useAuthContext } from '@/context/AuthContext';
import { api, UserInstitutionStatus, StudentProfile, Institution, InstitutionMembership } from '@/lib/api';

// ── Student Context ────────────────────────────────────────────────────────

interface StudentContextType {
  status: UserInstitutionStatus | null;
  profile: StudentProfile | null;
  loading: boolean;
  refresh: () => Promise<void>;
  institution: Institution | null;
  membership: InstitutionMembership | null;
}

const StudentContext = createContext<StudentContextType>({
  status: null,
  profile: null,
  loading: true,
  refresh: async () => {},
  institution: null,
  membership: null,
});

export function useStudentAcademic() {
  return useContext(StudentContext);
}

// ── Layout Component ───────────────────────────────────────────────────────

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuthContext();
  const [status, setStatus] = useState<UserInstitutionStatus | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const isStudentMember = user?.institution_role === 'student';

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [instStatus, studentProf] = await Promise.allSettled([
        api.getMyInstitutionStatus(),
        isStudentMember ? api.getMyStudentProfile() : Promise.resolve(null),
      ]);

      if (instStatus.status === 'fulfilled') {
        setStatus(instStatus.value);
      } else {
        setStatus({ has_institution: false, institution: null, membership: null });
      }

      if (studentProf.status === 'fulfilled') {
        setProfile(studentProf.value);
      } else {
        setProfile(null);
      }
    } finally {
      setLoading(false);
    }
  }, [isStudentMember]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const institution = status?.institution || null;
  const membership = status?.membership || null;

  return (
    <ProtectedRoute>
      <RoleGuard allowedPortal="student">
        <StudentContext.Provider
          value={{
            status,
            profile,
            loading,
            refresh: loadData,
            institution,
            membership,
          }}
        >
          <div className="academic-content">
            {children}
          </div>
        </StudentContext.Provider>
      </RoleGuard>
    </ProtectedRoute>
  );
}
