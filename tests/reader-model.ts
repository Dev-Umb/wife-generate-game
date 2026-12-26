/** Integration tests use local inference unless explicitly pointed at the game's loopback relay.
 * Only fictional, checked-in fixtures are sent. No test needs the server key. */
import { createModel, defaults, localDefaults, sendJson, type Model } from '../story/model.ts';

export function readerModel(): Model {
  const model = process.env.STORY_AIMON_MODEL?.trim();
  const origin = process.env.STORY_AIMON_PORT === '4173' ? 'http://127.0.0.1:4173' : 'http://127.0.0.1:3000';
  const base = model
    ? createModel(
        { ...defaults.aimon, model, director: process.env.STORY_AIMON_DIRECTOR?.trim() || undefined },
        async (body, signal) => {
          const data = await sendJson(origin + '/__after-seven/aimon', body, { Origin: origin }, signal);
          if (data.error) throw new Error(data.error);
          return data;
        }
      )
    : createModel(localDefaults);
  if (!process.env.STORY_TRACE) return base;
  return {
    label: base.label,
    parallelReview: base.parallelReview,
    splitDirection: base.splitDirection,
    async ask(task, signal) {
      const info = task.data as Record<string, unknown>;
      if (info?.草稿作废原因 || info?.改稿要求) console.log('revision', info.草稿作废原因 || info.改稿要求);
      const start = Date.now();
      const answer = await base.ask(task, signal);
      console.log(task.name, JSON.stringify(answer), Date.now() - start + 'ms');
      return answer;
    },
  };
}
