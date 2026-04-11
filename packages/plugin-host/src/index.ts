import type { AnyExtension } from '@tiptap/core';

export type PluginHostErrorCode =
  | 'PLUGIN_NAME_REQUIRED'
  | 'PLUGIN_VERSION_REQUIRED'
  | 'PLUGIN_DUPLICATE'
  | 'PLUGIN_NOT_FOUND'
  | 'PLUGIN_ALREADY_ACTIVE'
  | 'PLUGIN_NOT_ACTIVE'
  | 'PLUGIN_DEACTIVATE_FAILED';

export class PluginHostError extends Error {
  readonly code: PluginHostErrorCode;
  readonly pluginName?: string;
  override readonly cause?: unknown;

  constructor(
    code: PluginHostErrorCode,
    message: string,
    options?: { pluginName?: string; cause?: unknown }
  ) {
    super(message);
    this.code = code;
    this.pluginName = options?.pluginName;
    this.cause = options?.cause;
    this.name = 'PluginHostError';
  }
}

export interface RorschachPluginCommand {
  name: string;
  description?: string;
  execute: () => boolean;
}

export interface RorschachPluginLifecycleContext {
  pluginName: string;
  plugins: RorschachPlugin[];
  activePlugins: RorschachPlugin[];
}

/**
 * rorschach.md plugins are intentionally editor-scoped.
 * Allowed: TipTap extensions and editor commands.
 * Disallowed: app shell/sidebar/menu/toolbar/window mutation.
 */
export interface RorschachPlugin {
  name: string;
  version: string;
  description?: string;
  extensions?: AnyExtension[];
  commands?: RorschachPluginCommand[];
  /** Install markdown-it parsing rules. Param is a MarkdownIt instance. */
  installMarkdownParser?(parser: unknown): void;
  /** Install Turndown serialization rules. Param is a TurndownService instance. */
  installMarkdownSerializer?(serializer: unknown): void;
  onActivate?: (context: RorschachPluginLifecycleContext) => void;
  onDeactivate?: (context: RorschachPluginLifecycleContext) => void;
}

export interface PluginHost {
  register(plugin: RorschachPlugin): void;
  list(): RorschachPlugin[];
  get(name: string): RorschachPlugin | undefined;
  activate(name: string): void;
  deactivate(name: string): void;
  listActive(): RorschachPlugin[];
}

class InMemoryPluginHost implements PluginHost {
  private plugins = new Map<string, RorschachPlugin>();
  private activePluginNames: string[] = [];

  register(plugin: RorschachPlugin): void {
    this.validatePluginMetadata(plugin);

    if (this.plugins.has(plugin.name)) {
      throw new PluginHostError(
        'PLUGIN_DUPLICATE',
        `Plugin already registered: ${plugin.name}`,
        { pluginName: plugin.name }
      );
    }

    this.plugins.set(plugin.name, plugin);
  }

  list(): RorschachPlugin[] {
    return [...this.plugins.values()];
  }

  get(name: string): RorschachPlugin | undefined {
    return this.plugins.get(name);
  }

  activate(name: string): void {
    const plugin = this.requireRegisteredPlugin(name);

    if (this.isActive(name)) {
      throw new PluginHostError(
        'PLUGIN_ALREADY_ACTIVE',
        `Plugin is already active: ${name}`,
        { pluginName: name }
      );
    }

    plugin.onActivate?.(this.createLifecycleContext(name));
    this.activePluginNames.push(name);
  }

  deactivate(name: string): void {
    const plugin = this.requireRegisteredPlugin(name);

    if (!this.isActive(name)) {
      throw new PluginHostError('PLUGIN_NOT_ACTIVE', `Plugin is not active: ${name}`, {
        pluginName: name
      });
    }

    try {
      plugin.onDeactivate?.(this.createLifecycleContext(name));
    } catch (error: unknown) {
      throw new PluginHostError(
        'PLUGIN_DEACTIVATE_FAILED',
        `Failed to deactivate plugin: ${name}`,
        { pluginName: name, cause: error }
      );
    }

    this.activePluginNames = this.activePluginNames.filter(
      (activePluginName) => activePluginName !== name
    );
  }

  listActive(): RorschachPlugin[] {
    return this.activePluginNames.map((pluginName) =>
      this.requireRegisteredPlugin(pluginName)
    );
  }

  private createLifecycleContext(pluginName: string): RorschachPluginLifecycleContext {
    return {
      pluginName,
      plugins: this.list(),
      activePlugins: this.listActive()
    };
  }

  private validatePluginMetadata(plugin: RorschachPlugin): void {
    if (!plugin.name.trim()) {
      throw new PluginHostError('PLUGIN_NAME_REQUIRED', 'Plugin metadata requires a name');
    }

    if (!plugin.version.trim()) {
      throw new PluginHostError('PLUGIN_VERSION_REQUIRED', 'Plugin metadata requires a version', {
        pluginName: plugin.name
      });
    }
  }

  private requireRegisteredPlugin(name: string): RorschachPlugin {
    const plugin = this.plugins.get(name);
    if (!plugin) {
      throw new PluginHostError('PLUGIN_NOT_FOUND', `Plugin is not registered: ${name}`, {
        pluginName: name
      });
    }
    return plugin;
  }

  private isActive(name: string): boolean {
    return this.activePluginNames.includes(name);
  }
}

export function createPluginHost(): PluginHost {
  return new InMemoryPluginHost();
}
