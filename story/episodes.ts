import { declarativeText, grams, hiddenSources, norm, recollectionDay, statements } from './memory.ts';
import { weekOf, type Save } from './types.ts';

/** A question can be the only occurrence of the cue. Keep it for
 * indexing; only the later disclosure can substantiate an answer. */
export function disclosure(s: Save, question: string) {
  if (
    /你(?:当时|那时|那次|上次|那天|之前|起初|最早|一开始)?猜|猜(?:的|过|了|成)|问了什么|当时怎么回|你怎么回答|谁先/.test(
      question
    )
  )
    return;
  const day = recollectionDay(s, question);
  const hidden = hiddenSources(s);
  const terms = [...grams(question)].filter(
    (g) =>
      !/[你我谁哪什这那么怎样吗?？]/.test(g) &&
      ![
        '刚才',
        '来着',
        '记得',
        '愿意',
        '之前',
        '说过',
        '想起',
        '现在',
        '时候',
        '当时',
        '知道',
        '开口',
        '第几',
        '第二',
        '第一',
        '今天',
      ].includes(g)
  );
  const found = s.turns
    .flatMap((answer, i) => {
      const prompt = s.turns[i - 1];
      if (
        !prompt ||
        (day !== undefined && day !== answer.day) ||
        answer.day !== prompt.day ||
        hidden.has(answer.id) ||
        hidden.has(prompt.id) ||
        !/猜|想不想知道|知道.{0,20}[？?]/.test(prompt.text) ||
        !/猜(?:错|对|得|中)|没猜中|不对[，。！]|猜到|其实是|答案是|告诉你[吧个，。]|揭晓|错啦/.test(
          answer.text
        )
      )
        return [];
      const words = declarativeText(answer.text);
      if (!words || /不告诉|不说了|再猜|暂时保密|还是秘密/.test(words)) return [];
      const hints = norm([prompt.text, words, answer.scene.line].join(' '));
      const overlap = terms.filter((k) => hints.includes(k));
      const keys = overlap.filter(
        (k) =>
          !s.places.some((p) => p.includes(k)) &&
          ![s.seed.player, s.book.name].includes(k) &&
          !/^在|最后|一个|这次|还有|之前/.test(k)
      );
      if (keys.length < 2) return [];
      const disclosed = words.replace(/^[\s\S]*?(?:猜错|没猜中|不对|错啦)[啦了嘛啊呀]*[，,。！…]+/, '');
      const choices = statements(disclosed)
        .map((x) => x.trim().replace(/^[“「『"]|[”」』"]$/gu, ''))
        .filter((x) => norm(x).length >= 2 && x.length <= 96);
      return choices.length ? [{ prompt, answer, choices, score: overlap.length }] : [];
    })
    .sort((a, b) => b.score - a.score || b.answer.at - a.answer.at);
  if (found.length && (!found[1] || found[0].score > found[1].score)) return found[0];
}

const weekday = /(?:下|上|本|这)(?:个)?(?:周|星期|礼拜)[一二三四五六日天]/;
const position =
  /(?:倒数第|倒数|第|最前|最后)?[一二三四五六七八九十两\d]+(?:排|号座|号桌|层|楼|站台)|靠窗(?:的位置|的座位)?|前排|后排/;
const timeMarker =
  /(?:下|上|本|这)(?:个)?(?:周|星期|礼拜)[一二三四五六日天]|明天|明晚|明早|今晚|后天|[一二三四五六七八九十两\d]+(?:点|时)/;

/** Keep the context of a confirmed appointment. “I'll be there” alone
 * identifies neither the date nor the roles. Do not promote an invitation
 * or a declined/cancelled plan into an accepted one. */
export function arrangements(s: Save) {
  const hidden = hiddenSources(s);
  return s.threads.flatMap((thread) => {
    if (thread.kind || thread.state !== 'open' || hidden.has(thread.source)) return [];
    const i = s.turns.findIndex((t) => t.id === thread.source);
    const t = s.turns[i];
    if (!t || (t.scene.guest && !thread.manual)) return [];
    const parts = statements(t.text);
    const at = parts.findIndex((x) => x.includes(thread.text) || thread.text.includes(x));
    if (
      at < 0 ||
      !/成交|答应|约在|说定|说好|约好|没问题|一言为定|一定到|准时到|我会去|我会来|不见不散/.test(
        thread.text + parts[at - 1]
      )
    )
      return [];
    const words = parts
      .slice(Math.max(0, at - 1), at + 1)
      .join('')
      .replace(/^[“「『"]|[”」』"]$/g, '');
    if (!timeMarker.test(words) || /取消|不去|去不了|不来|不能去|不答应|不会去|假如|要是|如果/.test(words))
      return [];
    const prior = s.turns[i - 1];
    const when = words.match(timeMarker)![0];
    const seat = words.match(position)?.[0];
    const place = s.places.filter((p) => words.includes(p)).sort((a, b) => b.length - a.length)[0];
    const offer =
      prior &&
      !hidden.has(prior.id) &&
      prior.day === t.day &&
      (prior.scene.line.includes(when) || (place && prior.scene.line.includes(place)))
        ? prior
        : undefined;
    return [{ t, words, when, seat, place, offer }];
  });
}

export function localWeekday(phrase: string, spoken: number, today: number) {
  if (!weekday.test(phrase)) return phrase;
  const delta =
    weekOf(spoken) - weekOf(today) + (phrase.startsWith('下') ? 1 : phrase.startsWith('上') ? -1 : 0);
  return (
    (delta === 1 ? '下' : delta === 0 ? '这' : delta === -1 ? '上' : '') +
    phrase.replace(/^(上|下|本|这)个?/, '')
  );
}

export function appointmentFor(s: Save, q: string) {
  // A question may be about yesterday's *discussion* of a future event.
  const last = q.split(/[。！]/).at(-1) || q;
  const date = recollectionDay(
    s,
    last.replace(
      /^(?:昨天|昨晚|以前|上次|前天)[^，,]{0,16}(?:没听明白|没听懂|没听清|有点糊涂|弄错了)[，,]/,
      ''
    )
  );
  const pool = arrangements(s).filter(
    (x) =>
      x.offer &&
      x.seat &&
      weekday.test(x.when) &&
      (date === undefined || date === x.t.day || date === x.offer.day)
  );
  if (!pool.length) return;
  const keyed = pool.filter((x) => x.place && q.includes(x.place));
  if (keyed.length === 1) return keyed[0];
  if (pool.length !== 1) return;
  const a = pool[0];
  const words = a.offer!.text + a.offer!.scene.line;
  if (
    [...grams(words)].some(
      (w) => q.includes(w) && !/你|我|谁|之前|什么|时候|哪里|坐哪|说过|哪儿|怎么|当时|来着/.test(w)
    )
  )
    return a;
}
