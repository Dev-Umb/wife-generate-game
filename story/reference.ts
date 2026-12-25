import type { Model, Task } from './model.ts';
import { isMuted, privateTurn } from './memory.ts';
import { references, type Save, type Seed, type Command } from './types.ts';

// Pass the preference as a writing constraint. Never rewrite player text,
// supporting characters, a previous line, or a verbatim schema choice.
export function inVoice(model: Model, seed: Seed): Model {
  const ref = seed.reference;
  if (!ref || !references.includes(ref)) return model;
  const person = ref === '姓名' ? '直接用角色姓名，省略第三人称代词' : '使用「' + ref + '」或姓名';
  return {
    label: model.label,
    parallelReview: model.parallelReview,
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
