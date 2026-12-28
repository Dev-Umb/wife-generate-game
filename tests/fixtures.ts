import { emptySeed, type Book, type Scene, type Save, type Command } from '../story/types.ts';
import { newSave } from '../story/engine.ts';
import type { Task, Model } from '../story/model.ts';

export const world: Book = {
  title: '测试档',
  name: '未央',
  identity: '一位成年演员',
  voice: '慢条斯理',
  interests: '想跟表姐和好。喜欢看球。',
  look: '黑发',
  startTime: '清晨',
  past: '参加过巡演',
  world: '小剧院',
  law: '现实生活',
  premise: '寻找舞台',
  goal: '独自上台',
  conflict: '怯场',
  secret: '后院失物招领处的笔记',
  relation: '邻居',
  places: ['前厅', '舞台', '排练室', '厨房'],
  cast: ['小郑，剧务', '门卫老刘'],
  first: '带着凳子',
};
export const fresh = () => newSave({ ...emptySeed(), player: '夏初' }, structuredClone(world));
type Proposal = Scene & { agreement: string; cancel: string; replaces: string };
export function proposal(override: Partial<Proposal> = {}): Proposal {
  return {
    title: '试试',
    action: '演员捧起花束，递给你一枚银色纽扣。',
    line: '拿好了，我要去谢幕。',
    change: '递给你一枚银色纽扣。',
    mood: 'glad',
    goalStatus: 'advanced',
    goalProof: '',
    options: ['等谢幕', '去另一边'],
    cues: ['谢幕', '银色纽扣', '花束'],
    anchors: [],
    next: '上台',
    item: '银色纽扣',
    discovery: '',
    bond: 'steady',
    agreement: '',
    cancel: '',
    replaces: '',
    ...override,
  };
}
export const journal = {
  main: '1',
  echo: '0',
  consequence: '0',
  summary: '当天的几场演出',
  cues: ['谢幕', '侧门', '花束'],
  personal: '我在散场后独自修好幕后那只破花瓶。',
  index: '修花瓶',
  keys: ['花瓶', '演出', '后台'],
  intent: '还花瓶',
  friction: '天黑',
  pressure: '下雨',
  stance: '',
  evidence: '',
  nextTime: '清晨',
};
export const chapter = {
  title: '散场',
  outcome: '写了一件根本没发生的事',
  after: '0',
  echo: '虚构物件',
  nextGoal: '种三盆兰花',
  nextTitle: '有一方窗台',
};
export function privateEntry(day: number) {
  const actions = [
    journal.personal,
    '我在厨房烤了一盘饼干。',
    '我悄悄给朋友寄了封信。',
    '我帮学徒找到了口风琴。',
    '我瞒着门卫领养小狗。',
    '我一个人在灯光下拉伸。',
    '我溜去楼顶听雨。',
  ];
  return { ...journal, personal: actions[day - 1], index: actions[day - 1].slice(1, -1) };
}
export const approved = {
  detail: '0',
  subject: '',
  state: 'none',
  verdict: 'pass',
  past: '',
  draft: '',
  correction: '',
  movement: 'step',
  source: '1',
};
export const decision = { cause: '0', choice: '上台', result: '观众鼓掌', alternative: '自办舞台' };
export const canned: Record<string, object> = {
  world,
  permission: { act: '', consent: 'not_involved' },
  limits: { world: 'ok', conflict: '0', applies: 'unrelated', rule: '0', excerpt: '0', event: '', fix: '' },
  review: approved,
  sequence: { action: '', sequence: 'uncertain' },
  object: { source: '0', item: '', use: '', result: 'unknown' },
  invitation: { subject: '', response: 'accept' },
  decision,
  turning_point: { source: '0', movement: 'aside', change: '' },
  reflect: journal,
  chapter,
  travel: { access: 'yes', reason: '' },
  scene: proposal(),
  options: { options: ['等谢幕', '去另一边'] },
  criterion: { necessary: '本人独自登上舞台', insufficient: '只是帮其他演员把道具挪上台' },
  wish: { requirement: '亲自上台', basis: '1', result: 'fulfilled' },
  outcome: { observed: '登上舞台唱完戏', missing: '', kind: 'complete' },
};
export function fake(fn: (task: Task<object>) => unknown = () => undefined) {
  const requests: Task<object>[] = [];
  const model: Model & { requests: Task<object>[] } = {
    label: 'fixture',
    requests,
    async ask<T extends object>(t: Task<T>) {
      requests.push(t);
      const answer =
        (await fn(t)) ??
        (t.name === 'life' ? privateEntry((t.data as { 第几日: number }).第几日) : canned[t.name]);
      if (!answer) throw Error('missing fixture ' + t.name);
      return structuredClone(answer) as T;
    },
  };
  return model;
}
/** Test-only unique strings exercise the mechanics without shipping scripted scenes. */
export function uniqueScene(i: number, goal = false) {
  const words = [
    '梧桐发出窸窣声',
    '雨水打湿了小马甲',
    '车轮碾碎石块',
    '裙摆扫落一溜纸屑',
    '午餐还有花生米',
    '食堂添了朝天椒',
    '观众送来一簇野百合',
    '演员自己登上舞台唱完戏',
    '新芽钻出湿润的泥土',
  ];
  return proposal({
    title: '场' + i,
    action: words[i] + '。',
    change: words[i],
    item: '',
    line: words[i],
    cues: [words[i].slice(0, 2), words[i].slice(-2), '小剧院'],
    goalStatus: goal ? 'achieved' : 'advanced',
    goalProof: goal ? words[i] : '',
  });
}
export function append(s: Save, c: Command, scene: Scene) {
  s.turns.push({
    id: c.id,
    text: c.text,
    kind: c.kind,
    day: s.day,
    period: s.period,
    at: Date.now(),
    location: s.location,
    remote: s.remote,
    model: 'fixture',
    attempts: 1,
    recalled: [],
    scene,
  });
}
