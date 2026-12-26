import { norm, grams } from './memory.ts';
import { timeOf, type Seed, type Book } from './types.ts';
import { timeSlot } from './meetings.ts';

/** Parse explicit recurring time clauses from the author's world. Keep
 * the original rule next to the window. Only veto an immediate event
 * naming the same activity, never rehearsal or ordinary conversation. */
interface Window {
  source: string;
  activity: string;
  valid: number[];
}
const periods: [RegExp, number[]][] = [
  [/凌晨|深夜|午夜|半夜|子时/, [5, 0]],
  [/清晨|天亮|日出|晨间|早晨|拂晓/, [0, 1]],
  [/早班|上午|午前|白天|日间/, [0, 1, 2]],
  [/正午|中午|下午|午后/, [1, 2]],
  [/薄暮|黄昏|傍晚|落日|日落|夕阳|天黑前/, [3, 4]],
  [/入夜|夜|晚上|晚间|晚班|天黑/, [4, 5]],
];
export function windows(seed: Seed, book: Book) {
  const all: Window[] = [];
  for (const source of new Set([seed.world, seed.rules, book.law].flatMap((x) => x.split(/[。！？\n；]/)))) {
    // An explicit list of slots can be tighter than the approximate
    // light/time windows below. Retain its subject for disambiguation.
    const exclusive = source.match(/^([^，,]{1,24})只在([^，,]{2,16}?)(?:才会|才|会)?(正式[^，,]{2,16})$/);
    if (exclusive) {
      const names = exclusive[2].split(/和|与|或|、/);
      const valid = names.map(timeSlot);
      if (
        names.every((x) => /^(?:凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜晚|夜里|深夜)$/.test(x)) &&
        valid.every((n) => n !== undefined)
      ) {
        all.push({ source, activity: exclusive[1] + exclusive[3], valid });
        continue;
      }
    }
    const clause = source.match(
      /^(?:[^，]*，)?([^，]{1,30}(?:时|期间|以后|过后|之后|之前|才能|才会)|(?:每天|每逢|每到|只在|只限|只有|每)[^，]{1,14})[，,：](.+)$/
    );
    if (!clause) continue;
    const window = periods.find(([pattern]) => pattern.test(clause[1]));
    if (!window) continue;
    all.push({ source, activity: clause[2], valid: window[1] });
  }
  return all;
}

/** A narrator describing the light at the present scene is an assertion
 * about the clock. Quotations and reminiscences don't re-set the clock. */
export function clockIssue(period: number, action: string, setting?: { seed: Seed; book: Book }) {
  // Local light need not come from the sky. The world adjudicator
  // verifies the fictional mechanism separately, with the actual rules.
  const world = setting && [setting.seed.world, setting.seed.rules, setting.book.law].join('\n');
  const artificial =
    world &&
    /(?:存|保存|储|释放|捕捉|投射|收集|封存|收进|播放|装下|重现|携带).{0,16}(?:光|日出|夕阳|晚霞|影像)/.test(
      world
    );
  for (const sentence of action.split(/[。！？\n]/)) {
    if (
      !/窗外|天际|天空中|从东方|从地平线/.test(sentence) &&
      (/投影|幕布上|银幕|屏幕|镜头里|影片中|照片上|放映/.test(sentence) ||
        (artificial &&
          /释出|流出|漏出|透出|放出|溢出|倾泻|保存|存下|储存|收集|投出|投在|重现|洒在|亮起/.test(sentence)))
    )
      continue;
    if (
      /曾经|明天|昨天|昨晚|今天早|回忆|想起|梦里|那天|照片|画上|画里|当年|等到|还没|似的|仿佛|之后|之前|要等|直到|已经过去|盼着|准备|「|“/.test(
        sentence
      )
    )
      continue;
    if (
      (period >= 2 && /晨光|晨雾|朝阳|晨曦|清晨的|拂晓|旭日/.test(sentence)) ||
      (period < 3 && /暮色|晚霞|落日|日落|夕阳|斜阳|黄昏的|夜幕|星空下|夜色|夜风中/.test(sentence)) ||
      (period === 5 && /夕阳|落日|晚霞/.test(sentence))
    )
      return '现在是' + timeOf(period) + '，现场光线和叙述时间必须与此相合。省略天气、光线和时间。';
  }
  return '';
}

/** Explicit author-supplied opening constraints are stronger than a generic
 * clock tick for travel. Only match a complete place or an unambiguous
 * facility class, not a similar street name or a character's suggestion. */
export function closedRoute(seed: Seed, book: Book, place: string, period: number) {
  const facility = /[桥站门港馆园街]$/u.exec(place)?.[0];
  const generic = facility && book.places.filter((p) => p.endsWith(facility)).length === 1 ? facility : '';
  const clocks: [RegExp, number[]][] = [
    [/深夜|半夜|午夜/, [5]],
    [/清晨|拂晓/, [0]],
    [/上午|午前/, [1]],
    [/中午|午后|下午/, [2]],
    [/白天|日间/, [0, 1, 2]],
    [/傍晚|薄暮|黄昏/, [3]],
    [/晚上|夜晚|夜间|夜里|入夜|天黑后/, [4, 5]],
  ];
  for (const rule of new Set(
    [seed.rules, book.law].flatMap((x) => x.split(/[，。！？,；;\n]/).map((v) => v.trim()))
  )) {
    if (
      !rule ||
      /不封|不再|取消|不是|如果|假如|可能|除非|有时|临时|才开放|结束封|解除|解封|之前|以前|直到|开放至|除了|可以通行/.test(
        rule
      )
    )
      continue;
    const named =
      rule.includes(place) &&
      /封闭|关闭|封锁|关门|停运|不开放|禁止(?:进入|入内|通行)|不得(?:进入|入内|通行)/.test(rule);
    const shorthand =
      generic &&
      (rule.endsWith('封' + generic) ||
        rule.endsWith('禁止过' + generic) ||
        rule.endsWith('禁止上' + generic)) &&
      !book.places.some((other) => other !== place && rule.includes(other));
    if (!named && !shorthand) continue;
    if (clocks.some(([pattern, slots]) => slots.includes(period) && pattern.test(rule))) return rule;
  }
}
export function scheduleIssue(seed: Seed, book: Book, period: number, draft: string[]) {
  for (const rule of windows(seed, book)) {
    if (rule.valid.includes(period)) continue;
    const activity = grams(rule.activity, 3);
    for (const passage of draft.flatMap((x) => x.split(/[。！？\n]/))) {
      if (
        !/(?:正在|正要|准备|当场|开始|已经|举行|举办|开幕|进行|宣布|播报|播出|正式播|开放|响起|上演|登台|入场|揭晓|开场|出发|开赛|开演)/.test(
          passage
        )
      )
        continue;
      if (
        /为(?:了)?(?:今晚|晚上|明|下)|明天|今晚|今夜|明晚|明早|昨|曾经|过去|当初|上次|每次|以前|原来|听说|下次|刚才说|想起|排练|演练|试|练|彩排|未到|还没|之前|不能|暂停|取消|等到|工具|报名|计划|推迟|稿子/.test(
          passage
        )
      )
        continue;
      if ([...grams(passage, 3)].some((x) => activity.has(x) && !/一个|可以|能够|的那个|的时候/.test(x)))
        return (
          '当前是' +
          timeOf(period) +
          '，这项活动还没到发生的时段。遵守「' +
          rule.source +
          '」，改写此时当地的其他事。'
        );
    }
  }
  return '';
}

/** If the world explicitly forbids delegation, enforce the named verb
 * against a positive invitation as well as a completed substitution. */
export function proxyRequest(seed: Seed, book: Book, passage: string) {
  const rules = [seed.rules, seed.limits, book.law].join('。');
  for (const clause of rules.split(/[。；！\n]/)) {
    if (!/不能|不可|不准|不许|不得|禁止|严禁|绝不/.test(clause)) continue;
    for (const match of clause.matchAll(/(?:找人|他人|别人|他|由人)?代(?:为)?([\p{Script=Han}])/gu)) {
      const verb = match[1];
      if (/替|劳|价|表|理|码|人|言|谢/.test(verb)) continue;
      for (const part of passage.split(/[。！？\n；]/)) {
        if (
          /禁止|不会|不行|不可以|不能|别|没有|不要|没让|不用|不必|不想|拒绝|不需要|没法|不能让|不许|不准|不该|不同意|不愿|代不了/.test(
            part
          )
        )
          continue;
        const line = norm(part);
        if (
          (/只能你来|只好你来|就让你来|换你来|交给你来/.test(line) && line.includes(verb)) ||
          ['替我', '帮我', '代我', '替她', '替他', '你来代', '请你代', '让你代', '找人代', '帮忙代'].some(
            (prefix) => {
              const start = line.indexOf(prefix);
              return (
                start >= 0 && line.slice(start + prefix.length, start + prefix.length + 5).includes(verb)
              );
            }
          )
        )
          return '不能把禁止的行为交给别人做。遵守「' + clause + '」。角色要亲自决定和行动。';
      }
    }
  }
  return '';
}
