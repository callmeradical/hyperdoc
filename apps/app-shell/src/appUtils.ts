import type { MarkdownEditorViewState } from '@rorschach/editor';
import { homeDir } from '@tauri-apps/api/path';
import type { RepoStatusResponse } from './gitClient';

const STORE_DIR_NAME = '.rorschach';
const FALLBACK_STORE_PATH = '/.rorschach';

export const EDITOR_FONT_SIZES = [14, 16, 17, 18, 20, 22, 24];
export const DEFAULT_EDITOR_FONT_SIZE = 17;

export const DEFAULT_AUTO_COMMIT_CONFIG = {
  enabled: false,
  debounceMs: 500,
  messageTemplate: 'Auto-save {{file_path}} at {{timestamp}}'
};

export async function resolveStorePath(): Promise<string> {
  try {
    const home = await homeDir();
    const separator = home.endsWith('/') || home.endsWith('\\') ? '' : '/';
    return `${home}${separator}${STORE_DIR_NAME}`;
  } catch {
    return FALLBACK_STORE_PATH;
  }
}

export function readCollabEndpoint(): string {
  const endpoint = (globalThis as { __RORSCHACH_COLLAB_URL__?: unknown }).__RORSCHACH_COLLAB_URL__;
  if (typeof endpoint === 'string') return endpoint.trim();
  return '';
}

export function initialPathname(): string {
  if (typeof window === 'undefined') return '/welcome';
  return window.location.pathname || '/welcome';
}

export function readSystemDarkPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function summarizeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function sameEditorViewState(
  left: MarkdownEditorViewState | null,
  right: MarkdownEditorViewState | null
): boolean {
  if (!left || !right) return left === right;
  return (
    left.visual.selectionStart === right.visual.selectionStart &&
    left.visual.selectionEnd === right.visual.selectionEnd &&
    left.visual.scrollTop === right.visual.scrollTop &&
    left.source.selectionStart === right.source.selectionStart &&
    left.source.selectionEnd === right.source.selectionEnd &&
    left.source.scrollTop === right.source.scrollTop
  );
}

export function defaultEditorViewState(): MarkdownEditorViewState {
  return {
    visual: { selectionStart: 1, selectionEnd: 1, scrollTop: 0 },
    source: { selectionStart: 0, selectionEnd: 0, scrollTop: 0 }
  };
}

export function describeActiveFileState(status: RepoStatusResponse | null, filePath: string | null): string {
  if (!filePath) return 'No file selected';
  if (!status) return 'Status unavailable';
  const entry = status.entries.find((candidate) => candidate.path === filePath);
  if (!entry) return 'clean';
  return entry.states.join(', ');
}

export function shouldUseTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

export async function notifyUser(message: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission === 'granted') {
    new window.Notification('rorschach.md', { body: message });
    return;
  }
  if (window.Notification.permission !== 'default') return;
  const permission = await window.Notification.requestPermission();
  if (permission === 'granted') {
    new window.Notification('rorschach.md', { body: message });
  }
}
