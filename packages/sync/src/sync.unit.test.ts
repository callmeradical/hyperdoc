import { describe, expect, it } from 'vitest';
import { resolveCollabEndpoint } from './index';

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
