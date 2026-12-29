import { list, type Model } from './model.ts';
import { isMuted, norm, grams, privateTurn } from './memory.ts';
import { inVoice } from './reference.ts';
import { solo } from './commands.ts';
import { carried, disputedItem } from './inventory.ts';
import { receipts } from './timeline.ts';
import { excludedTopic } from './constraints.ts';
import { settlement, similarity } from './continuity.ts';
import { clockIssue } from './calendar.ts';
import { fixtureIssue } from './setting.ts';
import { effectIssue } from './effects.ts';
import { asksForComparison, visibleParts } from './voices.ts';
import { command, lastTurn, type Save, type Command, type Scene } from './types.ts';

/** Explicitly requested writing help. In a branch, the caller must pass
 * only the history up to the decision, never the outcome being changed. */
export async function freshOptions(model: Model, s: Save, signal: AbortSignal) {
  const t = lastTurn(s);
  const alone = privateTurn(t);
  if (
    s.episodes.some(
      (e) => (e.suppressed || e.supersededBy || (!alone && e.owner === 'player')) && e.source.includes(t.id)
    )
  )
    throw new Error('这一幕已经停用，无法据此生成回应。');
  const draft = { ...t.scene, options: [] as string[] };
  const c = { ...command(t.kind, t.text), alone };
  await playerOptions(inVoice(model, s.seed), alone ? { ...s, remote: true } : s, c, draft, signal);
  signal.throwIfAborted();
  if (!draft.options.length) throw new Error('这次没有找到符合场景的回应。可以再试一次，或写下自己的行动。');
  return draft.options;
}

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
  if (
    s.remote &&
    !solo(s, c) &&
    /^(?:你|我)?(?:告诉她|回复她|转身|回头|走到|起身|弯腰|低头|伸手|悄悄拿|跑向|蹲下|拍了拍)/.test(o)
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

/** The player's occupation is not evidence that their work equipment is
 * in this room. Body movement is free. Handling a named object needs an
 * anchor at the current location. This only filters auto-suggestions. */
function propCheck(s: Save, c: Command, p: Scene) {
  const atWork = !s.remote && [...grams(s.location, 3)].some((x) => s.seed.playerRole.includes(x));
  const here = s.turns
    .slice(-3)
    .filter((t) => t.location === s.location && !t.remote && !isMuted(s, t.id))
    .map((t) => t.scene.action);
  const context = [s.location, c.text, p.action, ...here, ...carried(s).map((i) => i.label)].join(' ');
  const visible = grams(context);
  const physical =
    /^(?:我|去|检查|摸出|取出|端起|擦|轻轻|顺手|转身|回身|俯身|走到|弯腰|起身|蹲下|从|看向|拿起|放下|拿出|低头|抬手|抬头|把|将|拉开|推开|取下|递给|递过|继续|先去|伸手|收起|帮她)/;
  const handles =
    /(?:摸出|取出|递过|端起|放下|捧起|翻出|检查|递给|塞进|揉|拨弄|调低|调高|拧|关上|擦|扫|掏出|捡起|操起|拉开|抓起|拿起|举起|拿出|拎起|去.{0,6}前|把|将)(?:手中的|她|你|他|了|那|一[根块盘件个把只本张杯罐支枚])?([\p{Script=Han}]{2,15})/gu;
  return {
    atWork,
    unseen(o: string) {
      if (!physical.test(o)) return false;
      // Do not reach for an object at the spot it was just removed
      // from. The player is still free to retrieve it in their own words.
      if (
        /收走|收好|塞进|卷起|取走|收进|打包|摘下|装进/.test(p.action) &&
        /伸手去够|去够|手去抓|从.{1,8}(?:取下|摘下|扯下)/.test(o) &&
        p.cues.some((key) => key.length >= 2 && o.includes(key) && p.action.includes(key))
      )
        return true;
      for (const match of o.matchAll(handles)) {
        const prop = match[1];
        if (
          /^(?:双手|手臂|拳头|手心|头发|下巴|眼睛|肩膀|头顶|眼角|嘴角|掌心|耳朵|话题|这事|机会|问题|时间|说完|名字|声音|心情|笑容)/.test(
            prop
          )
        )
          continue;
        if (
          ![...grams(prop)].some(
            (w) =>
              visible.has(w) &&
              !/^(?:手中|手里|面前|旁边|给你|起来|一边|放回|那只|那个|手上|刚才|这个|上面|底下|身边|地上|一下)$/.test(
                w
              )
          )
        )
          return true;
      }
      return false;
    },
  };
}
export async function playerOptions(
  model: Model,
  s: Save,
  c: Command,
  p: Scene,
  signal?: AbortSignal,
  allowOption?: (text: string) => boolean
) {
  if (c.kind === 'resolve') return;
  const self = s.seed.player && s.seed.player !== '我' ? s.seed.player : '玩家';
  const family = Array.from(
    p.line.matchAll(
      /你(?:的|家)?(外婆|外公|爷爷|奶奶|爸爸|妈妈|姐姐|哥哥|妹妹|弟弟|父亲|母亲|哥|姐|爸|妈|妹|弟)/g
    ),
    (x) => x[1]
  );
  const remembering = /还记得|谁取|谁起|叫什么|记不记得|还记不记|原话|来着|你记得|那时|你当时/.test(c.text);
  const unknown =
    remembering && /记不|想不起|想不出|不知道|没记|不记得|给.*提示|提醒我|忘了|没看见|不清楚/.test(p.line);
  // Keep optional replies forward-looking. The player asked a question;
  // the control should not generate a competing answer or a new history.
  const restatesAnswer = (o: string) =>
    remembering &&
    (/(?:爸|妈|姐|哥|弟|妹|父亲|母亲|奶奶|爷爷|外婆|外公).{0,8}(?:给|叫|帮|起|取|画|写|命名)/.test(o) ||
      /(?:那天|当时|那晚|之前|那时候|那次).{0,16}(?:了|过|很|真|还记得|特别|好大)/.test(o) ||
      /^(?:我也)?记得[，。！]|(?:原名|当时|其实|原来|明明)(?:是|叫)/.test(o));
  const byOther = /你(?:当时|上次|后来|刚刚|亲手|自己)?(?:写|画|念|做|讲|编|取名|起名|说过)/.test(c.text);
  // Do not invent a prop to give the player an action. Keep suggestions
  // grounded, while free text can always introduce something new.
  const { atWork, unseen } = propCheck(s, c, p);
  // A suggested answer shouldn't tell the player what an unpictured
  // alternative looks like. Questions and free responses are still open.
  const comparing = asksForComparison(p.line);
  const shown = comparing
    ? [
        c.text,
        ...visibleParts(p),
        ...s.turns
          .slice(-2)
          .filter(
            (t) => !isMuted(s, t.id) && t.day === s.day && t.location === s.location && t.remote === s.remote
          )
          .flatMap((t) => visibleParts(t.scene)),
      ].join(' ')
    : '';
  const unplaced = (option: string) => {
    if (!comparing || /[?？]/.test(option)) return false;
    const positions = option.match(
      /(?:左边|右边|中间|最左|最右|第[一二三四五六七八九十\d]+)(?=的?[这那]?[张件幅条块双套份版款只种支首本把盏个段盘杯道枚组])/gu
    );
    return positions?.some((position) => !shown.includes(position));
  };
  const correcting = !!disputedItem(s, c);
  const done =
    settlement(s)?.scene ??
    (['achieved', 'deferred', 'released'].includes(p.goalStatus || '') ? p : undefined);
  const goal = grams(s.goal + ' ' + (done?.goalProof || ''));
  const restarts = (o: string) =>
    !!done &&
    /先|还没|怎么不|快点|赶紧|别忘了|该|不如去|再去|抓紧|去.{1,8}吧/.test(o) &&
    ([...grams(o)].some(
      (w) => goal.has(w) && !/^(?:你的|自己|明年|今天|想要|时候|再来|一起|别人|那个|我们)$/.test(w)
    ) ||
      [...o.matchAll(/把.{0,6}([\p{Script=Han}])了吧/gu)].some((m) => s.goal.includes(m[1])));
  const allowed = (o: string) =>
    (!allowOption || allowOption(o)) &&
    playable(s, c, o) &&
    !unplaced(o) &&
    !(correcting && /两[个颗张枚件份]|另一|第二|其中一|备用|复制/.test(o)) &&
    !clockIssue(s.period, o, s) &&
    !fixtureIssue(s, c, o) &&
    !effectIssue(s, c, o) &&
    !(
      /(?:后来|已经|当时|最后|早就|刚才).{0,7}(?:沉了|死了|消失了|毁了|不见了|走了|丢了|摔坏了)/.test(o) &&
      !/[?？]/.test(o)
    ) &&
    !(
      /从未|没说|没讲|没听|还没|不敢讲|没开口|没接|讲出来|再说吧|不讲/.test(p.action + p.line) &&
      /再(?:说|讲|来|演|念|唱)一/.test(o)
    ) &&
    !(/(?:飘远|漂远|飞远|驶离|沉入|已经离开)/.test(p.action) && /沉底|伸手|摸到|拽住|拉住/.test(o)) &&
    !unseen(o) &&
    !restatesAnswer(o) &&
    !restarts(o) &&
    !(
      unknown && /(?:叫|名(?:字)?是|我画了|画的是|我写了|写的是|他是|她是|它是|我最|答对|没错|你猜对)/.test(o)
    ) &&
    norm(o) !== norm(c.text) &&
    norm(o) !== norm(p.line) &&
    !(norm(o).length >= 5 && (norm(p.line).includes(norm(o)) || similarity(o, p.line) > 0.61)) &&
    !(
      unknown &&
      /(?:你|我|他|她)(?:当时|那天|刚才)?(?:明明|其实|还|就)?(?:写|画|说|留|起名)(?:了|的|过|下)|[“‘「『]/.test(
        o
      )
    ) &&
    !family.some(
      (word) =>
        o.includes(word) &&
        (/你(?:的|家)?/.test(o.slice(Math.max(0, o.indexOf(word) - 2), o.indexOf(word))) ||
          (/[?？]/.test(o) && !o.includes('我' + word)))
    ) &&
    !(
      remembering &&
      /给我讲讲|告诉我.{0,6}(?:故事|由来)|谁取的|谁起的|还在.{0,5}吗|记不住|没记住|忘光了|答错|又忘了|你忘了|猜错|你猜的/.test(
        o
      )
    ) &&
    !(byOther && /我.{0,6}(?:当时|那时|写的|写了|我写|我画|画的|做的|说的|取的|起的)/.test(o)) &&
    !s.turns.slice(-3).some((t) => !isMuted(s, t.id) && norm(o) === norm(t.text));
  const valid = p.options.filter(allowed);
  if (valid.length === 2 && norm(valid[0]) !== norm(valid[1])) return;
  p.options = [...new Set(valid)];
  const privateScene = solo(s, c);
  const guest = !privateScene && !s.remote && !allowOption ? p.guest : undefined;
  const mode = privateScene
    ? '我在独处。只写我眼下能独自做的事情，不联系别人。'
    : s.remote
      ? '我收到对方的消息。两项都直接写我发出的消息正文，用“你”称呼对方，不能有第三人称、转述、当面动作、括号或旁白。回应对方话里的一个细节，再给一句允许她做决定的话。'
      : guest
        ? '在场有三个人。第一条直接叫「' +
          guest.name +
          '」，用他的名字和逗号开头，以问号结尾，接他的回答提出一件可以当场尝试的事。第二条和' +
          s.book.name +
          '说，或做个动作，看看两个人会怎么反应。不能替人答应、编造输赢或复述问题。'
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
          '。这是' +
          (guest ? '三人同场' : '双人对话') +
          '，你只写' +
          self +
          '下一步的两种可选回应。每条只有一句简短对白或一个动作，不写冒号和引号，不把两者拼在一起。始终用第一人称“我”代表' +
          self +
          '。第一条接住对方最后一句话，第二条换一个选择，让行动、态度或两人的距离发生变化。两项应该带来不同后果，避免套话开场和采访式提问。不要把职业当成当前所在的场合。禁止反过来询问自己家人、物品的情况，或向自己打招呼。不要代替对方做她的工作，不能凭空增加物品、情报或债务。' +
          (comparing
            ? '只评价正文点明的差别。没有写清差别时，走近看、追问或说出偏好，不替画面补位置、颜色和细节。'
            : '') +
          mode,
        data: allowOption
          ? {
              我本人: self,
              眼前: [p.action, p.line],
              约束: '刚才有一件不便开口的事。不要提及、重述或打听那件事，只接眼前或换一个话题。',
            }
          : {
              我本人: [s.seed.player || '玩家', atWork ? s.seed.playerRole : undefined],
              另一个人: privateScene ? undefined : [s.book.name, s.book.identity],
              地点: s.remote && !privateScene ? undefined : s.location,
              需遵守: [s.book.law, s.seed.rules, s.seed.limits],
              我刚说过或做过: correcting ? undefined : c.text,
              我看见: p.action || undefined,
              当场另一人和原话: guest ? [guest.name, guest.line] : undefined,
              对方发言已标明人物: p.line
                ? p.line.replace(/我|你/g, (x) => (x === '我' ? s.book.name : self))
                : undefined,
              属于我自己的亲人: family.length ? family : undefined,
              说话人归属: unknown
                ? '对方暂时想不起来。可以提供方向或换个话题。不能替玩家发明具体答案、名字或往事。'
                : byOther
                  ? '我问的是对方的创作或经历。第一句说听后的感受，我不是作者。'
                  : remembering
                    ? '我提出过问题，对方已回答。此刻只说我的感受或问一个新的问题。禁止重述答案、替自己答题、编造过去、评论记性。能把话题带到两个人眼前的事情上。'
                    : undefined,
              可用物件仅限: '当前这幕中写明在场的东西。禁止虚构新活动、安排、约定或工具。没有道具就说话。',
              已经办完: privateScene ? undefined : receipts(s).slice(-3),
              不要提议重做: privateScene ? undefined : done?.goalProof || undefined,
              现在轮到我: self + '。' + mode,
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
