import { grams, hiddenSources, norm, statements } from './memory.ts';
import { carried } from './inventory.ts';
import type { Model } from './model.ts';
import type { Save, Command, Scene, Turn } from './types.ts';

// A candidate index, not an inventory mutation. Losing sight of something
// does not prove it was destroyed. The decision still needs two excerpts.
const transfer =
  /(?:丢|扔|卖|毁|撕|烧|删|拆|摔)(?:掉|光|碎|毁|尽)|(?:寄|交|送|退|卖|还)(?:出|还|给|回)|还了(?!解)|(?:吃|喝|用|耗)(?:光|完|尽)|(?:扔|丢|抛|投入|投进|塞进|放进|倒进).{0,18}(?:垃圾|废纸|下水道|回收箱)|归还|退回|遗失|销毁|用尽|丢失|转赠|烧成灰|被.{0,6}(?:偷走|带走|收走|卷走|没收)/;
const unreal =
  /要是|如果|万一|假如|尚未|没有|还没|别再|别.{0,4}(?:交|送|还|吃|扔|喝|撕|丢|寄|删|卖)|不(?:能|该|要|会|许|准|可|想|肯|舍得|打算)|没能|没[交送还吃扔喝撕丢寄删卖]|想要|打算|等到|舍不得|差点|我会|要不|准备|会不会|明天|下次|记得|建议|之前/;
const recovery =
  /捡回|找回|取回|拿回|赎回|归还|退回|送回|还给|还来|交还|失而复得|捞出|捡起|退还|补发|重买|新买|重新(?:拿|买|找|取|做|印)|从.{0,10}(?:拾起|捡出|翻出)/;
const incidental =
  /(?:眼前|那个|手中|手里|口袋|身上|柜台|身旁|刚才|然后|再也|随手|抬手|动作|轻轻|重新|一边|一下|这个|垃圾|桌上|那张|这张|伸手|东西|那只|那枚|转身|走到|我的|你的|一张|放下|回头|对面|拿起|角落)/g;

// Intent is not disposal. Scope it to the predicate so that
// “我想了想，还是把它撕掉了” keeps the completed action.
function proposed(sentence: string, index: number) {
  return /(?:(?<![梦理幻感])想(?!了想|好|通|起|到|明白)|考虑|打算|恨不得|正要|不忍|舍不得|差一点)(?:要|过|过要)?(?:亲自|亲手|立刻|直接|偷偷|干脆)?(?:[把将][^，,；。！?？]{1,16})?$/.test(
    sentence.slice(0, index)
  );
}

// “钥匙还你。” can close a loan even if the item is set down
// between the two of them. Pair the utterance with the visible action.
// This is evidence for the writer, not an item spawned in the backpack.
function handback(t: Turn) {
  if (t.remote || !/还(?:给)?你/.test(t.scene.line)) return;
  for (const words of statements(t.scene.line)) {
    const name = words.match(/^([^。！？?，,]{1,18}?)还(?:给)?你(?:了)?[。！!]?$/u)?.[1];
    if (
      !name ||
      unreal.test(words) ||
      /明早|明晚|改天|回头|过会|晚点|迟点|以后|再还|先不|还没|等|想|能|会|[了再]就/.test(words)
    )
      continue;
    const object = name.replace(/^(?:我|把|将|这|那|你的|借的|先|就)+/, '');
    if (!object) continue;
    const terms = grams(object);
    // A colloquial noun can add 子 to the head of a longer compound.
    // Only use that shorter stem inside this same witnessed gesture.
    const stem = object.length === 2 && object.endsWith('子') ? object[0] : object;
    const gesture = statements(t.scene.action)
      .flatMap((v) => v.split(/[，,；;]/))
      .find(
        (x) =>
          !unreal.test(x) &&
          !/要把|收回|拿回|没接|没收|退回|别过|藏回/.test(x) &&
          /[递交搁摆放顿塞推拍摊送还][了回在上到下给进入来向过]/.test(x) &&
          (x.includes(stem) || [...terms].some((w) => x.includes(w)))
      );
    if (gesture) return { words, gesture, object, stem };
  }
}

/** Keep dated evidence beside the starting relationship. Do not delete
 * a player's authored premise or infer repayment of any later loans. */
export function openingRelation(s: Save) {
  const start = s.book.relation;
  if (!/欠|借|代管|保管/.test(start)) return start;
  const hidden = hiddenSources(s);
  const terms = grams(start);
  const paid = s.turns
    .flatMap((t) => {
      if (hidden.has(t.id)) return [];
      const back = handback(t);
      // Overlapping character names and locations say nothing about which
      // loan was closed. Require the object itself in the original premise.
      if (!back || !(start.includes(back.stem) || [...terms].some((w) => back.object.includes(w)))) return [];
      return ['第' + t.day + '天，现场「' + back.gesture + '」，' + s.book.name + '说「' + back.words + '」'];
    })
    .slice(-3);
  return paid.length
    ? start + '（以上仅指开场。' + paid.join(' ') + '。已交还的旧物不再欠。新借用需要另一处原文。）'
    : start;
}

function events(s: Save) {
  const hidden = hiddenSources(s);
  return s.turns
    .filter((t) => !hidden.has(t.id))
    .flatMap((t) =>
      [
        [s.seed.player || '玩家', t.text],
        ['现场', t.scene.action],
        [s.book.name, t.scene.line],
      ].flatMap(([who, text]) =>
        statements(text).flatMap((sentence) => {
          if (who === s.book.name && sentence.includes('还你') && handback(t)?.words === sentence)
            return [{ id: t.id, day: t.day, who, part: sentence }];
          const ix = sentence.search(transfer);
          if (ix < 0 || proposed(sentence, ix) || unreal.test(sentence.slice(0, ix + 2))) return [];
          // The noun often lives in the previous clause, e.g. “她将信折好，
          // 寄给编辑。” Keep adjacent words, never splice a new quote.
          const part = sentence.slice(Math.max(0, ix - 80), ix + 60);
          return [{ id: t.id, day: t.day, who, part }];
        })
      )
    )
    .slice(-8);
}

export function objectHistory(s: Save) {
  const entries = events(s);
  const held = carried(s)
    .slice(-10)
    .map((i) => i.label);
  if (!entries.length && !held.length) return;
  return {
    玩家保管角色手里没有: held.length ? held : undefined,
    原话: entries.slice(-3).map((q) => [q.day, q.who, q.part]),
    用法: '只供核实去向。已送出、丢弃、用完或销毁的同一件东西不能再凭空拿来用。除非正文确有取回或替代，另选其他行动。',
  };
}

/** Only consult the reader if the new draft mentions a possible match.
 * Distinguish a memory, new object, return or different owner from use of
 * the lost one. Look through all intervening recoveries, including the
 * player's present action. No cached state to leak into another branch. */
export async function objectIssue(model: Model, s: Save, c: Command, p: Scene, signal?: AbortSignal) {
  const draft = [p.action, p.line].filter(Boolean);
  const tokens = (v: string) =>
    grams(
      v
        .replace(transfer, ' ')
        .replace(incidental, ' ')
        .replaceAll(s.book.name, ' ')
        .replaceAll(s.seed.player || '\0', ' ')
    );
  const here = tokens(draft.join(' '));
  const matched = events(s)
    .filter((q) => [...tokens(q.part)].some((w) => here.has(w)))
    .slice(-3);
  if (!matched.length) return '';
  const hidden = hiddenSources(s);
  const recent = s.turns
    .slice(s.turns.findIndex((t) => t.id === matched[0].id))
    .filter((t) => !hidden.has(t.id));
  const later = recent
    .flatMap((t) => [t.text, t.scene.action, t.scene.line].filter((v) => recovery.test(v)))
    .slice(-5);
  const proof = await model.ask<{
    source: string;
    item: string;
    use: string;
    result: 'same' | 'other' | 'memory' | 'returned' | 'unknown';
  }>(
    {
      name: 'object',
      temperature: 0.05,
      maxTokens: 155,
      instruction:
        '先找到旧记录和本幕都提到的物品，摘出本幕对它做了什么，最后核实去向。旧记录里若已丢弃、交给别人、用完或销毁，本幕却在未取回、没有替代物时继续实际操作那一件，选 same。当面已归还却又说仍欠着同一件也选 same。省略修饰词、物品换了用途、和另一个道具一起用，仍然是原物。不能假设取回或默认多出一件。旁白和角色对白中声称的实际使用都算。仅仅提起、回忆、遗憾或否认使用选 memory。有明确取回选 returned。原文明说新买、另有一件、不同物品或接收方使用才选 other。未处置、假设、指代不清选 unknown。',
      data: {
        角色: s.book.name,
        玩家: s.seed.player,
        之前的处置: matched.map((q, i) => ({
          编号: String(i + 1),
          日期: q.day,
          说话人: q.who,
          内容: q.part,
          有待核实的相同用词: [...tokens(q.part)].filter((w) => here.has(w)),
        })),
        此后与取回相关的原文: later,
        玩家刚刚做了什么: c.text,
        本幕: draft,
      },
      fields: {
        source: { one: ['0', ...matched.map((_, i) => String(i + 1))] },
        item: '逐字摘录旧记录里受处置的物品名，优先选择两处都出现的名词',
        use: '逐字摘出本幕中提及该物品的短句，包括动作和物品名。即使认为是另一件也要摘录。没有就留空',
        result: { one: ['same', 'other', 'memory', 'returned', 'unknown'] },
      },
    },
    signal
  );
  const past = matched[Number(proof.source) - 1];
  if (
    proof.result !== 'same' ||
    !past ||
    norm(proof.item).length < 2 ||
    !past.part.includes(proof.item) ||
    norm(proof.use).length < 3 ||
    !draft.some((x) => x.includes(proof.use))
  )
    return '';
  // Consuming the contents does not destroy a container mentioned
  // earlier in the sentence. Limit this to an explicit, different subject.
  const spent = past.part.match(/[，；]([^，。；]{2,20})耗尽/);
  if (spent && !spent[1].includes(proof.item) && !transfer.test(past.part.slice(0, spent.index))) return '';
  // A return is itself a transfer. Resolve a clear hand-back to this
  // character chronologically before accusing them of using a lost object.
  // A hypothetical, a different recipient or an earlier recovery won't do.
  const index = recent.findIndex((t) => t.id === past.id);
  const handsBack = (v: string) =>
    statements(v).some((sentence) => {
      const i = sentence.search(/还给|交还给?|归还给?|递还给?|送回给?/);
      if (i < 0 || proposed(sentence, i) || unreal.test(sentence.slice(0, i + 2)) || /[?？]/.test(sentence))
        return false;
      const recipient = sentence.slice(i).replace(/^(?:还给|交还给?|归还给?|递还给?|送回给?)了?/, '');
      return (
        (recipient.startsWith(s.book.name) || /^[她他](?:[，。！、,!.；\s]|$)/.test(recipient)) &&
        [...tokens(proof.item)].some((w) => sentence.includes(w))
      );
    });
  if (recent.slice(index).some((t) => handsBack(t.text) || handsBack(t.scene.action)) || handsBack(c.text))
    return '';
  return (
    '这件东西已不在原主手里。此前的实际去向是「' +
    past.part +
    '」。不要倒带，也别凭空取回。现在用一个不用旧物的选择回应。'
  );
}
