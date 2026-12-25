import { isMuted, grams } from './memory.ts';
import { activePlan, restingTopics } from './attention.ts';
import { settlement, changesSubject, stepsBack } from './continuity.ts';
import { skipsTime } from './timeline.ts';
import { dayOf, timeOf, weekOf, type Save, type Scene, type Command } from './types.ts';
import { solo } from './commands.ts';
import { stage, departures } from './setting.ts';
import type { Model } from './model.ts';

/**
 * A wish can change the course of several scenes before it is fulfilled.
 * Keep the visible evidence for those turns. Do not promote 'next', a
 * prediction in a diary, or the player's own achievement to a role action.
 */
export function turningPoints(s: Save) {
  return s.turns.flatMap((t) => {
    if (weekOf(t.day) !== weekOf(s.day) || isMuted(s, t.id)) return [];
    const { pivot, goalProof, action, line } = t.scene;
    const quote = goalProof || pivot?.quote;
    if (!quote || (!action.includes(quote) && !line.includes(quote))) return [];
    return [{ day: t.day, id: t.id, kind: goalProof ? t.scene.goalStatus : pivot?.kind, quote }];
  });
}

/** The scene budget is a request for a choice, never an appointment for
 * a particular plot event. Deliberate digressions and quiet time win. */
export function initiative(s: Save, c: Command) {
  if (solo(s, c) || changesSubject(c) || skipsTime(c.text) || settlement(s)) return false;
  if (['act', 'continue', 'resolve'].includes(c.kind) || stepsBack(c)) return true;
  const last = turningPoints(s).at(-1);
  const stagnant = s.day - (last?.day ?? s.day - dayOf(s.day) + 1) >= 2;
  if (c.kind === 'advance') return !c.text || stagnant || dayOf(s.day) >= 6;
  if (c.kind !== 'talk' || !stagnant || /还记得|谁取|什么时候|叫什么|原话|哪一次|不想|别再|安静/.test(c.text))
    return false;
  const goal = grams(s.goal + ' ' + (s.criterion?.necessary || ''));
  return [...grams(c.text)].some((x) => goal.has(x) && !/自己|一个|一只|这周|亲自|希望|终于|完成/.test(x));
}

export function slices(scene: Scene) {
  return [scene.action, scene.line]
    .flatMap((v, i) =>
      (v.match(/[^。！？\n]+[。！？]?/g) || []).map((t) => ({
        speaker: i ? '角色本人' : '现场',
        text: t.trim(),
      }))
    )
    .map((v, i) => ({ ...v, id: String(i + 1) }));
}

type Movement = NonNullable<Scene['pivot']>['kind'] | 'aside';
export const noMovement =
  '没有回应角色自己的愿望。让她自己采取一个有后果的举动，或说清她现在决定不做的理由和代价。日常道具、气氛、许诺和下一步打算都不能代替决定。';
export function applyReading(s: Save, c: Command, p: Scene, movement?: Movement, source?: string) {
  delete p.pivot;
  if (settlement(s) || solo(s, c) || changesSubject(c) || !movement) return '';
  const proof = slices(p).find((x) => x.id === source && x.text.length >= 3);
  if (movement !== 'aside' && proof) {
    p.pivot = { kind: movement, quote: proof.text };
    if (!p.goalStatus || p.goalStatus === 'open') p.goalStatus = 'advanced';
  } else if (p.goalStatus === 'advanced') p.goalStatus = 'open';
  if (initiative(s, c) && !p.goalProof && !p.pivot) return noMovement;
  return '';
}

/** A literary refusal or a setback is easy to mistake for a digression.
 * Read the specific quoted text in isolation. Only an observed consequence
 * can enter the chronology. This does not award or cancel a wish. */
export async function reconsider(model: Model, s: Save, c: Command, p: Scene, signal?: AbortSignal) {
  const candidates = slices(p);
  const r = await model.ask<{ source: string; change: string; movement: Movement }>(
    {
      name: 'turning_point',
      maxTokens: 175,
      temperature: 0.14,
      instruction:
        '只看角色自己已经做出的行为或承认的取舍。即使没有完成愿望，一次拒绝、失败、妥协、终于透露的真心也能改变现状。原地犹豫、换道具、气氛和打算不算。不要编造后果。禁止把玩家的行动算成她自己的。source 选对应的一句，没有选0。',
      data: {
        角色: s.book.name,
        愿望: s.goal,
        内心矛盾: s.day <= 7 ? s.book.conflict : undefined,
        本幕: candidates,
      },
      fields: {
        source: { one: [...candidates.map((q) => q.id), '0'] },
        change: '角色选择后，想要的事发生了什么改变？20字内。没有就留空。',
        movement: { one: ['choice', 'setback', 'step', 'aside'] },
      },
    },
    signal
  );
  return applyReading(s, c, p, r.change ? r.movement : 'aside', r.source);
}

/** Dramatic choices need a much smaller context than a normal conversation.
 * Use facts that changed an option, the conflict and the player's last
 * action. Avoid giving the author seven days of near-identical prose. */
export function agencyContext(s: Save, c: Command) {
  const pivots = turningPoints(s);
  const closed = !!departures(c.text).length;
  const latest = s.turns.filter((t) => !isMuted(s, t.id)).at(-1);
  const origin = s.episodes.find((e) => e.id === 'origin' && !e.suppressed && e.owner === 'character');
  const last = pivots.at(-1);
  const missed = s.day - (last?.day ?? s.day - dayOf(s.day) + 1);
  return {
    主角本人: [s.book.name, s.book.identity, s.book.voice, s.seed.persona],
    玩家本人: [s.seed.player || '你', s.seed.playerRole],
    人际关系: s.book.relation,
    世界与界限: [s.book.world, s.seed.world, s.book.law, s.seed.rules, s.seed.limits],
    故事基调: s.seed.tone || undefined,
    开篇背景以此后互动为准: !closed && s.day <= 7 ? s.seed.premise || s.book.premise : undefined,
    发生在: [timeOf(s.period), s.remote ? '双方分开，只能发消息。角色看不到玩家所在的地方。' : s.location],
    她自己想要: s.goal,
    工作之外: s.book.interests || undefined,
    今日打算尚未发生:
      c.kind !== 'continue' && last?.day !== s.day && !closed
        ? activePlan(s, restingTopics(s, c.text))
        : undefined,
    需要亲自做到: s.criterion?.goal === s.goal ? s.criterion.necessary : undefined,
    顾虑: s.day <= 7 ? s.book.conflict : undefined,
    她心里才知道的事只作动机不必说出: s.day <= 7 ? origin?.body : undefined,
    已改变局面的原文: pivots.slice(-4).map((t) => [t.day, t.quote]),
    不能把打算当成过去的事实:
      missed >= 2 ? '她的愿望已有一段时间没有实质变化，今天她有自己的选择。' : undefined,
    上次互动:
      !latest || c.kind === 'continue' || (c.kind === 'advance' && !c.text)
        ? undefined
        : [latest.day, latest.text, latest.scene.line || latest.scene.change],
    这一次玩家实际说或做的事: c.text || '玩家没有开口。不要代替玩家行动。',
    当前现场: stage(s, c),
    决定:
      c.kind === 'resolve'
        ? '本章到此结束。她若还不愿或不能做到，演出原因和实际代价。要有新决定，不留到下次解释。'
        : '她今天想要什么，眼下有没有条件？让眼下的回答改变后续选择。能做到就不必等待。她可以拒绝或失败，演出这个选择的具体代价。',
  };
}
