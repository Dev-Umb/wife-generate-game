import type { Model, Task } from './model.ts';
import { isMuted, privateTurn } from './memory.ts';
import { references, type Save, type Seed, type Command } from './types.ts';

const title =
  /^(?:老板|店长|师傅|师父|老师|医生|主任|经理|先生|小姐|女士|同学|队长|师兄|师姐|前辈|学长|学姐|殿下|大人|奶奶|爷爷|阿姨|叔叔|伯伯|哥|姐)$/;
/** A shortened name with a title is safe only when it identifies a
 * single member of the cast. A common surname alone does not suffice. */
export function calledGuest(s: Save, part: string) {
  const head = part.trim().match(/^([^，,！!、：: ]+)[，,！!、：: ]/)?.[1];
  if (!head) return;
  const people = [
    s.seed.player,
    s.book.name,
    ...s.book.cast.map((b) => b.trim().split(/[，,：:（(。；、\s]/)[0]),
  ].filter(Boolean);
  const direct = people.filter((name) => name === head);
  // A custom world may give a character an occupation not in the list of
  // everyday titles. Accept only their full name and an explicit cast field.
  const named = s.book.cast.flatMap((entry) => {
    const [name, ...fields] = entry.trim().split(/[，,：:（(。；、\s]/);
    const role = head.slice(name.length);
    return name && head.startsWith(name) && role.length >= 2 && role.length <= 6 && fields.includes(role)
      ? [name]
      : [];
  });
  if (!direct.length && named.length === 1 && ![s.book.name, s.seed.player].includes(named[0]))
    return named[0];
  const matches = direct.length
    ? direct
    : people.filter((name) =>
        [name, name.slice(0, 1), name.slice(0, 2)].some(
          (stem) => head.startsWith(stem) && title.test(head.slice(stem.length))
        )
      );
  if (matches.length === 1 && ![s.seed.player, s.book.name].includes(matches[0])) return matches[0];
}

// A form of address is part of a voice, not a plot thread. Check the
// whole cue, so “陈老师的猫” can still yield a recurring object.
export function isAddress(s: Save, word: string) {
  if (!word || title.test(word)) return true;
  return [s.seed.player, s.book.name, ...s.book.cast.map((b) => b.split(/[，,：:（(。；、\s]/)[0])].some(
    (name) => {
      if (!name) return false;
      if (name === word) return true;
      return [name, name.slice(0, 1), name.slice(0, 2)].some(
        (stem) => word.startsWith(stem) && title.test(word.slice(stem.length))
      );
    }
  );
}

// Pass the preference as a writing constraint. Never rewrite player text,
// supporting characters, a previous line, or a verbatim schema choice.
export function inVoice(model: Model, seed: Seed): Model {
  const ref = seed.reference;
  if (!ref || !references.includes(ref)) return model;
  const person = ref === '姓名' ? '直接用角色姓名，省略第三人称代词' : '使用「' + ref + '」或姓名';
  return {
    label: model.label,
    parallelReview: model.parallelReview,
    splitDirection: model.splitDirection,
    ask<T extends object>(task: Task<T>, signal?: AbortSignal) {
      // The companion is never the subject of a solo scene.
      if (task.name === 'solo') return model.ask(task, signal);
      const direction =
        '\n【本书叙述约定】旁白提到主角时必须' +
        person +
        '。通用字段说明中的主角代词均以这里为准。本人说话、写日记仍自称我。此约定只管主角的第三人称，不改变配角、玩家、原文引语、外貌或身份。';
      return model.ask({ ...task, instruction: task.instruction + direction }, signal);
    },
  };
}

// Only flag unambiguous narrator openings. Quoted words, a cast member's
// own action and references to a person just mentioned are not the role.
export function referenceIssue(s: Save, c: Command, action: string) {
  const ref = s.seed.reference;
  if (!ref || s.remote || !action || action.startsWith(s.book.name)) return '';
  const actor =
    /^([她他它])(?!们|家|哥|姐|爸|妈|弟|妹|的(?:同事|朋友|亲戚|家人|母亲|父亲|哥哥|姐姐|弟弟|妹妹))/.exec(
      action
    )?.[1];
  if (!actor || actor === ref) return '';
  const recent = s.turns.at(-1);
  const context =
    c.text + ' ' + (recent && !privateTurn(recent) && !isMuted(s, recent.id) ? recent.scene.action : '');
  if (
    s.book.cast.some((x) => {
      const who = x.split(/[，,：:（(\s]/)[0];
      return who && (action + context).includes(who);
    }) ||
    /路人|来客|朋友|同学|同事|家人|母亲|父亲|哥哥|姐姐|弟弟|妹妹|男人|女人|客人|小孩|老太太|老板|店员|乘客|司机/.test(
      context
    )
  )
    return '';
  return '这段旁白开头的称呼和人物设定不符。请直接用角色姓名开头，正文中的其他人不改变称呼。';
}
