import { useEffect, useMemo, useRef, useState } from 'react';
import { scorePrd, DEFAULT_PRD_GATES, type PrdGate } from '../prdGates';
import { getContextualActions, renderMarkdown, looksInsertable } from '../aiClient';
import { sendMessage as agentSend, loadConversation, resetConversation, type ToolResult, type ConversationMessage } from '../agent';

export interface PrdScoreMarginProps {
  markdown: string;
  gates?: PrdGate[];
  onPublish?(): void;
  onCollaborate?(): void;
  onExportPdf?(): void;
  onInsertContent?(content: string): void;
  onReplaceContent?(content: string): void;
  onReplaceSelection?(find: string, replacement: string): void;
  onSetStatus?(status: string): void;
  autoOpenChat?: boolean;
  onAutoOpenHandled?(): void;
  documentPath: string | null;
  allDocuments?: string[];
}

export function PrdScoreMargin({ markdown, gates = DEFAULT_PRD_GATES, onPublish, onCollaborate, onExportPdf, onInsertContent, onReplaceContent, onReplaceSelection, onSetStatus, autoOpenChat, onAutoOpenHandled, documentPath, allDocuments }: PrdScoreMarginProps) {
  const score = useMemo(() => scorePrd(markdown, gates), [markdown, gates]);
  const [isOpen, setIsOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<ConversationMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Load persisted conversation when document changes
  useEffect(() => {
    const conv = loadConversation(documentPath);
    setChatHistory(conv.messages);
  }, [documentPath]);

  const handleToolCalls = (toolCalls: ToolResult[]) => {
    for (const call of toolCalls) {
      switch (call.toolName) {
        case 'replace_document':
          onReplaceContent?.(call.input.content);
          break;
        case 'insert_section':
          onInsertContent?.(call.input.content);
          break;
        case 'replace_selection':
          onReplaceSelection?.(call.input.find, call.input.replacement);
          break;
        case 'set_document_status':
          onSetStatus?.(call.input.status);
          break;
      }
    }
  };

  const sendMessage = (prompt: string) => {
    setChatHistory((prev) => [...prev, { role: 'user', content: prompt, timestamp: Date.now() }]);
    setAiLoading(true);

    void agentSend(prompt, {
      documentPath,
      documentContent: markdown,
      allDocuments
    }).then((res) => {
      setAiLoading(false);
      if (res.error) {
        setChatHistory((prev) => [...prev, { role: 'assistant', content: res.error ?? 'Unknown error', timestamp: Date.now() }]);
      } else {
        setChatHistory(res.conversation.messages);
        if (res.toolCalls.length > 0) {
          handleToolCalls(res.toolCalls);
        }
      }
    });
  };

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, aiLoading]);

  // Auto-open chat when triggered by parent (e.g., new doc created)
  useEffect(() => {
    if (autoOpenChat) {
      setIsChatOpen(true);
      setIsOpen(false);
      setChatHistory(resetConversation(documentPath).messages);
      void 0;
      onAutoOpenHandled?.();
    }
  }, [autoOpenChat, onAutoOpenHandled, documentPath]);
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

  // Toggle blur on the editor area when FAB or chat is active
  useEffect(() => {
    const editorArea = document.querySelector('.editor-area');
    if (!editorArea) return;
    if (isOpen || isChatOpen) {
      editorArea.classList.add('editor-area-blurred');
    } else {
      editorArea.classList.remove('editor-area-blurred');
    }
    return () => editorArea.classList.remove('editor-area-blurred');
  }, [isOpen, isChatOpen]);

  return (
    <div className="fab-container" ref={menuRef}>
      {isOpen && (() => {
        const actions = [
          onPublish ? { icon: '\u25B2', label: 'Publish', accent: true, handler: () => { setIsOpen(false); onPublish(); } } : null,
          onCollaborate ? { icon: '\uD83D\uDC65', label: 'Collaborate', handler: () => { setIsOpen(false); onCollaborate(); } } : null,
          { icon: '\u270E', label: 'AI Assistant', handler: () => { setIsOpen(false); setIsChatOpen(true); setChatInput(''); } },
          onExportPdf ? { icon: '\uD83D\uDCC4', label: 'Export PDF', handler: () => { setIsOpen(false); onExportPdf(); } } : null,
          { icon: '\uD83D\uDD51', label: 'Version History', handler: () => {} }
        ].filter(Boolean) as { icon: string; label: string; accent?: boolean; handler: () => void }[];

        return actions.map((action, i) => (
          <button
            key={action.label}
            type="button"
            className={`fab-flyout${action.accent ? ' fab-flyout-accent' : ''}`}
            style={{
              bottom: `${60 + i * 48}px`,
              animationDelay: `${i * 40}ms`
            }}
            onClick={action.handler}
            title={action.label}
          >
            <span className="fab-flyout-icon">{action.icon}</span>
            <span className="fab-flyout-label">{action.label}</span>
          </button>
        ));
      })()}

      {isChatOpen && (
        <div className="ai-bar-overlay">
          <div className="ai-quick-actions">
            {getContextualActions(markdown).map((qa) => (
              <button
                key={qa.id}
                type="button"
                className="ai-quick-chip"
                disabled={aiLoading}
                onClick={() => {
                  const extraContext = chatInput.trim();
                  const fullPrompt = extraContext
                    ? `${qa.prompt}\n\nAdditional context from the user: ${extraContext}`
                    : qa.prompt;
                  setChatInput('');
                  sendMessage(fullPrompt);
                }}
              >
                <span className="ai-quick-icon">{qa.icon}</span>
                {qa.label}
              </button>
            ))}
          </div>
          <div className="ai-bar">
            <input
              className="ai-bar-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={score.percentage < 20 ? 'Describe your feature and hit Generate PRD...' : 'Ask AI anything...'}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && chatInput.trim()) {
                  e.preventDefault();
                  const prompt = chatInput.trim();
                  setChatInput('');
                  sendMessage(prompt);
                }
                if (e.key === 'Escape') {
                  setIsChatOpen(false);
                  setChatHistory(resetConversation(documentPath).messages);
                  void 0;
                }
              }}
            />
            <span className="ai-bar-submit">Submit &#9166;</span>
          </div>
        </div>
      )}

      {chatHistory.length > 0 && (
        <div className="ai-response-overlay">
          <div className="ai-response-panel">
            <button type="button" className="ai-response-close" onClick={() => { setChatHistory(resetConversation(documentPath).messages); setIsChatOpen(false); }}>&times;</button>
            <div className="ai-chat-thread">
              {chatHistory.map((msg, i) => (
                <div key={i} className={`ai-chat-msg ai-chat-msg-${msg.role}`}>
                  {msg.role === 'user' ? (
                    <div className="ai-chat-msg-user-text">{msg.content}</div>
                  ) : (
                    <div className="ai-chat-msg-ai-text" dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }} />
                  )}
                  {msg.role === 'assistant' && i === chatHistory.length - 1 && looksInsertable(msg.content) && (
                    <div className="ai-response-actions">
                      <button
                        type="button"
                        className="ai-action-insert"
                        onClick={() => {
                          onInsertContent?.(msg.content);
                          void 0;
                        }}
                      >
                        Append to document
                      </button>
                      <button
                        type="button"
                        className="ai-action-replace"
                        onClick={() => {
                          onReplaceContent?.(msg.content);
                          void 0;
                        }}
                      >
                        Replace document
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {aiLoading && (
                <div className="ai-chat-msg ai-chat-msg-assistant">
                  <span className="ai-response-loading">Thinking...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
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
            fill="transparent"
            stroke="rgba(255,255,255,0.1)"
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
