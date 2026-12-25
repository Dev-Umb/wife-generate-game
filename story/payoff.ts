import { isMuted, norm, grams } from './memory.ts';
import { weekOf, type Save, type Command, type Scene } from './types.ts';
import { passedWindow } from './timeline.ts';

// These are requests about what is happening NOW. A direct memory
// question goes to testimony/recollection before reaching this path.
const wantsResult =
  /最后.{0,15}(?:到底|了吗|有没有|怎样|怎么|如何|是[谁哪]|哪边)|到底.{0,15}(?:没有|了[吗没]|哪|谁|怎么)|(?:谁|哪边|哪个|哪方)(?:赢|输了|胜出)|结果[是怎如呢？]|成功了[吗没]|结局[是呢？]/;
const performance =
  /(?:段子|笑话|故事|俳句|谜语|绕口令|冷知识|相声|诗|台词).{0,16}(?:讲|说|演|念|听|读|来一|告诉)|(?:来一|讲|说|念|背|读|告诉).{0,10}(?:段子|笑话|俳句|谜语|绕口令|冷知识|台词)/;
const refuse =
  /不想|不讲|不念|不说|不愿|不敢|拒绝|说不出口|讲不出来|讲不了|不方便|不合适|没写|不能|忘了|先不|不打算|留到|不行|放过|下次吧|不了[，。！]/;
const speculative =
  /(?:如果|万一|假如|要是|倘若|若是|[他她它你]若|说不定).{0,24}(?:还|会|不|没|的话|就|继续|得|等)/;
export function stageRequest(s: Save, c: Command) {
  if (
    c.kind !== 'talk' ||
    !performance.test(c.text) ||
    /记得|想起|以前|上次|当时|谁写|别[再讲说念演]|不要|我来|我想给|我给你|我[说讲念]|以后|明天|刚才讲/.test(
      c.text
    )
  )
    return false;
  return /你|给我|听听|请|现在|挑|再来|可以|能不能/.test(c.text) && !s.remote;
}

export function finalWindow(s: Save, c: Command) {
  if (c.kind !== 'resolve' && c.kind !== 'talk') return;
  if (c.kind === 'talk' && !needsResult(c)) return;
  const current = passedWindow(c.text);
  const recent = s.turns.filter((t) => weekOf(t.day) === weekOf(s.day) && !isMuted(s, t.id));
  const last = recent.map((t) => passedWindow(t.text)).lastIndexOf(true);
  if (
    !current &&
    (last < 0 || (c.kind !== 'resolve' && (s.day !== recent[last].day || !wantsResult.test(c.text))))
  )
    return;
  if (!current && c.kind === 'resolve' && recent[last].day !== s.day) return;
  return {
    临近结束时的对话: current ? recent.slice(-2).map((t) => [t.text, t.scene.line]) : undefined,
    已错过等待阶段: current ? c.text : recent[last].text,
    这之后亲眼见过或说过的事: current
      ? []
      : recent.slice(Math.max(last, recent.length - 3)).map((t) => [t.text, t.scene.action, t.scene.line]),
    结果由这些事实决定:
      '上面是已经发生过的事实。沿用最后的结果。人物可以不知道全貌，明确说出只看到了哪一步。不能退回到等待或猜测，不能把未能确认的结果当作成功。',
  };
}

export function needsResult(c: Command) {
  return c.kind === 'talk' && (passedWindow(c.text) || wantsResult.test(c.text));
}

// A pronoun doesn't prove an identity in a long story. Check only the
// immediate exchange after an elapsed event, using the same pronoun and
// a clear polarity. A return or corrected observation can change things.
function reversesExit(prior: string, now: string) {
  if (/又回来|返回|回来了|看错|以为|没想到|原来|折返|回头一看|才发现/.test(now)) return false;
  const signs = (s: string) => {
    const states = new Map<string, number>();
    for (const part of s.split(/[，。！？；\n]/)) {
      if (/如果|要是|一旦|也许|后来|可能|明天|[或若]|万一|打算|担心|不知道|怕/.test(part)) continue;
      const m = part.match(
        /([他她它])(?:们)?(?:这次|最后|早就|终究|果然|已经|还是|真的)?(没(?:有)?留(?:下)?$|[走离跑飞游]了|离开了|跟着.+走了|走远了|没(?:有)?(?:[走飞跑]|离开)|留了下来|留下了|一直没动|还在原地)/
      );
      if (!m) continue;
      states.set(m[1], /没(?:有)?留|^[走离跑飞游跟]/.test(m[2]) ? 1 : -1);
    }
    return states;
  };
  const old = signs(prior);
  return [...signs(now)].some(([actor, direction]) => old.get(actor) === -direction);
}

export function payoffIssue(s: Save, c: Command, p: Scene) {
  if (
    stageRequest(s, c) &&
    !refuse.test(p.line) &&
    (!p.line ||
      (/准备好|坐稳|先听|敢听|听好|想听|要听|笑场|再说吧|说来话长|等我|我讲完|叫好|讲得怎么样|还没讲|下次再|^.{0,16}听过[？?]/.test(
        p.line
      ) &&
        norm(
          p.line
            .split(/[。！？]/)
            .slice(1)
            .join('')
        ).length < 12))
  )
    return '这次请直接给玩家听到实际内容，完整的一句就好。若本人不想，亲口明确拒绝。不要再要求坐好、准备或评价。';
  const boundary = finalWindow(s, c);
  if (!boundary) return '';
  const latest = boundary.这之后亲眼见过或说过的事.at(-1);
  if (latest && reversesExit(latest[2], p.line))
    return (
      '刚才角色已经说过「' +
      latest[2] +
      '」。没有新证据，不得把去留说反。未能确认的其余细节可以坦白说没看到。'
    );
  if (
    /(?:未能|没能|无法|不曾|没法|没|没有)(?:兑现|履行|遵守|留下|完成).{0,18}(?:诺言|约定|承诺|赌约)|约定(?:已|已经)?(?:落空|失效)|你失约了|早就失约/.test(
      p.action + p.line
    ) &&
    /(?:要是|如果|那就|一言为定|就换你|答应你|明天|下次)/.test(boundary.已错过等待阶段)
  ) {
    return '刚订下的约定与已经过去的事件是两件事。履约的时间还没到，不可凭空判定失约。先交代已经过去的那件事。';
  }
  if (
    speculative.test(p.line) ||
    /(?:^|[。！？，]|不如|我们|我想)再等(?:它|他|她|等|一会|下去)/.test(p.line) ||
    /(?:继续|还在|仍在|仍然|依然|一起|坐下来|留下来|就在这里)等(?:着|待|它|他|她|一会|下去)|还没(?:来|发生|开始|出发)/.test(
      p.action + p.line
    )
  )
    return '最后的机会已经过去。先写清楚看到了什么结果，无法确认就承认已错过。不得重回条件假设、准备或等待。';
  if (c.kind === 'resolve') return '';
  const target = grams(s.goal + ' ' + (s.criterion?.necessary || '') + ' ' + c.text);
  const observed = p.action + p.line;
  if (
    ![...grams(observed)].some(
      (w) => target.has(w) && !/老师|一个|一下|自己|时候|最后|已经|什么|可以|我们|没有|谁赢/.test(w)
    ) &&
    !/没看|没跟|没能|没赶|来不及|错过|没去|来晚|不知道|不确定|看不清|看不见|分不清|不见了|走远|没追|留下了|走了|飞走|没走|跟上|跟着|追上|赢了|输了/.test(
      norm(observed)
    )
  )
    return '没有答复眼前的结果。请先正面回答发生了什么，明确提到问题所指的对象。不要拿双方的玩笑和物件代替事实。';
  return '';
}
