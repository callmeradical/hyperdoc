import type { RepoInfo } from './gitClient';

export interface RepoRegistryEntry {
  id: string;
  rootPath: string;
  label: string;
  source: 'local' | 'clone' | 'managed';
  remoteUrl: string | null;
}

export interface PublishConfig {
  targetRepoPath: string;
}

export interface ProjectPublishConfig {
  targetRepoPath: string;
  subfolder: string;
}

export type ProjectPublishConfigMap = Record<string, ProjectPublishConfig>;

export interface PublishRecord {
  publishedAt: number;
  commitHash: string;
}

export type PublishStatusMap = Record<string, PublishRecord>;
export type RepoThemeOverrides = Record<string, string>;
export type RepoEditorModeOverrides = Record<string, string>;

const REPO_REGISTRY_KEY = 'rorschach.repo-registry.v1';
const REPO_THEME_OVERRIDES_KEY = 'rorschach.repo-theme-overrides.v1';
const REPO_EDITOR_MODE_OVERRIDES_KEY = 'rorschach.repo-editor-mode-overrides.v1';
const PUBLISH_CONFIG_KEY = 'rorschach.publish-config.v1';
const PROJECT_PUBLISH_CONFIG_KEY = 'rorschach.project-publish-config.v1';
const PUBLISH_STATUS_KEY = 'rorschach.publish-status.v1';

// ── Repo registry ──

export function readRepoRegistry(): RepoRegistryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REPO_REGISTRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RepoRegistryEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) =>
      entry &&
      typeof entry.id === 'string' &&
      typeof entry.rootPath === 'string' &&
      typeof entry.label === 'string' &&
      (entry.source === 'local' || entry.source === 'clone' || entry.source === 'managed')
    );
  } catch {
    return [];
  }
}

export function writeRepoRegistry(entries: RepoRegistryEntry[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(REPO_REGISTRY_KEY, JSON.stringify(entries));
}

// ── Publishing ──

export function readPublishConfig(): PublishConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PUBLISH_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.targetRepoPath === 'string') {
      return { targetRepoPath: parsed.targetRepoPath };
    }
    return null;
  } catch {
    return null;
  }
}

export function writePublishConfig(config: PublishConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUBLISH_CONFIG_KEY, JSON.stringify(config));
}

export function readPublishStatus(): PublishStatusMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PUBLISH_STATUS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: PublishStatusMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        value &&
        typeof value === 'object' &&
        typeof (value as PublishRecord).publishedAt === 'number' &&
        typeof (value as PublishRecord).commitHash === 'string'
      ) {
        result[key] = value as PublishRecord;
      }
    }
    return result;
  } catch {
    return {};
  }
}

// ── Per-project publish config ──

export function readProjectPublishConfigs(): ProjectPublishConfigMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROJECT_PUBLISH_CONFIG_KEY);
    if (!raw) {
      // Migrate from global config if it exists
      const globalConfig = readPublishConfig();
      if (globalConfig) {
        return { _default: { targetRepoPath: globalConfig.targetRepoPath, subfolder: 'docs/' } };
      }
      return {};
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: ProjectPublishConfigMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        value &&
        typeof value === 'object' &&
        typeof (value as ProjectPublishConfig).targetRepoPath === 'string' &&
        typeof (value as ProjectPublishConfig).subfolder === 'string'
      ) {
        result[key] = value as ProjectPublishConfig;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function writeProjectPublishConfigs(configs: ProjectPublishConfigMap): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PROJECT_PUBLISH_CONFIG_KEY, JSON.stringify(configs));
}

export function writePublishStatus(status: PublishStatusMap): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUBLISH_STATUS_KEY, JSON.stringify(status));
}

// ── Theme overrides ──

export function readRepoThemeOverrides(): RepoThemeOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REPO_THEME_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const sanitized: RepoThemeOverrides = {};
    Object.entries(parsed).forEach(([repoId, themeKey]) => {
      if (typeof repoId === 'string' && typeof themeKey === 'string') {
        sanitized[repoId] = themeKey;
      }
    });
    return sanitized;
  } catch {
    return {};
  }
}

export function writeRepoThemeOverrides(overrides: RepoThemeOverrides): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(REPO_THEME_OVERRIDES_KEY, JSON.stringify(overrides));
}

// ── Editor mode overrides ──

export function readRepoEditorModeOverrides(): RepoEditorModeOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REPO_EDITOR_MODE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const sanitized: RepoEditorModeOverrides = {};
    Object.entries(parsed).forEach(([repoId, mode]) => {
      if (typeof repoId === 'string') {
        sanitized[repoId] = String(mode);
      }
    });
    return sanitized;
  } catch {
    return {};
  }
}

export function writeRepoEditorModeOverrides(overrides: RepoEditorModeOverrides): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(REPO_EDITOR_MODE_OVERRIDES_KEY, JSON.stringify(overrides));
}

// ── Repo helpers ──

export function generateRepoId(rootPath: string): string {
  let hash = 0;
  const seed = `${rootPath}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
  for (const character of seed) {
    hash = (hash << 5) - hash + character.charCodeAt(0);
    hash |= 0;
  }
  return `repo-${Math.abs(hash).toString(36)}`;
}

export function inferRepoLabel(rootPath: string): string {
  const normalized = rootPath.replace(/\\/g, '/').replace(/\/$/, '');
  const pieces = normalized.split('/').filter((segment) => segment.length > 0);
  if (pieces.length === 0) return rootPath;
  return pieces[pieces.length - 1];
}

export function findEntryByRootPath(entries: RepoRegistryEntry[], rootPath: string): RepoRegistryEntry | null {
  return entries.find((entry) => entry.rootPath === rootPath) ?? null;
}

export function upsertRepoEntry(
  entries: RepoRegistryEntry[],
  repo: RepoInfo,
  source: RepoRegistryEntry['source'],
  remoteUrl: string | null
): { updatedEntries: RepoRegistryEntry[]; selectedEntry: RepoRegistryEntry } {
  const existingEntry = findEntryByRootPath(entries, repo.rootPath);

  if (existingEntry) {
    const selectedEntry: RepoRegistryEntry = { ...existingEntry, source, remoteUrl };
    const updatedEntries = entries.map((entry) =>
      entry.id === existingEntry.id ? selectedEntry : entry
    );
    return { updatedEntries, selectedEntry };
  }

  const selectedEntry: RepoRegistryEntry = {
    id: generateRepoId(repo.rootPath),
    rootPath: repo.rootPath,
    label: inferRepoLabel(repo.rootPath),
    source,
    remoteUrl
  };

  return { updatedEntries: [...entries, selectedEntry], selectedEntry };
}
