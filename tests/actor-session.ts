import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { playerView } from '../story/memory.ts';
import { command, type Command } from '../story/types.ts';

// Unedited reader transcript including private turns, failures and the
// original ending. A branch begins immediately before the action in question.
export const actor = restoreArchive(readFileSync(new URL('./data/actor-day8.json', import.meta.url), 'utf8'));
export const before = (index: number) => forkAt(actor, actor.turns[index - 1].id);
export function input(index: number): Command {
  const t = actor.turns[index];
  return {
    ...command(t.kind, playerView(actor, t)),
    ...(['move', 'meet', 'continue'].includes(t.kind) ? { destination: t.location } : {}),
    ...(t.kind === 'quiet' && t.remote ? { alone: true } : {}),
  };
}
