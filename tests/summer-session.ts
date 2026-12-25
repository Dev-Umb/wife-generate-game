import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { playerView } from '../story/memory.ts';
import { startTomorrow } from '../story/commands.ts';
import { command, type Command } from '../story/types.ts';

// Play the archived reader's moves, including the choice to leave the
// next morning open. Never pass the eventual destination or any art.
export const summer = restoreArchive(
  readFileSync(new URL('./data/summer-day8.json', import.meta.url), 'utf8')
);
export const before = (i: number) => forkAt(summer, summer.turns[i - 1].id);
export const input = (i: number): Command => {
  const t = summer.turns[i],
    text = playerView(summer, t);
  if (t.kind === 'advance') return startTomorrow(before(i), text);
  return {
    ...command(t.kind, text),
    ...(['move', 'meet', 'continue'].includes(t.kind) ? { destination: t.location } : {}),
    ...(t.remote && !t.scene.line ? { alone: true } : {}),
  };
};
// Failed input isn't present in any save, so keep the player's original
// wording beside the corresponding test, never in the story engine.
export const harbor = command(
  'talk',
  '我从旧书摊上抽出一本海图册，翻到我们当年分开的港口。“要是当时我肯一起上船，后来会怎么样？”'
);
export const invitation = command(
  'talk',
  '“我那天花钱再买一份也是真心的，你还是不肯算。那就都不算，今天就请你听首歌。”我把纸鸟留给她。“下班后一起去磁带酒吧吗？”'
);
