import { invoke } from '@tauri-apps/api/core';

export interface RepoInfo {
  rootPath: string;
  currentBranch: string | null;
  detachedHead: boolean;
}

export interface FileReadResponse {
  path: string;
  contents: string;
}

export interface FileWriteResponse {
  path: string;
  bytesWritten: number;
}

export interface RepoStatusEntry {
  path: string;
  states: string[];
}

export interface RepoStatusResponse {
  branch: string | null;
  detachedHead: boolean;
  hasConflicts: boolean;
  entries: RepoStatusEntry[];
}

export interface AutoCommitConfig {
  enabled: boolean;
  debounceMs: number;
  messageTemplate: string;
}

export type GitClientErrorCode = 'NON_GIT_FOLDER' | 'FILE_NOT_FOUND' | 'UNKNOWN';

export class GitClientError extends Error {
  readonly code: GitClientErrorCode;

  constructor(message: string, code: GitClientErrorCode) {
    super(message);
    this.name = 'GitClientError';
    this.code = code;
  }
}

export interface GitClient {
  repoOpen(path: string): Promise<RepoInfo>;
  repoInit(path: string): Promise<RepoInfo>;
  repoFiles(repoPath: string): Promise<string[]>;
  fileRead(repoPath: string, filePath: string): Promise<FileReadResponse>;
  fileWrite(
    repoPath: string,
    filePath: string,
    contents: string,
    autoCommit?: AutoCommitConfig
  ): Promise<FileWriteResponse>;
  fileWriteBinary(
    repoPath: string,
    filePath: string,
    bytes: Uint8Array,
    autoCommit?: AutoCommitConfig
  ): Promise<FileWriteResponse>;
  repoStatus(repoPath: string): Promise<RepoStatusResponse>;
}

interface RawRepoInfo {
  root_path: string;
  current_branch: string | null;
  detached_head: boolean;
}

interface RawFileWriteResponse {
  path: string;
  bytes_written: number;
}

interface RawRepoStatusResponse {
  branch: string | null;
  detached_head: boolean;
  has_conflicts: boolean;
  entries: RepoStatusEntry[];
}

interface MockRepo {
  branch: string | null;
  detachedHead: boolean;
  files: Record<string, string>;
  dirtyFiles: string[];
}

interface MockState {
  repos: Record<string, MockRepo>;
}

const MOCK_STORAGE_KEY = 'hyperdoc.mock.git.v1';
const DEMO_REPO_PATH = '/demo/hyperdoc';

const DEMO_REPO_MARKDOWN = `# Hyperdoc Demo Repository\n\nThis repository is available in web preview mode.\n`;

const DEMO_SPEC_MARKDOWN = `# Product Specification\n\n## Goal\nBuild the workspace shell route for Hyperdoc.\n`;

function hasTauriRuntime(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

function mapRepoInfo(raw: RawRepoInfo): RepoInfo {
  return {
    rootPath: raw.root_path,
    currentBranch: raw.current_branch,
    detachedHead: raw.detached_head
  };
}

function mapRepoStatus(raw: RawRepoStatusResponse): RepoStatusResponse {
  return {
    branch: raw.branch,
    detachedHead: raw.detached_head,
    hasConflicts: raw.has_conflicts,
    entries: raw.entries
  };
}

function normalizeRelativePath(filePath: string): string {
  const pieces = filePath
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment.length > 0);

  if (pieces.length === 0) {
    throw new GitClientError('File path cannot be empty.', 'UNKNOWN');
  }

  for (const segment of pieces) {
    if (segment === '.' || segment === '..') {
      throw new GitClientError('File path must be repository-relative.', 'UNKNOWN');
    }
  }

  return pieces.join('/');
}

function toGitClientError(error: unknown): GitClientError {
  if (error instanceof GitClientError) {
    return error;
  }

  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();

  if (
    normalized.includes('could not find repository') ||
    normalized.includes('not a git repository') ||
    normalized.includes('repository has no working directory')
  ) {
    return new GitClientError(message, 'NON_GIT_FOLDER');
  }

  if (normalized.includes('failed to read file') || normalized.includes('no such file')) {
    return new GitClientError(message, 'FILE_NOT_FOUND');
  }

  return new GitClientError(message, 'UNKNOWN');
}

function createTauriClient(): GitClient {
  async function invokeCommand<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return await invoke<T>(command, args);
    } catch (error) {
      throw toGitClientError(error);
    }
  }

  return {
    async repoOpen(path) {
      return mapRepoInfo(await invokeCommand<RawRepoInfo>('repo_open', { path }));
    },

    async repoInit(path) {
      return mapRepoInfo(await invokeCommand<RawRepoInfo>('repo_init', { path }));
    },

    async repoFiles(repoPath) {
      return invokeCommand<string[]>('repo_files', { repoPath });
    },

    async fileRead(repoPath, filePath) {
      return invokeCommand<FileReadResponse>('file_read', {
        repoPath,
        filePath: normalizeRelativePath(filePath)
      });
    },

    async fileWrite(repoPath, filePath, contents, autoCommit) {
      const response = await invokeCommand<RawFileWriteResponse>('file_write', {
        repoPath,
        filePath: normalizeRelativePath(filePath),
        contents,
        autoCommit: autoCommit
          ? {
              enabled: autoCommit.enabled,
              debounce_ms: autoCommit.debounceMs,
              message_template: autoCommit.messageTemplate
            }
          : undefined
      });

      return {
        path: response.path,
        bytesWritten: response.bytes_written
      };
    },

    async fileWriteBinary(repoPath, filePath, bytes, autoCommit) {
      const response = await invokeCommand<RawFileWriteResponse>('file_write_binary', {
        repoPath,
        filePath: normalizeRelativePath(filePath),
        bytes: Array.from(bytes),
        autoCommit: autoCommit
          ? {
              enabled: autoCommit.enabled,
              debounce_ms: autoCommit.debounceMs,
              message_template: autoCommit.messageTemplate
            }
          : undefined
      });

      return {
        path: response.path,
        bytesWritten: response.bytes_written
      };
    },

    async repoStatus(repoPath) {
      return mapRepoStatus(await invokeCommand<RawRepoStatusResponse>('repo_status', { repoPath }));
    }
  };
}

function cloneMockRepo(repo: MockRepo): MockRepo {
  return {
    branch: repo.branch,
    detachedHead: repo.detachedHead,
    files: { ...repo.files },
    dirtyFiles: [...repo.dirtyFiles]
  };
}

function defaultMockState(): MockState {
  return {
    repos: {
      [DEMO_REPO_PATH]: {
        branch: 'main',
        detachedHead: false,
        files: {
          'README.md': DEMO_REPO_MARKDOWN,
          'docs/spec.md': DEMO_SPEC_MARKDOWN
        },
        dirtyFiles: []
      }
    }
  };
}

function loadMockState(): MockState {
  if (typeof window === 'undefined') {
    return defaultMockState();
  }

  try {
    const raw = window.localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) {
      return defaultMockState();
    }

    const parsed = JSON.parse(raw) as MockState;
    if (!parsed || typeof parsed !== 'object' || !parsed.repos) {
      return defaultMockState();
    }

    const sanitizedRepos: Record<string, MockRepo> = {};
    for (const [path, repo] of Object.entries(parsed.repos)) {
      if (
        typeof path !== 'string' ||
        !repo ||
        typeof repo !== 'object' ||
        typeof repo.branch !== 'string' && repo.branch !== null ||
        typeof repo.detachedHead !== 'boolean' ||
        !repo.files ||
        !repo.dirtyFiles
      ) {
        continue;
      }

      sanitizedRepos[path] = cloneMockRepo(repo as MockRepo);
    }

    if (!sanitizedRepos[DEMO_REPO_PATH]) {
      sanitizedRepos[DEMO_REPO_PATH] = defaultMockState().repos[DEMO_REPO_PATH];
    }

    return { repos: sanitizedRepos };
  } catch {
    return defaultMockState();
  }
}

function persistMockState(state: MockState): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
}

function createMockClient(): GitClient {
  let state = loadMockState();

  function requireRepo(path: string): MockRepo {
    const repo = state.repos[path];
    if (!repo) {
      throw new GitClientError(
        `No git repository was found at ${path}. Initialize one first.`,
        'NON_GIT_FOLDER'
      );
    }

    return repo;
  }

  function updateRepo(path: string, nextRepo: MockRepo): void {
    state = {
      repos: {
        ...state.repos,
        [path]: cloneMockRepo(nextRepo)
      }
    };
    persistMockState(state);
  }

  return {
    async repoOpen(path) {
      const repo = requireRepo(path);
      return {
        rootPath: path,
        currentBranch: repo.branch,
        detachedHead: repo.detachedHead
      };
    },

    async repoInit(path) {
      const existingRepo = state.repos[path];
      if (existingRepo) {
        return {
          rootPath: path,
          currentBranch: existingRepo.branch,
          detachedHead: existingRepo.detachedHead
        };
      }

      const repo: MockRepo = {
        branch: 'main',
        detachedHead: false,
        files: {},
        dirtyFiles: []
      };

      updateRepo(path, repo);

      return {
        rootPath: path,
        currentBranch: repo.branch,
        detachedHead: repo.detachedHead
      };
    },

    async repoFiles(repoPath) {
      const repo = requireRepo(repoPath);
      return Object.keys(repo.files)
        .filter((path) => path.toLowerCase().endsWith('.md'))
        .sort();
    },

    async fileRead(repoPath, filePath) {
      const repo = requireRepo(repoPath);
      const normalized = normalizeRelativePath(filePath);
      const contents = repo.files[normalized];
      if (contents === undefined) {
        throw new GitClientError(`File not found: ${normalized}`, 'FILE_NOT_FOUND');
      }

      return {
        path: normalized,
        contents
      };
    },

    async fileWrite(repoPath, filePath, contents) {
      const repo = requireRepo(repoPath);
      const normalized = normalizeRelativePath(filePath);
      const dirtySet = new Set(repo.dirtyFiles);
      dirtySet.add(normalized);

      updateRepo(repoPath, {
        ...repo,
        files: {
          ...repo.files,
          [normalized]: contents
        },
        dirtyFiles: [...dirtySet]
      });

      return {
        path: normalized,
        bytesWritten: contents.length
      };
    },

    async fileWriteBinary(repoPath, filePath, bytes) {
      const repo = requireRepo(repoPath);
      const normalized = normalizeRelativePath(filePath);
      const dirtySet = new Set(repo.dirtyFiles);
      dirtySet.add(normalized);

      updateRepo(repoPath, {
        ...repo,
        files: {
          ...repo.files,
          [normalized]: `__hyperdoc_binary__${bytes.length}`
        },
        dirtyFiles: [...dirtySet]
      });

      return {
        path: normalized,
        bytesWritten: bytes.length
      };
    },

    async repoStatus(repoPath) {
      const repo = requireRepo(repoPath);
      return {
        branch: repo.branch,
        detachedHead: repo.detachedHead,
        hasConflicts: false,
        entries: [...repo.dirtyFiles]
          .sort()
          .map((path) => ({
            path,
            states: ['working_tree_modified']
          }))
      };
    }
  };
}

export const gitClient: GitClient = hasTauriRuntime() ? createTauriClient() : createMockClient();

export function isNonGitError(error: unknown): boolean {
  return toGitClientError(error).code === 'NON_GIT_FOLDER';
}
