// npm test: the unit tests in tests/*.test.ts. Each file is bundled with
// esbuild (already installed with Astro) and run with Node's own test runner,
// so the tests need no new package. Nothing here calls Claude or Google.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = join(root, 'node_modules', '.cache', 'keystroke-tests');
const files = readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts'));
if (files.length === 0) {
  console.error('No tests in tests/.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: files.map((f) => join(root, 'tests', f)),
  outdir: out,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  sourcemap: 'inline',
  logLevel: 'warning',
});

const built = files.map((f) => join(out, f.replace(/\.ts$/, '.mjs')));
const run = spawnSync(process.execPath, ['--enable-source-maps', '--test', '--test-reporter=spec', ...built], { stdio: 'inherit' });
process.exit(run.status ?? 1);
