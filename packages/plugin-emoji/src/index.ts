import { Extension, InputRule } from '@tiptap/core';
import type { RorschachPlugin } from '@rorschach/plugin-host';

export interface EmojiDefinition {
  shortcode: string;
  emoji: string;
  keywords: readonly string[];
}

const EMOJI_CATALOG: readonly EmojiDefinition[] = [
  { shortcode: 'grinning', emoji: '😀', keywords: ['smile', 'happy', 'joy'] },
  { shortcode: 'smile', emoji: '😄', keywords: ['happy', 'joy'] },
  { shortcode: 'laughing', emoji: '😆', keywords: ['happy', 'haha'] },
  { shortcode: 'wink', emoji: '😉', keywords: ['playful'] },
  { shortcode: 'blush', emoji: '😊', keywords: ['happy', 'warm'] },
  { shortcode: 'sunglasses', emoji: '😎', keywords: ['cool'] },
  { shortcode: 'thinking', emoji: '🤔', keywords: ['question', 'hmm'] },
  { shortcode: 'rocket', emoji: '🚀', keywords: ['ship', 'launch'] },
  { shortcode: 'sparkles', emoji: '✨', keywords: ['shine'] },
  { shortcode: 'fire', emoji: '🔥', keywords: ['hot'] },
  { shortcode: 'white_check_mark', emoji: '✅', keywords: ['done', 'check'] },
  { shortcode: 'x', emoji: '❌', keywords: ['close', 'cancel'] },
  { shortcode: 'warning', emoji: '⚠️', keywords: ['alert', 'attention'] },
  { shortcode: 'memo', emoji: '📝', keywords: ['note', 'write'] },
  { shortcode: 'book', emoji: '📚', keywords: ['docs', 'read'] },
  { shortcode: 'bulb', emoji: '💡', keywords: ['idea', 'tip'] },
  { shortcode: 'mag', emoji: '🔍', keywords: ['search', 'inspect'] },
  { shortcode: 'hammer_and_wrench', emoji: '🛠️', keywords: ['build', 'fix'] },
  { shortcode: 'bug', emoji: '🐛', keywords: ['issue', 'defect'] },
  { shortcode: 'package', emoji: '📦', keywords: ['release', 'artifact'] },
  { shortcode: 'chart_with_upwards_trend', emoji: '📈', keywords: ['growth', 'metrics'] },
  { shortcode: 'dart', emoji: '🎯', keywords: ['goal', 'target'] },
  { shortcode: 'hourglass_flowing_sand', emoji: '⏳', keywords: ['time', 'wait'] },
  { shortcode: 'calendar', emoji: '📅', keywords: ['date', 'schedule'] },
  { shortcode: 'camera', emoji: '📷', keywords: ['image', 'photo'] },
  { shortcode: 'framed_picture', emoji: '🖼️', keywords: ['image', 'art'] },
  { shortcode: 'paperclip', emoji: '📎', keywords: ['attach'] },
  { shortcode: 'link', emoji: '🔗', keywords: ['url', 'chain'] },
  { shortcode: 'lock', emoji: '🔒', keywords: ['secure', 'private'] },
  { shortcode: 'unlock', emoji: '🔓', keywords: ['open'] },
  { shortcode: 'wave', emoji: '👋', keywords: ['hello', 'hi'] },
  { shortcode: 'thumbsup', emoji: '👍', keywords: ['approve', 'yes'] },
  { shortcode: 'thumbsdown', emoji: '👎', keywords: ['reject', 'no'] },
  { shortcode: 'clap', emoji: '👏', keywords: ['celebrate'] },
  { shortcode: 'eyes', emoji: '👀', keywords: ['review', 'watch'] },
  { shortcode: 'tada', emoji: '🎉', keywords: ['celebrate', 'party'] },
  { shortcode: 'heavy_plus_sign', emoji: '➕', keywords: ['add'] },
  { shortcode: 'heavy_minus_sign', emoji: '➖', keywords: ['remove'] },
  { shortcode: 'question', emoji: '❓', keywords: ['help'] },
  { shortcode: 'information_source', emoji: 'ℹ️', keywords: ['info'] }
];

const emojiByShortcode = new Map(EMOJI_CATALOG.map((entry) => [entry.shortcode, entry]));
const COMPLETE_SHORTCODE_PATTERN = /:([a-z0-9_+-]{2,32}):$/;
const AUTOCOMPLETE_SHORTCODE_PATTERN = /(^|[\s([{>]):([a-z0-9_+-]{1,32})$/;
const DEFAULT_AUTOCOMPLETE_LIMIT = 8;

export interface EmojiAutocompleteMatch {
  query: string;
  startOffset: number;
}

function normalizeShortcode(value: string): string {
  return value.trim().toLowerCase().replace(/^:+/, '').replace(/:+$/, '');
}

export function getEmojiCatalog(): readonly EmojiDefinition[] {
  return EMOJI_CATALOG;
}

export function resolveEmojiShortcode(shortcode: string): string | null {
  const normalizedShortcode = normalizeShortcode(shortcode);
  if (!normalizedShortcode) {
    return null;
  }

  return emojiByShortcode.get(normalizedShortcode)?.emoji ?? null;
}

function matchesEmojiQuery(entry: EmojiDefinition, normalizedQuery: string): boolean {
  if (entry.shortcode.includes(normalizedQuery)) {
    return true;
  }

  return entry.keywords.some((keyword) => keyword.includes(normalizedQuery));
}

export function searchEmojiShortcodes(query: string, limit = DEFAULT_AUTOCOMPLETE_LIMIT): EmojiDefinition[] {
  const normalizedLimit = Math.max(0, limit);
  if (normalizedLimit === 0) {
    return [];
  }

  const normalizedQuery = normalizeShortcode(query);
  if (!normalizedQuery) {
    return [...EMOJI_CATALOG].slice(0, normalizedLimit);
  }

  const exactPrefixMatches = EMOJI_CATALOG.filter((entry) =>
    entry.shortcode.startsWith(normalizedQuery)
  );
  const broadMatches = EMOJI_CATALOG.filter(
    (entry) => !exactPrefixMatches.includes(entry) && matchesEmojiQuery(entry, normalizedQuery)
  );

  return [...exactPrefixMatches, ...broadMatches].slice(0, normalizedLimit);
}

export function findEmojiAutocompleteMatch(textBeforeCursor: string): EmojiAutocompleteMatch | null {
  const match = AUTOCOMPLETE_SHORTCODE_PATTERN.exec(textBeforeCursor);
  if (!match) {
    return null;
  }

  const query = normalizeShortcode(match[2] ?? '');
  if (!query) {
    return null;
  }

  const prefix = match[1] ?? '';
  const startOffset = (match.index ?? 0) + prefix.length;

  return {
    query,
    startOffset
  };
}

function createEmojiShortcodeInputRule(): InputRule {
  return new InputRule({
    find: COMPLETE_SHORTCODE_PATTERN,
    handler: ({ match, range, commands }) => {
      const shortcode = match[1] ?? '';
      const emoji = resolveEmojiShortcode(shortcode);

      if (!emoji) {
        return null;
      }

      commands.insertContentAt(range, emoji);
      return null;
    }
  });
}

export const EmojiShortcode = Extension.create({
  name: 'emojiShortcode',

  addInputRules() {
    return [createEmojiShortcodeInputRule()];
  }
});

export function createEmojiPlugin(): RorschachPlugin {
  return {
    name: 'plugin-emoji',
    version: '0.1.0',
    description: 'Emoji autocomplete and :shortcode: syntax',
    extensions: [EmojiShortcode],
  };
}
