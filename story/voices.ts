import type { Scene } from './types.ts';

type Voices = Pick<Scene, 'action' | 'guest' | 'line'>;

/** A cue for the editor, never a ban on free player input. */
export function asksForComparison(line: string) {
  return /哪一?[张件幅条块双套份版款只种支首本把盏个段盘杯道枚组]|挑一?挑|选一?选|二选一|比一比/u.test(line);
}

/** Keep the cast sheet verbatim. Recognise a familiar name after a job
 * title only in the heading. A name mentioned in the bio is not an alias. */
export function castName(bio: string) {
  const head = bio.trim().split(/[，,：:（(。；、\s—]/)[0];
  const familiar = head.match(
    /(?:船长|队长|院长|店长|站长|校长|馆长|医生|护士|司机|教练|老师|师傅|老板娘?|掌柜|店员|邻居|同事|同学|前辈|摊主|警官|经理|主任|教授|厨师|记者|画师|邮差|朋友|搭档)([老小阿]\p{Script=Han}{1,2})$/u
  );
  return familiar?.[1] ?? head;
}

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
