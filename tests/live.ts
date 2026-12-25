/**
 * Integration exercise with real generated prose. Run separately from unit tests.
 * No API keys are read, no remote services are contacted.
 */
import assert from 'node:assert/strict';
import { createModel, localDefaults } from '../story/model.ts';
import { createBook } from '../story/director.ts';
import { newSave, play } from '../story/engine.ts';
import { command, emptySeed, lastTurn, type Kind } from '../story/types.ts';

const seed = {
  ...emptySeed(),
  player: '陆一',
  name: '千粒',
  job: '月球地下车站修表匠',
  world: '月海下的居住城。只是普通人的日常，没有阴谋、时空穿越或魔法。',
  rules: '月面辐射太高，所有人都住在地下，不可以到地表。',
  desire: '修好一只走得过快的怀表',
  persona: '喜欢俏皮话，爱惜旧东西。信奉能修则修，不到最后不换件。',
  interests: '业余摔跤迷。和曾经一起看比赛的邻居小满闹了一点别扭。',
  playerRole: '车站的夜班值守员',
};
const source = createModel(localDefaults);
const model: typeof source = {
  label: source.label,
  async ask(task, signal) {
    const info = task.data as Record<string, unknown>;
    if (process.env.STORY_TRACE && (info.草稿作废原因 || info.改稿要求))
      console.log('revision', info.草稿作废原因 || info.改稿要求);
    const result = await source.ask(task, signal);
    if (process.env.STORY_TRACE) console.log(task.name, JSON.stringify(result));
    return result;
  },
};
const book = await createBook(model, seed);
console.log(JSON.stringify(book));
assert.equal(book.name, seed.name);
assert.equal(book.goal, seed.desire);
let s = newSave(seed, book);
async function go(kind: Kind, text = '', destination?: string) {
  const c = { ...command(kind, text), destination };
  const before = Date.now();
  const next = await play(s, c, model);
  const t = lastTurn(next);
  console.log(
    'D' + next.day,
    t.kind,
    t.location,
    ((Date.now() - before) / 1000).toFixed(1) + 's',
    t.attempts,
    t.recalled
  );
  console.log(
    text,
    t.scene.action,
    t.scene.line,
    '→',
    t.scene.goalStatus,
    t.scene.change,
    '索引',
    t.scene.anchors
  );
  assert.equal(next.turns.length, s.turns.length + 1);
  assert.equal(await play(next, c, model), next);
  s = JSON.parse(JSON.stringify(next));
}
await go('begin');
await go('talk', '我车站柜子上有个旧贴纸，画着一颗蓝色花生。它叫海米，我妹画的，记得别撕。');
assert.doesNotMatch(lastTurn(s).scene.action, /你递|从你手中|接过.*贴纸|撕下.*贴纸|桌角.*贴纸|盖在.*贴纸/);
await go('advance');
await go('move', '出发', book.places[1]);
await go('talk', '先不弄表了。你有没有什么特别舍不得扔的东西？');
await go('advance');
await go('quiet');
await go('leave', '我要值夜班了，我们先各忙各的。');
await go('advance');
await go('meet', '我回来了。', book.places[2]);
await go('talk', '我柜门上那个蓝色花生贴纸，名字是什么来着，谁画的？');
const answer = lastTurn(s).scene.line;
await go('advance');
await go('talk', '你上次说过了，不要再解释这个场景了，试试另外一条路。');
await go('advance');
await go('act');
await go('advance');
await go('resolve', '我不替你下决定。按照你真正想要的来。');
assert.equal(s.day, 7);
assert.equal(s.chapters.length, 1);
assert.equal(s.episodes.filter((e) => e.id.startsWith('self:')).length, 6);
assert.equal(s.episodes.filter((e) => e.id.startsWith('day:')).length, 7);
const decisions = s.turns.filter((t) =>
  ['achieved', 'released', 'deferred'].includes(t.scene.goalStatus || '')
);
assert.ok(decisions.length <= 1);
for (const t of decisions)
  assert.ok(t.scene.goalProof && [t.scene.line, t.scene.action].some((x) => x.includes(t.scene.goalProof!)));
assert.equal(book.interests, seed.interests);
console.log(s.chapters[0]);
await go('continue');
assert.equal(s.day, 8);
assert.equal(s.goal, s.chapters[0].nextGoal);
assert.match(answer, /海米/);
assert.match(answer, /妹/);
assert.doesNotMatch(answer, /闺女|女儿/);
console.log('Completed one week and started the next one.');
