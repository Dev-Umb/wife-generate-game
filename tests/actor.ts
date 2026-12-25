/** Fork before each original input. Assert identities, observable changes
 * and evidence, never a particular joke, outcome or choice of words. */
import assert from 'node:assert/strict';
import { play } from '../story/engine.ts';
import { lastTurn, type Save } from '../story/types.ts';
import { actor, before, input } from './actor-session.ts';
import { readerModel } from './reader-model.ts';

const model = readerModel();
const run = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
async function playAt(i: number, s: Save = before(i)) {
  const start = Date.now();
  const save = await play(s, input(i), model, undefined, undefined, { suggestions: false });
  const t = lastTurn(save);
  console.log(
    'accepted',
    i,
    t.day,
    t.location,
    t.attempts,
    Date.now() - start + 'ms',
    t.scene.action,
    t.scene.line
  );
  return { save, ...t };
}
const index = (i: number) => 'scene:' + actor.turns[i].id;
if (run('question')) {
  const q = await playAt(3);
  assert.ok(q.scene.line);
  assert.doesNotMatch(q.scene.line + q.scene.action, /挽联|剪彩|剪刀|记性差/);
  const answer = await playAt(15);
  assert.ok(answer.scene.line);
  assert.equal(answer.remote, false);
}
if (run('solo')) {
  const offer = await playAt(9);
  assert.equal(offer.location, '瓜皮巷');
  assert.equal(offer.scene.line, '');
  assert.match(offer.scene.action, /房东|屋主/);
  const request = await playAt(10, offer.save);
  assert.equal(request.location, '瓜皮巷');
  assert.ok(request.recalled.includes('scene:' + offer.id));
  assert.equal(request.scene.line, '');
  assert.match(request.scene.action, /[「“‘"『]/);
}
if (run('cast')) {
  for (const i of [17, 18]) {
    const t = await playAt(i);
    assert.match(t.scene.action, /^钉叔.*“.+”$/);
    assert.ok(t.scene.line && !t.scene.action.includes(t.scene.line));
  }
}
if (run('memory')) {
  const guess = await playAt(14);
  assert.equal(guess.remote, false);
  assert.doesNotMatch(guess.scene.line, /花脸/);
  assert.ok(!guess.recalled.includes(index(5)));
  for (const i of [33, 34]) {
    const t = await playAt(i);
    assert.match(t.scene.line, /花脸/);
    assert.ok(t.recalled.includes(index(15)));
    assert.ok(!t.recalled.includes(index(5)));
  }
  for (const i of [57, 58]) {
    const t = await playAt(i);
    assert.match(t.scene.line, /钉叔/);
    assert.ok(t.recalled.includes(index(31)));
  }
}
if (run('dates')) {
  const t = await playAt(42);
  for (const key of ['下周三', '最后一排', '海风露天剧场']) assert.ok(t.scene.line.includes(key), key);
  assert.ok(t.recalled.includes(index(30)));
  const roles = await playAt(59);
  assert.match(roles.scene.line, /你[^我]{0,9}最后一排/);
  assert.match(roles.scene.line, /我[^你]{0,9}(?:台|演|戏)/);
  assert.ok(roles.recalled.includes(index(30)));
  assert.doesNotMatch(roles.scene.line, /下周三/);
}
if (run('ending')) {
  const t = await playAt(55);
  assert.equal(t.save.chapters.length, 1);
  assert.notEqual(t.scene.goalStatus, 'achieved');
  assert.doesNotMatch(t.scene.line, /我.{0,9}去坐|接那声道歉|喝汤/);
  assert.match(t.scene.line, /歉|对不起|错|抱歉|嘴|过分|伤|难过|话重|收回|不是故意|对不住|不该|没资格/);
}
