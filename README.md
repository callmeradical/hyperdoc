# rorschach.md

This repository contains the monorepo foundation for rorschach.md (Tauri v2 + React + TypeScript).

## Bootstrap (clean machine)

1. Install required toolchains:
   - Node.js 22+
   - npm 10+
   - Rust (rustup, including `cargo` and `rustc`)
2. Install dependencies from repo root:

```bash
npm install
```

### Baseline dependency commands (explicit)

The scaffold includes these baseline installs:

```bash
npm install react react-dom @tiptap/react @tiptap/pm @tauri-apps/api --workspace @rorschach/app-shell
npm install -D typescript vite vitest @playwright/test eslint @eslint/js @typescript-eslint/parser @typescript-eslint/eslint-plugin @types/react @types/react-dom @types/node @vitejs/plugin-react
```

### First-party technical writing plugins (explicit)

Install runtime dependencies for math and highlighted code blocks:

```bash
npm install katex
npm install shiki
npm install mermaid js-yaml
```

Asset wiring:

- Import KaTeX styles once in the app entrypoint: `import 'katex/dist/katex.min.css';`.
- `plugin-math`, `plugin-code-block`, `plugin-emoji`, `plugin-mermaid`, and `plugin-frontmatter` are registered through `@rorschach/plugin-host` from `@rorschach/editor`.
- Mermaid rendering is initialized lazily at runtime by `plugin-mermaid` with `securityLevel: 'strict'` and `startOnLoad: false`.
- Front matter parsing uses `js-yaml` validation; malformed YAML and invalid Mermaid fences are surfaced as recoverable parse errors while raw markdown is preserved through source fallback.
- Emoji picker/autocomplete and image paste/drag-drop flows use browser-native APIs (`File`, `ClipboardEvent`, and drag/drop data transfer), so no additional package installation commands are required for these US-010 utilities.

## Core quality gates

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:e2e
cargo test
cargo clippy -- -D warnings
npm run build
npm run build:desktop
npm run test:installers
```

## Desktop packaging and release

Installer configuration, signing inputs, and CI release gating details live in:

- [`docs/platform-packaging.md`](docs/platform-packaging.md)
- [`.github/workflows/desktop-release.yml`](.github/workflows/desktop-release.yml)

## Startup preflight behavior

`npm run dev` runs a preflight check and fails fast with actionable output if requirements are missing.

Examples:
- Missing env var: `RORSCHACH_COLLAB_URL`
- Missing toolchain: `rustc` / `cargo`
- Unsupported versions (Node.js < 22 or Rust < 1.77)

Run dev with required env var:

```bash
RORSCHACH_COLLAB_URL=ws://127.0.0.1:1234 npm run dev
```
