import fs from 'node:fs';
import path from 'node:path';

// The hub runs `claude` by name (`claude agents`, `claude --bg`, `claude attach`). Started by a session's /cc
// it inherits that session's PATH and finds it; started by the launcher icon it gets the desktop's PATH (on
// GNOME, through `systemd --user`), which usually lacks ~/.local/bin, where Claude Code's own installer puts
// it. So the hub adds the usual install folders to the end of its PATH: the user's PATH still wins, and
// every child (a terminal opened on a session too) gets the same PATH.

/** Folders where Claude Code is commonly installed, in order; only the ones that exist are added. */
export function claudeDirs(home: string, platform: NodeJS.Platform, execPath: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const dirs: string[] = [];
  if (platform === 'win32') {
    dirs.push(path.win32.join(home, '.local', 'bin'));
    if (env.APPDATA) dirs.push(path.win32.join(env.APPDATA, 'npm'));
  } else {
    dirs.push(path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), path.join(home, '.npm-global', 'bin'));
    dirs.push(path.join(home, '.bun', 'bin'), path.join(home, '.volta', 'bin'), path.join(home, 'bin'));
    // nvm: the Node that runs the hub first (a global npm install of claude lives next to it), then the others,
    // newest first.
    dirs.push(path.dirname(execPath));
    const nvm = path.join(home, '.nvm', 'versions', 'node');
    try {
      const versions = fs
        .readdirSync(nvm)
        .filter((v) => /^v\d+\.\d+\.\d+$/.test(v))
        .sort((a, b) => {
          const pa = a.slice(1).split('.').map(Number);
          const pb = b.slice(1).split('.').map(Number);
          return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2];
        });
      for (const v of versions) dirs.push(path.join(nvm, v, 'bin'));
    } catch {
      // no nvm
    }
    if (platform === 'darwin') dirs.push('/opt/homebrew/bin');
    dirs.push('/usr/local/bin');
  }
  return dirs;
}

const isDir = (d: string) => {
  try {
    return fs.statSync(d).isDirectory();
  } catch {
    return false;
  }
};

/** `PATH` with the existing install folders that it lacks added at the end. */
export function withClaudeDirs(PATH: string | undefined, dirs: string[], platform: NodeJS.Platform): string {
  const sep = platform === 'win32' ? ';' : ':';
  const have = (PATH ?? '').split(sep).filter(Boolean);
  const norm = (d: string) => (platform === 'win32' ? d.toLowerCase() : d);
  const seen = new Set(have.map(norm));
  for (const d of dirs) {
    if (!path.isAbsolute(d) || seen.has(norm(d)) || !isDir(d)) continue;
    have.push(d);
    seen.add(norm(d));
  }
  return have.join(sep);
}

/** The first `claude` executable on `PATH`, or null. */
export function findClaude(PATH: string | undefined, platform: NodeJS.Platform): string | null {
  const sep = platform === 'win32' ? ';' : ':';
  const names = platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude.bat'] : ['claude'];
  for (const dir of (PATH ?? '').split(sep)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    for (const n of names) {
      const f = path.join(dir, n);
      try {
        const st = fs.statSync(f);
        if (!st.isFile()) continue;
        if (platform !== 'win32') fs.accessSync(f, fs.constants.X_OK);
        return f;
      } catch {
        // not here
      }
    }
  }
  return null;
}
