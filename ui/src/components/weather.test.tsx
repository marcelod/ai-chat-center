import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { balloonColor, balloonFill, CLOUD_SPOTS, cloudSpot, isDaytime, SUN, weatherStage } from './weather';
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

  it('a calm view: the balloon without a flame or colour, no birds, flag, broom or snow', () => {
    render(<WeatherScene view={v(10)} now={() => at(10)} />);
    const balloon = screen.getByTestId('weather-balloon');
    expect(balloon).toHaveAttribute('data-scale', '1');
    expect(balloon).not.toHaveAttribute('data-fill');
    expect(balloon).not.toHaveAttribute('data-color');
    for (const id of ['scene-agent', 'weather-flame', 'weather-flag', 'weather-balloon-fill', 'scene-sweep', 'scene-cold', 'scene-snow', 'scene-reset-tag']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });

  it('the balloon is drawn small for Haiku and as Opus for Fable', () => {
    const { rerender } = render(<WeatherScene view={v(10, { model: 'haiku' })} now={() => at(10)} />);
    expect(screen.getByTestId('weather-balloon')).toHaveAttribute('data-scale', '0.72');
    rerender(<WeatherScene view={v(10, { model: 'fable' })} now={() => at(10)} />);
    expect(screen.getByTestId('weather-balloon')).toHaveAttribute('data-scale', '1.35');
  });

  it('the 5-hour usage fills the balloon from the bottom up to the usage: green, then yellow from 50%, red from 85%', () => {
    const fillOf = (stage: SceneStage, used: number) => {
      const { unmount } = render(<WeatherScene view={v(10, { usage: { ...part(stage), used } })} now={() => at(10)} />);
      const balloon = screen.getByTestId('weather-balloon');
      const out = [balloon.getAttribute('data-fill'), balloon.getAttribute('data-color'), screen.getByTestId('weather-balloon-fill').getAttribute('height')];
      unmount();
      return out;
    };
    expect(fillOf(1, 40)).toEqual(['0.40', 'green', '18.80']);
    expect(fillOf(2, 60)).toEqual(['0.60', 'yellow', '28.20']);
    expect(fillOf(3, 90)).toEqual(['0.90', 'red', '42.30']);
    expect(fillOf(4, 100)).toEqual(['1.00', 'red', '47.00']);
  });

  it('no usage yet (0%): the balloon has its colour but nothing filled', () => {
    render(<WeatherScene view={v(10, { usage: { ...part(0), used: 0 } })} now={() => at(10)} />);
    expect(screen.getByTestId('weather-balloon')).toHaveAttribute('data-fill', '0.00');
    expect(screen.queryByTestId('weather-balloon-fill')).not.toBeInTheDocument();
  });

  it('at the limit a tag says when the window starts again', () => {
    const { unmount } = render(<WeatherScene view={v(10, { usage: part(3) })} now={() => at(10)} />);
    expect(screen.queryByTestId('scene-reset-tag')).not.toBeInTheDocument();
    unmount();
    render(
      <LangProvider lang="en">
        <WeatherScene view={v(10, { usage: part(4) })} now={() => at(10)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('scene-reset-tag')).toHaveTextContent(/^at the limit · back at /);
  });

  it('a cold cache dims the sky and snows', () => {
    render(<WeatherScene view={v(10, { cold: true })} now={() => at(10)} />);
    expect(screen.getByTestId('scene-cold')).toBeInTheDocument();
    expect(screen.getByTestId('scene-snow')).toBeInTheDocument();
  });
});

describe('weather sky', () => {
  it('the sun still shines in full when it is cloudy, with the first cloud moved off it, and hides from the rain', () => {
    expect(SUN.slice(0, 3)).toEqual([1, 1, 0]);
    expect(cloudSpot(0, 1)).not.toEqual(CLOUD_SPOTS[0]);
    expect(cloudSpot(0, 2)).toEqual(CLOUD_SPOTS[0]);
    expect(cloudSpot(1, 1)).toEqual(CLOUD_SPOTS[1]);
    const { rerender } = render(<WeatherScene view={v(50)} now={() => at(10)} />);
    expect(screen.getByTestId('weather-sun')).toHaveStyle({ opacity: '1' });
    rerender(<WeatherScene view={v(70)} now={() => at(10)} />);
    expect(screen.getByTestId('weather-sun')).toHaveStyle({ opacity: '0' });
  });

  it('balloon colour and fill helpers', () => {
    expect([0, 1, 2, 3, 4].map((s) => balloonColor(s as SceneStage))).toEqual(['green', 'green', 'yellow', 'red', 'red']);
    expect(balloonFill(-5)).toBe(0);
    expect(balloonFill(130)).toBe(1);
  });
});
