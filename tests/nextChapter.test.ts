import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapter, fake, fresh, append, proposal } from './fixtures.ts';
import { openingWish } from '../story/director.ts';
import { repeatedGoal, sequelEvidence } from '../story/nextChapter.ts';
import { rememberTurn } from '../story/memory.ts';
import { command, lastTurn } from '../story/types.ts';

const confessed = '我真怕小鹅，你别哄。';
const freshGoal = '我想给下周的牌局设计一套新的规则。';
function completed() {
  const s = fresh();
  s.day = 7;
  append(s, command('talk', '我怕坐船。'), proposal({ line: confessed }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  append(s, command('resolve'), proposal({ line: '平时出门散步也牵你。' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  s.chapters.push({ ...chapter, week: 1, nextGoal: '我想亲口告诉他我怕小鹅。' });
  return s;
}

test('a completed step can be in a spoken line before the last action of the week', async () => {
  const s = completed();
  const prior = structuredClone(s);
  const first = s.chapters[0].nextGoal;
  const team = fake((t) => {
    if (t.name === 'sequel_review') {
      const goal = (t.data as { 候选新心愿: string }).候选新心愿;
      const evidence = sequelEvidence(s, goal);
      assert.ok(!JSON.stringify(t.data).includes('我怕坐船'));
      return goal === first
        ? { source: evidence.find((e) => e.主角说 === confessed)!.编号, quote: '我真怕小鹅' }
        : { source: '0', quote: '' };
    }
    if (t.name === 'new_goal') {
      assert.match(JSON.stringify(t.data), /已经做过.*我真怕小鹅/);
      return { nextTitle: '新牌规', nextGoal: freshGoal };
    }
  });
  team.splitDirection = true;
  assert.deepEqual(await openingWish(team, s), { nextGoal: freshGoal, nextTitle: '新牌规' });
  assert.deepEqual(
    team.requests.map((t) => t.name),
    ['sequel_review', 'new_goal', 'sequel_review']
  );
  assert.deepEqual(s, prior);
});

test('no player claim, hidden source, ambiguous citation or imagined text may overturn the goal', async () => {
  const s = completed();
  const first = s.chapters[0].nextGoal;
  for (const quote of ['我怕坐船', '怕', '我怕每一只小鹅。']) {
    const m = fake(() => ({ source: '1', quote }));
    assert.equal(await repeatedGoal(m, s, first), undefined);
  }
  s.episodes.find((e) => e.id === 'scene:' + s.turns.at(-2)!.id)!.suppressed = true;
  assert.doesNotMatch(JSON.stringify(sequelEvidence(s, first)), /我真怕小鹅/);
  const team = fake(() => ({ source: '1', quote: confessed }));
  team.splitDirection = true;
  assert.equal((await openingWish(team, s)).nextGoal, first);
  assert.equal(team.requests.length, 1);
});

test('a repeated replacement stops before dawn and never changes the closed chapter', async () => {
  const s = completed();
  const prior = structuredClone(s);
  const team = fake((t) =>
    t.name === 'sequel_review'
      ? { source: sequelEvidence(s, freshGoal).find((e) => e.主角说 === confessed)!.编号, quote: confessed }
      : { nextTitle: '还怕', nextGoal: '我想亲口公开自己害怕小鹅。' }
  );
  team.splitDirection = true;
  await assert.rejects(openingWish(team, s), /重复旧事/);
  assert.deepEqual(s, prior);
});

test('the director can take a distinct second path without drafting the week again', async () => {
  const s = completed();
  const team = fake((t) => {
    if (t.name === 'new_goal')
      return {
        nextGoal: s.chapters[0].nextGoal,
        nextTitle: '绕回原处',
        alternate: freshGoal,
        alternateTitle: '改规则',
      };
    if (t.name === 'sequel_review') {
      const goal = (t.data as { 候选新心愿: string }).候选新心愿;
      return goal === freshGoal
        ? { source: '0', quote: '' }
        : { source: sequelEvidence(s, goal).find((e) => e.主角说 === confessed)!.编号, quote: confessed };
    }
  });
  team.splitDirection = true;
  assert.deepEqual(await openingWish(team, s), { nextGoal: freshGoal, nextTitle: '改规则' });
  assert.equal(team.requests.filter((t) => t.name === 'new_goal').length, 1);
});
