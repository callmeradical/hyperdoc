import { readFileSync } from 'node:fs';

const tauriConfigPath = 'apps/desktop/src-tauri/tauri.conf.json';
const tauriConfigRaw = readFileSync(tauriConfigPath, 'utf8');
const tauriConfig = JSON.parse(tauriConfigRaw);

const targets = tauriConfig.bundle?.targets;
if (!Array.isArray(targets) || targets.length === 0) {
  console.error(`Installer smoke test failed: \`bundle.targets\` must be configured in ${tauriConfigPath}.`);
  process.exit(1);
}

const hasMacTarget = targets.includes('dmg') || targets.includes('app');
const hasWindowsTarget = targets.includes('msi') || targets.includes('nsis');

if (!hasMacTarget || !hasWindowsTarget) {
  console.error(
    [
      'Installer smoke test failed.',
      `Configured targets: ${targets.join(', ')}`,
      'Expected at least one macOS target (dmg/app) and one Windows target (msi or nsis/.exe).',
      `Update ${tauriConfigPath} -> bundle.targets to include both platform families before publishing.`
    ].join('\n')
  );
  process.exit(1);
}

console.log(`Installer smoke test passed. Configured targets: ${targets.join(', ')}`);
