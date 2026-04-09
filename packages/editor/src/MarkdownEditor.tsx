import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  detectEditorPlatform,
  dispatchEditorShortcut,
  executeEditorCommand,
  getToolbarCommands,
  isCommandActive,
  isCommandEnabled,
  type EditorCommandId
} from './commands';
import { coreMarkdownExtensions } from './extensions';
import { markdownToEditorState } from './markdown';

export interface MarkdownEditorProps {
  markdown: string;
  onSave(markdown: string): void;
  saveLabel?: string;
}

export function MarkdownEditor({ markdown, onSave, saveLabel = 'Save' }: MarkdownEditorProps) {
  const currentMarkdownRef = useRef<ReturnType<typeof markdownToEditorState> | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [, forceToolbarRefresh] = useReducer((value: number) => value + 1, 0);
  const platform = useMemo(() => detectEditorPlatform(), []);

  if (currentMarkdownRef.current === null) {
    currentMarkdownRef.current = markdownToEditorState(markdown);
  }

  const editor = useEditor({
    extensions: coreMarkdownExtensions,
    content: currentMarkdownRef.current.content,
    onSelectionUpdate: () => {
      forceToolbarRefresh();
    },
    onTransaction: () => {
      forceToolbarRefresh();
    },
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

  const executeCommand = useCallback(
    (commandId: EditorCommandId) => {
      if (!editor) {
        return false;
      }

      const handled = executeEditorCommand(commandId, {
        editor,
        onSave
      });

      if (handled) {
        setWarningMessage(null);
      }

      return handled;
    },
    [editor, onSave]
  );

  useEffect(() => {
    if (!editor) {
      return;
    }

    const handleKeydown = (event: KeyboardEvent) => {
      dispatchEditorShortcut(event, {
        platform,
        executeCommand,
        onWarning: setWarningMessage
      });
    };

    const editorElement = editor.view.dom;
    editorElement.addEventListener('keydown', handleKeydown);

    return () => {
      editorElement.removeEventListener('keydown', handleKeydown);
    };
  }, [editor, executeCommand, platform]);

  useEffect(() => {
    if (!warningMessage) {
      return;
    }

    const timeoutId = globalThis.setTimeout(() => {
      setWarningMessage(null);
    }, 3000);

    return () => {
      globalThis.clearTimeout(timeoutId);
    };
  }, [warningMessage]);

  const handleToolbarCommand = useCallback(
    (commandId: EditorCommandId) => {
      executeCommand(commandId);
    },
    [executeCommand]
  );

  const toolbarCommands = getToolbarCommands();

  return (
    <section className="hyperdoc-editor-shell">
      <nav className="hyperdoc-editor-toolbar" aria-label="Editor toolbar">
        {toolbarCommands.map((command) => {
          const commandLabel = command.id === 'save' ? saveLabel : command.label;
          const commandActive = editor ? isCommandActive(editor, command.id) : false;
          const commandDisabled = !editor || !isCommandEnabled(editor, command.id);
          const className = `hyperdoc-editor-tool${command.toggles && commandActive ? ' hyperdoc-editor-tool-active' : ''}`;

          return (
            <button
              key={command.id}
              type="button"
              className={className}
              data-command-id={command.id}
              title={`${commandLabel} (${command.shortcutHint})`}
              disabled={commandDisabled}
              aria-pressed={command.toggles ? commandActive : undefined}
              onClick={() => handleToolbarCommand(command.id)}
            >
              {commandLabel}
            </button>
          );
        })}
      </nav>

      {warningMessage ? (
        <p className="panel-state hyperdoc-editor-warning" role="status">
          {warningMessage}
        </p>
      ) : null}

      <EditorContent editor={editor} />
    </section>
  );
}
