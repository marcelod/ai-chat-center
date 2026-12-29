import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { tmpDir } from '../helpers/tmp.js';
import type { Spawn } from '../../src/hub/bgSessions.js';
import { createPluginLookup, listPluginTemplates, MAX_PLUGIN_AGENTS, MAX_PLUGIN_SKILLS, parsePluginList, PLUGIN_LIST_TTL_MS, type EnabledPlugin } from '../../src/hub/pluginTemplates.js';

function write(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
const fm = (...lines: string[]) => `---\n${lines.join('\n')}\n---\nSECRET BODY\n`;

/** A plugin folder: `files` by relative path, and its manifest (null: none). */
function plugin(id: string, files: Record<string, string>, manifest: Record<string, unknown> | null = {}): EnabledPlugin {
  const root = tmpDir();
  if (manifest) write(path.join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: id.split('@')[0], ...manifest }));
  for (const [f, text] of Object.entries(files)) write(path.join(root, f), text);
  return { id, root, installPath: root };
}
const names = async (plugins: EnabledPlugin[], userDir = tmpDir(), skills = true) => (await listPluginTemplates({ plugins, userDir, skills })).map((t) => `${t.kind} ${t.name}`);
const record = (userDir: string, p: EnabledPlugin, entryDeclarations: unknown) =>
  write(path.join(userDir, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [p.id]: [{ scope: 'user', installPath: p.installPath, entryDeclarations }] } }));

describe('parsePluginList (claude plugin list --json, read in 2.1.358)', () => {
  const abs = (n: string) => path.join(path.resolve('/'), 'plugins', n);
  it('keeps the enabled plugins with a folder; a folder marketplace is read from its own folder', () => {
    const list = [
      { id: 'a@m', scope: 'user', enabled: true, installPath: abs('a') },
      { id: 'b@m', scope: 'project', enabled: true, installPath: abs('b'), readFromFolder: abs('src') },
      { id: 'off@m', enabled: false, installPath: abs('off') },
      { id: 'broken@m', enabled: true, installPath: abs('broken'), errors: ['Path not found'] },
      { id: 'x@synced', enabled: true, installPath: '' },
      { id: 'x@builtin', enabled: true },
      { id: 'rel@m', enabled: true, installPath: 'rel' },
      { id: 'maybe@m', enabled: 'true', installPath: abs('maybe') },
      null,
    ];
    expect(parsePluginList(JSON.stringify(list))).toEqual([
      { id: 'a@m', root: abs('a'), installPath: abs('a') },
      { id: 'b@m', root: abs('src'), installPath: abs('b') },
    ]);
  });
  it('anything else is null, never an empty list', () => {
    for (const bad of ['', 'No plugins', '{}', '[{"id":"a@m"', 'null']) expect(parsePluginList(bad)).toBeNull();
    expect(parsePluginList('[]')).toEqual([]);
  });
});

describe('listPluginTemplates', () => {
  it('skills go by their folder, commands by their file, agents by their name; only name, description, scope and plugin leave', async () => {
    const p = plugin('tools@m', {
      'skills/issues/SKILL.md': fm('name: tools-issues', 'description: Lists issues'),
      'commands/feature.md': 'No frontmatter',
      'commands/git/pr.md': fm('description: Opens a PR'),
      'agents/file.md': fm('name: reviewer'),
      'agents/unnamed.md': fm('description: by file name'),
      'agents/sub/x.md': fm('name: nested'),
    });
    const list = await listPluginTemplates({ plugins: [p], userDir: tmpDir() });
    expect(list).toEqual([
      { kind: 'skill', name: 'tools:feature', scope: 'plugin', plugin: 'tools' },
      { kind: 'skill', name: 'tools:git:pr', scope: 'plugin', plugin: 'tools', description: 'Opens a PR' },
      { kind: 'skill', name: 'tools:issues', scope: 'plugin', plugin: 'tools', description: 'Lists issues' },
      { kind: 'agent', name: 'tools:reviewer', scope: 'plugin', plugin: 'tools' },
      { kind: 'agent', name: 'tools:sub:nested', scope: 'plugin', plugin: 'tools' },
      { kind: 'agent', name: 'tools:unnamed', scope: 'plugin', plugin: 'tools', description: 'by file name' },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/SECRET/);
    expect(await names([p], undefined, false)).toEqual(['agent tools:reviewer', 'agent tools:sub:nested', 'agent tools:unnamed']);
  });

  it('manifest paths: skills add to the default folder, agents and commands replace it; the name is the manifest one', async () => {
    const p = plugin(
      'entry@m',
      {
        'skills/deflt/SKILL.md': fm('name: deflt'),
        'extra/ext/SKILL.md': fm('name: ext'),
        'single/SKILL.md': fm('name: one'),
        'agents/ignored.md': fm('name: ignored'),
        'ag/a.md': fm('name: custom-agent'),
        'commands/ignored.md': 'x',
        'cmds/c.md': 'x',
      },
      { name: 'real', skills: ['./extra', './single'], agents: './ag/a.md', commands: ['./cmds/c.md'] },
    );
    expect(await names([p])).toEqual(['skill real:c', 'skill real:deflt', 'skill real:ext', 'skill real:one', 'agent real:custom-agent']);
    // A form not known here: nothing from it, nor from the folder it replaces.
    const q = plugin('q@m', { 'commands/x.md': 'x', 'skills/s/SKILL.md': fm('name: s') }, { commands: { about: { source: './x.md' } } });
    expect(await names([q])).toEqual(['skill q:s']);
  });

  it('what only the marketplace entry declares comes from the install record, for that copy', async () => {
    const p = plugin('film@m', { 'cli/SKILL.md': fm('name: cli'), 'a/x.md': fm('name: x') }, null);
    expect(await names([p])).toEqual([]);
    const userDir = tmpDir();
    record(userDir, p, { skills: ['./cli'], agents: ['./a/x.md'], strict: true });
    expect(await names([p], userDir)).toEqual(['skill film:cli', 'agent film:x']);
    expect(await names([{ ...p, installPath: path.join(p.root, 'older') }], userDir)).toEqual([]);
    write(path.join(userDir, 'plugins', 'installed_plugins.json'), '{');
    expect(await names([p], userDir)).toEqual([]);
  });

  it('a plugin that is one skill (SKILL.md in its folder)', async () => {
    expect(await names([plugin('solo@m', { 'SKILL.md': fm('name: root-skill') })])).toEqual(['skill solo:root-skill']);
  });

  it('never offers /cc, user-invocable: false, unsafe names or a damaged manifest', async () => {
    const cc = plugin('ai-chat-center@m', { 'commands/cc.md': fm('description: x') });
    const p = plugin('p@m', {
      'skills/hid/SKILL.md': fm('name: hid', 'user-invocable: false'),
      'commands/hid.md': fm('user-invocable: false'),
      'commands/open.md': '---\nuser-invocable: false\nnever closed',
      'skills/a b/SKILL.md': fm('name: ok'),
      'skills/$(x)/SKILL.md': fm('name: ok'),
      'agents/a.md': fm('name: "a; rm -rf ~"'),
      'agents/b.md': fm('name: other:agent'),
      'agents/readme.md': '# no frontmatter',
    });
    expect(await names([cc, p])).toEqual([]);
    const skill = { 'skills/s/SKILL.md': fm('name: s') };
    for (const name of ['a b', '--x', 'a:b', '', 7]) expect(await names([plugin('p@m', skill, { name })])).toEqual([]);
    const bad = plugin('p@m', skill, null);
    write(path.join(bad.root, '.claude-plugin', 'plugin.json'), '{');
    expect(await names([bad])).toEqual([]);
    expect(await names([{ ...bad, root: path.join(bad.root, 'gone') }])).toEqual([]);
  });

  it('never reads outside the plugin folder: manifest paths, the install record and symbolic links', async () => {
    const outside = tmpDir();
    write(path.join(outside, 's', 'SKILL.md'), fm('name: s'));
    write(path.join(outside, 'a.md'), fm('name: a'));
    const rel = (p: EnabledPlugin, f: string) => path.relative(fs.realpathSync(p.root), path.join(fs.realpathSync(outside), f));
    const p = plugin('p@m', { 'skills/in/SKILL.md': fm('name: in') });
    write(path.join(p.root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'p', skills: [rel(p, ''), outside, rel(p, 's')], agents: [rel(p, 'a.md'), path.join(outside, 'a.md')] }));
    const userDir = tmpDir();
    record(userDir, p, { skills: [rel(p, '')], agents: [rel(p, 'a.md')], commands: [rel(p, 'a.md')] });
    expect(await names([p], userDir)).toEqual(['skill p:in']);
  });

  it.skipIf(process.platform === 'win32')('a symbolic link out of the plugin is not followed; inside it, only to a skill folder not listed yet (as Claude Code does)', async () => {
    const outside = tmpDir();
    write(path.join(outside, 's', 'SKILL.md'), fm('name: s'));
    write(path.join(outside, 'a.md'), fm('name: a'));
    const p = plugin('p@m', { 'skills/in/SKILL.md': fm('name: in'), 'agents/in.md': fm('name: in') });
    fs.symlinkSync(path.join(outside, 's'), path.join(p.root, 'skills', 'out'));
    fs.mkdirSync(path.join(p.root, 'skills', 'file'));
    fs.symlinkSync(path.join(outside, 's', 'SKILL.md'), path.join(p.root, 'skills', 'file', 'SKILL.md'));
    fs.symlinkSync(path.join(outside, 'a.md'), path.join(p.root, 'agents', 'out.md'));
    fs.symlinkSync(outside, path.join(p.root, 'commands'));
    fs.symlinkSync('in', path.join(p.root, 'skills', 'alias'));
    write(path.join(p.root, 'lib', 'shared', 'SKILL.md'), fm('name: shared'));
    fs.symlinkSync(path.join('..', 'lib', 'shared'), path.join(p.root, 'skills', 'shared'));
    write(path.join(p.root, 'lib', 'linked.md'), fm('name: linked'));
    fs.symlinkSync(path.join('..', 'lib', 'linked.md'), path.join(p.root, 'agents', 'linked.md'));
    expect(await names([p])).toEqual(['skill p:in', 'skill p:shared', 'agent p:in']);
    // A manifest that is a link out of the plugin cannot name it.
    fs.rmSync(path.join(p.root, '.claude-plugin', 'plugin.json'));
    write(path.join(outside, 'plugin.json'), '{"name":"p"}');
    fs.symlinkSync(path.join(outside, 'plugin.json'), path.join(p.root, '.claude-plugin', 'plugin.json'));
    expect(await names([p])).toEqual([]);
  });

  it('two plugins of the same name: neither; the same one in two scopes: once', async () => {
    const a = plugin('same@one', { 'skills/a/SKILL.md': fm('name: a') });
    const b = plugin('same@two', { 'skills/b/SKILL.md': fm('name: b') });
    const c = plugin('c@one', { 'skills/c/SKILL.md': fm('name: c') });
    expect(await names([a, b, c])).toEqual(['skill c:c']);
    expect(await names([a, { ...a }])).toEqual(['skill same:a']);
  });

  it('has its own limits, per kind', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 150; i++) {
      files[`skills/s${i}/SKILL.md`] = fm(`name: s${i}`);
      files[`commands/c${i}.md`] = 'x';
      files[`agents/a${i}.md`] = fm(`name: a${i}`);
    }
    const list = await listPluginTemplates({ plugins: [plugin('big@m', files)], userDir: tmpDir() });
    expect(list.filter((t) => t.kind === 'skill')).toHaveLength(MAX_PLUGIN_SKILLS);
    expect(list.filter((t) => t.kind === 'agent')).toHaveLength(MAX_PLUGIN_AGENTS);
  });
});

describe('createPluginLookup', () => {
  /** A `claude` that prints `out()` and exits with `code`. */
  function fakeClaude(out: () => string, code = 0) {
    return vi.fn(() => {
      const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: () => true });
      setImmediate(() => {
        // In pipe-sized pieces, as a real process writes.
        const text = out();
        for (let i = 0; i < text.length; i += 65536) child.stdout.emit('data', Buffer.from(text.slice(i, i + 65536)));
        child.emit('close', code);
      });
      return child as unknown as ChildProcess;
    });
  }
  const claude = path.join(path.resolve('/'), 'bin', 'claude');
  const root = path.join(path.resolve('/'), 'p');
  const LIST = JSON.stringify([{ id: 'a@m', enabled: true, installPath: root }]);

  it('asks claude in the folder, once while nothing it depends on changes; again after a change, for another folder and after a while', async () => {
    const home = tmpDir();
    const cwd = tmpDir();
    let t = 0;
    const spawn = fakeClaude(() => LIST);
    const look = createPluginLookup({ spawn: spawn as unknown as Spawn, claude: () => claude, platform: 'linux', home, now: () => t });
    expect(await Promise.all([look(cwd, undefined), look(cwd, undefined)])).toEqual([[{ id: 'a@m', root, installPath: root }], [{ id: 'a@m', root, installPath: root }]]);
    await look(cwd, undefined);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0]).toEqual([claude, ['plugin', 'list', '--json'], expect.objectContaining({ cwd })]);
    write(path.join(cwd, '.claude', 'settings.local.json'), '{"enabledPlugins":{"a@m":false}}');
    await look(cwd, undefined);
    expect(spawn).toHaveBeenCalledTimes(2);
    write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), '{}');
    await look(cwd, undefined);
    expect(spawn).toHaveBeenCalledTimes(3);
    await look(home, undefined);
    await look(cwd, path.join(home, 'other-config'));
    expect(spawn).toHaveBeenCalledTimes(5);
    t = PLUGIN_LIST_TTL_MS;
    await look(cwd, undefined);
    expect(spawn).toHaveBeenCalledTimes(6);
  });

  it('a failure is null, logged without the output, and asked again next time', async () => {
    const cwd = tmpDir();
    const log = vi.fn();
    for (const [out, code] of [['not json /home/me', 0], [LIST, 1], [`[${' '.repeat(2 * 1024 * 1024)}]`, 0]] as const) {
      const spawn = fakeClaude(() => out, code);
      const look = createPluginLookup({ spawn: spawn as unknown as Spawn, claude: () => claude, platform: 'linux', home: tmpDir(), log });
      expect(await look(cwd, undefined)).toBeNull();
      expect(await look(cwd, undefined)).toBeNull();
      expect(spawn).toHaveBeenCalledTimes(2);
    }
    expect(log.mock.calls.flat().join(' ')).not.toContain('/home/me');
    expect(await createPluginLookup({ claude: () => null, home: tmpDir() })(cwd, undefined)).toBeNull();
  });

  it('a list longer than the usual 64 KB of output is read whole; a Windows network folder is not asked', async () => {
    const many = JSON.stringify(Array.from({ length: 900 }, (_, i) => ({ id: `p${i}@m`, enabled: true, installPath: root, notes: ['x'.repeat(100)] })));
    const spawn = fakeClaude(() => many);
    const deps = { spawn: spawn as unknown as Spawn, claude: () => claude, home: tmpDir() };
    expect(await createPluginLookup({ ...deps, platform: 'linux' })(tmpDir(), undefined)).toHaveLength(900);
    expect(await createPluginLookup({ ...deps, platform: 'win32' })('\\\\server\\share', undefined)).toBeNull();
    expect(spawn).toHaveBeenCalledTimes(1);
  });
});
