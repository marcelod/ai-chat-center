# Voice call mode (2026-12-22)

Backlog "Entrada por voz", step 2. Dictation (step 1, 0.11.13) sends a spoken message and the answer comes back as
text. Call mode is the second, separate button: a continuous spoken conversation with the session, like the voice
mode of the Claude app. The person speaks, the text is sent as a normal message, the reply is read aloud, and the app
listens again, without touching the screen each turn. The design proposal is frame P8 of the "AI Chat Center — telas
do app" artifact; this spec says where the build follows it and where it differs.

## Entering and leaving

- A call button right of the microphone, before Send, with a sound-wave icon (not a phone: it is not a phone call).
  Shown only where the browser has speech recognition (secure context) and `speechSynthesis`, and only for a
  conversation that passes the call data (ChatView always does). Disabled while the session is disconnected, during
  an upload or while a queued message is in edit.
- Starting a call turns dictation off; while the call lasts the box (and the microphone button) are hidden, so the
  two never run together. The draft stays as it was and comes back when the call ends.
- In the call the composer line becomes the **call bar**: a badge "Em chamada · 01:42" (elapsed time), the state, the
  words being heard in quotes, a mute toggle and a red **Encerrar**. While Claude speaks an **Interromper** button
  shows too, and a tap anywhere on the bar does the same. The keyboard hint under it becomes the call hint, quick
  replies are off. The End button takes the focus; **Esc** ends the call from anywhere on the page (a dialog that
  handles Esc itself is left alone).
- States: **Ouvindo…** (red, with moving bars, like dictation), **Microfone silenciado**, **Enviando…**, **Claude está
  trabalhando…** (amber, like the typing dots), **Claude falando…** (accent, with moving bars). Bars stand still with
  reduced motion; the label says the same thing.
- Colours come from the theme tokens (accent for the call, danger for listening and End, busy for working), not the
  proposal's purple, so the bar works in every theme (light, dark and the extra ones) and over a chat background
  (the footer keeps its solid surface). On a phone-width window the bar wraps: badge, state and buttons on the
  first line (buttons as icons), the words heard on a line of their own.

## Turn loop (`ui/src/useVoiceCall.ts`)

1. **Greeting.** "Pode falar." is read, then the microphone opens. It confirms the voice works and that the call is on.
2. **Listen.** `useSpeechRecognition` (continuous, interim results, the app language). The words show in the bar as
   they are spoken.
3. **Send on a pause.** A pause of `SEND_PAUSE_MS` (1.5 s) after final words sends them; words still marked interim
   that stop changing for `INTERIM_PAUSE_MS` (3.5 s) are sent too, and so are words heard when the browser ends
   recognition on its own. The text goes through the composer's `onSend`, the same path as a typed message (queued
   while the session is busy, delivered by the waiter). A refused send puts the text back in the box and ends the
   call with a notice.
4. **Wait for the turn.** The microphone is off. The loop reads the session the app already polls (`state`, queued
   app messages, `events`) and treats the turn as done when the session is idle, nothing of ours is queued, our
   message is in the transcript (a user event after the last event at send time) and either busy was seen after
   delivery or an assistant reply follows that user event (a short turn may go busy → idle between two polls). When
   the session was busy with an older turn at send time, busy only counts once our message is in the transcript, so
   the older turn's reply is never read for ours.
5. **Read the reply.** Only the last assistant text of the turn, cleaned (below). A turn with no text says so.
6. **Listen again.**

The microphone is never open while the app speaks (the speaker would be heard), so there is no voice barge-in:
interrupting is Interromper or a tap on the bar, which stops the reading and goes on at once (listening, or back to
waiting when what was read was the confirmation of an answered question).

**Mute** closes the microphone and stops the silence count; the call waits until it is unmuted. A reply that ends
while muted is still read; the call then waits muted.

## What is read (`ui/src/voiceText.ts`, `speakableReply`)

- Markdown is stripped: headings, bold/italic/strike, quotes, list markers (each item becomes a sentence), HTML tags.
- A fenced code block becomes "Há um bloco de código, veja na tela" (one phrase for blocks in a row); a table "Há uma
  tabela, veja na tela"; an image "uma imagem"; a bare URL "um link"; a link is read by its text; inline code by its
  content; a path with two folders or more by its file name only (`/home/x/src/Composer.tsx` → "Composer.tsx").
- Long replies: at most `MAX_READ_PARAGRAPHS` (5) paragraphs (list items count, headings do not) and about
  `MAX_READ_CHARS` (700) characters, then "O resto está na tela". One long first paragraph is cut at its last
  sentence that fits. We read the first part, not a summary: a summary would need a model call and could change
  what Claude said.
- `speechSynthesis` (`ui/src/speechSynthesis.ts`): the voice for the app language (`pt-BR` / `en-US`): same tag,
  then same language; among them the browser default, then a "Google" voice (Chrome's clearest), then the first;
  with none, the browser's default voice with the utterance `lang`. Text is spoken in pieces of about 220 characters
  at sentence ends (Chrome cuts long utterances after ~15 s). A watchdog moves on if the browser never reports the
  end (voices not loaded, tab in the background), and a speech error moves on too: the reply is on screen anyway.
- Voice and rate settings: left out of this round (defaults are fine; a setting can come after live use).

## Questions (AskUserQuestion)

Handled by voice when the app may answer questions (`answers on`, the session's `pendingQuestion`):

- The question is read with its options numbered ("Opção 1: …") and how to answer; then the app listens.
- `matchOptions` takes the answer by number (digits anywhere, or number words "um/primeira/two/second" in a short
  answer) or by label (the whole answer, a label said inside it as whole words, or the start of one label only),
  ignoring case and accents. A longer label wins over a shorter one inside it. A multiple-choice question takes
  every option said; a single choice with more than one match is no match.
- No match: "Não entendi a opção…" and it listens again; after `MAX_ANSWER_MISSES` (3) misses the call ends with
  "Responda a pergunta na tela". Several questions in one card are asked one after the other and answered together.
- After answering, "Respondido: …" is read and the loop goes back to waiting for the turn.
- A question answered on screen meanwhile is dropped from the call. "Other" (free text) is not offered by voice.

This goes beyond the proposal's "a question ends the call", as the brief asked: the answer is short, the options are
few, and matching by number is reliable even when the recognition gets a label wrong.

## Ending by itself

The call ends, with a short sentence read and the same line under the bar in the composer (it goes away when the
person types or starts another call):

- the session disconnects;
- something needs the screen: a permission prompt, an input dialog, a question the app cannot answer (`answers off`
  or a terminal question);
- the hub refuses a spoken message (the text goes back to the box);
- a question gets no match three times;
- microphone errors: blocked, no microphone, network, other;
- silence: listening `NO_SPEECH_MS` (12 s) without a word, or the browser ending with no speech, counts as a silent
  listen; the first says "Não ouvi nada. Pode falar.", the second (`MAX_SILENT_LISTENS`) ends the call politely.

Switching conversation unmounts the composer (it is keyed by session): the call stops silently (another
conversation is on screen). A queued message opened for editing also ends it.

## Code

- `useSpeechRecognition` gains `onEnd(error)` (called when recognition ends on its own or after `stop`, never after
  `cancel`); dictation does not use it.
- `useVoiceCall` holds the loop; `CallBar` draws it; `Composer` gets a `voice` prop (`session`: state, waiting kind,
  pending question, queued count, events; `onAnswer`) from ChatView.
- Tests: `voiceText.test.ts` (cleaner, matching, voice choice, chunks), `useVoiceCall.test.tsx` (the loop with
  `FakeRecognition` and `FakeSynth` from `speechMock.ts`), Composer tests for the button, the bar, Esc, interrupt,
  dictation off, unmount and the end notice.

## Privacy

In Chrome, recognition sends the audio to Google; reading aloud uses the system's or the browser's voices (Chrome's
"Google" voices are online too). Both READMEs say so in "Privacy and trust".
