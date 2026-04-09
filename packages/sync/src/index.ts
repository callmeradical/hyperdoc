export function resolveCollabEndpoint(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    throw new Error('Collaboration endpoint must use ws:// or wss://');
  }
  return url.toString();
}

export {
  CollaborationRuntime,
  OfflineCollaborationQueue,
  createCollaborationRuntime,
  resolveCollaborationConnectionState
} from './collaborationRuntime';
export type {
  CollaborationConnectionSnapshot,
  CollaborationConnectionState,
  CollaborationParticipant,
  CollaborationRuntimeOptions,
  CollaborationRuntimeSnapshot,
  ProviderConnectionStatus
} from './collaborationRuntime';
