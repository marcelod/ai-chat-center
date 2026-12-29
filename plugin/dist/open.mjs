import { createRequire as __acc_createRequire } from 'node:module';
const require = __acc_createRequire(import.meta.url);

// src/hooks/ensureHub.ts
import crypto2 from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os2 from "node:os";
import path2 from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// src/core/paths.ts
import os from "node:os";
import path from "node:path";
var SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
function assertSessionId(sid) {
  if (typeof sid !== "string" || !SESSION_ID_RE.test(sid)) {
    throw new Error(`Invalid session id: ${JSON.stringify(sid)}`);
  }
}
var memo = null;
function paths() {
  const raw = process.env.AI_CHAT_CENTER_HOME ?? path.join(os.homedir(), ".ai-chat-center");
  const from = path.isAbsolute(raw) ? raw : `${process.cwd()}\0${raw}`;
  if (memo?.from === from) return memo.value;
  const value = build(path.resolve(raw));
  memo = { from, value };
  return value;
}
function build(home) {
  return {
    home,
    token: path.join(home, "token"),
    secret: path.join(home, "install-secret"),
    hubJson: path.join(home, "hub.json"),
    config: path.join(home, "config.json"),
    sessionsDir: path.join(home, "sessions"),
    inboxDir: (sid) => (assertSessionId(sid), path.join(home, "inbox", sid)),
    sessionLock: (sid) => (assertSessionId(sid), path.join(home, "sessions", `${sid}.lock`)),
    waiterLock: (sid) => (assertSessionId(sid), path.join(home, "waiters", `${sid}.lock`)),
    waitingFile: (sid) => (assertSessionId(sid), path.join(home, "waiting", `${sid}.json`)),
    busyFile: (sid) => (assertSessionId(sid), path.join(home, "busy", sid)),
    turnFile: (sid) => (assertSessionId(sid), path.join(home, "turns", `${sid}.json`)),
    deliveredFile: (sid) => (assertSessionId(sid), path.join(home, "delivered", `${sid}.json`)),
    questionsDir: (sid) => (assertSessionId(sid), path.join(home, "questions", sid)),
    namesFile: (sid) => (assertSessionId(sid), path.join(home, "names", `${sid}.json`)),
    pinsFile: (sid) => (assertSessionId(sid), path.join(home, "pins", `${sid}.json`)),
    metaFile: (sid) => (assertSessionId(sid), path.join(home, "meta", `${sid}.json`)),
    suggestionFile: (sid) => (assertSessionId(sid), path.join(home, "suggestions", `${sid}.json`)),
    sideQuestionsFile: (sid) => (assertSessionId(sid), path.join(home, "side-questions", `${sid}.json`)),
    skillsFile: (sid) => (assertSessionId(sid), path.join(home, "skills", `${sid}.json`)),
    sideAnswersDir: (sid) => (assertSessionId(sid), path.join(home, "side-answers", sid)),
    backgroundsDir: path.join(home, "backgrounds"),
    backgroundFile: (sid) => (assertSessionId(sid), path.join(home, "backgrounds", `${sid}.json`)),
    presenceFile: path.join(home, "app-presence.json"),
    attachmentsDir: path.join(home, "attachments"),
    usageFile: path.join(home, "usage.json"),
    statuslineFile: path.join(home, "statusline.json"),
    statuslineScript: path.join(home, "bin", "statusline.mjs"),
    logDir: path.join(home, "logs"),
    /** Pids of the hub's open terminals (terminal mode), reaped by the next hub. */
    terminalsFile: path.join(home, "terminals.json")
  };
}

// src/core/fsAtomic.ts
var DIR_MODE = 448;
var FILE_MODE = 384;

// src/core/lock.ts
function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

// src/core/version.ts
var VERSION = "0.11.18";

// src/shared/version.ts
function compareVersions(a, b) {
  const parse2 = (v) => /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  const x = parse2(a);
  const y = parse2(b);
  if (!x || !y) return NaN;
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return Math.sign(d);
  }
  if (x[4] === y[4]) return 0;
  if (x[4] === void 0) return 1;
  if (y[4] === void 0) return -1;
  return x[4] < y[4] ? -1 : 1;
}

// src/core/healthProof.ts
import crypto from "node:crypto";
var newChallenge = () => crypto.randomBytes(16).toString("hex");
function healthProof(token, challenge, port, pid, version) {
  return crypto.createHmac("sha256", token).update(`${challenge}|${port}|${pid}|${version}`).digest("hex");
}
function proofMatches(token, challenge, port, answer) {
  const want = Buffer.from(healthProof(token, challenge, port, answer.pid, answer.version));
  const got = Buffer.from(String(answer.proof));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// src/hooks/ensureHub.ts
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function get(port, p, headers = {}) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: p, headers, timeout: 500 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => {
        if (body.length < 4096) body += c;
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      res.on("error", () => resolve(null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", (e) => resolve(e.code === "ECONNREFUSED" ? "refused" : null));
  });
}
var parse = (body) => {
  try {
    const j = JSON.parse(body);
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
};
async function checkHealth(port, challenge) {
  const r = await get(port, `/api/health?challenge=${challenge}`);
  if (r === "refused" || r === null) return r;
  const j = parse(r.body);
  if (r.status !== 200 || !j || j.ok !== true || typeof j.version !== "string") return null;
  if (typeof j.pid === "number" && typeof j.proof === "string") return { ok: true, version: j.version, pid: j.pid, proof: j.proof };
  return "unproven";
}
async function identifyHub(port) {
  const r = await get(port, "/api/health");
  if (r === "refused" || r === null || r.status !== 200) return null;
  const j = parse(r.body);
  if (!j || j.ok !== true || typeof j.version !== "string") return null;
  return typeof j.pid === "number" ? { ok: true, version: j.version, pid: j.pid } : { ok: true, version: j.version };
}
async function hubAcceptsToken(port, token) {
  const r = await get(port, "/api/config", { authorization: `Bearer ${token}` });
  return r !== "refused" && r !== null && r.status === 200;
}
function hubSpawnOptions() {
  return { detached: true, stdio: "ignore", windowsHide: true, cwd: os2.homedir() };
}
function defaultSpawnHub() {
  const hubPath = path2.join(path2.dirname(fileURLToPath(import.meta.url)), "hub.mjs");
  spawn(process.execPath, [hubPath], hubSpawnOptions()).unref();
}
function readHub() {
  try {
    const { port, pid } = JSON.parse(fs.readFileSync(paths().hubJson, "utf8"));
    const token = fs.readFileSync(paths().token, "utf8").trim();
    if (typeof port !== "number" || !token) return null;
    return { port, token, pid: typeof pid === "number" ? pid : null };
  } catch {
    return null;
  }
}
var urlOf = (h) => `http://127.0.0.1:${h.port}/#token=${h.token}`;
async function ensureHub(opts = {}) {
  return await run(opts, false);
}
async function run(opts, replaceOnly) {
  const VERSION2 = opts.version ?? VERSION;
  const health = opts.health ?? checkHealth;
  const identify = opts.identify ?? identifyHub;
  const tokenAccepted = opts.tokenAccepted ?? hubAcceptsToken;
  const isAlive2 = opts.isAlive ?? isAlive;
  const kill = opts.kill ?? ((pid) => {
    try {
      process.kill(pid);
    } catch {
    }
  });
  const pollMs = opts.pollMs ?? 100;
  const timeoutMs = opts.timeoutMs ?? 5e3;
  const stalledWaitMs = opts.stalledWaitMs ?? 5e3;
  let foreignPid;
  const check = async (h) => {
    const challenge = newChallenge();
    const r = await health(h.port, challenge);
    foreignPid = void 0;
    if (r === null) return "silent";
    if (r === "refused" || r === "unproven") return r;
    if (proofMatches(h.token, challenge, h.port, r)) return r;
    foreignPid = r.pid;
    return "foreign";
  };
  const proven = async (h) => {
    const r = await check(h);
    return typeof r === "string" ? null : r;
  };
  const stop = async (pid) => {
    kill(pid);
    const until = Date.now() + 3e3;
    while (isAlive2(pid) && Date.now() < until) await sleep(50);
  };
  const hub = readHub();
  if (!hub && replaceOnly) return null;
  let replacing = false;
  const replace = async (pid) => {
    replacing = true;
    await opts.beforeReplace?.({ port: hub.port, token: hub.token });
    await stop(pid);
  };
  if (hub) {
    let r = await check(hub);
    const until = Date.now() + stalledWaitMs;
    while (r === "silent" && hub.pid !== null && isAlive2(hub.pid) && Date.now() < until) {
      await sleep(Math.max(pollMs, 50));
      r = await check(hub);
    }
    const unverified = (version) => opts.notice?.(
      `AI Chat Center: an older AI Chat Center hub (version ${version.slice(0, 32)}) seems to still run on port ${hub.port}, but it could not be verified, so it was not stopped. Restart the computer (or stop that process) so that app messages are not sent through it: they would not be delivered.`
    );
    if (typeof r !== "string") {
      if (!(compareVersions(r.version, VERSION2) < 0)) return replaceOnly ? null : urlOf(hub);
      if (hub.pid !== null && r.pid === hub.pid) await replace(hub.pid);
      else unverified(r.version);
    } else if ((r === "unproven" || r === "foreign") && hub.pid !== null && isAlive2(hub.pid)) {
      const challengedPid = r === "foreign" ? foreignPid : void 0;
      const id = await identify(hub.port);
      if (id && compareVersions(id.version, VERSION2) < 0) {
        const reported = id.pid ?? challengedPid;
        const ours = reported !== void 0 && reported === hub.pid && !await tokenAccepted(hub.port, crypto2.randomBytes(32).toString("hex")) && await tokenAccepted(hub.port, hub.token);
        if (ours) await replace(hub.pid);
        else unverified(id.version);
      }
    }
  }
  if (replaceOnly && !replacing) return null;
  (opts.spawnHub ?? defaultSpawnHub)();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(pollMs);
    const cur = readHub();
    if (!cur) continue;
    const h = await proven(cur);
    if (h && compareVersions(h.version, VERSION2) >= 0) return urlOf(cur);
  }
  throw new Error("AI Chat Center hub did not start in time");
}

// src/hooks/openWindow.ts
import fs2 from "node:fs";
import path3 from "node:path";
import { spawn as nodeSpawn } from "node:child_process";
var LINUX_NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"];
var MAC_APPS = [
  "Google Chrome.app/Contents/MacOS/Google Chrome",
  "Chromium.app/Contents/MacOS/Chromium",
  "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
];
var WIN_EXES = [
  ["Google", "Chrome", "Application", "chrome.exe"],
  ["Microsoft", "Edge", "Application", "msedge.exe"]
];
var WIN_BASES = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"];
function isExecutableFile(p, platform = process.platform, checks = {}) {
  const stat = checks.stat ?? fs2.statSync;
  const access = checks.access ?? fs2.accessSync;
  try {
    if (!stat(p).isFile()) return false;
    if (platform !== "win32") access(p, fs2.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function findBrowser(env = process.env, platform = process.platform, exists = (p) => isExecutableFile(p, platform)) {
  const ok = (p) => {
    try {
      return exists(p);
    } catch {
      return false;
    }
  };
  let candidates;
  if (platform === "darwin") {
    const roots = ["/Applications", ...env.HOME && path3.posix.isAbsolute(env.HOME) ? [path3.posix.join(env.HOME, "Applications")] : []];
    candidates = MAC_APPS.flatMap((app) => roots.map((r) => path3.posix.join(r, app)));
  } else if (platform === "win32") {
    const bases = WIN_BASES.map((k) => env[k]).filter((b) => !!b && path3.win32.isAbsolute(b));
    candidates = WIN_EXES.flatMap((exe) => bases.map((b) => path3.win32.join(b, ...exe)));
  } else {
    const dirs = (env.PATH ?? "").split(path3.posix.delimiter).filter((d) => path3.posix.isAbsolute(d));
    candidates = LINUX_NAMES.flatMap((n) => dirs.map((d) => path3.posix.join(d, n)));
  }
  return candidates.find(ok) ?? null;
}
function findDefaultOpener(env = process.env, platform = process.platform, exists = (p) => isExecutableFile(p, platform)) {
  const ok = (p) => {
    try {
      return exists(p);
    } catch {
      return false;
    }
  };
  if (platform === "darwin") return ok("/usr/bin/open") ? { cmd: "/usr/bin/open", args: [] } : null;
  if (platform === "win32") {
    const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
    if (!root || !path3.win32.isAbsolute(root)) return null;
    const exe2 = path3.win32.join(root, "System32", "rundll32.exe");
    return ok(exe2) ? { cmd: exe2, args: ["url.dll,FileProtocolHandler"] } : null;
  }
  const dirs = (env.PATH ?? "").split(path3.posix.delimiter).filter((d) => path3.posix.isAbsolute(d));
  const exe = dirs.map((d) => path3.posix.join(d, "xdg-open")).find(ok);
  return exe ? { cmd: exe, args: [] } : null;
}
function openAppWindow(browser, url, deps = {}) {
  const spawn2 = deps.spawn ?? nodeSpawn;
  try {
    const child = spawn2(browser, [`--app=${url}`, "--new-window"], { detached: true, stdio: "ignore", shell: false });
    child.on?.("error", (e) => {
      try {
        deps.onError?.(`app window: could not start ${browser}: ${String(e?.message ?? e).split(url).join("<url>")}`);
      } catch {
      }
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
function openDefaultBrowser(opener, url, deps = {}) {
  const spawn2 = deps.spawn ?? nodeSpawn;
  try {
    const child = spawn2(opener.cmd, [...opener.args, url], { detached: true, stdio: "ignore", shell: false, windowsHide: true });
    child.on?.("error", (e) => {
      try {
        deps.onError?.(`app tab: could not start ${opener.cmd}: ${String(e?.message ?? e).split(url).join("<url>")}`);
      } catch {
      }
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
var CODE_RE = /^[0-9a-f]{64}$/;
async function launchAppWindow(hubUrl, deps = {}, sessionId) {
  const browser = (deps.findBrowser ?? (() => findBrowser()))();
  const opener = browser ? null : (deps.findDefaultOpener ?? (() => findDefaultOpener()))();
  if (!browser && !opener) return false;
  const u = new URL(hubUrl);
  const token = new URLSearchParams(u.hash.slice(1)).get("token");
  if (u.protocol !== "http:" || u.hostname !== "127.0.0.1" || !token) throw new Error("app window: unexpected hub url");
  const doFetch = deps.fetch ?? fetch;
  const res = await doFetch(`${u.origin}/api/pair-code`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(sessionId ? { sessionId } : {}),
    signal: AbortSignal.timeout(deps.timeoutMs ?? 2e3)
  });
  if (!res.ok) throw new Error(`app window: pair-code answered ${res.status}`);
  let answer;
  try {
    answer = await res.json();
  } catch {
    throw new Error("app window: pair-code answer is not JSON");
  }
  if (answer?.live === true) return "reused";
  if (deps.display === false) return "no-display";
  const code = answer?.code;
  if (typeof code !== "string" || !CODE_RE.test(code)) throw new Error("app window: pair-code answer has no valid code");
  const appUrl = `${u.origin}/#pair=${code}`;
  if (browser) {
    if (!openAppWindow(browser, appUrl, deps)) throw new Error(`app window: could not start ${browser}`);
    return "opened";
  }
  if (!openDefaultBrowser(opener, appUrl, deps)) throw new Error(`app tab: could not start ${opener.cmd}`);
  return "tab";
}

// src/core/logFile.ts
import fs3 from "node:fs";
import path4 from "node:path";

// src/shared/redact.ts
var SECRET_SHAPES = [
  /([#?&](?:token|pair)=)([0-9a-fA-F]{64})(?![0-9A-Za-z_-])/g,
  /(AI Chat Center key: *)(\S+)/g,
  /(\[AI Chat Center message id=[^\]\s]+ key=)(?!\[redacted\])([^\]\s]+)/g
];
var LINK_VALUE_LEN = 64;
var CUT_LINK_VALUE = /[#?&](?:token|pair)=([0-9a-fA-F]{1,63})$/i;
var HEX_HEAD = /^[0-9a-fA-F]+/;
function cutLinkRest(prev, line, indent = 0) {
  const cut = CUT_LINK_VALUE.exec(prev.trimEnd());
  if (!cut) return 0;
  const head = HEX_HEAD.exec(line.slice(indent));
  return head && cut[1].length + head[0].length === LINK_VALUE_LEN ? head[0].length : 0;
}
function cutLinkHead(line, next, nextIndent = 0) {
  return cutLinkRest(line, next, nextIndent) > 0 ? CUT_LINK_VALUE.exec(line.trimEnd())?.[1].length ?? 0 : 0;
}
function cutLinkRuns(lines) {
  const out = /* @__PURE__ */ new Map();
  for (let i = 0; i < lines.length; i++) {
    const end = lines[i].trimEnd();
    const cut = CUT_LINK_VALUE.exec(end);
    if (!cut) continue;
    const found = [[i, [end.length - cut[1].length, end.length]]];
    let total = cut[1].length;
    for (let j = i + 1; j < lines.length && total < LINK_VALUE_LEN; j++) {
      const indent = lines[j].length - lines[j].trimStart().length;
      const head = HEX_HEAD.exec(lines[j].slice(indent));
      if (!head) break;
      total += head[0].length;
      found.push([j, [indent, indent + head[0].length]]);
      if (indent + head[0].length < lines[j].trimEnd().length) break;
    }
    if (total !== LINK_VALUE_LEN || found.length < 3) continue;
    for (const [k, r] of found) out.set(k, [...out.get(k) ?? [], r]);
  }
  return out;
}
var LINK_VALUE_MASK = "\u2022\u2022\u2022\u2022";
function redactSecretShapes(text) {
  let s = text;
  if (/[#?&](?:token|pair)=/i.test(s)) {
    const lines = s.split("\n");
    const cuts = [];
    for (let i = 1; i < lines.length; i++) {
      const indent = lines[i].length - lines[i].trimStart().length;
      const rest = cutLinkRest(lines[i - 1], lines[i], indent);
      if (rest > 0) cuts.push({ i, head: cutLinkHead(lines[i - 1], lines[i], indent), rest, indent });
    }
    for (const { i, head, rest, indent } of cuts) {
      lines[i] = lines[i].slice(0, indent) + LINK_VALUE_MASK + lines[i].slice(indent + rest);
      const prev = lines[i - 1].trimEnd();
      lines[i - 1] = prev.slice(0, prev.length - head) + LINK_VALUE_MASK;
    }
    for (const [i, ranges] of cutLinkRuns(lines)) {
      for (const [a, b] of [...ranges].sort((x, y) => y[0] - x[0])) lines[i] = lines[i].slice(0, a) + LINK_VALUE_MASK + lines[i].slice(b);
    }
    s = lines.join("\n");
  }
  const [link, ...keys] = SECRET_SHAPES;
  s = s.replace(link, `$1${LINK_VALUE_MASK}`);
  for (const re of keys) s = s.replace(re, "$1[redacted]");
  return s;
}

// src/core/logFile.ts
var LOG_MAX_BYTES = 5 * 1024 * 1024;
var LOG_CHECK_EVERY = 200;
function sizeOf(file) {
  try {
    return fs3.statSync(file).size;
  } catch {
    return 0;
  }
}
function createLogWriter(file, opts = {}) {
  const maxBytes = opts.maxBytes ?? LOG_MAX_BYTES;
  const checkEvery = opts.checkEvery ?? LOG_CHECK_EVERY;
  const now = opts.now ?? (() => /* @__PURE__ */ new Date());
  let size = null;
  let writes = 0;
  const rotateIfDue = () => {
    if (size === null || size >= maxBytes || writes >= checkEvery) {
      size = sizeOf(file);
      writes = 0;
    }
    if (size < maxBytes) return;
    try {
      fs3.renameSync(file, `${file}.1`);
    } catch {
    }
    size = sizeOf(file);
  };
  return (line) => {
    try {
      rotateIfDue();
      const text = `${now().toISOString()} ${redactSecretShapes(line)}
`;
      fs3.appendFileSync(file, text, { mode: FILE_MODE });
      size = (size ?? 0) + Buffer.byteLength(text);
      writes++;
    } catch {
    }
  };
}
var writers = /* @__PURE__ */ new Map();
function logLine(name, line) {
  try {
    const dir = paths().logDir;
    const file = path4.join(dir, name);
    let w = writers.get(file);
    if (!w) {
      fs3.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
      w = createLogWriter(file);
      writers.set(file, w);
    }
    w(line);
  } catch {
  }
}

// src/hooks/open.ts
async function openApp(deps = {}) {
  const log = deps.log ?? launcherLog;
  try {
    const url = await (deps.ensureHub ?? ((notice) => ensureHub({ notice })))(log);
    const r = await (deps.launch ?? launchAppWindow)(url, { onError: log });
    if (r === false) {
      log("launcher: no browser found");
      return "no-browser";
    }
    return r;
  } catch (e) {
    log(`launcher: ${e instanceof Error ? e.message : String(e)}`);
    return "failed";
  }
}
function launcherLog(msg) {
  logLine("launcher.log", msg);
}

// src/bin/open.ts
process.noDeprecation = true;
void openApp().then(() => process.exit(0));
