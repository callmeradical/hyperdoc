import { type ReactNode, useMemo } from 'react';

const ENCOURAGING_MESSAGES = [
  'Every great product starts with a blank page.',
  'What will you build today?',
  'The best PRDs start with a single idea.',
  'Ready when you are.',
  'Your next big thing starts here.',
  "Great ideas don't wait. Start writing.",
  'Think it. Write it. Ship it.',
  'Clarity begins with the first word.',
  "What problem are you solving today?",
  'Turn your vision into a plan.',
  "The world needs what you're building.",
  'A good PRD is worth a thousand meetings.',
  'Start messy. Refine later.',
  'Your future self will thank you for writing this down.',
  'Document today, deliver tomorrow.',
  'Ideas are free. Execution starts here.',
  'Write the doc you wish you had.',
  'From concept to clarity in one document.',
  'The best time to write a PRD was yesterday. The second best time is now.',
  'Ship starts with spec.'
];
import {
  MarkdownEditor,
  type MarkdownEditorMode,
  type MarkdownImageFileInsertRequest,
  type MarkdownImageFileInsertResult,
  type MarkdownEditorViewState
} from '@rorschach/editor';

export interface EditorPaneProps {
  filePath: string | null;
  markdown: string;
  mode: MarkdownEditorMode;
  isLoading: boolean;
  isSaving: boolean;
  errorMessage: string | null;
  viewState: MarkdownEditorViewState | null;
  onMarkdownChange(markdown: string): void;
  onViewStateChange(viewState: MarkdownEditorViewState): void;
  onSave(markdown: string): void;
  onImageFileInsert(
    request: MarkdownImageFileInsertRequest
  ): Promise<MarkdownImageFileInsertResult>;
  sidePanel?: ReactNode;
}

export function EditorPane({
  filePath,
  markdown,
  mode,
  isLoading,
  isSaving,
  errorMessage,
  viewState,
  onMarkdownChange,
  onViewStateChange,
  onSave,
  onImageFileInsert,
  sidePanel
}: EditorPaneProps) {
  const emptyMessage = useMemo(() => {
    return ENCOURAGING_MESSAGES[Math.floor(Math.random() * ENCOURAGING_MESSAGES.length)];
  }, []);

  if (isLoading) {
    return <section className="editor-pane"><p className="panel-state">Loading file...</p></section>;
  }

  if (errorMessage) {
    return (
      <section className="editor-pane">
        <p className="panel-state panel-state-error">{errorMessage}</p>
      </section>
    );
  }

  if (!filePath) {
    return (
      <section className="editor-pane editor-pane-empty">
        <p className="editor-empty-text">{emptyMessage}</p>
      </section>
    );
  }

  return (
    <section className="editor-pane">
      <MarkdownEditor
        documentKey={filePath}
        markdown={markdown}
        mode={mode}
        saveLabel={isSaving ? 'Saving...' : 'Save'}
        initialViewState={viewState}
        onChange={onMarkdownChange}
        onViewStateChange={onViewStateChange}
        onSave={onSave}
        onImageFileInsert={onImageFileInsert}
      />
      {sidePanel}
    </section>
  );
}
