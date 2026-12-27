import {
  hiddenSources,
  norm,
  privateTurn,
  smallNumber,
  knownToCharacter,
  recollectionDay,
} from './memory.ts';
import { dueDay, skipsTime } from './timeline.ts';
import {
  timeOf,
  times,
  type MeetingProof,
  type Command,
  type Save,
  type Turn,
  type Thread,
} from './types.ts';

// Only an explicit date, a time and an affirmative answer make a meeting.
// Store none of this twice: read the actual exchange in the current branch.
const clock =
  /(凌晨|清晨|早上|早晨|早|上午|午前|中午|下午|午后|薄暮|傍晚|黄昏|晚上|夜晚|夜里|晚|深夜)?[，、\s]*([一二两三四五六七八九十零\d]{1,3})(点(?:半|[一二三四五六七八九十零\d]{1,3}分)?|[:：]\d\d)/;
const change =
  /改约|改期|改成|改到|改时间|改天|取消|另约|算了|不见(?!不散)|不用等|别等|先不约|不去|去不了|不来了|不约了|没法去|没空|不行|说不准|再说吧|再考虑/;
function minutes(suffix: string) {
  if (suffix === '点') return 0;
  if (suffix === '点半') return 30;
  const raw = suffix.slice(1).replace(/分$/, '').replace(/^零/, '');
  return !raw ? 0 : smallNumber(raw);
}
function hourOf(hour: string) {
  return hour === '零' ? 0 : smallNumber(hour);
}
function slotFor(label: string | undefined, hour: number) {
  if (label) return timeSlot(label);
  // Seven alone can mean morning or evening. 19:00 is unambiguous.
  if (hour >= 22 || hour === 0) return 5;
  if (hour >= 19) return 4;
  if (hour >= 17) return 3;
  if (hour >= 12) return 2;
}
export function timeSlot(word: string) {
  if (/凌晨|深夜|午夜/.test(word)) return 5;
  if (/傍晚|黄昏|薄暮/.test(word)) return 3;
  if (/晚|夜/.test(word)) return 4;
  if (/午后|下午|中午/.test(word)) return 2;
  if (/上午|午前/.test(word)) return 1;
  if (/早|晨/.test(word)) return 0;
}

const date =
  /大后[天日]|后[天日]|明天|明日|明儿|明(?=[早晚晨])|今[天日]|今(?=[早晚夜晨])|(?:下|本|这)?个?(?:周|星期|礼拜)[一二三四五六日天]/g;
const periodName =
  /凌晨|清晨|早上|早晨|上午|午前|中午|下午|午后|薄暮|傍晚|黄昏|晚上|夜晚|夜里|深夜|午夜|(?<=[今明])[晚夜早晨]/;
const tentative =
  /如果|假如|要是|万一|假设|说不定|看情况|尽量|不一定|没答应|不见得|没说好|不确定|未必|可能去|能不能来|再考虑|再说吧/;
const invite =
  /见(?:面|一面|吧|好|吗|么|呀|[，,！。？?]|$)|约(?:你|在|好|个|我)|陪我|一起|等我|等你|来吗|碰头|跟我|会合|集合/;
const yes =
  /见(?:面)?[。！了，、]|见$|不见不散|说定|一言为定|没问题|我等你|我来找你|我会到|准时|一定到|成交|我答应|(?:^|[，。！、\s“「])(?:好[的啊呀哇嘞吧]?|成|行[啊呀吧]?|没问题)(?=[！!，,。…、～\s”」]|$)/;

// Weekday names are relative to the game's seven-day weeks, never the host clock.
function dateOf(token: string, spoken: number) {
  const weekday = '一二三四五六日'.indexOf(token.slice(-1).replace('天', '日'));
  if (!/(?:周|星期|礼拜)/.test(token)) {
    if (token === '明') return spoken + 1;
    if (token === '今') return spoken;
    return dueDay(token, spoken);
  }
  const when = spoken - ((spoken - 1) % 7) + weekday;
  return when + (token.startsWith('下') || (when < spoken && !/^[这本]/.test(token)) ? 7 : 0);
}
function dates(text: string, spoken: number) {
  return new Set([...text.matchAll(date)].map((m) => dateOf(m[0], spoken)));
}

// An answer can ask about an umbrella without reopening the time or the place.
function uncertain(text: string, places: string[]) {
  return (
    tentative.test(text) ||
    /没想好|没说过|没这么说|不答应|不能答应|不愿意|不肯去|不是我说的|是[他她]说的|[他她]说[“「]|不想见/.test(
      text
    ) ||
    text.split(/[。！!，,；\n]/).some((clause) => {
      if (!/[?？]/.test(clause)) return false;
      return (
        yes.test(clause) ||
        /几点|几时|时间|地点|在哪|哪里|哪儿|什么时候|见|碰头|去吗|来吗|赴约|改|约|行吗|确定|可以吗|好[啊呀]?吗/.test(
          clause
        ) ||
        clock.test(clause) ||
        periodName.test(clause) ||
        places.some((p) => clause.includes(p))
      );
    })
  );
}
function calledOff(text: string, said: number, day: number, place: string) {
  return text.split(/[，,。；！!\n]/).some((part) => {
    if (
      !change.test(part) ||
      /[?？]|如果|要是|不取消|别取消|不要取消|不用取消|没有取消|并未取消|照旧|不改期|不改约/.test(part)
    )
      return false;
    const when = dates(part, said);
    if (when.size && !when.has(day) && !/改到|改成|改约/.test(part)) return false;
    // Locate the subject of the cancellation in the same clause. A relative's
    // schedule or an unrelated job cannot speak for either party.
    const subject = part.match(change)!;
    const before = part.slice(0, subject.index);
    if (
      /(?:我|你|他|她)(?:的)?(?:爸|妈|哥|姐|弟|妹|同事|同学|朋友|老师|家人)|他|她|别人/.test(before) &&
      !/(?:我们|我|你)$/.test(before)
    )
      return false;
    if (/没空(?:去)?(?:买|看|接|取|帮|修|拿|写|做|上班|吃|工作)/.test(part)) return false;
    return (
      /别等我|不用等我|改约|改期|改时间|不约了|另约|不见了|我们改天|改天再见|(?:约会|约定|见面|碰头|赴约|会合)|^(?:不去了?|不来了|取消|改天|算了|去不了)[吧啊了]?$/.test(
        part
      ) ||
      before.includes(place) ||
      /(?:我|你|我们|咱们)(?:今天|明[天晚早]|后天|今晚|这次|这回|也|就|都|真的|实在|暂时|恐怕|可能)*$/.test(
        before
      ) ||
      /^(?:明天|明晚|今天|今晚|后天|这次|那天)(?:的约)?$/.test(before)
    );
  });
}

/** A model can suggest closing an old thread. Do not let that suggestion
 * bypass the same date and speaker check used by the calendar. */
export function meetingCancellation(s: Save, plan: Thread, words: string) {
  if (plan.kind || !invite.test(plan.text)) return;
  const when = dates(plan.text, plan.day);
  const day = [...when][0];
  if (when.size !== 1 || !day) return;
  const place = namedPlaces(s.places, plan.text)[0];
  if (!place) return;
  if (!calledOff(words, s.day, day, place)) return false;
  if (dates(words, s.day).has(day) || words.includes(place)) return true;
}
function namedPlaces(places: string[], words: string) {
  const names = places
    .filter((p) => words.includes(p))
    .filter((p, _, all) => !all.some((x) => x !== p && x.includes(p)));
  // A nickname can sit inside a longer landmark. Keep every match for
  // the ambiguity check. Look ahead so an earlier comma cannot consume 在.
  if (names.length) return names;
  const result = new Set<string>();
  for (const m of words.matchAll(
    /(?=(?:^|在|到|去|来|[，,])([^，,。？！?!、\s]{2,24}?)(?=见|碰头|会合|集合|等|[，,。！？]|$))/gu
  )) {
    const short = m[1];
    for (const p of places) if (p.includes(short)) result.add(p);
  }
  return [...result];
}

function appointmentTime(invitation: string, answer: string) {
  const [offer, reply] = [invitation, answer].map((words) => [
    ...words.matchAll(new RegExp(clock.source, 'g')),
  ]);
  if (offer.length > 1 || reply.length > 1) return;
  const a = offer[0],
    b = reply[0];
  const period = a?.[1] || invitation.match(periodName)?.[0];
  const otherPeriod = b?.[1] || answer.match(periodName)?.[0];
  if (!a && !period) return;
  const n = a ? hourOf(a[2]) : undefined,
    other = b ? hourOf(b[2]) : undefined;
  if (
    [a, b].some(
      (m) => m && !(hourOf(m[2]) >= 0 && hourOf(m[2]) <= 23 && minutes(m[3]) >= 0 && minutes(m[3]) < 60)
    )
  )
    return;
  const slot = slotFor(period, n ?? NaN),
    replySlot = slotFor(otherPeriod, other ?? NaN);
  if (
    a &&
    b &&
    (minutes(a[3]) !== minutes(b[3]) ||
      (n !== other && !(Math.abs(n! - other!) === 12 && (slot ?? replySlot ?? 0) >= 2)))
  )
    return;
  if (slot !== undefined && replySlot !== undefined && slot !== replySlot) return;
  const label = period || otherPeriod || '';
  const now = /^(?:晚上|晚)$/.test(label) ? '今晚' : /^(?:早上|早)$/.test(label) ? '今早' : '今天' + label;
  return { slot: slot ?? replySlot, time: now + (a ? a[2] + a[3] : b ? b[2] + b[3] : '') };
}

// An unqualified change still blocks consent. Ignore a second date only
// when it explicitly moves a different activity with someone else. Keep
// the full original answer for denials, cancellations and conditions.
function appointmentReply(answer: string, question: string) {
  const parts = answer.split(/[，,。！!；;\n]/);
  const kept = parts.filter((part) => {
    if (yes.test(part) || /你|咱|我们|约|碰头|会合|见面|安排|时间|地点/.test(part)) return true;
    const other = /(?:跟|和|给|同|替|帮).{1,14}?把(.{2,12}?)(?:改到|挪到|推到|移到|调到)/.exec(part);
    return !other || question.includes(other[1]) || /^(?:那|这|刚才|原来)/.test(other[1]);
  });
  return kept.join('，');
}

// The director can connect an elliptical invitation across sentences.
// Read the uncut response as well: a quote must not hide a condition.
function terms(s: Save, spoken: number, day: number, question: string, answer: string, proof?: MeetingProof) {
  if (!answer || !yes.test(answer) || uncertain(answer, s.places) || day < spoken) return;
  let invitation: string;
  if (proof) {
    if (
      !question.includes(proof.offer) ||
      !answer.includes(proof.answer) ||
      !yes.test(proof.answer) ||
      (!invite.test(proof.offer) &&
        !/来不来|留个座|留座|来一趟|等着你|要不要来|来找我|算你一个|老地方|来接我|接上你/.test(
          proof.offer
        )) ||
      tentative.test(question) ||
      proof.day !== String(day) ||
      dates(question, spoken).size !== 1
    )
      return;
    invitation = proof.offer;
  } else {
    const offers = question.split(/[。！？?!\n]/).filter((x) => invite.test(x) && dates(x, spoken).size);
    if (offers.length !== 1) return;
    invitation = offers[0];
  }
  const when = dates(invitation, spoken);
  if (when.size !== 1 || !when.has(day) || tentative.test(invitation)) return;
  const reply = appointmentReply(answer, question);
  const response = dates(reply, spoken);
  if (response.size && (!response.has(day) || response.size > 1)) return;
  const time = appointmentTime(invitation, reply);
  if (!time) return;
  const places = new Set([...namedPlaces(s.places, invitation), ...namedPlaces(s.places, answer)]);
  if (places.size !== 1) return;
  const [place] = places;
  if (!s.book.places.includes(place) && !knownToCharacter(s).includes(place)) return;
  if (proof && (proof.place !== place || time.slot === undefined || proof.period !== timeOf(time.slot)))
    return;
  if (calledOff(proof ? question : invitation, spoken, day, place) || calledOff(answer, spoken, day, place))
    return;
  const part = invitation.match(/(?:一起|陪我|跟我|咱们|我们)([^。，,！？?!”」]{2,32})$/u)?.[1];
  const activity = part
    ?.replace(/(?:好不好|可以吗|行不行|怎么样|如何|行吗|好吗|好么|好嘛|吧|吗|么)$/u, '')
    .trim();
  return {
    place,
    ...time,
    activity: activity && norm(activity).length >= 2 && !activity.includes(place) ? activity : undefined,
  };
}

export function invitationContext(s: Save, words: string) {
  if (!words.trim()) return;
  const t = s.turns.at(-1);
  const previous = t && t.day === s.day && !hiddenSources(s).has(t.id) ? t.scene.line : '';
  if (!dates(words, s.day).size && !dates(previous, s.day).size) return;
  return {
    第几天: s.day,
    时段: times,
    可见地点: knownToCharacter(s).slice(0, 40),
    上幕主角原话: previous || undefined,
  };
}
export function checkedMeeting(s: Save, text: string, line: string, proof?: MeetingProof) {
  if (!proof || !['player', 'character'].includes(proof.proposer)) return;
  const context = invitationContext(s, text);
  if (!context) return;
  const offer = proof.proposer === 'player' ? text : context.上幕主角原话;
  const answer = proof.proposer === 'player' ? line : text;
  if (offer && terms(s, s.day, Number(proof.day), offer, answer, proof)) return proof;
}

function accepted(s: Save, turn: Turn, reply: Turn, day: number) {
  const fromPlayer = turn === reply;
  const question = fromPlayer ? turn.text : turn.scene.line;
  const answer = fromPlayer ? reply.scene.line : reply.text;
  const proof = reply.scene.meeting;
  const clue = proof?.proposer === (fromPlayer ? 'player' : 'character') ? proof : undefined;
  const match =
    (clue && terms(s, turn.day, day, question, answer, clue)) ?? terms(s, turn.day, day, question, answer);
  if (match) return { turn, reply, ...match };
}

/** Pair the two actual speakers. A private, muted or intervening exchange
 * must never turn an unrelated "好" into consent. */
export function meetingOn(s: Save, day: number, at?: string) {
  const hidden = hiddenSources(s);
  const rows = s.turns.filter((t) => t.day >= day - 13 && t.day <= day);
  const candidates = rows.flatMap((t, i) => {
    if (hidden.has(t.id)) return [];
    const prior = rows[i - 1];
    const meet =
      accepted(s, t, t, day) ??
      (prior && prior.day === t.day && !hidden.has(prior.id) ? accepted(s, prior, t, day) : undefined);
    if (!meet || (at && meet.place !== at)) return [];
    if (s.threads.some((r) => (r.source === t.id || r.source === meet.turn.id) && r.state === 'cancelled'))
      return [];
    if (
      (meet.turn !== t && calledOff(t.scene.line, t.day, day, meet.place)) ||
      rows
        .slice(i + 1)
        .some(
          (n) =>
            !hidden.has(n.id) &&
            (calledOff(n.text, n.day, day, meet.place) || calledOff(n.scene.line, n.day, day, meet.place))
        )
    )
      return [];
    return [meet];
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function todaysMeeting(s: Save, at?: string) {
  return meetingOn(s, s.day, at);
}

/** Questions aren't promises. Surface accepted dates separately from
 * editable player commitments, including in saves predating the index. */
export function upcomingMeetings(s: Save) {
  const days = new Set<number>();
  for (const t of s.turns) {
    if (t.day < s.day - 13 || t.day > s.day) continue;
    for (const day of dates(t.text + '\n' + t.scene.line, t.day))
      if (day !== undefined && day >= s.day && day <= s.day + 13) days.add(day);
  }
  return [...days]
    .sort((a, b) => a - b)
    .flatMap((day) => {
      const m = meetingOn(s, day);
      if (!m || (day === s.day && m.slot !== undefined && m.slot < s.period)) return [];
      return [{ ...m, day, time: m.time.replace(/^今天?/, '') }];
    });
}

/** Evaluate at day-close or later, not when deciding whether to route a
 * new morning. Absence is negative evidence: a withheld shared turn could
 * have changed the plan, so err on the side of saying nothing. */
export function missedMeeting(s: Save, day: number) {
  if (day < 1 || day > s.day) return;
  const met = meetingOn(s, day);
  if (!met) return;
  const hidden = hiddenSources(s);
  for (const t of s.turns.slice(s.turns.indexOf(met.reply) + 1)) {
    if (t.day > day) break;
    if (privateTurn(t)) continue;
    if (hidden.has(t.id)) return;
    if (t.day !== day) continue;
    if (t.remote) {
      if (t.text.trim()) return;
    } else if (t.location !== met.place || met.slot === undefined || t.period >= met.slot - 1) {
      return;
    }
  }
  return { place: met.place, time: met.time, activity: met.activity, source: met.turn.id };
}

export function askedAbsence(s: Save, words: string) {
  if (
    !/约会|约好|失约|爽约|放.{0,3}鸽子|赴约|见到|见面|碰上|等我|没来/.test(words) ||
    !/[?？]|记得|还记不记得|有没有/.test(words)
  )
    return;
  const day = recollectionDay(s, words);
  if (day && day < s.day) return absenceContext(s, day);
}
export function absenceContext(s: Save, when: '今天' | '昨天' | number) {
  const outcome = missedMeeting(s, typeof when === 'number' ? when : s.day - Number(when === '昨天'));
  if (!outcome) return;
  const time =
    typeof when === 'number'
      ? '第' + when + '天' + outcome.time.replace(/^今天?/, '')
      : when === '昨天'
        ? outcome.time.replace(/^今/, '昨')
        : outcome.time;
  return {
    已过期的会面: [time, outcome.place, outcome.activity].filter(Boolean),
    事实: '约好的时候两人没碰上，角色也没收到留言。约定已经过去，不能当作还要赴约。',
    分寸: '不知道对方去了哪里。不编造缺席理由、等候经历或谁该负责。按自己的性格反应，可以不在意、调侃、失望或直接问，不要指责或用内疚施压。继续过自己的日子。',
  };
}

/** Only regular opening hours can guide a blank morning. A player's
 * explicit arrival outside the door is still their choice. */
export function opensAt(s: Save, place: string) {
  const hidden = hiddenSources(s);
  for (const t of s.turns.slice().reverse()) {
    if (t.remote || hidden.has(t.id)) continue;
    for (const line of t.scene.line.split(/[。！；\n]/)) {
      if (!line.includes(place) || /今天|明天|昨天|那天|临时|好像|[？?]|听说|可能/.test(line)) continue;
      const rest = line.slice(line.indexOf(place) + place.length);
      if (/停业|歇业|全天|通宵|二十四小时|24小时/.test(rest)) return;
      const match =
        /^(?:每天|一般|平时|要到|从)?(早上|清晨|上午|中午|下午|傍晚|晚上|深夜)[一二三四五六七八九十零两\d]{0,3}(?:点半?)?(?:才|开始)?(?:开门|营业|开张)/.exec(
          rest
        );
      if (match) return timeSlot(match[1]);
    }
  }
}

export function meetingContext(s: Save) {
  const meeting = todaysMeeting(s, s.location);
  if (!meeting || meeting.slot !== s.period) return;
  return { 地点: meeting.place, 时间: meeting.time, 打算做的事: meeting.activity, 只是约定还未履行: true };
}

/** A dated arrangement can constrain the clock without proving that
 * anyone accepted it or turned up. Use only visible, still active
 * original words, even when the current reply is a message from afar. */
export function laterToday(s: Save, c: Command) {
  if (s.period >= 5 || skipsTime(c.text)) return;
  const hidden = hiddenSources(s);
  const rows = s.threads
    .flatMap((p) => {
      if (
        p.state !== 'open' ||
        p.kind ||
        p.manual ||
        hidden.has(p.source) ||
        dueDay(p.text, p.day) !== s.day ||
        change.test(p.text) ||
        /[?？]|假如|要是|如果|可能|也许/.test(p.text) ||
        !s.turns.some((t) => t.id === p.source && t.day === p.day && t.text.includes(p.text))
      )
        return [];
      const clocks = [...p.text.matchAll(new RegExp(clock.source, 'g'))];
      if (clocks.length !== 1) return [];
      const [, label, hour, suffix] = clocks[0];
      const n = hourOf(hour),
        m = minutes(suffix);
      if (!(n >= 0 && n <= 23 && m >= 0 && m < 60)) return [];
      const slot = slotFor(label, n);
      if (slot === undefined || slot <= s.period) return [];
      return [{ 第几天说的: p.day, 原话: p.text, 约在今天: timeOf(slot) }];
    })
    .slice(-3);
  if (rows.length)
    return {
      此刻: [s.day, timeOf(s.period)],
      尚未到时的安排: rows,
      时间限制:
        '现在早于这些安排。只能演到此刻，包括临时改变决定带来的眼前后果。不能先写稍后那场活动已经发生或结束。失约或传讯不使时间快进。其他活动仍可进行。',
    };
}
