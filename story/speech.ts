import type { Command, Save, Scene } from './types.ts';
import type { Model } from './model.ts';

/** Do this before checking the prose and deriving any facts, so a stage
 * direction is never attributed to the speaker in their memories. */
export function separateSpeech(s: Save, p: Scene) {
  // Some models print a speaker label even though the UI already has one.
  // Only remove an exact name followed by a colon, never a name in dialogue.
  let raw = p.line.trim();
  if (s.book.name && raw.startsWith(s.book.name) && /^\s*[：:]/.test(raw.slice(s.book.name.length)))
    raw = raw.slice(s.book.name.length).replace(/^\s*[：:]\s*/, '');
  const quote = /^[“「"]([^”」"\n]+[。？！!?…])[”」"]\s*(.+)$/u.exec(raw);
  const actor = quote && [s.book.name, '她', '他'].filter(Boolean).find((name) => quote[2].startsWith(name));
  if (
    quote &&
    actor &&
    /^(?:又|随即|一边|轻轻|伸手|说完|说着|站|走|把|将|转|看|盯|抬|拿|放|笑|说|摇|低|推|抱|停|攥|抿|掏|挪|坐|收|咬|踢|靠|拉|举|跑|往|向)/.test(
      quote[2].slice(actor.length)
    )
  ) {
    if (s.remote || /[“「”」"]/.test(quote[2]))
      return '对白里夹进了旁白。只写真正对玩家说的一句，不要替听众写回应。';
    p.action = [p.action, quote[2]]
      .filter(Boolean)
      .join(p.action && !/[。？！!?…]$/.test(p.action) ? '。' : '');
    p.line = quote[1];
  } else p.line = raw.replace(/^[「“"]([^”」"\n]+)[」”"]$/u, '$1');
  // An impersonal description of a sound is a stage direction, not a
  // reply to the player. Do not file it as the speaker's words.
  if (
    !/[我你咱您？！?!]|听见|听到|说过|好像|是不是|难道|像是/.test(p.line) &&
    /(?:蹭过|擦过|摩擦|碰撞|掠过|碰到|落地|划过|撞上).{0,16}(?:发出|响起|传来|响了).{0,12}(?:声|响)/.test(
      p.line
    )
  )
    return '对白写成了环境音。让角色亲口回答玩家的问题。';
  if (
    p.line.length >= 3 &&
    [...p.action.matchAll(/[“‘「『"]([^”’」』"\n]+)[”’」』"]/gu)].some((m) => m[1] === p.line)
  )
    return '现场重复了对白。人说的话只写入对白，动作不要再配一次台词。';
  return '';
}

export function closingOffer(c: Command) {
  return (
    c.kind === 'resolve' &&
    /能不能|可不可以|愿不愿意|要不要|好吗|好不好|行吗|一起.{0,18}[吧吗？?]|陪我.{0,18}[吧吗？?]|和我.{0,18}[吧吗？?]|愿意.{0,18}[吗？?]/.test(
      c.text
    )
  );
}

/** People can say no. A gesture, counterproposal or deliberate refusal to
 * answer counts too. Only reject a final scene that changes the subject. */
export async function offerIssue(model: Model, c: Command, p: Scene, signal?: AbortSignal) {
  if (!closingOffer(c)) return '';
  const reply = await model.ask<{
    subject: string;
    response: 'accept' | 'decline' | 'counter' | 'reluctant' | 'ignored';
  }>(
    {
      name: 'invitation',
      temperature: 0.1,
      maxTokens: 100,
      instruction:
        '从玩家的话里摘出他在邀请或请求对方做什么。再读回答。答应、用动作回应、拒绝、改约或明确不愿作答都可以。只有完全没有理睬这件事，自顾自说了别的内容，才算 ignored。没有真实邀请，subject 留空。',
      data: { 玩家最后的选择: c.text, 她的动作: p.action, 她的回答: p.line },
      fields: {
        subject: '从玩家的话摘出邀约原文，没邀请就留空',
        response: { one: ['accept', 'decline', 'counter', 'reluctant', 'ignored'] },
      },
    },
    signal
  );
  if (reply.response === 'ignored' && reply.subject.length >= 2 && c.text.includes(reply.subject))
    return '玩家问的是「' + reply.subject + '」。请让她明确接受、拒绝、改约或坦白还没想好。不要岔开话题。';
  return '';
}
