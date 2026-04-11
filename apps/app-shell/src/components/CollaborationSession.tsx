import { useCallback, useEffect, useMemo, useState } from 'react';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import { MarkdownEditor, createCoreMarkdownExtensions } from '@rorschach/editor';
import {
  createCollaborationRuntime,
  resolveCollabEndpoint,
  type CollaborationConnectionState,
  type CollaborationRuntime,
  type CollaborationRuntimeSnapshot
} from '@rorschach/sync';
import { gitClient } from '../gitClient';

const DEFAULT_AUTO_COMMIT_CONFIG = {
  enabled: false,
  debounceMs: 500,
  messageTemplate: 'Auto-save {{file_path}} at {{timestamp}}'
};

const COLLAB_SYNC_TIMEOUT_MS = 10_000;

const STATUS_LABELS: Record<CollaborationConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  offline: 'Offline'
};

const EMPTY_RUNTIME_SNAPSHOT: CollaborationRuntimeSnapshot = {
  connectionState: 'connecting',
  providerStatus: 'connecting',
  isSynced: false,
  pendingOfflineUpdates: 0,
  participants: []
};

interface CollaboratorIdentity {
  name: string;
  color: string;
}

export interface CollaborationSessionProps {
  roomId: string;
  collabEndpoint: string;
  onBackToWelcome(): void;
}

function summarizeError(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim().length > 0) {
    return error;
  }

  return 'Unknown error';
}

function createRandomParticipantColor(): string {
  const hue = Math.floor(Math.random() * 360);
  return `hsl(${hue} 72% 42%)`;
}

function readCollaboratorIdentity(): CollaboratorIdentity {
  if (typeof window === 'undefined') {
    return {
      name: 'Local collaborator',
      color: '#0f7a68'
    };
  }

  const storageKey = 'rorschach.collab.identity.v1';

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CollaboratorIdentity>;
      if (typeof parsed.name === 'string' && typeof parsed.color === 'string') {
        const name = parsed.name.trim();
        const color = parsed.color.trim();
        if (name.length > 0 && color.length > 0) {
          return {
            name,
            color
          };
        }
      }
    }
  } catch {
    // Ignore malformed persisted identity and generate a new identity.
  }

  const generatedIdentity: CollaboratorIdentity = {
    name: `Collaborator ${Math.floor(100 + Math.random() * 900)}`,
    color: createRandomParticipantColor()
  };

  window.localStorage.setItem(storageKey, JSON.stringify(generatedIdentity));

  return generatedIdentity;
}

function observeBrowserOnlineState(listener: (isOnline: boolean) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {
      // No-op in non-browser contexts.
    };
  }

  const handleOnline = () => listener(true);
  const handleOffline = () => listener(false);

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}

function buildExtensions(runtime: CollaborationRuntime, identity: CollaboratorIdentity) {
  return [
    ...createCoreMarkdownExtensions({ history: false }),
    Collaboration.configure({
      document: runtime.doc
    }),
    CollaborationCursor.configure({
      provider: runtime.provider,
      user: {
        name: identity.name,
        color: identity.color
      }
    })
  ];
}

export function CollaborationSession({ roomId, collabEndpoint, onBackToWelcome }: CollaborationSessionProps) {
  const identity = useMemo(() => readCollaboratorIdentity(), []);
  const [markdown, setMarkdown] = useState('');
  const [runtime, setRuntime] = useState<CollaborationRuntime | null>(null);
  const [runtimeSnapshot, setRuntimeSnapshot] = useState<CollaborationRuntimeSnapshot>(
    EMPTY_RUNTIME_SNAPSHOT
  );
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<string | null>(null);
  const [repoPath, setRepoPath] = useState('/demo/rorschach');
  const [filePath, setFilePath] = useState(`collab/${roomId}.md`);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let nextRuntime: CollaborationRuntime;

    try {
      const endpoint = resolveCollabEndpoint(collabEndpoint);
      nextRuntime = createCollaborationRuntime({
        endpoint,
        roomId,
        displayName: identity.name,
        color: identity.color,
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
        observeOnline: observeBrowserOnlineState
      });
    } catch (error) {
      setSessionError(summarizeError(error));
      return;
    }

    setSessionError(null);
    setRuntime(nextRuntime);

    const unsubscribeSnapshot = nextRuntime.subscribe((snapshot) => {
      setRuntimeSnapshot(snapshot);
    });

    return () => {
      unsubscribeSnapshot();
      nextRuntime.destroy();
      setRuntime(null);
    };
  }, [collabEndpoint, identity.color, identity.name, roomId]);

  const extensions = useMemo(() => {
    if (!runtime) {
      return null;
    }

    return buildExtensions(runtime, identity);
  }, [identity, runtime]);

  const handleSave = useCallback(
    async (nextMarkdown: string) => {
      if (!runtime) {
        setLastAction('Collaboration session is not ready yet.');
        return;
      }

      const normalizedRepoPath = repoPath.trim();
      const normalizedFilePath = filePath.trim();

      if (normalizedRepoPath.length === 0 || normalizedFilePath.length === 0) {
        setLastAction('Repository path and file path are required before saving.');
        return;
      }

      setIsSaving(true);
      try {
        const synchronized = await runtime.waitForSynchronized(COLLAB_SYNC_TIMEOUT_MS);
        if (!synchronized) {
          throw new Error(
            'Collaboration updates are still queued offline. Reconnect and wait for merge before saving.'
          );
        }

        const writeResponse = await gitClient.fileWrite(
          normalizedRepoPath,
          normalizedFilePath,
          nextMarkdown,
          DEFAULT_AUTO_COMMIT_CONFIG
        );

        setLastAction(
          `Saved merged markdown to ${writeResponse.path} (${writeResponse.bytesWritten} bytes).`
        );
      } catch (error) {
        setLastAction(`Save failed: ${summarizeError(error)}`);
      } finally {
        setIsSaving(false);
      }
    },
    [filePath, repoPath, runtime]
  );

  const statusLabel = STATUS_LABELS[runtimeSnapshot.connectionState];

  return (
    <main className="workspace-layout">
      <header className="workspace-header collab-header">
        <div>
          <h1>Collaboration Room: {roomId}</h1>
          <p>Endpoint: {collabEndpoint}</p>
          <p>
            You are <strong>{identity.name}</strong>
          </p>
        </div>
        <div className="workspace-header-actions">
          <span className={`collab-state-pill collab-state-${runtimeSnapshot.connectionState}`}>
            {statusLabel}
          </span>
          <button type="button" className="button-secondary" onClick={onBackToWelcome}>
            Back to welcome
          </button>
        </div>
      </header>

      <section className="collab-shell">
        <aside className="collab-presence-panel">
          <h2>Presence</h2>
          <p className="panel-state">
            Provider: <strong>{runtimeSnapshot.providerStatus}</strong>
          </p>
          <p className="panel-state">
            CRDT sync: <strong>{runtimeSnapshot.isSynced ? 'up to date' : 'pending sync'}</strong>
          </p>
          <p className="panel-state">
            Queued offline operations: <strong>{runtimeSnapshot.pendingOfflineUpdates}</strong>
          </p>
          <ul className="collab-participant-list" aria-label="Online participants">
            {runtimeSnapshot.participants.length > 0 ? (
              runtimeSnapshot.participants.map((participant) => (
                <li key={participant.clientId} className="collab-participant-item">
                  <span
                    className="collab-participant-swatch"
                    style={{ backgroundColor: participant.color }}
                    aria-hidden="true"
                  />
                  <span>
                    {participant.name}
                    {participant.isLocal ? ' (you)' : ''}
                  </span>
                </li>
              ))
            ) : (
              <li className="panel-state">No participants visible yet.</li>
            )}
          </ul>

          <div className="collab-save-targets" aria-label="Git save target">
            <label htmlFor="collab-repo-path">Repository path</label>
            <input
              id="collab-repo-path"
              type="text"
              value={repoPath}
              onChange={(event) => setRepoPath(event.target.value)}
            />
            <label htmlFor="collab-file-path">File path</label>
            <input
              id="collab-file-path"
              type="text"
              value={filePath}
              onChange={(event) => setFilePath(event.target.value)}
            />
          </div>

          {sessionError ? <p className="panel-state panel-state-error">{sessionError}</p> : null}
          {lastAction ? <p className="panel-state">{lastAction}</p> : null}
        </aside>

        <section className="workspace-main collab-editor-panel">
          {extensions ? (
            <MarkdownEditor
              documentKey={`collab-${roomId}`}
              markdown={markdown}
              mode="visual"
              saveLabel={isSaving ? 'Saving merged state...' : 'Save merged markdown'}
              extensions={extensions}
              onChange={setMarkdown}
              onSave={(nextMarkdown) => {
                void handleSave(nextMarkdown);
              }}
            />
          ) : (
            <p className="panel-state">Starting collaboration connection...</p>
          )}
        </section>
      </section>
    </main>
  );
}
