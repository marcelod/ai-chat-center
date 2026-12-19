import fs from 'node:fs';

type Env = Record<string, string | undefined>;

/**
 * Running inside WSL: its environment variables, or a Microsoft kernel in /proc/version. Used by the hooks (a
 * window can show through the Windows browser) and by the hub (the pairing peer check is off there: the Windows
 * browser reaches 127.0.0.1 through WSL's port relay, owned by another account).
 */
export function isWsl(env: Env = process.env, procVersion: () => string = () => fs.readFileSync('/proc/version', 'utf8')): boolean {
  if (env.WSL_DISTRO_NAME || env.WSL_INTEROP) return true;
  try {
    return /microsoft/i.test(procVersion());
  } catch {
    return false;
  }
}
