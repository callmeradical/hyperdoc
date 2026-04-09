import { spawnSync } from 'node:child_process';
import { runPreflight } from './preflight.mjs';

runPreflight({ requireCollabUrl: false });

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const buildWeb = spawnSync(npmCommand, ['run', 'build'], { stdio: 'inherit' });
if (buildWeb.status !== 0) {
  process.exit(buildWeb.status ?? 1);
}

const rustBuild = spawnSync(
  'cargo',
  ['build', '--manifest-path', 'apps/desktop/src-tauri/Cargo.toml'],
  { stdio: 'inherit' }
);

if (rustBuild.status !== 0) {
  process.exit(rustBuild.status ?? 1);
}

console.log('Desktop build foundation passed (web + Rust backend).');
