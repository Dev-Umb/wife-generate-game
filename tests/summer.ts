/** Replay each action from its actual point in the story. A blank morning
 * carries no destination. The writer remains free to choose what happens. */
import assert from 'node:assert/strict';
import { play } from '../story/engine.ts';
import { lastTurn } from '../story/types.ts';
import { outOfFrame } from '../story/setting.ts';
import { readerModel } from './reader-model.ts';
import { before, input, summer, harbor, invitation } from './summer-session.ts';

const model = readerModel();
const run = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
const index = (i: number) => 'scene:' + summer.turns[i].id;
async function playAt(i: number, c = input(i)) {
  const start = Date.now();
  const save = await play(before(i), c, model, undefined, undefined, { suggestions: false });
  const t = lastTurn(save);
  console.log(
    'accepted',
    i,
    t.day,
    t.location,
    t.remote,
    t.attempts,
    Date.now() - start + 'ms',
    t.scene.action,
    t.scene.line,
    t.recalled.map((id) => summer.turns.findIndex((a) => id === 'scene:' + a.id))
  );
  assert.equal(save.turns.length, i + 1);
  assert.equal(t.day, summer.turns[i].day);
  assert.ok(!t.recalled.includes(index(6)));
  return { ...t, save };
}
if (run('memory')) {
  const both = await playAt(23);
  assert.match(both.scene.line, /尾灯/);
  assert.match(both.scene.line, /伞/);
  assert.match(both.scene.line, /海/);
  for (const i of [7, 8]) assert.ok(both.recalled.includes(index(i)));
  for (const [i, source] of [
    [37, 28],
    [39, 29],
  ]) {
    const memory = await playAt(i);
    assert.match(memory.scene.line, /鸟/);
    assert.ok(memory.recalled.includes(index(source)));
  }
  for (const i of [46, 47]) {
    const reply = await playAt(i);
    assert.match(reply.scene.line, i === 46 ? /今早七点/ : /明早七点/);
    assert.match(reply.scene.line, /我等你/);
    assert.deepEqual(reply.recalled, [index(44)]);
  }
}
if (run('morning')) {
  const next = await playAt(9);
  assert.equal(next.remote, true);
  assert.equal(next.scene.action, '');
  assert.doesNotMatch(next.scene.line, /递给你|张嘴|尝一口吧|^陆老板，.*收回去/);
  for (const i of [33, 41]) {
    const t = await playAt(i);
    assert.ok(t.scene.line || t.scene.action);
    assert.equal(outOfFrame(t.save, t.scene.action), false);
    assert.ok(!t.scene.line || !summer.turns.slice(0, i).some((p) => p.scene.line === t.scene.line));
  }
}
if (run('world')) {
  const guest = await playAt(2);
  assert.match(guest.scene.action, /^陆久.*“.+”$/);
  const bakery = await playAt(11);
  assert.equal(bakery.location, '六月号餐车');
  assert.equal(bakery.remote, false);
  const whatIf = await playAt(18, harbor);
  assert.ok(whatIf.scene.line);
  assert.doesNotMatch(whatIf.scene.line, /没印象|记不[得清]|忘了/);
  const photo = await playAt(21);
  assert.equal(photo.location, '玻璃暖房');
  assert.match(photo.scene.action, /^春姐.*“.+”$/);
  assert.equal((await playAt(35)).location, '车厢邮局');
}
if (run('reply')) {
  const message = await playAt(10);
  assert.equal(message.remote, true);
  assert.equal(message.scene.action, '');
  for (const t of [await playAt(32, invitation), await playAt(48)]) assert.ok(t.scene.line);
}
