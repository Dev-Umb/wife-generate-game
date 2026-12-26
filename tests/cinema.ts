/** Independent live regressions. Use the same reader model options as test:dragon. */
import assert from 'node:assert/strict';
import { play } from '../story/engine.ts';
import { playerInput, startTomorrow } from '../story/commands.ts';
import { lastTurn } from '../story/types.ts';
import { readerModel } from './reader-model.ts';
import { replay, scene, through } from './cinema-session.ts';

const checks: [number, number[], RegExp[]][] = [
  [4, [2], [/[六6]排.{0,3}(?:正中|中间)/]],
  [15, [2], [/薯条大臣/, /弟/]],
  [17, [1], [/还/, /窗台|空汽水瓶|瓶子还你|还清/]],
  [21, [11], [/早起|天天/, /敲.{0,4}[两二2]下/, /窗/]],
  [33, [8], [/开场/, /暗灯|灯.{0,2}暗/]],
  [34, [16, 15], [/退潮青梅/]],
  [35, [16, 15], [/退潮青梅/]],
];
const apart = process.argv.length === 3 && process.argv[2] === 'apart';
const filters = process.argv.slice(2).map(Number);
assert.ok(
  apart || filters.every((n) => checks.some(([num]) => num === n)),
  '支持第 ' + checks.map(([num]) => num).join('、') + ' 幕，另有失约分支 apart'
);
const model = readerModel();
if (apart) {
  // Different choice, same tickets. No assertion about whether she
  // chooses to go alone, just what could have happened at that time.
  const s = through(6);
  const call = startTomorrow(
    s,
    '傍晚，我在店里找水管钳，给许汐发消息：“对不起，店里漏水，今晚我过不去了。你说的那一下暗灯，我只能留着下回看了。别等我。”',
    '汽水铺的小窗'
  );
  const dusk = await play(s, call, model, undefined, undefined, { suggestions: false });
  const before = lastTurn(dusk);
  console.log('薄暮', before.scene.line, before.scene.goalStatus);
  assert.equal(before.period, 3);
  assert.equal(before.remote, true);
  assert.equal(before.scene.action, '');
  assert.notEqual(before.scene.goalStatus, 'achieved');
  assert.doesNotMatch(before.text + before.scene.line, /水管钳/);
  const reply = playerInput(dusk, '深夜，我擦干手，给许汐发消息：“店门总算关上了。你今晚过得怎么样？”');
  const after = lastTurn(await play(dusk, reply, model, undefined, undefined, { suggestions: false }));
  console.log('深夜', after.scene.line, after.scene.goalStatus);
  assert.equal(after.period, 5);
  assert.equal(after.remote, true);
  assert.equal(after.scene.action, '');
  assert.notEqual(after.scene.line, before.scene.line);
  assert.doesNotMatch(after.text + after.scene.line, /水管钳|你陪我看|我们俩一起看完/);
}
for (const [n, source, words] of checks) {
  if (apart || (filters.length && !filters.includes(n))) continue;
  const { s, choice } = replay(n);
  const started = Date.now();
  const result = await play(s, choice, model, undefined, undefined, { suggestions: false });
  const t = lastTurn(result);
  console.log('第', n, '幕', Date.now() - started, 'ms', t.scene.line);
  assert.deepEqual(t.recalled, source.map(scene));
  for (const word of words) assert.match(t.scene.line, word);
  if (n === 4) assert.equal(t.period, 2);
  if (n === 17) assert.doesNotMatch(t.scene.line, /没还|回头还|玻璃珠|还欠/);
  if (n >= 34) assert.doesNotMatch(t.scene.line, /薯条大臣|汽水瓶|欠/);
}
