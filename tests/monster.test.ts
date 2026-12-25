import { test } from 'node:test';
import assert from 'node:assert/strict';
import { before, dessert, input, insomnia, listener, monster } from './monster-session.ts';
import { asksForEvent, recallEvent } from '../story/recollection.ts';
import { missingAnswer, recallLine, testimony } from '../story/testimony.ts';
import { carriesOver, continuityIssue, settlement } from '../story/continuity.ts';
import { command, lastTurn } from '../story/types.ts';
import { travelInProse } from '../story/commands.ts';
import { expressedPeriod } from '../story/timeline.ts';
import { initiative } from '../story/arc.ts';
import { replyRequest } from '../story/speech.ts';
import { meetingContext, opensAt, todaysMeeting } from '../story/meetings.ts';
import { fake } from './fixtures.ts';
import { selectByMeaning } from '../story/memory.ts';
import { sceneTask } from '../story/engine.ts';
import { publicTransmission } from '../story/wish.ts';
import { personalTopics } from '../story/evidence.ts';
import { scheduleIssue, windows } from '../story/calendar.ts';

const { turns } = monster;
function suppress(s: typeof monster, i: number) {
  s.episodes.find((e) => e.id === 'scene:' + s.turns[i].id)!.suppressed = true;
}
test('a remark about an old agreement followed by a different question stays an ordinary conversation', async () => {
  const s = before(9);
  assert.equal(asksForEvent(s, dessert), false);
  assert.equal(sceneTask(s, dessert).asking, false);
  const m = fake();
  assert.deepEqual(await selectByMeaning(s, dessert.text, m, () => {}), []);
  assert.equal(m.requests.length, 0);
  assert.ok(asksForEvent(s, command('talk', '“给你。”我把小碗推过去。“第一天我说了什么？”')));
  assert.ok(asksForEvent(before(31), insomnia));
  assert.ok(!asksForEvent(before(31), command('talk', '明天要是睡不着该怎么办？')));
});

test('one question can ask for a subject and its predicate, without replaying the earlier line', async () => {
  const s = before(10),
    c = input(10);
  const model = fake(({ name }) =>
    name === 'recollection'
      ? {
          quote: '深海巨乌贼打呼噜',
          first: '0',
          extra: '',
          second: '0',
          line: '那是深海巨乌贼在打呼噜。别把闹钟震碎了，这叫声可是很认真的。',
          title: '巨乌贼打呼噜',
          mood: 'calm',
        }
      : { evidence: '深海巨乌贼打呼噜', relation: 'answers' }
  );
  const event = await recallEvent(model, s, c);
  assert.deepEqual(event?.ids, [turns[1].id]);
  assert.equal(event!.reply.line, '那是深海巨乌贼打呼噜。');
  assert.equal(continuityIssue({ ...turns[10].scene, action: '', ...event!.reply }, s, c, true), '');
});

test('an elliptical follow-up uses a single admissible original, never the prior paraphrase', async () => {
  const s = before(11),
    q = input(11),
    proof = testimony(s, q);
  assert.equal((await recallLine(fake(), s, q, proof))?.line, turns[1].scene.line);
  assert.deepEqual(
    proof.quotes.map((q) => q.turn),
    [turns[1].id]
  );
  assert.ok(!testimony(s, command('talk', '第六天你的原话呢？')).repeatLine);
  suppress(s, 1);
  assert.equal(testimony(s, q).repeatLine, undefined);
  assert.equal(await recallLine(fake(), s, q, proof), undefined);
  const next = before(11);
  suppress(next, 10);
  assert.equal(testimony(next, q).repeatLine, undefined);
});

test('a name in a title does not excuse a half-answer about who named a machine', () => {
  const first = testimony(before(15), input(15));
  assert.deepEqual(first.exact, ['糯米炮']);
  assert.equal(first.relation, '爸爸');
  assert.ok(missingAnswer(first, turns[15].scene.line));
  assert.ok(missingAnswer(first, '叫糯米炮。'));
  assert.equal(missingAnswer(first, '这台叫糯米炮，是你爸爸起的。'), '');
  const s = before(16);
  assert.deepEqual(testimony(s, input(16)).exact, ['糯米炮']);
  assert.deepEqual(testimony(s, command('talk', '别的机器名字呢？')).exact, []);
  suppress(s, 2);
  assert.deepEqual(testimony(s, input(16)).exact, []);
});

test('a shared trip has an actual destination; asking for company does not move anyone', () => {
  const s = before(14);
  assert.equal(travelInProse(s, input(14)), '通宵游戏厅');
  for (const text of [
    '我想带她走进通宵游戏厅。',
    '“我带你走进通宵游戏厅。”',
    '我带她走进通宵游戏厅好吗？',
    '我带她妹妹走进通宵游戏厅。',
  ])
    assert.equal(travelInProse(s, command('talk', text)), undefined, text);
  assert.equal(travelInProse({ ...s, remote: true }, input(14)), undefined);
  assert.equal(expressedPeriod(input(17).text, true), 4);
  const work = before(17);
  work.day++;
  work.location = '通宵游戏厅';
  const resting = personalTopics(work, input(17));
  assert.ok(!resting.includes('抓娃娃机') && !resting.includes('娃机'));
  assert.ok(resting.includes('黄鸭'));
  assert.ok(personalTopics(work, command('act')).includes('抓娃娃机'));
  for (const text of [
    '我刚下夜班。',
    '“我去上夜班。”',
    '她要上夜班。',
    '如果我去值夜班。',
    '我明天不去值夜班。',
    '我要问问谁去值夜班。',
  ])
    assert.equal(expressedPeriod(text, true), undefined, text);
  assert.equal(initiative(before(18), listener), false);
  assert.equal(replyRequest(listener)?.kind, 'question');
});

test('a new day does not resume a gesture with yesterday’s dessert', () => {
  const s = { ...before(12), day: 4 };
  const c = input(12);
  assert.equal(opensAt(s, '芋泥大王'), 2);
  assert.ok(carriesOver(s, c, turns[12].scene.action));
  assert.ok(!carriesOver(s, c, '她点了两份新的芋圆冰，笑我昨天没吃够。'));
  assert.ok(!carriesOver(s, c, '她把昨天带回去的那颗紫薯球拿给我看。'));
  suppress(s, 7);
  assert.equal(opensAt(s, '芋泥大王'), undefined);
  suppress(s, 9);
  assert.ok(!carriesOver(s, c, turns[12].scene.action));
});

test('an accepted invitation preserves the clock on both sides of midnight and never implies attendance', () => {
  const s = before(29),
    q = input(29);
  assert.deepEqual(testimony(s, q).exact, ['今晚七点', '散个步']);
  assert.ok(missingAnswer(testimony(s, q), turns[29].scene.line));
  assert.equal(missingAnswer(testimony(s, q), '今晚七点，散个步啊。'), '');
  assert.equal(todaysMeeting(s)?.slot, 4);
  assert.equal(todaysMeeting(s, '市民游泳馆'), undefined);
  assert.equal(meetingContext(s), undefined);
  assert.equal(meetingContext({ ...s, period: 4 })?.只是约定还未履行, true);
  assert.equal(settlement(before(28)), undefined);
  const old = lastTurn(before(28)).scene.line;
  for (const line of [
    '不了，明天七点我没空。',
    '明天八点见。',
    '你说明天七点见？',
    '周日再说吧。',
    '明天七点半见。',
    '明早七点见。',
    '明晚七点见，八点见也行。',
    '早上七点见。',
    '行，七点见。不过我先说好，要是下雨我就不去了。',
  ]) {
    s.turns[27].scene.line = line;
    assert.equal(todaysMeeting(s), undefined, line);
  }
  s.turns[27].scene.line = '19:00见。';
  assert.equal(todaysMeeting(s)?.slot, 4);
  s.turns[27].scene.line = old;
  s.turns[28].text = '今晚的约会取消。';
  assert.equal(todaysMeeting(s), undefined);
  s.turns[28].text = '';
  suppress(s, 27);
  assert.equal(todaysMeeting(s), undefined);
  assert.deepEqual(testimony(s, q).exact, []);
});

test('a private listen after the programme is distinct from a complete public airing', () => {
  const s = before(26);
  for (const line of [
    turns[26].scene.action,
    '电台公开播出了录音，最后一句被噪音淹没。后来我单独听完了完整录音。',
    '我听见电台播出了第一句，随后信号中断。',
    '电台说预备明天公开播放。她听完了完整录音。',
    '电台完整播出，所有听众都鼓掌了。',
    '我终于听完了完整的试音，我要戴好耳机。',
  ])
    assert.equal(publicTransmission(s.goal, line), false, line);
  for (const line of [
    '我亲耳听到了电台完整播出的版本。',
    '旧线路失败了。后来她听见整段录音由屋顶电台正式播出。',
  ])
    assert.ok(publicTransmission(s.goal, line), line);
  assert.ok(publicTransmission('我想把它放给一个人听。', '她把磁带放进机器。'));
  assert.ok(publicTransmission('她不想公开播放这段曲子。', '她关上了广播。'));
  assert.ok(publicTransmission('她想让自己的作品在学校公开放映。', '银幕上正式放映着她的作品。'));
  assert.equal(publicTransmission('她想让自己的作品在学校公开放映。', '她在后台完成了试映。'), false);
});

test('an explicit union of allowed time slots respects quiet hours but allows work at the station', () => {
  const { seed, book } = before(26);
  const list = windows(seed, book);
  assert.deepEqual(list.find((t) => t.source.includes('电台'))?.valid, [4, 5]);
  const check = (line: string, p = 0) => scheduleIssue(seed, book, p, [line]);
  assert.ok(check('汐见公寓的屋顶电台正式播节目。'));
  assert.equal(check('她在屋顶电台准备今晚的节目。'), '');
  assert.equal(check('她正在屋顶电台试音。'), '');
  assert.equal(check('屋顶电台正式播出。', 4), '');
  assert.equal(check('屋顶电台正式播出。', 5), '');
});
