import { list, type Model } from './model.ts';
import { isMuted, norm, grams } from './memory.ts';
import { solo } from './commands.ts';
import { receipts } from './timeline.ts';
import { excludedTopic } from './constraints.ts';
import type { Save, Command, Scene } from './types.ts';

/** Suggestions are never facts. A bad one should not discard a valid scene,
 * restart generation or remove the option to type something entirely new. */
export function playable(s: Save, c: Command, option: string) {
  const o = option.trim();
  const name = s.seed.player;
  if (
    !o ||
    /^(?:list|array|options?|undefined|none|null|true|false|text|string|\[object object\])$/i.test(o) ||
    (/(?:的|和|或|把|但是|也许|时候|我想要|打算|好像|还在|指着|正要|预支的|微微|反正|慢慢|一点点|着她的|的是|似乎|原来是|只有|然后|突然|那只|简直|轻轻|没想到|上次的|那些|这个|一副|问道|那件|当初|发现|不禁|好像是|仿佛|那张|想起|很|没|还|越|最|太|慢|再)$/.test(
      o
    ) &&
      o.length >= 26) ||
    o.length > 52 ||
    excludedTopic(s.seed.limits, o) ||
    /[的把被在和但跟朝给从或与、，：向将比得让个]$/.test(o) ||
    /[「『“‘][^」』”’]*$/.test(o) ||
    (o.match(/["']/g)?.length || 0) % 2 === 1 ||
    /^\/|^(?:玩家|旁白|选项)[：:]/.test(o) ||
    (name && name !== '我' && o.includes(name))
  )
    return false;
  if (
    o.startsWith(s.book.name) &&
    /^(?:将|把|转身|拿出|接过|递给|决定|点头|随即)/.test(o.slice(s.book.name.length))
  )
    return false;
  if (/^(?:她|他|主角|对方|玩家)(?:的|将|把|转身|接过|拿出|递给|点头|决定|说|：)/.test(o)) return false;
  if (
    s.remote &&
    !solo(s, c) &&
    /当面|并肩|拉住她|走到她|替她拿|摸摸她|摸她|递给她|递过|接过|塞给她|握住她|拥抱她|搂住她|抱住她|牵起她|跟在她|拍拍她|帮她搬|扔过去|推开.{0,8}门|^(?:我)?(?:回复|告诉|问问|问|对|走近|示意|看着)(?:她|他|对方)|^(?:我)?(?:[将把])?.{0,10}(?:放到|递到|塞进|送到)你(?:面前|手|口袋)/.test(
      o
    )
  )
    return false;
  if (s.remote && !solo(s, c) && o.includes(s.book.name) && !o.startsWith(s.book.name + '，')) return false;
  if (solo(s, c) && (o.includes(s.book.name) || /发消息|传讯|问她|回复她|打电话/.test(o))) return false;
  if (
    /补(?:上|齐|交|给|款)|还钱|欠你的|再付|付清尾款|结清余款/.test(o) &&
    !/还欠|没付|差钱|尾款|欠你|没给/.test(c.text + (s.turns.at(-1)?.scene.line || ''))
  )
    return false;
  return true;
}

export async function playerOptions(model: Model, s: Save, c: Command, p: Scene, signal?: AbortSignal) {
  if (c.kind === 'resolve') return;
  const self = s.seed.player && s.seed.player !== '我' ? s.seed.player : '玩家';
  const family = Array.from(
    p.line.matchAll(
      /你(?:的|家)?(外婆|外公|爷爷|奶奶|爸爸|妈妈|姐姐|哥哥|妹妹|弟弟|父亲|母亲|哥|姐|爸|妈|妹|弟)/g
    ),
    (x) => x[1]
  );
  const remembering = /还记得|谁取|谁起|叫什么|记不记得|还记不记|原话/.test(c.text);
  const byOther = /你(?:当时|上次|后来|刚刚|亲手|自己)?(?:写|画|念|做|讲|编|取名|起名|说过)/.test(c.text);
  // Do not invent a prop to give the player an action. Keep suggestions
  // grounded, while free text can always introduce something new.
  const visible = grams(
    [s.seed.playerRole, c.text, p.action, p.line, ...s.items.map((i) => i.label)].join(' ')
  );
  function implausible(o: string) {
    const item = o.match(
      /(?:摸出|取出|递过|递给|掏出|捡起|操起|拉开|抓起|拿起|举起|捧起|拿出|拎起)(?:手中的|她|你|他|了|那|一[根块盘件个把只本张杯罐支枚])?([\p{Script=Han}]{2,10})/u
    )?.[1];
    return item && !/双手|手臂|拳头|手心/.test(item) && ![...grams(item)].some((w) => visible.has(w));
  }
  const allowed = (o: string) =>
    playable(s, c, o) &&
    !implausible(o) &&
    norm(o) !== norm(c.text) &&
    norm(o) !== norm(p.line) &&
    !family.some(
      (word) =>
        o.includes(word) &&
        (/你(?:的|家)?/.test(o.slice(Math.max(0, o.indexOf(word) - 2), o.indexOf(word))) ||
          (/[?？]/.test(o) && !o.includes('我' + word)))
    ) &&
    !(remembering && /给我讲讲|告诉我.{0,6}(?:故事|由来)|谁取的|谁起的|还在.{0,5}吗/.test(o)) &&
    !(byOther && /我.{0,6}(?:当时|那时|写的|写了|我写|我画|画的|做的|说的|取的|起的)/.test(o)) &&
    !s.turns.slice(-3).some((t) => !isMuted(s, t.id) && norm(o) === norm(t.text));
  const valid = p.options.filter(allowed);
  if (valid.length === 2 && norm(valid[0]) !== norm(valid[1])) return;
  p.options = [...new Set(valid)];
  const privateScene = solo(s, c);
  const mode = privateScene
    ? '我在独处。只写我眼下能独自做的事情，不联系别人。'
    : s.remote
      ? '我收到对方的消息。两项都直接写我发出的消息正文，用“你”称呼对方，不能有第三人称、转述、当面动作、括号或旁白。'
      : '第一条必须纯对白，直接写一句玩家当面说的话，15字内。第二条写一个我主动做的动作或不同方向的对白，20字内。不能凭空拿出现场没有的道具。不要加序号或解释。';
  try {
    const replacement = await model.ask<{ options: string[] }>(
      {
        name: 'options',
        temperature: 0.63,
        maxTokens: 240,
        instruction:
          '你是' +
          self +
          '。这是一个双人对话，你只写' +
          self +
          '下一步的两种可选回应。每条只有一句简短对白或一个动作，不写冒号和引号，不把两者拼在一起。始终用第一人称“我”代表' +
          self +
          '。第一条接住对方最后一句话，第二条出于我自己的职业、好奇心或喜好，带去另一个方向。禁止反过来询问自己家人、物品的情况，或向自己打招呼。不要代替对方做她的工作，不能凭空增加物品、情报或债务。' +
          mode,
        data: {
          我本人: [s.seed.player || '玩家', s.seed.playerRole],
          另一个人: privateScene ? undefined : [s.book.name, s.book.identity],
          地点: s.remote && !privateScene ? undefined : s.location,
          需遵守: [s.book.law, s.seed.rules, s.seed.limits],
          我刚说过或做过: c.text,
          我看见: p.action || undefined,
          对方发言已标明人物: p.line
            ? p.line.replace(/我|你/g, (x) => (x === '我' ? s.book.name : self))
            : undefined,
          属于我自己的亲人: family.length ? family : undefined,
          说话人归属: byOther
            ? '我问的是对方的创作或经历。第一句说听后的感受，我不是作者。'
            : remembering
              ? '我已经知道答案，第一句回应对方有没有答对。第二句换个话题。'
              : undefined,
          可用物件仅限: '当前这幕中写明在场的东西。禁止虚构新活动、安排、约定或工具。没有道具就说话。',
          已经办完: privateScene ? undefined : receipts(s).slice(-3),
          现在轮到我: self + '（' + s.seed.playerRole + '）。' + mode,
        },
        fields: {
          options: list('我的两种主动回应，走向不同。每条8至22字，直接写第一人称，不写我的名字。', 2, 2),
        },
      },
      signal
    );
    for (const raw of replacement.options) {
      const option = raw.replace(/^[「“"](.+)[」”"]$/, '$1').trim();
      if (p.options.length < 2 && allowed(option) && !p.options.some((x) => norm(x) === norm(option)))
        p.options.push(option);
    }
  } catch {
    // Editing optional suggestions must not undo a scene if the upstream
    // becomes unavailable. A player-initiated abort still cancels the turn.
    signal?.throwIfAborted();
  }
}
