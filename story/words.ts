/** Partial cues reactivate whole episodes. Private player notes never participate in retrieval. */
export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
export const stop = new Set(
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
