import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import type { OverviewState } from '../overview';
import { aquariumModel, foodModel } from './aquarium';
import { AquariumScene } from './AquariumScene';
import { ChatBackground } from './ChatBackground';

const NOW = new Date(2026, 11, 8, 10, 30).getTime();
const at = (h: number) => () => new Date(2026, 11, 8, h, 30);
const usage = (pct: number, resetsInMin = 90, extra: Partial<Usage> = {}): Usage => ({
  fiveHour: { usedPercentage: pct, resetsAt: new Date(NOW + resetsInMin * 60_000).toISOString() },
  updatedAt: new Date(NOW).toISOString(),
  ...extra,
});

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

  it('the food jar follows the 5-hour usage, is full again after a reset and absent without usage', () => {
    expect(foodModel(usage(30), NOW)).toMatchObject({ left: 70, empty: false });
    expect(foodModel(usage(100), NOW)).toMatchObject({ left: 0, empty: true });
    expect(foodModel(usage(100, -5), NOW)).toMatchObject({ left: 100, empty: false });
    expect(foodModel(undefined, NOW)).toBeNull();
    expect(foodModel(usage(30, 90, { detached: true }), NOW)).toBeNull();
  });
});

const renderTank = (pct: number, h: number, mood: OverviewState, u?: Usage) =>
  render(
    <LangProvider lang="en">
      <AquariumScene pct={pct} now={at(h)} mood={mood} usage={u} />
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
    renderTank(50, 22, 'waiting', usage(40, 13 * 60));
    expect(screen.getByTestId('aquarium-scene')).toHaveAttribute('data-time', 'night');
    expect(screen.getAllByTestId('aq-fish').every((f) => f.getAttribute('data-facing') === 'front')).toBe(true);
    expect(screen.getByTestId('aq-food')).toHaveAttribute('data-left', '60');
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
    renderTank(30, 10, 'stopped', usage(100));
    expect(screen.getByTestId('aq-food')).toHaveAttribute('data-left', '0');
    expect(screen.getByTestId('aq-food-tag')).toHaveTextContent(/^out of food · back at /);
  });
});

describe('ChatBackground with the aquarium', () => {
  it('hands the scene the context, what Claude is doing and the 5-hour usage', () => {
    render(
      <LangProvider lang="en">
        <ChatBackground background={{ kind: 'scene', value: 'aquarium' }} contextPct={70} mood="waiting" usage={usage(20, 600)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('chat-background')).toHaveAttribute('data-background', 'scene:aquarium');
    const scene = screen.getByTestId('aquarium-scene');
    expect(scene).toHaveAttribute('data-stage', '2');
    expect(scene).toHaveAttribute('data-mood', 'waiting');
  });
});
