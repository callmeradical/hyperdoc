import { useEffect, useMemo, useRef, useState } from 'react';
import { scorePrd, DEFAULT_PRD_GATES, type PrdGate } from '../prdGates';

export interface PrdScoreMarginProps {
  markdown: string;
  gates?: PrdGate[];
  onPublish?(): void;
  onCollaborate?(): void;
  onExportPdf?(): void;
}

export function PrdScoreMargin({ markdown, gates = DEFAULT_PRD_GATES, onPublish, onCollaborate, onExportPdf }: PrdScoreMarginProps) {
  const score = useMemo(() => scorePrd(markdown, gates), [markdown, gates]);
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const circumference = 2 * Math.PI * 22;
  const strokeDashoffset = circumference - (score.percentage / 100) * circumference;

  const color =
    score.percentage >= 80
      ? 'var(--hd-success)'
      : score.percentage >= 50
        ? 'var(--hd-warning)'
        : 'var(--hd-fg-subtle)';

  useEffect(() => {
    if (!isOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [isOpen]);

  return (
    <div className="fab-container" ref={menuRef}>
      {isOpen && (
        <div className="fab-menu">
          {/* Actions */}
          <div className="fab-section">
            {onPublish && (
              <button type="button" className="fab-action fab-action-accent" onClick={() => { setIsOpen(false); onPublish(); }}>
                <span className="fab-action-icon">&#9650;</span>
                <span>Publish</span>
              </button>
            )}
            {onCollaborate && (
              <button type="button" className="fab-action" onClick={() => { setIsOpen(false); onCollaborate(); }}>
                <span className="fab-action-icon">&#128101;</span>
                <span>Collaborate</span>
              </button>
            )}
            <button type="button" className="fab-action">
              <span className="fab-action-icon">&#9998;</span>
              <span>AI Assistant</span>
            </button>
            {onExportPdf && (
              <button type="button" className="fab-action" onClick={() => { setIsOpen(false); onExportPdf(); }}>
                <span className="fab-action-icon">&#128196;</span>
                <span>Export PDF</span>
              </button>
            )}
            <button type="button" className="fab-action">
              <span className="fab-action-icon">&#128337;</span>
              <span>Version History</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className={`fab-btn${isOpen ? ' fab-btn-open' : ''}`}
        onClick={() => setIsOpen((o) => !o)}
        title={`Document score: ${score.percentage}%`}
      >
        <svg width="48" height="48" viewBox="0 0 48 48">
          <circle
            cx="24" cy="24" r="22"
            fill="var(--hd-surface-raised)"
            stroke="var(--hd-border)"
            strokeWidth="1"
          />
          <circle
            cx="24" cy="24" r="18"
            fill="none"
            stroke="var(--hd-border)"
            strokeWidth="2.5"
          />
          <circle
            cx="24" cy="24" r="18"
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform="rotate(-90 24 24)"
            style={{ transition: 'stroke-dashoffset 0.3s ease, stroke 0.3s ease' }}
          />
        </svg>
        <span className="fab-value" style={{ color }}>{score.percentage}</span>
      </button>
    </div>
  );
}
