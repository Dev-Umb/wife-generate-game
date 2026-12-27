import { grams, hiddenSources, statements } from './memory.ts';
import { castName } from './voices.ts';
import { dueDay } from './timeline.ts';
import type { Command, Save, Scene, Turn } from './types.ts';

export interface Obligation {
  ids: string[];
  quotes: string[];
  context: Record<string, unknown>;
  participant?: string;
  scope?: string;
}

const medium =
  /刊登|公开|发表|出版|印刷|印出来|用在|封面|照片|肖像|画像|录音|影像|拍摄|录下|转发|发给|出售|展览|展出|传播|上架|转载|卖给|让别人|别人看|授权/;
const scopeQuery =
  /范围|说好的|说过的|答应过|当时.{0,9}(?:同意|答应|允许)|同意过|约好|当初|许可过|只限|允许过|授权过|哪一步|到哪.{0,3}为止/;
const permission = /愿意|准许|可以|同意|允许|没问题|答应|不行|不准|别用|不要|不许|行啊|也行|只能|仅限|没意见/;
const revised =
  /反悔|撤销|收回|撤回|改主意|改口|不再|取消|作废|不许再|别再|现在可以|这次可以|现在也行|不同意了/;
const restriction = /(?:仅限于?|只有|只许|只能|只准|只画|只拍|只用)([^，。！？“”\n]{2,10})/;
const label = (t: Turn) => [t.day, t.remote ? '传讯' : t.location, t.text, t.scene.line];

/** Answers like “愿意” do not define their own scope. Reopen the
 * question and the answer together. Never turn a question into consent
 * or infer an old permission from what the caller asks for today. */
function usage(turns: Turn[], query: string): Obligation | undefined {
  if (!scopeQuery.test(query) || !medium.test(query)) return;
  const terms = [...grams(query)].filter(
    (w) => !/我们|同意|愿意|别人|当时|说好|范围|那个|可以|你|我的|哪儿|能不|不能/.test(w)
  );
  const candidates = turns
    .flatMap((t) => {
      const pair = t.text + ' ' + t.scene.line;
      if (
        !medium.test(pair) ||
        !/[？?]|可不可以|能不能|行不行|准不准|愿不愿/.test(t.text) ||
        !statements(t.scene.line).some((line) => permission.test(line))
      )
        return [];
      const words = grams(pair);
      const place = !t.remote && t.location.length >= 2 && query.includes(t.location.slice(-2));
      const score = terms.filter((w) => words.has(w)).length + (place ? 4 : 0);
      return score ? [{ t, score, words }] : [];
    })
    .sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best || candidates[1]?.score === best.score) return;
  const { t, words } = best;
  // A later withdrawal can refer to the same work by name or simply
  // say “我改主意了”. Include the latter only for an unambiguous topic.
  const after = turns
    .slice(turns.indexOf(t) + 1)
    .filter((other) => {
      const line = other.scene.line;
      if (!revised.test(line) && !(permission.test(line) && medium.test(line))) return false;
      return (
        (candidates.length === 1 && revised.test(line) && !medium.test(line)) ||
        [...grams(other.text + ' ' + line)].some(
          (w) => words.has(w) && !/我|你|同意|可以|愿意|答应|当时/.test(w)
        )
      );
    })
    .slice(-3);
  const refs = [t, ...after];
  return {
    ids: refs.map((r) => 'scene:' + r.id),
    quotes: refs.flatMap((r) => [r.text, r.scene.line]).filter(Boolean),
    scope: restriction.exec(t.text + ' ' + t.scene.line)?.[1],
    context: {
      原始询问与本人回答: label(t),
      此后可能有变的原话: after.length ? after.map(label) : undefined,
      边界: '每行依次为日期、地点、玩家原话、你的回答。先说清当时针对什么内容、用途和对象答应或拒绝了什么，保留原有的限定词，再点明这次新提的部分。对方的问题本身不算同意。不得把新的提议算进原约定，有后续变更须区分前后。',
    },
  };
}

// An ordinal plus a classifier is more selective than a shared noun.
// “最后这班” and “最后一班” compete, “倒数第二班” is a different slot.
const slot = (text: string) =>
  Array.from(
    text.matchAll(
      /(最后|(?:倒数)?第[一二三四五六七八九十\d]+)(?:的|这|那|一)?(支|首|场|班|局|轮|次|趟|曲|段|站|幕|天|夜|晚|节|桌|棒|页|张|名额)/g
    ),
    (m) => m[1] + m[2]
  );
const commitment = /答应|约好|约了|承诺|说好|留给|已经约|说定了|得陪|分给|条件是|要陪/;
const release = /作废|取消|不来了|不去了|没空|不必|不用|改到|改期|推掉|失约|另约|爽约|解约|改天|让给|放弃/;
function appointment(s: Save, turns: Turn[], query: string): Obligation | undefined {
  const wanted = slot(query);
  if (!wanted.length || !/[?？]|要不|请你|和我|跟我|陪我|给我|一起|让我|邀/.test(query)) return;
  const when = dueDay(query, s.day) ?? s.day;
  const actors = s.book.cast
    .map(castName)
    .filter((n) => n.length >= 2 && n !== s.seed.player && n !== s.book.name);
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    for (const q of statements(t.scene.line)) {
      if (
        dueDay(q, t.day) !== when ||
        !commitment.test(q) ||
        /没(?:有)?(?:答应|约)|不答应|要是|假如|如果/.test(q)
      )
        continue;
      const key = slot(q).find((k) => wanted.includes(k));
      const participant = actors.find((name) => q.includes(name));
      if (!key || !participant) continue;
      const changed = turns
        .slice(i + 1)
        .some((r) =>
          [r.scene.action, r.scene.line]
            .flatMap(statements)
            .some(
              (v) =>
                release.test(v) &&
                (slot(v).includes(key) || (v.includes(participant) && !slot(v).length)) &&
                (dueDay(v, r.day) ?? when) === when
            )
        );
      if (changed || s.threads.some((a) => a.source === t.id && a.state === 'cancelled')) continue;
      return {
        ids: ['scene:' + t.id],
        quotes: [q],
        participant,
        context: {
          你的原话: q,
          说话日: t.day,
          约定日: when,
          现在第几日: s.day,
          另一位当事人: participant,
          选择: '玩家在问同一时段。让玩家知道你和谁已有约。可以守约、婉拒、另约或主动改变安排并承担代价。不能当作没有约定、假称对方取消或悄悄爽约。',
        },
      };
    }
  }
}

/** These are decisions the character made in front of the player, not
 * player-authored limits or a third party's offscreen private schedule. */
export function obligation(s: Save, c: Command) {
  if (c.kind !== 'talk' || (!scopeQuery.test(c.text) && !slot(c.text).length)) return;
  const hidden = hiddenSources(s);
  const turns = s.turns.filter((t) => !hidden.has(t.id));
  return usage(turns, c.text) ?? appointment(s, turns, c.text);
}

export function obligationIssue(record: Obligation, p: Scene) {
  if (record.participant && !p.line.includes(record.participant))
    return '这段时间已经约了「' + record.participant + '」。让玩家知道原本和谁有约，再说你的决定。';
  if (record.scope && ![...grams(record.scope)].some((w) => p.line.includes(w)))
    return '先明确当时答应或拒绝的内容和范围，保留原话中的「' + record.scope + '」，再谈这次新提的条件。';
  return '';
}
