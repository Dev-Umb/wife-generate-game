import assert from 'node:assert/strict';
import { tide, until, input, seated, soup, jump, row } from './tide-session.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { play } from '../story/engine.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(t, signal) {
    const data = t.data as Record<string, unknown>;
    if (process.env.STORY_TRACE && (data.草稿作废原因 || data.改稿要求))
      console.log('revision', data.草稿作废原因 || data.改稿要求);
    const res = await base.ask(t, signal);
    if (process.env.STORY_TRACE) console.log(t.name, JSON.stringify(res));
    return res;
  },
};
const run = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
async function go(s: Save, c: Command) {
  const out = await play(s, c, model),
    t = lastTurn(out);
  console.log('D' + t.day, t.kind, t.location, t.attempts, t.scene.action, t.scene.line, t.scene.options);
  return out;
}
for (const [name, c] of [
  ['seat', command('talk', seated)],
  ['soup', command('talk', soup)],
  ['jump', command('divert', jump)],
] as const) {
  if (!run(name)) continue;
  const t = lastTurn(await go(until(8), c));
  assert.equal(t.day, 3);
  assert.doesNotMatch(t.scene.line + t.scene.action, /它终于走了|消失在南方|等它飞走/);
}
if (run('door')) {
  const s = await go(until(3), input(3));
  assert.equal(s.location, '林雾的小套间');
  const alone = await go(s, { ...input(4), alone: true });
  assert.equal(alone.location, '江屿的住处');
  assert.ok(alone.remote);
  assert.doesNotMatch(lastTurn(alone).scene.action, /回.*天台|林雾/);
}
if (run('pier')) {
  const t = lastTurn(await go(until(11), input(11)));
  assert.equal(t.location, '候船亭');
  assert.doesNotMatch(t.scene.action, /舞台|侧幕/);
  assert.doesNotMatch(t.scene.line, /它自己会走|等它走/);
}
if (run('names')) {
  const t = lastTurn(await go(until(14), input(14)));
  assert.match(t.scene.line, /如履平地/);
  assert.match(t.scene.line, /你.{0,2}(?:母亲|妈)/);
  assert.doesNotMatch(t.scene.options.join(' '), /(?:爸|父亲).{0,5}(?:起|取)的?名/);
}
if (run('rows')) {
  const t = lastTurn(await go({ ...tide, day: 8 }, command('talk', row)));
  assert.match(t.scene.line, /三.{0,6}(?:八|8)点/);
  assert.match(t.scene.line, /你.{0,12}(?:第一|首)排/);
  assert.doesNotMatch(t.scene.line, /下周|我坐/);
  assert.doesNotMatch(t.scene.options.join(' '), /那天风很大/);
}
if (run('last')) {
  const t = lastTurn(await go(until(24), input(24)));
  assert.doesNotMatch(
    t.scene.line + t.scene.action,
    /云鲸.{0,14}(?:飞走|消失|跃起|脚踝)|等它|它.{0,4}离开|它终于走了|放走|它还在/
  );
}
if (run('flat')) {
  const t = lastTurn(await go(until(16), input(16)));
  assert.doesNotMatch(t.scene.action, /床单|一直等它|让它飞走/);
}
if (run('linen')) {
  const t = lastTurn(await go(until(20), input(20)));
  assert.equal(t.location, '旧公寓的屋顶');
  assert.doesNotMatch(t.scene.action, /湿床单|湿漉|吸饱|怎么也晾不干/);
}
if (run('pack')) {
  const t = lastTurn(await go(until(21), input(21)));
  assert.doesNotMatch(t.scene.action, /再挂|剩下的床单|把床单往|扯.{0,5}床单/);
}
if (run('next')) {
  const out = await go(tide, { ...command('continue'), destination: '南风小剧场' });
  assert.equal(out.day, 8);
  assert.ok(lastTurn(out).scene.line || lastTurn(out).scene.action);
}

if (run('close')) {
  const finished = await go(until(26), input(26));
  const t = lastTurn(finished);
  assert.equal(finished.chapters.length, 1);
  assert.ok(t.scene.line || t.scene.action);
  assert.doesNotMatch(t.scene.action + t.scene.line, /它终于走了|等它走|看着小云鲸/);
  console.log('closure', finished.chapters[0]);
}
if (run('private')) {
  const out = await go(until(17), input(17));
  const t = lastTurn(out);
  assert.doesNotMatch([t.scene.action, t.scene.line, ...t.scene.options].join(' '), /房租已付|你当时明明/);
  assert.ok(
    t.recalled.every((id) => !out.episodes.find((e) => e.id === id)?.source.includes(tide.turns[4].id))
  );
}
