import type { MarkdownEditorMode } from '@rorschach/editor';

export const SAFE_DEFAULT_EDITOR_MODE: MarkdownEditorMode = 'visual';

export const EDITOR_MODE_OPTIONS: ReadonlyArray<{
  value: MarkdownEditorMode;
  label: string;
  description: string;
}> = [
  {
    value: 'visual',
    label: 'Visual',
    description: 'WYSIWYG markdown editing with full formatting controls.'
  },
  {
    value: 'source',
    label: 'Source',
    description: 'Edit raw markdown directly in a plain text surface.'
  },
  {
    value: 'typewriter',
    label: 'Typewriter',
    description: 'Keep the active line centered while writing.'
  },
  {
    value: 'focus',
    label: 'Focus',
    description: 'Dim non-active blocks to reduce distractions.'
  }
];

const editorModeSet = new Set<MarkdownEditorMode>(
  EDITOR_MODE_OPTIONS.map((option) => option.value)
);

export const EDITOR_MODE_LABELS: Record<MarkdownEditorMode, string> = {
  visual: 'Visual',
  source: 'Source',
  typewriter: 'Typewriter',
  focus: 'Focus'
};

export interface ResolvedEditorModePreference {
  mode: MarkdownEditorMode;
  invalidValue: string | null;
}

export function isMarkdownEditorMode(value: unknown): value is MarkdownEditorMode {
  return typeof value === 'string' && editorModeSet.has(value as MarkdownEditorMode);
}

export function resolveEditorModePreference(value: unknown): ResolvedEditorModePreference {
  if (value === undefined || value === null) {
    return {
      mode: SAFE_DEFAULT_EDITOR_MODE,
      invalidValue: null
    };
  }

  if (isMarkdownEditorMode(value)) {
    return {
      mode: value,
      invalidValue: null
    };
  }

  return {
    mode: SAFE_DEFAULT_EDITOR_MODE,
    invalidValue: String(value)
  };
}
