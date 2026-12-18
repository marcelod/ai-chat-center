import type http from 'node:http';
import type { HubOptions } from '../hubOptions.js';
import type { Provider } from '../providerApi.js';
import type { ProviderChange } from '../../shared/types.js';
import { listRegistrations } from '../../core/registry.js';
import { HttpError } from '../http.js';
import { queryLiveSessions, type LiveList } from '../status.js';
import { isGitFolder, knownFolders } from '../folders.js';
import { resolveClaude } from '../../core/claudePath.js';

/** `claude` (or `script`) is nowhere: the answer every route that runs it gives, which the app explains. */
export const claudeMissingHttp = () => new HttpError(503, 'claude not found on the PATH', 'claude-missing');

/**
 * A group of API routes. It answers a request it recognises and returns anything but `false` (even when it
 * throws an HttpError the hub turns into the answer); `false` means "not mine", and the hub tries the next group.
 */
export type Route = (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => Promise<boolean | void>;

/** What the route groups share: the hub's options and the lookups and state more than one group uses. */
export interface HubContext {
  opts: HubOptions;
  provider: Provider;
  token: string;
  log: (msg: string) => void;
  now: () => number;
  bgPlatform: NodeJS.Platform;
  listLive: () => Promise<LiveList | null>;
  /** A failed `claude agents` lookup; `claude-missing` when the hub cannot find the command (the app says so). */
  liveFailed: () => HttpError;
  /** Throws `claude-missing` (503) when the full path of `claude` is nowhere: checked before a route runs it. */
  requireClaude: () => void;
  isGit: (p: string) => Promise<boolean>;
  folders: () => ReturnType<typeof knownFolders>;
  fanOut: (c: ProviderChange) => void;
  /** Sessions with a command being typed: one at a time each. */
  typing: Set<string>;
}

export function createHubContext(opts: HubOptions, fanOut: (c: ProviderChange) => void): HubContext {
  const { provider, token } = opts;
  const log = opts.log ?? (() => {});
  const listLive = opts.bg?.listLive ?? (() => queryLiveSessions());
  const liveFailed = () =>
    (listLive as Partial<{ claudeMissing(): boolean }>).claudeMissing?.()
      ? claudeMissingHttp()
      : new HttpError(503, 'could not list running sessions');
  const claude = opts.bg?.claude ?? resolveClaude;
  const requireClaude = () => {
    if (!claude()) throw claudeMissingHttp();
  };
  const isGit = opts.bg?.isGitFolder ?? isGitFolder;
  const bgPlatform = opts.bg?.platform ?? process.platform;
  const folders = async () => knownFolders(await listRegistrations(), await listLive(), opts.bg?.folderExists, isGit, bgPlatform);
  const typing = new Set<string>();
  const now = opts.now ?? Date.now;
  return { opts, provider, token, log, now, bgPlatform, listLive, liveFailed, requireClaude, isGit, folders, fanOut, typing };
}

/** A request to `/api/sessions/<id>/<action>`, its session id already decoded and checked. */
export interface SessionRequest {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  method: string;
  sid: string;
  /** The match of the session action pattern: [2] the action, [3] the tool use id of `questions/<id>`. */
  m: RegExpExecArray;
}

/** Handles the session actions it knows (anything but `false`), else `false`. */
export type SessionRoute = (r: SessionRequest) => Promise<boolean | void>;
