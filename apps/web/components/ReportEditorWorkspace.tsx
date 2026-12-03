'use client';

import { useRouter } from 'next/navigation';
import { DocumentTemplateEditor } from './DocumentTemplateEditor';

export function ReportEditorWorkspace() {
  const router = useRouter();

  return (
    <DocumentTemplateEditor
      standalone
      onClose={() => router.push('/reports')}
      onSaved={() => router.push('/reports')}
    />
  );
}
