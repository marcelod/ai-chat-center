/**
 * Reading aloud with the browser's `speechSynthesis` (call mode, spec 2026-12-22-voice-call-mode). The voice is one
 * of the system's or the browser's own voices for the app language; nothing here talks to the hub.
 */

/** The browser can read text aloud. */
export const ttsSupported = (): boolean =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

/**
 * The voice for a BCP 47 tag (`pt-BR`, `en-US`): the same tag first, then the same language (`pt-PT` for `pt-BR`).
 * Among those, the browser's default, then a Google voice (Chrome's are the clearest), then the first. Undefined
 * when none fits: the browser then reads with its default voice and the utterance's `lang`.
 */
export function pickVoice(voices: readonly SpeechSynthesisVoice[], tag: string): SpeechSynthesisVoice | undefined {
  const norm = (l: string) => l.replace('_', '-').toLowerCase();
  const want = norm(tag);
  const base = want.split('-')[0];
  const rank = (list: SpeechSynthesisVoice[]) => list.find((v) => v.default) ?? list.find((v) => /google/i.test(v.name)) ?? list[0];
  const exact = voices.filter((v) => norm(v.lang) === want);
  if (exact.length) return rank(exact);
  const same = voices.filter((v) => norm(v.lang).split('-')[0] === base);
  return same.length ? rank(same) : undefined;
}

/**
 * Splits a text into pieces of at most `max` characters at sentence ends (then at commas, then at spaces): Chrome
 * stops a long utterance after about 15 seconds, so each piece is spoken as its own utterance.
 */
export function chunkText(text: string, max = 220): string[] {
  const out: string[] = [];
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]*\s*/g) ?? [];
  let cur = '';
  const push = (s: string) => {
    const piece = s.trim();
    if (piece) out.push(piece);
  };
  for (const raw of sentences) {
    let s = raw;
    while (s.length > max) {
      const cut = Math.max(s.lastIndexOf(', ', max), s.lastIndexOf(' ', max));
      const at = cut > max / 3 ? cut + 1 : max;
      if (cur) {
        push(cur);
        cur = '';
      }
      push(s.slice(0, at));
      s = s.slice(at);
    }
    if ((cur + s).length > max) {
      push(cur);
      cur = s;
    } else cur += s;
  }
  push(cur);
  return out;
}

export type Speech = {
  /** Resolves true once everything was read, false when cancelled or when the browser failed to read it. */
  done: Promise<boolean>;
  cancel: () => void;
};

/** Reads `text` aloud in `tag`'s language. Whatever was being read before is cancelled first. */
export function speak(text: string, tag: string, rate = 1): Speech {
  const synth = window.speechSynthesis;
  synth.cancel();
  const pieces = chunkText(text);
  let cancelled = false;
  let finish: (ok: boolean) => void = () => {};
  const done = new Promise<boolean>((resolve) => (finish = resolve));
  // Chrome sometimes never fires `end` (voices not loaded yet, the tab in the background): give up after about
  // twice the time the text takes to read, so the call does not hang.
  const watchdog = setTimeout(() => finish(true), Math.max(8000, (text.length / 7) * 1000));
  void done.then(() => clearTimeout(watchdog));
  if (pieces.length === 0) {
    finish(true);
    return { done, cancel: () => {} };
  }
  const voice = pickVoice(synth.getVoices(), tag);
  pieces.forEach((piece, i) => {
    const u = new SpeechSynthesisUtterance(piece);
    u.lang = voice?.lang ?? tag;
    if (voice) u.voice = voice;
    u.rate = rate;
    if (i === pieces.length - 1) u.onend = () => finish(!cancelled);
    u.onerror = () => {
      if (!cancelled) {
        cancelled = true;
        synth.cancel();
      }
      finish(false);
    };
    synth.speak(u);
  });
  return {
    done,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      synth.cancel();
      finish(false);
    },
  };
}

/** Chrome fills the voice list after the page loads: asking once early makes it ready by the first reply. */
export function warmVoices(): void {
  if (ttsSupported()) window.speechSynthesis.getVoices();
}
