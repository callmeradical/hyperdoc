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
  return (
    <aside className="sidebar-file-tree" aria-label="Repository files">
      <header className="panel-header">
        <h2>Files</h2>
      </header>

      {isLoading ? <p className="panel-state">Loading repository files...</p> : null}
      {!isLoading && errorMessage ? <p className="panel-state panel-state-error">{errorMessage}</p> : null}
      {!isLoading && !errorMessage && files.length === 0 ? (
        <p className="panel-state">No markdown files yet. Create one to start editing.</p>
      ) : null}

      {!isLoading && !errorMessage && files.length > 0 ? (
        <ul className="file-tree-list">
          {files.map((filePath) => {
            const isActive = activeFile === filePath;
            return (
              <li key={filePath}>
                <button
                  type="button"
                  className={isActive ? 'file-tree-item file-tree-item-active' : 'file-tree-item'}
                  onClick={() => onSelectFile(filePath)}
                >
                  {filePath}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </aside>
  );
}
