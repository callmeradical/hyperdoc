import { FileDiffResponse } from '../gitClient';

export interface DiffViewerProps {
  diff: FileDiffResponse | null;
  isLoading: boolean;
  errorMessage: string | null;
}

export function DiffViewer({ diff, isLoading, errorMessage }: DiffViewerProps) {
  return (
    <section className="history-diff-viewer" aria-label="File diff viewer">
      <header className="panel-header">
        <h2>Diff</h2>
      </header>

      {isLoading ? <p className="panel-state">Loading diff...</p> : null}
      {!isLoading && errorMessage ? <p className="panel-state panel-state-error">{errorMessage}</p> : null}
      {!isLoading && !errorMessage && !diff ? (
        <p className="panel-state">Select a commit to view the file diff.</p>
      ) : null}

      {!isLoading && !errorMessage && diff ? (
        <div className="diff-content">
          <p className="panel-state">
            Commit <code>{diff.commitHash.slice(0, 8)}</code>{' '}
            {diff.previousCommitHash ? (
              <>
                against parent <code>{diff.previousCommitHash.slice(0, 8)}</code>
              </>
            ) : (
              '(initial revision)'
            )}
          </p>
          <pre className="diff-patch">{diff.patch}</pre>
        </div>
      ) : null}
    </section>
  );
}
