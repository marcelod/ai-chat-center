# Demo media

Screenshots and short clips of the app for the landing page, made with invented data only. Run them again after
a release that changes how the app looks.

```sh
npm run build                       # the demo runs plugin/dist, so build first
OUT=../ai-chat-center-media
for lang in en pt-BR; do
  node scripts/demo/sandbox.mjs --out "$OUT" -- shots --lang $lang   # Portuguese goes into pt-BR/ subfolders
  node scripts/demo/sandbox.mjs --out "$OUT" -- clips --lang $lang
done
```

Shots and clips run separately, each from a fresh demo world. `--only 01-hero,clip-reply` picks some of them. `serve --secs 1800` keeps the
demo up to look around: the app is on `127.0.0.1:7811`, and the Chrome DevTools port is in
`/tmp/ai-chat-center-demo/run/devtools.json` (the token is in `run/state/token` there; it is a throwaway).

Output: `screenshots/<name>-light.png` and `-dark.png` (1440x900 at 2x), and `video/<clip>.mp4` (H.264),
`.webm` (VP9) and `-poster.png` (1920x1080, 30 fps, no audio).

Needs Linux with `bwrap` (bubblewrap), Google Chrome (`/usr/bin/google-chrome`) and `ffmpeg` (`/usr/bin/ffmpeg`).
No npm packages.

## How it stays fake

- `sandbox.mjs` runs everything in a bubblewrap sandbox: `/home` holds only an empty `/home/dev`, `/tmp` and
  `/run/user` are private (no session bus, so nothing reaches the user's systemd or desktop), its own pid namespace
  (every process ends with the sandbox), host name `devbox`, a passwd naming the user `dev`, and an environment built
  from scratch. The repository is mounted read-only at `/opt/ai-chat-center`, Node at `/opt/node`. Chrome runs with
  `--no-sandbox` there (its own sandbox cannot start inside bubblewrap); it only loads the local demo hub.
- `env.mjs` gives the hub its own state folder, Claude config dir and port (7811), and puts a fake `claude`
  (`fake-claude.mjs`) first on PATH, with no-op `systemctl` and `crontab` (the schedules install timers through
  them). `capture.mjs` stops unless the hub log says `claude: using /tmp/demo/bin/claude`.
- The page is checked before every capture: it must not show the token or anything of the machine outside the
  sandbox.

## How it works

- `world.mjs` starts `plugin/dist/hub.mjs` and plays the sessions. Each one has a placeholder process named
  `claude` (the hub checks it is alive), is listed by the fake `claude agents --json`, and connects with the
  plugin's own `hook.mjs` (`/cc`). Messages typed in the app are taken by the plugin's `waiter.mjs`, questions go
  through `ask.mjs`; the model's side (the transcript lines) is written over time, so the app updates as in real use.
- `scenario.mjs` holds the invented projects and conversations (English and Portuguese), `transcript.mjs` writes
  them in Claude Code's transcript format, `shots.mjs` lists the captures, `cdp.mjs` drives Chrome through the
  DevTools protocol and encodes the clips with ffmpeg.
- The clips show a drawn pointer: headless Chrome draws none.
