export interface StatusBarProps {
  repoLabel: string;
  branch: string | null;
  detachedHead: boolean;
  hasConflicts: boolean;
  changedFiles: number;
  activeFileState: string;
  lastAction: string | null;
}

export function StatusBar({
  repoLabel,
  branch,
  detachedHead,
  hasConflicts,
  changedFiles,
  activeFileState,
  lastAction
}: StatusBarProps) {
  return (
    <footer className="status-bar" aria-live="polite">
      <span>Repo: {repoLabel}</span>
      <span>Branch: {detachedHead ? 'detached HEAD' : (branch ?? 'unborn')}</span>
      <span>Git: {hasConflicts ? 'conflicts' : changedFiles === 0 ? 'clean' : `${changedFiles} changed`}</span>
      <span>File: {activeFileState}</span>
      <span>{lastAction ?? 'Ready'}</span>
    </footer>
  );
}
