import { Node as TiptapNode, mergeAttributes } from '@tiptap/core';
import katex from 'katex';
import type MarkdownIt from 'markdown-it';
import type TurndownService from 'turndown';
import type { RorschachPlugin } from '@rorschach/plugin-host';

const MATH_INLINE_TOKEN = 'rorschach_math_inline';
const MATH_BLOCK_TOKEN = 'rorschach_math_block';
const MATH_INLINE_TAG = 'span';
const MATH_BLOCK_TAG = 'div';
const MATH_INLINE_ATTRIBUTE = 'data-rorschach-math-inline';
const MATH_BLOCK_ATTRIBUTE = 'data-rorschach-math-block';

interface MarkdownInlineState {
  src: string;
  pos: number;
  posMax: number;
  push(type: string, tag: string, nesting: number): { content: string };
}

interface MarkdownBlockState {
  src: string;
  line: number;
  bMarks: number[];
  tShift: number[];
  eMarks: number[];
  push(type: string, tag: string, nesting: number): {
    block: boolean;
    content: string;
    map: [number, number] | null;
  };
}

function isEscaped(source: string, index: number): boolean {
  let slashCount = 0;

  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (source[cursor] !== '\\') {
      break;
    }

    slashCount += 1;
  }

  return slashCount % 2 === 1;
}

function readMathSource(node: globalThis.Node): string {
  const attributeReader = node as globalThis.Node & {
    getAttribute?: (name: string) => string | null;
  };

  if (typeof attributeReader.getAttribute !== 'function') {
    return '';
  }

  return (attributeReader.getAttribute('data-latex') ?? '').replace(/\r\n/g, '\n');
}

function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return 'Unable to render LaTeX expression.';
}

function renderMathNode(
  dom: HTMLElement,
  latex: string,
  options: { displayMode: boolean; sourceText: string }
): void {
  try {
    dom.classList.remove('rorschach-math-error');
    dom.innerHTML = katex.renderToString(latex, {
      displayMode: options.displayMode,
      throwOnError: true,
      strict: 'ignore'
    });
  } catch (error: unknown) {
    dom.classList.add('rorschach-math-error');
    dom.textContent = options.sourceText;

    const errorMessage = document.createElement('span');
    errorMessage.className = 'rorschach-math-error-message';
    errorMessage.textContent = ` Invalid LaTeX: ${readErrorMessage(error)}`;
    dom.append(errorMessage);
  }
}

function createInlineMathNodeView(latex: string): { dom: HTMLElement } {
  const dom = document.createElement('span');
  dom.className = 'rorschach-math-node rorschach-math-node-inline';
  dom.setAttribute('contenteditable', 'false');

  renderMathNode(dom, latex, {
    displayMode: false,
    sourceText: `$${latex}$`
  });

  return { dom };
}

function createBlockMathNodeView(latex: string): { dom: HTMLElement } {
  const dom = document.createElement('div');
  dom.className = 'rorschach-math-node rorschach-math-node-block';
  dom.setAttribute('contenteditable', 'false');

  renderMathNode(dom, latex, {
    displayMode: true,
    sourceText: `$$\n${latex}\n$$`
  });

  return { dom };
}

export const InlineMath = TiptapNode.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element: Element) => element.getAttribute('data-latex') ?? '',
        renderHTML: (attributes: { latex?: string }) => ({
          'data-latex': attributes.latex ?? ''
        })
      }
    };
  },

  parseHTML() {
    return [{ tag: `${MATH_INLINE_TAG}[${MATH_INLINE_ATTRIBUTE}]` }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const latex = String(node.attrs.latex ?? '');
    return [
      MATH_INLINE_TAG,
      mergeAttributes(HTMLAttributes, { [MATH_INLINE_ATTRIBUTE]: 'true' }),
      `$${latex}$`
    ];
  },

  renderText({ node }) {
    return `$${String(node.attrs.latex ?? '')}$`;
  },

  addNodeView() {
    return ({ node }) => createInlineMathNodeView(String(node.attrs.latex ?? ''));
  }
});

export const BlockMath = TiptapNode.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element: Element) => element.getAttribute('data-latex') ?? '',
        renderHTML: (attributes: { latex?: string }) => ({
          'data-latex': attributes.latex ?? ''
        })
      }
    };
  },

  parseHTML() {
    return [{ tag: `${MATH_BLOCK_TAG}[${MATH_BLOCK_ATTRIBUTE}]` }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const latex = String(node.attrs.latex ?? '');
    return [
      MATH_BLOCK_TAG,
      mergeAttributes(HTMLAttributes, { [MATH_BLOCK_ATTRIBUTE]: 'true' }),
      `$$\n${latex}\n$$`
    ];
  },

  renderText({ node }) {
    return `$$\n${String(node.attrs.latex ?? '')}\n$$`;
  },

  addNodeView() {
    return ({ node }) => createBlockMathNodeView(String(node.attrs.latex ?? ''));
  }
});

function mathInlineRule(state: MarkdownInlineState, silent: boolean): boolean {
  const start = state.pos;
  if (state.src[start] !== '$' || state.src[start + 1] === '$') {
    return false;
  }

  let end = start + 1;
  while (end < state.posMax) {
    if (state.src[end] === '$' && !isEscaped(state.src, end)) {
      break;
    }

    end += 1;
  }

  if (end >= state.posMax) {
    return false;
  }

  const latex = state.src.slice(start + 1, end);
  if (!latex.trim()) {
    return false;
  }

  if (!silent) {
    const token = state.push(MATH_INLINE_TOKEN, MATH_INLINE_TAG, 0);
    token.content = latex;
  }

  state.pos = end + 1;
  return true;
}

function mathBlockRule(
  state: MarkdownBlockState,
  startLine: number,
  endLine: number,
  silent: boolean
): boolean {
  const start = state.bMarks[startLine] + state.tShift[startLine];
  const max = state.eMarks[startLine];
  const firstLine = state.src.slice(start, max);
  const trimmedFirstLine = firstLine.trim();

  if (!trimmedFirstLine.startsWith('$$')) {
    return false;
  }

  let latex = '';
  let nextLine = startLine;

  if (trimmedFirstLine.length > 4 && trimmedFirstLine.endsWith('$$')) {
    latex = trimmedFirstLine.slice(2, -2).trim();
  } else {
    const collectedLines: string[] = [];
    const leading = firstLine.slice(firstLine.indexOf('$$') + 2);
    if (leading.trim().length > 0) {
      collectedLines.push(leading);
    }

    let closed = false;

    for (nextLine = startLine + 1; nextLine < endLine; nextLine += 1) {
      const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
      const lineMax = state.eMarks[nextLine];
      const line = state.src.slice(lineStart, lineMax);

      if (line.trim() === '$$') {
        closed = true;
        break;
      }

      collectedLines.push(line);
    }

    if (!closed) {
      return false;
    }

    latex = collectedLines.join('\n').trimEnd();
  }

  if (!latex.trim()) {
    return false;
  }

  if (silent) {
    return true;
  }

  const token = state.push(MATH_BLOCK_TOKEN, MATH_BLOCK_TAG, 0);
  token.block = true;
  token.content = latex;
  token.map = [startLine, nextLine + 1];

  state.line = nextLine + 1;
  return true;
}

export function installMathMarkdownIt(markdownParser: MarkdownIt): void {
  markdownParser.inline.ruler.after('escape', MATH_INLINE_TOKEN, (state, silent) =>
    mathInlineRule(state as unknown as MarkdownInlineState, silent)
  );

  markdownParser.block.ruler.before(
    'fence',
    MATH_BLOCK_TOKEN,
    (state, startLine, endLine, silent) =>
      mathBlockRule(state as unknown as MarkdownBlockState, startLine, endLine, silent),
    {
      alt: ['paragraph', 'reference', 'blockquote', 'list']
    }
  );

  markdownParser.renderer.rules[MATH_INLINE_TOKEN] = (tokens, index) => {
    const latex = markdownParser.utils.escapeHtml(tokens[index]?.content ?? '');
    return `<${MATH_INLINE_TAG} ${MATH_INLINE_ATTRIBUTE}="true" data-latex="${latex}"></${MATH_INLINE_TAG}>`;
  };

  markdownParser.renderer.rules[MATH_BLOCK_TOKEN] = (tokens, index) => {
    const latex = markdownParser.utils.escapeHtml(tokens[index]?.content ?? '');
    return `<${MATH_BLOCK_TAG} ${MATH_BLOCK_ATTRIBUTE}="true" data-latex="${latex}"></${MATH_BLOCK_TAG}>`;
  };
}

export function installMathTurndownRules(markdownSerializer: TurndownService): void {
  markdownSerializer.addRule('rorschachMathInline', {
    filter: (node) => {
      const element = node as globalThis.Node & {
        getAttribute?: (name: string) => string | null;
      };
      return typeof element.getAttribute === 'function' && element.getAttribute(MATH_INLINE_ATTRIBUTE) !== null;
    },
    replacement: (_content, node) => {
      const latex = readMathSource(node);
      return `$${latex}$`;
    }
  });

  markdownSerializer.addRule('rorschachMathBlock', {
    filter: (node) => {
      const element = node as globalThis.Node & {
        getAttribute?: (name: string) => string | null;
      };
      return typeof element.getAttribute === 'function' && element.getAttribute(MATH_BLOCK_ATTRIBUTE) !== null;
    },
    replacement: (_content, node) => {
      const latex = readMathSource(node);
      return `\n\n$$\n${latex}\n$$\n\n`;
    }
  });
}

export function createMathPlugin(): RorschachPlugin {
  return {
    name: 'plugin-math',
    version: '0.1.0',
    description: 'LaTeX math expressions with KaTeX rendering',
    extensions: [InlineMath, BlockMath],
    installMarkdownParser: (parser) => installMathMarkdownIt(parser as MarkdownIt),
    installMarkdownSerializer: (serializer) => installMathTurndownRules(serializer as TurndownService),
  };
}
