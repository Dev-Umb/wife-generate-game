import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { playerView } from '../story/memory.ts';
import { startTomorrow } from '../story/commands.ts';
import { command, type Command } from '../story/types.ts';

// Play the archived reader's moves, including the choice to leave the
// next morning open. Never pass the eventual destination or any art.
export const monster = restoreArchive(
  readFileSync(new URL('./data/monster-day8.json', import.meta.url), 'utf8')
);
export const before = (i: number) => forkAt(monster, monster.turns[i - 1].id);
export const input = (i: number): Command => {
  const t = monster.turns[i],
    text = playerView(monster, t);
  if (t.kind === 'advance') return startTomorrow(before(i), text);
  return {
    ...command(t.kind, text),
    ...(['move', 'meet', 'continue'].includes(t.kind) ? { destination: t.location } : {}),
    ...(t.remote && !t.scene.line ? { alone: true } : {}),
  };
};

// These actions never made it into the transcript. Retry each from
// the last visible moment, without the player's eventual workaround.
export const dessert = command(
  'talk',
  '“喂，说好今天不工作的。”我把一颗芋圆拨进她碗里。“想跟你约会还挺难的。有一件事我特别想知道，紫薯到底怎么得罪你了？”'
);
export const listener = command(
  'talk',
  '我没接稳，硬币沿着地板滚走了。“周鲤，你那个哄人睡觉的节目，今晚能听到么？这次没有催你，我就是想做第一个听众。”'
);
export const insomnia = command('talk', '“还有啊，我昨晚说你要是睡不着怎么办来着？别说叫修理工。”');
