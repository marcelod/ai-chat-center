import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error plain JavaScript without type declarations
import * as script from '../../scripts/release.mjs';

const { changelogEntries, compareVersions, decide, parseRemoteTags, release, run } = script;

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const CHANGELOG = ['# Changelog', '## 0.11.16', '- Sixteen', '## 0.11.15', '- Fifteen', '- And more', '## 0.11.14', '- Fourteen', '## 0.11.9', '- Nine', ''].join('\n\n');

describe('release decision', () => {
  const facts = {
    version: '0.11.16',
    commit: A,
    shallow: false,
    tags: new Map([['v0.11.15', B], ['v0.11.14', B]]),
    released: [] as string[],
    changelog: CHANGELOG,
  };

  it('a version without tag and Release gets both, on its commit, with its changelog entry', () => {
    expect(decide(facts)).toEqual({ action: 'tag-and-release', tag: 'v0.11.16', commit: A, notes: '- Sixteen', latest: true });
  });

  it('a version with a Release needs nothing', () => {
    expect(decide({ ...facts, released: ['v0.11.16'] }).action).toBe('nothing');
    expect(decide({ ...facts, released: ['v0.11.15', 'v0.11.1'] }).action).toBe('tag-and-release');
  });

  it('a tag on the right commit without a Release gets only the Release', () => {
    const plan = decide({ ...facts, tags: new Map([...facts.tags, ['v0.11.16', A]]) });
    expect(plan).toMatchObject({ action: 'release', tag: 'v0.11.16', commit: A, notes: '- Sixteen' });
  });

  it('a tag on another commit fails and names both commits', () => {
    const plan = decide({ ...facts, tags: new Map([...facts.tags, ['v0.11.16', B]]) });
    expect(plan.action).toBe('fail');
    expect(plan.reason).toContain(A);
    expect(plan.reason).toContain(B);
    expect(plan.reason).toContain('never moved');
  });

  it('adds the entries of the versions since the last tag, each with its heading', () => {
    const plan = decide({ ...facts, tags: new Map([['v0.11.14', B], ['v0.11.9', B]]) });
    expect(plan.notes).toBe('## 0.11.16\n\n- Sixteen\n\n## 0.11.15\n\n- Fifteen\n\n- And more');
  });

  it('compares versions as numbers: 0.11.9 is older than 0.11.14', () => {
    expect(['0.11.14', '0.11.9', '1.0.0', '0.12.0'].sort(compareVersions)).toEqual(['0.11.9', '0.11.14', '0.12.0', '1.0.0']);
    // As text, v0.11.9 would be the last tag and would leave 0.11.14 and 0.11.15 out.
    const plan = decide({ ...facts, tags: new Map([['v0.11.9', B]]) });
    expect(plan.notes.match(/^## .+$/gm)).toEqual(['## 0.11.16', '## 0.11.15', '## 0.11.14']);
  });

  it('an older version published after a newer one is not marked as latest', () => {
    expect(decide({ ...facts, tags: new Map([...facts.tags, ['v0.11.17', B]]) })).toMatchObject({ action: 'tag-and-release', notes: '- Sixteen', latest: false });
  });

  it.each([
    ['no changelog entry', { changelog: CHANGELOG.replace('## 0.11.16', '## 0.11.99') }, 'no entry for 0.11.16'],
    ['an empty changelog entry', { changelog: CHANGELOG.replace('- Sixteen', '') }, 'no entry for 0.11.16'],
    ['a shallow clone', { shallow: true, commit: null }, 'shallow clone'],
    ['no commit for the version', { commit: null }, 'no commit sets 0.11.16'],
    ['no version tag at all', { tags: new Map([['nightly', B]]) }, 'tags are missing'],
    ['a version that is not X.Y.Z', { version: '0.11.16-beta' }, 'not an X.Y.Z version'],
  ])('fails with %s', (_name, change, message) => {
    const plan = decide({ ...facts, ...change });
    expect(plan.action).toBe('fail');
    expect(plan.reason).toContain(message);
  });

  it('reads a changelog with Windows line endings', () => {
    expect(changelogEntries(CHANGELOG.replace(/\n/g, '\r\n'))).toEqual(changelogEntries(CHANGELOG));
    expect(changelogEntries(CHANGELOG)[1]).toEqual({ version: '0.11.15', body: '- Fifteen\n\n- And more' });
  });

  it('reads an annotated tag as the commit it points at', () => {
    const tags = parseRemoteTags(`${A}\trefs/tags/v0.11.0\n${A}\trefs/tags/v0.11.14\n${B}\trefs/tags/v0.11.14^{}\n`);
    expect([...tags]).toEqual([['v0.11.0', A], ['v0.11.14', B]]);
  });
});

describe('release run, on a temporary repository', () => {
  let dir: string;
  let repo: string;
  let commits: Record<string, string>;
  let released: string[];
  let calls: { args: string[]; input?: string }[];
  let logs: string[];

  const gitIn = (cwd: string) => (...args: string[]): string => run('git', args, { cwd });
  const git = (...args: string[]) => gitIn(repo)(...args);
  const commit = (message: string) => {
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD').trim();
  };
  const build = (version: string) => {
    fs.mkdirSync(path.join(repo, 'plugin/.claude-plugin'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'plugin/.claude-plugin/plugin.json'), JSON.stringify({ name: 'x', version }, null, 2));
    const file = path.join(repo, 'CHANGELOG.md');
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace('# Changelog\n', '') : '';
    fs.writeFileSync(file, `# Changelog\n\n## ${version}\n\n- Change of ${version}\n${old}`);
    commits[version] = commit(`build: ${version}`);
  };
  const docs = (text: string) => {
    fs.writeFileSync(path.join(repo, 'notes.md'), text);
    return commit('docs: notes');
  };
  /** The GitHub side: the tags live in the bare `origin`, the Releases in `released`. */
  const gh = (args: string[], input?: string): string => {
    calls.push({ args, input });
    if (args.includes('--paginate')) return released.map((t) => `${t}\n`).join('');
    if (args[1]?.endsWith('/git/tags')) {
      const { tag, message, object } = JSON.parse(input!);
      git('tag', '-a', tag, object, '-m', message);
      return JSON.stringify({ sha: git('rev-parse', `refs/tags/${tag}`).trim() });
    }
    if (args[1]?.endsWith('/git/refs')) {
      const { ref, sha } = JSON.parse(input!);
      git('push', '-q', 'origin', `${sha}:${ref}`);
      return '{}';
    }
    if (args[0] === 'release' && args[1] === 'create') {
      released.push(args[2]);
      return '';
    }
    throw new Error(`unexpected gh ${args.join(' ')}`);
  };
  const publish = (options = {}) => release({ git, gh, log: (line: string) => logs.push(line), ...options });
  const remoteTags = () => Object.fromEntries(parseRemoteTags(git('ls-remote', '--tags', 'origin')));
  const writes = () => calls.filter((c) => !c.args.includes('--paginate'));

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-release-'));
    repo = path.join(dir, 'repo');
    [commits, released, calls, logs] = [{}, [], [], []];
    run('git', ['init', '-q', '--bare', path.join(dir, 'origin.git')], { cwd: dir });
    run('git', ['init', '-q', repo], { cwd: dir });
    for (const [key, value] of Object.entries({ 'user.name': 'Test', 'user.email': 'test@example.com', 'commit.gpgsign': 'false', 'tag.gpgsign': 'false', 'core.autocrlf': 'false', 'core.hooksPath': path.join(dir, 'no-hooks') })) {
      git('config', key, value);
    }
    git('remote', 'add', 'origin', path.join(dir, 'origin.git'));
    build('0.1.9');
    git('tag', '-a', 'v0.1.9', '-m', '0.1.9');
    git('push', '-q', 'origin', 'v0.1.9');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

  it('tags the build commit, not the docs commits after it, and a second run changes nothing', () => {
    build('0.1.10');
    const head = docs('one');
    publish();
    expect(remoteTags()).toEqual({ 'v0.1.9': commits['0.1.9'], 'v0.1.10': commits['0.1.10'] });
    expect(commits['0.1.10']).not.toBe(head);
    expect(git('for-each-ref', '--format=%(objecttype) %(contents:subject)', 'refs/tags/v0.1.10').trim()).toBe('tag 0.1.10');
    // The text goes by stdin, and gh may not create a tag of its own.
    expect(calls.at(-1)).toEqual({ args: ['release', 'create', 'v0.1.10', '--verify-tag', '--title', 'v0.1.10', '--notes-file', '-'], input: '- Change of 0.1.10' });

    docs('two');
    calls = [];
    expect(publish().action).toBe('nothing');
    expect(writes()).toEqual([]);
  });

  it('a version set, taken back and set again keeps its first commit, like test/core/version.test.ts', () => {
    build('0.1.10');
    const first = commits['0.1.10'];
    git('revert', '--no-edit', 'HEAD');
    build('0.1.10');
    expect(publish()).toMatchObject({ commit: first });
  });

  it('several versions in one push: one Release, for the last one, with every entry', () => {
    build('0.1.10');
    build('0.1.11');
    docs('one');
    publish();
    expect(released).toEqual(['v0.1.11']);
    expect(Object.keys(remoteTags()).sort()).toEqual(['v0.1.11', 'v0.1.9']);
    expect(calls.at(-1)!.input).toBe('## 0.1.11\n\n- Change of 0.1.11\n\n## 0.1.10\n\n- Change of 0.1.10');
  });

  it('finishes a run that stopped between the tag and the Release', () => {
    build('0.1.10');
    const stops = (args: string[], input?: string) => {
      if (args[0] === 'release') throw new Error('cancelled');
      return gh(args, input);
    };
    expect(() => publish({ gh: stops })).toThrow('cancelled');
    expect(released).toEqual([]);
    calls = [];
    expect(publish().action).toBe('release');
    expect(writes().map((c) => c.args.slice(0, 3))).toEqual([['release', 'create', 'v0.1.10']]);
  });

  it('a tag on another commit stops it before any change', () => {
    build('0.1.10');
    docs('one');
    git('push', '-q', 'origin', 'HEAD:refs/tags/v0.1.10');
    expect(() => publish()).toThrow('never moved');
    expect(writes()).toEqual([]);
  });

  it('a dry run only reads and prints the plan', () => {
    build('0.1.10');
    const before = remoteTags();
    expect(publish({ dryRun: true }).action).toBe('tag-and-release');
    expect(writes()).toEqual([]);
    expect(remoteTags()).toEqual(before);
    expect(logs.join('\n')).toContain(`would create the tag v0.1.10 and its Release, on ${commits['0.1.10']}`);
    expect(logs.join('\n')).toContain('- Change of 0.1.10');
  });

  it('a gh failure while listing the Releases is an error, never "no Release"', () => {
    build('0.1.10');
    const broken = (args: string[]) => {
      calls.push({ args });
      throw new Error('gh api --paginate failed (1): HTTP 401: Bad credentials');
    };
    expect(() => publish({ gh: broken })).toThrow('Bad credentials');
    expect(writes()).toEqual([]);
  });

  it('a refused tag says how to finish by hand', () => {
    build('0.1.10');
    const refuses = (args: string[], input?: string) => {
      if (args[1]?.endsWith('/git/refs')) throw new Error('HTTP 403: Resource not accessible by integration');
      return args[1]?.endsWith('/git/tags') ? '{"sha":"x"}' : gh(args, input);
    };
    expect(() => publish({ gh: refuses })).toThrow(`git tag -a v0.1.10 ${commits['0.1.10']} -m 0.1.10 && git push origin v0.1.10`);
    expect(released).toEqual([]);
  });

  it('a shallow clone fails', () => {
    build('0.1.10');
    docs('one');
    git('push', '-q', 'origin', 'HEAD:refs/heads/main');
    const url = `file://${path.join(dir, 'origin.git').replace(/\\/g, '/').replace(/^(?!\/)/, '/')}`;
    run('git', ['clone', '-q', '--depth', '1', '--branch', 'main', url, 'shallow'], { cwd: dir });
    expect(() => publish({ git: gitIn(path.join(dir, 'shallow')) })).toThrow('shallow clone');
    expect(writes()).toEqual([]);
  });

  it('a command that fails or cannot start throws with its message', () => {
    expect(() => git('ls-remote', '--tags', 'nowhere')).toThrow(/git ls-remote --tags failed \(\d+\): .+/);
    expect(() => run('acc-no-such-program', [])).toThrow('could not run');
  });

  it('refuses an unknown argument instead of publishing', () => {
    const r = spawnSync(process.execPath, ['scripts/release.mjs', '--dryrun'], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('usage:');
  });
});
