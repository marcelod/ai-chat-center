// The skills and the agent read from transcripts (spec 2026-12-29-session-skill-tag). The samples are real,
// anonymized rows of Claude Code 2.1.341 and 2.1.358.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TranscriptReader } from '../../src/hub/transcript/reader.js';
import { readTranscriptTail } from '../../src/hub/transcript/tail.js';
import { MAX_LOADS, readSkills, type SkillState } from '../../src/hub/transcript/skills.js';
import { currentSkills, roleOf, storedSkills, summarize } from '../../src/core/sessionSkills.js';
import { MAX_SKILLS, shortSkillName } from '../../src/shared/skills.js';
import { ClaudeCodeProvider } from '../../src/hub/provider.js';
import { TranscriptState } from '../../src/hub/transcriptState.js';
import { linkContinuations } from '../../src/hub/continuations.js';
import { sessionsSignature } from '../../src/hub/sessionStatus.js';
import { listRegistrations, markDisconnected, pruneRegistrations, register, updateRegistration } from '../../src/core/registry.js';
import { paths } from '../../src/core/paths.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import type { LiveSession } from '../../src/shared/types.js';
import { tmpDir } from '../helpers/tmp.js';

const FIXTURES = fileURLToPath(new URL('../fixtures/claude-code/', import.meta.url));
const T0 = Date.parse('2026-01-01T00:00:00Z');
const ts = (min: number) => new Date(T0 + min * 60_000).toISOString();

let n = 0;
type Row = Record<string, unknown>;
const user = (min: number, content: unknown, o: Row = {}): Row => ({ type: 'user', uuid: `u${++n}`, timestamp: ts(min), origin: { kind: 'human' }, message: { role: 'user', content }, ...o });
const command = (min: number, name: string, o: Row = {}) => user(min, `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>`, o);
const reply = (min: number, o: Row = {}, content: unknown[] = [{ type: 'text', text: 'ok' }]): Row => ({ type: 'assistant', uuid: `a${++n}`, timestamp: ts(min), message: { role: 'assistant', model: 'claude-opus-5-5', content }, ...o });
const loaded = (min: number, name: string, p: string, o: Row): Row => user(min, [{ type: 'text', text: 'SECRET SKILL TEXT' }], { origin: undefined, isMeta: true, invokedSkill: { name, path: p }, ...o });
/** A skill the person typed: the command and what it loaded. */
const typed = (min: number, name: string, p = `userSettings:${name}`): Row[] => {
  const c = command(min, name);
  return [c, loaded(min, name, p, { parentUuid: c.uuid }), reply(min, { attributionSkill: name })];
};
/** A skill Claude loaded with the Skill tool. */
const byClaude = (min: number, name: string, p = `plugin:${name}`): Row[] => [
  reply(min, {}, [{ type: 'tool_use', id: `t${n}`, name: 'Skill', input: { skill: name } }]),
  loaded(min, name, p, { parentUuid: 'x', sourceToolUseID: `t${n}` }),
  reply(min, { attributionSkill: name }),
];
const compact = (min: number, ...names: string[]): Row[] => [
  { type: 'system', subtype: 'compact_boundary', uuid: `c${++n}`, timestamp: ts(min) },
  user(min, 'the summary', { origin: undefined, isCompactSummary: true }),
  user(min, '<command-name>/compact</command-name>\n<command-message>compact</command-message>', { origin: undefined }),
  { type: 'attachment', uuid: `c${++n}`, timestamp: ts(min), attachment: { type: 'invoked_skills', skills: names.map((x) => ({ name: x, path: `userSettings:${x}`, content: 'SECRET SKILL TEXT' })) } },
];

let dir: string;
beforeEach(() => {
  dir = tmpDir('acc-skills-');
  process.env.AI_CHAT_CENTER_HOME = path.join(dir, 'home');
});
const write = (rows: Row[], name = 't.jsonl') => {
  const f = path.join(dir, name);
  fs.writeFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return f;
};
/** The state of a file read whole by the parser; the light pass must say the same. */
async function stateOf(file: string): Promise<SkillState> {
  const r = new TranscriptReader(file);
  await r.readNew();
  const s = r.skills()!;
  expect((await readSkills(file)).state()).toEqual(s);
  return s;
}
const of = async (rows: Row[]) => summarize(await stateOf(write(rows)));
const names = (s: { uses: { name: string }[] }) => s.uses.map((u) => u.name);

describe('real samples', () => {
  const sample = (f: string) => stateOf(path.join(FIXTURES, f)).then(summarize);

  it('2.1.358: the agent, a typed skill (three times, once after a compaction), one by Claude, /cc left out', async () => {
    const s = await sample('2.1.358/transcript-skills.jsonl');
    expect(s).toMatchObject({
      agent: 'tester',
      main: 'alpha',
      uses: [{ name: 'alpha', origin: 'project', you: 3, claude: 0 }, { name: 'beta', origin: 'project', you: 0, claude: 1 }],
    });
    expect(s.incomplete).toBeUndefined();
  });
  it('2.1.358: a copy of it starts at the compaction: what came first is not known', async () => {
    const s = await sample('2.1.358/transcript-skills-copy.jsonl');
    expect(s).toMatchObject({ agent: 'tester', main: 'alpha', incomplete: true, uses: [{ name: 'alpha', you: 2 }] });
    expect(roleOf({ ...s, agent: undefined })).toBeUndefined();
  });
  it('2.1.358: after /clear, a new transcript with the same agent and no skill', async () => {
    expect(await sample('2.1.358/transcript-skills-clear.jsonl')).toEqual({ agent: 'tester', uses: [] });
  });
  it('2.1.341, no invokedSkill: the typed command and the attribution of the reply', async () => {
    expect(await sample('2.1.341/transcript-skills.jsonl')).toMatchObject({ main: 'coordinator', uses: [{ name: 'coordinator', you: 1, claude: 0 }] });
  });
});

describe('who called a skill', () => {
  it('the first one the person called is the main one, and stays', async () => {
    const s = await of([...byClaude(1, 'superpowers:brainstorming', 'plugin:superpowers:brainstorming'), ...typed(2, 'coordinator'), ...typed(3, 'other'), ...typed(4, 'other'), ...byClaude(5, 'coordinator')]);
    expect(roleOf(s)).toEqual({ kind: 'skill', name: 'coordinator', origin: 'user' });
    expect(s.uses).toEqual([
      { name: 'superpowers:brainstorming', origin: 'plugin', firstAt: ts(1), you: 0, claude: 1 },
      { name: 'coordinator', origin: 'user', firstAt: ts(2), you: 1, claude: 1 },
      { name: 'other', origin: 'user', firstAt: ts(3), you: 2, claude: 0 },
    ]);
  });
  it('only Claude: a list, no main one', async () => {
    const s = await of(byClaude(1, 'a:b'));
    expect(roleOf(s)).toBeUndefined();
    expect(names(s)).toEqual(['a:b']);
  });
  it('/cc never counts; /model and /compact are not skills', async () => {
    const model = [command(2, 'model'), user(2, '<local-command-stdout>Set model to `Opus`</local-command-stdout>', { origin: undefined }), reply(3)];
    expect(await of([...typed(1, 'ai-chat-center:cc', 'plugin:ai-chat-center:cc'), ...model, command(4, 'compact'), reply(5)])).toEqual({ uses: [] });
  });
  it('a subagent does not count, whatever its rows say', async () => {
    expect(await of([reply(0), ...[...typed(1, 'x'), ...byClaude(2, 'y')].map((r) => ({ ...r, isSidechain: true }))])).toEqual({ uses: [] });
  });
  it('a row neither typed nor by the Skill tool is left out, and so is a command Claude scheduled', async () => {
    const wake = command(2, 'loop', { origin: undefined, queuePriority: 'later' });
    expect(await of([reply(0), loaded(1, 'x', 'userSettings:x', { parentUuid: 'elsewhere' }), wake, loaded(2, 'loop', 'bundled:loop', { parentUuid: wake.uuid }), reply(2, { attributionSkill: 'loop' })])).toEqual({ uses: [] });
  });
  it('a repeated row counts once', async () => {
    const rows = typed(1, 'x');
    expect((await of([...rows, ...rows])).uses).toMatchObject([{ name: 'x', you: 1 }]);
  });
});

describe('without invokedSkill (before 2.1.346)', () => {
  const old = (name: string, attribution: string, o: Row = {}) => [command(1, name), user(1, [{ type: 'text', text: 'x' }], { origin: undefined, isMeta: true }), reply(1, { attributionSkill: attribution, ...o })];
  it('a typed command the reply is attributed to, by its short or full name', async () => {
    expect(await of(old('coordinator', 'coordinator:coordinator', { attributionPlugin: 'coordinator' }))).toMatchObject({ main: 'coordinator:coordinator', uses: [{ origin: 'plugin', you: 1 }] });
    expect(await of(old('anthropic-skills:learn', 'learn'))).toMatchObject({ main: 'anthropic-skills:learn' });
  });
  it('an attribution alone, another skill, another plugin, or one seen only after another prompt: nothing', async () => {
    expect(await of([user(1, 'hi'), reply(1, { attributionSkill: 'x' })])).toEqual({ uses: [] });
    expect(await of(old('mcp', 'claude-in-chrome'))).toEqual({ uses: [] });
    expect(await of(old('a:learn', 'b:learn'))).toEqual({ uses: [] });
    expect(await of([command(1, 'x'), user(2, 'hi'), reply(2, { attributionSkill: 'x' })])).toEqual({ uses: [] });
    expect(await of([command(1, 'x'), ...byClaude(1, 'x').filter((r) => !r.invokedSkill)])).toEqual({ uses: [] });
  });
  it('a prompt that only quotes a command is not one', async () => {
    expect(await of([user(1, 'see <command-name>/x</command-name>'), reply(1, { attributionSkill: 'x' })])).toEqual({ uses: [] });
  });
});

describe('/clear, compaction and names', () => {
  it('/clear starts over, the agent stays', async () => {
    const clear = user(3, '<command-name>/clear</command-name>\n<command-message>clear</command-message>', { origin: undefined });
    expect(await of([{ type: 'agent-setting', agentSetting: 'reviewer' }, ...typed(1, 'x'), clear, reply(4)])).toEqual({ agent: 'reviewer', uses: [] });
  });
  it('a compaction keeps the main one and counts nothing again, however many there are', async () => {
    const s = await of([...typed(1, 'x'), ...compact(2, 'x'), ...typed(3, 'y'), ...compact(4, 'y', 'x')]);
    expect(roleOf(s)?.name).toBe('x');
    expect(s.uses).toMatchObject([{ name: 'x', you: 1 }, { name: 'y', you: 1 }]);
  });
  it('a copy that starts at a compaction with no skill but /cc is complete, also after its next compaction', async () => {
    const s = await of([...compact(1, 'ai-chat-center:cc'), ...typed(2, 'x'), ...compact(3, 'x')]);
    expect(roleOf(s)?.name).toBe('x');
  });
  it('invalid names are left out', async () => {
    const bad = ['', '../../etc', '/home/me/x', 'a b', '<b>', 'x'.repeat(101), 'a\nb'];
    expect(await of([reply(0), ...bad.flatMap((b) => byClaude(1, b))])).toEqual({ uses: [] });
    expect(await of([{ type: 'agent-setting', agentSetting: '../x y' }, { type: 'agent-setting', agentSetting: 3 }, { type: 'agent-setting', agentSetting: 'claude' }])).toEqual({ uses: [] });
  });
  it('the number kept is limited, and the main one is always there', async () => {
    const many = Array.from({ length: MAX_SKILLS + 20 }, (_, i) => byClaude(i, `s${i}`)).flat();
    const s = await of([...many, ...typed(100, 'mine'), ...Array.from({ length: MAX_LOADS }, () => byClaude(200, 's0')).flat()]);
    expect(s.uses).toHaveLength(MAX_SKILLS);
    expect(roleOf(s)?.name).toBe('mine');
    expect(s.uses.at(-1)?.name).toBe('mine');
  });
  it('short names', () => {
    expect(['coordinator:coordinator', 'superpowers:brainstorming', 'backlog'].map(shortSkillName)).toEqual(['coordinator', 'brainstorming', 'backlog']);
  });
});

/** Typed at the start, then more than the tail a hub start reads. */
const longChat = () => {
  const talk = Array.from({ length: 400 }, (_, i) => [user(10 + i * 40, `q${i} ${'x'.repeat(300)}`), reply(11 + i * 40, {}, [{ type: 'text', text: `a${i} ${'y'.repeat(300)}` }])]).flat();
  return [...typed(1, 'coordinator'), ...talk, ...typed(20_000, 'later'), reply(20_001)];
};

describe('a long conversation, read from its end', () => {
  it('gives nothing until its beginning is read, then the same as a full read', async () => {
    const f = write(longChat());
    const r = new TranscriptReader(f, undefined, { tail: 64 * 1024 });
    await r.readNew();
    expect(r.headUnread()).toBe(true);
    expect(r.skills()).toBeUndefined();
    await r.readHeadSkills();
    expect(r.headUnread()).toBe(true); // only the skills were read
    expect(r.skills()).toEqual(await stateOf(f));
    fs.appendFileSync(f, byClaude(30_000, 'more').map((x) => JSON.stringify(x)).join('\n') + '\n');
    await r.readNew();
    expect(r.skills()).toEqual(await stateOf(f));
    await r.readAll();
    expect(r.skills()).toEqual(await stateOf(f));
  });
  it('a command just before the point where the tail starts, and what it loaded just after', async () => {
    for (let cut = 0; cut < 4; cut++) {
      const rows = [reply(0), ...typed(1, 'x'), user(2, 'q'), reply(3)];
      const f = write(rows);
      const bytes = rows.slice(0, cut + 1).reduce((a, r) => a + Buffer.byteLength(JSON.stringify(r)) + 1, 0);
      const { SkillLog } = await import('../../src/hub/transcript/skills.js');
      const log = new SkillLog();
      log.hold();
      for (const r of rows.slice(cut + 1)) log.push(r);
      expect(log.state()).toBeUndefined();
      log.join(await readSkills(f, bytes));
      expect(log.state()).toEqual(await stateOf(f));
    }
  });
  it('an ended one: known only when the end read is the whole file', async () => {
    expect((await readTranscriptTail(write(longChat()))).skills).toBeUndefined();
    expect((await readTranscriptTail(write([...typed(1, 'x'), reply(2)]))).skills?.loads).toHaveLength(1);
  });
});

describe('the session list', () => {
  const SID = '11111111-0000-4000-8000-000000000001';
  const COPY = '22222222-0000-4000-8000-000000000002';
  const live = (sid: string): LiveSession => ({ pid: 1, cwd: '/p', kind: 'background', sessionId: sid, name: 'nm', status: 'idle' });
  const reg = (sid: string, transcriptPath: string) => register({ sessionId: sid, transcriptPath, cwd: '/p', pid: 1, version: VERSION, protocol: PROTOCOL });
  const provider = (...sids: string[]) => new ClaudeCodeProvider(async () => sids.map(live), { isAlive: () => true });
  const until = async (p: ClaudeCodeProvider, ok: (s: Awaited<ReturnType<ClaudeCodeProvider['listSessions']>>) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const l = await p.listSessions();
      if (ok(l)) return l;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('never');
  };

  it('a long conversation gets its tag on a later list, and the app is told; ended and after a hub restart, it stays', async () => {
    await reg(SID, write(longChat()));
    const p = provider(SID);
    const first = await p.listSessions();
    expect(first.connected[0].role).toBeUndefined();
    const l = await until(p, (x) => !!x.connected[0].role);
    expect(l.connected[0].role).toEqual({ kind: 'skill', name: 'coordinator', origin: 'user' });
    expect(l.connected[0].skills?.map((s) => s.name)).toEqual(['coordinator', 'later']);
    expect(sessionsSignature(l)).not.toBe(sessionsSignature(first));
    // Nothing of the skill's text or of a path is kept or sent.
    expect(fs.readFileSync(paths().skillsFile(SID), 'utf8') + JSON.stringify(l)).not.toMatch(/SECRET|userSettings/);
    // A new hub shows it at once, from what is kept.
    expect((await provider(SID).listSessions()).connected[0].role?.name).toBe('coordinator');
    await markDisconnected(SID, 'exited');
    expect((await provider().listSessions()).connected[0].role?.name).toBe('coordinator');
  });

  it('the beginning of a long conversation is read once, and only after the list is built', async () => {
    await reg(SID, write(longChat()));
    const [r] = await listRegistrations();
    const scan = vi.spyOn(TranscriptReader.prototype, 'readHeadSkills');
    try {
      const state = new TranscriptState();
      await state.refresh(SID, state.entry(r));
      expect(state.skills(SID, false)).toBeUndefined();
      await new Promise((ok) => setTimeout(ok, 20));
      expect(scan).not.toHaveBeenCalled();
      state.scanSkills();
      await vi.waitFor(() => expect(state.skills(SID, false)?.loads.length).toBe(2));
      state.scanSkills();
      await new Promise((ok) => setTimeout(ok, 20));
      expect(scan).toHaveBeenCalledTimes(1);
    } finally {
      scan.mockRestore();
    }
  });

  it('a damaged file gives only what is valid in it, and never breaks the list', async () => {
    await reg(SID, write(longChat()));
    await markDisconnected(SID, 'exited');
    const good = { name: 'ok', origin: 'user', firstAt: ts(1), you: 1, claude: 0 };
    const kept = async (v: unknown) => {
      fs.mkdirSync(path.dirname(paths().skillsFile(SID)), { recursive: true });
      fs.writeFileSync(paths().skillsFile(SID), JSON.stringify(v));
      return (await provider().listSessions()).connected[0];
    };
    for (const v of [null, 5, [], {}, { summary: [] }, { summary: { uses: 'x' } }, { summary: { uses: [null, 3, {}] } }]) {
      const s = await kept(v);
      expect([s.role, s.skills]).toEqual([undefined, undefined]);
    }
    const uses = [null, { ...good, name: '<b>' }, { ...good, name: 'x'.repeat(101) }, { ...good, name: 'n', you: 'many' }, { ...good, name: 't', firstAt: 'x' }, { ...good, name: 'o', origin: 'evil', text: 'SECRET' }, good];
    const s = await kept({ summary: { agent: '../x', main: 'ok', uses, until: 7 } });
    expect(s.role).toEqual({ kind: 'skill', name: 'ok', origin: 'user' });
    expect(s.skills).toEqual([{ name: 'o', firstAt: ts(1), you: 1, claude: 0 }, good]);
    expect((await kept({ summary: { uses: Array.from({ length: 99 }, (_, i) => ({ ...good, name: `s${i}` })) } })).skills).toHaveLength(MAX_SKILLS);
  });

  it('the agent wins over the skill', async () => {
    await reg(SID, write([{ type: 'agent-setting', agentSetting: 'reviewer' }, ...typed(1, 'coordinator')]));
    const s = (await provider(SID).listSessions()).connected[0];
    expect(s.role).toEqual({ kind: 'agent', name: 'reviewer' });
    expect(s.skills).toHaveLength(1);
  });

  it('no skill, no agent: nothing shown and nothing kept', async () => {
    await reg(SID, write([user(1, 'hi'), reply(2)]));
    const s = (await provider(SID).listSessions()).connected[0];
    expect('role' in s || 'skills' in s).toBe(false);
    expect(fs.existsSync(paths().skillsFile(SID))).toBe(false);
  });

  it('a Resume that became a copy takes them along; the rows it repeats do not count twice', async () => {
    const before = [...typed(1, 'coordinator'), ...compact(2, 'coordinator')];
    const after = typed(3, 'other');
    await reg(SID, write([{ type: 'agent-setting', agentSetting: 'reviewer' }, ...before, ...after], 'old.jsonl'));
    await markDisconnected(SID, 'exited');
    await updateRegistration(SID, { continuedAs: COPY.slice(0, 8) });
    await reg(COPY, write([...before.slice(3), ...after, ...typed(10, 'other'), ...typed(11, 'coordinator')], 'copy.jsonl'));
    await linkContinuations(await listRegistrations());
    const s = (await provider(COPY).listSessions()).connected.find((x) => x.sessionId === COPY)!;
    expect(s.role).toEqual({ kind: 'agent', name: 'reviewer' });
    expect(s.skills?.map((u) => [u.name, u.you])).toEqual([['coordinator', 2], ['other', 2]]);
    expect((await storedSkills(COPY))?.main).toBe('coordinator');
    // The transcript says it again on every list: still the same.
    await currentSkills(COPY, { loads: [], incomplete: true });
    expect((await storedSkills(COPY))?.main).toBe('coordinator');
  });

  it('is deleted with the data of the session', async () => {
    await reg(SID, write(typed(1, 'x')));
    await provider(SID).listSessions();
    expect(fs.existsSync(paths().skillsFile(SID))).toBe(true);
    await markDisconnected(SID, 'exited');
    await pruneRegistrations(-1);
    expect(fs.existsSync(paths().skillsFile(SID))).toBe(false);
  });
});
