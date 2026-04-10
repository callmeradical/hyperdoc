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
import type { AnyExtension, Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { Slice, Fragment } from '@tiptap/pm/model';
import { CellSelection, moveTableColumn, selectedRect } from '@tiptap/pm/tables';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  findEmojiAutocompleteMatch,
  searchEmojiShortcodes,
  type EmojiDefinition
} from '@hyperdoc/plugin-emoji';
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

export type MarkdownImageInsertionSource = 'paste' | 'drop';

export interface MarkdownImageFileInsertRequest {
  file: File;
  source: MarkdownImageInsertionSource;
}

export type MarkdownImageFileInsertResult =
  | {
      status: 'inserted';
      markdownPath: string;
      altText?: string;
    }
  | {
      status: 'rejected';
      message: string;
    };

export interface MarkdownEditorProps {
  documentKey?: string;
  markdown: string;
  extensions?: AnyExtension[];
  onSave(markdown: string): void;
  onChange?(markdown: string): void;
  onViewStateChange?(viewState: MarkdownEditorViewState): void;
  onImageFileInsert?(request: MarkdownImageFileInsertRequest): Promise<MarkdownImageFileInsertResult>;
  initialViewState?: MarkdownEditorViewState | null;
  saveLabel?: string;
  mode?: MarkdownEditorMode;
}

const SAFE_DEFAULT_EDITOR_MODE: MarkdownEditorMode = 'visual';

interface TextSelectionRange {
  start: number;
  end: number;
}

export interface MarkdownEditorVisualViewState {
  selectionStart: number;
  selectionEnd: number;
  scrollTop: number;
}

export interface MarkdownEditorSourceViewState {
  selectionStart: number;
  selectionEnd: number;
  scrollTop: number;
}

export interface MarkdownEditorViewState {
  visual: MarkdownEditorVisualViewState;
  source: MarkdownEditorSourceViewState;
}

interface EditorRange {
  from: number;
  to: number;
}

interface EmojiAutocompleteState {
  query: string;
  range: EditorRange;
  suggestions: EmojiDefinition[];
  activeIndex: number;
}

type TableActionId =
  | 'addRowAfter'
  | 'deleteRow'
  | 'addColumnAfter'
  | 'deleteColumn'
  | 'moveColumnLeft'
  | 'moveColumnRight';

interface TableActionDefinition {
  id: TableActionId;
  label: string;
  shortcutHint?: string;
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

const tableActionDefinitions: readonly TableActionDefinition[] = [
  { id: 'addRowAfter', label: 'Add Row' },
  { id: 'deleteRow', label: 'Delete Row' },
  { id: 'addColumnAfter', label: 'Add Column' },
  { id: 'deleteColumn', label: 'Delete Column' },
  { id: 'moveColumnLeft', label: 'Move Column Left', shortcutHint: 'Alt+Shift+Left' },
  { id: 'moveColumnRight', label: 'Move Column Right', shortcutHint: 'Alt+Shift+Right' }
];

function getSelectedTableRect(editor: Editor): ReturnType<typeof selectedRect> | null {
  try {
    return selectedRect(editor.state);
  } catch {
    return null;
  }
}

function canMoveSelectedTableColumn(editor: Editor, direction: 'left' | 'right'): boolean {
  const tableRect = getSelectedTableRect(editor);
  if (!tableRect) {
    return false;
  }

  const from = tableRect.left;
  const to = direction === 'left' ? from - 1 : from + 1;

  if (to < 0 || to >= tableRect.map.width) {
    return false;
  }

  return moveTableColumn({ from, to, select: true })(editor.state);
}

function executeTableAction(editor: Editor, actionId: TableActionId): boolean {
  switch (actionId) {
    case 'addRowAfter':
      return editor.chain().focus().addRowAfter().run();
    case 'deleteRow':
      return editor.chain().focus().deleteRow().run();
    case 'addColumnAfter':
      return editor.chain().focus().addColumnAfter().run();
    case 'deleteColumn':
      return editor.chain().focus().deleteColumn().run();
    case 'moveColumnLeft':
    case 'moveColumnRight': {
      const tableRect = getSelectedTableRect(editor);
      if (!tableRect) {
        return false;
      }

      const from = tableRect.left;
      const to = actionId === 'moveColumnLeft' ? from - 1 : from + 1;
      if (to < 0 || to >= tableRect.map.width) {
        return false;
      }

      const firstColumnCell = tableRect.map.positionAt(0, from, tableRect.table);
      const lastColumnCell = tableRect.map.positionAt(
        tableRect.map.height - 1,
        from,
        tableRect.table
      );

      const firstCellPosition = editor.state.doc.resolve(tableRect.tableStart + firstColumnCell);
      const lastCellPosition = editor.state.doc.resolve(tableRect.tableStart + lastColumnCell);
      const columnSelection = CellSelection.colSelection(lastCellPosition, firstCellPosition);
      editor.view.dispatch(editor.state.tr.setSelection(columnSelection));

      return moveTableColumn({
        from,
        to,
        select: true,
        pos: tableRect.tableStart + 1
      })(editor.state, editor.view.dispatch);
    }
    default:
      return false;
  }
}

function isTableActionEnabled(editor: Editor, actionId: TableActionId): boolean {
  switch (actionId) {
    case 'addRowAfter':
      return editor.can().chain().focus().addRowAfter().run();
    case 'deleteRow':
      return editor.can().chain().focus().deleteRow().run();
    case 'addColumnAfter':
      return editor.can().chain().focus().addColumnAfter().run();
    case 'deleteColumn':
      return editor.can().chain().focus().deleteColumn().run();
    case 'moveColumnLeft':
      return canMoveSelectedTableColumn(editor, 'left');
    case 'moveColumnRight':
      return canMoveSelectedTableColumn(editor, 'right');
    default:
      return false;
  }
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

function deriveImageAltText(fileName: string): string {
  const normalizedFileName = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  const extensionSeparator = normalizedFileName.lastIndexOf('.');
  const baseName =
    extensionSeparator > 0 ? normalizedFileName.slice(0, extensionSeparator) : normalizedFileName;

  return baseName.trim() || 'image';
}

function collectClipboardFiles(event: ClipboardEvent): File[] {
  const collectedFiles: File[] = [];
  const seenFileKeys = new Set<string>();

  const appendFile = (file: File | null) => {
    if (!file) {
      return;
    }

    const fileKey = `${file.name}:${file.size}:${file.type}`;
    if (seenFileKeys.has(fileKey)) {
      return;
    }

    seenFileKeys.add(fileKey);
    collectedFiles.push(file);
  };

  const clipboardData = event.clipboardData;
  if (!clipboardData) {
    return collectedFiles;
  }

  for (const file of Array.from(clipboardData.files)) {
    appendFile(file);
  }

  for (const item of Array.from(clipboardData.items)) {
    if (item.kind !== 'file') {
      continue;
    }

    appendFile(item.getAsFile());
  }

  return collectedFiles;
}

export function MarkdownEditor({
  documentKey = 'default',
  markdown,
  extensions = coreMarkdownExtensions,
  onSave,
  onChange,
  onViewStateChange,
  onImageFileInsert,
  initialViewState = null,
  saveLabel = 'Save',
  mode = SAFE_DEFAULT_EDITOR_MODE
}: MarkdownEditorProps) {
  const currentMarkdownRef = useRef<ReturnType<typeof markdownToEditorState> | null>(null);
  const lastSyncedMarkdownRef = useRef(markdown);
  const modeRef = useRef<MarkdownEditorMode>(mode);
  const onChangeRef = useRef<typeof onChange>(onChange);
  const onViewStateChangeRef = useRef<typeof onViewStateChange>(onViewStateChange);
  const onImageFileInsertRef = useRef<typeof onImageFileInsert>(onImageFileInsert);
  const previousModeRef = useRef<MarkdownEditorMode>(mode);
  const sourceSelectionRef = useRef<TextSelectionRange>({ start: 0, end: 0 });
  const sourceSelectionNeedsRestoreRef = useRef(false);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sourceMarkdownRef = useRef(markdown);
  const sourceScrollTopRef = useRef(0);
  const restoringSourceScrollRef = useRef(false);
  const sourceScrollRestoreTargetRef = useRef<number | null>(null);
  const visualSelectionRef = useRef<TextSelectionRange>({ start: 1, end: 1 });
  const visualScrollTopRef = useRef(0);
  const initializedDocumentKeyRef = useRef<string | null>(null);
  const lastViewStateRestoreKeyRef = useRef<string | null>(null);
  const lastTableSelectionPosRef = useRef<number | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const emojiAutocompleteRef = useRef<EmojiAutocompleteState | null>(null);

  const initialMarkdownState = currentMarkdownRef.current ?? markdownToEditorState(markdown);
  if (currentMarkdownRef.current === null) {
    currentMarkdownRef.current = initialMarkdownState;
  }

  const [warningMessage, setWarningMessage] = useState<string | null>(
    initialMarkdownState.parseErrors[0] ?? null
  );
  const [sourceMarkdown, setSourceMarkdown] = useState(markdown);
  const [emojiAutocomplete, setEmojiAutocomplete] = useState<EmojiAutocompleteState | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [emojiPickerQuery, setEmojiPickerQuery] = useState('');
  const [, forceToolbarRefresh] = useReducer((value: number) => value + 1, 0);
  const platform = useMemo(() => detectEditorPlatform(), []);

  modeRef.current = mode;
  onChangeRef.current = onChange;
  onViewStateChangeRef.current = onViewStateChange;
  onImageFileInsertRef.current = onImageFileInsert;
  emojiAutocompleteRef.current = emojiAutocomplete;

  const emitViewState = useCallback(() => {
    onViewStateChangeRef.current?.({
      visual: {
        selectionStart: visualSelectionRef.current.start,
        selectionEnd: visualSelectionRef.current.end,
        scrollTop: visualScrollTopRef.current
      },
      source: {
        selectionStart: sourceSelectionRef.current.start,
        selectionEnd: sourceSelectionRef.current.end,
        scrollTop: sourceScrollTopRef.current
      }
    });
  }, []);

  const captureVisualViewState = useCallback(
    (editorInstance: Editor) => {
      const selection = editorInstance.state.selection;
      visualSelectionRef.current = {
        start: selection.from,
        end: selection.to
      };

      const scrollContainer = scrollContainerRef.current;
      if (scrollContainer) {
        visualScrollTopRef.current = scrollContainer.scrollTop;
      }

      emitViewState();
    },
    [emitViewState]
  );

  useEffect(() => {
    if (initializedDocumentKeyRef.current === documentKey) {
      return;
    }

    initializedDocumentKeyRef.current = documentKey;

    const nextVisualSelection = initialViewState?.visual;
    const nextSourceSelection = initialViewState?.source;

    if (nextVisualSelection) {
      visualSelectionRef.current = {
        start: nextVisualSelection.selectionStart,
        end: nextVisualSelection.selectionEnd
      };
      visualScrollTopRef.current = Math.max(nextVisualSelection.scrollTop, 0);
    } else {
      visualSelectionRef.current = { start: 1, end: 1 };
      visualScrollTopRef.current = 0;
    }

    if (nextSourceSelection) {
      sourceSelectionRef.current = {
        start: nextSourceSelection.selectionStart,
        end: nextSourceSelection.selectionEnd
      };
      sourceScrollTopRef.current = Math.max(nextSourceSelection.scrollTop, 0);
      sourceSelectionNeedsRestoreRef.current = true;
    } else {
      sourceSelectionRef.current = { start: 0, end: 0 };
      sourceScrollTopRef.current = 0;
      sourceSelectionNeedsRestoreRef.current = false;
    }

    lastViewStateRestoreKeyRef.current = null;
    emitViewState();
  }, [documentKey, emitViewState, initialViewState]);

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

  const syncEmojiAutocomplete = useCallback((editorInstance: Editor) => {
    const selection = editorInstance.state.selection;
    if (!selection.empty) {
      setEmojiAutocomplete(null);
      return;
    }

    const { $from } = selection;
    if (!$from.parent.isTextblock) {
      setEmojiAutocomplete(null);
      return;
    }

    const textBeforeCursor = $from.parent.textBetween(0, $from.parentOffset, undefined, '');
    const autocompleteMatch = findEmojiAutocompleteMatch(textBeforeCursor);

    if (!autocompleteMatch) {
      setEmojiAutocomplete(null);
      return;
    }

    const suggestions = searchEmojiShortcodes(autocompleteMatch.query);
    if (suggestions.length === 0) {
      setEmojiAutocomplete(null);
      return;
    }

    const from = selection.from - (textBeforeCursor.length - autocompleteMatch.startOffset);
    const to = selection.from;

    setEmojiAutocomplete((currentState) => ({
      query: autocompleteMatch.query,
      range: {
        from,
        to
      },
      suggestions,
      activeIndex:
        currentState &&
        currentState.query === autocompleteMatch.query &&
        currentState.range.from === from &&
        currentState.range.to === to
          ? Math.min(currentState.activeIndex, suggestions.length - 1)
          : 0
    }));
  }, []);

  const insertEmojiFromAutocomplete = useCallback(
    (targetIndex?: number) => {
      const editorInstance = editorRef.current;
      if (!editorInstance) {
        return false;
      }

      const autocompleteState = emojiAutocompleteRef.current;
      if (!autocompleteState) {
        return false;
      }

      const resolvedIndex = targetIndex ?? autocompleteState.activeIndex;
      const selectedSuggestion = autocompleteState.suggestions[resolvedIndex];
      if (!selectedSuggestion) {
        return false;
      }

      const inserted = editorInstance
        .chain()
        .focus()
        .insertContentAt(autocompleteState.range, `${selectedSuggestion.emoji} `)
        .run();

      if (!inserted) {
        return false;
      }

      setEmojiAutocomplete(null);
      return true;
    },
    []
  );

  const processImageFileInsertion = useCallback(
    async (files: File[], source: MarkdownImageInsertionSource, dropPosition?: number) => {
      const editorInstance = editorRef.current;
      if (!editorInstance || files.length === 0) {
        return;
      }

      const file = files[0];
      const imageInsertionHandler = onImageFileInsertRef.current;
      if (!imageInsertionHandler) {
        return;
      }

      const result = await imageInsertionHandler({
        file,
        source
      });

      if (result.status === 'rejected') {
        setWarningMessage(result.message);
        return;
      }

      const chain = editorInstance.chain().focus();
      if (typeof dropPosition === 'number') {
        chain.setTextSelection(dropPosition);
      }

      chain
        .setImage({
          src: result.markdownPath,
          alt: result.altText ?? deriveImageAltText(file.name)
        })
        .run();

      setWarningMessage(null);
      setEmojiAutocomplete(null);
    },
    []
  );

  const pickerSuggestions = useMemo(() => searchEmojiShortcodes(emojiPickerQuery, 24), [emojiPickerQuery]);

  const editor = useEditor({
    extensions,
    content: currentMarkdownRef.current.content,
    onSelectionUpdate: ({ editor: editorInstance }) => {
      forceToolbarRefresh();
      refreshModeDecorations(editorInstance);
      syncEmojiAutocomplete(editorInstance);
      captureVisualViewState(editorInstance);
      if (getSelectedTableRect(editorInstance)) {
        lastTableSelectionPosRef.current = editorInstance.state.selection.from;
      }
    },
    onTransaction: ({ editor: editorInstance }) => {
      forceToolbarRefresh();
      refreshModeDecorations(editorInstance);
      syncEmojiAutocomplete(editorInstance);
      captureVisualViewState(editorInstance);
      if (getSelectedTableRect(editorInstance)) {
        lastTableSelectionPosRef.current = editorInstance.state.selection.from;
      }
    },
    onUpdate: ({ editor: editorInstance }) => {
      const nextMarkdown = editorStateToMarkdown(editorInstance.getJSON());
      if (nextMarkdown === lastSyncedMarkdownRef.current) {
        syncEmojiAutocomplete(editorInstance);
        return;
      }

      lastSyncedMarkdownRef.current = nextMarkdown;
      sourceMarkdownRef.current = nextMarkdown;
      onChangeRef.current?.(nextMarkdown);
      syncEmojiAutocomplete(editorInstance);
      captureVisualViewState(editorInstance);
    },
    editorProps: {
      handlePaste: (view, event) => {
        // Handle image file paste
        const files = collectClipboardFiles(event);
        if (files.length > 0 && onImageFileInsertRef.current) {
          event.preventDefault();
          void processImageFileInsertion(files, 'paste');
          return true;
        }

        // Handle markdown text paste
        const text = event.clipboardData?.getData('text/plain') ?? '';
        const hasHtml = (event.clipboardData?.getData('text/html') ?? '').length > 0;

        // Only parse as markdown if there's no HTML (to avoid double-processing
        // rich paste from other apps) and the text looks like it contains markdown
        if (text && !hasHtml && /[#*_\-[\]`>|]/.test(text)) {
          const parsed = markdownToEditorState(text);
          if (!parsed.isSourceFallback && parsed.content.content) {
            event.preventDefault();
            const { schema } = view.state;
            const doc = schema.nodeFromJSON(parsed.content);
            const slice = new Slice(
              Fragment.from(doc.content),
              0,
              0
            );
            const tr = view.state.tr.replaceSelection(slice);
            view.dispatch(tr);
            return true;
          }
        }

        return false;
      },
      handleKeyDown: (_view, event) => {
        // Prevent Cmd+A from selecting the entire page — scope to editor only
        if ((event.metaKey || event.ctrlKey) && event.key === 'a') {
          event.stopPropagation();
        }
        return false;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length === 0 || !onImageFileInsertRef.current) {
          return false;
        }

        event.preventDefault();
        const dropPosition = view.posAtCoords({
          left: event.clientX,
          top: event.clientY
        })?.pos;

        void processImageFileInsertion(files, 'drop', dropPosition);
        return true;
      },
      attributes: {
        class: 'hyperdoc-editor-content',
        'aria-label': 'Markdown editor',
        spellcheck: 'true',
        autocorrect: 'on',
        autocapitalize: 'sentences'
      }
    }
  });
  editorRef.current = editor;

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
    setWarningMessage(nextState.parseErrors[0] ?? null);

    editor.commands.setContent(nextState.content, false);
    refreshModeDecorations(editor);
    syncEmojiAutocomplete(editor);
  }, [editor, markdown, refreshModeDecorations, syncEmojiAutocomplete]);

  useEffect(() => {
    if (!editor || mode === 'source') {
      return;
    }

    const restoreKey = documentKey;
    if (lastViewStateRestoreKeyRef.current === restoreKey) {
      return;
    }

    lastViewStateRestoreKeyRef.current = restoreKey;
    const visualViewState = initialViewState?.visual;
    if (!visualViewState) {
      captureVisualViewState(editor);
      return;
    }

    const maxPosition = Math.max(editor.state.doc.content.size, 1);
    const nextStart = clamp(visualViewState.selectionStart, 1, maxPosition);
    const nextEnd = clamp(visualViewState.selectionEnd, nextStart, maxPosition);

    try {
      const nextSelection = TextSelection.create(editor.state.doc, nextStart, nextEnd);
      editor.view.dispatch(editor.state.tr.setSelection(nextSelection));
      visualSelectionRef.current = {
        start: nextSelection.from,
        end: nextSelection.to
      };
    } catch {
      editor.commands.focus();
    }

    requestAnimationFrame(() => {
      const scrollContainer = scrollContainerRef.current;
      if (!scrollContainer) {
        return;
      }

      scrollContainer.scrollTop = Math.max(visualViewState.scrollTop, 0);
      visualScrollTopRef.current = scrollContainer.scrollTop;
      emitViewState();
    });
  }, [captureVisualViewState, documentKey, editor, emitViewState, initialViewState, mode]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    syncEmojiAutocomplete(editor);
  }, [editor, syncEmojiAutocomplete]);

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
        setWarningMessage(nextState.parseErrors[0] ?? null);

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
    syncEmojiAutocomplete(editor);
    const frameId = requestAnimationFrame(() => {
      if (!editor.isDestroyed) {
        refreshModeDecorations(editor);
        syncEmojiAutocomplete(editor);
      }
    });
    previousModeRef.current = mode;
    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [editor, mode, refreshModeDecorations, syncEmojiAutocomplete]);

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

      const targetScrollTop = sourceScrollTopRef.current;
      restoringSourceScrollRef.current = true;
      sourceScrollRestoreTargetRef.current = targetScrollTop;
      currentTextarea.focus();
      currentTextarea.setSelectionRange(nextStart, nextEnd);
      requestAnimationFrame(() => {
        const latestTextarea = sourceTextareaRef.current;
        if (!latestTextarea) {
          return;
        }

        latestTextarea.scrollTop = targetScrollTop;
        requestAnimationFrame(() => {
          const currentTextareaState = sourceTextareaRef.current;
          if (!currentTextareaState) {
            return;
          }

          if (Math.abs(currentTextareaState.scrollTop - targetScrollTop) > 1) {
            currentTextareaState.scrollTop = targetScrollTop;
          }

          sourceScrollTopRef.current = currentTextareaState.scrollTop;
          restoringSourceScrollRef.current = false;
          sourceScrollRestoreTargetRef.current = null;
          emitViewState();
        });
      });
    });
  }, [emitViewState, mode, sourceMarkdown]);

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
      const autocompleteState = emojiAutocompleteRef.current;
      if (autocompleteState) {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setEmojiAutocomplete((currentState) => {
            if (!currentState) {
              return currentState;
            }

            return {
              ...currentState,
              activeIndex: (currentState.activeIndex + 1) % currentState.suggestions.length
            };
          });
          return;
        }

        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setEmojiAutocomplete((currentState) => {
            if (!currentState) {
              return currentState;
            }

            const nextIndex =
              (currentState.activeIndex - 1 + currentState.suggestions.length) %
              currentState.suggestions.length;

            return {
              ...currentState,
              activeIndex: nextIndex
            };
          });
          return;
        }

        if (event.key === 'Enter' || event.key === 'Tab') {
          const inserted = insertEmojiFromAutocomplete();
          if (inserted) {
            event.preventDefault();
            return;
          }
        }

        if (event.key === 'Escape') {
          event.preventDefault();
          setEmojiAutocomplete(null);
          return;
        }
      }

      const hasTableSelection = getSelectedTableRect(editor) !== null;
      const isTableReorderShortcut =
        hasTableSelection &&
        event.altKey &&
        event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight');

      if (isTableReorderShortcut) {
        const actionId = event.key === 'ArrowLeft' ? 'moveColumnLeft' : 'moveColumnRight';
        const moved = executeTableAction(editor, actionId);

        event.preventDefault();
        if (moved) {
          setWarningMessage(null);
        } else {
          setWarningMessage('Cannot move the selected column further in that direction.');
        }
        return;
      }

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
  }, [editor, executeCommand, insertEmojiFromAutocomplete, platform]);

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

  useEffect(() => {
    if (mode === 'source') {
      return;
    }

    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) {
      return;
    }

    const handleScroll = () => {
      visualScrollTopRef.current = scrollContainer.scrollTop;
      emitViewState();
    };

    scrollContainer.addEventListener('scroll', handleScroll);
    return () => {
      scrollContainer.removeEventListener('scroll', handleScroll);
    };
  }, [documentKey, emitViewState, mode]);

  useEffect(() => {
    if (mode !== 'source') {
      return;
    }

    setEmojiAutocomplete(null);
    setEmojiPickerOpen(false);
  }, [mode]);

  const handleToolbarCommand = useCallback(
    (commandId: EditorCommandId) => {
      executeCommand(commandId);
    },
    [executeCommand]
  );

  const handleTableAction = useCallback(
    (actionId: TableActionId) => {
      if (!editor) {
        return;
      }

      if (!getSelectedTableRect(editor) && lastTableSelectionPosRef.current !== null) {
        try {
          const resolvedPosition = clamp(
            lastTableSelectionPosRef.current,
            1,
            Math.max(editor.state.doc.content.size, 1)
          );
          const restoredSelection = TextSelection.near(editor.state.doc.resolve(resolvedPosition));
          editor.view.dispatch(editor.state.tr.setSelection(restoredSelection));
        } catch {
          // Ignore invalid stale table positions and continue with default handling.
        }
      }

      const handled = executeTableAction(editor, actionId);
      if (handled) {
        if (getSelectedTableRect(editor)) {
          lastTableSelectionPosRef.current = editor.state.selection.from;
        }
        setWarningMessage(null);
        return;
      }

      if (actionId === 'moveColumnLeft' || actionId === 'moveColumnRight') {
        setWarningMessage('Select a table column that can be moved in that direction.');
      } else {
        setWarningMessage('Place your cursor inside a table cell to use table controls.');
      }
    },
    [editor]
  );

  const handleToggleEmojiPicker = useCallback(() => {
    setEmojiPickerOpen((currentOpenState) => {
      const nextOpenState = !currentOpenState;
      if (!nextOpenState) {
        setEmojiPickerQuery('');
      }
      return nextOpenState;
    });
  }, []);

  const handleInsertEmojiFromPicker = useCallback(
    (suggestion: EmojiDefinition) => {
      if (!editor) {
        return;
      }

      editor.chain().focus().insertContent(`${suggestion.emoji} `).run();
      setEmojiPickerOpen(false);
      setEmojiPickerQuery('');
      setWarningMessage(null);
      syncEmojiAutocomplete(editor);
    },
    [editor, syncEmojiAutocomplete]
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
    emitViewState();
  }, [emitViewState]);

  const handleSourceSelectionUpdate = useCallback((event: SyntheticEvent<HTMLTextAreaElement>) => {
    const target = event.currentTarget;
    sourceSelectionRef.current = {
      start: target.selectionStart,
      end: target.selectionEnd
    };
    emitViewState();
  }, [emitViewState]);

  const handleSourceScroll = useCallback((event: SyntheticEvent<HTMLTextAreaElement>) => {
    if (restoringSourceScrollRef.current) {
      const restoreTarget = sourceScrollRestoreTargetRef.current;
      if (restoreTarget !== null) {
        event.currentTarget.scrollTop = restoreTarget;
      }
    }

    sourceScrollTopRef.current = event.currentTarget.scrollTop;
    emitViewState();
  }, [emitViewState]);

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
  const tableControlsVisible = Boolean(editor && getSelectedTableRect(editor));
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
          onScroll={handleSourceScroll}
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
        <button
          type="button"
          className={emojiPickerOpen ? 'hyperdoc-editor-tool hyperdoc-editor-tool-active' : 'hyperdoc-editor-tool'}
          onClick={handleToggleEmojiPicker}
          aria-pressed={emojiPickerOpen}
          title="Emoji picker"
        >
          Emoji
        </button>
      </nav>

      {tableControlsVisible ? (
        <section className="hyperdoc-table-controls" aria-label="Table editing controls">
          {tableActionDefinitions.map((action) => {
            const enabled = editor ? isTableActionEnabled(editor, action.id) : false;
            const title = action.shortcutHint ? `${action.label} (${action.shortcutHint})` : action.label;

            return (
              <button
                key={action.id}
                type="button"
                className="hyperdoc-editor-tool hyperdoc-table-tool"
                title={title}
                disabled={!enabled}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => handleTableAction(action.id)}
              >
                {action.label}
              </button>
            );
          })}
        </section>
      ) : null}

      {emojiPickerOpen ? (
        <section className="hyperdoc-emoji-picker" aria-label="Emoji picker">
          <label className="hyperdoc-emoji-picker-search" htmlFor="hyperdoc-emoji-picker-search">
            Search emoji
          </label>
          <input
            id="hyperdoc-emoji-picker-search"
            type="text"
            value={emojiPickerQuery}
            onChange={(event) => setEmojiPickerQuery(event.target.value)}
            placeholder="Type shortcode (for example rocket)"
          />
          <div className="hyperdoc-emoji-picker-list" role="listbox" aria-label="Emoji picker results">
            {pickerSuggestions.length > 0 ? (
              pickerSuggestions.map((suggestion) => (
                <button
                  key={suggestion.shortcode}
                  type="button"
                  className="hyperdoc-emoji-picker-item"
                  onClick={() => handleInsertEmojiFromPicker(suggestion)}
                >
                  <span className="hyperdoc-emoji-picker-glyph" aria-hidden="true">
                    {suggestion.emoji}
                  </span>
                  <span className="hyperdoc-emoji-picker-shortcode">:{suggestion.shortcode}:</span>
                </button>
              ))
            ) : (
              <p className="panel-state">No emoji matches for this query.</p>
            )}
          </div>
        </section>
      ) : null}

      {emojiAutocomplete ? (
        <section className="hyperdoc-emoji-autocomplete" role="listbox" aria-label="Emoji autocomplete suggestions">
          {emojiAutocomplete.suggestions.map((suggestion, index) => {
            const active = index === emojiAutocomplete.activeIndex;
            const className = active
              ? 'hyperdoc-emoji-autocomplete-item hyperdoc-emoji-autocomplete-item-active'
              : 'hyperdoc-emoji-autocomplete-item';

            return (
              <button
                key={suggestion.shortcode}
                type="button"
                role="option"
                aria-selected={active}
                className={className}
                onMouseDown={(event) => {
                  event.preventDefault();
                  insertEmojiFromAutocomplete(index);
                }}
              >
                <span className="hyperdoc-emoji-picker-glyph" aria-hidden="true">
                  {suggestion.emoji}
                </span>
                <span className="hyperdoc-emoji-picker-shortcode">:{suggestion.shortcode}:</span>
              </button>
            );
          })}
        </section>
      ) : null}

      {warningMessage ? (
        <p className="panel-state hyperdoc-editor-warning" role="status">
          {warningMessage}
        </p>
      ) : null}

      <div ref={scrollContainerRef} className="hyperdoc-editor-scroll-container">
        <EditorContent editor={editor} />
      </div>
    </section>
  );
}
