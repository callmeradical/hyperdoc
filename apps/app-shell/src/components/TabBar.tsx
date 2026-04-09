export interface WorkspaceTab {
  path: string;
  isActive: boolean;
  isLoading: boolean;
  hasError: boolean;
  isDirty: boolean;
}

export interface TabBarProps {
  tabs: WorkspaceTab[];
  onSelect(path: string): void;
  onClose(path: string): void;
  onMove(path: string, direction: 'left' | 'right'): void;
}

function tabLabel(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const segments = normalized.split('/').filter((segment) => segment.length > 0);
  return segments[segments.length - 1] ?? path;
}

export function TabBar({ tabs, onSelect, onClose, onMove }: TabBarProps) {
  return (
    <nav className="tab-bar" aria-label="Open files">
      {tabs.length === 0 ? <p className="panel-state">No file open.</p> : null}

      {tabs.map((tab) => {
        const tabClasses = [
          'tab-item',
          tab.isActive ? 'tab-item-active' : '',
          tab.isLoading ? 'tab-item-loading' : '',
          tab.hasError ? 'tab-item-error' : '',
          tab.isDirty ? 'tab-item-dirty' : ''
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={tab.path} className={tabClasses}>
            <button
              type="button"
              className="tab-select"
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => onSelect(tab.path)}
            >
              {tab.isDirty ? <span className="tab-dirty-indicator" aria-hidden="true">●</span> : null}
              <span className="tab-label" title={tab.path}>
                {tabLabel(tab.path)}
              </span>
            </button>
            <button
              type="button"
              className="tab-move"
              aria-label={`Move ${tab.path} left`}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => onMove(tab.path, 'left')}
              disabled={tabs[0]?.path === tab.path}
            >
              ←
            </button>
            <button
              type="button"
              className="tab-move"
              aria-label={`Move ${tab.path} right`}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => onMove(tab.path, 'right')}
              disabled={tabs[tabs.length - 1]?.path === tab.path}
            >
              →
            </button>
            <button
              type="button"
              className="tab-close"
              aria-label={`Close ${tab.path}`}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => onClose(tab.path)}
            >
              ×
            </button>
          </div>
        );
      })}
    </nav>
  );
}
