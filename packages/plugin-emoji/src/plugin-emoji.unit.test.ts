// @vitest-environment jsdom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import {
  EmojiShortcode,
  createEmojiPlugin,
  findEmojiAutocompleteMatch,
  resolveEmojiShortcode,
  searchEmojiShortcodes
} from './index';

describe('plugin-emoji', () => {
  it('resolves and searches emoji shortcodes', () => {
    expect(resolveEmojiShortcode(':rocket:')).toBe('🚀');
    expect(resolveEmojiShortcode('unknown')).toBeNull();

    const matches = searchEmojiShortcodes('sm');
    expect(matches[0]?.shortcode).toBe('smile');
    expect(matches.some((entry) => entry.shortcode === 'grinning')).toBe(true);
  });

  it('detects shortcode autocomplete context from text before cursor', () => {
    expect(findEmojiAutocompleteMatch('Ship :roc')).toEqual({
      query: 'roc',
      startOffset: 5
    });

    expect(findEmojiAutocompleteMatch('Ship :rocket:')).toBeNull();
    expect(findEmojiAutocompleteMatch('No marker')).toBeNull();
  });

  it('registers an emoji extension through the plugin factory', () => {
    const plugin = createEmojiPlugin();

    expect(plugin.name).toBe('plugin-emoji');
    expect(plugin.extensions?.map((extension) => extension.name)).toContain('emojiShortcode');
  });

  it('exposes an input-rule powered shortcode extension', () => {
    const editor = new Editor({
      extensions: [StarterKit, EmojiShortcode],
      content: '<p></p>'
    });

    expect(editor.extensionManager.extensions.map((extension) => extension.name)).toContain('emojiShortcode');

    editor.destroy();
  });
});
