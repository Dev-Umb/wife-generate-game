import test from 'node:test';
import assert from 'node:assert/strict';
import { command, dayOf, isClosed, lastTurn, type Save } from '../story/types.ts';
import { episodeText, original, recall, rememberTurn } from '../story/memory.ts';
import { createBook, canon, reflect } from '../story/director.ts';
import { FormatError } from '../story/model.ts';
import { newSave, play, sceneTask } from '../story/engine.ts';
import { continuityIssue, groundChange, groundGoal, settlement } from '../story/continuity.ts';
import { evidenceIssue, mentions, personalTopics, readBack, unofferedObject } from '../story/evidence.ts';
import { rememberChange, recordAgreement, violation } from '../story/commitments.ts';
import { playerInput } from '../story/commands.ts';
import { fork, fromLegacy } from '../services/novelStore.ts';
import { append, fake, fresh, journal, privateEntry, proposal, uniqueScene, world } from './fixtures.ts';
import type { GameState } from '../types.ts';

test('each saved day survives serialization; the eighth carries a new choice and past consequences', async () => {
  let i = 0;
  const model = fake((t) => (t.name === 'scene' ? uniqueScene(i, i++ === 7) : undefined));
  let s = await play(fresh(), command('begin'), model);
  for (let day = 2; day <= 7; day++) {
    const before = JSON.stringify(s);
    const input = command('advance');
    const next = await play(s, input, model);
    assert.equal(JSON.stringify(s), before);
    assert.equal(next.day, day);
    assert.equal(next.turns.length, day);
    assert.equal(
      next.episodes.find((e) => e.id === 'self:' + (day - 1))!.body,
      privateEntry(day - 1).personal
    );
    const group = next.episodes.find((e) => e.id === 'day:' + (day - 1))!;
    assert.equal(episodeText(next, group), original(lastTurn(s)));
    assert.equal(await play(next, input, model), next);
    s = JSON.parse(JSON.stringify(next));
  }
  await assert.rejects(play(s, command('advance'), model), /收尾/);
  s = await play(s, command('resolve'), model);
  assert.equal(isClosed(s), true);
  assert.equal(s.episodes.filter((e) => e.id.startsWith('day:')).length, 7);
  assert.equal(settlement(s)?.id, lastTurn(s).id);
  assert.equal(s.chapters[0].outcome, lastTurn(s).scene.action);
  assert.doesNotMatch(JSON.stringify(s.chapters), /没发生|天涯海角|虚构物件/);
  await assert.rejects(play(s, command('talk', '我还在'), model), /已经结束/);
  await assert.rejects(play(s, { ...command('continue'), destination: '未开放的密室' }, model), /地图/);
  const again = await play(s, { ...command('continue'), destination: s.places[2] }, model);
  assert.equal(again.location, s.places[2]);
  assert.equal(lastTurn(again).location, s.places[2]);
  assert.notEqual(again.location, s.location);
  assert.equal(again.goal, s.chapters[0].nextGoal);
  assert.equal(again.day, 8);
  assert.equal(dayOf(again.day), 1);
  assert.equal(isClosed(again), false);
  assert.equal(settlement(again), undefined);
  assert.equal(again.episodes.filter((e) => e.id.startsWith('self:')).length, 7);
  assert.equal(again.episodes.filter((e) => e.id.startsWith('day:')).length, 7);
  assert.deepEqual(again.turns[0], s.turns[0]);
});

test('user-authored canon remains authoritative and no seven-day plot is prebuilt', async () => {
  const s = fresh();
  s.seed = {
    ...s.seed,
    start: '山谷',
    places: '风塔、船坞',
    premise: '两人意见不合，能否走出山谷尚未可知。',
    cast: '夏至的哥哥阿海，在渡船上工作。\n梁溪，想当风塔管理员。',
    persona: '回答只说半句，点菜时例外。',
    rules: '不能飞',
    name: '夏至',
    playerRole: '面包房的店长，卖掉了祖宅。',
    race: '精灵',
    job: '28 岁，旅行作家，在码头摆摊。',
    desire: '徒步探险',
    appearance: '黑色斗篷',
    relation: '笔友',
    startTime: '薄暮',
  };
  const model = fake();
  const b = await createBook(model, s.seed);
  assert.deepEqual(
    [b.name, b.law, b.goal, b.look, b.relation],
    ['夏至', '不能飞', '徒步探险', '黑色斗篷', '笔友']
  );
  assert.deepEqual(b.places.slice(0, 3), ['山谷', '风塔', '船坞']);
  assert.equal(b.voice, s.seed.persona);
  assert.equal(b.identity, '精灵，28 岁，旅行作家，在码头摆摊。');
  assert.equal(b.premise, s.seed.premise);
  assert.deepEqual(b.cast, s.seed.cast.split('\n'));
  assert.equal(newSave(s.seed, b).period, 3);
  assert.deepEqual(
    model.requests.map((t) => t.name),
    ['world', 'limits']
  );
});

test('private player notes never enter actor, planner, retrospective, or critic data', async () => {
  let s = fresh();
  s.episodes.push({
    owner: 'player',
    day: 1,
    id: 'note',
    body: '私密标记MINK',
    title: '我的笔记',
    source: [],
    cues: ['谢幕'],
    pinned: true,
  });
  let i = 0;
  const model = fake((t) => (t.name === 'scene' ? uniqueScene(i++) : undefined));
  s = await play(s, command('begin'), model);
  s = await play(s, command('divert'), model);
  await reflect(model, s);
  assert.equal(
    recall(s, '谢幕', []).some((e) => e.id === 'note'),
    false
  );
  assert.doesNotMatch(JSON.stringify(model.requests), /MINK|我的笔记/);
  assert.doesNotMatch(JSON.stringify(canon(s)), /失物招领/);
});

test('the public indexer cannot see diaries, and a copied private day is rewritten before commit', async () => {
  const s = fresh();
  s.day = 2;
  const entry = '这段是秘密。椰子壳里收好一朵小花，打算下次排戏悄悄带去。';
  s.episodes.push({
    id: 'self:1',
    owner: 'character',
    day: 1,
    title: '藏花',
    cues: ['花'],
    source: [],
    body: entry,
  });
  append(s, command('talk', '我一个人在后院散步。'), proposal());
  const m = fake((t) =>
    t.name === 'life' && (t.data as any).改稿要求 === undefined ? { ...journal, personal: entry } : undefined
  );
  const result = await reflect(m, s);
  assert.equal(result.personal, privateEntry(2).personal);
  assert.deepEqual(
    m.requests.map((t) => t.name),
    ['reflect', 'life', 'life']
  );
  assert.doesNotMatch(JSON.stringify(m.requests[0]), /藏花|这段是秘密|失物招领/);
  assert.doesNotMatch(JSON.stringify(m.requests[1]), /这段是秘密|后院散步/);
  const prior = structuredClone(s);
  const stuck = fake((t) =>
    t.name === 'life'
      ? { ...journal, personal: entry, intent: '绝不能进入下一幕的错误计划' }
      : t.name === 'scene'
        ? uniqueScene(1)
        : undefined
  );
  const resumed = await play(s, command('advance'), stuck);
  assert.equal(stuck.requests.filter((t) => t.name === 'life').length, 3);
  const standalone = stuck.requests.filter((t) => t.name === 'life').at(-1)!;
  assert.deepEqual(Object.keys(standalone.fields), ['personal', 'index', 'keys']);
  assert.ok(!JSON.stringify(standalone.data).includes(entry));
  assert.equal(resumed.day, 3);
  assert.ok(resumed.episodes.some((e) => e.id === 'day:2'));
  assert.ok(!resumed.episodes.some((e) => e.id === 'self:2'));
  assert.equal(resumed.plan.intent, resumed.goal);
  assert.doesNotMatch(JSON.stringify(resumed), /错误计划/);
  assert.deepEqual(s, prior);
});
test('a standalone diary can repair a world conflict once without committing a rejected plan', async () => {
  const s = fresh();
  s.book.law = s.seed.rules = '居住区在地下，禁止到地表。';
  append(s, command('talk', '去听听歌吧。'), proposal());
  for (const correctable of [true, false]) {
    let calls = 0;
    const m = fake((t) => {
      if (t.name === 'life') {
        calls++;
        if (calls < 3) return { ...journal, index: '', intent: '不应出现的计划' };
        if (calls === 4 && correctable)
          return {
            ...journal,
            personal: '我偷偷练了一次绕口令，刚说了一半就忍不住咯咯笑起来。',
            index: '绕口令',
            keys: ['练习', '绕口令'],
          };
        return { ...journal, personal: '我偷偷跑到地表看了一回星星。', index: '偷看夜空' };
      }
      if (t.name === 'limits')
        return { world: calls === 4 && correctable ? 'ok' : 'excluded', conflict: '1' };
    });
    const r = await reflect(m, s);
    assert.equal(calls, 4);
    assert.equal(r.intent, s.goal);
    assert.doesNotMatch(JSON.stringify(r), /偷看夜空|偷偷跑到|不应出现的计划/);
    assert.equal(!!r.personal, correctable);
    assert.match(JSON.stringify(m.requests.filter((t) => t.name === 'life').at(-1)!.data), /删除.*地表/);
  }
});
test('an indexed long episode reopens its exact transcript; personal/private owners are distinct', () => {
  const s = fresh();
  append(s, command('talk', '蓝色海鸥叫小春，是我妹画的。'), proposal({ anchors: ['小春', '海鸥'] }));
  append(s, command('quiet'), uniqueScene(4));
  s.episodes.push({
    id: 'day:1',
    owner: 'shared',
    title: '纪念日的图案',
    day: 1,
    cues: ['旧画', '海鸟', '小春'],
    source: s.turns.map((t) => t.id),
  });
  s.day = 5;
  s.episodes.push({
    id: 'self:4',
    owner: 'character',
    day: 4,
    cues: journal.keys,
    title: journal.index,
    body: journal.personal,
    source: [],
  });
  const result = recall(s, '初见时的旧画、海鸟小春', []);
  assert.equal(result[0].id, 'day:1');
  assert.equal(result[0].original, s.turns.map(original).join('\n\n'));
  assert.equal(result.find((x) => x.owner === 'character')?.original, journal.personal);
  assert.equal(recall(s, '旧画', [], 8).length, 0);
  assert.equal(
    result.some((x) => x.id === 'origin'),
    false
  );
  const c = command('talk', '那个蓝色海鸥是谁画的？');
  const evidence = mentions(s, c.text);
  assert.equal(evidence.length, 1);
  assert.match(evidenceIssue(c, evidence, proposal({ line: '你女儿画的' })), /亲属/);
  assert.match(evidenceIssue(c, evidence, proposal({ line: '你妹妹画的，她说红色更好' })), /交流/);
});

test('suppressed transcript cannot be recalled via duplicate scene, whole day, last turns, or thread', async () => {
  const s = fresh(),
    c = command('talk', '周日去长安巷见冬眠先生');
  append(s, c, proposal({ action: '冬眠先生关上门。', change: '冬眠先生关上门。' }));
  s.episodes.push(
    { ...rememberTurn(lastTurn(s)), suppressed: true },
    {
      id: 'day:1',
      owner: 'shared',
      title: '冬眠先生',
      source: [c.id],
      day: 1,
      cues: ['冬眠先生'],
      pinned: true,
    }
  );
  s.threads.push({ id: c.id, text: c.text, day: 1, source: c.id, state: 'open' });
  assert.doesNotMatch(JSON.stringify(sceneTask(s, command('talk', '周日去哪？'))), /冬眠先生/);
  const m = fake();
  await reflect(m, s);
  assert.doesNotMatch(JSON.stringify(m.requests), /冬眠先生/);
});
test('no invented commitment, duplicate transfer, phantom item or offstage physical contact', async () => {
  const initial = await play(fresh(), command('begin'), fake());
  assert.equal(initial.items[0].label, '银色纽扣');
  let s = await play(
    initial,
    command('talk', '随便看看'),
    fake((t) =>
      t.name === 'scene'
        ? proposal({ ...uniqueScene(2), agreement: '我答应了', item: '太阳伞', discovery: '太空站' })
        : undefined
    )
  );
  assert.equal(s.items.length, 1);
  assert.equal(s.threads.length, 0);
  assert.ok(!s.places.includes('太空站'));
  await assert.rejects(play(s, { ...command('use'), itemId: 'none' }, fake()), /物品/);
  const offer = '下周一起去看展';
  s = await play(
    s,
    command('talk', '那就' + offer),
    fake((t) => (t.name === 'scene' ? proposal({ ...uniqueScene(3), agreement: offer }) : undefined))
  );
  assert.equal(s.threads[0].text, offer);
  s = await play(
    s,
    command('talk', '看展取消'),
    fake((t) => (t.name === 'scene' ? proposal({ ...uniqueScene(4), cancel: offer }) : undefined))
  );
  assert.equal(s.threads[0].state, 'cancelled');
  assert.deepEqual(canon(s).仍有效的玩家约定或限制, []);
  await assert.rejects(play(s, command('leave'), fake()), /分开|触碰/);
  assert.equal(s.remote, false);
});
test('a new location must pass adjudication; refusal and abort leave the previous world untouched', async () => {
  const s = await play(fresh(), command('begin'), fake());
  const cmd = { ...command('move'), destination: '月面' };
  const denied = fake((t) => (t.name === 'travel' ? { access: 'no', reason: '真空危险' } : undefined));
  await assert.rejects(play(s, cmd, denied), /真空危险/);
  assert.equal(s.places.includes('月面'), false);
  const ok = await play(
    s,
    { ...cmd, destination: '唱片行' },
    fake((t) => (t.name === 'scene' ? uniqueScene(5) : undefined))
  );
  assert.equal(ok.location, '唱片行');
  assert.ok(ok.places.includes('唱片行'));
  const controller = new AbortController();
  const interrupted = fake((t) => {
    if (t.name === 'reflect') controller.abort();
  });
  await assert.rejects(
    play(s, command('advance'), interrupted, () => {}, controller.signal),
    { name: 'AbortError' }
  );
  assert.equal(s.day, 1);
  assert.equal(
    s.episodes.find((e) => e.id === 'self:1'),
    undefined
  );
});

test('explicit travel updates the world, invitations and hypothetical trips stay dialogue', () => {
  const s = fresh();
  assert.equal(playerInput(s, '我前往排练室。').destination, '排练室');
  assert.equal(playerInput(s, '/去 西巷').destination, '西巷');
  for (const text of ['要不要去排练室？', '我们去排练室吗', '以后想去厨房', '我回来了', '明天再说']) {
    assert.equal(playerInput(s, text).kind, 'talk');
  }
  assert.equal(playerInput(s, '我们先分头行动吧').kind, 'leave');
  assert.equal(playerInput({ ...s, remote: true }, '在这里会合').kind, 'meet');
});
test('repetition and invalid JSON are rewritten before any state mutation', async () => {
  const s = await play(fresh(), command('begin'), fake());
  let i = 0;
  const m = fake((t) => {
    if (t.name !== 'scene') return;
    if (++i === 1) throw new FormatError('test');
    return i === 2 ? proposal() : uniqueScene(2);
  });
  const next = await play(s, command('talk', '现在呢'), m);
  assert.equal(lastTurn(next).attempts, 3);
  assert.equal(s.turns.length, 1);
  assert.equal(next.turns.length, 2);
  assert.equal(next.items.length, 1);
  await assert.rejects(play(s, command('talk', '继续吧'), fake()), /没有写入/);
  const scene = proposal({ action: '她拿起一盏茶。', change: '她乘船去了欧洲' });
  groundChange(scene);
  assert.equal(scene.change, '她拿起一盏茶');
});
test('rephrasing one repeated action, three questions, or endless examination is blocked', () => {
  const s = fresh();
  append(
    s,
    command('begin'),
    proposal({ action: '她低头观察齿轮，然后把盒子重新锁回架位深处。', line: '谁来了？' })
  );
  append(
    s,
    command('talk', '是我'),
    proposal({ action: '她再次盯着怀表里的轻微刻痕，没有说话。', line: '可以一起走吗？' })
  );
  const issue = (action: string, line: string) =>
    continuityIssue(proposal({ action, line, change: action }), s, command('talk', '继续'));
  assert.match(issue('她用手指轻轻摩挲着泛黄的边缘。', '嗯。'), /观察/);
  assert.match(issue('她转身将生锈盒子重新锁回架位深处。', '嗯。'), /动作/);
  assert.match(issue('票窗亮起红灯。', '你饿不饿？'), /提问/);
});
test('a critic cannot veto a new world event with invented evidence', async () => {
  const m = fake(() => ({
    verdict: 'contradiction',
    past: '不存在的指令',
    draft: '演员捧起花束',
    correction: '不要出现演员',
  }));
  assert.equal(await readBack(m, fresh(), command('advance'), proposal(), []), '');
});

test('no fictional handoff, acceptance or imposed actions on the player', () => {
  const s = fresh();
  const issue = (text: string, action: string) =>
    continuityIssue(proposal({ action }), s, command('talk', text));
  assert.match(issue('柜子上有贴纸，别撕。', '她低头看了看你递来的纸片。'), /物品/);
  assert.match(issue('我不想结伴。', '你点头答应了她的要求。'), /决定/);
  assert.match(issue('试试另外一条路。', '你将零件嵌入通风井的缝隙。'), /替玩家/);
  assert.equal(issue('我把照片递给你。', '她摊平你递来的纸片。'), '');
  assert.equal(issue('老板在吗？', '店主从柜台摘下门牌，给你递来一张卡。'), '');
});
test('a repeated event with different wording is vetoed and its consequences are allowed', () => {
  const s = fresh();
  append(
    s,
    command('begin'),
    proposal({
      action: '她把旧零件嵌入通风井锈管的下端。原本单调的管道多了一抹银白。',
      line: '没问题了。',
      change: '管道多了一抹银白',
    })
  );
  const issue = (action: string) => continuityIssue(uniqueSceneWithAction(action), s, command('act'));
  function uniqueSceneWithAction(action: string) {
    return proposal({ action, line: '不必等我了。', change: action });
  }
  assert.match(issue('千粒将寻得的表盘零件装进通风井壁的凹槽，用胶带固定。'), /同样的动作/);
  assert.equal(issue('通风井的灯亮了。千粒把手机放回口袋，拎起饭盒。'), '');
});
test('her knowledge of a personal object does not move it, but the player may hand it over', () => {
  const s = fresh();
  append(
    s,
    command('talk', '我车站柜子上有个旧贴纸，画着一颗蓝色花生。它叫海米，我妹画的，记得别撕。'),
    proposal({ anchors: ['旧贴纸', '蓝色花生', '海米'] })
  );
  const changed = proposal({ action: '那枚蓝色花生贴纸被妥善保护在表盖内侧。' });
  const heard = proposal({ action: '店员放下账单。', line: '叫海米，我没动你那张贴纸。' });
  assert.match(unofferedObject(s, command('resolve'), changed), /物品/);
  assert.match(
    unofferedObject(
      s,
      command('talk', '我夜里能来吗？'),
      proposal({ action: '千粒把抹布盖在桌角那枚蓝色花生贴纸上。' })
    ),
    /物品/
  );
  assert.match(
    unofferedObject(s, command('act'), proposal({ action: '金属外壳上那枚蓝色花生贴纸微微发热。' })),
    /物品/
  );
  assert.equal(
    unofferedObject(s, command('act'), proposal({ action: '柜子上那枚蓝色花生贴纸微微卷边。' })),
    ''
  );
  assert.equal(unofferedObject(s, command('talk', '那个叫什么？'), heard), '');
  assert.match(
    unofferedObject(
      s,
      command('act'),
      proposal({ action: '她把怀表放进箱子里。', line: '喏，海米归位了。' })
    ),
    /物品/
  );
  assert.match(
    unofferedObject(
      s,
      command('act'),
      proposal({ action: '她把怀表放进箱子里。', line: '这块怀表就叫海米。' })
    ),
    /名称/
  );
  assert.equal(unofferedObject(s, command('talk', '我把这张蓝色花生贴纸交给你。'), changed), '');
});
test('only verbatim evidence changes the way she wants to interact, and it can be muted', async () => {
  const s = fresh();
  const c = command('talk', '加班时我不喜欢被打扰，给我一杯水就好。');
  append(s, c, proposal({ anchors: ['加班'] }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const stance = '加班时放杯水就走。';
  const next = (evidence: string) =>
    play(
      s,
      command('advance'),
      fake((t) =>
        t.name === 'reflect'
          ? { ...journal, evidence, stance }
          : t.name === 'scene'
            ? uniqueScene(4)
            : undefined
      )
    );
  const valid = await next('给我一杯水就好');
  const imp = valid.episodes.find((e) => e.owner === 'character' && e.day === 1)?.impression;
  assert.deepEqual(imp, { idea: stance, source: c.id, quote: '给我一杯水就好' });
  const context = (state: Save) => JSON.stringify(sceneTask(state, command('act')).task);
  assert.ok(context(valid).includes(stance));
  valid.episodes.find((e) => e.id === 'scene:' + c.id)!.suppressed = true;
  assert.ok(!context(valid).includes(stance));
  assert.ok(!context(await next('我不需要人陪')).includes(stance));
});
test('autonomous recall comes from her goal or open commitment and cools down after use', () => {
  const s = fresh(),
    c = command('talk', '我喜欢的果汁叫晚风。');
  append(s, c, proposal({ anchors: ['果汁', '晚风'] }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  assert.ok(personalTopics(s, command('act')).includes('晚风'));
  for (let i = 1; i < 6; i++) append(s, command('quiet'), uniqueScene(i));
  s.day = 3;
  s.plan.intent = '去买一瓶晚风果汁';
  const got = sceneTask(s, command('act')).memories;
  assert.equal(got[0].id, 'scene:' + c.id);
  lastTurn(s).recalled = [got[0].id];
  assert.equal(sceneTask(s, command('act')).memories.length, 0);
  assert.equal(sceneTask(s, command('talk', '你记得那种果汁叫晚风吗？')).memories[0].id, 'scene:' + c.id);
});
test('a false claim of success is downgraded, and a finale must answer the goal', async () => {
  const s = fresh();
  const m = fake(() => ({ verdict: 'premature', past: '', draft: '捧起花束', correction: '只是准备' }));
  const scene = proposal({ goalStatus: 'achieved' });
  assert.equal(await readBack(m, s, command('act'), scene, []), '');
  assert.equal(scene.goalStatus, 'advanced');
  assert.match(await readBack(m, s, command('resolve'), proposal({ goalStatus: 'achieved' }), []), /愿望/);
});
test('a premature finding may point at its cited movement instead of duplicating a sentence', async () => {
  const action = '她把放映机搬到窗台，等待夜幕降临。';
  for (const effect of [action, '她正在等邻居送食物。']) {
    const scene = proposal({ action, goalStatus: 'achieved', goalProof: action });
    const m = fake(() => ({
      effect,
      movement: 'step',
      source: '1',
      verdict: 'premature',
      past: '',
      draft: '',
      correction: '',
    }));
    await readBack(m, fresh(), command('continue'), scene, []);
    assert.equal(scene.goalStatus, effect === action ? 'advanced' : 'achieved');
  }
});
test('changing the subject never postpones her wish and a goal receipt has to be visible', () => {
  const s = fresh();
  const c = command('talk', '先不演了，聊点别的？');
  const p = proposal({ goalStatus: 'deferred', goalProof: '演员捧起花束' });
  groundGoal(s, c, p);
  assert.equal(p.goalStatus, 'open');
  const draft = proposal({ goalStatus: 'achieved', goalProof: '她上台了' });
  groundGoal(s, c, draft);
  assert.equal(draft.goalStatus, 'open');
  const real = proposal({
    goalStatus: 'deferred',
    goalProof: '我推迟到下周登台',
    line: '我推迟到下周登台了。',
  });
  groundGoal(s, c, real);
  assert.equal(real.goalStatus, 'deferred');
});
test('legacy continuation and forks do not mutate their source', () => {
  const old = {
    waifu: { ...world, personality: '温柔', appearance: '外观', backstory: '过往', initialScenario: '初遇' },
    sessionId: 'archive',
    userName: '访客',
    playerPersona: '演员',
    artStyle: '水彩',
    waifuImage: null,
    initialSceneImage: null,
    currentSceneVisual: '台上',
    inventory: [{ id: 'a', name: '票根' }],
    affectionScore: 78,
    unlockedSecrets: ['见过'],
    isSeparated: true,
    memories: [{ id: 'm', title: '约定', description: '周一休息' }],
    chatHistory: [{ sender: 'user', text: '请再唱一遍' }],
  } as unknown as GameState;
  const s = fromLegacy(old, world);
  const copy = fork(s);
  copy.items[0].label = '新物品';
  copy.known.push('其他');
  assert.equal(s.items[0].label, '票根');
  assert.deepEqual(old.unlockedSecrets, ['见过']);
  assert.notEqual(copy.id, s.id);
  assert.equal(copy.parent, s.id);
  assert.equal(s.remote, true);
  assert.match(JSON.stringify(s.episodes), /请再唱一遍/);
  assert.ok(s.episodes.find((e) => e.id === 'legacy:m'));
});

test('the opening leaves room to intervene even if the first draft already completes the goal', async () => {
  const s = fresh();
  let draft = 0;
  const next = await play(
    s,
    command('begin'),
    fake((t) => (t.name === 'scene' ? (draft++ ? uniqueScene(0) : uniqueScene(7, true)) : undefined))
  );
  assert.equal(lastTurn(next).attempts, 2);
  assert.equal(settlement(next), undefined);
  assert.equal(next.turns.length, 1);
});

test('multi-sentence permissions retain the exact source, including whitespace', () => {
  for (const sep of ['', '  ', '\n']) {
    const s = fresh();
    const words = '我改变主意了，撤回《纸船》的播出授权。' + sep + '只给你私下听，不得公开。';
    rememberChange(s, command('talk', words + '你听到了吗？'));
    assert.equal(s.threads[0].text, words);
  }
});

test('named consent changes before the next draft and never revokes unrelated material', () => {
  const s = fresh();
  rememberChange(s, command('talk', '可以公开《山茶》和这段序言。'));
  rememberChange(s, command('talk', '《纸船》可以公开播出。'));
  const away = fork(s);
  const c = command('talk', '撤回《纸船》的授权，只给你私下听。');
  rememberChange(away, c);
  recordAgreement(away, c, '只给你私下听。', '');
  assert.deepEqual(
    away.threads.map((t) => [t.kind, t.state]),
    [
      ['share', 'open'],
      ['share', 'cancelled'],
      ['private', 'open'],
    ]
  );
  assert.equal(s.threads[1].state, 'open');
  assert.match(violation(away, '未央把《纸船》公开播出了。'), /收回/);
  assert.equal(violation(away, '《山茶》播出了。《纸船》不会播出。'), '');
  assert.equal(violation(s, '未央把《纸船》公开播出了。'), '');
});

test('a question, negated revocation, or vague change is not an unambiguous command', () => {
  const s = fresh();
  rememberChange(s, command('talk', '《小号》可以公开。'));
  rememberChange(s, command('talk', '《野猫》可以公开。'));
  for (const t of ['我能撤回授权吗？', '不要撤回《小号》的授权', '撤回授权']) {
    rememberChange(s, command('talk', t));
    assert.equal(s.threads.filter((x) => x.state === 'cancelled').length, 0);
  }
});

test('permission changes stay on an isolated draft when a model request fails', async () => {
  const s = await play(fresh(), command('begin'), fake());
  rememberChange(s, command('talk', '可以公开播放《旧信》'));
  const m = fake(() => {
    throw new Error('offline');
  });
  await assert.rejects(play(s, command('talk', '撤回《旧信》的播放授权'), m), /offline/);
  assert.equal(s.threads.length, 1);
  assert.equal(s.threads[0].state, 'open');
});
