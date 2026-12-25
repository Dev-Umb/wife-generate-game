import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, dayOf, weekOf, lastTurn, isClosed, type Save } from '../story/types.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { play } from '../story/engine.ts';
import { canon, createBook, diaryResolves, reflect } from '../story/director.ts';
import { append, fake, fresh, proposal, journal, chapter } from './fixtures.ts';
import { settlement } from '../story/continuity.ts';
import { agencyContext } from '../story/arc.ts';

test('the role can use her own overnight plan up to the next consequential choice, never after it', () => {
  const s = fresh();
  s.seed.tone = '轻松寓言';
  s.plan = { intent: '去排练室问能否独唱', friction: '剧务要离开', pressure: '父母将至' };
  append(s, command('talk', '我在后院藏了一双靴子'), proposal());
  s.day++;
  const next = agencyContext(s, command('advance'));
  assert.equal(next.今日打算尚未发生?.intent, s.plan.intent);
  assert.equal(next.工作之外, s.book.interests);
  assert.equal(next.故事基调, s.seed.tone);
  assert.equal(next.上次互动, undefined);
  assert.equal(agencyContext(s, command('continue')).今日打算尚未发生, undefined);
  const action = '剧务请她改唱合声，她当面谢绝。';
  append(s, command('act'), proposal({ action, pivot: { quote: action, kind: 'choice' } }));
  assert.equal(agencyContext(s, command('act')).今日打算尚未发生, undefined);
});

// Deliberately synthetic, unique text for the state machine only. Live
// tests assess generated language, initiative, people, and places separately.
function token(n: number) {
  return Array.from({ length: 8 }, (_, i) => String.fromCharCode(0x5200 + 8 * n + i)).join('');
}

test('tomorrow is planned in light of today’s setback, not an unwitnessed solo trip', async () => {
  const s = fresh();
  const line = '我没能上台。剧团已经解散了。';
  append(s, command('talk', '那就算了？'), proposal({ line, pivot: { quote: line, kind: 'setback' } }));
  s.remote = true;
  append(
    s,
    command('talk', '/独行 我去找投资人'),
    proposal({ line: '', action: '联系投资人', pivot: { quote: '联系投资人', kind: 'step' } })
  );
  const model = fake();
  await reflect(model, s);
  const data = JSON.stringify(model.requests.find((t) => t.name === 'life')?.data);
  assert.ok(data.includes(line));
  assert.ok(!data.includes('投资人'));
});

test('a single incidental term in a diary does not imply the main wish was fulfilled off stage', () => {
  const wish = '在一班夜渡靠岸时，亲自用码头广播向回家的人念完一段自己写的晚安词。';
  assert.equal(
    diaryResolves(wish, '在旧物摊淘到一本缺页的《冷笑话大全》，回家对着路灯把缺页处的笑点补写完整。'),
    false
  );
  assert.equal(diaryResolves(wish, '我终于在夜渡靠岸时把晚安词念完了。'), true);
  assert.equal(diaryResolves('修好一只走得过快的怀表', '我终于修好了怀表，长舒口气。'), true);
});

test('thirty virtual days survive nightly reload, four independent endings and a branch back to the first week', async () => {
  let s: Save = fresh();
  let serial = 0,
    count = 0;
  const m = fake((t) => {
    if (t.name === 'life') {
      const day = (t.data as { 第几日: number }).第几日;
      return { ...journal, personal: token(100 + day), index: token(200 + day), intent: token(300 + day) };
    }
    if (t.name === 'chapter')
      return { ...chapter, nextTitle: '下一本书' + ++count, nextGoal: token(400 + count) };
    if (t.name === 'wish') return { result: 'part_only', basis: '0', requirement: '仍有事没有做到' };
    if (t.name === 'scene') {
      const unique = token(++serial);
      return proposal({
        title: unique,
        action: unique + '。',
        line: token(500 + serial),
        change: unique,
        item: '',
        goalStatus: 'open',
        cues: [unique],
      });
    }
  });
  s = await play(s, command('begin'), m);
  for (let day = 1; day <= 30; day++) {
    if (day > 1) s = await play(s, command(isClosed(s) ? 'continue' : 'advance'), m);
    assert.equal(s.day, day);
    assert.equal(s.goal, day <= 7 ? s.book.goal : token(400 + weekOf(day) - 1));
    assert.equal(s.criterion?.goal, s.goal);
    if (dayOf(day) === 7) s = await play(s, command('resolve'), m);
    assert.equal(isClosed(s), dayOf(day) === 7);
    assert.equal(s.chapters.length, Math.floor(day / 7));
    assert.equal(s.episodes.filter((e) => e.id.startsWith('self:')).length, day - 1);
    const expected = day - 1 + Number(isClosed(s));
    assert.equal(s.episodes.filter((e) => e.id.startsWith('day:')).length, expected);
    s = restoreArchive(archiveText(s));
  }
  assert.equal(s.turns.length, 34);
  const firstEnding = s.turns.find((t) => t.day === 7 && t.kind === 'resolve')!;
  const back = forkAt(s, firstEnding.id);
  assert.equal(back.day, 7);
  assert.ok(isClosed(back));
  assert.ok(!archiveText(back).includes(token(404)));
  const resumed = await play(back, command('continue'), m);
  assert.equal(resumed.goal, s.chapters[0].nextGoal);
  assert.equal(resumed.day, 8);
  assert.equal(lastTurn(s).day, 30);
});

test('player-specified life outside work survives generation and drives the day after a settled wish', async () => {
  const s = fresh();
  const custom = '和住在隔壁的表姐闹了别扭，希望再一起去看球。';
  s.seed.interests = custom;
  s.book = await createBook(fake(), s.seed);
  assert.equal(s.book.interests, custom);
  const proof = '她独自登上舞台。';
  append(s, command('begin'), proposal({ action: proof, goalStatus: 'achieved', goalProof: proof }));
  assert.ok(settlement(s));
  const m = fake();
  await reflect(m, s);
  const profile = m.requests.find((t) => t.name === 'life')!.data as Record<string, unknown>;
  assert.equal(profile.工作以外的生活, custom);
  assert.equal(profile.明天的目标, undefined);
  assert.ok(profile.目标已有结果);
  assert.equal(canon(s).生活里的牵挂, custom);
  assert.equal(restoreArchive(archiveText(s)).book.interests, custom);
});
