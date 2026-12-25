import { hiddenSources, norm, isMuted } from './memory.ts';
import { disputesScene } from './testimony.ts';
import type { Save, Turn, Command, Scene } from './types.ts';

type Item = Save['items'][number];
const speech = /[“「『"]([^”」』"\n]*)[”」』"]/gu;
const hypothetical =
  /如果|要是|万一|假如|想象|明天|希望|打算|打趣|准备|想要|试图|差点|要不要|拒绝|想把|本来|本想|似乎|回忆|仿佛|没有|没把|未把|尚未|还没|不能|不会|不要|并未|不肯|不愿|没能|别把|没递|没给|没交|不把|不想|[？?]/;
const handed =
  /(?:递|交|送|还|塞|留|转交|递还|归还)给(?:了)?你(?!的(?:朋友|家人|亲戚)|[爸妈姐哥弟妹家们])|(?:递|交|送|塞|放|推|搁|丢|揣|滑|落|倒)(?:到|进|入)(?:了)?你(?:的)?(?:掌心|手心|手中|手里|怀里|口袋|衣袋|背包|书包|提包|包里)|给了你(?![爸妈姐哥弟妹家们])|你(?:接过|收下|拿到|捡起)(?:了)?/;
const part =
  /(?:手掌|指尖|手指|胳膊|肩膀|下巴|脸颊|手腕|拳头|目光|脑袋|眼神|微笑|呼吸|影子|声音|笑容|回答|消息|眼色|眼光|拥抱|吻|耳语|名字|手背|手心|掌心|手里|手中|自己)$/;
const refused = /没(?:有)?(?:接|收|拿)|拒绝(?:了)?(?:接|收|拿)|又(?:将|把)?.{0,10}(?:收回|抽回)|推了?回去/;

function gift(s: Save, scene: Scene) {
  const player = s.seed.player;
  const action = scene.action.replace(speech, ' ');
  const words =
    player && player !== '我' && player !== s.book.name ? action.replaceAll(player, '你') : action;
  if (refused.test(words)) return '';
  for (const sentence of words.split(/[。！；\n]/)) {
    const marker = handed.exec(sentence);
    if (!marker || hypothetical.test(sentence)) continue;
    const before = sentence.slice(0, marker.index).split(/[，,]/).at(-1)!;
    const after = sentence.slice(marker.index + marker[0].length).split(/[，,]/)[0];
    const nominal =
      before.match(/(?:把|将)([^把将]{2,20}?)(?:轻轻|小心地|一把|直接|悄悄|重新|用力)?$/u)?.[1] || after;
    const noun = nominal.replace(
      /^(?:了|那|这|另|一|一小|一大){0,2}(?:枚|颗|张|件|封|杯|把|块|条|串|本|只|支|份|个|盒|袋|瓶|碗|束|朵)?/u,
      ''
    );
    if (!noun || part.test(noun) || /^(?:的|看|瞧|一眼|你|他|她|我|了)/.test(noun)) continue;
    // The field is a hint, never authority to spawn an unrelated prop.
    const label = [
      scene.item,
      ...scene.cues.filter((v) => v.length >= 2).sort((a, b) => b.length - a.length),
    ].find((v) => v && v.length <= 25 && !part.test(v) && noun.endsWith(v));
    if (label) return label;
    // A literal 把/将 construction has an unambiguous object even when the
    // model omitted the item field. Avoid inferring one from generic verbs.
    if (
      /(?:把|将)/.test(before) &&
      /^[\p{L}\p{N}·]{2,10}$/u.test(noun) &&
      !/轻轻|重重|紧紧|手上|手里|对着|面前|胸口|塞进|口袋|一边/.test(noun)
    )
      return noun;
  }
  return '';
}

function transfers(s: Save, words: string, label: string, backOnly = false) {
  return words
    .replace(speech, (_, line: string) => {
      // A spoken correction can explicitly report an already completed
      // return. Ordinary dialogue (including promises) does not move a prop.
      if (!line.includes(label) || hypothetical.test(line)) return ' ';
      const phrase = line.replace(label, '#');
      return /(?:我把|#)(?:早就|早|已经|刚刚|刚才)(?:把#)?(?:还|交还|归还|退还)给|#我(?:早就|早|已经)(?:还|交还|退还)给/.test(
        phrase
      )
        ? '。' + line + '。'
        : ' ';
    })
    .split(/[。！，,；\n]/)
    .some((part) => {
      if (
        !part.includes(label) ||
        hypothetical.test(part) ||
        /^(?:她|他|你|他们|她们)/.test(part) ||
        part.startsWith(s.book.name) ||
        /另一|新买|备用|第二|还在|曾经|昨天|上次|难道|记得|没还|未还|不还|别还|没归还|不归还|没退还|没交还|没把|未曾|打算|还要|要还|才会/.test(
          part
        )
      )
        return false;
      const phrase = part.replace(label, '#');
      const to = phrase.match(
        /#(?:我)?(?:早就|早|已经|刚刚|刚才|又|轻轻|小心地|亲手|直接|就)?(?:交还|送还|退还|归还|递还|还|递|交|送|塞|放|留|转交)(?:回给|还给|回|给|到|进|入)了?(.+)|(?:交还|递还|归还|还|递|交|送|塞|放|留)(?:给|到|进)了?(.{1,12}?)的?(?:那|这|一)?[颗枚张件个把本封]?#/
      );
      if (to) {
        const recipient = to[1] || to[2];
        return backOnly
          ? [s.book.name, '你', '她', '他'].some(
              (w) =>
                recipient === w ||
                (recipient.startsWith(w) &&
                  /^(?:的)?(?:手中|掌心|手里|手心|怀里|口袋)/.test(recipient.slice(w.length)))
            )
          : !/^(?:我|自己|家|包里|口袋|手里|身上|原处|原位)/.test(recipient);
      }
      return (
        !backOnly &&
        /#(?:扔掉|丢掉|烧掉|吃完|喝完|用完|卖掉|扔进|寄出|销毁|归还|还了|退还)|(?:扔掉|丢掉|烧掉|吃完|喝完|用完|卖掉|寄出|销毁|交还|送还|归还|退还|还了)了?(?:那|这)?[颗枚张件个把本封]?#/.test(
          phrase
        )
      );
    });
}

// Both the player's completed action and the character's reaction happen
// inside a single turn. A hand-off to this character can be reciprocated.
// A return to somebody else cannot turn into a new gift in the same breath.
function unavailable(s: Save, text: string, label: string, action: string) {
  if (!label || !transfers(s, text, label) || transfers(s, text, label, true)) return false;
  const use = action.replace(label, '#');
  return (
    !/(?:另一|新的|第二|新买|备用|另借|重新借|又借|取回|拿回|要回|捡回|赎回)[^。！？]{0,12}#/.test(use) &&
    !/(?:取回|拿回|要回|捡回|又借|重新借|赎回)[^，。！？]{0,8}#/.test(text.replaceAll(label, '#'))
  );
}

/** Replaying the ledger makes a return reversible on a fork and keeps the
 * illustration with the original receipt. Hidden turns never update her view. */
export function carried(s: Save, view: 'player' | 'character' = 'character') {
  if (!s.items.length) return [];
  const hidden = view === 'character' ? hiddenSources(s) : new Set<string>();
  const byId = new Map(s.items.map((item) => [item.id, item]));
  const held = new Map(s.items.filter((i) => i.day === 0).map((i) => [norm(i.label), i]));
  for (const t of s.turns) {
    if (hidden.has(t.id)) continue;
    if (t.text && !refused.test(t.scene.action))
      for (const [label, i] of held) if (transfers(s, t.text, i.label)) held.delete(label);
    const item = byId.get(t.id);
    if (item && !unavailable(s, t.text, item.label, t.scene.action)) held.set(norm(item.label), item);
  }
  return [...held.values()];
}

export function receive(s: Save, t: Turn) {
  if (t.remote) return '';
  const label = gift(s, t.scene);
  if (
    !label ||
    unavailable(s, t.text, label, t.scene.action) ||
    carried(s, 'player').some((i) => norm(i.label) === norm(label))
  )
    return '';
  s.items.push({ id: t.id, label, day: t.day });
  return label;
}

/** Older archives can have a handover in the prose without its inventory
 * field. Restore the receipt, leaving every original line untouched. */
export function recoverReceipts(s: Save) {
  const recorded = new Set(s.items.map((i) => i.id));
  for (const t of s.turns) {
    if (t.remote || recorded.has(t.id) || !/(?:交|塞|递|送|放|还|接过|收下)/.test(t.scene.action)) continue;
    const label = gift(s, t.scene);
    if (label && !unavailable(s, t.text, label, t.scene.action))
      s.items.push({ id: t.id, label, day: t.day });
  }
  return s;
}

export function custodyConflict(s: Save, c: Command, p: Scene) {
  for (const item of carried(s)) {
    if (!p.action.includes(item.label) || transfers(s, c.text, item.label, true)) continue;
    const clauses = p.action.replace(speech, ' ').split(/[。！；，,\n]/);
    for (const clause of clauses) {
      if (
        !clause.includes(item.label) ||
        hypothetical.test(clause) ||
        /另一|新的|第二|仿制|复制|备用|照片|图案|画着|画中|影子|倒影|指着|指了指|不再|没再|空了/.test(clause)
      )
        continue;
      if ((s.seed.player && clause.includes(s.seed.player)) || /你的?|玩家/.test(clause)) continue;
      const phrase = clause.replace(item.label, '#');
      if (
        /(?:掏出|取出|举起|抱紧|握紧|攥着|捧着|手里|掌心|握着|从口袋里拿出|把|将|递出|交出|攥紧|塞回|揣着|掂着|晃了晃)[^#]{0,8}#|#(?:正|还|就|又)?在她(?:的)?(?:掌心|手里|手中|口袋|怀里)/.test(
          phrase
        )
      )
        return item;
    }
  }
}
// Conflicts may be present in old saves. Resolve them from the actual
// receipt, never by treating a mistaken shot as a second acquisition.
export function disputedItem(s: Save, c: Command) {
  if (c.kind !== 'talk' || !disputesScene(c.text)) return;
  const last = s.turns.at(-1);
  if (!last || isMuted(s, last.id)) return;
  const held = custodyConflict(s, c, last.scene);
  if (!held || !c.text.includes(held.label)) return;
  const receipt = s.turns.find((t) => t.id === held.id && !isMuted(s, t.id));
  if (receipt) return { last, held, receipt };
}
export function acknowledgesCustody(line: string) {
  return (
    /(?:在你(?:的)?(?:手|那|这|兜|怀|掌|口袋|包)|你(?:的)?手[中里上]|给你了|归你|交给你|你拿着|你保管|你收着|你那[个颗张枚件]|只[有剩]一|就一|是我.{0,5}(?:记错|看错|弄错|搞错|糊涂))/.test(
      line
    ) &&
    !/没给|不在你|不归|没交|不算|还给我|拿回来|备用|捡[了到回]|[又新]买|复制|替补|仿制|那次|上次/.test(
      line
    ) &&
    !/(?:另[外一]|第二|还有[一两]|一共两)/.test(
      line.replace(
        /(?:没(?:有)?|哪(?:来|有)|哪儿来|不存在|不是|不可能有)(?:什么|的)?(?:另[一外]|第二|两)/g,
        ''
      )
    )
  );
}
export function custodyIssue(s: Save, c: Command, p: Scene) {
  const label = gift(s, p);
  if (unavailable(s, c.text, label, p.action))
    return (
      '「' +
      label +
      '」已经在玩家刚才的行动里离手，角色没有取得它。不要再交还、转赠或制造替代品，直接回应玩家的新请求。'
    );
  if (disputedItem(s, c) && (p.action || !acknowledgesCustody(p.line)))
    return '纠正交接错误。只需明确说出物件在对方手里，承认疏忽。不能虚构另一件物品或补编来历和动作。';
  const item = custodyConflict(s, c, p);
  return item
    ? '「' + item.label + '」已交给玩家保管，角色手中没有。别凭空拿出或再交一份，改用不依赖它的行动。'
    : '';
}
