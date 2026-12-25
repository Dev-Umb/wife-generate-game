import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command } from '../story/types.ts';

// Eighth playthrough, including the double custody and the repeated line. Originals stay intact.
export const sunrise = restoreArchive(
  readFileSync(new URL('./data/sunrise-day7.json', import.meta.url), 'utf8')
);
export function until(i: number) {
  return forkAt(sunrise, sunrise.turns[i - 1].id);
}
export const input = (i: number) => command(sunrise.turns[i].kind, sunrise.turns[i].text);
export const question = '昨天我自己上车后，在车票背面画了什么，给它取了什么名字？';
export const rally =
  '“九回，不是九年，老板我还年轻。”我笑得扶住膝盖。“出界。林老师，这下咱俩能一起吃顿饭了吧？”';
