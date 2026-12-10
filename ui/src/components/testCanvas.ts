// Test helpers for the canvas scenes: jsdom has no canvas, so getContext gets a stub whose methods are vi.fn(),
// the canvas a size, and requestAnimationFrame and matchMedia can be controlled.

import { vi } from 'vitest';

export type CanvasStub = Record<string, ReturnType<typeof vi.fn>> & { calls: () => number };

/** A 2D context whose every method is a vi.fn() (gradients and text metrics answer with stubs too). */
export function canvasStub(): CanvasStub {
  const fns: Record<string, ReturnType<typeof vi.fn>> = {};
  const props: Record<string | symbol, unknown> = {};
  const special: Record<string, () => unknown> = {
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    measureText: () => ({ width: 40 }),
  };
  const target = {} as CanvasStub;
  return new Proxy(target, {
    get(_, key) {
      if (key === 'calls') return () => Object.values(fns).reduce((n, f) => n + f.mock.calls.length, 0);
      if (typeof key === 'symbol') return undefined;
      if (key in props) return props[key];
      if (!fns[key]) fns[key] = vi.fn(special[key] ?? (() => undefined));
      return fns[key];
    },
    set(_, key, value) {
      props[key] = value;
      return true;
    },
  });
}

/** Installs the canvas stub (or null contexts), an 800 × 500 box, and returns the stubs made. Call the returned restore after. */
export function installCanvas({ nullContext = false } = {}): { contexts: CanvasStub[]; restore: () => void } {
  const contexts: CanvasStub[] = [];
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => {
    if (nullContext) return null;
    const c = canvasStub();
    contexts.push(c);
    return c;
  }) as unknown as HTMLCanvasElement['getContext']);
  const w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const h = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 500 });
  return {
    contexts,
    restore: () => {
      getContext.mockRestore();
      if (w) Object.defineProperty(HTMLElement.prototype, 'clientWidth', w);
      if (h) Object.defineProperty(HTMLElement.prototype, 'clientHeight', h);
    },
  };
}

/** prefers-reduced-motion answers `reduced`; returns a restore function. */
export function mockReducedMotion(reduced: boolean): () => void {
  const prev = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes('reduce'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = prev;
  };
}

/** document.hidden answers `hidden`; returns a restore function. */
export function mockHidden(hidden: boolean): () => void {
  const prev = Object.getOwnPropertyDescriptor(document, 'hidden');
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  return () => {
    if (prev) Object.defineProperty(document, 'hidden', prev);
    else delete (document as unknown as { hidden?: boolean }).hidden;
  };
}
