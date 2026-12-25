import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';

/** A player-exported story, with no special data from the engine or UI.
 * Re-open a prefix without giving the writer the rest of the transcript,
 * unseen illustrations, future plans or later memories. */
export const ferry = restoreArchive(
  readFileSync(new URL('../docs/playthrough/ferry.afterseven.json', import.meta.url), 'utf8')
);
export function before(index: number) {
  return forkAt({ ...ferry, frames: {}, background: '' }, ferry.turns[index - 1].id);
}
