/** Local LLM regressions replayed against the third end-to-end playthrough. */
import assert from 'node:assert/strict';
import { newSave, play } from '../story/engine.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { before, ferry } from './ferry-session.ts';
import { limitsIssue } from '../story/constraints.ts';
import { quotations, norm } from '../story/memory.ts';
import { reactionIssue } from '../story/reading.ts';
import { outOfFrame } from '../story/setting.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(task, signal) {
    const data = task.data as Record<string, unknown>;
    if (process.env.STORY_TRACE && (data.草稿作废原因 || data.改稿要求))
      console.log('revision', data.草稿作废原因 || data.改稿要求);
    const response = await base.ask(task, signal);
    if (process.env.STORY_TRACE) console.log(task.name, JSON.stringify(response));
    return response;
  },
};
async function go(s: Save, c: Command) {
  const start = Date.now();
  const result = await play(s, c, model);
  const { scene, day, location, attempts } = lastTurn(result);
  console.log(
    'D' + day,
    location,
    ((Date.now() - start) / 1000).toFixed(1) + 's',
    attempts,
    scene.action,
    scene.line,
    scene.options
  );
  return result;
}
const replay = (i: number) => go(before(i), command(ferry.turns[i].kind, ferry.turns[i].text));
const groups = process.argv.slice(2);
const run = (x: string) => !groups.length || groups.includes(x);
if (run('memory')) {
  const known = lastTurn(await replay(13));
  assert.match(known.scene.line, /慢半拍/);
  assert.match(known.scene.line, /外婆/);
  assert.ok(known.scene.options.length);
  assert.doesNotMatch(
    known.scene.options.join(' '),
    /外婆.*(?:可好|好吗|好不好)|你的?外婆|在门口吗|叫什么|阿雨/
  );
  const next = await go(ferry, command('continue'));
  const recall = lastTurn(
    await go(next, command('talk', '我先去吃早饭了。你还记得那天在关东煮摊，你写在纸巾上的八个字是什么吗？'))
  );
  assert.match(recall.scene.line, /风大，记得把伞收好/);
  assert.doesNotMatch(recall.scene.options.join(' '), /我.{0,6}写的/);
  assert.ok(recall.recalled.includes('scene:' + ferry.turns[25].id));
}
if (run('choices')) {
  const t = lastTurn(await go(newSave(ferry.seed, ferry.book), command('begin')));
  assert.ok(t.scene.options.length);
  assert.doesNotMatch(t.scene.options.join(' '), /阿雨|敲.{0,5}伞铺|继续画|我去修伞铺|问.{0,8}店主/);
}
if (run('travel')) {
  const stand = await replay(21);
  assert.equal(stand.location, '堤上的关东煮摊');
  assert.equal(outOfFrame(stand, lastTurn(stand).scene.action), false);
  assert.equal((await replay(26)).location, '修伞铺');
}
if (run('step')) {
  const performance = await go(before(20), command('act'));
  const t = lastTurn(performance);
  assert.doesNotMatch(t.scene.action, /摩挲|无意识|检查稿|抚摸|低头检查|抱着速写本/);
}
if (run('read')) {
  const t = lastTurn(await replay(24));
  assert.equal(norm(quotations(t.scene.action)[0] || '').length, 8);
  assert.equal(reactionIssue(quotations(t.scene.action)[0]!, t.scene.line), '');
  assert.doesNotMatch(t.scene.line, /星星发夹|像只猫|凑过来听|只有八个字。$/);
}
if (run('rules')) {
  const source = before(7);
  const use = '林雾推开广播室厚重的隔音门，指尖触到冰冷的红色录音键，深吸一口气按下。';
  const ask = (sentence: string) =>
    limitsIssue(model, source.seed, source.book, [sentence], undefined, source, command('act'));
  assert.ok(await ask(use), 'premature use of controlled equipment');
  const conditional = before(20);
  assert.ok(
    await limitsIssue(
      model,
      conditional.seed,
      conditional.book,
      [use],
      undefined,
      conditional,
      command('act')
    ),
    'a conditional proposal is still awaiting a decision'
  );
  assert.equal(await ask('林雾叩响广播室的门，等唐姨来开。'), '');
  assert.equal(await ask('林雾离开广播室，跑向码头栏杆，迎着风大声念完开场白。'), '');
  assert.equal(await ask('林雾推开广播室的门，放下稿子，问唐姨能不能借用半分钟。'), '');
  assert.equal(await ask('林雾在广播室外拦下当班的唐姨，询问今晚是否可以进去读稿。'), '');
  assert.equal(await ask('林雾取下插画，将纸揉成一团。她回头望向你。'), '');
  assert.equal(await ask('当班站务员唐姨明确同意了。林雾这才打开广播设备的电源。'), '');
  const deny = await limitsIssue(
    model,
    source.seed,
    source.book,
    [ferry.turns[7].scene.line],
    undefined,
    source,
    command('leave')
  );
  console.log('Substitution:', deny);
  const badTime = await limitsIssue(
    model,
    source.seed,
    source.book,
    [ferry.turns[15].scene.action],
    undefined,
    { ...before(15), period: 1 },
    command('move')
  );
  console.log('Out of hours:', badTime);
  assert.ok(deny && badTime);
}
