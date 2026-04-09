import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  buildFileTreeIndex,
  listVisibleFileTreeNodes,
  resolveDirectoryIcon,
  resolveFileIcon
} from '../workspaceFileTree';

export interface SidebarFileTreeProps {
  files: string[];
  activeFile: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  onSelectFile(filePath: string): void;
}

export function SidebarFileTree({
  files,
  activeFile,
  isLoading,
  errorMessage,
  onSelectFile
}: SidebarFileTreeProps) {
  const treeIndex = useMemo(() => buildFileTreeIndex(files), [files]);
  const [expandedDirectoryPaths, setExpandedDirectoryPaths] = useState<Set<string>>(
    () => new Set<string>()
  );

  useEffect(() => {
    setExpandedDirectoryPaths((currentPaths) => {
      const nextPaths = new Set<string>();
      currentPaths.forEach((path) => {
        if (treeIndex.childrenByDirectory[path]) {
          nextPaths.add(path);
        }
      });
      return nextPaths;
    });
  }, [treeIndex]);

  const visibleNodes = useMemo(
    () => listVisibleFileTreeNodes(treeIndex, expandedDirectoryPaths),
    [expandedDirectoryPaths, treeIndex]
  );

  const handleToggleDirectory = (directoryPath: string) => {
    setExpandedDirectoryPaths((currentPaths) => {
      const nextPaths = new Set(currentPaths);
      if (nextPaths.has(directoryPath)) {
        nextPaths.delete(directoryPath);
      } else {
        nextPaths.add(directoryPath);
      }
      return nextPaths;
    });
  };

  return (
    <aside className="sidebar-file-tree" aria-label="Repository files">
      <header className="panel-header">
        <h2>Files ({files.length})</h2>
      </header>

      {isLoading ? <p className="panel-state">Loading repository files...</p> : null}
      {!isLoading && errorMessage ? <p className="panel-state panel-state-error">{errorMessage}</p> : null}
      {!isLoading && !errorMessage && files.length === 0 ? (
        <p className="panel-state">No markdown files yet. Create one to start editing.</p>
      ) : null}

      {!isLoading && !errorMessage && files.length > 0 ? (
        <ul className="file-tree-list" role="tree" aria-label="Repository file tree">
          {visibleNodes.map(({ node, depth, isExpanded }) => {
            const hasChildren =
              node.kind === 'directory' && (treeIndex.childrenByDirectory[node.path]?.length ?? 0) > 0;
            const rowStyle = {
              '--file-tree-depth': depth
            } as CSSProperties;

            if (node.kind === 'directory') {
              return (
                <li
                  key={node.path}
                  role="treeitem"
                  aria-expanded={hasChildren ? isExpanded : undefined}
                  style={rowStyle}
                >
                  <button
                    type="button"
                    className="file-tree-item file-tree-item-directory"
                    onClick={() => handleToggleDirectory(node.path)}
                  >
                    <span className="file-tree-item-icon" aria-hidden="true">
                      {resolveDirectoryIcon(isExpanded)}
                    </span>
                    <span className="file-tree-item-label">{node.name}</span>
                  </button>
                </li>
              );
            }

            const isActive = activeFile === node.path;
            return (
              <li key={node.path} role="treeitem" aria-selected={isActive} style={rowStyle}>
                <button
                  type="button"
                  className={isActive ? 'file-tree-item file-tree-item-active' : 'file-tree-item'}
                  onClick={() => onSelectFile(node.path)}
                >
                  <span className="file-tree-item-icon" aria-hidden="true">
                    {resolveFileIcon(node.path)}
                  </span>
                  <span className="file-tree-item-label">{node.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </aside>
  );
}
