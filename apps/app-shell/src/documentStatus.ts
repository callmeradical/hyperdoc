export type DocumentStatus = 'draft' | 'in-review' | 'published';

const DOCUMENT_STATUS_KEY = 'rorschach.document-status.v1';
const LEGACY_PUBLISH_KEY = 'rorschach.publish-status.v1';

export interface DocumentStatusOption {
  value: DocumentStatus;
  label: string;
  cssColor: string;
}

export const DOCUMENT_STATUS_OPTIONS: DocumentStatusOption[] = [
  { value: 'draft', label: 'Draft', cssColor: 'var(--hd-fg-subtle)' },
  { value: 'in-review', label: 'In Review', cssColor: 'var(--hd-warning)' },
  { value: 'published', label: 'Published', cssColor: 'var(--hd-success)' }
];

export function readDocumentStatusMap(): Record<string, DocumentStatus> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DOCUMENT_STATUS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const result: Record<string, DocumentStatus> = {};
        for (const [key, value] of Object.entries(parsed)) {
          if (value === 'draft' || value === 'in-review' || value === 'published') {
            result[key] = value;
          }
        }
        return result;
      }
    }

    // Migrate from legacy publish status
    const legacy = window.localStorage.getItem(LEGACY_PUBLISH_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      if (parsed && typeof parsed === 'object') {
        const migrated: Record<string, DocumentStatus> = {};
        for (const key of Object.keys(parsed)) {
          migrated[key] = 'published';
        }
        writeDocumentStatusMap(migrated);
        return migrated;
      }
    }

    return {};
  } catch {
    return {};
  }
}

export function writeDocumentStatusMap(map: Record<string, DocumentStatus>): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DOCUMENT_STATUS_KEY, JSON.stringify(map));
}

export function resolveDocumentStatus(map: Record<string, DocumentStatus>, filePath: string): DocumentStatus {
  return map[filePath] ?? 'draft';
}

export function statusOption(status: DocumentStatus): DocumentStatusOption {
  return DOCUMENT_STATUS_OPTIONS.find((o) => o.value === status) ?? DOCUMENT_STATUS_OPTIONS[0];
}
