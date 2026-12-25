import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';

export const cloud = restoreArchive(
  readFileSync(new URL('../docs/playthrough/cloud.afterseven.json', import.meta.url), 'utf8')
);
export function at(i: number) {
  const s = forkAt({ ...cloud, portrait: '', background: '', frames: {} }, cloud.turns[i - 1].id);
  return s;
}
