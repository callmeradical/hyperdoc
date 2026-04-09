import { RepoBranch } from '../gitClient';

export interface BranchSwitcherProps {
  branches: RepoBranch[];
  isLoading: boolean;
  errorMessage: string | null;
  isPushing: boolean;
  isPulling: boolean;
  draftBranchName: string;
  onDraftBranchNameChange(nextValue: string): void;
  onCreateBranch(): void;
  onSwitchBranch(branchName: string): void;
  onRefreshBranches(): void;
  onPush(): void;
  onPull(): void;
}

export function BranchSwitcher({
  branches,
  isLoading,
  errorMessage,
  isPushing,
  isPulling,
  draftBranchName,
  onDraftBranchNameChange,
  onCreateBranch,
  onSwitchBranch,
  onRefreshBranches,
  onPush,
  onPull
}: BranchSwitcherProps) {
  const hasBranches = branches.length > 0;

  return (
    <section className="branch-switcher" aria-label="Branch controls">
      <header className="panel-header">
        <h2>Branches</h2>
        <button type="button" className="button-secondary" onClick={onRefreshBranches} disabled={isLoading}>
          Refresh
        </button>
      </header>

      <div className="branch-switcher-actions">
        <button type="button" onClick={onPull} disabled={isLoading || isPulling}>
          {isPulling ? 'Pulling...' : 'Pull'}
        </button>
        <button type="button" onClick={onPush} disabled={isLoading || isPushing}>
          {isPushing ? 'Pushing...' : 'Push'}
        </button>
      </div>

      <div className="branch-create-row">
        <input
          type="text"
          value={draftBranchName}
          onChange={(event) => onDraftBranchNameChange(event.target.value)}
          placeholder="draft/spec-v2"
          aria-label="New branch name"
        />
        <button type="button" onClick={onCreateBranch} disabled={isLoading || draftBranchName.trim().length === 0}>
          Create + switch
        </button>
      </div>

      {isLoading ? <p className="panel-state">Loading branches...</p> : null}
      {!isLoading && errorMessage ? <p className="panel-state panel-state-error">{errorMessage}</p> : null}
      {!isLoading && !errorMessage && !hasBranches ? (
        <p className="panel-state">No branches were found for this repository.</p>
      ) : null}

      {!isLoading && !errorMessage && hasBranches ? (
        <ul className="branch-list">
          {branches.map((branch) => (
            <li key={branch.name}>
              <button
                type="button"
                className={branch.isCurrent ? 'branch-item branch-item-active' : 'branch-item'}
                onClick={() => onSwitchBranch(branch.name)}
                disabled={branch.isCurrent}
              >
                {branch.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
