import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SessionView, Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import { agentMugs, computerKind, deskModel, piggyModel } from './desk';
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

describe('computer and mugs', () => {
  it('the computer follows the model: Haiku a laptop, Sonnet or unknown a laptop and a monitor, Opus and Fable a workstation', () => {
    expect(computerKind('haiku')).toBe('laptop');
    expect(computerKind('sonnet')).toBe('laptop-monitor');
    expect(computerKind(undefined)).toBe('laptop-monitor');
    expect(computerKind('opus')).toBe('workstation');
    expect(computerKind('fable')).toBe('workstation');
  });

  it('a mug per agent left of Claude\'s, six in front and up to five behind', () => {
    expect(agentMugs(0)).toEqual([]);
    expect(agentMugs(1)).toEqual([{ row: 0, left: 36, bottom: 50 }]);
    const eleven = agentMugs(11);
    expect(eleven.filter((s) => s.row === 0)).toHaveLength(6);
    expect(eleven.filter((s) => s.row === 1)).toHaveLength(5);
    expect(agentMugs(20)).toHaveLength(11);
    // all inside the 74 px a phone shows left of the group
    expect(eleven.every((s) => s.left >= -74)).toBe(true);
    expect(new Set(eleven.map((s) => `${s.left},${s.bottom}`)).size).toBe(11);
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
    expect(screen.queryByTestId('desk-penholder')).not.toBeInTheDocument();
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

  it('a pen holder from 65%, where the second mug used to be', () => {
    renderDesk(70, 10);
    expect(screen.getByTestId('desk-penholder')).toBeInTheDocument();
    expect(screen.getAllByTestId('desk-mug')).toHaveLength(1);
    expect(screen.queryByTestId('desk-mug2')).not.toBeInTheDocument();
  });

  it('the chaos at 90%: storm, spilled coffee, computer alert, cat; the piggy bank with its coins', () => {
    renderDesk(95, 10, 2);
    for (const id of ['desk-bolt', 'desk-spill', 'desk-cat', 'desk-pizza']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByTestId('desk-computer')).toHaveAttribute('data-alert', 'true');
    expect(screen.getByTestId('desk-mug')).toHaveAttribute('data-spilled', 'true');
    expect(screen.getByTestId('desk-plant')).toHaveAttribute('data-wilted', 'true');
    expect(screen.queryByTestId('desk-steam')).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'happy');
    expect(screen.getAllByTestId('desk-coin')).toHaveLength(8);
  });

  it('a broken piggy bank at the limit says when the window starts again', () => {
    renderDesk(30, 10, 4);
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'broken');
    expect(screen.queryByTestId('desk-coin')).not.toBeInTheDocument();
    expect(screen.getByTestId('scene-reset-tag')).toHaveTextContent(/^broke · back at /);
  });

  it('a sad piggy bank with two coins from 85%, no tag', () => {
    renderDesk(30, 10, 3);
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'sad');
    expect(screen.getAllByTestId('desk-coin')).toHaveLength(2);
    expect(screen.queryByTestId('scene-reset-tag')).not.toBeInTheDocument();
  });

  it.each([
    ['haiku', 'laptop'],
    ['sonnet', 'laptop-monitor'],
    [undefined, 'laptop-monitor'],
    ['opus', 'workstation'],
    ['fable', 'workstation'],
  ] as const)('model %s draws the computer %s', (model, kind) => {
    renderDesk(10, 10, undefined, { model });
    expect(screen.getByTestId('desk-computer')).toHaveAttribute('data-computer', kind);
  });

  it.each([
    [0, 0, 0],
    [1, 1, 0],
    [6, 6, 0],
    [11, 6, 5],
  ])('%i agents: that many mugs, %i in front and %i behind', (agents, front, back) => {
    renderDesk(10, 10, undefined, { agents });
    const mugs = screen.queryAllByTestId('scene-agent');
    expect(mugs).toHaveLength(agents);
    expect(mugs.filter((m) => m.dataset.row === '0')).toHaveLength(front);
    expect(mugs.filter((m) => m.dataset.row === '1')).toHaveLength(back);
    // Claude's own mug stays, and only it has the steam the tests count
    expect(screen.getAllByTestId('desk-mug')).toHaveLength(1);
    expect(screen.getAllByTestId('desk-steam')).toHaveLength(2);
  });

  it("the agents' mugs stay when Claude's coffee is spilled", () => {
    renderDesk(95, 10, undefined, { agents: 2 });
    expect(screen.getAllByTestId('scene-agent')).toHaveLength(2);
    expect(screen.getByTestId('desk-mug')).toHaveAttribute('data-spilled', 'true');
    expect(screen.queryByTestId('desk-steam')).not.toBeInTheDocument();
  });

  it('signals: a mug per agent, the workstation for Opus, steam on high effort, the phone while waiting, the broom', () => {
    renderDesk(70, 10, undefined, { agents: 3, model: 'opus', effortHigh: true, waiting: true, compacting: true });
    expect(screen.getAllByTestId('scene-agent')).toHaveLength(3);
    expect(screen.getByTestId('desk-computer')).toHaveAttribute('data-computer', 'workstation');
    expect(screen.getAllByTestId('desk-steam')).toHaveLength(3);
    expect(screen.getByTestId('desk-phone')).toBeInTheDocument();
    expect(screen.getByTestId('scene-ask')).toBeInTheDocument();
    expect(screen.getByTestId('scene-sweep')).toHaveAttribute('data-kind', 'broom');
  });

  it('a calm view has none of the signals', () => {
    renderDesk(70, 10);
    for (const id of ['scene-agent', 'desk-phone', 'scene-ask', 'scene-sweep', 'scene-cold', 'desk-fog', 'scene-queue']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-computer')).toHaveAttribute('data-computer', 'laptop-monitor');
    expect(screen.queryByTestId('desk-steam')).not.toBeInTheDocument();
  });

  it('a cold cache dims the scene and fogs the window; queued app messages show their number', () => {
    renderDesk(10, 10, undefined, { cold: true, queued: 2 });
    expect(screen.getByTestId('scene-cold')).toBeInTheDocument();
    expect(screen.getByTestId('desk-window')).toContainElement(screen.getByTestId('desk-fog'));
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
