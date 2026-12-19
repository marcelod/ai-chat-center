import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { ChatBackground } from './ChatBackground';
import type { SessionView } from '@shared/types';

const CTX = 70000;
const bgSession = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'proj',
  cwd: '/p',
  state: 'busy',
  pendingAppMessageIds: [],
  context: { used: CTX, size: 100_000 },
  ...over,
});

import { crewSize, flee, MAX_CREW, pace, resourceOf } from './crew';
import { BOARD_W, deskLayout, DESK_ORDER, MAIN_DESK, officeModel, officeOffset, wallLayout, WINDOW_BOTTOM, type OfficePerson } from './office';
import { OfficeScene } from './OfficeScene';
import { sceneView, usageLevel, USED_AT_STAGE, type SceneStage, type SceneView } from './scene';
import { designBox } from './sceneCanvas';
import { installCanvas, mockHidden, mockReducedMotion } from './testCanvas';

const STAGES = [0, 1, 2, 3, 4] as const;
const RESET = '2026-12-10T14:30:00.000Z';
const usage = (stage: SceneStage) => ({ stage, used: USED_AT_STAGE[stage], level: usageLevel(stage), resetsAt: RESET });
const model = (over: Partial<SceneView> = {}, day = true) => officeModel(sceneView({ mood: 'working', ...over }), day);
const walkers = (people: OfficePerson[]) => people.filter((p) => p.at === 'floor');

describe('crew', () => {
  it('is the conversation plus one per working subagent, up to 12', () => {
    expect(crewSize({ agents: 0 })).toBe(1);
    expect(crewSize({ agents: 4 })).toBe(5);
    expect(crewSize({ agents: 11 })).toBe(12);
    expect(crewSize({ agents: 40 })).toBe(MAX_CREW);
    expect(crewSize({ agents: -3 })).toBe(1);
    expect(crewSize({ agents: Number.NaN })).toBe(1);
  });

  it('turns the usage part into a resource: full to empty, with the reset time only when empty', () => {
    expect(resourceOf(null)).toBeNull();
    expect(resourceOf(usage(0))).toEqual({ stage: 0, level: 1, low: false, empty: false, resetsAt: undefined });
    expect(resourceOf(usage(2))).toMatchObject({ level: 0.5, low: false, empty: false });
    expect(resourceOf(usage(3))).toMatchObject({ level: 0.15, low: true, empty: false });
    expect(resourceOf(usage(4))).toEqual({ stage: 4, level: 0, low: false, empty: true, resetsAt: RESET });
  });

  it('walkers stay between their ends, and runners head one way', () => {
    for (let t = 0; t < 30; t += 0.7) {
      const p = pace(3, t, 100, 400, 80);
      expect(p.x).toBeGreaterThanOrEqual(100);
      expect(p.x).toBeLessThanOrEqual(400);
      const x = flee(3, t, 400, 100, 120);
      expect(x).toBeGreaterThanOrEqual(100);
      expect(x).toBeLessThanOrEqual(400);
    }
    expect(pace(1, 0.5, 0, 300, 100).face).toBe(pace(1, 0.6, 0, 300, 100).face);
  });

  it('a box is 600 design units tall and at least 480 wide (a phone gets a taller design instead)', () => {
    expect(designBox(1280, 800, 480)).toEqual({ scale: 800 / 600, width: 960, height: 600 });
    const phone = designBox(390, 844, 480);
    expect(phone.width).toBeCloseTo(480);
    expect(phone.height).toBeGreaterThan(600);
    expect(designBox(0, 0, 480)).toEqual({ scale: 1, width: 480, height: 600 });
  });
});

describe('office model', () => {
  it('gets messier at each stage: mugs, then stacks and phones, then flicker, flying papers and a wilted plant, then the alarm and the fire', () => {
    const m = STAGES.map((s) => model({ stage: s, usage: usage(0) }));
    expect(m[0]).toMatchObject({ lights: 'steady', plant: 'green', alarm: false, fire: false, flying: 0, floor: [], steam: true, clockSpin: 'normal' });
    expect(m[0].desks.some((d) => d.mug || d.stack > 0)).toBe(false);
    expect(m[1].desks.some((d) => d.mug)).toBe(true);
    expect(m[1].desks.some((d) => d.stack > 0)).toBe(false);
    expect(m[1].steam).toBe(true);
    expect(m[2].desks.every((d) => d.stack > 0)).toBe(true);
    expect(m[2].desks.some((d) => d.ringing)).toBe(true);
    expect(m[2]).toMatchObject({ steam: false, flying: 0, plant: 'green' });
    expect(m[3]).toMatchObject({ lights: 'flicker', plant: 'wilted', clockSpin: 'fast', alarm: false });
    expect(m[3].flying).toBeGreaterThan(0);
    expect(m[3].desks.some((d) => d.knocked)).toBe(true);
    expect(m[4]).toMatchObject({ lights: 'strobe', plant: 'fallen', clockSpin: 'wild', alarm: true, fire: true });
    expect(m[4].flying).toBeGreaterThan(m[3].flying);
    for (let s = 3; s < 5; s++) expect(m[s].floor.length).toBeGreaterThan(m[s - 1].floor.length);
    for (const p of m.flatMap((st) => st.floor)) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
    }
  });

  it('day or night', () => {
    expect(model({}, true).time).toBe('day');
    expect(model({}, false).time).toBe('night');
  });

  it('draws one person for the conversation at the main desk, one more per agent, up to 12', () => {
    const one = model();
    expect(one.people).toEqual([{ id: 0, main: true, at: 'desk', desk: MAIN_DESK, pose: 'type', sweat: false }]);
    expect(one.desks[MAIN_DESK].occupant).toBe(0);
    expect(one.desks.filter((d) => d.occupant !== null)).toHaveLength(1);
    expect(model({ agents: 5 }).people).toHaveLength(6);
    const full = model({ agents: 30 });
    expect(full.people).toHaveLength(12);
    expect(full.desks.every((d) => d.occupant !== null)).toBe(true);
    expect(new Set(DESK_ORDER).size).toBe(12);
  });

  it('people start walking from stage 2 and all but the conversation run at stage 4; the conversation stays at its desk', () => {
    const at = (s: SceneStage) => model({ stage: s, agents: 11 }).people;
    expect(walkers(at(0))).toHaveLength(0);
    expect(walkers(at(1))).toHaveLength(0);
    expect(walkers(at(2)).map((p) => p.id)).toEqual([3, 7, 11]);
    expect(walkers(at(2)).every((p) => p.pose === 'carry')).toBe(true);
    expect(walkers(at(3)).every((p) => p.pose === 'run' && p.id % 2 === 1)).toBe(true);
    expect(walkers(at(4))).toHaveLength(11);
    expect(walkers(at(4)).every((p) => p.pose === 'panic')).toBe(true);
    expect(at(4)[0]).toMatchObject({ main: true, at: 'desk', pose: 'panic' });
  });

  it('at rest people lean back and slow down; working they type, faster with high effort', () => {
    const rest = model({ mood: 'stopped', agents: 2 });
    expect(rest.typing).toBe('still');
    expect(rest.pace).toBeLessThan(1);
    expect(rest.people.every((p) => p.at === 'desk' && p.pose === 'rest')).toBe(true);
    expect(model({ mood: 'waiting' }).people[0]).toMatchObject({ pose: 'rest' });
    expect(model().typing).toBe('normal');
    expect(model({ effortHigh: true })).toMatchObject({ typing: 'fast', focus: true });
    expect(model().focus).toBe(false);
  });

  it('a compaction brings the cleaner and clears the clutter', () => {
    const messy = model({ stage: 4 });
    const clean = model({ stage: 4, compacting: true });
    expect(messy.cleaner).toBe(false);
    expect(clean.cleaner).toBe(true);
    expect(clean.floor).toEqual([]);
    expect(clean.flying).toBe(0);
    expect(clean.desks.some((d) => d.mug || d.stack > 0)).toBe(false);
  });

  it('the wall board shows the model: Opus bars, Sonnet a line, Haiku a donut, Fable bars under its own name', () => {
    expect(model({ model: 'opus' }).board).toEqual({ name: 'Opus', chart: 'bars' });
    expect(model({ model: 'sonnet' }).board).toEqual({ name: 'Sonnet', chart: 'line' });
    expect(model({ model: 'haiku' }).board).toEqual({ name: 'Haiku', chart: 'donut' });
    expect(model({ model: 'fable' }).board).toEqual({ name: 'Fable', chart: 'bars' });
  });

  it('with no model (or one the app does not know) the board has notes and no name', () => {
    expect(model().board).toEqual({ chart: 'notes' });
    expect(model({ model: 'gpt' as unknown as SceneView['model'] }).board).toEqual({ chart: 'notes' });
  });

  it('a cold cache brings snow to the window; a warm one none', () => {
    expect(model({ cold: true }).snow).toBe(true);
    expect(model().snow).toBe(false);
    expect(model({ stage: 4, cold: true, compacting: true }).snow).toBe(true);
  });

  it('waiting: the conversation raises a hand and its phone rings, which it never does otherwise', () => {
    const w = model({ waiting: true, mood: 'waiting' });
    expect(w.waiting).toBe(true);
    expect(w.people[0].pose).toBe('raise');
    expect(w.desks[MAIN_DESK].ringing).toBe(true);
    for (const s of STAGES) expect(model({ stage: s }).desks[MAIN_DESK].ringing).toBe(false);
    expect(model({ stage: 4, waiting: true }).people[0].pose).toBe('raise');
  });

  it('a long turn: sweat and paper cups on the main desk', () => {
    const long = model({ longTurn: true, agents: 2 });
    expect(long.longTurn).toBe(true);
    expect(long.desks[MAIN_DESK].cups).toBe(3);
    expect(long.people.every((p) => p.sweat)).toBe(true);
    expect(model().desks[MAIN_DESK].cups).toBe(0);
    expect(model().people[0].sweat).toBe(false);
  });

  it('the coffee pot follows the 5-hour usage, empty at the limit with the reset time; none without usage', () => {
    expect(model().coffee).toBeNull();
    expect(model().steam).toBe(false);
    expect(model({ usage: usage(1) }).coffee?.level).toBe(0.75);
    const empty = model({ usage: usage(4) });
    expect(empty.coffee).toMatchObject({ level: 0, empty: true, resetsAt: RESET });
    expect(empty.steam).toBe(false);
  });

  it('lays the desks out from the right edge, inside the box, on a phone and a wide screen', () => {
    for (const width of [480, 960, 1600]) {
      const desks = deskLayout(width);
      expect(desks).toHaveLength(12);
      for (const d of desks) {
        expect(d.x - 40 * d.s).toBeGreaterThanOrEqual(0);
        expect(d.x + 40 * d.s).toBeLessThanOrEqual(width + 10);
      }
      const middle = desks.slice(4, 8);
      expect(Math.max(...middle.map((d) => d.x))).toBe(desks[MAIN_DESK].x);
      const wall = wallLayout(width);
      expect(wall.windows.length).toBeGreaterThan(0);
      for (const w of wall.windows) expect(w.x + w.w).toBeLessThanOrEqual(width - 140);
      expect(wall.door).toBeGreaterThanOrEqual(0);
      expect(wall.clock).toBeLessThan(width);
      // the board hangs right of the last window, inside the box; the coffee counter (110 wide) too
      const last = wall.windows[wall.windows.length - 1];
      expect(wall.board).toBeGreaterThan(last.x + last.w + 12);
      expect(wall.board + BOARD_W).toBeLessThanOrEqual(width);
      expect(wall.counter - 55).toBeGreaterThanOrEqual(0);
      expect(wall.counter + 55).toBeLessThan(wall.board + BOARD_W);
      expect(wall.counter - 55).toBeGreaterThanOrEqual(wall.printer + 30);
    }
    expect(wallLayout(1600).windows.length).toBeGreaterThan(wallLayout(480).windows.length);
    // the window is bigger than before (it was 190 wide at most, 140 tall)
    expect(wallLayout(480).windows).toEqual([{ x: 106, w: 226 }]);
    expect(Math.max(...wallLayout(1600).windows.map((w) => w.w))).toBeGreaterThan(190);
    expect(WINDOW_BOTTOM - 46).toBeGreaterThan(140);
    expect(officeOffset(600)).toBe(0);
    expect(officeOffset(1100)).toBe(200);
  });
});

const renderOffice = (view: SceneView, h = 10) =>
  render(
    <LangProvider lang="en">
      <OfficeScene view={view} now={() => new Date(2026, 11, 10, h, 0)} />
    </LangProvider>,
  );

describe('OfficeScene', () => {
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

  it('shows its stage, time, people and reactions as data, and animates while visible', () => {
    renderOffice(sceneView({ stage: 2, agents: 3, mood: 'working', model: 'opus', effortHigh: true, waiting: true, longTurn: true, compacting: true, usage: usage(1) }), 22);
    const s = screen.getByTestId('office-scene');
    expect(s).toHaveAttribute('data-stage', '2');
    expect(s).toHaveAttribute('data-time', 'night');
    expect(s).toHaveAttribute('data-people', '4');
    expect(s).toHaveAttribute('data-board-chart', 'bars');
    expect(s).toHaveAttribute('data-board-name', 'Opus');
    expect(s).not.toHaveAttribute('data-cold-snow');
    for (const a of ['data-focus', 'data-waiting', 'data-cleaner', 'data-long-turn']) expect(s).toHaveAttribute(a, 'true');
    expect(s).toHaveAttribute('data-coffee', '0.75');
    expect(s).not.toHaveAttribute('data-coffee-empty');
    expect(s).toHaveAttribute('data-animating', 'true');
    expect(raf).toHaveBeenCalled();
  });

  it('a calm office by day: no reactions, no coffee pot without usage', () => {
    renderOffice(sceneView());
    const s = screen.getByTestId('office-scene');
    expect(s).toHaveAttribute('data-stage', '0');
    expect(s).toHaveAttribute('data-time', 'day');
    expect(s).toHaveAttribute('data-people', '1');
    expect(s).toHaveAttribute('data-board-chart', 'notes');
    for (const a of ['data-focus', 'data-waiting', 'data-cleaner', 'data-long-turn', 'data-coffee', 'data-board-name', 'data-cold-snow', 'data-monitor']) expect(s).not.toHaveAttribute(a);
  });

  it('an empty coffee pot says when the 5-hour window starts again', () => {
    renderOffice(sceneView({ usage: usage(4) }));
    const s = screen.getByTestId('office-scene');
    expect(s).toHaveAttribute('data-coffee', '0');
    expect(s.getAttribute('data-coffee-empty')).toMatch(/^out of coffee · back at /);
  });

  it('pauses while the page is hidden, drawing one frame', () => {
    const restore = mockHidden(true);
    try {
      renderOffice(sceneView({ stage: 3 }));
      expect(screen.getByTestId('office-scene')).toHaveAttribute('data-animating', 'false');
      expect(raf).not.toHaveBeenCalled();
      expect(canvas.contexts[0].calls()).toBeGreaterThan(0);
    } finally {
      restore();
    }
  });

  it('draws one still frame with reduced motion', () => {
    const restore = mockReducedMotion(true);
    try {
      renderOffice(sceneView({ stage: 4, agents: 11 }));
      expect(screen.getByTestId('office-scene')).toHaveAttribute('data-animating', 'false');
      expect(raf).not.toHaveBeenCalled();
      expect(canvas.contexts[0].drawImage).toHaveBeenCalled();
      expect(canvas.contexts[0].clearRect).toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('a cold cache dims the office, snows on the window, and queued app messages show an envelope', () => {
    renderOffice(sceneView({ stage: 1, cold: true, queued: 2 }));
    expect(screen.getByTestId('scene-cold')).toBeInTheDocument();
    expect(screen.getByTestId('office-scene')).toHaveAttribute('data-cold-snow', 'true');
    expect(screen.getByTestId('scene-queue')).toHaveTextContent('2');
  });

  it('shows each model on the board', () => {
    const charts = { opus: 'bars', sonnet: 'line', haiku: 'donut', fable: 'bars' } as const;
    for (const [family, chart] of Object.entries(charts)) {
      const { unmount } = renderOffice(sceneView({ model: family as keyof typeof charts }));
      const s = screen.getByTestId('office-scene');
      expect(s).toHaveAttribute('data-board-chart', chart);
      expect(s).toHaveAttribute('data-board-name', family[0].toUpperCase() + family.slice(1));
      unmount();
    }
  });

  it('draws the board, the pot, the snow and the empty tag in one still frame (night, a cold cache, out of coffee)', () => {
    const restore = mockReducedMotion(true);
    try {
      for (const family of ['opus', 'sonnet', 'haiku', undefined] as const) {
        const { unmount } = renderOffice(sceneView({ stage: 1, model: family, cold: true, usage: usage(4) }), 22);
        expect(screen.getByTestId('office-scene')).toHaveAttribute('data-coffee-empty');
        unmount();
      }
      const drew = (name: string) => canvas.contexts.some((c) => c[name].mock.calls.length > 0);
      for (const name of ['fillText', 'arc', 'quadraticCurveTo', 'clip', 'strokeRect']) expect(drew(name)).toBe(true);
    } finally {
      restore();
    }
  });

  it('still renders without a 2D context', () => {
    canvas.restore();
    canvas = installCanvas({ nullContext: true });
    renderOffice(sceneView({ stage: 1 }));
    expect(screen.getByTestId('office-scene')).toHaveAttribute('data-stage', '1');
  });

  it('ChatBackground draws the office from the session', () => {
    const { rerender } = render(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'office' }} session={bgSession()} />
      </LangProvider>,
    );
    expect(screen.getByTestId('chat-background')).toHaveAttribute('data-background', 'scene:office');
    expect(screen.getByTestId('office-scene')).toHaveAttribute('data-stage', '2');
    rerender(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'office' }} session={bgSession({ agentsWorking: 2 })} />
      </LangProvider>,
    );
    expect(screen.getByTestId('office-scene')).toHaveAttribute('data-people', '3');
  });
});
