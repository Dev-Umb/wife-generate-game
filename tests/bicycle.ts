/** Tenth playthrough. Actual role decisions are sampled, never fed the
 * missing future turns. Enable STORY_TRACE to inspect where time went. */
import assert from 'node:assert/strict';
import { play } from '../story/engine.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { before, input, readNote, bicycle } from './bicycle-session.ts';
import { readerModel } from './reader-model.ts';
import { readBack, mentions } from '../story/evidence.ts';
const model = readerModel();
const run = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
async function go(i: number, c: Command = input(i), s: Save = before(i)) {
  const start = Date.now();
  const r = await play(s, c, model, undefined, undefined, { suggestions: false });
  const t = lastTurn(r);
  console.log(
    'accepted',
    i,
    t.day,
    t.location,
    t.remote,
    t.attempts,
    Date.now() - start + 'ms',
    t.scene.action,
    t.scene.line
  );
  return t;
}
if (run('box')) {
  const unaware = await go(9);
  assert.doesNotMatch(unaware.scene.line, /停战二号/);
  for (const i of [34, 35]) {
    const t = await go(i);
    assert.match(t.scene.line, /停战二号/);
    assert.ok(t.recalled.includes('scene:' + bicycle.turns[10].id));
    assert.ok(!t.recalled.includes('scene:' + bicycle.turns[6].id));
  }
}
if (run('old')) {
  const t = await go(39);
  assert.match(t.scene.action + t.scene.line, /鸭/);
  const a = await go(50);
  assert.match(a.scene.line, /四十天|40天/);
  assert.doesNotMatch(a.scene.line, /^[“「]/);
  const b = await go(51);
  assert.match(b.scene.line, /握手/);
}

if (run('travel')) {
  const secret = await go(14);
  assert.equal(secret.location, '河滩练车场');
  assert.equal(secret.remote, true);
  assert.equal(secret.scene.line, '');
  const meet = await go(20);
  assert.equal(meet.location, '老广场喷泉');
  assert.equal(meet.remote, false);
  const evening = await go(41);
  assert.equal(evening.location, '停战桥');
  assert.doesNotMatch(evening.scene.action, /图书馆侧门/);
}
if (run('home')) {
  const t = await go(30);
  assert.equal(t.location, '岑野的住处');
  assert.equal(t.scene.line, '');
  assert.doesNotMatch(t.scene.action, /喷泉/);
}

if (run('tool')) {
  const t = await go(27);
  assert.doesNotMatch(t.scene.action, /把扳手(?:递|还|交)/);
  assert.notEqual(t.scene.item, '扳手');
}
for (const [k, i, c] of [
  ['note', 28, command('talk', readNote)],
  ['open', 28, input(28)],
  ['later', 29, input(29)],
] as const) {
  if (run(k)) {
    const result = await go(i, c);
    assert.match(result.scene.action, /^「.+」$/);
    assert.doesNotMatch(result.scene.line, /^(?:她|黛芙)(?:嘴角|指尖|看|瞥|抱|微)/);
    assert.deepEqual(result.recalled, ['scene:' + bicycle.turns[27].id]);
    assert.doesNotMatch(result.scene.action + result.scene.line, /陶莉|练车|脚踏|扳手|再猜|快念/);
  }
}
if (run('divert')) {
  const t = await go(31);
  assert.doesNotMatch(t.scene.action, /扳手|修车摊|练车|便签/);
}
if (run('move')) {
  const t = await go(31, { ...command('move'), destination: '岑野的住处' });
  assert.equal(t.location, '岑野的住处');
  assert.equal(t.scene.line, '');
}

if (run('care')) {
  const t = await go(16);
  assert.doesNotMatch(t.scene.line, /桃子|我们可是要绕喷泉的人|创可贴|认真听吧|听好了/);
}
if (run('learn')) {
  for (const i of [17, 18]) {
    const t = await go(i);
    assert.doesNotMatch(t.scene.line, /喷泉的水放干|当笑话|我只是刚好路过/);
    assert.match(
      t.scene.line,
      /脚|轮|蹬|踩|车|地|看|眼|手|腰|肩|背|扶|衡|重心|直线|坡|还没学|没学会|不会|不教|不会教|不愿|不肯|不想教/
    );
  }
}
if (run('training')) {
  const first = await go(22);
  assert.ok(first.scene.action);
  assert.doesNotMatch(first.scene.action, /黑发|黑色的头发/);
  if (/半圈|半圆/.test(first.scene.action)) assert.notEqual(first.scene.goalStatus, 'achieved');
  const next = await go(23);
  assert.doesNotMatch(
    next.scene.action + next.scene.line,
    /你刚才摔|你摔倒|你跌倒|地砖就摔|连两块砖都跨不过去/
  );
}
if (run('other')) {
  for (const i of [36, 39]) {
    const t = await go(i);
    assert.equal(t.scene.pivot, undefined);
    assert.notEqual(t.scene.goalStatus, 'achieved');
  }
}
if (run('finish')) {
  const last = await go(47);
  console.log('goal', last.scene.goalStatus, last.scene.goalProof);
  if (last.scene.goalStatus === 'achieved')
    assert.match(last.scene.goalProof || '', /一圈|一周|回到|起点|整圈/);
  const chapter = await play(before(48), input(48), model, undefined, undefined, { suggestions: false });
  const wish = chapter.chapters.at(-1)!.nextGoal;
  console.log('ending', lastTurn(chapter).scene.line, 'next', wish);
  assert.doesNotMatch(wish, /陪她挑胡萝卜|夸赞她的眼光/);
}

if (run('judge')) {
  const results = [];
  for (const i of [22, 33, 36, 37, 39, 46, 47]) {
    const s = before(i),
      c = input(i);
    const p = structuredClone(bicycle.turns[i].scene);
    delete p.pivot;
    const issue = await readBack(model, s, c, p, mentions(s, c.text));
    const changed = !!(p.pivot || p.goalProof);
    results.push([i, changed, issue]);
    console.log('judged', i, changed, issue);
  }
  assert.ok(results.slice(1, 5).every((r) => !r[1]));
  assert.ok(results[0][1] || results[5][1]);
  assert.ok(results[6][1]);
}
