import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, fake, append, proposal, journal, uniqueScene } from './fixtures.ts';
import { startTomorrow } from '../story/commands.ts';
import { morningPlaces, reflect } from '../story/director.ts';
import { command, lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { rememberTurn } from '../story/memory.ts';
import { forkAt } from '../services/novelStore.ts';
import { restoreArchive, archiveText } from '../services/archive.ts';

function initial() {
  const s = fresh();
  append(s, command('begin'), proposal({ item: '', line: '晚安。', action: '她关上剧场的门。' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  return s;
}
const agent = (place = '厨房') =>
  fake((t) =>
    t.name === 'life'
      ? { ...journal, intent: '带表姐一起烤饼干', nextPlace: place }
      : t.name === 'scene'
        ? uniqueScene(2)
        : undefined
  );

test('a player can let a new day start with the companion’s plans, and keep the map on a fork', async () => {
  const s = initial();
  const c = startTomorrow(s, '  ');
  assert.ok(c.follow);
  const m = agent();
  const next = await play(s, c, m);
  assert.equal(next.location, '厨房');
  assert.equal(lastTurn(next).location, '厨房');
  assert.equal(next.plan.intent, '带表姐一起烤饼干');
  assert.equal(lastTurn(next).text, '');
  assert.equal(next.remote, false);
  assert.equal(m.requests.filter((t) => t.name === 'life').length, 1);
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'life')!.fields), /nextPlace/);
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'scene')!.data), /厨房/);
  assert.equal(await play(next, c, m), next);
  assert.equal(s.location, '前厅');
  const read = restoreArchive(archiveText(next));
  assert.equal(forkAt(read, lastTurn(s).id).location, '前厅');
  assert.equal(forkAt(read, lastTurn(next).id).location, '厨房');
});

test('directing tomorrow in prose or on the map takes priority over a generated suggestion', async () => {
  const s = initial();
  const own = startTomorrow(s, '我走到舞台。', '厨房');
  assert.ok(!own.follow);
  assert.equal((await play(s, own, agent())).location, '舞台');
  assert.equal((await play(s, startTomorrow(s, '', '排练室'), agent())).location, '排练室');
  assert.equal((await play(s, startTomorrow(s, '我推开门。'), agent())).location, s.location);
  assert.equal((await play(s, command('advance'), agent())).location, s.location);
  assert.equal((await play(s, startTomorrow(s, ''), agent('虚构的传送门'))).location, s.location);
  const m = agent();
  await assert.rejects(() => play(s, startTomorrow(s, '', '不存在的地方'), m), /地图/);
  assert.equal(m.requests.length, 0);
});

test('a known promise holds the meeting place, but not a cancelled one or a private site', async () => {
  const s = initial();
  const secret = '风琴工坊';
  s.places.push(secret);
  const source = lastTurn(s).id;
  s.threads.push({ text: '我答应明天在排练室等你。', day: 1, id: source, state: 'open', source });
  assert.deepEqual(morningPlaces(s)?.candidates, ['排练室']);
  assert.equal((await play(s, startTomorrow(s, ''), agent('排练室'))).location, '排练室');
  s.threads[0].state = 'cancelled';
  assert.ok(morningPlaces(s)?.candidates.includes('厨房'));
  const m = agent(secret);
  assert.equal((await play(s, startTomorrow(s, ''), m)).location, '前厅');
  for (const t of m.requests.filter((t) => t.name === 'life')) assert.ok(!JSON.stringify(t).includes(secret));
  s.remote = true;
  assert.equal(morningPlaces(s), undefined);
  assert.ok(!startTomorrow(s, '').follow);
  const far = fake((t) =>
    t.name === 'life'
      ? { ...journal, nextPlace: '厨房' }
      : t.name === 'scene'
        ? proposal({ action: '', line: '我上车了。', item: '' })
        : undefined
  );
  const next = await play(s, { ...command('advance'), follow: true }, far);
  assert.ok(next.remote);
  assert.equal(next.location, s.location);
  assert.ok(!JSON.stringify(far.requests.find((t) => t.name === 'life')!.fields).includes('nextPlace'));
});

test('a recurring interest is not repeated to the isolated diary writer after two rejections', async () => {
  const s = initial();
  s.day = 2;
  s.seed.persona = '喜欢俏皮话，收集摔跤比赛的旧海报。';
  s.book.interests = '业余摔跤迷。和邻居小满闹了一点别扭。';
  const same = '把旧海报重新贴上墙，小满陪我看了一场珍藏多年的摔跤比赛。';
  s.episodes.push({
    day: 1,
    id: 'self:1',
    owner: 'character',
    title: '旧海报',
    source: [],
    body: same,
    cues: ['小满'],
  });
  const different = '排队时忽然想把那句俏皮话憋回去。忍了一路，回家一张嘴，自己先笑得直不起腰。';
  const model = fake((t) =>
    t.name === 'life'
      ? { ...journal, index: '没讲完的笑话', personal: 'intent' in t.fields ? same : different }
      : undefined
  );
  const written = await reflect(model, s);
  const requests = model.requests.filter((t) => t.name === 'life');
  assert.equal(requests.length, 3);
  assert.match(JSON.stringify(requests[0].data), /业余摔跤迷/);
  assert.doesNotMatch(JSON.stringify(requests[2].data), /小满|摔跤|旧海报/);
  assert.match(JSON.stringify(requests[2].data), /俏皮话/);
  assert.equal(written.personal, different);
  assert.equal(s.book.interests, '业余摔跤迷。和邻居小满闹了一点别扭。');
});

test('following her agenda survives discarded diaries without inheriting a rejected plan', async () => {
  const s = initial();
  const model = fake((task) =>
    task.name === 'life'
      ? { ...journal, personal: '', intent: '要丢掉的计划', nextPlace: '厨房' }
      : task.name === 'itinerary'
        ? {
            intent: '给老朋友试唱',
            pressure: '朋友就要离开',
            friction: '她容易怯场',
            nextPlace: '排练室',
            nextTime: '薄暮',
          }
        : undefined
  );
  const day = await reflect(model, s, undefined, true);
  assert.equal(day.intent, '给老朋友试唱');
  assert.equal(day.personal, '');
  assert.equal(day.nextPlace, '排练室');
  assert.equal(day.nextTime, '薄暮');
  assert.equal(model.requests.filter((t) => t.name === 'itinerary').length, 1);
  assert.doesNotMatch(JSON.stringify(model.requests.at(-1)), /要丢掉的计划/);
  const explicit = await reflect(model, s);
  assert.equal(explicit.intent, s.goal);
  assert.equal(explicit.nextPlace, undefined);
  assert.equal(model.requests.filter((t) => t.name === 'itinerary').length, 1);
});
