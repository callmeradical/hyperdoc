import { useEffect, useMemo, useRef, useState } from 'react';
import { getCategories, getSettingsByCategory, searchSettings, type SettingDefinition } from './registry';
import { getKeybindings, getKeybindingCategories } from './keybindings';

function SettingRow({ setting }: { setting: SettingDefinition }) {
  const [value, setValue] = useState(setting.getValue());
  const [options, setOptions] = useState(setting.options ?? []);

  useEffect(() => {
    if (setting.loadOptions) {
      setting.loadOptions().then(setOptions);
    }
  }, [setting]);

  const handleChange = (v: string) => {
    setValue(v);
    setting.setValue(v);
  };

  return (
    <div className="sp-setting">
      <div className="sp-setting-info">
        <span className="sp-setting-label">{setting.label}</span>
        {setting.description && <span className="sp-setting-desc">{setting.description}</span>}
      </div>
      <div className="sp-setting-control">
        {setting.type === 'pills' && options.length > 0 && (
          <div className="sp-pills">
            {options.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`sp-pill${value === opt.value ? ' sp-pill-active' : ''}`}
                onClick={() => handleChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
        {setting.type === 'select' && options.length > 0 && (
          <select className="sp-select" value={value} onChange={(e) => handleChange(e.target.value)}>
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        )}
        {setting.type === 'text' && (
          <input className="sp-input" type="text" value={value} onChange={(e) => handleChange(e.target.value)} placeholder={setting.placeholder} />
        )}
        {setting.type === 'password' && (
          <input className="sp-input" type="password" value={value} onChange={(e) => handleChange(e.target.value)} placeholder={setting.placeholder} />
        )}
        {setting.type === 'number' && (
          <input className="sp-input" type="number" value={value} onChange={(e) => handleChange(e.target.value)} />
        )}
        {setting.type === 'toggle' && (
          <button type="button" className={`sp-toggle${value === 'true' ? ' sp-toggle-on' : ''}`} onClick={() => handleChange(value === 'true' ? 'false' : 'true')}>
            {value === 'true' ? 'On' : 'Off'}
          </button>
        )}
        {setting.type === 'stepper' && (
          <div className="sp-stepper">
            <button type="button" className="sp-stepper-btn" onClick={() => handleChange(String(Math.max(8, Number(value) - 1)))}>-</button>
            <span className="sp-stepper-value">{value}</span>
            <button type="button" className="sp-stepper-btn" onClick={() => handleChange(String(Math.min(48, Number(value) + 1)))}>+</button>
          </div>
        )}
      </div>
    </div>
  );
}

export interface SettingsPanelProps {
  onClose(): void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [query, setQuery] = useState('');
  const [activePage, setActivePage] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(getCategories, []);
  const coreCategories = useMemo(() => {
    const ids = new Set(['appearance', 'editor', 'publishing', 'keybindings']);
    return categories.filter((c) => ids.has(c.id));
  }, [categories]);
  const pluginCategories = useMemo(() => {
    const ids = new Set(['appearance', 'editor', 'publishing', 'keybindings']);
    return categories.filter((c) => !ids.has(c.id));
  }, [categories]);

  const isSearching = query.trim().length > 0;
  const searchResults = useMemo(() => searchSettings(query), [query]);
  const pageSettings = useMemo(() => activePage ? getSettingsByCategory(activePage) : [], [activePage]);
  const pageTitle = useMemo(() => categories.find((c) => c.id === activePage)?.label ?? '', [categories, activePage]);

  useEffect(() => { searchRef.current?.focus(); }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activePage) { setActivePage(null); } else { onClose(); }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, activePage]);

  return (
    <div className="sp">
      {/* Search bar */}
      <div className="sp-search-bar">
        {activePage && (
          <button type="button" className="sp-back" onClick={() => setActivePage(null)}>&larr;</button>
        )}
        <input
          ref={searchRef}
          className="sp-search"
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); if (e.target.value) setActivePage(null); }}
          placeholder={activePage ? `Search in ${pageTitle}...` : 'Search settings...'}
        />
        <button type="button" className="sp-close" onClick={onClose}>Esc</button>
      </div>

      {/* Search results */}
      {isSearching && (
        <div className="sp-list sp-list-full">
          <div className="sp-search-count">{searchResults.length} result{searchResults.length !== 1 ? 's' : ''}</div>
          {searchResults.map((s) => <SettingRow key={s.id} setting={s} />)}
          {searchResults.length === 0 && <p className="sp-empty">No settings match your search.</p>}
        </div>
      )}

      {/* Category page (with optional group headings) */}
      {!isSearching && activePage && activePage !== 'keybindings' && (() => {
        const ungrouped = pageSettings.filter((s) => !s.group);
        const groupMap = new Map<string, typeof pageSettings>();
        for (const s of pageSettings) {
          if (s.group) {
            const list = groupMap.get(s.group) ?? [];
            list.push(s);
            groupMap.set(s.group, list);
          }
        }
        return (
          <div className="sp-list sp-list-full">
            <h2 className="sp-page-title">{pageTitle}</h2>
            {ungrouped.map((s) => <SettingRow key={s.id} setting={s} />)}
            {[...groupMap.entries()].map(([group, settings]) => (
              <div key={group} className="sp-group">
                <div className="sp-group-label">{group}</div>
                {settings.map((s) => <SettingRow key={s.id} setting={s} />)}
              </div>
            ))}
          </div>
        );
      })()}

      {/* Keybindings page (special) */}
      {!isSearching && activePage === 'keybindings' && (
        <div className="sp-list sp-list-full">
          <h2 className="sp-page-title">Keybindings</h2>
          {getKeybindingCategories().map((cat) => (
            <div key={cat} className="sp-kb-group">
              <div className="sp-kb-cat">{cat}</div>
              {getKeybindings().filter((b) => b.category === cat).map((kb) => (
                <div key={kb.id} className="sp-kb-row">
                  <span className="sp-kb-label">{kb.label}</span>
                  <kbd className="sp-kb-keys">{kb.keys}</kbd>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Category index (home) */}
      {!isSearching && !activePage && (
        <div className="sp-index">
          <div className="sp-index-group">
            <div className="sp-index-label">Settings</div>
            {coreCategories.map((cat) => (
              <button key={cat.id} type="button" className="sp-index-item" onClick={() => setActivePage(cat.id)}>
                <span className="sp-index-icon">{cat.icon}</span>
                <span className="sp-index-name">{cat.label}</span>
                <span className="sp-index-count">{getSettingsByCategory(cat.id).length}</span>
                <span className="sp-index-arrow">&rsaquo;</span>
              </button>
            ))}
          </div>
          <div className="sp-index-group">
            <div className="sp-index-label">Plugins</div>
            {pluginCategories.map((cat) => (
              <button key={cat.id} type="button" className="sp-index-item" onClick={() => setActivePage(cat.id)}>
                <span className="sp-index-icon">{cat.icon}</span>
                <span className="sp-index-name">{cat.label}</span>
                <span className="sp-index-count">{getSettingsByCategory(cat.id).length}</span>
                <span className="sp-index-arrow">&rsaquo;</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
