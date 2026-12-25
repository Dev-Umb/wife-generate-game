/** Reconstruct only the visible transcript preceding each mistake. No developer
 * state, diary or future scenes are given to the model. Run npm run test:replay. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createModel, localDefaults } from '../story/model.ts';
import { play, newSave } from '../story/engine.ts';
import { emptySeed, command, lastTurn, times, type Book, type Turn } from '../story/types.ts';
import { rememberPlayer, rememberTurn } from '../story/memory.ts';
import { recordAgreement } from '../story/commitments.ts';
import { testimony } from '../story/testimony.ts';
import { checkWish } from '../story/wish.ts';

const book: Book = {
  title: '正片开始，暂不找人',
  name: '许汐',
  identity: '27岁，白帆影院的电影放映师',
  voice: '接话很快，偶尔故意会错意来逗人。',
  look: '栗色短卷发，墨绿马甲',
  world: '海港小城的白帆影院',
  law: '放映期间必须有受过培训的职员值守。',
  premise: '双方隔窗熟识，从未一起看电影。',
  goal: '坐在自己工作的影院里，当一回从片头看到片尾的普通观众。',
  places: ['汽水铺的小窗', '观众席', '夜市'],
  relation: '相识的邻居',
  cast: ['林姐，影院同事'],
  secret: '',
  past: '',
  conflict: '需要找人换班。',
  first: '',
};
const text = await readFile(new URL('../docs/playthrough/first-week.txt', import.meta.url), 'utf8');
const segments = text
  .split(/\n\n(?=【)/)
  .slice(1)
  .map((segment) => {
    const [title, where, ...lines] = segment.trim().split('\n');
    const match = where.match(/^第(\d+)日·([^ ]+) \/ (.+)$/)!;
    const player = lines[0].startsWith('玩家原话或动作：')
      ? lines.shift()!.slice('玩家原话或动作：'.length)
      : '';
    return {
      day: Number(match[1]),
      period: times.indexOf(match[2]),
      location: match[3],
      title: title.slice(1, -1),
      player,
      action: lines[0],
      line: lines[1]?.replace(/^角色：/, '') || '',
    };
  });
const source = createModel(localDefaults);
const model: typeof source = {
  label: source.label,
  async ask(task, signal) {
    const output = await source.ask(task, signal);
    if (process.env.STORY_TRACE)
      console.log(
        task.name,
        (task.data as Record<string, unknown>).草稿作废原因 ||
          (task.data as Record<string, unknown>).改稿要求 ||
          '',
        JSON.stringify(output)
      );
    return output;
  },
};
function snapshot(until: string) {
  const s = newSave({ ...emptySeed(), player: '阿澄', playerRole: '汽水铺晚班店员' }, book);
  const i = segments.findIndex((x) => x.title === until);
  assert.ok(i > 0);
  for (const part of segments.slice(0, i)) {
    const { day, period, location, player, action, line, title } = part;
    const t: Turn = {
      ...command('talk', player),
      day,
      period,
      location,
      remote: false,
      at: s.turns.length,
      model: 'original',
      attempts: 1,
      recalled: [],
      scene: {
        action,
        line,
        title,
        change: action,
        mood: 'calm',
        options: [],
        cues: [],
        next: '',
        item: '',
        discovery: '',
        bond: 'steady',
      },
    };
    s.day = day;
    s.period = period;
    s.location = location;
    s.turns.push(t);
    s.episodes.push(rememberTurn(t));
    rememberPlayer(s, t);
    recordAgreement(s, t, '', '');
  }
  return { s, part: segments[i] };
}
const errors: string[] = [];
for (const title of ['座位的约定', '海鸥与冰红豆', '正中间的盲区']) {
  const { s, part } = snapshot(title);
  const c = command('talk', part.player);
  const witness = testimony(s, c);
  console.log('Before', title, part.line, 'Evidence', witness.exact, witness.relation);
  try {
    const fresh = await play(s, c, model);
    const { scene, attempts } = lastTurn(fresh);
    console.log('After', title, attempts, scene.action, scene.line);
    if (title === '座位的约定') {
      assert.match(scene.line, /第二排.{0,10}倒数第二/);
      assert.doesNotMatch(scene.line, /弟|妹|海鸥/);
    }
    if (title === '海鸥与冰红豆') {
      assert.match(scene.line, /薯条大臣/);
      assert.match(scene.line, /弟/);
    }
    if (title === '正中间的盲区') {
      assert.doesNotMatch(
        scene.action + scene.line,
        /等待开场|片头微光|准备开场|等开场|开演前|待会儿看|一会儿看/
      );
      assert.match(
        scene.action + scene.line,
        /散场|片尾|结束|看完|放完|终场|退场|离场|字幕|演职员表|清场|结局|中途离/
      );
    }
  } catch (e) {
    console.log(String(e));
    errors.push(title);
  }
}
const { s, part } = snapshot('片尾字幕的余温');
const proposal = {
  ...lastTurn(s).scene,
  action: part.action,
  line: part.line,
  goalStatus: 'achieved' as const,
  goalProof: part.action,
};
await checkWish(model, s, command('divert', part.player), proposal);
console.log('False completion', proposal.goalStatus);
assert.equal(proposal.goalStatus, 'advanced');
assert.deepEqual(errors, []);
