import type { Metadata } from 'next';
import { ReportEditorWorkspace } from '@/components/ReportEditorWorkspace';
import { RoleGate } from '@/components/RoleGate';

export const metadata: Metadata = { title: 'Report Editor | HarvestGo' };

export default function ReportEditorPage() {
  return (
    <RoleGate role="general_manager">
      <ReportEditorWorkspace />
    </RoleGate>
  );
}
