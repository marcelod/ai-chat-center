// What the demo captures: the screenshots (each in the light and the dark theme) and the clips.
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './env.mjs';
import { encode } from './cdp.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const locales = {};
/** The app's own strings, so the same steps work in both languages. */
function t(lang, key, vars = {}) {
  locales[lang] ??= JSON.parse(fs.readFileSync(path.join(REPO, 'src', 'core', 'locales', `${lang}.json`), 'utf8'));
  const v = key.split('.').reduce((o, k) => o?.[k], locales[lang]);
  if (typeof v !== 'string') throw new Error(`no string ${key} in ${lang}`);
  return v.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
}

const SHOT = { width: 1440, height: 900, scale: 2 };
const CLIP = { width: 1280, height: 720, scale: 1.5 };

// ---- page helpers --------------------------------------------------------------------------------------------

/** A fresh app page: storage cleared, the theme set, the list loaded. */
async function fresh(page, c, { theme = 'light', size = SHOT } = {}) {
  await page.viewport(size.width, size.height, size.scale);
  // A first load opens the app; later ones reload it (a navigation to the same URL is only a hash change).
  if (!(await page.eval('location.port')).length) await page.goto(c.world.appUrl());
  await page.eval(`localStorage.clear(); localStorage.setItem('acc.theme', ${JSON.stringify(theme)}); true`);
  await page.reload();
  await page.waitFor((n) => [...document.querySelectorAll('span')].some((e) => e.textContent.trim() === n), { args: [c.sc.weather.name], timeout: 20_000 });
  await sleep(800);
}

const setTheme = (page, theme) => page.eval(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}; localStorage.setItem('acc.theme', ${JSON.stringify(theme)}); true`);

/** Where the smallest visible element whose own text is exactly `text` is (null when none). */
function locate(page, text, selector = '*') {
  return page.run(
    (txt, sel) => {
      const els = [...document.querySelectorAll(sel)].filter((e) => e.textContent.trim() === txt && e.getClientRects().length && e.id !== '__demo_cursor');
      const el = els.sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length)[0];
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
    text,
    selector,
  );
}

async function clickText(page, text, { selector = '*', timeout = 20_000 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const at = await locate(page, text, selector);
    if (at) return page.mouse(at.x, at.y);
    if (Date.now() > end) throw new Error(`no element with the text ${JSON.stringify(text)}`);
    await sleep(200);
  }
}

const clickLabel = (page, label) => page.click(`[aria-label="${label}"]`);

const waitText = (page, text, timeout = 30_000) =>
  page.waitFor((txt) => document.body.innerText.includes(txt), { args: [text], timeout });

async function openChat(page, c, name) {
  await clickText(page, name, { selector: 'span' });
  await page.waitFor((n) => !!document.querySelector(`textarea[placeholder*="${n}"]`), { args: [name], timeout: 10_000 });
  await sleep(1200);
}

/** Types into the open conversation's composer and sends with Enter. */
async function send(page, name, text, opts) {
  await page.click(`textarea[placeholder*="${name}"]`);
  await page.type(text, opts);
  await sleep(400);
  await page.key('Enter');
}

/** Fails when the page shows the token or anything of the machine outside the sandbox. */
async function guard(page, c, what) {
  const text = await page.eval('document.documentElement.innerText + " " + document.title + " " + location.pathname');
  const hit = c.forbidden().find((f) => text.includes(f));
  if (hit) throw new Error(`${what}: the page shows something private (${hit === c.world.token ? 'the token' : hit})`);
}

/** Screenshots the current page in the light theme, then the dark one. */
async function both(page, c, name, themes = ['light', 'dark']) {
  const dir = path.join(c.OUT, 'screenshots', ...(c.lang === 'en' ? [] : [c.lang]));
  for (const theme of themes) {
    await setTheme(page, theme);
    await sleep(700);
    await guard(page, c, name);
    const file = path.join(dir, `${name}-${theme}.png`);
    await page.screenshot(file);
    c.log(`shot ${path.relative(c.OUT, file)}`);
  }
}

/** Marks sessions as working for a while (the overview and the list show them so). */
function working(c, keys) {
  for (const k of keys) {
    const s = c.world.sessions.get(c.sc[k].sid);
    c.world.setAgent(s.sid, { status: 'busy' });
    c.world.setBusy(s.sid);
  }
  return () => {
    for (const k of keys) {
      const s = c.world.sessions.get(c.sc[k].sid);
      c.world.setAgent(s.sid, { status: 'idle' });
      c.world.clearBusy(s.sid);
    }
  };
}

/** Plays the docs-site question up to the card (the answer is up to the caller). */
async function askDocs(page, c, opts) {
  const { docs } = c.sc;
  await openChat(page, c, docs.name);
  await send(page, docs.name, docs.reply, opts);
  await waitText(page, docs.question[0].question, 30_000);
  await page.waitFor((label) => [...document.querySelectorAll('button')].some((b) => b.textContent.includes(label)), { args: [docs.question[0].options[0].label] });
  await sleep(1200);
}

async function answerDocs(page, c) {
  const { docs } = c.sc;
  const opt = docs.question[0].options[0];
  const at = await page.waitFor(
    (label) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(label));
      if (!b) return null;
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
    { args: [opt.label] },
  );
  await page.mouse(at.x, at.y);
  await sleep(700);
  await clickText(page, t(c.lang, 'ui.question.send'), { selector: 'button' });
  await waitText(page, '.ci/deploy-docs.yml', 30_000);
  await sleep(1500);
}

// ---- screenshots ---------------------------------------------------------------------------------------------

export const SHOTS = [
  {
    name: '01-hero',
    async run(page, c) {
      await fresh(page, c);
      await openChat(page, c, c.sc.weather.name);
      await both(page, c, this.name);
    },
  },
  {
    name: '02-code-and-table',
    async run(page, c) {
      await fresh(page, c);
      await openChat(page, c, c.sc.recipe.name);
      await both(page, c, this.name);
    },
  },
  {
    name: '03-question',
    async run(page, c) {
      await fresh(page, c);
      await askDocs(page, c, { delay: 5 });
      await both(page, c, '03-question');
      await setTheme(page, 'light');
      await answerDocs(page, c);
      await both(page, c, '03-question-answered');
    },
  },
  {
    name: '04-background',
    async run(page, c) {
      await fresh(page, c);
      await openChat(page, c, c.sc.checkout.name);
      await both(page, c, '04-background-waiting');
      await openChat(page, c, c.sc.inventory.name);
      await both(page, c, '04-background-working');
      await openChat(page, c, c.sc.releaseNotes.name);
      await both(page, c, '04-background-done');
    },
  },
  {
    name: '05-overview',
    async run(page, c) {
      const done = working(c, ['weather', 'recipe']);
      try {
        await fresh(page, c);
        await sleep(2500);
        await page.click('[aria-label^="' + t(c.lang, 'ui.overview.open').split('{')[0].trim() + '"]');
        await sleep(1500);
        await both(page, c, this.name);
      } finally {
        done();
      }
    },
  },
  {
    name: '06-schedules',
    async run(page, c) {
      await fresh(page, c);
      await clickLabel(page, t(c.lang, 'ui.schedules.open'));
      await sleep(1500);
      await both(page, c, this.name);
    },
  },
  {
    name: '07-scene',
    async run(page, c) {
      await fresh(page, c);
      await openChat(page, c, c.sc.portfolio.name);
      await sleep(2000);
      await both(page, c, this.name);
    },
  },
  {
    name: '08-side-by-side',
    async run(page, c) {
      await fresh(page, c);
      await openChat(page, c, c.sc.weather.name);
      await clickLabel(page, t(c.lang, 'ui.split.rowMenu', { name: c.sc.recipe.name }));
      await sleep(400);
      await clickText(page, t(c.lang, 'ui.split.openBeside'), { selector: '[role=menuitem]' });
      await sleep(2000);
      await both(page, c, this.name);
    },
  },
  {
    name: '09-settings',
    async run(page, c) {
      // Loaded once per theme: the theme picker shows the theme the page loaded with.
      for (const theme of ['light', 'dark']) {
        await fresh(page, c, { theme });
        await clickLabel(page, t(c.lang, 'ui.settings'));
        await sleep(1200);
        await both(page, c, this.name, [theme]);
      }
    },
  },
];

// ---- clips ---------------------------------------------------------------------------------------------------

async function record(page, c, name, fn, { poster = 3 } = {}) {
  const rec = await page.startRecording({ width: Math.round(CLIP.width * CLIP.scale), height: Math.round(CLIP.height * CLIP.scale) });
  let frames;
  try {
    await fn();
  } finally {
    frames = await rec.stop();
  }
  await guard(page, c, name);
  const dir = path.join(c.OUT, 'video', ...(c.lang === 'en' ? [] : [c.lang]));
  const r = encode(frames, { dir, name, width: 1920, height: 1080, poster });
  c.log(`clip ${name}: ${frames.length} frames, ${r.seconds.toFixed(1)} s`);
}

async function clipStart(page, c, theme = 'light') {
  await fresh(page, c, { theme, size: CLIP });
  await page.showCursor();
  await sleep(600);
}

export const CLIPS = [
  {
    name: 'clip-reply',
    async run(page, c) {
      const { weather, recipe } = c.sc;
      await clipStart(page, c);
      await openChat(page, c, recipe.name);
      await record(page, c, this.name, async () => {
        await sleep(1200);
        await openChat(page, c, weather.name);
        await sleep(1200);
        await send(page, weather.name, weather.reply);
        await waitText(page, 'vi.advanceTimersByTime', 40_000);
        await sleep(3500);
      }, { poster: 9 });
    },
  },
  {
    name: 'clip-question',
    async run(page, c) {
      await clipStart(page, c);
      await openChat(page, c, c.sc.pipeline.name);
      await record(page, c, this.name, async () => {
        await sleep(1000);
        await askDocs(page, c);
        await sleep(1500);
        await answerDocs(page, c);
        await sleep(2500);
      }, { poster: 12 });
    },
  },
  {
    name: 'clip-new-session',
    async run(page, c) {
      const { started } = c.sc;
      await clipStart(page, c);
      await openChat(page, c, c.sc.recipe.name);
      await record(page, c, this.name, async () => {
        await sleep(1000);
        await clickLabel(page, t(c.lang, 'ui.newSession.open'));
        await page.waitFor(() => !!document.querySelector('dialog select, [role=dialog] select'), { timeout: 10_000 });
        await sleep(900);
        // The recent-folder select: pick recipe-app (a native select has no clickable options in headless Chrome).
        const box = await page.find('[role=dialog] select, dialog select');
        await page.moveCursor(box.x, box.y);
        await page.run((cwd) => {
          const s = document.querySelector('[role=dialog] select, dialog select');
          const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
          set.call(s, cwd);
          s.dispatchEvent(new Event('change', { bubbles: true }));
        }, c.sc.recipe.cwd);
        await sleep(700);
        await page.click(`input[placeholder="${t(c.lang, 'ui.newSession.namePlaceholder')}"]`);
        await page.type(started.name);
        await sleep(500);
        await clickText(page, t(c.lang, 'ui.newSession.start'), { selector: 'button' });
        await page.waitFor((n) => !!document.querySelector(`textarea[placeholder*="${n}"]`), { args: [started.name], timeout: 30_000 }).catch(async () => {
          await openChat(page, c, started.name);
        });
        await sleep(1500);
        await send(page, started.name, started.reply);
        await waitText(page, started.steps.find((s) => s.say).say.slice(0, 40), 40_000);
        await sleep(3000);
      }, { poster: 22 });
    },
  },
  {
    name: 'clip-overview',
    async run(page, c) {
      await clipStart(page, c);
      await page.click('[aria-label^="' + t(c.lang, 'ui.overview.open').split('{')[0].trim() + '"]');
      await sleep(1200);
      const w = c.world;
      const reset = [];
      await record(page, c, this.name, async () => {
        await sleep(2500);
        // weather-api starts working, then recipe-app needs a permission, inventory-service finishes.
        reset.push(working(c, ['weather']));
        await sleep(3500);
        const r = w.sessions.get(c.sc.recipe.sid);
        w.setAgent(r.sid, { status: 'waiting' });
        w.runNode('hook.mjs', ['notification'], { session_id: r.sid, hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash', cwd: c.sc.recipe.cwd, transcript_path: r.t.file });
        await sleep(3500);
        reset.push(working(c, ['docs']));
        await sleep(3500);
        const inv = w.sessions.get(c.sc.inventory.sid);
        clearInterval(w.ticker);
        inv.t.say(c.lang === 'pt-BR' ? 'Migração concluída: 40 testes passam e a API continua compatível.' : 'Migration done: all 40 tests pass and the API stays backwards compatible.');
        w.setAgent(inv.sid, { status: 'idle', state: 'done' });
        w.clearBusy(inv.sid);
        await sleep(5000);
      }, { poster: 9 });
      for (const r of reset) r();
    },
  },
];
