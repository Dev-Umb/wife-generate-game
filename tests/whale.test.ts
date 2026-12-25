import test from 'node:test';
import assert from 'node:assert/strict';
import { whale, until, input } from './whale-session.ts';
import { command } from '../story/types.ts';
import { fixtures, fixtureIssue, settingIssue } from '../story/setting.ts';
import { travelInProse } from '../story/commands.ts';
import { testimony, missingAnswer } from '../story/testimony.ts';
import { reachesDestination } from '../story/wish.ts';
import { varyAddress, restingTopics } from '../story/attention.ts';
import { payoffIssue, stageRequest, finalWindow } from '../story/payoff.ts';
import { passedWindow, skipsTime } from '../story/timeline.ts';
import { turningPoints, applyReading, noMovement } from '../story/arc.ts';
import { dayTurns, lastVisits, onReturn, original } from '../story/memory.ts';
import { play, sceneTask } from '../story/engine.ts';
import { playerOptions } from '../story/options.ts';
import { fake, proposal } from './fixtures.ts';
import { continuityIssue } from '../story/continuity.ts';

test('taking the offered tickets is a change even if she glances at them afterwards', () => {
  const s = until(32),
    c = input(32);
  const check = (action: string, text = c.text) =>
    continuityIssue(proposal({ action, line: '明天一起走。', change: action }), s, { ...c, text });
  assert.equal(check('林雾接过船票，盯着远处的水面。'), '');
  for (const action of ['林雾只盯着船票。', '林雾没有接过船票，继续盯着水面。', '她盯着船票，似乎要收下。'])
    assert.match(check(action), /观察|解读/);
  assert.match(check('林雾接过船票，盯着远处的水面。', '我打算把船票递给她。'), /观察|解读/);
});

test('a place on the map can cue a whole earlier encounter but never a call, a solo visit or a muted scene', () => {
  const s = until(11);
  const rooftop = s.turns[5];
  assert.equal(lastVisits(s).size, 1);
  assert.equal(lastVisits(s).get(rooftop.location), rooftop);
  assert.equal(lastVisits(s).has('候船亭'), false);
  assert.equal(lastVisits(s).has('南风小剧场'), false);
  assert.equal(onReturn(s), undefined);
  s.remote = false;
  s.location = rooftop.location;
  const c = command('meet', '我给她看了一眼空的晾衣绳。');
  const memory = onReturn(s)!;
  assert.equal(memory.original, original(rooftop));
  assert.equal(memory.owner, 'shared');
  const { task, memories } = sceneTask(s, c);
  assert.ok(memories.some((m) => m.id === memory.id));
  assert.match(JSON.stringify(task.data), /不复演/);
  s.episodes.find((e) => e.id === memory.id)!.suppressed = true;
  assert.notEqual(lastVisits(s).get(rooftop.location), rooftop);
  assert.ok(!sceneTask(s, c).memories.some((m) => m.id === memory.id));
  assert.equal(onReturn(until(6)), undefined);
});

test('both morning arrivals move to the apartment, even before a quoted question', () => {
  for (const i of [5, 19]) assert.equal(travelInProse(until(i), input(i)), '林雾的小套间');
  for (const q of [
    '早上我到小套间吗？',
    '明天我到林雾的小套间。',
    '早上我想去小套间。',
    '等你到小套间我再去。',
  ]) {
    assert.equal(travelInProse(until(5), command('talk', q)), undefined, q);
  }
});
test('a fixture described in the premise does not follow a character to another place', () => {
  const s = until(3),
    c = input(3);
  assert.deepEqual(fixtures(s, c), [{ noun: '浴缸', home: '自家' }]);
  assert.match(settingIssue(s, c, whale.turns[3].scene), /浴缸/);
  assert.match(settingIssue(until(24), input(24), whale.turns[24].scene), /浴缸/);
  assert.match(fixtureIssue(until(28), input(28), '林雾从浴缸里捧起它。'), /浴缸/);
  assert.match(fixtureIssue(until(28), input(28), '浴缸里只剩空荡的瓷砖和未干的痕迹。'), /浴缸/);
  assert.equal(fixtureIssue(s, c, '她给我看了那张浴缸的照片。'), '');
  assert.equal(fixtureIssue(s, c, '林雾想起昨天摸到的浴缸。'), '');
  assert.equal(fixtureIssue({ ...s, location: '林雾的小套间' }, c, '她打开了浴缸的水龙头。'), '');
  const alternate = {
    ...s,
    book: { ...s.book, premise: '学校里的大钟旁边挂着一面旗。' },
    places: [...s.places, '学校'],
  };
  assert.match(fixtureIssue(alternate, c, '她靠在大钟边缘。'), /学校/);
});
test('namer and owner are different people, neither of them is the narrator', () => {
  const w = testimony(until(17), input(17));
  assert.equal(w.relation, '妈妈');
  assert.equal(w.kinOwner, '玩家');
  assert.deepEqual(w.exact, ['脚踏实地', '你爸的第一条船']);
  assert.ok(missingAnswer(w, whale.turns[17].scene.line));
  assert.ok(missingAnswer(w, '是你妈妈给你取的，叫「脚踏实地」。'));
  assert.equal(missingAnswer(w, '你爸的第一条船，脚踏实地嘛。你妈起的。'), '');
});
test('the entire following day, including planning, review and options, excludes solo clues', async () => {
  const s = until(8),
    hidden = s.turns[6];
  assert.ok(hidden.remote && !hidden.scene.line);
  hidden.scene.cues.push('隐秘金丝雀');
  hidden.text += '暗号是隐秘金丝雀。';
  const ep = s.episodes.find((e) => e.source.includes(hidden.id))!;
  ep.title = '隐秘金丝雀';
  ep.cues.push('隐秘金丝雀');
  ep.pinned = true;
  assert.equal(ep.owner, 'player');
  assert.ok(!dayTurns(s).includes(hidden));
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({ line: '我今天自己去剧场报了名。', action: '', goalStatus: 'open', item: '' })
      : undefined
  );
  await play(s, input(8), m);
  for (const name of ['reflect', 'life', 'decision', 'scene', 'review', 'options'])
    assert.ok(
      m.requests.some((t) => t.name === name),
      name
    );
  for (const req of m.requests)
    assert.doesNotMatch(JSON.stringify(req), /隐秘金丝雀|一帆不顺|纸舟入海|饭盒/, req.name);
});
test('a habitual vocative varies but explicit player preference and quoted wording take priority', () => {
  const s = until(12),
    line = '江屿，你会晕船吗？';
  assert.equal(varyAddress(s, input(12), line), '你会晕船吗？');
  assert.equal(varyAddress(s, command('talk', '请叫我的全名'), line), line);
  assert.equal(varyAddress(s, input(12), '江屿家住在楼下。'), '江屿家住在楼下。');
});
test('a hypothetical threat is not a decision even when marked as one in a legacy save', () => {
  const s = until(28),
    p = structuredClone(whale.turns[28].scene);
  assert.equal(applyReading(s, input(28), p, 'choice', '2'), noMovement);
  assert.equal(p.pivot, undefined);
  assert.ok(!turningPoints(until(29)).some((t) => t.id === whale.turns[28].id));
  const a = proposal({ line: '她走后，我决定不再挂那块招牌。', action: '' });
  assert.equal(applyReading(s, input(28), a, 'choice', '1'), '');
  assert.ok(a.pivot);
});
test('the reader can ask to hear an actual line, but the artist is free to refuse', () => {
  const s = until(13),
    c = input(13);
  assert.equal(stageRequest(s, c), true);
  assert.ok(payoffIssue(s, c, whale.turns[13].scene));
  assert.equal(payoffIssue(s, c, proposal({ line: '今天真不想讲。见了你，我才知道这段会伤人。' })), '');
  assert.equal(stageRequest(s, command('talk', '你还记得我上次讲的笑话吗？')), false);
  assert.equal(stageRequest(s, command('talk', '我给你讲个故事。')), false);
});
test('an elapsed last opportunity is carried into the epilogue without imposing a result', () => {
  assert.equal(skipsTime(input(30).text), true);
  assert.equal(passedWindow('我一直等到最后一辆巴士开走。'), true);
  for (const t of ['你要等到最后一班船离开吗？', '我打算等到最后一班船离开。', '“等到最后一个人离开吧。”'])
    assert.equal(passedWindow(t), false);
  const s = until(32),
    c = input(32);
  assert.ok(finalWindow(s, c));
  assert.ok(payoffIssue(s, c, whale.turns[32].scene));
  assert.equal(payoffIssue(s, c, proposal({ line: '我没看清最后的结果。你留的那张票，我要了。' })), '');
  const prompt = JSON.stringify(sceneTask(s, c).task.data);
  assert.match(prompt, /最后一头大鲸/);
  assert.match(prompt, /两张明天的船票/);
  assert.doesNotMatch(prompt, /它若是不走|纸船|一帆不顺|租同一栋旧公寓.*它若不走/);
});
test('a follow-up after a witnessed deadline only needs an answer, not a second staging', () => {
  const { task, window } = sceneTask(until(31), input(31));
  assert.equal(window?.这之后亲眼见过或说过的事.length, 1);
  assert.deepEqual(task.fields.action, { one: [''] });
  assert.ok(JSON.stringify(task.data).includes(input(31).text));
  assert.equal(typeof sceneTask(until(30), input(30)).task.fields.action, 'string');
});
test('an answer from the cape cannot claim to be looking inside a fixture at home', () => {
  const s = until(31),
    c = input(31);
  const reply = (line: string) => settingIssue(s, c, proposal({ action: '', line }));
  assert.match(reply('我亲眼看着它在自家浴缸里打转，最后缩成一团没动。'), /浴缸/);
  assert.equal(reply('昨天我亲眼看着它在自家浴缸里打转。'), '');
  assert.equal(reply('我刚刚看到视频里它缩在浴缸里。'), '');
  assert.match(
    payoffIssue(until(30), input(30), proposal({ action: '她确认了那晚的约定失效。', line: '它没回来。' })),
    /失约/
  );
});
test('a direction of travel is not arrival or a voluntary reunion', () => {
  for (const line of [
    '随气流飘向远处的南迁鲸群。',
    '有人把它强行塞进了鲸群。',
    '她把水放掉了，小云鲸跳回云层。',
    '它朝着鲸群游去。',
    '它飞走了。',
    '海雾散去，鲸群已远。',
    '它没能随群南迁。',
  ])
    assert.equal(reachesDestination(whale.goal, line), false, line);
  for (const line of [
    '它自己飞回了鲸群，跟着同伴一起离开。',
    '它追上了鲸群。',
    '它转了个弯，随群南迁了。',
    '它早已随群离去。',
  ])
    assert.equal(reachesDestination(whale.goal, line), true, line);
  assert.equal(reachesDestination('亲自赶到站台陪他回到校园', '她奔向校园。'), false);
  assert.equal(reachesDestination('她要写一封信', '她在家里写完了长信。'), true);
});
test('two discarded versions of a deadline yield a first-person observation with no stage replay', async () => {
  const s = until(30),
    c = input(30);
  let count = 0;
  const m = fake((t) => {
    if (t.name !== 'scene') return;
    if (++count === 1) return proposal({ action: '她亲手将浴缸里的水放掉。', line: '就这样吧。' });
    if (count === 2) return proposal({ action: '', line: '再等一会儿。' });
    assert.deepEqual((t.fields as { action: object }).action, { one: [''] });
    assert.ok(JSON.stringify(t.data).includes(c.text));
    return proposal({
      line: '最后一只飞过去了，咱家的小云鲸我真没看清。',
      action: '',
      item: '',
      goalStatus: 'open',
    });
  });
  const out = await play(s, c, m);
  assert.equal(count, 3);
  assert.equal(out.turns.at(-1)!.scene.action, '');
});
test('a settled departure cannot be reversed by a weak retelling of the previous line', () => {
  const s = until(31),
    c = input(31);
  s.turns.at(-1)!.scene.line = '它没留下。';
  assert.match(payoffIssue(s, c, proposal({ line: '它没走。' })), /去留/);
  assert.equal(payoffIssue(s, c, proposal({ line: '它走了。', action: '林雾抬头望向鲸群。' })), '');
});
test('a worn out prop is rested even when the last throwaway quip was labelled a dramatic choice', () => {
  const s = until(28);
  assert.ok(restingTopics(s).includes('薄荷糖'));
  assert.ok(!restingTopics(s, '再给我一颗薄荷糖吧').includes('薄荷糖'));
});
test('suggestions cannot claim evening in the morning, stage unseen fixtures or pretend a performance happened', async () => {
  for (const [idx, bad] of [
    [20, '我伸手挡住刺眼的夕阳。'],
    [28, '我伸手摸了摸浴缸边缘。'],
    [13, '别走，再讲一个。'],
  ] as const) {
    const scene = { ...whale.turns[idx].scene, options: [] };
    await playerOptions(
      fake(() => ({ options: [bad] })),
      until(idx),
      input(idx),
      scene
    );
    assert.deepEqual(scene.options, []);
  }
});
