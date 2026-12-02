import { describe, it, expect } from 'vitest';
import { register, type ModEngine, type ModOn } from '../../src/mod/suggestion.js';
import { cleanSuggestion, parseSuggestionFile, SUGGESTION_MAX_LENGTH } from '../../src/shared/nextSuggestion.js';

const SID = '11111111-2222-3333-4444-555555555555';
const HOME = '/home/u/.acc';

/** An engine `$` over an in-memory file system. */
function engine(opts: { env?: Record<string, string>; transcriptPath?: string; files?: Record<string, string>; failWrite?: boolean } = {}) {
  const files = new Map(Object.entries(opts.files ?? { [`${HOME}/sessions/${SID}.json`]: '{}' }));
  const env = opts.env ?? { AI_CHAT_CENTER_HOME: HOME };
  const enoent = () => Object.assign(new Error('missing'), { code: 'ENOENT' });
  const $: ModEngine = {
    env: { get: async (n) => env[n] },
    fs: {
      write: async (p, d) => {
        if (opts.failWrite && !p.includes('/logs/')) throw Object.assign(new Error('denied'), { code: 'EACCES' });
        files.set(p, d);
      },
      rename: async (a, b) => {
        const d = files.get(a);
        if (d === undefined) throw enoent();
        files.delete(a);
        files.set(b, d);
      },
      remove: async (p) => {
        if (!files.delete(p)) throw enoent();
      },
      stat: async (p) => {
        if (!files.has(p)) throw enoent();
        return {};
      },
    },
    session: { info: async () => ({ transcriptPath: opts.transcriptPath ?? `/home/u/.claude/projects/p/${SID}.jsonl` }) },
  };
  return { $, files };
}

/** The hooks `register` adds, by event. */
function hooks() {
  const h: Record<string, ($: ModEngine, e: unknown, next: (e: unknown) => Promise<unknown>) => Promise<unknown>> = {};
  register(((event: string, hook: never) => {
    h[event] = hook;
  }) as ModOn);
  return h;
}

const next = async () => ({ isShown: true });
const fileOf = (files: Map<string, string>) => files.get(`${HOME}/suggestions/${SID}.json`);

describe('hooks module: prompt.suggest', () => {
  it('registers prompt.suggest, session.state and session.end', () => {
    expect(Object.keys(hooks()).sort()).toEqual(['prompt.suggest', 'session.end', 'session.state']);
  });

  it("writes Claude Code's suggestion for the session, passing the event on", async () => {
    const { $, files } = engine();
    const r = await hooks()['prompt.suggest']!($, { text: '  run the tests ', origin: { kind: 'suggestion' } }, next);
    expect(r).toEqual({ isShown: true });
    const d = JSON.parse(fileOf(files)!);
    expect(d).toMatchObject({ v: 1, sessionId: SID, text: 'run the tests' });
    expect(parseSuggestionFile(d, SID)).toEqual({ text: 'run the tests', at: Date.parse(d.at) });
    expect([...files.keys()].some((k) => k.endsWith('.tmp'))).toBe(false); // written by rename
  });

  it('ignores a plugin proposal, a blank text and an unconnected session', async () => {
    const h = hooks()['prompt.suggest']!;
    const a = engine();
    await h(a.$, { text: 'x', origin: { kind: 'plugin', name: 'other' } }, next);
    await h(a.$, { text: '   ', origin: { kind: 'suggestion' } }, next);
    expect(fileOf(a.files)).toBeUndefined();
    const b = engine({ files: {} });
    await h(b.$, { text: 'x', origin: { kind: 'suggestion' } }, next);
    expect(b.files.size).toBe(0); // no folder, no log
  });

  it('uses ~/.ai-chat-center without AI_CHAT_CENTER_HOME, and nothing for a relative one or a bad transcript name', async () => {
    const h = hooks()['prompt.suggest']!;
    const a = engine({ env: { HOME: '/home/u' }, files: { [`/home/u/.ai-chat-center/sessions/${SID}.json`]: '{}' } });
    await h(a.$, { text: 'ok', origin: { kind: 'suggestion' } }, next);
    expect(a.files.has(`/home/u/.ai-chat-center/suggestions/${SID}.json`)).toBe(true);
    const b = engine({ env: { AI_CHAT_CENTER_HOME: 'rel/dir' } });
    await h(b.$, { text: 'ok', origin: { kind: 'suggestion' } }, next);
    expect(fileOf(b.files)).toBeUndefined();
    const c = engine({ transcriptPath: '/x/../evil name.jsonl' });
    await h(c.$, { text: 'ok', origin: { kind: 'suggestion' } }, next);
    expect([...c.files.keys()].filter((k) => k.includes('/suggestions/'))).toEqual([]);
  });

  it('a failed write is noted in the logs folder without the text, and never thrown', async () => {
    const { $, files } = engine({ failWrite: true });
    await expect(hooks()['prompt.suggest']!($, { text: 'secret-ish text', origin: { kind: 'suggestion' } }, next)).resolves.toEqual({ isShown: true });
    const log = files.get(`${HOME}/logs/suggestion-module.log`)!;
    expect(log).toContain('EACCES');
    expect(log).not.toContain('secret-ish');
  });
});

describe('hooks module: clearing', () => {
  it('a turn starting (busy) removes the suggestion; idle and waiting keep it', async () => {
    const h = hooks();
    const { $, files } = engine();
    await h['prompt.suggest']!($, { text: 'go on', origin: { kind: 'suggestion' } }, next);
    await h['session.state']!($, { status: 'idle' }, async (e) => e);
    await h['session.state']!($, { status: 'waiting' }, async (e) => e);
    expect(fileOf(files)).toBeDefined();
    await expect(h['session.state']!($, { status: 'busy' }, async (e) => e)).resolves.toEqual({ status: 'busy' });
    expect(fileOf(files)).toBeUndefined();
    await h['session.state']!($, { status: 'busy' }, async (e) => e); // none left: no error
  });

  it('the session ending removes it', async () => {
    const h = hooks();
    const { $, files } = engine();
    await h['prompt.suggest']!($, { text: 'go on', origin: { kind: 'suggestion' } }, next);
    await h['session.end']!($, { reason: 'exit' }, async () => ({ sessionId: SID }));
    expect(fileOf(files)).toBeUndefined();
  });
});

describe('cleanSuggestion / parseSuggestionFile', () => {
  it('turns control characters and line separators into spaces, keeps newlines, drops empty or too long', () => {
    expect(cleanSuggestion('a\u0007b c\r\nd\te')).toBe('a b c\nd\te');
    expect(cleanSuggestion(' \n ')).toBeNull();
    expect(cleanSuggestion(42)).toBeNull();
    expect(cleanSuggestion('x'.repeat(SUGGESTION_MAX_LENGTH))).toHaveLength(SUGGESTION_MAX_LENGTH);
    expect(cleanSuggestion('x'.repeat(SUGGESTION_MAX_LENGTH + 1))).toBeNull();
  });
  it('accepts only this session, version 1 and a valid time', () => {
    const ok = { v: 1, sessionId: SID, text: 'hi', at: '2026-12-02T10:00:00.000Z' };
    expect(parseSuggestionFile(ok, SID)).toEqual({ text: 'hi', at: Date.parse(ok.at) });
    expect(parseSuggestionFile({ ...ok, sessionId: 'other' }, SID)).toBeNull();
    expect(parseSuggestionFile({ ...ok, v: 2 }, SID)).toBeNull();
    expect(parseSuggestionFile({ ...ok, at: 'nope' }, SID)).toBeNull();
    expect(parseSuggestionFile([ok], SID)).toBeNull();
    expect(parseSuggestionFile(null, SID)).toBeNull();
  });
});
