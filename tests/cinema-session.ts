import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { startTomorrow, playerInput } from '../story/commands.ts';

// Numbers match the one-based reader links. Only the branch leading up to a
// question and the original player words enter a replay, never the old reply.
const book = restoreArchive(
  readFileSync(new URL('../docs/playthrough/cinema.afterseven.json', import.meta.url), 'utf8')
);
const next = restoreArchive(readFileSync(new URL('./data/cinema-day8.json', import.meta.url), 'utf8'));
const volume = (n: number) => (n > book.turns.length ? next : book);
export const frame = (n: number) => volume(n).turns[n - 1];
export const scene = (n: number) => 'scene:' + frame(n).id;
export const through = (n: number) => forkAt(volume(n), frame(n).id);
export function replay(n: number) {
  const s = through(n - 1);
  const t = frame(n);
  const text = ['advance', 'move'].includes(t.kind) ? '/去 ' + t.location + '｜' + t.text : t.text;
  return { s, choice: t.kind === 'advance' ? startTomorrow(s, text) : playerInput(s, text) };
}
