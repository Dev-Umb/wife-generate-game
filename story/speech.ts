import type { Command, Save, Scene } from './types.ts';
import type { Model } from './model.ts';
import { alternatePast } from './memory.ts';
import { asksAboutPlans } from './questions.ts';

/** Do this before checking the prose and deriving any facts, so a stage
 * direction is never attributed to the speaker in their memories. */
export function separateSpeech(s: Save, p: Scene) {
  // A model may wrap the visible stage direction in dialogue marks, or
  // accidentally put only its speaker label into the camera channel.
  const camera = p.action.trim().replace(/^[「“"]([^」”"]+)[」”"]$/u, '$1');
  if (camera === s.book.name) p.action = '';
  else if ([s.book.name, '他', '她', '它'].some((x) => x && camera.startsWith(x))) p.action = camera;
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
export function requestForHelp(c: Command): 'comfort' | 'method' | undefined {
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
/** A personal request can be the change that matters in this turn,
 * including the last one. Keep questions about existing facts and
 * invitations with their own evidence and consent checks. */
export function replyRequest(c: Command) {
  const help = requestForHelp(c);
  if (help) return { kind: help, words: c.text };
  if (!['talk', 'resolve'].includes(c.kind) || closingOffer(c) || directOffer(c)) return;
  const quotes = Array.from(c.text.matchAll(/[“「『"]([^”」』"\n]+)[”」』"]/gu), (x) => x[1]);
  const request = (quotes.length ? quotes : [c.text]).find(
    (x) =>
      /(?:我(?:今天|现在)?想听|我(?:要|需要)|请你|你(?:还)?欠我|给我|向我|跟我|对我|我要你).{0,9}(?:道歉|对不起)/.test(
        x
      ) &&
      !/不用|不必|不想|不要|你还记得|记不记得|谁说|没让|我(?:来|向你|给你|跟你)道歉|不是.{0,6}(?:道歉|对不起)/.test(
        x
      )
  );
  if (request) return { kind: 'repair' as const, words: request };
  if (c.kind !== 'talk') return;
  const tail = quotes.at(-1) || c.text;
  const turnBack = /(?:^|[。！…])((?:那|换)?你呢[，,。？?].{1,36}[？?])$/.exec(tail);
  const end = turnBack?.[1] || tail;
  if (asksAboutPlans(end)) return { kind: 'question' as const, words: end, forecast: true };
  if (alternatePast(tail) && /[?？]/.test(tail)) return { kind: 'question' as const, words: tail };
  if (
    !/[?？]/.test(end) ||
    /记得|来着|之前|上次|当时|以前|那天|原文|原话|怎么写|在哪儿写|说过|你猜|你还记不记/.test(end)
  )
    return;
  if (turnBack && tail.length > end.length) return { kind: 'question' as const, words: end };
  const recipient = end.match(
    /(?:^|[。！…])([^。！?？\n]{0,40}(?:递给|交给|送给|还给|付给|转交给|给了)谁[^。！?？\n]{0,6}[?？])$/
  )?.[1];
  if (recipient && !/应该|我该|以后|想要|打算|如果|假如|要是|明天|准备/.test(recipient))
    return { kind: 'question' as const, words: recipient, recipient: true };
  if (quotes.length < 2) return;
  if (
    !/下次|下回|再说|算了|先不|先别|回头|等会儿|没带|暂且|不用了|不提|不聊|猜错|说错|猜对|说好了/.test(
      quotes.slice(0, -1).join(' ')
    )
  )
    return;
  return { kind: 'question' as const, words: end };
}

export function replyDirection(request: NonNullable<ReturnType<typeof replyRequest>>) {
  switch (request.kind) {
    case 'repair':
      return '对方受到伤害，想听你道歉。用自己的话回应那份好意和刚才的伤害。你可以认错，也可以不认同并说明理由。不要反过来替对方道歉。不要顺带替人处理别的事，不把未来的计划当成现在。';
    case 'question':
      if ('forecast' in request && request.forecast)
        return '对方在问稍后有没有机会。根据现在的进展和实际条件，直接说可不可以或还没定，以及你的理由。没有定下的事不要代替别人承诺。现在没有跳到那个时间。';
      if ('recipient' in request && request.recipient)
        return '对方在核对刚才提及的交接。直接说清东西到底递给了谁，或说明此前只是玩笑、递错、没递成、没看清。分开传讯时不能真的递给对方。不知道就承认不清楚。别换成另一件东西或谁付的钱。';
      if (alternatePast(request.words))
        return '对方邀请你想象一段当年没有发生的人生。以“假如”“那样的话”或“也许”一类假设口吻说出具体画面。不能把它说成真实经历、约定或现在的行动。';
      return '对方已经搁下前一个话题，想听你回答最后的问题。直接说一个具体的内容或理由，可以明确拒答。不要再解释前半段的事。';
    case 'method':
      return '玩家认真向你请教。说一个你自己练习时具体怎么做、哪里有用或没用的细节。听清他想学的是什么。不要拿玩笑、态度、受伤的处理代替做法。尚未学会就如实说自己的尝试，不假装成功或冒充专家。';
    case 'comfort':
      return '对方想听一句鼓励。哪怕对方把自己的糗事说成是朋友的，也给他留个台阶。不要嘲笑、诅咒或威胁。';
  }
}
export function incompleteReply(c: Command, p: Scene) {
  const request = replyRequest(c);
  if (!request) return '';
  if (
    'recipient' in request &&
    request.recipient &&
    !/给|递|交|送|拿|接|收|错|谁|没人|没有|还没|没能|没看|没[人法]|不清|不知|没留意|玩笑|逗|说反|嘴快|不说|秘密|保密|手里/.test(
      p.line
    ) &&
    p.line.length > 12
  )
    return '别岔开。答出「给了谁」，或直接说明没有交接、不愿说或无法确认。';
  return /(?:听(?:好|着|好了|吧)|听我说|记住了|我(?:就|这就)?告诉你|说给你听|你且听好|听清楚|我就说一次|好好听|竖起耳朵|认真点听)[了啊啦呀吧哦。！……\s]*$/.test(
    p.line
  )
    ? '还只有开场白。直接给出对方想听的那句话或明确谢绝，不要等玩家再追问。'
    : '';
}
export function closingOffer(c: Command) {
  return (
    c.kind === 'resolve' &&
    /能不能|可不可以|愿不愿意|要不要|好吗|好不好|行吗|一起.{0,18}[吧吗？?]|陪我.{0,18}[吧吗？?]|和我.{0,18}[吧吗？?]|愿意.{0,18}[吗？?]|约会[吧吗？?]|(?:喜欢你|想.{0,4}[跟和与]你).{0,32}你呢[？?]/.test(
      c.text
    )
  );
}

export function directOffer(c: Command) {
  return (
    ['talk', 'advance', 'move'].includes(c.kind) &&
    !c.alone &&
    /(?:愿不愿意|愿意|可愿|想不想|要不要|能不能|可不可以|想|肯不肯)(?:意)?(?:和我|跟我|陪我|随我|一起|一块|约会)|(?:和我|跟我|陪我|随我|一起|一块).{0,15}(?:约会|去|来|吃|走|看|玩|回去|跳舞|兜风).{0,10}(?:好不好|好吗|行吗|[？?])|(?:约会|跟我去|一起去)[吗吧？?]|(?:换你|轮到你|这(?:回|次)你来)(?:来|给我|帮我|替我)[^。？！?!]{1,24}(?:怎么样|好不好|好吗|行吗|如何|吧|[？?])/.test(
      c.text
    ) &&
    !/记得|还记不|上一次|当时|为什么|怎么(?!样)|以前|昨天的|猜猜|曾经|邀请过|答应过/.test(c.text)
  );
}

/** People can say no. A gesture, counterproposal or deliberate refusal to
 * answer counts too. Only reject a scene that changes the subject. */
export async function offerIssue(model: Model, c: Command, p: Scene, signal?: AbortSignal) {
  if (!closingOffer(c) && !directOffer(c)) return '';
  const reply = await model.ask<{
    subject: string;
    response: 'accept' | 'decline' | 'counter' | 'reluctant' | 'ignored';
  }>(
    {
      name: 'invitation',
      temperature: 0.1,
      maxTokens: 100,
      instruction:
        '从玩家的话里摘出他在邀请或请求对方做什么。再读回答。答应、用动作实际参与、拒绝、改约或明确不愿作答都可以。reluctant 必须真的表达了为难或犹豫。只评价旁边的东西或打趣而未回应，选 ignored。没有真实邀请，subject 留空。',
      data: { 玩家最后的选择: c.text, 角色动作: p.action, 角色回答: p.line },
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
