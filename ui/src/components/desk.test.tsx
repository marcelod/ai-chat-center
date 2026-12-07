import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import { deskModel, piggyModel } from './desk';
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

describe('piggy bank', () => {
  it('is full at 0%, loses coins as the 5-hour usage grows, cries under 15% left and breaks at the limit', () => {
    expect(piggyModel(usage(0), NOW)).toEqual({ coins: 16, mood: 'happy', dropping: true });
    expect(piggyModel(usage(50), NOW)).toMatchObject({ coins: 8, mood: 'happy', dropping: true });
    expect(piggyModel(usage(75), NOW)).toMatchObject({ coins: 4, mood: 'happy', dropping: false });
    expect(piggyModel(usage(92), NOW)).toMatchObject({ coins: 1, mood: 'sad' });
    const broken = piggyModel(usage(100), NOW);
    expect(broken).toMatchObject({ coins: 0, mood: 'broken' });
    expect(broken?.resetsAt).toBe(usage(100).fiveHour?.resetsAt);
  });

  it('is full again once the window has reset, and absent without usage or with a detached status line', () => {
    expect(piggyModel(usage(100, -5), NOW)).toMatchObject({ coins: 16, mood: 'happy' });
    expect(piggyModel(undefined, NOW)).toBeNull();
    expect(piggyModel({ updatedAt: '' }, NOW)).toBeNull();
    expect(piggyModel(usage(30, 90, { detached: true }), NOW)).toBeNull();
  });
});

const renderDesk = (pct: number, h: number, u?: Usage) =>
  render(
    <LangProvider lang="en">
      <DeskScene pct={pct} now={at(h)} usage={u} />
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
    renderDesk(95, 10, usage(50));
    for (const id of ['desk-bolt', 'desk-spill', 'desk-cat', 'desk-pizza']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByTestId('desk-laptop')).toHaveAttribute('data-alert', 'true');
    expect(screen.getByTestId('desk-plant')).toHaveAttribute('data-wilted', 'true');
    expect(screen.queryByTestId('desk-steam')).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'happy');
    expect(screen.getAllByTestId('desk-coin')).toHaveLength(8);
  });

  it('a broken piggy bank at the limit says when the window starts again', () => {
    renderDesk(30, 10, usage(100));
    expect(screen.getByTestId('desk-piggy')).toHaveAttribute('data-mood', 'broken');
    expect(screen.queryByTestId('desk-coin')).not.toBeInTheDocument();
    expect(screen.getByTestId('desk-piggy-tag')).toHaveTextContent(/^broke · back at /);
  });
});

describe('ChatBackground with the desk', () => {
  it('draws the desk and hands it the 5-hour usage for the piggy bank', () => {
    render(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'desk' }} contextPct={50} usage={usage(20, 90)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('chat-background')).toHaveAttribute('data-background', 'scene:desk');
    expect(screen.getByTestId('desk-scene')).toHaveAttribute('data-stage', '1');
    expect(screen.getByTestId('desk-piggy')).toBeInTheDocument();
  });
});
