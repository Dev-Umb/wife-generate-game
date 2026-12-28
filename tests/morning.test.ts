import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, fake, append, proposal, journal, uniqueScene } from './fixtures.ts';
import { startTomorrow } from '../story/commands.ts';
import { morningPlaces, reflect } from '../story/director.ts';
import { command, lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { availableMemories, rememberTurn } from '../story/memory.ts';
import { forkAt } from '../services/novelStore.ts';
import { restoreArchive, archiveText } from '../services/archive.ts';
import { dayLook, outfitKey, stagePortrait, artist, artistFaces } from '../services/illustration.ts';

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

test('the day outfit has its own expressions and cannot leak to next week or a fork before that day', async () => {
  const s = initial();
  const next = await play(s, startTomorrow(s, ''), agent());
  next.portrait = artist;
  next.frames[outfitKey(2)] = artistFaces.shy!;
  next.frames[outfitKey(2, 'firm')] = artistFaces.surprised!;
  const back = restoreArchive(archiveText(next));
  assert.equal(dayLook(back, 2).faces.firm, artistFaces.surprised);
  assert.equal(stagePortrait(back, 1, 'glad'), artistFaces.glad);
  assert.equal(stagePortrait(back, 2, 'glad'), artistFaces.shy);
  assert.equal(stagePortrait(back, 2, 'firm'), artistFaces.surprised);
  assert.equal(stagePortrait(back, 9, 'glad'), artistFaces.glad);
  const earlier = forkAt(back, lastTurn(s).id);
  assert.deepEqual(dayLook(earlier, 2), { day: 2, portrait: '', faces: {} });
  assert.equal(stagePortrait(forkAt(back, lastTurn(next).id), 2, 'firm'), artistFaces.surprised);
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

test('a travel command in tomorrow’s input navigates before the scene and honors world closures', async () => {
  const s = initial();
  const trip = startTomorrow(s, '/去 排练室｜我替她扶住门。', '厨房');
  assert.equal(trip.kind, 'advance');
  assert.equal(trip.destination, '排练室');
  assert.equal(trip.text, '我替她扶住门。');
  assert.ok(!trip.follow);
  const next = await play(s, trip, agent());
  assert.equal(next.day, 2);
  assert.equal(lastTurn(next).location, '排练室');
  assert.equal(lastTurn(next).text, '我替她扶住门。');
  assert.equal(startTomorrow(s, '／go 舞台').destination, '舞台');
  assert.equal(startTomorrow(s, '“/去 舞台”').destination, undefined);
  const m = agent();
  await assert.rejects(play(s, startTomorrow(s, '/去 远方｜敲门'), m), /地图/);
  assert.equal(m.requests.length, 0);
  s.seed.rules = '夜晚排练室关闭。';
  await assert.rejects(play(s, startTomorrow(s, '/去 排练室｜夜晚，我替她扶住门。'), m), /此时不能前往/);
  assert.equal(s.day, 1);
});

test('reuniting in place gives a new invitation a response before pursuing the daily goal', async () => {
  const s = initial();
  s.remote = true;
  const note = '换你给我画个肖像，怎么样？';
  const c = startTomorrow(s, '上午九点，我在这里和' + s.book.name + '碰头。“' + note + '”');
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({ action: '她抄起炭笔。', line: '可以，别动。' })
      : t.name === 'invitation'
        ? { subject: note, response: 'accept' }
        : undefined
  );
  const next = await play(s, c, m);
  assert.ok(!next.remote);
  assert.equal(next.location, s.location);
  assert.ok(!m.requests.some((t) => t.name === 'decision'));
  const scene = m.requests.find((t) => t.name === 'scene')!;
  assert.ok(JSON.stringify(scene.data).includes('眼前等你表态的邀约'));
  assert.ok(m.requests.some((t) => t.name === 'invitation'));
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

test('split direction keeps a single plan through diary rewrites and honors player-selected locations', async () => {
  const s = initial();
  let tries = 0;
  const plan = {
    intent: '当面问表姐愿不愿意合唱',
    friction: '刚刚闹过别扭',
    pressure: '表姐要出发了',
    nextTime: '薄暮',
    nextPlace: '排练室',
  };
  const m = fake((t) =>
    t.name === 'itinerary'
      ? plan
      : t.name === 'life'
        ? {
            ...journal,
            personal: ++tries === 1 ? '' : '我这回没说上次那个笑话，结果自己先憋得满脸通红。',
            intent: '作废的安排',
            nextPlace: '厨房',
          }
        : undefined
  );
  m.splitDirection = true;
  const stages: string[] = [];
  const day = await reflect(m, s, undefined, true, (stage) => stages.push(stage));
  assert.deepEqual(stages, [
    '写下今天的私记，安排明天的行程…',
    '重新整理这一天的私记…',
    '核对日记与世界规则…',
  ]);
  assert.equal(day.intent, plan.intent);
  assert.equal(day.nextPlace, plan.nextPlace);
  assert.equal(day.nextTime, plan.nextTime);
  assert.match(day.personal, /笑话/);
  assert.equal(m.requests.filter((t) => t.name === 'itinerary').length, 1);
  assert.equal(tries, 2);
  for (const t of m.requests.filter((t) => t.name === 'life')) {
    assert.deepEqual(Object.keys(t.fields).sort(), ['index', 'keys', 'personal']);
    assert.doesNotMatch(JSON.stringify(t.data), /要出发了|作废的安排|当面问表姐/);
  }
  const player = await reflect(m, s);
  assert.equal(player.nextPlace, undefined);
  assert.equal(player.intent, plan.intent);
  const explicit = m.requests.filter((t) => t.name === 'itinerary');
  assert.equal(explicit.length, 2);
  assert.ok(!('nextPlace' in explicit[1].fields));
});

test('a private reflection can start with her own words without borrowing the player’s notes or another voice', async () => {
  const s = initial();
  const line = '再说我也不爱热闹。';
  const memento = s.episodes.find((e) => e.id === 'scene:' + s.turns[0].id)!;
  s.turns[0].scene.line = line;
  append(s, command('talk', '那只猫还记得叫什么吗？'), proposal({ line: '你叫它枇杷大人。', action: '' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  append(
    s,
    command('talk', '头一天借的伞，我到底还没还你？'),
    proposal({ line: '说不上来，油纸伞没印象。' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  append(
    s,
    command('talk', '第一天我说要来，你怎么回我的？'),
    proposal({ line: '连地方都不知道，这我可答不上来。', action: '' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  append(s, command('talk', '我来迟了。'), proposal({ line: '我偷偷去学了滑冰。' }));
  s.episodes.push({ ...rememberTurn(lastTurn(s)), suppressed: true });
  s.episodes.push({
    id: 'mine',
    day: 1,
    title: '私人',
    cues: [],
    body: '家里的铜钥匙',
    owner: 'player',
    source: [],
  });
  const m = fake((t) =>
    t.name === 'itinerary'
      ? journal
      : t.name === 'scene' || t.name === 'scene_index'
        ? uniqueScene(2)
        : undefined
  );
  m.splitDirection = true;
  const next = await play(s, startTomorrow(s, '', '厨房'), m, undefined, undefined, { suggestions: false });
  const material = JSON.stringify(m.requests.find((t) => t.name === 'life')!.data);
  assert.ok(material.includes(line));
  assert.doesNotMatch(material, /枇杷大人|偷偷去学|铜钥匙|我来迟了|油纸伞|这我可答不上来/);
  const save = restoreArchive(archiveText(next));
  const entry = save.episodes.find((e) => e.id === 'self:1')!;
  assert.equal(entry.inspiredBy, memento.id);
  assert.equal(availableMemories(save, 'diary').resolve(entry.id)?.original, journal.personal);
  assert.equal(availableMemories(save, 'shared').resolve(entry.id), undefined);
  assert.equal(availableMemories(forkAt(save, s.turns[0].id)).resolve(entry.id), undefined);
  const child = { ...entry, id: 'self:2', day: 2, inspiredBy: entry.id };
  save.episodes.push(child);
  assert.ok(availableMemories(save).resolve(child.id));
  save.episodes.find((e) => e.id === memento.id)!.suppressed = true;
  assert.equal(availableMemories(save).resolve(entry.id), undefined);
  assert.equal(availableMemories(save, 'diary').resolve(child.id), undefined);
  assert.equal(entry.body, journal.personal);
  for (const id of ['mine', 'self:2', 'missing', 'self:1']) {
    entry.inspiredBy = id;
    assert.equal(availableMemories(save).resolve(entry.id), undefined);
    assert.throws(() => restoreArchive(archiveText(save)));
  }
});

test('a discarded diary echo cannot establish a source link or feed the next draft', async () => {
  const s = initial();
  const line = '下次我自己演树。';
  s.turns[0].scene.line = line;
  let count = 0;
  const m = fake((t) =>
    t.name === 'itinerary'
      ? journal
      : t.name === 'life' && count++ === 0
        ? { ...journal, personal: '我说了。' + line }
        : undefined
  );
  m.splitDirection = true;
  const result = await reflect(m, s);
  assert.equal(result.personal, journal.personal);
  assert.equal(result.inspiredBy, undefined);
  const requests = m.requests.filter((t) => t.name === 'life');
  assert.equal(requests.length, 2);
  assert.ok(!JSON.stringify(requests[1].data).includes(line));
});

test('a short first-person arrival honours a single agreed time and place, even when the character chose the venue', async () => {
  const s = initial();
  append(
    s,
    command('talk', '明晚一起吃顿饭吗？我请客。地方你挑。'),
    proposal({ item: '', action: '未央当场挑了个地方。', line: '行，明晚带你去厨房尝我的拿手菜。' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  for (const text of ['晚上，我准时赴约。', '我如约到了。', '我按时赶到约好的地方。']) {
    const m = agent('舞台');
    const next = await play(s, startTomorrow(s, text), m);
    assert.equal(next.period, 4);
    assert.equal(next.location, '厨房');
    assert.equal(lastTurn(next).text, text);
    assert.equal(lastTurn(next).location, '厨房');
    assert.equal(s.location, '前厅');
    const request = m.requests.find((t) => t.name === 'scene')!;
    assert.match(JSON.stringify(request.data), /今天的会面/);
  }
  for (const text of [
    '“我准时赴约。”',
    '我想去赴约。',
    '我没去赴约。',
    '我会准时赴约吗？',
    '我不打算赴约。',
    '早上，我准时赴约。',
    '九点，我准时赴约。',
    '一小时后我准时赴约。',
    '她准时赴约。',
    '我来不及到约好的地方。',
    '我准时到了。',
  ]) {
    assert.equal((await play(s, startTomorrow(s, text), agent())).location, '前厅', text);
  }
  assert.equal((await play(s, startTomorrow(s, '我准时赴约。', '舞台'), agent())).location, '舞台');
  const arrive = startTomorrow(s, '我准时赴约。');
  const blocked = structuredClone(s);
  blocked.seed.rules = '夜晚厨房关闭。';
  await assert.rejects(play(blocked, arrive, agent()), /此时不能前往/);
  const cancelled = structuredClone(s);
  append(cancelled, command('talk', '明晚的约会取消。'), proposal({ line: '好，那就不去了。', item: '' }));
  assert.equal((await play(cancelled, arrive, agent())).location, '前厅');
  const distant = fake((task) =>
    task.name === 'scene' ? { ...uniqueScene(2), action: '', line: '我这边还没出门。' } : undefined
  );
  assert.equal((await play({ ...s, remote: true }, arrive, distant)).location, '前厅');
  s.episodes.at(-1)!.suppressed = true;
  assert.equal((await play(s, startTomorrow(s, '我准时赴约。'), agent())).location, '前厅');
  s.episodes.at(-1)!.suppressed = false;
  append(s, command('talk', '明天上午在排练室见吧。'), proposal({ line: '好啊，上午见。', item: '' }));
  assert.equal((await play(s, startTomorrow(s, '我准时赴约。'), agent())).location, '前厅');
});
