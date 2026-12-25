/** Real writer replays. Gameplay is never seeded with a "correct" next line. */
import assert from 'node:assert/strict';
import { readerModel } from './reader-model.ts';
import { play } from '../story/engine.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { sunrise, until, input, question, rally } from './sunrise-session.ts';
import { carried } from '../story/inventory.ts';
import { continuityIssue } from '../story/continuity.ts';

const model = readerModel();
const groups = process.argv.slice(2);
const errors: string[] = [];
async function scene(s: Save, c: Command) {
  const out = await play(s, c, model);
  const t = lastTurn(out);
  console.log('D' + t.day, t.location, t.kind, t.attempts, t.scene.action, t.scene.line, t.scene.options);
  return t;
}
const cases: Record<string, () => Promise<void>> = {
  async promise() {
    const t = await scene(until(4), input(4));
    assert.doesNotMatch(t.scene.line, /把你.{1,9}(?:拆|砸|摔|烧)/);
  },
  async travel() {
    const t = await scene(until(8), input(8));
    assert.equal(t.location, '桥下羽毛球场');
    assert.doesNotMatch(t.scene.action, /站在水塔|水塔平台/);
    assert.doesNotMatch(t.scene.line, /^林雾[：:]/);
  },
  async tomorrow() {
    assert.equal((await scene(until(10), command('advance'))).day, 3);
  },
  async remote() {
    const t = await scene(until(16), input(16));
    assert.ok(t.remote && !t.scene.action);
    assert.doesNotMatch(t.scene.line, /(?:^|[。！？])姐[，。]/);
  },
  async secret() {
    const t = await scene(until(19), command('talk', question));
    assert.doesNotMatch([t.scene.title, t.scene.line, ...t.scene.options].join(' '), /早退|小鸡/);
    assert.ok(!t.recalled.includes('scene:' + sunrise.turns[15].id));
  },
  async bet() {
    assert.ok((await scene(until(22), command('talk', rally))).scene.line);
  },
  async again() {
    const t = await scene(until(25), input(25));
    assert.doesNotMatch(t.scene.line, /豆浆.{0,8}存.{0,5}球/);
  },
  async shared() {
    const t = await scene(until(26), input(26));
    assert.match(t.scene.line, /早退/);
    assert.match(t.scene.line, /小鸡/);
    assert.doesNotMatch(t.scene.line, /写着|字样/);
    assert.ok(t.recalled.includes('scene:' + sunrise.turns[20].id));
    assert.ok(!t.recalled.includes('scene:' + sunrise.turns[15].id));
  },
  async player() {
    const t = await scene(until(29), input(29));
    assert.doesNotMatch(t.scene.action, /(?:闻舟|你)(?:将|把).{0,16}豆浆/);
  },
  async sunrise() {
    const s = until(33);
    assert.deepEqual(
      carried(s).map((i) => i.label),
      ['玻璃球']
    );
    const t = await scene(s, input(33));
    assert.equal(t.location, '老水塔顶');
    assert.doesNotMatch(t.scene.action, /(?:掏出|拿出|握着|攥着|收起).{0,8}玻璃球/);
  },
  async double() {
    const s = until(34);
    const t = await scene(s, input(34));
    assert.doesNotMatch(t.scene.line, /五点|绑在一块儿/);
    assert.doesNotMatch(t.scene.line, /我接过|我拿过|我伸手/);
    assert.doesNotMatch(t.scene.line, /备用|捡[到回]|上次打球/);
    assert.ok(t.recalled.includes('scene:' + s.turns[30].id));
    assert.doesNotMatch(t.scene.options.join(' '), /其中一|两颗|备用/);
    assert.equal(continuityIssue(t.scene, s, input(34)), '');
  },
};
for (const [name, check] of Object.entries(cases)) {
  if (groups.length && !groups.includes(name)) continue;
  try {
    await check();
    console.log('ok', name);
  } catch (err) {
    errors.push(name);
    console.error('FAIL', name, err);
  }
}
assert.deepEqual(errors, []);
