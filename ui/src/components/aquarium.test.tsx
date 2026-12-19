import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SessionView, Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import type { OverviewState } from '../overview';
import { aquariumModel, foodModel } from './aquarium';
import { sceneStage, sceneView, usageLevel, USED_AT_STAGE, type SceneStage, type SceneView, type UsagePart } from './scene';
import { AquariumScene } from './AquariumScene';
import { ChatBackground } from './ChatBackground';

const NOW = new Date(2026, 11, 8, 10, 30).getTime();
const at = (h: number) => () => new Date(2026, 11, 8, h, 30);
const usage = (pct: number, resetsInMin = 90, extra: Partial<Usage> = {}): Usage => ({
  fiveHour: { usedPercentage: pct, resetsAt: new Date(NOW + resetsInMin * 60_000).toISOString() },
  updatedAt: new Date(NOW).toISOString(),
  ...extra,
});

const part = (stage: SceneStage): UsagePart => ({ stage, used: USED_AT_STAGE[stage], level: usageLevel(stage), resetsAt: new Date(NOW + 90 * 60_000).toISOString() });

describe('aquarium model', () => {
  it('more fish and longer algae at each stage; the diver from 80%, the swamp at 90%', () => {
    const m = ([0, 1, 2, 3, 4] as const).map((s) => aquariumModel(s, true, 'stopped'));
    for (let s = 1; s < 5; s++) {
      expect(m[s].fish.length).toBeGreaterThan(m[s - 1].fish.length);
      expect(m[s].algae.length).toBeGreaterThan(m[s - 1].algae.length);
    }
    expect(m[0]).toMatchObject({ rays: true, snail: false, dirtySand: false, diver: null, swamp: false });
    expect(m[0].algae).toHaveLength(0);
    expect(m[2].snail).toBe(true);
    expect(m[3]).toMatchObject({ dirtySand: true, diver: 'cleaning', swamp: false, rays: false });
    expect(m[4]).toMatchObject({ diver: 'fleeing', swamp: true });
    expect(aquariumModel(0, false, 'stopped').rays).toBe(false);
  });

  it('the fish swim fast and the filter bubbles while Claude works, slowly when it stops', () => {
    const working = aquariumModel(1, true, 'working');
    const stopped = aquariumModel(1, true, 'stopped');
    expect(Math.max(...working.fish.map((f) => f.duration))).toBeLessThan(Math.min(...stopped.fish.map((f) => f.duration)));
    expect(working.bubbles).toBeGreaterThan(aquariumModel(1, true, 'waiting').bubbles);
    expect(aquariumModel(1, true, 'waiting').bubbles).toBeGreaterThan(stopped.bubbles);
  });

  it('the food jar follows the usage stage, empty at stage 4, absent without a usage part', () => {
    expect(foodModel(part(0))).toMatchObject({ left: 100, empty: false });
    expect(foodModel(part(2))).toMatchObject({ left: 50, empty: false });
    expect(foodModel(part(4))).toMatchObject({ left: 0, empty: true });
    expect(foodModel(null)).toBeNull();
  });
});

const renderTank = (pct: number, h: number, mood: OverviewState, usageStage?: SceneStage, over: Partial<SceneView> = {}) =>
  render(
    <LangProvider lang="en">
      <AquariumScene view={sceneView({ stage: sceneStage(pct), mood, usage: usageStage === undefined ? null : part(usageStage), ...over })} now={at(h)} />
    </LangProvider>,
  );

describe('AquariumScene', () => {
  it('clear water by day, fish swimming sideways, no food jar without usage', () => {
    renderTank(10, 10, 'working');
    const scene = screen.getByTestId('aquarium-scene');
    expect(scene).toHaveAttribute('data-stage', '0');
    expect(scene).toHaveAttribute('data-time', 'day');
    expect(scene).toHaveAttribute('data-mood', 'working');
    const fish = screen.getAllByTestId('aq-fish');
    expect(fish).toHaveLength(3);
    expect(fish.every((f) => f.getAttribute('data-facing') === 'side')).toBe(true);
    expect(screen.queryByTestId('aq-algae')).not.toBeInTheDocument();
    expect(screen.queryByTestId('aq-food')).not.toBeInTheDocument();
  });

  it('waiting for the user: the fish come to the glass facing them', () => {
    renderTank(50, 22, 'waiting', 1);
    expect(screen.getByTestId('aquarium-scene')).toHaveAttribute('data-time', 'night');
    expect(screen.getAllByTestId('aq-fish').every((f) => f.getAttribute('data-facing') === 'front')).toBe(true);
    expect(screen.getByTestId('aq-food')).toHaveAttribute('data-left', '75');
  });

  it('a diver cleans at 80%; at 90% the kraken, the Loch Ness monster, the cracks and the diver fleeing', () => {
    const { unmount } = renderTank(85, 10, 'stopped');
    expect(screen.getByTestId('aq-diver')).not.toHaveAttribute('data-fleeing');
    expect(screen.queryByTestId('aq-nessie')).not.toBeInTheDocument();
    unmount();
    renderTank(95, 10, 'stopped');
    expect(screen.getByTestId('aq-diver')).toHaveAttribute('data-fleeing', 'true');
    expect(screen.getByTestId('aq-nessie')).toBeInTheDocument();
    expect(screen.getByTestId('aq-crack')).toBeInTheDocument();
    expect(screen.getAllByTestId('aq-kraken')).toHaveLength(3);
  });

  it('an empty jar at the limit says when the window starts again', () => {
    renderTank(30, 10, 'stopped', 4);
    expect(screen.getByTestId('aq-food')).toHaveAttribute('data-left', '0');
    expect(screen.getByTestId('aq-food-tag')).toHaveTextContent(/^out of food · back at /);
  });

  it('signals: a small fish per agent, the big fish sized by the model with a trail on high effort, "?" while waiting, the diver', () => {
    renderTank(30, 10, 'waiting', undefined, { agents: 2, model: 'haiku', effortHigh: true, waiting: true, compacting: true });
    expect(screen.getAllByTestId('scene-agent')).toHaveLength(2);
    expect(screen.getByTestId('aq-big-fish')).toHaveAttribute('data-width', '46');
    expect(screen.getAllByTestId('aq-trail')).toHaveLength(3);
    expect(screen.getByTestId('scene-ask')).toBeInTheDocument();
    expect(screen.getByTestId('scene-sweep')).toHaveAttribute('data-kind', 'diver');
  });

  it('a calm view: the big fish at its usual size and no signals', () => {
    renderTank(30, 10, 'stopped');
    expect(screen.getByTestId('aq-big-fish')).toHaveAttribute('data-width', '64');
    for (const id of ['scene-agent', 'aq-trail', 'scene-ask', 'scene-sweep']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });
});

const session: SessionView = {
  sessionId: 's1',
  name: 'proj',
  cwd: '/p',
  state: 'waiting',
  waitingKind: 'permission',
  pendingAppMessageIds: [],
  context: { used: 70_000, size: 100_000 },
};

describe('ChatBackground with the aquarium', () => {
  it('hands the scene the context, what Claude is doing and the 5-hour usage', () => {
    render(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'aquarium' }} session={session} usage={usage(20, 600)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('chat-background')).toHaveAttribute('data-background', 'scene:aquarium');
    const scene = screen.getByTestId('aquarium-scene');
    expect(scene).toHaveAttribute('data-stage', '2');
    expect(scene).toHaveAttribute('data-mood', 'waiting');
  });
});
