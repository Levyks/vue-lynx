// Builds the parts of the package in order. Each tool runs in the directory of
// its part, since it puts the type declarations relative to that.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const tsc = require.resolve('typescript/bin/tsc');
const rslib = path.join(
  path.dirname(require.resolve('@rslib/core/package.json')),
  'bin/rslib.js',
);

function run(part, ...args) {
  const { status } = spawnSync(process.execPath, args, {
    cwd: path.join(root, part),
    stdio: 'inherit',
  });
  if (status !== 0) process.exit(status ?? 1);
}

run('internal', tsc, '-p', 'tsconfig.build.json');
for (const part of ['runtime', 'main-thread', 'plugin', 'types']) {
  run(part, rslib, 'build');
}
