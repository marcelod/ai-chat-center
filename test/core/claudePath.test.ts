import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { claudeDirs, findClaude, withClaudeDirs } from '../../src/core/claudePath.js';
import { tmpDir } from '../helpers/tmp.js';

// Bug 2026-11-30: the hub started from the launcher icon got the desktop's PATH, without ~/.local/bin, and every
// `claude` it ran failed with ENOENT.
describe.skipIf(process.platform === 'win32')('finding claude', () => {
  it('adds the usual install folders that exist to the end of the PATH, once', () => {
    const home = tmpDir('acc-home-');
    fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(home, '.nvm', 'versions', 'node', 'v22.1.0', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(home, '.nvm', 'versions', 'node', 'v24.2.0', 'bin'), { recursive: true });
    const dirs = claudeDirs(home, 'linux', '/nonexistent/node');
    expect(dirs[0]).toBe(path.join(home, '.local', 'bin'));
    const PATH = withClaudeDirs('/usr/bin:/bin', dirs, 'linux');
    expect(PATH.split(':')).toEqual([
      '/usr/bin',
      '/bin',
      path.join(home, '.local', 'bin'),
      path.join(home, '.nvm', 'versions', 'node', 'v24.2.0', 'bin'), // newest first
      path.join(home, '.nvm', 'versions', 'node', 'v22.1.0', 'bin'),
      ...(fs.existsSync('/usr/local/bin') ? ['/usr/local/bin'] : []),
    ]);
    expect(withClaudeDirs(PATH, dirs, 'linux')).toBe(PATH); // nothing twice
  });

  it('findClaude returns the first executable claude on the PATH', () => {
    const a = tmpDir('acc-a-');
    const b = tmpDir('acc-b-');
    fs.writeFileSync(path.join(a, 'claude'), '#!/bin/sh\n', { mode: 0o644 }); // not executable
    fs.writeFileSync(path.join(b, 'claude'), '#!/bin/sh\n', { mode: 0o755 });
    expect(findClaude(`${a}:relative:${b}`, 'linux')).toBe(path.join(b, 'claude'));
    expect(findClaude(a, 'linux')).toBeNull();
    expect(findClaude(undefined, 'linux')).toBeNull();
  });
});
