import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command, type Command } from '../story/types.ts';

// Ninth playthrough. All inputs and generated scenes survive, including
// failures that a later player correction resolved. Omit embedded artwork.
export const applause = restoreArchive(
  readFileSync(new URL('./data/applause-day8.json', import.meta.url), 'utf8')
);
export const before = (i: number) => forkAt(applause, applause.turns[i - 1].id);
export const input = (i: number): Command => {
  const t = applause.turns[i];
  return {
    ...command(t.kind, t.text),
    ...(['move', 'meet', 'continue'].includes(t.kind) ? { destination: t.location } : {}),
    ...(t.remote && !t.scene.line ? { alone: true } : {}),
  };
};
// The failed request never made it into the book.
export const offer =
  '“答对了，奖励你两摊。”我跟上她。“九点我得去上班。你那份映前节目的提案叫什么来着？要不要我替你打听进度？”';
