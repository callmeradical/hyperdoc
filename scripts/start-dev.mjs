import { spawn } from 'node:child_process';
import { runPreflight } from './preflight.mjs';

runPreflight({ requireCollabUrl: true });

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npmCommand, ['run', 'dev:app', '--', ...process.argv.slice(2)], {
  stdio: 'inherit'
});

child.on('exit', (code) => {
  process.exit(code ?? 1);
});
