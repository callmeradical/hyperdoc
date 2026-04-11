import type { AnyExtension } from '@tiptap/core';
import type { RorschachPlugin } from '@rorschach/plugin-host';
import { createPluginHost } from '@rorschach/plugin-host';

export interface PluginInfo {
  name: string;
  version: string;
  description: string;
  enabled: boolean;
}

export interface PluginManagerSnapshot {
  extensions: AnyExtension[];
  activePlugins: RorschachPlugin[];
}

export interface PluginManager {
  getSnapshot(): PluginManagerSnapshot;
  getPluginInfo(): PluginInfo[];
  setPluginEnabled(name: string, enabled: boolean): void;
  subscribe(listener: () => void): () => void;
}

export interface PluginManagerOptions {
  pluginFactories: Array<() => RorschachPlugin>;
  initialEnabledSet?: Set<string>;
}

export function createPluginManager(options: PluginManagerOptions): PluginManager {
  const { pluginFactories, initialEnabledSet } = options;
  const allNames = pluginFactories.map((f) => f().name);
  const enabledSet = new Set(initialEnabledSet ?? allNames);
  const listeners = new Set<() => void>();

  let snapshot: PluginManagerSnapshot | null = null;

  function rebuild(): void {
    const host = createPluginHost();
    for (const factory of pluginFactories) {
      const plugin = factory();
      host.register(plugin);
      if (enabledSet.has(plugin.name)) {
        host.activate(plugin.name);
      }
    }

    const activePlugins = host.listActive();
    snapshot = {
      extensions: activePlugins.flatMap((p) => p.extensions ?? []),
      activePlugins,
    };
  }

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  // Initial build
  rebuild();

  return {
    getSnapshot(): PluginManagerSnapshot {
      if (!snapshot) rebuild();
      return snapshot!;
    },

    getPluginInfo(): PluginInfo[] {
      return pluginFactories.map((factory) => {
        const plugin = factory();
        return {
          name: plugin.name,
          version: plugin.version,
          description: plugin.description ?? '',
          enabled: enabledSet.has(plugin.name),
        };
      });
    },

    setPluginEnabled(name: string, enabled: boolean): void {
      if (enabled) {
        enabledSet.add(name);
      } else {
        enabledSet.delete(name);
      }
      snapshot = null;
      rebuild();
      notify();
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
