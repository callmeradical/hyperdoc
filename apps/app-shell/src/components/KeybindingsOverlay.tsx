import { useEffect, useMemo } from 'react';
import { getKeybindings, getKeybindingCategories } from '../settings/keybindings';

export interface KeybindingsOverlayProps {
  onClose(): void;
}

export function KeybindingsOverlay({ onClose }: KeybindingsOverlayProps) {
  const bindings = useMemo(getKeybindings, []);
  const categories = useMemo(getKeybindingCategories, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div className="kb-overlay" onClick={onClose}>
      <div className="kb-panel" onClick={(e) => e.stopPropagation()}>
        <div className="kb-header">
          <h2 className="kb-title">Keyboard Shortcuts</h2>
          <button type="button" className="kb-close" onClick={onClose}>Esc</button>
        </div>
        <div className="kb-list">
          {categories.map((cat) => (
            <div key={cat}>
              <div className="kb-cat">{cat}</div>
              {bindings.filter((b) => b.category === cat).map((kb) => (
                <div key={kb.id} className="kb-row">
                  <span className="kb-action">{kb.label}</span>
                  <kbd className="kb-keys">{kb.keys}</kbd>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
