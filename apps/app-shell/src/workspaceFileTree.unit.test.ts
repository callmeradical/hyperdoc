import { describe, expect, it } from 'vitest';
import {
  buildFileTreeIndex,
  listVisibleFileTreeNodes,
  resolveDirectoryIcon,
  resolveFileIcon
} from './workspaceFileTree';

describe('workspaceFileTree', () => {
  it('builds nested directory nodes and lazily lists visible nodes for expanded directories', () => {
    const index = buildFileTreeIndex([
      'README.md',
      'docs/spec.md',
      'docs/guides/setup.md',
      'notes/todo.md'
    ]);

    const rootOnly = listVisibleFileTreeNodes(index, new Set<string>());
    expect(rootOnly.map((entry) => entry.node.path)).toEqual(['docs', 'notes', 'README.md']);

    const docsExpanded = listVisibleFileTreeNodes(index, new Set<string>(['docs']));
    expect(docsExpanded.map((entry) => entry.node.path)).toEqual([
      'docs',
      'docs/guides',
      'docs/spec.md',
      'notes',
      'README.md'
    ]);

    const fullyExpanded = listVisibleFileTreeNodes(
      index,
      new Set<string>(['docs', 'docs/guides', 'notes'])
    );

    expect(fullyExpanded.map((entry) => entry.node.path)).toEqual([
      'docs',
      'docs/guides',
      'docs/guides/setup.md',
      'docs/spec.md',
      'notes',
      'notes/todo.md',
      'README.md'
    ]);
  });

  it('resolves directory and file icons by type', () => {
    expect(resolveDirectoryIcon(false)).toBe('📁');
    expect(resolveDirectoryIcon(true)).toBe('📂');
    expect(resolveFileIcon('docs/spec.md')).toBe('📝');
    expect(resolveFileIcon('src/index.ts')).toBe('⌨️');
    expect(resolveFileIcon('assets/diagram.png')).toBe('🖼️');
    expect(resolveFileIcon('config/settings.toml')).toBe('🧩');
    expect(resolveFileIcon('README')).toBe('📄');
  });
});
