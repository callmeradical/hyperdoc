import { spawnSync } from 'node:child_process';

const MIN_NODE_MAJOR = 22;
const MIN_RUST_MINOR = 77;

function parseRustVersion(text) {
  const match = text.match(/rustc\s+(\d+)\.(\d+)\./);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2])
  };
}

function runCommand(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  return {
    ok: result.status === 0,
    stdout: (result.stdout || '').trim(),
    stderr: (result.stderr || '').trim(),
    error: result.error
  };
}

export function runPreflight(options) {
  const failures = [];
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (!Number.isFinite(nodeMajor) || nodeMajor < MIN_NODE_MAJOR) {
    failures.push(
      `Node.js ${MIN_NODE_MAJOR}+ is required. Current: ${process.versions.node}.`
    );
  }

  const rustc = runCommand('rustc', ['--version']);
  if (!rustc.ok) {
    failures.push(
      'Rust toolchain is required. Install from https://rustup.rs and ensure `rustc` is on PATH.'
    );
  } else {
    const parsed = parseRustVersion(rustc.stdout);
    if (!parsed || parsed.major < 1 || parsed.minor < MIN_RUST_MINOR) {
      failures.push(
        `Rust ${`1.${MIN_RUST_MINOR}` }+ is required. Current: ${rustc.stdout || 'unknown'}.`
      );
    }
  }

  const cargo = runCommand('cargo', ['--version']);
  if (!cargo.ok) {
    failures.push('`cargo` is required on PATH to run backend checks and desktop builds.');
  }

  if (options.requireCollabUrl && !process.env.RORSCHACH_COLLAB_URL) {
    failures.push(
      'RORSCHACH_COLLAB_URL is required for startup. Example: RORSCHACH_COLLAB_URL=ws://127.0.0.1:1234 npm run dev'
    );
  }

  if (failures.length > 0) {
    console.error('rorschach.md preflight failed:');
    for (const failure of failures) {
      console.error(`- ${failure}`);
    }
    process.exit(1);
  }
}
