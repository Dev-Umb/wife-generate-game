import { windows } from './calendar.ts';
import { castName } from './voices.ts';
import { referenceIssue } from './reference.ts';
import { atDoor, leftScene } from './commands.ts';
import { effectContext } from './effects.ts';
import { isMuted } from './memory.ts';
import { objectHistory } from './objects.ts';
import { carried, custodyIssue } from './inventory.ts';
import type { Save, Command, Scene } from './types.ts';

/** Test concrete interactions only. Mentioning, watching or remembering
 * a departing thing does not put it within arm's reach. Names come from
 * user-authored world rules and the visible conversation. */
const leaves = /升进|升入|升空|飘走|飘远|飞走|飞远|驶离|开走|沉入|沉没|被带走|消失在|消失了|化为灰烬|烧成灰/;
const unreal =
  /要是|假如|如果|万一|假设|还没|尚未|(?:并|根本)没|明天|明早|昨天|当初|回忆|据说|想起|想到|记得|想象|打算|准备|等会|等下|即将|就要|快要|之前|仿佛|照片|画里|梦里|好像|似乎|希望|能否|[吗呢？?]/;
const direct =
  /攥|抓|握|坐进|坐上|登上|打开|拉开|扳动|扣上|关上|扯|拍了拍|摸|抚|擦|按下|抱住|捡起|捧|贴在|贴上|抵住|靠在|靠着|伸进|走进|取下|拉住|扶住|提起|投进|投入|投到|放进|放入|放到|放在|塞入|塞进|插进|挂在|取出|掏出|拴在|系在|抱起|拎起|举起|捏住|接过|揣进/;
function touching(action: string, noun: string, sight = false) {
  if (noun.length < 2 || !action.includes(noun)) return false;
  return action.split(/[。！？；\n]/u).some((sentence) => {
    if (/回忆|梦里|想起|想象|当初|如果|要是|假如/.test(sentence)) return false;
    return sentence.split(/[，、]/u).some((clause) => {
      const pos = clause.indexOf(noun);
      if (pos < 0) return false;
      const before = clause.slice(0, pos);
      if (unreal.test(before.split(direct)[0])) return false;
      if (
        /没(?:再|有)?|无法|未能|不再|另一|又一|换了|新来的|新的|备用|第二|第三|剩下的|模型|图案|印着|画着|写着|画出|画下|倒影|照片|仿制|指着|空位|比划|等着|试图/.test(
          before
        )
      )
        return false;
      if (
        /^(?:上|里)?的?(?:倒影|影子|照片|图案|模型|轮廓|残骸|碎片|留下|原来|曾经|离去|消失|升空|飘走|底座)/.test(
          clause.slice(pos + noun.length)
        )
      )
        return false;
      return (
        direct.test(before.slice(-16)) ||
        (sight && /看清|看到|看见|凝视|盯着|凑近|细看|端详/.test(before)) ||
        (/[把将从在]/.test(before) && direct.test(clause.slice(pos + noun.length)))
      );
    });
  });
}
export function departures(text: string) {
  const nouns: string[] = [];
  for (const part of text.replace(/[「“][^」”]*[」”]/gu, '').split(/[，。；！？\n]/)) {
    const where = part.search(leaves);
    if (where < 2 || unreal.test(part)) continue;
    const words = part
      .slice(0, where)
      .replace(/(?:刚刚|已经|慢慢|终于|渐渐|缓缓|刚才|早就|就|正|也|才|又|被|已|刚|都|还)+$/, '');
    if (words.length < 2 || /[想能会没不]/.test(words.slice(-2))) continue;
    nouns.push(words.slice(-2));
  }
  return nouns;
}

// A freshly missed opportunity matters even without an explicit touch.
// Do not let the writer roll the clock back with a qualifying adjective
// (e.g. describing a departing vessel as "still waiting for departure").
export function restoredAfterDeparture(text: string, noun: string) {
  return text.split(/[。！？；\n]/u).some((sentence) => {
    const pos = sentence.indexOf(noun);
    if (
      pos < 0 ||
      /回忆|那天|想起|昨天|假如|仿佛|上一秒|照片|投影|梦|要是|明天|另一|又一|新的|补来|备用|明日|第二/.test(
        sentence
      )
    )
      return false;
    const before = sentence.slice(Math.max(0, pos - 17), pos);
    const after = sentence.slice(pos + noun.length);
    if (/^(?:的)?(?:影|空位|方向|照片|位置|残骸|底座|轮廓|原来|留下|升空后|驶离后|离开后|消失后)/.test(after))
      return false;
    return (
      /(?:尚未|即将|正要|快要|还没|马上)[^，。]{0,7}(?:升空|飞走|开走|驶离|离开|出发)|(?:看着|盯着|指向|面前|望着|伸手|对着|走向|靠近|走到).{0,5}(?:空荡荡|空空|眼前|面前|手边|一旁|手里|空的|仍在)/.test(
        before
      ) ||
      /^(?:还|仍|依然|照旧)(?:没|在原地|停在)|^(?:即将|正要|快要|还没|尚未).{0,4}(?:升空|飞走|开走|驶离|离开|出发)/.test(
        after
      ) ||
      (/走向|走到|站在|靠近|来到|跑向/.test(before) &&
        /塞|扔进|投入|投了|放进|拿出|钻进|按下|打开|拉开|登上|伸手/.test(after))
    );
  });
}

// Infer immovable fixtures from the author's own locative phrases. A
// bath, kiln, etc. inside a house is not available on a walk. Quoting the
// author is also useful for less common objects in invented settings.
const indoors = /公寓|住宅|小屋|套间|房间|阁楼|卧房|卧室|浴室|家里|客厅|厨房|楼内|室内|屋里|家$/;
const exterior = /屋顶|房顶|天台|楼顶|阳台|门外|门口|街口|大门前|楼外|窗外|露台/;
export function fixtures(s: Save, c: Command) {
  if (s.remote) return [];
  const facts = [s.seed.world, s.book.world, s.seed.rules, s.seed.premise, s.book.premise, s.goal].join('。');
  const locations = [
    '自家',
    '自己家',
    '家里',
    '家中',
    '家里的',
    '她家',
    '他家',
    ...s.places.filter((p) => p.length >= 2),
  ];
  const fixed = new Map<string, string>();
  for (const home of locations) {
    if (!facts.includes(home) || s.location === home) continue;
    const here = s.location.includes(home) && !exterior.test(s.location);
    if (here || (home.includes('家') && indoors.test(s.location) && !exterior.test(s.location))) continue;
    for (const suffix of facts.split(home).slice(1)) {
      const noun = suffix.match(
        /^(?:里|内|中)?的?(?:那(?:台|座|个|架|扇|口)|一(?:台|座|个|架|扇|口))?([\p{Script=Han}]{2,7}?)(?:里面|旁边|里|内|旁|边缘|底下|下方|上方|门口|顶部|深处)/u
      )?.[1];
      if (!noun || /自己|或者|还是|公寓|城市|希望|如果|手臂|口袋|面前|身边|朋友|另一/.test(noun)) continue;
      if (s.location.includes(noun) || carried(s).some((x) => x.label.includes(noun))) continue;
      if (
        !/房|阁|门|柜|床|墙|柜|梯|台|屋|亭|塔|池|井|钟|碑|缸|炉|桥|船坞|仓库|管道|水箱|车间|窗|机器|机房|仪器|水槽|大树|石像|琴|风车/.test(
          noun
        )
      )
        continue;
      const placed = [
        ...s.turns
          .filter((t) => !t.remote && t.location === s.location && !isMuted(s, t.id))
          .slice(-6)
          .flatMap((t) => [t.text, t.scene.action]),
        c.text,
      ].some(
        (text) =>
          text
            .split(/[。？！；!?]/)
            .some(
              (clause) =>
                clause.includes(noun) &&
                !unreal.test(clause) &&
                /搬上|搬来|运来|送来|搬进|安装|装上|抬上|抬来|拖到|早就有|另有|也有/.test(clause)
            ) && !/[?？]/.test(text)
      );
      if (!placed) fixed.set(noun, home);
    }
  }
  return [...fixed].map(([noun, home]) => ({ noun, home }));
}

export function fixtureIssue(s: Save, c: Command, action: string) {
  if (!action || s.remote) return '';
  for (const { noun, home } of fixtures(s, c)) {
    if (!action.includes(noun)) continue;
    for (const sentence of action.split(/[。！？；\n]/)) {
      if (
        !sentence.includes(noun) ||
        /回忆|昨天|当初|想起|想象|想念|听说|提起|看不见|照片|画面中|屏幕|手机里|图上|[画写]了|画着|描绘|仿佛|好像|如果|要是|打算|计划|[“「]/.test(
          sentence
        )
      )
        continue;
      if (
        touching(sentence, noun, true) ||
        /^(?:内|里|中)的[^，。！？]{1,9}(?:放掉|清空|移走|倒掉|搬走|取走|拿走|弄碎|推开|打开|关上)/.test(
          sentence.split(noun)[1] || ''
        ) ||
        (/(?:亲眼|刚刚|现在)(?:看|见|瞧)|就在我眼前/.test(sentence.split(noun)[0]) &&
          /^(?:里|内|边|旁|中|上|下)/.test(sentence.split(noun)[1] || '') &&
          !/视频|监控|录像|回放|直播|画面|镜头/.test(sentence)) ||
        /^(?:里面?|中|旁边?|上面?|边缘)(?:的)?(?:空|还|就|只剩|只留|有|没|放|躺|摆|剩|留下|依旧|传来|坐)/.test(
          sentence.split(noun)[1] || ''
        ) ||
        /拧|搬|扔|解开|伸手|走到|接过|碰到|取出|打开|推开|转头看|回头|排水|水流|探出|捧起|钻出|转身|舀|晾在|丢进|边缘|靠近|面前|就在/.test(
          sentence
        )
      ) {
        return (
          '「' +
          noun +
          '」在「' +
          home +
          '」，并不在「' +
          s.location +
          '」。留在眼前的地方，改用这里的人和事。'
        );
      }
    }
  }
  return '';
}

/** Only include a recent actually visible shot. A workplace, a past
 * location and a proposed plan do not supply props for the current scene. */
export function stage(s: Save, c: Command) {
  if (s.remote) return;
  const last = s.turns
    .filter((t) => !t.remote && t.day === s.day && t.location === s.location && !isMuted(s, t.id))
    .at(-1);
  const gone = departures(c.text);
  return {
    在这里完成: s.location,
    上一幕离场:
      last && last === s.turns.at(-1) && leftScene(s, last)
        ? '对方刚刚离开了。别让她继续坐在原处。重逢、追上或回头需合乎这次的行动。'
        : undefined,
    延续至今的变化: effectContext(s, c),
    门口: atDoor(s, c) ? '玩家在门槛外，能否进屋须由主人回应。未入内看不到室内情形。' : undefined,
    物件去向: objectHistory(s),
    异地设施不在眼前:
      fixtures(s, c)
        .map(({ noun, home }) => noun + '在' + home)
        .join('，') || undefined,
    同地最后画面只供确认物件: last?.scene.action || undefined,
    已经离开此处: gone.length ? gone : undefined,
    限制: '在这个地方就地做决定。职业、私下经历和旧计划里的场所或器材不会跟着人走。不能把别的营业场所搬过来。已错过的机会可以造成失败。',
  };
}

// A discovered point of interest can be inside the current location.
// Ground that relation in the author's world, never in the draft being
// checked. A distinct map location or an explicit journey stays distinct.
function withinSite(s: Save, place: string, action: string) {
  if (
    !action.includes(place) ||
    s.book.places.includes(place) ||
    s.seed.rules.includes(place) ||
    /离开|走出|跑出|驶出|穿过马路|搭车|打车|对街|另一头的街|街对面|赶往|返程/.test(action)
  )
    return false;
  const anchors = [s.seed.world, s.seed.premise, s.seed.rules].join('。').split(/[。！？；\n]/);
  const fixture = place.replace(/(?:摊位|摊子|小摊|摊|档口|货架|柜台)$/, '');
  return anchors.some((sentence) => {
    const i = sentence.indexOf(s.location);
    if (i < 0) return false;
    const local = sentence.slice(i + s.location.length).split(/[，,]/)[0];
    if (/不含|没有|不存在|不卖|禁止|不许|门外|外边|对面|隔壁|附近|不在/.test(local)) return false;
    if (/^(?:里|内|中|内部|里面)(?:有|设有|开着|的)/.test(local) && local.includes(place)) return true;
    return (
      fixture !== place &&
      fixture.length >= 2 &&
      /市场|集市|市集|早市|夜市|商场|商店|货铺|商铺|展会|集会|庙会/.test(s.location) &&
      /出售|供应|售卖|卖|贩售|展出/.test(local) &&
      local.includes(fixture)
    );
  });
}
export function outOfFrame(s: Save, action: string) {
  if (s.remote) return false;
  const arrivals =
    /(?:走|跑|冲|钻|踏|闯|跨|拐|驶|溜|折|绕|赶|转|挤|迈|踱|躲|搬|蹿|闪|逃|退|跳)(?:进|到|入)|进入|回到|前往|抵达|来到|骑到|直奔|奔赴|(?:^|她|他|终于|刚|又|已经|转身|径直|直接|人|都|现在|特意|偷偷)(?:到了|去了)$/;
  if (
    !unreal.test(action) &&
    /(?:转身离开|冲出|跑出|离开了).{0,36}(?:直奔|冲进|跑进|拐进|走进|钻进|抵达|赶到).{1,24}(?:敲|拍|推门|开门|进门|走到|递交|买下|坐下|排队|刷卡|按铃)/.test(
      action
    )
  )
    return true;
  if (
    !unreal.test(action) &&
    /(?:骑|开车|打车|搭车|乘车|坐车).{0,36}(?:绕到|拐进|走进|骑到|驶入|驶进|抵达).{0,14}(?:店|铺|街|公园|道场|影院|广场|车站|码头)/.test(
      action
    ) &&
    !action.includes(s.location)
  )
    return true;
  for (const place of s.places) {
    if (place === s.location || s.location.includes(place) || place.length < 2) continue;
    if (withinSite(s, place, action)) continue;
    const region = place.split('的')[0];
    const structure = place.match(
      /(?:^|的)(?:老|新|旧)?([\p{Script=Han}]{1,5}(?:塔|楼|桥|台|阁|坝|殿|亭|馆|站))(?:顶|平台|天台|顶楼|屋顶|楼顶)$/u
    )?.[1];
    if (
      structure &&
      !s.location.includes(structure) &&
      s.places.filter((p) => p.includes(structure)).length === 1 &&
      !/望向|看(?:向|着|见)|远处|那边|从前|倒影|窗外|照片|画里|隔着|回忆|离开|远远/.test(action) &&
      action.split(/[，。！？；\n]/).some((part) => {
        const [before, after] = part.split(structure);
        return (
          after &&
          /^(?:的)?(?:平台|栏杆|顶上|天台|顶部|屋顶)/.test(after) &&
          /(?:站|蹲|坐|落|堆|覆盖|积满|铺满|回|走|来到|抵达|守)在?了?$/.test(before)
        );
      })
    )
      return true;
    const references = [
      place,
      place.slice(-3),
      ...(/(?:街|路|市场|码头|港|站|车站|公园|广场|剧场|医院|球场|学校|海边|商店|剧院)$/.test(region)
        ? [region]
        : []),
    ];
    for (const clause of action.split(/[，。！；\n]/)) {
      const name = references.find((k) => k.length >= 2 && clause.includes(k) && !s.location.includes(k));
      if (!name || unreal.test(clause)) continue;
      const before = clause.slice(0, clause.indexOf(name));
      const after = clause.slice(clause.indexOf(name) + name.length);
      if (
        /^(?:的)?(?:旁边|外围|门前|门口|门外|外面|外侧|对面|隔壁|方向|入口|楼下|窗外|窗前|附近|边上)/.test(
          after
        )
      )
        continue;
      // A direction alone isn't an arrival. The next clause can show
      // that someone is already using a fixture at that other place.
      const atDestination =
        !after &&
        name === place &&
        /^[，。；]\s*(?:她|他|它)?(?:随即|立刻|径直|伸手|顺手)?(?:按响|按下|敲响|叩响|推开|刷卡|买票|投币|排队|进门|坐下|落座|买下)/u.test(
          action.slice(action.indexOf(clause) + clause.length)
        );
      const visits =
        /走向|冲向|奔向|跑向/.test(before) &&
        (atDestination ||
          /^(?:去|找|打听|问|拿|取|买|卖|与|给|送|登|探望|敲|推开|坐下|替|借)/.test(after) ||
          (/对街|巷口|马路|街口|奔过|穿过|远处|赶往/.test(before) &&
            /敲|推开|钻|迈进|进去|踏进|买|卖|柜台|门铃|坐下|拉开/.test(
              action.slice(action.indexOf(clause) + clause.length)
            )));
      const here = [s.book.name, '她', '他', '它'].some((x) => before === x + '在');
      const present =
        (here ||
          /(?:正|已经|站|坐|等|蹲|守|停|躲|留|待|跑|落|趴|倚|靠|躺|挤|跪|出没|出现|依然|现在|此刻)在了?$/.test(
            before
          )) &&
        !/视频|画面|屏幕|倒影|海报|照片|回放|镜头里|手机里|监控|直播/.test(before) &&
        !/^(?:的)?(?:照片|方向|倒影|海报|名字|字样|传单|画面|回忆|招牌|模型|旧址|剪影|地图)/.test(after);
      if (
        (visits || present || arrivals.test(before)) &&
        !/看着|提起|听说|仿佛|没能|无法|不要|不能|不想|别去|决定|想去|正要|回忆|想起|离开|那天|要去|还没|没有|没去|已经离开/.test(
          before
        )
      )
        return true;
    }
  }
  return false;
}

/** Compare only a single, explicit hair colour, not accessories or a
 * colour from elsewhere in a visual description. Ambiguous subjects,
 * lighting, disguises and visible style changes are left to the reader. */
function hairColour(text: string) {
  const shades = [
    ...text.matchAll(
      /(银白|雪白|乌黑|漆黑|棕红|金黄|[黑白银灰金红蓝绿紫棕褐粉橙青])(?:色)?的?(?:长直|长卷|长|短|齐肩|直|卷|碎|头)?发(?!饰|带|绳|夹|卡|箍|圈|簪|冠|钗)/g
    ),
  ];
  if (shades.length !== 1) return;
  return shades[0][1]
    .replace(/银白|雪白|银|灰/, '白')
    .replace(/乌黑|漆黑/, '黑')
    .replace(/金黄/, '金')
    .replace(/褐|棕红/, '棕');
}
function appearanceIssue(s: Save, c: Command, action: string) {
  if (!action.includes('发') || (!action.includes(s.book.name) && !/(?:^|[。！])她/.test(action))) return '';
  const shade = hairColour(action);
  if (
    !shade ||
    /你的?|玩家|照片|小时候|从前|过去|画上|画里|灯光|映成|映得|阳光|照得|像是|仿佛|似的|女孩|男孩|少女|青年|少年|顾客|客人|路人|同事|朋友|女人|男人/.test(
      action
    ) ||
    (s.seed.player && action.includes(s.seed.player)) ||
    s.book.cast.some((x) => action.includes(castName(x)))
  )
    return '';
  const current = hairColour(s.book.look);
  if (!current || current === shade) return '';
  const change = /染发|染成|染回|假发|挑染|渐变|发色.{0,6}变|变身|变色|易容|伪装|变装/;
  if (
    change.test(s.book.look + c.text + action) ||
    s.turns.some((t) => !isMuted(s, t.id) && change.test(t.text + t.scene.action + t.scene.line))
  )
    return '';
  return '角色原有发色与当前描述冲突。请核对外观设定，避免描写头发和衣着，写行动带来的结果。';
}
/** Re-evaluate from the same day's visible record on every fork and
 * reload. No durable flag can outlive a replacement on the next day. */
export function settingIssue(s: Save, c: Command, p: Scene) {
  const action = p.action.replace(/[「“][^」”]*[」”]/gu, '');
  const conflict = custodyIssue(s, c, p) || appearanceIssue(s, c, action) || referenceIssue(s, c, action);
  if (conflict) return conflict;
  if (
    /亲眼(?:看|见|瞧)|刚刚看(?:到|见)|眼下|就在我眼前/.test(p.line) &&
    !/昨天|上次|当时|那天|以前|曾经|视频|监控|录像|回放|直播|画面|镜头/.test(p.line)
  ) {
    const outside = fixtureIssue(s, c, p.line);
    if (outside) return outside;
  }
  if (!action) return '';
  const wrongFixture = fixtureIssue(s, c, action);
  if (wrongFixture) return wrongFixture;
  if (outOfFrame(s, action))
    return '角色在旁白里去了另一处。把镜头留在「' + s.location + '」，不要跳到其他地方或在那里发生的事。';
  if (
    p.line &&
    /(?:她|他|^|[，。])(?:再也|此后|一直|没有|没|不)(?:再|有|多|也没|没再)*(?:说话|开口|出声|说什么|吭声|说一个字)[。…！\s]*$/u.test(
      action
    )
  )
    return '旁白写了不再说话，随后却有对白。保留一个与说话相容的动作。';
  const local = s.turns.filter((t) => !t.remote && t.location === s.location && !isMuted(s, t.id));
  const today = local.filter((t) => t.day === s.day).flatMap((t) => [t.text, t.scene.action]);
  const latest = [...today, c.text];
  const away = new Set<string>();
  for (const part of latest) {
    for (const noun of away) {
      const pos = part.indexOf(noun);
      if (
        pos >= 0 &&
        /换来|新来|另一个|另一辆|送来|归来|回来|返回|折返|重新出现|新的一|又来|又到|第二辆|重新靠岸/.test(
          part.slice(Math.max(0, pos - 8), pos + 10)
        )
      )
        away.delete(noun);
    }
    for (const noun of departures(part)) away.add(noun);
  }
  for (const noun of away)
    if (touching(action, noun) || restoredAfterDeparture(action, noun))
      return '「' + noun + '」已经离场。它不在手边，换一个在场的人能做的动作。';
  for (const rule of windows(s.seed, s.book)) {
    const sentence = rule.activity.split(/[，,]/)[0];
    if (!leaves.test(sentence)) continue;
    const subject = sentence.split(/会|将|就|乘|随|开始|缓缓|慢慢|升空|驶离|开走|飞走|飘走/)[0];
    const noun = subject.slice(-2);
    if (!touching(action, noun)) continue;
    const place = s.places.find((x) => subject.includes(x) && x.length >= 2);
    const gone = s.period > rule.valid[0] && !rule.valid.includes(0) && !rule.valid.includes(5);
    if (gone || (place && place !== s.location && !action.includes(place)))
      return (
        '现场不能再操作「' + noun + '」。遵守地点和离场时间「' + rule.source + '」。让角色留在此刻的地点。'
      );
  }
  // Describing the back of a mural or sign isn't how the object moves
  // into the room. A dated photo, carried item or visit is a valid bridge.
  const here = [s.location, c.text, ...local.slice(-5).flatMap((t) => [t.text, t.scene.action])];
  const words = here.join('。');
  for (const m of words.matchAll(
    /在([\p{Script=Han}]{2,10}?)(?:的)?(?:背面|正面|侧面|表面|上面|上|背后)(?:偷偷|悄悄|亲手)?(?:画|写|刻|涂|留)/gu
  )) {
    const object = m[1];
    if (!touching(action, object, true) || s.location.includes(object)) continue;
    if (
      local.some((t) => t.scene.action.includes(object)) ||
      here.some(
        (t) =>
          t.includes(object) &&
          /带来|搬来|拿出|掏出|就在|面前|指着|拿着|扛着|捧着|照片|相片|图片|拍了|发给|递给|走到|来到/.test(t)
      )
    )
      continue;
    if (/照片|相片|手机上|图里|画面里|屏幕/.test(action)) continue;
    return '玩家提到以前在「' + object + '」上的创作，不等于实物就在这里。留在现场，回应玩家说的话。';
  }
  return '';
}
