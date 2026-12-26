import assert from 'node:assert/strict';
import { test } from 'node:test';
import { before, input, request, nickname } from './dragon-session.ts';
import { testimony, missingAnswer } from '../story/testimony.ts';
import { privateTurn } from '../story/memory.ts';
import { meetsHere, playerInput, travelInProse } from '../story/commands.ts';
import { command } from '../story/types.ts';
import { knownPlace, redundantDiscovery, skipsTime } from '../story/timeline.ts';
import { localReplyIssue, wantsReply } from '../story/solitude.ts';
import { addressedGuest } from '../story/cast.ts';
import { todaysMeeting } from '../story/meetings.ts';

test('a slash trip keeps words after a known place as an action, never as map metadata', () => {
  const s = before(7);
  assert.equal(input(7).destination, '云尾桥');
  assert.equal(input(7).text, '现在还没封桥。趁回去之前，我想陪你去看一眼那盏灯。');
  s.places.push('花房', '花房 西门');
  for (const [line, target, action] of [
    ['／去 花房 西门', '花房 西门', ''],
    ['/去 花房 西门 我把伞收起来。', '花房 西门', '我把伞收起来。'],
    ['/go Old Quarter', 'Old Quarter', ''],
    ['/去 云尾桥下，撑开伞。', '云尾桥下', '撑开伞。'],
    ['/去 北门 写真馆｜替我留个位置。', '北门 写真馆', '替我留个位置。'],
    ['/去 花房 东门 | 我来还钥匙。', '花房 东门', '我来还钥匙。'],
    ['/去 云尾桥\n“今天要走哪一边？”', '云尾桥', '“今天要走哪一边？”'],
  ]) {
    const move = playerInput(s, line);
    assert.equal(move.destination, target, line);
    assert.equal(move.text, action, line);
  }
});
test('the route, last footsteps and an event-ending time cut have different effects', () => {
  assert.equal(travelInProse(before(38), input(38)), '白花集市');
  for (const text of [
    '我沿着桥想走到白花集市。',
    '如果我沿桥走到白花集市呢？',
    '我沿着桥走到白花集市对面。',
    '我沿路看见绯罗走到白花集市。',
  ]) {
    assert.notEqual(travelInProse(before(38), command('talk', text)), '白花集市', text);
  }
  assert.equal(skipsTime(input(39).text), false);
  assert.equal(skipsTime('我等他走完最后两步，递上钥匙。'), false);
  assert.ok(skipsTime('我等到演职员表走完。'));
});
test('do not mint duplicate place names from the narrator or merge explicit or ambiguous map locations', () => {
  const p = before(3).places;
  assert.ok(redundantDiscovery(p, '桥长办公室'));
  assert.ok(redundantDiscovery(p, '哨亭'));
  assert.ok(!redundantDiscovery(p, '北门哨亭'));
  assert.ok(!redundantDiscovery([...p, '北门哨亭'], '哨亭'));
  assert.equal(knownPlace([...p, '桥长办公室'], '桥长办公室'), '桥长办公室');
  assert.equal(knownPlace(p, '桥长办公室'), undefined);
});
test('a clock-prefixed reunion resumes an in-person scene, invitations still wait', () => {
  const s = before(22);
  assert.ok(s.remote);
  assert.ok(meetsHere(s, input(22)));
  for (const text of ['19:00，我在这里和绯罗会合。', '上午九点半，我在这里和绯罗碰头。']) {
    assert.ok(meetsHere(s, command('talk', text)), text);
  }
  for (const text of [
    '晚上七点，我在这里和绯罗会合吗？',
    '晚上七点，我打算在这里和绯罗会合。',
    '“晚上七点，我在这里和绯罗会合。”',
    '明天晚上七点，我在这里和绯罗会合。',
  ]) {
    assert.equal(meetsHere(s, command('talk', text)), false, text);
  }
  const tomorrow = before(30);
  tomorrow.day++;
  assert.equal(todaysMeeting(tomorrow), undefined); // no unequivocal acceptance yet
  tomorrow.turns.at(-1)!.scene.line = '好啊，两点准时到。';
  assert.equal(todaysMeeting(tomorrow)?.slot, 2);
});
test('questions to the person actually present deserve a response in that person’s voice', () => {
  assert.equal(addressedGuest(before(11), request)?.name, '白芷');
  for (const i of [16, 26, 27]) {
    const s = before(i),
      c = input(i);
    assert.ok(wantsReply(c.text, s), c.text);
    assert.ok(localReplyIssue(s, c, '外头风一响，门就关上了。'));
    assert.equal(addressedGuest(s, c), undefined);
  }
  assert.ok(!wantsReply('我在信上写下“金栗，你想做什么？”', before(16)));
  assert.ok(!wantsReply('我在心里问：“白芷，您批了没有？”', before(26)));
});

test('a private name is unknown until it is spoken and then explained, including on a fork', () => {
  assert.deepEqual(testimony(before(32), nickname).exact, []);
  assert.deepEqual(testimony(before(33), nickname).exact, []);
  const s = before(34);
  for (const [save, c] of [
    [s, nickname],
    [before(42), input(42)],
    [before(43), input(43)],
  ] as const) {
    const facts = testimony(save, c);
    assert.deepEqual(facts.exact, ['不笑税务官']);
    assert.deepEqual(
      facts.quotes.map((q) => save.turns.findIndex((t) => t.id === q.turn)),
      [32, 33]
    );
    assert.equal(facts.clarifiedBy, save.turns[33].id);
    assert.ok(missingAnswer(facts, '我记得，在相纸背面。'));
    assert.ok(facts.quotes.every((q) => !privateTurn(save.turns.find((t) => t.id === q.turn)!)));
  }
  for (const i of [32, 33]) {
    const branch = before(42);
    const id = branch.turns[i].id;
    const source = branch.episodes.find((e) => e.source.includes(id));
    assert.ok(source);
    source.suppressed = true;
    assert.deepEqual(testimony(branch, input(42)).exact, []);
  }
  const tampered = before(42);
  assert.equal(
    testimony(tampered, command('talk', '“还记得我前天偷偷写在小狗项圈上的绰号吗？”')).clarifiedBy,
    undefined
  );
  tampered.turns[32].scene.anchors = ['来吧'];
  assert.deepEqual(testimony(tampered, input(42)).exact, []);
  tampered.turns[32].scene.anchors = ['不是原话'];
  assert.deepEqual(testimony(tampered, input(42)).exact, []);
  assert.equal(testimony(before(42), command('talk', '“第五天你给我的绰号叫什么？”')).clarifiedBy, undefined);
});

import { closedRoute } from '../story/calendar.ts';
import { morningPlaces } from '../story/director.ts';
import { sequence, progressContext, sameAttempt, sequenceIssue, unverifiedGrant } from '../story/sequence.ts';
import { freeDay } from '../story/beats.ts';
import { initiative, wishHistory } from '../story/arc.ts';
import { settlement } from '../story/continuity.ts';
import { play, sceneTask } from '../story/engine.ts';
import { outOfFrame } from '../story/setting.ts';
import { witnesses, limitsIssue } from '../story/constraints.ts';
import { checkWish } from '../story/wish.ts';
import { append, fake, proposal } from './fixtures.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { confession } from './dragon-session.ts';

test('an explicit closure cannot be overruled by moving in prose or by a slash command', async () => {
  const s = before(7);
  assert.ok(!closedRoute(s.seed, s.book, '云尾桥', 3));
  for (const p of [4, 5]) assert.match(closedRoute(s.seed, s.book, '云尾桥', p)!, /封桥/);
  assert.ok(!closedRoute(s.seed, s.book, '桥头哨亭', 4));
  s.period = 4;
  for (const text of ['/去 云尾桥', '我到了云尾桥。', '/去 云尾桥 现在还没封桥。']) {
    const model = fake();
    await assert.rejects(play(s, playerInput(s, text), model), /不能前往.*封桥/);
    assert.equal(model.requests.length, 0);
  }
});
test('a newly discovered stall inside an authored market does not invalidate entering it', () => {
  const s = before(3);
  s.location = '河边夜市';
  s.places.push('河边夜市', '旧衣摊', '钟表摊', '沙滩');
  s.seed.world = '河边夜市卖香料和旧衣。沙滩上有个钟表摊。';
  const now = '她跨进河边夜市，停在旧衣摊前，摘下一顶紫绒宽檐帽。';
  assert.equal(outOfFrame(s, now), false);
  assert.equal(outOfFrame(s, '她离开河边夜市，停在旧衣摊前。'), true);
  assert.equal(outOfFrame(s, '她停在钟表摊前。'), true);
  assert.equal(outOfFrame(s, '她踏进河边夜市，又走到沙滩。'), true);
  s.seed.world = '河边夜市不卖旧衣。';
  assert.equal(outOfFrame(s, now), true);
  s.seed.world = '河边夜市里面有旧衣摊。';
  assert.equal(outOfFrame(s, now), false);
  s.book.places.push('旧衣摊');
  assert.equal(outOfFrame(s, now), true);
});
test('the world reader sees the dated request and approval, including after four unrelated conversations', async () => {
  const s = before(3);
  s.book.law = s.seed.rules = '休假须经桥长批准。';
  const ask = '绯罗向白芷请明日白天的假。';
  const granted = '白芷准了，条件是金栗独守，她不许插手或返岗。';
  for (const action of [ask, granted]) append(s, command('talk'), proposal({ action, line: '' }));
  const source = s.turns.at(-1)!.id;
  s.day++;
  for (let i = 0; i < 6; i++) append(s, command('talk'), proposal({ action: '小贩点头。', line: '好啊。' }));
  const reader = fake();
  await limitsIssue(reader, s.seed, s.book, ['绯罗踏进白花集市。'], undefined, s, command('move'));
  const raw = JSON.stringify(reader.requests.find((r) => r.name === 'limits')?.data);
  assert.ok(raw.includes(ask) && raw.includes(granted));
  assert.equal(witnesses(s)?.length, 6);
  s.episodes.push({
    id: 'hide',
    day: s.day - 1,
    owner: 'shared',
    source: [source],
    suppressed: true,
    title: '',
    cues: [],
  });
  assert.ok(!JSON.stringify(witnesses(s)).includes(granted));
});
test('a grant and a later outing survive a day change, while a personal boundary is not a rejected application', () => {
  const s = before(3);
  assert.ok(!sequence(s)?.gate);
  const choices = morningPlaces(s)!.candidates;
  assert.ok(choices.includes('桥长室'));
  assert.ok(!choices.includes('云尾桥'));
  assert.ok(!choices.includes('白花集市'));
  const after = before(9);
  const route = morningPlaces(after)!;
  assert.ok(route.candidates.includes('云尾桥'));
  assert.ok(!JSON.stringify(route).includes(after.turns[7].location));
  assert.ok(after.places.includes(after.turns[7].location));
  const seq = sequence(after)!;
  assert.equal(seq.gate?.quote, '桥长刚批了假');
  assert.equal(seq.visit?.t, after.turns[3]);
  assert.equal(seq.gate?.status, 'granted');
  assert.equal(settlement(after), undefined);
  assert.ok(!initiative(after, input(9)));
  assert.ok(freeDay(after, input(9)));
  const tomorrow = structuredClone(after);
  tomorrow.day++;
  tomorrow.plan = { intent: '和邻居拍合影', friction: '需要向上级申请调班', pressure: '光线快没了' };
  const plan = freeDay(tomorrow, input(9))?.眼下想做的事;
  assert.equal(plan?.intent, tomorrow.plan.intent);
  assert.equal(plan?.friction, undefined);
  assert.equal(plan?.pressure, tomorrow.plan.pressure);
  assert.ok(
    sequenceIssue(tomorrow, input(9), proposal({ action: '她将调休单拍在柜台。', line: '批条盖了章。' }))
  );
  assert.match(sequenceIssue(after, input(9), before(10).turns[9].scene), /不要再申请/);
  assert.ok(sceneTask(before(40), confession).afterChoice);
});
test('a fact that was merely repeated by the player is never a permit, and a hidden source cannot steer the next scene', () => {
  const s = before(3);
  append(
    s,
    command('talk', '白芷已经批准了。'),
    proposal({ action: '她把视线移到窗外。', line: '我还没去申请。' })
  );
  assert.equal(sequence(s)?.gate, undefined);
  const after = before(9);
  after.episodes.filter((e) => e.source.includes(after.turns[3].id)).forEach((e) => (e.suppressed = true));
  assert.equal(sequence(after)?.visit, undefined);
  assert.ok(!wishHistory(after).some(({ turn }) => turn.id === after.turns[3].id));
  assert.ok(!JSON.stringify(progressContext(sequence(after))).includes('桥长刚批了假'));
});
test('a guest talking about their own leave cannot obtain or lose permission for the lead', () => {
  const s = before(3);
  const say = (action: string) => append(s, command('talk'), proposal({ action, line: '那我明白了。' }));
  say('金栗拍了拍胸前的哨子：“桥长刚批了我的假条，明天白班归我。”');
  assert.equal(sequence(s)?.gate, undefined);
  say('白芷把文件往前推：“金栗明日值班，绯罗若需休息，后日再批吧。”');
  assert.equal(sequence(s)?.gate, undefined);
  assert.ok(unverifiedGrant(s, '白芷批准，金栗明日当班。'));
  say('白芷接过表格：“绯罗，你后日的休假我批了。”');
  assert.ok(!unverifiedGrant(s, '白芷批准了绯罗后日的假。'));
  const gate = sequence(s)?.gate;
  assert.equal(gate?.status, 'granted');
  assert.equal(gate?.forDay, s.day + 2);
  say('金栗挥了挥手：“桥长没批我的假条。”');
  say('桥长驳回了金栗提交的假条。');
  assert.equal(sequence(s)?.gate?.t, gate?.t);
});

test('a past speech and permission may support only the final physical result of the same attempt', async () => {
  const s = before(3);
  s.location = '桥长室';
  append(
    s,
    command('move'),
    proposal({ action: '绯罗亲自向白芷递交请假申请。白芷当场批准了今天的休假。', line: '谢谢。' })
  );
  s.location = '云尾桥';
  append(
    s,
    command('move'),
    proposal({ action: '绯罗以游客身份走过云尾桥，第一次没有在岗亭前停步。', line: '原来有这么长。' })
  );
  const seq = sequence(s);
  assert.equal(seq?.gate?.status, 'granted');
  assert.equal(seq?.visit, undefined);
  assert.equal(sameAttempt(s, seq).length, 2);
  s.location = '白花集市';
  const c = command('move');
  const end = proposal({
    action: '绯罗亲脚踏进白花集市，往前走了两步。',
    line: '这样，我就成了游客。',
    goalStatus: 'open',
  });
  const reader = fake((t) =>
    t.name === 'outcome' ? { observed: '绯罗亲脚踏进白花集市', missing: '', kind: 'complete' } : undefined
  );
  await checkWish(reader, s, c, end);
  assert.equal(end.goalProof, end.action);
  assert.equal(end.goalStatus, 'achieved');
  assert.deepEqual(
    end.goalSources,
    s.turns.slice(-2).map((t) => t.id)
  );
  for (const t of reader.requests) {
    assert.match(JSON.stringify(t.data), /白芷当场批准/);
    assert.match(JSON.stringify(t.data), /走过云尾桥/);
    assert.doesNotMatch(JSON.stringify(t.data), /眨眼大王/);
  }
  append(s, c, end);
  assert.equal(settlement(s)?.id, c.id);
  const loaded = restoreArchive(archiveText(s));
  assert.equal(settlement(loaded)?.id, c.id);
  assert.deepEqual(
    wishHistory(loaded)
      .slice(-2)
      .map(({ turn }) => turn.id),
    end.goalSources
  );
  loaded.episodes.push({
    id: 'test-mute',
    title: 'withdrawn',
    owner: 'shared',
    day: 1,
    source: [end.goalSources![0]],
    cues: [],
    suppressed: true,
  });
  assert.equal(settlement(loaded), undefined);
  end.goalSources = ['future'];
  assert.throws(() => restoreArchive(archiveText(s)));
  end.goalSources = [s.turns.at(-2)!.id, s.turns.at(-3)!.id];
  assert.throws(() => restoreArchive(archiveText(s)));
  end.goalSources = [s.turns.at(-2)!.id];
  s.turns.at(-2)!.remote = true;
  s.turns.at(-2)!.scene.line = '';
  assert.throws(() => restoreArchive(archiveText(s)));
  s.day++;
  assert.deepEqual(sameAttempt(s, seq), []);
});

test('an approval has a scope, a date, an actor and a branch', () => {
  const s = before(3);
  s.location = '桥长室';
  append(
    s,
    command('talk'),
    proposal({ action: '绯罗向白芷递交了明天休假的申请。', line: '明天我能休假吗？' })
  );
  assert.equal(sequence(s)?.gate?.status, 'asked');
  const saving = structuredClone(s);
  for (const words of [
    '白芷如果批准了休假，她就能过去。',
    '金栗批准了明天的休假。',
    '白芷点头同意拍照。',
    '绯罗在心里想象获准休假的场面。',
  ]) {
    const branch = structuredClone(saving);
    append(branch, command('talk'), proposal({ action: words, line: '' }));
    assert.notEqual(sequence(branch)?.gate?.status, 'granted', words);
  }
  append(s, command('act'), proposal({ action: '白芷看了看排班表：“准了。”', line: '谢谢。' }));
  const seq = sequence(s)!;
  assert.equal(seq.gate?.status, 'granted');
  assert.equal(seq.gate?.forDay, s.day + 1);
  assert.deepEqual(sameAttempt(s, seq), []);
  const options = morningPlaces(s)!.candidates;
  assert.ok(options.includes('云尾桥'));
  assert.ok(!options.includes('白花集市'));
  s.day++;
  s.period = 1;
  s.location = '云尾桥';
  append(s, command('advance'), proposal({ action: '绯罗穿着便装走过云尾桥。', line: '我今天是游客啦。' }));
  assert.deepEqual(sameAttempt(s, sequence(s)), s.turns.slice(-3));
  for (const words of [
    '白芷走进白花集市。',
    '顾芒走进白花集市。',
    '绯罗站在白花集市对面。',
    '绯罗看着金栗走进白花集市。',
    '绯罗走到路边，指向白花集市。',
    '绯罗正要走进白花集市。',
    '绯罗站在白花集市门外。',
  ]) {
    const branch = structuredClone(s);
    append(branch, command('talk'), proposal({ action: words, line: '' }));
    assert.equal(sequence(branch)?.visit, undefined, words);
  }
  const no = structuredClone(s);
  append(no, command('talk'), proposal({ action: '白芷撤销了绯罗的休假许可。', line: '明白。' }));
  assert.equal(sequence(no)?.gate?.status, 'refused');
  assert.deepEqual(sameAttempt(no, sequence(no)), []);
  const late = structuredClone(s);
  late.day++;
  append(late, command('advance'), proposal({ action: '绯罗走进白花集市。', line: '' }));
  assert.equal(sequence(late)?.visit, undefined);
  assert.deepEqual(sameAttempt(late, sequence(late)), []);
  append(s, command('move'), proposal({ action: '绯罗踏进白花集市，伸出手。', line: '' }));
  assert.ok(sequence(s)?.visit);
  const news = proposal({ action: '她朝你挤了挤眼。', line: '桥长批了，跟我走。' });
  assert.ok(sequenceIssue(s, command('advance'), news));
  assert.equal(sequenceIssue(s, command('advance', '我想再请半天假。'), news), '');
  assert.equal(
    sequenceIssue(s, command('advance'), proposal({ action: '她递交了摄影比赛的申请。', line: '' })),
    ''
  );
});

test('a restriction on working is not a veto on a day off, and dates belong to the application', () => {
  const s = before(3);
  const reply = (answer: string) => {
    const branch = structuredClone(s);
    append(
      branch,
      command('talk'),
      proposal({
        action: '绯罗接过热面包，用传话筒向白芷请明日白天的假。' + answer + '。',
        line: '哨亭外。',
      })
    );
    return branch;
  };
  const words = '那头白芷准了，条件是金栗独守，她不许插手或返岗';
  const granted = reply(words);
  const day = granted.day;
  assert.ok(!unverifiedGrant(granted, '白芷批准了。'));
  granted.day++;
  const seq = sequence(granted)!;
  assert.equal(seq.gate?.quote, words);
  assert.equal(seq.gate?.status, 'granted');
  assert.equal(seq.gate?.forDay, day + 1);
  assert.deepEqual(sameAttempt(granted, seq), [granted.turns.at(-1)]);
  assert.match(progressContext(seq)!.接下来 ?? '', /不重做申请/);
  assert.ok(
    sequenceIssue(granted, command('act'), proposal({ action: '绯罗重新填写请假申请表。', line: '' }))
  );
  for (const text of [
    '那头白芷没准了',
    '白芷如果准了，条件是不能插手',
    '白芷说金栗获准了，条件是不能插手',
    '白芷还没批准，条件是找到替班才会批',
    '金栗准了，条件是不许插手',
    '白芷准了，条件是找人替班，随后又撤销了许可',
  ]) {
    assert.notEqual(sequence(reply(text))?.gate?.status, 'granted', text);
  }
});
