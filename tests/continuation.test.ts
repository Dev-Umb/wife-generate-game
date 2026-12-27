import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { openingWish, conclude } from '../story/director.ts';
import { chapterSources } from '../story/memory.ts';
import { fake } from './fixtures.ts';

const story = readFileSync(
  new URL('../docs/review/long-legged-fish.afterseven.json', import.meta.url),
  'utf8'
);
function closed() {
  const s = restoreArchive(story);
  return forkAt(s, s.turns.at(-2)!.id);
}
const invitation = { activity: '旧物集', pursuit: '自己在旧物集挑一件能送给老孔的礼物' };
test('a routine invitation can lead to a wish she can pursue even when the player declines', async () => {
  const s = closed();
  const raw = archiveText(s);
  const team = fake(({ name }) =>
    name === 'sequel_review' ? { source: '0', quote: '', invitation } : undefined
  );
  team.splitDirection = true;
  const goal = await openingWish(team, s);
  assert.ok(goal.nextGoal.startsWith(s.chapters[0].nextGoal));
  assert.match(goal.nextGoal, /自己在旧物集挑/);
  assert.deepEqual(goal.conflictSource, s.chapters[0].conflictSource);
  assert.equal(goal.nextConflict, s.chapters[0].nextConflict);
  assert.equal(archiveText(s), raw);
  assert.deepEqual(
    team.requests.map((t) => t.name),
    ['sequel_review', 'sequel_review']
  );
  assert.match(JSON.stringify(team.requests[0].fields), /invitation/);
  assert.doesNotMatch(JSON.stringify(team.requests[1].fields), /invitation/);
});
test('decline inventions, coerced participation, unrelated activities and new world violations', async () => {
  const s = closed();
  s.seed.limits = '不含吸烟';
  for (const bad of [
    { activity: '夜市', pursuit: '自己在夜市学一支舞' },
    { activity: '旧物集', pursuit: '自己在码头学一支舞' },
    { activity: '旧物集', pursuit: '自己在旧物集让陆禾帮忙' },
    { activity: '旧物集', pursuit: '自己和他一起去旧物集挑盆景' },
    { activity: '旧物集', pursuit: '自己在旧物集吸烟' },
    { activity: '旧物集', pursuit: '自己逛旧物集' },
    { activity: '旧物集', pursuit: '自己在旧物集邀请老孔' },
  ]) {
    const team = fake(() => ({ source: '0', quote: '', invitation: bad }));
    team.splitDirection = true;
    assert.equal((await openingWish(team, s)).nextGoal, s.chapters[0].nextGoal, bad.pursuit);
    assert.equal(team.requests.length, 1);
  }
});
test('an apology, a confession and an existing promise require no extra quest', async () => {
  const s = closed();
  for (const line of [
    '我想约陆禾出来，向他道歉。',
    '我想邀请陆禾上台，当着他的面告白。',
    '我想兑现去年答应一道去旧物集的约定。',
    '我想自己去旧物集摆摊。',
  ]) {
    s.chapters[0].nextGoal = line;
    const team = fake(() => ({ source: '0', quote: '', invitation }));
    team.splitDirection = true;
    assert.equal((await openingWish(team, s)).nextGoal, line);
    assert.doesNotMatch(JSON.stringify(team.requests[0].fields), /invitation/);
    assert.equal(team.requests.length, 1);
  }
});
test('a repeated optional extension cannot invalidate an otherwise playable wish', async () => {
  const s = closed();
  const team = fake(({ data }) => {
    const entries = (data as { 本周公开原文: { 编号: string; 主角说: string }[] }).本周公开原文;
    const t = entries.at(-1)!;
    return team.requests.length === 1
      ? { source: '0', quote: '', invitation }
      : { source: t.编号, quote: t.主角说 };
  });
  team.splitDirection = true;
  assert.equal((await openingWish(team, s)).nextGoal, s.chapters[0].nextGoal);
  assert.equal(team.requests.length, 2);
});
test('breakfast with a third person cannot appear as a change between the two protagonists', async () => {
  const s = closed();
  const original = s.chapters.pop()!;
  const team = fake(({ name }) =>
    name === 'chapter' ? { ...original, bond: { first: '1', last: '4' } } : undefined
  );
  const result = await conclude(team, s);
  const data = team.requests.find((t) => t.name === 'chapter')!.data as {
    两人相处的原文按编号和日期排列: string[][];
  };
  const moments = JSON.stringify(data.两人相处的原文按编号和日期排列);
  assert.doesNotMatch(moments, /教我一手|学唱老歌/);
  assert.match(moments, /直接坐我对面/);
  assert.match(moments, /老孔刚走/);
  assert.deepEqual(result.bond, original.bond);
  const third = s.turns[13];
  const stale = { ...original, bond: { text: '「' + third.scene.line + '」', source: [third.id] } };
  s.chapters.push(stale);
  const old = restoreArchive(archiveText(s));
  assert.equal(chapterSources(old, old.chapters[0]).bond, undefined);
});
