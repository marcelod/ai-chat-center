import { describe, expect, it } from 'vitest';
import { MAX_BODY, checkMarketplace, rawPluginJsonUrl, validPluginPath, validRef, validRepo } from '../../../src/hub/updateCheck/marketplace.js';
import type { MarketplaceInstall } from '../../../src/shared/updateCheck.js';

const INSTALL: MarketplaceInstall = { kind: 'marketplace', configDir: '/home/u/.claude', repo: 'marcelod/ai-chat-center', pluginPath: 'plugin' };
// The real file (411 bytes, spec "Findings → Marketplace install" 4).
const PLUGIN_JSON = JSON.stringify({ name: 'ai-chat-center', version: '0.9.16', description: 'Follow and reply to your terminal AI coding sessions.' });

type Call = { url: string; init: RequestInit | undefined };
function fakeFetch(respond: (url: string, init: RequestInit | undefined) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return respond(url, init);
  }) as typeof fetch;
  return { fetch: f, calls };
}

/** A fetch that never answers until its signal aborts, as a stalled connection. */
const hangingFetch = (onBody = false) =>
  fakeFetch((_url, init) => {
    const signal = init?.signal as AbortSignal;
    const aborted = () => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
    if (!onBody) return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(aborted())));
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"version":'));
        signal.addEventListener('abort', () => c.error(aborted()));
      },
    });
    return new Response(body, { status: 200 });
  });

describe('checkMarketplace', () => {
  it('reads the version from the raw plugin.json on the default branch, without credentials or redirects', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(PLUGIN_JSON, { status: 200 }));
    expect(await checkMarketplace(INSTALL, { fetch })).toEqual({ ok: true, latest: '0.9.16' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://raw.githubusercontent.com/marcelod/ai-chat-center/HEAD/plugin/.claude-plugin/plugin.json');
    expect(calls[0].init).toMatchObject({ credentials: 'omit', redirect: 'manual' });
    expect(calls[0].init?.headers).toBeUndefined();
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns whatever version is upstream, the same or older (the caller compares)', async () => {
    for (const v of ['0.9.14', '0.9.16', '10.0.0']) {
      const { fetch } = fakeFetch(() => new Response(JSON.stringify({ version: v }), { status: 200 }));
      expect(await checkMarketplace(INSTALL, { fetch })).toEqual({ ok: true, latest: v });
    }
  });

  it('honours the source ref and a plugin at the repository root', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(PLUGIN_JSON, { status: 200 }));
    await checkMarketplace({ ...INSTALL, ref: 'release/1.x' }, { fetch });
    await checkMarketplace({ ...INSTALL, pluginPath: '' }, { fetch });
    expect(calls.map((c) => c.url)).toEqual([
      'https://raw.githubusercontent.com/marcelod/ai-chat-center/release/1.x/plugin/.claude-plugin/plugin.json',
      'https://raw.githubusercontent.com/marcelod/ai-chat-center/HEAD/.claude-plugin/plugin.json',
    ]);
  });

  it('a missing file or private repository is http-404; a redirect is not followed', async () => {
    expect(await checkMarketplace(INSTALL, { fetch: fakeFetch(() => new Response('404: Not Found', { status: 404 })).fetch })).toEqual({ ok: false, error: 'http-404' });
    const moved = fakeFetch(() => new Response(null, { status: 301, headers: { location: 'https://evil.example/' } }));
    expect(await checkMarketplace(INSTALL, { fetch: moved.fetch })).toEqual({ ok: false, error: 'http-301' });
    expect(moved.calls).toHaveLength(1);
  });

  it('a stalled request or body times out', async () => {
    expect(await checkMarketplace(INSTALL, { fetch: hangingFetch().fetch, timeoutMs: 20 })).toEqual({ ok: false, error: 'timeout' });
    expect(await checkMarketplace(INSTALL, { fetch: hangingFetch(true).fetch, timeoutMs: 20 })).toEqual({ ok: false, error: 'timeout' });
  });

  it('a network failure is "network", without the error text (it may hold a host or a path)', async () => {
    const { fetch } = fakeFetch(() => {
      throw new TypeError('fetch failed: getaddrinfo ENOTFOUND raw.githubusercontent.com /home/u/secret');
    });
    expect(await checkMarketplace(INSTALL, { fetch })).toEqual({ ok: false, error: 'network' });
  });

  it('malformed JSON is bad-json', async () => {
    for (const body of ['{"version": "0.9.16"', '', '<html>rate limited</html>']) {
      const { fetch } = fakeFetch(() => new Response(body, { status: 200 }));
      expect(await checkMarketplace(INSTALL, { fetch })).toEqual({ ok: false, error: 'bad-json' });
    }
  });

  it('a missing or malformed version is bad-version', async () => {
    for (const body of [{}, { version: 916 }, { version: '0.9' }, { version: '0.9.16-beta.1' }, { version: ' 0.9.16' }, { version: '0.9.16\n' }, ['0.9.16'], '0.9.16', null]) {
      const { fetch } = fakeFetch(() => new Response(JSON.stringify(body), { status: 200 }));
      expect(await checkMarketplace(INSTALL, { fetch })).toEqual({ ok: false, error: 'bad-version' });
    }
  });

  it('a body over the cap is too-large, with or without content-length', async () => {
    const big = JSON.stringify({ version: '0.9.16', pad: 'x'.repeat(MAX_BODY) });
    const declared = fakeFetch(() => new Response(big, { status: 200, headers: { 'content-length': String(big.length) } }));
    expect(await checkMarketplace(INSTALL, { fetch: declared.fetch })).toEqual({ ok: false, error: 'too-large' });
    const chunk = new Uint8Array(16 * 1024).fill(32);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += chunk.byteLength;
        c.enqueue(chunk);
      },
    });
    const undeclared = fakeFetch(() => new Response(stream, { status: 200 }));
    expect(await checkMarketplace(INSTALL, { fetch: undeclared.fetch })).toEqual({ ok: false, error: 'too-large' });
    expect(sent).toBeLessThan(MAX_BODY + 4 * chunk.byteLength);
  });

  it('rejects an unsafe repo, ref or plugin path before any request', async () => {
    const bad: Partial<MarketplaceInstall>[] = [
      { repo: '../x' },
      { repo: 'owner/..' },
      { repo: 'owner/.' },
      { repo: 'owner' },
      { repo: 'a/b/c' },
      { repo: 'own er/x' },
      { repo: 'owner/x?y' },
      { repo: '-owner/x' },
      { repo: 'evil.com@owner/x' },
      { ref: '../../other/repo' },
      { ref: 'main/../x' },
      { ref: 'a b' },
      { ref: '' },
      { ref: '-x' },
      { ref: '/main' },
      { ref: 'main/' },
      { ref: 'a//b' },
      { ref: 'main?x=1' },
      { ref: 'main#x' },
      { ref: 'x'.repeat(201) },
      { pluginPath: '..' },
      { pluginPath: 'a/../..' },
      { pluginPath: './plugin' },
      { pluginPath: '/abs' },
      { pluginPath: 'plugin/' },
      { pluginPath: 'a b' },
      { pluginPath: 'a%2e%2e' },
    ];
    for (const b of bad) {
      const { fetch, calls } = fakeFetch(() => new Response(PLUGIN_JSON, { status: 200 }));
      expect(await checkMarketplace({ ...INSTALL, ...b }, { fetch }), JSON.stringify(b)).toEqual({ ok: false, error: 'bad-install' });
      expect(calls).toHaveLength(0);
    }
  });
});

describe('validation helpers', () => {
  it('accepts real repositories, refs and plugin paths', () => {
    expect(validRepo('marcelod/ai-chat-center')).toBe(true);
    expect(validRepo('anthropics/claude-plugins-official')).toBe(true);
    expect(validRepo('Meeta-Solutions/meeta.claude_plugins')).toBe(true);
    expect(validRef('HEAD')).toBe(true);
    expect(validRef('v1.2.3')).toBe(true);
    expect(validRef('feat/new-version_notice')).toBe(true);
    expect(validRef('22f0b463e7a5e579904dd6211a520321035526f7')).toBe(true);
    expect(validPluginPath('')).toBe(true);
    expect(validPluginPath('plugin')).toBe(true);
    expect(validPluginPath('packages/ai-chat-center')).toBe(true);
  });

  it('rawPluginJsonUrl stays on raw.githubusercontent.com', () => {
    const url = rawPluginJsonUrl(INSTALL);
    expect(url && new URL(url).host).toBe('raw.githubusercontent.com');
    expect(rawPluginJsonUrl({ ...INSTALL, repo: 'a/..' })).toBeNull();
  });
});
