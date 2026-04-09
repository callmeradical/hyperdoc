import { CommitLogEntry } from '../gitClient';

function formatTimestamp(timestamp: number): string {
  if (!Number.isFinite(timestamp)) {
    return 'unknown time';
  }

  return new Date(timestamp * 1000).toLocaleString();
}

export interface CommitListProps {
  commits: CommitLogEntry[];
  isLoading: boolean;
  errorMessage: string | null;
  selectedCommitHash: string | null;
  onSelectCommit(commitHash: string): void;
}

export function CommitList({
  commits,
  isLoading,
  errorMessage,
  selectedCommitHash,
  onSelectCommit
}: CommitListProps) {
  return (
    <section className="history-commit-list" aria-label="File commit history">
      <header className="panel-header">
        <h2>Commit History</h2>
      </header>

      {isLoading ? <p className="panel-state">Loading file history...</p> : null}
      {!isLoading && errorMessage ? <p className="panel-state panel-state-error">{errorMessage}</p> : null}
      {!isLoading && !errorMessage && commits.length === 0 ? (
        <p className="panel-state">No commits found for this file yet.</p>
      ) : null}

      {!isLoading && !errorMessage && commits.length > 0 ? (
        <ul className="commit-list-items">
          {commits.map((commit) => (
            <li key={commit.hash}>
              <button
                type="button"
                className={
                  selectedCommitHash === commit.hash ? 'commit-item commit-item-active' : 'commit-item'
                }
                onClick={() => onSelectCommit(commit.hash)}
              >
                <strong>{commit.message || '(no message)'}</strong>
                <span>{commit.hash.slice(0, 8)}</span>
                <span>{commit.author}</span>
                <span>{formatTimestamp(commit.timestamp)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
