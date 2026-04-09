import { readFileSync } from 'node:fs';

const tauriConfigRaw = readFileSync('apps/desktop/src-tauri/tauri.conf.json', 'utf8');
const tauriConfig = JSON.parse(tauriConfigRaw);

const targets = tauriConfig.bundle?.targets;
if (!Array.isArray(targets) || targets.length === 0) {
  console.error('Installer smoke test failed: `bundle.targets` must be configured.');
  process.exit(1);
}

const hasMacTarget = targets.includes('dmg') || targets.includes('app');
const hasWindowsTarget = targets.includes('msi') || targets.includes('nsis');

if (!hasMacTarget || !hasWindowsTarget) {
  console.error(
    'Installer smoke test failed: expected at least one macOS target (dmg/app) and one Windows target (msi/nsis).'
  );
  process.exit(1);
}

console.log(`Installer smoke test passed. Configured targets: ${targets.join(', ')}`);
