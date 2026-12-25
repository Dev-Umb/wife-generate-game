import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initiative } from '../story/arc.ts';
import { needsCut } from '../story/beats.ts';
import { before, ferry } from './ferry-session.ts';
import { command, lastTurn } from '../story/types.ts';
import { missingAnswer, testimony, phraseLength } from '../story/testimony.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { continuityIssue, pacing } from '../story/continuity.ts';
import { readPage, reactionIssue, shownText, textDue } from '../story/reading.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { sceneTask, play } from '../story/engine.ts';
import { travelInProse } from '../story/commands.ts';
import { fake, proposal, uniqueScene, fresh } from './fixtures.ts';
import { proxyRequest, scheduleIssue } from '../story/calendar.ts';
import { playable } from '../story/options.ts';
import { restingTopics } from '../story/attention.ts';
import { checkWish } from '../story/wish.ts';
import { unsupportedClaim } from '../story/evidence.ts';
import { reflect } from '../story/director.ts';
import { append, journal } from './fixtures.ts';

test('player-exported archive reopens after a complete week and the exact line is backed by a scene, not the chapter title', async () => {
  const s = restoreArchive(archiveText(ferry));
  assert.equal(s.turns.length, 33);
  assert.equal(s.chapters.length, 1);
  assert.ok(s.frames['place:石阶小巷']);
  s.chapters[0].echo = '记得收伞';
  const ask = command('talk', '还记得在关东煮摊，你写在纸巾上的八个字是什么吗？');
  const e = testimony(s, ask);
  assert.equal(e.quotes[0].turn, s.turns[25].id);
  assert.equal(e.quotes[0].speaker, '角色');
  assert.deepEqual(e.exact, ['风大，记得把伞收好。']);
  assert.match(missingAnswer(e, '风大记得收伞。'), /没有/);
  const s2 = before(26);
  let responses = 0;
  const model = fake((t) =>
    t.name === 'answer'
      ? { title: '原话', mood: 'glad', line: responses++ ? '风大，记得把伞收好。' : '风大记得收伞。' }
      : undefined
  );
  const turn = lastTurn(await play(s2, ask, model));
  assert.equal(turn.scene.line, '风大，记得把伞收好。');
  assert.deepEqual(turn.recalled, ['scene:' + s2.turns[25].id]);
  s.episodes.find((e) => e.id === 'scene:' + s.turns[25].id)!.suppressed = true;
  assert.equal(testimony(s, ask).exact.length, 0);
  assert.equal(phraseLength('原来是十一字'), 11);
  assert.equal(phraseLength('二十一个字'), 21);
  assert.equal(phraseLength('8个字'), 8);
  assert.equal(phraseLength('字幕上的字迹'), undefined);
});

test('only already-displayed text can be supplied to the player on inspection', async () => {
  const s = before(24),
    c = command('talk', ferry.turns[24].text);
  const m = fake((t) =>
    t.name === 'inscription'
      ? { versions: ['一二三', '八个字', '请绕道', '青山不改，绿水长流。'] }
      : undefined
  );
  assert.equal(shownText(s, c)?.length, 8);
  assert.equal(await readPage(m, s, c), '青山不改，绿水长流。');
  assert.match(reactionIssue('雾气散尽便是归途', '……只有六个字。你连标点符号都数进去了？'), /矛盾/);
  assert.equal(reactionIssue('风大，记得把伞收好。', '这八个字本来想留给你的。'), '');
  const rescue = fake((t) =>
    t.name === 'inscription'
      ? { versions: ['只有三个', '长长长长长长长长长'] }
      : t.name === 'lettering'
        ? { letters: [...'去去就回等等我呀'] }
        : undefined
  );
  assert.equal(await readPage(rescue, s, c), '去去就回等等我呀');
  assert.deepEqual(
    rescue.requests.map((t) => t.name),
    ['inscription', 'lettering']
  );
  await assert.rejects(
    readPage(
      fake((t) => (t.name === 'inscription' ? { versions: ['少字'] } : { letters: ['少', '字'] })),
      s,
      c
    ),
    /没有完整写出/
  );
  assert.doesNotMatch(JSON.stringify(m.requests), /鲸鱼怕痒|未归的一位/);
  assert.ok(textDue(command('talk', ferry.turns[23].text), ferry.turns[23].scene));
  assert.equal(textDue(c, proposal({ line: '我不想念。' })), '');
  assert.equal(textDue(c, proposal({ line: '只有八个字，“青山不改，绿水长流。”' })), '');
  lastTurn(s).scene.action = '她写下日记，不让你看，收回了本子。';
  assert.equal(shownText(s, c), undefined);
  assert.equal(shownText({ ...before(24), remote: true }, c), undefined);
});

test('a player-led day at a new location can start with a personal response even when the wish has stalled', () => {
  const s = before(21);
  s.day = 5;
  s.location = '堤上的关东煮摊';
  const c = command('advance', ferry.turns[21].text);
  assert.equal(initiative(s, c), false);
  assert.equal(needsCut(s, c, s.turns.slice(-4)), false);
  assert.equal(initiative(s, command('advance')), true);
  assert.equal(initiative(s, command('act')), true);
});
test('plain speech movement is explicit, respects ambiguity, and works across a new day or parting', async () => {
  for (const [i, place] of [
    [21, '堤上的关东煮摊'],
    [26, '修伞铺'],
    [27, '修伞铺'],
  ] as const) {
    const c = command(ferry.turns[i].kind, ferry.turns[i].text);
    assert.equal(travelInProse(before(i), c), place);
  }
  for (const phrase of [
    '今天你去广播室。',
    '明天我去修伞铺。',
    '我不会去修伞铺。',
    '我想去石阶小巷。',
    '“我去广播室。”她说。',
    '如果你有空，我去修伞铺。',
    '我走到广播室吗？',
    '我劝她去广播室。',
    '我去广播室旁边的邮局。',
  ]) {
    assert.equal(travelInProse(ferry, command('talk', phrase)), undefined, phrase);
  }
  assert.equal(
    travelInProse(
      { ...ferry, places: [...ferry.places, '楼下的关东煮摊'] },
      command('advance', '我去关东煮摊。')
    ),
    undefined
  );
  const s = await play(fresh(), command('begin'), fake());
  const next = await play(
    s,
    command('advance', '今天轮到我去厨房帮忙。'),
    fake((t) => (t.name === 'scene' ? uniqueScene(3) : undefined))
  );
  assert.equal(next.location, '厨房');
  assert.equal(next.day, 2);
  assert.equal(s.location, '前厅');
});

test('scheduled events respect their window and an explicit ban on delegation covers invitations, not refusals', () => {
  const s = ferry;
  assert.match(scheduleIssue(s.seed, s.book, 1, [s.turns[15].scene.action]), /当前是午前/);
  assert.equal(scheduleIssue(s.seed, s.book, 5, [s.turns[15].scene.action]), '');
  assert.equal(scheduleIssue(s.seed, s.book, 1, ['站务员在为今晚播报晚安词做准备。']), '');
  assert.equal(scheduleIssue(s.seed, s.book, 1, ['我正在排练晚安词。']), '');
  assert.ok(proxyRequest(s.seed, s.book, s.turns[7].scene.line));
  assert.ok(!proxyRequest(s.seed, s.book, '不用替我读，这回我自己来。'));
  const b = { ...s.book, law: '不准代签。' };
  assert.ok(proxyRequest(s.seed, b, '赶得及的话，帮我签个名？'));
  assert.equal(proxyRequest(s.seed, b, '我自己签。'), '');
  const seed = { ...s.seed, world: '每到清晨，所有人一起举行祈愿礼。' };
  assert.ok(scheduleIssue(seed, s.book, 5, ['广场正在举行祈愿礼。']));
});

test('waiting, recent gestures and a repeated description from a previous day trigger intervention', () => {
  const s = before(19);
  assert.ok(pacing(s, command('talk', s.turns.at(-1)!.text)).转换);
  assert.ok(pacing(s, command('talk', ferry.turns[19].text)).转换);
  assert.match(
    continuityIssue(ferry.turns[18].scene, before(18), command('talk', ferry.turns[18].text)),
    /重复|相同/
  );
  assert.match(continuityIssue(ferry.turns[19].scene, s, command('talk', ferry.turns[19].text)), /已有相同/);
});

test('private solo text stays off exports and cannot leak through an incomplete index, even if the player asks', async () => {
  const s = before(13);
  const password = '鲸鱼怕痒';
  assert.ok(publicTranscript(s, true).includes(password));
  assert.ok(!publicTranscript(s).includes(password));
  const hidden = s.turns[11].id;
  s.episodes = s.episodes.filter((e) => !e.source.includes(hidden));
  const c = command('talk', '我刚才在送货单写的原话是什么？');
  assert.ok(!JSON.stringify(sceneTask(s, c)).includes(password));
  assert.equal(playable(s, c, '接过稿子走上台阶'), false);
  const m = fake((t) =>
    t.name === 'answer'
      ? { title: '外婆的伞', mood: 'calm', line: '慢半拍，是你外婆起的。' }
      : t.name === 'options'
        ? { options: ['那你外婆好吗？', '答对了。我这边开始下雨了。'] }
        : undefined
  );
  const next = await play(s, command('talk', ferry.turns[13].text), m);
  assert.ok(!JSON.stringify(m.requests).includes(password));
  assert.deepEqual(lastTurn(next).scene.options, ['答对了。我这边开始下雨了。']);
});
test('incidental props leave focus after repetition, but the player can recall them or pin the memory', () => {
  const s = fresh();
  for (const a of ['她拆开那包薄荷糖。', '她吃了两颗薄荷糖。', '她把薄荷糖分给了路人。']) {
    append(
      s,
      command('act'),
      proposal({ cues: ['薄荷糖', '前厅', '独自上台'], action: a, line: '先等等。' })
    );
  }
  assert.ok(restingTopics(s).includes('薄荷糖'));
  assert.ok(!restingTopics(s, '那包薄荷糖还剩几颗？').length);
  assert.ok(!restingTopics(s).includes('独自上台'));
  s.episodes.push({
    id: 'a',
    owner: 'shared',
    day: 1,
    title: '糖',
    source: [lastTurn(s).id],
    cues: ['薄荷糖'],
    pinned: true,
  });
  assert.ok(!restingTopics(s).includes('薄荷糖'));
});
test('the actor cannot use an invented preference as old testimony', () => {
  const s = fresh(),
    c = command('advance');
  const claim = '趁热喝，这次没加糖，是你以前抱怨过太甜的那种。';
  assert.ok(unsupportedClaim(s, c, claim));
  append(s, command('talk', '我喝过了。这咖啡太甜了！'), proposal());
  assert.ok(!unsupportedClaim(s, c, claim));
});

test('an overused prop cannot stall the story, but can be used to change the outcome', async () => {
  const s = before(20);
  assert.ok(restingTopics(s).includes('稿纸'));
  const paper = '林雾把稿纸交给唐姨，申请今晚的试读时间。';
  let turns = 0;
  const m = fake((t) => {
    if (t.name === 'scene')
      return ++turns === 1
        ? proposal({ action: '林雾把稿纸摆到长凳上。', line: '风还真大。', goalStatus: 'open' })
        : proposal({ action: paper, line: '错一个字也算我的。', goalStatus: 'advanced' });
    if (t.name === 'review' && turns === 1)
      return { verdict: 'pass', past: '', draft: '', correction: '', movement: 'aside', source: '0' };
    if (t.name === 'wish') return { result: 'part_only', basis: '0', requirement: '未实际播出' };
  });
  const r = await play(s, command('act'), m);
  assert.equal(lastTurn(r).attempts, 2);
  assert.equal(lastTurn(r).scene.pivot?.quote, paper);
  assert.equal(lastTurn(r).scene.goalStatus, 'advanced');
});
test('a metaphor can be supported by an actual finished object, trading it away does not undo the wish', async () => {
  const s = fresh();
  s.goal = '修好一只走得过快的怀表';
  s.criterion = { goal: s.goal, necessary: '怀表走时恢复正常速度', insufficient: '只是擦去油污' };
  const passage = proposal({
    action: '她合上表盖，将校准后的怀表推向桌沿。',
    line: '这表终于肯听话了。',
    goalStatus: 'achieved',
  });
  const verdict = (result: string) =>
    fake((t) =>
      t.name === 'outcome'
        ? { kind: 'complete', observed: '校准后的怀表', missing: '' }
        : { result, requirement: '走时恢复正常', basis: '2' }
    );
  await checkWish(verdict('fulfilled'), s, command('advance'), passage);
  assert.equal(passage.goalStatus, 'achieved');
  assert.equal(passage.goalProof, passage.action);
  const barter = proposal({
    action: '千粒将怀表搁在柜台上。',
    line: '这表准得连心跳都嫌慢了，换糖行吗？',
    goalStatus: 'achieved',
  });
  await checkWish(verdict('abandoned'), s, command('advance'), barter);
  assert.equal(barter.goalStatus, 'advanced');
  let n = 0;
  const day = await reflect(
    fake((t) =>
      t.name === 'life' && n++ === 0
        ? { ...journal, personal: '我终于修好了怀表，长舒口气。', index: '修好怀表' }
        : undefined
    ),
    s
  );
  assert.doesNotMatch(day.personal, /怀表/);
});
