import { describe, expect, it } from 'vitest';
import type { SessionView, Usage } from '@shared/types';
import { defaultSceneSettings, defaultTuning, type SceneTuning } from './sceneSettings';
import { buildSceneView, freshCompaction, LONG_TURN_MS, modelFamily } from './sceneView';
import { stageOf } from './scene';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'proj',
  cwd: '/p',
  state: 'idle',
  pendingAppMessageIds: [],
  context: { used: 70_000, size: 100_000 },
  ...over,
});
const usage = (pct: number): Usage => ({ fiveHour: { usedPercentage: pct, resetsAt: new Date(NOW + 3600_000).toISOString() }, updatedAt: new Date(NOW).toISOString() });
const view = (s: SessionView, opts: { tuning?: SceneTuning; usage?: Usage; reactions?: Partial<ReturnType<typeof defaultSceneSettings>['reactions']>; compacting?: boolean } = {}) =>
  buildSceneView({
    session: s,
    usage: opts.usage,
    now: NOW,
    tuning: opts.tuning ?? defaultTuning(),
    reactions: { ...defaultSceneSettings().reactions, ...opts.reactions },
    compacting: opts.compacting ?? false,
  });

describe('stages', () => {
  it('a value against four limits; unknown is the first stage', () => {
    expect(stageOf(44)).toBe(0);
    expect(stageOf(45)).toBe(1);
    expect(stageOf(90)).toBe(4);
    expect(stageOf(undefined)).toBe(0);
    expect(stageOf(30, [10, 20, 30, 40])).toBe(3);
  });
});

describe('scene view', () => {
  it('each driver moves its own part: context the stage, agents the workers, usage the resource', () => {
    const v = view(session({ agentsWorking: 3 }), { usage: usage(60) });
    expect(v.stage).toBe(2);
    expect(v.agents).toBe(3);
    expect(v.usage).toMatchObject({ stage: 2, used: 60, level: 0.5 });
  });

  it('the scene\'s own limits apply', () => {
    const tuning = { ...defaultTuning(), context: [10, 20, 30, 40] as [number, number, number, number], usage: [90, 95, 98, 99] as [number, number, number, number] };
    const v = view(session(), { tuning, usage: usage(60) });
    expect(v.stage).toBe(4);
    expect(v.usage?.stage).toBe(0);
  });

  it('a driver turned off leaves its part calm', () => {
    const tuning = { ...defaultTuning(), drivers: { context: false, agents: false, usage: true } };
    const v = view(session({ agentsWorking: 5 }), { tuning, usage: usage(100) });
    expect(v.stage).toBe(0);
    expect(v.agents).toBe(0);
    expect(v.usage).toMatchObject({ stage: 4, level: 0 });
    expect(view(session(), { tuning: { ...defaultTuning(), drivers: { context: true, agents: true, usage: false } }, usage: usage(50) }).usage).toBeNull();
  });

  it('no usage recorded: no resource; workers are capped', () => {
    expect(view(session()).usage).toBeNull();
    expect(view(session({ agentsWorking: 40 })).agents).toBe(11);
  });

  it('reactions from the session', () => {
    const busySince = new Date(NOW - LONG_TURN_MS - 1000).toISOString();
    const v = view(session({ state: 'busy', busySince, model: 'Opus 5.5', effort: 'xhigh', coldCache: { tokens: 200_000 }, pendingAppMessageIds: ['a', 'b'] }), { compacting: true });
    expect(v).toMatchObject({ mood: 'working', model: 'opus', effortHigh: true, cold: true, queued: 2, longTurn: true, compacting: true, waiting: false });
    expect(view(session({ state: 'waiting', waitingKind: 'permission' })).waiting).toBe(true);
    expect(view(session({ model: 'Fable 5' })).model).toBe('fable');
    expect(view(session({ state: 'busy', busySince: new Date(NOW - 60_000).toISOString(), effort: 'medium' }))).toMatchObject({ longTurn: false, effortHigh: false });
  });

  it('a reaction switched off stays calm', () => {
    const v = view(session({ state: 'waiting', model: 'Haiku 5.5', effort: 'max', coldCache: { tokens: 1 }, pendingAppMessageIds: ['a'] }), {
      compacting: true,
      reactions: { compact: false, model: false, waiting: false, cold: false, queue: false, longTurn: false },
    });
    expect(v).toMatchObject({ compacting: false, model: undefined, effortHigh: false, waiting: false, cold: false, queued: 0, longTurn: false });
  });

  it('model families', () => {
    expect(modelFamily('Sonnet 5.5')).toBe('sonnet');
    expect(modelFamily('claude-haiku-5-5')).toBe('haiku');
    expect(modelFamily('Opus 5.5')).toBe('opus');
    expect(modelFamily('Fable 5.2')).toBe('fable');
    expect(modelFamily('claude-fable-5')).toBe('fable');
    expect(modelFamily('Some Other 1')).toBeUndefined();
    expect(modelFamily(undefined)).toBeUndefined();
  });
});

describe('fresh compaction', () => {
  it('plays once per compaction, only when it is new', () => {
    const seen = new Set<string>();
    const at = new Date(NOW - 30_000).toISOString();
    expect(freshCompaction(at, NOW, seen)).toBe(true);
    seen.add(at);
    expect(freshCompaction(at, NOW, seen)).toBe(false);
    expect(freshCompaction(new Date(NOW - 120_000).toISOString(), NOW, seen)).toBe(false);
    expect(freshCompaction(undefined, NOW, seen)).toBe(false);
    expect(freshCompaction('garbage', NOW, seen)).toBe(false);
  });
});
