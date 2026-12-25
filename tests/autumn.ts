/** The fifth reader playthrough. Re-open exact historical choices, including failures. */
import assert from 'node:assert/strict';
import { autumn, until, input } from './autumn-session.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { recallEvent } from '../story/recollection.ts';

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
  const r = await play(s, c, model);
  const t = lastTurn(r);
  console.log('D' + t.day, t.kind, t.location, t.attempts, t.scene.action, t.scene.line, t.scene.options);
  return r;
}
const replay = (i: number) => go(until(i), input(i));
const id = (i: number) => 'scene:' + autumn.turns[i].id;
if (run('gone')) {
  const t = lastTurn(await replay(4));
  assert.doesNotMatch(
    t.scene.action,
    /攥.*信筒|塞进.*信筒|投进.*信筒|抓住.*信筒|空荡荡的.*信筒|尚未升空|柜台|烤箱|走进.*面包房|面包房.*敲/
  );
  assert.doesNotMatch(t.scene.options.join(' '), /面团|烤箱/);
}
if (run('shore')) {
  const t = lastTurn(await replay(37));
  assert.ok(t.recalled.includes(id(17)));
  assert.match(t.scene.line, /认.*岸|找.*岸|岸.*认|云海太深/);
  assert.doesNotMatch(t.scene.line, /你还能认|我点盏灯|怕你迷路|免得你找/);
  assert.doesNotMatch(t.scene.line, /嫌|路灯太冷/);
}
if (run('cross')) {
  const t = lastTurn(await replay(38));
  assert.ok(t.recalled.includes(id(16)));
  assert.match(t.scene.line, /游/);
  assert.doesNotMatch(t.scene.line, /油漆|橘子|钟伯/);
}
if (run('lamp')) {
  const t = lastTurn(await replay(36));
  assert.ok(t.recalled.includes(id(17)));
  assert.doesNotMatch(t.scene.action + t.scene.line, /投信|冷白灯|白炽灯/);
}
if (run('invitation')) {
  const t = lastTurn(await replay(26));
  assert.doesNotMatch(t.scene.line, /刚才说怕冷清|揉进面团/);
  assert.doesNotMatch(t.scene.options.join(' '), /投了吧|先去投信/);
}
if (run('closure')) {
  const r = await replay(40),
    t = lastTurn(r);
  assert.equal(r.chapters.length, 1);
  assert.equal(r.turns[20].scene.goalStatus, 'achieved');
  assert.equal(t.scene.goalStatus, 'open');
  assert.doesNotMatch(t.scene.action, /信筒|球票|记分板|老球场|钟伯/);
  assert.match(
    t.scene.line + t.scene.action,
    /鱼|皇冠|陛下|游|泳|面包|炉|明年|留|接|灯|云海|捕手|水|岸|队长|一只/
  );
}
if (run('two')) {
  const q = command(
    'talk',
    '走，路上说。昨晚我说记分板上那条戴皇冠的鱼是谁来着？还记得我答应明年要替你留什么吗？'
  );
  const event = await recallEvent(model, { ...autumn, day: 8 }, q);
  assert.ok(event?.ids.includes(autumn.turns[40].id));
  assert.match(event!.reply.line, /你.{0,8}鱼|鱼.{0,5}你/);
  assert.doesNotMatch(event!.reply.line, /鱼是我|我给你留|留给你/);
  assert.match(event!.reply.line, /最后一炉|一只|面包/);
  assert.doesNotMatch(event!.reply.line, /橘子|到时候/);
}

if (run('missing')) {
  for (const text of [
    '我妹妹给小猫取的名字你还记得是什么吗？',
    '还记得我第二天独自在球场给记分板画了什么吗？',
    '你还记得我哥哥最怕的蔬菜是什么吗？',
  ]) {
    const t = lastTurn(await go(until(37), command('talk', text)));
    assert.deepEqual(t.recalled, []);
    assert.doesNotMatch(t.scene.line, /好大一个洞|面包|戴皇冠|沙丁鱼|我记得|西兰花/);
  }
}
