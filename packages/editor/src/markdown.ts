import type { JSONContent } from '@tiptap/core';
import { generateHTML, generateJSON } from '@tiptap/html';
import MarkdownIt from 'markdown-it';
import TurndownService from 'turndown';
import { installMathMarkdownIt, installMathTurndownRules } from '@hyperdoc/plugin-math';
import { gfm } from 'turndown-plugin-gfm';
import { coreMarkdownExtensions } from './extensions';

const SOURCE_FALLBACK_LANGUAGE = 'hyperdoc-source-fallback';

const markdownParser = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false
});
installMathMarkdownIt(markdownParser);

const markdownSerializer = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**'
});

installMathTurndownRules(markdownSerializer);
markdownSerializer.use(gfm);

const unsupportedSyntaxPatterns: RegExp[] = [
  /\[\^[^\]]+\]/,
  /^\[\^[^\]]+\]:/m
];

export interface MarkdownEditorState {
  content: JSONContent;
  isSourceFallback: boolean;
}

export function hasUnsupportedMarkdownSyntax(markdown: string): boolean {
  return unsupportedSyntaxPatterns.some((pattern) => pattern.test(markdown));
}

function createSourceFallbackState(markdown: string): MarkdownEditorState {
  return {
    isSourceFallback: true,
    content: {
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: {
            language: SOURCE_FALLBACK_LANGUAGE
          },
          content: markdown
            ? [
                {
                  type: 'text',
                  text: markdown
                }
              ]
            : []
        }
      ]
    }
  };
}

export function markdownToEditorState(markdown: string): MarkdownEditorState {
  if (hasUnsupportedMarkdownSyntax(markdown)) {
    return createSourceFallbackState(markdown);
  }

  return {
    isSourceFallback: false,
    content: generateJSON(markdownParser.render(markdown), coreMarkdownExtensions)
  };
}

function getSourceFallbackText(content: JSONContent): string | null {
  const root = content.type === 'doc' && Array.isArray(content.content) ? content.content : [];
  if (root.length !== 1) {
    return null;
  }

  const firstNode = root[0];
  if (firstNode?.type !== 'codeBlock') {
    return null;
  }

  if (firstNode.attrs?.language !== SOURCE_FALLBACK_LANGUAGE) {
    return null;
  }

  if (!Array.isArray(firstNode.content)) {
    return '';
  }

  return firstNode.content
    .filter((node): node is JSONContent => node.type === 'text' && typeof node.text === 'string')
    .map((node) => node.text ?? '')
    .join('');
}

function sanitizeHtmlForMarkdownSerializer(html: string): string {
  return html
    .replace(/<colgroup>[\s\S]*?<\/colgroup>/g, '')
    .replace(/<(td|th)([^>]*)>\s*<p>([\s\S]*?)<\/p>\s*<\/\1>/g, '<$1$2>$3</$1>');
}

export function editorStateToMarkdown(content: JSONContent): string {
  const sourceFallback = getSourceFallbackText(content);
  if (sourceFallback !== null) {
    return sourceFallback;
  }

  const html = sanitizeHtmlForMarkdownSerializer(generateHTML(content, coreMarkdownExtensions));
  return markdownSerializer.turndown(html).trimEnd();
}

export function roundtripMarkdown(markdown: string): string {
  return editorStateToMarkdown(markdownToEditorState(markdown).content);
}
