import { useMemo } from 'react';
import { createEditorDescriptor } from '@hyperdoc/editor';
import { createPluginHost } from '@hyperdoc/plugin-host';
import { resolveCollabEndpoint } from '@hyperdoc/sync';
import { applyTheme } from '@hyperdoc/themes';

export function App() {
  const pluginHost = useMemo(() => {
    const host = createPluginHost();
    host.register({ name: 'core-markdown', version: '0.1.0' });
    return host;
  }, []);

  const editorId = createEditorDescriptor('/welcome');
  const endpoint = resolveCollabEndpoint(import.meta.env.VITE_COLLAB_URL ?? 'ws://127.0.0.1:1234');
  const activeTheme = applyTheme('cadmium-light');

  return (
    <main>
      <h1>Hyperdoc Foundation</h1>
      <p>Editor: {editorId}</p>
      <p>Plugins loaded: {pluginHost.list().length}</p>
      <p>Collab endpoint: {endpoint}</p>
      <p>Theme: {activeTheme.name}</p>
    </main>
  );
}
