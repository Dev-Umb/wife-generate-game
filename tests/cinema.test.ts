import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frame, replay, scene, through, missedDate } from './cinema-session.ts';
import { availableMemories, settlement } from '../story/memory.ts';
import { openingRelation } from '../story/objects.ts';
import { asksForEvent, moments, recallEvent } from '../story/recollection.ts';
import { testimony } from '../story/testimony.ts';
import { fake, proposal, append } from './fixtures.ts';
import { checkWish, coversDuration } from '../story/wish.ts';
import { laterToday } from '../story/meetings.ts';
import { agencyContext } from '../story/arc.ts';
import { readBack } from '../story/evidence.ts';
import { expressedPeriod } from '../story/timeline.ts';
import { command } from '../story/types.ts';

test('the earlier seat choice is available on arrival, before the player asks a second time', () => {
  const { s, choice } = replay(4);
  assert.equal(choice.destination, '白帆影院门厅');
  const text = choice.text;
  s.day += 1;
  assert.equal(expressedPeriod(text, true), 2);
  assert.ok(asksForEvent(s, command('talk', text)));
  const sources = moments(s, text);
  assert.ok(sources.some((t) => t.id === frame(2).id));
  assert.ok(sources.every((t) => t.day === 1));
  assert.match(availableMemories(s, 'shared').resolve(scene(2))!.original, /六排正中/);
  assert.equal(availableMemories(s).resolve(scene(4)), undefined);
});

test('arriving and sitting down do not fulfill a wish to see the whole film', () => {
  assert.equal(settlement(through(7)), undefined);
  const done = through(8);
  assert.equal(settlement(done)?.id, frame(8).id);
  assert.match(settlement(done)!.scene.goalProof!, /从头看到尾/);
  done.episodes.find((e) => e.id === scene(8))!.suppressed = true;
  assert.equal(settlement(done), undefined);
});

test('the tide diary can refer to the window signal without becoming a shared conversation', () => {
  const s = through(12);
  const entry = s.episodes.find((e) => e.id === 'self:4')!;
  assert.equal(entry.inspiredBy, scene(11));
  assert.match(availableMemories(s, 'shared').resolve(scene(11))!.original, /先敲两下/);
  assert.equal(availableMemories(s, 'shared').resolve(entry.id), undefined);
  assert.ok(availableMemories(s, 'diary').resolve(entry.id));
  s.episodes.find((e) => e.id === scene(11))!.suppressed = true;
  assert.equal(availableMemories(s).resolve(entry.id), undefined);
  assert.equal(availableMemories(through(10)).resolve(entry.id), undefined);
});

test('the handback predates the new drink and survives a contradictory reply', () => {
  for (const n of [17, 18]) {
    const s = through(n - 1);
    const text = frame(n).text;
    assert.ok(asksForEvent(s, command('talk', text)));
    assert.match(openingRelation(s), /瓶子还你/);
    const found = moments(s, text);
    assert.ok(found.some((t) => t.id === frame(1).id));
    assert.ok(found.every((t) => t.day === 1));
    s.episodes.find((e) => e.id === scene(1))!.suppressed = true;
    assert.equal(openingRelation(s), s.book.relation);
    assert.ok(!moments(s, text).some((t) => t.id === frame(1).id));
  }
  assert.deepEqual(frame(18).recalled, [scene(1)]);
});

test('asking about her answer to my remark finds the same two scenes without exposing her diary', () => {
  const { s, choice } = replay(21);
  const old = moments(s, choice.text);
  assert.deepEqual(
    old.map((t) => t.id),
    [frame(10).id, frame(11).id]
  );
  assert.ok(asksForEvent(s, choice));
  assert.deepEqual(frame(22).recalled, [scene(11)]);
  s.episodes.find((e) => e.id === scene(11))!.suppressed = true;
  assert.ok(!moments(s, choice.text).some((t) => t.id === frame(11).id));
  assert.equal(availableMemories(s).resolve('self:4'), undefined);
});

test('the full screening, favourite moment and confession retain distinct dates and sources', () => {
  assert.equal(settlement(through(30))?.id, frame(8).id);
  assert.equal(settlement(through(31)), undefined);
  assert.equal(settlement(through(32))?.id, frame(32).id);
  assert.match(frame(32).scene.line, /厅灯亮/);
  assert.deepEqual(frame(33).recalled, [scene(8)]);
  assert.match(frame(33).scene.line, /开场暗灯/);
});

test('a name coined in an adjacent turn outranks a repeated name, even after an incorrect answer', async () => {
  for (const n of [34, 35]) {
    const { s, choice } = replay(n);
    assert.ok(asksForEvent(s, choice));
    assert.deepEqual(testimony(s, choice).exact, []);
    const model = fake((t) =>
      t.name === 'verify_memory'
        ? { source: '1', name: '退潮青梅' }
        : t.name === 'answer'
          ? { line: '退潮青梅，我起的。', title: '新名字', mood: 'glad' }
          : undefined
    );
    const recalled = await recallEvent(model, s, choice);
    assert.deepEqual(recalled?.ids, [frame(16).id, frame(15).id]);
    assert.match(recalled!.reply.line, /退潮青梅/);
    assert.doesNotMatch(JSON.stringify(model.requests.at(-1)!.data), /薯条大臣|抵我欠/);
    assert.deepEqual(
      model.requests.map((t) => t.name),
      ['verify_memory', 'answer']
    );
    for (const name of ['薯条大臣', '汽水瓶', '又咸又酸']) {
      const guessed = fake(() => ({ source: '1', name }));
      assert.equal(await recallEvent(guessed, s, choice), undefined);
      assert.equal(guessed.requests.length, 1);
    }
  }
  assert.deepEqual(frame(35).recalled, [scene(16), scene(15)]);
  assert.match(frame(35).scene.line, /退潮青梅/);
});

test('the name needs both parts of its source and cannot be recovered from a later retelling', async () => {
  for (const source of [15, 16]) {
    const { s, choice } = replay(35);
    s.episodes.find((e) => e.id === scene(source))!.suppressed = true;
    const model = fake();
    assert.equal(await recallEvent(model, s, choice), undefined);
    assert.deepEqual(model.requests, []);
  }
});

test('not coming is a choice, not a time jump to the end of a booked event', async () => {
  const s = through(6);
  Object.assign(s, { day: 3, period: 3, remote: true });
  const c = {
    ...command('advance', '对不起，店里漏水，今晚我过不去了。你说的那一下暗灯，我只能留着下回看了。别等我。'),
    delivered: true,
  };
  const due = laterToday(s, c);
  assert.deepEqual(due?.此刻, [3, '薄暮']);
  assert.equal(due?.尚未到时的安排[0].约在今天, '夜晚');
  assert.deepEqual(agencyContext(s, c).今天稍后, due);
  const past = '明晚七点半，观众席见，我带汽水。';
  const draft = '我没等你，自己从片头看到片尾了';
  const candidate = () =>
    proposal({
      action: '',
      line: '先顾店，' + draft + '。散场还夸了林姐，换本接得挺顺。',
      goalStatus: 'achieved',
      goalProof: draft,
    });
  const vote = (past: string, draft: string) => fake(() => ({ verdict: 'early', past, draft }));
  const model = vote(past, draft);
  assert.match(await readBack(model, s, c, candidate(), []), /薄暮.*夜晚/);
  assert.deepEqual((model.requests[0].data as { 今天稍后: unknown }).今天稍后, due);
  assert.equal(await readBack(vote('根本没说过', draft), s, c, candidate(), []), '');
  assert.equal(await readBack(vote(past, '没有写出来的事'), s, c, candidate(), []), '');
  assert.equal(laterToday(s, command('talk', '我等到散场，才发消息。')), undefined);
  assert.equal(laterToday({ ...s, period: 4 }, c), undefined);
  const thread = s.threads.find((t) => t.text === past)!;
  thread.state = 'cancelled';
  assert.equal(laterToday(s, c), undefined);
  thread.state = 'open';
  s.episodes.find((e) => e.id === scene(6))!.suppressed = true;
  assert.equal(laterToday(s, c), undefined);
  assert.equal(agencyContext(s, c).今天稍后, undefined);
});

test('a whole event witnessed independently can use a previously identified start signal', async () => {
  const { s, c, p } = missedDate();
  const m = fake((t) =>
    t.name === 'wish'
      ? { basis: '1', result: 'fulfilled' }
      : { observed: '从暗灯看到散场', kind: 'complete', missing: '' }
  );
  await checkWish(m, s, c, p);
  assert.deepEqual(
    m.requests.map((r) => r.name),
    ['wish', 'outcome']
  );
  for (const r of m.requests) {
    const data = JSON.stringify(r.data);
    assert.match(data, /开场前暗灯/);
    assert.match(data, /林姐已经接了班/);
    assert.doesNotMatch(data, /汽水铺的小窗|水管钳|店里漏水/);
  }
  assert.equal(p.goalStatus, 'achieved');
  assert.equal(p.goalProof, '从暗灯看到散场，林姐换本稳得很。');
  assert.deepEqual(
    p.goalSources,
    s.turns.slice(-2).map((t) => t.id)
  );
  append(s, c, p);
  assert.equal(settlement(s)?.id, c.id);
  for (const id of p.goalSources!) {
    const source = s.episodes.find((e) => e.id === 'scene:' + id)!;
    source.suppressed = true;
    assert.equal(settlement(s), undefined);
    source.suppressed = false;
  }
});

test('a cue alone, an interrupted attempt and a plan never establish attendance', async () => {
  const { s, c, p } = missedDate();
  const earlier = s.turns.slice(-2);
  assert.equal(coversDuration(s.goal, p.line), false);
  for (const text of [
    '从暗灯看到散场，中途离席了一会儿。',
    '从中场看到散场。',
    '我没从暗灯看到散场。',
    '下次想从暗灯看到散场。',
    '灯一亮就散场了。',
    '我从中途一直看到最后一秒。',
    '我从片头看到一半就走了。',
    '我没有错过开场。',
  ]) {
    assert.equal(coversDuration(s.goal, text, earlier), false, text);
  }
  s.episodes.find((e) => e.id === scene(6))!.suppressed = true;
  p.goalStatus = 'achieved';
  const m = fake((t) =>
    t.name === 'wish'
      ? { basis: '1', result: 'fulfilled' }
      : { observed: '从暗灯看到散场', kind: 'complete', missing: '' }
  );
  await checkWish(m, s, c, p);
  assert.doesNotMatch(JSON.stringify(m.requests), /开场前暗灯/);
  assert.equal(p.goalStatus, 'advanced');
  assert.equal(p.goalProof, '');
  assert.equal(p.goalSources, undefined);
});

test('opening signals work outside the cinema and a late cue cannot stand for a start', () => {
  const goal = '全程陪妹妹跑完接力赛';
  const line = '我陪她从铜钟跑到终点。';
  const earlier = (words: string) => [{ ...frame(6), scene: { ...frame(6).scene, line: words } }];
  assert.equal(coversDuration(goal, line, earlier('铜钟一响就起跑。')), true);
  assert.equal(coversDuration(goal, line, earlier('中途才敲响铜钟。')), false);
  assert.equal(coversDuration(goal, '整场都陪着她，中途没有离开。'), true);
});

test('a correction in the next sentence can contradict a claim of full attendance', async () => {
  const { s, c, p } = missedDate();
  p.line = '从暗灯看到散场。不过，我中途离席了二十分钟。';
  p.goalStatus = 'achieved';
  const m = fake((t) =>
    t.name === 'wish'
      ? { basis: '1', result: 'fulfilled' }
      : { observed: '从暗灯看到散场', kind: 'complete', missing: '' }
  );
  await checkWish(m, s, c, p);
  assert.equal(p.goalStatus, 'advanced');
  assert.equal(p.goalProof, '');
  assert.equal(p.goalSources, undefined);
});
