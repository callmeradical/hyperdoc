/**
 * Secure key storage — uses Tauri's encrypted store in native mode,
 * falls back to localStorage in browser/dev mode.
 */

const STORE_NAME = 'rorschach-keys.json';
const FALLBACK_KEY = 'rorschach.secure-keys.v1';

function hasTauri(): boolean {
  return typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
}

async function getTauriStore() {
  const { load } = await import('@tauri-apps/plugin-store');
  return load(STORE_NAME);
}

export async function secureGet(key: string): Promise<string | null> {
  if (hasTauri()) {
    try {
      const store = await getTauriStore();
      const value = await store.get<string>(key);
      return value ?? null;
    } catch {
      // fall through to localStorage
    }
  }

  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed[key] ?? null;
  } catch {
    return null;
  }
}

export async function secureSet(key: string, value: string): Promise<void> {
  if (hasTauri()) {
    try {
      const store = await getTauriStore();
      await store.set(key, value);
      return;
    } catch {
      // fall through to localStorage
    }
  }

  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[key] = value;
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(parsed));
  } catch {
    // ignore
  }
}

export async function secureDelete(key: string): Promise<void> {
  if (hasTauri()) {
    try {
      const store = await getTauriStore();
      await store.delete(key);
      return;
    } catch {
      // fall through
    }
  }

  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    delete parsed[key];
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(parsed));
  } catch {
    // ignore
  }
}
