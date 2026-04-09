import { describe, expect, it } from 'vitest';
import {
  createWorkspaceTabState,
  getDirtyTabPaths,
  markTabMarkdown,
  markTabSaved,
  moveTabByStep,
  type WorkspaceTabState
} from './workspaceTabs';

describe('workspaceTabs', () => {
  it('tracks dirty state as markdown diverges and converges with saved content', () => {
    const initial = createWorkspaceTabState('# Title\n');
    expect(initial.isDirty).toBe(false);

    const dirty = markTabMarkdown(initial, '# Title\n\nUpdated\n');
    expect(dirty.isDirty).toBe(true);

    const saved = markTabSaved(dirty, '# Title\n\nUpdated\n');
    expect(saved.isDirty).toBe(false);
    expect(saved.savedMarkdown).toBe('# Title\n\nUpdated\n');
  });

  it('reorders tabs by one step in the requested direction', () => {
    const order = ['a.md', 'b.md', 'c.md'];

    expect(moveTabByStep(order, 'b.md', 'left')).toEqual(['b.md', 'a.md', 'c.md']);
    expect(moveTabByStep(order, 'b.md', 'right')).toEqual(['a.md', 'c.md', 'b.md']);
    expect(moveTabByStep(order, 'a.md', 'left')).toEqual(order);
    expect(moveTabByStep(order, 'c.md', 'right')).toEqual(order);
  });

  it('lists dirty tabs in visible tab order', () => {
    const clean = createWorkspaceTabState('clean');
    const dirty = markTabMarkdown(createWorkspaceTabState('original'), 'changed');

    const tabs: Record<string, WorkspaceTabState> = {
      'one.md': dirty,
      'two.md': clean,
      'three.md': dirty
    };

    expect(getDirtyTabPaths(['two.md', 'one.md', 'three.md'], tabs)).toEqual(['one.md', 'three.md']);
  });
});
