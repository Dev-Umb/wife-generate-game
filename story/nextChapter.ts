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

/** The previous chapter has already closed. Asking for proof here also
 * covers archives authored before the current director was introduced. */
export async function repeatedGoal(model: Model, s: Save, goal: string, signal?: AbortSignal) {
  const entries = sequelEvidence(s, goal);
  if (!entries.length) return;
  const answer = await model.ask<{ source: string; quote: string }>(
    {
      name: 'sequel_review',
      instruction:
        '核对主角的新愿望有没有让她重做刚完成的关键一步。特别留意想亲口告诉对方的事情、第一次体验、跨过的障碍，和一项新愿望中已经做完的前半件事。看当时是谁说了什么、亲自做了什么。说想做、约好、假设、猜测都不是完成。日常习惯、同一爱好的新挑战、履行未来的约定或有意再次赴约，都允许延续。若确有重复，选最能证明主角已经做到的编号并逐字摘出连续原文。主题相同不算证据，没有确切证据就选0和空串。',
      data: { 主角: s.book.name, 玩家: s.seed.player, 候选新心愿: goal, 本周公开原文: entries },
      fields: {
        source: { one: ['0', ...entries.map((e) => e.编号)] },
        quote: '足以作证的动作或主角台词，只逐字摘录一处，至少三个字。没有则空串。',
      },
      maxTokens: 180,
      temperature: 0,
    },
    signal
  );
  const turn = entries.find((entry) => entry.编号 === answer.source);
  if (!turn || norm(answer.quote).length < 3) return;
  if (![turn.情景, turn.主角说].some((line) => line.includes(answer.quote))) return;
  return { 第几日: turn.日, 原文: answer.quote };
}
