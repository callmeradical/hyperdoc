import type { Editor } from '@tiptap/core';
import { editorStateToMarkdown } from './markdown';

export type EditorPlatform = 'mac' | 'windows';

export type EditorCommandId =
  | 'bold'
  | 'italic'
  | 'code'
  | 'heading1'
  | 'heading2'
  | 'link'
  | 'bulletList'
  | 'orderedList'
  | 'undo'
  | 'redo'
  | 'save';

export interface ShortcutBinding {
  mac: string[];
  windows: string[];
}

export interface EditorToolbarCommand {
  id: EditorCommandId;
  label: string;
  shortcutHint: string;
  toggles: boolean;
}

export interface ExecuteEditorCommandOptions {
  editor: Editor;
  onSave(markdown: string): void;
}

export interface ShortcutLikeEvent {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  preventDefault(): void;
}

export interface ShortcutDispatchOptions {
  platform: EditorPlatform;
  executeCommand(commandId: EditorCommandId): boolean;
  onWarning?(message: string): void;
}

const RESERVED_SHORTCUT_WARNING =
  'That shortcut is reserved by the operating system and was ignored.';

const restrictedShortcuts = new Set<string>(['meta+q', 'meta+w', 'alt+f4']);

const commandShortcuts: Record<EditorCommandId, ShortcutBinding> = {
  bold: {
    mac: ['meta+b'],
    windows: ['ctrl+b']
  },
  italic: {
    mac: ['meta+i'],
    windows: ['ctrl+i']
  },
  code: {
    mac: ['meta+e'],
    windows: ['ctrl+e']
  },
  heading1: {
    mac: ['meta+alt+1'],
    windows: ['ctrl+alt+1']
  },
  heading2: {
    mac: ['meta+alt+2'],
    windows: ['ctrl+alt+2']
  },
  link: {
    mac: ['meta+k'],
    windows: ['ctrl+k']
  },
  bulletList: {
    mac: ['meta+shift+8'],
    windows: ['ctrl+shift+8']
  },
  orderedList: {
    mac: ['meta+shift+7'],
    windows: ['ctrl+shift+7']
  },
  undo: {
    mac: ['meta+z'],
    windows: ['ctrl+z']
  },
  redo: {
    mac: ['meta+shift+z'],
    windows: ['ctrl+y', 'ctrl+shift+z']
  },
  save: {
    mac: ['meta+s'],
    windows: ['ctrl+s']
  }
};

const toolbarCommands: EditorToolbarCommand[] = [
  { id: 'bold', label: 'Bold', shortcutHint: 'Cmd/Ctrl+B', toggles: true },
  { id: 'italic', label: 'Italic', shortcutHint: 'Cmd/Ctrl+I', toggles: true },
  { id: 'code', label: 'Code', shortcutHint: 'Cmd/Ctrl+E', toggles: true },
  { id: 'heading1', label: 'H1', shortcutHint: 'Cmd/Ctrl+Alt+1', toggles: true },
  { id: 'heading2', label: 'H2', shortcutHint: 'Cmd/Ctrl+Alt+2', toggles: true },
  { id: 'link', label: 'Link', shortcutHint: 'Cmd/Ctrl+K', toggles: true },
  { id: 'bulletList', label: 'Bullets', shortcutHint: 'Cmd/Ctrl+Shift+8', toggles: true },
  { id: 'orderedList', label: 'Numbered', shortcutHint: 'Cmd/Ctrl+Shift+7', toggles: true },
  { id: 'undo', label: 'Undo', shortcutHint: 'Cmd/Ctrl+Z', toggles: false },
  { id: 'redo', label: 'Redo', shortcutHint: 'Cmd/Ctrl+Shift+Z', toggles: false },
  { id: 'save', label: 'Save', shortcutHint: 'Cmd/Ctrl+S', toggles: false }
];

const shortcutMapsByPlatform: Partial<Record<EditorPlatform, Map<string, EditorCommandId>>> = {};

function normalizeKey(key: string, code?: string): string {
  if (code && code.startsWith('Digit')) {
    return code.slice(5).toLowerCase();
  }

  if (code && code.startsWith('Key')) {
    return code.slice(3).toLowerCase();
  }

  if (key.length === 1) {
    return key.toLowerCase();
  }

  return key.toLowerCase();
}

function normalizeShortcutFromEvent(event: ShortcutLikeEvent): string {
  const parts: string[] = [];

  if (event.metaKey) {
    parts.push('meta');
  }

  if (event.ctrlKey) {
    parts.push('ctrl');
  }

  if (event.altKey) {
    parts.push('alt');
  }

  if (event.shiftKey) {
    parts.push('shift');
  }

  parts.push(normalizeKey(event.key, event.code));

  return parts.join('+');
}

export function detectEditorPlatform(): EditorPlatform {
  if (typeof navigator === 'undefined') {
    return 'windows';
  }

  return /mac/i.test(navigator.platform) ? 'mac' : 'windows';
}

export function getToolbarCommands(): EditorToolbarCommand[] {
  return toolbarCommands;
}

export function getShortcutMapForPlatform(platform: EditorPlatform): Map<string, EditorCommandId> {
  const cachedShortcuts = shortcutMapsByPlatform[platform];
  if (cachedShortcuts) {
    return cachedShortcuts;
  }

  const shortcuts = new Map<string, EditorCommandId>();

  (Object.entries(commandShortcuts) as Array<[EditorCommandId, ShortcutBinding]>).forEach(
    ([commandId, binding]) => {
      const platformShortcuts = platform === 'mac' ? binding.mac : binding.windows;
      platformShortcuts.forEach((shortcut) => {
        shortcuts.set(shortcut, commandId);
      });
    }
  );

  shortcutMapsByPlatform[platform] = shortcuts;
  return shortcuts;
}

export function isCommandActive(editor: Editor, commandId: EditorCommandId): boolean {
  switch (commandId) {
    case 'bold':
      return editor.isActive('bold');
    case 'italic':
      return editor.isActive('italic');
    case 'code':
      return editor.isActive('code');
    case 'heading1':
      return editor.isActive('heading', { level: 1 });
    case 'heading2':
      return editor.isActive('heading', { level: 2 });
    case 'link':
      return editor.isActive('link');
    case 'bulletList':
      return editor.isActive('bulletList');
    case 'orderedList':
      return editor.isActive('orderedList');
    default:
      return false;
  }
}

export function isCommandEnabled(editor: Editor, commandId: EditorCommandId): boolean {
  switch (commandId) {
    case 'undo':
      return editor.can().chain().focus().undo().run();
    case 'redo':
      return editor.can().chain().focus().redo().run();
    default:
      return true;
  }
}

export function executeEditorCommand(
  commandId: EditorCommandId,
  options: ExecuteEditorCommandOptions
): boolean {
  const { editor, onSave } = options;

  if (editor.isDestroyed) {
    return false;
  }

  switch (commandId) {
    case 'bold':
      return editor.chain().focus().toggleBold().run();
    case 'italic':
      return editor.chain().focus().toggleItalic().run();
    case 'code':
      return editor.chain().focus().toggleCode().run();
    case 'heading1':
      return editor.chain().focus().toggleHeading({ level: 1 }).run();
    case 'heading2':
      return editor.chain().focus().toggleHeading({ level: 2 }).run();
    case 'link': {
      if (editor.isActive('link')) {
        return editor.chain().focus().extendMarkRange('link').unsetLink().run();
      }

      return editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href: 'https://example.com' })
        .run();
    }
    case 'bulletList':
      return editor.chain().focus().toggleBulletList().run();
    case 'orderedList':
      return editor.chain().focus().toggleOrderedList().run();
    case 'undo':
      return editor.chain().focus().undo().run();
    case 'redo':
      return editor.chain().focus().redo().run();
    case 'save':
      onSave(editorStateToMarkdown(editor.getJSON()));
      return true;
    default:
      return false;
  }
}

export function dispatchEditorShortcut(
  event: ShortcutLikeEvent,
  options: ShortcutDispatchOptions
): boolean {
  const normalizedShortcut = normalizeShortcutFromEvent(event);

  if (restrictedShortcuts.has(normalizedShortcut)) {
    options.onWarning?.(RESERVED_SHORTCUT_WARNING);
    return false;
  }

  const shortcutMap = getShortcutMapForPlatform(options.platform);
  const commandId = shortcutMap.get(normalizedShortcut);

  if (!commandId) {
    return false;
  }

  event.preventDefault();
  return options.executeCommand(commandId);
}
