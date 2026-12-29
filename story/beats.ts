import { dayOf, timeOf, type Command, type Save, type Turn } from './types.ts';
import { changesSubject, pacing, settlement, stepsBack } from './continuity.ts';
import { canon, generate } from './director.ts';
import { changedCircumstance, effectContext } from './effects.ts';
import { isMuted, visibleTurns } from './memory.ts';
import { activePlan, containsTopic, restingTopics } from './attention.ts';
import { skipsTime, elapsedDirection, lifeEvents, currentInterests, personalHistory } from './timeline.ts';
import type { Model } from './model.ts';
import { initiative, agencyContext, arrivalBeat, afterAttempt, aftermathScene } from './arc.ts';
import { stage } from './setting.ts';
import { sequence, reopensPermission } from './sequence.ts';

interface Beat {
  cause: string;
  choice: string;
  result: string;
  alternative: string;
}
/** On a hard cut hand a smaller context to both planner and writer. Keeping
 * pages of prose under a "do not repeat" heading still primes many models
 * to rewrite them. The original arc is preserved on the save. */
export function interlude(s: Save, c: Command) {
  const a = canon(s);
  return {
    世界与规则: [a.不可改写, s.book.world, s.book.law],
    主角: a.角色,
    她的其他牵挂: s.book.interests,
    玩家: a.玩家,
    关系: a.初始关系,
    配角: a.配角,
    约束: a.明确不可公开,
    玩家说过的界限: a.仍有效的玩家约定或限制.filter((x) => /不能|不要|别|不得|禁止|不许|不准|撤销/.test(x)),
    地点: s.remote ? '传讯' : s.location,
    玩家现在要求: c.text || '暂时离开眼下话题',
    转场: '前一幕已经切掉，不再交代、不做总结。回应玩家指定的新内容。没有指定就离开角色的工作与主线，写她的生活习惯或意外爱好。',
  };
}
export function aftermath(s: Save, c: Command) {
  const a = canon(s);
  return {
    时间已过去: c.text,
    落点: elapsedDirection(c.text),
    当前地点: s.remote ? '分开' : s.location,
    时段: timeOf(s.period),
    规则: a.不可改写,
    世界: [s.book.world, s.book.law],
    主角: a.角色,
    玩家: a.玩家,
    人际关系: a.初始关系,
    配角: a.配角,
    必须尊重的界限: a.明确不可公开,
    约定: a.仍有效的玩家约定或限制,
    第三人表态: a.第三人表态仅限当时明确同意的范围,
    她曾提过: a.她曾说过的安排只作意向,
    角色心愿: s.goal,
    完成条件: a.达成标志,
    已经实现: a.已落定的结果,
    只写这一刻:
      '活动已经结束。不要重述入场、过程、等待或入场前的物品。第一句明确写已经结束。玩家经历了什么由玩家决定，角色本人有没有从头到尾参与由她自己决定。双方如有约定应遵守，否则交代失约的具体原因。',
  };
}
export function needsCut(s: Save, c: Command, recent: Turn[]) {
  if (arrivalBeat(s, c)) return false;
  if (initiative(s, c)) return true;
  if (['resolve', 'continue', 'divert', 'act'].includes(c.kind)) return true;
  if (c.kind === 'talk') return pacing(s, c, recent).转换;
  return c.kind === 'advance';
}

/** On a free day the director should start from the life she has now.
 * A profession and an unresolved wish are different things. Explicit
 * player input may always lead the conversation back to a former goal. */
export function freeDay(s: Save, c: Command) {
  if (!['act', 'advance', 'quiet', 'divert'].includes(c.kind)) return;
  const pause = !s.remote && (!c.text || arrivalBeat(s, c)) ? aftermathScene(s) : undefined;
  if (c.text && !pause) return;
  const result = settlement(s);
  const visit = sequence(s)?.visit;
  const decided = result ?? visit?.t ?? changedCircumstance(s, c) ?? pause;
  if (!decided) return;
  const facts = canon(s);
  const later = s.turns.slice(s.turns.indexOf(decided) + 1).filter((t) => !isMuted(s, t.id));
  const resting = restingTopics(s);
  const here = stage(s, c);
  const life = activePlan(s, resting);
  if (visit) {
    for (const k of ['intent', 'friction', 'pressure'] as const)
      if (life[k] && reopensPermission(s, life[k])) life[k] = undefined;
  }
  return {
    角色: [s.book.name, s.book.voice, s.seed.race],
    故事基调: s.seed.tone,
    玩家: s.seed.player,
    约定和界限: [facts.仍有效的玩家约定或限制, facts.明确不可公开, facts.已结束的约定],
    第三人表态: facts.第三人表态仅限当时明确同意的范围,
    世界: [s.seed.world || s.book.world, s.seed.rules, s.book.law, s.seed.limits],
    此地: s.remote ? '分开，角色只能发送消息' : s.location,
    玩家本轮输入: c.text || undefined,
    之前留下的改变: pause && [pause.day, pause.scene.action, pause.scene.line],
    亲口说过的经历不能当作首次发生:
      (pause || result || visit) &&
      personalHistory(s, s.day - 1, result ?? visit?.t).filter(([, line]) => !containsTopic(resting, line)),
    就地决定: here && [here.限制, here.异地设施不在眼前, here.同地最后画面只供确认物件],
    时段: timeOf(s.period),
    惦记的事: currentInterests(s),
    物件去向: facts.物件去向,
    延续至今的变化: effectContext(s, c),
    已经改变的处境: lifeEvents(s)
      .filter((e) => e.day > decided.day)
      .slice(-3),
    关系演变: '已经建立的关系仍然有效。接着写在新关系里做什么，无需重复相识、确立关系或加入团体。',
    可以联系的配角: s.book.cast,
    眼下想做的事: (result || visit || pause) && decided.day < s.day && c.kind !== 'divert' ? life : undefined,
    本人最近说过:
      visit && !result
        ? undefined
        : later
            .filter((t) => t.scene.line && !containsTopic(resting, t.scene.line))
            .slice(-2)
            .map((t) => [t.day, t.scene.line]),
    刚刚的互动: c.kind === 'quiet' ? later.at(-1)?.scene.action : undefined,
    要求:
      (pause
        ? '当时说过的经历优先于小传。承认之前已经发生的改变，别重复几天来的行程或另约一次。愿望尚未判定。让玩家亲眼看到自己刚才的举动带来的变化，不要突然自顾自说起别处的事。'
        : result
          ? '她本周的目标已经有了结果。若谈到另一次相似的经历，用新时间、地点或对象区分开。别让一句“那回”听起来推翻了前事。'
          : visit
            ? '她已亲自到过目的地。不能退回到申请、准备或再次出发。不替她断言所有条件都已满足。'
            : '与心愿有关的重要事物已经离场，愿望的最终结果仍不确定，不等于要再次告别。') +
      '转入生活里的另一件小事。玩家没看过她的兴趣、私记或今日安排。用眼前一个具体细节引出这次行动，第一次出现的人让人听得出是谁。私事只能由她自愿提起，不能替玩家知情。原先的矛盾或已经办完的事不能再来一次。让决定有可见的代价或收获。别只拿放物件、收拾、做饭或继续工作。不要代替玩家行动。',
  };
}

/** Boundary planning is intentionally separate from the novelist. A plan is
 * private, has two possible realizations and never counts as a past event. */
export async function planBeat(model: Model, s: Save, c: Command, signal?: AbortSignal) {
  const done = settlement(s);
  const resting = restingTopics(s, c.text);
  const recent = visibleTurns(s)
    .slice(-5)
    .filter((t) => !containsTopic(resting, t.scene.action + t.scene.line));
  const today = c.kind === 'advance';
  const pivotal = initiative(s, c);
  const record = pivotal ? canon(s) : undefined;
  const leisure = freeDay(s, c);
  const since = done ? s.turns.indexOf(done) : -1;
  // Select an actual, attributable cause instead of asking the director
  // to make up a backstory. No diary, option, unobserved plan or cut can
  // become the writer's evidence. Long inputs stay intact in their own field.
  const sources =
    (leisure && !done) || changesSubject(c) || skipsTime(c.text) || c.kind === 'continue'
      ? []
      : [
          { 日: s.day, 出处: '玩家本轮输入', 原话: c.text },
          ...recent
            .filter((t) => t.day >= s.day - 1 && (!done || s.turns.indexOf(t) > since))
            .slice(-2)
            .reverse()
            .flatMap((t) => [
              { 日: t.day, 出处: '玩家当时的输入', 原话: t.text },
              { 日: t.day, 出处: '角色当时的发言', 原话: t.scene.line },
              { 日: t.day, 出处: '当时的现场', 原话: t.remote ? '' : t.scene.action },
            ]),
        ]
          .filter((x) => x.原话.trim() && x.原话.length <= 130 && !containsTopic(resting, x.原话))
          .map((x, i) => ({ 编号: String(i + 1), ...x }));
  const constraint = skipsTime(c.text)
    ? '时间已跳到玩家指定的结束点以后，这期间她自己做了什么？直接给出事情办完或失败后的结果，不能还在准备和等待。'
    : changesSubject(c) && c.kind !== 'resolve'
      ? '玩家喊停。把刚才在做的事留在镜头外，让她立刻停止重复讲解或操作，选择无关的生活小事，或者让配角从意外的角度引出玩家指向的新话题，尊重当前时间地点。'
      : c.kind === 'continue'
        ? '这是新篇。第一幕就做与本章新目标直接相关的一件事，禁止回到上一幕处理同一件旧物。'
        : done
          ? '主角本周目标已有定论。写这个决定带来的新生活或人际变化。不能再次交付、取得、放弃、修复同一件东西。上次她做的事已经结束。把物件留在原处，写她平常不示人的一面、相处方式的变化、和其他人的新关系。不要拿主角的职业当作故事的全部。' +
            (c.kind === 'resolve'
              ? '这就是终幕。把这件事对她和玩家的意义落实为一个新习惯、选择或具体后果，禁止出场新难题。'
              : '')
          : c.kind === 'resolve'
            ? '现在收章。保留真实代价和遗憾。条件未满足就承认尚未如愿。不能为了圆满在最后一刻凭空出现新人物、巧合、额外授权、交易或成功。先回应玩家最后的选择，再给一处日常变化。'
            : c.kind === 'act' || stepsBack(c)
              ? '玩家给了她行动的空间。用她的名字作主语，先决定本次尝试能不能在这个时间地点发生，再演出实际结果。无论进行、受阻或反悔，都让此前犹豫的事有具体变化。不再询问玩家，不能只描写开关、拿放物品、观察、等待。'
              : today
                ? '这是新的一天。角色已有自己的安排。让之前的一次选择产生后果。她能主动试一次、被拒绝后改道，或放下工作去见别人。前提足够就让她做到，无需等到第七天；前提不足时不能碰巧解决。不能只写摆弄物件、收拾和等待。'
                : '本轮跳出旧问题。让一件事尘埃落定，或者由另一位配角带来改变。不要仅写正在准备。';
  const { cause, ...beat } = await generate<Beat>(
    model,
    {
      name: 'decision',
      instruction:
        '你是角色的行动规划者。根据世界法则、现在的条件和她自己的目标，思考她独自会选择做什么。尊重玩家的选择和界限。不要要求玩家参与或代替玩家。只提出她有能力亲手做的事情，符合职业常识，别把玩家谈过的私事当成解法。' +
        (sources.length
          ? 'cause 选接续原文中直接改变这次决定的一条编号。没有关联选0。问话、玩笑和打算不等于已经做到。'
          : '') +
        '若选0，用此刻能看到或听到的一件事引出行动。结果由行动带来，不可补造前情。' +
        constraint +
        (s.remote
          ? ''
          : '当前镜头始终在「' +
            s.location +
            '」。行动和后果都要在这里发生。不得切到其他场所或把别人工作地点的设备搬来。若要找异地的人，先从这里联系。'),
      data: {
        接续原文: sources.length ? sources : undefined,
        ...(leisure ??
          (skipsTime(c.text)
            ? aftermath(s, c)
            : changesSubject(c) && c.kind !== 'resolve'
              ? interlude(s, c)
              : record
                ? {
                    ...agencyContext(s, c),
                    可用的同伴: s.book.cast,
                    有效约定: record.仍有效的玩家约定或限制,
                    第三人表态: record.第三人表态仅限当时明确同意的范围,
                    界限: record.明确不可公开,
                    不能重演: record.已经发生不可再次交付或收费,
                    最近一次决定: record.后续已发生的变化优先于开场.slice(-2),
                    最新输入: c.text,
                    核心: '她的决定要直接改变实现愿望的可能或代价。根据今天的情况调整此前的打算，先接住玩家说的话。不为制造转折无故毁掉珍视的东西或迁怒别人。不要接着做手头琐事。若是当面，只能在此刻此地演出。',
                  }
                : {
                    ...canon(s, resting),
                    ...(done
                      ? {
                          开场时的大框架会随剧情改变: undefined,
                          本章目标: undefined,
                          后续已发生的变化优先于开场: undefined,
                          随身物品: undefined,
                        }
                      : {}),
                    本章第几天: dayOf(s.day),
                    双方分开: s.remote,
                    场所: s.remote ? '分开，不知道对方的位置' : s.location,
                    时段: timeOf(s.period),
                    已经发生且不得复演: recent.map((t) => [
                      t.day,
                      t.scene.title,
                      t.text,
                      t.scene.change,
                      t.scene.line,
                    ]),
                    她的私下打算: done && !today ? undefined : activePlan(s, resting),
                    另一条可推进的线: afterAttempt(s, c),
                    当前输入: c.text,
                  })),
      },
      fields: {
        cause: { one: ['0', ...sources.map((x) => x.编号)] },
        choice:
          '她此刻遇到了什么，才亲手做这件事？第三人称，从主角姓名起笔。回应玩家并保留她的立场，无需玩家答应，50字内',
        result:
          '这次选择实际改变了什么，比如可去的地方、交换条件、下一次相处的方式。不能只是打算或发现，不超过35字',
        alternative: '如果不可行，她会用什么完全不同的方法解决或放下它，写结果而非悬念，30字内',
      },
      maxTokens: 410,
      temperature: 0.73,
    },
    signal
  );
  return { ...beat, cause: sources.find((x) => x.编号 === cause) };
}
