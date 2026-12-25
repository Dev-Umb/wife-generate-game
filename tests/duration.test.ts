import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, dayOf, weekOf, lastTurn, isClosed, type Save } from '../story/types.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { play, sceneTask } from '../story/engine.ts';
import {
  lifeEvents,
  currentInterests,
  repeatsResolution,
  skipsTime,
  carryTimeCut,
  timeIssue,
  passedWindow,
} from '../story/timeline.ts';
import { rememberTurn } from '../story/memory.ts';
import { freeDay } from '../story/beats.ts';
import { readBack } from '../story/evidence.ts';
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

test('a day can mark a durable change by a real turn id, so it survives a restore but not an earlier branch or mute', async () => {
  const s = fresh();
  const debut = command('begin');
  append(s, debut, proposal({ action: '幕布慢慢升起。', line: '灯有点晃眼。' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const fact = command('talk', '那边的事情怎么样了？');
  append(
    s,
    fact,
    proposal({ action: '外面的雨忽然停了。', line: '小禾答应了我，今年冬天可以借她家的阁楼排练。' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  const m = fake((t) =>
    t.name === 'reflect'
      ? { ...journal, consequence: '2' }
      : t.name === 'scene'
        ? proposal({ action: '她把门上的招租启事收起来。', line: '我把钥匙领回来了。', change: '' })
        : undefined
  );
  const freshCopy = await play(s, command('advance'), m);
  const stored = restoreArchive(archiveText(freshCopy));
  assert.equal(stored.episodes.find((e) => e.id === 'day:1')?.consequence, fact.id);
  assert.match(lifeEvents(stored)[0].line, /阁楼/);
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'life')?.data), /阁楼/);
  assert.deepEqual(lifeEvents(forkAt(stored, debut.id)), []);
  stored.episodes.find((e) => e.id === 'scene:' + fact.id)!.suppressed = true;
  assert.deepEqual(lifeEvents(stored), []);
  const ep = stored.episodes.find((e) => e.id === 'day:1')!;
  ep.consequence = lastTurn(stored).id;
  assert.throws(() => restoreArchive(JSON.stringify(stored)));
});
test('named relationships can actually change, without rewriting the original profile or erasing unrelated people', () => {
  const s = fresh();
  s.book.interests = '爱看球。和邻居小常闹了一点别扭。想向谷雨道歉。';
  append(s, command('talk'), proposal({ action: '', line: '我昨天跟小常和好啦，刚赔了她一锅饺子。' }));
  assert.equal(currentInterests(s), '爱看球。想向谷雨道歉。');
  assert.ok(repeatsResolution(s, '想找小常打破冷战。'));
  assert.ok(!repeatsResolution(s, '小常陪我去看比赛。'));
  assert.ok(!repeatsResolution(s, '想找谷雨打破冷战。'));
  assert.ok(s.book.interests.includes('别扭'));
  s.episodes.push(rememberTurn(lastTurn(s)));
  s.episodes.at(-1)!.suppressed = true;
  assert.equal(currentInterests(s), s.book.interests);
  assert.equal(repeatsResolution(s, '想找小常打破冷战。'), '');
  s.episodes.at(-1)!.suppressed = false;
  append(s, command('talk'), proposal({ line: '我跟小常又吵架了。' }));
  assert.equal(currentInterests(s), s.book.interests);
  assert.equal(repeatsResolution(s, '想找小常打破冷战。'), '');
});
test('after the goal is resolved the next free action starts from a personal plan, not the original task', () => {
  const s = fresh();
  s.day = 4;
  s.goal = '在公园为小凯亲手装好新滑梯';
  s.seed.premise = '她已经两次装错滑梯。';
  const proof = '她在公园为小凯装好了滑梯。';
  append(
    s,
    command('act'),
    proposal({ goalStatus: 'achieved', goalProof: proof, action: proof, line: '小凯可以去玩了。' })
  );
  s.day++;
  s.plan = { intent: '带表姐看看海', pressure: '风浪大', friction: '她不爱出门' };
  const cmd = command('advance');
  assert.match(JSON.stringify(freeDay(s, cmd)), /看看海/);
  const data = JSON.stringify(sceneTask(s, cmd).task.data);
  assert.match(data, /看看海/);
  assert.doesNotMatch(data, /滑梯/);
  assert.equal(freeDay(s, command('talk', '还记得滑梯是什么颜色吗？')), undefined);
  assert.equal(freeDay(s, command('advance', '我还想和小凯再去玩滑梯。')), undefined);
});

test('a second use of a skill on a different object is not repeating the same finished task', async () => {
  const s = fresh(),
    c = command('act');
  const original = '她放下怀表，指针归正。',
    changed = '她将修好的手柄平举在两人中间。';
  append(s, c, proposal({ action: original, goalStatus: 'achieved', goalProof: original }));
  const judge = fake((t) =>
    t.name === 'same_event'
      ? { same: 'different', previous: '怀表', current: '手柄' }
      : {
          verdict: 'stall',
          past: original,
          draft: changed,
          correction: '做过了',
        }
  );
  assert.equal(await readBack(judge, s, command('advance'), proposal({ action: changed }), []), '');
  assert.equal(judge.requests.at(-1)!.name, 'same_event');
  const repeat = '她放下怀表，又一次把指针归正。';
  const duplicate = fake(() => ({ verdict: 'stall', past: original, draft: repeat, correction: '做过了' }));
  const feedback = await readBack(duplicate, s, command('advance'), proposal({ action: repeat }), []);
  assert.match(feedback, /重复/);
  assert.ok(feedback.includes(original));
  assert.ok(!feedback.includes('做过了'));
  assert.equal(duplicate.requests.length, 1);
});

test('the film title does not turn the closing credits into a missed opportunity', () => {
  const s = fresh();
  const input =
    '我坐到票上写的第二排，给你空着倒数第二个座位。灯一暗，我就不说话了，坐到《最后一只鸟》演职员表走完。';
  assert.equal(skipsTime(input), true);
  assert.equal(passedWindow(input), false);
  assert.equal(sceneTask(s, command('talk', input)).window, undefined);
  assert.equal(skipsTime('这本漫画叫《直到世界结束》，要借给你吗？'), false);
  assert.equal(passedWindow('我听着《最后的我们》，等到末班车开走。'), true);
  assert.equal(passedWindow('我看到最后一位选手越过了终点。'), true);
});

test('the player can supply an explicit time cut but cannot establish who met a goal', () => {
  const input = '我把饮料收好，坐到《夏天的最后一站》演职员表走完。';
  const exit = '灯光亮起，她独自往门口走。';
  const action = carryTimeCut(input, exit, '我还有事，先走了。');
  assert.equal(action, '《夏天的最后一站》演职员表走完后，' + exit);
  assert.equal(timeIssue(input, action, ''), '');
  assert.equal(carryTimeCut('我留到拍卖会结束。', exit, ''), '拍卖会结束后，' + exit);
  for (const hypothetical of [
    '我说：“我坐到散场。”',
    '如果能等到演出结束就好了。',
    '我打算留到演出结束。',
    '我等到她走完。',
    '我把书看完。',
    '我坐到散场好吗？',
  ])
    assert.equal(carryTimeCut(hypothetical, exit, ''), exit);
  for (const early of ['灯光骤灭，电影开始了。', '她还在等开场。', '她说还没散场。', '散场后人走光了。'])
    assert.equal(carryTimeCut(input, early, ''), early);
});

test('different acts can have unrelated sources even with a pronoun, not fabricated evidence', async () => {
  const s = fresh();
  const past = '林姐说今晚她加班，至于顶班的，大概是哪个来借地方躲雨的邻居。';
  const draft = '她走下银幕前的台阶，将一张带齿孔的旧排片条递到你手中。';
  append(s, command('talk'), proposal({ action: '', line: past }));
  const judge = (current: string, same = 'different') =>
    fake((t) =>
      t.name === 'same_event'
        ? { previous: '顶班的', current, same }
        : { verdict: 'stall', past, draft, correction: '重复了' }
    );
  const review = (current: string, same = 'different') =>
    readBack(judge(current, same), s, command('talk', '散场后。'), proposal({ action: draft }), []);
  assert.equal(await review('她'), '');
  assert.match(await review('不在正文'), /重复/);
  assert.match(await review('她', 'same'), /重复/);
});
