import { useMemo, useState } from 'react';
import { MarkdownEditor } from '@hyperdoc/editor';
import { createPluginHost } from '@hyperdoc/plugin-host';
import { resolveCollabEndpoint } from '@hyperdoc/sync';
import { applyTheme } from '@hyperdoc/themes';

const INITIAL_MARKDOWN = `# Hyperdoc Editor\n\nStart writing with **markdown WYSIWYG** support.\n\n| Feature | Status |\n| --- | --- |\n| Roundtrip | Ready |\n| Tables | Ready |\n`;

export function App() {
  const pluginHost = useMemo(() => {
    const host = createPluginHost();
    host.register({ name: 'core-markdown', version: '0.2.0' });
    return host;
  }, []);

  const endpoint = resolveCollabEndpoint(import.meta.env.VITE_COLLAB_URL ?? 'ws://127.0.0.1:1234');
  const activeTheme = applyTheme('cadmium-light');
  const [currentMarkdown, setCurrentMarkdown] = useState(INITIAL_MARKDOWN);
  const [savedMarkdown, setSavedMarkdown] = useState(INITIAL_MARKDOWN);

  return (
    <main>
      <h1>Hyperdoc Editor</h1>
      <p>Plugins loaded: {pluginHost.list().length}</p>
      <p>Collab endpoint: {endpoint}</p>
      <p>Theme: {activeTheme.name}</p>

      <MarkdownEditor
        markdown={currentMarkdown}
        saveLabel="Save Markdown"
        onSave={(markdown) => {
          setCurrentMarkdown(markdown);
          setSavedMarkdown(markdown);
        }}
      />

      <h2>Last saved markdown</h2>
      <pre>{savedMarkdown}</pre>
    </main>
  );
}
