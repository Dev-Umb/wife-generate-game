import { visibleParts } from './voices.ts';
import { quietQuestion } from './questions.ts';
import { DraftChecks } from './revision.ts';
import { grams, norm, isMuted, visibleTurns, settlement } from './memory.ts';
import { renewedWish } from './resumption.ts';
import { phaseShift, timeIssue } from './timeline.ts';
import { solo } from './commands.ts';
import { clockIssue } from './calendar.ts';
import { settingIssue } from './setting.ts';
import { wantsReply } from './solitude.ts';
import { calledGuest, isAddress } from './reference.ts';
import type { Scene, Save, Command, Turn } from './types.ts';

export function similarity(a: string, b: string, n = 2) {
  const x = grams(norm(a), n),
    y = grams(norm(b), n);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const word of x) if (y.has(word)) shared++;
  return (2 * shared) / (x.size + y.size);
}
const question = (line: string) => /[?？]$/.test(line.replace(/[”」\s]+$/g, ''));
const observe =
  /(?:端详|观察|打量|察看|翻看|仔细看|检查|审视|研究|细看|凝视|摩挲|抚摸|盯着|目光|注视|发现|看着|辨认|解读|解释|分析|分辨)/;
const followThrough =
  /送到|交给|转身离开|完成|换掉|决定|拒绝|装好|接通|放弃|丢掉|成功|离开了|递给|答应|修复了|拆除|摔碎|取消|卖出|交出|按下|启动|写下|收起|合上/;
// Picking up an object for a closer look can still stall. Receiving
// something just offered by the player changes who is holding it.
function tookOffer(player: string, action: string) {
  if (
    !player
      .split(/[，。！？；\n]/)
      .some(
        (part) =>
          /递给|交给|交到|递到|送给|递过去|塞给|递出|放到.{0,6}手/.test(part) &&
          !/没|不|如果|要是|假如|打算|准备|能否|要不要|想把|试图/.test(part)
      )
  )
    return false;
  return action
    .split(/[，。！？；\n]/)
    .some(
      (part) =>
        /(?:接过|收下|签收|接下|收好了)(?!话|视线|目光|她的眼神|来)/.test(part) &&
        !/没|不|尚未|并未|拒绝|要是|如果|试图|犹豫|准备|打算|正要|想要|似乎|差点|刚要|能否|要不要|过去|刚才|昨天/.test(
          part
        )
    );
}
function examining(t: string, player = '') {
  // Glancing aside while sitting down or leaving is incidental. A scene
  // consisting only of another inspection still counts as an examination.
  return (
    observe.test(t) &&
    !followThrough.test(t) &&
    !tookOffer(player, t) &&
    !/坐下|坐到|坐在.{0,7}身边|拖.{0,4}(?:椅|凳)|挪.{0,6}身边|放下.{0,5}(?:筷|勺|杯)|起身离开|付了钱|结了账|答应了/.test(
      t
    )
  );
}

// The visible evidence is the source of truth. A plausible, invented summary is not.
export function groundChange(scene: Scene) {
  if (
    scene.goalProof &&
    scene.goalStatus === 'achieved' &&
    [scene.action, scene.line].some((x) => x.includes(scene.goalProof!))
  ) {
    scene.change = scene.goalProof;
    return;
  }
  const shown = visibleParts(scene).join('。');
  if (norm(scene.change).length > 4 && norm(shown).includes(norm(scene.change))) return;
  if (scene.guest) {
    scene.change = (scene.guest.name + '：' + scene.guest.line).slice(0, 96);
    return;
  }
  const sentences = scene.action
    .split(/[。？！；\n]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 5);
  const excerpt = sentences.at(-1) || scene.action || scene.line;
  scene.change = excerpt.length <= 60 ? excerpt : excerpt.slice(0, 59) + '…';
}
export const repeatFocus = (turns: Pick<Turn, 'scene'>[], s?: Save) => {
  const tail = turns.slice(-3);
  if (tail.length < 3) return [];
  // The cast and the stage can legitimately stay the same for hours.
  // Do not mistake the protagonist's own name for a recurring puzzle.
  const keys = tail[0].scene.cues.filter((k) => !s || (k !== s.location && !isAddress(s, k)));
  return [...new Set(keys.filter((k) => tail.every((t) => t.scene.cues.includes(k))))];
};
export { settlement };
/** Check the cited sentence, not an unrelated time or gesture elsewhere
 * in the scene. A postponement without a date leaves this week playable. */
export function decisionEvidence(status: Scene['goalStatus'], proof: string) {
  if (status === 'achieved') return true;
  if (
    /[?？]|不(?:会|肯|想|打算|曾|会再|愿意?)?放弃|没(?:有|打算)?放弃|不会推迟|不延期|取消延期|不再推迟|谁说|假如|如果/.test(
      proof
    )
  )
    return false;
  const later =
    /下(?:个)?周|下礼拜|下星期|下(?:个)?月|下季|明年|下个季度|无限期|这周.{0,10}不|本周.{0,10}不|下次开学/.test(
      proof
    );
  if (status === 'deferred') return later;
  if (
    status !== 'released' ||
    later ||
    /暂时|暂且|改天|改日|改期|迟点|回头再|以后再|过两天|下回|下次|再试|[今明后]天|今晚|这次|今天先|先算了|稍后|还会|再说/.test(
      proof
    )
  )
    return false;
  return /放弃|不再|不打算再|不会再|再也不|决定不|作废|撕碎|撕了|撕掉|丢掉|扔掉|打消|就此打住|到此为止|永远不|彻底不/.test(
    proof
  );
}
/** A change of topic or someone's guess doesn't close the character's goal.
 * Keep a verbatim receipt for every lasting decision in the chapter. */
export function groundGoal(s: Save, c: Command, scene: Scene) {
  delete scene.resumed;
  delete scene.resumeProof;
  delete scene.resumeFrom;
  const decision = settlement(s);
  if (decision && decision.scene.goalStatus !== 'achieved' && !c.alone && !changesSubject(c)) {
    const words = renewedWish(s.goal, c.text, scene.line);
    if (words) {
      scene.resumed = true;
      scene.resumeProof = words;
      scene.resumeFrom = decision.id;
      scene.goalStatus = 'open';
    }
  }
  const proof = scene.goalProof?.trim() || '';
  const status = scene.goalStatus;
  if (!['achieved', 'released', 'deferred'].includes(status || '')) {
    scene.goalProof = '';
    delete scene.goalSources;
    return;
  }
  const exact = proof.length >= 3 && [scene.action, scene.line].some((x) => x.includes(proof));
  if (decision || !exact || !decisionEvidence(status, proof)) {
    scene.goalProof = '';
    delete scene.goalSources;
    scene.goalStatus = 'open';
  }
}
const stopPhrases = /好像|似乎|仿佛|忍不住|终于|看着|慢慢|小心翼翼|没有|什么|这个|那个|从来|不可|知道|不是/g;
export function repeatedAction(s: Save, scene: Scene) {
  const remove = [s.location, s.book.name, s.seed.player, ...s.places].filter((x) => x.length >= 2);
  const core = (line: string) =>
    remove.reduce((str, name) => str.replaceAll(name, ' '), line).replace(stopPhrases, ' ');
  const parts = grams(core(scene.action), 8);
  if (!parts.size) return false;
  return s.turns.slice(-28).some((t) => {
    if (isMuted(s, t.id)) return false;
    const existing = grams(core(t.scene.action), 8);
    return Array.from(parts).some((k) => existing.has(k));
  });
}
// Consequential verbs with the same object and destination often survive a
// paraphrase even when the rest of the prose is entirely different.
const verbs = [
  /嵌入|嵌进|嵌回|装进|装回|装入|安上|塞入|塞进|插入|插进|镶进|镶入/,
  /拆下|取下|摘下|卸下|拔出|取出/,
  /递给|交给|交到|递到|塞给|送给/,
  /贴上|贴在|贴到|贴回|粘到|粘在/,
  /写下|写上|填上|填入|刻上|刻下/,
  /修好|修复|修完|修补好|补好/,
  /锁上|锁住|关上|关紧|关好|关闭|合上/,
  /扔进|扔到|丢到|丢进|投入|投进|放进|放回|放入/,
  /挂在|挂上|挂回|挂到/,
  /寄出|寄给|寄往|发给|发送到|发往|递交|提交/,
];
function objects(action: string) {
  return verbs.flatMap((verb, i) =>
    action.split(/[。！？\n；]/).flatMap((line) => {
      const match = verb.exec(line);
      if (!match || /没有|没能|还没|并未|准备|打算|想要|不再|另一|新的|第二|最后一|下一/.test(line))
        return [];
      const pos = match.index;
      const before = line
        .slice(Math.max(0, pos - 14), pos)
        .split(/[把将着，]/)
        .at(-1)!
        .replace(/(?:又|再次|重新|轻轻|小心|缓缓|用力)+$/, '');
      const after = line
        .slice(pos + match[0].length)
        .split(/[，。]/)[0]
        .replace(/^(?:了|那|一|这|你|她|个|枚|张|条|只|块|些|本)+/, '');
      return [{ i, before: before.slice(-2), after: grams(after.slice(0, 12)) }];
    })
  );
}
function replaysEvent(s: Save, a: string) {
  const events = objects(a);
  if (!events.length) return false;
  return s.turns
    .filter((t) => !isMuted(s, t.id))
    .slice(-4)
    .some((t) =>
      objects(t.scene.action).some((prev) =>
        events.some((curr) => {
          if (prev.i !== curr.i) return false;
          const sameObject =
            prev.before.length === 2 &&
            prev.before === curr.before &&
            !/她|他|你|我|头|手|身|后|地|上|里|住|来|过/.test(curr.before);
          const terms = [...curr.after].filter(
            (w) => prev.after.has(w) && !/[边里上的中下了]|小心|重新/.test(w)
          );
          return (sameObject && terms.length >= 1) || terms.length >= 3;
        })
      )
    );
}

// Detect successive “take a prop out” shots with different adjectives,
// even if the last camera angle or storage word changed. Only compare
// consecutive beats at the same place, never a return visit.
function pullsTwice(prev: Turn | undefined, s: Save, c: Command, action: string) {
  if (!prev || prev.day !== s.day || prev.location !== s.location || prev.remote || s.remote) return false;
  const lift = /(?:掏出|摸出|抽出|取出|拿出)(?!了?另)([^，。！？；\n]{2,26})/gu;
  if (!lift.test(action)) return false;
  lift.lastIndex = 0;
  const putAway = /放回|塞回|装回|收回|收起|放进|放入|收好|揣回|塞进|还给|放进去/;
  const recent = prev.scene.action;
  const held = /(?:攥着|握着|手里拿着|握紧|手里捏着|攥紧|举着|拎着)([^，。！？；\n]{2,26})/gu;
  for (const m of [...recent.matchAll(lift), ...recent.matchAll(held)]) {
    const object = m[1]
      .split(/(?:并|递给|递到|交给|放在|放到|搁在|摆到|摊开|展开|往|朝|冲|向|轻轻|重重)/)[0]
      .slice(-2);
    if (
      object.length < 2 ||
      /[我你她他的只把本张个枚块支条件一小这那了里]/.test(object) ||
      putAway.test(recent.slice(m.index + m[0].indexOf(object) + object.length) + c.text) ||
      (c.text.includes(object) && /再|另|其他|多|重新|第二/.test(c.text))
    )
      continue;
    if (
      [...action.matchAll(lift)].some((n) => n[1].includes(object) && !putAway.test(action.slice(0, n.index)))
    )
      return true;
  }
  return false;
}

/** A character can have the same job, place, keepsake or hobby tomorrow.
 * An interrupted gesture with yesterday's incidental prop needs a bridge. */
export function carriesOver(s: Save, c: Command, action: string) {
  if (!['advance', 'continue'].includes(c.kind) || s.remote || !action) return false;
  const prior = s.turns.filter((t) => t.day === s.day - 1 && !t.remote && !isMuted(s, t.id));
  const ongoing = [
    s.goal,
    s.book.look,
    s.seed.appearance,
    c.text,
    ...s.items.map((i) => i.label),
    ...s.threads.filter((t) => t.state === 'open' && !isMuted(s, t.source)).map((t) => t.text),
  ].join(' ');
  for (const line of action.split(/[。！？\n]/)) {
    if (
      /昨[晚天夜]|上次|想起|回忆|带来|带回|随身|保存|留下|从.{0,7}(包|兜|柜|箱)|又买|新买|重新|照旧|老样子/.test(
        line
      )
    )
      continue;
    if (
      /(?:刚才|刚刚|方才)(?:还|那|没|未|正|说|提到|被)/.test(line) &&
      !c.text &&
      prior
        .slice(-3)
        .some((t) => t.scene.cues.some((w) => w.length >= 2 && line.includes(w) && !ongoing.includes(w)))
    )
      return true;
    for (const match of line.matchAll(
      /(?:把|拿起|继续|接着|夹起|舀起|拨弄|端起|推开|搅动|捏着|盯着|放下|收起)(?:那|这|手里那|刚才那)[个把杯碗份枚只颗张条片串块支勺瓶盘盒本件]([\p{Script=Han}]{2,12})/gu
    )) {
      const rest = match[1];
      for (const t of prior.slice(-6)) {
        const prop = t.scene.cues.find(
          (w) => w.length >= 2 && rest.startsWith(w) && t.scene.action.includes(w)
        );
        if (!prop || ongoing.includes(prop)) continue;
        if (
          !prior.some(
            (x) =>
              /留着|放好|保存|收好|收进|留给|明天|下次|带回/.test(x.scene.action + x.scene.line) &&
              (x.scene.action + x.scene.line).includes(prop)
          )
        )
          return true;
      }
    }
  }
  return false;
}
function accidentIssue(s: Save, c: Command, a: string) {
  // A confession about yesterday is not a second accident in this shot.
  const mishap =
    /(?:摔(?:了|倒|下|跤|伤|坏|破)|跌(?:倒|下|了)|受伤|撞(?:上|到|伤|倒)|扭伤|滑倒|绊倒|摔了一跤)/;
  const implied = /(.{2,7})(?:就|便|都能|又)(?:摔|跌倒|撞伤|滑倒)/.exec(a);
  if (
    /(?:你|你的?车)(?:刚刚|刚才|刚|方才|突然|一下子|刚又|当场)(?:就|又|不小心)?(?:摔|跌|受伤|撞上|撞到|扭伤|滑倒|绊倒)/.test(
      a
    ) ||
    (implied &&
      !/下次|明天|如果|万一|要是|要不|差点|没|险些|小心|我|她|他/.test(implied[1]) &&
      c.text.includes(implied[1].slice(-2)))
  ) {
    const actual = [
      c.text,
      ...s.turns
        .slice(-2)
        .filter((t) => t.day === s.day && t.location === s.location && !isMuted(s, t.id))
        .map((t) => t.text),
    ];
    if (
      !actual.some((text) =>
        text
          .split(/[，。；！？,\n]/)
          .some(
            (v) =>
              mishap.test(v) &&
              !/昨天|以前|之前|上次|万一|如果|差点|险些|没|不|小心|会不会|仿佛/.test(v.replace('不小心', ''))
          )
      )
    )
      return '玩家没有在眼前遭遇这次意外。不要把别处或以前的经历搬到刚才，原样尊重玩家实际做完的动作。';
  }
  return '';
}
function playerAgency(s: Save, c: Command, a: string) {
  // Narration sometimes uses a proper name in place of a second person,
  // even after reading the instruction to leave the player in control.
  if (s.seed.player.length >= 2 && s.seed.player !== s.book.name) a = a.replaceAll(s.seed.player, '你');
  const accident = accidentIssue(s, c, a);
  if (accident) return accident;
  // "I moved a chair" cannot license "you poured a drink" merely because
  // both clauses use 把. Compare the actual object of each narrated action.
  if (c.kind !== 'use') {
    const actions = c.text.replace(/[“「『"][^”」』"\n]*[”」』"]/g, ' ').split(/[，。；！？,\n]/);
    for (const m of a.matchAll(
      /(?:^|[。！？\n，])你(?:又|突然|径直|随手|一把|赶紧|先|轻轻)?(?:把|将)([^，。！？\n]{2,28}?)(?:轻轻|重重|小心地|顺手|慢慢|直接)?(?:推|送|递|端|放|扔|丢|交|转交|抬|藏|塞|装|带|拉|挪|移|撕|摔|夹|扣|折|扛|提|拍|收|拎|举|拿|搁|锁|解开|打开)/gu
    )) {
      const object = m[1].replace(
        /(?:[一那这][个张只枚碗杯把颗件瓶支根条片本]|自己的|手中的|手里的|面前的)/g,
        ''
      );
      const key = object.slice(-2);
      if (
        key.length === 2 &&
        !actions.some((v) => v.includes(key) && /我|把|将|递|推|抓|拉|拿|送|给/.test(v))
      )
        return '玩家并没有对这件东西做出这个动作。只写角色自己的反应，不替玩家行动。';
    }
  }
  const offered = [
    c.text,
    ...s.turns
      .slice(-2)
      .filter((t) => !isMuted(s, t.id))
      .map((t) => t.text),
  ].join(' ');
  const handover =
    /(?<!给|向|替|帮|朝|为)你(?:刚刚|亲手|特地|刚才|刚|方才|上次|先前)?(?:递来|递过|递给|递出|寄来|送来|送给|交给|交出|塞给|传来|拿出的|发来的|掏出|手中接过)|从你(?:的)?(?:手里|手中|手上)(?:取|接|拿)/;
  if (c.kind !== 'use' && handover.test(a) && !/(?:递|寄|送|给你|拿给|传给|塞|交|发给|掏出)/.test(offered))
    return '玩家只谈到了物品，没交出来。不要写玩家递来任何东西，角色不能接触它。';
  if (
    /你(?:主动|立刻|已经|终于|也)?(?:点头答应|保证了|同意了|答应了|许诺了|拥抱了|承诺了|点了点头|吻了|拉住了她)/.test(
      a
    ) &&
    !/答应|保证|同意|许诺|抱|承诺|点头|吻|拉住/.test(c.text)
  )
    return '你给玩家安排了没有做出的决定或亲密行为，请删除';
  if (
    /(?:^|[。！？\n，])你(?:又|突然|径直|随手|一把|赶紧|先|轻轻)?(?:将|把|伸手|拿起|按下|接过|跳上|放下|拉开|递出|抓起|走到|推开|抬手|点头|摇头|端起|举起|打开|低下头|从.+掏出|凑近|转身离开)/.test(
      a
    ) &&
    !['use', 'move', 'meet'].includes(c.kind) &&
    !/(?:我|^)(?:先|也|随手|来|要|会|轻轻|帮你)?(?:将|把|伸|拿|按|接|跳|放|拉|递|抓|走|推|抬|点|摇|端|举|打|低|从|靠近|凑|离开|转身)/.test(
      c.text
    )
  )
    return '不能用第二人称替玩家完成行动。主角做事时用她的名字或“她”。';
  return '';
}
export function changesSubject(c: Command) {
  if (c.kind === 'divert') return true;
  const text = c.text.trim().replace(/[”」』"'\s]+$/u, '');
  if (
    /别再解释|不要再解释|别重复|说点别的|换(?:一)?个话题|不想聊这个|翻篇|跳出这|别再提(?!醒)|不要再说(?:这个|这件事|了|[，。！；,!]|$)/.test(
      text
    )
  )
    return true;
  // A bare complaint can end a topic. A recalled promise, question or
  // destination in the same turn still needs the original conversation.
  if (/换条路/.test(text) && !/[走去开骑绕风近远]|海边|路口|明天|回家|出发/.test(text)) return true;
  return /^[“「『]?(?:这个|这件事|这话|这事|刚才|上次)?[，, ]?(?:你|我|咱们|我们)?(?:刚才|上次|已经|早就|都|反复)*说过了[！!。.…]*$/.test(
    text
  );
}
export function stepsBack(c: Command) {
  if (
    c.kind === 'talk' &&
    !/[？?]|不想|没有|不愿|舍不得|如果|要是|打算|决定明天|明天|下次/.test(c.text) &&
    /(?:^|[，。！,])(?:我(?:就|先|决定|主动)?)?把[^，。！？]{0,16}(?:机会|时间|空间|舞台|场地|位置|话筒|决定权)(?:都|全|先|暂时|就)?(?:留给|让给|还给|交给)(?!了?(?:我|自己))|我(?:向后|往后|朝后)?(?:退开|退到一旁|退到旁边|退到一边).{0,16}(?:把|让|看|等)/.test(
      c.text
    )
  )
    return true;
  return (
    c.kind === 'talk' &&
    !/[?？]|别等|不想等|要不要|如果|等我|等你答案|等一下|等一等/.test(c.text) &&
    /(?:我|自己|一旁|旁边|坐在|站在|退后|安静|默默|靠在|远远|静静).{0,24}(?:等(?:待|着|候)?|旁观|不打扰|不插手|不出声|静静听|看她|给她留|让她自己|不催|不说话)|你(?:自己)?(?:来决定|做主|决定吧)|我不替你/.test(
      c.text
    )
  );
}
function questionRun(s: Save, turns: Turn[]) {
  return turns.length >= 2 && turns.slice(-2).every((t) => t.day === s.day && question(t.scene.line));
}
export function pacing(s: Save, c: Command, tail: Turn[] = s.turns.slice(-4)) {
  const tired = repeatFocus(tail, s);
  const staticSet = tail.length === 4 && tail.every((t) => t.location === s.location);
  const overExplained = tail.slice(-3).filter((t) => examining(t.scene.action, t.text)).length >= 2;
  const intervention =
    ['divert', 'advance', 'continue', 'resolve', 'act'].includes(c.kind) ||
    (c.kind === 'talk' &&
      (stepsBack(c) || tired.length > 0 || (staticSet && /继续|然后呢|接下来|接着|后来呢/.test(c.text)))) ||
    overExplained ||
    phaseShift(tail, c.text) ||
    changesSubject(c) ||
    /快进|直接跳过/.test(c.text);
  const avoidQuestion = questionRun(s, tail);
  return {
    累次出现的线索: tired,
    转换: intervention,
    节奏: intervention
      ? '跳过解释和检查。从一个已经落地的决定或配角的实际行动切入。顺着玩家的新方向，让旧问题退场。'
      : tired.length || staticSet
        ? '这个场景已充分描述。让角色采取会产生后果的新行动，或让配角、外部变化打断惯性。'
        : '从最后一步接起，允许温柔的闲聊。细微关系变化也算进展。',
    收尾: avoidQuestion ? '角色本轮直接做决定或陈述，禁止以提问作结。' : '避免每回合反问玩家。',
  };
}

// A repeated conditional demand sometimes reverses verb/object order
// ("把某物拆了" vs "拆掉某物") and is invisible to substring checks.
function repeatedDemand(tail: Turn[], line: string, player: string) {
  const condition = /要是|不然|否则|要不我|那我就|要不然|我就|就把|就不|再.{0,6}就/;
  if (!condition.test(line) || /还记得|再说|重复|刚才说|之前说/.test(player)) return false;
  const verbs = /[拆撕毁烧丢扔砸抢摔收赔罚交卖退没换扣]/g;
  const simplify = (v: string) =>
    v.replace(/你的|我的|我会|我就|要是|不然|否则|那就|再不|的话|明天|就把|给我|帮我|别再/g, ' ');
  const keys = grams(simplify(line));
  return tail.some((t) => {
    const old = t.scene.line;
    if (!condition.test(old)) return false;
    return (line.match(verbs) ?? []).some(
      (verb) =>
        old.includes(verb) &&
        [...grams(simplify(old))].some(
          (term) =>
            keys.has(term) &&
            !player.includes(term) &&
            !/[把我你她的了是再就不也那这来给]/.test(term) &&
            [line, old].every((x) => Math.abs(x.indexOf(verb) - x.indexOf(term)) <= 6)
        )
    );
  });
}

/** An explicitly reserved position belongs to the addressee, even when
 * the speaker has already taken a place nearby. Allow declining it. */
export function reservationIssue(text: string, action: string, line: string) {
  const assigned =
    /(?:给|替|为|帮)(?:你|您)(?:特意|先|还)?(?:空|占|预留|让|留)(?:出|了|着|个|下)*([^，。！？；\n]{1,15}(?:位子|座位|位置|号座|座|席|排))/.exec(
      text
    )?.[1];
  if (!assigned || /如果|要是|假如|要不要|没有|不给|没给|不替|不帮|不想/.test(text)) return '';
  const position = assigned.match(
    /(?:倒数)?第[一二三四五六七八九十\d]+(?:排|列)?|[一二三四五六七八九十\d]+号|靠窗|靠门|正中间|最左|最右|最后一排|左边|右边|前排|后排/g
  );
  if (!position?.length) return '';
  // An ordinal for an individual seat cannot also be a row identifier.
  // This is especially easy to transpose when both numbers are identical.
  const chair = assigned.match(/((?:倒数)?第[一二三四五六七八九十\d]+)(?:个|的)?(?:座位|位子|号座|席)/)?.[1];
  if (
    chair &&
    !text.includes(chair + '排') &&
    !text.includes(chair + '列') &&
    [action, line].some((x) =>
      x
        .split(/[，。！？；,\n]/)
        .some(
          (part) =>
            (part.includes(chair + '排') || part.includes(chair + '列')) &&
            /坐|座|落座|就座|挤进|走向|预留|订|找位/.test(part) &&
            !/不是|并非|不在|看向|经过|走过|路过|离开|起身|却|改坐|另找|临时|换到|没坐|旁边|以为|错把/.test(
              part
            )
        )
    )
  )
    return '不要把「' + assigned + '」的座号当成排号。可以不写座号，直接接着发生的事写。';
  // The narrator and the character both address the player as “you”.
  for (const part of [action, line].flatMap((v) => v.split(/[，。！？；,\n]/))) {
    if (
      /你(?:自己|已经|就|也|还是|一直|稳稳地|安|正|却|还|刚才|刚刚|都|仍|仍然)*(?:坐|落座|站|占|待|留)(?:了|在|上|到|着|进|下|回){0,3}/.test(
        part
      ) &&
      !/旁边|旁的|隔壁|邻座|相邻|身边|对面|空位旁|替我|给我|帮我|为我|如果|要是|没能|想让|叫你|请你|你留给/.test(
        part
      ) &&
      position.every((v) => part.includes(v))
    )
      return '「' + assigned + '」是玩家给主角留的，不能写玩家坐在那里。只写主角自己的选择，可以没有坐。';
  }
  return '';
}

// In a message, reports about other people and plans for a later
// rendezvous are legal. A direct handoff to the reader is not.
function handoffByMessage(line: string) {
  return line.split(/[。！？；\n]/).some((sentence) => {
    const words = sentence.replace(/[“「『"][^”」』"\n]*[”」』"]/gu, '');
    if (
      /等(?:我|你|您|到)|回头|明[天早晚]|改天|下次|回来|到时候|见面|碰头|昨天|刚才|那天|上回|当时|如果|要是|假如|想象|真想|没法|不能|无法|不在|开玩笑/.test(
        words
      )
    )
      return false;
    return (
      /(?:我|正|再|快|手里|这边|^|[，,]).{0,18}(?:递给|塞给|递到|推到|塞到|送到)[你您](?:的)?(?:手里|手上|手边|掌心|面前|嘴边|怀里)/.test(
        words
      ) ||
      /(?:递过去|递过来|递给[你您]|手里的|我这[杯碗份块支款个口]|这[杯碗份块支款个口]).{0,18}(?:张嘴|接住|接好了|拿稳|喝一口|尝尝|尝一口|咬一口)/.test(
        words
      ) ||
      /(?:[你您]|快|来|请|^|[，,])(?:先|也|快)?(?:尝尝|试试|尝一口|吃一口|喝一口|接过|拿好)(?:我这|这[杯碗份块支口]|我手里)/.test(
        words
      )
    );
  });
}

// Keep recurring beats independent of the object being handled. A bus
// stopping at its stop or a gesture explicitly denied is not a hesitation.
function hesitation(action: string) {
  return action
    .split(/[，。！？；\n]/u)
    .some(
      (clause) =>
        !/(?:车|船|雨|风|钟|机器|电梯|转盘|唱片)(?![上下的])|(?:没[有能]?|不|未|不曾)(?:再)?[停顿]/u.test(
          clause
        ) &&
        /(?:停住|停下脚步|停顿|[停顿]了(?:有)?(?:顿|停|一?下|半晌|片刻|[一二两三四五几0-9]+秒))/u.test(clause)
    );
}

/** Guardrail over visible prose AND the state delta. No literal plot beats here. */
export function continuityIssue(
  scene: Scene,
  s: Save,
  c: Command,
  quoting = false,
  checks?: DraftChecks
): string {
  const review = checks ?? new DraftChecks();
  const conflict = checkContinuity(scene, s, c, quoting, review);
  if (conflict) return review.reject('continuity', conflict);
  if (
    checks &&
    !quoting &&
    s.remote &&
    c.kind === 'advance' &&
    !c.text.trim() &&
    scene.goalStatus === 'open' &&
    Array.from(scene.line).length > 45 &&
    scene.line.split(/[。？！?!]/u).filter((x) => x.trim()).length > 2
  ) {
    checks.suggest(
      'digest',
      '只挑一件想发给对方的小事，让另一头的人接得上。昨天的事最多点到为止，不发一整篇日记。'
    );
  }
  // One-shot callers (e.g. a memory quotation) still receive a single reason.
  return checks ? '' : (review.findings[0]?.issue ?? '');
}

function checkContinuity(scene: Scene, s: Save, c: Command, quoting: boolean, checks: DraftChecks) {
  const prose = visibleParts(scene).join(' ');
  if (
    /(?:心愿|愿望|目标|任务)(?:已达成|已完成|未竟|进度|完成度)|本章(?:目标|结局|终幕|到此结束)|未竟结局/.test(
      prose
    )
  )
    return '不要在故事里宣读系统判定。只写人当场说的话或实际看到的事。';
  if (
    !scene.title ||
    !scene.change ||
    (!scene.action && ((!s.remote && c.kind !== 'talk' && c.kind !== 'resolve') || !scene.line)) ||
    (!scene.line && c.kind === 'talk' && !s.remote && !(quoting && quietQuestion(c.text)))
  )
    return '缺少场景、回应或可核实的变化';
  if (
    /\<(?:think|script)|作为(?:一个)?(?:AI|语言模型)|输出JSON|<\|im_|\[object Object\]|埋下.{0,14}伏笔|这改变了原本|这(?:个|一)(?:举动|动作|选择|坐|幕)让原本|推动了?剧情|改变了.{0,24}(?:关系|局面|焦点|话题)|彻底切断了.{0,18}(?:日常|联系)|揭开了.{0,8}序幕/i.test(
      prose
    )
  )
    return '只用小说正文，不能出现系统说明';
  const elapsed =
    reservationIssue(c.text, scene.action, scene.line) || timeIssue(c.text, scene.action, scene.line);
  if (elapsed) return elapsed;
  const action = c.text.replace(/[“「『"][^”」』"\n]*[”」』"]/g, '');
  if (
    /我(?:们)?(?:今天|早上|一早)?(?:准时|按时|如约)(?:到|去|来|赶|抵达|走到|出现在)/.test(action) &&
    /你(?:们)?(?:今天|这次|怎么|又|已经|可|足足|都|还是|可真|整整){0,3}(?:迟到了?|来晚了|晚到|晚了(?:半|一|两|几|\d))/.test(
      prose
    )
  )
    return '玩家已经按时抵达，不能改成迟到。写见面后当下的反应。';
  const drift = clockIssue(s.period, scene.action, s);
  if (drift) return drift;
  if (carriesOver(s, c, scene.action))
    return '已经换日。昨日的对话和摆弄物件的动作已经结束，不能让她仍然握着同一件东西。略过旧物，从今天新发生的变化写起。';
  const setting = settingIssue(s, c, scene);
  if (setting) return setting;
  if (/明晚早场|明早晚场|今晚早场|清晨的夕阳|午夜的太阳刚刚升起/.test(prose))
    return '场次与时间前后矛盾。依据原来的约定更正时段。';
  if (
    !/外语|英文|英语|双语|混用|夹杂/.test(s.seed.persona + s.seed.tone + c.text) &&
    (prose.match(/[a-z]{5,}/g) || []).some(
      (word) => ![s.book, s.seed, c.text].some((x) => JSON.stringify(x).includes(word))
    )
  )
    return '正文里夹了未设定的外语单词。请用自然中文重写这一幕';
  if (c.kind === 'quiet' && scene.line) return '此刻玩家只想安静，line 必须为空';
  const persona = [s.seed.persona, s.book.voice, s.seed.limits].join('。');
  if (
    /(?:不|拒绝|禁止|避免)[^，。]{0,12}(?:出气|破坏|毁坏|损坏|砸东西|威胁|恐吓|拿人撒气|暴力|粗暴)/.test(
      persona
    ) &&
    /(?:我|就|小心|信不信|敢)[^，。！？]{0,5}(?:把|将)你[^，。！？]{1,12}(?:拆|砸|烧|摔|扔|撕|毁|炸)|(?:拆|砸|烧|摔|扔|撕|毁|炸)(?:了|掉|光)?你(?:的|家|这|那)/.test(
      scene.line
    ) &&
    !/不会|不能|怎么会|不想|不许|绝不|不该|才不|哪能|从不/.test(scene.line)
  )
    return '这样的要挟违背了她的性格或玩家界限。留住她说话的脾气，把笑点放在自己身上。';
  if (s.remote && scene.line) {
    // No sensory clues travel in an ordinary text message. The world
    // may have its own communication rules; a supplied clip or a call
    // likewise differs from a blind guessing game.
    const blindGuess = /你猜|猜猜|猜一次/.test(c.text) && !/猜的是|猜的什么|当时猜|猜过|之前猜/.test(c.text);
    if (blindGuess && /(?:^|[，。！？…])(?:那|这次|这回)?你(?:可|又|倒是)?猜错/.test(scene.line))
      return '正在猜的是角色本人。用你的口吻只猜一样东西，玩家还没有揭晓。';
    const exceptionalSense = [s.seed.world, s.seed.rules, s.book.law]
      .join('。')
      .split(/[。，！？\n]/)
      .some(
        (rule) =>
          /传音|读心|共享感|千里眼|顺风耳|通感|感应|心灵相通/.test(rule) &&
          !/不能|禁止|无法|不准|不得|不会|不可|没有/.test(rule)
      );
    if (
      !quoting &&
      !exceptionalSense &&
      !/视频|照片|语音|通话|电话|直播|录音|听筒|镜头|传音|读心|共享感|千里眼|顺风耳|通感|感应|心灵相通/.test(
        c.text
      ) &&
      /(?:^|[，。！？…])我(?:现在|刚刚?|这就|已经|都|明明)?(?:看见|看到|听见|听到|闻到|瞧见)(?:了)?/.test(
        scene.line
      ) &&
      (blindGuess ||
        /(?:看到|看见|听到|听见|闻到|瞧见)(?:了)?你(?:那边|身边|身后|正|在|手里|脚边)/.test(scene.line)) &&
      !/之前|昨天|那天|那时|那晚|当时|上次|以前|要是|如果|曾经|我这里|我这边|刚才发|发来的|想象|好像|仿佛/.test(
        scene.line
      )
    )
      return '双方只在发消息。看不到也听不到玩家那边的现场。只依据对方发来的文字回应。';
    // Distinguish a vocative ("妈，…") from talking about someone
    // ("我妈今天…"). A family role or nickname can be player-authored.
    const recipient = scene.line.match(/^([^，,！!、：: ]+)[，,！!、：: ]\s*(.*)/);
    if (
      !quoting &&
      recipient &&
      calledGuest(s, scene.line) &&
      /你|您|请|帮我|劳驾|麻烦|给我|收回去|拿走|过来|等我|快来|别再|不用了|听我说/.test(recipient[2]) &&
      !/^(?:他|她|你问|你知道|人家|刚才|昨天|刚刚|那边|我和|我跟)/.test(recipient[2]) &&
      ![s.seed.playerRole, s.seed.relation, s.book.relation].some((v) => v.includes(recipient[1])) &&
      !s.turns.some((t) => !isMuted(s, t.id) && t.text.includes('叫我' + recipient[1]))
    )
      return '收件人是玩家「' + s.seed.player + '」，不是配角。别称呼别人，直接把事情说给玩家听。';
    const role = scene.line.match(
      /(?:^|[。！？…])\s*(姐姐?|哥哥?|妈妈?|爸爸?|妹妹|弟弟|外婆|奶奶|爷爷|外公)[，、。！]/
    )?.[1];
    if (
      role &&
      s.book.cast.some((v) => v.includes(role)) &&
      ![s.seed.player, s.seed.playerRole, s.seed.relation, s.book.relation, c.text].some((v) =>
        v.includes(role)
      ) &&
      !s.turns.some((t) => !isMuted(s, t.id) && t.text.includes('叫我' + role))
    )
      return '收件人是玩家本人，称呼却写成了另一名配角。只给玩家发消息，不用亲属称呼。';
  }
  if (
    c.kind === 'act' &&
    !s.remote &&
    !scene.line &&
    ((!scene.action.includes(s.book.name) && !/[她他]/.test(scene.action)) || observe.test(scene.action))
  )
    return '角色还没行动，不能只有环境变化。让她自己做一件影响当下的决定，写出结果。';
  const agency = playerAgency(s, c, scene.action) || accidentIssue(s, c, scene.line);
  if (agency) return agency;
  const denial = scene.line.match(
    /你(?:怎么|刚才|竟然|就|才|还)?连([一二两三四五六七八九十百\d]+[个张块公里米分钟天夜本步页层站圈只遍]+).{0,5}?(?:都|也)(?:没|不|[走跨跳越搬拿翻骑跑做读吃]不)/
  );
  if (
    denial &&
    c.text
      .split(/[，。！？；\n]/)
      .some(
        (part) =>
          part.includes(denial[1]) &&
          /(?:过|完|到|满|成|越|了)(?:了)?/.test(part) &&
          !/没|不|想|将要|会|差|如果|打算|准备|昨天|上回/.test(part)
      )
  )
    return (
      '玩家刚刚实际做到了「' + denial[1] + '」的程度。不要为了打趣就说这都做不到，承认他已经做到的部分。'
    );
  // Deliberately reciting a name, address or time the player requested is
  // allowed to use the exact original words. No scene action may be replayed.
  if (quoting && !scene.action && c.kind === 'talk' && scene.line) {
    if (
      norm(scene.line).length >= 8 &&
      !/原话|原文|字不差|复述|再说|再念|怎么说|原句|哪一句|说了什么|念了什么|那句话/.test(c.text) &&
      s.turns.slice(-40).some((t) => !isMuted(s, t.id) && norm(t.scene.line) === norm(scene.line))
    )
      return '回答玩家的问题，不能把完整的旧台词再说一遍。只取必要的事实。';
    return '';
  }
  if (s.remote) {
    if (solo(s, c)) {
      if (
        scene.line ||
        scene.action.includes(s.book.name) ||
        /她(?:走来|伸手|低头|在你身旁|拉住你)|递给你/.test(scene.action)
      )
        return '两人分开，独自行动。只能看见当地环境或旁人，写现场，不写任何她的消息或动作。';
      if (c.kind === 'move' && !norm(scene.action).includes(norm(s.location).slice(-3)))
        return '没有到达目的地。第一句必须写出「' + s.location + '」，只在当地展开。';
      const last = s.turns.at(-1);
      if (
        last?.remote &&
        !last.scene.line &&
        last.location === s.location &&
        similarity(scene.action, last.scene.action) > (wantsReply(c.text) ? 0.65 : 0.26)
      )
        checks.suggest('scenery', '这个景物已出现过，换一个对象。请从玩家此刻的行动引出一个新后果。');
    } else if (
      scene.action ||
      !scene.line ||
      /牵起你|搂住你|握住你的手|走到你身旁|拍了拍你/.test(scene.line)
    ) {
      return '双方分开，只写她此刻发来的原话。旁白必须留空。';
    } else if (handoffByMessage(scene.line))
      return '双方分开，玩家无法当场接过或品尝东西。改为向远处的玩家报告你这边实际发生的事，或约个见面的时间。';
  }
  const tail = visibleTurns(s).slice(-7);
  const recent = tail.slice(-3);
  if (pullsTwice(recent.at(-1), s, c, scene.action))
    return '上一幕已取出同一物件。此刻它不在包或口袋里。略去这个动作，直接回应玩家。';
  if (hesitation(scene.action) && tail.slice(-6).some((t) => hesitation(t.scene.action)))
    checks.suggest('pause', '近几幕写过停顿。让她径直做完一件事，或把犹豫留给说出口的话。');
  const repeatedGesture = scene.action.match(
    /(?:塞回|塞进|丢回|丢进|贴回|挂回|放回|锁好|叠好|踹了|踢了|擦干|关上|合上|收起|翻开|低头看|撕开|折成|展开|修好|嵌入|推回|抱着|捏着|摩挲|抚摸|摆弄|掏出|压低|攥着|指尖|拍在|伏在)[\p{Script=Han}]{2}/gu
  );
  if (repeatedGesture?.some((x) => recent.some((t) => t.scene.action.includes(x))))
    checks.suggest(
      'gesture',
      '刚刚做过“' + repeatedGesture[0] + '”。别重复收拾或摆弄道具，换一个行动或直接说话。'
    );
  if (repeatedDemand(tail, scene.line, c.text))
    return '对同一件事又提了相同条件。不要重复要挟、打赌或讨价还价，回应玩家这次说的新内容。';
  if (repeatedAction(s, scene))
    checks.suggest('action', '上一幕中已有相同的动作短句。该动作已完成，请改写成这个结果带来的新局面');
  if (replaysEvent(s, scene.action))
    return '换了措辞又做了一次同样的动作。转向这个动作产生的生活后果，不能重复搬动、修理或交付同一物品';
  if (
    c.kind === 'quiet' &&
    !solo(s, c) &&
    /(?:^|[，。！？])你(?:在|把|将|又|也|想|拿|走|伸|坐|说|低|放|点|抬)/.test(scene.action)
  )
    return '玩家并未选择行动，只描写角色，不给玩家安排行为';
  if (examining(scene.action, c.text) && recent.filter((t) => examining(t.scene.action, t.text)).length >= 2)
    checks.suggest('examining', '已经重复观察或解释。禁止再出现任何检查、发现、注视。让一个人做完一件事');
  const repeated = repeatFocus([...recent.slice(-2), { scene }], s);
  if (repeated.length >= 2 && !followThrough.test(scene.action) && c.kind !== 'talk')
    checks.suggest('focus', '连续三幕围绕同一批线索。结清现有动作，让另一个人或地点产生实质变化');
  const sentences = prose
    .split(/[，。！？；!?\n]/)
    .map(norm)
    .filter((x) => x.length >= 8);
  const dialogue = norm(scene.line);
  const opening = (line: string) => norm(line.split(/[，。！？、…\n]/)[0]);
  const lead = opening(scene.line);
  const previous = recent.at(-1)?.scene.line;
  if (
    previous &&
    lead.length >= 2 &&
    lead === opening(previous) &&
    (changesSubject(c) || lead.length >= 5 || similarity(scene.line, previous) > 0.28)
  )
    checks.suggest(
      'opening',
      '连续两次用相同的话头作相似回答。请换一个切入点。先回应玩家要求的新方向，不能重复刚才的答复'
    );
  const chunks = Array.from({ length: Math.max(0, dialogue.length - 8) }, (_, i) => dialogue.slice(i, i + 9));
  if (recent.some((t) => chunks.some((k) => norm(t.scene.line).includes(k))))
    checks.suggest('phrase', '沿用了上次的整段说法，换一种表达，不要重复同一个梗');
  const playerWords = norm(c.text);
  if (
    dialogue.length >= 9 &&
    !playerWords.includes(dialogue) &&
    s.turns
      .slice(-140)
      .some(
        (t) =>
          !isMuted(s, t.id) &&
          t.scene.line.split(/[。！？?!\n]/u).some((sentence) => norm(sentence) === dialogue)
      )
  )
    return '前几天说过整句完全相同的话。别用同一句话给今天收尾。直接回应现在的处境。';
  const longQuotes = Array.from(grams(dialogue, 9)).filter((w) => !playerWords.includes(w));
  if (
    longQuotes.length &&
    s.turns.slice(-140).some((t) => {
      if (isMuted(s, t.id)) return false;
      const old = norm(t.scene.line);
      // Short shared clauses catch a repeated punchline with a new ending.
      // Don't ban incidental shared names or a repeated place in a new scene.
      const matches = longQuotes.filter((w) => old.includes(w));
      if (!matches.length) return false;
      const repeatedClause = sentences.some(
        (x) => x.length >= 9 && old.includes(x) && !playerWords.includes(x)
      );
      if (
        t.location !== s.location &&
        !repeatedClause &&
        matches.length < 4 &&
        similarity(dialogue, old) <= 0.46
      )
        return false;
      return matches.some(
        (w) => ![s.book.name, s.seed.player, ...s.places].some((name) => norm(name).includes(w))
      );
    })
  )
    checks.suggest('phrase', '前几天说过整句完全相同的话。别在旧句后面加个问题，直接回答玩家眼前的事情。');
  const guest = scene.guest;
  if (
    guest &&
    norm(guest.line).length >= 9 &&
    !playerWords.includes(norm(guest.line)) &&
    s.turns
      .slice(-30)
      .some(
        (t) =>
          !isMuted(s, t.id) &&
          (t.scene.guest
            ? t.scene.guest.name === guest.name && norm(t.scene.guest.line) === norm(guest.line)
            : t.scene.action.startsWith(guest.name) && t.scene.action.includes('：“' + guest.line + '”'))
      )
  )
    return '这句配角原话已经说过。请回应眼前的问题或明确谢绝，不重演同一场对话。';
  const repeatedLines = s.turns
    .slice(-30)
    .some(
      (t) => !isMuted(s, t.id) && norm(scene.line).length >= 10 && norm(t.scene.line) === norm(scene.line)
    );
  if (repeatedLines) return '对白已出现过。不要重演过去的反应';
  if (
    (c.kind === 'divert' || c.kind === 'resolve') &&
    examining(scene.action, c.text) &&
    !followThrough.test(scene.line)
  )
    return '重复观察或解读。直接给出一个不可撤回的选择或结果';
  for (const t of tail) {
    const old = t.scene;
    const prev = visibleParts(old).join(' ');
    if (norm(scene.change) === norm(old.change) && norm(prose) === norm(prev))
      return '同一进展已经发生过。写出它的后果或另一条线的进展';
    if (similarity(scene.change, old.change) > 0.68)
      checks.suggest('similarity', '同一进展已经发生过。写出它的后果或另一条线的进展');
    if (
      (scene.action && norm(scene.action) === norm(old.action)) ||
      similarity(scene.action, old.action) > 0.53 ||
      similarity(prose, prev) > 0.47 ||
      sentences.some((x) => norm(prev).includes(x))
    )
      checks.suggest('similarity', '重复了先前的动作或景物。跳过描写，直接转到新动作完成后的局面');
    if (norm(scene.line).length > 5 && similarity(scene.line, old.line) > 0.62)
      checks.suggest('dialogue', '这句对白已经说过。换个角度回应，别再索要同一个答案');
  }
  if (c.kind !== 'resolve' && question(scene.line) && questionRun(s, tail))
    checks.suggest('questions', '已经连续提问，改用明确的行动或陈述作结');
  return '';
}
