import { registerCategory, registerSetting } from './registry';
import { registerFabAction } from './fab-registry';
import { registerKeybinding } from './keybindings';
import { THEMES, applyTheme, type ThemeRegistry } from '@rorschach/themes';
import type { PluginManager } from '@rorschach/editor/src/plugin-manager';
import { getCoreValue, setCoreValue } from './store';

const DEFAULT_EDITOR_FONT = 'Menlo, monospace';

const PRESET_FONTS = [
  { value: 'Menlo, monospace', label: 'Mono (Menlo)' },
  { value: 'Inter, -apple-system, sans-serif', label: 'Sans (Inter)' },
  { value: 'Georgia, serif', label: 'Serif (Georgia)' },
  { value: '-apple-system, system-ui, sans-serif', label: 'System UI' },
];

let _systemFontOptions: { value: string; label: string }[] | null = null;

async function loadSystemFonts(): Promise<{ value: string; label: string }[]> {
  if (_systemFontOptions) return _systemFontOptions;

  const presets = [...PRESET_FONTS];

  try {
    if ('queryLocalFonts' in window) {
      const fonts = await (window as unknown as { queryLocalFonts(): Promise<{ family: string }[]> }).queryLocalFonts();
      const families = new Set<string>();
      const presetValues = new Set(PRESET_FONTS.map((p) => p.value));
      for (const font of fonts) {
        if (font.family && !families.has(font.family)) {
          families.add(font.family);
        }
      }
      const sorted = Array.from(families).sort((a, b) => a.localeCompare(b));
      const systemOptions = sorted
        .filter((f) => !presetValues.has(f))
        .map((f) => ({ value: `"${f}"`, label: f }));
      _systemFontOptions = [...presets, ...systemOptions];
      return _systemFontOptions;
    }
  } catch {
    // Permission denied or API unavailable
  }

  _systemFontOptions = presets;
  return _systemFontOptions;
}

// ── Side-effect helpers ──

function applyEditorFont(family: string): void {
  document.documentElement.style.setProperty('--hd-font-editor', family);
}

function applyEditorFontSize(size: number): void {
  document.documentElement.style.setProperty('--hd-font-size-editor', `${size}px`);
}

export interface BuiltinSettingsBindings {
  getFontSize(): number;
  setFontSize(size: number): void;
  themeRegistry?: ThemeRegistry;
  pluginManager?: PluginManager;
}

export function registerBuiltinSettings(bindings: BuiltinSettingsBindings): void {
  // Apply persisted values on startup
  const savedTheme = getCoreValue('theme') || 'rorschach-dark';
  applyTheme(savedTheme);

  const savedFont = getCoreValue('editor.font') || DEFAULT_EDITOR_FONT;
  applyEditorFont(savedFont);

  const savedSize = getCoreValue('editor.fontSize');
  if (savedSize) applyEditorFontSize(Number(savedSize));

  // ── Categories ──
  registerCategory({ id: 'appearance', label: 'Appearance', icon: '\uD83C\uDFA8', order: 1 });
  registerCategory({ id: 'editor', label: 'Editor', icon: '\u270E', order: 2 });
  registerCategory({ id: 'publishing', label: 'Publishing', icon: '\uD83D\uDE80', order: 3 });
  registerCategory({ id: 'keybindings', label: 'Keybindings', icon: '\u2328', order: 4 });
  // NOTE: 'ai' category is registered by the AI Assistant plugin (ai-assistant-plugin.ts)

  // ── Core: Appearance ──

  const themeOptions = bindings.themeRegistry
    ? bindings.themeRegistry.getAllThemes().map((t) => ({ value: t.key, label: t.name }))
    : THEMES.map((t) => ({ value: t.key, label: t.name }));

  registerSetting({
    id: 'appearance.theme',
    label: 'Theme',
    description: 'Choose a color theme',
    category: 'appearance',
    type: 'select',
    options: themeOptions,
    getValue: () => getCoreValue('theme') || 'rorschach-dark',
    setValue: (v) => { setCoreValue('theme', v); applyTheme(v, { registry: bindings.themeRegistry }); }
  });

  // ── Core: Editor ──

  registerSetting({
    id: 'editor.fontFamily',
    label: 'Font',
    description: 'Typeface for the document editor, TOC, and gates',
    category: 'editor',
    type: 'select',
    options: PRESET_FONTS,
    loadOptions: loadSystemFonts,
    getValue: () => getCoreValue('editor.font') || DEFAULT_EDITOR_FONT,
    setValue: (v) => { setCoreValue('editor.font', v); applyEditorFont(v); }
  });

  registerSetting({
    id: 'editor.fontSize',
    label: 'Text Size',
    description: 'TOC and gates scale proportionally',
    category: 'editor',
    type: 'stepper',
    getValue: () => getCoreValue('editor.fontSize') || String(bindings.getFontSize()),
    setValue: (v) => {
      setCoreValue('editor.fontSize', v);
      bindings.setFontSize(Number(v));
    }
  });

  // ── Core: Publishing ──

  registerSetting({
    id: 'publishing.target',
    label: 'Target Repository',
    description: 'Git repository path where published documents are committed',
    category: 'publishing',
    type: 'text',
    placeholder: '/path/to/target-repo',
    getValue: () => getCoreValue('publishing.target'),
    setValue: (v) => setCoreValue('publishing.target', v)
  });

  // ── Keybindings ──

  registerKeybinding({ id: 'new-doc', label: 'New document', keys: 'Cmd+N', category: 'Documents' });
  registerKeybinding({ id: 'new-project', label: 'New project', keys: 'Cmd+Shift+N', category: 'Documents' });
  registerKeybinding({ id: 'delete-doc', label: 'Delete document', keys: 'Cmd+Delete', category: 'Documents' });
  registerKeybinding({ id: 'save', label: 'Save document', keys: 'Cmd+S', category: 'Documents' });
  registerKeybinding({ id: 'settings', label: 'Open settings', keys: 'Cmd+,', category: 'Navigation' });
  registerKeybinding({ id: 'keybindings', label: 'Show keyboard shortcuts', keys: 'Cmd+?', category: 'Navigation' });
  registerKeybinding({ id: 'font-up', label: 'Increase font size', keys: 'Cmd+Plus', category: 'Editor' });
  registerKeybinding({ id: 'font-down', label: 'Decrease font size', keys: 'Cmd+Minus', category: 'Editor' });
  registerKeybinding({ id: 'font-reset', label: 'Reset font size', keys: 'Cmd+0', category: 'Editor' });
  registerKeybinding({ id: 'select-all', label: 'Select all (editor)', keys: 'Cmd+A', category: 'Editor' });
  registerKeybinding({ id: 'dismiss', label: 'Close / dismiss', keys: 'Esc', category: 'Navigation' });

  // ── Plugins ──

  if (bindings.pluginManager) {
    registerCategory({ id: 'plugins', label: 'Plugins', icon: '\uD83E\uDDE9', order: 5 });

    for (const plugin of bindings.pluginManager.getPluginInfo()) {
      registerSetting({
        id: `plugins.${plugin.name}.enabled`,
        label: plugin.name,
        description: plugin.description,
        category: 'plugins',
        type: 'toggle',
        getValue: () => {
          const info = bindings.pluginManager!.getPluginInfo().find((p) => p.name === plugin.name);
          return info?.enabled ? 'true' : 'false';
        },
        setValue: (v) => bindings.pluginManager!.setPluginEnabled(plugin.name, v === 'true'),
      });
    }
  }

  // ── FAB actions ──

  registerFabAction({ id: 'publish', label: 'Publish', icon: '\u25B2', order: 1, accent: true, handler: () => {} });
  // NOTE: 'ai-assistant' FAB action is registered by the AI Assistant plugin
  registerFabAction({ id: 'export-pdf', label: 'Export PDF', icon: '\uD83D\uDCC4', order: 4, handler: () => {} });
  registerFabAction({ id: 'version-history', label: 'Version History', icon: '\uD83D\uDD51', order: 5, handler: () => {} });
}
