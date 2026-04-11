import { describe, expect, it, vi } from 'vitest';
import { createPluginManager } from './plugin-manager';
import type { RorschachPlugin } from '@rorschach/plugin-host';

function fakePlugin(name: string, overrides: Partial<RorschachPlugin> = {}): () => RorschachPlugin {
  return () => ({
    name,
    version: '0.1.0',
    description: `Test ${name}`,
    extensions: [],
    ...overrides,
  });
}

describe('PluginManager', () => {
  it('reports all plugins as enabled by default', () => {
    const manager = createPluginManager({
      pluginFactories: [fakePlugin('alpha'), fakePlugin('beta')],
    });

    const info = manager.getPluginInfo();
    expect(info).toHaveLength(2);
    expect(info.every((p) => p.enabled)).toBe(true);
  });

  it('disabling a plugin removes its extensions from the snapshot', () => {
    const ext = { name: 'testExt', type: 'extension' } as unknown as import('@tiptap/core').AnyExtension;
    const manager = createPluginManager({
      pluginFactories: [
        fakePlugin('alpha', { extensions: [ext] }),
        fakePlugin('beta'),
      ],
    });

    expect(manager.getSnapshot().extensions).toContain(ext);

    manager.setPluginEnabled('alpha', false);
    expect(manager.getSnapshot().extensions).not.toContain(ext);
    expect(manager.getPluginInfo().find((p) => p.name === 'alpha')?.enabled).toBe(false);
  });

  it('re-enabling a plugin restores its extensions', () => {
    const ext = { name: 'testExt', type: 'extension' } as unknown as import('@tiptap/core').AnyExtension;
    const manager = createPluginManager({
      pluginFactories: [fakePlugin('alpha', { extensions: [ext] })],
    });

    manager.setPluginEnabled('alpha', false);
    expect(manager.getSnapshot().extensions).toHaveLength(0);

    manager.setPluginEnabled('alpha', true);
    expect(manager.getSnapshot().extensions).toHaveLength(1);
  });

  it('notifies subscribers on state change', () => {
    const manager = createPluginManager({
      pluginFactories: [fakePlugin('alpha')],
    });
    const listener = vi.fn();
    manager.subscribe(listener);

    manager.setPluginEnabled('alpha', false);
    expect(listener).toHaveBeenCalledTimes(1);

    manager.setPluginEnabled('alpha', true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('respects initialEnabledSet', () => {
    const manager = createPluginManager({
      pluginFactories: [fakePlugin('alpha'), fakePlugin('beta')],
      initialEnabledSet: new Set(['beta']),
    });

    const info = manager.getPluginInfo();
    expect(info.find((p) => p.name === 'alpha')?.enabled).toBe(false);
    expect(info.find((p) => p.name === 'beta')?.enabled).toBe(true);
  });

  it('unsubscribe stops notifications', () => {
    const manager = createPluginManager({
      pluginFactories: [fakePlugin('alpha')],
    });
    const listener = vi.fn();
    const unsub = manager.subscribe(listener);
    unsub();

    manager.setPluginEnabled('alpha', false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('includes plugin descriptions in getPluginInfo', () => {
    const manager = createPluginManager({
      pluginFactories: [fakePlugin('alpha', { description: 'Does cool stuff' })],
    });

    expect(manager.getPluginInfo()[0].description).toBe('Does cool stuff');
  });
});
