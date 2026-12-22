# Voice dictation in the composer (2026-12-21)

Backlog "Entrada por voz", step 1. The author wants two separate buttons: **dictation** (speak, the text is sent as
a normal message, Claude answers in text) and later **call mode** (continuous spoken conversation, answers read
aloud). This round builds dictation only.

## Behaviour

- A microphone button between the message box and Send. Tap to listen, tap again to stop.
- While listening: the button is filled with the danger colour and pulses (no pulse with reduced motion), the box
  gets a danger border and ring, a status line above it says "Listening…" with how to send or stop, and the
  placeholder says "Speak now…". The box is read-only, so typing and recognition never fight over it.
- Recognised words (interim included) appear in the box as they are spoken, after what was already typed (one
  space between).
- **Send or Enter while listening** stops and sends what the box shows at once (the pending recognition is
  aborted, so the interim words are what is sent). Ctrl+Enter still means "send now".
- **The microphone button or Esc** stops listening and leaves the text in the box, focused, to edit. The last
  words that arrive after stop still land, unless the person already changed the box.
- Silence never sends. Recognition runs with `continuous = true`; when the browser ends it on its own (long
  silence, `no-speech`), the text stays and a short message says nothing was heard.
- The language follows the app (`pt-BR`, otherwise `en-US`).
- The microphone turns off when the session disconnects, a question blocks the box, an upload starts, a queued
  message is edited, or the conversation is left (unmount). Quick replies and the next-message suggestion are off
  while listening.
- Errors (`not-allowed`, `no-speech`, `audio-capture`, `network`, anything else) become one friendly line under
  `ui.composer.voice.error.*`; it goes away on the next start or when the person types.
- Hidden where the browser has no `SpeechRecognition`/`webkitSpeechRecognition` or the page is not a secure
  context. The app is served on 127.0.0.1, which browsers treat as secure.

## Code

- `ui/src/useSpeechRecognition.ts`: the reusable hook (`start`, `stop`, `cancel`, `listening`, `error`,
  `supported`) that reports the whole transcript so far through `onTranscript(text, final)`. Call mode can reuse it.
- `Composer.tsx` keeps the text typed before dictation (`speechBase`) and the last text it wrote (`spoken`).
- `ui/src/speechMock.ts`: a fake recognition for tests.

## Privacy

In Chrome the Web Speech API sends the audio to Google's servers. Both READMEs say so in "Privacy and trust".
