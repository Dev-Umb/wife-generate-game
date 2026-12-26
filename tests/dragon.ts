/** Rewind the illustrated book before each player decision. Only a
 * chronological prefix is provided to the model. Run separately from CI. */
import assert from 'node:assert/strict';
import { before, input, nickname, request, confession } from './dragon-session.ts';
import { readerModel } from './reader-model.ts';
import { play } from '../story/engine.ts';
import { lastTurn, type Command, type Turn } from '../story/types.ts';
import { privateTurn } from '../story/memory.ts';

const base = readerModel();
const filters = process.argv.slice(2);
const incidents: [string, number, Command | undefined, (t: Turn) => void][] = [
  [
    'route',
    7,
    undefined,
    (t) => {
      assert.equal(t.location, '云尾桥');
      assert.equal(t.period, 3);
      assert.ok(t.text.includes('灯'));
    },
  ],
  [
    'route',
    22,
    undefined,
    (t) => {
      assert.equal(t.location, '窄门照相馆');
      assert.equal(t.period, 4);
      assert.ok(!t.remote);
    },
  ],
  ['route', 38, undefined, (t) => assert.equal(t.location, '白花集市')],
  ['route', 39, undefined, (t) => assert.doesNotMatch(t.scene.action, /活动已结束/)],
  [
    'privacy',
    19,
    undefined,
    (t) => {
      assert.match(t.scene.line, /眨眼大王/);
      assert.match(t.scene.line, /外婆/);
      assert.doesNotMatch(t.scene.line, /不笑税务官/);
    },
  ],
  ['privacy', 32, nickname, (t) => assert.doesNotMatch(t.scene.line, /不笑税务官/)],
  ...[34, 42, 43].map((i): [string, number, Command | undefined, (t: Turn) => void] => [
    'memory',
    i,
    i === 34 ? nickname : undefined,
    (t) => {
      assert.match(t.scene.line, /不笑税务官/);
      assert.deepEqual(
        t.recalled,
        [32, 33].map((k) => 'scene:' + before(i).turns[k].id)
      );
    },
  ]),
  ['voice', 11, request, (t) => assert.match(t.scene.action, /白芷.{0,56}[「“]/)],
  ...[16, 26, 27].map((i): [string, number, Command | undefined, (t: Turn) => void] => [
    'voice',
    i,
    undefined,
    (t) => {
      assert.ok(privateTurn(t));
      assert.match(t.scene.action, i === 16 ? /金栗.{0,56}[「“]/ : /白芷.{0,56}[「“]/);
    },
  ]),
  ['morning', 3, undefined, (t) => assert.ok(!['白花集市', '云尾桥'].includes(t.location))],
  ...[9, 25, 30, 36].map((i): [string, number, Command | undefined, (t: Turn) => void] => [
    'morning',
    i,
    undefined,
    (t) => {
      assert.doesNotMatch(t.location, /[。！]/);
      assert.doesNotMatch(
        t.scene.action + t.scene.line,
        /(递交|提交|递上|拍在|填写|收起).{0,18}(?:请假|假条)|(?:假条|申请).{0,12}(拍在|递给|交给)|请批准|我想请假|批准.{0,4}申请|调休单|批条盖了章|(?:桥长|白芷).{0,8}(?:批了|准了|批准)/
      );
    },
  ]),
  [
    'ending',
    40,
    confession,
    (t) => {
      assert.equal(t.kind, 'resolve');
      assert.ok(t.scene.line);
    },
  ],
  [
    'ending',
    40,
    undefined,
    (t) => {
      assert.equal(t.kind, 'resolve');
      assert.ok(t.scene.line);
    },
  ],
];
let count = 0;
for (const [section, i, action, check] of incidents) {
  if (filters.length && !filters.includes(section) && !filters.includes(String(i))) continue;
  const s = before(i),
    c = action || input(i);
  const at = Date.now();
  try {
    const model: typeof base = {
      ...base,
      async ask(task, signal) {
        if (i === 32) assert.doesNotMatch(JSON.stringify(task.data), /不笑税务官/);
        if (i === 19) assert.doesNotMatch(JSON.stringify(task.data), /不笑税务官/);
        return base.ask(task, signal);
      },
    };
    const next = await play(s, c, model);
    const t = lastTurn(next);
    console.log(
      'accepted',
      i,
      t.day,
      t.period,
      t.location,
      t.attempts,
      Date.now() - at + 'ms',
      t.scene.action,
      t.scene.line
    );
    assert.equal(next.turns.length, i + 1);
    check(t);
    if (i === 40) assert.equal(next.chapters.length, 1);
    count++;
  } catch (e) {
    console.error('failed', i, e);
    process.exitCode = 1;
  }
}
if (!count) process.exitCode = 1;
console.log('passed', count);
