import { grams, hiddenSources, isMuted, visibleTurns, norm, statements } from './memory.ts';
import { weekOf, type Save, type Thread, type Turn, type Scene } from './types.ts';
import { arrangements, localWeekday } from './episodes.ts';
import { castName } from './voices.ts';

const key = (s: string) =>
  norm(s)
    .replace(/的/g, '')
    .replace(
      /^(?:拥挤|繁忙|喧闹|繁华|狭小|狭窄|空旷|宁静|幽静|安静|寂静|热闹|熙攘|嘈杂|熟悉|昏暗|明亮|灯火通明)/,
      ''
    );
export const knownPlace = (places: string[], text: string) =>
  places.includes(text) ? text : places.find((p) => key(p) === key(text));
// Only collapse automatic discoveries. Named destinations entered by the
// player retain their own identity, even when another room sounds similar.
export function redundantDiscovery(places: string[], text: string) {
  if (knownPlace(places, text)) return true;
  const canonical = (p: string) => key(p).replace(/^(.{2,})办公室$/u, '$1室');
  const name = canonical(text);
  const match = places.filter((p) => {
    const existing = canonical(p);
    return (
      existing === name || (name.length >= 2 && existing.endsWith(name) && existing.length > name.length)
    );
  });
  return match.length === 1;
}
export function mergePlaces(authored: string[], generated: string[]) {
  const all = [...new Set(authored.map((x) => x.trim()).filter(Boolean))];
  for (const name of generated.map((p) => p.trim()).filter(Boolean)) {
    if (!knownPlace(all, name)) all.push(name);
  }
  return all;
}

export function dueDay(text: string, day: number) {
  if (/大后天|大后日/.test(text)) return day + 3;
  if (/后天|(?<!午|以|之|往|今|前|过|最|日)后日(?!光|记|出|落|报|子|程)/.test(text)) return day + 2;
  if (/明天|明晚|明早|明儿|明日/.test(text)) return day + 1;
  if (/今天|今晚|今夜|今早|今日|一会儿|待会儿/.test(text)) return day;
}
interface AgreementEntry {
  thread: Thread;
  status: Thread['state'] | 'past' | 'history' | 'muted';
  prompt?: string;
}

/** The notebook and the director share the same view of the date.
 * Time passing is not proof of fulfilment or cancellation. */
export function agreementTimeline(s: Save): AgreementEntry[] {
  const dates = arrangements(s);
  const hidden = hiddenSources(s);
  return s.threads.map((thread): AgreementEntry => {
    if (thread.state !== 'open') return { thread, status: thread.state };
    if (hidden.has(thread.source)) return { thread, status: 'muted' };
    // Preserve the provenance on older saves without assigning a wager
    // to the wrong person. Manual notes and usage rights stay effective.
    if (!thread.manual && !thread.kind && s.turns.some((t) => t.id === thread.source && t.scene.guest))
      return { thread, status: 'history' };
    const appointment = dates.find((x) => x.t.id === thread.source);
    const words = appointment?.words || thread.text;
    const due = dueDay(words, thread.day);
    if (appointment && !due) {
      const when = localWeekday(appointment.when, thread.day, s.day);
      return {
        thread,
        status: 'open',
        prompt: `玩家在第${thread.day}天确认「${words}」，约在${when}，不能交换两人的位置。`,
      };
    }
    if (thread.kind) return { thread, status: 'open', prompt: words };
    if (!due) {
      if (
        weekOf(thread.day) < weekOf(s.day) &&
        !/每|一直|永远|以后|不|别|禁止|今后|往后|只许|只能|长期/.test(words)
      ) {
        return {
          thread,
          status: 'history',
          prompt: `第${thread.day}天的原话「${words}」。先核对后续，不要默认仍在等或重复安排。`,
        };
      }
      return { thread, status: 'open', prompt: words };
    }
    if (due < s.day) return { thread, status: 'past' };
    const today = due === s.day ? '（今天）' : '';
    return {
      thread,
      status: 'open',
      prompt: `在第${thread.day}天说，指第${due}天${today}的事，履行与否另看正文。原话「${words}」`,
    };
  });
}

export function agreements(s: Save) {
  return agreementTimeline(s)
    .flatMap(({ prompt }) => (prompt ? [prompt] : []))
    .slice(-14);
}
export function herPlans(s: Save) {
  return s.turns
    .filter((t) => !isMuted(s, t.id) && t.scene.line)
    .flatMap((t) => {
      const line = t.scene.line;
      const due = dueDay(line, t.day);
      if (
        !due ||
        due < s.day ||
        s.threads.some((x) => x.state === 'cancelled' && x.day >= t.day && dueDay(x.text, x.day) === due)
      )
        return [];
      return [{ 提出日: t.day, 指第几天: due, 她的原话: line }];
    })
    .slice(-3);
}

// Reinforce lasting changes using exact excerpts, never an unverified summary.
const changed =
  /(?:修好|修复|还给|送给|交给|换成|换好|改成|关掉|卖掉|拆掉|拆除|收到|已经|做完|完工|完成|看完|散场|离职|辞职|搬走|停业|约定|说定了|不再|约好|答应|决定|放弃|取消|撤回|结束|恢复|丢了|归还|赔给|撤下|签下|买好|买到了)/;
const completed =
  /付(?:了|过|清|完)|结(?:清|完|了账)|已付|扫完码|转了账|买下|买走|拿走|收好|收下|卖出|带回|交还|归还|还给|交付|寄出|签收|收到|修好|修完|吃完|读完|看完|完工|用完|散场|做完|写完|结束了|告一段落|办完|离开了|已经|早就/;
/** Player action and narrated action are independent evidence. Keep both
 * even when the next line is about something else, such as a later day. */
export function receipts(s: Save) {
  return s.turns
    .filter((t) => !isMuted(s, t.id))
    .flatMap((t) =>
      [
        [s.seed.player || '玩家', t.text],
        [s.book.name, t.scene.line],
        ['现场', t.scene.action],
      ].flatMap(([speaker, text]) =>
        statements(text)
          .filter(
            (q) => completed.test(q) && !/假如|如果|打算|等到|准备|要是|还没|想要|并未|没能|还未|也许/.test(q)
          )
          .map((q) => [t.day, speaker, q.slice(0, 110)])
      )
    )
    .slice(-8);
}
export function expressedPeriod(text: string, newDay = false) {
  const dayParts: [RegExp, number][] = [
    [/清晨|早晨|天亮|日出/, 0],
    [/上午|午前/, 1],
    [/午后|下午|中午/, 2],
    [/黄昏|傍晚|日落|薄暮|夕阳|天黑前|亮灯/, 3],
    [/晚上|夜晚|入夜|天黑|夜里/, 4],
    [/深夜|午夜|半夜/, 5],
  ];
  let period: number | undefined;
  const narration = text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, ' ');
  for (const part of narration.split(/[，。！!\n]|(?<=[？?])/u)) {
    const m = /(?:等(?:到|至)|待到|留到|一直到|熬到|睡到|忙到|坐到|写到|直到|快进到|直接跳到)(.{0,12})/.exec(
      part
    );
    if (
      /明天|明日|昨天|那天|后天|如果|要是|不等|别等|不想|还没|没有|能否|要不要|能不能|咱们|我们约|可以吗|好吗|行吗|说好|打算|想起|还记得|之前|假如/.test(
        part
      )
    )
      continue;
    // A player can set the clock while arriving on a new day. Do not
    // borrow the hour from an appointment being made for another day.
    const phrase = part.trim();
    const start =
      newDay && !/[?？]|有空吗|见面吗|要不要|约在|怎么样|再约|见[吧啊呀]?$/.test(phrase)
        ? phrase.replace(/^(?:今天是?)?(?:周|星期|礼拜)[一二三四五六日天末]\s*/u, '')
        : phrase;
    const stated = start.match(
      /^(?:今天|我|在|到了|这天|一到|就|又|趁着)*(一早|今早|早上|清早|清晨|早晨|上午|午前|午后|中午|下午|傍晚|黄昏|薄暮|晚上|今晚|夜晚|夜里|深夜|午夜)(?![的要会能])/u
    );
    if (!m && !stated) {
      if (
        newDay &&
        /^(?:我|去|在|到|值夜班|上夜班)/.test(part.trim()) &&
        /(?:值|上)夜班(?:了|$)/.test(part.trim()) &&
        !/下班|下了?夜班|不上|不值|不用|不去|刚|了夜班|请假|替我|问|不想/.test(part)
      )
        period ??= 4;
      if (newDay && /(?:送|带|买|吃|准备|做)(?:了|一份|来)?(?:早餐|早饭|早点)/.test(part)) period ??= 0;
      continue;
    }
    const value = m?.[1] || stated?.[1] || '';
    const next = dayParts.find(([re]) =>
      re.test(value.replace(/清早|一早|今早|早上/, '清晨').replace('今晚', '夜晚'))
    );
    if (next) period = next[1];
  }
  return period;
}

/** A fresh transaction is fine. Re-delivering a paid item to the same
 * buyer, then asking them to pay again, needs a new transaction. Look at
 * the adjacent offer to resolve a receipt's missing noun ("I paid"). */
export function repeatedDelivery(s: Save, text: string, p: Scene) {
  const asksAgain = /付钱|扫码|支付|结账|结清|现金|转账|补款|掏钱|买下|钱给|买走|收款|还欠/.test(
    [p.line, ...p.options].join(' ')
  );
  if (
    !asksAgain ||
    !/(?:给|到|向|塞|推)(?:了|在)?你|向.{0,6}收款|你(?:拿好|收好|该付)/.test(p.action + p.line)
  )
    return '';
  if (
    /再买|再做|再来|新的|另一|第二|另买|追加|加购|还要一|换货|退款|退钱|补做|退回|重新|又一|别人|其他人|第二次/.test(
      text + p.action
    )
  )
    return '';
  const history = visibleTurns(s).slice(-12);
  const current = grams(p.action + ' ' + p.line);
  for (let i = history.length - 1; i >= 0; i--) {
    const proof = statements(history[i].text).find(
      (x) =>
        /付清|付了|付完|付款了|付过|已付|已结|结清|结了账|转了账|扫完码/.test(x) &&
        !/没|别|如果|假如|还没/.test(x)
    );
    if (!proof) continue;
    const before = history[i - 1]?.scene;
    const prior = grams([proof, before?.action, before?.line].join(' '));
    const shared = [...current].filter(
      (k) =>
        prior.has(k) &&
        !/她|你|我|已经|递给|手里|合上|拿起|放在|伸手|过来|一张|那张|直接|面前|一只|还给|扫码|转账|自己/.test(
          k
        )
    );
    if (shared.length >= 2 || (shared.length && /收好|拿走|带回/.test(proof))) {
      return '玩家已经完成了这笔交易「' + proof + '」。不再交付或向玩家收钱。回应当前新人物或选择。';
    }
  }
  return '';
}
export function changes(s: Save) {
  return s.turns
    .filter((t) => !isMuted(s, t.id))
    .flatMap((t) => {
      const quote =
        (!t.scene.goalSources?.some((id) => isMuted(s, id)) && t.scene.goalProof) ||
        t.scene.line.split(/[。！]/).find((x) => changed.test(x) && !/[?？]|能否/.test(x)) ||
        t.scene.action.split(/[。！]/).find((x) => changed.test(x));
      if (!quote) return [];
      return [[t.day, t.remote ? '传讯' : t.location, quote.slice(0, 84)]];
    })
    .slice(-8);
}
// The player can actually wait out an opportunity. An invitation, a
// prediction, a quoted bet or a plan to wait leaves the opportunity open.
export function passedWindow(text: string) {
  // A title containing "last" is not evidence of a missed opportunity.
  const prose = text.replace(/《[^》\n]+》|[“「『‘"]([^”」』’"\n]*)[”」』’"]/gu, ' ');
  return prose
    .split(/[。；\n]/)
    .some(
      (x) =>
        !/[?？]|如果|假如|要是|准备|打算|等不到|想等|还没|不等|万一|别等|明天|以后再/.test(x) &&
        (/(?:一直|终于|坐着|就)?(?:等到|看到|目送|待到|坐到|直到).{0,10}(?:最后|末班|尾班).{0,18}(?:越过|经过|过去|路过|离开|消失|远去|驶离|飞走|走完|跑完|关上|结束|走远|离场|落幕|熄灭|耗尽|散去|走了|出发|开走|下台)/.test(
          x
        ) ||
          /(?:最后一[次班轮趟]|末班).{0,12}(?:已经|终于|早就).{0,5}(?:错过|走了|开走|结束|散了|离开|过去|消失|驶离|飞走)/.test(
            x
          ))
    );
}
export function skipsTime(text: string) {
  if (passedWindow(text)) return true;
  // Crossing the last few steps to someone is a present interaction.
  // The end of a screening, a work shift or an explicit time cut isn't.
  const prose = text
    .replace(/《[^》\n]+》/gu, ' ')
    .replace(/走完(?=(?:余下|剩下|最后|这|那|前面)?的?[几一二三四五六七八九十两\d]+步)/gu, '走近');
  return (prose.match(/[^。!?！？\n]+[。!?！？]?/g) || []).some(
    (sentence) =>
      !/[?？]$|如果|假如|要是|还没|还未|不想|不等|不用等|别等|想不想|要不要|能不能|什么时候|不许|不要快进|先别|等不到/.test(
        sentence
      ) &&
      /直接(?:写到|跳到|跳过|略过|快进)|快进到|(?:等|直到|一直|坐到|看到|听到|待到|留到|忙到|走到).{0,26}(?:结束|走完|散场|关门|打烊|天亮|睡着|落幕|下班|停了|完了|做完|关灯)|(?:完|结束|散场|下班|抵达|打烊|闭店|落幕)(?:以后|之后|后|的那一刻)|把.{0,20}(?:看完|读完|唱完|听完|做完)|散场灯亮/.test(
        sentence
      )
  );
}
export const elapsedDirection = (text: string) =>
  passedWindow(text)
    ? '最后一次机会已过。演出当时发生的结果和接下来人物的反应。无从确认时要承认没看清或已经错过。不要退回“如果”、等待、开始前的状态。'
    : skipsTime(text)
      ? '时间已跨到玩家所说的结束点。只写结束后的一刻，第一句直接点明活动已结束，然后写角色自己的决定及后果。省略开场和过程。给角色留的东西不能转给玩家。旁白不写玩家的行动，台词不能再催人开始这项活动。'
      : undefined;

const missingEnd = '缺少时间已经跨过的证据。请直接从这项活动「结束后」写起，在旁白中点明已经结束。';

// A reader may supply the cut themselves. Retain only a literal, impersonal
// endpoint. This says nothing about attendance or completing a personal goal.
export function carryTimeCut(text: string, action: string, line: string) {
  if (!action || timeIssue(text, action, line) !== missingEnd) return action;
  const prose = text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/gu, ' ');
  for (const sentence of prose.split(/[。！!；\n]/)) {
    if (!skipsTime(sentence) || /[?？]|打算|准备|希望|计划|假设|万一|不等|不想|要等|明天|下次/.test(sentence))
      continue;
    const marker = sentence.match(
      /(?:坐到|听到|等到|待到|留到|直到|快进到|跳到)((?:《[^《》\n]{1,24}》)?[\p{Script=Han}]{0,12}(?:结束|散场|落幕|走完))(?=了?(?:后|以后|之后)?(?:$|[，,、]))/u
    )?.[1];
    if (!marker) continue;
    const event = marker.replace(/《[^》]+》/gu, '');
    if (/你|我|他|她|它|人|大家|完成|成功|终于|没|不|等|如果|要是|假如|看完/.test(event)) continue;
    if (event.endsWith('走完') && !/(?:字幕|演职员表|名单)走完$/.test(event)) continue;
    if (event === '结束') continue;
    return marker + '后，' + action;
  }
  return action;
}

export function timeIssue(text: string, action: string, line: string) {
  if (!skipsTime(text)) return '';
  if (
    (/^(?:灯光?(?:骤灭|暗了|熄灭)|(?:银幕|屏幕)亮起|片头(?:音乐|响起)|幕布(?:拉开|升起)|开场铃(?:声)?响起)/.test(
      action
    ) &&
      !/散场|谢幕|片尾|字幕|结束|落幕/.test(action.split(/[，,。；]/, 1)[0])) ||
    (/(?:^|[，。！])(?:你要|请|一定要|记得)?(?:好好|认真|坐好|别乱动|记得|要把|得把|准备)(?:地)?(?:看|听|演|读|打|跑)完(?!了)/.test(
      line
    ) &&
      !/刚才|本来|之前|下次|下回|改天|以后|明天|刚刚|终于|已经|还是没/.test(line))
  )
    return '本幕还在交代开始时的事。删去开头和过程，直接从结束点之后的动静写起，角色说一句事后的话。';
  if (
    /还没(?:放|演|散|看|走|播|唱)?完(?!全)|还没有结束|还没散场|仍未结束|尚未落幕|片头字幕(?:滚|浮现)|灯光亮起前/.test(
      action + line
    )
  )
    return '时间已经越过结束点。请点明事件已经结束，再写此刻的后果。';
  if (
    /(?:准备|等着|等待|还没|还未|正要|即将|就要|没开始|未开始|还没到).{0,9}(?:开场|开始|放映|上台|出发|启程|片头)|(?:等|一会儿|马上).{0,8}(?:开场|开始|看电影|开演)|片头亮起|银幕亮起前/.test(
      action + line
    )
  )
    return '玩家明确要求时间跨到活动结束。开场和准备阶段已经过去，直接写结束后的后果。';
  if (
    /(?:看|演|读|唱|听|播|打|吃|做|跑|走)完|散场|结束|落幕|演职员表/.test(text) &&
    !/散场|片尾|结束|(?:看|演|读|唱|听|播|放|赛|打|吃|做|跑|走|写|忙|跳|讲)完|字幕|演职员表|落幕|终场|打烊|闭店|收场|谢幕|退场|离场|清场|曲终|空场|走光|收摊|返程|结局|中途离|看罢|散去|告终|尾声/.test(
      action + line
    )
  )
    return missingEnd;
  return '';
}
export function phaseShift(tail: Turn[], text: string) {
  if (skipsTime(text)) return true;
  return (
    tail.slice(-2).some((t) => skipsTime(t.text)) &&
    /等(?:待|着)|准备|开始|开场|还没/.test(tail.at(-1)?.scene.action || '')
  );
}

const reunited =
  /和好(?:了|啦|如初|了的|的那天)|重归于好|已经和好|已经和解|和解了|言归于好|冰释前嫌|破冰成功|误会解开了|(?:事|话|误会|心结)(?:情)?(?:也|都|总算|终于)?说开了|原谅(?:了|我了)|不再冷战|结束了冷战/;
const estranged = /冷战|生.{0,4}气|别扭|闹翻|闹僵|吵架|绝交|不理|疏远|误会|道歉|和好|破冰|和解|赔礼|闹矛盾/;
const wishful =
  /如果|要是|没有|还没|并没|(?:没|不|别)(?:能|肯|想|愿意|曾|会)?(?:和好|和解|原谅)|可能|大概|万一|假如|能否|希望|试着|怎么才能|想要|打算|准备|才会|要能|[?？]/;
const restored = (v: string) => reunited.test(v) && !wishful.test(v);
// These change an ongoing relationship. A later lesson or assignment
// should build on it even if a different moment won the daily summary.
const affiliation =
  /拜(?:了|过|完)?师|收(?:下|了)?徒|正式入职|正式入会|入队了|获聘|辞去|离职了|签了合同|正式签约|成了.{0,8}搭档|正式交往|分手了|收养了/;
const changedRole = (text: string) =>
  affiliation.test(text) &&
  !wishful.test(text) &&
  !/拒绝|不愿|难以|想去|正要|将要|未能|失败|尝试|去拜师|明天|过几天|明晚/.test(text);

/** A past change can matter even if the original wish was more specific. */
export function changedRelationship(t: Turn) {
  return [t.scene.action, t.scene.line].some((v) =>
    v.split(/(?<=[。！？；\n])/).some((line) => restored(line) || changedRole(line))
  );
}

/** Reopen the ends of the most recent day and the first and latest
 * remarks about familiar people this week. A casual anecdote may never
 * make the evening highlight. Only the companion's own dialogue counts. */
export function personalHistory(s: Save, day: number, after?: Turn): [number, string][] {
  // A resolved arc has its own outcome record. Retire the preparatory
  // conversation with it, keeping changes in relationships in lifeEvents.
  const visible = visibleTurns(s);
  const tail = after ? visible.slice(visible.indexOf(after) + 1) : visible;
  const spoken = tail.filter((t) => t.day <= day && t.day > day - 7 && t.scene.line);
  const recent = spoken.filter((t) => t.day === day);
  const names = s.book.cast.map(castName).filter((n) => n.length >= 2);
  const related = names.flatMap((name) => {
    const mentions = spoken.filter((t) => t.scene.line.includes(name));
    return mentions.length ? [mentions[0], mentions.at(-1)] : [];
  });
  const selected = new Set([
    recent[0],
    recent.at(-1),
    ...spoken.filter((t) => related.includes(t)).slice(-6),
  ]);
  return spoken.filter((t) => selected.has(t)).map((t) => [t.day, t.scene.line]);
}

/** These are pointers to public scenes. They don't establish truth by
 * themselves. Read actual words, including refusals, never the index text
 * or a speculative plan. Resolve fresh on a fork, mute or correction. */
export function lifeEvents(s: Save, tonight?: string) {
  const ids = new Set(
    s.episodes
      .filter(
        (e) =>
          e.owner === 'shared' &&
          e.consequence &&
          e.source.includes(e.consequence) &&
          !e.suppressed &&
          !e.supersededBy
      )
      .map((e) => e.consequence!)
  );
  if (tonight) ids.add(tonight);
  const change = (text: string) =>
    restored(text) ||
    changedRole(text) ||
    (!wishful.test(text) && /又|再次|重新|从此|再也/.test(text) && estranged.test(text));
  return s.turns
    .filter((t) => (ids.has(t.id) || change(t.scene.line) || change(t.scene.action)) && !isMuted(s, t.id))
    .slice(-7)
    .map((t) => ({ day: t.day, action: t.scene.action, line: t.scene.line, player: t.text.slice(0, 200) }));
}
function samePerson(text: string, phrase: string) {
  const keys = grams(phrase);
  return [...grams(text)].some(
    (k) =>
      keys.has(k) &&
      !/和好|破冰|闹翻|误会|冷战|原谅|生气|道歉|和解|希望|别扭|一起|见面|已经|那天|这次|我的|你的|她的|他的|对方|那位|告别|她说|好啦|好了|最近|终于|以后|让她|闹了|有点|以前|有些|还有|闹得|朋友|时候|同事|[过在不又没要跟的了]/.test(
        k
      )
  );
}
function reconciliations(s: Save) {
  const events = lifeEvents(s);
  return events.flatMap(({ action, line }, i) =>
    [action, line].flatMap((sentence) =>
      sentence
        .split(/(?<=[。！？；\n])/u)
        .filter(
          (quote) =>
            quote &&
            restored(quote) &&
            !events
              .slice(i + 1)
              .some((e) =>
                [e.action, e.line].some(
                  (q) =>
                    /又|再次|重新|从此|再也/.test(q) &&
                    estranged.test(q) &&
                    !restored(q) &&
                    samePerson(q, quote)
                )
              )
        )
    )
  );
}
/** Keep the authored portrait intact for editing, but don't keep telling
 * tomorrow's planner that two named people are still estranged. */
export function currentInterests(s: Save) {
  const source = s.book.interests || '';
  const changed = reconciliations(s);
  if (!changed.length) return source;
  return source
    .split(/(?<=[。！？；\n])/u)
    .filter((q) => !estranged.test(q) || !changed.some((line) => samePerson(line, q)))
    .join('');
}
export function repeatsResolution(s: Save, text: string) {
  if (
    !/(?:仍|还在|还没|依旧|至今|没有|正在|结束|打破|摆脱|化解|打算|想|要|希望|准备|为了|尝试|争取).{0,15}(?:冷战|和好|道歉|和解|破冰|闹别扭|生气)|破冰|仍不理|求.{1,6}原谅/.test(
      text
    ) ||
    /又|再次|重新|以前|那天|回忆|曾经|当初|差点|不再/.test(text)
  )
    return '';
  const quote = reconciliations(s).find((q) => samePerson(q, text));
  return quote ? '此前已发生「' + quote + '」。这段关系已经改变，写和好之后的新生活，别重置旧矛盾。' : '';
}
