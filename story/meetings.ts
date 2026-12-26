import { hiddenSources, norm, smallNumber } from './memory.ts';
import { dueDay, skipsTime } from './timeline.ts';
import { timeOf, type Command, type Save, type Turn } from './types.ts';

// Only an explicit date, a time and an affirmative answer make a meeting.
// Store none of this twice: read the actual exchange in the current branch.
const clock =
  /(凌晨|清晨|早上|早晨|早|上午|午前|中午|下午|午后|薄暮|傍晚|黄昏|晚上|夜晚|夜里|晚|深夜)?[，、\s]*([一二两三四五六七八九十零\d]{1,3})(点(?:半|[一二三四五六七八九十零\d]{1,3}分)?|[:：]\d\d)/;
const proposal = new RegExp('(?:明天|明日|明儿|明(?=[早晚晨]))' + clock.source);
const change =
  /改约|改成|改到|改时间|改天|取消|另约|算了|不见了|不用等|别等|先不约|不去|去不了|不来了|不约了|没法去|没空|不行|说不准|再说吧|再考虑/;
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

function accepted(s: Save, t: Turn) {
  const answer = t.scene.line;
  if (
    !answer ||
    change.test(answer) ||
    /[？?]|如果|要是|说不定|没答应|不见得|不一定|后天/.test(answer) ||
    !/见[。！了，、]|见$|不见不散|说定|一言为定|好啊|好呀|没问题|我等你|我来找你|准时|一定到|成交|我答应/.test(
      answer
    )
  )
    return;
  const offers = t.text
    .split(/[。！？?!\n]/)
    .filter((w) => proposal.test(w) && /(?:见|约|陪|一起|等我|等你|来吗|碰头|跟我|我们|咱们)/.test(w));
  if (offers.length !== 1) return;
  const invitation = offers[0];
  if (change.test(invitation) || /假如|要是|如果|万一|要不改|假设/.test(invitation)) return;
  const [, period, hour, suffix] = proposal.exec(invitation)!;
  if ([invitation, answer].some((x) => [...x.matchAll(new RegExp(clock.source, 'g'))].length > 1)) return;
  const n = hourOf(hour),
    minute = minutes(suffix);
  const response = clock.exec(answer);
  if (!(n >= 0 && n <= 23 && minute >= 0 && minute < 60)) return;
  const slot = slotFor(period, n);
  const other = response ? hourOf(response[2]) : n;
  const replySlot = response ? slotFor(response[1], other) : undefined;
  if (
    response &&
    (!(other >= 0 && other <= 23) ||
      minutes(response[3]) !== minute ||
      (other !== n && !(Math.abs(other - n) === 12 && (slot ?? replySlot ?? 0) >= 2)))
  )
    return;
  if (slot !== undefined && replySlot !== undefined && slot !== replySlot) return;
  // Do not attach a second location in the answer to an invitation
  // elsewhere. A longer map label can contain a shorter one.
  const places = s.places
    .filter((p) => invitation.includes(p) || answer.includes(p))
    .filter((p, _, all) => !all.some((x) => x !== p && x.includes(p)));
  if (places.length !== 1) return;
  const place = places[0];
  const part = invitation.match(/(?:一起|陪我|跟我|咱们|我们)([^。，,！？?!”」]{2,32})$/u)?.[1];
  const activity = part
    ?.replace(/(?:好不好|可以吗|行不行|怎么样|如何|行吗|好吗|好么|好嘛|吧|吗|么)$/u, '')
    .trim();
  const label = period || response?.[1] || '';
  const now =
    label === '晚上'
      ? '今晚'
      : label === '早上'
        ? '今早'
        : label === '早' || label === '晚'
          ? '今' + label
          : '今天' + label;
  return {
    turn: t,
    place,
    slot: slot ?? replySlot,
    time: now + hour + suffix,
    activity: activity && norm(activity).length >= 2 && !activity.includes(place) ? activity : undefined,
  };
}

/** Only the next day, and only an unambiguous agreement. A forgotten,
 * changed or cancelled source must not set the scene clock. */
export function todaysMeeting(s: Save, at?: string) {
  const hidden = hiddenSources(s);
  const visible = s.turns.filter((t) => t.day >= s.day - 1 && !hidden.has(t.id));
  const candidates = visible.flatMap((t, i) => {
    if (t.day !== s.day - 1) return [];
    const meet = accepted(s, t);
    if (!meet || (at && meet.place !== at)) return [];
    if (s.threads.some((r) => r.source === t.id && r.state === 'cancelled')) return [];
    if (
      visible
        .slice(i + 1)
        .some(
          (n) =>
            change.test(n.text + n.scene.line) &&
            (n.text + n.scene.line).match(/约|改到|明天|见面|别等|不来了|取消|不用等|改天|改时间/)
        )
    )
      return [];
    return [meet];
  });
  return candidates.length === 1 ? candidates[0] : undefined;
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
