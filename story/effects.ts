import { grams, hiddenSources, statements } from './memory.ts';
import { weekOf, type Save, type Command, type Scene } from './types.ts';

/** Material changes survive the end of a scene, including when a wish is
 * still undecided. The source of truth stays a visible event. Rebuilding
 * this small projection on demand also works for old forks and revocations. */
type State = NonNullable<Scene['observation']>['state'];
interface Effect {
  id: string;
  day: number;
  location: string;
  who: string;
  evidence: string;
  key: string;
  state: State;
}
const exit =
  /飞走|飞远|飘走|飘远|驶离|远去|消失在|消失了|不见踪影|没了踪影|离开了|离开这里|迁走|搬走|走远|开走|沉入|沉没|被带走|被接走|化为灰烬|烧成灰|被拆除/;
const entry =
  /回(?:来|到|归)(?:了|这|我|身|家|此|原)|归来|折返|重新出现|再次出现|飞回|游回|跑回|走回|接回|带回|找回|捞回|开回|回来了|重逢|再遇|再次见到/;
const pack =
  /取下|摘下|撤下|收完|收走|收进|收回|收起|卷起收|收了起来|装回|塞回|放进|放入|装进|打包|叠好|打好包/;
const place =
  /拍在|挂在|挂到|挂上|晾在|晾到|晾上|摊开|摆在|摆上|放在|放到|架在|钉在|贴在|固定在|铺在|拴在|绑在/;
const changed =
  /干透|干了|晾干|湿透|浸湿|打湿|重新弄湿|修好|修复|坏了|摔坏|完工|修完|拆完|拆掉|正式关门|停业|开业|停运|恢复运行|搬空|烧毁|破了|撕碎|折断|碎了|融化|熄灭|点燃|点亮|恢复了/;
const hypothetical =
  /要是|假如|如果|万一|尚未|还没|没有|没能|没敢|并没|将要|就要|快要|准备|计划|想要|打算|不愿|担心|生怕|看似|快就|好像|会不会|仿佛|梦里|回想|想起|想象|记得|昨晚|昨天|当初|上一次|明天|以后|不想|不能|不让|别让|不许|[?？]/;
const imagined =
  /想起|想象|昨[日天晚]|当年|回忆|仿佛|梦[里中]|那天|如果|假如|曾经|当时|画[上中里着的]|画了|画下|照片|图案|模型|剪影|雕像|玩具|标本|倒影|电影|故事里|影像|录[像影音]|视频|相片|幻觉/;
const moved =
  /带来|带到|搬到|移到|带着|拿来|从.{0,10}(?:取出|拿出|掏出|抽出|翻出|搬来)|送到|运到|另一|又一|新买|第二[张只个头件辆艘]|新来的|新换|又来|新做/;
const tangible =
  /手里|眼前|脚边|身边|身旁|掌心|近前|面前|抓|摸|捏|紧攥|抱住|贴住|抚|捧|拍了拍|嘴边|触碰|塞进|拴|托住|解开|放走|放开|牵住|投喂|踢|拖|掀|拾起|拿起|扯|挪|叠|垂|摇晃|站在|柜顶|檐下|顶上|指了指|挂在|晾在|晾着|飘在|飘起|扬起/;
const departureReset =
  /还没走|该走了|迟早要走|还在等.{0,4}离开|等(?:它|他|她).{0,8}(?:走|离开|飞|出发)|(?:它|他|她).{0,6}(?:会走|该走|得走|要走|愿意走|准备离开|终于走|会离开|不肯走|决定离开)|放(?:走|飞)(?:它|他|她)|让(?:它|他|她).{0,6}(?:走|离开|自由)/;
const generic =
  /自己|本人|当时|一个|一只|心里|今天|刚才|终于|之后|已经|清晨|刚刚|一直|依然|时候|最后|过去|渐渐|不再|为了|慢慢|成为|没有|一定|回来|离开|一起|个人|第一次|名字|事情|要去|他的|她的|的|这是|是否|还是|还有|因为/;
const bare = (v: string) => v.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, ' ');
function kindOf(v: string): State | undefined {
  if (entry.test(v)) return 'here';
  if (exit.test(v)) return 'gone';
  if (pack.test(v)) return 'packed';
  if (changed.test(v)) return 'changed';
  if (place.test(v)) return 'placed';
}

// In “put the key on the piano”, the piano is a location. Likewise
// “packed the book, looked toward the jetty” never moves the jetty.
function belongsTo(evidence: string, key: string, state: State) {
  const relation = { here: entry, gone: exit, packed: pack, placed: place, changed }[state];
  const pos = evidence.indexOf(key),
    verb = evidence.search(relation);
  if (pos < 0 || verb < 0) return false;
  const tail = evidence.slice(pos + key.length);
  if (/^(?:本|摊|铺|店|街|边缘|方向|模型|照片|画像|样式|图案|轮廓|造型|海报)/.test(tail)) return false;
  if (pos > verb) {
    if (state === 'placed' || state === 'here') return false;
    const between = evidence.slice(verb, pos);
    return between.length <= 9 && !/[，。、]|放进|放入|装进|塞回|离开了|消失在/.test(between);
  }
  const between = evidence.slice(pos + key.length, verb);
  if (state === 'gone') {
    if (/背影|身影|她的|他的|那人|人群|转身|推开|走向|手上|怀里|攥着|手里的/.test(between)) return false;
    if (
      between.includes('，') &&
      !/飞|冲|游|跑|行驶|驶向|开往|跃|越过|升空|腾空|远行|离开|南下|北上|飘/.test(between)
    )
      return false;
    return between.length < 42 && !/把.{1,9}(?:送|拎|交|拿|寄)/.test(between);
  }
  if (state === 'here') return between.length <= 10 && !between.includes('，');
  return between.length <= 12 && !/[，。]/.test(between);
}

/** The reader selects a literal subject inside an actual stage direction.
 * Reconfirm even on import. Dialogue, plans and private scenes cannot give
 * a model's bare assertion authority over the world. */
export function observed(s: Save, p: Scene, observation = p.observation) {
  if (!observation) return;
  const { subject, state, quote } = observation;
  if (
    !subject ||
    subject.length < 2 ||
    subject.length > 20 ||
    !quote ||
    quote.length > 300 ||
    !p.action.includes(quote) ||
    !bare(quote).includes(subject) ||
    !statements(p.action).includes(quote) ||
    hypothetical.test(quote) ||
    imagined.test(quote) ||
    subject === s.book.name ||
    subject === s.seed.player ||
    generic.test(subject) ||
    s.places.includes(subject) ||
    kindOf(subject) ||
    /双手|手指|指尖|眸子|嘴角|眼睛|发梢|自己|对方|[，。！？]/.test(subject)
  )
    return;
  if (state === 'gone' && /背影|身影/.test(quote.slice(quote.indexOf(subject) + subject.length))) return;
  return { subject, state, quote };
}

/** The independent reader supplies observations for new scenes. In
 * older saves, intersect scenario words with actual nouns in a scene.
 * A cue alone, a diary or a proposed action has no effect. */
export function effects(s: Save, c?: Command) {
  const facts = [s.goal, s.seed.premise, s.book.premise].join('\n');
  const hide = hiddenSources(s);
  const turns = s.turns.filter((t) => !hide.has(t.id) && !t.remote).slice(-140);
  const keys = new Set<string>();
  const board = new Map<string, Effect>();
  function apply(text: string, day: number, id: string, location: string, who: string) {
    for (const evidence of statements(bare(text))) {
      const state = kindOf(evidence);
      if (!state || hypothetical.test(evidence) || imagined.test(evidence)) continue;
      const keysHere = [...keys]
        .filter((k) => belongsTo(evidence, k, state))
        .sort((a, b) => b.length - a.length);
      // Do not assign one transition to every noun in the sentence.
      const key = keysHere.find((k) => s.goal.includes(k) && state === 'gone') || keysHere[0];
      if (!key) continue;
      const prior = board.get(key);
      if (state === 'here' && !prior) continue;
      if (prior?.state === 'gone' && state !== 'here') continue;
      if (
        prior?.state === 'placed' &&
        location !== prior.location &&
        !moved.test(evidence) &&
        state === 'placed'
      )
        continue;
      board.set(key, { id, day, location, who, evidence, key, state });
    }
  }
  for (const t of turns) {
    for (const cue of t.scene.cues) {
      const words = [cue, ...grams(cue, 4), ...grams(cue, 3), ...grams(cue)];
      const key = words.find(
        (x) =>
          x.length >= 2 &&
          x.length < 15 &&
          facts.includes(x) &&
          !generic.test(x) &&
          !s.places.some((p) => p === x) &&
          !kindOf(x) &&
          x !== s.book.name &&
          x !== s.seed.player &&
          (t.scene.action.includes(x) || t.text.includes(x))
      );
      if (key && ![...keys].some((w) => w.includes(key))) keys.add(key);
    }
    apply(t.text, t.day, t.id, t.location, '玩家');
    apply(t.scene.action, t.day, t.id, t.location, '现场');
    const hint = observed(s, t.scene);
    if (hint) {
      const { subject: key, state, quote: evidence } = hint;
      const prior = board.get(key);
      if (prior?.state === 'gone' && state !== 'here') continue;
      // Only an actual return can change an earlier disappearance.
      if (state === 'here' && !prior) continue;
      if (prior?.id === t.id && prior.state === 'gone' && state !== 'gone') continue;
      keys.add(key);
      board.delete(key);
      board.set(key, { key, state, evidence, id: t.id, day: t.day, location: t.location, who: '现场' });
    }
  }
  if (c && !s.remote) apply(c.text, s.day, c.id, s.location, '玩家');
  return [...board.values()].filter(
    (e) => ![...board.values()].some((b) => b !== e && b.key.includes(e.key) && b.day >= e.day)
  );
}

export function changedCircumstance(s: Save, c?: Command) {
  const item = effects(s, c)
    .reverse()
    .find((e) => e.state === 'gone' && s.goal.includes(e.key) && weekOf(e.day) === weekOf(s.day));
  return item && s.turns.find((t) => t.id === item.id);
}

export function effectContext(s: Save, c?: Command) {
  const active = effects(s, c).slice(-6);
  if (!active.length) return;
  return {
    现场依据: active.map((e) => [
      e.day,
      e.location,
      e.who,
      e.key,
      { gone: '已经离开', here: '已经回来', packed: '刚被收放', placed: '当时所在', changed: '状态已变' }[
        e.state
      ],
      e.evidence,
    ]),
    写作要求:
      '这些都是已经发生的事。人物意愿和开场介绍不能把现场复原。已经离开的事物不可再碰、再出发、再等它走。后续未知时可以打听消息、处理余波、做生活中的另一件事。东西不随镜头移动。',
  };
}

function incompatible(before: string, v: string, key: string) {
  return (
    (/干透|干了|晾干/.test(before) &&
      (/湿透|湿漉|湿淋|吸饱|滴着水|还没干|晾不干|湿的|还是湿/.test(v) || v.includes('湿' + key)) &&
      !/又下|雨淋|淋湿|弄湿|打湿|重新洗|再洗/.test(v)) ||
    (/修好|修复|恢复运行/.test(before) && /还没修|等修|仍然坏|依旧坏|始终坏/.test(v)) ||
    (/撕碎|烧毁|碎了|拆掉|搬空/.test(before) && /完好|完整|原封不动/.test(v))
  );
}

/** Check the whole event, not the presence of a repeated keyword.
 * The author may still remember, imagine, replace or explicitly revisit it. */
export function effectIssue(s: Save, c: Command, action: string, line = '') {
  for (const e of effects(s, c)) {
    for (const sentence of [bare(action), line].flatMap((x) => x.split(/[。！？；\n]/)).filter(Boolean)) {
      if (imagined.test(sentence) || moved.test(sentence) || entry.test(sentence)) continue;
      const named = sentence.includes(e.key);
      const short = e.key.replace(/^(小|大|老|这只|那只)/, '');
      const alias =
        short.length >= 2 &&
        sentence.includes(short) &&
        !/(?:一群|一队|别的|其他|成群|路过的)/.test(sentence);
      const pronoun = s.goal.includes(e.key) && /它(?!们)/.test(sentence);
      let issue = false;
      if (e.state === 'gone' && (named || alias || pronoun)) {
        const retrospective =
          /走后|离开后|飞走后|消失后|留下|走了以后|已[经]?走了|刚才|自从|舍不得|会不会回来|走的时候|不在了|走了以后|走了之后|走了多久|那一次/.test(
            sentence
          );
        if (!retrospective) {
          issue =
            (named && (exit.test(sentence) || tangible.test(sentence))) ||
            ((alias || pronoun) &&
              /抚摸|伸手|踢|摸|抱起|解开|放走|还在原地|正在|正从|站在|落在|飞到|靠近|跟前|围着|围绕|盘旋|赶走|奔来|抬头看|捧在|投喂|推了推|伸向|递给|递到|凑到/.test(
                sentence
              )) ||
            departureReset.test(sentence) ||
            (named &&
              /还在|正在|正要|迟迟|马上要|依旧|即将|终于|打算|等着|准备/.test(sentence) &&
              /走|出发|飞|离开|动身|启程/.test(sentence));
        }
      }
      if (named && incompatible(e.evidence, sentence, e.key)) issue = true;
      if (
        named &&
        e.state === 'placed' &&
        s.location !== e.location &&
        tangible.test(sentence) &&
        !moved.test(c.text) &&
        !sentence.includes(e.location)
      )
        issue = true;
      if (
        named &&
        e.state === 'packed' &&
        e.id === c.id &&
        tangible.test(sentence) &&
        !/又拿出|取出|重新|接过|收好|放好/.test(sentence)
      )
        issue = true;
      if (issue)
        return (
          '这件事已经发生在第' +
          e.day +
          '天的「' +
          e.location +
          '」：' +
          e.evidence +
          '。不要再演一遍或倒退。写它留下的影响，或者主角此刻完全不同的行动。'
        );
    }
  }
  return '';
}
