# rorschach.md 1.0 Roadmap — Gap & Dependency Map

> Generated 2026-04-11. Audit of PRD stages vs. current implementation.

## Summary

| Stage | Completion | Remaining Effort | Status |
|-------|-----------|-----------------|--------|
| 1 — Core Editor + Git Storage | ~90% | ~1.5 days | Near-complete |
| 2 — Themes, Modes, Plugins | ~95% | ~1.5 days | Near-complete |
| 3 — Rich Content + Full Git | ~80% | ~3-5 days | Needs integration testing |
| 4 — Real-time Collaboration | ~40% | ~16-22 days | Infrastructure only |
| 5 — Polish + Platform Hardening | ~25% | ~15-25 days | Scaffolded |

**Total estimated remaining: ~45-65 developer-days**

---

## Stage 1: Core Editor + Git Storage

### Done
- TipTap editor with CommonMark + GFM (paragraphs, headings, bold, italic, links, lists, blockquotes, horizontal rules, images, tables) — `packages/editor/src/extensions.ts`
- File open/save via Tauri file dialogs — `apps/app-shell/src/gitClient.ts` (`fileRead`, `fileWrite`)
- Git: open repos, auto-commit on save, view status — `apps/desktop/src-tauri/src/git_layer.rs` (`AutoCommitManager`)
- Toolbar with formatting buttons — `packages/editor/src/commands.ts` (40+ commands)
- Keyboard shortcuts — comprehensive shortcut map in commands module
- Light + dark theme — 8 themes across 3 families (exceeds requirement)
- Markdown roundtrip tests — `packages/editor/src/markdown-roundtrip.int.test.ts`
- Plugin registry tests — `packages/plugin-host/src/plugin-host.int.test.ts`
- Git integration tests — `apps/desktop/src-tauri/tests/git_layer_int.rs`

### Gaps

| Gap | Description | Effort | Depends On |
|-----|-------------|--------|------------|
| S1-1 | E2E tests against real Tauri build | 2-3 days | Tauri test driver setup |
| S1-2 | Image paste/drop test coverage | 1 day | — |

**S1-1**: Playwright config (`playwright.config.ts`) targets `http://localhost:5173` (Vite dev server). Three E2E tests exist (`scaffold.e2e.ts`, `workflow.e2e.ts`, `toc-inspect.e2e.ts`) but test the web preview, not the Tauri-wrapped app. Need Tauri's WebDriver test harness or `tauri-driver` integration.

**S1-2**: `MarkdownEditor.tsx` accepts `onImageFileInsert` callback and `planImageAsset` is wired in `App.tsx`, but no test exercises the image insert path. Need integration test that triggers paste/drop event and verifies image node creation.

---

## Stage 2: Themes, Editing Modes, Plugin System

### Done
- 8 themes with CSS variable system (Rorschach, GitHub, Catppuccin families) — `packages/themes/src/index.ts`
- Theme switcher in settings panel — `apps/app-shell/src/settings/builtins.ts`
- Source, Typewriter, Focus, Visual modes — `apps/app-shell/src/editorModes.ts`
- Plugin API with lifecycle — `packages/plugin-host/src/index.ts`
- 5 first-party plugins: math, mermaid, code-block, emoji, frontmatter (exceeds Stage 2 requirement of 3)
- Image paste/drop wiring in editor component

### Gaps

| Gap | Description | Effort | Depends On |
|-----|-------------|--------|------------|
| S2-1 | Image paste/drop verification | 1 day | Same as S1-2 |
| S2-2 | Mode switching preserves content (test) | 0.5 days | — |

---

## Stage 3: Rich Content + Full Git

### Done
- `plugin-mermaid` — full Mermaid diagram rendering
- `plugin-frontmatter` — YAML front matter parsing
- Git: clone, push, pull, branch create/switch — all Tauri commands in `lib.rs`, TypeScript client in `gitClient.ts`
- Log viewer, diff viewer — `CommitList`, `DiffViewer` components
- Multi-tab support — `WorkspaceTabState` in `workspaceTabs.ts`, `TabBar` component
- Sidebar file tree — `SidebarFileTree` component
- Create new repos — `repoInit` command

### Gaps

| Gap | Description | Effort | Depends On |
|-----|-------------|--------|------------|
| S3-1 | Table editing UX polish | 1-2 days | — |
| S3-2 | End-to-end workflow testing in Tauri shell | 2-3 days | S1-1 |

**S3-1**: `MarkdownEditor.tsx` has `tableActionDefinitions` (addRowAfter, deleteRow, addColumnAfter, deleteColumn, moveColumnLeft/Right) but the table editing toolbar/UI needs verification. Column move uses `@tiptap/pm/tables` `moveTableColumn`.

**S3-2**: File tree -> tabs -> edit -> save workflow exists as components but end-to-end integration in the real Tauri shell is unverified. Depends on S1-1 (Tauri test driver).

---

## Stage 4: Real-time Collaboration

### Done
- `CollaborationRuntime` with Yjs + Hocuspocus client — `packages/sync/src/collaborationRuntime.ts`
- `OfflineCollaborationQueue` with pending update tracking
- Presence/awareness protocol — participant list, cursor tracking
- `CollaborationSession` component in app-shell
- Unit tests for connection states, sync, offline scenarios

### Gaps

| Gap | Description | Effort | Depends On |
|-----|-------------|--------|------------|
| S4-1 | Hocuspocus server package | 3-4 days | — |
| S4-2 | Yjs-TipTap editor binding | 5-7 days | S4-1 |
| S4-3 | Anonymous/invite-link session UI | 2-3 days | S4-1 |
| S4-4 | Session-to-git serialization | 3-4 days | S4-2 |
| S4-5 | Multi-client E2E tests | 3-4 days | S4-1, S4-2 |

**S4-1**: No Hocuspocus server exists in the repository. `AGENTS.md` documents `RORSCHACH_COLLAB_URL=ws://127.0.0.1:1234` but there's no server to run. Need a minimal `apps/collab-server` package with Hocuspocus, Docker config, and deployment docs.

**S4-2**: `MarkdownEditor.tsx` uses local TipTap state, not Yjs. Needs `@tiptap/extension-collaboration` + `@tiptap/extension-collaboration-cursor` integrated into the editor. The `CollaborationSession` component exists but its editor integration path is incomplete.

**S4-4**: The bridge from Yjs document -> markdown serialization -> git commit on session end is not implemented. This is architecturally critical (PRD: "git state wins after session ends").

---

## Stage 5: Polish + Platform Hardening

### Done
- HTML export — `export_layer.rs` with `render_markdown_html()` via `pulldown-cmark`
- PDF export (basic) — `build_simple_pdf()` generates PDF-1.4 (text-only)
- Native OS menus — `build_app_menu()` in `lib.rs` (File/Edit/Window/Help)
- File associations — `.md` registered in `tauri.conf.json` bundle metadata
- Multi-window scaffolded — `create_additional_window()`, "New Window" menu item

### Gaps

| Gap | Description | Effort | Depends On |
|-----|-------------|--------|------------|
| S5-1 | Spell checking | 5-8 days | — |
| S5-2 | PDF export quality | 5-8 days | — |
| S5-3 | Multi-window state management | 3-4 days | — |
| S5-4 | File association runtime handler | 1-2 days | — |
| S5-5 | Auto-update mechanism | 3-5 days | CI/CD pipeline |
| S5-6 | Large document performance | 2-3 days | — |

**S5-1**: Only `data-rorschach-spellcheck-skip` attributes exist (suppression on code blocks). No actual spell check. Options: leverage Tauri WebView's built-in spell check (Chromium-based, easiest), or integrate Hunspell via Rust crate. Recommend WebView-native first.

**S5-2**: Current PDF is plain text stripped of formatting. Production-grade options: (a) Use Tauri's print-to-PDF API on the rendered HTML (simplest), (b) Rust PDF library like `printpdf` or `typst` (most control), (c) headless browser rendering. Recommend (a) as quickest path.

**S5-3**: `create_additional_window()` opens windows to the same default URL. No mechanism to pass repo/file context to new windows or maintain independent state. Need window-specific URL params or Tauri state injection.

**S5-4**: `.md` is registered in bundle metadata but no `tauri://file-open` event handler exists. Launched-with-file scenario silently does nothing.

**S5-5**: `checkForUpdates` returns a placeholder string. `tauri.conf.json` has `"createUpdaterArtifacts": false`. Need `@tauri-apps/plugin-updater`, signing key configuration, and CI artifact publishing.

---

## Dependency Graph

```
S1-1 (Tauri E2E driver) ─────> S3-2 (workflow E2E)
                          ├───> S4-5 (multi-client E2E)

S4-1 (Hocuspocus server) ────> S4-2 (Yjs-TipTap binding)
                          ├───> S4-3 (session UI)
                          └───> S4-5 (multi-client E2E)

S4-2 (Yjs-TipTap binding) ───> S4-4 (session-to-git)
                           └──> S4-5 (multi-client E2E)

S5-5 (auto-update) ──────────> CI/CD pipeline (external)
```

All other gaps are independent and can be parallelized.

---

## Critical Path to 1.0

### Recommended priority order

**Tier 1 — Close Stages 1-2** (3 days)
Minimal remaining work. Gets the core editing experience to full PRD compliance.

**Tier 2 — Stage 3 integration** (5 days)
Table UX polish and end-to-end workflow testing. Completes the single-user feature set.

**Tier 3 — Stage 5 essentials** (15-20 days)
Spell check, PDF export, file associations, auto-update. These are the features users expect from a polished desktop app. Multi-window and performance can be deferred if needed.

**Tier 4 — Stage 4 collaboration** (16-22 days)
Largest body of work. The infrastructure (Yjs runtime, offline queue, presence) is solid, but the integration (Hocuspocus server, TipTap binding, session-to-git bridge) is substantial. **Can be deferred to 1.1** if the goal is to ship a polished single-user editor first.

### 1.0 Minimum Viable Release (without Stage 4)

If collaboration is deferred to 1.1:
- **Remaining effort: ~25-30 days**
- Covers Stages 1-3 fully + Stage 5 essentials
- Ships as a polished single-user markdown editor with git integration

### 1.0 Full Release (all 5 stages)

- **Remaining effort: ~45-65 days**
- Complete PRD coverage
- Requires Hocuspocus server infrastructure

---

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| TipTap extension immutability | Plugin toggling and collab mode require editor re-creation | Editor re-creation is fast (~10-50ms); serialize to markdown as interchange format |
| Hocuspocus server dependency | Stage 4 requires external server component | Bundle a minimal server package, Docker compose, and self-hosting docs |
| PDF quality bar | Current implementation is placeholder | Use Tauri's print-to-PDF API on rendered HTML as quickest path |
| Cross-platform testing | CI/test infra appears macOS-focused | Add Windows runner to CI; test Tauri builds on both platforms |
| Large document performance | No benchmarking done | Add performance test: 10K-line markdown, measure render time < 2s |
