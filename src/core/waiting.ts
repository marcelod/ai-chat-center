import { paths } from './paths.js';
import { plainReader, removeFile, writeJsonAtomic, type StateReader } from './fsAtomic.js';

export type WaitingKind = 'permission' | 'input' | 'question';

export async function setWaiting(sid: string, kind: WaitingKind): Promise<void> {
  await writeJsonAtomic(paths().waitingFile(sid), { kind, at: new Date().toISOString() });
}

export async function clearWaiting(sid: string): Promise<void> {
  await removeFile(paths().waitingFile(sid));
}

export async function getWaiting(sid: string, read: StateReader = plainReader): Promise<{ kind: WaitingKind; at: string } | null> {
  return read.json(paths().waitingFile(sid));
}
