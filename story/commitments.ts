import { declarativeText, grams, isMuted, norm, statements } from './memory.ts';
import type { Command, Save, Thread } from './types.ts';
import type { Model } from './model.ts';
import { meetingCancellation } from './meetings.ts';

const cancellation = /取消|撤销|撤回|作废|收回|不去|别再|不再|改成|改到|改期|算了|不想|不用|不要了|不约|改天/;
const media =
  /授权|公开|播出|节目|发表|展出|投稿|发布|外传|分享|传播|用于|转发|播放|发给别人|出售|售卖|卖(?:掉|给|有我|我|出去|这|那)|(?:别|许|同意|可以|拿去|允许|不要)卖/;
const withdraw =
  /撤(?:回|销)|收回|作废|禁止|不(?:得|能|允许|可以|准|同意|愿意)|(?:没|未)(?:有)?(?:同意|允许|授权)|别卖|别再|不要|不许|只能私下|仅供私下|只给你/;
const grant = /许可|授权|可以|允许|同意|准许/;
const question = /[?？]|能否|可不可以|有没有|要不要|(?:可以|行|好|么|是)吗|如果|假如|万一/;
const names = (text: string) => Array.from(text.matchAll(/[《「“]([^》」”\n]{1,40})[》」”]/g), (m) => m[1]);
function common(x: string, y: string) {
  const listed = names(x);
  if (listed.length) return listed.some((w) => y.includes(w));
  const a = grams(x.replace(cancellation, ''));
  for (const w of grams(y))
    if (
      a.has(w) &&
      !/公开|允许|不能|取消|同意|私下|撤回|不会|可以|以后|事情|计划|约定|授权|别再|不再|不用|改成/.test(w)
    )
      return true;
  return false;
}
function consent(s: string): Thread['kind'] {
  if (!media.test(s)) return undefined;
  if (withdraw.test(s)) return 'private';
  if (grant.test(s) && !/可以拒绝|可以不|不是允许|不是同意/.test(s)) return 'share';
}
/** Rebuild limits from the speaker's own words, including in saves created
 * before a particular kind of refusal was recognized. A later correction
 * only applies to the same act, object and audience. */
export function boundaries(s: Save) {
  // Fulfilling an errand never waives another boundary in that message.
  const revoked = new Set(
    s.threads
      .filter((t) => t.state !== 'open' && !(t.state === 'resolved' && t.resolution))
      .map((t) => t.source)
  );
  const quotes = s.turns.flatMap((t) => {
    if (isMuted(s, t.id) || revoked.has(t.id)) return [];
    return statements(t.text).filter(
      (q) =>
        /别碰|不能碰|不许|不要动|不能拿|未经|别动|禁止|没同意|不同意|未授权/.test(q) ||
        consent(q) === 'private'
    );
  });
  for (const t of s.threads)
    if (t.kind === 'private' && t.state === 'open' && !isMuted(s, t.source)) quotes.push(t.text);
  return [...new Set(quotes)].slice(-10);
}
/** Remember when a plan was cancelled or reopened so a branch can
 * recover its actual state before a later conversation. */
export function setAgreement(item: Thread, at: string, state: Thread['state'], resolution?: string) {
  item.changes = [
    ...(item.changes ?? []).filter((x) => x.at !== at),
    { at, state, ...(resolution ? { resolution } : {}) },
  ];
  item.state = state;
  if (resolution) item.resolution = resolution;
  else delete item.resolution;
}
export function rememberChange(s: Save, c: Command, toGuest = false) {
  const text = declarativeText(c.text);
  if (!text || question.test(text) || /别取消|不取消|没取消|没撤|不撤|不要撤|别撤|不作废/.test(text)) return;
  const privacy = consent(text);
  if (toGuest && !privacy) return;
  const open = s.threads.filter((t) => t.state === 'open' && !isMuted(s, t.source));
  if (privacy || cancellation.test(text)) {
    const opposite = privacy === 'private' ? 'share' : 'private';
    const possible = open.filter((t) =>
      privacy
        ? (t.kind ?? consent(t.text)) === opposite
        : !t.kind && meetingCancellation(s, t, text) !== false
    );
    const targets = possible.filter(
      (t) => common(text, t.text) || (!privacy && meetingCancellation(s, t, text) === true)
    );
    // An unqualified "cancel" is ambiguous if there are multiple open plans.
    if (targets.length === 1) setAgreement(targets[0], c.id, 'cancelled', text);
    else if (
      !targets.length &&
      possible.length === 1 &&
      /^(?:这次|那个|上次)?(?:取消|撤回授权|作废|不去了|算了)[吧了。！!]*$/.test(text)
    )
      setAgreement(possible[0], c.id, 'cancelled', text);
  }
  if (privacy && !open.some((t) => norm(t.text) === norm(text)))
    s.threads.push({ id: c.id, text, day: s.day, source: c.id, state: 'open', kind: privacy });
}
export function recordAgreement(s: Save, c: Command, agreement: string, cancelled: string) {
  const text = declarativeText(c.text);
  if (!text || question.test(text)) return;
  const previous = s.threads.find((t) => t.text === cancelled && t.state === 'open' && t.id !== c.id);
  if (
    previous &&
    meetingCancellation(s, previous, text) !== false &&
    cancellation.test(text) &&
    !/别取消|不取消|没取消|不撤|别撤|不要撤/.test(text) &&
    (common(text, previous.text) || s.threads.filter((t) => t.state === 'open').length === 1)
  )
    setAgreement(previous, c.id, 'cancelled', text);
  if (!agreement)
    agreement =
      statements(c.text).find((x) => /说定了|我保证|我答应|我承诺|约好|一言为定|我们约在/.test(x)) ?? '';
  if (
    agreement.length >= 3 &&
    text.includes(agreement) &&
    c.text.includes(agreement) &&
    agreement !== cancelled &&
    !/^(?:取消|撤回|不去了|算了|作废)/.test(agreement) &&
    !s.threads.some((t) => t.id === c.id || (t.text === agreement && t.state === 'open'))
  )
    s.threads.push({ id: c.id, text: agreement, state: 'open', source: c.id, day: s.day });
}
/** An explicit question about future use is not itself a new permission.
 * Resolve a pronoun only if there is one identifiable piece of work.
 * The conversation may name a recording once, then refer to its contents. */
export function useQuestion(s: Save, c: Command) {
  if (
    c.kind !== 'talk' ||
    !/怎么用|如何(?:使用|处理)|拿来做|用在|用途|用来干|还能(?:不?能)?(?:播|放|卖|发)|能否(?:播|卖|公开)|可以(?:公开|播出|出售).{0,5}[吗？?]/.test(
      c.text
    )
  )
    return;
  const open = s.threads.filter((t) => t.state === 'open' && t.kind && !isMuted(s, t.source));
  if (!open.length) return;
  const named = names(c.text);
  const cues = [...grams(c.text)].filter(
    (w) =>
      !/交给|给你|那段|这段|刚刚|刚才|允许|怎么|记得|刚交|我的|可以|你还|给的|出来|接下|下来|以后|什么/.test(
        w
      )
  );
  const related = open.filter((t) => {
    const titles = names(t.text);
    if (named.length) return named.some((x) => t.text.includes(x));
    if (titles.some((x) => c.text.includes(x))) return true;
    if (cues.some((w) => t.text.includes(w))) return true;
    return (
      !!titles.length &&
      s.turns.some(
        (q) =>
          !isMuted(s, q.id) && titles.some((x) => q.text.includes(x)) && cues.some((w) => q.text.includes(w))
      )
    );
  });
  if (related.length === 1) return related[0];
}

export async function useReplyIssue(
  model: Model,
  question: string,
  scope: Thread,
  line: string,
  signal?: AbortSignal
) {
  const answer = await model.ask<{ words: string; reply: 'explained' | 'evaded' | 'violated' }>(
    {
      name: 'usage',
      temperature: 0.05,
      maxTokens: 100,
      instruction:
        '玩家问了作品以后怎么用。只读她的回答，摘出明确说明用途、受众或不使用的原话。说明了且在许可范围内选 explained。只说作品名称、收好了、改讲别的作品，没说用途或界限选 evaded。超出允许范围选 violated。玩家许可不等于要求她使用。',
      data: { 最新约定: scope.text, 玩家问: question, 她答: line },
      fields: {
        words: '只摘录她明确说怎么用或不用的原话，否则空。',
        reply: { one: ['explained', 'evaded', 'violated'] },
      },
    },
    signal
  );
  if (answer.reply === 'explained' && answer.words.length >= 2 && norm(line).includes(norm(answer.words)))
    return '';
  return (
    '正面回答这件作品的用途。除了名称也要明确说给谁听、看或不再使用。按这句约定回答，不要用别的作品岔开：' +
    scope.text
  );
}
export function violation(s: Save, prose: string) {
  for (const t of s.threads) {
    if (t.kind !== 'private' || t.state !== 'open' || isMuted(s, t.source)) continue;
    const subjects = names(t.text);
    if (!subjects.length) continue;
    for (const clause of prose.split(/[。！？；\n]+/)) {
      if (
        !subjects.some((w) => clause.includes(w)) ||
        /不|没有|撤|别|私下|删|取消|移出|禁止|停止|仅供|没再|从.+移除|下架/.test(clause)
      )
        continue;
      if (
        /公开|放上|已播|播出|推上|上架|上传|现场直播|送展|刊登|发布|转发|拖入.+(?:直播|播出|节目)|出售|售卖|卖给|卖掉|卖了|卖出|买走/.test(
          clause
        )
      )
        return '玩家已经收回这份内容的公开授权，不能公开。必须尊重最新限制';
    }
  }
  return '';
}
