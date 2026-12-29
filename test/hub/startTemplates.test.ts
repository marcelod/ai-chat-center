import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../helpers/tmp.js';
import { isTemplateName, listTemplates, MAX_DESCRIPTION, MAX_TEMPLATES, parseFrontmatter, typeWhenReady, type TypeWhenReadyDeps } from '../../src/hub/startTemplates.js';
import type { LiveSession } from '../../src/shared/types.js';

function write(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
const skill = (base: string, dir: string, fm: string, body = '# Body\nSECRET BODY TEXT\n') => write(path.join(base, 'skills', dir, 'SKILL.md'), `---\n${fm}\n---\n${body}`);
const agent = (base: string, file: string, fm: string) => write(path.join(base, 'agents', file), `---\n${fm}\n---\nYou are SECRET PROMPT.\n`);

describe('parseFrontmatter', () => {
  it('reads name, description (plain, quoted, folded) and user-invocable; nothing without a frontmatter', () => {
    expect(parseFrontmatter('---\nname: coordinator\ndescription: Run this session as a coordinator.\n---\nbody')).toEqual({ name: 'coordinator', description: 'Run this session as a coordinator.' });
    expect(parseFrontmatter('---\nname: "x"\ndescription: \'a: b\'\nuser-invocable: false\n---\n')).toEqual({ name: 'x', description: 'a: b', userInvocable: false });
    expect(parseFrontmatter('---\ndescription: >\n  first line\n  second line\ntools: Read\n---\n')).toEqual({ description: 'first line second line' });
    expect(parseFrontmatter('﻿---\r\nname: w\r\n---\r\n')).toEqual({ name: 'w' });
    expect(parseFrontmatter('# no frontmatter\nname: x')).toBeNull();
    expect(parseFrontmatter('---\nname: never closed\n')).toBeNull();
  });

  it('control characters in a value become spaces', () => {
    expect(parseFrontmatter('---\ndescription: a\u0007b\u001b[31mc\n---\n')?.description).toBe('a b [31mc');
  });
});

describe('template names', () => {
  it('letters, digits and - _ : only, starting with a letter or digit, at most 129', () => {
    for (const ok of ['coordinator', 'code-reviewer', 'team:lead_1', 'A'.repeat(129)]) expect(isTemplateName(ok)).toBe(true);
    for (const bad of ['', '-x', '_x', 'a b', 'a/b', 'a.b', 'ação', 'a"&calc', '$(x)', 'A'.repeat(130), 3, null]) expect(isTemplateName(bad)).toBe(false);
  });
});

describe('listTemplates', () => {
  it('lists the user and folder skills and agents with name and description only, sorted, skills first', async () => {
    const user = tmpDir();
    const cwd = tmpDir();
    skill(user, 'coordinator', 'name: coordinator\ndescription: Coordinates developer agents.');
    skill(user, 'bare', 'description: no name, the folder name is used');
    agent(user, 'reviewer.md', 'name: code-reviewer\ndescription: Reviews code\ntools: Read');
    skill(path.join(cwd, '.claude'), 'release', 'name: release\ndescription: Releases the project');
    agent(path.join(cwd, '.claude'), 'helper.md', 'name: helper');
    const list = await listTemplates({ userDir: user, cwd });
    expect(list).toEqual([
      { kind: 'skill', name: 'bare', scope: 'user', description: 'no name, the folder name is used' },
      { kind: 'skill', name: 'coordinator', scope: 'user', description: 'Coordinates developer agents.' },
      { kind: 'skill', name: 'release', scope: 'project', description: 'Releases the project' },
      { kind: 'agent', name: 'code-reviewer', scope: 'user', description: 'Reviews code' },
      { kind: 'agent', name: 'helper', scope: 'project' },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/SECRET/);
  });

  it('skips anything malformed, unsafe or not typeable', async () => {
    const user = tmpDir();
    const cwd = tmpDir();
    skill(user, 'other-name', 'name: different\ndescription: name differs from the folder');
    skill(user, 'a b', 'description: bad folder name');
    skill(user, 'hidden', 'name: hidden\nuser-invocable: false');
    skill(user, 'clear', 'name: clear\ndescription: shadows a built-in command');
    write(path.join(user, 'skills', 'nofm', 'SKILL.md'), '# no frontmatter');
    fs.mkdirSync(path.join(user, 'skills', 'empty-dir'), { recursive: true });
    fs.mkdirSync(path.join(user, 'skills', 'synced', 'nested'), { recursive: true });
    skill(user, '.trash', 'name: .trash');
    agent(user, 'noname.md', 'description: no name');
    agent(user, 'bad.md', 'name: "a; rm -rf ~"');
    agent(user, 'notes.txt', 'name: notes');
    fs.mkdirSync(path.join(user, 'agents', 'dir.md'), { recursive: true });
    expect(await listTemplates({ userDir: user, cwd })).toEqual([]);
  });

  it('one per kind and name (the user level first), skills left out when they cannot be typed (Windows)', async () => {
    const user = tmpDir();
    const cwd = tmpDir();
    skill(user, 'coordinator', 'description: user');
    skill(path.join(cwd, '.claude'), 'coordinator', 'description: project');
    agent(user, 'a.md', 'name: coordinator\ndescription: an agent of the same name');
    const list = await listTemplates({ userDir: user, cwd });
    expect(list.map((t) => `${t.kind}:${t.name}:${t.description}`)).toEqual(['skill:coordinator:user', 'agent:coordinator:an agent of the same name']);
    expect((await listTemplates({ userDir: user, cwd, skills: false })).map((t) => t.kind)).toEqual(['agent']);
  });

  it('caps the description and the list; missing folders give an empty list', async () => {
    const user = tmpDir();
    skill(user, 'long', `description: ${'x'.repeat(500)}`);
    for (let i = 0; i < MAX_TEMPLATES + 5; i++) agent(user, `a${i}.md`, `name: agent-${String(i).padStart(3, '0')}`);
    const list = await listTemplates({ userDir: user, cwd: path.join(user, 'nope') });
    expect(list).toHaveLength(MAX_TEMPLATES);
    expect(list[0].description).toHaveLength(MAX_DESCRIPTION);
    expect(await listTemplates({ userDir: path.join(user, 'missing'), cwd: path.join(user, 'missing') })).toEqual([]);
  });
});

describe('typeWhenReady (a skill typed after /cc)', () => {
  const bg = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 9, cwd: '/p', kind: 'background', sessionId: 'abcd1234-0000-4000-8000-000000000000', bgId: 'abcd1234', name: 'n', status: 'idle', ...over });
  /** Deps whose clock moves by the pause on every sleep; `looks` gives what `claude agents` and the registry say per look. */
  function deps(looks: Array<{ live: LiveSession[] | null; connected: boolean; blocked?: string | null }>, over: Partial<TypeWhenReadyDeps> = {}) {
    let t = 0;
    let i = 0;
    const cur = () => looks[Math.min(i, looks.length - 1)];
    const type = vi.fn(async () => {});
    const d: TypeWhenReadyDeps = {
      listLive: async () => cur().live,
      isConnected: async () => cur().connected,
      blocked: async () => cur().blocked ?? null,
      type,
      typing: new Set(),
      sleep: async (ms) => {
        t += ms;
        i++;
      },
      now: () => t,
      log: () => {},
      intervalMs: 1000,
      timeoutMs: 10_000,
      ...over,
    };
    return { d, type };
  }

  it('waits for the registration and a free prompt on two looks in a row, then types once', async () => {
    const { d, type } = deps([
      { live: [], connected: false },
      { live: [bg({ status: 'busy' })], connected: false },
      { live: [bg({ status: 'busy' })], connected: true, blocked: 'busy' },
      { live: [bg()], connected: true },
      { live: [bg()], connected: true, blocked: 'busy' },
      { live: [bg()], connected: true },
      { live: [bg()], connected: true },
    ]);
    expect(await typeWhenReady('abcd1234', '/coordinator', d)).toBe('typed');
    expect(type).toHaveBeenCalledTimes(1);
    expect(type).toHaveBeenCalledWith('abcd1234', '/coordinator');
    expect(d.typing.size).toBe(0);
  });

  it('never types into another session, and gives up after the timeout', async () => {
    const log = vi.fn();
    const { d, type } = deps([{ live: [bg({ bgId: 'ffff0000' }), bg({ kind: 'interactive', bgId: undefined })], connected: true }], { log });
    expect(await typeWhenReady('abcd1234', '/coordinator', d)).toBe('timeout');
    expect(type).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('did not connect'));
  });

  it('a failed lookup or a failed type is logged, never thrown; an aborted watch types nothing', async () => {
    const { d } = deps([{ live: [bg()], connected: true }], { listLive: vi.fn().mockRejectedValueOnce(new Error('claude agents failed')).mockResolvedValue([bg()]) });
    d.type = vi.fn(async () => {
      throw new Error('the session prompt did not show');
    });
    expect(await typeWhenReady('abcd1234', '/coordinator', d)).toBe('failed');
    const ac = new AbortController();
    ac.abort();
    const a = deps([{ live: [bg()], connected: true }], { signal: ac.signal });
    expect(await typeWhenReady('abcd1234', '/coordinator', a.d)).toBe('aborted');
    expect(a.type).not.toHaveBeenCalled();
  });
});
