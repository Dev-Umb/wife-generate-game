import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, lastTurn } from '../story/types.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';
import { recall, rememberTurn, rememberPlayer } from '../story/memory.ts';
import { recordAgreement } from '../story/commitments.ts';
import { missingAnswer, testimony } from '../story/testimony.ts';
import { sceneTask } from '../story/engine.ts';
import { changesSubject, continuityIssue, groundGoal } from '../story/continuity.ts';
import { agreements, changes, herPlans, mergePlaces, skipsTime } from '../story/timeline.ts';
import { checkWish, coversDuration, paidExchange } from '../story/wish.ts';

test('a moment of hesitation is not the end of a wish even if both author and judge overstate it', async () => {
  const s = fresh();
  const c = command('resolve');
  for (const [line, result, expected] of [
    ['算了，改天再投。', 'abandoned', 'advanced'],
    ['我不会放弃。', 'abandoned', 'advanced'],
    ['我明天再来。', 'postponed', 'advanced'],
    ['这周我不参加了，下周再来。', 'postponed', 'deferred'],
    ['这件事，到此为止。', 'abandoned', 'released'],
  ] as const) {
    const draft = proposal({
      action: '她把明年的日历卷成一根小棍。',
      line,
      goalStatus: 'released',
      goalProof: line,
    });
    const m = fake((t) => (t.name === 'wish' ? { requirement: '亲自参加', basis: '2', result } : undefined));
    await checkWish(m, s, c, draft);
    groundGoal(s, c, draft);
    assert.equal(draft.goalStatus, expected, line);
    assert.equal(draft.goalProof, expected === 'advanced' ? '' : line);
  }
});
test('assertion before question is retained, quoted names and kinship are grounded', () => {
  const s = fresh();
  const intro = '我哥给家门口那只橘猫取名“黑咖啡”，它只吃鸡肉。你养猫吗？';
  append(s, command('talk', intro), proposal({ anchors: ['橘猫', '养猫'] }));
  rememberPlayer(s, lastTurn(s));
  assert.equal(s.episodes.at(-1)?.owner, 'about');
  assert.ok(s.episodes.at(-1)?.cues.includes('黑咖啡'));
  assert.ok(!s.episodes.at(-1)?.cues.includes('养猫'));
  s.day = 4;
  const c = command('talk', '你记得我家门口那只橘猫的外号吗？谁取的？');
  const t = testimony(s, c);
  assert.ok(t.exact.includes('黑咖啡'));
  assert.equal(t.relation, '哥哥');
  assert.match(missingAnswer(t, '不记得。'), /黑咖啡/);
  assert.match(missingAnswer(t, '黑咖啡，你弟取的吧。'), /哥哥/);
  assert.equal(missingAnswer(t, '你哥起的，黑咖啡。'), '');
  s.episodes.at(-1)!.suppressed = true;
  assert.equal(testimony(s, c).quotes.length, 0);
});
test('an unquoted name in the next sentence belongs to the same anecdote, not every visit to that place', () => {
  const s = fresh();
  const intro = '我在前厅有个贴纸，画了一颗紫色核桃。它叫咸蛋，我妹画的。你喜欢吃什么？';
  append(s, command('talk', intro), proposal({ anchors: ['贴纸', '紫色核桃', '咸蛋', '前厅'] }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  rememberPlayer(s, lastTurn(s));
  s.day = 4;
  const found = testimony(s, command('talk', '紫色核桃贴纸的名字是什么来着？谁画的？'));
  assert.deepEqual(found.exact, ['咸蛋']);
  assert.equal(found.relation, '妹妹');
  assert.ok(!found.quotes[0].text.includes('喜欢吃'));
  assert.equal(recall(s, '我要去前厅', []).length, 0);
  assert.ok(recall(s, '咸蛋', [])[0].original.includes('紫色核桃'));
});
test('queries about what the companion said recover her original numbers and respect revocation', () => {
  const s = fresh(),
    spoken = '明晚八点，我坐第七排倒数第三个位置。';
  append(s, command('talk', '我买哪天的票？'), proposal({ line: spoken }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const agree = command('talk', '说定了，明晚八点，坐你旁边。你带什么吃的？');
  append(s, agree, proposal());
  recordAgreement(s, agree, '', '');
  assert.equal(s.threads[0].text, '说定了，明晚八点，坐你旁边。');
  s.day = 2;
  assert.match(agreements(s)[0], /今天/);
  assert.equal(herPlans(s)[0].指第几天, 2);
  const q = command('talk', '昨天你说你自己坐哪里来着？');
  const { witness } = sceneTask(s, q);
  assert.equal(witness.quotes[0].text, spoken);
  assert.match(missingAnswer(witness, '在最后一排。'), /第七排/);
  assert.equal(missingAnswer(witness, '第七排倒数第三个。'), '');
  const exactRepeat = proposal({
    action: '',
    line: '我坐第七排倒数第三个位置。',
    change: '我坐第七排倒数第三个位置。',
  });
  assert.equal(continuityIssue(exactRepeat, s, q, true), '');
  s.threads[0].state = 'cancelled';
  assert.equal(herPlans(s).length, 0);
  s.day = 3;
  s.threads[0].state = 'open';
  assert.equal(agreements(s).length, 0);
  assert.equal(herPlans(s).length, 0);
});
test('place names preserve all distinct authored destinations and avoid descriptive duplicates', () => {
  assert.deepEqual(
    mergePlaces(
      ['汽水铺的小窗', '渡轮码头', '放映室', '新放映室'],
      ['汽水铺小窗', '宁静渡轮码头', '狭小放映室', '夜市']
    ),
    ['汽水铺的小窗', '渡轮码头', '放映室', '新放映室', '夜市']
  );
});
test('remembering promises, changing routes and asking for no more apologies still require context', () => {
  const ordinary = [
    '你昨天说过了要教我骑车，现在就走吧',
    '别再提醒我了，我记得',
    '我们换条路走吧，海边那条风大',
    '不要再说对不起了，我没生气',
    '刚才说过了，明天在码头等我。',
    '你以前跟我说过了？',
  ];
  assert.deepEqual(
    ordinary.filter((text) => changesSubject(command('talk', text))),
    []
  );
  for (const text of [
    '换个话题吧',
    '这个说过了。',
    '别再提这件事',
    '别再解释了，走吧。',
    '不要再说这个了',
    '这件事你已经说过了！',
  ]) {
    assert.ok(changesSubject(command('talk', text)), text);
  }
  assert.ok(changesSubject(command('divert')));
});

test('a request to change topic overrides reminder words and repeated responses', () => {
  const s = fresh();
  const old = proposal({ action: '她调了一次游丝。', line: '别催，游丝刚理顺，再急也变不回原来的直。' });
  append(s, command('talk', '这块表能修好吗？'), old);
  s.episodes.push({ ...rememberTurn(lastTurn(s)), pinned: true });
  const c = command('talk', '你上次说过了，不要再解释这个场景了，试试另外一条路。');
  assert.equal(sceneTask(s, c).memories.length, 0);
  const draft = proposal({ action: '她重新合上盒盖。', line: '别催，刚理顺的，急也没用。' });
  assert.match(continuityIssue(draft, s, c), /相同的话头/);
  assert.equal(
    continuityIssue(
      proposal({ action: '', line: '我小时候偷偷去学过踢踏舞。', change: '偷偷去学过踢踏舞' }),
      s,
      command('talk', '你有特别的爱好吗？')
    ),
    ''
  );
});
test('a repaired fixture is a lasting state change, and a scene cannot replay its last gesture or explain its purpose', () => {
  const s = fresh();
  append(
    s,
    command('begin'),
    proposal({ action: '她把胶片塞回铁盒，关小玻璃窗。', line: '这台老机器修好了。', change: '关小玻璃窗' })
  );
  assert.equal(changes(s)[0][2], '这台老机器修好了');
  const issue = (action: string) =>
    continuityIssue(proposal({ action, change: action, line: '买过票了。' }), s, command('act'));
  assert.match(issue('她指尖顿住，将胶片重新卷好塞回铁盒。'), /刚刚做过/);
  assert.match(issue('他走了。这一幕埋下了一个意想不到的伏笔。'), /系统/);
});
test('ending a scene by free text, without a skip button, cuts directly to the consequences', () => {
  const s = fresh();
  const c = command('talk', '我安静地把整场看完，散场灯亮起才起身。');
  assert.ok(skipsTime(c.text));
  assert.match(continuityIssue(proposal({ action: '她在看台等待开场。' }), s, c), /结束/);
  assert.match(
    continuityIssue(proposal({ action: '走廊灯光熄灭，观众席只余银幕微光。', line: '坐稳了。' }), s, c),
    /结束/
  );
  assert.equal(
    continuityIssue(proposal({ action: '散场后，她合上手里的节目单。', line: '铅笔借我。' }), s, c),
    ''
  );
  assert.equal(skipsTime('如果看完以后，明天去哪里？'), false);
  assert.equal(skipsTime('我还没把电影看完。'), false);
  assert.equal(skipsTime('你等到打烊会不会太累？'), false);
  assert.ok(skipsTime('我坐到落幕。你饿吗？'));
});
test('a visible result can settle a wish even when the narrator only marked progress', async () => {
  const s = fresh();
  s.goal = '亲手做完一套陶杯';
  const proof = '我已经做完了这套陶杯';
  const draft = proposal({ line: proof, goalStatus: 'advanced' });
  await checkWish(
    fake((t) =>
      t.name === 'outcome'
        ? { kind: 'complete', observed: '做完了这套陶杯', missing: '' }
        : { result: 'fulfilled', requirement: '制成陶杯', basis: '2' }
    ),
    s,
    command('act'),
    draft
  );
  assert.equal(draft.goalStatus, 'achieved');
  assert.equal(draft.goalProof, proof);
  const unsupported = proposal({ line: '陶杯终于出窑了。', goalStatus: 'advanced' });
  await checkWish(
    fake(() => ({ result: 'fulfilled', requirement: '制成陶杯', basis: '48' })),
    s,
    command('act'),
    unsupported
  );
  assert.equal(unsupported.goalStatus, 'advanced');
  s.goal = '修好走得过快的挂钟';
  const action = '她拧紧最后一颗螺丝。秒针的跳动逐渐平稳，滴答声恢复沉稳节奏。';
  const implicit = proposal({ action, goalStatus: 'achieved' });
  await checkWish(
    fake((t) =>
      t.name === 'outcome'
        ? { kind: 'complete', observed: '滴答声恢复沉稳节奏', missing: '' }
        : { result: 'fulfilled', requirement: '恢复正常走时', basis: '2' }
    ),
    s,
    command('resolve'),
    implicit
  );
  assert.equal(implicit.goalProof, '秒针的跳动逐渐平稳，滴答声恢复沉稳节奏。');
  s.criterion = { goal: s.goal, necessary: '挂钟走时恢复正常速度', insufficient: '换零件' };
  const component = proposal({
    action: '她把挂钟挂回墙上。',
    line: '别让刚修好的发条再碰到水。',
    goalStatus: 'advanced',
  });
  await checkWish(
    fake(() => ({ result: 'fulfilled', requirement: '走时正常', basis: '2' })),
    s,
    command('meet'),
    component
  );
  assert.equal(component.goalStatus, 'advanced');
});
test('using a borrowed object cannot establish a purchase even if the writer and both readers agree', async () => {
  const s = fresh();
  s.goal = '攒够钱买下那辆旧车。';
  const action = '她把车推到门口，调试车上的照明灯。';
  const model = fake((t) =>
    t.name === 'wish'
      ? { result: 'fulfilled', requirement: '付款购入旧车', basis: '1' }
      : { kind: 'complete', observed: action, missing: '' }
  );
  const p = proposal({ action, line: '总算到了。', goalStatus: 'achieved', goalProof: action });
  await checkWish(model, s, command('continue'), p);
  assert.equal(p.goalStatus, 'advanced');
  assert.equal(p.goalProof, '');
  for (const sentence of [
    '她给旧车拍下了好多照片。',
    '车是借的，明天才付钱。',
    '等攒够了我就买下来。',
    '她没买下那辆车。',
    '车买下来了吗？',
  ])
    assert.equal(paidExchange(s.goal, sentence), false, sentence);
  for (const sentence of [
    '她付清了最后一笔尾款，店主递来钥匙。',
    '我已经买下它了。',
    '摊主点清现金，找零后交货。',
  ])
    assert.equal(paidExchange(s.goal, sentence), true, sentence);
  assert.equal(paidExchange('让陌生人自愿掏钱再买一份。', '第二份我请客。'), false);
  assert.equal(paidExchange('让陌生人自愿掏钱再买一份。', '顾客自己付了钱，又要了一份。'), true);
  assert.equal(paidExchange('修好上周买下的旧车。', action), true);
});
test('an observed outcome may satisfy a criterion with different words, but an invented excerpt never does', async () => {
  const s = fresh();
  s.goal = '修好一只走得过快的怀表';
  s.criterion = { goal: s.goal, necessary: '怀表走时恢复正常节奏，不再过快', insufficient: '更换了零件' };
  const action = '千粒将表壳重重合拢，指尖抹去齿轮缝隙里的机油，表盘秒针平稳跳动。';
  for (const [words, ok] of [
    ['秒针平稳跳动', true],
    ['恢复正常节奏', false],
  ] as const) {
    const draft = proposal({ action, line: '成了。', goalStatus: 'achieved', goalProof: action });
    const model = fake((t) =>
      t.name === 'wish'
        ? { result: 'fulfilled', basis: '1', requirement: s.criterion?.necessary }
        : t.name === 'outcome'
          ? { kind: 'complete', observed: words, missing: '' }
          : undefined
    );
    await checkWish(model, s, command('advance'), draft);
    assert.equal(draft.goalStatus, ok ? 'achieved' : 'advanced');
    assert.equal(draft.goalProof, ok ? action : '');
  }
});
test('an unsupported early ending is downgraded even if it quotes real prose', async () => {
  const s = fresh();
  s.goal = '从片头看到片尾做一回观众';
  const proof = '她把散在座椅间的票根收起来';
  const draft = proposal({ action: proof + '。', goalProof: proof, goalStatus: 'achieved' });
  const m = fake(() => ({ result: 'fulfilled', requirement: '全程观看', basis: '1' }));
  assert.equal(await checkWish(m, s, command('talk', '看完了'), draft), '');
  assert.equal(draft.goalStatus, 'advanced');
  assert.doesNotMatch(JSON.stringify(m.requests[0].data), /achieved/);
  const answer = await checkWish(m, s, command('resolve'), { ...draft, goalStatus: 'achieved' });
  assert.match(answer, /没有直接回答/);
});

test('an interval cannot be certified by a quote about only one endpoint, even when both readers are wrong', async () => {
  const s = fresh();
  s.goal = '从片头看到片尾做一回观众';
  const line = '片尾曲响完，我盯着黑屏发愣，没听见你叹气。';
  const p = proposal({ line, goalStatus: 'achieved', goalProof: line });
  const bothWrong = fake((t) =>
    t.name === 'wish'
      ? { result: 'fulfilled', requirement: '全程', basis: '2' }
      : { kind: 'complete', observed: '片尾曲响完，我盯着黑屏发愣', missing: '' }
  );
  await checkWish(bothWrong, s, command('advance'), p);
  assert.equal(p.goalStatus, 'advanced');
  assert.ok(coversDuration(s.goal, '我从开场一直坐到最后一秒。'));
  assert.ok(coversDuration(s.goal, '整场我都坐在后排。'));
  assert.ok(!coversDuration('全程陪妹妹跑完接力赛', '我赶到时她已经冲过终点。'));
  assert.ok(coversDuration('从山顶走到车站', '我到车站了。'));
});
