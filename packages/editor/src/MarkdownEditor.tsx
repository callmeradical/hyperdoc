import { useCallback, useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { coreMarkdownExtensions } from './extensions';
import { editorStateToMarkdown, markdownToEditorState } from './markdown';

export interface MarkdownEditorProps {
  markdown: string;
  onSave(markdown: string): void;
  saveLabel?: string;
}

export function MarkdownEditor({ markdown, onSave, saveLabel = 'Save' }: MarkdownEditorProps) {
  const currentMarkdownRef = useRef<ReturnType<typeof markdownToEditorState> | null>(null);
  if (currentMarkdownRef.current === null) {
    currentMarkdownRef.current = markdownToEditorState(markdown);
  }

  const editor = useEditor({
    extensions: coreMarkdownExtensions,
    content: currentMarkdownRef.current.content,
    editorProps: {
      attributes: {
        class: 'hyperdoc-editor-content',
        'aria-label': 'Markdown editor'
      }
    }
  });

  useEffect(() => {
    if (!editor) {
      return;
    }

    const nextState = markdownToEditorState(markdown);
    currentMarkdownRef.current = nextState;
    editor.commands.setContent(nextState.content, false);
  }, [editor, markdown]);

  const handleSave = useCallback(() => {
    if (!editor) {
      return;
    }

    onSave(editorStateToMarkdown(editor.getJSON()));
  }, [editor, onSave]);

  return (
    <section>
      <EditorContent editor={editor} />
      <button type="button" onClick={handleSave} disabled={!editor}>
        {saveLabel}
      </button>
    </section>
  );
}
