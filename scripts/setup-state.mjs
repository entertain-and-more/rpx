/**
 * Tells the start script whether dependencies or the build are outdated.
 *
 *   node scripts/setup-state.mjs check install|build   exit 0 = up to date, 1 = work to do
 *   node scripts/setup-state.mjs mark  install|build   remember the current state
 *
 * Compares file contents, so it also works after `git pull` or unpacking a newer ZIP.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STEPS = {
  install: {
    stamp: 'node_modules/.rpx-install',
    outputs: ['node_modules'],
    inputs: ['package.json', 'bun.lock'],
  },
  build: {
    stamp: 'dist-server/.rpx-build',
    outputs: ['dist/index.html', 'dist-server/server.mjs'],
    inputs: [
      'package.json',
      'bun.lock',
      'index.html',
      'vite.config.ts',
      'tsconfig.json',
      'server.ts',
      'server',
      'src',
      'scripts/build-server.mjs',
    ],
  },
};

function listFiles(target) {
  if (!fs.existsSync(target)) return [];
  if (!fs.statSync(target).isDirectory()) return [target];
  return fs
    .readdirSync(target)
    .sort()
    .flatMap((name) => listFiles(path.join(target, name)));
}

function fingerprint(rootDir, inputs) {
  const hash = crypto.createHash('sha256');
  for (const file of inputs.flatMap((input) => listFiles(path.join(rootDir, input)))) {
    hash.update(path.relative(rootDir, file)).update('\0').update(fs.readFileSync(file)).update('\0');
  }
  return hash.digest('hex');
}

export function isUpToDate(rootDir, stepName) {
  const step = STEPS[stepName];
  const stamp = path.join(rootDir, step.stamp);
  return (
    step.outputs.every((output) => fs.existsSync(path.join(rootDir, output))) &&
    fs.existsSync(stamp) &&
    fs.readFileSync(stamp, 'utf-8') === fingerprint(rootDir, step.inputs)
  );
}

export function markDone(rootDir, stepName) {
  const step = STEPS[stepName];
  fs.writeFileSync(path.join(rootDir, step.stamp), fingerprint(rootDir, step.inputs));
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const [, , command, stepName] = process.argv;
  if (!Object.hasOwn(STEPS, stepName ?? '') || !['check', 'mark'].includes(command)) {
    console.error('Usage: setup-state.mjs check|mark install|build');
    process.exit(2);
  }
  if (command === 'mark') {
    markDone(rootDir, stepName);
  } else {
    process.exit(isUpToDate(rootDir, stepName) ? 0 : 1);
  }
}
