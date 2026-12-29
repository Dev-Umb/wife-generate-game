import { isMuted, visibleTurns, grams, formerChapters, availableMemories } from './memory.ts';
import { activePlan, restingTopics, openingContext } from './attention.ts';
import { settlement, changesSubject, stepsBack } from './continuity.ts';
import { changedRelationship, dueDay, skipsTime } from './timeline.ts';
import { laterToday } from './meetings.ts';
import { openingRelation } from './objects.ts';
import { dayOf, timeOf, weekOf, type Save, type Scene, type Command } from './types.ts';
import { solo, travelInProse } from './commands.ts';
import { stage, departures } from './setting.ts';
import type { Model } from './model.ts';
import { finalWindow, needsResult, stageRequest } from './payoff.ts';
import { asksAboutPlans } from './questions.ts';
import { currentConflict } from './nextChapter.ts';

/** The first reply to an opening may just be a greeting. Let the writer
 * and reader distinguish it from the player creating a real opportunity.
 * There is no minimum day or number of moves before a wish can succeed. */
export function openingExchange(s: Save, c: Command) {
  const prior = s.turns.at(-1);
  return (
    !!prior &&
    ['begin', 'continue'].includes(prior.kind) &&
    c.kind === 'talk' &&
    !s.remote &&
    !stepsBack(c) &&
    !changesSubject(c) &&
    !skipsTime(c.text) &&
    !needsResult(c) &&
    !stageRequest(s, c)
  );
}
import { changedCircumstance } from './effects.ts';
import { sequence, progressContext } from './sequence.ts';
import { witnesses } from './constraints.ts';

/** A daily interaction belongs in the journal even if a reader mislabeled
 * a friendly gesture as progress. Recheck these weak signals when loading
 * old archives too. A change of permission, opportunity or commitment can
 * still be a step even if expressed with entirely different words. */
function incidental(s: Save, p: Scene, kind: Movement, quote: string) {
  if (!['step', 'choice'].includes(kind) || p.goalProof || !s.criterion || s.criterion.goal !== s.goal)
    return false;
  if (kind === 'choice' && !/伸出手|握着|握住|握手|手掌|挥手|点点头|点了点头|拥抱/.test(quote)) return false;
  const goal = grams(s.goal + ' ' + s.criterion.necessary);
  if (
    [...grams(quote + ' ' + p.line)].some(
      (w) =>
        goal.has(w) &&
        !/自己|亲自|想要|一个|可以|终于|没有|真的|一次|一只|不再|现在|时候|必须|亲手|完成|当时|本人/.test(w)
    )
  )
    return false;
  // An action may name only the moving parts of an object. Accept its
  // full noun from the scene's index only with literal support in the shot.
  if (
    p.cues.some(
      (cue) =>
        cue.length >= 2 &&
        cue !== s.book.name &&
        !s.places.includes(cue) &&
        s.goal.includes(cue) &&
        [...cue].some((ch) => !/[她他你我一个的了是在有地先来着当上手下]/.test(ch) && quote.includes(ch))
    )
  )
    return false;
  if (
    /申请|报名|获准|同意|许可|准许|获得|买到|拒绝|决定|放弃|签下|让出|取消|争取|成交|成功|失败|没能|错过|分手|改期|答应|承诺|递交|交稿|通过|退回|退出|尝试|确认|允许|拿到|赶上/.test(
      quote
    )
  )
    return false;
  return /(?:轻轻|顺手|随手|指尖|指腹|伸出手|握着|握住|握手|手掌|目光|微笑|微扬|垂眸|笑了笑|打招呼|点点头|歪头|挥手|点了点头|拥抱|耳尖|脸颊|嘴角|瞥了|口袋)/.test(
    quote
  );
}

/**
 * A wish can change the course of several scenes before it is fulfilled.
 * Keep the visible evidence for those turns. Do not promote 'next', a
 * prediction in a diary, or the player's own achievement to a role action.
 */
export function turningPoints(s: Save) {
  return s.turns.flatMap((t) => {
    if (
      weekOf(t.day) !== weekOf(s.day) ||
      isMuted(s, t.id) ||
      t.scene.goalSources?.some((id) => isMuted(s, id))
    )
      return [];
    const { pivot, goalProof, action, line } = t.scene;
    const quote = goalProof || pivot?.quote;
    if (
      !quote ||
      (!action.includes(quote) && !line.includes(quote)) ||
      (!goalProof && (onlyAtmosphere(quote) || (pivot && incidental(s, t.scene, pivot.kind, quote))))
    )
      return [];
    return [{ day: t.day, id: t.id, kind: goalProof ? t.scene.goalStatus : pivot?.kind, quote }];
  });
}

/** Expandable excerpts for the field guide. An attempt may matter even
 * when the reader never adjudicated it as a success. Do not expose a
 * rejected draft, a director's inference, or a private part of a message. */
export function wishHistory(s: Save) {
  const done = settlement(s);
  const sources = new Set(done?.scene.goalSources);
  const excerpts = new Map(
    turningPoints(s)
      .filter((p) => ['step', 'choice', 'setback'].includes(p.kind || ''))
      .slice(-4)
      .map((p) => [p.id, p.quote] as const)
  );
  for (const { t, quote } of sequence(s)?.evidence ?? []) {
    if (t.id !== done?.id) excerpts.set(t.id, quote);
  }
  return visibleTurns(s).flatMap((t) => {
    if (!sources.has(t.id) && !excerpts.has(t.id)) return [];
    const snippet = excerpts.get(t.id);
    const quote =
      snippet && [t.scene.action, t.scene.line].some((text) => text.includes(snippet))
        ? snippet
        : t.scene.title;
    return [{ turn: t, quote }];
  });
}

/** After yesterday's attempt there can be a second, personal thread.
 * A blank morning may pick up that exchange. Being together, taking a
 * break or arranging to meet never counts as achieving the wish. This
 * permission expires when a whole day passes without another attempt. */
export function afterAttempt(s: Save, c: Command) {
  if (c.kind !== 'advance' || (!c.follow && !s.remote) || c.alone || c.text || c.destination || settlement(s))
    return;
  const last = turningPoints(s).at(-1);
  if (!last || last.day !== s.day - 1) return;
  const at = s.turns.findIndex((t) => t.id === last.id);
  const exchange = s.turns
    .slice(at + 1)
    .reverse()
    .find(
      (t) =>
        t.day === last.day &&
        t.remote === s.remote &&
        !isMuted(s, t.id) &&
        !!t.text &&
        !!t.scene.line &&
        (s.remote
          ? t.kind === 'talk'
          : /一起|一块|同去|喜欢|不想|留给|陪|听你|请你|替你|对不起|舍不得|在乎|没关系|你自己|跟你|给你|谢谢|担心|想你|见面|希望|不要/.test(
              t.text
            ))
    );
  if (!exchange) return;
  return {
    昨天已经做过: last.quote,
    后来玩家说: exchange.text,
    你当时的回答: exchange.scene.line,
    现在相遇的地方: s.remote ? '仍然分开，只能发送消息，不能看见对方。' : s.location,
    要求: '让昨天的一次相处影响你今天的选择。之前的拒绝仍是拒绝。允许改变主意，但别声称两人已经约好了。不要重演昨天的动作，不要把她的工作道具强搬到这里。',
  };
}

/** A consequence and a win are independent. Give a setback one quiet
 * day. After a change of circumstances, wait for a new choice instead of
 * staging the entire trip again. Only affects the director's initiative.
 * At bedtime the new shared index isn't in the save yet. */
export function aftermathScene(s: Save, tonight?: { consequence?: string; aftermath?: boolean }) {
  const target = tonight ? s.day + 1 : s.day;
  const week = weekOf(s.day);
  if (
    dayOf(target) < 3 ||
    weekOf(target) !== week ||
    settlement(s) ||
    s.chapters.length >= week ||
    s.threads.some(
      (t) => t.state === 'open' && !t.kind && dueDay(t.text, t.day) === target && !isMuted(s, t.source)
    )
  )
    return;
  const visible = visibleTurns(s).filter((t) => weekOf(t.day) === week);
  const facts = new Map<string, { day: number; aftermath?: boolean }>();
  for (const e of s.episodes)
    if (
      e.owner === 'shared' &&
      e.day < target &&
      e.consequence &&
      !e.suppressed &&
      !e.supersededBy &&
      e.source.includes(e.consequence)
    )
      facts.set(e.consequence, e);
  if (tonight?.consequence) facts.set(tonight.consequence, { day: s.day, aftermath: tonight.aftermath });
  if (!facts.size) return;
  const concrete = [...grams(s.goal)].filter(
    (w) => !/自己|亲自|一个|一次|终于|这周|可以|希望|完成|一起|好好|朋友|[你我她他的了是]/.test(w)
  );
  const related = visible.filter((t) =>
    concrete.some((w) => t.scene.action.includes(w) || t.scene.line.includes(w))
  );
  for (const source of [...visible].reverse()) {
    const fact = facts.get(source.id);
    if (!fact || source.day !== fact.day || source.scene.goalStatus !== 'advanced') continue;
    const lasting = fact.aftermath || changedRelationship(source);
    if (!lasting && (source.day !== target - 1 || dayOf(target) > 5)) continue;
    if (
      !related.some((t) => t.day < source.day) ||
      !related.some((t) => t.day === source.day && t.scene.goalStatus === 'advanced')
    )
      continue;
    // Direct later evidence, including a setback, re-opens the question.
    if (visible.slice(visible.indexOf(source) + 1).some((t) => t.scene.pivot || t.scene.goalProof)) return;
    return source;
  }
}

/** The scene budget is a request for a choice, never an appointment for
 * a particular plot event. Deliberate digressions and quiet time win. */
export function initiative(s: Save, c: Command) {
  if (
    solo(s, c) ||
    changesSubject(c) ||
    skipsTime(c.text) ||
    settlement(s) ||
    ((c.kind === 'resolve' || (!c.text && ['advance', 'act'].includes(c.kind))) && aftermathScene(s)) ||
    changedCircumstance(s, c) ||
    sequence(s)?.visit
  )
    return false;
  if (finalWindow(s, c) || stageRequest(s, c)) return false;
  if (arrivalBeat(s, c) || afterAttempt(s, c)) return false;
  if (c.kind === 'talk' && asksAboutPlans(c.text)) return false;
  if (['act', 'continue', 'resolve'].includes(c.kind) || stepsBack(c)) return true;
  const last = turningPoints(s).at(-1);
  const stagnant = s.day - (last?.day ?? s.day - dayOf(s.day) + 1) >= 2;
  if (c.kind === 'advance') return !c.text || stagnant || dayOf(s.day) >= 6;
  if (c.kind !== 'talk' || !stagnant || /还记得|谁取|什么时候|叫什么|原话|哪一次|不想|别再|安静/.test(c.text))
    return false;
  const goal = grams(s.goal + ' ' + (s.criterion?.necessary || ''));
  return [...grams(c.text)].some((x) => goal.has(x) && !/自己|一个|一只|这周|亲自|希望|终于|完成/.test(x));
}

/** Give a player-authored arrival its own scene, even late in the week.
 * She has a plan from last night, but the first line needn't advance it. */
export function arrivalBeat(s: Save, c: Command) {
  // An earlier promise may take precedence at the chosen starting place.
  if (c.kind === 'continue' && c.destination && !s.remote) return true;
  return c.kind === 'advance' && !!c.text && !s.remote && (!!c.destination || !!travelInProse(s, c));
}

export function slices(scene: Scene) {
  const guest = scene.guest;
  const lines = [
    ['现场', scene.action],
    ...(guest ? [['配角·' + guest.name, guest.line]] : []),
    ['角色本人', scene.line],
  ];
  return lines
    .flatMap(([speaker, v]) =>
      (v.match(/[^。！？\n]+[。！？]?/g) || []).map((t) => ({
        speaker,
        text: t.trim(),
      }))
    )
    .map((v, i) => ({ ...v, id: String(i + 1) }));
}

type Movement = NonNullable<Scene['pivot']>['kind'] | 'aside';

/** Forecasts and reactions can be good dialogue. They cannot on their
 * own certify that an opportunity changed. Recheck imported saves too. */
export function onlyAtmosphere(quote: string) {
  if (
    /决定|放弃|不再|拒绝|退出|取消|没能|没赶上|改主意|不去了|我承认|我害怕|其实我|我舍不得|答应你|分手|我愿意|成交|就这么定/.test(
      quote
    )
  )
    return false;
  return (
    /假如|万一|如果|要是|若是|(?:你|他|她|它)若|倘若|要不然|等它|(?:还在|正在|一直|我在|我会|再)等|等你|[？?]$/.test(
      quote
    ) ||
    /^(?:[^，。！？]{1,8}，)?(?:我也没辙|我知道了|我明白了|我也是|我也是这么想的|我也不知道|你看着办)[。！…]*$/.test(
      quote
    )
  );
}
export const noMovement =
  '没有回应角色自己的愿望。让她自己采取一个有后果的举动，或说清她现在决定不做的理由和代价。日常道具、气氛、许诺和下一步打算都不能代替决定。';
export function applyReading(s: Save, c: Command, p: Scene, movement?: Movement, source?: string) {
  delete p.pivot;
  if (settlement(s) || solo(s, c) || changesSubject(c) || !movement) return '';
  const proof = slices(p).find((x) => x.id === source && x.text.length >= 3);
  if (
    movement !== 'aside' &&
    proof &&
    !proof.speaker.startsWith('配角·') &&
    !onlyAtmosphere(proof.text) &&
    !incidental(s, p, movement, proof.text)
  ) {
    p.pivot = { kind: movement, quote: proof.text };
    if (!p.goalStatus || p.goalStatus === 'open') p.goalStatus = 'advanced';
  } else if (p.goalStatus === 'advanced') p.goalStatus = 'open';
  // A last exchange can resolve the relationship while the wish is still
  // unmet. The reader's unfinished / stall checks still apply. Do not
  // require progress on the wish just to let the player close a chapter.
  if (c.kind !== 'resolve' && initiative(s, c) && !p.goalProof && !p.pivot) return noMovement;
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
        '读者要知道她的心愿离实现更近还是更远了。只检查角色自己已作出的选择和已经改变的条件。遇阻、拒绝、妥协、坦白或失败也可算，但必须在正文中改变了她面对的局面。玩笑、反问、假设、口头威胁、犹豫、手势、换道具、许诺和打算不算。不要脑补后果。禁止把玩家的行动算成她自己的。source 选最能证明局面改变的一句，没有选0。',
      data: {
        角色: s.book.name,
        愿望: s.goal,
        地点与时段: [s.remote ? '远程传讯' : s.location, timeOf(s.period)],
        做这件事的条件: s.seed.rules || s.book.law,
        此前的答复: witnesses(s)?.slice(-2),
        现在与此前相比:
          '结合现场、时段和明确的条件来看。争取机会并得到答复、明确退出导致错过、从失败中另作选择都能改变处境。仅向目的地移动或含糊地说算了不算。',
        内心矛盾: currentConflict(s) || undefined,
        分类: 'choice 本人已接受代价做出取舍，包括决定停止尝试或妥协；setback 已遭遇具体挫折；step 创造了新条件；aside 只有情绪、比喻或打算，局面没有变化，此时source选0、change留空。',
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
  // A tradeoff is often narrated as an indirect refusal. If the reader
  // identified both its consequence and the actual first-person tradeoff,
  // preserve it as a turn in the story, not as proof of permanent closure.
  const quote = candidates.find((x) => x.id === r.source && x.speaker === '角色本人')?.text;
  const tradeoff =
    quote &&
    !/[?？]|要不要|要不然|或许|也许|要是|如果|改天|明天/.test(quote) &&
    /与其.{2,44}不如|宁可.{1,44}也不|宁愿.{1,44}也不/.test(quote) &&
    /妥协|取舍|决定|选择|接受|放弃|舍弃|换取|作罢/.test(r.change);
  return applyReading(
    s,
    c,
    p,
    r.change ? (r.movement === 'aside' && tradeoff ? 'choice' : r.movement) : 'aside',
    r.source
  );
}

/** Dramatic choices need a much smaller context than a normal conversation.
 * Use facts that changed an option, the conflict and the player's last
 * action. Avoid giving the author seven days of near-identical prose. */
export function agencyContext(s: Save, c: Command) {
  const resting = restingTopics(s, c.text);
  const pivots = turningPoints(s);
  const closed = !!departures(c.text).length;
  const latest = visibleTurns(s).at(-1);
  const origin = availableMemories(s, 'diary').resolve('origin');
  const prior = c.kind === 'continue' ? formerChapters(s).at(-1) : undefined;
  const last = pivots.at(-1);
  const missed = s.day - (last?.day ?? s.day - dayOf(s.day) + 1);
  return {
    主角本人: [s.book.name, s.book.identity, s.book.voice, s.seed.persona],
    玩家本人: [s.seed.player || '你', s.seed.playerRole],
    人际关系: openingRelation(s),
    世界与界限: [s.book.world, s.seed.world, s.book.law, s.seed.rules, s.seed.limits],
    故事基调: s.seed.tone || undefined,
    开篇背景以此后互动为准:
      !closed && s.day <= 2 ? openingContext(s.book.premise || s.seed.premise, resting) : undefined,
    发生在: [timeOf(s.period), s.remote ? '双方分开，只能发消息。角色看不到玩家所在的地方。' : s.location],
    今天稍后: laterToday(s, c),
    她自己想要: s.goal,
    本次达成与否: stepsBack(c)
      ? '玩家在旁观她尝试。请把最重要的一次尝试写到结果。让人看清在什么条件下做到，或栽在了哪一步。不能用一句报喜或散场后的状态代替过程。'
      : undefined,
    上一周的结局: prior?.当周最后一幕以此为准,
    两人相处的变化: prior?.两人相处的变化,
    工作之外: s.book.interests || undefined,
    今日打算尚未发生:
      c.kind !== 'continue' && last?.day !== s.day && !closed ? activePlan(s, resting) : undefined,
    需要亲自做到: s.criterion?.goal === s.goal ? s.criterion.necessary : undefined,
    顾虑: !closed ? currentConflict(s) || undefined : undefined,
    她心里才知道的事只作动机不必说出: s.day <= 7 ? origin?.original : undefined,
    已改变局面的原文: pivots.slice(-4).map((t) => [t.day, t.quote]),
    分步进展: progressContext(sequence(s)),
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
