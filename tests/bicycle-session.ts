import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { playerView } from '../story/memory.ts';
import { command, type Command } from '../story/types.ts';

// Real tenth week, including the turns that went wrong. Replay only
// after forking through the last event actually known to the reader.
export const bicycle = restoreArchive(
  readFileSync(new URL('./data/bicycle-day8.json', import.meta.url), 'utf8')
);
export const before = (i: number) => forkAt(bicycle, bicycle.turns[i - 1].id);
export function input(i: number): Command {
  const t = bicycle.turns[i];
  return {
    ...command(t.kind, playerView(bicycle, t)),
    ...(['move', 'meet', 'continue'].includes(t.kind) ? { destination: t.location } : {}),
    ...(t.kind === 'quiet' && t.remote ? { alone: true } : {}),
  };
}
export const readNote =
  '“那把内六角扳手我已经还给修车摊了，咱俩手上都没有。你塞给我的只有这张便签。”我展开纸条看她写的第一样菜。';
