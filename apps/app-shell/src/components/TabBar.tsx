export interface WorkspaceTab {
  path: string;
  isActive: boolean;
  isLoading: boolean;
  hasError: boolean;
}

export interface TabBarProps {
  tabs: WorkspaceTab[];
  onSelect(path: string): void;
  onClose(path: string): void;
}

export function TabBar({ tabs, onSelect, onClose }: TabBarProps) {
  return (
    <nav className="tab-bar" aria-label="Open files">
      {tabs.length === 0 ? <p className="panel-state">No file open.</p> : null}

      {tabs.map((tab) => {
        const tabClasses = [
          'tab-item',
          tab.isActive ? 'tab-item-active' : '',
          tab.isLoading ? 'tab-item-loading' : '',
          tab.hasError ? 'tab-item-error' : ''
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={tab.path} className={tabClasses}>
            <button type="button" className="tab-select" onClick={() => onSelect(tab.path)}>
              {tab.path}
            </button>
            <button
              type="button"
              className="tab-close"
              aria-label={`Close ${tab.path}`}
              onClick={() => onClose(tab.path)}
            >
              x
            </button>
          </div>
        );
      })}
    </nav>
  );
}
