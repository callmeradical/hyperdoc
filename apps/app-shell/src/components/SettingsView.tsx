import { useEffect, useRef, useState, useCallback } from 'react';
import { loadConversation, listAllConversationKeys, clearAllConversations, clearConversation, getRegisteredModels } from '../agent';
import { loadMemory, saveMemory, type AgentMemory } from '../agent/memory';
import { getCoreValue, setCoreValue, getPluginValue, setPluginValue } from '../settings/store';

export interface SettingsValues {
  theme: 'dark' | 'light';
  editorFontSize: number;
  publishTarget: string;
  anthropicApiKey: string;
  editorMaxWidth: string;
  fontFamily: string;
}

export interface SettingsViewProps {
  values: SettingsValues;
  onSave(values: SettingsValues): void;
  onClose(): void;
}

const SECTIONS = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'editor', label: 'Editor' },
  { id: 'publishing', label: 'Publishing' },
  { id: 'ai', label: 'AI Assistant' },
  { id: 'history', label: 'History & Memory' },
];

const FONT_SIZE_OPTIONS = [14, 16, 17, 18, 20, 22, 24];

export function SettingsView({ values, onSave, onClose }: SettingsViewProps) {
  const [draft, setDraft] = useState<SettingsValues>(values);
  const [devMode, setDevMode] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [conversationKeys, setConversationKeys] = useState<string[]>([]);
  const [memory, setMemory] = useState<AgentMemory>(loadMemory);
  const [selectedModel, setSelectedModel] = useState(() => getCoreValue('ai.selectedModel') || 'claude-sonnet-4-20250514');
  const [anthropicKey, setAnthropicKey] = useState(() => getPluginValue('anthropic', 'apiKey'));
  const [openaiKey, setOpenaiKey] = useState(() => getPluginValue('openai', 'apiKey'));
  const [openrouterKey, setOpenrouterKey] = useState(() => getPluginValue('openrouter', 'apiKey'));
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(() => getPluginValue('openai', 'baseUrl') || 'https://api.openai.com/v1');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState(() => getPluginValue('ollama', 'baseUrl') || 'http://localhost:11434');

  const refreshHistory = useCallback(() => {
    setConversationKeys(listAllConversationKeys());
    setMemory(loadMemory());
  }, []);

  useEffect(() => { refreshHistory(); }, [refreshHistory]);

  useEffect(() => {
    setDraft(values);
  }, [values]);

  const update = <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const handleSave = () => {
    if (devMode) {
      try {
        const parsed = JSON.parse(jsonText);
        onSave(parsed as SettingsValues);
      } catch {
        // invalid JSON, don't save
      }
      return;
    }
    setCoreValue('ai.selectedModel', selectedModel);
    setPluginValue('anthropic', 'apiKey', anthropicKey);
    setPluginValue('openai', 'apiKey', openaiKey);
    setPluginValue('openrouter', 'apiKey', openrouterKey);
    setPluginValue('openai', 'baseUrl', openaiBaseUrl);
    setPluginValue('ollama', 'baseUrl', ollamaBaseUrl);
    onSave(draft);
  };

  const toggleDevMode = () => {
    if (!devMode) {
      setJsonText(JSON.stringify(draft, null, 2));
    } else {
      try {
        setDraft(JSON.parse(jsonText) as SettingsValues);
      } catch {
        // keep existing draft
      }
    }
    setDevMode((d) => !d);
  };

  const scrollToSection = (id: string) => {
    const el = scrollRef.current?.querySelector(`#settings-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="settings-view">
      <nav className="settings-toc">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" className="settings-toc-item" onClick={() => scrollToSection(s.id)}>
            {s.label}
          </button>
        ))}
      </nav>

      <div className="settings-content" ref={scrollRef}>
        <div className="settings-header">
          <h1 className="settings-title">Settings</h1>
          <div className="settings-header-actions">
            <button type="button" className="wlc-btn-ghost" onClick={toggleDevMode}>
              {devMode ? 'Simple' : 'JSON'}
            </button>
            <button type="button" className="wlc-btn-ghost" onClick={onClose}>Close</button>
          </div>
        </div>

        {devMode ? (
          <textarea
            className="settings-json-editor"
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            spellCheck={false}
          />
        ) : (
        <>
        <section id="settings-appearance" className="settings-section">
          <h2 className="settings-section-title">Appearance</h2>

          <div className="settings-field">
            <label className="settings-label">Theme</label>
            <div className="settings-toggle-group">
              <button
                type="button"
                className={`settings-toggle${draft.theme === 'dark' ? ' settings-toggle-active' : ''}`}
                onClick={() => update('theme', 'dark')}
              >
                Dark
              </button>
              <button
                type="button"
                className={`settings-toggle${draft.theme === 'light' ? ' settings-toggle-active' : ''}`}
                onClick={() => update('theme', 'light')}
              >
                Light
              </button>
            </div>
          </div>
        </section>

        <section id="settings-editor" className="settings-section">
          <h2 className="settings-section-title">Editor</h2>

          <div className="settings-field">
            <label className="settings-label">Font size</label>
            <div className="settings-toggle-group">
              {FONT_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`settings-toggle${draft.editorFontSize === size ? ' settings-toggle-active' : ''}`}
                  onClick={() => update('editorFontSize', size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-max-width">Content max width</label>
            <input
              id="settings-max-width"
              className="settings-input"
              type="text"
              value={draft.editorMaxWidth}
              onChange={(e) => update('editorMaxWidth', e.target.value)}
            />
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-font">Font family</label>
            <input
              id="settings-font"
              className="settings-input"
              type="text"
              value={draft.fontFamily}
              onChange={(e) => update('fontFamily', e.target.value)}
            />
          </div>
        </section>

        <section id="settings-publishing" className="settings-section">
          <h2 className="settings-section-title">Publishing</h2>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-publish-target">Target repository path</label>
            <input
              id="settings-publish-target"
              className="settings-input"
              type="text"
              value={draft.publishTarget}
              onChange={(e) => update('publishTarget', e.target.value)}
              placeholder="/path/to/target-repo"
            />
            <p className="settings-hint">The git repository where published documents are committed.</p>
          </div>
        </section>

        <section id="settings-ai" className="settings-section">
          <h2 className="settings-section-title">AI Assistant</h2>

          <div className="settings-field">
            <label className="settings-label">Model</label>
            <div className="settings-toggle-group">
              {getRegisteredModels().map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`settings-toggle${selectedModel === m.id ? ' settings-toggle-active' : ''}`}
                  onClick={() => setSelectedModel(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-anthropic-key">Anthropic API key</label>
            <input
              id="settings-anthropic-key"
              className="settings-input"
              type="password"
              value={anthropicKey}
              onChange={(e) => setAnthropicKey(e.target.value)}
              placeholder="sk-ant-..."
            />
            <p className="settings-hint">Required for Claude models.</p>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-openai-key">OpenAI API key</label>
            <input
              id="settings-openai-key"
              className="settings-input"
              type="password"
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
              placeholder="sk-..."
            />
            <p className="settings-hint">Required for GPT models.</p>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-openrouter-key">OpenRouter API key</label>
            <input
              id="settings-openrouter-key"
              className="settings-input"
              type="password"
              value={openrouterKey}
              onChange={(e) => setOpenrouterKey(e.target.value)}
              placeholder="sk-or-..."
            />
            <p className="settings-hint">Access Claude, GPT, Gemini, Llama, DeepSeek and more via one key. Get one at openrouter.ai.</p>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-openai-base">OpenAI-compatible base URL</label>
            <input
              id="settings-openai-base"
              className="settings-input"
              type="text"
              value={openaiBaseUrl}
              onChange={(e) => setOpenaiBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
            />
            <p className="settings-hint">Change this to use Groq, Together, Mistral, or any OpenAI-compatible API.</p>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="settings-ollama-base">Ollama base URL</label>
            <input
              id="settings-ollama-base"
              className="settings-input"
              type="text"
              value={ollamaBaseUrl}
              onChange={(e) => setOllamaBaseUrl(e.target.value)}
              placeholder="http://localhost:11434"
            />
            <p className="settings-hint">For local models via Ollama. No API key needed.</p>
          </div>
        </section>

        <section id="settings-history" className="settings-section">
          <h2 className="settings-section-title">History & Memory</h2>

          <div className="settings-field">
            <label className="settings-label">Conversations ({conversationKeys.length})</label>
            {conversationKeys.length > 0 ? (
              <div className="settings-history-list">
                {conversationKeys.map((key) => {
                  const conv = loadConversation(key === '__global__' ? null : key);
                  const label = key === '__global__' ? 'General' : key;
                  return (
                    <div key={key} className="settings-history-item">
                      <div className="settings-history-info">
                        <span className="settings-history-name">{label}</span>
                        <span className="settings-history-count">{conv.messages.length} messages</span>
                      </div>
                      <button
                        type="button"
                        className="settings-history-clear"
                        onClick={() => { clearConversation(key === '__global__' ? null : key); refreshHistory(); }}
                      >
                        Clear
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="settings-hint">No conversation history yet.</p>
            )}
            {conversationKeys.length > 0 && (
              <button
                type="button"
                className="settings-danger-btn"
                onClick={() => { clearAllConversations(); refreshHistory(); }}
              >
                Clear all conversations
              </button>
            )}
          </div>

          <div className="settings-field">
            <label className="settings-label">Agent Memory ({memory.userContext.length} items)</label>
            {memory.userContext.length > 0 ? (
              <div className="settings-memory-list">
                {memory.userContext.map((ctx, i) => (
                  <div key={i} className="settings-memory-item">{ctx}</div>
                ))}
              </div>
            ) : (
              <p className="settings-hint">The AI hasn't stored any memories yet. It will remember context you share during conversations.</p>
            )}
            {memory.userContext.length > 0 && (
              <button
                type="button"
                className="settings-danger-btn"
                onClick={() => {
                  const cleared = { ...memory, userContext: [], documentSummaries: {} };
                  saveMemory(cleared);
                  refreshHistory();
                }}
              >
                Clear all memory
              </button>
            )}
          </div>
        </section>
        </>
        )}

        <div className="settings-footer">
          <button type="button" className="wlc-btn-primary" onClick={handleSave}>Save settings</button>
        </div>
      </div>
    </div>
  );
}
