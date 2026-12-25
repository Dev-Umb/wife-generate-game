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
  const self = [s.book.name, '她', '他'].find((name) => name && p.line.startsWith(name));
  if (
    self &&
    /^(?:的)?(?:指尖|目光|嘴角|眼底|视线|耳尖|睫毛|低下头|望着|看着|盯着|瞥了|抬起头|微微一笑)/.test(
      p.line.slice(self.length)
    ) &&
    (self === s.book.name ||
      /(?:嘴角|目光|视线|眼底|指尖).{0,10}(?:一抹|勾起|落在|掠过|扫过|微顿)/.test(p.line))
  )
    return '你把镜头动作写进了对白。请用第一人称说一句读者能听见的话，不写表情和动作。';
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

/** Before allowing the usual banter, distinguish an actual request for
 * help from a rhetorical question or an invitation to recall a fact. */
export function requestForHelp(c: Command) {
  if (
    c.kind !== 'talk' ||
    /原话|还记得|记不记得|以前说过|你猜|不需要|不用教|不用劝|不必安慰|不要鼓励|别教我|怎么.{1,8}就怎么|不管怎么|无论怎么/.test(
      c.text
    )
  )
    return;
  if (
    !/[?？]|吗|能不能|告诉我|求教|请教|指点|教教我|教我一招|说说|分享|鼓励我|安慰我|打打气|请你|可不可以|给我|一下吧/.test(
      c.text
    )
  )
    return;
  if (
    /(?:怎么|怎样|如何)(?:样|才能|才|能|去|开始|自己|慢慢)?(?:练|学|做|掌握|入门|克服|坚持|办到|做到|解决|避免|应付|对付|处理)|求教|请教|教教我|教我一招|指点一下|有什么.{0,10}(?:办法|诀窍|窍门|技巧|建议)|(?:告诉|分享|说|教|给).{0,28}(?:办法|做法|经验|窍门|诀窍|技巧|建议)/.test(
      c.text
    )
  )
    return 'method';
  if (
    /(?:能不能|请|能|给我|想听|可不可以|愿意|可以).{0,7}(?:鼓励|安慰|打气|打打气|加油)|(?:安慰|鼓励)我(?:一下|一句|几句|吧)/.test(
      c.text
    )
  )
    return 'comfort';
}
export function incompleteReply(c: Command, p: Scene) {
  if (!requestForHelp(c)) return '';
  return /(?:听(?:好|着|好了|吧)|听我说|记住了|我(?:就|这就)?告诉你|说给你听|你且听好|听清楚|我就说一次|好好听|竖起耳朵|认真点听)[了啊啦呀吧哦。！……\s]*$/.test(
    p.line
  )
    ? '还只有开场白。直接给出对方想听的那句话或明确谢绝，不要等玩家再追问。'
    : '';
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
