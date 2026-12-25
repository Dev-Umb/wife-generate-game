import { test } from 'node:test';
import assert from 'node:assert/strict';
import { before, input, actor } from './actor-session.ts';
import { command, type Save } from '../story/types.ts';
import { arrangements, appointmentFor, disclosure, localWeekday } from '../story/episodes.ts';
import { testimony, missingAnswer } from '../story/testimony.ts';
import { shownText } from '../story/reading.ts';
import { replyRequest } from '../story/speech.ts';
import { sceneTask } from '../story/engine.ts';
import { restingTopics, openingContext } from '../story/attention.ts';
import { addressedGuest } from '../story/cast.ts';
import { isMuted } from '../story/memory.ts';

const mute = (s: Save, i: number) => {
  const episode = s.episodes.find((e) => e.id === 'scene:' + s.turns[i].id)!;
  episode.suppressed = true;
  assert.equal(isMuted(s, s.turns[i].id), true);
};

test('a correction followed by a new question does not ask to open a piece of writing', () => {
  const s = before(3);
  assert.match(s.turns[2].scene.action, /字迹/);
  assert.equal(shownText(s, input(3)), undefined);
  assert.equal(shownText(s, command('talk', '我读第一行。')), undefined);
  assert.equal(replyRequest(input(3))?.words, '你要排什么队？说来听听，我也有个不情之请。');
  assert.equal(replyRequest(input(15))?.words, '你呢，要演什么？');
  assert.equal(replyRequest(input(55))?.kind, 'repair');
  for (const text of [
    '不用跟我道歉，真的。',
    '我想听的不是一句道歉。',
    '“等下回吧。”我拾起雨衣，“还记得你上次说过什么吗？”',
  ]) {
    assert.equal(replyRequest(command('talk', text)), undefined, text);
  }
  assert.equal(replyRequest(input(37)), undefined);
});

test('a frequently used incident can leave focus without deleting the premise or the right to ask', () => {
  for (const i of [3, 21, 42]) {
    const s = before(i);
    const terms = restingTopics(s, input(i).text);
    assert.ok(terms.includes('挽联'));
    const context = openingContext(s.seed.premise, terms)!;
    assert.doesNotMatch(context, /挽联/);
    assert.match(context, /续租/);
    assert.match(s.seed.premise, /挽联/);
    assert.ok(!restingTopics(s, '刚才说起那张挽联，还留着吗？').includes('挽联'));
  }
  assert.ok(sceneTask(before(21), input(21)).retired.includes('挽联'));
});

test('a stage guest, an offstage landlord and a character are different sources', () => {
  for (const i of [17, 18]) {
    const s = before(i);
    assert.equal(addressedGuest(s, input(i))?.name, '钉叔');
    assert.equal(addressedGuest({ ...s, remote: true }, input(i)), undefined);
  }
  for (const i of [9, 10, 57, 59]) assert.equal(addressedGuest(before(i), input(i)), undefined);
});

test('the guess provides a cue but not the fact and does not reveal a private draft', () => {
  const q = input(33).text;
  assert.equal(disclosure(before(15), q), undefined);
  for (const i of [33, 34]) {
    const found = disclosure(before(i), input(i).text)!;
    assert.equal(found.prompt.id, actor.turns[14].id);
    assert.equal(found.answer.id, actor.turns[15].id);
    assert.ok(found.choices.every((x) => actor.turns[15].text.includes(x)));
    assert.match(found.choices.join(''), /唱一回花脸/);
    assert.doesNotMatch(found.choices.join(''), /剪彩|要演什么/);
  }
  assert.equal(disclosure(before(33), q + '你当时猜的什么？'), undefined);
  assert.equal(disclosure(before(33), '第三天。' + q), undefined);
  for (const i of [14, 15]) {
    const s = before(33);
    mute(s, i);
    assert.equal(disclosure(s, q), undefined);
  }
  const s = before(33);
  s.turns[15].text = '猜错了。暂时保密，还是不告诉你。';
  assert.equal(disclosure(s, q), undefined);
});

test('a reserved seat depends on the original invitation and acceptance being visible and still active', () => {
  const c = input(42);
  const original = before(42);
  const w = testimony(original, c);
  assert.deepEqual(w.exact, ['下周三', '海风露天剧场', '最后一排']);
  assert.deepEqual(w.seat, { person: '你', place: '最后一排' });
  assert.equal(appointmentFor(before(30), c.text), undefined);
  assert.equal(arrangements(original).length, 1);
  for (const i of [29, 30]) {
    const s = before(42);
    mute(s, i);
    assert.equal(appointmentFor(s, c.text), undefined);
  }
  for (const state of ['cancelled', 'resolved'] as const) {
    const s = before(42);
    s.threads.find((x) => x.source === actor.turns[30].id)!.state = state;
    assert.equal(appointmentFor(s, c.text), undefined);
  }
  const s = before(42);
  s.turns[30].text = '下周三，海风露天剧场，最后一排，我去不了。我答应你，一定到。';
  assert.equal(appointmentFor(s, c.text), undefined);
  assert.equal(localWeekday('下周三', 4, 8), '这周三');
  assert.equal(localWeekday('这周日', 5, 10), '上周日');
});

test('the old plan retains its own motivation when recalled next week and the speaker cannot steal the seat', () => {
  const s = before(59);
  const w = testimony(s, input(59));
  assert.equal(w.attendance?.offerId, s.turns[29].id);
  assert.equal(w.attendance?.goal, s.book.goal);
  assert.notEqual(w.attendance?.goal, s.goal);
  assert.equal(w.seat?.person, '你');
  assert.equal(missingAnswer(w, '我上台演，你坐最后一排。'), '');
  for (const a of ['你上台，我坐最后一排。', '最后一排。', '下周三，我来演，你去最后一排。'])
    assert.ok(missingAnswer(w, a), a);
  assert.equal(testimony(s, command('talk', '昨天你说过什么？')).attendance, undefined);
});
