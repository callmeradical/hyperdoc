import { mergeAttributes, type NodeViewRendererProps } from '@tiptap/core';
import CodeBlock from '@tiptap/extension-code-block';
import type { ViewMutationRecord } from '@tiptap/pm/view';
import type { RorschachPlugin } from '@rorschach/plugin-host';

interface LanguageOption {
  value: string;
  label: string;
  shikiLanguage: string;
  aliases: string[];
}

const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    value: '',
    label: 'Plain text',
    shikiLanguage: 'plaintext',
    aliases: ['plain', 'text', 'txt']
  },
  {
    value: 'ts',
    label: 'TypeScript',
    shikiLanguage: 'typescript',
    aliases: ['typescript']
  },
  {
    value: 'js',
    label: 'JavaScript',
    shikiLanguage: 'javascript',
    aliases: ['javascript']
  },
  {
    value: 'json',
    label: 'JSON',
    shikiLanguage: 'json',
    aliases: []
  },
  {
    value: 'bash',
    label: 'Bash',
    shikiLanguage: 'bash',
    aliases: ['sh', 'shell', 'zsh']
  },
  {
    value: 'rust',
    label: 'Rust',
    shikiLanguage: 'rust',
    aliases: ['rs']
  },
  {
    value: 'md',
    label: 'Markdown',
    shikiLanguage: 'markdown',
    aliases: ['markdown']
  },
  {
    value: 'py',
    label: 'Python',
    shikiLanguage: 'python',
    aliases: ['python']
  }
];

const languageLookup = new Map<string, string>();
for (const languageOption of LANGUAGE_OPTIONS) {
  languageLookup.set(languageOption.value.toLowerCase(), languageOption.shikiLanguage);

  for (const alias of languageOption.aliases) {
    languageLookup.set(alias.toLowerCase(), languageOption.shikiLanguage);
  }
}

function normalizeLanguage(language: string | null | undefined): string {
  return (language ?? '').trim().toLowerCase();
}

function isKnownLanguage(language: string): boolean {
  return languageLookup.has(language);
}

export function resolveShikiLanguage(language: string | null | undefined): string | null {
  const normalizedLanguage = normalizeLanguage(language);

  if (!normalizedLanguage) {
    return languageLookup.get('') ?? 'plaintext';
  }

  return languageLookup.get(normalizedLanguage) ?? null;
}

function escapeHtml(source: string): string {
  return source
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function highlightWithLightweightRules(source: string, language: string): string {
  let highlighted = escapeHtml(source);

  if (language === 'typescript' || language === 'javascript') {
    highlighted = highlighted
      .replace(
        /\b(const|let|var|function|return|if|else|for|while|class|interface|type|import|from|export|new|extends|implements)\b/g,
        '<span class="rorschach-code-token-keyword">$1</span>'
      )
      .replace(/\b(\d+)\b/g, '<span class="rorschach-code-token-number">$1</span>');
  } else if (language === 'json') {
    highlighted = highlighted.replace(
      /&quot;([^&]|&(?!quot;))+&quot;/g,
      '<span class="rorschach-code-token-string">$&</span>'
    );
  } else if (language === 'python' || language === 'rust' || language === 'bash') {
    highlighted = highlighted.replace(
      /\b(def|fn|let|if|else|for|while|return|echo)\b/g,
      '<span class="rorschach-code-token-keyword">$1</span>'
    );
  }

  return `<pre class="shiki github-light rorschach-code-block-simple"><code>${highlighted}</code></pre>`;
}

function clearElementChildren(element: HTMLElement): void {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

function updateLanguageOptions(selectElement: HTMLSelectElement, language: string): void {
  const knownOptionValues = new Set(LANGUAGE_OPTIONS.map((option) => option.value));
  const normalizedLanguage = normalizeLanguage(language);

  clearElementChildren(selectElement);

  for (const option of LANGUAGE_OPTIONS) {
    const element = document.createElement('option');
    element.value = option.value;
    element.textContent = option.label;
    selectElement.append(element);
  }

  if (normalizedLanguage.length > 0 && !knownOptionValues.has(normalizedLanguage)) {
    const unsupportedOption = document.createElement('option');
    unsupportedOption.value = normalizedLanguage;
    unsupportedOption.textContent = `${normalizedLanguage} (unsupported)`;
    selectElement.append(unsupportedOption);
  }

  selectElement.value = normalizedLanguage;
}

function createCodeBlockNodeView(props: NodeViewRendererProps) {
  const container = document.createElement('div');
  container.className = 'rorschach-code-block-node';
  container.spellcheck = false;
  container.setAttribute('data-rorschach-spellcheck-skip', 'true');

  const controls = document.createElement('div');
  controls.className = 'rorschach-code-block-controls';

  const languageLabel = document.createElement('label');
  languageLabel.className = 'rorschach-code-block-label';
  languageLabel.textContent = 'Language';

  const languageSelect = document.createElement('select');
  languageSelect.className = 'rorschach-code-block-select';
  languageLabel.append(languageSelect);

  const errorMessage = document.createElement('p');
  errorMessage.className = 'rorschach-code-block-error';
  errorMessage.hidden = true;

  const highlightedContainer = document.createElement('div');
  highlightedContainer.className = 'rorschach-code-block-highlight';

  const fallbackPre = document.createElement('pre');
  fallbackPre.className = 'rorschach-code-block-fallback';
  fallbackPre.spellcheck = false;
  const fallbackCode = document.createElement('code');
  fallbackCode.className = 'rorschach-code-block-fallback-code';
  fallbackCode.spellcheck = false;
  fallbackPre.append(fallbackCode);

  controls.append(languageLabel);
  container.append(controls, errorMessage, highlightedContainer, fallbackPre);

  let currentNode = props.node;
  let renderSequence = 0;
  const getNodePosition = props.getPos;

  const updateLanguageAttribute = (nextLanguage: string | null) => {
    if (typeof getNodePosition !== 'function') {
      return;
    }

    const position = getNodePosition();
    if (typeof position !== 'number') {
      return;
    }

    const transaction = props.editor.state.tr.setNodeMarkup(position, undefined, {
      ...currentNode.attrs,
      language: nextLanguage
    });
    props.editor.view.dispatch(transaction);
  };

  const hideError = () => {
    errorMessage.hidden = true;
    errorMessage.textContent = '';
  };

  const showError = (message: string) => {
    errorMessage.hidden = false;
    errorMessage.textContent = message;
  };

  const showFallback = () => {
    highlightedContainer.hidden = true;
    fallbackPre.hidden = false;
  };

  const showHighlight = (html: string) => {
    highlightedContainer.innerHTML = html;
    highlightedContainer.hidden = false;
    fallbackPre.hidden = true;
  };

  const render = () => {
    const sequence = renderSequence + 1;
    renderSequence = sequence;

    const source = currentNode.textContent;
    const selectedLanguage = normalizeLanguage(String(currentNode.attrs.language ?? ''));

    updateLanguageOptions(languageSelect, selectedLanguage);
    fallbackCode.textContent = source;

    const resolvedLanguage = resolveShikiLanguage(selectedLanguage);

    if (!resolvedLanguage) {
      showError(`Unknown code language "${selectedLanguage}". Source text is preserved.`);
      showFallback();
      return;
    }

    hideError();

    if (!selectedLanguage) {
      showFallback();
      return;
    }

    if (!isKnownLanguage(selectedLanguage)) {
      showError(`Unknown code language "${selectedLanguage}". Source text is preserved.`);
      showFallback();
      return;
    }

    if (sequence !== renderSequence) {
      return;
    }

    showHighlight(highlightWithLightweightRules(source, resolvedLanguage));
  };

  languageSelect.addEventListener('change', () => {
    const nextLanguage = normalizeLanguage(languageSelect.value);

    updateLanguageAttribute(nextLanguage.length > 0 ? nextLanguage : null);
  });

  render();

  return {
    dom: container,
    update(updatedNode: typeof currentNode) {
      if (updatedNode.type !== currentNode.type) {
        return false;
      }

      currentNode = updatedNode;
      render();
      return true;
    },
    destroy() {
      renderSequence += 1;
    },
    ignoreMutation(mutation: ViewMutationRecord) {
      return mutation.type === 'selection';
    }
  };
}

export const SyntaxCodeBlock = CodeBlock.extend({
  name: 'codeBlock',

  addAttributes() {
    return {
      ...this.parent?.(),
      language: {
        default: null,
        parseHTML: (element: Element) => {
          const languageFromData = element.getAttribute('data-language');
          if (languageFromData) {
            return normalizeLanguage(languageFromData);
          }

          const codeElement = element.querySelector('code');
          const codeLanguageFromData = codeElement?.getAttribute('data-language');
          if (codeLanguageFromData) {
            return normalizeLanguage(codeLanguageFromData);
          }

          const className = codeElement?.getAttribute('class') ?? '';
          const languageMatch = className.match(/language-([A-Za-z0-9_-]+)/);
          return languageMatch?.[1]?.toLowerCase() ?? null;
        },
        renderHTML: (attributes: { language?: string | null }) => {
          const language = normalizeLanguage(attributes.language);
          if (!language) {
            return {};
          }

          return {
            'data-language': language
          };
        }
      }
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    const language = normalizeLanguage(node.attrs.language as string | null | undefined);
    const codeAttributes = language
      ? {
          class: `${this.options.languageClassPrefix}${language}`,
          'data-language': language,
          spellcheck: 'false',
          'data-rorschach-spellcheck-skip': 'true'
        }
      : {
          spellcheck: 'false',
          'data-rorschach-spellcheck-skip': 'true'
        };

    return [
      'pre',
      mergeAttributes(HTMLAttributes, language ? { 'data-language': language } : {}, {
        spellcheck: 'false',
        'data-rorschach-spellcheck-skip': 'true'
      }),
      ['code', codeAttributes, 0]
    ];
  },

  addNodeView() {
    return (props) => createCodeBlockNodeView(props);
  }
});

export function createCodeBlockPlugin(): RorschachPlugin {
  return {
    name: 'plugin-code-block',
    version: '0.1.0',
    description: 'Syntax-highlighted code blocks with language picker',
    extensions: [SyntaxCodeBlock],
  };
}
