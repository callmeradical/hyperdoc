import { describe, expect, it } from 'vitest';
import { firstPartyPluginExtensions, firstPartyPluginHost } from './plugins';

describe('first-party plugin registration', () => {
  it('registers and activates math and code block plugins via plugin host', () => {
    const registeredPluginNames = firstPartyPluginHost.list().map((plugin) => plugin.name);
    const activePluginNames = firstPartyPluginHost.listActive().map((plugin) => plugin.name);

    expect(registeredPluginNames).toEqual(['plugin-math', 'plugin-code-block']);
    expect(activePluginNames).toEqual(['plugin-math', 'plugin-code-block']);
  });

  it('surfaces math and code block extensions to the editor extension set', () => {
    const extensionNames = firstPartyPluginExtensions.map((extension) => extension.name);

    expect(extensionNames).toContain('mathInline');
    expect(extensionNames).toContain('mathBlock');
    expect(extensionNames).toContain('codeBlock');
  });
});
