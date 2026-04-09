import type { AnyExtension } from '@tiptap/core';
import { createCodeBlockPlugin } from '@hyperdoc/plugin-code-block';
import { createEmojiPlugin } from '@hyperdoc/plugin-emoji';
import { createFrontMatterPlugin } from '@hyperdoc/plugin-frontmatter';
import { createMermaidPlugin } from '@hyperdoc/plugin-mermaid';
import { createMathPlugin } from '@hyperdoc/plugin-math';
import { createPluginHost } from '@hyperdoc/plugin-host';

const firstPartyPluginDefinitions = [
  createMathPlugin(),
  createCodeBlockPlugin(),
  createEmojiPlugin(),
  createMermaidPlugin(),
  createFrontMatterPlugin()
];

function createFirstPartyPluginHost() {
  const host = createPluginHost();

  for (const plugin of firstPartyPluginDefinitions) {
    host.register(plugin);
    host.activate(plugin.name);
  }

  return host;
}

export const firstPartyPluginHost = createFirstPartyPluginHost();

export const firstPartyPluginExtensions: AnyExtension[] = firstPartyPluginHost
  .listActive()
  .flatMap((plugin) => plugin.extensions ?? []);
