import { describe, expect, it } from 'vitest';
import { createPluginHost } from './index';

describe('plugin host integration', () => {
  it('registers plugins and rejects duplicates', () => {
    const host = createPluginHost();
    host.register({ name: 'math', version: '0.1.0' });

    expect(host.list()).toHaveLength(1);
    expect(() => host.register({ name: 'math', version: '0.2.0' })).toThrow(
      'Plugin already registered: math'
    );
  });
});
