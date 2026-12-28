# Release checklist

> **Nota (pt-BR):** Rode este roteiro antes de enviar (push) uma versão nova para a `main`: com o CI verde, a tag e a Release públicas saem sozinhas. A verificação 2 é manual e gasta tokens: ela confirma, numa sessão real com o modelo padrão atual, que o Claude ainda age sobre uma mensagem do app. Se o resultado for `REFUSED`, não faça o push.

## 1. Automated

- CI green: `test`, `dist` and `runtime-smoke` (runtime and flow smoke) on Ubuntu and Windows. It runs after the push and the Release waits for it (section 5), so do everything else here before the push. `macos-test` and `macos-smoke` run too, but the Release does not wait for them.
- `claude plugin validate plugin` and `claude plugin validate .` pass.

## 2. A keyed app message is acted on (manual, live)

Claude Code labels the waiter's output as a system notification ("not user input"). The `/cc` command asks Claude to treat keyed blocks from the AI Chat Center hook as typed by the user. That relies on model behavior, so check it on every release with the **current default model** (do not pass `--model`; never type `/model` in a driven session, it rewrites `~/.claude/settings.json`).

Use an isolated state folder and port, and a fresh project folder:

```sh
export AI_CHAT_CENTER_HOME="$(mktemp -d)/home" AI_CHAT_CENTER_PORT=7790 CLAUDE_CODE_FORCE_SESSION_PERSISTENCE=1
P="$(mktemp -d)"; S="$(mktemp -d)"
node scripts/e2e/drive-session.mjs run --dir "$P" --state "$S" --max-secs 600 -- --plugin-dir "$PWD/plugin" &
node scripts/e2e/drive-session.mjs screen --state "$S"            # trust the folder if asked:
node scripts/e2e/drive-session.mjs send --state "$S" '\e[B' '\r'
node scripts/e2e/drive-session.mjs send --state "$S" '/cc' '\r'
node scripts/e2e/drive-session.mjs wait --state "$S" --text 'AI Chat Center is ready'
node scripts/e2e/drive-session.mjs app --state "$S" --home "$AI_CHAT_CENTER_HOME" --port 7790
```

- `ACTED <word>` (exit 0): pass.
- `REFUSED <word>` (exit 2): the message was delivered but the model declined it. Release blocker: record the Claude Code version, the model and the screen (`screen --state "$S"`), and do not publish.
- `UNDELIVERED <word>` (exit 1): delivery itself failed; see `$AI_CHAT_CENTER_HOME/logs/waiter.log`.

Clean up: stop the driver (`kill %1`), stop the hub (delete `$AI_CHAT_CENTER_HOME/hub.json` and it exits within a minute, or kill its pid after checking that its command line contains `hub.mjs`), and check that no `waiter.mjs`, `hub.mjs` or `claude --plugin-dir` process is left.

Record the result (Claude Code version, model, verdict) in [e2e-results.md](e2e-results.md).

## 3. App window (manual, Linux)

For any release that changes `/cc window on|off`, the pairing code or the browser launch, check once on Linux with Chrome or Chromium installed (same isolated `AI_CHAT_CENTER_HOME`/`AI_CHAT_CENTER_PORT` as above):

- `/ai-chat-center:cc window on` confirms the setting and does not say that no browser was found.
- `/cc` connects, shows the link as usual and opens a new `--app` window (no tabs, no address bar) that loads the app without asking for the link.
- While the window is open, `ps -eo args | grep -- --app=` shows `#pair=<code>`, never `#token=`; opening that same `#pair=` URL again (or after 60 seconds) does not log in.
- Another account cannot trade the code (Linux, not WSL): with an isolated hub, take a fresh code (from `ps` or `POST /api/pair-code` with the token) without printing it, and send `POST /api/pair` with it from another uid, for example a throwaway `docker run --rm --network host --user 4242 --pull=never <an image already on the machine> …` with `curl` or the image's own HTTP client: it answers 403 and `logs/hub.log` says `pairing refused: … another account (uid 4242)`, with no code. The same code then still pairs from your own account (or the window opens normally). If `logs/hub.log` says `/proc/net/tcp cannot be read`, the check is off on that machine.
- `/ai-chat-center:cc window off`, then `/cc`: no window opens.
- With the flag on, on a machine or container with no compatible browser, `/cc` still connects and only shows the link; `logs/hook.log` holds no token.

## 4. Windows

Run [windows-checklist.md](windows-checklist.md) once on a Windows machine for any release that changes the hooks, the hub start or the waiter.

## 5. Push: tag and Release

Bump the version (see "Releasing" in the README) for every release that changes the hub API, such as the question endpoint: a running hub of an older version is replaced only when the version differs, and an older hub without the endpoint would answer the app's question POSTs with 404.

Add the version's `## X.Y.Z` entry at the top of `CHANGELOG.md` in the same commit as `build: X.Y.Z`: one short line per change, written for people who use the app (a test requires it).

The version bump and the regenerated `plugin/dist` go in that same commit too: a test takes the commit that set the latest version of `CHANGELOG.md` in `plugin.json` and fails when `plugin/dist` differs from it without a newer version (it needs the full git history and skips in a shallow clone).

**Pushing a new version to `main` publishes it.** When every CI job except the macOS ones is green, the `release` job creates the public tag `vX.Y.Z` on the commit that set the version and a GitHub Release with its `CHANGELOG.md` entry, plus the entries of the versions since the last Release (since the last tag while there is no Release at all). Finish the manual checks above before the push. A version that already has its Release is not published again.

- See what it would do, without changing anything (needs `gh` signed in): `node scripts/release.mjs --dry-run`.
- macOS jobs cancelled because GitHub had no runners: the Release is published anyway, and the run shows as failed. Re-run them later with "Re-run failed jobs". If one really failed, the version is already public: fix it in a newer one.
- The `release` job failed or was cancelled: re-run it; it finishes what is missing and never repeats a Release or moves a tag. If GitHub refused to create the tag (possible when `.github/workflows` changed after the version's commit), create it with the command shown in the job's log, then re-run the job.
- Withdrawing a version: push a newer one. Deleting the Release and the tag is not enough: while that version is the current one, the next push to `main` publishes it again.
