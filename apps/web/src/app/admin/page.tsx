import { AdminShell } from '../../features/admin/admin-shell';
import { Overview } from '../../features/admin/overview';

export default function Page() {
  return (
    <AdminShell>
      <Overview />
    </AdminShell>
  );
}
