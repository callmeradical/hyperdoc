import Bold from '@tiptap/extension-bold';
import { describe, expect, it } from 'vitest';
import { createPluginHost, PluginHostError, type RorschachPlugin } from './index';

describe('plugin host integration', () => {
  it('registers plugins and rejects duplicates', () => {
    const host = createPluginHost();
    host.register({ name: 'math', version: '0.1.0' });

    expect(host.list()).toHaveLength(1);

    try {
      host.register({ name: 'math', version: '0.2.0' });
      throw new Error('Expected duplicate registration to fail');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(PluginHostError);
      expect((error as PluginHostError).code).toBe('PLUGIN_DUPLICATE');
    }
  });

  it('rejects plugins missing required metadata with typed errors and no partial registration', () => {
    const host = createPluginHost();

    try {
      host.register({ name: '', version: '1.0.0' });
      throw new Error('Expected registration to fail when plugin name is missing');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(PluginHostError);
      expect((error as PluginHostError).code).toBe('PLUGIN_NAME_REQUIRED');
    }

    expect(host.list()).toEqual([]);

    try {
      host.register({ name: 'invalid', version: '' });
      throw new Error('Expected registration to fail when plugin version is missing');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(PluginHostError);
      expect((error as PluginHostError).code).toBe('PLUGIN_VERSION_REQUIRED');
    }

    expect(host.list()).toEqual([]);
  });

  it('supports register, list, get, activate, and deactivate', () => {
    const host = createPluginHost();
    const plugin: RorschachPlugin = { name: 'math', version: '1.0.0' };

    host.register(plugin);
    expect(host.list()).toEqual([plugin]);
    expect(host.get('math')).toEqual(plugin);
    expect(host.listActive()).toEqual([]);

    host.activate('math');
    expect(host.listActive()).toEqual([plugin]);

    host.deactivate('math');
    expect(host.listActive()).toEqual([]);
  });

  it('preserves activation order in active plugin listing', () => {
    const host = createPluginHost();
    const activationOrder: string[] = [];

    host.register({
      name: 'alpha',
      version: '1.0.0',
      onActivate: () => activationOrder.push('alpha')
    });
    host.register({
      name: 'beta',
      version: '1.0.0',
      onActivate: () => activationOrder.push('beta')
    });

    host.activate('alpha');
    host.activate('beta');

    expect(activationOrder).toEqual(['alpha', 'beta']);
    expect(host.listActive().map((plugin) => plugin.name)).toEqual(['alpha', 'beta']);
  });

  it('rolls back deactivation state when plugin deactivation throws', () => {
    const host = createPluginHost();
    host.register({
      name: 'rollback-safe',
      version: '1.0.0',
      onDeactivate: () => {
        throw new Error('deactivate failed');
      }
    });
    host.activate('rollback-safe');

    try {
      host.deactivate('rollback-safe');
      throw new Error('Expected deactivation to fail');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(PluginHostError);
      expect((error as PluginHostError).code).toBe('PLUGIN_DEACTIVATE_FAILED');
    }

    expect(host.listActive().map((plugin) => plugin.name)).toEqual(['rollback-safe']);
  });

  it('activates a plugin with a TipTap mark extension and editor command', () => {
    const host = createPluginHost();
    const plugin: RorschachPlugin = {
      name: 'formatting',
      version: '1.0.0',
      extensions: [Bold],
      commands: [{ name: 'toggleBold', execute: () => true }]
    };

    host.register(plugin);
    host.activate('formatting');

    const activePlugins = host.listActive();
    expect(activePlugins.map((activePlugin) => activePlugin.name)).toEqual(['formatting']);
    expect(activePlugins[0]?.extensions).toEqual([Bold]);
    expect(activePlugins[0]?.commands?.map((command) => command.name)).toEqual([
      'toggleBold'
    ]);
    expect(activePlugins[0]?.commands?.[0]?.execute()).toBe(true);
  });
});
