import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Usage } from '@shared/types';
import { LangProvider, translate } from '../i18n';
import { UsageMeter, timeLeft, pacePct, fiveHourPace, sevenDayPace, fillClass, FIVE_HOURS, SEVEN_DAYS } from './UsageMeter';

const NOW = Date.parse('2026-11-24T12:00:00Z');
const at = (mins: number) => new Date(NOW + mins * 60_000).toISOString();
const usage = (o: Partial<Usage> = {}): Usage => ({
  fiveHour: { usedPercentage: 37.4, resetsAt: at(158) },
  updatedAt: at(-1),
  ...o,
});
const show = (u?: Usage, collapsed = false) =>
  render(<LangProvider lang="en"><UsageMeter usage={u} collapsed={collapsed} /></LangProvider>);

afterEach(() => vi.useRealTimers());

describe('timeLeft', () => {
  const t = (k: string, v?: Record<string, string | number>) => translate('en', k, v);
  it('formats hours and minutes, minutes alone, and null once passed', () => {
    expect(timeLeft(at(158), t, NOW)).toBe('2h38');
    expect(timeLeft(at(45), t, NOW)).toBe('45 min');
    expect(timeLeft(at(60), t, NOW)).toBe('1h00');
    expect(timeLeft(at(0), t, NOW)).toBeNull();
    expect(timeLeft(at(-5), t, NOW)).toBeNull();
  });
});

describe('pace', () => {
  const en = (k: string, v?: Record<string, string | number>) => translate('en', k, v);
  const pt = (k: string, v?: Record<string, string | number>) => translate('pt-BR', k, v);
  const w = (minsLeft: number) => ({ usedPercentage: 10, resetsAt: at(minsLeft) });

  it('places the mark at the time elapsed in the window, clamped to 0–100%', () => {
    expect(pacePct(w(192), FIVE_HOURS, NOW)).toBeCloseTo(36); // 3h12 left: 1h48 of 5 h
    expect(pacePct(w(4.5 * 1440), SEVEN_DAYS, NOW)).toBeCloseTo((2.5 / 7) * 100);
    expect(pacePct(w(400), FIVE_HOURS, NOW)).toBe(0);
    expect(pacePct(w(-3), FIVE_HOURS, NOW)).toBeNull();
  });
  it('captions the 5-hour window in hours and minutes, minutes alone under an hour', () => {
    expect(fiveHourPace(w(192), en, NOW)).toBe('Now: 1 h 48 min of 5 h');
    expect(fiveHourPace(w(275), en, NOW)).toBe('Now: 25 min of 5 h');
    expect(fiveHourPace(w(180), en, NOW)).toBe('Now: 2 h of 5 h');
    expect(fiveHourPace(w(192), pt, NOW)).toBe('Agora: 1 h 48 min de 5 h');
    expect(fiveHourPace(w(275), pt, NOW)).toBe('Agora: 25 min de 5 h');
    expect(fiveHourPace(w(-3), en, NOW)).toBeNull();
  });
  it('captions the week by day, 1 to 7', () => {
    expect(sevenDayPace(w(4.5 * 1440), en, NOW)).toBe('Now: day 3 of 7');
    expect(sevenDayPace(w(4.5 * 1440), pt, NOW)).toBe('Agora: dia 3 de 7');
    expect(sevenDayPace(w(7 * 1440), en, NOW)).toBe('Now: day 1 of 7');
    expect(sevenDayPace(w(1), en, NOW)).toBe('Now: day 7 of 7');
    expect(sevenDayPace(w(-1), en, NOW)).toBeNull();
  });
  it('the fill turns amber above the pace, stays the accent below, and the 80% warning wins', () => {
    expect(fillClass(40, 36)).toBe('bg-busy');
    expect(fillClass(30, 36)).toBe('bg-accent');
    expect(fillClass(36, 36)).toBe('bg-accent');
    expect(fillClass(85, 36)).toBe('bg-waiting');
    expect(fillClass(40, null)).toBe('bg-accent');
  });
});

describe('UsageMeter', () => {
  it('draws the pace mark on both bars with theme tokens, and captions it in the details', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ fiveHour: { usedPercentage: 20, resetsAt: at(192) }, sevenDay: { usedPercentage: 12, resetsAt: at(4.5 * 1440) } }));
    const [tick] = screen.getAllByTestId('usage-pace');
    expect(tick).toHaveClass('bg-ink', 'ring-surface');
    expect(tick.style.left).toBe('36%');
    expect(tick.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('button')).not.toHaveTextContent('Now');
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getAllByTestId('usage-pace')).toHaveLength(3);
    const captions = screen.getAllByTestId('usage-pace-caption');
    expect(captions.map((c) => c.textContent)).toEqual(['Now: 1 h 48 min of 5 h', 'Now: day 3 of 7']);
    for (const fill of screen.getAllByTestId('usage-fill')) expect(fill).toHaveClass('bg-accent');
  });
  it('above the pace the fill turns amber, the details say so quietly and the summary mentions it', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ fiveHour: { usedPercentage: 50, resetsAt: at(192) }, sevenDay: { usedPercentage: 20, resetsAt: at(4.5 * 1440) } }));
    const button = screen.getByRole('button', { name: '5-hour usage: 50% · resets in 3h12 · above pace' });
    expect(screen.getByTestId('usage-fill')).toHaveClass('bg-busy');
    expect(screen.getByTestId('usage-pct')).toHaveClass('text-ink');
    await userEvent.click(button);
    const [five, week] = screen.getAllByTestId('usage-pace-caption');
    expect(five).toHaveTextContent('Now: 1 h 48 min of 5 h · above pace');
    expect(week).toHaveTextContent(/^Now: day 3 of 7$/);
    const fills = screen.getAllByTestId('usage-fill');
    expect(fills[2]).toHaveClass('bg-accent');
  });
  it('from 80% the warning colour wins over the pace', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ fiveHour: { usedPercentage: 85, resetsAt: at(240) } }));
    expect(screen.getByTestId('usage-fill')).toHaveClass('bg-waiting');
  });
  it('a restarted window has no pace mark and no caption', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ fiveHour: { usedPercentage: 90, resetsAt: at(-3) }, sevenDay: { usedPercentage: 30, resetsAt: at(-1) } }));
    expect(screen.queryByTestId('usage-pace')).toBeNull();
    await userEvent.click(screen.getByRole('button'));
    expect(screen.queryByTestId('usage-pace')).toBeNull();
    expect(screen.queryByTestId('usage-pace-caption')).toBeNull();
  });
  it('detached numbers keep the pace mark: it comes from the clock', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ detached: true }));
    expect(screen.getByTestId('usage-pace')).toBeInTheDocument();
  });

  it('shows nothing without usage', () => {
    const { container } = show(undefined);
    expect(container).toBeEmptyDOMElement();
  });
  it('shows the percentage and the time left; a click opens the details with the 7-day window', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ sevenDay: { usedPercentage: 12, resetsAt: at(3 * 1440) } }));
    const button = screen.getByRole('button', { name: '5-hour usage: 37% · resets in 2h38' });
    expect(screen.getByTestId('usage-pct')).toHaveTextContent('37%');
    expect(button).toHaveTextContent('resets in 2h38');
    await userEvent.click(button);
    const dialog = screen.getByRole('dialog', { name: '5-hour usage' });
    expect(dialog).toHaveTextContent('37% used');
    expect(dialog).toHaveTextContent('(in 2h38)');
    expect(dialog).toHaveTextContent('7-day window');
    expect(dialog).toHaveTextContent('12% used');
  });
  it('three lines that never wrap: the name and the percentage, the bar, then the reset time', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage());
    const lines = screen.getByTestId('usage-lines');
    const [top, , bottom] = [...lines.children] as HTMLElement[];
    expect(top).toHaveClass('whitespace-nowrap');
    expect(top).toHaveTextContent('5-hour usage37%');
    expect(bottom).toHaveClass('whitespace-nowrap', 'truncate');
    expect(bottom).toHaveTextContent('resets in 2h38');
    expect(screen.getByTestId('usage-pct')).toHaveClass('text-ink');
  });
  it('from 80% the percentage turns the warning colour, as the bar', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ fiveHour: { usedPercentage: 85, resetsAt: at(30) } }));
    expect(screen.getByTestId('usage-pct')).toHaveClass('text-waiting-text');
    expect(screen.getByTestId('usage-lines')).toHaveTextContent('resets in 30 min');
  });
  it('restarted and detached say so on the third line', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const r = show(usage({ fiveHour: { usedPercentage: 90, resetsAt: at(-3) } }));
    expect(screen.getByTestId('usage-pct')).toHaveTextContent('0%');
    expect(screen.getByTestId('usage-lines')).toHaveTextContent('Window restarted');
    r.unmount();
    show(usage({ detached: true }));
    expect(screen.getByTestId('usage-lines')).toHaveTextContent('Not updating');
  });
  it('a window past its reset shows as restarted', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ fiveHour: { usedPercentage: 90, resetsAt: at(-3) } }));
    expect(screen.getByRole('button', { name: '5-hour usage: Window restarted' })).toBeInTheDocument();
  });
  it('a detached status line says the numbers stopped updating, and how to fix it', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage({ detached: true }));
    const button = screen.getByRole('button', { name: '5-hour usage: Not updating' });
    await userEvent.click(button);
    expect(screen.getByText(/Type \/ai-chat-center:cc usage on in a session/)).toBeInTheDocument();
  });
  it('collapsed: only the percentage, the summary in the title', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    show(usage(), true);
    const b = screen.getByRole('button');
    expect(b).toHaveTextContent(/^37%$/);
    expect(b).toHaveAttribute('title', '5-hour usage: 37% · resets in 2h38');
  });
});
