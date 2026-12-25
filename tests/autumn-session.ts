import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command } from '../story/types.ts';

// Unmodified reader export. Cut at the previous turn, including for
// direct memory questions, so the later corrections cannot supply clues.
export const autumn = restoreArchive(
  readFileSync(new URL('../docs/playthrough/autumn.afterseven.json', import.meta.url), 'utf8')
);
export function until(index: number) {
  return forkAt({ ...autumn, portrait: '', background: '', frames: {} }, autumn.turns[index - 1].id);
}
export const input = (i: number) => command(autumn.turns[i].kind, autumn.turns[i].text);
