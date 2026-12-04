import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import { verifyMessage } from '../../src/core/secret.js';

const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' });
/** Versions in CHANGELOG.md, newest first. */
const changelogVersions = (): string[] => [...fs.readFileSync('CHANGELOG.md', 'utf8').matchAll(/^## (\S+)\s*$/gm)].map((m) => m[1]);
/** The oldest commit that set plugin.json to `version`, or null (not committed yet, no git, shallow history). */
const releaseCommit = (version: string): string | null => {
  const r = git('log', '--reverse', '--format=%H', `-S"version": "${version}"`, '--', 'plugin/.claude-plugin/plugin.json');
  return r.status === 0 ? (r.stdout?.split('\n')[0]?.trim() || null) : null;
};
/**
 * The newest version of CHANGELOG.md that already has a commit, with that commit: the current version once its
 * `build: X.Y.Z` commit exists, the previous one while the bump is not committed yet. Null without git history.
 */
const baseline = (() => {
  if (git('rev-parse', '--is-shallow-repository').stdout?.trim() !== 'false') return null;
  for (const version of changelogVersions()) {
    const commit = releaseCommit(version);
    if (commit) return { version, commit };
  }
  return null;
})();

describe('version', () => {
  it('matches plugin.json and package.json', () => {
    const plugin = JSON.parse(fs.readFileSync('plugin/.claude-plugin/plugin.json', 'utf8'));
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    expect(VERSION).toBe(plugin.version);
    expect(VERSION).toBe(pkg.version);
  });

  // CHANGELOG.md gets its entry in the same commit as the version bump (docs/testing/release-checklist.md).
  it('CHANGELOG.md starts with an entry for this version', () => {
    const first = fs.readFileSync('CHANGELOG.md', 'utf8').match(/^## (.+)$/m)?.[1];
    expect(first).toBe(VERSION);
  });

  // Installed copies update only when plugin.json's version changes: a dist change without a bump
  // would never reach users (and the hub replacement logic keys on VERSION too). The released dist of a
  // version is the one of the commit that set it (the `build: X.Y.Z` commit, docs/testing/release-checklist.md).
  it.skipIf(!baseline)('plugin/dist changed since the latest version in CHANGELOG.md only together with a version bump', () => {
    const { version, commit } = baseline!;
    const diff = git('diff', '--quiet', commit, '--', 'plugin/dist');
    expect([0, 1]).toContain(diff.status);
    if (diff.status === 0) return;
    expect(VERSION, `plugin/dist differs from ${version} (${commit.slice(0, 7)}): bump the version (see README, Releasing)`).not.toBe(version);
  });

  // Audit R5-M1: a hub refuses sends to a session whose registration carries another PROTOCOL. The number
  // must change with every change of the hub <-> waiter message format, or mixed versions lose messages.
  it('PROTOCOL is pinned to the message signature format (change one, bump the other)', () => {
    const secret = 'a'.repeat(64);
    const m = { id: 'i1', createdAt: '2026-01-01T00:00:00.000Z', text: 'hi' };
    const sig = crypto.createHmac('sha256', secret).update(`v2|s1|${m.id}|${m.createdAt}|${m.text}`).digest('hex');
    expect(verifyMessage({ ...m, sig }, 's1', secret), 'the signature format changed: bump PROTOCOL in src/core/version.ts').toBe(true);
    expect(PROTOCOL, 'PROTOCOL changed: update this test with the new signature format').toBe(2);
  });
});
