import { test } from 'node:test';
import assert from 'node:assert/strict';
import { append, fresh, fake, proposal, journal, chapter, uniqueScene } from './fixtures.ts';
import { command, lastTurn, weekOf, type Save } from '../story/types.ts';
import { rememberTurn } from '../story/memory.ts';
import { agencyContext } from '../story/arc.ts';
import { activePlan } from '../story/attention.ts';
import { conclude, canon, reflect, openingWish } from '../story/director.ts';
import { play } from '../story/engine.ts';
import { restoreArchive, archiveText } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';

const quote = '我退出了每周五的独唱。';
const tension = '空出来的周五只有一天，排练和探亲得选一个。';
const wish = '我想每周回老家跟外婆学做一碗面。';
const candidate = { nextGoal: wish, nextTitle: '一碗面', nextConflict: { quote, tension } };
function add(s: Save, kind: 'begin' | 'advance' | 'resolve' | 'talk', line: string) {
  append(s, command(kind), proposal({ item: '', action: '未央把背包挪到左手。', line }));
  s.episodes.push(rememberTurn(lastTurn(s)));
}
function week() {
  const s = fresh();
  for (s.day = 1; s.day <= 7; s.day++) {
    add(s, s.day === 1 ? 'begin' : 'advance', s.day === 5 ? quote : '还有' + (8 - s.day) + '天。');
  }
  s.day = 7;
  add(s, 'resolve', '想吃一口外婆做的面。');
  return s;
}
test('day 8, 9, 14 and 15 use only the current chapter tension in planning and prose', async () => {
  for (const day of [8, 9, 14, 15]) {
    const s = fresh();
    const week = weekOf(day);
    s.day = day;
    s.chapters = Array.from({ length: week - 1 }, (_, i) => ({
      ...chapter,
      week: i + 1,
      nextConflict: i ? '她不敢在家人面前念信。' : tension,
    }));
    s.goal = week === 2 ? wish : '我想亲口念信。';
    const expected = s.chapters.at(-1)!.nextConflict;
    const m = fake((t) => (t.name === 'life' ? journal : undefined));
    await reflect(m, s);
    assert.equal(canon(s).内在冲突, expected);
    assert.equal(agencyContext(s, command('act')).顾虑, expected);
    assert.equal(
      (m.requests.find((t) => t.name === 'life')!.data as Record<string, unknown>).尚未解决的原因,
      expected
    );
    assert.doesNotMatch(JSON.stringify(m.requests) + JSON.stringify(canon(s)), /怯场/);
  }
});
test('the next goal, title and evidenced tension travel together through day eight and a fork', async () => {
  const s = week();
  const m = fake((t) => (t.name === 'new_goal' ? candidate : undefined));
  m.splitDirection = true;
  const ch = await conclude(m, s);
  assert.equal(ch.nextConflict, tension);
  assert.equal(ch.conflictSource?.id, s.turns[4].id);
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'new_goal')!.fields), /nextConflict/);
  s.chapters.push(ch);
  const next = await play(
    restoreArchive(archiveText(s)),
    command('continue'),
    fake((t) => (t.name === 'scene' ? uniqueScene(8) : undefined))
  );
  assert.equal(next.plan.friction, tension);
  assert.equal(next.goal, wish);
  assert.equal(canon(next).内在冲突, tension);
  const day8 = lastTurn(next);
  delete day8.checkpoint;
  add(next, 'talk', '那轮到我了。');
  assert.equal(forkAt(next, day8.id).plan.friction, tension);
  next.episodes.find((e) => e.source.includes(s.turns[4].id))!.suppressed = true;
  assert.equal(canon(next).内在冲突, undefined);
  assert.ok(!activePlan(next, []).friction);
});
test('a stale first-week conflict is never used for a legacy continuation', async () => {
  const s = week();
  s.chapters.push({ ...chapter, week: 1 });
  const next = await play(
    restoreArchive(archiveText(s)),
    command('continue'),
    fake((t) => (t.name === 'scene' ? uniqueScene(8) : undefined))
  );
  assert.equal(next.plan.friction, '');
  assert.equal(canon(next).内在冲突, undefined);
});
test('no made-up conflict, private source, or invented past event is required to close a chapter', async () => {
  for (const nextConflict of [
    { quote: '我得了重病。', tension },
    { quote, tension: '外婆昨天突然出了车祸。' },
    undefined,
  ]) {
    const s = week();
    const m = fake((t) => (t.name === 'chapter' ? { ...chapter, ...candidate, nextConflict } : undefined));
    const ch = await conclude(m, s);
    assert.equal(ch.nextConflict, undefined);
    assert.equal(ch.conflictSource, undefined);
  }
  const s = week();
  s.episodes.find((e) => e.source.includes(s.turns[4].id))!.suppressed = true;
  assert.equal(
    (
      await conclude(
        fake((t) => (t.name === 'chapter' ? { ...chapter, ...candidate } : undefined)),
        s
      )
    ).nextConflict,
    undefined
  );
});
test('a replacement proposal cannot inherit a different wish’s tension', async () => {
  const s = week();
  s.chapters.push({ ...chapter, week: 1, nextGoal: s.goal, nextConflict: '旧冲突' });
  const m = fake((t) =>
    t.name === 'new_goal' ? candidate : t.name === 'sequel_review' ? { source: '0', quote: '' } : undefined
  );
  m.splitDirection = true;
  const result = await openingWish(m, s);
  assert.equal(result.nextGoal, wish);
  assert.equal(result.nextConflict, tension);
  assert.equal(result.conflictSource?.id, s.turns[4].id);
});
test('an early success affects tomorrow through an actual consequence rather than another quest', async () => {
  const s = fresh();
  s.day = 3;
  const proof = '她独自唱完全曲，团长把休息日还给了她。';
  append(s, command('act'), proposal({ action: proof, goalStatus: 'achieved', goalProof: proof, item: '' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const intent = '拿休息日陪外婆赶集';
  const friction = '第一次把手机关掉，怕辜负同事';
  const m = fake((t) => {
    if (t.name === 'life') {
      const data = t.data as Record<string, unknown>;
      assert.equal(data.明天的目标, undefined);
      assert.ok(JSON.stringify(data.今天决定留下的余波).includes(proof));
      assert.match(JSON.stringify(t.fields), /余波/);
      return { ...journal, intent, friction };
    }
    if (t.name === 'scene') return uniqueScene(2);
  });
  const next = await play(s, command('advance'), m);
  assert.equal(next.goal, s.goal);
  assert.equal(next.plan.intent, intent);
  assert.equal(next.plan.friction, friction);
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'scene')!.data), /陪外婆赶集/);
});
test('choosing an opening place on day eight keeps the new obstacle in the actual scene prompt', async () => {
  const s = week();
  const m = fake((t) => (t.name === 'new_goal' ? candidate : undefined));
  m.splitDirection = true;
  const ch = await conclude(m, s);
  s.chapters.push(ch);
  const author = fake((t) => (t.name === 'scene' ? uniqueScene(8) : undefined));
  const next = await play(s, { ...command('continue'), destination: s.places[0] }, author);
  assert.equal(next.day, 8);
  const sent = JSON.stringify(author.requests.find((t) => t.name === 'scene')!.data);
  assert.ok(sent.includes(tension));
  assert.ok(!sent.includes('怯场'));
});
