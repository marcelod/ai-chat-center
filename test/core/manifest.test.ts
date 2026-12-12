import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const plugin = JSON.parse(fs.readFileSync('plugin/.claude-plugin/plugin.json', 'utf8')) as {
  description: string;
  engines?: Record<string, unknown>;
};
const market = JSON.parse(fs.readFileSync('.claude-plugin/marketplace.json', 'utf8')) as {
  description: string;
  plugins: { description: string }[];
};

type Version = [number, number, number];
const parse = (v: string): Version | null => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * The oldest Claude Code version the plugin's features need, from the Claude Code CHANGELOG. 2.1.333: "Added
 * `$.fs.remove`, `$.fs.rename`, `$.fs.copy` and byte writes on `$.fs.write` for mods" and "Added a `session.state`
 * event for mods", both used by the next-message suggestion mod (src/mod/suggestion.ts). On 2.1.332 its rename
 * fails and every suggestion leaves a temporary file behind. Raise it only for a feature that does not work
 * without the newer version.
 */
const FEATURE_FLOOR = '2.1.333';

/** The versions with tested samples in test/fixtures/claude-code/, oldest first (compared as numbers). */
const samples = fs
  .readdirSync('test/fixtures/claude-code', { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => parse(d.name))
  .filter((v): v is Version => v !== null)
  .sort(compare);

const range = plugin.engines?.['claude-code'];
const minimum = typeof range === 'string' ? /^>=(\d+\.\d+\.\d+)$/.exec(range)?.[1] : undefined;

describe('minimum Claude Code version (engines["claude-code"] in plugin.json)', () => {
  it('is declared as a minimum only: ">=x.y.z", with no upper bound and no alternatives', () => {
    expect(range).toMatch(/^>=\d+\.\d+\.\d+$/);
    expect(Object.keys(plugin.engines ?? {})).toEqual(['claude-code']);
  });

  it('is the feature floor or the oldest tested sample, whichever is newer: never above what is tested and needed', () => {
    expect(samples.length).toBeGreaterThan(0);
    const min = parse(minimum ?? '')!;
    const floor = parse(FEATURE_FLOOR)!;
    const oldest = samples[0];
    expect(compare(min, floor)).toBeGreaterThanOrEqual(0);
    expect(compare(min, compare(oldest, floor) > 0 ? oldest : floor)).toBeLessThanOrEqual(0);
  });
});

// Audit S3-M2: without Node on PATH every hook errors in every session; users must see the requirement
// when they install (the native Claude Code installer does not install Node).
describe('install-time descriptions', () => {
  const req = `Requires Node.js 18+ on PATH and Claude Code ≥ ${minimum}`;
  it('state the Node and Claude Code requirements, with the minimum from engines', () => {
    expect(plugin.description).toContain(req);
    expect(market.description).toContain(req);
    for (const p of market.plugins) expect(p.description).toContain(req);
  });
  it('the READMEs state the same minimum Claude Code version', () => {
    expect(fs.readFileSync('README.md', 'utf8')).toContain(`**Claude Code ${minimum} or newer**`);
    expect(fs.readFileSync('README.pt-BR.md', 'utf8')).toContain(`**Claude Code ${minimum} ou mais novo**`);
  });
  it('the READMEs say the native installer does not install Node', () => {
    expect(fs.readFileSync('README.md', 'utf8')).toMatch(/native Claude Code installer does not install Node/);
    expect(fs.readFileSync('README.pt-BR.md', 'utf8')).toMatch(/instalador nativo do Claude Code não instala o Node/);
  });
});
