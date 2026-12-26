import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { startTomorrow, playerInput } from '../story/commands.ts';
import { command } from '../story/types.ts';
import { append, proposal } from './fixtures.ts';
import { rememberTurn } from '../story/memory.ts';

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

// Excerpts from the separate, live missed-date run. This is a judgement
// fixture, not a saved chapter. No history from the original date after #6.
export function missedDate() {
  const s = through(6);
  Object.assign(s, { day: 3, period: 3, remote: true, location: '汽水铺的小窗' });
  const line = '先顾着修漏水吧。林姐已经接了班，今晚这回观众我先自己当了。';
  append(
    s,
    command('advance', '对不起，店里漏水，今晚我过不去了。你说的那一下暗灯，我只能留着下回看了。别等我。'),
    proposal({ action: '', line, cues: ['林姐', '观众'], goalStatus: 'advanced' })
  );
  s.episodes.push(rememberTurn(s.turns.at(-1)!));
  s.period = 5;
  return {
    s,
    c: command('talk', '店门总算关上了。你今晚过得怎么样？'),
    p: proposal({
      action: '',
      line: '从暗灯看到散场，林姐换本稳得很。就是旁边空着个座，手边没汽水喝。',
      goalStatus: 'advanced',
    }),
  };
}
