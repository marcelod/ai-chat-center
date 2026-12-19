import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { ChatBackground } from './ChatBackground';
import type { SessionView } from '@shared/types';

const CTX = 95000;
const bgSession = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'proj',
  cwd: '/p',
  state: 'busy',
  pendingAppMessageIds: [],
  context: { used: CTX, size: 100_000 },
  ...over,
});

import { mineLayout, mineModel, SPOTS, SURFACE, TUNNEL_H, type Miner } from './mine';
import { MineScene } from './MineScene';
import { sceneView, usageLevel, USED_AT_STAGE, type SceneStage, type SceneView } from './scene';
import { installCanvas, mockHidden, mockReducedMotion } from './testCanvas';

const STAGES = [0, 1, 2, 3, 4] as const;
const RESET = '2026-12-10T14:30:00.000Z';
const usage = (stage: SceneStage) => ({ stage, used: USED_AT_STAGE[stage], level: usageLevel(stage), resetsAt: RESET });
const model = (over: Partial<SceneView> = {}, day = true) => mineModel(sceneView({ mood: 'working', ...over }), day);
const walking = (miners: Miner[]) => miners.filter((p) => p.spot === null);

describe('mine model', () => {
  it('gets more dangerous at each stage: a cart, two carts with stones and drops, crooked props and dust, then the flood', () => {
    const m = STAGES.map((s) => model({ stage: s }));
    expect(m[0]).toMatchObject({ carts: 0, stones: 0, drops: 0, crookedProps: false, dust: false, lanterns: 'steady', warning: false, flood: false });
    expect(m[1]).toMatchObject({ carts: 1, stones: 0, drops: 0 });
    expect(m[2]).toMatchObject({ carts: 2, crookedProps: false });
    expect(m[2].stones).toBeGreaterThan(0);
    expect(m[2].drops).toBeGreaterThan(0);
    expect(m[3]).toMatchObject({ crookedProps: true, dust: true, lanterns: 'flicker', flood: false });
    expect(m[3].stones).toBeGreaterThan(m[2].stones);
    expect(m[4]).toMatchObject({ carts: 3, warning: true, flood: true, lanterns: 'strobe' });
    expect(m[4].stones).toBeGreaterThan(m[3].stones);
    for (let s = 1; s < 5; s++) expect(m[s].rubble).toBeGreaterThanOrEqual(m[s - 1].rubble);
    expect(m[4].wheel).toBeGreaterThan(m[0].wheel);
  });

  it('day or night', () => {
    expect(model({}, true).time).toBe('day');
    expect(model({}, false).time).toBe('night');
  });

  it('one miner for the conversation at the top tunnel face, one more per agent across the tunnels, up to 12', () => {
    expect(model().miners).toEqual([{ id: 0, main: true, tunnel: 0, spot: 0, pose: 'swing', speed: 0, sweat: false }]);
    const five = model({ agents: 4 }).miners;
    expect(five).toHaveLength(5);
    expect(five.map((p) => p.tunnel)).toEqual([0, 1, 2, 0, 1]);
    const full = model({ agents: 25 }).miners;
    expect(full).toHaveLength(12);
    expect(Math.max(...full.map((p) => p.spot ?? 0))).toBe(SPOTS - 1);
    expect(full.filter((p) => p.main)).toHaveLength(1);
  });

  it('miners start walking from stage 2, half run at stage 3, and everyone flees to the shaft at stage 4', () => {
    const at = (s: SceneStage) => model({ stage: s, agents: 11 }).miners;
    expect(walking(at(1))).toHaveLength(0);
    expect(walking(at(2)).map((p) => p.id)).toEqual([3, 7, 11]);
    expect(walking(at(2)).every((p) => p.pose === 'walk')).toBe(true);
    expect(walking(at(3)).every((p) => p.pose === 'run' && p.id % 2 === 1)).toBe(true);
    expect(at(3)[0]).toMatchObject({ spot: 0, pose: 'swing' });
    expect(walking(at(4))).toHaveLength(12);
    expect(at(4).every((p) => p.pose === 'flee' && p.speed > 0)).toBe(true);
  });

  it('at rest miners stand at ease and slow down; with high effort they swing faster, with swing lines', () => {
    const rest = model({ mood: 'stopped', agents: 2 });
    expect(rest.miners.every((p) => p.pose === 'rest')).toBe(true);
    expect(rest.swing).toBeLessThan(1);
    expect(model({ mood: 'waiting' }).miners[0].pose).toBe('rest');
    expect(model()).toMatchObject({ swing: 1, swingLines: false });
    const hard = model({ effortHigh: true });
    expect(hard.swingLines).toBe(true);
    expect(hard.swing).toBeGreaterThan(1);
  });

  it("the main miner's tool follows the model: a drill for Opus, a pickaxe for Sonnet, a hammer for Haiku", () => {
    expect(model({ model: 'opus' }).tool).toBe('drill');
    expect(model({ model: 'sonnet' }).tool).toBe('pickaxe');
    expect(model({ model: 'haiku' }).tool).toBe('hammer');
    expect(model().tool).toBe('pickaxe');
  });

  it('a compaction sends a cart with the rubble to the shaft and clears the piles', () => {
    expect(model({ stage: 3 })).toMatchObject({ haul: false, rubble: 3 });
    expect(model({ stage: 3, compacting: true })).toMatchObject({ haul: true, rubble: 0 });
  });

  it('waiting rings the shaft bell; a long turn makes the main miner sweat', () => {
    expect(model().bell).toBe(false);
    expect(model({ waiting: true }).bell).toBe(true);
    expect(model().miners[0].sweat).toBe(false);
    const long = model({ longTurn: true, mood: 'stopped' });
    expect(long.longTurn).toBe(true);
    expect(long.miners[0].sweat).toBe(true);
    expect(model({ longTurn: true, agents: 2 }).miners.every((p) => p.sweat)).toBe(true);
  });

  it("the shaft lantern's oil follows the 5-hour usage, empty at the limit with the reset time; none without usage", () => {
    expect(model().oil).toBeNull();
    expect(model({ usage: usage(0) }).oil).toMatchObject({ level: 1, empty: false });
    expect(model({ usage: usage(3) }).oil).toMatchObject({ level: 0.15, low: true });
    expect(model({ usage: usage(4) }).oil).toMatchObject({ level: 0, empty: true, resetsAt: RESET });
  });

  it('lays the tunnels out on the right, under the sky, on a phone, a desktop and a wide screen', () => {
    for (const [w, h] of [
      [480, 1040],
      [960, 600],
      [1700, 800],
    ]) {
      const L = mineLayout(w, h);
      expect(L.shaft).toBeGreaterThanOrEqual(0);
      expect(L.face).toBeLessThan(w);
      expect(L.face - L.shaft).toBeGreaterThan(200);
      expect(L.floors[0] - TUNNEL_H).toBeGreaterThan(SURFACE);
      expect(L.floors[2]).toBeLessThan(h - 40);
      expect(L.floors[1] - L.floors[0]).toBeGreaterThan(TUNNEL_H);
      expect(L.spots).toHaveLength(SPOTS);
      for (const x of L.spots) {
        expect(x).toBeGreaterThan(L.shaft + 42);
        expect(x).toBeLessThan(L.face);
      }
    }
    expect(mineLayout(1700, 800).left).toBe(740);
    expect(mineLayout(960, 600).floors).toEqual([237, 371, 505]);
  });
});

const renderMine = (view: SceneView, h = 10) =>
  render(
    <LangProvider lang="en">
      <MineScene view={view} now={() => new Date(2026, 11, 10, h, 0)} />
    </LangProvider>,
  );

describe('MineScene', () => {
  let canvas: ReturnType<typeof installCanvas>;
  let raf: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    canvas = installCanvas();
    raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
  });
  afterEach(() => {
    canvas.restore();
    raf.mockRestore();
  });

  it('shows its stage, time, miners and reactions as data, and animates while visible', () => {
    renderMine(sceneView({ stage: 3, agents: 6, mood: 'working', model: 'haiku', effortHigh: true, waiting: true, longTurn: true, compacting: true, usage: usage(2) }), 23);
    const s = screen.getByTestId('mine-scene');
    expect(s).toHaveAttribute('data-stage', '3');
    expect(s).toHaveAttribute('data-time', 'night');
    expect(s).toHaveAttribute('data-people', '7');
    expect(s).toHaveAttribute('data-tool', 'hammer');
    for (const a of ['data-swing-lines', 'data-bell', 'data-haul', 'data-long-turn']) expect(s).toHaveAttribute(a, 'true');
    expect(s).toHaveAttribute('data-oil', '0.5');
    expect(s).toHaveAttribute('data-animating', 'true');
    expect(raf).toHaveBeenCalled();
  });

  it('a calm mine by day: no reactions, no lantern without usage', () => {
    renderMine(sceneView());
    const s = screen.getByTestId('mine-scene');
    expect(s).toHaveAttribute('data-stage', '0');
    expect(s).toHaveAttribute('data-time', 'day');
    expect(s).toHaveAttribute('data-people', '1');
    expect(s).toHaveAttribute('data-tool', 'pickaxe');
    for (const a of ['data-swing-lines', 'data-bell', 'data-haul', 'data-long-turn', 'data-oil', 'data-oil-empty']) expect(s).not.toHaveAttribute(a);
  });

  it('a lantern out of oil says when the 5-hour window starts again', () => {
    renderMine(sceneView({ usage: usage(4) }));
    const s = screen.getByTestId('mine-scene');
    expect(s).toHaveAttribute('data-oil', '0');
    expect(s.getAttribute('data-oil-empty')).toMatch(/^out of oil · back at /);
  });

  it('pauses while the page is hidden, drawing one frame', () => {
    const restore = mockHidden(true);
    try {
      renderMine(sceneView({ stage: 2 }));
      expect(screen.getByTestId('mine-scene')).toHaveAttribute('data-animating', 'false');
      expect(raf).not.toHaveBeenCalled();
      expect(canvas.contexts[0].calls()).toBeGreaterThan(0);
    } finally {
      restore();
    }
  });

  it('draws one still frame with reduced motion', () => {
    const restore = mockReducedMotion(true);
    try {
      renderMine(sceneView({ stage: 4, agents: 11, waiting: true, compacting: true }));
      expect(screen.getByTestId('mine-scene')).toHaveAttribute('data-animating', 'false');
      expect(raf).not.toHaveBeenCalled();
      expect(canvas.contexts[0].drawImage).toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('a cold cache dims the mine and queued app messages show an envelope', () => {
    renderMine(sceneView({ stage: 1, cold: true, queued: 2 }));
    expect(screen.getByTestId('scene-cold')).toBeInTheDocument();
    expect(screen.getByTestId('scene-queue')).toHaveTextContent('2');
  });

  it('still renders without a 2D context', () => {
    canvas.restore();
    canvas = installCanvas({ nullContext: true });
    renderMine(sceneView({ stage: 1 }));
    expect(screen.getByTestId('mine-scene')).toHaveAttribute('data-stage', '1');
  });

  it('ChatBackground draws the mine from the session', () => {
    const { rerender } = render(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'mine' }} session={bgSession()} />
      </LangProvider>,
    );
    expect(screen.getByTestId('chat-background')).toHaveAttribute('data-background', 'scene:mine');
    expect(screen.getByTestId('mine-scene')).toHaveAttribute('data-stage', '4');
    rerender(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'mine' }} session={bgSession({ agentsWorking: 3, model: 'Opus 5.5' })} />
      </LangProvider>,
    );
    expect(screen.getByTestId('mine-scene')).toHaveAttribute('data-people', '4');
    expect(screen.getByTestId('mine-scene')).toHaveAttribute('data-tool', 'drill');
  });
});
