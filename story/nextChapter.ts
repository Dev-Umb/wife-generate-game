/** Only public words from the current branch can overturn a proposed
 * goal. Recompute candidates after import, a fork or a memory withdrawal.
 * Do not use day summaries, future plans or player assertions as proof. */
import { grams, norm, visibleTurns, isMuted } from './memory.ts';
import { weekOf, type Save } from './types.ts';
import type { Model } from './model.ts';

/** A later chapter never inherits the first week's obstacle. In particular a
 * remembered consequence loses authority when its source is withdrawn. */
export function currentConflict(s: Save, day = s.day) {
  const week = weekOf(day);
  if (week === 1) return s.book.conflict;
  const prior = s.chapters[week - 2];
  if (!prior?.nextConflict || prior.week !== week - 1) return '';
  if (prior.conflictSource) {
    const { id, quote } = prior.conflictSource;
    const t = s.turns.find((t) => t.id === id);
    if (
      !t ||
      isMuted(s, id) ||
      weekOf(t.day) !== prior.week ||
      ![t.scene.line, t.scene.action].some((x) => x.includes(quote))
    )
      return '';
  }
  return prior.nextConflict;
}

export function sequelEvidence(s: Save, goal: string) {
  const cues = grams(goal.replaceAll(s.book.name, '').replaceAll(s.seed.player, ''));
  const recent = visibleTurns(s).filter((t) => weekOf(t.day) === weekOf(s.day));
  const ranked = recent
    .map((t, index) => {
      const words = grams(t.scene.action + ' ' + t.scene.line);
      const overlap = [...cues].filter((w) => words.has(w)).length;
      return { t, index, overlap };
    })
    .filter(({ overlap, index }) => overlap || index >= recent.length - 4)
    .sort((a, b) => b.overlap - a.overlap || b.index - a.index)
    .slice(0, 9)
    .sort((a, b) => a.index - b.index);
  return ranked.map(({ t }, i) => ({
    编号: String(i + 1),
    日: t.day,
    情景: t.scene.action,
    主角说: t.scene.line,
  }));
}

interface Reading {
  source: string;
  quote: string;
  invitation?: { activity: string; pursuit: string };
}

/** A tentative goal can be no more than an invitation. Keep the act of
 * asking and the character's reason for it, but let her want something
 * she can still do if the answer is no. Never extend a confession, an
 * apology or a promise just to make the player wait longer. */
function simpleInvitation(goal: string) {
  return (
    /(?:邀请|邀|(?<!预|赴|守|如|履|之|相)约(?!定|会|好|了)|请.{1,8}一起)/.test(goal) &&
    !/告白|表白|求婚|告别|道歉|认错|坦白|和解|辞行|摊牌|说出|告诉|拒绝|谢罪|承认|原谅|约定|答应|兑现|履行|承诺/.test(
      goal
    )
  );
}

function extendedWish(s: Save, goal: string, invitation?: Reading['invitation']) {
  const activity = invitation?.activity.trim(),
    pursuit = invitation?.pursuit.trim();
  if (
    !activity ||
    !pursuit ||
    activity.length < 2 ||
    activity.length > 12 ||
    !goal.includes(activity) ||
    !pursuit.includes(activity) ||
    !/^自己/.test(pursuit) ||
    pursuit.length > 28 ||
    /一起|我们|咱们|两人|彼此|互相|结伴|答应|同意|让[他她你]|邀请|陪[他她你]|等[他她你]|约[他她你]|如果|要是/.test(
      pursuit
    ) ||
    (s.seed.player && pursuit.includes(s.seed.player)) ||
    norm(goal).includes(norm(pursuit.slice(2))) ||
    norm(pursuit).length <= norm(activity).length + 3
  )
    return;
  return goal.trim().replace(/[。！!]+$/u, '') + '，' + pursuit;
}

/** The previous chapter has already closed. Asking for proof here also
 * covers archives authored before the current director was introduced. */
export async function reviewSequel(
  model: Model,
  s: Save,
  goal: string,
  signal?: AbortSignal,
  opening = false
) {
  const entries = sequelEvidence(s, goal);
  if (!entries.length) return {};
  const offer = opening && simpleInvitation(goal);
  const answer = await model.ask<Reading>(
    {
      name: 'sequel_review',
      instruction:
        '核对主角的新愿望有没有让她重做刚完成的关键一步。特别留意想亲口告诉对方的事情、第一次体验、跨过的障碍，和一项新愿望中已经做完的前半件事。看当时是谁说了什么、亲自做了什么。说想做、约好、假设、猜测都不是完成。日常习惯、同一爱好的新挑战、履行未来的约定或有意再次赴约，都允许延续。若确有重复，选最能证明主角已经做到的编号并逐字摘出连续原文。主题相同不算证据，没有确切证据就选0和空串。',
      data: {
        主角: s.book.name,
        玩家: s.seed.player,
        候选新心愿: goal,
        本周公开原文: entries,
        ...(offer
          ? {
              主角的顾虑: currentConflict(s, s.day + 1),
              世界和边界: [s.book.law, s.seed.rules, s.seed.limits],
            }
          : {}),
      },
      fields: {
        source: { one: ['0', ...entries.map((e) => e.编号)] },
        quote: '足以作证的动作或主角台词，只逐字摘录一处，至少三个字。没有则空串。',
        ...(offer
          ? {
              invitation: {
                description:
                  '仅当新心愿只要发出一次日常邀约就完成，补一个同一活动中角色本人还想办成的具体结果。即使对方拒绝也可独自尝试。若行为本身就是重要的情感表达、已约好、已有后续追求、缺依据或与旧事重复，填 null。',
                optionalRecord: {
                  activity: '从候选新心愿逐字摘出要去的场合或活动名，2至12字。',
                  pursuit:
                    '从“自己”起笔，原样保留这个活动名。写一件她在活动中想亲自做到的事，24字内。不替玩家答应，不加新人物、意外或时限。',
                },
              },
            }
          : {}),
      },
      maxTokens: offer ? 300 : 180,
      temperature: 0,
    },
    signal
  );
  const turn = entries.find((entry) => entry.编号 === answer.source);
  if (
    turn &&
    norm(answer.quote).length >= 3 &&
    [turn.情景, turn.主角说].some((line) => line.includes(answer.quote))
  ) {
    return { repeated: { 第几日: turn.日, 原文: answer.quote } };
  }
  return offer && answer.source === '0' ? { extended: extendedWish(s, goal, answer.invitation) } : {};
}

export async function repeatedGoal(model: Model, s: Save, goal: string, signal?: AbortSignal) {
  return (await reviewSequel(model, s, goal, signal)).repeated;
}
