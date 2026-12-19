import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDaytime, weatherStage } from './weather';
import { WeatherScene } from './WeatherScene';
import { sceneStage, sceneView, usageLevel, USED_AT_STAGE, type SceneStage, type SceneView } from './scene';
import { LangProvider } from '../i18n';

const v = (pct: number, over: Partial<SceneView> = {}) => sceneView({ stage: sceneStage(pct), ...over });
const part = (stage: SceneStage) => ({ stage, used: USED_AT_STAGE[stage], level: usageLevel(stage), resetsAt: '2026-12-07T15:00:00.000Z' });

const at = (h: number) => new Date(2026, 11, 7, h, 30);

describe('weather stage', () => {
  it('is clear below 45%, cloudy from 45, light rain from 65, heavy rain from 80 and a storm from 90', () => {
    const cases: [number | undefined, number][] = [
      [undefined, 0],
      [0, 0],
      [44, 0],
      [45, 1],
      [64, 1],
      [65, 2],
      [79, 2],
      [80, 3],
      [89, 3],
      [90, 4],
      [100, 4],
      [Number.NaN, 0],
    ];
    for (const [pct, stage] of cases) expect(weatherStage(pct)).toBe(stage);
  });

  it('day runs from 6:00 to 17:59 on the clock', () => {
    expect(isDaytime(at(5))).toBe(false);
    expect(isDaytime(at(6))).toBe(true);
    expect(isDaytime(at(17))).toBe(true);
    expect(isDaytime(at(18))).toBe(false);
    expect(isDaytime(at(0))).toBe(false);
  });
});

describe('WeatherScene', () => {
  afterEach(() => vi.useRealTimers());

  it('a clear day has no clouds, rain or lightning', () => {
    render(<WeatherScene view={v(10)} now={() => at(10)} />);
    const scene = screen.getByTestId('weather-scene');
    expect(scene).toHaveAttribute('data-stage', '0');
    expect(scene).toHaveAttribute('data-time', 'day');
    expect(screen.queryAllByTestId('weather-cloud')).toHaveLength(0);
    expect(screen.queryAllByTestId('weather-drop')).toHaveLength(0);
    expect(screen.queryByTestId('weather-lightning')).not.toBeInTheDocument();
  });

  it('clouds come first, then rain that gets heavier, then lightning', () => {
    const now = () => at(10);
    const { rerender } = render(<WeatherScene view={v(50)} now={now} />);
    const clouds = () => screen.queryAllByTestId('weather-cloud').length;
    const drops = () => screen.queryAllByTestId('weather-drop').length;
    expect(clouds()).toBeGreaterThan(0);
    expect(drops()).toBe(0);
    rerender(<WeatherScene view={v(70)} now={now} />);
    const light = drops();
    expect(light).toBeGreaterThan(0);
    rerender(<WeatherScene view={v(85)} now={now} />);
    expect(drops()).toBeGreaterThan(light);
    expect(screen.queryByTestId('weather-lightning')).not.toBeInTheDocument();
    rerender(<WeatherScene view={v(95)} now={now} />);
    expect(screen.getByTestId('weather-lightning')).toBeInTheDocument();
  });

  it('follows the clock: night at 22:00, and day again once the clock passes 6:00', () => {
    vi.useFakeTimers();
    let hour = 5;
    render(<WeatherScene view={v(0)} now={() => at(hour)} />);
    expect(screen.getByTestId('weather-scene')).toHaveAttribute('data-time', 'night');
    hour = 6;
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId('weather-scene')).toHaveAttribute('data-time', 'day');
  });

  it('pauses while the page is hidden', () => {
    render(<WeatherScene view={v(70)} now={() => at(10)} />);
    const scene = screen.getByTestId('weather-scene');
    expect(scene).not.toHaveAttribute('data-paused');
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(scene).toHaveAttribute('data-paused', 'true');
    hidden.mockRestore();
  });
});

describe('WeatherScene signals', () => {
  it('a bird per agent, the balloon sized by the model with a flame on high effort, a flag while waiting, the broom', () => {
    render(<WeatherScene view={v(10, { agents: 4, model: 'opus', effortHigh: true, waiting: true, compacting: true })} now={() => at(10)} />);
    expect(screen.getAllByTestId('scene-agent')).toHaveLength(4);
    expect(screen.getByTestId('weather-balloon')).toHaveAttribute('data-scale', '1.35');
    expect(screen.getByTestId('weather-flame')).toBeInTheDocument();
    expect(screen.getByTestId('weather-flag')).toBeInTheDocument();
    expect(screen.getByTestId('scene-sweep')).toHaveAttribute('data-kind', 'broom');
  });

  it('a calm view: the balloon without a flame, no birds, flag, thermometer or broom', () => {
    render(<WeatherScene view={v(10)} now={() => at(10)} />);
    expect(screen.getByTestId('weather-balloon')).toHaveAttribute('data-scale', '1');
    for (const id of ['scene-agent', 'weather-flame', 'weather-flag', 'weather-thermometer', 'scene-sweep']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });

  it('the thermometer follows the usage stage and bursts at the limit, saying when the window starts again', () => {
    const { unmount } = render(<WeatherScene view={v(10, { usage: part(2) })} now={() => at(10)} />);
    expect(screen.getByTestId('weather-thermometer')).toHaveAttribute('data-stage', '2');
    expect(screen.queryByTestId('scene-reset-tag')).not.toBeInTheDocument();
    unmount();
    render(
      <LangProvider lang="en">
        <WeatherScene view={v(10, { usage: part(4) })} now={() => at(10)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('scene-reset-tag')).toHaveTextContent(/^at the limit · back at /);
  });
});
