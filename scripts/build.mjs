// Builds the installable plugin: bundles the hook/waiter/hub/open entries and the web UI into plugin/dist.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderNotices } from './third-party-notices.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'plugin', 'dist');

await fs.rm(dist, { recursive: true, force: true });
await fs.mkdir(dist, { recursive: true });

await build({
  entryPoints: {
    hook: path.join(root, 'src/bin/hook.ts'),
    ask: path.join(root, 'src/bin/ask.ts'),
    waiter: path.join(root, 'src/bin/waiter.ts'),
    hub: path.join(root, 'src/bin/hub.ts'),
    open: path.join(root, 'src/bin/open.ts'),
    statusline: path.join(root, 'src/bin/statusline.ts'),
    wake: path.join(root, 'src/bin/wake.ts'),
  },
  outdir: dist,
  bundle: true,
  platform: 'node',
  format: 'esm',
  // The plugin runs on whatever Node is on PATH (18+), with no package.json: .mjs makes the ESM explicit.
  target: 'node18',
  outExtension: { '.js': '.mjs' },
  banner: { js: "import { createRequire as __acc_createRequire } from 'node:module';\nconst require = __acc_createRequire(import.meta.url);" },
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
  logLevel: 'info',
});

// The hooks module (`modules` in plugin/hooks/hooks.json) runs inside Claude Code, in an environment with no
// Node and no `require`: a plain ES module, platform neutral, without the banner above. Spec
// 2026-12-02-next-message-suggestion.
await build({
  entryPoints: { suggestion: path.join(root, 'src/mod/suggestion.ts') },
  outdir: dist,
  bundle: true,
  platform: 'neutral',
  format: 'esm',
  target: 'es2022',
  outExtension: { '.js': '.mjs' },
  legalComments: 'eof',
  logLevel: 'info',
});

// Always a production build, even when invoked under vitest (NODE_ENV=test would bundle React's dev build).
// Run the Vite build through npm's own entry point (no shell, works on Windows).
const npmCli = process.env.npm_execpath;
const [cmd, args] = npmCli && /npm-cli\.c?js$/.test(npmCli)
  ? [process.execPath, [npmCli, '-w', 'ui', 'run', 'build']]
  : [process.platform === 'win32' ? 'npm.cmd' : 'npm', ['-w', 'ui', 'run', 'build']];
const ui = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' }, shell: !npmCli && process.platform === 'win32' });
if (ui.status !== 0) {
  console.error('UI build failed', ui.error ?? '');
  process.exit(ui.status ?? 1);
}

await fs.cp(path.join(root, 'ui', 'dist'), path.join(dist, 'ui'), { recursive: true });

// "What's new" in the app: the hub serves the changelog from its own folder (plugin/dist), never the repo's.
await fs.copyFile(path.join(root, 'CHANGELOG.md'), path.join(dist, 'CHANGELOG.md'));

// The installed plugin is only plugin/: it carries its own license and the third-party notices.
await fs.copyFile(path.join(root, 'LICENSE'), path.join(root, 'plugin', 'LICENSE'));
await fs.writeFile(path.join(root, 'plugin', 'THIRD-PARTY-NOTICES.md'), renderNotices(root));
console.log('plugin/dist ready');
