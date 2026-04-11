# Platform Packaging and Signing

rorschach.md desktop packaging is configured through [`apps/desktop/src-tauri/tauri.conf.json`](../apps/desktop/src-tauri/tauri.conf.json).

## Configured bundle outputs

- macOS: `.app` and `.dmg`
- Windows: `.msi` and `.exe` (NSIS)
- File associations: `.md` opens in rorschach.md (registered by Tauri bundle metadata)

## Local packaging commands

Run from repo root after dependencies are installed:

```bash
npm run build
npm run test:installers
```

Platform-specific installer builds (requires `cargo-tauri` CLI):

```bash
# macOS
cargo tauri build --config apps/desktop/src-tauri/tauri.conf.json --bundles app,dmg

# Windows
cargo tauri build --config apps/desktop/src-tauri/tauri.conf.json --bundles msi,nsis
```

## Signing and notarization-ready CI inputs

The release workflow expects signing material to be provided by CI secrets/environment variables:

- macOS signing:
  - `APPLE_CERTIFICATE`
  - `APPLE_CERTIFICATE_PASSWORD`
  - `APPLE_SIGNING_IDENTITY`
  - `APPLE_ID`
  - `APPLE_PASSWORD`
  - `APPLE_TEAM_ID`
- Windows signing:
  - `WINDOWS_CERTIFICATE`
  - `WINDOWS_CERTIFICATE_PASSWORD`

The workflow uses deterministic install steps (`npm ci`, `cargo ... --locked`) and sets `SOURCE_DATE_EPOCH` to reduce installer variance between runs.

## Why release is blocked on partial failure

The CI pipeline builds installers on macOS and Windows in parallel, but the publish stage only runs if both jobs succeed. This prevents a single-platform success from being released without the other platform, and failed jobs print diagnostics with artifact locations for remediation.
