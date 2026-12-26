import type { Model } from './model.ts';
import { timeOf, weekOf, type Command, type Save, type Scene, type Turn } from './types.ts';
import { dueDay } from './timeline.ts';
import { sequence, reachedNow, sameAttempt } from './sequence.ts';
import { decisionEvidence, settlement } from './continuity.ts';
import { grams, isMuted, norm, visibleTurns } from './memory.ts';
import { generate } from './director.ts';

/** Decide what would count as evidence BEFORE writing the first scene. Only
 * the goal goes in. This cannot depend on an attractive draft or a day plan. */
export async function clarifyGoal(model: Model, s: Save, signal?: AbortSignal) {
  const conditions = await generate<{ necessary: string; insufficient: string }>(
    model,
    {
      name: 'criterion',
      temperature: 0.1,
      maxTokens: 180,
      instruction:
        '只分析这个人想做的事需要什么证据。区分最后的效果和之前的过程。愿望如果有几个必须一起成立的条件，保留每一个，尤其是最后要办成的事。别加愿望之外的条件，别编造故事、人物、时间、方法或结局。具体写出用什么现象能判断她做到了、怎样还不算。主语与愿望相同。',
      data: { 她的愿望: s.goal },
      fields: {
        necessary: '亲自达成愿望必须能在正文中看出的全部最终结果，55字内',
        insufficient: '容易误认成功的一个中间现象或旁人的行为，30字内',
      },
    },
    signal
  );
  s.criterion = { goal: s.goal, ...conditions };
}

interface Finding {
  requirement: string;
  basis: string;
  result: 'no_evidence' | 'part_only' | 'wrong_person' | 'fulfilled' | 'abandoned' | 'postponed';
}

// A narrator can under-report success as easily as it can announce it too
// early. This is a trigger for a second reading, never evidence in itself.
function mightBeDone(s: Save, p: Scene) {
  const passage = p.action + ' ' + p.line;
  if (durationGoal.test(s.goal) && durationGoal.test(passage)) return true;
  if (
    !/终于|已经|实现|办成|做到了|全程|从头到尾|完毕|完成|达成|成功|如愿|无误|没问题|恢复|收下|卖出|成交|买走|交付|[修做交看唱听画演写读跑送寄谈走跳上]完|[修办写做画谈签]好|搞定|通过了|同意了|放弃了|汇入|融入|汇合|追上|归队|回归|回到|并入/.test(
      passage
    )
  )
    return false;
  const terms = grams(s.goal);
  return [...grams(passage)].some(
    (w) => terms.has(w) && !['自己', '一个', '一次', '那天', '这周', '真的', '终于', '亲自'].includes(w)
  );
}

const durationGoal =
  /从(?:头|开[始幕场]|起点|第[一1][刻秒分钟天日起幕回集站页拍章班]|[\p{Script=Han}]{1,4}头).{0,12}(?:到|至)|从始至终|自始至终|全程|完整(?:地)?[观看读听唱跑参加陪演奏]+完|整(?:场|部|段|晚|天).{0,6}(?:不|都|全)/u;

// “From the bell to the finish” only covers the event if a visible
// passage actually identifies that bell as the starting signal.
function spanCue(text: string) {
  return text.match(
    /(?:从|自)([\p{Script=Han}]{2,9}?)(?:那一刻|那一下|那声|起|开始|一直|一路)*(?:听|看|唱|演|跑|读|跳|坐|守|陪|站|待|走|跟)(?:到|至)(?:了|最后的?)?(?:结束|散场|末尾|终点|片尾|收场|落幕|谢幕|终场|闭幕|最后一[刻秒页幕章拍])/u
  )?.[1];
}
function startsWithCue(line: string, cue: string) {
  return line.split(/[。！？；，,\n]/).some((clause) => {
    if (!clause.includes(cue) || /中途|半场|中场|并非|不是|没赶上|错过/.test(clause)) return false;
    const at = clause.indexOf(cue);
    return (
      /(?:开场|起跑|开幕|开演|开赛|开始|发令|起点|第一声|第一拍).{0,5}$/.test(clause.slice(0, at)) ||
      /^.{0,5}(?:开场|起跑|开幕|开演|开赛|开始|发令|起点)/.test(clause.slice(at + cue.length))
    );
  });
}

/** A report from a distance can identify a start described at the
 * appointment. Include only the linked exchange and the companion's most
 * recent same-day update. The outcome must still be in today's new line. */
function spanHistory(s: Save, p: Scene): Turn[] {
  if (!durationGoal.test(s.goal)) return [];
  const cue = spanCue(p.line);
  if (!cue && !(s.remote && durationGoal.test(p.line))) return [];
  const visible = visibleTurns(s).filter((t) => weekOf(t.day) === weekOf(s.day));
  const marker =
    cue &&
    visible
      .filter(
        (t) => (t.day === s.day || dueDay(t.scene.line, t.day) === s.day) && startsWithCue(t.scene.line, cue)
      )
      .at(-1);
  if (!marker && !coversDuration(s.goal, p.line)) return [];
  const entries = marker ? [marker] : [];
  const update = visible.at(-1);
  if (
    update &&
    update.day === s.day &&
    update !== marker &&
    s.remote &&
    update.remote &&
    update.scene.line &&
    update.scene.goalStatus === 'advanced'
  )
    entries.push(update);
  return entries;
}

const interruption =
  /中途(?:我|她)?(?:还是|就|曾经|又|还|曾|得|临时|提前|不得不|偷偷|出去)?(?:离开|缺席|溜走|退场|离席|离场)|(?:没|未)(?:能|有)?(?:从|赶上开|看完|听完|读完|跑完|陪完|唱完|全程)|(?<!没|未|没有|不曾)错过(?:开场|开始|片头)|从(?:中场|半场|中途|半路)|(?:看|读|跑|听|唱|守|坐|陪)(?:到|至|了)(?:了)?(?:一半|半场|中场|中途)(?:就(?:走|离|得走)|而已|[。！；]|$)/;

/** Being present at one boundary does not establish continuous participation.
 * Apply this only to goals explicitly spanning the duration of an event.
 * Spatial travel ("从甲地走到乙地") is a different kind of evidence. */
export function coversDuration(goal: string, sentence: string, earlier: Turn[] = []) {
  if (!durationGoal.test(goal)) return true;
  if (interruption.test(sentence)) return false;
  const cue = spanCue(sentence);
  if (cue && /如果|要是|下次|明天|打算|想从|[？?]/.test(sentence)) return false;
  return (
    (!!cue && earlier.some((t) => startsWithCue(t.scene.line, cue))) ||
    durationGoal.test(sentence) ||
    /全[部场段本]|整(?:场|部|段|晚|天|本|趟|个过程)|从头|自始|一(?:直|路).{0,9}(?:到|至).{0,5}(?:尾|最后|结束|终点|散场)|一.{1,5}(?:没|不曾)(?:漏|落|错过|缺|离开)|(?:坐|待|站|陪|守|跑|看)满|完整|完完整整|没(?:有)?(?:离开|中断|离场|错过(?:任何|一[秒刻幕拍页段]))|一口气.{0,8}完/.test(
      sentence
    )
  );
}

/** A destination is a result, not a direction. Only act as a veto when a
 * goal explicitly names one. "Join on one's own" also needs evidence
 * of the traveller's own action rather than simply being sent away. */
export function reachesDestination(goal: string, text: string) {
  const route = goal.match(
    /(?:回到|抵达|归入|重返|归队到|回归|加入|追上|赶上|融入|汇入)(?:了)?([\p{Script=Han}]{2,15})(?=[，。！；、\s]|$)/u
  );
  if (!route) return true;
  const target = route[1].slice(-2);
  const freely = /自愿|自己(?:愿意|决定)|自己的意愿|凭自己|主动选择/.test(goal);
  if (
    freely &&
    /没有|没能|未能|没赶上|未追上|(?:没|未)(?:有)?(?:跟|随|去|走|加入|融入|飞|回到)|差点|快要|正在犹豫/.test(
      text
    )
  )
    return false;
  if (
    freely &&
    /强塞|强行|硬拽|硬拉|命令|强迫|被迫|逼迫|硬是|拖进|塞进|扔进|扔入|赶进|赶入|推入|推进|送进|被.{0,6}带走/.test(
      text
    )
  )
    return false;
  if (
    freely &&
    /(?:随|跟着|跟随|混在)(?:着)?(?:[\p{Script=Han}]{0,3}群|大家|同伴|伙伴|队伍).{0,6}(?:走|远去|飞|去了|前进|向|同行|迁|返|前行|离开|离去|启程|启航)/u.test(
      text
    )
  )
    return true;
  if (
    /赶上|抵达|到达|汇合|融入|汇入|并入|归队|入队|追上|回归|回到|加入|合流|走进|驶进|飞进|飞入|游进|跳进|降落在|靠岸|进站|踏上|登上|跟上|一起.{0,4}(?:走了|离开|出发|远去)|[混钻]进|没入/.test(
      text
    )
  ) {
    if (
      !/没能|没(?:有)?(?:回到|追上|赶上|到达)|即将|还在路上|差一点|试图|准备(?:回|去)|想要|就要|快(?:要|到)/.test(
        text
      ) &&
      (text.includes(target) ||
        /归队|入队|跟上|汇合|汇入|同伴|伙伴|目的地|终点/.test(text) ||
        (/群$/.test(target) && /融入.{0,9}群|回到.{0,6}群/.test(text)))
    )
      return true;
  }
  if (
    /走向|驶向|[飘漂]向|游向|朝.{0,8}(?:去|飞|走|游)|向着|飞向|奔向|出发|去了|方向|消失在|走了|离开|飞走|回到|前往|赶往/.test(
      text
    )
  )
    return false;
  // The destination may be in the picture even if the traveller is not.
  // Merely seeing it is never evidence of rejoining someone voluntarily.
  return !freely;
}

/** Possession cannot distinguish a purchase from a loan or gift.
 * A veto only. Identity, object, quantity and any further conditions
 * still have to pass the independent readings below. */
export function paidExchange(goal: string, text: string) {
  const purchase = goal
    .split(/[，。；！？\n]/)
    .some(
      (part) =>
        /攒.{0,12}(?:钱|款).{0,5}买|(?:付费|自费|付钱|花钱|掏钱|出钱|付款|支付|自掏腰包).{0,8}(?:购买|买|订|再来)|(?:卖出|卖掉|售出|买下|买到|购得|购入|买回)(?!来?的)/.test(
          part
        ) &&
        !/不想|不(?:再|用|必|许|准|能|肯|打算)?(?:买|卖|花钱|付钱|出钱)|不要|没有|没能|拒绝|避免|阻止|不算|买不起|希望没人|别让/.test(
          part
        )
    );
  if (!purchase) return true;
  const sale = /(?:买|卖|售)(?:了|走|下|到|出|掉|回|光|单|完)|购(?:入|得)|成交|掏钱(?:买|再来)/;
  const payment =
    /付清|(?:付|结)(?:完|了|过)(?:款|钱|账|尾款|货款|全款|.{0,6}(?:块|元|币))|已(?:经)?(?:付|买|卖)|付款(?:完成|成功|到账|后)|收(?:下|到|了|过).{0,5}(?:钱|款|现金|硬币|钞票)|(?:钱|款).{0,3}(?:收下|到账|付清|结清)|结了?账|花了.{0,6}(?:元|块|钱)|扫码支付成功|找零|(?:钱|硬币|钞票).{0,8}(?:递|交|推|放|塞)(?:进|到|给|上)/;
  const pending =
    /[？?]|(?:并未|没|不|别|未曾|还未|尚未|拒绝|打算|准备|等到|等我|等攒|等钱|等着|要是|如果|假如|下次|明天|改天|差点|差一点|想|计划|承诺|答应|愿意|就要|正要|打定主意).{0,10}(?:买|卖|付|交钱|购|结账|花|掏钱|成交)/;
  return text
    .split(/[，,。！；\n]/)
    .some((part) => !pending.test(part) && (sale.test(part) || payment.test(part)));
}

/** A successful local preview doesn't tell us who else received it.
 * Only gate explicitly public transmissions. An ordinary audition, or
 * a goal to keep something off the air, must not acquire new conditions.
 * Evidence of a complete personal listen cannot come from a later replay. */
export function publicTransmission(goal: string, text: string) {
  const required = goal
    .split(/[。！？\n；]/)
    .find(
      (x) =>
        /公开(?:地)?(?:播出|播放|播送|放映|放送|转播|直播)|正式(?:公播|公映)|向(?:公众|全[城校村镇市体楼]).{0,6}(?:播出|播放|播送|放映|转播|直播)/.test(
          x
        ) &&
        !/(?:不想|拒绝|不让|禁止|避免|不曾|无需|不必|别|不要|阻止|取消).{0,12}(?:公开|正式|向全)|(?:公开|正式).{0,9}(?:不算|也不行)/.test(
          x
        )
    );
  if (!required) return true;
  const sent =
    /公开(?:地)?(?:播|放|转播|直播)|公播|公映|正式(?:播|放映|放送|直播)|(?:广播|电台|电视台|全[城校村镇市楼]|直播间|公共频道|大喇叭|收音机|公共频段).{0,18}(?:播|放送|传出|响起|响遍|传来|传到)|(?:放映|播放|播出|播送|响彻|传遍|传到|传进|传向).{0,10}(?:全[城校村镇市楼]|千家万户|每一户|听众|各家各户)|(?:上了|通过|经由|来自|从).{0,9}(?:电台|广播|公共频道|公共频段|直播间).{0,9}(?:传|放|响|听)/;
  const heard = /听(?:见|到|完)|亲耳/.test(required);
  const full = /完整|全程|从头到尾|整段/.test(required);
  // Keep adjacent confirmation together, but never join a public failure
  // to a private success, a plan to a result or a rehearsal to a premiere.
  const parts = text.split(
    /(?:[。！？；\n，,]|^)(?:随后|后来|接着|这才|只好|转而|但|却|然而|可惜|私下|单独|关掉|结束后|节目结束|散场后|试播|试听|试看|重播时)/
  );
  return parts.some((part) => {
    if (
      !sent.test(part) ||
      /还没|尚未|没(?:有|能)?(?:公开|播|听|传|放)|差一点|[？?]|(?:准备|计划|等到|打算|假如|如果|希望|明天|将要|即将|等着).{0,14}(?:播|放映|公映)|淹没|盖住|中断|没听清|听不清|缺了|少了|失败|未能|断掉/.test(
        part
      )
    )
      return false;
    if (heard && !/(?:听见|听到|听着|听完|听清|听过|听了|亲耳|听得)/.test(part)) return false;
    return (
      !full ||
      /完整|全程|整段|整场|整部|全曲|一字不漏|一秒不差|没.{0,4}(?:落下|漏|少)|从头.{0,10}(?:尾|最后)|从.{1,9}到.{0,6}(?:尾|最后)/.test(
        part
      )
    );
  });
}

/** A single shared word can refer to a component or merely to the end
 * of an event. For a proposed success only, ask a fresh reader to find
 * the observable effect, without showing the other two verdicts. */
function earlierConditions(s: Save, scenes: Turn[]) {
  if (!scenes.length) return;
  return {
    已发生的同一次尝试: scenes.map((t) => [
      t.day,
      timeOf(t.period),
      t.remote ? '远程消息' : t.location,
      t.scene.action.slice(0, 170),
      t.scene.line.slice(0, 110),
    ]),
    此刻: [s.day, timeOf(s.period), s.remote ? '远程消息' : s.location],
    限制: '前面的原文只能证明已经做过的前置步骤。核对同一人、日期、用途和前后顺序。地点只作定位，不能据此推断角色身在现场。新片段必须由本人实际做完最后一步，不能只是走向、打算、借用、提及、整理物品。只摘录新片段里的最终效果。',
  };
}
async function resultSentence(
  model: Model,
  s: Save,
  passages: { 编号: string; 来源: string; 原文: string }[],
  basis: string,
  signal?: AbortSignal,
  previous: Turn[] = []
) {
  const text = passages.map((t) => t.原文).join('\n');
  if (!paidExchange(s.goal, text) || !publicTransmission(s.goal, text)) return;
  const check = await model.ask<{ observed: string; missing: string; kind: string }>(
    {
      name: 'outcome',
      temperature: 0.05,
      maxTokens: 220,
      instruction:
        '你是小说事实编辑。只检查这位人物本人是否已经达到愿望的全部最终效果。允许同义描述和可观察的效果。综合相邻正文看人物是否明确确认该效果，若她亲口确认办成且有相符的实际结果，无需索取小说情境以外的额外证明。若本人仍然存疑，不能当作完成。不要根据愿望或人物常识脑补。反问自己，如果只是准备、只做了一个部件、结束时在场、清理了现场、别人完成，正文也可能成立吗？如果可以，选 incomplete。涉及一整段时间时，只有开头或结尾不能证明全程。成品仍有问题选 incomplete。严格区分人物本人和玩家。证实全部条件选 complete。证据只能逐字摘自一条正文，不能从条件、愿望或别处抄。没有直接证据就留空。',
      data: {
        人物: s.book.name,
        玩家: s.seed.player,
        愿望: s.goal,
        条件: s.criterion?.goal === s.goal ? s.criterion : undefined,
        前置条件: earlierConditions(s, previous),
        正文: passages,
      },
      fields: {
        observed: '能证明最终效果的正文连续短语，3至35字',
        missing: '缺少的条件。没有缺少则必须为空',
        kind: { one: ['incomplete', 'complete'] },
      },
    },
    signal
  );
  if (check.kind !== 'complete' || check.missing || !check.observed || norm(check.observed).length < 3)
    return;
  const matches = passages.filter((t, i) => {
    if (!t.原文.includes(check.observed) || !reachesDestination(s.goal, t.原文)) return false;
    if (!durationGoal.test(s.goal)) return true;
    // A correction in the speaker's very next sentence still counts.
    // Do not combine distinct speakers, dates or attempts into a single quote.
    const next = passages[i + 1];
    if (
      next?.来源 === t.来源 &&
      /^(?:只是|其实|不过|可惜|但|就是|可)?[，,]?(?:我)?中途/.test(next.原文) &&
      interruption.test(next.原文)
    )
      return false;
    return coversDuration(s.goal, t.原文, previous);
  });
  return (matches.find((t) => t.编号 === basis) ?? matches[0])?.原文;
}

// Judge independently from the narrator. No narrator-proposed status, private
// plans or player testimony can convince this check that she did something.
export async function checkWish(model: Model, s: Save, c: Command, p: Scene, signal?: AbortSignal) {
  // Never trust supporting references supplied by a draft.
  delete p.goalSources;
  const seq = sequence(s);
  const reached = !s.remote && reachedNow(s, p, seq);
  const span = spanHistory(s, p);
  const reported = ['achieved', 'released', 'deferred'].includes(p.goalStatus || '');
  if (
    settlement(s) ||
    (c.kind !== 'resolve' &&
      !reported &&
      !reached &&
      !span.length &&
      !mightBeDone(s, p) &&
      !/成了[，。！]|办到了|终于成功|成功了|终于好了|办妥了|已经[^\n]{0,10}(?:寄出|送出|修复|投进|交上)/.test(
        p.line
      ) &&
      !(p.goalStatus === 'advanced' && ['act', 'advance'].includes(c.kind)))
  )
    return '';
  // The reader chooses a sentence index. It cannot accidentally cite an old
  // draft, join disjoint excerpts or turn a paraphrase into a quotation.
  const lines = [p.action, p.line].flatMap((part, i) =>
    (part.match(/[^。！？\n]+[。！？]?/g) || []).map((text) => ({
      来源: i ? '角色亲口说' : '现场',
      原文: text.trim(),
    }))
  );
  const passages = lines.map((line, i) => ({ 编号: String(i + 1), ...line }));
  const previous = reached ? sameAttempt(s, seq) : span;
  const result = await model.ask<Finding>(
    {
      name: 'wish',
      temperature: 0.05,
      maxTokens: 250,
      instruction: `判定一名人物的愿望。只评价她本人在新片段里确实做完或明确表态的部分。挑出愿望不可缺少的一个完成条件，找到能直接证明它的原文。
角色在现场造成的实际结果、她亲口明确讲述自己办完的事，都可作为证据。身在现场、准备工具、事情结束、打扫现场、让别人完成，都不能证明她本人完整参与。对手方、付费、用途、时长、公开范围和传播媒介都是必要条件，不能更换或把两次不同尝试拼成一次成功。没有明说或直接演出的细节不能脑补。
这是小说。相邻句里她对整件事明确报成、现场也有相符的最终效果且没有反证，可选 fulfilled，留给复核者核实。报成不能代替缺失的时长、见证人、对价、特定目的地或其他硬条件。
每句有编号，basis 只选直接证明完成条件、放弃或延期的那一句的编号，不能选概述愿望、顺手收拾、计划或打算。没有证据选 0，判 no_evidence。
fulfilled 她本人已经达到全部条件。abandoned 她明确永久放弃。postponed 她明确决定延期到本周之后。“改天”“今天算了”、中途退缩但仍有机会选 part_only。未完成或只是部分完成标 part_only。别人做的标 wrong_person。`,
      data: {
        人物: s.book.name,
        玩家身份: [s.seed.player, s.book.relation],
        本人想要: s.goal,
        世界硬约束: s.book.law,
        成功必要条件与反例: s.criterion?.goal === s.goal ? s.criterion : undefined,
        前文物件供辨认: s.turns
          .filter((t) => !isMuted(s, t.id))
          .slice(-2)
          .map((t) => t.scene.cues),
        前置条件: earlierConditions(s, previous),
        新片段: passages,
      },
      fields: {
        requirement: '用一句话指出她需要亲自做到的核心条件，25字以内',
        basis: { one: ['0', ...passages.map((x) => x.编号)] },
        result: { one: ['no_evidence', 'part_only', 'wrong_person', 'fulfilled', 'abandoned', 'postponed'] },
      },
    },
    signal
  );
  const proof = passages.find((p) => p.编号 === result.basis)?.原文 || '';
  const exact = proof.length >= 3;
  if (exact && result.result === 'fulfilled') {
    const sentence = await resultSentence(model, s, passages, result.basis, signal, previous);
    if (sentence) {
      p.goalStatus = 'achieved';
      p.goalProof = sentence;
      if (previous.length) p.goalSources = previous.map((t) => t.id);
      return '';
    }
  }
  const terminal =
    result.result === 'abandoned' ? 'released' : result.result === 'postponed' ? 'deferred' : undefined;
  if (exact && terminal && (reported || c.kind === 'resolve') && decisionEvidence(terminal, proof)) {
    p.goalStatus = terminal;
    p.goalProof = proof;
    return '';
  }
  if (!reported) return '';
  if (c.kind === 'resolve' && p.goalStatus === 'achieved')
    return (
      '本幕没有直接回答她有没有完成愿望。证据不足，保留尚未实现的结果，回应玩家。不要临时编出成功。' +
      result.requirement
    );
  p.goalStatus = 'advanced';
  p.goalProof = '';
  return '';
}
