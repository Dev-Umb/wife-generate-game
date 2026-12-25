import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { before, input, summer, invitation, harbor } from './summer-session.ts';
import { play, sceneTask } from '../story/engine.ts';
import { stepsBack, continuityIssue, repeatFocus, settlement } from '../story/continuity.ts';
import { initiative, afterAttempt } from '../story/arc.ts';
import { isAddress } from '../story/reference.ts';
import { replyRequest, incompleteReply } from '../story/speech.ts';
import { outOfFrame } from '../story/setting.ts';
import { addressedGuest } from '../story/cast.ts';
import { travelInProse, meetsHere } from '../story/commands.ts';
import { asksForEvent, recallEvent, focusedQuestion, moments } from '../story/recollection.ts';
import { testimony, recallLine } from '../story/testimony.ts';
import { isMuted } from '../story/memory.ts';
import { command, lastTurn } from '../story/types.ts';
import { fake, proposal } from './fixtures.ts';

const turns = summer.turns;
const mute = (s: typeof summer, i: number) => {
  s.episodes.find((e) => e.id === 'scene:' + turns[i].id)!.suppressed = true;
};

test('illustrated summer is a real week with a missed goal and a kept invitation', () => {
  const full = restoreArchive(
    readFileSync(new URL('../docs/playthrough/summer.afterseven.json', import.meta.url), 'utf8')
  );
  assert.equal(full.turns.length, 45);
  assert.deepEqual(full.turns, turns.slice(0, 45));
  assert.equal(new Set(full.turns.map((t) => t.day)).size, 7);
  assert.equal(settlement(full), undefined);
  assert.match(full.chapters[0].outcome, /(?:明早|今早)七点/);
  assert.ok(full.frames[turns[26].id]?.startsWith('data:image/'));
  assert.ok(isMuted(full, turns[6].id));
});
test('a guest with an honorific can speak, a guess followed by a declaration stays two memories', () => {
  assert.equal(addressedGuest(before(2), input(2))?.name, '陆久');
  const s = before(23);
  const c = input(23);
  assert.ok(asksForEvent(s, c));
  const ids = moments(s, c.text).map((t) => t.id);
  assert.ok(ids.includes(turns[7].id) && ids.includes(turns[8].id));
  assert.ok(!ids.includes(turns[6].id));
  mute(s, 8);
  assert.ok(!moments(s, c.text).some((t) => t.id === turns[8].id));
  assert.equal(asksForEvent(before(18), harbor), false);
  assert.ok(stepsBack(input(15)));
  assert.equal(travelInProse(before(11), input(11)), '六月号餐车');
  assert.ok(meetsHere(before(11), input(11), '六月号餐车'));
  assert.equal(travelInProse(before(21), input(21)), '玻璃暖房');
});
test('a form of address is not a stale subject, but the complete old sentence and a jump to a distant room still are', () => {
  const s = before(32);
  assert.equal(isAddress(s, '路先生'), true);
  assert.equal(isAddress(s, '路砚先生'), true);
  assert.equal(isAddress(s, '路先生的相机'), false);
  assert.ok(!sceneTask(s, invitation).retired.includes('路先生'));
  const scenes = Array.from({ length: 3 }, () => ({ scene: proposal({ cues: ['路先生', '干花'] }) }));
  assert.deepEqual(repeatFocus(scenes, s), ['干花']);
  const bar = before(42);
  bar.turns.pop();
  assert.equal(outOfFrame(bar, turns[41].scene.action), true);
  assert.equal(outOfFrame(bar, '她朝暖房入口的方向挥了挥手。'), false);
  const p = proposal({ action: '她用硬币换了一只松球。', line: turns[41].scene.line });
  assert.match(continuityIssue(p, bar, input(41)), /相同的话/);
});
test('a message the next morning may follow up yesterday’s conversation without turning a private visit into a meeting', () => {
  const s = before(9),
    c = input(9);
  s.day = 2;
  assert.equal(s.remote, true);
  assert.ok(!c.follow);
  assert.equal(afterAttempt(s, c)?.后来玩家说, turns[8].text);
  assert.equal(initiative(s, c), false);
  assert.ok(!JSON.stringify(afterAttempt(s, c)).includes(turns[6].text));
  assert.equal(afterAttempt(s, { ...c, alone: true }), undefined);
  mute(s, 8);
  assert.notEqual(afterAttempt(s, c)?.后来玩家说, turns[8].text);
  mute(s, 7);
  assert.equal(afterAttempt(s, c), undefined);
  s.day = 3;
  assert.equal(initiative(s, c), true);
});
test('an automatic morning can pick up an exchange after a real attempt, never a hidden choice or an unbounded series of days off', () => {
  const s = before(33);
  s.day = 6;
  s.location = '磁带酒吧';
  const c = input(33);
  assert.equal(afterAttempt(s, c)?.后来玩家说, turns[32].text);
  assert.equal(initiative(s, c), false);
  assert.equal(afterAttempt(s, { ...c, text: '我今天要去修电梯。' }), undefined);
  assert.equal(afterAttempt({ ...s, remote: true }, c), undefined);
  assert.equal(afterAttempt({ ...s, day: 7 }, c), undefined);
  assert.equal(initiative({ ...s, day: 7 }, c), true);
  mute(s, 32);
  assert.ok(!JSON.stringify(afterAttempt(s, c) || {}).includes(turns[32].text));
});
test('a remote message has a specific recipient, and a direct follow-up is about the last handoff', () => {
  const s = before(10);
  const check = (line: string) => continuityIssue(proposal({ action: '', line, change: line }), s, input(10));
  assert.match(check('陆老板，那盘面包收回去吧。'), /收件人/);
  assert.equal(check('陆老板刚才拿去给客人了。'), '');
  assert.equal(check('路先生，那杯递给旁边的旅客了。'), '');
  assert.equal(replyRequest(input(10))?.words, '你到底把那一杯递给谁了？');
  assert.equal(replyRequest(command('talk', '昨晚你当时递给谁了？')), undefined);
  assert.equal(replyRequest(command('talk', '我明天打算递给谁来着？')), undefined);
  assert.ok(incompleteReply(input(10), proposal({ line: '路先生这耳朵，连排气扇也能听出节奏？' })));
  assert.equal(incompleteReply(input(10), proposal({ line: '逗你的，我哪能穿过屏幕给你。' })), '');
  const room = before(2),
    q = command('talk', '“陆老板，您说呢？”');
  assert.equal(addressedGuest(room, q)?.name, '陆久');
  room.book.cast.push('陆松，站务员');
  assert.equal(addressedGuest(room, q), undefined);
});

test('two located spans can restore a dropped answer but not a prize, a withheld answer or a private disclosure', async () => {
  const s = before(23);
  const run = () =>
    recallEvent(
      fake((t) =>
        t.name === 'recollection'
          ? {
              first: '0',
              second: '0',
              quote: '把六月号的尾灯划破了',
              extra: '倒过来的雨伞，伞里装着一片海',
              line: '我猜你画的是把六月号的尾灯划破了。猜错的话，请我吃海盐卷。',
              title: '猜窗上的画',
              mood: 'calm',
            }
          : t.name === 'verify_memory'
            ? { relation: 'unrelated', evidence: '' }
            : undefined
      ),
      s,
      input(23)
    );
  const answer = await run();
  assert.deepEqual(answer?.ids, [turns[7].id, turns[8].id]);
  assert.match(answer!.reply.line, /我猜.*尾灯.*你画.*雨伞.*海/);
  assert.doesNotMatch(answer!.reply.line, /海盐卷/);
  const shown = s.turns[8].text;
  s.turns[8].text = shown + '先不告诉你。';
  assert.equal(await run(), undefined);
  s.turns[8].text = shown;
  mute(s, 8);
  assert.equal(await run(), undefined);
});
test('object lookup may link two literal spans in one turn. The index alone cannot substantiate the answer', async () => {
  const s = before(39);
  const model = fake((t) =>
    t.name === 'recollection'
      ? {
          first: '0',
          second: '0',
          quote: '折成两只小鸟',
          extra: '',
          line: '两只折纸鸟。一只在杯子里，另一只被我丢了。',
          title: '鸟',
          mood: 'calm',
        }
      : t.name === 'verify_memory'
        ? { relation: 'answers', evidence: '一只折纸小鸟' }
        : undefined
  );
  const answer = await recallEvent(model, s, input(39));
  assert.equal(answer?.reply.line, '那只折纸小鸟。');
  assert.deepEqual(answer.ids, [turns[29].id]);
  s.turns[29].scene.action = '她没说话。';
  assert.equal(await recallEvent(model, s, input(39)), undefined);
  assert.equal(focusedQuestion(input(37).text), '第四天我在暖房桌上重画那幅画时，比第一次多添了什么？');
});
test('two readers can recover an object from the original when the first reply recalls unrelated banter', async () => {
  const s = before(37);
  const draft = {
    first: '0',
    second: '0',
    quote: '伞柄上加了两只歇脚的小鸟',
    extra: '',
    line: '你先把那晚的谜底揭了，我再盘算换什么。画得挺用心，但这只鸟要是能飞进我杯子里，我就信你是认真的。',
    title: '伞柄',
    mood: 'calm',
  };
  const run = (evidence: string) =>
    recallEvent(
      fake((t) =>
        t.name === 'recollection'
          ? draft
          : t.name === 'verify_memory'
            ? { evidence, relation: 'answers' }
            : undefined
      ),
      s,
      input(37)
    );
  const result = await run('两只歇脚的小鸟');
  assert.equal(result?.reply.line, '两只歇脚的小鸟。');
  assert.deepEqual(result?.ids, [turns[28].id]);
  assert.equal(await run('三只燕子'), undefined);
  mute(s, 28);
  assert.equal(await run('两只歇脚的小鸟'), undefined);
});
test('a dated invitation can be quoted or rebased, never revived from an excluded memory', async () => {
  const named = before(46);
  named.turns[44].scene.line = '明早七点，明日香车站。我等你。';
  const q = input(46);
  assert.equal(
    (await recallLine(fake(), named, q, testimony(named, q)))?.line,
    '今早七点，明日香车站。我等你。'
  );
  for (const i of [46, 47]) {
    const s = before(i),
      c = input(i),
      model = fake();
    const evidence = testimony(s, c);
    const t = lastTurn(await play(s, c, model, undefined, undefined, { suggestions: false }));
    assert.equal(
      t.scene.line,
      i === 46 ? turns[44].scene.line.replace('明早', '今早') : turns[44].scene.line
    );
    assert.equal(t.scene.action, '');
    assert.deepEqual(t.recalled, ['scene:' + turns[44].id]);
    assert.equal(model.requests.length, 0);
    mute(s, 44);
    assert.equal(testimony(s, c).appointmentReply, undefined);
    assert.equal(await recallLine(model, s, c, evidence), undefined);
  }
  assert.equal(
    testimony(before(46), command('talk', '第四天约好的原话是什么？')).appointmentReply,
    undefined
  );
});
