import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, append, proposal } from './fixtures.ts';
import { command, type Save } from '../story/types.ts';
import { rememberTurn } from '../story/memory.ts';
import { todaysMeeting } from '../story/meetings.ts';
import { rememberChange, recordAgreement } from '../story/commitments.ts';

const beach = '退潮的小海滩';
const offer = '明天晚上七点在海滩见。';
function say(s: Save, text: string, line: string) {
  append(s, command('talk', text), proposal({ line }));
  s.episodes.push(rememberTurn(s.turns.at(-1)!));
}
function invited(text = offer, line = '好啊，你带伞吗？') {
  const s = fresh();
  s.places.push(beach);
  s.book.places.push(beach);
  say(s, text, line);
  return s;
}
const due = (s: Save, day = 2) => todaysMeeting({ ...s, day });

test('an unambiguous map shorthand and a follow-up question do not erase acceptance', () => {
  const s = invited();
  assert.equal(due(s)?.place, beach);
  assert.equal(due(s)?.time, '今晚七点');
  assert.equal(due(s)?.slot, 4);
  s.places.push('白沙海滩');
  assert.equal(due(s), undefined);
  s.turns[0].text = '明天晚上七点在退潮的小海滩见。';
  assert.equal(due(s)?.place, beach);
  s.turns[0].scene.line = '好啊，白沙海滩见。';
  assert.equal(due(s), undefined);
});

test('date and time belong to the offer, never to a different day', () => {
  for (const [phrase, day, slot] of [
    ['后天傍晚', 3, 3],
    ['明天傍晚', 2, 3],
    ['今晚', 1, 4],
    ['今天午后', 1, 2],
    ['周三晚上', 3, 4],
    ['下周三早上', 10, 0],
    ['大后天上午', 4, 1],
    ['明晚19:30', 2, 4],
  ] as const) {
    const s = invited(phrase + '在前厅碰头吧。', '一言为定。');
    assert.equal(due(s, day)?.slot, slot, phrase);
    assert.equal(due(s, day + 1), undefined, phrase);
  }
});
test('a character invitation needs the player’s own visible assent', () => {
  const s = invited('你有什么安排？', '明天午后在前厅见，好吗？');
  assert.equal(due(s), undefined);
  say(s, '好啊，我会准时到的。', '那我带伞。');
  assert.equal(due(s)?.place, '前厅');
  assert.equal(due(s)?.slot, 2);
  for (const pos of [0, 1]) {
    s.episodes.find((e) => e.source.includes(s.turns[pos].id))!.suppressed = true;
    assert.equal(due(s), undefined);
    delete s.episodes.find((e) => e.source.includes(s.turns[pos].id))!.suppressed;
  }
  s.turns[1].text = '如果下班早就去。';
  assert.equal(due(s), undefined);
});
test('a change of plans needs the right subject and an actual cancellation', () => {
  for (const [text, line] of [
    ['明天我弟没空，我自己来。', '行。'],
    ['明天我有空。', '小郑明天没空。'],
    ['我明天没空买票，咱们照旧见。', '好。'],
    ['明天的约会不用取消。', '嗯。'],
    ['要取消明天的约会吗？', '不取消。'],
    ['我后天没空。', '我知道。'],
  ]) {
    const s = invited('明天晚上七点在前厅见。', '一言为定。');
    say(s, text, line);
    assert.equal(due(s)?.place, '前厅', text);
  }
  for (const [text, line] of [
    ['明天我没空，别等我了。', '好。'],
    ['明天的约会取消吧。', '知道了。'],
    ['手头怎么样？', '我明天去不了。'],
    ['我们改天再见吧。', '行。'],
  ]) {
    const s = invited('明天晚上七点在前厅见。', '一言为定。');
    say(s, text, line);
    assert.equal(due(s), undefined, text);
  }
});
test('conditional, contradicted, reported or uncertain replies are not consent', () => {
  for (const line of [
    '如果下班早就去。',
    '好啊，但要是下雨我就不去。',
    '好啊，明晚几点见？',
    '明天晚上七点见？',
    '你说的是前厅吗？',
    '好啊，换到厨房见吗？',
    '好啊，后天七点见。',
    '你说「好啊」，我可没答应。',
    '好啊，明天八点见。',
    '好啊，明天上午见。',
    '没问题，不过我不确定能不能来。',
  ]) {
    assert.equal(due(invited('明天晚上七点在前厅见。', line)), undefined, line);
  }
});
test('a mistaken cancellation suggestion cannot close a promise because a third person is busy', () => {
  const s = invited('明天晚上七点在前厅见。', '没问题。');
  const t = s.turns[0];
  s.threads.push({ id: t.id, source: t.id, day: t.day, text: t.text, state: 'open' });
  const c = command('talk', '我弟明天不去，我照旧来。');
  rememberChange(s, c);
  recordAgreement(s, c, '', t.text);
  assert.equal(s.threads[0].state, 'open');
  rememberChange(s, command('talk', '明天我不去了。'));
  assert.equal(s.threads[0].state, 'cancelled');
});
test('restating the time in a rejection or quote cannot stand in for a yes', () => {
  for (const line of [
    '他说“好啊”，我还没想好。',
    '「好啊」是他说的。',
    '好啊？',
    '当然不行，明天不见。',
    '小郑说好啊。',
    '我不答应。',
  ]) {
    assert.equal(due(invited('明天晚上七点在前厅见。', line)), undefined, line);
  }
});
const quay = '旧灯塔栈桥';
const appointment =
  '“她投进邮筒那一下，你倒比她还紧张。”我笑着挪开胳膊，让下一个寄信的人过去。“秦澄，明天晚上七点在灯塔见，好吗？我带两瓶汽水，咱俩看一回船靠岸。”';
const reply =
  '明晚七点，行。我刚给老孔打电话把跳棋改到后天了，她非要罚我多请一顿早点才肯松口。汽水别买带橘子籽的，我就爱喝白柠檬。';
function atQuay(words: string, answer: string) {
  const s = fresh();
  s.day = 2;
  s.places.push(quay);
  s.book.places.push(quay);
  say(s, words, answer);
  return s;
}
test('a nickname inside one longer landmark and a vocative before the date can identify a meeting', () => {
  const s = atQuay(appointment, '明晚七点，行。');
  assert.equal(due(s, 3)?.place, quay);
  s.places.push('灯塔广场');
  assert.equal(due(s, 3), undefined);
  assert.equal(due(atQuay('明天晚上七点在栈见。', '好。'), 3), undefined);
});
test('an explicit rescheduling of a separate appointment is not a counteroffer', () => {
  const s = atQuay('明天晚上七点在旧灯塔栈桥见，好吗？', reply);
  assert.equal(due(s, 3)?.slot, 4);
  assert.equal(due(s, 4), undefined);
  for (const line of [
    '明晚七点，行。还是改到后天吧。',
    '明晚七点，行。我和你把这次见面改到后天。',
    '明晚七点，行。我已经让她把我们的安排挪到后天。',
    '明晚七点，行。我跟小孙把见面改到后天。',
    '明晚七点，行。我跟小孙把棋局挪到后天，如果不下雨就来。',
  ]) {
    assert.equal(due(atQuay('明天晚上七点在旧灯塔栈桥见。', line), 3), undefined, line);
  }
});
test('the reader sees a mutual plan in an old save even without a promise thread', async () => {
  const { upcomingMeetings, missedMeeting } = await import('../story/meetings.ts');
  const s = atQuay(appointment, reply);
  const agenda = upcomingMeetings(s);
  assert.deepEqual(
    agenda.map((m) => [m.day, m.time, m.place]),
    [[3, '晚七点', quay]]
  );
  assert.equal(agenda[0].reply.scene.line, reply);
  assert.equal(s.threads.length, 0);
  s.day = 3;
  s.remote = true;
  say(s, '我在船坞纳凉。', '');
  assert.equal(missedMeeting(s, 3)?.place, quay);
  s.day = 4;
  assert.deepEqual(upcomingMeetings(s), []);
  s.day = 2;
  s.episodes.find((e) => e.source.includes(s.turns[0].id))!.suppressed = true;
  assert.deepEqual(upcomingMeetings(s), []);
});
