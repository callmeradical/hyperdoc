import { useCallback, useEffect, useRef, useState } from 'react';
import { askClaude, renderMarkdown } from '../aiClient';

export interface SelectionToolbarProps {
  containerSelector: string;
  markdown: string;
  onReplaceSelection?(replacement: string): void;
}

interface MenuState {
  visible: boolean;
  x: number;
  y: number;
  selectedText: string;
}

interface ActionResult {
  loading: boolean;
  text: string;
}

const ACTIONS = [
  { id: 'rewrite', label: 'Rewrite', prompt: 'Rewrite the following text to be clearer and more professional. Return only the rewritten text, no explanation:\n\n' },
  { id: 'shorter', label: 'Make shorter', prompt: 'Make the following text more concise while keeping the meaning. Return only the shortened text:\n\n' },
  { id: 'longer', label: 'Expand', prompt: 'Expand the following text with more detail and depth. Return only the expanded text:\n\n' },
  { id: 'tone', label: 'More formal', prompt: 'Rewrite the following text in a more formal, professional tone. Return only the rewritten text:\n\n' },
  { id: 'fix', label: 'Fix grammar', prompt: 'Fix any grammar, spelling, or punctuation errors in the following text. Return only the corrected text:\n\n' },
  { id: 'explain', label: 'Explain', prompt: 'Explain the following text simply:\n\n' },
];

export function SelectionToolbar({ containerSelector, markdown, onReplaceSelection }: SelectionToolbarProps) {
  const [menu, setMenu] = useState<MenuState>({ visible: false, x: 0, y: 0, selectedText: '' });
  const [result, setResult] = useState<ActionResult>({ loading: false, text: '' });
  const menuRef = useRef<HTMLDivElement>(null);

  const checkSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) return;

    const container = document.querySelector(containerSelector);
    if (!container) return;

    const anchorNode = sel.anchorNode;
    if (!anchorNode || !container.contains(anchorNode)) return;

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    setMenu({
      visible: true,
      x: rect.left + rect.width / 2,
      y: rect.top - 8,
      selectedText: sel.toString()
    });
    setResult({ loading: false, text: '' });
  }, [containerSelector]);

  useEffect(() => {
    const container = document.querySelector(containerSelector);
    if (!container) return;

    const handleMouseUp = () => {
      // Small delay to let the selection finalize
      setTimeout(checkSelection, 10);
    };

    container.addEventListener('mouseup', handleMouseUp);
    return () => container.removeEventListener('mouseup', handleMouseUp);
  }, [containerSelector, checkSelection]);

  // Hide menu when clicking outside
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu((m) => ({ ...m, visible: false }));
        setResult({ loading: false, text: '' });
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, []);

  const handleAction = useCallback(async (prompt: string) => {
    setResult({ loading: true, text: '' });
    const res = await askClaude(prompt + menu.selectedText, markdown);
    setResult({ loading: false, text: res.error ?? res.text });
  }, [menu.selectedText, markdown]);

  if (!menu.visible || !menu.selectedText) return null;

  return (
    <div
      ref={menuRef}
      className="sel-toolbar"
      style={{ left: menu.x, top: menu.y }}
    >
      {!result.text && !result.loading && (
        <div className="sel-toolbar-actions">
          {ACTIONS.map((action) => (
            <button
              key={action.id}
              type="button"
              className="sel-toolbar-btn"
              onClick={() => void handleAction(action.prompt)}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      {result.loading && (
        <div className="sel-toolbar-result">
          <span className="ai-response-loading">Thinking...</span>
        </div>
      )}

      {result.text && (
        <div className="sel-toolbar-result">
          <div className="sel-toolbar-result-text" dangerouslySetInnerHTML={{ __html: renderMarkdown(result.text) }} />
          {onReplaceSelection && (
            <button
              type="button"
              className="sel-toolbar-replace"
              onClick={() => {
                onReplaceSelection(result.text);
                setMenu((m) => ({ ...m, visible: false }));
                setResult({ loading: false, text: '' });
              }}
            >
              Replace selection
            </button>
          )}
          <button
            type="button"
            className="sel-toolbar-dismiss"
            onClick={() => setResult({ loading: false, text: '' })}
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}
