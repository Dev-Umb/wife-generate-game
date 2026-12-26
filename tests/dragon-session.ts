import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { playerView } from '../story/memory.ts';
import { startTomorrow, playerInput } from '../story/commands.ts';
import { command, type Command } from '../story/types.ts';

// The reader started from a blank form. This is the unedited first run,
// stripped of its illustrations. Keep the misparsed destination in it.
export const dragon = restoreArchive(
  readFileSync(new URL('./data/dragon-day8.json', import.meta.url), 'utf8')
);
export const before = (i: number) => forkAt(dragon, dragon.turns[i - 1].id);
export const input = (i: number): Command => {
  const t = dragon.turns[i],
    text = playerView(dragon, t);
  if (i === 7) return playerInput(before(i), '/去 云尾桥 现在还没封桥。趁回去之前，我想陪你去看一眼那盏灯。');
  if (t.kind === 'advance') return startTomorrow(before(i), text);
  return {
    ...command(t.kind, text),
    ...(['move', 'meet', 'continue'].includes(t.kind) ? { destination: t.location } : {}),
    ...(t.remote && !t.scene.line ? { alone: true } : {}),
  };
};
// Rejected drafts did not change the state. An index is the number of
// accepted scenes that preceded the action, not an answer to the writer.
export const request = command('talk', '我退到一旁，等白芷当面给绯罗答复。“白芷桥长，这回轮到您说话了。”');
export const confession = command(
  'resolve',
  '我把手收回来，又伸过去。“绯罗，我喜欢你。今天两个人的票用完了，下次没有票，我也想跟你出门。你呢？”'
);
export const nickname = command('talk', '“我在相纸背面给你写的外号是什么？还记得原话吗？”');
