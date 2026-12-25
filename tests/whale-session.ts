import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command } from '../story/types.ts';

// The sixth week as exported by the reader. Never send artwork to a model.
export const whale = restoreArchive(
  readFileSync(new URL('../docs/playthrough/whale.afterseven.json', import.meta.url), 'utf8')
);
export function until(index: number) {
  return forkAt({ ...whale, portrait: '', background: '', frames: {}, faces: {} }, whale.turns[index - 1].id);
}
export const input = (i: number) => command(whale.turns[i].kind, whale.turns[i].text);
