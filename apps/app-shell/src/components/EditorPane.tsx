import {
  MarkdownEditor,
  type MarkdownEditorMode,
  type MarkdownImageFileInsertRequest,
  type MarkdownImageFileInsertResult,
  type MarkdownEditorViewState
} from '@hyperdoc/editor';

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
  onImageFileInsert
}: EditorPaneProps) {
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
      <section className="editor-pane">
        <p className="panel-state">Select a markdown file from the sidebar to begin.</p>
      </section>
    );
  }

  return (
    <section className="editor-pane">
      <header className="panel-header">
        <h2>{filePath}</h2>
        {isSaving ? <span className="saving-indicator">Saving...</span> : null}
      </header>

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
    </section>
  );
}
