# Progress Log
Started: Thu Apr  9 14:17:51 EDT 2026

## Codebase Patterns
- (add reusable patterns here)

---
## [2026-04-09 14:32 EDT] - US-001: Scaffold monorepo and desktop runtime foundation
Thread: 
Run: 20260409-142043-1362 (iteration 1)
Run log: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-1.log
Run summary: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-1.md
- Guardrails reviewed: yes
- No-commit run: false
- Commit: bbb6bb5 feat(scaffold): initialize monorepo runtime base
- Post-commit status: `clean`
- Verification:
  - Command: npm run lint -> PASS
  - Command: npm run typecheck -> PASS
  - Command: npm run test:unit -> PASS
  - Command: npm run test:integration -> PASS
  - Command: npm run test:e2e -> PASS
  - Command: cargo test -> PASS
  - Command: cargo clippy -- -D warnings -> PASS
  - Command: npm run build -> PASS
  - Command: npm run build:desktop -> PASS
  - Command: npm run test:installers -> PASS
  - Command: npm run dev (without HYPERDOC_COLLAB_URL) -> FAIL as expected with actionable error and exit 1
  - Command: HYPERDOC_COLLAB_URL=ws://127.0.0.1:1234 npm run dev -- --host 127.0.0.1 --port 4173 -> PASS (Vite started)
  - Command: dev-browser skill check against http://127.0.0.1:4173 -> PASS (heading verified, screenshot at /Users/lars/hyperdoc/.ralph/.tmp/hyperdoc-scaffold.png)
- Files changed:
  - package.json
  - package-lock.json
  - tsconfig.json
  - eslint.config.js
  - vitest.config.ts
  - playwright.config.ts
  - scripts/preflight.mjs
  - scripts/start-dev.mjs
  - scripts/build-desktop.mjs
  - scripts/test-installers.mjs
  - README.md
  - AGENTS.md
  - Cargo.toml
  - apps/app-shell/*
  - packages/editor/*
  - packages/plugin-host/*
  - packages/sync/*
  - packages/themes/*
  - apps/desktop/src-tauri/*
  - tests/e2e/scaffold.e2e.ts
  - .ralph/activity.log
  - .ralph/progress.md
- What was implemented
  - Scaffolded npm workspaces for app shell, editor module, plugin host, sync module, themes module, and desktop package.
  - Added Rust Tauri backend crate and workspace wiring, including minimal command surface and tests.
  - Added documented baseline dependency install commands for React/TipTap/Tauri API plus TypeScript/Vite/Vitest/Playwright dev tooling.
  - Implemented quality-gate scripts so all top-level commands resolve and pass.
  - Implemented startup preflight checks that fail with actionable errors when required env/toolchain constraints are missing.
  - Verified browser-rendered app shell via dev-browser automation.
- **Learnings for future iterations:**
  - Patterns discovered
  - Keep frontendDist and icon assets valid for `tauri::generate_context!` so cargo gates can run before packaging.
  - Gotchas encountered
  - `workspace:*` dependency spec caused install issues in this environment; explicit local `file:` workspace links were reliable.
  - Useful context
  - `npm run test:e2e --list` provides a fast scaffold-level e2e gate without requiring full browser test execution.
---
## [2026-04-09 14:43 EDT] - US-002: Implement core markdown WYSIWYG editor with roundtrip fidelity
Thread: 
Run: 20260409-142043-1362 (iteration 2)
Run log: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-2.log
Run summary: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-2.md
- Guardrails reviewed: yes
- No-commit run: false
- Commit: fb478ed feat(editor): implement markdown WYSIWYG roundtrip
- Post-commit status: .ralph/runs/run-20260409-142043-1362-iter-2.log modified after verification
- Verification:
  - Command: npm run lint -> PASS
  - Command: npm run typecheck -> PASS
  - Command: npm run test:unit -> PASS
  - Command: npm run test:integration -> PASS
  - Command: npm run test:e2e -> PASS
  - Command: cargo test -> PASS
  - Command: cargo clippy -- -D warnings -> PASS
  - Command: npm run build -> PASS
  - Command: npm run build:desktop -> PASS
  - Command: npm run test:installers -> PASS
  - Command: HYPERDOC_COLLAB_URL=ws://127.0.0.1:1234 npm run dev -> PASS (Vite started without runtime/build errors)
  - Command: dev-browser skill check against http://localhost:5173 -> PASS (editor rendered, save worked, screenshot at /Users/lars/.agents/skills/skills/dev-browser/tmp/us-002-editor.png)
- Files changed:
  - apps/app-shell/src/App.tsx
  - apps/app-shell/src/styles.css
  - package.json
  - package-lock.json
  - packages/editor/package.json
  - packages/editor/src/index.ts
  - packages/editor/src/extensions.ts
  - packages/editor/src/markdown.ts
  - packages/editor/src/MarkdownEditor.tsx
  - packages/editor/src/editor.unit.test.ts
  - packages/editor/src/markdown-roundtrip.int.test.ts
  - packages/editor/src/fixtures/core-roundtrip.md
  - packages/editor/src/fixtures/unsupported-footnote.md
  - packages/editor/src/turndown-plugin-gfm.d.ts
  - .ralph/activity.log
  - .ralph/progress.md
- What was implemented
  - Replaced placeholder editor package with a TipTap-based core markdown configuration that supports headings, emphasis, links, lists, blockquotes, code, images, and tables.
  - Added markdown conversion utilities and roundtrip API (`markdownToEditorState`, `editorStateToMarkdown`) plus unsupported-footnote fallback that preserves source text.
  - Exposed `MarkdownEditor` component API that loads markdown input and emits markdown on save.
  - Added fixture-driven integration tests for supported roundtrip semantics and unsupported syntax preservation, plus schema-level unit coverage for required nodes/marks.
  - Wired the app shell to render the editor and display last-saved markdown for manual/browser verification.
- **Learnings for future iterations:**
  - Patterns discovered
  - Table HTML emitted by TipTap includes `<colgroup>`; stripping it before Turndown conversion keeps markdown table serialization stable.
  - Gotchas encountered
  - Comparison by rendered HTML is too strict for semantically equivalent list/blockquote variants; comparing editor-state roundtrip is more reliable.
  - Useful context
  - TipTap + Turndown conversion works for US-002 essentials, but language-tagged fenced code blocks are normalized to unlabeled fences with current extension stack.
---
## [2026-04-09 14:53 EDT] - US-003: Deliver Rust git command layer and debounced auto-commit
Thread: 
Run: 20260409-142043-1362 (iteration 3)
Run log: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-3.log
Run summary: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-3.md
- Guardrails reviewed: yes
- No-commit run: false
- Commit: 79c99a1 feat(git-layer): add debounced native git commands
- Post-commit status: .ralph/runs/run-20260409-142043-1362-iter-3.log modified after commit capture
- Verification:
  - Command: npm run lint -> PASS
  - Command: npm run typecheck -> PASS
  - Command: npm run test:unit -> PASS
  - Command: npm run test:integration -> PASS
  - Command: npm run test:e2e -> PASS
  - Command: cargo test -> PASS
  - Command: cargo clippy -- -D warnings -> PASS
  - Command: npm run build -> PASS
  - Command: npm run build:desktop -> PASS
  - Command: npm run test:installers -> PASS
  - Command: HYPERDOC_COLLAB_URL=ws://127.0.0.1:1234 npm run dev -- --host 127.0.0.1 --port 4173 -> PASS (Vite started cleanly)
  - Command: cargo test -p hyperdoc-desktop -> PASS
- Files changed:
  - apps/desktop/src-tauri/Cargo.toml
  - apps/desktop/src-tauri/src/lib.rs
  - apps/desktop/src-tauri/src/git_layer.rs
  - apps/desktop/src-tauri/tests/git_layer_int.rs
  - Cargo.lock
  - .ralph/activity.log
  - .ralph/progress.md
- What was implemented
  - Added git2-backed Tauri command surface for repository init/open, file read/write, status, commit, and log responses.
  - Implemented debounced auto-commit scheduling on file-save writes with configurable debounce interval and commit message template tokens (`{{file_path}}`, `{{timestamp}}`).
  - Added auto-commit safety blockers with explicit remediation messaging for detached HEAD state, conflicted index state, and merge conflict markers in saved content.
  - Added Rust integration tests against temporary repositories for init/status/commit/log flows, debounced single-commit save behavior, and blocked auto-commit negative cases.
- **Learnings for future iterations:**
  - Patterns discovered
  - Keeping backend logic in a reusable Rust service module makes Tauri command wrappers thin and straightforward to integration test.
  - Gotchas encountered
  - Rust 2021 in this repo does not support `if let`-chains used by newer editions; use nested `if let` instead.
  - Useful context
  - Git paths resolved via `Repository::discover` can normalize to `/private/...` on macOS temp dirs, so tests should compare canonicalized paths.
---
## [2026-04-09 15:08 EDT] - US-004: Build application shell with welcome flow and workspace routes
Thread: 
Run: 20260409-142043-1362 (iteration 4)
Run log: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-4.log
Run summary: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-4.md
- Guardrails reviewed: yes
- No-commit run: false
- Commit: dbd96ef feat(app-shell): build welcome and workspace routes
- Post-commit status: .ralph/runs/run-20260409-142043-1362-iter-4.log modified after commit capture and progress update
- Verification:
  - Command: npm run lint -> PASS
  - Command: npm run typecheck -> PASS
  - Command: npm run test:unit -> PASS
  - Command: npm run test:integration -> PASS
  - Command: npm run test:e2e -> PASS
  - Command: cargo test -> PASS
  - Command: cargo clippy -- -D warnings -> PASS
  - Command: npm run build -> PASS
  - Command: npm run build:desktop -> PASS
  - Command: npm run test:installers -> PASS
  - Command: HYPERDOC_COLLAB_URL=ws://127.0.0.1:1234 npm run dev -- --host 127.0.0.1 --port 4173 -> PASS (Vite started without runtime/build errors)
  - Command: Playwright browser flow against http://127.0.0.1:4173/welcome -> PASS (open repo, select docs/spec.md, edit/save, git status updated; screenshot: /Users/lars/hyperdoc/.ralph/runs/run-20260409-142043-1362-iter-4-workspace.png)
- Files changed:
  - apps/app-shell/src/App.tsx
  - apps/app-shell/src/gitClient.ts
  - apps/app-shell/src/components/SidebarFileTree.tsx
  - apps/app-shell/src/components/TabBar.tsx
  - apps/app-shell/src/components/EditorPane.tsx
  - apps/app-shell/src/components/StatusBar.tsx
  - apps/app-shell/src/styles.css
  - apps/desktop/src-tauri/src/lib.rs
  - apps/desktop/src-tauri/src/git_layer.rs
  - apps/desktop/src-tauri/tests/git_layer_int.rs
  - .ralph/activity.log
  - .ralph/progress.md
  - .ralph/runs/run-20260409-142043-1362-iter-4.log
- What was implemented
  - Added route `/welcome` with working actions for opening local repositories, creating managed repositories, and clone-flow scaffolding.
  - Added graceful non-git folder handling with a dialog that explains git is required and offers repository initialization in place.
  - Added route parsing/navigation for `/repo/:repoId/file/*` and built workspace shell using `SidebarFileTree`, `TabBar`, `EditorPane`, and `StatusBar` with loading/empty/error handling.
  - Wired file open/save and status refresh flows from UI into the git command layer through a typed client bridge.
  - Added `repo_files` Rust command and coverage so workspace file tree can load markdown files from nested repository paths.
  - Verified the acceptance example in a browser run: welcome -> open repo -> select `docs/spec.md` -> edit -> save -> status indicator updates.
- **Learnings for future iterations:**
  - Patterns discovered
  - A lightweight route parser with encoded wildcard file paths is sufficient for desktop shell flows before introducing full router dependencies.
  - Gotchas encountered
  - State-updater side effects are not reliable for control flow in React; tab load orchestration must not depend on synchronous updater execution.
  - Useful context
  - Browser fallback in the git client keeps app-shell workflows testable in `npm run dev` even when Tauri IPC is unavailable.
---
