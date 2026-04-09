import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';

export type CollaborationConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export type ProviderConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface CollaborationConnectionSnapshot {
  isOnline: boolean;
  providerStatus: ProviderConnectionStatus;
  hasConnected: boolean;
  isSynced: boolean;
}

export interface CollaborationParticipant {
  clientId: number;
  name: string;
  color: string;
  isLocal: boolean;
}

export interface CollaborationRuntimeSnapshot {
  connectionState: CollaborationConnectionState;
  providerStatus: ProviderConnectionStatus;
  isSynced: boolean;
  pendingOfflineUpdates: number;
  participants: CollaborationParticipant[];
}

export interface CollaborationRuntimeOptions {
  endpoint: string;
  roomId: string;
  displayName: string;
  color: string;
  isOnline?: boolean;
  observeOnline?(listener: (isOnline: boolean) => void): () => void;
}

interface ProviderStatusEvent {
  status: ProviderConnectionStatus;
}

interface ProviderSyncedEvent {
  state: boolean;
}

interface AwarenessUserState {
  name?: unknown;
  color?: unknown;
}

interface AwarenessState {
  user?: AwarenessUserState;
}

const FALLBACK_USER_COLOR = '#0f7a68';

function normalizeParticipantName(value: unknown, fallbackClientId: number): string {
  if (typeof value === 'string') {
    const normalized = value.trim();
    if (normalized.length > 0) {
      return normalized;
    }
  }

  return `Participant ${fallbackClientId}`;
}

function normalizeParticipantColor(value: unknown): string {
  if (typeof value === 'string') {
    const normalized = value.trim();
    if (normalized.length > 0) {
      return normalized;
    }
  }

  return FALLBACK_USER_COLOR;
}

export function resolveCollaborationConnectionState(
  snapshot: CollaborationConnectionSnapshot
): CollaborationConnectionState {
  if (!snapshot.isOnline) {
    return 'offline';
  }

  if (snapshot.providerStatus === 'connected') {
    return 'connected';
  }

  if (snapshot.hasConnected) {
    return 'reconnecting';
  }

  return 'connecting';
}

export class OfflineCollaborationQueue {
  private connected = false;

  private synced = false;

  private pendingUpdates = 0;

  handleProviderStatus(status: ProviderConnectionStatus): void {
    this.connected = status === 'connected';
    if (!this.connected) {
      this.synced = false;
    }
  }

  handleDocumentUpdate(): void {
    if (!this.connected) {
      this.pendingUpdates += 1;
    }
  }

  handleSyncedState(state: boolean): void {
    this.synced = state;
    if (state && this.connected) {
      this.pendingUpdates = 0;
    }
  }

  getPendingUpdates(): number {
    return this.pendingUpdates;
  }

  canSerialize(): boolean {
    return this.connected && this.synced && this.pendingUpdates === 0;
  }
}

export class CollaborationRuntime {
  readonly doc: Y.Doc;

  readonly provider: HocuspocusProvider;

  private readonly queue = new OfflineCollaborationQueue();

  private readonly listeners = new Set<(snapshot: CollaborationRuntimeSnapshot) => void>();

  private providerStatus: ProviderConnectionStatus = 'connecting';

  private hasConnected = false;

  private isSynced = false;

  private isOnline: boolean;

  private unsubscribeOnline: (() => void) | null = null;

  private destroyed = false;

  private readonly handleProviderStatus = (event: ProviderStatusEvent): void => {
    this.providerStatus = event.status;
    if (event.status === 'connected') {
      this.hasConnected = true;
    }

    this.queue.handleProviderStatus(event.status);
    this.emit();
  };

  private readonly handleProviderSynced = (event: ProviderSyncedEvent): void => {
    this.isSynced = Boolean(event.state);
    this.queue.handleSyncedState(Boolean(event.state));
    this.emit();
  };

  private readonly handleAwarenessChange = (): void => {
    this.emit();
  };

  private readonly handleDocumentUpdate = (): void => {
    this.queue.handleDocumentUpdate();
    this.emit();
  };

  constructor(options: CollaborationRuntimeOptions) {
    this.doc = new Y.Doc();
    this.provider = new HocuspocusProvider({
      url: options.endpoint,
      name: options.roomId,
      document: this.doc
    });

    this.isOnline = options.isOnline ?? true;

    const awareness = this.provider.awareness;
    if (awareness) {
      awareness.setLocalStateField('user', {
        name: options.displayName,
        color: options.color
      });
    }

    this.doc.on('update', this.handleDocumentUpdate);
    this.provider.on('status', this.handleProviderStatus);
    this.provider.on('synced', this.handleProviderSynced);
    awareness?.on('change', this.handleAwarenessChange);

    if (options.observeOnline) {
      this.unsubscribeOnline = options.observeOnline((isOnline) => {
        this.isOnline = isOnline;
        this.emit();
      });
    }
  }

  getSnapshot(): CollaborationRuntimeSnapshot {
    const states = this.provider.awareness
      ? Array.from(this.provider.awareness.getStates().entries())
      : [];
    const participants = states
      .map(([clientId, state]): CollaborationParticipant => {
        const awarenessState = (state as AwarenessState | null) ?? {};
        const user = awarenessState.user;

        return {
          clientId,
          name: normalizeParticipantName(user?.name, clientId),
          color: normalizeParticipantColor(user?.color),
          isLocal: clientId === this.doc.clientID
        };
      })
      .sort((left, right) => {
        if (left.isLocal && !right.isLocal) {
          return -1;
        }

        if (!left.isLocal && right.isLocal) {
          return 1;
        }

        return left.name.localeCompare(right.name);
      });

    return {
      connectionState: resolveCollaborationConnectionState({
        isOnline: this.isOnline,
        providerStatus: this.providerStatus,
        hasConnected: this.hasConnected,
        isSynced: this.isSynced
      }),
      providerStatus: this.providerStatus,
      isSynced: this.isSynced,
      pendingOfflineUpdates: this.queue.getPendingUpdates(),
      participants
    };
  }

  subscribe(listener: (snapshot: CollaborationRuntimeSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());

    return () => {
      this.listeners.delete(listener);
    };
  }

  async waitForSynchronized(timeoutMs = 8000): Promise<boolean> {
    if (this.queue.canSerialize()) {
      return true;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;

      const cleanup = () => {
        if (settled) {
          return;
        }

        settled = true;
        this.listeners.delete(onSnapshot);
        globalThis.clearTimeout(timeoutId);
      };

      const onSnapshot = (snapshot: CollaborationRuntimeSnapshot) => {
        if (
          snapshot.providerStatus === 'connected' &&
          snapshot.isSynced &&
          snapshot.pendingOfflineUpdates === 0
        ) {
          cleanup();
          resolve(true);
        }
      };

      const timeoutId = globalThis.setTimeout(() => {
        cleanup();
        resolve(false);
      }, timeoutMs);

      this.listeners.add(onSnapshot);
      onSnapshot(this.getSnapshot());
    });
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;
    this.unsubscribeOnline?.();
    this.unsubscribeOnline = null;

    this.listeners.clear();
    this.doc.off('update', this.handleDocumentUpdate);
    this.provider.awareness?.off('change', this.handleAwarenessChange);
    this.provider.destroy();
    this.doc.destroy();
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export function createCollaborationRuntime(
  options: CollaborationRuntimeOptions
): CollaborationRuntime {
  return new CollaborationRuntime(options);
}
