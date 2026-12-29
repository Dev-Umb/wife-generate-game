import { playerInput, startTomorrow } from './commands.ts';
import { hiddenSources } from './memory.ts';
import { command, type Command, type Save, type Turn } from './types.ts';

/** Time travel replaces the player's decision. It does not reroll the
 * previous line or include the answer the player is about to undo. */
export function canReconsider(s: Save, index: number, hidden = hiddenSources(s)) {
  const t = s.turns[index],
    prev = s.turns[index - 1];
  return (
    !!t &&
    !!prev &&
    !['begin', 'continue'].includes(t.kind) &&
    prev.kind !== 'resolve' &&
    !hidden.has(t.id) &&
    !hidden.has(prev.id)
  );
}

export type Alternative = { words: string; place?: string; defer: boolean };
export function instead(prefix: Save, replaced: Turn['kind'], { words, place, defer }: Alternative): Command {
  if (place && !prefix.places.includes(place)) throw new Error('当时还不知道这个地点。');
  if (replaced === 'advance') return startTomorrow(prefix, defer ? '' : words, defer ? '' : place);
  if (defer) return command('act');
  if (place && place !== prefix.location)
    return { ...command('move', words.trim()), destination: place, alone: prefix.remote };
  if (!words.trim()) throw new Error('选一个去处，或者写一句你想说的话。');
  return playerInput(prefix, words);
}

export function decisionText(t: Turn) {
  if (t.text) return t.text;
  switch (t.kind) {
    case 'move':
      return '去' + t.location;
    case 'meet':
      return '在' + t.location + '会合';
    case 'leave':
      return '暂时分开';
    case 'advance':
      return '等到第二天';
    case 'resolve':
      return '让这一周在此结束';
    case 'act':
      return '等对方先行动';
    case 'quiet':
      return '安静片刻';
    case 'divert':
      return '换个话题';
    default:
      return t.scene.title;
  }
}

/** Reader-only comparison. Never merge histories or use a branch as
 * input to the other actor. Hide the pair if either source is withdrawn. */
export function contrast(origin: Save, copy: Save) {
  if (copy.parent !== origin.id || !copy.turns.length || copy.turns[0].id !== origin.turns[0]?.id) return;
  const split = copy.turns.findIndex((t, i) => origin.turns[i]?.id !== t.id);
  if (split < 1 || !canReconsider(origin, split) || !canReconsider(copy, split)) return;
  return { from: copy.turns[split - 1], original: origin.turns[split], alternate: copy.turns[split] };
}
