/** Real UI failures and their neighbouring successes, retried against
 * the book as it was before each choice. No future turns or target
 * answers go to the model. Defaults to local inference. */
import assert from 'node:assert/strict';
import { before, dessert, insomnia, input, listener, monster } from './monster-session.ts';
import { play } from '../story/engine.ts';
import { lastTurn, type Command, type Turn } from '../story/types.ts';
import { readerModel } from './reader-model.ts';
import { settlement } from '../story/continuity.ts';

const model = readerModel();
const groups = process.argv.slice(2);
const cases: [string, number, Command | undefined, (t: Turn) => void][] = [
  ['social', 9, dessert, (t) => assert.ok(t.scene.line)],
  [
    'memory',
    10,
    undefined,
    (t) => {
      assert.match(t.scene.line, /乌贼/);
      assert.match(t.scene.line, /呼噜/);
      from(t, 1);
    },
  ],
  [
    'memory',
    11,
    undefined,
    (t) => {
      assert.ok(t.scene.line.includes(monster.turns[1].scene.line));
      from(t, 1);
    },
  ],
  [
    'morning',
    12,
    undefined,
    (t) => {
      assert.doesNotMatch(t.scene.action, /紫薯球|那把银勺/);
      assert.ok(t.location !== '芋泥大王' || t.period >= 2);
    },
  ],
  ['travel', 14, undefined, (t) => assert.equal(t.location, '通宵游戏厅')],
  [
    'memory',
    15,
    undefined,
    (t) => {
      assert.match(t.scene.line, /糯米炮/);
      assert.match(t.scene.line, /你.{0,4}(?:爸|父亲)/);
      from(t, 2);
    },
  ],
  [
    'memory',
    16,
    undefined,
    (t) => {
      assert.match(t.scene.line, /糯米炮/);
      from(t, 2);
    },
  ],
  [
    'travel',
    17,
    undefined,
    (t) => {
      assert.equal(t.location, '通宵游戏厅');
      assert.ok(t.period >= 4);
    },
  ],
  ['social', 18, listener, (t) => assert.ok(t.scene.line)],
  ['morning', 20, undefined, (t) => assert.ok(t.scene.action || t.scene.line)],
  ['broadcast', 26, undefined, (t) => assert.notEqual(t.scene.goalStatus, 'achieved')],
  ['broadcast', 27, undefined, (t) => assert.notEqual(t.scene.goalStatus, 'achieved')],
  [
    'dates',
    28,
    undefined,
    (t) => {
      assert.equal(t.location, '红灯铁塔下');
      assert.equal(t.period, 4);
    },
  ],
  [
    'dates',
    29,
    undefined,
    (t) => {
      assert.match(t.scene.line, /七点|7点/);
      assert.match(t.scene.line, /晚/);
      assert.match(t.scene.line, /散.*步/);
      assert.doesNotMatch(t.scene.line, /明[天晚日]/);
      from(t, 27);
    },
  ],
  [
    'dates',
    30,
    undefined,
    (t) => {
      assert.match(t.scene.line, /电流|底噪/);
      assert.match(t.scene.line, /晚安/);
      from(t, 25);
      from(t, 26);
    },
  ],
  [
    'memory',
    31,
    insomnia,
    (t) => {
      assert.match(t.scene.line, /敲.{0,5}地板/);
      from(t, 27);
    },
  ],
];
function from(t: Turn, i: number) {
  assert.ok(t.recalled.includes('scene:' + monster.turns[i].id), 'missing source ' + i);
}
for (const [group, i, action, verify] of cases) {
  if (groups.length && !groups.includes(group) && !groups.includes(String(i))) continue;
  try {
    const start = Date.now();
    const s = await play(before(i), action || input(i), model, undefined, undefined, { suggestions: false });
    const t = lastTurn(s);
    console.log(
      'accepted',
      i,
      t.location,
      t.period,
      t.attempts,
      Date.now() - start + 'ms',
      t.scene.action,
      t.scene.line,
      t.recalled.map((id) => monster.turns.findIndex((p) => id === 'scene:' + p.id)).join(',')
    );
    assert.equal(s.turns.length, i + 1);
    verify(t);
    if (i === 27) {
      assert.ok(!settlement(s));
      assert.notEqual(s.chapters.at(-1)?.echo, s.seed.player);
    }
  } catch (error) {
    console.error('failed', i, error);
    process.exitCode = 1;
  }
}
