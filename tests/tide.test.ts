import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tide, until, input, row, soup } from './tide-session.ts';
import { command } from '../story/types.ts';
import { effects, changedCircumstance, effectIssue } from '../story/effects.ts';
import { settlement, continuityIssue } from '../story/continuity.ts';
import { travelInProse } from '../story/commands.ts';
import { initiative, reconsider, noMovement } from '../story/arc.ts';
import { freeDay } from '../story/beats.ts';
import { testimony, missingAnswer } from '../story/testimony.ts';
import { knownToCharacter, conclude } from '../story/director.ts';
import { playerOptions } from '../story/options.ts';
import { sceneTask, play } from '../story/engine.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { outOfFrame } from '../story/setting.ts';
import { append, proposal, fresh, fake, approved, chapter } from './fixtures.ts';
import { readBack } from '../story/evidence.ts';

test('a model may index a physical change outside the scenario using only an observed sentence', async () => {
  for (const [action, detail, subject, accepted] of [
    ['白帆号逐渐被水平线吞没。', '1', '白帆号', true],
    ['白帆号逐渐被水平线吞没。', '1', '红帆号', false],
    ['她想起白帆号逐渐被水平线吞没。', '1', '白帆号', false],
    ['她转身望着海面。', '2', '白帆号', false],
  ] as const) {
    const s = fresh(),
      c = command('talk', '还要多久？');
    const p = proposal({ action, line: '白帆号逐渐被水平线吞没。', cues: [] });
    await readBack(
      fake((t) => (t.name === 'review' ? { ...approved, detail, subject, state: 'gone' } : undefined)),
      s,
      c,
      p,
      []
    );
    append(s, c, p);
    assert.equal(p.observation?.subject, accepted ? '白帆号' : undefined);
    const result = effects(s);
    assert.deepEqual(
      result.map((e) => e.key),
      accepted ? ['白帆号'] : []
    );
    if (accepted) assert.equal(result[0].evidence, action);
  }
});

test('a departure changes what can be attempted, independently of whether the wish was fulfilled', () => {
  const before = until(7),
    after = restoreArchive(archiveText(until(8)));
  assert.equal(changedCircumstance(before), undefined);
  assert.equal(changedCircumstance(after)?.id, tide.turns[7].id);
  assert.equal(settlement(after), undefined);
  assert.equal(initiative(after, command('advance')), false);
  assert.ok(freeDay(after, command('advance')));
  assert.equal(effectIssue(after, command('act'), '她想起小云鲸消失在南方的那一刻。'), '');
  assert.equal(effectIssue(after, command('act'), '她抬头看远处另一群云鲸。'), '');
  assert.equal(effectIssue(after, command('act'), '小云鲸居然又飞回来了，头上粘着草籽。'), '');
  assert.ok(effectIssue(after, command('act'), '林雾解开系着小云鲸的绳子。', '我要把它放走了。'));
  assert.ok(effectIssue(after, command('act'), '', '再等等，它自己会走的。'));
  assert.equal(effectIssue(after, command('act'), '', '走的时候它连招呼也没打。'), '');
  assert.equal(effectIssue(after, command('act'), '', '我昨天梦见小云鲸消失了。'), '');
  const ep = after.episodes.find((e) => e.source.includes(tide.turns[7].id))!;
  ep.suppressed = true;
  assert.ok(!changedCircumstance(after));
});

test('the same reasoning applies to a different story, and a witnessed return changes it back', () => {
  const s = fresh();
  s.goal = '盼望白帆号抵达北方小岛';
  const check = (action: string) =>
    append(s, command('act'), proposal({ action, cues: ['白帆号'], line: '' }));
  check('她坐在白帆号的船舷边，远处男人的背影消失在天桥下。');
  check('要是白帆号消失了，谁还能找到它？');
  assert.equal(changedCircumstance(s), undefined);
  check('白帆号驶离了港口。');
  assert.ok(changedCircumstance(s));
  s.day++;
  assert.ok(effectIssue(s, command('act'), '她登上白帆号，抓起缆绳。'));
  check('白帆号又开回了港口。');
  assert.equal(changedCircumstance(s), undefined);
  assert.equal(effectIssue(s, command('act'), '她登上白帆号，抓起缆绳。'), '');
  assert.equal(effects(s).at(-1)?.state, 'here');
});

test('the same seven-day backup supplies material, location and repeat regression cases', () => {
  for (const i of [11, 16, 20, 21, 24]) {
    const s = until(i),
      t = tide.turns[i];
    s.day = t.day;
    s.location = t.location;
    assert.match(effectIssue(s, input(i), t.scene.action, t.scene.line), /已经发生/, 'turn ' + i);
  }
  const s = until(20);
  assert.equal(effectIssue(s, input(20), '突来的雨又打湿了床单。'), '');
  assert.match(continuityIssue(tide.turns[12].scene, until(12), input(12)), /整句|同一个梗/);
  const { retired } = sceneTask(until(8), command('talk', soup));
  assert.ok(!retired.includes('鱼丸'));
  assert.ok(retired.includes('晕船'));
});

test('a compound place can be referenced by its district without carrying the camera across town', () => {
  const s = until(24);
  assert.equal(outOfFrame(s, '她拎起包，径直走向老市场找摊主打听消息。'), true);
  assert.equal(outOfFrame(s, '她朝老市场的方向挥了挥手。'), false);
  assert.equal(outOfFrame(s, '她想起昨天走向老市场找朋友的那一刻。'), false);
  assert.equal(outOfFrame({ ...s, location: '老市场的鱼丸摊' }, '她拎起包，走向老市场找摊主。'), false);
});
test('the door, private destination and dawn journey move the stage only when actually taken', async () => {
  const s = until(3);
  assert.equal(travelInProse(s, input(3)), '林雾的小套间');
  assert.equal(travelInProse(s, input(11)), '候船亭');
  for (const text of [
    '明天我去候船亭。',
    '天亮我去候船亭吗？',
    '我想敲开林雾家的门。',
    '你第一次敲开林雾家的门。',
    '如果我敲开林雾家的门，她会生气吗？',
  ]) {
    assert.equal(travelInProse(s, command('advance', text)), undefined, text);
  }
  const solo = await play(
    until(4),
    { ...input(4), alone: true },
    fake((t) =>
      t.name === 'solo'
        ? { action: '门廊里最后一盏灯灭了。', title: '灯影', discovery: '', cues: ['门廊'], options: [] }
        : undefined
    )
  );
  assert.equal(solo.location, '江屿的住处');
  assert.ok(!knownToCharacter(solo).includes(solo.location));
  assert.ok(restoreArchive(archiveText(solo)).remote);
});

test('one punctuation mark can ask for an owner, a relative and the name inside corner brackets', () => {
  const w = testimony(until(14), input(14));
  assert.deepEqual(w.exact, ['如履平地', '你爸的第一条船']);
  assert.equal(missingAnswer(w, '你妈给你爸的第一条船取的名字，如履平地。'), '');
  assert.match(missingAnswer(w, '你妈妈起的。'), /如履平地/);
  assert.notEqual(missingAnswer(w, '我妈妈给你爸的第一条船取名如履平地。'), '');
});

test('a recalled seat belongs to the person who booked it and a relative week is not a new promise', () => {
  const w = testimony({ ...tide, day: 8 }, command('talk', row));
  assert.equal(missingAnswer(w, '这周三晚上八点，你坐第一排。'), '');
  assert.ok(missingAnswer(w, '下周三晚上八点，你坐第一排。'));
  assert.ok(missingAnswer(w, '这周三晚上八点，我坐第一排。'));
  assert.match(w.quotes[0].text, /下周三/);
});

test('player suggestions do not echo the last reply or assert an unknown quote', async () => {
  for (const i of [6, 8, 17]) {
    const p = structuredClone(tide.turns[i].scene);
    const rejected = p.options[0];
    await playerOptions(
      fake(() => ({ options: [rejected, '我把手放在口袋里。'] })),
      until(i),
      input(i),
      p
    );
    assert.ok(!p.options.includes(rejected), rejected);
  }
});

test('taking a costly compromise counts as movement but does not permanently settle a wish', async () => {
  const s = fresh();
  s.goal = '修好走时太快的怀表';
  const c = command('advance');
  const p = proposal({
    action: '她摘下了放大镜。',
    line: '与其强行校准毁掉它，不如让它带着误差继续跑下去。',
  });
  const reader = fake(() => ({ source: '2', change: '决定保留误差，放弃修复尝试', movement: 'aside' }));
  assert.equal(await reconsider(reader, s, c, p), '');
  assert.deepEqual(p.pivot, { quote: p.line, kind: 'choice' });
  append(s, c, p);
  assert.equal(settlement(s), undefined);
  const hypothetical = proposal({ line: '如果让我选择，与其弄坏它，不如就放在这里？' });
  assert.equal(await reconsider(reader, s, command('act'), hypothetical), noMovement);
});

test('coda uses the selected complete earlier passage, never trivia, an invented link, or a private act', async () => {
  const s = fresh();
  const actual = '你肯把旧剧场的钥匙交给我，我想试试。';
  append(s, command('talk', '我把钥匙放在前台。'), proposal({ action: '她点了点头。', line: actual }));
  s.day = 3;
  append(s, command('talk', '还记得旧剧场是谁起的名字？'), proposal({ line: '旧剧场是你妈妈起的名字。' }));
  s.remote = true;
  append(s, command('leave', '我去旧剧场。'), proposal({ action: '我把旧剧场的钥匙埋进树下。', line: '' }));
  s.remote = false;
  s.day = 7;
  append(s, command('resolve', '我走进旧剧场。'), proposal({ line: '现在我把旧剧场的钥匙还给你。' }));
  const end = await conclude(
    fake((t) => {
      if (t.name !== 'chapter') return;
      const options = (t.data as { 片尾回忆: { quote: string }[] }).片尾回忆;
      assert.deepEqual(
        options.map((c) => c.quote),
        [actual]
      );
      return { ...chapter, after: '1' };
    }),
    s
  );
  assert.equal(end.after, actual);
  assert.equal(
    (
      await conclude(
        fake(() => ({ ...chapter, after: '999' })),
        s
      )
    ).after,
    ''
  );
  assert.equal(
    (
      await conclude(
        fake(() => ({ ...chapter, after: '0' })),
        s
      )
    ).after,
    ''
  );
});

test('the suggested replies after a correct answer cannot change the speaker or invent a flashback', async () => {
  const ask = async (s: typeof tide, c: ReturnType<typeof command>, line: string, bad: string) => {
    const good = '听见你这么说，我忽然有点开心。';
    const p = proposal({ line, action: '', options: [bad, good] });
    await playerOptions(
      fake(() => ({ options: [bad, good] })),
      s,
      c,
      p
    );
    assert.deepEqual(p.options, [good]);
  };
  await ask(until(14), input(14), '你妈妈给你爸的第一条船起了名叫如履平地。', '如履平地，爸起的名。');
  await ask(
    { ...tide, day: 8 },
    command('talk', row),
    '记得，这周三晚上八点，你坐第一排。',
    '记得，那天风很大。'
  );
});

test('changing direction can follow an earlier departure, but only with a grounded second reading', async () => {
  const s = fresh(),
    old = '未央朝着侧门走去。',
    act = '未央转身走回前厅，拨通了经纪人的电话。';
  append(s, command('act'), proposal({ action: old }));
  const check = async (phrase: string) => {
    const m = fake((t) =>
      t.name === 'review'
        ? { ...approved, past: old, draft: act, verdict: 'contradiction' }
        : t.name === 'sequence'
          ? { action: phrase, sequence: 'later' }
          : undefined
    );
    const result = await readBack(m, s, command('talk', '你打算怎么办？'), proposal({ action: act }), []);
    return { result, checked: m.requests.some((q) => q.name === 'sequence') };
  };
  const later = await check('转身走回前厅');
  assert.ok(later.checked);
  assert.equal(later.result, '');
  assert.match((await check('向外跑去')).result, /矛盾/);
  s.seed.rules = old;
  assert.deepEqual((await check('转身走回前厅')).checked, false);
});
