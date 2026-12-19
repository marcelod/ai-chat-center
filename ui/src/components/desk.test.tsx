import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SessionView, Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import { deskModel, piggyModel } from './desk';
import { sceneStage, sceneView, usageLevel, USED_AT_STAGE, type SceneStage, type SceneView, type UsagePart } from './scene';
import { ChatBackground } from './ChatBackground';
import { DeskScene } from './DeskScene';

const NOW = new Date(2026, 11, 7, 10, 30).getTime();
const at = (h: number) => () => new Date(2026, 11, 7, h, 30);
const usage = (pct: number, resetsInMin = 90, extra: Partial<Usage> = {}): Usage => ({
  fiveHour: { usedPercentage: pct, resetsAt: new Date(NOW + resetsInMin * 60_000).toISOString() },
  updatedAt: new Date(NOW).toISOString(),
  ...extra,
});

describe('desk model', () => {
  it('gets messier at each stage: notes, papers, pens, pizza, then the chaos', () => {
    const m = ([0, 1, 2, 3, 4] as const).map((s) => deskModel(s, true));
    for (let s = 1; s < 5; s++) {
      expect(m[s].notes).toBeGreaterThan(m[s - 1].notes);
      expect(m[s].litter.length).toBeGreaterThan(m[s - 1].litter.length);
    }
    expect(m[0]).toMatchObject({ notes: 0, papers: false, steam: true, chaos: false, wilted: false });
    expect(m[1]).toMatchObject({ papers: true, pens: false, steam: true });
    expect(m[2]).toMatchObject({ pens: true, pizza: false, steam: false });
    expect(m[3]).toMatchObject({ pizza: true, stack: true, wilted: true, chaos: false });
    expect(m[4].chaos).toBe(true);
    expect(m[4].litter.every((l) => l.left >= 0 && l.left <= 64)).toBe(true);
  });
});

const part = (stage: SceneStage): UsagePart => ({ stage, used: USED_AT_STAGE[stage], level: usageLevel(stage), resetsAt: new Date(NOW + 90 * 60_000).toISOString() });

describe('piggy bank', () => {
  it('is full at stage 0, loses coins at each usage stage, cries at stage 3 and breaks at stage 4', () => {
    expect(piggyModel(part(0))).toEqual({ coins: 16, mood: 'happy' });
    expect(piggyModel(part(1))).toMatchObject({ coins: 12, mood: 'happy' });
    expect(piggyModel(part(2))).toMatchObject({ coins: 8, mood: 'happy' });
    expect(piggyModel(part(3))).toMatchObject({ coins: 2, mood: 'sad' });
    const broken = piggyModel(part(4));
    expect(broken).toMatchObject({ coins: 0, mood: 'broken' });
    expect(broken?.resetsAt).toBe(part(4).resetsAt);
  });

  it('is absent without a usage part', () => {
    expect(piggyModel(null)).toBeNull();
  });
});

const renderDesk = (pct: number, h: number, usageStage?: SceneStage, over: Partial<SceneView> = {}) =>
  render(
    <LangProvider lang="en">
      <DeskScene view={sceneView({ stage: sceneStage(pct), usage: usageStage === undefined ? null : part(usageStage), ...over })} now={at(h)} />
    </LangProvider>,
  );

describe('DeskScene', () => {
  it('a tidy desk by day with steam on the coffee and a clear window; no piggy bank without usage', () => {
    renderDesk(10, 10);
    const scene = screen.getByTestId('desk-scene');
    expect(scene).toHaveAttribute('data-stage', '0');
    expect(scene).toHaveAttribute('data-time', 'day');
    expect(screen.getAllByTestId('desk-steam').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('desk-clouds')).not.toBeInTheDocument();
    expect(screen.queryByTestId('desk-rain')).not.toBeInTheDocument();
    expect(screen.queryByTestId('desk-note')).not.toBeInTheDocument();
    expect(screen.queryByTestId('desk-piggy')).not.toBeInTheDocument();
  });

  it('rain in the window from 65%', () => {
    renderDesk(70, 22);
    expect(screen.getByTestId('desk-scene')).toHaveAttribute('data-time', 'night');
    expect(screen.getByTestId('desk-clouds')).toBeInTheDocument();
    expect(screen.getByTestId('desk-rain')).toBeInTheDocument();
    expect(screen.queryByTestId('desk-bolt')).not.toBeInTheDocument();
  });

  it('the chaos at 90%: storm, spilled coffee, laptop alert, cat; the piggy bank with its coins', () => {
    renderDesk(95, 10, 2);
    for (const id of ['desk-bolt', 'desk-spill', 'desk-cat', 'desk-pizza']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByTestId('desk-laptop')).toHaveAttribute('data-alert', 'true');
    expect(screen.getByTestId('desk-plant')).toHaveAttribute('data-wilted', 'true');
    expect(screen.queryByTestId('desk-steam')).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'happy');
    expect(screen.getAllByTestId('desk-coin')).toHaveLength(8);
  });

  it('a broken piggy bank at the limit says when the window starts again', () => {
    renderDesk(30, 10, 4);
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'broken');
    expect(screen.queryByTestId('desk-coin')).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-piggy-tag')).toHaveTextContent(/^broke · back at /);
  });

  it('signals: a robot per agent, the mug sized by the model with steam on high effort, the phone while waiting, the broom', () => {
    renderDesk(70, 10, undefined, { agents: 3, model: 'opus', effortHigh: true, waiting: true, compacting: true });
    expect(screen.getAllByTestId('scene-agent')).toHaveLength(3);
    expect(screen.getByTestId('desk-mug')).toHaveAttribute('data-scale', '1.35');
    expect(screen.getAllByTestId('desk-steam')).toHaveLength(3);
    expect(screen.getByTestId('desk-phone')).toBeInTheDocument();
    expect(screen.getByTestId('scene-ask')).toBeInTheDocument();
    expect(screen.getByTestId('scene-sweep')).toHaveAttribute('data-kind', 'broom');
  });

  it('a calm view has none of the signals', () => {
    renderDesk(70, 10);
    for (const id of ['scene-agent', 'desk-phone', 'scene-ask', 'scene-sweep', 'scene-cold', 'scene-queue']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-mug')).toHaveAttribute('data-scale', '1');
  });

  it('the shared overlays: a cold cache dims the scene, queued app messages show their number', () => {
    renderDesk(10, 10, undefined, { cold: true, queued: 2 });
    expect(screen.getByTestId('scene-cold')).toBeInTheDocument();
    expect(screen.getByTestId('scene-queue')).toHaveTextContent('2');
  });
});

const session: SessionView = {
  sessionId: 's1',
  name: 'proj',
  cwd: '/p',
  state: 'idle',
  pendingAppMessageIds: [],
  context: { used: 50_000, size: 100_000 },
};

describe('ChatBackground with the desk', () => {
  it('draws the desk and hands it the 5-hour usage for the piggy bank', () => {
    render(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'desk' }} session={session} usage={usage(20, 90)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('chat-background')).toHaveAttribute('data-background', 'scene:desk');
    expect(screen.getByTestId('desk-scene')).toHaveAttribute('data-stage', '1');
    expect(screen.getByTestId('desk-piggy')).toBeInTheDocument();
  });
});
