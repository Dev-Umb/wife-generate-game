import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autumn, until, input } from './autumn-session.ts';
import { command, lastTurn } from '../story/types.ts';
import { sceneTask, play } from '../story/engine.ts';
import { moments, asksForEvent, recallEvent } from '../story/recollection.ts';
import { countedObjects } from '../story/memory.ts';
import { playerOptions, playable } from '../story/options.ts';
import { testimony } from '../story/testimony.ts';
import { travelInProse } from '../story/commands.ts';
import { settingIssue, departures, outOfFrame, stage } from '../story/setting.ts';
import { settlement } from '../story/continuity.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';

test('the name of an object can evoke an unprompted shared scene beyond a whole-day result', () => {
  assert.deepEqual([...countedObjects('我把那一件最重要的事交给你，只是点盏灯。')], ['盏灯']);
  for (const i of [36, 37]) {
    const s = until(i),
      c = input(i);
    const { memories } = sceneTask(s, c);
    assert.equal(memories[0].id, 'scene:' + s.turns[17].id);
    assert.match(memories[0].original, /认得出岸/);
    assert.doesNotMatch(JSON.stringify(memories), /戴皇冠的沙丁鱼/);
  }
});
test('a conversation about a previous event searches witnessed turns, never solo drawings, notes, or suppressed scenes', async () => {
  const s = until(36),
    q = '还记得第二天我在记分板上画了什么吗？';
  const all = moments(s, q);
  assert.ok(all.every((t) => t.day === 2 && t.id !== s.turns[8].id));
  const m = fake(() => ({ first: '0', quote: '' }));
  await recallEvent(m, s, command('talk', q));
  assert.equal(m.requests[0].name, 'recollection');
  assert.doesNotMatch(JSON.stringify(m.requests), /沙丁鱼|捕手面罩/);
  const mute = s.episodes.find((e) => e.id === 'scene:' + s.turns[17].id)!;
  const lamp = input(37);
  assert.ok(moments(s, lamp.text).includes(s.turns[17]));
  mute.suppressed = true;
  assert.ok(!moments(s, lamp.text).includes(s.turns[17]));
  assert.equal(asksForEvent(s, command('talk', '要不要去看看昨天说的是什么？')), false);
  assert.equal(asksForEvent(s, command('talk', '你猜我昨晚画的是什么？')), false);
  assert.equal(asksForEvent(s, command('talk', '还记得你小时候最喜欢的玩具是什么吗？')), false);
  assert.ok(asksForEvent(s, lamp));
  assert.deepEqual(moments(s, '第九天见过谁？'), []);
});
test('the chosen clause switches speaker without changing the archived original or mixing in a second anecdote', async () => {
  const s = until(37),
    c = input(37),
    old = s.turns[17].text;
  const model = fake((t) =>
    t.name === 'recollection'
      ? {
          first: '1',
          quote: '云海太深',
          line: '你怕路灯冷',
          title: '归途',
          mood: 'calm',
          extra: '',
          second: '0',
        }
      : undefined
  );
  const event = await recallEvent(model, s, c);
  assert.deepEqual(event?.ids, [s.turns[17].id]);
  assert.match(event!.reply.line, /你在窗户.*我还能认得出岸/);
  assert.equal(s.turns[17].text, old);
  assert.equal(model.requests.length, 1);
  const wrong = fake(() => ({
    first: '1',
    quote: '桥下的萤火虫',
    line: '我才不喜欢萤火虫。',
    title: '河畔',
    mood: 'glad',
  }));
  assert.equal(await recallEvent(wrong, s, c), undefined);
  assert.equal(wrong.requests.length, 2);
  for (const [relation, expected] of [
    ['answers', true],
    ['unclear', false],
  ] as const) {
    const mixed = fake((t) =>
      t.name === 'recollection'
        ? { first: '0', quote: '万一云海太深', line: '因为怕你迷路。', title: '一直亮着', mood: 'calm' }
        : { evidence: '万一云海太深，你还能认得出岸。', relation }
    );
    const result = await recallEvent(mixed, s, c);
    assert.equal(!!result, expected);
    assert.equal(mixed.requests[1].name, 'verify_memory');
    assert.ok(!JSON.stringify(mixed.requests[1].data).includes('怕你迷路'));
    assert.match(JSON.stringify(mixed.requests[1].data), /为什么说要留这盏灯/);
    assert.doesNotMatch(JSON.stringify(mixed.requests[1].data), /挑的这个颜色|扶稳梯子/);
  }
});
test('a question about a past intention has the original time and place, without the invented lead-in', async () => {
  const s = until(38),
    c = input(38);
  const model = fake((t) =>
    t.name === 'recollection'
      ? {
          first: '0',
          quote: '那缆车要是停了',
          extra: '我就游回去找你',
          second: '0',
          line: '我收回承诺啦。那缆车要是停了，我就游回去找你。',
          title: '过河',
          mood: 'calm',
        }
      : { evidence: '我就游回去找你', relation: 'answers' }
  );
  const result = await recallEvent(model, s, c);
  assert.equal(result?.reply.line, s.turns[16].scene.line);
  assert.deepEqual(result?.ids, [s.turns[16].id]);
  const data = JSON.stringify(model.requests[1].data);
  assert.match(data, /深夜/);
  assert.match(data, /山脚下招租的旧洗衣店/);
  assert.doesNotMatch(data, /收回承诺/);
});
test('two player promises or identities can be recovered from different clauses in a single source', async () => {
  const s = { ...autumn, day: 8 };
  const c = command('talk', '昨晚我说记分板上那条戴皇冠的鱼是谁来着？还记得我答应明年要替你留什么吗？');
  const model = fake(() => ({
    first: '1',
    quote: '沙丁鱼是你',
    second: '1',
    extra: '最后一炉',
    line: '你。',
    title: '过云海',
    mood: 'glad',
  }));
  const event = await recallEvent(model, s, c);
  assert.deepEqual(event?.ids, [s.turns[40].id]);
  assert.match(event!.reply.line, /沙丁鱼是你.*最后一炉.*你给我留一只/);
  assert.doesNotMatch(event!.reply.line, /梯子|橘子|我给你留/);
  assert.equal(model.requests.length, 1);
});
test('a new activity containing one earlier word is not a request to recite a line', () => {
  assert.deepEqual(testimony(until(26), input(26)).exact, []);
  const s = until(24);
  const place = s.places.at(-1);
  assert.equal(travelInProse(s, input(24)), place);
  for (const q of [
    '我拎着面粉打算来到旧洗衣店',
    '明天我准备去旧洗衣店。',
    '我抱着纸盒，问她要不要去旧洗衣店？',
    '“我扛着板子来到旧洗衣店。”',
  ])
    assert.equal(travelInProse(s, command('talk', q)), undefined);
});
test('suggested responses do not import workplace tools, reopen a resolved goal, or claim a correct answer was forgotten', async () => {
  const model = fake((t) => (t.name === 'options' ? { options: ['陪我走走吧', '这回听你的。'] } : undefined));
  for (const [i, options] of [
    [4, ['我把烤箱温度调低两度', '我转身去揉面团']],
    [19, ['罚你没记住', '你忘了第一天的名字吧']],
    [26, ['你先把那封信投了吧，我等着看结果', '去检查烤箱']],
  ] as const) {
    const s = until(i),
      p = proposal({ ...autumn.turns[i].scene, options: [...options] });
    await playerOptions(model, s, input(i), p);
    assert.deepEqual(p.options, ['陪我走走吧', '这回听你的。']);
  }
  const s = until(19);
  assert.equal(playable(s, input(19), '你告诉她已经收到'), false);
  const p = proposal({ action: '她拿出烤箱的说明书。', options: ['我检查烤箱的电源', '要从哪一页读起？'] });
  await playerOptions(model, fresh(), command('talk', '烤箱在这里。'), p);
  assert.equal(p.options[0], '我检查烤箱的电源');
});

test('a physical departure can still be mentioned, but no longer handled', () => {
  const check = (text: string, action: string) =>
    settingIssue(fresh(), command('talk', text), proposal({ action }));
  assert.deepEqual(departures('等到今天的信筒升进云里，才转过身。'), ['信筒']);
  assert.ok(settingIssue(until(4), input(4), autumn.turns[4].scene));
  assert.ok(settingIssue(until(4), input(4), proposal({ action: '她把信纸塞进即将升空的朱红慢信筒。' })));
  assert.ok(
    settingIssue(until(4), input(4), proposal({ action: '她看着空荡荡的朱红信筒，把纸船揉成一团。' }))
  );
  assert.ok(settingIssue(until(4), input(4), proposal({ action: '她走向尚未升空的信筒，将信投了进去。' })));
  assert.ok(check('火车已经开走了。', '她来到火车旁，拉开车门。'));
  assert.equal(check('火车已经开走了。', '她看着空荡荡的月台，向火车的方向挥手。'), '');
  assert.ok(check('渡船已经驶离了码头。', '她登上那艘渡船。'));
  assert.ok(check('风筝缓缓飞远。', '她一把抓住风筝。'));
  assert.equal(check('风筝飞走了。', '她摸到风筝留下的线头。'), '');
  assert.equal(check('风筝飞走了。', '她抓起另一只风筝。'), '');
  assert.equal(check('等到渡船已经驶离了码头。', '她看着渡船渐渐消失。'), '');
  assert.equal(check('要是渡船驶离码头就晚了。', '她登上渡船。'), '');
  assert.equal(check('“我看见渡船驶离码头了。”', '她拍了拍渡船的船舷。'), '');
});
test('the role can talk about going somewhere, but cannot operate another shop without moving', () => {
  const s = until(4);
  assert.ok(outOfFrame(s, '她走向对街面包房，重重敲响了门。'));
  assert.ok(outOfFrame(s, '她钻进巷口面包房。'));
  assert.ok(!outOfFrame(s, '她走向对街面包房的方向，停在楼梯口。'));
  assert.ok(!outOfFrame(s, '她走到邮局大厅门口，把迟到的同事喊住。'));
  assert.ok(!outOfFrame(s, '她推开邮局大厅的门，把申请表拍在桌上。'));
  assert.ok(!outOfFrame(s, '她走向邮局大厅，敲了敲门。'));
  assert.ok(!outOfFrame(s, '明天要是来到巷口面包房，我会带早饭。'));
  assert.ok(!outOfFrame({ ...s, location: '巷口面包房' }, '她走进面包房。'));
  assert.equal(stage({ ...s, remote: true }, input(4)), undefined);
  assert.deepEqual(stage(s, input(4))?.已经离开此处, ['信筒']);
});
test('free writing skips the suggestion request, with all consistency checks intact', async () => {
  const s = fresh(),
    m = fake(),
    r = await play(s, command('begin'), m, undefined, undefined, { suggestions: false });
  assert.deepEqual(lastTurn(r).scene.options, []);
  assert.ok(m.requests.some((t) => t.name === 'scene'));
  assert.ok(!m.requests.some((t) => t.name === 'options'));
  const defaultModel = fake();
  const withChoices = await play(s, command('begin'), defaultModel);
  assert.equal(lastTurn(withChoices).scene.options.length, 2);
  assert.equal(lastTurn(withChoices).scene.line, lastTurn(r).scene.line);
});
test('departed objects are reconstructed from this day only, with player-private turns excluded', () => {
  const s = fresh(),
    c = command('talk', '回过头。'),
    p = proposal({ action: '她抓起那只风筝。' });
  append(s, command('talk', '风筝飞走了。'), proposal({ action: '她拉住线轴。' }));
  assert.ok(settingIssue(s, c, p));
  assert.equal(settingIssue({ ...s, day: 2 }, c, p), '');
  assert.equal(settingIssue(s, command('talk', '风筝又回来了。'), p), '');
  s.turns[0].remote = true;
  s.turns[0].scene.line = '';
  assert.equal(settingIssue(s, c, p), '');
});
test('a travelling fixture belongs to its place and schedule, but returns on the next morning', () => {
  const s = until(40),
    c = input(40),
    p = autumn.turns[40].scene;
  assert.match(settingIssue(s, c, p), /离场时间/);
  assert.match(settingIssue({ ...s, period: 1 }, c, p), /地点/);
  assert.equal(settingIssue({ ...s, day: 8, period: 1, location: '邮局露台' }, c, p), '');
  assert.equal(
    settingIssue(
      s,
      c,
      proposal({ action: '她从外套口袋取出一把零钱。', line: '明天的慢信筒，我会想你的。' })
    ),
    ''
  );
});
test('telling her about a drawing does not transport the surface it was drawn on', () => {
  const s = until(40),
    c = input(40);
  const p = proposal({ action: '她凑近看清记分板上戴皇冠的沙丁鱼图案。' });
  assert.match(settingIssue(s, c, p), /实物/);
  assert.equal(settingIssue(s, command('talk', '我翻出记分板的照片给她。'), p), '');
  assert.equal(settingIssue(s, c, { ...p, action: '她凑近看清手机上记分板的照片。' }), '');
  assert.equal(settingIssue(s, c, { ...p, action: '她抬头看着你。', line: '你说记分板上的鱼是你？' }), '');
  assert.match(settingIssue(until(17), input(17), autumn.turns[17].scene), /对白/);
});
test('closing a settled chapter uses the player’s final choice, without running its old plan or reopening the goal', async () => {
  const s = until(40),
    c = input(40),
    { task, afterChoice } = sceneTask(s, c);
  assert.ok(afterChoice);
  const context = JSON.stringify(task.data);
  assert.ok(context.includes(c.text));
  assert.ok(!context.includes(s.goal));
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({
          action: '迟棠把额头轻轻抵在你的肩上。',
          line: '那我得学会游泳了。',
          goalStatus: 'open',
          goalProof: '',
          next: '',
          item: '',
          discovery: '',
        })
      : undefined
  );
  const result = await play(s, c, m);
  assert.equal(result.chapters.length, 1);
  assert.equal(settlement(result)?.id, s.turns[20].id);
  assert.equal(lastTurn(result).scene.line, '那我得学会游泳了。');
  assert.ok(!m.requests.some((t) => t.name === 'decision'));
  assert.equal(
    sceneTask({ ...s, turns: s.turns.filter((t) => t.id !== s.turns[20].id) }, c).afterChoice,
    false
  );
});

test('asking for the name of a new thing cannot borrow the name that the same person gave a different thing', async () => {
  const s = until(37);
  for (const q of [
    '我妹妹给小猫取的名字你还记得是什么吗？',
    '还记得我小时候养的那只小猫叫什么名字吗？',
    '你记得我外婆养的金鱼叫什么名字吗？',
  ]) {
    const c = command('talk', q);
    assert.deepEqual(testimony(s, c).exact, []);
    assert.equal(moments(s, q).length, 0);
    const model = fake((t) =>
      t.name === 'uncertain'
        ? { word: '', line: '想不起来，给我一点提示吧。', mood: 'shy', title: '想了又想' }
        : undefined
    );
    const t = lastTurn(await play(s, c, model));
    assert.deepEqual(t.recalled, []);
    assert.match(t.scene.line, /想不起来/);
    assert.ok(!model.requests.some((t) => t.name === 'scene'));
    assert.doesNotMatch(JSON.stringify(model.requests.filter((t) => t.name === 'uncertain')), /好大一个洞/);
  }
  assert.deepEqual(testimony(s, command('talk', '还记得我妹妹给那只面包取了什么名字吗？')).exact, [
    '好大一个洞',
  ]);
});
test('a direct question about a private act receives no privileged access; a made-up answer is discarded', async () => {
  const s = until(37);
  const c = command('talk', '还记得我第二天独自在球场给记分板画了什么吗？');
  let n = 0;
  const m = fake((t) => {
    if (t.name === 'recollection')
      return {
        first: '0',
        quote: '谁偷吃了',
        line: '我哪记得，我只记得有人说谁偷吃了。',
        title: '早饭',
        mood: 'calm',
      };
    if (t.name === 'uncertain')
      return {
        word: '',
        line: ++n === 1 ? '我记得，是只海狮。' : '没看见，队长。给个提示？',
        mood: 'calm',
        title: '慢了一拍',
      };
    if (t.name === 'options') return { options: ['我画了一只金毛狮子', '待会儿去一趟吧。'] };
  });
  const next = await play(s, c, m);
  assert.equal(n, 2);
  assert.deepEqual(lastTurn(next).recalled, []);
  assert.match(lastTurn(next).scene.line, /没看见/);
  assert.deepEqual(lastTurn(next).scene.options, ['待会儿去一趟吧。']);
  assert.doesNotMatch(JSON.stringify(m.requests), /沙丁鱼|捕手面罩/);
  assert.doesNotMatch(JSON.stringify(next.turns.at(-1)), /海狮/);
  assert.equal(asksForEvent(s, command('talk', '还记得明天该怎么去南边吗？')), false);
});
test('an answer supplied by the authored backstory is allowed even before the first memory of the event', async () => {
  const s = fresh();
  s.seed.playerRole = '我给小猫取名叫栗团。';
  const m = fake((t) =>
    t.name === 'uncertain'
      ? { word: '栗团', line: '你取的，叫栗团。', title: '小猫', mood: 'calm' }
      : undefined
  );
  append(s, command('begin'), proposal());
  const r = await play(s, command('talk', '还记得我给小猫取了什么名字吗？'), m);
  assert.match(lastTurn(r).scene.line, /栗团/);
});

test('quoting a questioner must not hide the other person’s reply or the second half of it', async () => {
  const s = fresh();
  const original = '早上还在睡觉呢。要出门就摇铃。';
  append(s, command('talk', '我想每天早点出门。'), proposal({ line: original }));
  s.day = 2;
  for (const second of [false, true]) {
    const c = command('talk', '昨天我说我想早点出门，你是怎么回我的？' + (second ? '信号是什么？' : ''));
    const m = fake((t) => {
      if (t.name !== 'recollection') return;
      return {
        first: '1',
        quote: '早上还在睡觉呢',
        second: second ? '1' : '0',
        extra: second ? '摇铃' : '',
        line: second ? original : '早上还在睡觉呢。',
        title: '门铃',
        mood: 'glad',
      };
    });
    const answer = await recallEvent(m, s, c);
    assert.match(JSON.stringify(m.requests[0].data), /要出门就摇铃/);
    assert.deepEqual(answer?.ids, [s.turns[0].id]);
    if (second) assert.match(answer!.reply.line, /摇铃/);
  }
});
