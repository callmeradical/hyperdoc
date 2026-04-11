import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MarkdownEditorViewState,
  MarkdownImageFileInsertRequest,
  MarkdownImageFileInsertResult
} from '@hyperdoc/editor';
import { listen } from '@tauri-apps/api/event';
import { homeDir } from '@tauri-apps/api/path';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  applyTheme,
  getDefaultThemeKey,
  getThemeByKey,
  SAFE_DEFAULT_THEME_KEY,
  THEMES
} from '@hyperdoc/themes';
import { EditorPane } from './components/EditorPane';
import { PrdScoreMargin } from './components/PrdScoreMargin';
import { PrdScorePanel } from './components/PrdScorePanel';
import { TableOfContents } from './components/TableOfContents';
import { SelectionToolbar } from './components/SelectionToolbar';
import { KeybindingsOverlay } from './components/KeybindingsOverlay';
import { SettingsPanel } from './settings/SettingsPanel';
import { registerBuiltinSettings } from './settings/builtins';
import { getCoreValue, setCoreValue } from './settings/store';
import './agent/providers'; // registers all provider plugins as a side effect
import { registerAiAssistantPlugin } from './agent/ai-assistant-plugin';
import { BranchSwitcher } from './components/BranchSwitcher';
import { CommitList } from './components/CommitList';
import { DiffViewer } from './components/DiffViewer';
import { CollaborationSession } from './components/CollaborationSession';
import { SidebarFileTree, type FilePreview } from './components/SidebarFileTree';
import {
  readDocumentStatusMap,
  writeDocumentStatusMap,
  DOCUMENT_STATUS_OPTIONS,
  type DocumentStatus
} from './documentStatus';
import { StatusBar } from './components/StatusBar';
import { buildFileTreeIndex, groupFileTreeByProject } from './workspaceFileTree';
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

const REPO_REGISTRY_KEY = 'rorschach.repo-registry.v1';
const REPO_THEME_OVERRIDES_KEY = 'rorschach.repo-theme-overrides.v1';
const REPO_EDITOR_MODE_OVERRIDES_KEY = 'rorschach.repo-editor-mode-overrides.v1';
const PUBLISH_CONFIG_KEY = 'rorschach.publish-config.v1';
const PUBLISH_STATUS_KEY = 'rorschach.publish-status.v1';

interface PublishConfig {
  targetRepoPath: string;
}

interface PublishRecord {
  publishedAt: number;
  commitHash: string;
}

type PublishStatusMap = Record<string, PublishRecord>;
const STORE_DIR_NAME = '.rorschach';
const EDITOR_FONT_SIZES = [14, 16, 17, 18, 20, 22, 24];
const DEFAULT_EDITOR_FONT_SIZE = 17;
const FALLBACK_STORE_PATH = '/.rorschach';

async function resolveStorePath(): Promise<string> {
  try {
    const home = await homeDir();
    const separator = home.endsWith('/') || home.endsWith('\\') ? '' : '/';
    return `${home}${separator}${STORE_DIR_NAME}`;
  } catch {
    return FALLBACK_STORE_PATH;
  }
}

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

function readPublishConfig(): PublishConfig | null {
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

function writePublishConfig(config: PublishConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUBLISH_CONFIG_KEY, JSON.stringify(config));
}

function readPublishStatus(): PublishStatusMap {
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

function writePublishStatus(status: PublishStatusMap): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PUBLISH_STATUS_KEY, JSON.stringify(status));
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
    new window.Notification('rorschach.md', { body: message });
    return;
  }

  if (window.Notification.permission !== 'default') {
    return;
  }

  const permission = await window.Notification.requestPermission();
  if (permission === 'granted') {
    new window.Notification('rorschach.md', { body: message });
  }
}

// Initialize plugin system (module-level, runs once)
// 1. Core settings (appearance, editor, publishing, keybindings)
registerBuiltinSettings({
  getFontSize: () => {
    const v = document.documentElement.style.getPropertyValue('--hd-font-size-editor');
    return v ? parseInt(v, 10) : 17;
  },
  setFontSize: (s) => {
    document.documentElement.style.setProperty('--hd-font-size-editor', `${s}px`);
  },
});
// 2. AI Assistant plugin (depends on provider plugins already being registered via import)
registerAiAssistantPlugin();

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

  const [storeReady, setStoreReady] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [editorFontSize, setEditorFontSize] = useState(() => {
    const v = document.documentElement.style.getPropertyValue('--hd-font-size-editor');
    return v ? parseInt(v, 10) : 17;
  });
  const [filePreviews, setFilePreviews] = useState<FilePreview[]>([]);
  const [publishConfig, setPublishConfig] = useState<PublishConfig | null>(readPublishConfig);
  const [publishStatus, setPublishStatus] = useState<PublishStatusMap>(readPublishStatus);
  const [documentStatusMap, setDocumentStatusMap] = useState<Record<string, DocumentStatus>>(readDocumentStatusMap);
  const [publishCommitMessage, setPublishCommitMessage] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [isNewDocDialogOpen, setIsNewDocDialogOpen] = useState(false);
  const [newDocFileName, setNewDocFileName] = useState('');
  const [newDocTargetProject, setNewDocTargetProject] = useState<string | null>(null);
  const [isNewFolderDialogOpen, setIsNewFolderDialogOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [moveTarget, setMoveTarget] = useState<string | null>(null);
  const [moveDestination, setMoveDestination] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [publishSettingsPath, setPublishSettingsPath] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isKeybindingsOpen, setIsKeybindingsOpen] = useState(false);
  const [triggerAiChat, setTriggerAiChat] = useState(false);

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
  const [, setManualCommitMessage] = useState('Update workspace changes');
  const [, setIsCommitting] = useState(false);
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


  const storedThemeKey = useMemo(() => {
    return getCoreValue('theme') || null;
  }, []);
  const systemThemeKey = useMemo(() => storedThemeKey ?? getDefaultThemeKey(prefersDarkMode), [storedThemeKey, prefersDarkMode]);
  const collabEndpoint = useMemo(() => readCollabEndpoint(), []);
  const activeRepoThemeOverride = activeRepo ? repoThemeOverrides[activeRepo.id] ?? null : null;
  const activeRepoEditorModeRaw = activeRepo ? repoEditorModeOverrides[activeRepo.id] : undefined;
  const activeEditorModePreference = useMemo(
    () => resolveEditorModePreference(activeRepoEditorModeRaw),
    [activeRepoEditorModeRaw]
  );
  const activeEditorMode = activeEditorModePreference.mode;
  const themeKeyToApply = themePreviewKey ?? activeRepoThemeOverride ?? systemThemeKey;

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
    document.documentElement.style.setProperty('--hd-font-size-editor', `${editorFontSize}px`);
    setCoreValue('editor.fontSize', String(editorFontSize));
  }, [editorFontSize]);

  // Blur editor when publish drawer is open
  useEffect(() => {
    const editorArea = document.querySelector('.editor-area');
    if (!editorArea) return;
    if (isDrawerOpen) {
      editorArea.classList.add('editor-area-blurred');
    } else {
      editorArea.classList.remove('editor-area-blurred');
    }
    return () => editorArea.classList.remove('editor-area-blurred');
  }, [isDrawerOpen]);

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

  // Auto-initialize the .rorschach store and navigate into it on welcome
  useEffect(() => {
    if (route.kind !== 'welcome') {
      return;
    }

    let cancelled = false;

    async function bootStore() {
      try {
        const storePath = await resolveStorePath();
        let repo: RepoInfo;
        try {
          repo = await gitClient.repoOpen(storePath);
        } catch {
          repo = await gitClient.repoInit(storePath);
        }

        if (cancelled) return;
        setStoreReady(true);

        // Register and navigate straight into the workspace
        const entry = registerRepo(repo, 'managed', null);
        if (entry && !cancelled) {
          navigate(buildWorkspacePath(entry.id, null));
        }
      } catch {
        if (!cancelled) {
          setStoreReady(true);
        }
      }
    }

    bootStore();
    return () => { cancelled = true; };
  }, [route.kind, navigate, registerRepo]);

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

  // Load file previews (first non-heading line of each file) for sidebar
  useEffect(() => {
    if (!activeRepo || repoFilesState.files.length === 0) {
      setFilePreviews([]);
      return;
    }

    let cancelled = false;
    async function loadPreviews() {
      const previews: FilePreview[] = [];
      for (const filePath of repoFilesState.files) {
        if (cancelled) return;
        try {
          const file = await gitClient.fileRead(activeRepo!.rootPath, filePath);
          const lines = file.contents.split('\n');
          const snippetLine = lines.find((l) => {
            const trimmed = l.trim();
            if (!trimmed) return false;
            if (/^#{1,6}\s/.test(trimmed)) return false;
            if (/^[-*_]{3,}$/.test(trimmed)) return false;
            if (/^[>|]/.test(trimmed)) return false;
            return true;
          }) ?? '';
          const cleanSnippet = snippetLine
            .trim()
            .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/[*_~`]+/g, '')
            .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
            .trim()
            .slice(0, 80);
          previews.push({ path: filePath, snippet: cleanSnippet });
        } catch {
          previews.push({ path: filePath, snippet: '' });
        }
      }
      if (!cancelled) setFilePreviews(previews);
    }

    loadPreviews();
    return () => { cancelled = true; };
  }, [activeRepo, repoFilesState.files]);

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



  const handleSetDocumentStatus = useCallback((filePath: string, status: DocumentStatus) => {
    const next = { ...documentStatusMap, [filePath]: status };
    setDocumentStatusMap(next);
    writeDocumentStatusMap(next);
  }, [documentStatusMap]);

  const handleNewDocument = useCallback(async () => {
    if (!activeRepo) return;
    let name = newDocFileName.trim();
    if (!name) return;
    if (!name.endsWith('.md')) name = `${name}.md`;

    const filePath = newDocTargetProject ? `${newDocTargetProject}/${name}` : name;
    const title = name.replace(/\.md$/i, '');

    try {
      await gitClient.fileWrite(activeRepo.rootPath, filePath, `# ${title}\n\n`);
      await refreshRepoFiles(activeRepo.rootPath);
      navigate(buildWorkspacePath(activeRepo.id, filePath));
      // Auto-open AI chat for new documents
      setTimeout(() => setTriggerAiChat(true), 300);
    } catch (error) {
      setLastAction(`Failed to create document: ${summarizeError(error)}`);
    } finally {
      setIsNewDocDialogOpen(false);
      setNewDocFileName('');
      setNewDocTargetProject(null);
    }
  }, [activeRepo, newDocFileName, newDocTargetProject, navigate, refreshRepoFiles]);

  const handleNewProject = useCallback(async () => {
    if (!activeRepo) return;
    const name = newFolderName.trim();
    if (!name) return;

    const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    if (!slug) return;

    try {
      // Create .gitkeep so the folder exists, then prompt for a new doc
      await gitClient.fileWrite(activeRepo.rootPath, `${slug}/.gitkeep`, '');
      await refreshRepoFiles(activeRepo.rootPath);
      setLastAction(`Created project "${name}"`);
      // Open new document dialog inside this project
      setNewDocFileName('');
      setNewDocTargetProject(slug);
      setIsNewDocDialogOpen(true);
    } catch (error) {
      setLastAction(`Failed to create project: ${summarizeError(error)}`);
    } finally {
      setIsNewFolderDialogOpen(false);
      setNewFolderName('');
    }
  }, [activeRepo, newFolderName, refreshRepoFiles]);

  const handleOpenSettings = useCallback(() => {
    setIsSettingsOpen(true);
  }, []);



  const handleToggleDrawer = useCallback(() => {
    setIsDrawerOpen((open) => {
      if (!open) {
        setPublishCommitMessage('');
        setPublishSettingsPath(publishConfig?.targetRepoPath ?? '');
      }
      return !open;
    });
  }, [publishConfig]);

  const handleDeleteDocument = useCallback(async () => {
    if (!activeRepo || !activeFilePath) return;
    try {
      const fileName = activeFilePath.split('/').pop() ?? activeFilePath;
      const trashPath = `.trash/${fileName}`;
      const content = await gitClient.fileRead(activeRepo.rootPath, activeFilePath);
      await gitClient.fileWrite(activeRepo.rootPath, trashPath, content.contents);
      await gitClient.fileDelete(activeRepo.rootPath, activeFilePath);
      await refreshRepoFiles(activeRepo.rootPath);
      navigate(buildWorkspacePath(activeRepo.id, null));
      setLastAction(`Moved "${fileName}" to Trash`);
    } catch (error) {
      setLastAction(`Delete failed: ${summarizeError(error)}`);
    }
  }, [activeRepo, activeFilePath, refreshRepoFiles, navigate]);

  const handleRenameDocument = useCallback(async () => {
    if (!activeRepo || !renameTarget) return;
    const newName = renameValue.trim();
    if (!newName) return;

    const dir = renameTarget.includes('/') ? renameTarget.substring(0, renameTarget.lastIndexOf('/')) : '';
    const newPath = dir ? `${dir}/${newName.endsWith('.md') ? newName : `${newName}.md`}` : (newName.endsWith('.md') ? newName : `${newName}.md`);

    try {
      const content = await gitClient.fileRead(activeRepo.rootPath, renameTarget);
      await gitClient.fileWrite(activeRepo.rootPath, newPath, content.contents);
      await gitClient.fileDelete(activeRepo.rootPath, renameTarget);
      await refreshRepoFiles(activeRepo.rootPath);
      if (activeFilePath === renameTarget) {
        navigate(buildWorkspacePath(activeRepo.id, newPath));
      }
    } catch (error) {
      setLastAction(`Rename failed: ${summarizeError(error)}`);
    } finally {
      setRenameTarget(null);
      setRenameValue('');
    }
  }, [activeRepo, renameTarget, renameValue, activeFilePath, refreshRepoFiles, navigate]);

  const handleMoveDocument = useCallback(async () => {
    if (!activeRepo || !moveTarget) return;
    const dest = moveDestination.trim();
    if (!dest) return;

    const fileName = moveTarget.split('/').pop() ?? moveTarget;
    const slug = dest.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    const newPath = slug ? `${slug}/${fileName}` : fileName;

    try {
      const content = await gitClient.fileRead(activeRepo.rootPath, moveTarget);
      await gitClient.fileWrite(activeRepo.rootPath, newPath, content.contents);
      await gitClient.fileDelete(activeRepo.rootPath, moveTarget);
      await refreshRepoFiles(activeRepo.rootPath);
      if (activeFilePath === moveTarget) {
        navigate(buildWorkspacePath(activeRepo.id, newPath));
      }
    } catch (error) {
      setLastAction(`Move failed: ${summarizeError(error)}`);
    } finally {
      setMoveTarget(null);
      setMoveDestination('');
    }
  }, [activeRepo, moveTarget, moveDestination, activeFilePath, refreshRepoFiles, navigate]);

  const handleDuplicateDocument = useCallback(async (filePath: string) => {
    if (!activeRepo) return;
    try {
      const content = await gitClient.fileRead(activeRepo.rootPath, filePath);
      const baseName = filePath.replace(/\.md$/i, '');
      const newPath = `${baseName}-copy.md`;
      await gitClient.fileWrite(activeRepo.rootPath, newPath, content.contents);
      await refreshRepoFiles(activeRepo.rootPath);
      navigate(buildWorkspacePath(activeRepo.id, newPath));
      setLastAction(`Duplicated as "${newPath}"`);
    } catch (error) {
      setLastAction(`Duplicate failed: ${summarizeError(error)}`);
    }
  }, [activeRepo, refreshRepoFiles, navigate]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;

      // Cmd+N → new document
      if (meta && !e.shiftKey && e.key === 'n') {
        e.preventDefault();
        setNewDocFileName('');
        setIsNewDocDialogOpen(true);
      }

      // Cmd+Shift+N → new project
      if (meta && e.shiftKey && (e.key === 'N' || e.key === 'n')) {
        e.preventDefault();
        setNewFolderName('');
        setIsNewFolderDialogOpen(true);
      }

      // Cmd+Backspace → delete document (with active file)
      if (meta && e.key === 'Backspace' && activeFilePath) {
        e.preventDefault();
        void handleDeleteDocument();
      }

      // Cmd+, → open settings
      if (meta && e.key === ',') {
        e.preventDefault();
        setIsSettingsOpen((o) => !o);
      }

      // Cmd+? → show keybindings
      if (meta && (e.key === '?' || (e.shiftKey && e.key === '/'))) {
        e.preventDefault();
        setIsKeybindingsOpen((o) => !o);
      }

      // Cmd+= / Cmd++ → increase font size
      if (meta && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setEditorFontSize((s) => {
          const idx = EDITOR_FONT_SIZES.indexOf(s);
          return idx < EDITOR_FONT_SIZES.length - 1 ? EDITOR_FONT_SIZES[idx + 1] : s;
        });
      }

      // Cmd+- → decrease font size
      if (meta && e.key === '-') {
        e.preventDefault();
        setEditorFontSize((s) => {
          const idx = EDITOR_FONT_SIZES.indexOf(s);
          return idx > 0 ? EDITOR_FONT_SIZES[idx - 1] : s;
        });
      }

      // Cmd+0 → reset font size
      if (meta && e.key === '0') {
        e.preventDefault();
        setEditorFontSize(DEFAULT_EDITOR_FONT_SIZE);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeFilePath, handleDeleteDocument]);

  const handleConfirmPublish = useCallback(async () => {
    if (!publishConfig || !activeRepo || !activeFilePath) return;
    const message = publishCommitMessage.trim();
    if (!message) return;

    setIsPublishing(true);
    try {
      // Read the current markdown from the active tab
      const markdown = tabs[activeFilePath]?.markdown ?? '';

      // Save to draft store first
      await gitClient.fileWrite(activeRepo.rootPath, activeFilePath, markdown);

      // Open or init the target repo
      let targetRepo: RepoInfo;
      try {
        targetRepo = await gitClient.repoOpen(publishConfig.targetRepoPath);
      } catch {
        targetRepo = await gitClient.repoInit(publishConfig.targetRepoPath);
      }

      // Write the file to the target repo and commit
      await gitClient.fileWrite(targetRepo.rootPath, activeFilePath, markdown);
      const commit = await gitClient.repoCommit(targetRepo.rootPath, message);

      // Track published status
      const nextStatus = {
        ...publishStatus,
        [activeFilePath]: {
          publishedAt: Date.now(),
          commitHash: commit.hash
        }
      };
      setPublishStatus(nextStatus);
      writePublishStatus(nextStatus);

      // Auto-advance document status
      handleSetDocumentStatus(activeFilePath, 'published');
      setLastAction(`Published "${activeFilePath}" to ${publishConfig.targetRepoPath}`);
      setIsDrawerOpen(false);
      setPublishCommitMessage('');
    } catch (error) {
      setLastAction(`Publish failed: ${summarizeError(error)}`);
    } finally {
      setIsPublishing(false);
    }
  }, [publishConfig, activeRepo, activeFilePath, publishCommitMessage, tabs, publishStatus, handleSetDocumentStatus]);

  const handleSavePublishSettings = useCallback(async () => {
    const path = publishSettingsPath.trim();
    if (!path) return;

    try {
      try {
        await gitClient.repoOpen(path);
      } catch {
        await gitClient.repoInit(path);
      }
      const config: PublishConfig = { targetRepoPath: path };
      writePublishConfig(config);
      setPublishConfig(config);
      setLastAction(`Publish target set to ${path}`);
    } catch (error) {
      setLastAction(`Invalid publish target: ${summarizeError(error)}`);
    }
  }, [publishSettingsPath]);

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
      <main className="wlc">
        <div className="wlc-center">
          <header className="wlc-hero">
            <div className="wlc-logo-mark">H</div>
            <p className="wlc-subtitle">{storeReady ? 'Opening workspace...' : 'Loading...'}</p>
          </header>
        </div>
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
            rorschach.md follows your OS preference by default. Current system appearance maps to{' '}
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
              was found. rorschach.md defaulted to <strong>Visual</strong>.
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
    !isSidebarVisible ? 'workspace-content-sidebar-hidden' : '',
    isDrawerOpen ? 'workspace-content-drawer-open' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className="workspace-layout">
      <header className="workspace-header">
        <div className="workspace-header-left">
          <button
            type="button"
            className="wlc-btn-ghost sidebar-toggle-btn"
            onClick={handleToggleSidebar}
            aria-label={isSidebarVisible ? 'Hide sidebar' : 'Show sidebar'}
          >
            {'\u25E7'}
          </button>
        </div>
        <div className="workspace-header-actions">
          <button
            type="button"
            className="header-icon-btn"
            onClick={() => {
              const currentKey = getCoreValue('theme') || themeKeyToApply;
              const current = getThemeByKey(currentKey);
              if (!current) return;
              const targetAppearance = current.appearance === 'dark' ? 'light' : 'dark';
              const familyThemes = THEMES.filter((t) => t.family === current.family);
              const counterpart = familyThemes.find((t) => t.appearance === targetAppearance);
              if (counterpart) {
                setCoreValue('theme', counterpart.key);
                applyTheme(counterpart.key);
                setIsDarkMode(counterpart.appearance === 'dark');
              }
            }}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDarkMode ? 'Light mode' : 'Dark mode'}
          >
            {isDarkMode ? '\u2600' : '\u263E'}
          </button>
        </div>
      </header>

      <div className={workspaceContentClassName}>
        <SidebarFileTree
            files={repoFilesState.files}
            activeFile={activeFilePath}
            isLoading={repoFilesState.isLoading}
            errorMessage={repoFilesState.errorMessage}
            onSelectFile={handleSelectFile}
            documentStatusMap={documentStatusMap}
            filePreviews={filePreviews}
            onNewDocument={(projectPath?: string) => {
              setNewDocFileName('');
              setNewDocTargetProject(projectPath ?? null);
              setIsNewDocDialogOpen(true);
            }}
            onNewProject={() => { setNewFolderName(''); setIsNewFolderDialogOpen(true); }}
            onDeleteDocument={(filePath) => {
              {
                void (async () => {
                  if (!activeRepo) return;
                  try {
                    // Move to trash instead of deleting
                    const fileName = filePath.split('/').pop() ?? filePath;
                    const trashPath = `.trash/${fileName}`;
                    const content = await gitClient.fileRead(activeRepo.rootPath, filePath);
                    await gitClient.fileWrite(activeRepo.rootPath, trashPath, content.contents);
                    await gitClient.fileDelete(activeRepo.rootPath, filePath);
                    await refreshRepoFiles(activeRepo.rootPath);
                    if (activeFilePath === filePath) {
                      navigate(buildWorkspacePath(activeRepo.id, null));
                    }
                    setLastAction(`Moved "${fileName}" to Trash`);
                  } catch (error) {
                    setLastAction(`Delete failed: ${summarizeError(error)}`);
                  }
                })();
              }
            }}
            onRenameDocument={(filePath) => {
              const name = filePath.split('/').pop()?.replace(/\.md$/i, '') ?? '';
              setRenameTarget(filePath);
              setRenameValue(name);
            }}
            onMoveDocument={(filePath) => {
              setMoveTarget(filePath);
              setMoveDestination('');
            }}
            onDuplicateDocument={(filePath) => void handleDuplicateDocument(filePath)}
            onRestoreDocument={(trashPath) => {
              void (async () => {
                if (!activeRepo) return;
                try {
                  const fileName = trashPath.split('/').pop() ?? trashPath;
                  const content = await gitClient.fileRead(activeRepo.rootPath, trashPath);
                  await gitClient.fileWrite(activeRepo.rootPath, fileName, content.contents);
                  await gitClient.fileDelete(activeRepo.rootPath, trashPath);
                  await refreshRepoFiles(activeRepo.rootPath);
                  setLastAction(`Restored "${fileName}"`);
                } catch (error) {
                  setLastAction(`Restore failed: ${summarizeError(error)}`);
                }
              })();
            }}
            onPermanentlyDelete={(trashPath) => {
              void (async () => {
                if (!activeRepo) return;
                try {
                  await gitClient.fileDelete(activeRepo.rootPath, trashPath);
                  await refreshRepoFiles(activeRepo.rootPath);
                  setLastAction('Permanently deleted');
                } catch (error) {
                  setLastAction(`Delete failed: ${summarizeError(error)}`);
                }
              })();
            }}
            onOpenSettings={handleOpenSettings}
            isSettingsOpen={isSettingsOpen}
            onDropDocumentToProject={(filePath, targetProject) => {
              void (async () => {
                if (!activeRepo) return;
                try {
                  const fileName = filePath.split('/').pop() ?? filePath;
                  const newPath = `${targetProject}/${fileName}`;
                  if (newPath === filePath) return;
                  const content = await gitClient.fileRead(activeRepo.rootPath, filePath);
                  await gitClient.fileWrite(activeRepo.rootPath, newPath, content.contents);
                  await gitClient.fileDelete(activeRepo.rootPath, filePath);
                  await refreshRepoFiles(activeRepo.rootPath);
                  if (activeFilePath === filePath) {
                    navigate(buildWorkspacePath(activeRepo.id, newPath));
                  }
                  setLastAction(`Moved to ${targetProject}`);
                } catch (error) {
                  setLastAction(`Move failed: ${summarizeError(error)}`);
                }
              })();
            }}
          />

        <section className="workspace-main">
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
          <div className="editor-area">
            {isSettingsOpen ? (
              <SettingsPanel onClose={() => setIsSettingsOpen(false)} />
            ) : (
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
              sidePanel={activeFilePath ? (
                <>
                  <TableOfContents markdown={activeTab?.markdown ?? ''} />
                  <PrdScorePanel markdown={activeTab?.markdown ?? ''} />
                </>
              ) : undefined}
            />
            )}
            {activeFilePath && !isSettingsOpen && (
              <SelectionToolbar
                containerSelector=".hyperdoc-editor-content"
                markdown={activeTab?.markdown ?? ''}
                onReplaceSelection={(replacement) => {
                  const sel = window.getSelection();
                  if (sel && !sel.isCollapsed) {
                    const range = sel.getRangeAt(0);
                    range.deleteContents();
                    range.insertNode(document.createTextNode(replacement));
                    sel.removeAllRanges();
                  }
                }}
              />
            )}
            {activeFilePath && !isSettingsOpen && (
              <PrdScoreMargin
                markdown={activeTab?.markdown ?? ''}
                onPublish={handleToggleDrawer}
                onCollaborate={() => {
                  if (!activeRepo || !activeFilePath) return;
                  const roomId = `${activeRepo.id}:${activeFilePath}`;
                  navigate(`/collab/${encodeURIComponent(roomId)}`);
                }}
                onExportPdf={() => void handleExport('pdf')}
                onInsertContent={(content) => {
                  if (!activeRepo || !activeFilePath) return;
                  const current = activeTab?.markdown ?? '';
                  const newContent = current.trimEnd() + '\n\n' + content;
                  void gitClient.fileWrite(activeRepo.rootPath, activeFilePath, newContent);
                  handleEditorMarkdownChange(newContent);
                }}
                autoOpenChat={triggerAiChat}
                onAutoOpenHandled={() => setTriggerAiChat(false)}
                onReplaceContent={(content) => {
                  if (!activeRepo || !activeFilePath) return;
                  void gitClient.fileWrite(activeRepo.rootPath, activeFilePath, content);
                  handleEditorMarkdownChange(content);
                }}
                onReplaceSelection={(find, replacement) => {
                  if (!activeRepo || !activeFilePath) return;
                  const current = activeTab?.markdown ?? '';
                  const newContent = current.replace(find, replacement);
                  if (newContent !== current) {
                    void gitClient.fileWrite(activeRepo.rootPath, activeFilePath, newContent);
                    handleEditorMarkdownChange(newContent);
                  }
                }}
                onSetStatus={(status) => {
                  if (!activeFilePath) return;
                  handleSetDocumentStatus(activeFilePath, status as 'draft' | 'in-review' | 'published');
                }}
                documentPath={activeFilePath}
                allDocuments={repoFilesState.files}
              />
            )}
          </div>
        </section>

        {isDrawerOpen && (
          <div className="publish-overlay">
            <div className="publish-panel">
              {/* Status */}
              {activeFilePath && (
                <div className="publish-status-row">
                  {DOCUMENT_STATUS_OPTIONS.map((opt) => {
                    const currentStatus = documentStatusMap[activeFilePath] ?? 'draft';
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`drawer-status-btn${currentStatus === opt.value ? ' drawer-status-btn-active' : ''}`}
                        onClick={() => handleSetDocumentStatus(activeFilePath, opt.value)}
                      >
                        <span className="status-dot" style={{ background: opt.cssColor }} />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Target config */}
              <div className="publish-config-row">
                <input
                  className="publish-bar-input"
                  type="text"
                  value={publishSettingsPath}
                  onChange={(e) => setPublishSettingsPath(e.target.value)}
                  placeholder={publishConfig ? publishConfig.targetRepoPath : 'Set target repo path...'}
                  onKeyDown={(e) => { if (e.key === 'Enter' && publishSettingsPath.trim()) void handleSavePublishSettings(); if (e.key === 'Escape') setIsDrawerOpen(false); }}
                />
                <button type="button" className="publish-bar-action" onClick={() => void handleSavePublishSettings()} disabled={!publishSettingsPath.trim()}>
                  {publishConfig ? 'Update' : 'Save'}
                </button>
              </div>

              {/* Publish action */}
              {activeFilePath && publishConfig && (
                <div className="publish-commit-row">
                  <input
                    className="publish-bar-input"
                    type="text"
                    value={publishCommitMessage}
                    onChange={(e) => setPublishCommitMessage(e.target.value)}
                    placeholder="Describe this document's purpose..."
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && publishCommitMessage.trim()) void handleConfirmPublish();
                      if (e.key === 'Escape') setIsDrawerOpen(false);
                    }}
                  />
                  <button
                    type="button"
                    className="publish-bar-send"
                    onClick={() => void handleConfirmPublish()}
                    disabled={isPublishing || !publishCommitMessage.trim()}
                  >
                    {isPublishing ? 'Publishing...' : 'Publish ↵'}
                  </button>
                </div>
              )}

              {!activeFilePath && (
                <span className="publish-bar-hint">Select a document first</span>
              )}

              <button type="button" className="publish-bar-dismiss" onClick={() => setIsDrawerOpen(false)}>
                Esc to close
              </button>
            </div>
          </div>
        )}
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
          <p>Select how rorschach.md should handle unsaved changes before closing.</p>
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

      {isNewDocDialogOpen && (() => {
        const treeIdx = buildFileTreeIndex(repoFilesState.files);
        const { projects: projectList } = groupFileTreeByProject(treeIdx);
        return (
          <div className="dialog-overlay">
            <section className="dialog-surface" role="dialog" aria-modal="true" aria-label="New document">
              <h2>New document</h2>
              <label className="wlc-label" htmlFor="new-doc-project">Project</label>
              <select
                id="new-doc-project"
                className="wlc-input"
                value={newDocTargetProject ?? ''}
                onChange={(e) => setNewDocTargetProject(e.target.value || null)}
              >
                <option value="">No project (root)</option>
                {projectList.map((p) => (
                  <option key={p.directoryPath} value={p.directoryPath}>{p.label}</option>
                ))}
              </select>
              <label className="wlc-label" htmlFor="new-doc-name">Document name</label>
              <input
                id="new-doc-name"
                className="wlc-input"
                type="text"
                value={newDocFileName}
                onChange={(e) => setNewDocFileName(e.target.value)}
                placeholder="my-document"
                autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter' && newDocFileName.trim()) void handleNewDocument(); }}
              />
              <div className="dialog-actions">
                <button
                  type="button"
                  className="wlc-btn-primary"
                  onClick={() => void handleNewDocument()}
                  disabled={!newDocFileName.trim()}
                >
                  Create
                </button>
                <button type="button" className="wlc-btn-ghost" onClick={() => setIsNewDocDialogOpen(false)}>
                  Cancel
                </button>
              </div>
            </section>
          </div>
        );
      })()}

      {isNewFolderDialogOpen && (
        <div className="dialog-overlay">
          <section className="dialog-surface" role="dialog" aria-modal="true" aria-label="New project">
            <h2>New project</h2>
            <label className="wlc-label" htmlFor="new-folder-name">Project name</label>
            <input
              id="new-folder-name"
              className="wlc-input"
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g., Mobile App"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter' && newFolderName.trim()) void handleNewProject(); }}
            />
            <div className="dialog-actions">
              <button
                type="button"
                className="wlc-btn-primary"
                onClick={() => void handleNewProject()}
                disabled={!newFolderName.trim()}
              >
                Create
              </button>
              <button type="button" className="wlc-btn-ghost" onClick={() => setIsNewFolderDialogOpen(false)}>
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}

      {renameTarget && (
        <div className="dialog-overlay">
          <section className="dialog-surface" role="dialog" aria-modal="true" aria-label="Rename document">
            <h2>Rename document</h2>
            <label className="wlc-label" htmlFor="rename-doc">New name</label>
            <input
              id="rename-doc"
              className="wlc-input"
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter' && renameValue.trim()) void handleRenameDocument(); }}
            />
            <div className="dialog-actions">
              <button type="button" className="wlc-btn-primary" onClick={() => void handleRenameDocument()} disabled={!renameValue.trim()}>
                Rename
              </button>
              <button type="button" className="wlc-btn-ghost" onClick={() => setRenameTarget(null)}>
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}

      {moveTarget && (
        <div className="dialog-overlay">
          <section className="dialog-surface" role="dialog" aria-modal="true" aria-label="Move document">
            <h2>Move document</h2>
            <p className="dialog-file-name">{moveTarget.split('/').pop()}</p>
            <label className="wlc-label" htmlFor="move-dest">Move to project</label>
            <input
              id="move-dest"
              className="wlc-input"
              type="text"
              value={moveDestination}
              onChange={(e) => setMoveDestination(e.target.value)}
              placeholder="Project name (or leave empty for root)"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') void handleMoveDocument(); }}
            />
            <div className="dialog-actions">
              <button type="button" className="wlc-btn-primary" onClick={() => void handleMoveDocument()}>
                Move
              </button>
              <button type="button" className="wlc-btn-ghost" onClick={() => setMoveTarget(null)}>
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}

      {isKeybindingsOpen && (
        <KeybindingsOverlay onClose={() => setIsKeybindingsOpen(false)} />
      )}
    </main>
  );
}
