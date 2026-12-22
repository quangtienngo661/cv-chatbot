import { AdminShell } from '../../../features/admin/admin-shell';
import { ProvidersForm } from '../../../features/admin/providers-form';

export default function Page() {
  return (
    <AdminShell>
      <ProvidersForm />
    </AdminShell>
  );
}
