import { windows } from './calendar.ts';
import { isMuted } from './memory.ts';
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
    同地最后画面只供确认物件: last?.scene.action || undefined,
    已经离开此处: gone.length ? gone : undefined,
    限制: '在这个地方就地做决定。职业、私下经历和旧计划里的场所或器材不会跟着人走。不能把别的营业场所搬过来。已错过的机会可以造成失败。',
  };
}

export function outOfFrame(s: Save, action: string) {
  if (s.remote) return false;
  const arrivals =
    /走进|走入|走到|跑进|跑到|钻进|冲进|冲到|踏进|踏入|进入|回到|前往|抵达|来到|赶到|闯进|跨进|跨入/;
  for (const place of s.book.places) {
    if (place === s.location || s.location.includes(place) || place.length < 2) continue;
    const name = place.length > 3 ? place.slice(-3) : place;
    if (s.location.includes(name)) continue;
    for (const clause of action.split(/[，。！；\n]/)) {
      if (!clause.includes(name) || unreal.test(clause)) continue;
      const before = clause.slice(0, clause.indexOf(name));
      const after = clause.slice(clause.indexOf(name) + name.length);
      if (
        /^(?:的)?(?:旁边|外围|门前|门口|门外|外面|外侧|对面|隔壁|方向|入口|楼下|窗外|窗前|附近|边上)/.test(
          after
        )
      )
        continue;
      const visits =
        /走向|冲向|奔向|跑向/.test(before) &&
        /对街|巷口|马路|街口|奔过|穿过|远处|赶往/.test(before) &&
        /敲|推开|钻|迈进|进去|踏进|买|卖|柜台|门铃|坐下|拉开/.test(
          action.slice(action.indexOf(clause) + clause.length)
        );
      if (
        (visits || arrivals.test(before)) &&
        !/看着|提起|听说|仿佛|没能|无法|不要|不能|不想|别去|决定|想去|正要|回忆|想起|离开|那天/.test(before)
      )
        return true;
    }
  }
  return false;
}

/** Re-evaluate from the same day's visible record on every fork and
 * reload. No durable flag can outlive a replacement on the next day. */
export function settingIssue(s: Save, c: Command, p: Scene) {
  const action = p.action.replace(/[「“][^」”]*[」”]/gu, '');
  if (!action) return '';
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
