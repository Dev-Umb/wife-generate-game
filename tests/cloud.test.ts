import assert from 'node:assert/strict';
import { test } from 'node:test';
import { at, cloud } from './cloud-session.ts';
import { command, lastTurn } from '../story/types.ts';
import { testimony, missingAnswer } from '../story/testimony.ts';
import { playerInput, travelInProse } from '../story/commands.ts';
import { clockIssue } from '../story/calendar.ts';
import { expressedPeriod } from '../story/timeline.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { play, sceneTask } from '../story/engine.ts';
import { privateTurn, isMuted, recall } from '../story/memory.ts';
import { playable } from '../story/options.ts';
import { excludedTopic } from '../story/constraints.ts';
import { copiedDiary } from '../story/director.ts';
import { continuityIssue } from '../story/continuity.ts';
import { initiative, turningPoints, applyReading, noMovement } from '../story/arc.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { rememberTurn } from '../story/memory.ts';
import { forkAt } from '../services/novelStore.ts';
import { fake, append, proposal, fresh, uniqueScene } from './fixtures.ts';

test('in the reader archive a correct noun with a reversed owner is still wrong', async () => {
  const s = at(13),
    cmd = cloud.turns[13],
    original = cmd.scene.line;
  const w = testimony(s, cmd);
  assert.equal(w.relation, '妹妹');
  assert.equal(w.kinOwner, '玩家');
  assert.match(missingAnswer(w, original), /你妹妹/);
  assert.equal(missingAnswer(w, '跑垒员。你妹起的。'), '');
  let first = true;
  const m = fake((t) =>
    t.name === 'answer'
      ? { mood: 'glad', title: '名字', line: first ? ((first = false), original) : '跑垒员。你妹妹取的。' }
      : undefined
  );
  const answer = lastTurn(await play(s, cmd, m));
  assert.match(answer.scene.line, /你妹妹/);
  assert.deepEqual(answer.recalled, ['scene:' + s.turns[1].id]);
  const other = fresh();
  append(other, command('talk', '养猫吗？'), proposal({ line: '我家的番茄色小猫叫“云朵”，我哥取的。' }));
  const theirs = testimony(other, command('talk', '你记得番茄色小猫叫什么？谁取的？'));
  assert.equal(theirs.kinOwner, '角色');
  assert.match(missingAnswer(theirs, '云朵。你哥取的。'), /我哥哥/);
  assert.equal(missingAnswer(theirs, '云朵。是我哥哥取的。'), '');
});
test('an explicit solo command separates immediately, including in old backups', async () => {
  const s = at(10);
  const original = cloud.turns[10];
  assert.ok(!s.remote);
  assert.ok(privateTurn(original));
  assert.ok(isMuted(cloud, original.id));
  const secret = '我也害怕明年';
  assert.ok(!publicTranscript(cloud).includes(secret));
  assert.ok(publicTranscript(cloud, true).includes(secret));
  assert.ok(!JSON.stringify(sceneTask(at(11), command('talk', '钱夹里写了什么？'))).includes(secret));
  assert.ok(!JSON.stringify(recall(at(11), secret, [])).includes(secret));
  for (const text of [original.text, '／独行：' + secret, '/独行' + secret, '/solo ' + secret]) {
    const cmd = playerInput(s, text);
    assert.equal(cmd.kind, 'quiet');
    const m = fake((t) =>
      t.name === 'solo' ? { ...uniqueScene(4), line: '', action: '末班缆车缓缓转向山下。' } : undefined
    );
    const isolated = await play(s, cmd, m);
    const own = lastTurn(isolated);
    assert.ok(own.remote && privateTurn(own));
    assert.ok(own.text.includes(secret));
    assert.equal(isolated.episodes.at(-1)?.owner, 'player');
    assert.ok(!JSON.stringify(sceneTask(isolated, command('talk', '猜我写了什么？'))).includes(secret));
    assert.ok(m.requests.every((t) => t.name === 'solo' || !JSON.stringify(t).includes(s.book.secret)));
  }
});
test('morning delivery, explicit afternoon return and a conditional future do not use the same clock', async () => {
  for (const [i, location, when] of [
    [4, '老球场', 0],
    [11, '巷口面包房', 0],
    [22, '邮局露台', 2],
  ] as const) {
    const c = cloud.turns[i];
    assert.equal(travelInProse(at(i), c), location);
    assert.equal(expressedPeriod(c.text, true), when);
  }
  assert.equal(expressedPeriod('我问她：“午后会来吗？”', true), undefined);
  assert.equal(expressedPeriod('明天我去送早餐。', true), undefined);
  assert.equal(expressedPeriod('昨晚说好了下午来。', true), undefined);
  assert.ok(clockIssue(2, cloud.turns[4].scene.action));
  assert.equal(clockIssue(0, cloud.turns[4].scene.action), '');
  assert.equal(clockIssue(2, '她想起了清晨的那次散步。'), '');
  assert.equal(clockIssue(2, '投影仪在幕布上放映昨夜的星空。'), '');
  const fiction = fresh();
  const sentence = '一束晨光从小瓶中流出。';
  assert.ok(clockIssue(4, sentence, fiction));
  fiction.seed.world = '这座城的物件能储存阳光';
  assert.equal(clockIssue(4, sentence, fiction), '');
  assert.ok(clockIssue(4, '窗外的晨光洒在石板路上。', fiction));
  const m = fake((t) => (t.name === 'scene' ? { ...uniqueScene(5), action: '' } : undefined));
  const morning = await play(at(4), cloud.turns[4], m);
  assert.equal(morning.period, 0);
  assert.equal(morning.location, '老球场');
  assert.ok(morning.remote);
  assert.equal(morning.turns.length, 5);
});
test('exclusions apply to an excuse and suggestions but are scoped to the current creator', () => {
  const o = cloud.turns[3],
    s = at(3);
  assert.match(excludedTopic(s.seed.limits, o.scene.line), /伤病/);
  assert.equal(excludedTopic('不要强制恋爱', '我上次的脚伤已经好了。'), '');
  assert.equal(excludedTopic('不要有世界末日', '这个世界没有魔法。'), '');
  assert.ok(!playable(s, o, '你那肩伤到底好了没？'));
  assert.ok(!playable(s, o, '我靠在栏杆上，回想上次我们经历过的'));
  assert.ok(!playable(s, o, "我挠着头笑道：'今天可真是个好日子。"));
});

test('same ultimatum with reversed word order and a recycled private routine are both detected', () => {
  const s = at(22);
  const proposed = cloud.turns[22];
  assert.match(continuityIssue(proposed.scene, s, proposed), /条件|重复/);
  const diaries = cloud.episodes.filter((e) => e.owner === 'character' && e.day > 0);
  assert.ok(copiedDiary(diaries[3].body!, diaries[3].title, diaries.slice(0, 3)));
  assert.ok(copiedDiary(diaries[5].body!, diaries[5].title, diaries.slice(0, 5)));
  assert.equal(copiedDiary('我给旧手套缝好了拇指。', '修手套', diaries), false);
});
test('a stated future plan is not a turning point and a reversal can be one without meeting the wish', () => {
  const s = at(26);
  const c = command('act');
  assert.ok(initiative(s, c));
  const aside = proposal({ next: '明天亲手投递这封信' });
  assert.equal(applyReading(s, c, aside, 'aside', '0'), noMovement);
  assert.equal(aside.goalStatus, 'open');
  assert.equal(aside.pivot, undefined);
  const outcome = proposal({
    action: '她把那封信撕成两半。',
    line: '这封只写给昨天的我。',
    goalStatus: 'open',
  });
  assert.equal(applyReading(s, c, outcome, 'setback', '1'), '');
  append(s, c, outcome);
  assert.equal(outcome.goalStatus, 'advanced');
  assert.equal(outcome.goalProof, '');
  s.episodes.push(rememberTurn(lastTurn(s)));
  const copy = restoreArchive(archiveText(s));
  assert.equal(turningPoints(copy).at(-1)?.quote, outcome.action);
  assert.ok(!turningPoints(forkAt(copy, copy.turns.at(-2)!.id)).length);
  copy.episodes.at(-1)!.suppressed = true;
  assert.equal(turningPoints(copy).length, 0);
  assert.equal(initiative(s, command('divert')), false);
  assert.equal(initiative(s, command('talk', '换个话题吧。')), false);
});
test('the controller re-reads difficult choices, but never treats a new prop as a decision', async () => {
  const s = at(26);
  let n = 0;
  const m = fake((t) => {
    if (t.name === 'scene')
      return n++
        ? proposal({
            action: '迟棠划掉了信纸上承诺留在城里的那一行。',
            line: '这样就敢寄了。',
            goalStatus: 'open',
          })
        : proposal({ action: '迟棠在栏杆旁拆开糖纸。', line: '喜欢甜的还是咸的？' });
    if (t.name === 'review')
      return { verdict: 'pass', draft: '', past: '', movement: 'aside', source: '0', correction: '' };
    if (t.name === 'turning_point' && n > 1)
      return { source: '1', movement: 'choice', change: '不再许诺一定留下' };
  });
  const after = await play(s, command('act'), m);
  assert.equal(lastTurn(after).attempts, 2);
  assert.equal(turningPoints(after).at(-1)?.quote, '迟棠划掉了信纸上承诺留在城里的那一行。');
});

test('a final rewrite keeps the last scene and the player’s choice, never the critic’s invented outcome', async () => {
  const s = at(28),
    c = command('resolve', cloud.turns[28].text);
  const last = lastTurn(s).scene.action;
  let i = 0;
  const model = fake((t) => {
    if (t.name === 'scene') {
      const data = JSON.stringify(t.data);
      assert.doesNotMatch(data, /投进了另一座浮岛/);
      if (++i < 3)
        return proposal({
          title: '重新踏上露台',
          action: '迟棠在露台上拍了两下手。',
          line: '等会再吃。',
          goalStatus: 'open',
          item: '',
        });
      assert.ok(data.includes(c.text));
      assert.ok(data.includes(last));
      assert.ok(!data.includes('角色眼前的选择'));
      assert.deepEqual((t.fields as { action: object }).action, { one: [''] });
      return proposal({
        title: '末班车',
        action: '',
        line: '半个可不够，我要最烫的那个。',
        goalStatus: 'open',
        item: '',
      });
    }
    if (t.name === 'review' && i < 3)
      return {
        verdict: 'contradiction',
        past: last,
        draft: '迟棠在露台上拍了两下手。',
        correction: '她已经投进了另一座浮岛',
        movement: 'aside',
        source: '0',
      };
  });
  const after = await play(s, c, model);
  assert.equal(lastTurn(after).attempts, 3);
  assert.equal(lastTurn(after).scene.title, '末班车');
  assert.equal(after.chapters[0].outcome, lastTurn(after).scene.line);
  assert.equal(restoreArchive(archiveText(after)).chapters[0].outcome, lastTurn(after).scene.line);
  assert.equal(after.chapters.length, 1);
});
