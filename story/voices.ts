import type { Scene } from './types.ts';

type Voices = Pick<Scene, 'action' | 'guest' | 'line'>;

/** Ordered, witnessed prose for readers of the whole scene. Never use this
 * projection to attribute a promise, movement or personal goal to the lead. */
export function visibleParts({ action, guest, line }: Voices) {
  return guest ? [action, guest.name + '：' + guest.line, line] : [action, line];
}

/** A named quotation for older context readers with a single field for
 * everything witnessed on stage before the lead speaks. */
export function onStage({ action, guest }: Pick<Scene, 'action' | 'guest'>) {
  return guest ? [action, guest.name + '：“' + guest.line + '”'].filter(Boolean).join('\n') : action;
}
