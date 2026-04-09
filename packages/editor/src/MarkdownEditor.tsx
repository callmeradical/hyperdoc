import {
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from 'react';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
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
import { editorStateToMarkdown, markdownToEditorState } from './markdown';

export type MarkdownEditorMode = 'visual' | 'source' | 'typewriter' | 'focus';

export interface MarkdownEditorProps {
  markdown: string;
  onSave(markdown: string): void;
  onChange?(markdown: string): void;
  saveLabel?: string;
  mode?: MarkdownEditorMode;
}

const SAFE_DEFAULT_EDITOR_MODE: MarkdownEditorMode = 'visual';

interface TextSelectionRange {
  start: number;
  end: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function mapEditorPositionToMarkdownOffset(
  editorPosition: number,
  editorContentSize: number,
  markdownLength: number
): number {
  if (markdownLength === 0 || editorContentSize <= 0) {
    return 0;
  }

  const ratio = clamp(editorPosition / editorContentSize, 0, 1);
  return clamp(Math.round(ratio * markdownLength), 0, markdownLength);
}

function mapMarkdownOffsetToEditorPosition(
  markdownOffset: number,
  markdownLength: number,
  editorContentSize: number
): number {
  if (editorContentSize <= 0 || markdownLength <= 0) {
    return 1;
  }

  const ratio = clamp(markdownOffset / markdownLength, 0, 1);
  return clamp(Math.round(ratio * editorContentSize), 1, Math.max(editorContentSize - 1, 1));
}

function getActiveBlockElement(editor: Editor): HTMLElement | null {
  const contentElement = editor.view.dom as HTMLElement;
  const selection = contentElement.ownerDocument.getSelection();

  let node: Node | null = selection?.anchorNode ?? null;
  if (!node || !contentElement.contains(node)) {
    node = contentElement.firstChild;
  }

  if (!node) {
    return null;
  }

  let element: HTMLElement | null;
  if (node instanceof HTMLElement) {
    element = node;
  } else {
    element = node.parentElement;
  }

  if (!element) {
    return contentElement.firstElementChild as HTMLElement | null;
  }

  while (element && element.parentElement !== contentElement) {
    element = element.parentElement;
  }

  return element ?? (contentElement.firstElementChild as HTMLElement | null);
}

function clearFocusMask(editor: Editor): void {
  const contentElement = editor.view.dom as HTMLElement;
  contentElement.style.removeProperty('--focus-active-top');
  contentElement.style.removeProperty('--focus-active-height');
}

function syncFocusMask(editor: Editor): void {
  const activeBlock = getActiveBlockElement(editor);
  const contentElement = editor.view.dom as HTMLElement;

  if (!activeBlock) {
    clearFocusMask(editor);
    return;
  }

  contentElement.style.setProperty('--focus-active-top', `${activeBlock.offsetTop}px`);
  contentElement.style.setProperty('--focus-active-height', `${Math.max(activeBlock.offsetHeight, 28)}px`);
}

function centerActiveBlock(editor: Editor): void {
  const activeBlock = getActiveBlockElement(editor);
  if (!activeBlock) {
    return;
  }

  const scrollContainer = activeBlock.closest('.hyperdoc-editor-scroll-container');
  if (!(scrollContainer instanceof HTMLElement)) {
    return;
  }

  const containerRect = scrollContainer.getBoundingClientRect();
  const blockRect = activeBlock.getBoundingClientRect();
  const centerDelta = blockRect.top + blockRect.height / 2 - (containerRect.top + containerRect.height / 2);

  if (Math.abs(centerDelta) < 3) {
    return;
  }

  scrollContainer.scrollTop += centerDelta;
}

export function MarkdownEditor({
  markdown,
  onSave,
  onChange,
  saveLabel = 'Save',
  mode = SAFE_DEFAULT_EDITOR_MODE
}: MarkdownEditorProps) {
  const currentMarkdownRef = useRef<ReturnType<typeof markdownToEditorState> | null>(null);
  const lastSyncedMarkdownRef = useRef(markdown);
  const modeRef = useRef<MarkdownEditorMode>(mode);
  const onChangeRef = useRef<typeof onChange>(onChange);
  const previousModeRef = useRef<MarkdownEditorMode>(mode);
  const sourceSelectionRef = useRef<TextSelectionRange>({ start: 0, end: 0 });
  const sourceSelectionNeedsRestoreRef = useRef(false);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sourceMarkdownRef = useRef(markdown);

  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [sourceMarkdown, setSourceMarkdown] = useState(markdown);
  const [, forceToolbarRefresh] = useReducer((value: number) => value + 1, 0);
  const platform = useMemo(() => detectEditorPlatform(), []);

  modeRef.current = mode;
  onChangeRef.current = onChange;

  if (currentMarkdownRef.current === null) {
    currentMarkdownRef.current = markdownToEditorState(markdown);
  }

  const refreshModeDecorations = useCallback((editorInstance: Editor) => {
    const activeMode = modeRef.current;

    if (activeMode === 'focus') {
      syncFocusMask(editorInstance);
    } else {
      clearFocusMask(editorInstance);
    }

    if (activeMode === 'typewriter') {
      centerActiveBlock(editorInstance);
    }
  }, []);

  const editor = useEditor({
    extensions: coreMarkdownExtensions,
    content: currentMarkdownRef.current.content,
    onSelectionUpdate: ({ editor: editorInstance }) => {
      forceToolbarRefresh();
      refreshModeDecorations(editorInstance);
    },
    onTransaction: ({ editor: editorInstance }) => {
      forceToolbarRefresh();
      refreshModeDecorations(editorInstance);
    },
    onUpdate: ({ editor: editorInstance }) => {
      const nextMarkdown = editorStateToMarkdown(editorInstance.getJSON());
      if (nextMarkdown === lastSyncedMarkdownRef.current) {
        return;
      }

      lastSyncedMarkdownRef.current = nextMarkdown;
      sourceMarkdownRef.current = nextMarkdown;
      onChangeRef.current?.(nextMarkdown);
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

    if (markdown === lastSyncedMarkdownRef.current) {
      return;
    }

    const nextState = markdownToEditorState(markdown);
    currentMarkdownRef.current = nextState;
    sourceMarkdownRef.current = markdown;
    lastSyncedMarkdownRef.current = markdown;
    setSourceMarkdown(markdown);

    editor.commands.setContent(nextState.content, false);
    refreshModeDecorations(editor);
  }, [editor, markdown, refreshModeDecorations]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    const previousMode = previousModeRef.current;

    if (previousMode !== mode) {
      if (previousMode !== 'source' && mode === 'source') {
        const nextMarkdown = editorStateToMarkdown(editor.getJSON());
        const nextOffset = mapEditorPositionToMarkdownOffset(
          editor.state.selection.from,
          editor.state.doc.content.size,
          nextMarkdown.length
        );

        sourceSelectionRef.current = {
          start: nextOffset,
          end: nextOffset
        };
        sourceSelectionNeedsRestoreRef.current = true;

        sourceMarkdownRef.current = nextMarkdown;
        lastSyncedMarkdownRef.current = nextMarkdown;
        setSourceMarkdown(nextMarkdown);
        onChangeRef.current?.(nextMarkdown);
      }

      if (previousMode === 'source' && mode !== 'source') {
        const nextMarkdown = sourceMarkdownRef.current;
        const nextState = markdownToEditorState(nextMarkdown);

        currentMarkdownRef.current = nextState;
        lastSyncedMarkdownRef.current = nextMarkdown;

        editor.commands.setContent(nextState.content, false);

        const nextPosition = mapMarkdownOffsetToEditorPosition(
          sourceSelectionRef.current.end,
          nextMarkdown.length,
          editor.state.doc.content.size
        );

        try {
          const nextSelection = TextSelection.near(editor.state.doc.resolve(nextPosition), 1);
          editor.view.dispatch(editor.state.tr.setSelection(nextSelection));
        } catch {
          editor.commands.focus();
        }
      }
    }

    refreshModeDecorations(editor);
    const frameId = requestAnimationFrame(() => {
      if (!editor.isDestroyed) {
        refreshModeDecorations(editor);
      }
    });
    previousModeRef.current = mode;
    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [editor, mode, refreshModeDecorations]);

  useEffect(() => {
    if (mode !== 'source' || !sourceSelectionNeedsRestoreRef.current) {
      return;
    }

    const textarea = sourceTextareaRef.current;
    if (!textarea) {
      return;
    }

    sourceSelectionNeedsRestoreRef.current = false;

    const nextStart = clamp(sourceSelectionRef.current.start, 0, sourceMarkdown.length);
    const nextEnd = clamp(sourceSelectionRef.current.end, nextStart, sourceMarkdown.length);

    requestAnimationFrame(() => {
      const currentTextarea = sourceTextareaRef.current;
      if (!currentTextarea) {
        return;
      }

      currentTextarea.focus();
      currentTextarea.setSelectionRange(nextStart, nextEnd);
    });
  }, [mode, sourceMarkdown]);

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

  const handleSourceChange = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => {
    const nextMarkdown = event.target.value;
    sourceSelectionRef.current = {
      start: event.target.selectionStart,
      end: event.target.selectionEnd
    };

    sourceMarkdownRef.current = nextMarkdown;
    lastSyncedMarkdownRef.current = nextMarkdown;
    setSourceMarkdown(nextMarkdown);
    onChangeRef.current?.(nextMarkdown);
  }, []);

  const handleSourceSelectionUpdate = useCallback((event: SyntheticEvent<HTMLTextAreaElement>) => {
    const target = event.currentTarget;
    sourceSelectionRef.current = {
      start: target.selectionStart,
      end: target.selectionEnd
    };
  }, []);

  const handleSourceKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
      const isSaveCommand = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's';
      if (!isSaveCommand) {
        return;
      }

      event.preventDefault();
      onSave(sourceMarkdownRef.current);
    },
    [onSave]
  );

  const toolbarCommands = getToolbarCommands();
  const shellClassName = `hyperdoc-editor-shell hyperdoc-editor-shell-mode-${mode}`;

  if (mode === 'source') {
    return (
      <section className={shellClassName}>
        <div className="hyperdoc-editor-source-actions">
          <button type="button" className="hyperdoc-editor-tool" onClick={() => onSave(sourceMarkdown)}>
            {saveLabel}
          </button>
        </div>
        <textarea
          ref={sourceTextareaRef}
          className="hyperdoc-editor-source"
          value={sourceMarkdown}
          onChange={handleSourceChange}
          onSelect={handleSourceSelectionUpdate}
          onKeyDown={handleSourceKeyDown}
          spellCheck={false}
          aria-label="Markdown source editor"
        />
      </section>
    );
  }

  return (
    <section className={shellClassName}>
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

      <div className="hyperdoc-editor-scroll-container">
        <EditorContent editor={editor} />
      </div>
    </section>
  );
}
