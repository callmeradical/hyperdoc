import { describe, expect, it } from 'vitest';
import {
  OfflineCollaborationQueue,
  resolveCollabEndpoint,
  resolveCollaborationConnectionState
} from './index';

describe('resolveCollabEndpoint', () => {
  it('normalizes a valid websocket url', () => {
    expect(resolveCollabEndpoint('ws://127.0.0.1:1234')).toBe('ws://127.0.0.1:1234/');
  });

  it('rejects non-websocket protocols', () => {
    expect(() => resolveCollabEndpoint('https://example.com')).toThrow(
      'Collaboration endpoint must use ws:// or wss://'
    );
  });
});

describe('resolveCollaborationConnectionState', () => {
  it('reports offline when browser network is unavailable', () => {
    expect(
      resolveCollaborationConnectionState({
        isOnline: false,
        providerStatus: 'connected',
        hasConnected: true,
        isSynced: true
      })
    ).toBe('offline');
  });

  it('reports connected when websocket transport is connected', () => {
    expect(
      resolveCollaborationConnectionState({
        isOnline: true,
        providerStatus: 'connected',
        hasConnected: true,
        isSynced: false
      })
    ).toBe('connected');
  });

  it('reports reconnecting after a drop following prior connection', () => {
    expect(
      resolveCollaborationConnectionState({
        isOnline: true,
        providerStatus: 'disconnected',
        hasConnected: true,
        isSynced: false
      })
    ).toBe('reconnecting');
  });

  it('reports connecting before the first successful connection', () => {
    expect(
      resolveCollaborationConnectionState({
        isOnline: true,
        providerStatus: 'connecting',
        hasConnected: false,
        isSynced: false
      })
    ).toBe('connecting');
  });
});

describe('OfflineCollaborationQueue', () => {
  it('queues document updates while disconnected and clears after sync', () => {
    const queue = new OfflineCollaborationQueue();

    queue.handleProviderStatus('disconnected');
    queue.handleDocumentUpdate();
    queue.handleDocumentUpdate();

    expect(queue.getPendingUpdates()).toBe(2);
    expect(queue.canSerialize()).toBe(false);

    queue.handleProviderStatus('connected');
    queue.handleSyncedState(true);

    expect(queue.getPendingUpdates()).toBe(0);
    expect(queue.canSerialize()).toBe(true);
  });

  it('keeps serialization blocked while connected but unsynced', () => {
    const queue = new OfflineCollaborationQueue();

    queue.handleProviderStatus('connected');
    queue.handleSyncedState(false);

    expect(queue.canSerialize()).toBe(false);
  });
});
