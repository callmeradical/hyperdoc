import { describe, expect, it } from 'vitest';
import { firstPartyPluginExtensions, firstPartyPluginHost } from './plugins';

describe('first-party plugin registration', () => {
  it('registers and activates math, code block, emoji, mermaid, and front matter plugins via plugin host', () => {
    const registeredPluginNames = firstPartyPluginHost.list().map((plugin) => plugin.name);
    const activePluginNames = firstPartyPluginHost.listActive().map((plugin) => plugin.name);

    expect(registeredPluginNames).toEqual([
      'plugin-math',
      'plugin-code-block',
      'plugin-emoji',
      'plugin-mermaid',
      'plugin-frontmatter'
    ]);
    expect(activePluginNames).toEqual([
      'plugin-math',
      'plugin-code-block',
      'plugin-emoji',
      'plugin-mermaid',
      'plugin-frontmatter'
    ]);
  });

  it('surfaces first-party plugin extensions to the editor extension set', () => {
    const extensionNames = firstPartyPluginExtensions.map((extension) => extension.name);

    expect(extensionNames).toContain('mathInline');
    expect(extensionNames).toContain('mathBlock');
    expect(extensionNames).toContain('codeBlock');
    expect(extensionNames).toContain('emojiShortcode');
    expect(extensionNames).toContain('mermaidDiagram');
    expect(extensionNames).toContain('frontMatterBlock');
  });
});
