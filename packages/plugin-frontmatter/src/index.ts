import { Node as TiptapNode, mergeAttributes } from '@tiptap/core';
import type { RorschachPlugin } from '@rorschach/plugin-host';
import { load as loadYaml } from 'js-yaml';
import type TurndownService from 'turndown';

const FRONTMATTER_TAG = 'div';
const FRONTMATTER_ATTRIBUTE = 'data-rorschach-frontmatter';
const FRONTMATTER_RAW_ATTRIBUTE = 'data-frontmatter-raw';

const FRONTMATTER_OPENING_DELIMITER = '---';
const FRONTMATTER_CLOSING_DELIMITERS = new Set(['---', '...']);

export type FrontMatterExtractionResult =
  | {
      kind: 'none';
      body: string;
    }
  | {
      kind: 'valid';
      raw: string;
      body: string;
    }
  | {
      kind: 'invalid';
      body: string;
      errorMessage: string;
    };

function normalizeMarkdown(value: string): string {
  return value.replace(/\r\n/g, '\n');
}

function encodeFrontMatterRaw(value: string): string {
  return encodeURIComponent(normalizeMarkdown(value));
}

function decodeFrontMatterRaw(value: string | null): string {
  if (!value) {
    return '';
  }

  try {
    return normalizeMarkdown(decodeURIComponent(value));
  } catch {
    return normalizeMarkdown(value);
  }
}

function readFrontMatterRaw(node: globalThis.Node): string {
  const attributeReader = node as globalThis.Node & {
    getAttribute?: (name: string) => string | null;
  };

  if (typeof attributeReader.getAttribute !== 'function') {
    return '';
  }

  return decodeFrontMatterRaw(attributeReader.getAttribute(FRONTMATTER_RAW_ATTRIBUTE));
}

function readYamlErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'Unable to parse YAML front matter.';
}

function formatFrontMatterBlock(raw: string): string {
  if (!raw.length) {
    return `${FRONTMATTER_OPENING_DELIMITER}\n${FRONTMATTER_OPENING_DELIMITER}`;
  }

  return `${FRONTMATTER_OPENING_DELIMITER}\n${raw}\n${FRONTMATTER_OPENING_DELIMITER}`;
}

export function extractDocumentFrontMatter(markdown: string): FrontMatterExtractionResult {
  const normalizedMarkdown = normalizeMarkdown(markdown);

  if (!normalizedMarkdown.startsWith(`${FRONTMATTER_OPENING_DELIMITER}\n`)) {
    return {
      kind: 'none',
      body: normalizedMarkdown
    };
  }

  const lines = normalizedMarkdown.split('\n');
  let closingDelimiterIndex = -1;

  for (let index = 1; index < lines.length; index += 1) {
    if (FRONTMATTER_CLOSING_DELIMITERS.has(lines[index] ?? '')) {
      closingDelimiterIndex = index;
      break;
    }
  }

  if (closingDelimiterIndex === -1) {
    return {
      kind: 'invalid',
      body: normalizedMarkdown,
      errorMessage: 'Front matter is missing a closing delimiter (`---`).'
    };
  }

  const raw = lines.slice(1, closingDelimiterIndex).join('\n');

  try {
    loadYaml(raw.length > 0 ? raw : '{}');
  } catch (error: unknown) {
    return {
      kind: 'invalid',
      body: normalizedMarkdown,
      errorMessage: `Malformed YAML front matter: ${readYamlErrorMessage(error)}`
    };
  }

  return {
    kind: 'valid',
    raw,
    body: lines.slice(closingDelimiterIndex + 1).join('\n')
  };
}

export function createFrontMatterHtml(raw: string): string {
  const encodedRaw = encodeFrontMatterRaw(raw);
  return `<${FRONTMATTER_TAG} ${FRONTMATTER_ATTRIBUTE}="true" ${FRONTMATTER_RAW_ATTRIBUTE}="${encodedRaw}"></${FRONTMATTER_TAG}>`;
}

function createFrontMatterNodeView(raw: string): { dom: HTMLElement } {
  const dom = document.createElement('section');
  dom.className = 'rorschach-frontmatter-node';
  dom.setAttribute('contenteditable', 'false');

  const heading = document.createElement('p');
  heading.className = 'rorschach-frontmatter-title';
  heading.textContent = 'YAML front matter';

  const content = document.createElement('pre');
  content.className = 'rorschach-frontmatter-content';
  content.textContent = raw;

  dom.append(heading, content);
  return { dom };
}

export const FrontMatterBlock = TiptapNode.create({
  name: 'frontMatterBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      raw: {
        default: '',
        parseHTML: (element: Element) =>
          decodeFrontMatterRaw(element.getAttribute(FRONTMATTER_RAW_ATTRIBUTE)),
        renderHTML: (attributes: { raw?: string }) => ({
          [FRONTMATTER_RAW_ATTRIBUTE]: encodeFrontMatterRaw(String(attributes.raw ?? ''))
        })
      }
    };
  },

  parseHTML() {
    return [{ tag: `${FRONTMATTER_TAG}[${FRONTMATTER_ATTRIBUTE}]` }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const raw = String(node.attrs.raw ?? '');

    return [
      FRONTMATTER_TAG,
      mergeAttributes(HTMLAttributes, {
        [FRONTMATTER_ATTRIBUTE]: 'true'
      }),
      formatFrontMatterBlock(raw)
    ];
  },

  renderText({ node }) {
    return formatFrontMatterBlock(String(node.attrs.raw ?? ''));
  },

  addNodeView() {
    return ({ node }) => createFrontMatterNodeView(String(node.attrs.raw ?? ''));
  }
});

export function installFrontMatterTurndownRules(markdownSerializer: TurndownService): void {
  markdownSerializer.addRule('rorschachFrontMatter', {
    filter: (node) => {
      const element = node as globalThis.Node & {
        getAttribute?: (name: string) => string | null;
      };

      return (
        typeof element.getAttribute === 'function' && element.getAttribute(FRONTMATTER_ATTRIBUTE) !== null
      );
    },
    replacement: (_content, node) => {
      const raw = readFrontMatterRaw(node);
      return `${formatFrontMatterBlock(raw)}\n\n`;
    }
  });
}

export function createFrontMatterPlugin(): RorschachPlugin {
  return {
    name: 'plugin-frontmatter',
    version: '0.1.0',
    description: 'YAML front matter parsing and display',
    extensions: [FrontMatterBlock],
    installMarkdownSerializer: (serializer) => installFrontMatterTurndownRules(serializer as TurndownService),
  };
}
