import { describe, expect, it } from 'vitest';
import { compareVersions } from '../../src/shared/version.js';

describe('compareVersions (shared)', () => {
  it('orders by number, not text', () => {
    expect(compareVersions('0.6.10', '0.6.9')).toBe(1);
    expect(compareVersions('0.6.17', '0.6.18')).toBe(-1);
    expect(compareVersions('0.6.18', '0.6.18')).toBe(0);
  });
  it('a pre-release sorts before its release; garbage is NaN', () => {
    expect(compareVersions('0.7.0-rc.1', '0.7.0')).toBe(-1);
    expect(Number.isNaN(compareVersions('dev', '0.6.1'))).toBe(true);
  });
});
