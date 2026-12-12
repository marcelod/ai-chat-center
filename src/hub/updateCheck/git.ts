// PLACEHOLDER (front 3): replaced by front 1/2 at integration
export type RunGit = (args: string[], opts: { cwd: string; timeoutMs: number }) => Promise<{ code: number; stdout: string; stderr: string } | { error: 'timeout' | 'missing' }>;

export const runGit: RunGit = async () => ({ error: 'missing' });
