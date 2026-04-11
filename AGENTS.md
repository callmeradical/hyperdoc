# Agent Ops Notes

## MANDATORY: Use td for Task Management

You must run td usage --new-session at conversation start (or after /clear) to see current work.
Use td usage -q for subsequent reads.

## Build/Test Commands

Run from repo root:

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

## Installer Packaging (Platform Runner)

Use `cargo tauri build` with explicit bundles per runner OS:

```bash
# macOS runner
cargo tauri build --config apps/desktop/src-tauri/tauri.conf.json --bundles app,dmg

# Windows runner
cargo tauri build --config apps/desktop/src-tauri/tauri.conf.json --bundles msi,nsis
```

## Dev Startup

`npm run dev` requires `RORSCHACH_COLLAB_URL`.

Example:

```bash
RORSCHACH_COLLAB_URL=ws://127.0.0.1:1234 npm run dev
```
