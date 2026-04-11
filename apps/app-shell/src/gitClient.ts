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

export interface CommitResponse {
  hash: string;
  message: string;
  changedFiles: string[];
}

export interface CommitLogEntry {
  hash: string;
  message: string;
  author: string;
  timestamp: number;
  changedFiles: string[];
}

export interface RepoBranch {
  name: string;
  isCurrent: boolean;
}

export interface RepoBranchChangeResponse {
  currentBranch: string;
}

export type RepoPushStatus = 'pushed' | 'rejected_non_fast_forward';

export interface RepoPushResponse {
  status: RepoPushStatus;
  branch: string;
  message: string;
  remediation: string | null;
}

export type RepoPullStatus = 'fast_forwarded' | 'up_to_date' | 'manual_merge_required';

export interface RepoPullResponse {
  status: RepoPullStatus;
  branch: string;
  message: string;
}

export interface FileDiffResponse {
  filePath: string;
  commitHash: string;
  previousCommitHash: string | null;
  patch: string;
}

export interface AutoCommitConfig {
  enabled: boolean;
  debounceMs: number;
  messageTemplate: string;
}

export type ExportFormat = 'html' | 'pdf';

export interface ExportDocumentResponse {
  path: string | null;
  bytesWritten: number;
  format: ExportFormat;
  cancelled: boolean;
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
  repoClone(remoteUrl: string, destinationPath: string): Promise<RepoInfo>;
  repoFiles(repoPath: string): Promise<string[]>;
  fileDelete(repoPath: string, filePath: string): Promise<void>;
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
  repoCommit(repoPath: string, message: string): Promise<CommitResponse>;
  repoLog(repoPath: string, limit?: number): Promise<CommitLogEntry[]>;
  repoFileLog(repoPath: string, filePath: string, limit?: number): Promise<CommitLogEntry[]>;
  repoFileDiff(repoPath: string, filePath: string, commitHash: string): Promise<FileDiffResponse>;
  repoPull(repoPath: string): Promise<RepoPullResponse>;
  repoPush(repoPath: string): Promise<RepoPushResponse>;
  repoBranchList(repoPath: string): Promise<RepoBranch[]>;
  repoBranchCreate(
    repoPath: string,
    branchName: string,
    switchAfterCreate?: boolean
  ): Promise<RepoBranchChangeResponse>;
  repoBranchSwitch(repoPath: string, branchName: string): Promise<RepoBranchChangeResponse>;
  exportDocument(
    markdown: string,
    filePathHint: string,
    format: ExportFormat
  ): Promise<ExportDocumentResponse>;
  pickFolder(): Promise<string | null>;
  detectSshKeys(): Promise<SshKeyStatus>;
  checkForUpdates(): Promise<string>;
}

export interface SshKeyStatus {
  hasKeys: boolean;
  keyPaths: string[];
  hasAgent: boolean;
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

interface RawCommitResponse {
  hash: string;
  message: string;
  changed_files: string[];
}

interface RawCommitLogEntry {
  hash: string;
  message: string;
  author: string;
  timestamp: number;
  changed_files: string[];
}

interface RawRepoBranch {
  name: string;
  is_current: boolean;
}

interface RawRepoBranchChangeResponse {
  current_branch: string;
}

interface RawRepoPushResponse {
  status: RepoPushStatus;
  branch: string;
  message: string;
  remediation: string | null;
}

interface RawRepoPullResponse {
  status: RepoPullStatus;
  branch: string;
  message: string;
}

interface RawFileDiffResponse {
  file_path: string;
  commit_hash: string;
  previous_commit_hash: string | null;
  patch: string;
}

interface RawExportDocumentResponse {
  path: string | null;
  bytes_written: number;
  format: ExportFormat;
  cancelled: boolean;
}

interface MockCommit {
  hash: string;
  message: string;
  author: string;
  timestamp: number;
  changedFiles: string[];
  filePatches: Record<string, string>;
}

interface MockRepo {
  branch: string;
  detachedHead: boolean;
  files: Record<string, string>;
  dirtyFiles: string[];
  branches: string[];
  commits: MockCommit[];
  remoteUrl: string | null;
}

interface MockState {
  repos: Record<string, MockRepo>;
}

const MOCK_STORAGE_KEY = 'rorschach.mock.git.v1';
const DEMO_REPO_PATH = '/demo/rorschach';

const DEMO_REPO_MARKDOWN = `# rorschach.md Demo Repository\n\nThis repository is available in web preview mode.\n`;

const DEMO_SPEC_MARKDOWN = `# Product Specification\n\n## Goal\nBuild the workspace shell route for rorschach.md.\n`;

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

function mapCommit(raw: RawCommitResponse): CommitResponse {
  return {
    hash: raw.hash,
    message: raw.message,
    changedFiles: raw.changed_files
  };
}

function mapCommitLogEntry(raw: RawCommitLogEntry): CommitLogEntry {
  return {
    hash: raw.hash,
    message: raw.message,
    author: raw.author,
    timestamp: raw.timestamp,
    changedFiles: raw.changed_files
  };
}

function mapRepoBranch(raw: RawRepoBranch): RepoBranch {
  return {
    name: raw.name,
    isCurrent: raw.is_current
  };
}

function mapRepoBranchChange(raw: RawRepoBranchChangeResponse): RepoBranchChangeResponse {
  return {
    currentBranch: raw.current_branch
  };
}

function mapRepoPush(raw: RawRepoPushResponse): RepoPushResponse {
  return {
    status: raw.status,
    branch: raw.branch,
    message: raw.message,
    remediation: raw.remediation
  };
}

function mapRepoPull(raw: RawRepoPullResponse): RepoPullResponse {
  return {
    status: raw.status,
    branch: raw.branch,
    message: raw.message
  };
}

function mapFileDiff(raw: RawFileDiffResponse): FileDiffResponse {
  return {
    filePath: raw.file_path,
    commitHash: raw.commit_hash,
    previousCommitHash: raw.previous_commit_hash,
    patch: raw.patch
  };
}

function mapExportDocumentResponse(raw: RawExportDocumentResponse): ExportDocumentResponse {
  return {
    path: raw.path,
    bytesWritten: raw.bytes_written,
    format: raw.format,
    cancelled: raw.cancelled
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

    async repoClone(remoteUrl, destinationPath) {
      return mapRepoInfo(
        await invokeCommand<RawRepoInfo>('repo_clone', {
          remoteUrl,
          destinationPath
        })
      );
    },

    async repoFiles(repoPath) {
      return invokeCommand<string[]>('repo_files', { repoPath });
    },

    async fileDelete(repoPath, filePath) {
      await invokeCommand<void>('file_delete', {
        repoPath,
        filePath: normalizeRelativePath(filePath)
      });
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
    },

    async repoCommit(repoPath, message) {
      return mapCommit(await invokeCommand<RawCommitResponse>('repo_commit', { repoPath, message }));
    },

    async repoLog(repoPath, limit) {
      const entries = await invokeCommand<RawCommitLogEntry[]>('repo_log', { repoPath, limit });
      return entries.map(mapCommitLogEntry);
    },

    async repoFileLog(repoPath, filePath, limit) {
      const entries = await invokeCommand<RawCommitLogEntry[]>('repo_file_log', {
        repoPath,
        filePath: normalizeRelativePath(filePath),
        limit
      });
      return entries.map(mapCommitLogEntry);
    },

    async repoFileDiff(repoPath, filePath, commitHash) {
      return mapFileDiff(
        await invokeCommand<RawFileDiffResponse>('repo_file_diff', {
          repoPath,
          filePath: normalizeRelativePath(filePath),
          commitHash
        })
      );
    },

    async repoPull(repoPath) {
      return mapRepoPull(await invokeCommand<RawRepoPullResponse>('repo_pull', { repoPath }));
    },

    async repoPush(repoPath) {
      return mapRepoPush(await invokeCommand<RawRepoPushResponse>('repo_push', { repoPath }));
    },

    async repoBranchList(repoPath) {
      const branches = await invokeCommand<RawRepoBranch[]>('repo_branch_list', { repoPath });
      return branches.map(mapRepoBranch);
    },

    async repoBranchCreate(repoPath, branchName, switchAfterCreate = true) {
      return mapRepoBranchChange(
        await invokeCommand<RawRepoBranchChangeResponse>('repo_branch_create', {
          repoPath,
          branchName,
          switchAfterCreate
        })
      );
    },

    async repoBranchSwitch(repoPath, branchName) {
      return mapRepoBranchChange(
        await invokeCommand<RawRepoBranchChangeResponse>('repo_branch_switch', {
          repoPath,
          branchName
        })
      );
    },

    async exportDocument(markdown, filePathHint, format) {
      return mapExportDocumentResponse(
        await invokeCommand<RawExportDocumentResponse>('export_document', {
          markdown,
          filePathHint,
          format
        })
      );
    },

    async pickFolder() {
      return invokeCommand<string | null>('pick_folder', {});
    },

    async detectSshKeys(): Promise<SshKeyStatus> {
      const raw = await invokeCommand<{ has_keys: boolean; key_paths: string[]; has_agent: boolean }>('detect_ssh_keys', {});
      return { hasKeys: raw.has_keys, keyPaths: raw.key_paths, hasAgent: raw.has_agent };
    },

    async checkForUpdates() {
      return invokeCommand<string>('check_for_updates', {});
    }
  };
}

function cloneMockRepo(repo: MockRepo): MockRepo {
  return {
    branch: repo.branch,
    detachedHead: repo.detachedHead,
    files: { ...repo.files },
    dirtyFiles: [...repo.dirtyFiles],
    branches: [...repo.branches],
    commits: repo.commits.map((commit) => ({
      ...commit,
      changedFiles: [...commit.changedFiles],
      filePatches: { ...commit.filePatches }
    })),
    remoteUrl: repo.remoteUrl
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
        dirtyFiles: [],
        branches: ['main'],
        commits: [],
        remoteUrl: null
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
      if (typeof path !== 'string' || !repo || typeof repo !== 'object') {
        continue;
      }

      const branch = typeof repo.branch === 'string' && repo.branch ? repo.branch : 'main';
      const detachedHead = typeof repo.detachedHead === 'boolean' ? repo.detachedHead : false;
      const files: Record<string, string> =
        repo.files && typeof repo.files === 'object'
          ? Object.fromEntries(
              Object.entries(repo.files as Record<string, unknown>).filter(
                ([filePath, value]) => typeof filePath === 'string' && typeof value === 'string'
              )
            ) as Record<string, string>
          : {};
      const dirtyFiles = Array.isArray(repo.dirtyFiles)
        ? repo.dirtyFiles.filter((entry): entry is string => typeof entry === 'string')
        : [];
      const branches = Array.isArray(repo.branches)
        ? repo.branches.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
        : [branch];
      const commits = Array.isArray(repo.commits)
        ? repo.commits
            .map((entry) => {
              if (!entry || typeof entry !== 'object') {
                return null;
              }

              const hash = typeof entry.hash === 'string' ? entry.hash : '';
              const message = typeof entry.message === 'string' ? entry.message : '';
              const author = typeof entry.author === 'string' ? entry.author : 'rorschach.md Mock <mock@rorschach.local>';
              const timestamp =
                typeof entry.timestamp === 'number' ? entry.timestamp : Math.floor(Date.now() / 1000);
              const changedFiles = Array.isArray(entry.changedFiles)
                ? entry.changedFiles.filter((value): value is string => typeof value === 'string')
                : [];
              const filePatches: Record<string, string> =
                entry.filePatches && typeof entry.filePatches === 'object'
                  ? Object.fromEntries(
                      Object.entries(entry.filePatches as Record<string, unknown>).filter(
                        ([filePath, patch]) => typeof filePath === 'string' && typeof patch === 'string'
                      )
                    ) as Record<string, string>
                  : {};

              if (!hash || !message) {
                return null;
              }

              return {
                hash,
                message,
                author,
                timestamp,
                changedFiles,
                filePatches
              } satisfies MockCommit;
            })
            .filter((entry): entry is MockCommit => entry !== null)
        : [];
      const remoteUrl = typeof repo.remoteUrl === 'string' ? repo.remoteUrl : null;

      sanitizedRepos[path] = {
        branch,
        detachedHead,
        files,
        dirtyFiles,
        branches: Array.from(new Set([branch, ...branches])),
        commits,
        remoteUrl
      };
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

  function buildMockPatch(filePath: string, contents: string): string {
    const normalizedContent = contents.endsWith('\n') ? contents : `${contents}\n`;
    const prefixed = normalizedContent
      .split('\n')
      .filter((line, index, lines) => !(index === lines.length - 1 && line === ''))
      .map((line) => `+${line}`)
      .join('\n');
    return `diff --git a/${filePath} b/${filePath}\n--- a/${filePath}\n+++ b/${filePath}\n@@\n${prefixed}\n`;
  }

  function normalizeLimit(limit: number | undefined): number {
    if (typeof limit !== 'number' || Number.isNaN(limit)) {
      return 50;
    }
    return Math.max(0, Math.floor(limit));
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
        dirtyFiles: [],
        branches: ['main'],
        commits: [],
        remoteUrl: null
      };

      updateRepo(path, repo);

      return {
        rootPath: path,
        currentBranch: repo.branch,
        detachedHead: repo.detachedHead
      };
    },

    async repoClone(remoteUrl, destinationPath) {
      if (state.repos[destinationPath]) {
        throw new GitClientError(`Repository already exists at ${destinationPath}`, 'UNKNOWN');
      }

      const sourceRepo = state.repos[remoteUrl];
      const baseRepo: MockRepo = sourceRepo
        ? cloneMockRepo(sourceRepo)
        : {
            branch: 'main',
            detachedHead: false,
            files: {
              'README.md': `# Cloned Workspace\n\nRemote: ${remoteUrl}\n`,
              'docs/spec.md': '# Specification\n\n- [ ] Describe cloned project goals\n'
            },
            dirtyFiles: [],
            branches: ['main'],
            commits: [],
            remoteUrl
          };

      updateRepo(destinationPath, {
        ...baseRepo,
        dirtyFiles: [],
        remoteUrl
      });

      return {
        rootPath: destinationPath,
        currentBranch: baseRepo.branch,
        detachedHead: baseRepo.detachedHead
      };
    },

    async repoFiles(repoPath) {
      const repo = requireRepo(repoPath);
      return Object.keys(repo.files)
        .filter((path) => path.toLowerCase().endsWith('.md'))
        .sort();
    },

    async fileDelete(repoPath, filePath) {
      const repo = requireRepo(repoPath);
      const normalized = normalizeRelativePath(filePath);
      const nextFiles = { ...repo.files };
      delete nextFiles[normalized];
      const dirtySet = new Set(repo.dirtyFiles);
      dirtySet.add(normalized);

      updateRepo(repoPath, {
        ...repo,
        files: nextFiles,
        dirtyFiles: [...dirtySet]
      });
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
          [normalized]: `__rorschach_binary__${bytes.length}`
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
    },

    async repoCommit(repoPath, message) {
      const repo = requireRepo(repoPath);
      const normalizedMessage = message.trim();
      if (!normalizedMessage) {
        throw new GitClientError('Commit message cannot be empty.', 'UNKNOWN');
      }
      if (repo.dirtyFiles.length === 0) {
        throw new GitClientError('No changes available to commit.', 'UNKNOWN');
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const changedFiles = [...repo.dirtyFiles].sort();
      const filePatches: Record<string, string> = {};
      changedFiles.forEach((filePath) => {
        filePatches[filePath] = buildMockPatch(filePath, repo.files[filePath] ?? '');
      });

      const commit: MockCommit = {
        hash: `mock-${timestamp.toString(16)}-${Math.random().toString(16).slice(2, 10)}`,
        message: normalizedMessage,
        author: 'rorschach.md Mock <mock@rorschach.local>',
        timestamp,
        changedFiles,
        filePatches
      };

      updateRepo(repoPath, {
        ...repo,
        dirtyFiles: [],
        commits: [commit, ...repo.commits]
      });

      return {
        hash: commit.hash,
        message: commit.message,
        changedFiles: commit.changedFiles
      };
    },

    async repoLog(repoPath, limit) {
      const repo = requireRepo(repoPath);
      return repo.commits.slice(0, normalizeLimit(limit)).map((commit) => ({
        hash: commit.hash,
        message: commit.message,
        author: commit.author,
        timestamp: commit.timestamp,
        changedFiles: [...commit.changedFiles]
      }));
    },

    async repoFileLog(repoPath, filePath, limit) {
      const repo = requireRepo(repoPath);
      const normalized = normalizeRelativePath(filePath);
      return repo.commits
        .filter((commit) => commit.changedFiles.includes(normalized))
        .slice(0, normalizeLimit(limit))
        .map((commit) => ({
          hash: commit.hash,
          message: commit.message,
          author: commit.author,
          timestamp: commit.timestamp,
          changedFiles: [...commit.changedFiles]
        }));
    },

    async repoFileDiff(repoPath, filePath, commitHash) {
      const repo = requireRepo(repoPath);
      const normalized = normalizeRelativePath(filePath);
      const commit = repo.commits.find((entry) => entry.hash === commitHash);
      if (!commit) {
        throw new GitClientError(`Commit not found: ${commitHash}`, 'UNKNOWN');
      }

      return {
        filePath: normalized,
        commitHash: commit.hash,
        previousCommitHash: null,
        patch:
          commit.filePatches[normalized] ??
          `No textual diff for ${normalized} in commit ${commit.hash}.`
      };
    },

    async repoPull(repoPath) {
      const repo = requireRepo(repoPath);
      return {
        status: 'up_to_date',
        branch: repo.branch,
        message: 'Already up to date with origin.'
      };
    },

    async repoPush(repoPath) {
      const repo = requireRepo(repoPath);
      return {
        status: 'pushed',
        branch: repo.branch,
        message: 'Pushed local commits to origin.',
        remediation: null
      };
    },

    async repoBranchList(repoPath) {
      const repo = requireRepo(repoPath);
      return repo.branches
        .slice()
        .sort()
        .map((name) => ({
          name,
          isCurrent: name === repo.branch
        }));
    },

    async repoBranchCreate(repoPath, branchName, switchAfterCreate = true) {
      const repo = requireRepo(repoPath);
      const normalizedBranchName = branchName.trim();
      if (!normalizedBranchName) {
        throw new GitClientError('Branch name cannot be empty.', 'UNKNOWN');
      }
      if (repo.branches.includes(normalizedBranchName)) {
        throw new GitClientError(`Branch ${normalizedBranchName} already exists.`, 'UNKNOWN');
      }

      const nextBranch = switchAfterCreate ? normalizedBranchName : repo.branch;
      updateRepo(repoPath, {
        ...repo,
        branch: nextBranch,
        branches: [...repo.branches, normalizedBranchName]
      });

      return {
        currentBranch: nextBranch
      };
    },

    async repoBranchSwitch(repoPath, branchName) {
      const repo = requireRepo(repoPath);
      const normalizedBranchName = branchName.trim();
      if (!repo.branches.includes(normalizedBranchName)) {
        throw new GitClientError(`Branch ${normalizedBranchName} does not exist.`, 'UNKNOWN');
      }

      updateRepo(repoPath, {
        ...repo,
        branch: normalizedBranchName
      });

      return {
        currentBranch: normalizedBranchName
      };
    },

    async exportDocument(markdown, filePathHint, format) {
      const normalizedFormat = format === 'pdf' ? 'pdf' : 'html';
      const exportPayload =
        normalizedFormat === 'html'
          ? `<!doctype html><html><body><pre>${markdown
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;')}</pre></body></html>`
          : markdown;
      const defaultPath = filePathHint
        .replace(/\.[^/.]+$/, '')
        .replace(/\\/g, '/')
        .split('/')
        .filter(Boolean)
        .pop() ?? 'document';
      const suggestedPath = `${defaultPath}.${normalizedFormat}`;

      if (typeof window !== 'undefined') {
        const blob = new Blob([exportPayload], {
          type: normalizedFormat === 'pdf' ? 'application/pdf' : 'text/html;charset=utf-8'
        });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = suggestedPath;
        anchor.click();
        URL.revokeObjectURL(objectUrl);
      }

      return {
        path: suggestedPath,
        bytesWritten: exportPayload.length,
        format: normalizedFormat,
        cancelled: false
      };
    },

    async pickFolder() {
      return prompt('Enter folder path (mock mode):') || null;
    },

    async detectSshKeys(): Promise<SshKeyStatus> {
      return { hasKeys: false, keyPaths: [], hasAgent: false };
    },

    async checkForUpdates() {
      return 'Auto-update integration point is configured for release CI.';
    }
  };
}

export const gitClient: GitClient = hasTauriRuntime() ? createTauriClient() : createMockClient();

export function isNonGitError(error: unknown): boolean {
  return toGitClientError(error).code === 'NON_GIT_FOLDER';
}
