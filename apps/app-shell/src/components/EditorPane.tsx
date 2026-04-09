import { MarkdownEditor } from '@hyperdoc/editor';

export interface EditorPaneProps {
  filePath: string | null;
  markdown: string;
  isLoading: boolean;
  isSaving: boolean;
  errorMessage: string | null;
  onSave(markdown: string): void;
}

export function EditorPane({
  filePath,
  markdown,
  isLoading,
  isSaving,
  errorMessage,
  onSave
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
        markdown={markdown}
        saveLabel={isSaving ? 'Saving...' : 'Save'}
        onSave={onSave}
      />
    </section>
  );
}
