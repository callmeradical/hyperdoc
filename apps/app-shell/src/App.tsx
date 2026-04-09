import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MarkdownEditorViewState,
  MarkdownImageFileInsertRequest,
  MarkdownImageFileInsertResult
} from '@hyperdoc/editor';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  applyTheme,
  getDefaultThemeKey,
  getThemeByKey,
  SAFE_DEFAULT_THEME_KEY,
  THEMES
} from '@hyperdoc/themes';
import { EditorPane } from './components/EditorPane';
import { BranchSwitcher } from './components/BranchSwitcher';
import { CommitList } from './components/CommitList';
import { DiffViewer } from './components/DiffViewer';
import { CollaborationSession } from './components/CollaborationSession';
import { SidebarFileTree } from './components/SidebarFileTree';
import { StatusBar } from './components/StatusBar';
import { TabBar } from './components/TabBar';
import {
  createWorkspaceTabState,
  getDirtyTabPaths,
  markTabMarkdown,
  markTabSaved,
  moveTabByStep,
  type WorkspaceTabState
} from './workspaceTabs';
import {
  EDITOR_MODE_LABELS,
  EDITOR_MODE_OPTIONS,
  resolveEditorModePreference
} from './editorModes';
import {
  CommitLogEntry,
  ExportFormat,
  FileDiffResponse,
  gitClient,
  isNonGitError,
  RepoBranch,
  RepoInfo,
  RepoStatusResponse
} from './gitClient';
import { planImageAsset } from './mediaAssets';

type Route =
  | {
      kind: 'welcome';
    }
  | {
      kind: 'workspace';
      repoId: string;
      filePath: string | null;
    }
  | {
      kind: 'settings';
      repoId: string;
    }
  | {
      kind: 'history';
      repoId: string;
      filePath: string;
    }
  | {
      kind: 'collab';
      roomId: string;
    };

interface RepoRegistryEntry {
  id: string;
  rootPath: string;
  label: string;
  source: 'local' | 'clone' | 'managed';
  remoteUrl: string | null;
}

interface RepoFilesState {
  isLoading: boolean;
  files: string[];
  errorMessage: string | null;
}

interface InitPrompt {
  path: string;
  details: string;
}

interface BranchPanelState {
  isLoading: boolean;
  isPushing: boolean;
  isPulling: boolean;
  branches: RepoBranch[];
  errorMessage: string | null;
  draftBranchName: string;
}

interface FileHistoryState {
  isLoading: boolean;
  commits: CommitLogEntry[];
  errorMessage: string | null;
  selectedCommitHash: string | null;
  diff: FileDiffResponse | null;
  diffIsLoading: boolean;
  diffErrorMessage: string | null;
}

type RepoThemeOverrides = Record<string, string>;
type RepoEditorModeOverrides = Record<string, string>;
type DirtyCloseDecision = 'save' | 'discard' | 'cancel';

interface DirtyClosePromptState {
  isOpen: boolean;
  dirtyTabs: string[];
}

interface ExportState {
  isExporting: boolean;
  format: ExportFormat | null;
  progress: number;
  message: string | null;
  isError: boolean;
}

interface MenuActionPayload {
  action?: string;
}

const REPO_REGISTRY_KEY = 'hyperdoc.repo-registry.v1';
const REPO_THEME_OVERRIDES_KEY = 'hyperdoc.repo-theme-overrides.v1';
const REPO_EDITOR_MODE_OVERRIDES_KEY = 'hyperdoc.repo-editor-mode-overrides.v1';

const DEFAULT_AUTO_COMMIT_CONFIG = {
  enabled: false,
  debounceMs: 500,
  messageTemplate: 'Auto-save {{file_path}} at {{timestamp}}'
};

function readCollabEndpoint(): string {
  const endpoint = (globalThis as { __HYPERDOC_COLLAB_URL__?: unknown }).__HYPERDOC_COLLAB_URL__;
  if (typeof endpoint === 'string') {
    return endpoint.trim();
  }

  return '';
}

function initialPathname(): string {
  if (typeof window === 'undefined') {
    return '/welcome';
  }

  return window.location.pathname || '/welcome';
}

function decodeRouteSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function decodeFilePath(encodedPath: string): string {
  return encodedPath
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => decodeRouteSegment(segment))
    .join('/');
}

function encodeFilePath(filePath: string): string {
  return filePath
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function parseRoute(pathname: string): Route {
  if (pathname === '/welcome' || pathname === '/') {
    return { kind: 'welcome' };
  }

  const collabMatch = pathname.match(/^\/collab\/([^/]+)$/);
  if (collabMatch) {
    return {
      kind: 'collab',
      roomId: decodeRouteSegment(collabMatch[1])
    };
  }

  const settingsMatch = pathname.match(/^\/repo\/([^/]+)\/settings$/);
  if (settingsMatch) {
    return {
      kind: 'settings',
      repoId: decodeRouteSegment(settingsMatch[1])
    };
  }

  const historyMatch = pathname.match(/^\/repo\/([^/]+)\/history\/(.+)$/);
  if (historyMatch) {
    return {
      kind: 'history',
      repoId: decodeRouteSegment(historyMatch[1]),
      filePath: decodeFilePath(historyMatch[2])
    };
  }

  const workspaceMatch = pathname.match(/^\/repo\/([^/]+)\/file(?:\/(.*))?$/);
  if (workspaceMatch) {
    const repoId = decodeRouteSegment(workspaceMatch[1]);
    const filePath = workspaceMatch[2] ? decodeFilePath(workspaceMatch[2]) : null;
    return {
      kind: 'workspace',
      repoId,
      filePath
    };
  }

  return { kind: 'welcome' };
}

function buildWorkspacePath(repoId: string, filePath: string | null): string {
  const encodedRepoId = encodeURIComponent(repoId);
  if (!filePath) {
    return `/repo/${encodedRepoId}/file`;
  }

  return `/repo/${encodedRepoId}/file/${encodeFilePath(filePath)}`;
}

function buildSettingsPath(repoId: string): string {
  return `/repo/${encodeURIComponent(repoId)}/settings`;
}

function buildHistoryPath(repoId: string, filePath: string): string {
  return `/repo/${encodeURIComponent(repoId)}/history/${encodeFilePath(filePath)}`;
}

function buildCollabPath(roomId: string): string {
  return `/collab/${encodeURIComponent(roomId)}`;
}

function normalizeInputPath(value: string): string {
  return value.trim();
}

function readRepoRegistry(): RepoRegistryEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(REPO_REGISTRY_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as RepoRegistryEntry[];
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((entry) => {
      return (
        entry &&
        typeof entry.id === 'string' &&
        typeof entry.rootPath === 'string' &&
        typeof entry.label === 'string' &&
        (entry.source === 'local' || entry.source === 'clone' || entry.source === 'managed')
      );
    });
  } catch {
    return [];
  }
}

function writeRepoRegistry(entries: RepoRegistryEntry[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(REPO_REGISTRY_KEY, JSON.stringify(entries));
}

function readRepoThemeOverrides(): RepoThemeOverrides {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(REPO_THEME_OVERRIDES_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }

    const sanitizedOverrides: RepoThemeOverrides = {};
    Object.entries(parsed).forEach(([repoId, themeKey]) => {
      if (typeof repoId !== 'string' || typeof themeKey !== 'string') {
        return;
      }

      sanitizedOverrides[repoId] = themeKey;
    });

    return sanitizedOverrides;
  } catch {
    return {};
  }
}

function writeRepoThemeOverrides(overrides: RepoThemeOverrides): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(REPO_THEME_OVERRIDES_KEY, JSON.stringify(overrides));
}

function readRepoEditorModeOverrides(): RepoEditorModeOverrides {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(REPO_EDITOR_MODE_OVERRIDES_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }

    const sanitizedOverrides: RepoEditorModeOverrides = {};
    Object.entries(parsed).forEach(([repoId, mode]) => {
      if (typeof repoId !== 'string') {
        return;
      }

      sanitizedOverrides[repoId] = String(mode);
    });

    return sanitizedOverrides;
  } catch {
    return {};
  }
}

function writeRepoEditorModeOverrides(overrides: RepoEditorModeOverrides): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(REPO_EDITOR_MODE_OVERRIDES_KEY, JSON.stringify(overrides));
}

function readSystemDarkPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function generateRepoId(rootPath: string): string {
  let hash = 0;
  const seed = `${rootPath}:${Date.now()}:${Math.random().toString(16).slice(2)}`;
  for (const character of seed) {
    hash = (hash << 5) - hash + character.charCodeAt(0);
    hash |= 0;
  }

  return `repo-${Math.abs(hash).toString(36)}`;
}

function inferRepoLabel(rootPath: string): string {
  const normalized = rootPath.replace(/\\/g, '/').replace(/\/$/, '');
  const pieces = normalized.split('/').filter((segment) => segment.length > 0);
  if (pieces.length === 0) {
    return rootPath;
  }

  return pieces[pieces.length - 1];
}

function findEntryByRootPath(entries: RepoRegistryEntry[], rootPath: string): RepoRegistryEntry | null {
  return entries.find((entry) => entry.rootPath === rootPath) ?? null;
}

function upsertRepoEntry(
  entries: RepoRegistryEntry[],
  repo: RepoInfo,
  source: RepoRegistryEntry['source'],
  remoteUrl: string | null
): { updatedEntries: RepoRegistryEntry[]; selectedEntry: RepoRegistryEntry } {
  const existingEntry = findEntryByRootPath(entries, repo.rootPath);

  if (existingEntry) {
    const selectedEntry: RepoRegistryEntry = {
      ...existingEntry,
      source,
      remoteUrl
    };

    const updatedEntries = entries.map((entry) =>
      entry.id === existingEntry.id ? selectedEntry : entry
    );

    return {
      updatedEntries,
      selectedEntry
    };
  }

  const selectedEntry: RepoRegistryEntry = {
    id: generateRepoId(repo.rootPath),
    rootPath: repo.rootPath,
    label: inferRepoLabel(repo.rootPath),
    source,
    remoteUrl
  };

  return {
    updatedEntries: [...entries, selectedEntry],
    selectedEntry
  };
}

function buildSeedReadme(source: RepoRegistryEntry['source'], remoteUrl: string | null): string {
  if (source === 'clone') {
    return `# Cloned Repository\n\nRemote: ${remoteUrl ?? 'unknown'}\n\nThis workspace was prepared by Hyperdoc.`;
  }

  if (source === 'managed') {
    return '# Managed Hyperdoc Repository\n\nThis repository was created from the welcome flow.';
  }

  return '# Hyperdoc Repository';
}

function buildSeedSpec(source: RepoRegistryEntry['source'], remoteUrl: string | null): string {
  if (source === 'clone') {
    return `# Specification\n\nSource remote: ${remoteUrl ?? 'unknown'}\n\n- [ ] Review imported project context\n- [ ] Update goals\n`;
  }

  if (source === 'managed') {
    return '# Specification\n\n## Problem\nDescribe what this repository should solve.\n';
  }

  return '# Specification';
}

function summarizeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sameEditorViewState(
  left: MarkdownEditorViewState | null,
  right: MarkdownEditorViewState | null
): boolean {
  if (!left || !right) {
    return left === right;
  }

  return (
    left.visual.selectionStart === right.visual.selectionStart &&
    left.visual.selectionEnd === right.visual.selectionEnd &&
    left.visual.scrollTop === right.visual.scrollTop &&
    left.source.selectionStart === right.source.selectionStart &&
    left.source.selectionEnd === right.source.selectionEnd &&
    left.source.scrollTop === right.source.scrollTop
  );
}

function defaultEditorViewState(): MarkdownEditorViewState {
  return {
    visual: {
      selectionStart: 1,
      selectionEnd: 1,
      scrollTop: 0
    },
    source: {
      selectionStart: 0,
      selectionEnd: 0,
      scrollTop: 0
    }
  };
}

function describeActiveFileState(status: RepoStatusResponse | null, filePath: string | null): string {
  if (!filePath) {
    return 'No file selected';
  }

  if (!status) {
    return 'Status unavailable';
  }

  const entry = status.entries.find((candidate) => candidate.path === filePath);
  if (!entry) {
    return 'clean';
  }

  return entry.states.join(', ');
}

function shouldUseTauriRuntime(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

async function notifyUser(message: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }

  if (window.Notification.permission === 'granted') {
    new window.Notification('Hyperdoc', { body: message });
    return;
  }

  if (window.Notification.permission !== 'default') {
    return;
  }

  const permission = await window.Notification.requestPermission();
  if (permission === 'granted') {
    new window.Notification('Hyperdoc', { body: message });
  }
}

export function App() {
  const [pathname, setPathname] = useState(initialPathname);
  const route = useMemo(() => parseRoute(pathname), [pathname]);

  const [repoRegistry, setRepoRegistry] = useState<RepoRegistryEntry[]>(readRepoRegistry);
  const [repoThemeOverrides, setRepoThemeOverrides] = useState<RepoThemeOverrides>(
    readRepoThemeOverrides
  );
  const [repoEditorModeOverrides, setRepoEditorModeOverrides] = useState<RepoEditorModeOverrides>(
    readRepoEditorModeOverrides
  );
  const [prefersDarkMode, setPrefersDarkMode] = useState(readSystemDarkPreference);
  const [themePreviewKey, setThemePreviewKey] = useState<string | null>(null);

  const [openLocalPath, setOpenLocalPath] = useState('/demo/hyperdoc');
  const [cloneRemoteUrl, setCloneRemoteUrl] = useState('https://example.com/hyperdoc.git');
  const [cloneDestinationPath, setCloneDestinationPath] = useState('/demo/cloned-hyperdoc');
  const [managedPath, setManagedPath] = useState('/demo/managed-hyperdoc');
  const [collabRoomId, setCollabRoomId] = useState('shared-room');
  const [welcomeBusyAction, setWelcomeBusyAction] = useState<string | null>(null);
  const [welcomeErrorMessage, setWelcomeErrorMessage] = useState<string | null>(null);
  const [initPrompt, setInitPrompt] = useState<InitPrompt | null>(null);

  const [repoFilesState, setRepoFilesState] = useState<RepoFilesState>({
    isLoading: false,
    files: [],
    errorMessage: null
  });
  const [repoStatus, setRepoStatus] = useState<RepoStatusResponse | null>(null);
  const [tabOrder, setTabOrder] = useState<string[]>([]);
  const [tabs, setTabs] = useState<Record<string, WorkspaceTabState>>({});
  const [closedTabs, setClosedTabs] = useState<Record<string, WorkspaceTabState>>({});
  const [dirtyClosePromptState, setDirtyClosePromptState] = useState<DirtyClosePromptState>({
    isOpen: false,
    dirtyTabs: []
  });
  const [isCompactWorkspaceLayout, setIsCompactWorkspaceLayout] = useState(false);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [branchPanelState, setBranchPanelState] = useState<BranchPanelState>({
    isLoading: false,
    isPushing: false,
    isPulling: false,
    branches: [],
    errorMessage: null,
    draftBranchName: 'draft/spec-v2'
  });
  const [fileHistoryState, setFileHistoryState] = useState<FileHistoryState>({
    isLoading: false,
    commits: [],
    errorMessage: null,
    selectedCommitHash: null,
    diff: null,
    diffIsLoading: false,
    diffErrorMessage: null
  });
  const [manualCommitMessage, setManualCommitMessage] = useState('Update workspace changes');
  const [isCommitting, setIsCommitting] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({
    isExporting: false,
    format: null,
    progress: 0,
    message: null,
    isError: false
  });
  const [lastAction, setLastAction] = useState<string | null>(null);
  const tabsRef = useRef(tabs);
  const tabOrderRef = useRef(tabOrder);
  const activeRepoRef = useRef<RepoRegistryEntry | null>(null);
  const closeDecisionResolverRef = useRef<((decision: DirtyCloseDecision) => void) | null>(null);
  const bypassNextCloseRequestRef = useRef(false);

  const activeRepo =
    route.kind === 'workspace' || route.kind === 'settings' || route.kind === 'history'
      ? repoRegistry.find((entry) => entry.id === route.repoId) ?? null
      : null;
  const activeFilePath = route.kind === 'workspace' ? route.filePath : null;
  const historyFilePath = route.kind === 'history' ? route.filePath : null;
  const settingsRepoId = route.kind === 'settings' ? route.repoId : null;
  const dirtyTabPaths = useMemo(() => getDirtyTabPaths(tabOrder, tabs), [tabOrder, tabs]);

  const systemThemeKey = useMemo(() => getDefaultThemeKey(prefersDarkMode), [prefersDarkMode]);
  const collabEndpoint = useMemo(() => readCollabEndpoint(), []);
  const activeRepoThemeOverride = activeRepo ? repoThemeOverrides[activeRepo.id] ?? null : null;
  const activeRepoEditorModeRaw = activeRepo ? repoEditorModeOverrides[activeRepo.id] : undefined;
  const activeEditorModePreference = useMemo(
    () => resolveEditorModePreference(activeRepoEditorModeRaw),
    [activeRepoEditorModeRaw]
  );
  const activeEditorMode = activeEditorModePreference.mode;
  const themeKeyToApply = themePreviewKey ?? activeRepoThemeOverride ?? systemThemeKey;
  const activeTheme =
    getThemeByKey(themeKeyToApply) ?? getThemeByKey(SAFE_DEFAULT_THEME_KEY) ?? THEMES[0];

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  useEffect(() => {
    tabOrderRef.current = tabOrder;
  }, [tabOrder]);

  useEffect(() => {
    activeRepoRef.current = activeRepo;
  }, [activeRepo]);

  const navigate = useCallback((nextPathname: string, replace = false) => {
    if (typeof window !== 'undefined') {
      if (replace) {
        window.history.replaceState(null, '', nextPathname);
      } else {
        window.history.pushState(null, '', nextPathname);
      }
    }

    setPathname(nextPathname);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const onPopstate = () => {
      setPathname(window.location.pathname || '/welcome');
    };

    window.addEventListener('popstate', onPopstate);
    return () => window.removeEventListener('popstate', onPopstate);
  }, []);

  useEffect(() => {
    if (pathname === '/') {
      navigate('/welcome', true);
    }
  }, [pathname, navigate]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setPrefersDarkMode(mediaQuery.matches);

    const handleMediaQueryChange = (event: MediaQueryListEvent) => {
      setPrefersDarkMode(event.matches);
    };

    mediaQuery.addEventListener('change', handleMediaQueryChange);
    return () => mediaQuery.removeEventListener('change', handleMediaQueryChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(max-width: 760px)');
    const applyLayoutMode = (matches: boolean) => {
      setIsCompactWorkspaceLayout(matches);
      if (!matches) {
        setIsSidebarVisible(true);
      }
    };

    applyLayoutMode(mediaQuery.matches);

    const handleMediaQueryChange = (event: MediaQueryListEvent) => {
      applyLayoutMode(event.matches);
    };

    mediaQuery.addEventListener('change', handleMediaQueryChange);
    return () => mediaQuery.removeEventListener('change', handleMediaQueryChange);
  }, []);

  useEffect(() => {
    applyTheme(themeKeyToApply);
  }, [themeKeyToApply]);

  useEffect(() => {
    if (route.kind !== 'settings') {
      setThemePreviewKey(null);
      return;
    }

    setThemePreviewKey(null);
  }, [route.kind, settingsRepoId]);

  const registerRepo = useCallback(
    (repo: RepoInfo, source: RepoRegistryEntry['source'], remoteUrl: string | null) => {
      const { updatedEntries, selectedEntry } = upsertRepoEntry(
        repoRegistry,
        repo,
        source,
        remoteUrl
      );
      setRepoRegistry(updatedEntries);
      writeRepoRegistry(updatedEntries);
      return selectedEntry;
    },
    [repoRegistry]
  );

  const refreshRepoFiles = useCallback(async (repoPath: string) => {
    setRepoFilesState((current) => ({
      ...current,
      isLoading: true,
      errorMessage: null
    }));

    try {
      const files = await gitClient.repoFiles(repoPath);
      setRepoFilesState({
        isLoading: false,
        files,
        errorMessage: null
      });
    } catch (error) {
      setRepoFilesState({
        isLoading: false,
        files: [],
        errorMessage: summarizeError(error)
      });
    }
  }, []);

  const refreshRepoStatus = useCallback(async (repoPath: string) => {
    try {
      const nextStatus = await gitClient.repoStatus(repoPath);
      setRepoStatus(nextStatus);
    } catch (error) {
      setLastAction(`Status refresh failed: ${summarizeError(error)}`);
    }
  }, []);

  const refreshBranches = useCallback(async (repoPath: string) => {
    setBranchPanelState((current) => ({
      ...current,
      isLoading: true,
      errorMessage: null
    }));

    try {
      const branches = await gitClient.repoBranchList(repoPath);
      setBranchPanelState((current) => ({
        ...current,
        isLoading: false,
        branches,
        errorMessage: null
      }));
    } catch (error) {
      setBranchPanelState((current) => ({
        ...current,
        isLoading: false,
        branches: [],
        errorMessage: summarizeError(error)
      }));
    }
  }, []);

  const loadTab = useCallback(async (repoPath: string, filePath: string) => {
    setTabs((currentTabs) => {
      const currentTab = currentTabs[filePath];
      return {
        ...currentTabs,
        [filePath]: {
          isLoading: true,
          isSaving: false,
          markdown: currentTab?.markdown ?? '',
          savedMarkdown: currentTab?.savedMarkdown ?? '',
          isDirty: currentTab?.isDirty ?? false,
          errorMessage: null,
          viewState: currentTab?.viewState ?? null
        }
      };
    });

    try {
      const response = await gitClient.fileRead(repoPath, filePath);
      const loadedTab = createWorkspaceTabState(response.contents);
      setTabs((currentTabs) => {
        const currentTab = currentTabs[filePath];
        return {
          ...currentTabs,
          [filePath]: {
            ...loadedTab,
            viewState: currentTab?.viewState ?? null
          }
        };
      });
    } catch (error) {
      setTabs((currentTabs) => ({
        ...currentTabs,
        [filePath]: {
          isLoading: false,
          isSaving: false,
          markdown: currentTabs[filePath]?.markdown ?? '',
          savedMarkdown: currentTabs[filePath]?.savedMarkdown ?? '',
          isDirty: currentTabs[filePath]?.isDirty ?? false,
          errorMessage: `Unable to open ${filePath}: ${summarizeError(error)}`,
          viewState: currentTabs[filePath]?.viewState ?? null
        }
      }));
    }
  }, []);

  const loadFileHistory = useCallback(
    async (repoPath: string, filePath: string, preferredCommitHash: string | null = null) => {
      setFileHistoryState((current) => ({
        ...current,
        isLoading: true,
        errorMessage: null
      }));

      try {
        const commits = await gitClient.repoFileLog(repoPath, filePath, 100);
        const nextSelectedCommitHash =
          preferredCommitHash && commits.some((entry) => entry.hash === preferredCommitHash)
            ? preferredCommitHash
            : commits[0]?.hash ?? null;

        setFileHistoryState((current) => ({
          ...current,
          isLoading: false,
          commits,
          errorMessage: null,
          selectedCommitHash: nextSelectedCommitHash,
          diff: nextSelectedCommitHash === current.selectedCommitHash ? current.diff : null,
          diffErrorMessage: null
        }));
      } catch (error) {
        setFileHistoryState((current) => ({
          ...current,
          isLoading: false,
          commits: [],
          errorMessage: summarizeError(error),
          selectedCommitHash: null,
          diff: null,
          diffErrorMessage: null
        }));
      }
    },
    []
  );

  const seedRepoFiles = useCallback(
    async (repoPath: string, source: RepoRegistryEntry['source'], remoteUrl: string | null) => {
      const existingFiles = await gitClient.repoFiles(repoPath);

      if (!existingFiles.includes('README.md')) {
        await gitClient.fileWrite(
          repoPath,
          'README.md',
          `${buildSeedReadme(source, remoteUrl)}\n`,
          DEFAULT_AUTO_COMMIT_CONFIG
        );
      }

      if (!existingFiles.includes('docs/spec.md')) {
        await gitClient.fileWrite(
          repoPath,
          'docs/spec.md',
          `${buildSeedSpec(source, remoteUrl)}\n`,
          DEFAULT_AUTO_COMMIT_CONFIG
        );
      }
    },
    []
  );

  useEffect(() => {
    if (!activeRepo || (route.kind !== 'workspace' && route.kind !== 'settings' && route.kind !== 'history')) {
      setRepoFilesState({
        isLoading: false,
        files: [],
        errorMessage: null
      });
      setRepoStatus(null);
      setTabOrder([]);
      setTabs({});
      setClosedTabs({});
      setBranchPanelState({
        isLoading: false,
        isPushing: false,
        isPulling: false,
        branches: [],
        errorMessage: null,
        draftBranchName: 'draft/spec-v2'
      });
      setFileHistoryState({
        isLoading: false,
        commits: [],
        errorMessage: null,
        selectedCommitHash: null,
        diff: null,
        diffIsLoading: false,
        diffErrorMessage: null
      });
      setManualCommitMessage('Update workspace changes');
      setIsCommitting(false);
      setDirtyClosePromptState({
        isOpen: false,
        dirtyTabs: []
      });
      setExportState({
        isExporting: false,
        format: null,
        progress: 0,
        message: null,
        isError: false
      });
      setIsSidebarVisible(true);
      setLastAction(null);
      return;
    }

    if (route.kind === 'settings') {
      return;
    }

    setRepoFilesState({
      isLoading: true,
      files: [],
      errorMessage: null
    });
    setRepoStatus(null);
    setTabOrder([]);
    setTabs({});
    setClosedTabs({});
    setIsSidebarVisible(true);
    setLastAction(`Opened ${activeRepo.label}`);

    let cancelled = false;

    Promise.all([gitClient.repoFiles(activeRepo.rootPath), gitClient.repoStatus(activeRepo.rootPath)])
      .then(([files, status]) => {
        if (cancelled) {
          return;
        }

        setRepoFilesState({
          isLoading: false,
          files,
          errorMessage: null
        });
        setRepoStatus(status);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        setRepoFilesState({
          isLoading: false,
          files: [],
          errorMessage: summarizeError(error)
        });
      });

    return () => {
      cancelled = true;
    };
  }, [activeRepo, route.kind]);

  useEffect(() => {
    if (!activeRepo || route.kind !== 'workspace' || !activeFilePath) {
      return;
    }

    setTabOrder((currentTabOrder) =>
      currentTabOrder.includes(activeFilePath)
        ? currentTabOrder
        : [...currentTabOrder, activeFilePath]
    );

    const openTab = tabs[activeFilePath];
    if (openTab) {
      return;
    }

    const recentlyClosedTab = closedTabs[activeFilePath];
    if (recentlyClosedTab) {
      setTabs((currentTabs) => {
        if (currentTabs[activeFilePath]) {
          return currentTabs;
        }

        return {
          ...currentTabs,
          [activeFilePath]: recentlyClosedTab
        };
      });
      setClosedTabs((currentTabs) => {
        if (!currentTabs[activeFilePath]) {
          return currentTabs;
        }

        const nextTabs = { ...currentTabs };
        delete nextTabs[activeFilePath];
        return nextTabs;
      });
      return;
    }

    void loadTab(activeRepo.rootPath, activeFilePath);
  }, [activeFilePath, activeRepo, closedTabs, loadTab, route.kind, tabs]);

  useEffect(() => {
    if (!activeRepo) {
      return;
    }

    if (route.kind !== 'workspace' && route.kind !== 'history' && route.kind !== 'settings') {
      return;
    }

    void refreshBranches(activeRepo.rootPath);
  }, [activeRepo, refreshBranches, route.kind]);

  useEffect(() => {
    if (!activeRepo || route.kind !== 'history') {
      setFileHistoryState({
        isLoading: false,
        commits: [],
        errorMessage: null,
        selectedCommitHash: null,
        diff: null,
        diffIsLoading: false,
        diffErrorMessage: null
      });
      return;
    }

    void loadFileHistory(activeRepo.rootPath, route.filePath);
  }, [activeRepo, loadFileHistory, route]);

  useEffect(() => {
    if (!activeRepo || route.kind !== 'history') {
      return;
    }

    const selectedCommitHash = fileHistoryState.selectedCommitHash;
    if (!selectedCommitHash) {
      setFileHistoryState((current) => ({
        ...current,
        diff: null,
        diffIsLoading: false,
        diffErrorMessage: null
      }));
      return;
    }

    setFileHistoryState((current) => ({
      ...current,
      diffIsLoading: true,
      diffErrorMessage: null
    }));

    gitClient
      .repoFileDiff(activeRepo.rootPath, route.filePath, selectedCommitHash)
      .then((diff) => {
        setFileHistoryState((current) => ({
          ...current,
          diff,
          diffIsLoading: false,
          diffErrorMessage: null
        }));
      })
      .catch((error) => {
        setFileHistoryState((current) => ({
          ...current,
          diff: null,
          diffIsLoading: false,
          diffErrorMessage: summarizeError(error)
        }));
      });
  }, [activeRepo, fileHistoryState.selectedCommitHash, route]);

  const openWorkspaceRepo = useCallback(
    (repo: RepoInfo, source: RepoRegistryEntry['source'], remoteUrl: string | null) => {
      const selectedEntry = registerRepo(repo, source, remoteUrl);
      if (!selectedEntry) {
        return;
      }

      navigate(buildWorkspacePath(selectedEntry.id, null));
    },
    [navigate, registerRepo]
  );

  const handleOpenLocalRepo = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setWelcomeErrorMessage(null);

      const path = normalizeInputPath(openLocalPath);
      if (!path) {
        setWelcomeErrorMessage('Provide a folder path before opening a repository.');
        return;
      }

      setWelcomeBusyAction('open-local');

      try {
        const repo = await gitClient.repoOpen(path);
        setInitPrompt(null);
        openWorkspaceRepo(repo, 'local', null);
      } catch (error) {
        if (isNonGitError(error)) {
          setInitPrompt({
            path,
            details: summarizeError(error)
          });
        } else {
          setWelcomeErrorMessage(`Unable to open repository: ${summarizeError(error)}`);
        }
      } finally {
        setWelcomeBusyAction(null);
      }
    },
    [openLocalPath, openWorkspaceRepo]
  );

  const handleInitializeFromPrompt = useCallback(async () => {
    if (!initPrompt) {
      return;
    }

    setWelcomeBusyAction('init-from-dialog');
    setWelcomeErrorMessage(null);

    try {
      const repo = await gitClient.repoInit(initPrompt.path);
      await seedRepoFiles(repo.rootPath, 'managed', null);
      setInitPrompt(null);
      openWorkspaceRepo(repo, 'managed', null);
    } catch (error) {
      setWelcomeErrorMessage(`Unable to initialize repository: ${summarizeError(error)}`);
    } finally {
      setWelcomeBusyAction(null);
    }
  }, [initPrompt, openWorkspaceRepo, seedRepoFiles]);

  const handleCloneRepo = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setWelcomeErrorMessage(null);

      const remoteUrl = cloneRemoteUrl.trim();
      const destinationPath = normalizeInputPath(cloneDestinationPath);

      if (!remoteUrl || !destinationPath) {
        setWelcomeErrorMessage('Provide both remote URL and destination path for clone.');
        return;
      }

      setWelcomeBusyAction('clone');

      try {
        const repo = await gitClient.repoClone(remoteUrl, destinationPath);
        openWorkspaceRepo(repo, 'clone', remoteUrl);
      } catch (error) {
        setWelcomeErrorMessage(`Clone setup failed: ${summarizeError(error)}`);
      } finally {
        setWelcomeBusyAction(null);
      }
    },
    [cloneDestinationPath, cloneRemoteUrl, openWorkspaceRepo]
  );

  const handleCreateManagedRepo = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setWelcomeErrorMessage(null);

      const path = normalizeInputPath(managedPath);
      if (!path) {
        setWelcomeErrorMessage('Provide a destination path for the managed repository.');
        return;
      }

      setWelcomeBusyAction('managed');

      try {
        const repo = await gitClient.repoInit(path);
        await seedRepoFiles(repo.rootPath, 'managed', null);
        openWorkspaceRepo(repo, 'managed', null);
      } catch (error) {
        setWelcomeErrorMessage(`Managed repository creation failed: ${summarizeError(error)}`);
      } finally {
        setWelcomeBusyAction(null);
      }
    },
    [managedPath, openWorkspaceRepo, seedRepoFiles]
  );

  const handleOpenCollabSession = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setWelcomeErrorMessage(null);

      const normalizedRoomId = collabRoomId.trim();
      if (!normalizedRoomId) {
        setWelcomeErrorMessage('Provide a collaboration room id before joining.');
        return;
      }

      navigate(buildCollabPath(normalizedRoomId));
    },
    [collabRoomId, navigate]
  );

  const syncTabViewStateFromDom = useCallback((filePath: string | null) => {
    if (!filePath || typeof document === 'undefined') {
      return;
    }

    const sourceTextarea = document.querySelector('textarea.hyperdoc-editor-source');
    const visualScrollContainer = document.querySelector('.hyperdoc-editor-scroll-container');

    setTabs((currentTabs) => {
      const currentTab = currentTabs[filePath];
      if (!currentTab) {
        return currentTabs;
      }

      const currentViewState = currentTab.viewState ?? defaultEditorViewState();
      const nextViewState: MarkdownEditorViewState = {
        visual: {
          ...currentViewState.visual
        },
        source: {
          ...currentViewState.source
        }
      };

      if (sourceTextarea instanceof HTMLTextAreaElement) {
        nextViewState.source = {
          selectionStart: sourceTextarea.selectionStart,
          selectionEnd: sourceTextarea.selectionEnd,
          scrollTop: sourceTextarea.scrollTop
        };
      } else if (visualScrollContainer instanceof HTMLElement) {
        nextViewState.visual = {
          ...nextViewState.visual,
          scrollTop: visualScrollContainer.scrollTop
        };
      }

      if (sameEditorViewState(currentTab.viewState, nextViewState)) {
        return currentTabs;
      }

      return {
        ...currentTabs,
        [filePath]: {
          ...currentTab,
          viewState: nextViewState
        }
      };
    });
  }, []);

  const handleSelectFile = useCallback(
    (filePath: string) => {
      if (!activeRepo) {
        return;
      }

      syncTabViewStateFromDom(activeFilePath);

      if (isCompactWorkspaceLayout) {
        setIsSidebarVisible(false);
      }

      navigate(buildWorkspacePath(activeRepo.id, filePath));
    },
    [activeFilePath, activeRepo, isCompactWorkspaceLayout, navigate, syncTabViewStateFromDom]
  );

  const handleSelectTab = useCallback(
    (filePath: string) => {
      if (!activeRepo) {
        return;
      }

      syncTabViewStateFromDom(activeFilePath);

      if (isCompactWorkspaceLayout) {
        setIsSidebarVisible(false);
      }

      navigate(buildWorkspacePath(activeRepo.id, filePath));
    },
    [activeFilePath, activeRepo, isCompactWorkspaceLayout, navigate, syncTabViewStateFromDom]
  );

  const handleCloseTab = useCallback(
    (filePath: string) => {
      if (!activeRepo) {
        return;
      }

      syncTabViewStateFromDom(activeFilePath);

      const closingTab = tabs[filePath];
      if (closingTab) {
        setClosedTabs((currentTabs) => ({
          ...currentTabs,
          [filePath]: closingTab
        }));
      }

      setTabs((currentTabs) => {
        const nextTabs = { ...currentTabs };
        delete nextTabs[filePath];
        return nextTabs;
      });

      setTabOrder((currentTabOrder) => {
        const nextTabOrder = currentTabOrder.filter((candidate) => candidate !== filePath);

        if (activeFilePath === filePath) {
          const nextActiveFile = nextTabOrder[nextTabOrder.length - 1] ?? null;
          navigate(buildWorkspacePath(activeRepo.id, nextActiveFile), true);
        }

        return nextTabOrder;
      });
    },
    [activeFilePath, activeRepo, navigate, syncTabViewStateFromDom, tabs]
  );

  const handleMoveTab = useCallback((filePath: string, direction: 'left' | 'right') => {
    setTabOrder((currentTabOrder) => moveTabByStep(currentTabOrder, filePath, direction));
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarVisible((currentValue) => !currentValue);
  }, []);

  const handleOpenSettings = useCallback(() => {
    if (!activeRepo) {
      return;
    }

    navigate(buildSettingsPath(activeRepo.id));
  }, [activeRepo, navigate]);

  const handleOpenHistory = useCallback(() => {
    if (!activeRepo || !activeFilePath) {
      return;
    }

    navigate(buildHistoryPath(activeRepo.id, activeFilePath));
  }, [activeFilePath, activeRepo, navigate]);

  const handleOpenCollabFromWorkspace = useCallback(() => {
    if (!activeRepo) {
      return;
    }

    const roomId = activeFilePath ? `${activeRepo.id}:${activeFilePath}` : `${activeRepo.id}:workspace`;
    navigate(buildCollabPath(roomId));
  }, [activeFilePath, activeRepo, navigate]);

  const handleHistoryCommitSelection = useCallback((commitHash: string) => {
    setFileHistoryState((current) => ({
      ...current,
      selectedCommitHash: commitHash,
      diff: null,
      diffErrorMessage: null
    }));
  }, []);

  const handleBranchDraftChange = useCallback((nextValue: string) => {
    setBranchPanelState((current) => ({
      ...current,
      draftBranchName: nextValue
    }));
  }, []);

  const handleCreateBranch = useCallback(async () => {
    if (!activeRepo) {
      return;
    }

    const branchName = branchPanelState.draftBranchName.trim();
    if (!branchName) {
      setBranchPanelState((current) => ({
        ...current,
        errorMessage: 'Branch name cannot be empty.'
      }));
      return;
    }

    setBranchPanelState((current) => ({
      ...current,
      isLoading: true,
      errorMessage: null
    }));

    try {
      await gitClient.repoBranchCreate(activeRepo.rootPath, branchName, true);
      await Promise.all([
        refreshBranches(activeRepo.rootPath),
        refreshRepoStatus(activeRepo.rootPath),
        refreshRepoFiles(activeRepo.rootPath)
      ]);

      if (route.kind === 'workspace' && activeFilePath) {
        const tab = tabsRef.current[activeFilePath];
        if (!tab?.isDirty) {
          await loadTab(activeRepo.rootPath, activeFilePath);
        }
      }

      if (route.kind === 'history' && historyFilePath) {
        await loadFileHistory(activeRepo.rootPath, historyFilePath);
      }

      setLastAction(`Switched to branch ${branchName}`);
    } catch (error) {
      setBranchPanelState((current) => ({
        ...current,
        isLoading: false,
        errorMessage: summarizeError(error)
      }));
    }
  }, [
    activeFilePath,
    activeRepo,
    branchPanelState.draftBranchName,
    historyFilePath,
    loadFileHistory,
    loadTab,
    refreshBranches,
    refreshRepoFiles,
    refreshRepoStatus,
    route.kind
  ]);

  const handleSwitchBranch = useCallback(
    async (branchName: string) => {
      if (!activeRepo) {
        return;
      }

      setBranchPanelState((current) => ({
        ...current,
        isLoading: true,
        errorMessage: null
      }));

      try {
        await gitClient.repoBranchSwitch(activeRepo.rootPath, branchName);
        await Promise.all([
          refreshBranches(activeRepo.rootPath),
          refreshRepoStatus(activeRepo.rootPath),
          refreshRepoFiles(activeRepo.rootPath)
        ]);

        if (route.kind === 'workspace' && activeFilePath) {
          const tab = tabsRef.current[activeFilePath];
          if (!tab?.isDirty) {
            await loadTab(activeRepo.rootPath, activeFilePath);
          }
        }

        if (route.kind === 'history' && historyFilePath) {
          await loadFileHistory(activeRepo.rootPath, historyFilePath);
        }

        setLastAction(`Switched to branch ${branchName}`);
      } catch (error) {
        setBranchPanelState((current) => ({
          ...current,
          isLoading: false,
          errorMessage: summarizeError(error)
        }));
      }
    },
    [
      activeFilePath,
      activeRepo,
      historyFilePath,
      loadFileHistory,
      loadTab,
      refreshBranches,
      refreshRepoFiles,
      refreshRepoStatus,
      route.kind
    ]
  );

  const handlePull = useCallback(async () => {
    if (!activeRepo) {
      return;
    }

    setBranchPanelState((current) => ({
      ...current,
      isPulling: true,
      errorMessage: null
    }));

    try {
      const response = await gitClient.repoPull(activeRepo.rootPath);
      await Promise.all([
        refreshRepoStatus(activeRepo.rootPath),
        refreshRepoFiles(activeRepo.rootPath),
        refreshBranches(activeRepo.rootPath)
      ]);

      if (route.kind === 'workspace' && activeFilePath) {
        const tab = tabsRef.current[activeFilePath];
        if (!tab?.isDirty) {
          await loadTab(activeRepo.rootPath, activeFilePath);
        }
      }

      if (route.kind === 'history' && historyFilePath) {
        await loadFileHistory(activeRepo.rootPath, historyFilePath);
      }

      setLastAction(`Pull (${response.branch}): ${response.message}`);
      setBranchPanelState((current) => ({
        ...current,
        isPulling: false
      }));
    } catch (error) {
      setBranchPanelState((current) => ({
        ...current,
        isPulling: false,
        errorMessage: summarizeError(error)
      }));
    }
  }, [
    activeFilePath,
    activeRepo,
    historyFilePath,
    loadFileHistory,
    loadTab,
    refreshBranches,
    refreshRepoFiles,
    refreshRepoStatus,
    route.kind
  ]);

  const handlePush = useCallback(async () => {
    if (!activeRepo) {
      return;
    }

    setBranchPanelState((current) => ({
      ...current,
      isPushing: true,
      errorMessage: null
    }));

    try {
      const response = await gitClient.repoPush(activeRepo.rootPath);
      if (response.status === 'rejected_non_fast_forward') {
        setBranchPanelState((current) => ({
          ...current,
          isPushing: false,
          errorMessage: response.remediation ?? response.message
        }));
        setLastAction(response.message);
        return;
      }

      setLastAction(`Push (${response.branch}): ${response.message}`);
      setBranchPanelState((current) => ({
        ...current,
        isPushing: false
      }));
    } catch (error) {
      setBranchPanelState((current) => ({
        ...current,
        isPushing: false,
        errorMessage: summarizeError(error)
      }));
    }
  }, [activeRepo]);

  const handleCommit = useCallback(async () => {
    if (!activeRepo) {
      return;
    }

    const normalizedMessage = manualCommitMessage.trim();
    if (!normalizedMessage) {
      setLastAction('Commit message cannot be empty.');
      return;
    }

    setIsCommitting(true);
    try {
      const commit = await gitClient.repoCommit(activeRepo.rootPath, normalizedMessage);
      await Promise.all([
        refreshRepoStatus(activeRepo.rootPath),
        refreshRepoFiles(activeRepo.rootPath),
        refreshBranches(activeRepo.rootPath)
      ]);

      if (route.kind === 'history' && historyFilePath) {
        await loadFileHistory(activeRepo.rootPath, historyFilePath, commit.hash);
      }

      setLastAction(`Committed ${commit.hash.slice(0, 8)}: ${commit.message}`);
    } catch (error) {
      setLastAction(`Commit failed: ${summarizeError(error)}`);
    } finally {
      setIsCommitting(false);
    }
  }, [
    activeRepo,
    historyFilePath,
    loadFileHistory,
    manualCommitMessage,
    refreshBranches,
    refreshRepoFiles,
    refreshRepoStatus,
    route.kind
  ]);

  const handlePreviewThemeSelection = useCallback((themeKey: string) => {
    setThemePreviewKey(themeKey);
    const nextTheme = getThemeByKey(themeKey);
    if (nextTheme) {
      setLastAction(`Previewing ${nextTheme.name}`);
    }
  }, []);

  const handleSaveThemeSelection = useCallback(() => {
    if (!activeRepo || !themePreviewKey) {
      return;
    }

    const resolvedTheme = applyTheme(themePreviewKey, { target: null });

    setRepoThemeOverrides((currentOverrides) => {
      const nextOverrides = {
        ...currentOverrides,
        [activeRepo.id]: resolvedTheme.key
      };
      writeRepoThemeOverrides(nextOverrides);
      return nextOverrides;
    });

    setThemePreviewKey(null);
    setLastAction(`Theme set to ${resolvedTheme.name}`);
  }, [activeRepo, themePreviewKey]);

  const handleUseSystemTheme = useCallback(() => {
    if (!activeRepo) {
      return;
    }

    setRepoThemeOverrides((currentOverrides) => {
      const nextOverrides = { ...currentOverrides };
      delete nextOverrides[activeRepo.id];
      writeRepoThemeOverrides(nextOverrides);
      return nextOverrides;
    });

    setThemePreviewKey(null);
    const resolvedSystemTheme = getThemeByKey(systemThemeKey) ?? getThemeByKey(SAFE_DEFAULT_THEME_KEY);
    setLastAction(`Theme reset to system default (${resolvedSystemTheme?.name ?? systemThemeKey})`);
  }, [activeRepo, systemThemeKey]);

  const handleSelectEditorMode = useCallback(
    (mode: (typeof EDITOR_MODE_OPTIONS)[number]['value']) => {
      if (!activeRepo) {
        return;
      }

      setRepoEditorModeOverrides((currentOverrides) => {
        const nextOverrides = {
          ...currentOverrides,
          [activeRepo.id]: mode
        };
        writeRepoEditorModeOverrides(nextOverrides);
        return nextOverrides;
      });

      setLastAction(`Editor mode set to ${EDITOR_MODE_LABELS[mode]}`);
    },
    [activeRepo]
  );

  const handleEditorMarkdownChange = useCallback(
    (markdown: string) => {
      if (!activeFilePath) {
        return;
      }

      setTabs((currentTabs) => {
        const currentTab = currentTabs[activeFilePath];
        if (!currentTab || currentTab.markdown === markdown) {
          return currentTabs;
        }

        return {
          ...currentTabs,
          [activeFilePath]: markTabMarkdown(currentTab, markdown)
        };
      });
    },
    [activeFilePath]
  );

  const handleEditorViewStateChange = useCallback(
    (viewState: MarkdownEditorViewState) => {
      if (!activeFilePath) {
        return;
      }

      setTabs((currentTabs) => {
        const currentTab = currentTabs[activeFilePath];
        if (!currentTab || sameEditorViewState(currentTab.viewState, viewState)) {
          return currentTabs;
        }

        return {
          ...currentTabs,
          [activeFilePath]: {
            ...currentTab,
            viewState
          }
        };
      });
    },
    [activeFilePath]
  );

  const saveTabMarkdown = useCallback(
    async (repoPath: string, filePath: string, markdown: string, refreshAfterSave = true): Promise<boolean> => {
      setTabs((currentTabs) => {
        const currentTab = currentTabs[filePath];
        if (!currentTab) {
          return currentTabs;
        }

        return {
          ...currentTabs,
          [filePath]: {
            ...currentTab,
            isSaving: true,
            errorMessage: null
          }
        };
      });

      try {
        const writeResponse = await gitClient.fileWrite(
          repoPath,
          filePath,
          markdown,
          DEFAULT_AUTO_COMMIT_CONFIG
        );

        setTabs((currentTabs) => {
          const currentTab = currentTabs[filePath];
          if (!currentTab) {
            return currentTabs;
          }

          return {
            ...currentTabs,
            [filePath]: markTabSaved(
              {
                ...currentTab,
                isLoading: false
              },
              markdown
            )
          };
        });

        setLastAction(`Saved ${writeResponse.path} (${writeResponse.bytesWritten} bytes)`);

        if (refreshAfterSave) {
          await Promise.all([refreshRepoStatus(repoPath), refreshRepoFiles(repoPath)]);
        }

        return true;
      } catch (error) {
        setTabs((currentTabs) => {
          const currentTab = currentTabs[filePath];
          if (!currentTab) {
            return currentTabs;
          }

          return {
            ...currentTabs,
            [filePath]: {
              ...currentTab,
              isSaving: false,
              errorMessage: summarizeError(error)
            }
          };
        });

        setLastAction(`Save failed for ${filePath}: ${summarizeError(error)}`);
        return false;
      }
    },
    [refreshRepoFiles, refreshRepoStatus]
  );

  const handleImageFileInsert = useCallback(
    async (
      request: MarkdownImageFileInsertRequest
    ): Promise<MarkdownImageFileInsertResult> => {
      if (!activeRepo || !activeFilePath) {
        return {
          status: 'rejected',
          message: 'Select an active file before inserting an image.'
        };
      }

      try {
        const bytes = new Uint8Array(await request.file.arrayBuffer());
        const assetPlan = planImageAsset({
          documentPath: activeFilePath,
          fileName: request.file.name,
          mimeType: request.file.type,
          bytes
        });

        if (assetPlan.status === 'rejected') {
          return assetPlan;
        }

        await gitClient.fileWriteBinary(
          activeRepo.rootPath,
          assetPlan.repoAssetPath,
          bytes,
          DEFAULT_AUTO_COMMIT_CONFIG
        );

        setLastAction(`Inserted image ${assetPlan.markdownPath} via ${request.source}`);

        await Promise.all([
          refreshRepoStatus(activeRepo.rootPath),
          refreshRepoFiles(activeRepo.rootPath)
        ]);

        return {
          status: 'inserted',
          markdownPath: assetPlan.markdownPath,
          altText: assetPlan.altText
        };
      } catch (error) {
        return {
          status: 'rejected',
          message: `Unable to insert image: ${summarizeError(error)}`
        };
      }
    },
    [activeFilePath, activeRepo, refreshRepoFiles, refreshRepoStatus]
  );

  const handleSave = useCallback(
    async (markdown: string) => {
      if (!activeRepo || !activeFilePath) {
        return;
      }

      await saveTabMarkdown(activeRepo.rootPath, activeFilePath, markdown, true);
    },
    [activeFilePath, activeRepo, saveTabMarkdown]
  );

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (!activeRepo || !activeFilePath) {
        setExportState({
          isExporting: false,
          format,
          progress: 0,
          message: 'Select an active markdown file before exporting.',
          isError: true
        });
        return;
      }

      const activeTabForExport = tabs[activeFilePath];
      if (!activeTabForExport) {
        setExportState({
          isExporting: false,
          format,
          progress: 0,
          message: `Unable to export ${activeFilePath} because it is not loaded yet.`,
          isError: true
        });
        return;
      }

      setExportState({
        isExporting: true,
        format,
        progress: 8,
        message: `Opening destination picker for ${format.toUpperCase()} export...`,
        isError: false
      });

      const progressTimer = globalThis.setInterval(() => {
        setExportState((current) => {
          if (!current.isExporting) {
            return current;
          }

          return {
            ...current,
            progress: Math.min(current.progress + 12, 84)
          };
        });
      }, 180);

      try {
        const response = await gitClient.exportDocument(
          activeTabForExport.markdown,
          activeFilePath,
          format
        );

        globalThis.clearInterval(progressTimer);

        if (response.cancelled) {
          const cancelledMessage = `Cancelled ${format.toUpperCase()} export for ${activeFilePath}.`;
          setExportState({
            isExporting: false,
            format,
            progress: 0,
            message: cancelledMessage,
            isError: false
          });
          setLastAction(cancelledMessage);
          return;
        }

        const destinationPath = response.path ?? `${activeFilePath}.${format}`;
        const completionMessage = `Exported ${activeFilePath} to ${format.toUpperCase()} (${response.bytesWritten} bytes) at ${destinationPath}`;
        setExportState({
          isExporting: false,
          format,
          progress: 100,
          message: completionMessage,
          isError: false
        });
        setLastAction(completionMessage);
        void notifyUser(completionMessage);
      } catch (error) {
        globalThis.clearInterval(progressTimer);
        const message = `Export failed: ${summarizeError(error)}`;
        setExportState({
          isExporting: false,
          format,
          progress: 0,
          message,
          isError: true
        });
        setLastAction(message);
      }
    },
    [activeFilePath, activeRepo, tabs]
  );

  const handleCheckForUpdates = useCallback(async () => {
    try {
      const message = await gitClient.checkForUpdates();
      setLastAction(message);
      setExportState((current) => ({
        ...current,
        message,
        isError: false
      }));
      void notifyUser(message);
    } catch (error) {
      const message = `Update check failed: ${summarizeError(error)}`;
      setLastAction(message);
      setExportState((current) => ({
        ...current,
        message,
        isError: true
      }));
    }
  }, []);

  const requestDirtyCloseDecision = useCallback((dirtyTabs: string[]): Promise<DirtyCloseDecision> => {
    setDirtyClosePromptState({
      isOpen: true,
      dirtyTabs
    });

    return new Promise<DirtyCloseDecision>((resolve) => {
      closeDecisionResolverRef.current = resolve;
    });
  }, []);

  const resolveDirtyCloseDecision = useCallback((decision: DirtyCloseDecision) => {
    setDirtyClosePromptState({
      isOpen: false,
      dirtyTabs: []
    });
    const resolver = closeDecisionResolverRef.current;
    closeDecisionResolverRef.current = null;
    resolver?.(decision);
  }, []);

  const saveDirtyTabs = useCallback(
    async (dirtyPaths: string[]): Promise<boolean> => {
      const repo = activeRepoRef.current;
      if (!repo) {
        return false;
      }

      for (const filePath of dirtyPaths) {
        const currentTab = tabsRef.current[filePath];
        if (!currentTab || !currentTab.isDirty) {
          continue;
        }

        const saved = await saveTabMarkdown(repo.rootPath, filePath, currentTab.markdown, false);
        if (!saved) {
          return false;
        }
      }

      await Promise.all([refreshRepoStatus(repo.rootPath), refreshRepoFiles(repo.rootPath)]);
      return true;
    },
    [refreshRepoFiles, refreshRepoStatus, saveTabMarkdown]
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (getDirtyTabPaths(tabOrderRef.current, tabsRef.current).length === 0) {
        return;
      }

      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    let unlistenCloseRequest: (() => void) | null = null;

    const registerCloseRequestListener = async () => {
      try {
        const appWindow = getCurrentWindow();
        unlistenCloseRequest = await appWindow.onCloseRequested(async (event) => {
          if (bypassNextCloseRequestRef.current) {
            bypassNextCloseRequestRef.current = false;
            return;
          }

          const dirtyPaths = getDirtyTabPaths(tabOrderRef.current, tabsRef.current);
          if (dirtyPaths.length === 0) {
            return;
          }

          event.preventDefault();
          const decision = await requestDirtyCloseDecision(dirtyPaths);
          if (decision === 'cancel') {
            return;
          }

          if (decision === 'save') {
            const saved = await saveDirtyTabs(dirtyPaths);
            if (!saved) {
              return;
            }
          }

          bypassNextCloseRequestRef.current = true;
          await appWindow.close();
        });
      } catch {
        // Ignore in non-Tauri runtime.
      }
    };

    void registerCloseRequestListener();

    return () => {
      if (unlistenCloseRequest) {
        unlistenCloseRequest();
      }
      closeDecisionResolverRef.current = null;
    };
  }, [requestDirtyCloseDecision, saveDirtyTabs]);

  useEffect(() => {
    if (!shouldUseTauriRuntime()) {
      return;
    }

    let unlistenMenuEvents: (() => void) | null = null;

    void listen<MenuActionPayload>('hyperdoc://menu', (event) => {
      const action = event.payload?.action ?? '';
      if (action === 'export-html') {
        void handleExport('html');
        return;
      }

      if (action === 'export-pdf') {
        void handleExport('pdf');
        return;
      }

      if (action === 'check-updates') {
        void handleCheckForUpdates();
      }
    })
      .then((unlisten) => {
        unlistenMenuEvents = unlisten;
      })
      .catch(() => {
        // Ignore in non-Tauri runtime.
      });

    return () => {
      if (unlistenMenuEvents) {
        unlistenMenuEvents();
      }
    };
  }, [handleCheckForUpdates, handleExport]);

  if (route.kind === 'welcome') {
    return (
      <main className="welcome-layout">
        <header className="welcome-header">
          <h1>Hyperdoc</h1>
          <p>Open a git repository or create a managed workspace to start editing markdown files.</p>
        </header>

        <section className="welcome-grid">
          <form className="welcome-card" onSubmit={handleOpenLocalRepo}>
            <h2>Open Local Repo</h2>
            <p>Open an existing git repository from your machine.</p>
            <label htmlFor="open-local-path">Repository path</label>
            <input
              id="open-local-path"
              type="text"
              value={openLocalPath}
              onChange={(event) => setOpenLocalPath(event.target.value)}
              placeholder="/path/to/repository"
            />
            <button type="submit" disabled={welcomeBusyAction !== null}>
              {welcomeBusyAction === 'open-local' ? 'Opening...' : 'Open repository'}
            </button>
          </form>

          <form className="welcome-card" onSubmit={handleCloneRepo}>
            <h2>Clone Repo</h2>
            <p>Prepare a local workspace from a remote repository URL.</p>
            <label htmlFor="clone-remote-url">Remote URL</label>
            <input
              id="clone-remote-url"
              type="text"
              value={cloneRemoteUrl}
              onChange={(event) => setCloneRemoteUrl(event.target.value)}
              placeholder="https://github.com/org/repo.git"
            />
            <label htmlFor="clone-destination-path">Destination path</label>
            <input
              id="clone-destination-path"
              type="text"
              value={cloneDestinationPath}
              onChange={(event) => setCloneDestinationPath(event.target.value)}
              placeholder="/path/to/local/clone"
            />
            <button type="submit" disabled={welcomeBusyAction !== null}>
              {welcomeBusyAction === 'clone' ? 'Preparing...' : 'Clone repository'}
            </button>
          </form>

          <form className="welcome-card" onSubmit={handleCreateManagedRepo}>
            <h2>Create Managed Repo</h2>
            <p>Create a new git repository with starter markdown files.</p>
            <label htmlFor="managed-path">Destination path</label>
            <input
              id="managed-path"
              type="text"
              value={managedPath}
              onChange={(event) => setManagedPath(event.target.value)}
              placeholder="/path/to/new/repository"
            />
            <button type="submit" disabled={welcomeBusyAction !== null}>
              {welcomeBusyAction === 'managed' ? 'Creating...' : 'Create repository'}
            </button>
          </form>

          <form className="welcome-card" onSubmit={handleOpenCollabSession}>
            <h2>Join Collaboration Room</h2>
            <p>Open a shared live editing session at route <code>/collab/:roomId</code>.</p>
            <label htmlFor="collab-room-id">Room id</label>
            <input
              id="collab-room-id"
              type="text"
              value={collabRoomId}
              onChange={(event) => setCollabRoomId(event.target.value)}
              placeholder="shared-room"
            />
            <button type="submit" className="button-secondary">
              Open collaboration
            </button>
          </form>
        </section>

        {welcomeErrorMessage ? <p className="panel-state panel-state-error">{welcomeErrorMessage}</p> : null}

        {initPrompt ? (
          <section className="dialog-surface" role="dialog" aria-modal="true" aria-label="Initialize repository">
            <h2>Folder is not a git repository</h2>
            <p>
              Hyperdoc can only open git repositories. Initialize <code>{initPrompt.path}</code> to continue.
            </p>
            <p className="dialog-details">{initPrompt.details}</p>
            <div className="dialog-actions">
              <button type="button" onClick={handleInitializeFromPrompt} disabled={welcomeBusyAction !== null}>
                {welcomeBusyAction === 'init-from-dialog' ? 'Initializing...' : 'Initialize repository'}
              </button>
              <button
                type="button"
                className="button-secondary"
                onClick={() => setInitPrompt(null)}
                disabled={welcomeBusyAction !== null}
              >
                Cancel
              </button>
            </div>
          </section>
        ) : null}
      </main>
    );
  }

  if (route.kind === 'collab') {
    if (!collabEndpoint) {
      return (
        <main className="welcome-layout">
          <h1>Collaboration endpoint missing</h1>
          <p className="panel-state panel-state-error">
            Missing <code>HYPERDOC_COLLAB_URL</code>. Start dev with{' '}
            <code>HYPERDOC_COLLAB_URL=ws://127.0.0.1:1234 npm run dev</code>.
          </p>
          <button type="button" className="button-secondary" onClick={() => navigate('/welcome', true)}>
            Return to welcome
          </button>
        </main>
      );
    }

    return (
      <CollaborationSession
        roomId={route.roomId}
        collabEndpoint={collabEndpoint}
        onBackToWelcome={() => navigate('/welcome', true)}
      />
    );
  }

  if (!activeRepo) {
    return (
      <main className="welcome-layout">
        <h1>Repository not found</h1>
        <p className="panel-state panel-state-error">
          The requested workspace route does not match a known repository id.
        </p>
        <button type="button" onClick={() => navigate('/welcome', true)}>
          Return to welcome
        </button>
      </main>
    );
  }

  if (route.kind === 'history') {
    return (
      <main className="workspace-layout">
        <header className="workspace-header">
          <div>
            <h1>{activeRepo.label} History</h1>
            <p>{activeRepo.rootPath}</p>
            <p>File: {route.filePath}</p>
          </div>
          <div className="workspace-header-actions">
            <button
              type="button"
              className="button-secondary"
              onClick={() => navigate(buildWorkspacePath(activeRepo.id, route.filePath), true)}
            >
              Back to file
            </button>
            <button type="button" className="button-secondary" onClick={() => navigate('/welcome')}>
              Back to welcome
            </button>
          </div>
        </header>

        <section className="history-layout">
          <BranchSwitcher
            branches={branchPanelState.branches}
            isLoading={branchPanelState.isLoading}
            errorMessage={branchPanelState.errorMessage}
            isPushing={branchPanelState.isPushing}
            isPulling={branchPanelState.isPulling}
            draftBranchName={branchPanelState.draftBranchName}
            onDraftBranchNameChange={handleBranchDraftChange}
            onCreateBranch={handleCreateBranch}
            onSwitchBranch={handleSwitchBranch}
            onRefreshBranches={() => void refreshBranches(activeRepo.rootPath)}
            onPush={() => void handlePush()}
            onPull={() => void handlePull()}
          />

          <CommitList
            commits={fileHistoryState.commits}
            isLoading={fileHistoryState.isLoading}
            errorMessage={fileHistoryState.errorMessage}
            selectedCommitHash={fileHistoryState.selectedCommitHash}
            onSelectCommit={handleHistoryCommitSelection}
          />

          <DiffViewer
            diff={fileHistoryState.diff}
            isLoading={fileHistoryState.diffIsLoading}
            errorMessage={fileHistoryState.diffErrorMessage}
          />
        </section>

        <StatusBar
          repoLabel={activeRepo.label}
          branch={repoStatus?.branch ?? null}
          detachedHead={repoStatus?.detachedHead ?? false}
          hasConflicts={repoStatus?.hasConflicts ?? false}
          changedFiles={repoStatus?.entries.length ?? 0}
          activeFileState={describeActiveFileState(repoStatus, route.filePath)}
          lastAction={lastAction}
        />
      </main>
    );
  }

  if (route.kind === 'settings') {
    const selectedThemeKey = themePreviewKey ?? activeRepoThemeOverride ?? systemThemeKey;
    const selectedTheme =
      getThemeByKey(selectedThemeKey) ?? getThemeByKey(SAFE_DEFAULT_THEME_KEY) ?? THEMES[0];
    const overrideTheme =
      activeRepoThemeOverride !== null ? getThemeByKey(activeRepoThemeOverride) : null;
    const systemTheme =
      getThemeByKey(systemThemeKey) ?? getThemeByKey(SAFE_DEFAULT_THEME_KEY) ?? THEMES[0];

    return (
      <main className="workspace-layout">
        <header className="workspace-header">
          <div>
            <h1>{activeRepo.label} Settings</h1>
            <p>{activeRepo.rootPath}</p>
          </div>
          <div className="workspace-header-actions">
            <button
              type="button"
              className="button-secondary"
              onClick={() => navigate(buildWorkspacePath(activeRepo.id, null), true)}
            >
              Back to workspace
            </button>
            <button type="button" className="button-secondary" onClick={() => navigate('/welcome')}>
              Back to welcome
            </button>
          </div>
        </header>

        <section className="settings-panel" aria-label="Repository settings">
          <h2>Theme</h2>
          <p>
            Hyperdoc follows your OS preference by default. Current system appearance maps to{' '}
            <strong>{systemTheme.name}</strong>.
          </p>

          {themePreviewKey ? (
            <p className="panel-state">
              Previewing <strong>{selectedTheme.name}</strong>. Save to persist this selection for{' '}
              <strong>{activeRepo.label}</strong>.
            </p>
          ) : null}

          {!themePreviewKey && overrideTheme ? (
            <p className="panel-state">
              Persisted override: <strong>{overrideTheme.name}</strong>
            </p>
          ) : null}

          {!themePreviewKey && !overrideTheme ? (
            <p className="panel-state">No repository override is set. Using system default theme.</p>
          ) : null}

          <div className="theme-grid" role="radiogroup" aria-label="Theme presets">
            {THEMES.map((theme) => {
              const selected = selectedTheme.key === theme.key;
              return (
                <label
                  key={theme.key}
                  className={selected ? 'theme-option theme-option-selected' : 'theme-option'}
                >
                  <input
                    type="radio"
                    name="repo-theme"
                    value={theme.key}
                    checked={selected}
                    onChange={() => handlePreviewThemeSelection(theme.key)}
                  />
                  <span className="theme-option-name">{theme.name}</span>
                  <span className="theme-option-key">{theme.key}</span>
                </label>
              );
            })}
          </div>

          <div className="dialog-actions">
            <button type="button" onClick={handleSaveThemeSelection} disabled={themePreviewKey === null}>
              Save theme
            </button>
            <button type="button" className="button-secondary" onClick={handleUseSystemTheme}>
              Use system default
            </button>
          </div>

          <h2>Editing Mode</h2>
          <p>Choose the default editing workflow for this repository.</p>

          {activeEditorModePreference.invalidValue ? (
            <p className="panel-state panel-state-error">
              Unsupported persisted editing mode value <code>{activeEditorModePreference.invalidValue}</code>{' '}
              was found. Hyperdoc defaulted to <strong>Visual</strong>.
            </p>
          ) : null}

          <div className="mode-toggle-group" role="radiogroup" aria-label="Repository editing mode">
            {EDITOR_MODE_OPTIONS.map((modeOption) => {
              const selected = activeEditorMode === modeOption.value;
              return (
                <button
                  key={modeOption.value}
                  type="button"
                  className={selected ? 'mode-toggle mode-toggle-active' : 'mode-toggle'}
                  aria-pressed={selected}
                  onClick={() => handleSelectEditorMode(modeOption.value)}
                  title={modeOption.description}
                >
                  {modeOption.label}
                </button>
              );
            })}
          </div>

          <p className="panel-state">
            Active mode: <strong>{EDITOR_MODE_LABELS[activeEditorMode]}</strong>
          </p>
        </section>
      </main>
    );
  }

  const activeTab = activeFilePath ? tabs[activeFilePath] ?? null : null;

  const workspaceTabs = tabOrder.map((path) => {
    const tab = tabs[path];
    return {
      path,
      isActive: activeFilePath === path,
      isLoading: tab?.isLoading ?? false,
      hasError: Boolean(tab?.errorMessage),
      isDirty: tab?.isDirty ?? false
    };
  });
  const workspaceContentClassName = [
    'workspace-content',
    isCompactWorkspaceLayout && !isSidebarVisible ? 'workspace-content-sidebar-hidden' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className="workspace-layout">
      <header className="workspace-header">
        <div>
          <h1>{activeRepo.label}</h1>
          <p>{activeRepo.rootPath}</p>
          <p>Theme: {activeTheme.name}</p>
          <p>Editor mode: {EDITOR_MODE_LABELS[activeEditorMode]}</p>
          <p>Dirty tabs: {dirtyTabPaths.length}</p>
        </div>
        <div className="workspace-header-actions">
          {isCompactWorkspaceLayout ? (
            <button type="button" className="button-secondary" onClick={handleToggleSidebar}>
              {isSidebarVisible ? 'Hide files' : 'Show files'}
            </button>
          ) : null}
          <div className="commit-controls">
            <input
              type="text"
              value={manualCommitMessage}
              onChange={(event) => setManualCommitMessage(event.target.value)}
              placeholder="Commit message"
              aria-label="Commit message"
            />
            <button type="button" onClick={() => void handleCommit()} disabled={isCommitting}>
              {isCommitting ? 'Committing...' : 'Commit'}
            </button>
          </div>
          <div className="mode-toggle-group" role="radiogroup" aria-label="Workspace editing mode">
            {EDITOR_MODE_OPTIONS.map((modeOption) => {
              const selected = activeEditorMode === modeOption.value;
              return (
                <button
                  key={modeOption.value}
                  type="button"
                  className={selected ? 'mode-toggle mode-toggle-active' : 'mode-toggle'}
                  aria-pressed={selected}
                  onClick={() => handleSelectEditorMode(modeOption.value)}
                  title={modeOption.description}
                >
                  {modeOption.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="button-secondary"
            onClick={handleOpenHistory}
            disabled={!activeFilePath}
          >
            File history
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={() => void handleExport('html')}
            disabled={!activeFilePath || exportState.isExporting}
          >
            {exportState.isExporting && exportState.format === 'html' ? 'Exporting HTML...' : 'Export HTML'}
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={() => void handleExport('pdf')}
            disabled={!activeFilePath || exportState.isExporting}
          >
            {exportState.isExporting && exportState.format === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}
          </button>
          <button type="button" className="button-secondary" onClick={() => void handleCheckForUpdates()}>
            Check updates
          </button>
          <button type="button" className="button-secondary" onClick={handleOpenCollabFromWorkspace}>
            Collaborate
          </button>
          <button type="button" className="button-secondary" onClick={handleOpenSettings}>
            Theme settings
          </button>
          <button type="button" className="button-secondary" onClick={() => navigate('/welcome')}>
            Back to welcome
          </button>
        </div>
      </header>

      <div className={workspaceContentClassName}>
        {isSidebarVisible ? (
          <SidebarFileTree
            files={repoFilesState.files}
            activeFile={activeFilePath}
            isLoading={repoFilesState.isLoading}
            errorMessage={repoFilesState.errorMessage}
            onSelectFile={handleSelectFile}
          />
        ) : null}

        <section className="workspace-main">
          <BranchSwitcher
            branches={branchPanelState.branches}
            isLoading={branchPanelState.isLoading}
            errorMessage={branchPanelState.errorMessage}
            isPushing={branchPanelState.isPushing}
            isPulling={branchPanelState.isPulling}
            draftBranchName={branchPanelState.draftBranchName}
            onDraftBranchNameChange={handleBranchDraftChange}
            onCreateBranch={handleCreateBranch}
            onSwitchBranch={handleSwitchBranch}
            onRefreshBranches={() => void refreshBranches(activeRepo.rootPath)}
            onPush={() => void handlePush()}
            onPull={() => void handlePull()}
          />
          <TabBar
            tabs={workspaceTabs}
            onSelect={handleSelectTab}
            onClose={handleCloseTab}
            onMove={handleMoveTab}
          />
          {exportState.message ? (
            <section className={exportState.isError ? 'panel-state panel-state-error export-status' : 'panel-state export-status'}>
              <p>{exportState.message}</p>
              {exportState.isExporting ? (
                <progress className="export-progress" value={exportState.progress} max={100}>
                  {exportState.progress}%
                </progress>
              ) : null}
            </section>
          ) : null}
          <EditorPane
            filePath={activeFilePath}
            markdown={activeTab?.markdown ?? ''}
            mode={activeEditorMode}
            isLoading={Boolean(activeFilePath) && (activeTab?.isLoading ?? true)}
            isSaving={activeTab?.isSaving ?? false}
            errorMessage={activeTab?.errorMessage ?? null}
            viewState={activeTab?.viewState ?? null}
            onMarkdownChange={handleEditorMarkdownChange}
            onViewStateChange={handleEditorViewStateChange}
            onSave={handleSave}
            onImageFileInsert={handleImageFileInsert}
          />
        </section>
      </div>

      <StatusBar
        repoLabel={activeRepo.label}
        branch={repoStatus?.branch ?? null}
        detachedHead={repoStatus?.detachedHead ?? false}
        hasConflicts={repoStatus?.hasConflicts ?? false}
        changedFiles={repoStatus?.entries.length ?? 0}
        activeFileState={describeActiveFileState(repoStatus, activeFilePath)}
        lastAction={lastAction}
      />

      {dirtyClosePromptState.isOpen ? (
        <section className="dialog-surface" role="dialog" aria-modal="true" aria-label="Unsaved tabs">
          <h2>Unsaved tabs detected</h2>
          <p>Select how Hyperdoc should handle unsaved changes before closing.</p>
          <ul className="dirty-tab-list">
            {dirtyClosePromptState.dirtyTabs.map((filePath) => (
              <li key={filePath}>{filePath}</li>
            ))}
          </ul>
          <div className="dialog-actions">
            <button type="button" onClick={() => resolveDirtyCloseDecision('save')}>
              Save and close
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => resolveDirtyCloseDecision('discard')}
            >
              Discard and close
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => resolveDirtyCloseDecision('cancel')}
            >
              Cancel
            </button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
