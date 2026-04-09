// @vitest-environment jsdom

import { Editor } from '@tiptap/core';
import { describe, expect, it, vi } from 'vitest';
import {
  dispatchEditorShortcut,
  executeEditorCommand,
  getShortcutMapForPlatform,
  isCommandActive,
  type EditorCommandId,
  type ShortcutLikeEvent
} from './commands';
import { createCoreMarkdownExtensions } from './extensions';
import { editorStateToMarkdown } from './markdown';

function createShortcutEvent(
  overrides: Partial<ShortcutLikeEvent>
): ShortcutLikeEvent & { defaultPrevented: boolean } {
  const event = {
    key: 'x',
    code: 'KeyX',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    ...overrides
  };

  return event;
}

function createTestEditor(content = '<p>hello world</p>'): Editor {
  return new Editor({
    extensions: createCoreMarkdownExtensions(),
    content
  });
}

describe('editor command shortcuts', () => {
  it('covers the required shortcut commands for macOS and Windows conventions', () => {
    const macCommandIds = Array.from(getShortcutMapForPlatform('mac').values());
    const windowsCommandIds = Array.from(getShortcutMapForPlatform('windows').values());

    const requiredCommands: EditorCommandId[] = [
      'bold',
      'italic',
      'code',
      'heading1',
      'heading2',
      'link',
      'bulletList',
      'orderedList',
      'undo',
      'redo',
      'save'
    ];

    expect(macCommandIds).toEqual(expect.arrayContaining(requiredCommands));
    expect(windowsCommandIds).toEqual(expect.arrayContaining(requiredCommands));
  });

  it('applies the bold shortcut to selected text and updates markdown output', () => {
    const editor = createTestEditor();
    const onSave = vi.fn();

    editor.commands.selectAll();

    const executeCommand = (commandId: EditorCommandId) =>
      executeEditorCommand(commandId, {
        editor,
        onSave
      });

    const event = createShortcutEvent({
      key: 'b',
      code: 'KeyB',
      metaKey: true
    });

    const handled = dispatchEditorShortcut(event, {
      platform: 'mac',
      executeCommand
    });

    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(editorStateToMarkdown(editor.getJSON())).toBe('**hello world**');

    editor.destroy();
  });

  it('uses the same executor pathway for toolbar and shortcut-triggered commands', () => {
    const editor = createTestEditor();
    const onSave = vi.fn();
    const commandCalls: EditorCommandId[] = [];

    const executeCommand = (commandId: EditorCommandId) => {
      commandCalls.push(commandId);
      return executeEditorCommand(commandId, {
        editor,
        onSave
      });
    };

    executeCommand('italic');
    expect(isCommandActive(editor, 'italic')).toBe(true);

    const event = createShortcutEvent({
      key: 'i',
      code: 'KeyI',
      ctrlKey: true
    });

    const handled = dispatchEditorShortcut(event, {
      platform: 'windows',
      executeCommand
    });

    expect(handled).toBe(true);
    expect(commandCalls).toEqual(['italic', 'italic']);
    expect(isCommandActive(editor, 'italic')).toBe(false);

    editor.destroy();
  });

  it('dispatches save shortcut through command executor and returns markdown output', () => {
    const editor = createTestEditor('<p>save me</p>');
    const onSave = vi.fn();

    const executeCommand = (commandId: EditorCommandId) =>
      executeEditorCommand(commandId, {
        editor,
        onSave
      });

    const event = createShortcutEvent({
      key: 's',
      code: 'KeyS',
      metaKey: true
    });

    const handled = dispatchEditorShortcut(event, {
      platform: 'mac',
      executeCommand
    });

    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('save me');

    editor.destroy();
  });

  it('ignores restricted OS-level shortcut conflicts with a warning', () => {
    const executeCommand = vi.fn((commandId: EditorCommandId) => Boolean(commandId));
    const onWarning = vi.fn();
    const event = createShortcutEvent({
      key: 'F4',
      code: 'F4',
      altKey: true
    });

    const handled = dispatchEditorShortcut(event, {
      platform: 'windows',
      executeCommand,
      onWarning
    });

    expect(handled).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(executeCommand).not.toHaveBeenCalled();
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(onWarning.mock.calls[0][0]).toContain('reserved by the operating system');
  });
});
