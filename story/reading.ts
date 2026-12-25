import type { Command, Save, Scene } from './types.ts';
import type { Model } from './model.ts';
import { FormatError, list } from './model.ts';
import { isMuted, norm, original, quotations } from './memory.ts';
import { phraseLength } from './testimony.ts';

const reads =
  /看清|看见.*(?:字|写)|凑近.*看|阅读|读(?:出|完|一遍|一读|起|第|了)|展开.*(?:信|纸|字条|便签)|(?:信|纸|便签|字条).{0,5}展开|上面(?:写|印)|第[一二三两\d]+行|写的是什么|念给我|听(?:听|一句|一段).{0,8}(?:写|念|读|原文)|什么字|哪.{0,3}个字/;
const writing = /写下|写上|写在|写着|写了|写好|写满|印着|印有|字迹|题字|刻着|字条|纸条|便签|留言/;
const inaccessible =
  /锁着|私密|不许|不准|藏好|收回了|烧掉|撕掉|不让|没给|遮住|盖住|没写|看不见|还没|合起|背面朝上/;

/** A piece of writing that was physically shown but never actually printed
 * on screen. This is one object in the last shared scene, not a licence
 * to invent old memories or to open someone else's closed diary. */
export function shownText(s: Save, c: Command) {
  if (
    c.kind !== 'talk' ||
    s.remote ||
    !reads.test(c.text) ||
    /不看|不想|不读|没读|别读|不展开|没展开|要是|假如|如果|先别|等会儿|另一(?:张|页|本|封)|日记|偷看/.test(
      c.text
    )
  )
    return;
  let last = s.turns.at(-1);
  // Older saves sometimes have a single "go on, read it" in place
  // of the requested text. Only bridge that empty reply. Don't look
  // for documents across unrelated scenes, deletions or a refusal.
  if (
    last &&
    !last.remote &&
    !isMuted(s, last.id) &&
    last.location === s.location &&
    last.day === s.day &&
    !last.scene.action &&
    reads.test(last.text) &&
    /念出来|你念|读出来|你读|卖关子|你猜/.test(last.scene.line) &&
    !inaccessible.test(last.scene.line) &&
    !quotations(last.scene.line).length
  )
    last = s.turns.at(-2);
  if (!last || last.remote || isMuted(s, last.id) || last.location !== s.location) return;
  const shown = last.scene.action;
  if (
    !writing.test(shown) ||
    last.day !== s.day ||
    /私藏|日记|封口|密封|未拆|被锁|锁住|锁在|锁进|收起|合上|合拢|收进自己|不许看|藏进|背对你|撕碎|看不到|不给你看/.test(
      shown
    ) ||
    inaccessible.test(shown + last.scene.line) ||
    !/(?:递|给|塞进|塞入|交到|递向|推向|递到|送到|交给)(?:了)?你|让你(?:看|读|念)|你(?:的)?(?:面前|眼前|手里|掌心|手中|桌上|口袋)|给大家|告示|墙上|公开|屏幕上/.test(
      shown
    )
  )
    return;
  const length = phraseLength(shown + last.scene.line);
  if (length && length > 36) return;
  if (
    quotations(shown + last.scene.line).length ||
    /(?:写着|内容是|字是|原文)[：:]/.test(shown + last.scene.line)
  )
    return;
  return { length, last };
}

/** Ask for complete alternatives, count characters locally. The selected
 * inscription is fixed before the novelist writes a reaction to it. */
export async function readPage(model: Model, s: Save, c: Command, signal?: AbortSignal) {
  const pending = shownText(s, c);
  if (!pending) return;
  const { length, last } = pending;
  const prompt = length ? '每条恰好' + length + '个汉字，标点不计入。' : '只写前一幕给出的那一小行。';
  const data = {
    作者: [s.book.name, s.book.voice],
    世界: [s.book.world, s.book.law, s.seed.limits],
    写字时对方具体请求: last.text,
    写字时的场景: original(last),
    阅读者: c.text,
  };
  let correction: string[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt && length) {
        const split = Math.floor(length / 2);
        const { letters } = await model.ask<{ letters: string[] }>(
          {
            name: 'lettering',
            temperature: 0.45 + 0.1 * attempt,
            maxTokens: 420,
            instruction:
              '你是故事里写字的人。请用' +
              length +
              '个方格补上那行已经写好的原创短句。每格一个汉字，允许重字，不要标点。句意完整，贴合上文的用途。可用' +
              split +
              '加' +
              (length - split) +
              '字的对仗。',
            data: { ...data, 上次过长或过短: correction },
            fields: { letters: { ...list('按顺序写入汉字，单格一字。', length, length), letters: true } },
          },
          signal
        );
        const text = letters.join('');
        if (Array.from(norm(text)).length === length) return text;
        continue;
      }
      const { versions } = await model.ask<{ versions: string[] }>(
        {
          name: 'inscription',
          temperature: 0.72,
          maxTokens: 320,
          instruction:
            '你是故事中刚刚写字的人。那行字已经给玩家看见，但书页还缺原文。根据当时的具体请求与作者回应，补上那行原创文字，给出不同措辞。优先满足实际用途，若写名单就只给出读者要看的那一项具体名称。只写正文，没有说明、对白引号或字数。不能改成画、动作或评论，不转移话题。' +
            prompt,
          data: { ...data, 字数有误的草稿: correction },
          fields: { versions: list(prompt + '不同方案，每条完整可用。', length ? 4 : 2, length ? 4 : 2) },
        },
        signal
      );
      for (const raw of versions) {
        const line = raw.replace(/^[“「"'‘]|[”」"'’]$/g, '').trim();
        const size = Array.from(norm(line)).length;
        if (size && size < 46 && (!length || size === length)) return line;
      }
      correction = versions.map((x) => x + '，实际' + Array.from(norm(x)).length + '字');
    } catch (err) {
      if (!(err instanceof FormatError)) throw err;
      correction = [err.message];
    }
  }
  throw new FormatError('这段文字还没有完整写出，未改变进度。请再试一次。');
}

export function reactionIssue(page: string, line: string) {
  if (/念出来|你念|读出来|你读|你猜|猜猜|慢慢读|卖关子|不给看|别看了/.test(line))
    return '读者已经读完，不要再让人猜、读、凑近。只说与纸上内容有关的一句心里话。';
  const stated = phraseLength(line);
  return stated && stated !== Array.from(norm(page)).length
    ? '台词的字数与玩家眼前的原文矛盾。不要数数字、提标点或重复文字。说一句她写这句话时挂念的事。'
    : '';
}
export function textDue(c: Command, p: Scene) {
  if (c.kind !== 'talk' || !reads.test(c.text)) return '';
  const visible = p.action + '。' + p.line;
  if (/不想|不能|不愿|不可以|不行|不念|不读|拒绝|不给|不给看|不给听|读不了|下次再|先不/.test(visible))
    return '';
  const n = phraseLength(visible);
  if (!n || n > 36 || !/(?:只有|短短|一共|就是|写下|写了|写着|写在|念了|共|原文|一行)/.test(visible))
    return '';
  const alternatives = [...quotations(visible), p.line, ...visible.split(/[：:]/).slice(1)];
  if (alternatives.some((x) => Array.from(norm(x)).length === n)) return '';
  return '玩家在等内容。不要只说有几个字、写在什么上。给出文字本身，不要再标字数。角色也可以直接拒绝。';
}
