import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDaytime, weatherStage } from './weather';
import { WeatherScene } from './WeatherScene';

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
    render(<WeatherScene pct={10} now={() => at(10)} />);
    const scene = screen.getByTestId('weather-scene');
    expect(scene).toHaveAttribute('data-stage', '0');
    expect(scene).toHaveAttribute('data-time', 'day');
    expect(screen.queryAllByTestId('weather-cloud')).toHaveLength(0);
    expect(screen.queryAllByTestId('weather-drop')).toHaveLength(0);
    expect(screen.queryByTestId('weather-lightning')).not.toBeInTheDocument();
  });

  it('clouds come first, then rain that gets heavier, then lightning', () => {
    const now = () => at(10);
    const { rerender } = render(<WeatherScene pct={50} now={now} />);
    const clouds = () => screen.queryAllByTestId('weather-cloud').length;
    const drops = () => screen.queryAllByTestId('weather-drop').length;
    expect(clouds()).toBeGreaterThan(0);
    expect(drops()).toBe(0);
    rerender(<WeatherScene pct={70} now={now} />);
    const light = drops();
    expect(light).toBeGreaterThan(0);
    rerender(<WeatherScene pct={85} now={now} />);
    expect(drops()).toBeGreaterThan(light);
    expect(screen.queryByTestId('weather-lightning')).not.toBeInTheDocument();
    rerender(<WeatherScene pct={95} now={now} />);
    expect(screen.getByTestId('weather-lightning')).toBeInTheDocument();
  });

  it('follows the clock: night at 22:00, and day again once the clock passes 6:00', () => {
    vi.useFakeTimers();
    let hour = 5;
    render(<WeatherScene pct={0} now={() => at(hour)} />);
    expect(screen.getByTestId('weather-scene')).toHaveAttribute('data-time', 'night');
    hour = 6;
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId('weather-scene')).toHaveAttribute('data-time', 'day');
  });

  it('pauses while the page is hidden', () => {
    render(<WeatherScene pct={70} now={() => at(10)} />);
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
