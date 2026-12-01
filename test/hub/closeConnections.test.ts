import http from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { closeAllConnections } from '../../src/hub/server.js';

// Node 18.0–18.1 have no server.closeAllConnections (the README promises Node 18+).
describe('closeAllConnections', () => {
  it('uses the server method where Node has it', () => {
    const server = http.createServer();
    const spy = vi.spyOn(server, 'closeAllConnections').mockImplementation(() => {});
    const socket = { destroy: vi.fn() };
    closeAllConnections(server, [socket]);
    expect(spy).toHaveBeenCalledOnce();
    expect(socket.destroy).not.toHaveBeenCalled();
  });
  it('destroys the tracked sockets where it is missing', () => {
    const server = { closeAllConnections: undefined } as unknown as http.Server;
    const a = { destroy: vi.fn() };
    const b = { destroy: vi.fn() };
    closeAllConnections(server, new Set([a, b]));
    expect(a.destroy).toHaveBeenCalledOnce();
    expect(b.destroy).toHaveBeenCalledOnce();
  });
});
