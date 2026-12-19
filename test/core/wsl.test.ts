import { describe, expect, it } from 'vitest';
import { isWsl } from '../../src/core/wsl.js';

describe('isWsl', () => {
  const plain = () => 'Linux version 6.8.0-generic';
  it('the WSL variables or a Microsoft kernel', () => {
    expect(isWsl({}, plain)).toBe(false);
    expect(isWsl({ WSL_DISTRO_NAME: 'Ubuntu' }, plain)).toBe(true);
    expect(isWsl({ WSL_INTEROP: '/run/WSL/1_interop' }, plain)).toBe(true);
    expect(isWsl({}, () => 'Linux version 5.15.153.1-microsoft-standard-WSL2')).toBe(true);
  });
  it('no /proc/version: not WSL', () => {
    expect(isWsl({}, () => { throw new Error('ENOENT'); })).toBe(false);
  });
});
