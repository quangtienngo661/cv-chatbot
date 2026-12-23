import { AdminShell } from '../../../features/admin/admin-shell';
import { PromptsEditor } from '../../../features/admin/prompts-editor';

export default function Page() {
  return (
    <AdminShell>
      <PromptsEditor />
    </AdminShell>
  );
}
