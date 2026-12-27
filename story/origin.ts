import type { Save, Turn } from './types.ts';
import { grams, statements } from './words.ts';

export const unreal =
  /要是|如果|万一|假如|尚未|没有|还没|别再|别.{0,4}(?:交|送|还|吃|扔|喝|撕|丢|寄|删|卖)|不(?:能|该|要|会|许|准|可|想|肯|舍得|打算)|没能|没[交送还吃扔喝撕丢寄删卖]|想要|打算|等到|舍不得|差点|我会|要不|准备|会不会|明天|下次|记得|建议|之前/;
// “钥匙还你。” can close a loan even if the item is set down
// between the two of them. Pair the utterance with the visible action.
// This is evidence for the writer, not an item spawned in the backpack.
export function handback(t: Turn) {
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

const changed =
  /收回|搬到|放在|移到|摆在|送给|交给|拿走|递给|寄出|交还|归还|还给|用完|丢掉|卖掉|扔掉|已经|完成|取消|结束|改成|决定|改口|告诉你|公开|发现|看见/;
const reveal = /告诉你|跟你说|我承认|我坦白|其实我/;

/** Return a view over admissible evidence, not a destructive edit to an
 * initial memory. A branch, or withdrawing a source, changes this view.
 * A related passage is weaker than proof that a loan ended. */
export function originUpdate(s: Save, hidden: Set<string>, secret: string) {
  let update: { id: string; day: number; quote: string } | undefined;
  if (!secret) return {};
  const distinctive = grams(
    [s.book.name, s.seed.player].filter(Boolean).reduce((v, name) => v.replaceAll(name, ' '), secret),
    3
  );
  const loan = /欠|借|代管|没还|未还|忘了带|没能还|尚未归还|替.+保管/.test(secret);
  const privateFact = /只有.{0,5}知道|从没说|没告诉|没对.{0,5}说过|没跟.{0,5}提过|一直瞒/.test(secret);
  for (const t of s.turns) {
    if (hidden.has(t.id)) continue;
    if (loan) {
      const back = handback(t);
      if (
        back &&
        (secret.includes(back.object) ||
          (secret.includes(back.stem) &&
            [...grams(back.gesture)].some((w) => w.includes(back.stem) && secret.includes(w))))
      )
        return { supersededBy: t.id };
    }
    for (const words of [t.remote ? '' : t.scene.action, t.scene.line]) {
      if (!changed.test(words) && !(privateFact && reveal.test(words))) continue;
      for (const sentence of statements(words)) {
        if (
          unreal.test(sentence) ||
          /准备|也许|差点|好像|曾经|可能|计划|明晚|听说|猜测|仿佛|打算/.test(sentence)
        )
          continue;
        const overlap = [...grams(sentence, 3)].filter((w) => distinctive.has(w));
        if (!overlap.length) continue;
        if (privateFact && words === t.scene.line && reveal.test(sentence) && overlap.length >= 2)
          return { supersededBy: t.id };
        if (!changed.test(sentence)) continue;
        if (
          loan &&
          !t.remote &&
          words === t.scene.action &&
          /交还给你|归还给你|还给了?你|还到了?你/.test(sentence)
        )
          return { supersededBy: t.id };
        update = { id: t.id, day: t.day, quote: sentence };
      }
    }
  }
  return { update };
}
