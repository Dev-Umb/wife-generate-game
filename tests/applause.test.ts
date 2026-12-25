import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, input, applause, offer } from './applause-session.ts';
import { append, fresh, fake, proposal } from './fixtures.ts';
import { correspondence, correspondenceIssue } from '../story/correspondence.ts';
import { obligation, obligationIssue } from '../story/obligations.ts';
import { outOfFrame } from '../story/setting.ts';
import { continuityIssue } from '../story/continuity.ts';
import { lifeEvents } from '../story/timeline.ts';
import { asksForEvent, moments, recallEvent } from '../story/recollection.ts';
import { play, sceneTask } from '../story/engine.ts';
import { playerView, original, episodeText, isMuted, recall } from '../story/memory.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command, lastTurn } from '../story/types.ts';
import { travelInProse, meetsHere, addressedMessages } from '../story/commands.ts';

test('an arrival before a purpose clause, a meeting, and a reported result have distinct effects', () => {
  for (const [i, expected] of [
    [8, '江滨舞池'],
    [18, '江滨舞池'],
    [30, '燕子电影院'],
    [35, '燕子电影院'],
  ] as const) {
    const a = before(i),
      c = input(i);
    assert.equal(travelInProse(a, c), expected);
    assert.equal(meetsHere(a, c, expected), i === 18);
  }
  const a = before(18);
  for (const raw of [
    '我准备去江滨舞池跟钟弥碰头。',
    '我打算明天去江滨舞池。',
    '我会想起那天我去江滨舞池。',
    '如果没下雨，我去江滨舞池和钟弥碰头。',
    '我去江滨舞池和钟弥碰头，可以吗？',
    '我跟人说：“我去江滨舞池和钟弥碰头。”',
    '我希望她去江滨舞池。',
    '明天，我去江滨舞池。',
    '我去江滨舞池旁边的茶馆。',
  ]) {
    const c = command('advance', raw);
    assert.equal(travelInProse(a, c), undefined, raw);
    assert.equal(meetsHere(a, c), false, raw);
  }
  for (const raw of [
    '我去江滨舞池等你。',
    '我到江滨舞池，打算和你碰头。',
    '我到江滨舞池，不和你碰头。',
    '我到江滨舞池，和你碰头之前先去买瓶水。',
    '我已经去江滨舞池，约好明天和你会合。',
  ]) {
    const c = command('advance', raw);
    assert.equal(travelInProse(a, c), '江滨舞池');
    assert.equal(meetsHere(a, c, '江滨舞池'), false);
  }
});

test('a message from a new place is a call, with a separate original for the sender', async () => {
  const s = before(9);
  const c = input(9);
  const local = '我悄悄把蓝围巾藏在长椅下。';
  c.text = local + c.text;
  const expected = '领舞的，今晚你来不来？不耽误你干正事。';
  assert.equal(addressedMessages(s, c)?.delivered, expected);
  for (const text of [
    '我想给钟弥发消息：“来吗？”',
    '我给桂姨发消息：“几点？”',
    '她给你发消息：“再见。”',
    '“我给你发消息”我说。',
  ]) {
    assert.equal(addressedMessages(s, command('talk', text))?.delivered, undefined);
  }
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({
          action: '',
          line: '等我忙完就去，给我留两分钟。',
          item: '',
          goalStatus: 'open',
          change: '等我忙完就去',
        })
      : undefined
  );
  const next = restoreArchive(archiveText(await play(s, c, m)));
  const t = lastTurn(next);
  assert.equal(t.location, '江滨舞池');
  assert.equal(t.remote, true);
  assert.equal(t.text, expected);
  assert.equal(playerView(next, t), c.text);
  assert.ok(!isMuted(next, t.id));
  assert.doesNotMatch(original(t), /蓝围巾|我跟上桂姨/);
  assert.doesNotMatch(JSON.stringify(m.requests), /蓝围巾|我跟上桂姨/);
  const visible = recall(next, '长椅 围巾 藏起来', []);
  assert.doesNotMatch(JSON.stringify(visible), /蓝围巾/);
  assert.ok(!forkAt(next, lastTurn(s).id).episodes.some((e) => e.body?.includes('蓝围巾')));
});

test('a private night at work is never supplied to subsequent shared dialogue', async () => {
  const s = before(16);
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({
          action: '',
          line: '我猜是你画的猫。',
          item: '',
          goalStatus: 'open',
          change: '我猜是你画的猫',
        })
      : undefined
  );
  await play(s, input(16), m);
  assert.ok(m.requests.some((t) => t.name === 'scene'));
  assert.doesNotMatch(JSON.stringify(m.requests), /蓝色蜗牛|没打算寄出|片尾那条狗/);
  const beforeReveal = before(34);
  assert.doesNotMatch(
    JSON.stringify(sceneTask(beforeReveal, command('talk', '你见过我的信封吗？')).task),
    /蓝色蜗牛|蓝蜗牛|片尾那条狗/
  );
  const learned = applause.episodes.find((e) => e.id === 'scene:' + applause.turns[34].id)!;
  assert.match(episodeText(applause, learned), /蓝蜗牛/);
});

test('the playable sample and the smaller fixture share the same 41 genuine turns', () => {
  const sample = restoreArchive(
    readFileSync(new URL('../docs/playthrough/applause.afterseven.json', import.meta.url), 'utf8')
  );
  assert.equal(sample.turns.length, 41);
  assert.equal(sample.chapters.length, 1);
  assert.equal(Object.keys(sample.frames).length, 6);
  assert.deepEqual(sample.turns, applause.turns.slice(0, 41));
});

test('a later commitment and an on-time meeting cannot change an arrival into a delay', () => {
  const c = input(18);
  const s = before(18);
  s.remote = false;
  s.location = '江滨舞池';
  assert.match(continuityIssue(proposal({ line: '你迟到了两分钟，正好赶上。' }), s, c), /按时抵达/);
  assert.doesNotMatch(continuityIssue(proposal({ line: '是我迟到了两分钟。' }), s, c), /按时抵达/);
});
test('a relationship change survives a different winning summary, without becoming a new introduction', () => {
  const s = before(25);
  assert.ok(lifeEvents(s).some((e) => e.action.includes('社区活动室拜师回来')));
  const k = s.episodes.find((e) => e.id === 'scene:' + s.turns[13].id)!;
  k.suppressed = true;
  assert.ok(!lifeEvents(s).some((e) => e.action.includes('社区活动室拜师回来')));
});
test('a retired prop cannot hide the actual destination of a submission from writer or reader', async () => {
  const s = before(36);
  const c = input(36);
  const { trail, retired } = sceneTask(s, c);
  assert.ok(retired.includes('白班'));
  assert.match(trail!.quotes.join(' '), /请留意第三只杯子/);
  assert.match(trail!.submission!, /发给了燕子电影院/);
  assert.doesNotMatch(trail!.quotes.join(' '), /出版社|白班/);
  assert.match(correspondenceIssue(trail, applause.turns[36].scene), /否认/);
  assert.match(correspondenceIssue(trail, proposal({ line: '不用打听，我自己去投。' })), /否认/);
  assert.equal(correspondenceIssue(trail, proposal({ line: '我自己去投下一部，谢啦。' })), '');
  const corrected = proposal({
    action: '',
    change: '还没回音',
    line: '还没回音。轮到我给他们一点耐心了。',
    item: '',
    goalStatus: 'open',
  });
  const m = fake((t) => (t.name === 'scene' ? corrected : undefined));
  const result = await play(s, c, m);
  for (const name of ['scene', 'review']) {
    const task = m.requests.find((t) => t.name === name)!;
    assert.match(JSON.stringify(task.data), /发给了燕子电影院/);
  }
  assert.ok(lastTurn(result).recalled.includes('scene:' + s.turns[30].id));
  const early = before(30);
  assert.equal(correspondence(early, c)?.submission, undefined);
  const k = s.episodes.find((e) => e.id === 'scene:' + s.turns[30].id)!;
  k.suppressed = true;
  assert.equal(correspondence(s, c)?.submission, undefined);
});
test('a compound question can ask for an exact title and offer help in the same breath', () => {
  const trail = correspondence(before(43), command('talk', offer));
  assert.equal(trail?.required, '请留意第三只杯子');
  assert.match(correspondenceIssue(trail, proposal({ action: '', line: '你去帮我问问吧。' })), /原名/);
  assert.equal(
    correspondenceIssue(
      trail,
      proposal({ action: '', line: '《请留意第三只杯子》。打听就免了，我自己问。' })
    ),
    ''
  );
});
test('a story about a different project and a planned delivery is not evidence of submission', () => {
  const s = fresh();
  const question = command('talk', '你那篇独幕剧投了没？原名叫什么？');
  const add = (action: string) =>
    append(
      s,
      command('talk', '我不替你递稿。'),
      proposal({ action, cues: ['独幕剧'], line: '好。', item: '' })
    );
  add('她给独幕剧起名《站台以北》。');
  add('她准备明天把独幕剧寄给戏剧社。');
  add('她把随笔发给了校刊。');
  add('她写完独幕剧，把随笔发给了校刊。');
  assert.equal(correspondence(s, question)?.submission, undefined);
  add('她亲手把独幕剧交给了戏剧社。');
  const trail = correspondence(s, question);
  assert.equal(trail?.required, '站台以北');
  assert.match(trail!.submission!, /戏剧社/);
  assert.equal(correspondenceIssue(trail, proposal({ action: '', line: '《站台以北》。还没有回信。' })), '');
  add('她在截止前撤回了独幕剧。');
  assert.equal(correspondence(s, question)?.submission, undefined);
  assert.equal(correspondence(s, command('talk', '小时候看过什么书？')), undefined);
});

test('a guess and a disclosure several days later have separate sources, both visible and neither from the private turn', async () => {
  const s = before(42),
    c = input(42);
  assert.ok(asksForEvent(s, c));
  assert.equal(asksForEvent(s, input(16)), false);
  const parts = moments(s, c.text);
  for (const i of [16, 34]) assert.ok(parts.includes(s.turns[i]));
  assert.ok(!parts.includes(s.turns[15]));
  const model = fake((t) => {
    if (t.name === 'recollection') {
      const a = (t.data as { 共同经历: { 编号: string; 角色: string; 当时你告诉我的事: string }[] }).共同经历;
      return {
        quote: '一张速写',
        first: a.find((e) => e.角色.includes('速写'))!.编号,
        extra: '蓝蜗牛',
        second: a.find((e) => e.当时你告诉我的事.includes('蓝蜗牛'))!.编号,
        line: '我猜是一张速写，后来你说画的是蓝蜗牛。',
        title: '原来如此',
        mood: 'shy',
      };
    }
  });
  const memory = await recallEvent(model, s, c);
  assert.deepEqual(memory?.ids, [s.turns[16].id, s.turns[34].id]);
  assert.doesNotMatch(JSON.stringify(model.requests), /没打算寄出|片尾那条狗/);
  const e = s.episodes.find((ep) => ep.id === 'scene:' + s.turns[34].id)!;
  e.suppressed = true;
  assert.ok(!moments(s, c.text).includes(s.turns[34]));
});

test('an invitation can conflict with a promise to a third person, not with every plan on that date', () => {
  const s = before(33),
    c = input(33);
  const record = obligation(s, c);
  assert.equal(record?.participant, '桂姨');
  assert.deepEqual(record?.ids, ['scene:' + s.turns[25].id]);
  assert.match(obligationIssue(record!, proposal({ line: '好，跟你跳。' })), /桂姨/);
  assert.equal(obligationIssue(record!, applause.turns[33].scene), '');
  assert.equal(obligation(s, command('talk', '要不明天最后这支给我？')), undefined);
  assert.equal(obligation(s, command('talk', '要不倒数第二支给我？')), undefined);
  assert.equal(obligation(s, command('talk', '请把最后一页给我。')), undefined);
  const old = s.episodes.find((e) => e.id === 'scene:' + s.turns[25].id)!;
  old.suppressed = true;
  assert.equal(obligation(s, c), undefined);
});
test('a cancelled shift, an unrelated change and an explicit question are distinct', () => {
  const s = fresh(),
    c = command('talk', '最后那班车跟我去吗？');
  const say = (line: string) => append(s, command('talk', '知道啦。'), proposal({ line, action: '' }));
  say('我答应小郑明天陪他坐最后一班车。');
  s.day++;
  say('今晚聚餐改期了。');
  assert.equal(obligation(s, c)?.participant, '小郑');
  say('小郑说最后一班车取消了。');
  assert.equal(obligation(s, c), undefined);
  say('我答应小郑今天再坐最后一班车？');
  assert.equal(obligation(s, c), undefined);
});
test('a short yes is grounded in the prior question and does not imply consent to a broader request', async () => {
  const s = before(38),
    c = input(38);
  const record = obligation(s, c)!;
  assert.equal(record.scope, '影子');
  assert.deepEqual(record.ids, ['scene:' + s.turns[24].id]);
  assert.match(record.quotes[0], /你愿意/);
  assert.match(record.quotes[1], /印出来卖/);
  assert.match(obligationIssue(record, proposal({ line: '我都答应过了。' })), /原话/);
  const actor = fake((t) => (t.name === 'scene' ? proposal({ ...applause.turns[38].scene }) : undefined));
  const result = await play(s, c, actor, undefined, undefined, { suggestions: false });
  assert.ok(lastTurn(result).recalled.includes(record.ids[0]));
  const writer = actor.requests.find((t) => t.name === 'scene');
  assert.match(JSON.stringify(writer?.data), /只有影子/);
  assert.doesNotMatch(JSON.stringify(actor.requests.map((t) => t.name)), /recollection|uncertain/);
  assert.equal(obligation(s, command('talk', '我那次说好的计划叫什么？')), undefined);
  s.episodes.find((e) => e.id === record.ids[0])!.suppressed = true;
  assert.equal(obligation(s, c), undefined);
});
test('explicit withdrawals of a recording remain with its original terms, and a request alone is no consent', () => {
  const s = fresh(),
    c = command('talk', '街访录音当时说好的公开范围是什么？');
  append(s, command('talk', '街访录音能公开吗？'), proposal({ line: '你先说说打算怎么剪？' }));
  assert.equal(obligation(s, c), undefined);
  append(s, command('talk', '能公开街访录音吗？只用前半段。'), proposal({ line: '可以。' }));
  append(s, command('talk', '好的。'), proposal({ line: '街访录音的授权我收回了。' }));
  const record = obligation(s, c)!;
  assert.equal(record.scope, '前半段');
  assert.match(record.quotes.at(-1)!, /收回/);
});
test('blind guesses by message respect who is guessing and what she could actually perceive', () => {
  const s = before(16),
    c = input(16);
  const check = (line: string) => continuityIssue(proposal({ line, action: '', item: '' }), s, c);
  assert.ok(s.remote);
  assert.match(check('你猜错了，我听见钥匙响了。'), /正在猜/);
  assert.match(check('我看见桌上的东西了。'), /消息/);
  assert.equal(check('是上次的速写本吗？'), '');
  assert.equal(check('我昨天看见那幅画了。我猜是速写本？'), '');
});

test('only the actual addressee hears a private message, even with multiple texts and earlier dialogue', async () => {
  const s = before(16);
  const player = '我给桂姨发消息：“衣柜里还有一瓶梅子酒。”';
  const outgoing = '我给钟弥发消息：“我下班了，晚安。”';
  const text = '“这演出真不错。”' + player + outgoing;
  assert.equal(addressedMessages(s, command('talk', text))?.delivered, '我下班了，晚安。');
  const speech = fake((t) =>
    t.name === 'scene'
      ? proposal({ line: '晚安。今天辛苦啦。', action: '', goalStatus: 'open', item: '' })
      : undefined
  );
  const sent = await play(s, command('talk', text), speech, undefined, undefined, { suggestions: false });
  assert.equal(lastTurn(sent).text, '我下班了，晚安。');
  assert.equal(playerView(sent, lastTurn(sent)), text);
  assert.doesNotMatch(JSON.stringify(speech.requests), /梅子酒/);
  const solo = fake((t) =>
    t.name === 'solo'
      ? {
          title: '门外',
          action: '门外有人提着一双新的胶鞋，沿街叫卖。',
          cues: ['胶鞋'],
          options: [],
          discovery: '',
        }
      : undefined
  );
  const quiet = await play(s, command('talk', player), solo, undefined, undefined, { suggestions: false });
  assert.ok(isMuted(quiet, lastTurn(quiet).id));
  assert.equal(lastTurn(quiet).scene.line, '');
  assert.doesNotMatch(
    JSON.stringify(sceneTask(quiet, command('talk', '还记得我送的东西吗？')).task),
    /梅子酒/
  );
  const together = before(14);
  assert.equal(together.remote, false);
  const visible = await play(together, command('talk', player), speech, undefined, undefined, {
    suggestions: false,
  });
  assert.equal(lastTurn(visible).remote, false);
  assert.doesNotMatch(JSON.stringify(speech.requests), /梅子酒/);
  assert.doesNotMatch(original(lastTurn(visible)), /梅子酒/);
  assert.equal(playerView(visible, lastTurn(visible)), player);
});

test('the director and story both respect the current stage after a success', () => {
  const s = before(25);
  assert.equal(s.location, '夜班车站');
  for (const action of [
    '钟弥溜进七号汽水铺，把攒下的瓶盖倒给桂姨换零钱。',
    '钟弥已经坐在七号汽水铺的柜台里了。',
    '她径直去了社区活动室。',
    '她趴在千鸟百货屋顶的铁栏杆上。',
    '钟弥在千鸟百货屋顶望着来来往往的车辆。',
  ])
    assert.equal(outOfFrame(s, action), true, action);
  for (const action of [
    '钟弥从窗口看到了七号汽水铺的灯光。',
    '钟弥说想去七号汽水铺，明天去。',
    '钟弥回忆起上次溜进七号汽水铺的样子。',
    '她打电话问七号汽水铺的老板娘。',
    '钟弥收到了七号汽水铺的发票。',
    '钟弥在千鸟百货屋顶的照片上画了一只鸟。',
    '屏幕里的人趴在千鸟百货屋顶的铁栏杆上。',
  ])
    assert.equal(outOfFrame(s, action), false, action);
  assert.equal(outOfFrame({ ...s, remote: true }, '她溜进七号汽水铺。'), false);
});

test('a lost second citation triggers two bounded readings, never a lookup in private narration', async () => {
  const s = before(42);
  const c = input(42);
  const reader = () =>
    fake((t) => {
      if (t.name !== 'recollection') return;
      const data = t.data as {
        现在问: string | unknown[];
        共同经历: { 编号: string; 角色: string; 当时你告诉我的事: string }[];
      };
      const guess = data.共同经历.find((u) => u.角色.includes('一张速写'));
      const truth = data.共同经历.find((u) => u.当时你告诉我的事.includes('蓝蜗牛'));
      const blank = {
        first: '0',
        second: '0',
        quote: '',
        extra: '',
        line: '不记得了。',
        title: '信纸',
        mood: 'calm',
      };
      if (Array.isArray(data.现在问))
        return {
          ...blank,
          first: guess?.编号 ?? '0',
          quote: '我猜是一张速写',
          line: '你猜是速写。信上画着一只火星鸟。',
        };
      if (data.现在问.includes('猜') && guess)
        return { ...blank, first: guess.编号, quote: '一张速写', line: '我猜是一张速写。' };
      if (truth)
        return { ...blank, first: truth.编号, quote: '蓝蜗牛', line: '信上画的是蓝蜗牛。杜弦喜欢钟弥。' };
      return blank;
    });
  const model = reader();
  const got = await recallEvent(model, s, c);
  assert.deepEqual(got?.ids, [s.turns[16].id, s.turns[34].id]);
  assert.match(got.reply.line, /我猜.*速写.*蓝蜗牛/);
  assert.doesNotMatch(got.reply.line, /火星鸟|杜弦喜欢钟弥/);
  assert.equal(model.requests.length, 4);
  assert.doesNotMatch(JSON.stringify(model.requests), /没打算寄出|片尾那条狗|火星鸟/);
  s.episodes.find((e) => e.id === 'scene:' + s.turns[34].id)!.suppressed = true;
  const blocked = reader();
  assert.equal(await recallEvent(blocked, s, c), undefined);
  assert.ok(blocked.requests.length <= 4);
});
