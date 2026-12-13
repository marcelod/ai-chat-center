# Phone access on the local network (backlog ideas 21, 22 and 31)

Date: 2026-12-13. Version at the time: 0.10.2. Claude Code checked: 2.1.346. Status: rounds 1 to 3 built in 0.11.0
(section 7). The author answered the open questions on 2026-12-13 (section 6, "Author decisions"); where those answers
differ from the proposals below (idle exit, round 0), the decisions win.

## Goal

Open the app on a phone (or another computer) on the same Wi-Fi as the computer that runs the sessions, without an
external server: the same app, same screens, with traffic that stays on the local network and is encrypted. The hub
accepts the local network only while the person turns it on, each phone is paired once and gets its own access,
which can be revoked.

Remember throughout: **sending a message to a session is running commands on the computer**, in that session's
permission mode. A phone with access is a remote keyboard for every connected session. Every choice below follows
from that.

## 1. Comparison with the official Remote Control

Sources: code.claude.com/docs/en/remote-control (read 2026-12-13), the Claude Code CHANGELOG up to 2.1.346,
`claude --help` on 2.1.346.

What Remote Control is: a Claude Code session on the computer connects outward to the Anthropic API and shows up at
claude.ai/code and in the Claude app (iOS, Android, "Code" tab). Started with `claude --remote-control [name]`,
`/remote-control` inside a session, `claude remote-control` (server mode: several sessions, new ones started from
the phone, folder picker), or for every interactive session with `/config` → "Enable Remote Control for all
sessions" (`remoteControlAtStartup`). Background sessions keep `--remote-control` across retire and wake (2.1.169),
and a fork made in the Claude app runs as a background session on the computer (2.1.273).

| | Remote Control (official) | AI Chat Center on the phone (idea 21) |
| :- | :- | :- |
| What the phone shows | One conversation at a time, live (2.1.326), subagents and workflows, diff/Changes pane, live command output, model and effort controls, fork | The whole app: list, overview panel, conversation, queue, search, scenes, groups |
| Where it works | Anywhere with internet | Only on the same Wi-Fi (LAN), unless the person adds a VPN themselves |
| Requirements | Pro/Max/Ultra/Team/Enterprise with claude.ai login; not with API keys, Bedrock/Vertex/Foundry, `ANTHROPIC_BASE_URL` gateways or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` | The plugin and the hub; any login Claude Code uses |
| Network exposure | Outbound HTTPS only, no inbound port | An inbound HTTPS port on the LAN while phone access is on |
| Where the data goes | Transcript stored on Anthropic servers while connected (Data usage policy) | Stays on the LAN; with push notifications (round 3), only an encrypted, content-free ping through Google/Apple/Mozilla |
| Device security | claude.ai account; optional Trusted Devices (device enrollment, biometric step-up every 18 h, revocation in account settings) | Per-device credential stored as a hash in the hub, expiry, revocation in ⚙, pairing confirmed on the computer |
| Notifications | Native push from the Claude app: "Push when Claude decides", "Push when actions required"; suppressed while you type in the terminal or while `CLAUDE_CLIENT_PRESENCE_FILE` exists (2.1.181) | Only with the tab open (today's notifications), or Web Push once installed as an app (round 3, needs a trusted certificate) |
| Permission prompts | Yes, answered from the phone, including agent teammates (2.1.336) | No by default (chat mode never answers them; terminal mode stays on the computer) |
| AskUserQuestion | Yes (question cards) | Yes, like the computer app (`answers on`) |
| Background sessions | Yes, if started with `--remote-control` or turned on in them; auto-connect "for all sessions" is documented for interactive sessions (whether it reaches `claude --bg` sessions: to verify) | Yes, every session the hub knows |
| New session from the phone | Yes, in server mode (`claude remote-control`) | Not by default ("+" stays on the computer, opt-in later) |
| Attachments from the phone | Photos and files | Same as the computer app (pictures) |
| Slash commands | Text commands, `/model`, `/effort`, `/compact`, `/clear`…; `/plugin`, `/resume` local only | As the computer app, minus the ones blocked on the phone (see section 3.7) |
| Only in AI Chat Center | — | Overview panel, scenes, search across all conversations (ended ones too), Schedules, queue with edit/cancel, groups by project, pins, names, quick replies, next-message suggestion, export, terminal mode (computer only) |
| Limits | One remote session per interactive process (server mode for more); the computer and `claude` must stay on | The computer and the hub must stay on; the hub must not exit while phone access is on (section 3.4) |

### Can the two be combined?

Yes, and it is the cheapest useful step:

- **Today, without code:** sessions with Remote Control on, and the Claude app on the phone for permissions and push
  away from home; the AI Chat Center app on the computer.
- **With idea 21:** the AI Chat Center app on the phone at home (overview, queue, search, several sessions at once),
  and Remote Control for what the app deliberately does not do on the phone: **permission prompts** and **push from
  anywhere**.
- **Small integrations worth a half round ("round 0"), independent of the LAN work:**
  1. A "Remote Control" checkbox in the "+" dialog: the hub adds `--remote-control <name>` to `claude --bg`.
  2. `CLAUDE_CLIENT_PRESENCE_FILE`: the hub already knows when an app page is open (`presence.json`). It could keep a
     marker file while a computer app page is visible, so Remote Control does not push to the phone while the person
     is looking at the app. Claude Code reads the variable from its own environment, so the person would set it once
     (`env` in `~/.claude/settings.json`); the app must not rewrite that file on its own. README step, or a `/cc`
     subcommand that prints the line to add.
  3. To verify before: a message sent through Remote Control while the app has one queued for the same session (both
     reach the session as user prompts; the order and the queue's "busy" state must stay right).
- Duplicate notifications: once round 3 exists, a person with both on gets two pushes. The app's push setting says so.

**Recommendation:** Remote Control already covers "reach my sessions from anywhere and approve permissions". Idea 21
is worth building for what only the app has (overview of many sessions, queue, search, schedules) and for people who
want nothing stored outside their network or cannot use Remote Control (API key, Bedrock, gateway, ZDR). Build both
the round 0 integration and idea 21; do not try to copy permission prompts or anywhere-access into idea 21.

## 2. Traffic protection: HTTPS with the hub's own certificate (option a, decided)

Discarded alternatives, for the record:
- (b) Plain HTTP with a warning: credentials and conversations in clear on the Wi-Fi; no service worker, no install,
  no push.
- (c) Leave the network to Tailscale (or a similar VPN) and listen only there: a valid certificate through
  `tailscale serve` and access from anywhere, but it depends on an external service to join the devices.

### 2.1 What the hub generates

A small private certificate authority (CA) of this install, and a server certificate it signs. Both ECDSA P-256 with
SHA-256 (accepted by Android, iOS, Chrome, Safari and Firefox; small enough to keep handshakes and files tiny).

**CA certificate**
- Subject `CN=AI Chat Center local CA (<hostname>, <created date>)`, serial 16 random bytes (positive).
- `basicConstraints` critical: CA true, pathLen 0. `keyUsage` critical: keyCertSign, cRLSign. Subject Key Identifier.
- `nameConstraints` critical, permitted subtrees only: `dNSName <hostname>.local` and `iPAddress` 10.0.0.0/8,
  172.16.0.0/12, 192.168.0.0/16 (and, if IPv6 is wanted later, fc00::/7). See 2.6 for why and what remains.
- Validity: 5 years. A reminder in ⚙ 60 days before the end. Not limited by Apple's 825-day rule, which covers server
  certificates, not roots.

**Server certificate**
- Subject `CN=<hostname>.local`; `subjectAltName`: `DNS:<hostname>.local` and `IP:` every current private IPv4 of
  the computer (section 3.5).
- `basicConstraints` CA false; `keyUsage` critical digitalSignature; `extKeyUsage` serverAuth; Authority and Subject
  Key Identifiers.
- Validity: 397 days (inside every current and announced browser limit, including Apple's 825 days for certificates
  from user-added roots, which also requires the SAN and the serverAuth EKU).
- Renewal: reissued automatically when 30 days are left, when the private IP set changes, or when the hostname
  changes. The phone trusts the CA, so a new server certificate is invisible to it. Reissue needs the CA key (2.3).

### 2.2 Which Node API or library

Node has no X.509 generation (`crypto.X509Certificate` only parses and verifies). The hub has **no runtime
dependency** today (`package.json` lists only dev dependencies; the bundle is self-contained), so this matters.

| Option | License | Size | Maintenance | Notes |
| :- | :- | :- | :- | :- |
| **Own DER encoder on `node:crypto` (recommended)** | MIT (ours) | ~300 lines | ours | `generateKeyPairSync('ec', P-256)`, `crypto.sign('sha256', tbs, key)`; a minimal DER writer (SEQUENCE, INTEGER, OID, BIT/OCTET STRING, UTCTime/GeneralizedTime, context tags, strings). Tests verify the output with `crypto.X509Certificate` (`verify`, `checkIssued`, `checkHost`, `checkIP`) and with a real `tls` handshake; `openssl x509 -text` where present. |
| `@peculiar/x509` 3.1.0 | MIT | 183 KB unpacked + 9 deps (`@peculiar/asn1-*`, `tsyringe`, …) | active (Oct 2026) | Clean API on WebCrypto, supports every extension needed. Pulls a DI container into the hub bundle. Good fallback if the own encoder turns out harder than expected. |
| `node-forge` 1.4.4 | BSD-3-Clause OR GPL-2.0 | 1.7 MB unpacked | active, history of CVEs in its ASN.1 and signature parsing | Pure-JS crypto; RSA key generation in JS is slow. Too big for what is needed. |
| `openssl` command | — | — | system | Not on Windows by default; LibreSSL on macOS differs (`-addext`, name constraints syntax); spawning with key material on disk. Rejected. |

### 2.3 Where the keys live

`~/.ai-chat-center/tls/` (`AI_CHAT_CENTER_HOME` respected), folder 0700, files written atomically with 0600:
`ca.crt`, `ca.key`, `server.crt`, `server.key`, `state.json` (serials, SANs, dates). On Windows the modes mean
nothing; the files rely on the user profile's ACL, as the token and the install secret already do.

The CA key has to stay on disk so the hub can reissue the server certificate on its own (IP change, renewal).
Considered and not recommended: deleting the CA key after signing (every IP change would then need a new CA, so a
new install on the phone). Encrypting the key with the install secret buys nothing, since both sit in the same
folder with the same permissions.

Never logged, never sent by any route. Only `ca.crt` (public) is served, and only on the phone listener's onboarding
page. "Reset phone access" in ⚙ deletes the whole folder and every device (2.6).

### 2.4 How the phone comes to trust it

Two paths. What each enables:

| | Accept the browser warning | Install the CA on the phone |
| :- | :- | :- |
| Encryption against someone listening on the Wi-Fi | Yes | Yes |
| Protection against an active attacker on the Wi-Fi (fake hub) | **No**: the person expects a warning, so a fake certificate looks the same | Yes |
| Service worker | No (Chrome and Safari refuse to register one on a page with a certificate error) | Yes |
| Install as an app (PWA) | No (Chrome makes a plain shortcut at best; iOS Home Screen apps with an untrusted certificate are unreliable) | Yes |
| Push notifications with the app closed | No (needs a service worker) | Yes (Android Chrome; iPhone only as a Home Screen app, iOS 16.4+) |
| After a server certificate reissue (IP change, renewal) | The warning comes back | Nothing to do |
| Effort | Two taps | 2–4 minutes, once per phone |

**Android (Chrome)**
- Warning path: "Your connection is not private" → Advanced → "Proceed to … (unsafe)". Chrome remembers the exception
  for a while, then asks again.
- CA path:
  1. On the onboarding page, tap "Download certificate" (`ca.crt`, DER, `application/x-x509-ca-cert`).
  2. Since Android 11 a CA cannot be installed from the browser prompt: open Settings → Security (or "Security and
     privacy") → More security settings → Encryption & credentials → Install a certificate → **CA certificate** →
     "Install anyway" → pick the downloaded file. Names vary by maker (Samsung: Biometrics and security → Other
     security settings → Install from device storage).
  3. Android requires a screen lock for user credentials and shows a permanent "Network may be monitored" notice.
  4. Chrome on Android honours user-installed CAs (apps targeting Android 7+ do not, unless they opt in; Chrome is the
     browser that matters here). **To verify on a real phone in round 2.** Firefox for Android needs "Use third party
     CA certificates" in its secret settings; Samsung Internet: to verify.
- To check the fingerprint: Settings → Encryption & credentials → Trusted credentials → User → the certificate shows
  its SHA-256 fingerprint, which the computer app also shows.

**iPhone (Safari)**
- Warning path: "This Connection Is Not Private" → Show Details → "visit this website" → confirm. Works in a Safari
  tab only.
- CA path:
  1. Open the onboarding page **in Safari** (iOS installs profiles only from Safari) and tap "Download certificate".
     iOS says "This website is trying to download a configuration profile" → Allow.
  2. Settings → "Profile Downloaded" (or General → VPN & Device Management) → Install → passcode → Install. The
     profile shows as "Not Verified" (unsigned); expected.
  3. **Settings → General → About → Certificate Trust Settings → turn on full trust for the AI Chat Center root.**
     Without this step the certificate is installed but not trusted for websites. Apple forum reports mention the
     switch missing on some upgraded devices (iOS 17/18): a known risk to note in the help text.
  4. The profile's details show the SHA-256 fingerprint to compare with the computer.
- Home Screen app: Share → Add to Home Screen. Web push needs this (iOS 16.4+), a service worker and a trusted
  certificate. Home Screen apps may keep storage apart from Safari (see 3.2: the installed app may need its own
  pairing). **To verify on a real iPhone.**

**The first download is not authenticated.** The CA is fetched over a connection the phone does not trust yet. On a
hostile network an attacker could hand over its own CA. Protection: the computer app shows the CA's SHA-256
fingerprint next to the QR code, and the help text asks to compare it (both systems show it, steps above), and to
pair at home, not on a public Wi-Fi.

**Recommendation:** make the CA path the supported one. Pairing a device needs a trusted certificate: the onboarding
page detects it by trying to register the service worker (it fails on a certificate error in Chrome and Safari) and,
until it succeeds, shows the install steps instead of the pairing form. The warning path would protect against
listeners but not against an active attacker, exactly the case where a stolen access runs commands on the computer.
Open question 1 asks the author whether to allow it anyway as "quick look, read only".

### 2.5 Changing IP, names and `.local`

- The phone's **origin** (scheme, host, port) holds its credential, its installed app and its push subscription. If
  the origin is `https://192.168.1.23:7800` and the DHCP lease changes, the installed app opens a dead address and the
  new address is a new origin: pairing again.
- So the stable origin should be **`https://<hostname>.local:<port>`**, resolved by mDNS. The computer must publish
  it: Avahi on most Linux desktops (active on the author's machine), Bonjour on macOS, Windows 10+ answers for its own
  name in most setups (to verify). iPhones resolve `.local`. Android's system resolver resolves `.local` since the
  November 2021 module update, on Wi-Fi only (not on mobile data or with a VPN), with mixed reports on some Android 11
  and 12 builds.
- Proposal: the QR code carries the IP (always works on the LAN). The onboarding page then tries
  `https://<hostname>.local:<port>/api/phone/hello`; if it answers, it moves to the `.local` origin before pairing, and
  the device is paired there. If not, it pairs on the IP and the help suggests a DHCP reservation for the computer in
  the router.
- The hostname is sanitized for DNS (lowercase, letters, digits, hyphens). If it changes, the server certificate is
  reissued and the `.local` origin changes: devices paired on the old name pair again (rare).
- The server certificate always carries the current private IPs, so the IP fallback keeps working after a change.

### 2.6 Risks of the certificate itself

- **Stolen CA key** (someone reads `~/.ai-chat-center/tls/ca.key`): they can make certificates that every paired
  phone trusts, inside the name constraints: `<hostname>.local` and private IP addresses. With that, plus a position
  on the same network as the phone, they could impersonate the hub (and steal the device credential typed or sent to
  it) or other private-IP HTTPS sites (router page, NAS) **for that phone**. Anyone who reads that file can already
  read the token, the install secret and the transcripts, so the computer itself is already lost in that case. The
  fix: "Reset phone access" (new CA, all devices revoked) and removing the old CA from each phone.
- **A CA on the phone that could sign other sites**: without constraints, the private CA could sign `google.com` for
  that phone. `nameConstraints` (critical) limits it to `<hostname>.local` and private IP ranges. Chrome's own
  certificate verifier, Apple's and Android's platform verifiers and NSS (Firefox) all implement name constraints, and
  Chrome enforces them on locally-installed roots. **To verify on the real devices** in round 2 with a test page: a
  certificate signed by a test CA for a name outside the constraint must fail. Limiting to the current /24 instead of
  all private ranges would be tighter, but moving the computer to another network would then need a new CA on every
  phone.
- **Removing the CA from the phone** is part of the "Forget this computer" help: Android → Trusted credentials → User;
  iPhone → VPN & Device Management → remove the profile.

### 2.7 The computer keeps `http://127.0.0.1`

The computer stays exactly as today: `http://127.0.0.1:<port>` is a secure context in every browser (loopback), the
token, the `#pair=` window flow, the Host/Origin checks and terminal mode do not change. HTTPS on the loopback would
need the CA installed on the computer too, for nothing. The phone listener is a second, separate server (section
3.3).

## 3. Access design on top of the current code

### 3.1 Today (for reference)

- `src/hub/server.ts`: one `http` server on `127.0.0.1`; every request first passes the Host and Origin check
  (`127.0.0.1:<port>` / `localhost:<port>`), then the public routes (`/api/health`, `/api/pair`), then the bearer
  token (`tokenOk`), then the route groups in order.
- `src/hub/main.ts` `rotateToken()`: a new 32-byte token per hub start in `~/.ai-chat-center/token` (0600). The hooks
  read it from disk.
- `src/hub/pairing.ts`: one-time codes, 60 s, at most 5 pending, in memory; `/api/pair-code` (behind the token)
  issues, `/api/pair` (public) trades a code for the **token**.
- `ui/src/api.ts`: the token per tab in `sessionStorage`, bearer header, `?token=` on the two EventSource streams.
- `src/hub/main.ts` ~line 310–330: exits after `IDLE_EXIT_MS` (2 h) with no stream client, no app window, no active
  session and no scheduled run near.

### 3.2 Per-device access

- **Store**: `~/.ai-chat-center/devices.json` (0600, atomic). Each device: `id` (16 random bytes, hex), `name`
  (from the phone's user agent, editable), `createdAt`, `lastSeenAt`, `lastAddress`, `expiresAt`, `revokedAt`,
  `hash = SHA-256(secret)`, `scopes` (section 3.7). The secret is 32 random bytes: a fast hash is enough (no password
  to brute-force), compared with `timingSafeEqual`.
- **Credential** = `<id>.<secret>`, given to the phone once at pairing. The hub keeps only the hash.
- **On the phone**: an `HttpOnly; Secure; SameSite=Strict; Path=/` cookie named `__Host-acc_device`, set by the pair
  answer. Why a cookie and not `localStorage`: JavaScript (an XSS through rendered content) cannot read it, it survives
  restarts and the installed app, and EventSource sends it without `?token=` in the URL. Caveat: cookies are not
  isolated by port, so another HTTPS service on the same host name would receive it; the `.local` name of the
  computer is used only by this hub in practice. Every request that changes something also needs a custom header
  (`X-ACC-Device: 1`) on top of the strict Origin check and SameSite.
- **Expiry**: 30 days without use, 180 days in all; then the phone pairs again. Each use moves `lastSeenAt` (written
  at most once a minute).
- **Revocation**: ⚙ → Devices on the computer: name, last use, last address, "Revoke" (immediate: its event streams
  are closed), "Revoke all". "Forget this computer" on the phone revokes itself. Turning phone access off does not
  revoke (the devices simply cannot connect).
- **Separation from the token**: the LAN listener never accepts the hub token (nor `?token=`), and the loopback
  listener never accepts a device credential. A device credential cannot reach the routes the computer keeps, and the
  token does not leave the computer. The token rotation per hub start stays as it is; the device credential survives
  hub restarts and upgrades because it lives in `devices.json`, not in memory.
- **Failed attempts**: per address, 10 failed credentials or pair codes in 10 minutes → 429 for 10 minutes and a notice
  in the computer app. Logged with the device id and address, never the credential.

### 3.3 Two listeners

- **Loopback (unchanged)**: `http` on `127.0.0.1:<port>` (7777 and the next 10), the token, everything as today.
- **Phone listener (new)**: `https.createServer` with the server certificate, TLS 1.2+, on a **fixed port**
  (proposal 7800, configurable, outside the 7777–7787 range the loopback tries). Fixed because the port is part of the
  phone's origin: if it moved, every phone would pair again. If it is busy, phone access reports the error instead of
  moving.
- **Address**: bind `0.0.0.0` (survives DHCP changes without rebinding) and drop, at `connection`, any socket whose
  remote address is not private (RFC 1918, link-local) or whose local address is not one of the computer's current
  private Wi-Fi/Ethernet addresses (excludes Docker/VM bridges and VPN tunnels by interface name, list to refine).
  Alternative: bind each private address and rebind on change; more code, same result.
- **Tied to a network**: phone access remembers the subnet (address and mask) where it was turned on. On another
  subnet (café, office), the phone listener closes and the computer app shows "Phone access paused: a different
  network. Turn on here?" (computer only). Node cannot read the Wi-Fi name portably; the subnet plus the gateway's
  address is a good-enough stand-in.
- **Host and Origin** on the phone listener: `Host` must be `<hostname>.local:<port>` or `<current private IP>:<port>`;
  `Origin`, when present, the same with `https://`. Same 403 as today. DNS rebinding is also stopped by TLS (the name
  would not match the certificate).
- **Routes on the phone listener**: its own handler, built from the same route groups but behind an **allow-list**
  (section 3.7). Not exposed there: `/api/pair` and `/api/pair-code` (they hand out the token), `/api/health` with a
  challenge (proves the token), the window routes, terminal routes, config writes.
- **Code shape**: `createHub` gets a "listener profile" (loopback/token or phone/device), so both servers share the
  routes and state (event stream, provider, scheduler) in one process. The hub swap on upgrade (`startHubSwap`) must
  close the phone listener before the new hub binds the same fixed port (retry for a few seconds).

### 3.4 Turning it on and off, and the hub's idle exit

- `/ai-chat-center:cc phone on|off`, a new pair in `src/core/ccCommand.ts` like `terminal on|off`, saved as
  `phoneAccess` in `config.json`, **off by default**. Turning it **on** only through `/cc` (a Claude session on this
  computer, the same proof of a local person as terminal mode), never from the app, so a stolen token or an XSS cannot
  open the computer to the network. Turning it **off** from `/cc`, from ⚙ on the computer, or by "Reset phone access".
- The hub watches the setting (as the terminal watch does every 2 s) and opens or closes the phone listener; "off"
  also closes every phone connection at once.
- The `/cc phone on` reply says (in the hook's language) that phone access is on, on which port, and to open ⚙ →
  Phone in the app to pair; it never prints a code, a QR or a link (they would land in the transcript).
- **Idle exit** (`IDLE_EXIT_MS`, `main.ts` ~line 325): a phone that is not connected cannot wake the hub. Proposal:
  while phone access is on, the hub does not exit when idle (it stays up until `phone off`). Cost: one Node process,
  ~120 MB and ~1% CPU at rest (measured 2026-12-02). A connected phone stream already counts as a client. After a
  reboot the hub is down until a `/cc` or the launcher icon; starting it at login could reuse the system scheduler
  entries of the Schedules work (`scheduler/osScheduler.ts`), later and only if asked (open question 2).

### 3.5 Changing IP

- The hub reads `os.networkInterfaces()` every 30 s while phone access is on. A change in the private addresses
  reissues the server certificate (new SANs) and updates the allowed Host list; the `.local` origin does not change.
- The QR is made when shown, with the current IP, so it never carries a stale address.
- Leaving the subnet pauses phone access (3.3).
- Help text: a DHCP reservation in the router makes the IP fallback stable too.

### 3.6 Pairing with a QR code

1. Computer app → ⚙ → Phone → "Pair a phone" (only on the loopback, only with phone access on). The hub issues a
   pairing code (reusing `pairing.ts` with its own instance: 32 random bytes, **3 minutes**, one use, at most 3
   pending) and a short code for typing (8 characters from an unambiguous alphabet, same lifetime, same single use).
2. The computer shows a QR of `https://<ip>:<port>/phone#pair=<code>`, the short code, and the CA's SHA-256
   fingerprint. Never shown in the conversation or logs; hidden again after use or expiry.
3. The phone opens the URL. The onboarding page (served on the phone listener) checks trust (service worker
   registration) and walks through installing the CA if needed (2.4), then tries the `.local` origin (2.5).
4. The phone posts the code and a device name to `/api/phone/pair`. The hub does **not** answer with a credential yet:
   the computer app shows "Allow <name> (<address>) to use this computer's sessions?" with Allow / Deny. Only after
   Allow does the hub send the credential (the phone polls its pending request). This stops someone who photographed
   the QR from pairing silently.
5. The phone stores the cookie, shows the app. The installed Home Screen app on iPhone, if its storage is apart from
   Safari's, opens on the onboarding page and asks for the short code (step 1 again on the computer); the camera
   would open a QR in Safari, not in the installed app.

**QR library** (UI only, made in the browser, nothing sent anywhere):

| Library | License | Size | Deps | Notes |
| :- | :- | :- | :- | :- |
| **`uqr` 0.1.3 (recommended)** | MIT | 79 KB unpacked (a few KB in the bundle) | none | ESM, outputs SVG or a module matrix; unjs project, updated 2026. |
| `lean-qr` 2.7.4 | MIT | 69 KB unpacked | none | Very small, active (2026-09). Equal alternative. |
| `qrcode-generator` 2.0.4 | MIT | 556 KB unpacked | none | Old, solid; bigger. |
| `qrcode` 1.5.4 | MIT | 135 KB + `pngjs`, `yargs`, `dijkstrajs` | 3 | Node-oriented, more than needed. |

### 3.7 What the phone can do by default

Allow-list on the phone listener. "Opt-in" means a per-device scope the person turns on in ⚙ → Devices on the
computer, later (round 4), not in the first version.

| Feature | Phone (default) | Why |
| :- | :- | :- |
| Session list, overview panel, conversations, subagents, search, scenes, groups, names, pins, changelog | Allowed | Reading; the point of the feature |
| Send a message, queue (edit, cancel, send now), quick replies, suggestions, pictures | Allowed | The point of the feature; it runs commands on the computer, so it is what pairing protects |
| Answer AskUserQuestion (`answers on`) | Allowed | Same as the computer app (a phone stream counts as "app present" for `ask.ts`) |
| ⋮ → Stop (`claude stop` of a background session) | Allowed | Safety: it ends work and never starts any; useful away from the desk. (The app has no "interrupt the turn" route today.) |
| Rename, pin | Allowed | Local metadata |
| Permission prompts | Blocked | Never in chat mode, as on the computer; use Remote Control |
| Terminal mode (open, input, resize, streams) | Blocked | It is the session's keyboard: permissions, `/` commands, anything; on by default on the computer since 0.9.x, so it must be off on the phone |
| "+" new session, Resume, Connect, Restart (respawn), Remove (`rm`) | Blocked (opt-in later) | Starts `claude` processes in any trusted folder, or deletes sessions |
| Schedules (create, edit, run now) | Blocked (read-only list opt-in later) | Creating one is running code later, signed with the install secret |
| Files panel, session screen (`claude logs`) | Blocked (opt-in later) | Reads files of the project (secrets in `.env` etc.); the screen carries masked secrets |
| `/model`, `/effort` and other slash commands that change settings | Blocked, except a short list (`/compact`, `/context`, `/usage`) | `/model` and `/effort` rewrite `~/.claude/settings.json` defaults |
| Plugin update, config writes, window routes, pairing, phone on/off | Blocked | Computer only |
| "Forget this computer" (self-revoke) | Allowed | |

### 3.8 Notifications with the app closed

- **With the tab open**: today's notifications work if the page is a secure context, i.e. with the CA trusted
  (the Notification API needs a secure context; on iPhone only for Home Screen apps).
- **With the app closed**: only Web Push. The browser gives the page a push endpoint at the vendor's push service
  (Chrome: Firebase Cloud Messaging; Safari: Apple's web push service; Firefox: Mozilla autopush). **No own server is
  needed**: the hub itself is the "application server". It keeps a VAPID key pair (P-256, 0600 in
  `~/.ai-chat-center/tls/`) and, when a session finishes, asks a question or needs the person, sends one HTTPS request
  to that endpoint with an encrypted payload (RFC 8291 `aes128gcm`, RFC 8292 VAPID). The service worker shows it.
- Implementation: `node:crypto` (ECDH, HKDF, AES-128-GCM, ES256 JWT), ~150 lines, keeping the hub without runtime
  dependencies; or `web-push` 4.0.0 (MPL-2.0, 4 deps).
- **Privacy cost** (README privacy section in both languages): the hub makes outbound requests to Google/Apple/Mozilla;
  they see that a push went to that phone, when, from which IP and its size. They cannot read the payload (end-to-end
  encrypted). The payload carries no conversation text: by default only "A session needs you" / "A session finished"
  and the session id to open; the session name as an option.
- Requirements: trusted CA (service worker); on iPhone, Home Screen app on iOS 16.4+ and permission asked after a tap.
- The push arrives anywhere, but tapping it away from home opens an address the phone cannot reach: the notification
  text says "on your home network".
- No push while a computer app page is visible (presence), as Remote Control does with `CLAUDE_CLIENT_PRESENCE_FILE`.
- Off by default; one switch per device.

### 3.9 Firewall (what the person does; the app shows it, never runs it)

- **Linux**: Ubuntu's ufw is inactive by default (nothing to do). If active:
  `sudo ufw allow from 192.168.1.0/24 to any port 7800 proto tcp` (their subnet, shown by the app). firewalld
  (Fedora): put the Wi-Fi connection in the `home` zone, or
  `sudo firewall-cmd --zone=home --add-port=7800/tcp --permanent && sudo firewall-cmd --reload`.
- **macOS**: the application firewall is off by default. If on, the first listen shows "Do you want the application
  'node' to accept incoming network connections?" → Allow. A Node updated by Homebrew may ask again (unsigned
  binary). Whether macOS 15's Local Network privacy prompt affects an incoming listener in a terminal-started process:
  to verify.
- **Windows**: the first listen on a non-loopback address shows "Windows Defender Firewall has blocked some features
  of Node.js" → tick **Private networks** only → Allow. The Wi-Fi must be marked Private (Settings → Network → Wi-Fi →
  network properties). If the prompt was cancelled, Windows adds block rules for `node.exe`: Allow an app through
  firewall → Node.js → Private. Admin alternative:
  `New-NetFirewallRule -DisplayName "AI Chat Center phone" -Direction Inbound -Protocol TCP -LocalPort 7800 -Profile Private -Action Allow`.
  Windows marked experimental, as for Schedules.
- **Router**: guest networks and "AP/client isolation" stop phones from reaching computers; the help says so.
- The computer can test only its own side (listener bound). The onboarding troubleshooting list covers the rest.

## 4. Security risks, largest first

1. **Someone else gets a device's access and sends messages = runs commands on the computer.** Ways: a lost or
   unlocked phone, a photographed QR, a pairing on a hostile network. Protection: pairing confirmed on the computer;
   single-use codes of 3 minutes; credential only as a hash in the hub; `HttpOnly` cookie; 30/180-day expiry;
   revocation that closes the streams at once; "last use" and address in ⚙; failed-attempt lockout; phone access off
   by default and only turned on via `/cc`; the phone cannot open terminal mode, answer permissions, start sessions
   or create schedules, so the session's own permission mode still applies. Residual: a session in `auto` or
   `bypassPermissions` mode does what any message says; the help text says so.
2. **Exposing the hub on the network widens the attack surface** (any device on the Wi-Fi can reach the port, bugs in
   parsing, TLS, routes). Protection: a separate listener with an allow-list; no token-granting route on it; Host and
   Origin checks; private-address and subnet filters; closed when off or on another network; body limits as today;
   rate limits; no route before the device check except the onboarding page, `ca.crt`, `/api/phone/hello` and
   `/api/phone/pair`.
3. **Active man-in-the-middle on the Wi-Fi.** Protection: the CA path (the warning path offers none, hence the
   recommendation); fingerprint shown on the computer; pairing at home; name-constrained CA.
4. **XSS in the app** (Claude output, file names, transcripts rendered in the page) now reachable from a second
   device. Protection: today's CSP (`default-src 'self'`, no inline script) served on the phone listener too;
   credential not readable by JavaScript; custom header on changes. Residual: an XSS can still act while the page is
   open, as on the computer.
5. **Stolen CA or server key** (2.6). Protection: 0600 files in a 0700 folder; name constraints; "Reset phone access".
   Residual: anyone reading the state folder already has everything else.
6. **Leaks through logs, the transcript or push.** Protection: no code, QR, link or credential printed by `/cc` or
   written to logs (`redactAppSecrets` extended with the device secret shape); push payloads without conversation
   text.
7. **Hub left running and listening.** Protection: phone access off by default, visible in ⚙ and in the `/cc`
   reply ("phone access: on, port 7800, 2 devices"), paused on other networks.
8. **The installed CA outliving its use.** Protection: "Forget this computer" steps to remove it; CA validity 5 years.

## 5. Rough round breakdown

- **Round 0 (half a round, optional, independent):** Remote Control integration: "Remote Control" checkbox in "+";
  `CLAUDE_CLIENT_PRESENCE_FILE` marker while a computer app page is visible, with the README line to set it; live
  check of RC with background sessions and with the app's queue.
- **Round 1 (hub):** own DER/X.509 generation with tests; TLS folder; `/cc phone on|off` and `phoneAccess`; the phone
  listener (fixed port, address filters, subnet tie, Host/Origin, allow-list); device store, credentials, expiry,
  revocation, lockout; pairing endpoints with computer confirmation; IP watch and certificate reissue; idle exit held
  while on; upgrade swap of the fixed port. No UI beyond what tests need.
- **Round 2 (app):** ⚙ → Phone (QR with `uqr`, short code, fingerprint, confirmation dialog, devices list); phone
  onboarding page (trust detection, Android and iPhone steps, `.local` move, troubleshooting, firewall help); cookie
  mode in `ui/src/api.ts`; features hidden on the phone per 3.7; locales in both languages; READMEs (new command,
  requirement, privacy); **live test on a real Android and a real iPhone** (CA trust in Chrome, name constraints,
  Home Screen storage, `.local`).
- **Round 3 (push):** manifest and service worker, install as app, Web Push (VAPID, `aes128gcm` on `node:crypto`),
  per-device switch, presence-aware, README privacy text.
- **Round 4 (later, on request):** opt-in scopes per device ("+", Schedules read-only, Files), hub start at login.

Core: 3 rounds (1–3), plus the optional half round 0 and round 4 later.

## 6. Open questions for the author

1. **Accept-the-warning path**: allow it (tab only, no app, no push, no protection against an active attacker), maybe
   as read-only; or require installing the CA before pairing (recommended)?
2. **Hub alive while phone access is on**: no idle exit until `phone off` (recommended)? And start the hub at login
   (later)?
3. **Default permissions on the phone** (table 3.7): agree? In particular: ⋮ → Stop allowed; "+", Resume, Restart,
   Remove, Schedules and Files blocked; slash commands limited.
4. **Confirm each pairing on the computer** (recommended), or the QR alone is enough?
5. **Credential lifetime**: 30 days without use and 180 days in all?
6. **Push (round 3)**: accept the outbound calls to Google/Apple/Mozilla push services? Payload generic only, or with
   the session name?
7. **Port**: fixed 7800, configurable?
8. **Pause on another network** (subnet tie): yes?
9. **Round 0 first** (Remote Control checkbox in "+" and the presence marker)?
10. **Which phone** does the author use (Android with Chrome, or iPhone)? Round 2's live test starts there.
11. **Windows**: same feature marked experimental, as Schedules?

## Still to verify (only on real devices or a live run)

- Chrome for Android trusting a user-installed CA; Samsung Internet; Firefox with its setting.
- Name constraints honoured on Android (Chrome) and iOS (Safari) for a user-installed root.
- iPhone Home Screen app: storage shared with Safari or not; push with a private CA.
- `.local` resolution on the author's Android.
- Service worker registration as the trust test, on both.
- Remote Control: does "Enable Remote Control for all sessions" reach `claude --bg` sessions; a message sent through
  Remote Control while the app's queue holds one.
- Windows answering mDNS for its own name; macOS 15 Local Network prompt for an incoming listener.

## Author decisions (2026-12-13)

Combined with the author on 2026-12-13, answering the questions of section 6:

1. **The CA must be installed on the phone** (the recommended path). There is no "accept the browser warning" mode:
   the onboarding page shows the install steps until the service worker registers, and only then the pairing form.
2. **The hub does not stay alive just because phone access is on**: the idle exit stays as it is (2 hours with no
   stream client, no app window, no active session and no schedule near). A phone with the app open holds a stream,
   so it counts as a client like a computer page. To be tested live; "keep the hub alive while phone access is on" is a
   possible later switch. When the hub is down, the phone shows: with the service worker installed, a short page in
   the person's language ("AI Chat Center is not answering… type /cc in a Claude session on the computer, then
   reload"), handed to the worker by the app; before that, the browser's own "site can't be reached".
3. **Blocked on the phone by default, as in section 3.7**: terminal mode, permission prompts, "+", Resume, Connect,
   Restart, Remove, Disconnect, Schedules, Files, the session screen, `/model` and `/effort` (the phone may type only
   `/compact` and `/rename`). May be revisited later.
4. **Pairing is confirmed on the computer only the first time a device pairs.** A device already paired and still
   valid (same hub, its access not expired nor revoked) that pairs again (a new code with its cookie) gets a new
   credential and a new 180 days without asking.
5. **Validity**: 30 days without use, 180 days in all.
6. **Web Push accepted** (through Google, Apple or Mozilla). The notification shows the session name cut to 40
   characters and a fixed phrase ("Finished its turn", "Needs your permission", "Asked a question"); no message text.
7. **Port**: 7800 (implementer's choice, kept from the proposal): outside the 7777–7787 range the loopback tries, easy
   to type, and its IANA entry (Apple Software Restore) is nothing a desktop runs. `AI_CHAT_CENTER_PHONE_PORT`
   overrides it (tests use 0).
8. **Pause on another network**: yes, for now.
9. **Round 0 is not part of this work.** Pairing and device management live in ⚙ → Phone, not in "+". The Remote
   Control checkbox and the presence file stay an idea in the backlog.
10. **The author's phone is Android** (Chrome first; iPhone best effort, documented).
11. **Windows included, marked "Experimental".**

## 7. What was built (0.11.0)

**Hub (`src/hub/phone/`, `src/core/lan.ts`, `src/hub/routes/phone.ts`)**
- `der.ts` and `x509.ts`: a DER writer and the two certificates on `node:crypto` (no new runtime dependency). The CA
  is `CN=AI Chat Center local CA (<host> <date>)`, `O=AI Chat Center`, 5 years, `basicConstraints` CA pathLen 0,
  `keyUsage` keyCertSign+cRLSign, SKI, and critical `nameConstraints` permitting `dNSName <host>.local` and the three
  RFC 1918 ranges. The server certificate: `CN=<host>.local`, SANs `<host>.local` and the current addresses, 397 days
  (never past the CA), serverAuth, AKI/SKI. Tests check them with `X509Certificate`, a real TLS handshake (a
  certificate for 8.8.8.8 signed by the same CA fails with "permitted subtree violation") and `openssl verify`.
- `tlsStore.ts`: `<state>/tls/` (0700; files 0600, atomic): `ca.crt`, `ca.key`, `server.crt`, `server.key`,
  `state.json`, and `vapid.key` (round 3). The server certificate is reissued on an address change or 30 days before
  its end; a damaged or ended CA is replaced (phones install it again). A changed host name keeps the CA's name (the
  `.local` origin of a renamed computer needs "Reset phone access").
- `devices.ts`: `<state>/devices.json` (0600), at most 20 devices; credential `<32 hex id>.<43 base64url secret>`,
  only SHA-256 of the secret stored, compared in constant time; `lastSeenAt` written at most once a minute; revoking
  deletes the record.
- `phonePairing.ts`: codes in memory, 3 minutes, at most 3 pending, long (64 hex, in the QR as
  `https://<ip>:7800/#phone-pair=<code>`) and short (8 characters without 0/O/1/I/L, typed as `ABCD-EFGH`), spent
  together on first use. A request waits up to 3 minutes for the computer; the phone polls it with a secret of its
  own and collects the cookie once.
- `access.ts`: the phone listener. `https.createServer` (TLS 1.2+) on `0.0.0.0:7800`, opened and closed by a watch
  every 3 s (the setting, the network, the certificates). `/cc phone on` saves the network the computer is in
  (`phoneNetwork`, CIDR of the first real private interface); on another network the listener closes ("paused").
  Connections are dropped unless the local address is one of the computer's addresses in that network and the remote
  one is inside it. Host must be `<address>:<port>` or `<host>.local:<port>`, Origin the same with `https://`. Public:
  the app's static files (no secret in them), `/ca.crt` (certificate type, for iPhone) and `/ca-download.crt`
  (attachment, for Android), `/api/phone/hello`, `/api/phone/pair`, `/api/phone/pair/status`. Everything else needs
  the cookie `__Host-acc_device` (HttpOnly, Secure, SameSite=Strict, Path=/, 180 days); every non-GET also needs
  `X-ACC-Device: 1`. A 401 clears the cookie. 10 wrong codes or credentials from one address in 10 minutes lock it out
  for 10 minutes (shown in ⚙). After the device check: `/api/phone/me`, `/api/phone/forget`, `/api/phone/push`, then
  the allow-list (`allowList.ts`) in front of the same route groups as the loopback. The hub token is never read
  there. Revoking a device destroys its sockets (its event stream closes at once); phone access off or paused closes
  everything.
- The loopback listener is unchanged (Host/Origin, token, routes); ⚙ → Phone uses `GET /api/phone`,
  `POST /api/phone/pair-code`, `POST /api/phone/requests/<id>`, `DELETE /api/phone/devices/<id>`,
  `POST /api/phone/devices/revoke-all`, `POST /api/phone/off`, `POST /api/phone/reset`. A `phone` event on the stream
  (computer pages only) tells the app a request came.
- `/cc phone on|off` in the hook (`phone-on`/`phone-off` in `ccCommand.ts`), messages in both languages, never a code,
  QR or link. On a computer with no private network, it is not turned on.
- The command route refuses everything but `/compact` and `/rename` from a phone (403 `phone-blocked`); `/api/config`
  answers a phone with `terminal: false, phone: true` only.
- Logs mask `#phone-pair=` codes and `__Host-acc_device=` credentials (`redactAppSecrets`).

**App (`ui/src/phone.ts`, `phoneMode.ts`, `components/PhoneAccess.tsx`, `PhoneOnboarding.tsx`, `PhoneSettings.tsx`)**
- The phone mode is `location.protocol === 'https:'` (the computer is always `http://127.0.0.1`): no token, requests
  with `X-ACC-Device`, the stream without `?token=`, `verifyHub` trusts TLS.
- Computer: ⚙ → Phone (state, QR made in the browser with `uqr` 0.1.3, MIT, short code with a countdown, CA
  fingerprint, paired phones with Revoke and Revoke all, Turn off, Reset with a confirmation, firewall help with the
  network and port) and the "Allow a phone?" dialog (Deny focused).
- Phone: onboarding (service worker as the trust test; download and steps for Android first, iPhone second; move to
  `<host>.local` when the phone reaches it over trusted TLS, then pair; short code form; waiting for the computer),
  then the app with "+", Schedules, cleanup, Resume, Connect, Restart, Remove, Disconnect, the terminal, Files, the
  session screen, the plugin update and the model/effort chip hidden; `/model` and other commands say they run only
  on the computer. ⚙ on the phone: notifications with the app closed and "Forget this computer".

**Round 3: PWA and Web Push**
- `ui/public/sw.js`: shows pushes, opens the session on a tap (`?open=<id>` or a message to an open page), and serves
  the offline page for navigations that fail. It caches nothing else.
- `webpush.ts`: RFC 8291 `aes128gcm` (reproduces the RFC's test vector byte for byte) and RFC 8292 VAPID (ES256 JWT,
  `sub` the project's GitHub page), posted only to the push services' hosts (FCM, Apple, Mozilla, Windows): a device
  cannot make the hub post anywhere else. 404/410 drop the subscription.
- `pushWatch.ts`: every 5 s while phone access is on and a device has push on, the session list is compared with the
  last one (`sessionAlert`, now shared with the app's notifications in `src/shared/sessionAlert.ts`). No push while a
  computer page holds the stream, nor to a phone whose own app holds it; schedule runs are left out.

**Not done (later, if asked)**: device rename, opt-in scopes per device (round 4), hub start at login, keeping the hub
alive while phone access is on (decision 2), round 0, IPv6, a reminder 60 days before the CA ends. Live checks still
open are in the backlog ("A testar no uso").

## 8. Security review fixes (0.11.1)

- **Network pause (M1)**: the range alone matched many networks (192.168.1.0/24 at home, in a café and in an office).
  `/cc phone on` now saves `phoneNetwork = { cidr, iface, gateway, gatewayMac }`: the interface and its default
  gateway, read by `src/core/gateway.ts` with no shell (Linux `/proc/net/route` and `/proc/net/arp`; macOS
  `/sbin/route -n get [-ifscope <iface>] default` and `/usr/sbin/arp -n <ip>`; Windows, experimental, one fixed
  PowerShell script with `Get-NetRoute`/`Get-NetNeighbor`, the interface matched in JS; timeouts 3 s, 8 s on Windows).
  The hub's watch keeps the addresses of that interface in that range only, and compares the router: at once when
  those addresses change, otherwise every 15 s (`GATEWAY_RECHECK_MS`). A different router address or hardware address
  pauses (`paused: 'network'`); back home it opens again by itself. A router that cannot be read never confirms new
  addresses; it keeps only a verdict already confirmed for the same ones (an ARP entry can come and go). When the
  router could not be identified at `/cc phone on` (no hardware address), the reply says so, and leaving the network
  saves `left: true`: paused (`paused: 'left'`) until a new `/cc phone on`, because nothing tells that network from
  another with the same range.
- **Sockets (B1, B2, I1)**: a keep-alive socket gets one close listener, however many requests it carries; it maps to
  the set of devices it carried. Every watch tick closes the sockets of devices that are no longer valid (expired);
  `DeviceStore.create` returns the ids it dropped (expired, or the oldest past 20) and their sockets close with a log
  line. "Forget this computer" goes through `revoke`, closing the phone's other connections (its event stream) and
  answering on its own with `Connection: close`.
- **Push (B3)**: a subscription key must be a point of P-256 (`ECDH.convertKey`); the send loop catches per device, and
  a subscription it cannot encrypt for is dropped.
- **CA (I8)**: name constraints also exclude `::/0` (all of IPv6), for verifiers that read a missing IPv6 subtree as
  "anything goes". `state.json` records `caFormat: 2`; a CA without it (0.11.0, never released) is replaced once.
- **⚙ → Phone (I6)**: a network shorter than /24 shows a warning (everyone in it counts as the same network).
- Accepted as informational: I2, I3, I4, I5 and I7 of the review (see the backlog).
