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

/** A stand-in for SpeechSynthesisUtterance. */
export class FakeUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

/** A stand-in for window.speechSynthesis: `finish` reads everything queued to the end. */
export class FakeSynth {
  queue: FakeUtterance[] = [];
  /** Every text ever given to speak, in order. */
  spoken: string[] = [];
  cancels = 0;
  voices: { name: string; lang: string; default: boolean; localService: boolean }[] = [];
  getVoices() {
    return this.voices;
  }
  speak(u: FakeUtterance) {
    this.queue.push(u);
    this.spoken.push(u.text);
  }
  cancel() {
    this.cancels++;
    this.queue = [];
  }
  /** What the current speech says (every queued piece joined). */
  get saying(): string {
    return this.queue.map((u) => u.text).join(' ');
  }
  finish() {
    const q = this.queue;
    this.queue = [];
    q.forEach((u) => u.onend?.());
  }
}

/** Installs FakeSynth as `speechSynthesis` (with FakeUtterance); returns it. Undone by vi.unstubAllGlobals. */
export function installSynth(): FakeSynth {
  const synth = new FakeSynth();
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return synth;
}
