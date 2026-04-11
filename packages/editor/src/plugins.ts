import type { AnyExtension } from '@tiptap/core';
import { createCodeBlockPlugin } from '@rorschach/plugin-code-block';
import { createEmojiPlugin } from '@rorschach/plugin-emoji';
import { createFrontMatterPlugin } from '@rorschach/plugin-frontmatter';
import { createMermaidPlugin } from '@rorschach/plugin-mermaid';
import { createMathPlugin } from '@rorschach/plugin-math';
import { createPluginHost } from '@rorschach/plugin-host';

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
