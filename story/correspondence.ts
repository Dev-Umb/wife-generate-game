import { grams, hiddenSources, norm, statements } from './memory.ts';
import type { Command, Save, Scene } from './types.ts';

// Trace a named work or an exchange through its original sentences.
// "I drafted it", "I sent it" and "they accepted it" are different events.
// A day summary, intent, player question or suggestion cannot establish any of them.
const sent =
  /(?:发|寄|投|递|交|送|转交|寄送|提交|递交|投递|送交|交付|呈交)(?:给了|到了|出去[了啦]|出了|进了|上了|完了)|(?:递交|提交|投递|寄出|寄走|发出|送达|投出|交上|转交|送交|交付|呈交)了/;
const reversal = /撤回|撤销|取消|追回|收回|退回|退件|寄错|发错|重投|撤稿|改投|未送达|作废|寄丢/;
const result = /回信|回电|回音|答复|拒绝|签收|通过了|获准|入选|审核|录取|退稿|驳回|批复|回复了|回了信/;
const planned =
  /如果|假如|原本|本来|万一|准备|正要|计划|打算|假装|练习|没能|没(?:有)?(?:发|投|寄|递|交|送)|还没|希望|想要|等到|差点|是不是|听说|明天|就要|别发|没敢|不敢/;
const question =
  /提名|名字|怎么称呼|标题|叫什么|叫啥|题目|书名|片名|原名|回信|回音|回应|回话|进展|进度|下文|结果|消息|回复|答复|交了|寄了|发了|投了|送到|送去|投过|寄过|怎么样了|怎样了|办得如何|有信儿|有信了|动静|收到了|通过|回了吗|回了没|寄出去|发出去|交出去/;
const naming = /叫什么|叫啥|什么名|名字.{0,4}(?:来着|什么|还记得)|原名|题目是|书名是|片名是/;
const title = /《([^《》\n]{1,40})》/;
const generic =
  /我|你|她|他|了|的|过|有|不|是|吗|这|那|怎么|时候|记得|上次|之前|名字|原名|叫什|来着|昨天|回音|现在|以后|消息|答复|进展|进度|怎样|问问|事情|结果|当时|跟前|已经|标题|动静|回复|知道|看看|收到/;
type RecordLine = {
  id: string;
  day: number;
  speaker: string;
  quote: string;
  score: number;
  terms: string[];
  sent: boolean;
  work?: string;
};

export function correspondence(s: Save, c: Command) {
  if (c.kind !== 'talk' || !question.test(c.text) || !/[?？]|来着|记得|告诉我/.test(c.text)) return;
  const scenery = grams([s.seed.player, s.book.name, ...s.places].join(' '));
  const terms = [...grams(c.text)].filter((w) => !scenery.has(w) && !generic.test(w));
  if (!terms.length) return;
  const hidden = hiddenSources(s);
  const found: RecordLine[] = [];
  for (const t of s.turns) {
    if (hidden.has(t.id)) continue;
    const cues = grams(t.scene.cues.join(' '));
    for (const [speaker, body] of [
      ['现场', t.scene.action],
      [s.book.name, t.scene.line],
    ]) {
      for (const quote of statements(body)) {
        const work = title.exec(quote)?.[1];
        if (!sent.test(quote) && !work && !reversal.test(quote) && !result.test(quote)) continue;
        const words = grams(quote);
        const shared = terms.filter((k) => words.has(k));
        const indexed = shared.filter((k) => cues.has(k));
        if (!shared.length || (!indexed.length && shared.length < 2)) continue;
        // The same sentence can report two independent actions. A receipt
        // needs the subject and the handoff in the same clause.
        const delivered =
          !planned.test(quote) &&
          quote
            .split(/[，,；;]/)
            .some((part) => sent.test(part) && shared.some((word) => norm(part).includes(word)));
        if (!delivered && !work && !reversal.test(quote) && !result.test(quote)) continue;
        found.push({
          id: t.id,
          day: t.day,
          speaker,
          quote,
          terms: shared,
          score: shared.length + indexed.length,
          sent: delivered,
          work,
        });
      }
    }
  }
  if (!found.length) return;
  const strongest = found.reduce((a, b) => (a.score > b.score ? a : b));
  // Keep the name and newest steps of the same subject together. Hide
  // unrelated lines in those scenes (even when they caused topic fatigue).
  const chain = found.filter((p) => p.terms.some((word) => strongest.terms.includes(word)));
  const entries = chain.filter((p, i) => p === strongest || i >= chain.length - 3);
  const titles = [...new Set(entries.map((p) => p.work).filter(Boolean))];
  const required = naming.test(c.text) && titles.length === 1 ? titles[0] : undefined;
  const submission = entries
    .slice()
    .reverse()
    .find((e) => e.sent);
  const receipt =
    submission && !entries.slice(entries.indexOf(submission)).some((p) => reversal.test(p.quote))
      ? submission.quote
      : undefined;
  return {
    ids: [...new Set(entries.map((p) => 'scene:' + p.id))],
    quotes: entries.map((p) => p.quote),
    required,
    submission: receipt,
    context: {
      只看这件事的原文按发生顺序: entries.map((p) => [p.day, p.speaker, p.quote]),
      被问到的作品原名: required,
      已经递交的依据: receipt,
      规则: '尊重原文的作品、接收人和时间顺序。同一人的不同作品不能混用接收人或进度。明确做完的步骤已发生，没收到回应不等于没递交，递交也不等于获批。只回答已有事实，其余可以表示还不知道，回应邀请由角色自己决定。不要复演原文。',
    },
  };
}
export type Correspondence = ReturnType<typeof correspondence>;

// Only reject literal denials on this topic. Never manufacture good news
// or insist the character repeats a submission as their next action.
export function correspondenceIssue(trail: Correspondence, p: Scene) {
  if (!trail) return '';
  if (trail.required && !norm(p.line + ' ' + p.action).includes(norm(trail.required)))
    return '玩家问作品叫什么。引用原名《' + trail.required + '》，再接住玩家的话。';
  if (
    !trail.submission ||
    /另一|第二|再投|再交|再寄|再发|别的|下一|新版|当时还|之前还|那时还|撤回|重投|改投/.test(p.line)
  )
    return '';
  if (
    /(?:还没|尚未|没(?:有)?|并未|从未|根本没)(?:正式|来得及|敢|给.{1,9})?(?:投(?:稿|递|出|给|去|过|呢|[。，！…]|$)|寄(?:出|去|给|过|呢|[。，！…]|$)|交(?:上|给|出去|过|呢|[。，！…]|$)|提交|递交|送出|发(?:出|给|过|呢|[。，！…]|$))/.test(
      p.line
    ) ||
    /(?:我|明天|打算|准备|稍后|一会儿)(?:会|要|自己|亲自|来|去|就){1,4}(?:投(?:稿|递|出去|给|[，。！…]|$)|递交|提交|寄出|交上去)/.test(
      p.line
    )
  )
    return '不得否认已经发生的步骤。原文「' + trail.submission + '」。只说之后有无进一步的消息。';
  return '';
}
