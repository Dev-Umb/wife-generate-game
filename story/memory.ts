import {
  timeOf,
  weekOf,
  type Chapter,
  type Episode,
  type Save,
  type Thread,
  type Turn,
  type Progress,
} from './types.ts';
import { list, type Model } from './model.ts';
import { soloPrefix } from './commands.ts';
import { exchangeFor } from './exchanges.ts';
import { questionFocus } from './questions.ts';
import { readBond } from './relationship.ts';

/** Partial cues reactivate whole episodes. Private player notes never participate in retrieval. */
export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
const stop = new Set(
  '那个 这个 今天 昨天 明天 我们 你们 他们 还是 时候 知道 这里 一个 一下 什么 看着 想要 不是 好的 然后 现在 刚才 之前'.split(
    ' '
  )
);
/** "点盏灯" and "装一盏灯" share a concrete object even when the
 * verbs and the scene's index phrase are different. Specific classifiers
 * also link long compounds like 一枚胸针 without matching every “一个”. */
export function countedObjects(text: string) {
  const terms = text.matchAll(
    /(?:[盏枚柄朵幢匹辆颗]|(?<=[一两二三四五六七八九十几那这每\d])[把张件只双支座盒串副碗块本段顶封条瓶杯片首幅架根场])[\p{Script=Han}]/gu
  );
  return new Set(
    [...terms].map((m) => m[0]).filter((x) => !/[了是在那这的着给到你他她我人去下最大小时事样]$/.test(x))
  );
}
export function grams(input: string, size = 2) {
  const out = new Set<string>();
  for (const w of input
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu) ?? []) {
    if (!/\p{Script=Han}/u.test(w)) {
      if (w.length > 1) out.add(w);
      continue;
    }
    for (let i = 0; i <= w.length - size; i++) {
      const key = w.slice(i, i + size);
      if (!stop.has(key)) out.add(key);
    }
  }
  return out;
}
export function original(t: Turn) {
  return [
    `第${t.day}日·${timeOf(t.period)} / ` +
      (t.remote && t.scene.line ? '传讯' : t.location + (t.remote ? '（独行）' : '')),
    t.text && '玩家原话或动作：' + t.text,
    t.scene.action,
    t.scene.line && '角色：' + t.scene.line,
  ]
    .filter(Boolean)
    .join('\n');
}
export function episodeText(s: Save, ep: Episode) {
  if (ep.body !== undefined) return ep.body;
  const ids = new Set(ep.source);
  return s.turns
    .filter((t) => ids.has(t.id))
    .map(original)
    .join('\n\n');
}
// A past that could have happened is a subject of conversation, not
// an event or a new biography. Leave real conditional plans intact.
export function alternatePast(text: string) {
  return /(?:^|[“「『"，,。！\n：: ])(?:[你我]说[，,]?|那|试想一下[，,]?)?(?:(?:要是|要不是|倘若|若是|假如|假设|如果|万一)(?:当时|那天|那年|那晚|那次|那时候|当初|当年|昨天|从前|那会儿|第[一二三四五六七八九十\d]+天)|(?:当时|当初|那年|那天|当年)(?:要是|假如|假设|如果|若是)|(?:做个白日梦|假设|想象一下|设想一下).{0,40}(?:当时|当初|当年|那年|[没过了]))/.test(
    text
  );
}

// Keep assertions from mixed utterances, e.g. "My brother named her X.
// Have you ever ...?" A question by itself cannot add a fact or a promise.
export function statements(text: string) {
  return (text.match(/[^。！？?!\n]+[。！？?!\n]?/g) ?? [])
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !alternatePast(t) &&
        !/[？?]$|(?:记得吗|叫什么|谁画|什么名字|行吗|好吗|对吗|是吗|可不可以|要不要)[。！]*$/.test(t)
    );
}
/** Preserve the player's exact spacing and punctuation in contiguous statements.
 * Keep a line break between disjoint excerpts where a question was omitted. */
export function declarativeText(raw: string) {
  let end = 0;
  let value = '';
  for (const part of statements(raw)) {
    const start = raw.indexOf(part, end);
    const gap = raw.slice(end, start);
    if (value) value += gap.trim() ? '\n' : gap;
    value += part;
    end = start + part.length;
  }
  return value;
}
/** Keep the punctuation inside messages and titles for exact recall. */
export function quotations(text: string) {
  return Array.from(text.matchAll(/[“「『《"‘']([^”」』》"’'\n]{2,80})[”」』》"’']/g), (x) => x[1]);
}
export function literalCues(text: string) {
  return [
    ...new Set([
      ...quotations(text).filter((q) => q.length <= 24),
      ...(text.match(
        /(?:第|倒数第|负)?[一二三四五六七八九十两百\d]{1,4}(?:排|号|点|楼|座|层|个位置|月|分|日|路|站|岁)/g
      ) ?? []),
    ]),
  ];
}
// Earlier versions treated a solo prefix typed while together as speech.
// Exclude those turns from old archives as well.
export const privateTurn = (t: Turn) => (t.remote && !t.scene.line) || soloPrefix.test(t.text);

/** Playback only. The role and shared transcript see t.text, never a
 * sender's accompanying unspoken thoughts or off-site activity. */
export function playerView(s: Save, t: Turn) {
  if (privateTurn(t)) return t.text;
  return (
    s.episodes.find((e) => e.owner === 'player' && e.notedAt === t.id && e.id === 'context:' + t.id)?.body ||
    t.text
  );
}

export function rememberTurn(t: Turn): Episode {
  return {
    id: 'scene:' + t.id,
    owner: privateTurn(t) ? 'player' : 'shared',
    day: t.day,
    source: [t.id],
    title: t.scene.change,
    cues: [
      ...new Set([
        ...(t.remote && t.scene.line ? [] : [t.location]),
        ...literalCues(t.scene.line),
        ...(t.scene.anchors ?? []),
        ...t.scene.cues,
      ]),
    ],
  };
}
export function isMuted(s: Save, id: string) {
  // Even an older backup without per-scene indexes must preserve separation.
  return (
    s.turns.some((t) => t.id === id && (t.day > s.day || privateTurn(t))) ||
    s.episodes.some((e) => (e.owner === 'player' || e.suppressed || e.supersededBy) && e.source.includes(id))
  );
}
export function knownToCharacter(s: Save) {
  const hidden = hiddenSources(s);
  const seen = s.turns.filter((t) => !hidden.has(t.id));
  return s.places.filter(
    (p) =>
      s.book.places.includes(p) ||
      (mappedPlace(s, p) === p &&
        seen.some(
          (t) =>
            (!t.remote && (t.location === p || t.scene.action.includes(p))) ||
            t.text.includes(p) ||
            t.scene.line.includes(p)
        ))
  );
}
// Early saves could put an entire "/去 <place> <line>" into the map.
// Preserve user-authored names, including names containing whitespace.
// Keep the original transcript intact when choosing the next location.
export function mappedPlace(s: Save, p: string) {
  if (!/\s+.+[。！？?!]/u.test(p) || s.book.places.includes(p)) return p;
  if (
    !s.turns.some((t) => t.kind === 'move' && t.location === p && !t.text && !t.remote && !isMuted(s, t.id))
  )
    return p;
  return s.book.places.filter((name) => p.startsWith(name + ' ')).sort((a, b) => b.length - a.length)[0] || p;
}
export function dayTurns(s: Save) {
  const hidden = hiddenSources(s);
  return s.turns.filter((t) => t.day === s.day && !hidden.has(t.id));
}

/** Bulk readers share one visibility pass. Never cache this across
 * requests: a player can disable an original or switch branches. */
export function visibleTurns(s: Save) {
  const hidden = hiddenSources(s);
  return s.turns.filter((t) => !hidden.has(t.id));
}

/** The transcript survives a withdrawal. A conclusion that depended on a
 * withdrawn scene must stop steering the planner, reader and actor alike. */
export function settlement(s: Save, hidden = hiddenSources(s)) {
  return s.turns.find(
    (t) =>
      weekOf(t.day) === weekOf(s.day) &&
      ['achieved', 'released', 'deferred'].includes(t.scene.goalStatus || '') &&
      !hidden.has(t.id) &&
      !t.scene.goalSources?.some((id) => hidden.has(id))
  );
}

export interface Recalled {
  id: string;
  title: string;
  owner: 'shared' | 'character' | 'about';
  day: number;
  cues: string[];
  /** Include the actual transcript rather than letting an abstract stand in for it. */
  original: string;
  /** Pointers only. The prose and ownership are read from this save again
   * at the writing boundary, never trusted from an earlier search. */
  sources?: string[];
  via?: 'local' | 'index' | 'place';
}
export const isPlan = (thread: Thread) =>
  thread.state === 'open' &&
  thread.kind !== 'private' &&
  (thread.kind === 'share' || !/禁止|不许|不要|别|不准|不能|不得|不愿|不想|没有同意/.test(thread.text));

export function smallNumber(raw: string) {
  if (/^\d+$/.test(raw)) return Number(raw);
  const value = raw.replace('两', '二');
  if (!/^(?:[一二三四五六七八九]?十)?[一二三四五六七八九]?$/.test(value) || !value) return NaN;
  const digit = (x: string) => '零一二三四五六七八九'.indexOf(x);
  const [tens, units] = value.split('十');
  return units === undefined ? digit(tens) : (tens ? digit(tens) : 1) * 10 + (units ? digit(units) : 0);
}

/** The journal counts days continuously. Week-qualified references are local
 * to that week. Never let “两天前” match the shorter “天前” by accident. */
export function recollectionDay(s: Save, query: string) {
  const text = query.normalize('NFKC').replaceAll(/\s/g, '');
  const exact = text.match(
    /(?:(?:第([一二两三四五六七八九十\d]{1,4})周|([上这本])周)的?)?第([一二两三四五六七八九十\d]{1,4})[天日]/
  );
  if (exact) {
    const week = exact[1] ? smallNumber(exact[1]) : exact[2] ? weekOf(s.day) - Number(exact[2] === '上') : 1;
    const day = smallNumber(exact[3]);
    if (week >= 1 && day >= 1 && (!(exact[1] || exact[2]) || day <= 7)) return (week - 1) * 7 + day;
  }
  const ago = text.match(/([一二两三四五六七八九十\d]{1,4})天前/);
  if (ago && smallNumber(ago[1]) > 0) return s.day - smallNumber(ago[1]);
  if (/大前天/.test(text)) return s.day - 3;
  if (/前天|前晚/.test(text)) return s.day - 2;
  if (/昨天|昨晚|昨夜/.test(text)) return s.day - 1;
  if (/最初|初见|第一次见|刚认识|(?:^|[，,。！？“「『‘"])头一[天日]/.test(text)) return 1;
  return undefined;
}

export function hiddenSources(s: Save) {
  const banned = new Set(
    s.episodes.filter((e) => e.owner === 'player' || e.suppressed || e.supersededBy).flatMap((e) => e.source)
  );
  for (const t of s.turns) if (privateTurn(t) || t.day > s.day) banned.add(t.id);
  return banned;
}

type Readable = Episode & { owner: Recalled['owner'] };
/** The original player notebook can never be a source for a private
 * diary. Resolving against earlier entries keeps the graph acyclic. */
export function validInspiration(e: Episode, previous: ReadonlyMap<string, Episode>) {
  if (e.inspiredBy === undefined) return true;
  const parent = previous.get(e.inspiredBy);
  if (!parent || e.owner !== 'character' || e.source.length || !e.body) return false;
  if (parent.owner === 'character') return parent.day < e.day && !!parent.body;
  return (
    parent.owner === 'shared' &&
    parent.day === e.day &&
    parent.source.length === 1 &&
    parent.id === 'scene:' + parent.source[0]
  );
}
/** The player's journal is a different reader. Search, reflection and the
 * actor all start from the same current, admissible set of sources. A
 * stale or partial list of references is not a shorter valid episode. */
export function availableMemories(s: Save, purpose: 'actor' | 'shared' | 'diary' = 'actor') {
  const hidden = hiddenSources(s);
  const turns = new Map(s.turns.map((t, i) => [t.id, { t, i }]));
  const valid = new Map<string, Episode>();
  const allowed = (e: Episode): e is Readable => {
    if (e.owner === 'player' || e.suppressed || e.supersededBy || e.notedAt || e.day > s.day) return false;
    if (!validInspiration(e, valid)) return false;
    if (!e.source.length)
      return !!e.body && (e.owner === 'character' || (e.owner === 'shared' && e.day === 0));
    if (e.owner === 'character' || e.body !== undefined) return false;
    let previous = -1;
    for (const id of e.source) {
      const entry = turns.get(id);
      if (!entry || hidden.has(id) || entry.t.day !== e.day || entry.i <= previous) return false;
      previous = entry.i;
    }
    return true;
  };
  // Resolve dependencies in save order before applying the reader's
  // scope. A diary may depend on a visible scene without exposing its
  // own contents during public playback, or on an earlier diary.
  const entries = s.episodes.filter((e): e is Readable => {
    if (!allowed(e)) return false;
    valid.set(e.id, e);
    if (purpose === 'shared') return e.owner !== 'character';
    if (purpose === 'diary') return e.owner === 'character';
    return true;
  });
  const index = new Map(entries.map((e) => [e.id, e]));
  function resolve(id: string, via: Recalled['via'] = 'index'): Recalled | undefined {
    const ep = index.get(id);
    if (!ep) return;
    return {
      id,
      via,
      sources: [...ep.source],
      owner: ep.owner,
      day: ep.day,
      title: ep.title,
      cues: ep.cues,
      original: ep.body ?? ep.source.map((k) => original(turns.get(k)!.t)).join('\n\n'),
    };
  }
  function impression(ep: Episode) {
    if (ep.owner !== 'character' || !index.has(ep.id) || !ep.impression) return;
    const { source, quote, idea } = ep.impression;
    const witness = turns.get(source)?.t;
    if (
      witness &&
      witness.day === ep.day &&
      !hidden.has(source) &&
      quote.length >= 3 &&
      witness.text.includes(quote)
    )
      return idea;
  }
  return { entries, hidden, resolve, impression };
}

/** Only IDs survive a selection step. Never reuse selected text, even if
 * the corresponding ID also exists on a different branch. */
export function reopen(s: Save, selected: Pick<Recalled, 'id'>[], budget = 2300) {
  if (!selected.length) return [];
  const { resolve } = availableMemories(s);
  const seen = new Set<string>(),
    result: Recalled[] = [];
  for (const { id } of selected) {
    const value = resolve(id);
    if (
      !value ||
      value.id === 'origin' ||
      value.original.length > budget ||
      !value.original ||
      result.some((e) => e.id === id) ||
      value.sources!.some((k) => seen.has(k))
    )
      continue;
    value.sources!.forEach((k) => seen.add(k));
    result.push(value);
    budget -= value.original.length;
    if (result.length === 2) break;
  }
  return result;
}

/** Public, read-only provenance for the reader. Resolve recorded IDs
 * without replaying a search today. Reject future, private, unavailable
 * and superseded material, even for a hand-edited import. */
export function replaySources(s: Save) {
  const { entries } = availableMemories(s, 'shared');
  const episodes = new Map(entries.filter((e) => e.id !== 'origin').map((e) => [e.id, e]));
  const positions = new Map(s.turns.map((t, i) => [t.id, i]));
  return (turn: Turn) => {
    const position = positions.get(turn.id);
    if (position === undefined || privateTurn(turn)) return [];
    return [...new Set(turn.recalled)].flatMap((id) => {
      const ep = episodes.get(id);
      if (!ep || ep.day > turn.day || ep.source.some((t) => (positions.get(t) ?? Infinity) >= position))
        return [];
      return [ep];
    });
  };
}
/** A message sent from a place is not a visit together. Use the very
 * same visibility rules on the map and when recalling an earlier visit. */
export function lastVisits(s: Save) {
  const hidden = hiddenSources(s);
  const visits = new Map<string, Turn>();
  for (const t of s.turns) if (!t.remote && !hidden.has(t.id)) visits.set(t.location, t);
  return visits;
}
/** An earlier quote at the end of a chapter is a flashback. Keep the
 * time, speaker and source distinct from what was ultimately decided.
 * Resolve from admissible scenes each time, including for older backups. */
export function chapterSources(s: Save, chapter: Chapter) {
  const hidden = hiddenSources(s);
  const visible = s.turns.filter((t) => weekOf(t.day) === chapter.week && !hidden.has(t.id));
  const final = visible.find((t) => t.kind === 'resolve');
  const says = (t: Turn, text: string) =>
    !!text && (t.scene.action.includes(text) || t.scene.line.includes(text));
  const source =
    chapter.after && !(final && says(final, chapter.after))
      ? visible.find((t) => says(t, chapter.after))
      : undefined;
  return {
    final,
    source,
    bond: readBond(visible, chapter.bond),
    echo: visible.some((t) => says(t, chapter.echo)) ? chapter.echo : '',
  };
}
export function formerChapters(s: Save) {
  return s.chapters.slice(-2).flatMap((ch) => {
    const { final, source, echo, bond } = chapterSources(s, ch);
    if (!final) return [];
    return [
      {
        早前回忆并非最新决定: source ? [source.day, source.scene.title, ch.after] : undefined,
        当周最后一幕以此为准: [final.day, final.text, final.scene.action, final.scene.line],
        留下的印象: echo || undefined,
        两人相处的变化: bond?.text,
      },
    ];
  });
}
export function onReturn(s: Save): Recalled | undefined {
  const prior = s.turns.at(-1);
  if (s.remote || !prior || (!prior.remote && prior.location === s.location)) return;
  const last = lastVisits(s).get(s.location);
  if (!last) return;
  const text = original(last);
  if (text.length > 1050) return;
  const { id, cues, day } = rememberTurn(last);
  return {
    id,
    cues,
    day,
    title: last.scene.title,
    owner: 'shared',
    original: text,
    via: 'place',
    sources: [last.id],
  };
}
export function recall(
  s: Save,
  query: string,
  recent: Turn[],
  budget = 3000,
  accept?: (ep: Episode, text: string) => boolean
): Recalled[] {
  const { entries, hidden: banned } = availableMemories(s);
  const seen = new Set(recent.map((t) => t.id));
  const pool = entries.filter((e) => e.pinned || !e.source.length || !e.source.every((id) => seen.has(id)));
  if (!pool.length) return [];
  const terms = grams(query);
  const focus = norm(query);
  const objects = countedObjects(query);
  const backdrop = grams([...s.places, s.seed.player, s.book.name].join(' '));
  const specific = (term: string) =>
    !backdrop.has(term) &&
    !stop.has(term) &&
    !/^(?:我要|我想|我去|你去|你有|我有|先去|听说|我不|我来|能不|自己|大家|怎么|出发|回来|休息)$/.test(term);
  const anchors = grams(s.plan.intent + ' ' + (recent.at(-1)?.scene.cues.join(' ') ?? ''));
  const justUsed = new Set(s.turns.slice(-2).flatMap((t) => t.recalled));
  const pending = new Set(s.threads.filter(isPlan).map((t) => t.source));
  const closed = settlement(s, banned);
  const life = norm(s.plan.intent + ' ' + s.plan.pressure + ' ' + (closed ? '' : s.goal));
  const requested = recollectionDay(s, query);
  const pair = query ? exchangeFor(s, banned, query, requested) : undefined;
  const linked = (e: Episode) => (pair && e.id === 'scene:' + pair.disclosure.id ? pair : undefined);
  const sourceIds = (e: Episode) => {
    const relation = linked(e);
    return relation ? [relation.topic.id, ...e.source] : e.source;
  };
  const raw = new Map(s.turns.filter((t) => !banned.has(t.id)).map((t) => [t.id, original(t)]));
  const texts = pool.map(
    (e) =>
      e.body ??
      sourceIds(e)
        .map((id) => raw.get(id))
        .filter(Boolean)
        .join('\n\n')
  );
  const cueMap = new Map<string, number[]>();
  const nodes = pool.map((e, i) => {
    const tags = [...new Set(e.cues.map(norm).filter((k) => k.length >= 2 && !stop.has(k)))];
    for (const tag of tags) {
      if (!cueMap.has(tag)) cueMap.set(tag, []);
      cueMap.get(tag)!.push(i);
    }
    const index = grams(e.title + ' ' + tags.join(' '));
    const doc = grams(texts[i]);
    return { tags, index, doc };
  });
  // Rare cues count more than recurring settings. One association hop is deliberate:
  // a ubiquitous character name should never activate an entire save.
  const weights = new Map<string, number>();
  for (const token of terms) {
    if (!specific(token)) continue;
    const df = nodes.filter((node) => node.index.has(token) || node.doc.has(token)).length;
    weights.set(token, Math.log(1 + pool.length / (1 + df)));
  }
  const seed = nodes.map(({ tags, index, doc }, i) => {
    const ep = pool[i];
    let score = (ep.pinned ? 16 : 0) + (linked(ep) ? 16 : 0);
    if (ep.day > 0 && ep.day === requested) score += 7;
    if (
      ep.owner === 'character' &&
      ep.day > 0 &&
      s.day - ep.day === 1 &&
      !s.turns.some((t) => t.day === s.day)
    )
      score += 2;
    for (const word of tags) if (specific(word) && focus.includes(word)) score += 5;
    for (const [word, w] of weights) score += index.has(word) ? 2 * w : doc.has(word) ? w : 0;
    if (ep.source.length === 1)
      for (const token of objects) {
        if (doc.has(token) && specific(token)) score += 3 * (weights.get(token) ?? 0);
      }
    if (ep.owner === 'about' && score >= 2) score += 3;
    // On her own initiative she can associate an older detail with today's
    // plans. A place name on its own cannot cause a whole day to replay.
    if (!focus && !justUsed.has(ep.id) && ep.day < s.day && ep.owner !== 'character') {
      if (ep.source.some((id) => pending.has(id)) && ep.source.length === 1) score += 2;
      if (
        tags.some(
          (w) =>
            w.length >= 2 &&
            specific(w) &&
            life.includes(w) &&
            !s.places.includes(w) &&
            w !== s.book.name &&
            w !== s.seed.player &&
            cueMap.get(w)!.length <= 5
        )
      )
        score += 1.2;
    }
    let matches = 0;
    for (const word of anchors) if (index.has(word)) matches++;
    if (!ep.pinned && ep.day !== requested && justUsed.has(ep.id) && score < 4) score *= 0.12;
    score += Math.min(matches * 0.16, 0.7);
    return score;
  });
  const ranks = pool
    .map((ep, i) => {
      let linked = 0;
      for (const word of nodes[i].tags) {
        if (!specific(word)) continue;
        const joins = cueMap.get(word)!;
        if (joins.length > 6) continue;
        for (const j of joins)
          if (j !== i && seed[j] >= 3) linked += Math.min(2.5, seed[j] * 0.24) / joins.length;
      }
      const age = Math.max(0, s.day - ep.day);
      return { ep, i, score: (seed[i] + Math.min(3, linked)) * (0.85 + 0.15 / (1 + age)) };
    })
    .sort((a, b) => b.score - a.score || b.ep.day - a.ep.day || a.i - b.i);
  const picked: Recalled[] = [];
  const sources = new Set<string>();
  for (const { ep, i, score } of ranks) {
    if (picked.length >= 4 || score < 0.8) break;
    if (!focus && ep.owner !== 'character' && !ep.pinned && picked.some((m) => m.owner !== 'character'))
      continue;
    // Filter before claiming the sources. A long day that mentions a
    // retired topic must not suppress its still-relevant individual turns.
    const ids = sourceIds(ep);
    if (!texts[i] || (accept && !accept(ep, texts[i])) || ids.some((id) => sources.has(id))) continue;
    if (texts[i].length > budget) continue; // smaller constituent scenes remain eligible
    picked.push({
      id: ep.id,
      owner: ep.owner,
      title: ep.title,
      day: ep.day,
      cues: ep.cues,
      original: texts[i],
      via: 'local',
      sources: [...ids],
    });
    budget -= texts[i].length;
    ids.forEach((id) => sources.add(id));
  }
  return picked;
}

/** Only the player's own words can become a fact about the player. A correction
 * retires the old source for future prompts, while the journal remains intact. */
export function rememberPlayer(s: Save, t: Turn, replaces = '') {
  if (privateTurn(t)) return;
  const text = declarativeText(t.text);
  if (
    !text ||
    !['talk', 'leave', 'meet', 'advance', 'resolve', 'act', 'divert', 'quiet', 'move'].includes(t.kind)
  )
    return;
  const revision = /更正|改成|记错|说错|改口|写错|不再|其实|纠正|不是.+是|应该叫/.test(text);
  const cues = [...(t.scene.anchors ?? []), ...literalCues(text)].filter((k) => text.includes(k));
  const old =
    replaces && revision
      ? s.episodes.find(
          (e) =>
            e.owner === 'about' &&
            !e.supersededBy &&
            e.source.some((id) => s.turns.find((t) => t.id === id)?.text === replaces)
        )
      : undefined;
  if (!cues.length && !old) return;
  const id = 'about:' + t.id;
  if (old) old.supersededBy = id;
  const keys = [...new Set([...cues, ...(old?.cues ?? [])])];
  s.episodes.push({ id, day: t.day, owner: 'about', title: text.slice(0, 82), source: [t.id], cues: keys });
}

/** Keep some room for an early clue even after weeks of new entries. Match
 * compact indexes only. An unrelated daily transcript is never sent here. */
function shortlist(candidates: Readable[], query: string, day?: number) {
  const terms = grams(query);
  const priority = candidates
    .map((e, i) => {
      const index = grams([e.title, ...e.cues].join(' '));
      const overlap = [...terms].filter((term) => index.has(term)).length;
      return { e, i, overlap };
    })
    .sort((a, b) => b.overlap - a.overlap || b.i - a.i);
  const subset = new Set<Readable>();
  const add = (match: (e: Readable) => boolean, count: number) => {
    for (const { e } of priority) {
      if (!match(e) || subset.has(e)) continue;
      subset.add(e);
      if (--count <= 0) break;
    }
  };
  add((e) => !!e.pinned, 8);
  if (day && day > 0) add((e) => e.day === day, 10);
  for (const { e, overlap } of priority) {
    if (!overlap || subset.size >= 24) break;
    subset.add(e);
  }
  add((e) => !e.id.startsWith('scene:'), 32 - subset.size);
  add(() => true, 42 - subset.size);
  // Stable chronology gives the reader unambiguous reference numbers.
  return candidates.filter((e) => subset.has(e));
}

/** A bounded second retrieval path for oblique references. The selector reads
 * compact indexes only. Model-proposed IDs must resolve inside this exact save. */
export async function selectByMeaning(
  s: Save,
  query: string,
  model: Model,
  progress: Progress,
  signal?: AbortSignal
): Promise<Recalled[]> {
  query = questionFocus(query);
  const day = recollectionDay(s, query);
  if (
    s.turns.length < 2 ||
    (!(day && day > 0 && day <= s.day && /[?？]|记得|忘了|说过/.test(query)) &&
      !/还记得|你记得|上回|曾经|那件|最早|那次|当时|之前|初见|那位|前几天|原来|第一天|哪一天|昨天你|前天你|你说过|我们约|说好的|记错|说错|其实|更正|改成|纠正|不是.+是|名字是什么|叫什么|你了解我|记不记得/.test(
        query
      ))
  )
    return [];
  const candidates = availableMemories(s).entries.filter((ep) => ep.id !== 'origin');
  const pool = shortlist(candidates, query, day);
  if (!pool.length) return [];
  progress('在回忆里寻找线索…');
  try {
    const answer = await model.ask<{ ids: string[] }>(
      {
        name: 'recall',
        temperature: 0.05,
        maxTokens: 96,
        instruction:
          '从索引找出能回答玩家当下话语的片段。允许同义、隐喻和时间线索。玩家自己的经历优先选 about。不要选择只是同一地点的片段。只返回至多两个编号字符串，找不到就返回空数组。',
        data: {
          今天: s.day,
          提到的日期: day && day > 0 ? day : undefined,
          玩家输入: query,
          // Only the routing index is compacted, never the archived
          // source. An imported cue can be as long as a whole transcript.
          索引: pool.map((e, i) => [
            String(i + 1),
            e.owner,
            e.day,
            [...e.title].slice(0, 55).join(''),
            e.cues.slice(0, 6).map((c) => [...c].slice(0, 18).join('')),
          ]),
        },
        fields: { ids: list('能提供证据的片段编号字符串，无则空', 0, 2) },
      },
      signal
    );
    signal?.throwIfAborted();
    const selected: Pick<Recalled, 'id'>[] = [];
    const current = availableMemories(s);
    const seen = new Set<string>();
    let left = 2300;
    for (const key of answer.ids) {
      if (!/^\d{1,2}$/.test(key)) continue;
      const e = current.entries.find((ep) => ep.id === pool[Number(key) - 1]?.id);
      if (!e || e.source.some((id) => seen.has(id)) || selected.some((m) => m.id === e.id)) continue;
      const text = current.resolve(e.id)?.original;
      if (!text) continue;
      // If a whole day cannot fit, resolve the chosen day back to its
      // strongest matching child scenes. Never split a quote mid-sentence.
      const choices =
        text.length <= left ? [{ ep: e, raw: text }] : childScenes(s, e, current.entries, query);
      for (const { ep, raw } of choices) {
        if (selected.length >= 2 || !raw || raw.length > left || ep.source.some((id) => seen.has(id)))
          continue;
        selected.push({ id: ep.id });
        left -= raw.length;
        ep.source.forEach((id) => seen.add(id));
      }
    }
    return reopen(s, selected);
  } catch {
    signal?.throwIfAborted();
    return []; // Local association search still runs when the selector is unavailable.
  }
}

function childScenes(s: Save, group: Readable, entries: Readable[], query: string) {
  if (group.owner !== 'shared' || group.source.length < 2) return [];
  const ids = new Set(group.source);
  const byId = new Map(s.turns.map((t) => [t.id, t]));
  const terms = grams(query);
  const index = grams([group.title, ...group.cues].join(' '));
  return entries
    .filter((e) => e.id.startsWith('scene:') && e.source.length === 1 && ids.has(e.source[0]))
    .map((ep) => {
      const t = byId.get(ep.source[0]);
      const raw = t ? original(t) : '';
      const words = [...grams(raw)];
      const score = words.reduce((n, k) => n + Number(terms.has(k)) * 4 + Number(index.has(k)), 0);
      return { ep, raw, score };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score);
}
