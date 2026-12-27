import { castName, onStage } from './voices.ts';
import { hiddenSources, norm, grams, knownToCharacter } from './memory.ts';
import { dueDay } from './timeline.ts';
import { timeOf, weekOf, type Command, type Save, type Scene, type Turn } from './types.ts';

/** Reconstruct a dependent action from the current branch, never from
 * suggestions, the overnight plan or a day summary. A visit is a continuity
 * constraint even if we still lack proof of every part of the wish. */
const permission = /批准|获准|准许|准假|许可|同意|授权|放行|允许|准入|准予/;
const request =
  /申请|请[^，。！？]{0,4}的?假|请示|递交|提交|征求|征询|征得|请.{0,8}(?:批准|准许|同意|授权)|询问|问过|递上.{0,10}(?:表格|请柬|单子|材料|文件)|报批/;
const grant =
  /获准|准许|批准|批(?:了|准|复)|准假|准了|准予|同意|授权|答应|许可|放行|允许|点头|通过了|审批通过|签了字|盖好.{0,12}章/;
const opposed =
  /(?:没(?:有)?|并未|未|不肯|不能|不愿)(?:获|批|同意|答应|点头|允许|许可|准许|准了|通过|放行)|不(?:批|准|同意|答应|许|允许)|拒绝|驳回|撤回|撤销|取消|已失效|作废|收回许可|过期/;
const uncertain =
  /[?？]|如果|要是|假如|才肯|才会|只要|除非|也许|可能|想象|梦见|假设|盼着|但愿|准备|希望|打算|想请|别指望|还在等|等(?:到|着)|需要|即将|快要|尚未|还没|未必|不一定|申请.{0,4}批准|请(?:求|您|你)?(?:批准|准许|同意)|获准(?:之)?后才|得到.{0,12}(?:批准|许可|同意)才/;
const physical =
  /抵达|踏(?:进|入|上|在)|走(?:进|进了|入|在|到|过|出)|跨(?:进|入|过|上)|站(?:到|在)|进(?:了|入)|坐(?:在|到)|登上|来到|到了|穿过|挤进|冲进|步入|回到|赶到|置身|到达/;
const going =
  /退回|没能|未能|想去|我想|梦[见到]|转身离开|朝着|快到|试图|差点|想象|不敢|没(?:有)?(?:到|走|进|踏)|正要|就要|等我|还在路上|回忆|记得|以前|昨天|当年|走向.{0,12}(?:的方向|的路上)/;
const topicNoise =
  /一个|自己|亲自|这次|一天|有人|终于|之后|得到|取得|先去|然后|本人|可以|希望|想要|愿意|打算|已经|直接|时候/;
function placeAtEnd(s: Save, places: string[]) {
  return places
    .filter((p) => p.length >= 2 && s.goal.includes(p))
    .sort(
      (a, b) => s.goal.lastIndexOf(b) + b.length - s.goal.lastIndexOf(a) - a.length || b.length - a.length
    )
    .find((p) => {
      const i = s.goal.lastIndexOf(p);
      return (
        physical.test(s.goal.slice(Math.max(0, i - 16), i)) &&
        /^(?:里|内|的大门|的入口|的土地)?[。！.!，,\s]*$/.test(s.goal.slice(i + p.length))
      );
    });
}
const castNames = (s: Save) => s.book.cast.map(castName).filter(Boolean);

// In a cast scene the quoted “我” in the action belongs to the guest.
// Mentioning the correct authority is not proof of who received a permit.
function someoneElsesRequest(quote: string, speaker: string | undefined, others: string[]) {
  if (
    speaker &&
    /我的(?:假|调休|申请|请示|许可|通行|授权)|(?:给我|准我|我获|我请|我想请).{0,5}(?:批|假|许可|授权)/.test(
      quote
    )
  )
    return true;
  return others.some((name) => {
    const i = quote.indexOf(name);
    if (i < 0) return false;
    const tail = quote.slice(i + name.length);
    return (
      /^(?:提交|递交|提出|申请)?的(?:请假|假条|休假|申请|请示|许可|授权|通行证)/.test(tail) ||
      /^(?:已|刚|终于|也)?(?:获准|获批|请了?假|休假)/.test(tail) ||
      (/(?:获准|批准|准许|允许|同意|否决|驳回|批了|准了)$/.test(quote.slice(0, i)) &&
        !/^(?:代|替|为)/.test(tail))
    );
  });
}
// The destination must be the object of the movement. Reading its name
// on a sign, or watching another person enter, is not an arrival.
function leadDid(s: Save, scene: Scene, place: string, current: string, remote: boolean) {
  const others = [s.seed.player, '你', '玩家', ...castNames(s)].filter(Boolean);
  const arrived = (x: string, speech: boolean) => {
    if (going.test(x) || uncertain.test(x)) return false;
    const at = x.indexOf(place);
    if (
      at !== -1 &&
      /^(?:的)?(?:对面|门外|外面|入口外|附近|旁边|方向|路口|路上|招牌|地图|照片|模型|的路)/.test(
        x.slice(at + place.length)
      )
    )
      return false;
    const before = at < 0 ? x : x.slice(0, at);
    const step = before.split(/[，,]/).at(-1)!;
    const actors = [...others, s.book.name, '我', '她', '他'].filter(Boolean);
    const who =
      before
        .split(/[，,]/)
        .reverse()
        .find((y) => actors.some((n) => y.includes(n))) || before;
    const first = speech ? '我' : s.book.name;
    const lead = Math.max(
      who.lastIndexOf(first),
      speech ? -1 : Math.max(who.lastIndexOf('她'), who.lastIndexOf('他'))
    );
    if (
      others.some((n) => who.lastIndexOf(n) > lead && !who.includes(n + '的')) &&
      !/一起|一同|并肩/.test(who)
    )
      return false;
    if (speech && !/我|咱们/.test(before)) return false;
    if (
      at !== -1 &&
      physical.test(step.slice(-12)) &&
      !/走出|看见|望着|目送|看着|盯着|听说|看到了|走到.{0,6}(?:去往|通向)/.test(step)
    )
      return true;
    return (
      !speech &&
      !remote &&
      current === place &&
      /(?:深处|摊位|馆内|街上|室内|台上|挑拣|买下|点餐|购物|参观|选购|街道|售票处)/.test(x)
    );
  };
  if (!remote) {
    const quote = scene.action
      .replace(/[“「『"][^”」』"\n]+[”」』"]/gu, ' ')
      .split(/[。！？\n]/)
      .find((x) => arrived(x, false));
    if (quote) return quote;
  }
  return scene.line.split(/[。！\n]/).find((x) => arrived(x, true));
}
type Status = 'asked' | 'granted' | 'refused' | 'visited';
export interface Milestone {
  t: Turn;
  status: Status;
  quote: string;
  forDay?: number;
}
export interface Sequence {
  day: number;
  endpoint?: string;
  approval: boolean;
  authority: string[];
  gate?: Milestone;
  visit?: Milestone;
  petition?: Milestone;
  path: string[];
  evidence: Milestone[];
}

export function sequence(s: Save): Sequence | undefined {
  if (!permission.test(s.goal) && !physical.test(s.goal)) return;
  const places = knownToCharacter(s);
  const endpoint = placeAtEnd(s, places);
  const approval =
    permission.test(s.goal) &&
    (request.test(s.goal) || /得到|获得|拿到|经(?:过)?|获准|获批|在.{0,16}许可下/.test(s.goal));
  if (!approval && !(endpoint && /再|然后|之后|后[，,]|走过|通过|穿过|越过|亲[自手脚]|第一次/.test(s.goal)))
    return;
  const hidden = hiddenSources(s);
  const path = endpoint
    ? places.filter(
        (p) =>
          p !== endpoint &&
          s.goal.includes(p) &&
          physical.test(s.goal.slice(0, s.goal.lastIndexOf(p)).slice(-10))
      )
    : [];
  const people = castNames(s);
  const authority = s.book.cast.flatMap((entry) => {
    const [, ...info] = entry.trim().split(/[，,：:（(。；、\s]/);
    const name = castName(entry);
    if (!name || !s.goal.includes(name) || people.indexOf(name) !== people.lastIndexOf(name)) return [];
    return [
      name,
      ...info.filter(
        (v) =>
          v.length >= 2 &&
          v.length <= 6 &&
          s.goal.includes(v) &&
          s.book.cast.filter((p) => p.includes(v)).length === 1
      ),
    ];
  });
  const terms = [...grams(s.goal)].filter((g) => !topicNoise.test(g) && !permission.test(g));
  const others = [...people, s.seed.player].filter((p) => p && p !== s.book.name && !authority.includes(p));
  let gate: Milestone | undefined, visit: Milestone | undefined, petition: Milestone | undefined;
  for (const t of s.turns) {
    if (weekOf(t.day) !== weekOf(s.day) || t.day > s.day || hidden.has(t.id)) continue;
    const { line } = t.scene;
    const action = onStage(t.scene);
    const body = t.remote ? line : action + '。' + line;
    const relevant =
      terms.some((g) => body.includes(g)) ||
      (endpoint === t.location && !t.remote) ||
      (petition && t.day === petition.t.day) ||
      (/假/.test(s.goal) && /请假|假条|批了?假|准假|休假/.test(body));
    if (approval && relevant) {
      const speaker =
        !t.remote && action.includes('：“')
          ? (t.scene.guest?.name ?? people.find((p) => action.startsWith(p)))
          : undefined;
      for (const quote of body
        .split(/[。！\n]/)
        .map((q) => q.trim())
        .filter(Boolean)) {
        if (/^(?:你|玩家)(?!的)/.test(quote) || (s.seed.player && quote.startsWith(s.seed.player))) continue;
        if (someoneElsesRequest(quote, action.includes(quote) ? speaker : undefined, others)) continue;
        if (
          authority.length &&
          !authority.some((p) => quote.includes(p)) &&
          people.some((p) => quote.startsWith(p))
        )
          continue;
        if (/昨天|上一次|上次|当年|记得|以前|回想|曾经/.test(quote)) continue;
        const leave =
          /批了?假|请[^，。！？]{0,4}的?假|准假|休假|假条|值班|代班|调班|轮班|换班/.test(quote) &&
          /假/.test(s.goal);
        // A restriction attached to an explicit answer ("准了，条件是…
        // 不许插手") limits the grant. It need not negate the petition.
        // Preserve the entire sentence as evidence, including restrictions.
        const parts = quote.split(/[，,](?=条件是|但有个条件|附带条件|有个条件)/, 2);
        const qualified =
          parts.length === 2 &&
          !!petition &&
          petition.t.day === t.day &&
          (!authority.length || authority.some((p) => parts[0].includes(p))) &&
          /(?:准了|批了|批准了|同意了|准许了)[”」\s]*$/.test(parts[0]) &&
          !/撤销|撤回|取消|收回|失效|作废|拒绝|驳回|才(?:会|能|可)|[？?]/.test(quote);
        const ruling = qualified ? parts[0] : quote;
        const reply =
          petition &&
          petition.t.day === t.day &&
          /(?:准了|批了|没通过|驳回|批准了|同意了|准许了)[。！”」\s]*$/.test(ruling);
        const tied =
          leave ||
          reply ||
          terms.some(
            (g) =>
              quote.includes(g) &&
              !['批准', '同意', '允许', '许可', '通过', '游客', '明天'].includes(g) &&
              ![...people, s.book.name, s.seed.player].some((p) => p.includes(g))
          );
        if (!tied) continue;
        if (
          request.test(quote) &&
          !/(?:没|不|别|未|打算|准备|想|去)(?:有)?(?:再)?(?:请假|提交|递交|申请)|代为|替我/.test(quote) &&
          !authority.some((name) => quote.startsWith(name) && !/^[，,]/.test(quote.slice(name.length))) &&
          (!uncertain.test(quote) || /请批准|请您|我申请|我想请/.test(quote))
        ) {
          if (
            gate?.status !== 'granted' ||
            (gate.forDay && gate.forDay < t.day) ||
            /重新|又一次|第二次|再请|另请/.test(quote)
          ) {
            petition = { t, status: 'asked', quote, forDay: dueDay(quote, t.day) };
            gate = petition;
          }
        }
        if (opposed.test(ruling) && !/[?？]|要是|如果|万一|可别|或者|要么|但愿|担心/.test(ruling))
          gate = { t, status: 'refused', quote };
        else if (
          grant.test(ruling) &&
          !uncertain.test(ruling) &&
          !opposed.test(ruling) &&
          !/我(?:也|就)?(?:同意|答应|批准|允许)|点了点头|点头示意|让.{0,8}同意|批了?吗|申请获批前/.test(
            quote
          ) &&
          (authority.some((x) => quote.includes(x)) ||
            reply ||
            /获准|准许|批了|批准|准假|许可|授权|放行|获批|审批通过/.test(quote))
        ) {
          const forDay = dueDay(ruling, t.day) ?? (gate === petition ? petition?.forDay : undefined);
          gate = { t, status: 'granted', quote, forDay };
        }
      }
    }
    if (
      endpoint &&
      !visit &&
      (!approval || (gate?.status === 'granted' && (!gate.forDay || gate.forDay === t.day)))
    ) {
      const quote = leadDid(s, t.scene, endpoint, t.location, t.remote);
      if (quote) {
        visit = { t, status: 'visited', quote };
        break;
      }
    }
  }
  const evidence = [petition, gate, visit].filter((x, i, a): x is Milestone => !!x && a.indexOf(x) === i);
  return { day: s.day, endpoint, approval, authority, path, gate, petition, visit, evidence };
}

export function nextStep(seq?: Sequence) {
  if (!seq) return;
  if (seq.visit)
    return '角色已亲历目的地。不要再申请、出发或重演第一次。就此事有何新感受、遗憾或选择？允许把注意力转向自己的生活和眼前的人。仍未见证的条件不要补写成既成事实。';
  if (seq.gate?.status === 'granted' && seq.gate.forDay && seq.gate.forDay !== seq.day)
    return seq.gate.forDay > seq.day
      ? '许可只在第' + seq.gate.forDay + '日有效。之前先做别的事，别提前兑现，也不需要再申请。'
      : '这次许可已经过期。把错过时机带来的变化演出来，不要沿用旧许可或照抄旧请求。';
  if (seq.gate?.status === 'granted')
    return '对方已有明确答复。不重做申请、签字或等待。核对有效时间和条件。仍有效便让角色亲自尝试下一件事，写到实际后果。';
  if (seq.gate?.status === 'asked')
    return '已经当面提出请求。下一件事是由受询人直接回应，给出明确结果、代价或反提议，不再递交申请。';
  if (seq.gate?.status === 'refused')
    return '上一次没有得到许可。不能重复请求，先改变上次受阻的条件或承受拒绝后果。';
  if (seq.approval)
    return '先演出请求许可的那一刻和对方当面的决定。对方可以拒绝或有条件地答复。不准在换日时跳过这个选择，地点选在能谈这件事的地方。未获明确许可不要先抵达后续目的地。';
  return '不要把第一次亲自到达放在幕间。让当事人决定是否要继续，演出选择真正发生的那刻。';
}
export function progressContext(seq?: Sequence) {
  if (!seq) return;
  return {
    已经演过的原文: seq.evidence.map((e) => [
      e.t.day,
      timeOf(e.t.period),
      e.t.remote ? '传讯' : e.t.location,
      e.quote.slice(0, 110),
    ]),
    接下来: nextStep(seq),
  };
}

// A fluent summary can silently turn "we'll decide tomorrow" into a
// decision today. In that case use the source titles for the index.
export function unverifiedGrant(s: Save, summary: string) {
  if (!/批准|获批|准假|获准|批了|许可|放行|授权|准许/.test(summary)) return false;
  const path = sequence(s);
  return !!path?.approval && (path.gate?.status !== 'granted' || path.gate.t.day !== s.day);
}

// An off-duty activity must not drag the planner through yesterday's
// bureaucracy again. Suppress the stale obstacle, not the world rule.
export function reopensPermission(s: Save, words: string) {
  if (!permission.test(s.goal)) return false;
  if (/回想|上[次回]|昨天|曾经|当时|还记得|原先|以前|退回申请|已经驳回|驳回了/.test(words)) return false;
  return (
    (/假/.test(s.goal) &&
      /请.{0,4}假|调休|换班|申请调班|批条|准假|假条|销假|休假申请|批准.{0,5}休假/.test(words)) ||
    /申请许可|申请授权|申请表|申报单|请示批准|请示上级|等候审批|等.{0,6}(?:批准|批复)/.test(words)
  );
}
export function sequenceIssue(s: Save, c: Command, scene: Scene, seq = sequence(s)) {
  if (!seq || !seq.approval || c.kind === 'continue') return '';
  const { gate, visit, endpoint } = seq;
  const now = onStage(scene) + '。' + scene.line;
  const prior = gate?.quote ?? '';
  if (visit && !c.text && reopensPermission(s, now)) return nextStep(seq)!;
  const repeatedGrant =
    !c.text &&
    !!visit &&
    gate?.status === 'granted' &&
    /(?:批了|准了|刚批|批准了|已获准|获批|放行了)/.test(now) &&
    (seq.authority.some((n) => now.includes(n)) ||
      [...grams(prior)].some((g) => now.includes(g) && !grant.test(g) && !topicNoise.test(g)) ||
      (/假/.test(s.goal) && /假条|请假|调班|休假|准假|批了假/.test(now)));
  if (
    (gate?.status === 'granted' || visit) &&
    (repeatedGrant ||
      (/(?:递交|提交|交上|递上|填写|递给|拍在|送交|塞进|签下|盖好|推到).{0,14}(?:请假|假条|申请|审批|请示)|(?:假条|申请|请示).{0,15}(?:递给|拍在|交给|递交|塞进|推到|签了|送到)|我(?:要|想|来|去)(?:请假|申请|请.{0,4}假|把.{0,7}申请)|请批准|刚批了假/.test(
        now
      ) &&
        ((/假/.test(s.goal) && /请.{0,4}假|假条|休假|批了假/.test(now)) ||
          seq.authority.some((n) => now.includes(n)) ||
          [...grams(prior)].some((g) => now.includes(g) && !request.test(g))))) &&
    !/回想|上[次回]|昨天|曾经|当时|还记得|原先|以前|退回申请|已经驳回|驳回了/.test(now) &&
    !/再请|另请|第二次|重新申请|再申请|新的申请/.test(c.text)
  )
    return nextStep(seq)!;
  if (
    !gate &&
    endpoint &&
    !c.text &&
    c.kind === 'advance' &&
    (leadDid(s, scene, endpoint, s.location, s.remote) || /刚批了假|已经获准|获批后/.test(now)) &&
    !(request.test(scene.action) && grant.test(onStage(scene)))
  )
    return nextStep(seq)!;
  return '';
}

/** Only use actual passages for the same attempt. The earlier application
 * does not prove a later outcome, and a different outing is not supporting
 * evidence for today's visit. */
export function sameAttempt(s: Save, seq?: Sequence) {
  if (!seq?.endpoint || seq.visit) return [];
  if (seq.approval && (seq.gate?.status !== 'granted' || (seq.gate.forDay ?? seq.gate.t.day) !== s.day))
    return [];
  const hidden = hiddenSources(s);
  const marked = new Set(
    seq.evidence
      .filter((e) => e.t.day === s.day || (seq.gate?.forDay === s.day && e.t.day === seq.gate.t.day))
      .map((e) => e.t.id)
  );
  const last = s.turns.filter((t) => !hidden.has(t.id) && !t.remote && (t.day === s.day || marked.has(t.id)));
  if (seq.approval && !last.some((t) => t.id === seq.gate?.t.id)) return [];
  const sites = [seq.endpoint, ...seq.path];
  const first = last.findIndex((t) => marked.has(t.id));
  const scope = first < 0 ? last : last.slice(first);
  const important = scope.filter((t) => marked.has(t.id));
  const recent = scope
    .filter(
      (t) =>
        t.day === s.day &&
        !marked.has(t.id) &&
        (sites.includes(t.location) || sites.some((p) => norm(t.scene.action).includes(norm(p))))
    )
    .slice(-3);
  return scope.filter((t) => important.includes(t) || recent.includes(t));
}
export function reachedNow(s: Save, p: Scene, seq?: Sequence) {
  return !!seq?.endpoint && !!leadDid(s, p, seq.endpoint, s.location, s.remote);
}
