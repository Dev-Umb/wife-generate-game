/** Opt-in, paid Aimon comparison. Each page forks just before the chosen
 * scene. Only the player's original command is replayed. There is no
 * previous answer in the save used to request the new one. */
import { frame, replay } from './cinema-session.ts';
import { lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { together } from '../story/collaboration.ts';
import { createModel, sendJson, type Model } from '../story/model.ts';
import type { DraftMetric } from '../story/revision.ts';

const pages = [6, 12, 19, 20];
const requested = process.argv.slice(3).map(Number);
if (process.argv[2] !== '--live' || !requested.length || requested.some((n) => !pages.includes(n)))
  throw new Error('付费对照只可显式运行。示例：node --import tsx tests/contrast.ts --live 6 12 19 20');
const origin = 'http://127.0.0.1:3000';
const api = createModel(together, async (body, signal) => {
  const result = await sendJson(origin + '/__after-seven/aimon', body, { Origin: origin }, signal);
  if (result.error) throw new Error(result.error);
  return result;
});
for (const number of new Set(requested)) {
  const { s, choice } = replay(number);
  const old = frame(number);
  if (choice.kind !== old.kind || choice.text !== old.text)
    throw new Error('当前交互和原命令不一致，停止对照');
  const steps: { step: string; ms: number }[] = [];
  const drafts: DraftMetric[] = [];
  const team: Model = {
    ...api,
    async ask(task, signal) {
      const start = performance.now();
      try {
        return await api.ask(task, signal);
      } finally {
        steps.push({ step: task.name, ms: Math.round(performance.now() - start) });
      }
    },
  };
  const start = performance.now();
  try {
    const result = lastTurn(
      await play(s, choice, team, undefined, undefined, {
        suggestions: false,
        onDraft: (d) => drafts.push(d),
      })
    );
    console.log(
      JSON.stringify({
        number,
        day: result.day,
        input: choice.text,
        location: result.location,
        previousLocation: old.location,
        before: [old.scene.action, old.scene.line],
        after: [result.scene.action, result.scene.line],
        ms: Math.round(performance.now() - start),
        drafts,
        steps,
      })
    );
  } catch (error) {
    console.log(
      JSON.stringify({
        number,
        ms: Math.round(performance.now() - start),
        drafts,
        steps,
        error: error instanceof Error ? error.message : '对照未完成',
      })
    );
    process.exitCode = 1;
    break;
  }
}
