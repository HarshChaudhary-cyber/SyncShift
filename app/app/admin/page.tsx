'use client';

import RoleGuard from '@/components/RoleGuard';
import AdminArea from '@/components/unified/AdminArea';

export default function AdminPage() {
  return (
    <RoleGuard allowedPortal="super_admin">
      <AdminArea />
    </RoleGuard>
  );
}
