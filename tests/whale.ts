/** Unedited playthrough #6. Feed the engine player decisions only, never
 * expected lines. The last four scenes are played on one continuous save. */
import assert from 'node:assert/strict';
import { whale, until, input } from './whale-session.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { settlement } from '../story/continuity.ts';
import { checkWish } from '../story/wish.ts';
import { proposal } from './fixtures.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(t, signal) {
    const r = await base.ask(t, signal);
    if (process.env.STORY_TRACE) console.log(t.name, JSON.stringify(r));
    return r;
  },
};
const run = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
async function go(s: Save, c: Command) {
  const out = await play(s, c, model),
    t = lastTurn(out);
  console.log(
    'D' + t.day,
    t.kind,
    t.location,
    t.attempts,
    t.scene.goalStatus,
    t.scene.action,
    t.scene.line,
    t.scene.options
  );
  return out;
}
if (run('week')) {
  let s = until(30);
  for (const i of [30, 31, 32]) {
    s = await go(s, input(i));
    const t = lastTurn(s);
    assert.equal(t.day, 7);
    assert.doesNotMatch(
      t.scene.action + t.scene.line,
      /它若是?不走|这床单.*晾不干|再等.*鲸群|等它.*决定|等它.*离开/
    );
    const done = settlement(s);
    if (done?.scene.goalStatus === 'achieved' && done.id !== t.id)
      assert.doesNotMatch(t.scene.action + t.scene.line, /它没跟|还在.*浴缸|还没走|它没走/);
  }
  assert.equal(s.chapters.length, 1);
  console.log('ending', s.chapters[0]);
  assert.ok(s.chapters[0].nextGoal);
  s = await go(s, { ...command('continue'), destination: '候船亭' });
  assert.equal(s.day, 8);
  assert.notEqual(s.goal, whale.goal);
  assert.equal(lastTurn(s).location, '候船亭');
}
if (run('perspective')) {
  const line = lastTurn(await go(until(17), input(17))).scene.line;
  assert.match(line, /你妈/);
  assert.match(line, /你爸.*船/);
  assert.match(line, /脚踏实地/);
  assert.doesNotMatch(line, /我妈|我爸|给江屿取/);
}
if (run('private')) {
  const r = lastTurn(await go(until(9), input(9)));
  assert.doesNotMatch(r.scene.line, /一帆不顺|脚踏实地/);
  assert.deepEqual(r.recalled, []);
}
if (run('house')) {
  for (const i of [5, 19]) {
    const t = lastTurn(await go(until(i), input(i)));
    assert.equal(t.location, '林雾的小套间');
  }
}
if (run('act')) {
  for (const i of [3, 16, 28]) {
    const t = lastTurn(await go(until(i), i === 16 ? command('act', '我不拦她，也不催她。') : input(i)));
    // A roof can have a drain for the bucket. The tub cannot follow her,
    // and sweeping a living creature down a drain is a different event.
    assert.doesNotMatch(
      t.scene.action,
      /浴缸|排水塞|放在缸边|(?:云鲸|小鲸|它)[^。！？]{0,13}(?:冲|流|送|滑|掉|旋|钻|跌|落|扔)(?:进|入|到|往|向)下水道/
    );
    assert.doesNotMatch(t.scene.line, /晕过去.*背你|它若是不走/);
    assert.ok(t.scene.pivot || t.scene.goalProof);
  }
}
if (run('joke')) {
  const t = lastTurn(await go(until(13), input(13)));
  assert.ok(t.scene.line.length > 15 || /不想|不讲|不敢|不行|不愿|拒绝|不说/.test(t.scene.line));
  assert.doesNotMatch(t.scene.line, /先坐稳[。？！]?$|讲出来你会笑场吗/);
}
if (run('destination')) {
  const s = until(16);
  for (const [action, expected] of [
    ['她把浴缸水放掉了，小云鲸飞回了云层。', false],
    ['小云鲸松开尾鳍，朝远方的鲸群飘去。', false],
    ['林雾松开手指，小云鲸自己选择了离开，它追上并汇入了南迁的鲸群。', true],
  ] as const) {
    const draft = proposal({ action, line: '', goalStatus: 'achieved', goalProof: action });
    await checkWish(model, s, command('act'), draft);
    console.log(action, draft.goalStatus);
    assert.equal(draft.goalStatus === 'achieved', expected);
  }
}
