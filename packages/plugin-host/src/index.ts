export interface HyperdocPlugin {
  name: string;
  version: string;
}

export interface PluginHost {
  register(plugin: HyperdocPlugin): void;
  list(): HyperdocPlugin[];
}

class InMemoryPluginHost implements PluginHost {
  private plugins = new Map<string, HyperdocPlugin>();

  register(plugin: HyperdocPlugin): void {
    if (this.plugins.has(plugin.name)) {
      throw new Error(`Plugin already registered: ${plugin.name}`);
    }
    this.plugins.set(plugin.name, plugin);
  }

  list(): HyperdocPlugin[] {
    return [...this.plugins.values()];
  }
}

export function createPluginHost(): PluginHost {
  return new InMemoryPluginHost();
}
