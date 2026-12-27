import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as calendar from '../story/meetings.ts';
import { command, lastTurn, type Save } from '../story/types.ts';
import { fake, append, fresh, proposal, uniqueScene } from './fixtures.ts';
import { rememberTurn } from '../story/memory.ts';
import { play, sceneTask } from '../story/engine.ts';
import { reflect } from '../story/director.ts';
import { agreements } from '../story/timeline.ts';

const cinema = '露天电影院';
function add(s: Save, text: string, line: string) {
  append(s, command('talk', text), proposal({ action: s.remote ? '' : '她擦掉粉笔字。', line, item: '' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
}
function promised() {
  const s = fresh();
  s.places.push(cinema);
  s.day = 2;
  const words = '明天晚上七点在露天电影院见，一起看场电影。';
  add(s, words, '好啊，一言为定。');
  const id = lastTurn(s).id;
  s.threads.push({ id, source: id, day: s.day, state: 'open', text: words });
  s.day = 3;
  return s;
}
function away() {
  const s = promised();
  s.remote = true;
  s.location = '厨房';
  s.period = 4;
  add(s, '我在厨房悄悄做海盐蛋糕。', '');
  return s;
}
test('arriving one period early, on time or later does not imply absence', () => {
  for (const period of [3, 4, 5]) {
    const s = promised();
    s.location = cinema;
    s.period = period;
    add(s, '', '嗨。');
    assert.equal(calendar.missedMeeting(s, 3), undefined);
  }
});
test('a cancellation the previous night releases both parties', () => {
  const s = promised();
  s.day = 2;
  add(s, '明天的约会取消吧。', '好。');
  s.day = 3;
  assert.equal(calendar.missedMeeting(s, 3), undefined);
});
test('a sent message, including a same-day cancellation, counts as contact', () => {
  for (const line of ['我不去了，不用等我。', '东西在门口，记得取。']) {
    const s = away();
    add(s, line, '收到。');
    assert.equal(calendar.missedMeeting(s, 3), undefined);
  }
});
test('meeting elsewhere is a changed arrangement, even when a later scene is private', () => {
  const s = promised();
  s.location = '厨房';
  add(s, '见到你真好。', '想吃点什么？');
  s.remote = true;
  add(s, '我一个人回家。', '');
  assert.equal(calendar.missedMeeting(s, 3), undefined);
  s.episodes.find((e) => e.source.includes(s.turns[1].id))!.suppressed = true;
  assert.equal(calendar.missedMeeting(s, 3), undefined, 'forgetting contact cannot fabricate a no-show');
});
test('silent absence depends on the visible agreement, never on private whereabouts', () => {
  const s = away();
  const event = calendar.missedMeeting(s, 3);
  assert.equal(event?.place, cinema);
  assert.equal(event?.source, s.turns[0].id);
  assert.equal(event?.time, '今晚七点');
  assert.doesNotMatch(JSON.stringify(event), /厨房|海盐蛋糕/);
  assert.equal(calendar.missedMeeting(s, 4), undefined);
  s.episodes.find((e) => e.source.includes(s.turns[0].id))!.suppressed = true;
  assert.equal(calendar.missedMeeting(s, 3), undefined);
});
test('a morning agreement for tonight does not prove attendance at the evening meeting', () => {
  const s = promised();
  const t = s.turns[0];
  t.text = '今晚七点在露天电影院见。';
  t.day = 3;
  t.period = 0;
  s.episodes.find((e) => e.source.includes(t.id))!.day = 3;
  s.threads = [];
  assert.equal(calendar.missedMeeting(s, 3)?.place, cinema);
});
test('the diary and exactly one new opening can react without assigning fault or reading a private trip', async () => {
  const s = away();
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({ ...uniqueScene(4), action: '', line: '我把电影票折成纸鹤了。' })
      : undefined
  );
  const next = await play(s, command('advance'), m);
  const input = (name: string) => JSON.stringify(m.requests.find((t) => t.name === name)!.data);
  assert.match(input('life'), /没见到|没碰上/);
  assert.match(input('scene'), /昨晚七点/);
  assert.match(input('scene'), /没收到留言/);
  assert.match(input('scene'), /不.*编.*理由/);
  assert.match(input('scene'), /施压/);
  assert.doesNotMatch(input('scene') + input('life'), /海盐蛋糕/);
  assert.deepEqual(agreements(next), []);
  const later = fake((t) =>
    t.name === 'scene' ? proposal({ ...uniqueScene(6), action: '', line: '我还得去接舅妈。' }) : undefined
  );
  await play(next, command('talk', '你接着说。'), later);
  await play(next, command('advance'), later);
  for (const t of later.requests) assert.doesNotMatch(JSON.stringify(t.data), /没收到留言/);
  s.episodes.find((e) => e.source.includes(s.turns[0].id))!.suppressed = true;
  const forget = fake();
  await reflect(forget, s);
  assert.doesNotMatch(JSON.stringify(forget.requests), /没收到留言/);
});
test('split planning and private writing both see the outcome without accessing solo actions', async () => {
  const s = away();
  const m = fake((t) =>
    t.name === 'itinerary'
      ? { intent: '练习', friction: '舞台在维修', pressure: '临近闭馆', nextTime: '午前' }
      : undefined
  );
  m.splitDirection = true;
  await reflect(m, s);
  for (const name of ['itinerary', 'life']) {
    const data = JSON.stringify(m.requests.find((t) => t.name === name)!.data);
    assert.match(data, /没碰上|没见到/, name);
    assert.doesNotMatch(data, /海盐蛋糕/);
  }
});
test('only a specific later question reopens the evidence of a missed date', () => {
  const s = away();
  s.day = 5;
  const ask = (text: string) => JSON.stringify(sceneTask(s, command('talk', text)).task.data);
  assert.match(ask('前天的约会我们碰上了吗？'), /第3天.*七点.*没收到留言/);
  assert.doesNotMatch(ask('前天的约会不要再提了，换个话题吧。'), /没收到留言/);
  assert.doesNotMatch(ask('昨天的约会我们碰上了吗？'), /没收到留言/);
  s.episodes.find((e) => e.source.includes(s.turns[0].id))!.suppressed = true;
  assert.doesNotMatch(ask('前天的约会我们碰上了吗？'), /没收到留言/);
});
test('a nickname for a place cannot disclose a private player-only map discovery', () => {
  const s = fresh();
  s.remote = true;
  s.location = '星屿的海滩';
  s.places.push(s.location);
  add(s, '我一个人散步。', '');
  add(s, '明天晚上七点在海滩见。', '没问题。');
  s.day = 2;
  assert.equal(calendar.todaysMeeting(s), undefined);
});
