// Real, anonymized samples of what Claude Code writes, one folder per Claude Code version that produced them
// (test/fixtures/claude-code/<version>/), parsed with the real parsers. A failure here after a Claude Code update
// means a format the app depends on changed: see docs/testing/claude-code-update.md.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TranscriptReader } from '../../src/hub/transcript/reader.js';
import { readTranscriptTail } from '../../src/hub/transcript/tail.js';
import { userTexts } from '../../src/hub/suggestions.js';
import { knownItem, queryLiveSessions, queryStoppedBackground } from '../../src/hub/status.js';
import { jobSuggestion } from '../../src/hub/nextSuggestion.js';
import { plainReader } from '../../src/core/fsAtomic.js';
import type { ChatEvent, RejectedCommand } from '../../src/shared/types.js';
import { tmpDir } from '../helpers/tmp.js';

// fileURLToPath, not URL.pathname: on Windows the pathname is /D:/… and path.join turns it into D:\D:\….
const ROOT = fileURLToPath(new URL('../fixtures/claude-code/', import.meta.url));
const KEYS = ['fixture-key-0001'];
const ts = (h: number, m: number) => new Date(Date.UTC(2026, 0, 15, h, m)).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const file = (version: string, name: string) => path.join(ROOT, version, name);
const lines = (p: string) => fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);

type TranscriptExpect = {
  events: ChatEvent[];
  model?: string;
  effortCommand?: string;
  rejectedCommand?: RejectedCommand;
  /** The level of the latest reply that counts for the session (not an `ultrathink` one). */
  effort?: string;
  turnEndedAt?: string;
  context: { tokens?: number; lastCompactAt?: string };
  /** What the reply suggestions take from the same lines (src/hub/suggestions.ts). */
  userTexts: { text: string; ts: number; queued?: true }[];
};

const question = { question: 'Which test runner should I use?', header: 'Runner', multiSelect: false, options: [{ label: 'Vitest', description: 'The one the project uses' }, { label: 'Jest', description: 'The older one' }] };

/** Every transcript sample and what the app makes of it. A sample without an entry here fails the last test. */
const TRANSCRIPTS: Record<string, TranscriptExpect> = {
  '2.1.336/transcript.jsonl': {
    events: [
      { kind: 'notice', id: id(6), ts: ts(10, 4), code: 'connected' },
      { kind: 'assistant', id: id(11), ts: ts(10, 5), text: 'Connected. What should I do next?' },
      { kind: 'user', id: id(16), ts: ts(10, 8), text: 'list the files', origin: 'terminal' },
      { kind: 'actions', id: id(20), ts: ts(10, 9), items: [{ toolUseId: 'toolu_fixture0001', name: 'Bash', summary: 'ls', result: 'README.md\nsrc' }] },
      { kind: 'user', id: id(29), ts: ts(10, 13), text: 'please run the tests', origin: 'app', appMessageId: 'app-0001' },
      { kind: 'user', id: id(36), ts: ts(10, 15), text: 'yes, go ahead', origin: 'terminal', fromSuggestion: true },
      { kind: 'question', id: id(40), ts: ts(10, 16), toolUseId: 'toolu_fixture0003', questions: [question], answers: { 'Which test runner should I use?': 'Vitest' } },
      { kind: 'recap', id: id(44), ts: ts(10, 18), text: 'Ran the tests after your answer; all pass.' },
      { kind: 'notice', id: id(56), ts: ts(10, 20), code: 'compacted' },
    ],
    model: 'claude-opus-5-5',
    effort: 'medium',
    turnEndedAt: ts(10, 21), // "[Request interrupted by user for tool use]"
    context: { tokens: 36671, lastCompactAt: ts(10, 19) },
    userTexts: [
      { text: 'list the files', ts: Date.parse(ts(10, 8)), queued: true },
      { text: 'please run the tests', ts: Date.parse(ts(10, 13)) },
      { text: 'yes, go ahead', ts: Date.parse(ts(10, 15)) },
    ],
  },
  '2.1.332/transcript-model-effort.jsonl': {
    events: [{ kind: 'assistant', id: id(11), ts: ts(11, 4), text: "You've hit your 5-hour limit · resets 10pm (UTC)" }],
    model: 'Fable 5.2', // from "Set model to `Fable 5.2` …" (the API error reply's `<synthetic>` model is ignored)
    effortCommand: 'high',
    turnEndedAt: ts(11, 4), // isApiErrorMessage
    context: {},
    userTexts: [],
  },
  // On Opus 5.6: a prompt after Shift+↑ (which wrote no line of its own), one with `ultrathink`, then `/effort max`.
  '2.1.355/transcript-effort.jsonl': {
    events: [
      { kind: 'user', id: id(3), ts: ts(12, 0), text: 'Reply with only: ok', origin: 'terminal' },
      { kind: 'assistant', id: id(8), ts: ts(12, 1), text: 'ok' },
      { kind: 'user', id: id(11), ts: ts(12, 2), text: 'ultrathink. Reply with only: ok', origin: 'terminal' },
      { kind: 'assistant', id: id(15), ts: ts(12, 4), text: 'ok' },
    ],
    model: 'claude-opus-5-6',
    effortCommand: 'max',
    effort: 'high', // the `ultrathink` reply says xhigh, for its turn only
    context: { tokens: 59_992 },
    userTexts: [
      { text: 'Reply with only: ok', ts: Date.parse(ts(12, 0)) },
      { text: 'ultrathink. Reply with only: ok', ts: Date.parse(ts(12, 2)) },
    ],
  },
  // `/effor low` typed from the app: rejected, with nothing in the conversation.
  '2.1.355/transcript-unknown-command.jsonl': {
    events: [],
    rejectedCommand: { cmd: '/effor', suggestion: '/effort', at: ts(12, 0) },
    context: {},
    userTexts: [],
  },
};

const versions = fs.readdirSync(ROOT).filter((d) => /^\d+\.\d+\.\d+$/.test(d)).sort();

describe('Claude Code fixtures', () => {
  it('has a folder per Claude Code version', () => {
    expect(versions.length).toBeGreaterThan(0);
  });

  for (const [name, want] of Object.entries(TRANSCRIPTS)) {
    const [version] = name.split('/');
    describe(name, () => {
      it('every line was written by this Claude Code version or carries no version', () => {
        for (const l of lines(file(version, name.split('/')[1]))) {
          const v = (JSON.parse(l) as { version?: string }).version;
          if (v !== undefined) expect(v).toBe(version);
        }
      });

      it('reads into the expected events and session details', async () => {
        const r = new TranscriptReader(path.join(ROOT, name), KEYS);
        await r.readNew();
        expect(r.all()).toEqual(want.events);
        expect(r.model()).toBe(want.model);
        expect(r.effortCommand()).toBe(want.effortCommand);
        expect(r.rejectedCommand()).toEqual(want.rejectedCommand);
        expect(r.effort()).toBe(want.effort);
        expect(r.turnEndedAt()).toBe(want.turnEndedAt);
        expect(r.claudeVersion()).toBe(version);
        expect(r.context()).toEqual(want.context);
        expect(r.skipped).toBe(0);
      });

      it('the end of the file gives the same last event and model (ended conversations)', async () => {
        const t = await readTranscriptTail(path.join(ROOT, name), KEYS);
        expect(t.last).toEqual(want.events.at(-1));
        expect(t.model).toBe(want.model);
      });

      it('gives the reply suggestions what the user sent', () => {
        expect(lines(path.join(ROOT, name)).flatMap((l) => userTexts(l, KEYS))).toEqual(want.userTexts);
      });
    });
  }

  describe('claude agents --json (2.1.337)', () => {
    const run = (name: string) => () => Promise.resolve(fs.readFileSync(file('2.1.337', name), 'utf8'));

    it('every item has the known shape', () => {
      for (const name of ['agents.json', 'agents-all.json']) {
        const items = JSON.parse(fs.readFileSync(file('2.1.337', name), 'utf8')) as unknown[];
        expect(items.length).toBeGreaterThan(0);
        expect(items.every(knownItem)).toBe(true);
      }
    });

    it('running sessions, and the background one stopped at "Needs input" apart', async () => {
      const live = await queryLiveSessions(run('agents.json'));
      expect(live).not.toBeNull();
      expect([...live!]).toEqual([
        { pid: 40002, cwd: '/home/user/project-2', kind: 'background', sessionId: id(2), name: 'session-2', status: 'busy', bgId: 'a0000002', state: 'working' },
      ]);
      expect(live!.parked).toEqual([
        { cwd: '/home/user/project-1', kind: 'background', sessionId: id(1), name: 'session-1', status: 'idle', state: 'blocked', stopped: true, bgId: 'a0000001' },
      ]);
    });

    it('--all: the background sessions that no longer run', async () => {
      expect(await queryStoppedBackground(run('agents-all.json'))).toEqual([
        { bgId: 'a0000001', sessionId: id(1), cwd: '/home/user/project-1', name: 'session-1', state: 'done', startedAt: 1768471260000 },
        { bgId: 'a0000002', sessionId: id(2), cwd: '/home/user/project-2', name: '', state: 'done', startedAt: 1768471320000 },
        { bgId: 'a0000003', sessionId: id(3), cwd: '/home/user/project-3', name: 'session-3', state: 'blocked', startedAt: 1768471380000 },
        { bgId: 'a0000004', sessionId: id(4), cwd: '/home/user/project-4', name: '', state: 'failed', startedAt: 1768471440000 },
      ]);
    });
  });

  describe('jobs/<id>/state.json (2.1.336)', () => {
    let configDir: string;
    beforeEach(() => {
      configDir = tmpDir();
    });
    const place = (name: string) => {
      const state = JSON.parse(fs.readFileSync(file('2.1.336', name), 'utf8')) as { sessionId: string; updatedAt: string };
      fs.mkdirSync(path.join(configDir, 'jobs', 'a1b2c3d4'), { recursive: true });
      fs.writeFileSync(path.join(configDir, 'jobs', 'a1b2c3d4', 'state.json'), JSON.stringify(state));
      return state;
    };

    it('a session waiting for an answer: its suggested reply, with the record time', async () => {
      const state = place('job-state-blocked.json');
      expect(await jobSuggestion({ sessionId: state.sessionId, bgId: 'a1b2c3d4', configDir }, plainReader)).toEqual({ text: 'Use Vitest', at: Date.parse(state.updatedAt) });
    });

    it('a working session: no suggestion', async () => {
      const state = place('job-state-active.json');
      expect(await jobSuggestion({ sessionId: state.sessionId, bgId: 'a1b2c3d4', configDir }, plainReader)).toBeNull();
    });
  });

  it('every sample file has its test', () => {
    // The rendered screens of the permission mode switch are read in test/hub/permissionMode.test.ts, and the samples of
    // a side question in test/hub/sideScreen.test.ts and sideQuestions.test.ts, and those of skills in test/hub/skills.test.ts.
    const tested = new Set([...Object.keys(TRANSCRIPTS), '2.1.341/transcript-skills.jsonl', '2.1.358/transcript-skills.jsonl', '2.1.358/transcript-skills-copy.jsonl', '2.1.358/transcript-skills-clear.jsonl', '2.1.337/agents.json', '2.1.337/agents-all.json', '2.1.336/job-state-blocked.json', '2.1.336/job-state-active.json', '2.1.347/mode-screens', '2.1.355/side-question']);
    const all = versions.flatMap((v) => fs.readdirSync(path.join(ROOT, v)).filter((f) => f !== 'README.md').map((f) => `${v}/${f}`));
    expect(all.filter((f) => !tested.has(f))).toEqual([]);
  });
});
