import { emptySeed, references, times, type Seed } from '../story/types.ts';
import { JOBS_MAP, PERSONALITY_MAP, RACES_MAP, WORLD_OPTIONS } from '../story/presets.ts';

// Keep the original example available from a blank page. New stories begin
// without a prescribed job, plot, age or relationship.
export const sample: Seed = {
  ...emptySeed(),
  name: '林雾',
  job: '给地方杂志画插画的自由画师，26 岁',
  persona: '记得住很多无用的小事。遇到难题，先讲一个很冷的笑话。讨厌别人替她做决定。',
  world: '海边小城。电车沿着坡道开下去，末站是一座快停业的露天电影院。',
  appearance: '深蓝黑色齐颌短发，蓝眼睛，金色星星发夹。白衬衫敞开，深蓝内搭，炭灰长裤，手里一本蓝色速写本。',
  tone: '夏末的生活喜剧。克制，亲切，允许停顿。',
};
export const initialSeed: Seed = {
  ...emptySeed(),
  name: sample.name,
  appearance: sample.appearance,
  world: '海边小城',
};

export const tabs = { begin: '相遇', character: '人物', world: '世界', me: '我' };
export type Choice = { label: string; value: string };
export interface Topic {
  tab: keyof typeof tabs;
  key: keyof Seed | 'note';
  label: string;
  options: Choice[];
  ages?: Choice[];
  many?: boolean;
  max?: number;
  hint?: string;
  rows?: number;
  show?: number;
}
const tag = (label: string, value = label): Choice => ({ label, value });
const tags = (values: readonly string[]) => values.map((v) => tag(v));
export const worlds = [
  tag('海边小城'),
  ...WORLD_OPTIONS.slice(1).map((w) => tag(w.id)),
  tag('夏末电车', sample.world),
];

// Suggestions are ingredients for the writer. None decide what happens
// next or what the player does. Exact authored text remains in the draft.
const settings: Record<
  string,
  {
    wish: Choice[];
    places: string[];
    premise: Choice[];
    jobs: string[];
    roles: string[];
    law: string;
    cast: Choice[];
  }
> = {
  海边小城: {
    wish: [
      tag('办一次海边放映', '想在海边放一场自己挑的电影，亲耳听听观众喜欢哪一段。'),
      tag('第一次出海', '想独自坐一次渡轮到对岸，克服一直以来对海浪的恐惧。'),
      tag('摆一天小摊', '想凭自己的手艺在港口集市挣到第一笔钱。'),
    ],
    places: ['渡轮码头', '海边书店', '电车总站', '海堤夜市', '老电影院', '街角早餐摊'],
    premise: [
      tag('末班渡轮停航在即', '渡轮下个月就要停航，两岸居民正商量如何向老航线道别。'),
      tag('夏末电影节', '小城准备办一场居民自己的电影节，街坊对该放哪部片子争论不休。'),
    ],
    jobs: ['自由摄影师', '渡轮售票员', '花店店主', '民宿管家'],
    roles: ['修船帆的手艺人', '来小城度假的旅客', '刚回乡的厨师'],
    law: '普通的当代海港，没有超自然力量。',
    cast: [
      tag('早点摊阿姨', '阿岚，早点摊老板，正学着把摊子交给徒弟。'),
      tag('老船长', '老许，退休渡轮船长，想重新组织一支业余球队。'),
    ],
  },
  现代都市: {
    wish: [
      tag('唱一次自己的歌', '想把一直没敢署名的原创歌唱给现场观众听。'),
      tag('独立租房', '想找到一间负担得起的小屋，第一次自己住。'),
      tag('找回老朋友', '想和当年不欢而散的朋友坐下来谈一次。'),
    ],
    places: ['街角咖啡店', '地铁站口', '社区公园', '二手唱片店', '深夜食堂', '排练室'],
    premise: [
      tag('老街即将改造', '老街只剩几家店还开着，街坊都在权衡去留。'),
      tag('街头开放麦', '广场开始让普通人报名上台，第一次试办，肯来的人很少。'),
    ],
    jobs: ['夜班电台主持', '咖啡师', '建筑设计师', '独立乐手'],
    roles: ['新搬来的插画师', '夜班店员', '在附近上班的程序员'],
    law: '当代现实社会，技术和人的能力遵守现实限制。',
    cast: [
      tag('咖啡店长', '季遥，咖啡店长，希望附近的夜班工人有地方歇脚。'),
      tag('乐手邻居', '辛川，想在白天排练的夜班鼓手。'),
    ],
  },
  奇幻异界: {
    wish: [
      tag('独立接委托', '想不借师父的名号，接下并完成一桩力所能及的委托。'),
      tag('照顾幼龙', '想让受惊的幼龙愿意主动靠近自己。'),
      tag('画一张新地图', '想亲自探明林间小路，画出一张行商能用的地图。'),
    ],
    places: ['旅人酒馆', '城门集市', '魔法书铺', '林间驿站', '钟楼广场', '公会大厅'],
    premise: [
      tag('商队即将启程', '去往北方的商队正在招募同行者，城里人各有去留的理由。'),
      tag('禁林重新开放', '森林解禁，旧路已被藤蔓覆盖。镇上的人对再去探路意见不一。'),
    ],
    jobs: ['见习魔法师', '旅店老板', '驯龙师', '游吟诗人'],
    roles: ['途经此地的商人', '行会里的新人', '四处旅行的骑士'],
    law: '每次施法都要消耗体力，魔法无法改变别人的意愿。',
    cast: [
      tag('药草师', '柯塔，药草师，想独自去林子找失传的草药。'),
      tag('公会会长', '米娅，公会会长，正为新人争取独立的机会。'),
    ],
  },
  东方古风: {
    wish: [
      tag('以真名登台', '想用本名登台，演一次自己编的戏。'),
      tag('重开茶摊', '想靠自己的手艺把家里的旧茶摊重新开起来。'),
      tag('还一份人情', '想找到当年在路上接济过自己的恩人，亲自道谢。'),
    ],
    places: ['临河茶馆', '渡口', '市集', '竹林小径', '客栈', '戏楼'],
    premise: [
      tag('花灯会将近', '镇上要办花灯会，老手艺人想找愿意接班的人。'),
      tag('旧戏楼招新', '旧戏楼要重开，掌柜破例向没有师承的新人开放试演。'),
    ],
    jobs: ['琴师', '游医', '镖师', '茶馆掌柜'],
    roles: ['游学的书生', '行脚商人', '初来此地的镖师'],
    law: '没有仙术。远行需要时日，传信靠人和驿马。',
    cast: [
      tag('说书人', '柳七，说书人，打听失散多年的旧搭档。'),
      tag('戏楼掌柜', '崔九，戏楼掌柜，愿收没师承的新人。'),
    ],
  },
  未来科幻: {
    wish: [
      tag('第一次看日出', '想在空间站的观景窗亲眼看见一次真正的日出。'),
      tag('让种子发芽', '想在封闭空间站培育出第一株能存活的家乡植物。'),
      tag('独自试飞', '想通过驾驶考核，独自飞一次短途航线。'),
    ],
    places: ['空间站餐厅', '观景舱', '温室', '中转港', '旧零件铺', '训练舱'],
    premise: [
      tag('返航名额有限', '下一班回地球的飞船即将开放申请，住了多年的站员要决定去留。'),
      tag('新居民到站', '久未靠港的移民船到站，老住客要与新邻居分享有限的公共空间。'),
    ],
    jobs: ['星舰领航员', '温室管理员', '太空医生', '机甲驾驶员'],
    roles: ['外派的航站技师', '第一次到站的旅客', '补给船驾驶员'],
    law: '舱外活动需要装备，跨星球通信有延迟。',
    cast: [
      tag('补给船长', '左眉，补给船长，想攒够假期回家一趟。'),
      tag('值班工程师', '梁湾，工程师，在争取把旧舱室改成公共花园。'),
    ],
  },
  Random: {
    wish: [
      tag('第一次登台', '想亲自上台表演一次，哪怕台下只有一个人。'),
      tag('结识新朋友', '想主动认识一个新朋友，邀请对方做一件喜欢的事。'),
      tag('卖出第一件作品', '想让陌生人真心喜欢自己的作品，愿意花钱买下一件。'),
    ],
    places: ['小路尽头', '市集', '旅店', '河边', '街角', '花园'],
    premise: [
      tag('离别临近', '有人打算离开这座城，临行前还有一件放不下的事。'),
      tag('节日将近', '一年一度的节庆快到了，街坊们正忙着各自想做的事。'),
    ],
    jobs: ['旅行画师', '店主', '园丁', '乐师'],
    roles: ['远道而来的旅人', '本地的手艺人', '刚搬来不久的邻居'],
    law: '每个人只能知道自己亲历或听说的事。',
    cast: [
      tag('常客', '柳遥，常在附近散步，想和新邻居交朋友。'),
      tag('邻居', '陆川，热心的邻居，想张罗一次聚会。'),
    ],
  },
};

export function toggleChoice(current: string, group: Topic, value: string) {
  if (!group.many) return current === value ? '' : value;
  const lines = current ? current.split('\n') : [];
  const result = (lines.includes(value) ? lines.filter((v) => v !== value) : [...lines, value]).join('\n');
  return result.length > (group.max ?? 320) ? current : result;
}
const knownJobs = new Set([
  ...Object.values(JOBS_MAP).flat(),
  ...Object.values(settings).flatMap((v) => v.jobs),
]);

// Age and occupation share the existing free-text field. Only decompose
// combinations that these buttons can actually produce, never a biography.
function identityOptions(occupations: string[], job: string) {
  const labels = ['19 岁', '22 岁', '25 岁', '28 岁', '32 岁', '40 岁'];
  const age = labels.find((label) => job.endsWith('，' + label));
  const base = age ? job.slice(0, -age.length - 1) : job;
  const preset = knownJobs.has(base);
  // Keep the previously selected occupation editable after switching worlds.
  const options = preset && !occupations.includes(base) ? [...occupations, base] : occupations;
  const suffix = age && preset ? '，' + age : '';
  return {
    options: [...options.map((v) => tag(v, v + suffix)), tag('杂志插画师', sample.job)],
    ages: preset ? [tag('不限', base), ...labels.map((label) => tag(label, base + '，' + label))] : undefined,
  };
}

export function choicesFor(world: string, job = ''): Topic[] {
  const setting = Object.keys(settings).find((id) => id !== 'Random' && world.includes(id)) ?? 'Random';
  const style = settings[setting];
  const kind = setting === '海边小城' ? '现代都市' : setting;
  const occupations = [...new Set([...style.jobs, ...JOBS_MAP[kind]])];
  const other = settings.Random;
  const groups: Topic[] = [
    { tab: 'begin', key: 'world', label: '世界观', options: worlds, show: 5, rows: 2, max: 600 },
    {
      tab: 'begin',
      key: 'relation',
      label: '你们的初始关系',
      options: [
        tag('初次见面', '第一次见面，彼此还不知道对方的名字。'),
        tag('有点眼熟', '经常在附近碰见，点过头，还没正式聊过。'),
        tag('多年好友', '认识多年的朋友，知道彼此的一些小习惯。'),
        tag('久别重逢', '曾经很熟，后来几年没联系，今天重逢。'),
        tag('邻居'),
        tag('老搭档'),
        tag('多年笔友'),
        tag('青梅竹马'),
        tag('前任'),
        tag('恋人'),
        tag('竞争对手'),
      ],
    },
    {
      tab: 'begin',
      key: 'desire',
      label: '角色自己的愿望',
      options: [
        ...style.wish,
        ...(style === other ? [] : other.wish),
        tag('学会说不', '想在一次真实的请求面前，亲口拒绝一件自己不愿做的事。'),
        tag('独自去旅行', '想靠自己完成一次不过夜的短途旅行。'),
        tag('重新和好', '想当面向一位闹过别扭的旧友道歉，不强求对方原谅。'),
      ],
      rows: 2,
      show: 4,
    },
    {
      tab: 'begin',
      key: 'tone',
      label: '文风与氛围',
      options: [
        tag('轻松日常', '轻松的生活喜剧。对白自然，笑点来自两个人的习惯。'),
        tag('慢热心动', '慢热的相处。在意藏在日常选择里，让亲密随双方的回应自然发展。'),
        tag('冒险旅途', '沿途的小冒险。重视旅伴之间的磨合、取舍与见闻。'),
        tag('温柔治愈', '慢一点，温柔但有分寸。用具体行动安慰人。'),
        tag('夏末喜剧', sample.tone),
        tag('悬疑推理', '尊重线索和证据，悬念有可以追查的原因。'),
        tag('酸甜青春', '写成年人的青涩和笨拙，不预设相爱。'),
      ],
    },
    {
      tab: 'character',
      key: 'name',
      label: '角色名字',
      options: tags([
        '林雾',
        '夏晚',
        '白澈',
        '程雨',
        '青禾',
        '迟棠',
        '南星',
        '顾言',
        '陆遥',
        '阿梨',
        '诺拉',
        '伊莱',
      ]),
      max: 24,
    },
    {
      tab: 'character',
      key: 'job',
      label: '身份与年龄',
      ...identityOptions(occupations, job),
      hint: !job ? '选好身份后，还可以选年龄。' : undefined,
    },
    {
      tab: 'character',
      key: 'persona',
      label: '性格与口吻',
      many: true,
      options: [
        tag('嘴硬心软', '嘴上爱抱怨，看到人有困难又常常主动帮忙。'),
        tag('直来直去', '说话干脆。拿不准的事会当面问清楚。'),
        tag('有点慢热', '熟悉之后才爱说笑，不喜欢被人催着交心。'),
        tag('冷笑话', sample.persona),
        ...PERSONALITY_MAP.map((x) => tag(x.split(' ')[0])),
      ],
    },
    {
      tab: 'character',
      key: 'interests',
      label: '工作以外的生活',
      options: tags([
        '照料流浪猫',
        '做饭总翻车',
        '下棋不服输',
        '跑步看日出',
        '收集旧书',
        '听人讲故事',
        '喜欢钓鱼',
        '认路很差',
        '爱逛旧货摊',
      ]),
      many: true,
      rows: 2,
    },
    { tab: 'character', key: 'race', label: '种族', options: tags(RACES_MAP[kind]) },
    {
      tab: 'character',
      key: 'reference',
      label: '旁白中的角色称呼',
      options: tags(references),
      hint: '不选就根据设定称呼角色。',
    },
    {
      tab: 'character',
      key: 'appearance',
      label: '外貌与衣装',
      options: [
        tag('短发星夹', sample.appearance),
        tag('银发绿眼', '银白长发，苔绿色眼睛，墨绿色外衣。'),
        tag('黑色高马尾', '黑色高马尾，琥珀色眼睛，利落的深色便装。'),
        tag('栗发圆眼镜', '栗色卷发，细边圆眼镜，米色外套。'),
        tag('白金短发', '白金短发，灰瞳，靛蓝色外衣，耳垂一粒银钉。'),
        tag('赤发雀斑', '一头蓬松的赤色长发，鼻梁上有浅色雀斑，驼色外衣。'),
      ],
      rows: 2,
    },
    {
      tab: 'character',
      key: 'style',
      label: '绘画风格',
      options: tags(['手绘动画', '透明水彩', '复古赛璐璐', '铅笔线稿', '新中式工笔', '厚涂插画', '黑白漫画']),
    },
    {
      tab: 'me',
      key: 'player',
      label: '你的称呼',
      options: tags(['小夏', '陆禾', '阿澄', '雨生', '小满', '柏舟', '南风', '景明']),
      max: 24,
    },
    {
      tab: 'me',
      key: 'playerRole',
      label: '你扮演谁',
      options: tags([...style.roles, '路过的旅人', '外地来探亲的人', '土生土长的本地人']),
      rows: 2,
      hint: '对方可以知道的经历。想保密的事留在下一栏。',
    },
    {
      tab: 'me',
      key: 'note',
      label: '只有我知道',
      options: tags(['其实很怕高', '不敢当众唱歌', '悄悄在学画画', '其实一直晕船', '想给家人一个惊喜']),
      rows: 2,
      max: 3500,
      hint: '只存到草稿和「我的手记」。模型看不到，完整备份会包含。',
    },
    {
      tab: 'me',
      key: 'playerLook',
      label: '你的外貌（仅双人插画）',
      options: tags(['黑短发，深蓝外衣', '棕色卷发，白衬衫', '长发束起，黑衣', '银灰短发，圆眼镜']),
      rows: 2,
      hint: '只在你勾选同框绘图时使用。留空以背影或手部入镜。',
    },
    {
      tab: 'world',
      key: 'premise',
      label: '故事大框架',
      options: [
        ...style.premise,
        ...(style === other ? [] : other.premise),
        tag('各有打算', '两个人都有自己的生活。一次偶遇能否变成下一次见面，由他们各自决定。'),
        tag('第一次合作', '当地有人公开征集帮手，参与或拒绝都各有理由。'),
      ],
      rows: 3,
      max: 680,
    },
    { tab: 'world', key: 'start', label: '开场地点', options: tags(style.places), max: 36 },
    { tab: 'world', key: 'startTime', label: '开场时段', options: tags(times), show: times.length },
    {
      tab: 'world',
      key: 'places',
      label: '其他地点',
      options: tags(style.places),
      many: true,
      rows: 2,
      hint: '自定义时每行一处，也可以用顿号分隔。',
    },
    {
      tab: 'world',
      key: 'cast',
      label: '配角与势力',
      options: [
        ...style.cast,
        ...(style === other ? [] : other.cast),
        tag('外来的商人', '顾叔，外地来的商人，正在寻找落脚之处。'),
      ],
      rows: 3,
      many: true,
      max: 680,
      hint: '自定义时每行一个人，写下名字、身份和愿望。',
    },
    {
      tab: 'world',
      key: 'rules',
      label: '不可打破的世界规则',
      options: [
        tag('遵循常理', style.law),
        tag('消息有来处', '消息要有可信的来源，不在场的人无法凭空知情。'),
        tag('时间不可逆', '已经发生的事无法用回溯时间的办法改变。'),
        tag('交易有代价', '购买需要付款，借用要经物主同意。'),
      ],
      many: true,
      rows: 2,
    },
    {
      tab: 'world',
      key: 'limits',
      label: '不想出现的内容',
      options: tags([
        '强制恋爱',
        '突然失忆',
        '生离死别',
        '恐怖情节',
        '三角关系',
        '暴力冲突',
        '超自然现象',
        '时间循环',
      ]),
      many: true,
      rows: 2,
    },
  ];
  return groups;
}
