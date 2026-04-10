import { useMemo } from 'react';
import { scorePrd, DEFAULT_PRD_GATES, type PrdGate } from '../prdGates';

export interface PrdScorePanelProps {
  markdown: string;
  gates?: PrdGate[];
}

export function PrdScorePanel({ markdown, gates = DEFAULT_PRD_GATES }: PrdScorePanelProps) {
  const score = useMemo(() => scorePrd(markdown, gates), [markdown, gates]);

  return (
    <nav className="score-panel" aria-label="Document criteria">
      <div className="score-panel-inner">
        {score.results.map((result) => (
          <div
            key={result.gate.id}
            className={`score-gate${result.passed ? ' score-gate-passed' : ''}`}
            title={result.gate.description}
          >
            <span
              className="score-gate-dot"
              style={{ background: result.passed ? 'var(--hd-success)' : 'var(--hd-border)' }}
            />
            <span className="score-gate-label">{result.gate.label}</span>
          </div>
        ))}
      </div>
    </nav>
  );
}
