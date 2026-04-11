# rorschach.md — Product Requirements Document

## Problem Statement

Markdown is the lingua franca of technical writing, yet existing desktop editors force users to choose between a good editing experience and real collaboration. MarkText provides a beautiful WYSIWYG editor but is single-user and unmaintained. Google Docs enables real-time collaboration but doesn't understand markdown. Developers and technical writers need a desktop markdown editor that combines distraction-free WYSIWYG editing with real-time collaboration, git-backed version history, and an extensible plugin system — all running natively on macOS and Windows.

## Solution

rorschach.md is a cross-platform desktop markdown editor built on Tauri v2 + React + TypeScript + Vite. It provides a MarkText-caliber WYSIWYG editing experience powered by TipTap (ProseMirror), with real-time collaboration via Yjs/Hocuspocus CRDTs and git as the durable storage and versioning layer. A plugin system allows extending the editor with new block types (math, diagrams, etc.) from day one. Documents are markdown files in git repositories — either the user's existing repos or rorschach.md-managed ones.

## User Stories

1. As a developer, I want to open a markdown file from my existing git repo and edit it with WYSIWYG formatting, so that I don't have to context-switch to a separate writing tool.
2. As a writer, I want real-time collaborative editing with visible cursors and presence indicators, so that I can co-author documents with my team like Google Docs.
3. As a user, I want my documents saved as commits in a git repository, so that I get full version history, diffs, and branching for free.
4. As a user, I want to switch between Source Code mode, Typewriter mode, and Focus mode, so that I can choose the writing experience that suits my current task.
5. As a user, I want a distraction-free WYSIWYG editor that renders markdown formatting inline as I type, so that I see the final result while writing.
6. As a user, I want to insert math expressions using LaTeX syntax and see them rendered inline, so that I can write technical documents with equations.
7. As a user, I want to insert Mermaid diagrams as code blocks and see them rendered as visual diagrams, so that I can document architectures and flows.
8. As a user, I want syntax-highlighted code blocks with a language picker, so that I can embed code samples in my documents.
9. As a user, I want YAML front matter support that is parsed and displayed cleanly, so that I can use static site generator workflows.
10. As a user, I want an emoji picker and autocomplete (`:emoji_name:`), so that I can quickly insert emoji.
11. As a user, I want to choose from 6 built-in themes (light and dark variants), so that I can customize the editor's appearance.
12. As a user, I want to paste images from my clipboard directly into the editor, so that I don't have to manually save and reference image files.
13. As a user, I want to drag and drop images into the editor, so that I can quickly add visual content.
14. As a user, I want to export my document to HTML, so that I can share formatted content outside the editor.
15. As a user, I want to export my document to PDF, so that I can create printable or distributable versions.
16. As a user, I want spell checking integrated into the editor, so that I catch typos as I write.
17. As a user, I want to open multiple documents in tabs, so that I can work on several files at once.
18. As a user, I want a sidebar file tree showing the repository structure, so that I can navigate between files without leaving the editor.
19. As a user, I want keyboard shortcuts for all common formatting operations, so that I can write efficiently without reaching for the mouse.
20. As a developer, I want to clone a git repo from within rorschach.md, so that I can start editing a project without using the terminal.
21. As a user, I want rorschach.md to auto-commit on save, so that my work is versioned without manual git operations.
22. As a user, I want to view the git history of a document (log, diffs), so that I can see how it evolved over time.
23. As a user, I want to push and pull from remote git repositories, so that my work is backed up and shared.
24. As a user, I want to create and switch branches, so that I can work on draft versions without affecting the main document.
25. As a collaborator, I want to see who else is editing the document and where their cursors are, so that I can coordinate in real time.
26. As a user, I want the editor to work fully offline, syncing and merging when I reconnect, so that I can write anywhere.
27. As a developer, I want a plugin API that lets me register new editor block types and inline marks, so that I can extend rorschach.md with custom content.
28. As a user, I want rorschach.md to work on both macOS and Windows, so that I can use it regardless of my OS.
29. As a user, I want native OS menus and keyboard shortcuts, so that the app feels like a first-class desktop application.
30. As a new user, I want to create a new rorschach.md-managed repository from the app, so that I can start writing without setting up git myself.
31. As a user, I want CommonMark and GitHub Flavored Markdown (GFM) support, so that my documents render correctly everywhere.
32. As a user, I want tables with easy row/column manipulation, so that I can structure tabular data without writing raw markdown table syntax.

## Implementation Decisions

### Tech Stack
- **Desktop framework**: Tauri v2 (Rust backend, WebView frontend)
- **Frontend**: React 18+ with TypeScript, bundled with Vite
- **Editor engine**: TipTap v2 (ProseMirror-based)
- **Real-time collaboration**: Yjs CRDTs + Hocuspocus WebSocket server
- **Git operations**: Rust-side git2 crate exposed via Tauri commands
- **Styling**: CSS variables for theming, CSS modules or Tailwind for components

### Module Architecture

**`@rorschach/core` — Plugin Host & Registry**
- Defines the `RorschachPlugin` interface: `{ name, version, extensions: TipTapExtension[], commands?: Command[] }`
- Manages plugin lifecycle: register, activate, deactivate
- Wraps TipTap extensions with a stable rorschach.md API surface
- Interface: `PluginRegistry.register(plugin)`, `PluginRegistry.list()`, `PluginRegistry.get(name)`

**`@rorschach/editor` — Editor Component**
- React component wrapping TipTap with all registered plugins
- Editing modes: Source (raw markdown), Typewriter (current line centered), Focus (dim non-active blocks)
- Toolbar, slash-command menu, keyboard shortcut layer
- Interface: `<Editor doc={YDoc} plugins={Plugin[]} mode={Mode} theme={Theme} />`

**`@rorschach/git` — Git Storage Layer (Rust/Tauri)**
- Rust commands using git2 crate: clone, open, commit, push, pull, log, diff, branch, status
- File read/write within working tree
- File watcher (notify crate) for external changes
- Auto-commit logic (debounced save → commit)
- Interface: Tauri IPC commands invoked from frontend

**`@rorschach/sync` — Collaboration Layer**
- Yjs document binding to TipTap
- Hocuspocus client for WebSocket sync
- Awareness protocol for cursor/presence
- Offline support: local Yjs updates queued, merged on reconnect
- Bridge to git: on session end or explicit save, Yjs doc → markdown → git commit
- Interface: `SyncProvider.connect(roomId)`, `SyncProvider.disconnect()`, `SyncProvider.awareness`

**`@rorschach/themes` — Theme Engine**
- 6 preset themes: Cadmium Light, Material Dark, Graphite Light, Ulysses Light, One Dark, Solarized Light
- CSS custom property definitions per theme
- `applyTheme(name)` swaps the active CSS variable set
- Dark mode follows OS preference by default, user-overridable

**First-party plugins (each a separate package):**
- `plugin-math` — KaTeX rendering for `$inline$` and `$$block$$` math
- `plugin-mermaid` — Mermaid diagram rendering in fenced code blocks
- `plugin-code-block` — Syntax-highlighted code blocks with language picker (Shiki or Prism)
- `plugin-frontmatter` — YAML front matter parsing and display
- `plugin-emoji` — Emoji autocomplete and picker

**`@rorschach/app` — Application Shell**
- Tauri window management and native menu integration
- Sidebar file tree (reads from git working tree)
- Tab management for multiple open documents
- Export: HTML (serialize TipTap doc), PDF (Tauri print API)
- Spell checking (OS-native or Hunspell via Tauri)
- Welcome screen, repo open/clone flow

### Key Architectural Decisions
- **Plugin scope is editor-only**: Plugins can register TipTap extensions (block types, inline marks, commands). They cannot modify the app shell, sidebar, menus, or toolbar. This keeps the API surface small and stable.
- **Git operations run in Rust**: All git commands execute on the Tauri (Rust) side via the git2 crate. The frontend invokes them via Tauri IPC. This avoids spawning git CLI subprocesses and provides better performance.
- **Auth is deferred**: Stage 4 (collaboration) uses anonymous sessions / simple invite links. Proper authentication (OAuth, accounts) is out of scope for the initial 5 stages.
- **Yjs-to-markdown serialization**: When persisting to git, the Yjs CRDT document is serialized to standard markdown. The markdown file is the source of truth on disk. On load, markdown is parsed into TipTap/Yjs state.
- **Platforms**: macOS and Windows from Stage 1. Linux is out of scope initially.

## Stage Gates

### Stage 1: Core Editor + Git Storage
**Scope**: Basic WYSIWYG markdown editor that opens and saves files in git repos.
**Features**:
- TipTap editor with CommonMark + GFM support (paragraphs, headings, bold, italic, links, lists, blockquotes, horizontal rules, images, tables)
- File open/save via Tauri file dialogs
- Git integration: open existing repos, auto-commit on save, view file status
- Single window, single document
- Basic toolbar with formatting buttons
- Keyboard shortcuts for all formatting
- One light + one dark theme

**Validation (automated tests)**:
- Unit tests: markdown → TipTap doc → markdown roundtrip preserves content
- Unit tests: plugin registry register/list/get
- Integration tests: Tauri git commands (init, commit, log, status) against a temp repo
- E2E test: open file → edit → save → verify git commit exists with correct content
- E2E test: keyboard shortcuts produce correct formatting

---

### Stage 2: Themes, Editing Modes, Plugin System
**Scope**: Polish the editing experience and establish the plugin architecture.
**Features**:
- All 6 themes with CSS variable system
- Theme switcher in preferences
- Source Code mode (raw markdown editing via CodeMirror or TipTap code view)
- Typewriter mode (active line stays vertically centered)
- Focus mode (non-active blocks dimmed)
- Plugin API finalized and documented
- First-party plugins: `plugin-math`, `plugin-code-block`, `plugin-emoji`
- Image paste from clipboard
- Image drag & drop

**Validation (automated tests)**:
- Unit tests: each theme applies correct CSS variables
- Unit tests: mode switching preserves document content
- Unit tests: plugin lifecycle (register, activate, deactivate, re-register)
- Integration tests: KaTeX renders valid LaTeX, rejects invalid
- Integration tests: code block applies correct syntax highlighting
- E2E test: switch themes → verify visual properties change
- E2E test: paste image → verify image node created and file saved

---

### Stage 3: Rich Content + Full Git
**Scope**: Complete the content type coverage and git workflow.
**Features**:
- `plugin-mermaid` — diagram rendering
- `plugin-frontmatter` — YAML front matter
- Table editing UX (add/remove rows/columns, drag to reorder)
- Git: clone repos from URL, push/pull to remotes, branch create/switch, log viewer, diff viewer
- Create new rorschach.md-managed repos from the app
- Multi-tab support (multiple documents open)
- Sidebar file tree

**Validation (automated tests)**:
- Unit tests: Mermaid renders valid diagrams, shows error for invalid syntax
- Unit tests: front matter round-trips correctly
- Integration tests: clone a test repo via git2, verify working tree
- Integration tests: push/pull between two local repos
- Integration tests: branch create, switch, list operations
- E2E test: open repo → navigate file tree → open file in new tab → edit → save
- E2E test: git log shows correct commit history for a document

---

### Stage 4: Real-time Collaboration
**Scope**: Add real-time multi-user editing with presence.
**Features**:
- Yjs integration with TipTap
- Hocuspocus server setup (can be self-hosted)
- Anonymous/invite-link sessions (auth deferred)
- Multiple cursors with user labels
- Presence indicators (who is online)
- Offline editing with CRDT merge on reconnect
- Session → git: collaborative edits committed to git on save/session end

**Validation (automated tests)**:
- Unit tests: Yjs document ↔ TipTap state binding
- Unit tests: Yjs doc → markdown serialization under concurrent edits
- Integration tests: two clients connect to Hocuspocus, edits sync bidirectionally
- Integration tests: client goes offline, makes edits, reconnects, merges correctly
- Integration tests: presence/awareness updates propagate
- E2E test: two editor instances edit same doc → both see changes in real time
- E2E test: collaborative session ends → git commit contains merged content

---

### Stage 5: Polish + Platform Hardening
**Scope**: Export, spell checking, multi-window, platform-specific polish.
**Features**:
- HTML export
- PDF export (via Tauri print/PDF API)
- Spell checking (OS-native or Hunspell)
- Multi-window support (open repos in separate windows)
- Native OS menus (macOS menu bar, Windows title bar menus)
- File associations (.md files open in rorschach.md)
- Auto-update mechanism
- Performance optimization (large documents, many tabs)

**Validation (automated tests)**:
- Unit tests: HTML export produces valid, sanitized HTML
- Unit tests: PDF export generates non-empty PDF
- Integration tests: spell checker flags misspelled words, ignores code blocks
- Integration tests: multiple Tauri windows manage independent state
- E2E test: export document → verify output file content
- E2E test: open .md file association → rorschach.md launches with file loaded
- Performance test: open a 10,000-line markdown file, measure render time < 2s

## Testing Decisions

**What makes a good test**: Tests should verify external behavior through the module's public interface, not implementation details. A test should break only when the behavior it describes changes, not when internals are refactored. For editor tests, assert on the document model output, not on DOM structure.

**Modules under test**:
- `@rorschach/core` — plugin registration, lifecycle, extension resolution
- `@rorschach/editor` — markdown roundtrip, mode behavior, keyboard shortcuts
- `@rorschach/git` — all git operations against temporary repos
- `@rorschach/sync` — Yjs binding, conflict resolution, offline merge, presence
- `@rorschach/themes` — CSS variable application per theme
- All first-party plugins — input/output behavior for each content type

**Test tooling**:
- Unit tests: Vitest (Vite-native, fast, TypeScript-first)
- Integration tests: Vitest + Tauri test utilities for Rust commands
- E2E tests: Playwright (or WebDriver via Tauri's test harness) for full application testing
- CI: all tests run on macOS and Windows runners

## Out of Scope

- **Linux support**: Not targeted in the initial 5 stages. Architecture does not preclude it.
- **Authentication & user accounts**: Deferred beyond Stage 5. Collab uses anonymous/invite-link sessions.
- **Plugin marketplace/distribution**: Plugins are bundled first-party only. No third-party plugin loading or store.
- **UI extensibility for plugins**: Plugins cannot modify sidebar, toolbar, menus, or app shell.
- **Mobile/web versions**: Desktop only (Tauri).
- **Notion-style databases/blocks**: rorschach.md is a markdown editor, not a knowledge base.
- **Paid/premium features**: All features are free and open-source.
- **Custom theme creation by users**: Users choose from presets; no theme file format for custom themes.

## Further Notes

- **Markdown fidelity**: The round-trip from markdown → TipTap → markdown should be lossless for all supported syntax. This is a critical quality bar and is tested at every stage gate.
- **Git as source of truth**: The markdown file in the git working tree is always the authoritative document. Yjs state is ephemeral and used only during live editing sessions. If there is ever a conflict between the Yjs state and the git state, the git state wins after the session ends.
- **Tauri v2**: Uses the stable Tauri v2 API. The Rust backend handles git operations, file I/O, and system integration. The React frontend communicates via Tauri's IPC invoke system.
- **Hocuspocus server**: The collaboration server is a separate deployable service. It is not bundled into the Tauri app. Users who want collaboration need to run or connect to a Hocuspocus instance. A hosted option could be offered later.
- **Upgrade path to auth**: The sync module is designed so that auth can be added as a Hocuspocus hook without changing the client. When auth is implemented, the anonymous invite-link flow is replaced by authenticated sessions.
