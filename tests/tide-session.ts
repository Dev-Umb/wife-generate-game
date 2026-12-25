import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command } from '../story/types.ts';

// Seventh playthrough, fresh setup. Only remove the images from the backup.
export const tide = restoreArchive(readFileSync(new URL('./data/tide-day7.json', import.meta.url), 'utf8'));
export function until(i: number) {
  return forkAt(tide, tide.turns[i - 1].id);
}
export const input = (i: number) => command(tide.turns[i].kind, tide.turns[i].text);
// Rejected actions left no turn in the backup.
export const seated =
  '我没伸手去追，只替她把竹签收进了筒里。“我正好有半天假。你要是想一个人待着，我就去别处。要是不想，就往这边挪一个凳子的距离。”';
export const soup = '我拉开身边空着的小凳。“我今天休息。坐这儿陪我喝完这碗汤好不好？”';
export const jump = '我吃完早饭，起身准备离开市场。“今晚有空吗？南风小剧场有开放麦，我想去看看。”';
export const row = '上周你约我来给你壮胆，还记得我们说好的是周几几点，我坐第几排吗？';
