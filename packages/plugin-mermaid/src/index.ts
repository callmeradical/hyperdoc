import { Node as TiptapNode, mergeAttributes } from '@tiptap/core';
import type { RorschachPlugin } from '@rorschach/plugin-host';
import type MarkdownIt from 'markdown-it';
import type TurndownService from 'turndown';

const MERMAID_TAG = 'div';
const MERMAID_ATTRIBUTE = 'data-rorschach-mermaid';
const MERMAID_SOURCE_ATTRIBUTE = 'data-mermaid-source';

const MERMAID_DIAGRAM_PREFIX = /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|gitGraph|quadrantChart|sankey-beta|xychart-beta|block-beta|packet-beta|kanban|architecture)\b/i;

let mermaidInitialized = false;
let mermaidRenderCount = 0;
let mermaidApiPromise: Promise<typeof import('mermaid')['default']> | null = null;

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n/g, '\n');
}

function normalizeMermaidSource(source: string): string {
  return normalizeNewlines(source).replace(/\n$/, '');
}

function encodeMermaidSource(source: string): string {
  return encodeURIComponent(normalizeMermaidSource(source));
}

function decodeMermaidSource(source: string | null): string {
  if (!source) {
    return '';
  }

  try {
    return normalizeMermaidSource(decodeURIComponent(source));
  } catch {
    return normalizeMermaidSource(source);
  }
}

function readMermaidSource(node: globalThis.Node): string {
  const attributeReader = node as globalThis.Node & {
    getAttribute?: (name: string) => string | null;
  };

  if (typeof attributeReader.getAttribute !== 'function') {
    return '';
  }

  return decodeMermaidSource(attributeReader.getAttribute(MERMAID_SOURCE_ATTRIBUTE));
}

function readMermaidErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'Unable to render Mermaid diagram.';
}

async function getMermaidApi(): Promise<typeof import('mermaid')['default']> {
  if (!mermaidApiPromise) {
    mermaidApiPromise = import('mermaid').then((module) => module.default);
  }

  const mermaidApi = await mermaidApiPromise;
  if (!mermaidInitialized) {
    mermaidApi.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true
    });
    mermaidInitialized = true;
  }

  return mermaidApi;
}

function getMermaidStartLine(source: string): string {
  const lines = normalizeMermaidSource(source).split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.length || line.startsWith('%%')) {
      continue;
    }

    return line;
  }

  return '';
}

function validateMermaidSource(source: string): string | null {
  const startLine = getMermaidStartLine(source);

  if (!startLine.length) {
    return 'Mermaid diagram block is empty.';
  }

  if (!MERMAID_DIAGRAM_PREFIX.test(startLine)) {
    return `Mermaid diagram must start with a valid declaration (found: ${startLine}).`;
  }

  return null;
}

function formatMermaidFence(source: string): string {
  const normalizedSource = normalizeMermaidSource(source);
  return `\`\`\`mermaid\n${normalizedSource}\n\`\`\``;
}

function createMermaidNodeView(source: string): { dom: HTMLElement; destroy: () => void } {
  const dom = document.createElement('figure');
  dom.className = 'rorschach-mermaid-node';
  dom.setAttribute('contenteditable', 'false');

  const title = document.createElement('figcaption');
  title.className = 'rorschach-mermaid-title';
  title.textContent = 'Mermaid diagram';

  const preview = document.createElement('div');
  preview.className = 'rorschach-mermaid-preview';

  const sourceFallback = document.createElement('pre');
  sourceFallback.className = 'rorschach-mermaid-source';
  sourceFallback.textContent = source;
  sourceFallback.hidden = true;

  const errorMessage = document.createElement('p');
  errorMessage.className = 'rorschach-mermaid-error';
  errorMessage.hidden = true;

  const showError = (message: string) => {
    preview.innerHTML = '';
    sourceFallback.hidden = false;
    errorMessage.hidden = false;
    errorMessage.textContent = `Invalid Mermaid syntax: ${message}`;
  };

  const validationError = validateMermaidSource(source);

  if (validationError) {
    showError(validationError);
    dom.append(title, preview, sourceFallback, errorMessage);
    return {
      dom,
      destroy() {
        // no-op
      }
    };
  }

  sourceFallback.hidden = true;

  let destroyed = false;
  const renderId = `rorschach-mermaid-${mermaidRenderCount++}`;

  void getMermaidApi()
    .then((mermaidApi) => mermaidApi.render(renderId, source))
    .then((result: { svg: string }) => {
      if (destroyed) {
        return;
      }

      preview.innerHTML = result.svg;
    })
    .catch((error: unknown) => {
      if (destroyed) {
        return;
      }

      showError(readMermaidErrorMessage(error));
    });

  dom.append(title, preview, sourceFallback, errorMessage);

  return {
    dom,
    destroy() {
      destroyed = true;
    }
  };
}

export function collectInvalidMermaidSyntaxErrors(markdown: string): string[] {
  const normalizedMarkdown = normalizeNewlines(markdown);
  const errors: string[] = [];
  const mermaidFencePattern = /```mermaid[^\n]*\n([\s\S]*?)```/gi;

  let blockIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mermaidFencePattern.exec(normalizedMarkdown)) !== null) {
    blockIndex += 1;
    const source = normalizeMermaidSource(match[1] ?? '');
    const validationError = validateMermaidSource(source);

    if (!validationError) {
      continue;
    }

    errors.push(`Mermaid block ${blockIndex}: ${validationError}`);
  }

  return errors;
}

export const MermaidDiagram = TiptapNode.create({
  name: 'mermaidDiagram',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      source: {
        default: '',
        parseHTML: (element: Element) => decodeMermaidSource(element.getAttribute(MERMAID_SOURCE_ATTRIBUTE)),
        renderHTML: (attributes: { source?: string }) => ({
          [MERMAID_SOURCE_ATTRIBUTE]: encodeMermaidSource(String(attributes.source ?? ''))
        })
      }
    };
  },

  parseHTML() {
    return [{ tag: `${MERMAID_TAG}[${MERMAID_ATTRIBUTE}]` }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const source = String(node.attrs.source ?? '');

    return [
      MERMAID_TAG,
      mergeAttributes(HTMLAttributes, {
        [MERMAID_ATTRIBUTE]: 'true'
      }),
      formatMermaidFence(source)
    ];
  },

  renderText({ node }) {
    return formatMermaidFence(String(node.attrs.source ?? ''));
  },

  addNodeView() {
    return ({ node }) => createMermaidNodeView(String(node.attrs.source ?? ''));
  }
});

export function installMermaidMarkdownIt(markdownParser: MarkdownIt): void {
  const defaultFenceRenderer = markdownParser.renderer.rules.fence;

  markdownParser.renderer.rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index];
    const info = (token?.info ?? '').trim().split(/\s+/)[0]?.toLowerCase();

    if (info !== 'mermaid') {
      if (defaultFenceRenderer) {
        return defaultFenceRenderer(tokens, index, options, env, self);
      }

      return self.renderToken(tokens, index, options);
    }

    const source = normalizeMermaidSource(token?.content ?? '');
    return `<${MERMAID_TAG} ${MERMAID_ATTRIBUTE}="true" ${MERMAID_SOURCE_ATTRIBUTE}="${encodeMermaidSource(source)}"></${MERMAID_TAG}>`;
  };
}

export function installMermaidTurndownRules(markdownSerializer: TurndownService): void {
  markdownSerializer.addRule('rorschachMermaid', {
    filter: (node) => {
      const element = node as globalThis.Node & {
        getAttribute?: (name: string) => string | null;
      };

      return typeof element.getAttribute === 'function' && element.getAttribute(MERMAID_ATTRIBUTE) !== null;
    },
    replacement: (_content, node) => {
      const source = readMermaidSource(node);
      return `\n\n${formatMermaidFence(source)}\n\n`;
    }
  });
}

export function createMermaidPlugin(): RorschachPlugin {
  return {
    name: 'plugin-mermaid',
    version: '0.1.0',
    description: 'Mermaid diagram rendering in fenced code blocks',
    extensions: [MermaidDiagram],
    installMarkdownParser: (parser) => installMermaidMarkdownIt(parser as MarkdownIt),
    installMarkdownSerializer: (serializer) => installMermaidTurndownRules(serializer as TurndownService),
  };
}
