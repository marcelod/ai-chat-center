// PLACEHOLDER (front 3): replaced by front 1/2 at integration
import type { CheckResult, MarketplaceInstall } from '../../shared/updateCheck.js';

export async function checkMarketplace(_install: MarketplaceInstall, _deps?: { fetch?: typeof fetch; timeoutMs?: number }): Promise<CheckResult> {
  return { ok: false, error: 'placeholder' };
}
