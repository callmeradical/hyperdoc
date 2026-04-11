import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import {
  type ThemeRegistry,
  type ThemeDefinition,
  validateThemeDefinition,
} from '@rorschach/themes';

export interface ThemeInstallerProps {
  registry: ThemeRegistry;
  currentThemeKey: string;
  onPreview(key: string): void;
}

export function ThemeInstaller({ registry, onPreview }: ThemeInstallerProps) {
  const customThemes = useSyncExternalStore(
    registry.subscribe,
    () => registry.getCustomThemes(),
  );

  const [importMode, setImportMode] = useState<'file' | 'url' | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Clear messages after 4s
  useEffect(() => {
    if (error || success) {
      const t = setTimeout(() => { setError(null); setSuccess(null); }, 4000);
      return () => clearTimeout(t);
    }
  }, [error, success]);

  const installFromJson = useCallback((json: unknown, source: 'file' | 'url', sourceRef: string) => {
    const validation = validateThemeDefinition(json);
    if (!validation.valid) {
      setError(validation.errors.join('; '));
      return;
    }

    const result = registry.installCustomTheme(json as ThemeDefinition, {
      source,
      sourceRef,
      enabled: true,
    });

    if (!result.valid) {
      setError(result.errors.join('; '));
    } else {
      setSuccess(`Installed "${(json as ThemeDefinition).name}"`);
      setImportMode(null);
      setUrlInput('');
    }
  }, [registry]);

  const handleFileImport = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result as string);
          installFromJson(parsed, 'file', file.name);
        } catch {
          setError('Invalid JSON file');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }, [installFromJson]);

  const handleUrlImport = useCallback(async () => {
    if (!urlInput.trim()) return;
    setError(null);
    try {
      const resp = await fetch(urlInput.trim());
      if (!resp.ok) { setError(`HTTP ${resp.status}`); return; }
      const json = await resp.json();
      installFromJson(json, 'url', urlInput.trim());
    } catch (e) {
      setError(`Failed to fetch: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [urlInput, installFromJson]);

  const handleRemove = useCallback((key: string) => {
    registry.removeCustomTheme(key);
  }, [registry]);

  const handleToggle = useCallback((key: string, enabled: boolean) => {
    registry.setCustomThemeEnabled(key, enabled);
  }, [registry]);

  return (
    <div className="theme-installer">
      <h3>Custom Themes</h3>

      {error && <p className="ti-error">{error}</p>}
      {success && <p className="ti-success">{success}</p>}

      {/* Installed custom themes */}
      {customThemes.length > 0 && (
        <div className="ti-list">
          {customThemes.map((entry) => (
            <div key={entry.definition.key} className="ti-item">
              <div className="ti-item-info">
                <span className="ti-item-name">{entry.definition.name}</span>
                <span className="ti-item-meta">
                  {entry.definition.family} / {entry.definition.appearance}
                </span>
              </div>
              <div className="ti-item-actions">
                <button
                  type="button"
                  className="button-small"
                  onClick={() => onPreview(entry.definition.key)}
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={`sp-toggle${entry.metadata.enabled ? ' sp-toggle-on' : ''}`}
                  onClick={() => handleToggle(entry.definition.key, !entry.metadata.enabled)}
                >
                  {entry.metadata.enabled ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  className="button-small button-danger"
                  onClick={() => handleRemove(entry.definition.key)}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {customThemes.length === 0 && !importMode && (
        <p className="ti-empty">No custom themes installed.</p>
      )}

      {/* Import controls */}
      {!importMode && (
        <div className="ti-actions">
          <button type="button" className="button-secondary" onClick={handleFileImport}>
            Import from file
          </button>
          <button type="button" className="button-secondary" onClick={() => setImportMode('url')}>
            Import from URL
          </button>
        </div>
      )}

      {importMode === 'url' && (
        <div className="ti-url-form">
          <input
            className="sp-input"
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com/my-theme.json"
            onKeyDown={(e) => e.key === 'Enter' && handleUrlImport()}
          />
          <div className="ti-url-actions">
            <button type="button" onClick={handleUrlImport}>Import</button>
            <button type="button" className="button-secondary" onClick={() => { setImportMode(null); setUrlInput(''); }}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
