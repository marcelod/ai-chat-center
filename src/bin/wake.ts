import { delegateToNewer } from '../hooks/delegate.js';
import { wake } from '../hooks/wake.js';

// Run by the system scheduler before a scheduled task (src/hooks/wake.ts), with no terminal attached.
process.noDeprecation = true;
if (!(await delegateToNewer('wake.mjs', import.meta.url))) void wake(process.argv[2]).then((r) => process.exit(r === 'ok' ? 0 : 1));
