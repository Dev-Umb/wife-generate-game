import {
  alternatePast,
  availableMemories,
  declarativeText,
  grams,
  hiddenSources,
  isMuted,
  literalCues,
  norm,
  original,
  quotations,
  recollectionDay,
  smallNumber,
} from './memory.ts';
import { weekOf, type Command, type Emotion, type Save, type Turn } from './types.ts';
import { FormatError, type Model } from './model.ts';
import { namingSubject, exchangeFor, roleNamingSubject } from './exchanges.ts';
import { appointmentFor, localWeekday } from './episodes.ts';
import { asksOriginal, questionFocus } from './questions.ts';
import { todaysMeeting } from './meetings.ts';

export interface Quote {
  turn: string;
  day: number;
  speaker: '角色' | '玩家';
  text: string;
}
export interface Testimony {
  quotes: Quote[];
  exact: string[];
  contextTurn?: string;
  coined?: string;
  /** The reader uttered a word, then explained its meaning one turn later. */
  clarifiedBy?: string;
  relation?: string;
  kinOwner?: '玩家' | '角色';
  seat?: { person: '你' | '我'; place: string };
  weekday?: { original: string; now: string };
  meetingTime?: string;
  attendance?: { goal: string; offerId: string };
  /** One unambiguous, already-spoken response to a dated invitation. */
  appointmentReply?: 'literal' | 'relative';
  repeatLine?: boolean;
}
// Assign explicit recollections to the original speaker. A plan spoken on D2
// for "tomorrow" stays a D2 quote, not a new promise every morning.
const previous =
  /昨天|昨晚|前天|之前|上回|当初|上次|先前|说过|说好|当时|刚才|第一天|那次|第一次|记得|记不记|你说你|哪天约|忘了|来着|那会/;
const interrogative = /[?？]|叫什么|叫啥|谁取|几排|你记得|想不起来|还记得|记不记得|忘了没|什么名字/;
const asksName = /名字|取名|起名|外号|名儿|叫做|叫什么|叫啥|绰号|怎么称呼|谁.{0,4}(?:画|叫|取|起)/;
const asksWho = /谁|哪位|哪一个人|哪个人/;
const family = ['妹妹', '弟弟', '哥哥', '姐姐', '妈妈', '爸爸', '外婆', '外公', '爷爷', '奶奶'];
const quoteSource = (t: Turn, speaker: Quote['speaker'], text: string): Quote => ({
  turn: t.id,
  day: t.day,
  speaker,
  text,
});
// "我门前有只猫。它叫……" is one account, even when punctuation separates
// the referent from the name. Avoid capturing invitations like "我叫你过来".
export function nameIn(text: string) {
  const quoted = text.match(
    /(?:叫(?:做)?|取名(?:叫|为)?|外号(?:叫|是)?|名字(?:叫|是))\s*[“「『《"‘']([^”」』》"’'\n]{2,20})[”」』》"’']/
  );
  if (quoted) return quoted[1];
  // In “那辆车叫小满，是妈妈给起的名” the second clause
  // disambiguates 叫 from calling, summoning or asking someone to act.
  const named = text.match(
    /(?:这|那|我[家的]|你[家的])[^，。！？“”\n]{1,12}?叫([\p{L}\p{N}·]{2,10})[，,。]\s*(?:是|由)?[^，。！？]{0,10}?(?:取|起|想)(?:的|了这个|的这个)(?:名|外号)/u
  );
  if (named && !/^(?:我|他|她|你|什么|谁|人来)/.test(named[1])) return named[1];
  return text.match(
    /(?:它叫|他叫|她叫|叫做|取名(?:叫|为)?|名叫|外号(?:叫|是)?|名字(?:叫|是))\s*([\p{L}\p{N}·]{2,8})(?=$|[，。！？\s,.!])/u
  )?.[1];
}
export { namingSubject } from './exchanges.ts';
export function matchesSubject(s: Save, t: Turn, subject?: string) {
  if (!subject) return true;
  const index = s.turns.indexOf(t),
    prev = s.turns[index - 1];
  return [t, prev].some(
    (q) =>
      q &&
      q.day === t.day &&
      !isMuted(s, q.id) &&
      [declarativeText(q.text), q.scene.action, q.scene.line].some((p) => p.includes(subject))
  );
}
/** "那八个字" and "十一个字" refer to quoted content, not a dock
 * number, a time or a past option. Punctuation is not counted. */
export function phraseLength(text: string) {
  const value = text.match(/([零一二两三四五六七八九十\d]{1,3})个?字(?![体幕迹画])/u)?.[1];
  if (!value) return;
  const n = smallNumber(value);
  if (n >= 2 && n <= 80) return n;
}

function verbatim(s: Save, query: string, day: number, speaker?: Quote['speaker']): Testimony | undefined {
  const count = phraseLength(query);
  // “把‘洗衣’两个字放回去。要不留着？” is a new action. A number
  // anywhere in a question does not request a quotation of that length.
  if (
    count &&
    !/记得|记不记|忘了|原文|原话|逐字|哪.{0,3}个?字|那.{0,3}个?字|什么字|字是|写的是|写了什么|念给|念过|说的什么|再读|再念|读给|那句|哪句话|那行/.test(
      query
    )
  )
    return;
  if (!count && !/原(?:话|文|句)|逐字|一字不差|那句|哪句话|说的什么|写的什么|完整的?文字/.test(query)) return;
  const cues = grams(query);
  const candidates = s.turns
    .flatMap((t) => {
      if (isMuted(s, t.id) || (day && t.day !== day)) return [];
      const parts = [
        quoteSource(t, '角色', t.scene.line),
        quoteSource(t, '玩家', declarativeText(t.text)),
        quoteSource(t, '角色', t.scene.action),
      ];
      return parts.flatMap((q) => {
        if (speaker && q.speaker !== speaker) return [];
        const terms = grams([q.text, t.text, t.scene.title, t.remote ? '' : t.location].join(' '));
        const matches = [...cues].filter(
          (term) => terms.has(term) && !/(?:原话|那句|个字|记得|写的|说的|问过|当时|谁的)/.test(term)
        ).length;
        const sameCount = count && phraseLength(q.text) === count;
        return quotations(q.text)
          .filter((x) => (!count || Array.from(norm(x)).length === count) && !query.includes(x))
          .map((x) => ({ q, x, score: matches * 2 + (sameCount ? 5 : 0) }));
      });
    })
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score || b.q.day - a.q.day);
  const first = candidates[0];
  if (!first || candidates.some((x) => x.score === first.score && norm(first.x) !== norm(x.x))) return;
  // An explicitly discarded quote is evidence of a suggestion. Read
  // that whole turn in context. Do not promote a lower-scoring quote
  // from an unrelated encounter.
  const after = first.q.text.slice(first.q.text.indexOf(first.x) + first.x.length);
  if (/换个别的|换一个吧|还是换成|改成|刚才那句不算|收回刚才|不用这句|那句作废/.test(after)) return;
  return { quotes: [first.q], exact: [first.x] };
}

/** A rhetorical challenge is about what is happening in front of us,
 * not a request to recite the time of an appointment in a past scene. */
export function disputesScene(q: string) {
  return /(?:什么时候|怎么|哪来|哪儿来|哪里来)(?:又|会|竟然|突然|就|还|的|变成|多出|多了|成了|冒出|有了?|会有|跑出){1,5}(?:第?[两二三四五六七八九十\d]|另[一外]|这么多|那么多)|明明.{1,48}(?:怎么|为什么|哪来)|(?:又|怎么).{0,5}(?:回到|跑到|回了).{1,16}(?:手里|口袋|手上|身上|手中)(?:了|去)?[？?]/.test(
    q
  );
}

// Rebase only a date immediately tied to a clock reading. A person's
// name, a place or a second sentence may also start with the same word.
const tomorrowAt =
  /明([日天早晚晨])(?=(?:早上|上午|中午|下午|晚上|凌晨|傍晚|清晨)?[、，,：:\s]*[一二两三四五六七八九十\d]{1,3}(?:点|[:：]\d{1,2}))/;

/** The previous answer is a cue, never evidence. A short follow-up
 * may use one public original, looked up again under current rules. */
function followUp(s: Save, query: string): Testimony | undefined {
  const turn = s.turns.at(-1);
  if (
    !turn ||
    turn.day !== s.day ||
    turn.kind !== 'talk' ||
    !turn.recalled.length ||
    isMuted(s, turn.id) ||
    !interrogative.test(turn.text) ||
    !turn.scene.line ||
    recollectionDay(s, query) !== undefined ||
    /不记得|记不清|忘了|不知道|没印象/.test(turn.scene.line)
  )
    return;
  const name =
    asksName.test(turn.text) &&
    /^(?:那|可|还有|所以|到底|它的|他的|她的|这次|那个)*(?:名字|名字叫啥|叫什么|名儿|外号|怎么称呼)(?:呢|哪|啊|到底是什么|来着|是什么)?[?？]/.test(
      query.replace(/^[“「『"\s]+/u, '')
    );
  const verbatim =
    asksOriginal(query) &&
    /(?:你说|你当时|你的原话|你那句|你讲|再念)/.test(query) &&
    /(?:你说|你当时|你讲|你告诉|你把)/.test(turn.text) &&
    /(?:它|这句|那句|那段|原话呢|当时|刚才|那时)/.test(query);
  if (!name && !verbatim) return;
  const date = recollectionDay(s, turn.text);
  const { entries } = availableMemories(s, 'shared');
  const ids = new Set(entries.filter((e) => turn.recalled.includes(e.id)).flatMap((e) => e.source));
  const once = s.turns.slice(0, -1).filter((t) => ids.has(t.id) && (date === undefined || date === t.day));
  if (name) {
    const names = once.flatMap((t) => {
      const text = declarativeText(t.text),
        word = nameIn(text);
      return word ? [{ word, t, text }] : [];
    });
    if (names.length === 1) {
      const { t, text, word } = names[0];
      return { quotes: [quoteSource(t, '玩家', text)], exact: [word] };
    }
  }
  if (verbatim) {
    const cue = grams(turn.scene.line);
    const matches = once.filter(
      (t) =>
        t.scene.line.length <= 90 &&
        [...grams(t.scene.line)].some(
          (w) => cue.has(w) && !/[我你她他它们]|怎么|什么|那么|是不是|没有|真的|一个|那种|这种|当时/.test(w)
        )
    );
    if (matches.length === 1) {
      const t = matches[0];
      return { quotes: [quoteSource(t, '角色', t.scene.line)], exact: [t.scene.line], repeatLine: true };
    }
  }
}
/** "That was the nickname I wrote down." A noun may be spoken before the
 * thing it labels is explained. Link actual adjacent *public* statements.
 * Never recover the name from the private act of writing, a guess, or an
 * index alone. Check the address against the speaker's exact quoted words. */
function clarifiedAddress(s: Save, query: string, day?: number): Testimony | undefined {
  const label = /绰号|外号|昵称|小名|别名|代号|暗号|称呼/;
  if (
    (!label.test(query) && !/叫你什么|喊你什么/.test(query)) ||
    /我叫什么|你叫我|你给我|谁|为什么|并不是|猜.{0,5}[的了]|分别|几个|哪两个|怎么写|原文一字/.test(query)
  )
    return;
  const hidden = hiddenSources(s);
  const found: Testimony[] = [];
  for (const [i, t] of s.turns.entries()) {
    const next = s.turns[i + 1];
    if (
      (day !== undefined && t.day !== day) ||
      hidden.has(t.id) ||
      !next ||
      hidden.has(next.id) ||
      next.day !== t.day
    )
      continue;
    const words = declarativeText(t.text);
    const meaning = declarativeText(next.text);
    if (
      !label.test(meaning) ||
      !/(?:那|这|刚才(?:的|那个|那句)?)(?:就|便|正|才)?是/.test(meaning) ||
      /不是|猜猜|不算|更正|改成|没说|开玩笑|说错|如果|假如|想象|心里想/.test(words + meaning)
    )
      continue;
    // A specific clue in the question must occur in the explanation.
    // A matching generic category alone must not link two different objects.
    const clues = grams(query.replace(/写在|记得|前天|昨天|偷偷|喊出|说过|当时|一个|叫做|刚才/g, ' '));
    const overlap = [...clues].filter(
      (g) => meaning.includes(g) && !label.test(g) && !/[那这什谁怎么我你的]/.test(g)
    );
    if (overlap.length < 2 && !(/(?:我|当时|时候).{0,6}(?:叫|喊)你什么/.test(query) && label.test(words)))
      continue;
    const spoken = quotations(words).flatMap((line) => line.split(/[，,。！!、：:\s]/u).filter(Boolean));
    const names = (t.scene.anchors ?? []).filter(
      (name) =>
        name.length >= 2 &&
        name.length <= 16 &&
        !/^(?:来吧|好啊|好吧|好的|没事|行吧|可以|好不好|谢谢|再见|走吧|等等|知道了)$/.test(name) &&
        spoken.includes(name) &&
        ![s.book.name, s.seed.player].includes(name)
    );
    if (names.length !== 1) continue;
    found.push({
      quotes: [quoteSource(t, '玩家', words), quoteSource(next, '玩家', meaning)],
      exact: names,
      clarifiedBy: next.id,
    });
  }
  if (found.length === 1) return found[0];
}

export function testimony(s: Save, c: Command): Testimony {
  const query = questionFocus(c.text);
  const empty: Testimony = { quotes: [], exact: [] };
  // An attributed naming requires a matching act of naming below the
  // summary. Don't force a lexical name hit from a neighbouring object.
  if (roleNamingSubject(query)) return empty;
  const linked =
    c.kind === 'talk' && !alternatePast(query) && !disputesScene(query) ? followUp(s, query) : undefined;
  if (linked) return linked;
  const requested = recollectionDay(s, query);
  if (
    !interrogative.test(query) ||
    alternatePast(query) ||
    disputesScene(query) ||
    (requested === undefined &&
      !previous.test(query) &&
      !asksName.test(query) &&
      !/那天|原话|原文|那句|[那哪].{0,3}个字|字是什么/.test(query))
  )
    return empty;
  const address = c.kind === 'talk' && clarifiedAddress(s, query, requested);
  if (address) return address;
  const player = /我说过|我说的|我提过|我当时|我告诉你|我上回|我那个|我家|我写在|我写的/.test(query);
  const role = /你(?:自己|上次|昨天|之前|当时|刚才)?(?:说|提|讲|告诉|跟我|答应|约|写|念)|你自己|你当时/.test(
    query
  );
  const seating = /座位|坐(?:哪|在|的|哪里|着)|第几排|几号座|几排|哪个位置|坐你/.test(query);
  const weekdayAsked = /(?:周|星期|礼拜)几/.test(query);
  const roles = /谁.{1,16}谁/.test(query);
  if (
    seating &&
    (roles || /什么时候|周几|星期几|哪天|几时/.test(query)) &&
    !/原话|怎么说|改到|取消|换到/.test(query)
  ) {
    const event = appointmentFor(s, query);
    if (event?.seat && event.offer) {
      const now = localWeekday(event.when, event.t.day, s.day);
      const attending =
        !/你坐|你自己坐|你的位置|留给你|给你留|帮你占|替你抢/.test(event.words) &&
        /我答应|我会到|我会去|一定到|我坐/.test(event.words);
      // An invitation and an acceptance establish the attendee. Supply
      // the role's goal at the time, never a different chapter's wish.
      const week = weekOf(event.t.day);
      const goal = week === 1 ? s.book.goal : s.chapters.find((x) => x.week === week - 1)?.nextGoal;
      if (roles && attending && goal && query.includes(event.seat))
        return {
          quotes: [
            quoteSource(event.t, '玩家', event.words),
            quoteSource(event.offer, '角色', event.offer.scene.line),
          ],
          exact: [event.seat],
          seat: { person: '你', place: event.seat },
          attendance: { goal, offerId: event.offer.id },
          weekday: { original: event.when, now },
        };
      if (!roles)
        return {
          quotes: [
            quoteSource(event.t, '玩家', event.words),
            quoteSource(event.offer, '角色', event.offer.scene.line),
          ],
          exact: [now, ...(event.place ? [event.place] : []), event.seat],
          weekday: { original: event.when, now },
          ...(attending ? { seat: { person: '你' as const, place: event.seat } } : {}),
        };
    }
  }
  const when =
    weekdayAsked ||
    /几点|什么时间|哪一场|哪个时段/.test(query) ||
    (/什么时候/.test(query) && /约|定在|见面|碰头|出发|开场|几点|开门|到场|下班|上班/.test(query));
  const day = requested ?? 0;
  if (requested !== undefined && (requested < 1 || requested > s.day)) return empty;
  // The reply itself needn't contain quotation marks. Link the request
  // to its answer, not to the first matching number anywhere that day.
  const literal = /原话|逐字|一字不差|原句/.test(query) && /约好|约会|约定|见面|邀约|碰头/.test(query);
  const waiting = when && /谁.{0,4}等.{0,3}谁/.test(query);
  if (
    when &&
    !waiting &&
    !literal &&
    !seating &&
    !asksOriginal(query) &&
    (!requested || requested === s.day - 1) &&
    /约|见面|碰头|散步|约定/.test(query) &&
    !/改约|更正|改口|取消|重约|明天约|换个时间/.test(query)
  ) {
    const meeting = todaysMeeting(s);
    if (meeting && !s.places.some((p) => query.includes(p) && !meeting.place.includes(p))) {
      const { turn, reply, time, place, activity } = meeting;
      const wantsPlan = /干什么|做什么|干嘛|干啥|为了什么|什么事|来干/.test(query);
      return {
        quotes: [quoteSource(turn, '角色', turn.scene.line), quoteSource(reply, '玩家', reply.text)],
        exact: [
          time,
          ...(/哪儿|哪里|地点|在哪/.test(query) ? [place] : []),
          ...(wantsPlan && activity ? [activity] : []),
        ],
        meetingTime: time,
      };
    }
  }
  if (
    day &&
    (literal || waiting) &&
    !player &&
    !seating &&
    !/改约|重约|更正|改口|撤回|换个时间/.test(query)
  ) {
    const places = s.places.filter((p) => query.includes(p));
    const candidates = s.turns.filter((t) => {
      if (t.day !== day || isMuted(s, t.id) || !t.scene.line || t.scene.line.length > 90) return false;
      const text = t.scene.line;
      if (
        places.length &&
        !places.some((p) => (!t.remote && t.location === p) || t.text.includes(p) || text.includes(p))
      )
        return false;
      if (
        !/约(?:个|一次|一回)?会|一起|请你|见面|邀|约好|碰头|等我|我等|陪我|跟我|几点见|点.{0,12}见/.test(
          t.text
        )
      )
        return false;
      if (waiting && !/(?:我等你|你等我)/.test(text)) return false;
      return (
        /(?:早|晚|午|[一二两三四五六七八九十\d]+点|[:：]\d\d|[周星期][一二三四五六日天])/.test(text) &&
        /等你|等我|见|点|来|到|赴约|[不没]去/.test(text)
      );
    });
    if (candidates.length === 1) {
      const t = candidates[0];
      const line = t.scene.line;
      const clock = literalCues(line).filter((x) => /点|分/.test(x));
      if (literal || (s.day === day + 1 && clock.length && tomorrowAt.test(line)))
        return {
          quotes: [quoteSource(t, '角色', line)],
          exact: literal ? [line] : clock,
          appointmentReply: literal ? 'literal' : 'relative',
        };
    }
  }
  const quote = verbatim(s, query, day, player === role ? undefined : player ? '玩家' : '角色');
  if (quote) return quote;
  if (
    asksName.test(query) &&
    !asksWho.test(query) &&
    !role &&
    !/改名|改叫|取个|取一个|猜猜|不如|要不|帮我取|你的名字/.test(query)
  ) {
    const pair = exchangeFor(s, hiddenSources(s), query, requested);
    if (pair && !query.includes(pair.name))
      return {
        quotes: [quoteSource(pair.disclosure, '玩家', declarativeText(pair.disclosure.text))],
        exact: [pair.name],
        contextTurn: pair.topic.id,
      };
  }
  const cues = grams(query);
  const associated = new Set(s.threads.filter((t) => t.state === 'open').map((t) => t.source));
  const subject = namingSubject(query);
  const ranked = s.turns
    .filter((t) => !isMuted(s, t.id) && (!day || day === t.day) && matchesSubject(s, t, subject))
    .flatMap((t) => {
      const source: Quote[] = [
        quoteSource(t, '角色', t.scene.line),
        quoteSource(t, '玩家', declarativeText(t.text)),
      ];
      return source
        .filter((q) => q.text)
        .map((q) => {
          const words = grams(q.text);
          const shared = [...cues].filter(
            (w) => words.has(w) && !/我说|你说|一下|之前|那个|刚才|时候|名字|可以/.test(w)
          ).length;
          const numbers = literalCues(q.text);
          const matchSeat = seating && numbers.some((x) => /排|座|位置/.test(x));
          const matchTime = when && numbers.some((x) => /点|分/.test(x));
          const named = asksName.test(query) && !!nameIn(q.text);
          // A name may have only one concrete noun in common with the
          // question. Use a separately matched day and place as corroboration.
          const place =
            named && !t.remote && q.day === day && [...grams(t.location)].some((w) => cues.has(w));
          const direct = matchSeat || matchTime || named;
          const score =
            shared * 2 +
            (q.day === day ? 6 : 0) +
            (matchSeat ? 10 : 0) +
            (matchTime ? 6 : 0) +
            (named ? 6 : 0) +
            ((role && q.speaker === '角色') || (player && q.speaker === '玩家') ? 4 : 0) +
            (associated.has(q.turn) ? 1 : 0);
          return { q, score, direct, shared, place };
        });
    })
    .filter((x) => x.score >= 4 && (x.shared > 0 || (x.direct && x.q.day === day)))
    .sort((a, b) => b.score - a.score || b.q.day - a.q.day);
  if (!ranked.length) return empty;
  const witness = ranked[0];
  const quotes = ranked.slice(0, 3).map((x) => x.q);
  const { text, speaker } = witness.q;
  const exact: string[] = [];
  if (seating || when)
    for (const cue of literalCues(text)) {
      if (seating && /排|座|位置/.test(cue)) exact.push(cue.replace(/个位置$/, ''));
      if (when && /点|分/.test(cue)) exact.push(cue);
    }
  if (
    asksName.test(query) &&
    (witness.shared >= 2 ||
      (witness.shared === 1 && witness.place && ranked.filter((v) => v.place).length === 1))
  ) {
    const name = nameIn(text);
    if (name && !query.includes(name)) {
      exact.push(name);
      // "What did I show you? What did I call it?" asks for both halves
      // of a single naming statement. Keep this inside the same source
      // sentence, never use a similar name found in someone else's diary.
      if (
        /什么(?!名|时候|时间|外号|绰号)|哪种|哪样|哪个动物|哪只/.test(query) &&
        /看|画|带|给|捡|养|做|拍/.test(query)
      ) {
        const subject = text
          .slice(0, text.indexOf(name))
          .match(
            /(?:^|[“「『，。！])([\p{Script=Han}]{2,12})[，。]\s*(?:它的?|他的?|她的?)?(?:名字|外号|名)(?:叫|是)?[「“‘]?$/u
          )?.[1]
          ?.split('的')
          .at(-1);
        if (
          subject &&
          subject.length >= 2 &&
          !/[你我他她它]|拿来|给|叫|当时|画了|就是|看见|那天/.test(subject)
        )
          exact.push(subject);
      }
    }
  }
  // Resolve the possessor in the source speaker's perspective, then
  // convert it to the addressee's perspective only at answer time.
  const relatives =
    asksWho.test(query) && witness.shared >= 2
      ? family.flatMap((word) => {
          const stem = word[0] === word[1] ? word[0] : word;
          const owner = text.match(new RegExp('(我|你)(?:的|家|亲|家那位|的小)?' + stem))?.[1];
          if (!owner) return [];
          const kinOwner: Quote['speaker'] = owner === '我' ? speaker : speaker === '玩家' ? '角色' : '玩家';
          return [{ relation: word, kinOwner }];
        })
      : [];
  // "My aunt named my uncle's boat": don't make both speakers the
  // namer, and don't take the nearest relative to the verb as its subject.
  const agents =
    relatives.length > 1 && asksName.test(query)
      ? relatives.filter((r) => {
          const root = r.relation[0] === r.relation[1] ? r.relation[0] + '{1,2}' : r.relation;
          return new RegExp(
            '[我你](?:的|家|亲|家那位|的小)?' +
              root +
              '(?:当时|曾经|亲自|特地)?(?:给|为|替|帮)[^，。！？；]{1,22}?(?:取|起|画|写|命名)'
          ).test(text);
        })
      : relatives;
  if (agents.length === 1 && relatives.length > 1 && exact.length) {
    const target = text.match(
      /(?:给|为|替|帮)([我你](?:家|的)?(?:爸|妈|哥|姐|弟|妹|外公|外婆|爷爷|奶奶)[^，。！？；]{1,14}?)(?:取|起)(?:了|过|了个|了一个)?名/
    )?.[1];
    if (target && !/自己|[“「]|曾经|曾|才|又|帮/.test(target)) {
      exact.push(speaker === '玩家' ? target.replace(/^[我你]/, (p) => (p === '我' ? '你' : '我')) : target);
    }
  }
  // Keep the archive verbatim. Rebase relative dates only when answering
  // a calendar question across story weeks, never inside a direct quotation.
  const seatText =
    seating && text.match(/([我你])(?:就|会|来|要|打算|选了)?坐(?:在)?(第?[一二两三四五六七八九十百\d]+排)/);
  const seat: Testimony['seat'] =
    seatText && exact.includes(seatText[2])
      ? {
          person: (speaker === '玩家') === (seatText[1] === '我') ? '你' : '我',
          place: seatText[2],
        }
      : undefined;
  const time = weekdayAsked && text.match(/(下|这|本|上)(?:个)?(周|星期|礼拜)([一二三四五六日天])/);
  let weekday: Testimony['weekday'];
  if (time) {
    const now = localWeekday(time[0], witness.q.day, s.day);
    weekday = { original: time[0], now };
    exact.push(now);
  }
  return {
    quotes,
    exact,
    ...(agents.length === 1 ? agents[0] : {}),
    ...(seat ? { seat } : {}),
    ...(weekday ? { weekday } : {}),
  };
}

export function missingAnswer(e: Testimony, line: string) {
  if (!e.quotes.length) return '';
  const missing = e.exact.filter((x) => !norm(line).includes(norm(x)));
  if (e.seat) {
    const who = e.seat.person;
    const answers = (p: string) => new RegExp(p + '[^我你。！？；，]{0,9}' + e.seat!.place).test(line);
    if (answers(who === '我' ? '你' : '我')) missing.push(who + '坐' + e.seat.place + '（回答者是角色）');
    if (e.attendance && !(answers(who) && /我/.test(line)))
      return '要说清两个人各自去做什么，别忘记谁坐在哪儿。你是说话的角色，用我指自己，用你指玩家。';
  }
  if (
    e.meetingTime &&
    /明(?:天|日|早|晚|晨)(?=(?:早上|上午|中午|下午|晚上|凌晨)?[，、\s]*[一二两三四五六七八九十\d]{1,3}(?:点|[:：]))/.test(
      line
    )
  )
    return '注意约定是在昨天说的。请按现在的日期回答，只用「' + e.meetingTime + '」。';
  if (e.weekday && e.weekday.now !== e.weekday.original && line.includes(e.weekday.original))
    return '那是过去的相对日期。以今天为准，只说「' + e.weekday.now + '」。';
  if (e.relation) {
    const stem = e.relation[0] === e.relation[1] ? e.relation[0] : e.relation;
    const pronoun = e.kinOwner === '角色' ? '我' : '你';
    if (!new RegExp(pronoun + '(?:的|家|亲|家的|家那位|的小)?' + stem).test(line))
      missing.push(pronoun + e.relation + '（属于' + (e.kinOwner || '玩家') + '）');
  }
  if (
    e.exact.length &&
    !e.relation &&
    /(?:你|我)(?:弟|妹|姐|哥|爸|妈)|爷爷|奶奶|外婆|外公/.test(line) &&
    !/(?:你|我)(?:弟|妹|姐|哥|爸|妈)|爷爷|奶奶|外婆|外公/.test(e.quotes[0].text)
  )
    return '证据中没有亲属，不要添加任何家人。';
  // A model may repeat the quoted name verbatim but present the witness's
  // parents as its own. Quoting a complete line still preserves its wording.
  const witness = e.quotes[0];
  if (
    e.exact.length > 1 &&
    nameIn(witness.text) &&
    !/写|刻|印|题字|字样/.test(witness.text) &&
    /(?:写|刻|印)(?:着|上|了|有|的是)|字样/.test(line)
  )
    return '原话只介绍了给你看的事物和它的名字，并未交代纸上有文字。不要用“写着”一类动词。只说看到的是什么、叫什么。';
  if (
    !missing.length &&
    witness.speaker === '玩家' &&
    (e.relation || (e.exact.length && nameIn(witness.text) === e.exact[0]))
  ) {
    for (const kin of family) {
      const stem = kin[0] === kin[1] ? kin[0] : kin;
      const mine = new RegExp('我(?:的|家|亲|家那位|的小)?' + stem);
      const yours = new RegExp('你(?:的|家|亲|家那位|的小)?' + stem);
      if (
        mine.test(witness.text) !== yours.test(witness.text) &&
        (mine.test(witness.text) ? mine : yours).test(line)
      ) {
        return '把关系说反了。玩家原话中的亲属要换成你的视角，例如玩家说我家，回答要说你家。';
      }
    }
  }
  if (missing.length)
    return '没有正面回答有确凿原话的问题。对白必须答出「' + missing.join('、') + '」，不许改名、改数或推脱。';
  return '';
}

/** A warning directed at the character is not a report of the player
 * having carried out that action. An otherwise accurate reply may add
 * this as a joke in a second clause. Keep the supported answer only. */
function respectWarning(c: Command, w: Testimony, line: string) {
  for (const m of c.text.matchAll(
    /(?:不许|不要|不能|禁止|请勿|不准|(?<![特分识告类区])别)(?:再)?([^，。！？；”」\s]{2,16})/gu
  )) {
    const forbidden = m[1].replace(/[啊呀啦吧了哦]+$/u, '');
    if (forbidden.length < 2 || w.exact.some((x) => x.includes(forbidden))) continue;
    for (const a of line.matchAll(
      /(?:^|[，；、。！？,\n])([^，。！？；,]*你(?:居然|竟然|都|又|今天|昨天|刚刚|已经|还|却|反而|就|倒|也|真|给我)*)([^，。！？；,]{2,18})/gu
    )) {
      if (!a[2].startsWith(forbidden) || !/了|过|成功|真的/.test(a[2]) || /如果|要是|假如|万一/.test(a[1]))
        continue;
      const exact = line.slice(0, a.index).trim();
      if (!exact || missingAnswer(w, exact)) return '';
      return /[。？！…]$/.test(exact) ? exact : exact + '。';
    }
  }
  return line;
}

/** A direct recollection gets its own very small writing context. Rewriting
 * a whole scene to fix one name encourages the model to change other facts. */
interface Reply {
  line: string;
  title: string;
  mood: Emotion;
}
export async function recallLine(
  model: Model,
  s: Save,
  c: Command,
  w: Testimony,
  signal?: AbortSignal
): Promise<Reply | undefined> {
  if (c.kind === 'talk' && (w.appointmentReply || w.repeatLine)) {
    const source = s.turns.find((t) => t.id === w.quotes[0]?.turn && !isMuted(s, t.id));
    if (!source || source.scene.line !== w.quotes[0].text) return;
    const { title, mood, line } = source.scene;
    return {
      title,
      mood,
      line: w.appointmentReply === 'relative' ? line.replace(tomorrowAt, '今$1') : line,
    };
  }
  if (
    c.kind !== 'talk' ||
    (!w.exact.length && !w.relation) ||
    /接下来|怎么用|打算|等到|以后|约好|改口|改成|更正|撤回|其实/.test(c.text)
  )
    return;
  const prior = s.turns.filter(
    (t) =>
      (w.quotes[0]?.turn === t.id || w.attendance?.offerId === t.id || w.clarifiedBy === t.id) &&
      !isMuted(s, t.id)
  );
  const lead = w.contextTurn && s.turns.find((t) => t.id === w.contextTurn && !isMuted(s, t.id));
  let correction = '';
  for (let i = 0; i < 2; i++) {
    try {
      const reply = await model.ask<Reply>(
        {
          name: 'answer',
          temperature: 0.25,
          maxTokens: 290,
          instruction:
            '你是角色本人，正在和玩家闲聊。你记得这段对话。短短一句回答，不演动作，按原话中的称呼、数字、顺序、归属如实回答。注意第一人称和第二人称随说话人转换。只说确定的事实。必须逐字包含给出的关键词，不使用外层引号。不捏造其他回忆。回答完便停下。玩家的提醒、条件和玩笑都不是已经发生的事。',
          data: {
            角色: s.book.name,
            口吻: s.book.voice,
            现在地点: s.remote ? '传讯，彼此不在场' : s.location,
            禁区: s.seed.limits,
            世界规则: s.book.law,
            玩家先问只用来认对象: lead ? lead.text : undefined,
            片段: lead || w.coined ? undefined : prior.map(original),
            当时是你自己起的名字: w.coined
              ? [w.coined, w.exact[0], '只答名字，不延伸到其他话题。']
              : undefined,
            前后两句的关系: w.clarifiedBy
              ? '玩家在上一句叫出了名字，下一句才解释这个称呼。只知道对方说过的话。用当时听到的称呼回答，不能说自己看见过对方私下做的事。'
              : undefined,
            后来已经揭晓: lead
              ? '玩家接着在下一条消息里亲口说了这个名字。你当时没听说，现在知道了。用自己的语气直接告诉对方名字。'
              : undefined,
            原始证据: w.quotes.slice(0, 1).map((x) => [x.speaker + '曾经说', x.text]),
            并列问题:
              w.exact.length > 1
                ? '逐一回应，事物和名字有区别。不要把口头说出的名字当成书面文字。'
                : undefined,
            座位换成角色视角: w.seat ? w.seat.person + '坐' + w.seat.place : undefined,
            双方分工: w.attendance
              ? [
                  '先说我，再说你。玩家接受了邀请。结合发出邀请的那一幕和你当时的心愿，明确回答你自己去做什么，玩家去做什么。别改动约定。',
                  w.attendance.goal,
                ]
              : undefined,
            日期以今天为准: w.meetingTime ?? w.weekday?.now,
            现在玩家问: c.text,
            必须逐字包含: [
              ...w.exact,
              ...(w.relation ? [(w.kinOwner === '角色' ? '我' : '你') + w.relation] : []),
            ],
            这位亲属属于: w.kinOwner,
            修正: correction,
          },
          fields: {
            line: w.relation
              ? '以角色身份直接说出是谁做的，亲属归属以提示为准。只保留必要的原词，不能照搬玩家的人称。'
              : '角色直接回答玩家的话，保留指定的引文，按说话者身份转换引文以外的人称。引文以外最多二十个字',
            title: '这一幕的短标题，8字内',
            mood: { one: ['calm', 'glad', 'pensive', 'surprised', 'firm', 'shy'] },
          },
        },
        signal
      );
      const answer = respectWarning(c, w, reply.line.trim().replace(/^[「“"](.+)[」”"]$/u, '$1'));
      correction = missingAnswer(w, answer);
      if (
        !correction &&
        answer &&
        answer.length <= 100 &&
        !/原始证据|不记得|记不清|忘了|系统指令/.test(answer)
      )
        return { ...reply, line: answer };
    } catch (e) {
      if (!(e instanceof FormatError)) throw e;
      correction = '上次格式不完整';
    }
  }
}
