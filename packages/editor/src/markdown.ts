import type { AnyExtension, JSONContent } from '@tiptap/core';
import { generateHTML, generateJSON } from '@tiptap/html';
import MarkdownIt from 'markdown-it';
import TurndownService from 'turndown';
import type { RorschachPlugin } from '@rorschach/plugin-host';
import {
  createFrontMatterHtml,
  extractDocumentFrontMatter,
  installFrontMatterTurndownRules
} from '@rorschach/plugin-frontmatter';
import {
  collectInvalidMermaidSyntaxErrors,
  installMermaidMarkdownIt,
  installMermaidTurndownRules
} from '@rorschach/plugin-mermaid';
import { installMathMarkdownIt, installMathTurndownRules } from '@rorschach/plugin-math';
import { gfm } from 'turndown-plugin-gfm';
import { coreMarkdownExtensions } from './extensions';

const SOURCE_FALLBACK_LANGUAGE = 'rorschach-source-fallback';

// Default singleton pipeline (all plugins, backward compat)
const markdownParser = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false
});
installMathMarkdownIt(markdownParser);
installMermaidMarkdownIt(markdownParser);

const markdownSerializer = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**'
});

installMathTurndownRules(markdownSerializer);
installMermaidTurndownRules(markdownSerializer);
installFrontMatterTurndownRules(markdownSerializer);
markdownSerializer.use(gfm);

/* ── Factory for dynamic plugin sets ── */

export interface MarkdownPipeline {
  parser: MarkdownIt;
  serializer: TurndownService;
  toEditorState(markdown: string, extensions: AnyExtension[]): MarkdownEditorState;
  toMarkdown(content: JSONContent, extensions: AnyExtension[]): string;
}

export function createMarkdownPipeline(plugins: RorschachPlugin[]): MarkdownPipeline {
  const parser = new MarkdownIt({ html: false, linkify: true, breaks: false });
  const serializer = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  for (const plugin of plugins) {
    plugin.installMarkdownParser?.(parser);
    plugin.installMarkdownSerializer?.(serializer);
  }
  serializer.use(gfm);

  return {
    parser,
    serializer,
    toEditorState(markdown: string, extensions: AnyExtension[]): MarkdownEditorState {
      if (hasUnsupportedMarkdownSyntax(markdown)) {
        return createSourceFallbackState(markdown);
      }

      const frontMatterExtraction = extractDocumentFrontMatter(markdown);
      if (frontMatterExtraction.kind === 'invalid') {
        return createSourceFallbackState(markdown, [frontMatterExtraction.errorMessage]);
      }

      const mermaidSyntaxErrors = collectInvalidMermaidSyntaxErrors(markdown);
      if (mermaidSyntaxErrors.length > 0) {
        return createSourceFallbackState(markdown, mermaidSyntaxErrors);
      }

      const bodyMarkdown = frontMatterExtraction.body;
      const frontMatterHtml =
        frontMatterExtraction.kind === 'valid' ? `${createFrontMatterHtml(frontMatterExtraction.raw)}\n` : '';

      return {
        isSourceFallback: false,
        parseErrors: [],
        content: generateJSON(`${frontMatterHtml}${parser.render(bodyMarkdown)}`, extensions),
      };
    },
    toMarkdown(content: JSONContent, extensions: AnyExtension[]): string {
      const sourceFallback = getSourceFallbackText(content);
      if (sourceFallback !== null) return sourceFallback;

      const html = sanitizeHtmlForMarkdownSerializer(generateHTML(content, extensions));
      return serializer.turndown(html).trimEnd();
    },
  };
}

const unsupportedSyntaxPatterns: RegExp[] = [
  /\[\^[^\]]+\]/,
  /^\[\^[^\]]+\]:/m
];

export interface MarkdownEditorState {
  content: JSONContent;
  isSourceFallback: boolean;
  parseErrors: string[];
}

export function hasUnsupportedMarkdownSyntax(markdown: string): boolean {
  return unsupportedSyntaxPatterns.some((pattern) => pattern.test(markdown));
}

function createSourceFallbackState(markdown: string, parseErrors: string[] = []): MarkdownEditorState {
  return {
    isSourceFallback: true,
    parseErrors,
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

  const frontMatterExtraction = extractDocumentFrontMatter(markdown);
  if (frontMatterExtraction.kind === 'invalid') {
    return createSourceFallbackState(markdown, [frontMatterExtraction.errorMessage]);
  }

  const mermaidSyntaxErrors = collectInvalidMermaidSyntaxErrors(markdown);
  if (mermaidSyntaxErrors.length > 0) {
    return createSourceFallbackState(markdown, mermaidSyntaxErrors);
  }

  const bodyMarkdown = frontMatterExtraction.body;
  const frontMatterHtml =
    frontMatterExtraction.kind === 'valid' ? `${createFrontMatterHtml(frontMatterExtraction.raw)}\n` : '';

  return {
    isSourceFallback: false,
    parseErrors: [],
    content: generateJSON(`${frontMatterHtml}${markdownParser.render(bodyMarkdown)}`, coreMarkdownExtensions)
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
