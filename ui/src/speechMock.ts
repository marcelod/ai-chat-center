import { vi } from 'vitest';
import type { Recognition } from './useSpeechRecognition';

/** A stand-in for the browser's SpeechRecognition, for tests: drive it with `say`, `fail` and `end`. */
export class FakeRecognition implements Recognition {
  static instances: FakeRecognition[] = [];
  static get last(): FakeRecognition {
    const r = FakeRecognition.instances.at(-1);
    if (!r) throw new Error('no recognition started');
    return r;
  }
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  started = false;
  stopped = false;
  aborted = false;
  onresult: Recognition['onresult'] = null;
  onerror: Recognition['onerror'] = null;
  onend: Recognition['onend'] = null;
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.aborted = true;
  }
  /** Delivers every segment heard so far; `[text, true]` is final. */
  say(...segments: [string, boolean][]) {
    const results = segments.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }));
    this.onresult?.({ results });
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
  end() {
    this.onend?.();
  }
}

/** Installs FakeRecognition as `webkitSpeechRecognition` in a secure context; returns the undo. */
export function installSpeech({ secure = true }: { secure?: boolean } = {}) {
  FakeRecognition.instances = [];
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
  vi.stubGlobal('isSecureContext', secure);
  return () => vi.unstubAllGlobals();
}
