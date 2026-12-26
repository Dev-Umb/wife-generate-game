import { createModel, askAimon, type Model } from './model.ts';
import type { TextConfig } from './types.ts';

/** One closure per press of Send. Only the manual retry button can reuse
 * its successful Aimon subrequests. The original turn, settings and save
 * stay fixed. Keys are exact provider payloads with no API credential.
 * Matching by occurrence also handles concurrent checks completing out
 * of order, and two deliberate attempts with the very same prompt. */
export function turnModels(config: TextConfig, relay = askAimon) {
  const complete = new Map<string, string>();
  let cleared = false;
  return {
    attempt(): Model {
      if (config.provider !== 'aimon') return createModel(config);
      const counts = new Map<string, number>();
      return createModel(config, async (body, signal, ms) => {
        signal?.throwIfAborted();
        if (cleared) return relay(body, signal, ms);
        const key = JSON.stringify(body);
        const i = counts.get(key) ?? 0;
        counts.set(key, i + 1);
        const id = i + '|' + key;
        const prior = complete.get(id);
        if (prior !== undefined) return { result: prior };
        const data = await relay(body, signal, ms);
        signal?.throwIfAborted();
        if (!cleared && typeof data?.result === 'string' && data.result.length <= 16000 && complete.size < 64)
          complete.set(id, data.result);
        return data;
      });
    },
    clear() {
      cleared = true;
      complete.clear();
    },
  };
}
