// @vitest-environment jsdom

import MarkdownIt from 'markdown-it';
import TurndownService from 'turndown';
import { describe, expect, it } from 'vitest';
import {
  MermaidDiagram,
  collectInvalidMermaidSyntaxErrors,
  createMermaidPlugin,
  installMermaidMarkdownIt,
  installMermaidTurndownRules
} from './index';

describe('plugin-mermaid', () => {
  it('registers mermaid plugin metadata and extension', () => {
    const plugin = createMermaidPlugin();

    expect(plugin.name).toBe('plugin-mermaid');
    expect(plugin.extensions?.map((extension) => extension.name)).toContain('mermaidDiagram');
    expect(MermaidDiagram.name).toBe('mermaidDiagram');
  });

  it('converts mermaid fences into mermaid placeholder html in markdown-it', () => {
    const parser = new MarkdownIt();
    installMermaidMarkdownIt(parser);

    const rendered = parser.render(['```mermaid', 'flowchart LR', 'A-->B', '```'].join('\n'));

    expect(rendered).toContain('data-rorschach-mermaid="true"');
    expect(rendered).toContain('data-mermaid-source="flowchart%20LR%0AA--%3EB"');
  });

  it('serializes mermaid placeholders back to fenced mermaid markdown', () => {
    const serializer = new TurndownService();
    installMermaidTurndownRules(serializer);

    const markdown = serializer.turndown(
      '<div data-rorschach-mermaid="true" data-mermaid-source="flowchart%20LR%0AA--%3EB">```mermaid\nflowchart LR\nA--&gt;B\n```</div>'
    );

    expect(markdown).toContain('```mermaid');
    expect(markdown).toContain('flowchart LR');
    expect(markdown).toContain('A-->B');
  });

  it('surfaces recoverable syntax errors for invalid mermaid fences', () => {
    const errors = collectInvalidMermaidSyntaxErrors([
      '# Invalid Diagram',
      '',
      '```mermaid',
      'broken graph',
      '```'
    ].join('\n'));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('Mermaid block 1');
  });
});
