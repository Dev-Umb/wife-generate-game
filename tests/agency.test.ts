import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { play, sceneTask } from '../story/engine.ts';
import { limitsIssue, witnesses } from '../story/constraints.ts';
import { createBook, reflect, canon } from '../story/director.ts';
import { boundaries, rememberChange, violation, useQuestion, useReplyIssue } from '../story/commitments.ts';
import { continuityIssue, settlement } from '../story/continuity.ts';
import { playerInput } from '../story/commands.ts';
import { receipts, expressedPeriod, repeatedDelivery } from '../story/timeline.ts';
import { command, lastTurn, isClosed } from '../story/types.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { dayTurns, episodeText, recall } from '../story/memory.ts';
import { playable } from '../story/options.ts';
import { replaysDiary } from '../story/evidence.ts';
import { append, fake, fresh, proposal, uniqueScene } from './fixtures.ts';

const market = () =>
  restoreArchive(readFileSync(new URL('./data/market-day7.json', import.meta.url), 'utf8'));

test('historic seventh-day save can close with an unmet wish without forcing an achievement', async () => {
  const s = market();
  assert.equal(s.turns.length, 29);
  assert.ok(boundaries(s).some((x) => x.includes('不要卖有我的画')));
  const m = fake((t) => {
    if (t.name === 'scene')
      return proposal({
        action: '她把小黑板转向明天要来的那排摊位。',
        line: '行啊。我的灯再借你一会。',
        item: '',
        goalStatus: 'open',
        goalProof: '',
      });
    if (t.name === 'wish') return { requirement: '陌生人带走画', basis: '0', result: 'no_evidence' };
    if (t.name === 'review')
      return {
        effect: '',
        source: '0',
        movement: 'aside',
        verdict: 'pass',
        past: '',
        draft: '',
        correction: '',
      };
  });
  const end = await play(s, command('resolve', '明天能不能继续并排摆摊？'), m);
  assert.equal(end.day, 7);
  assert.ok(isClosed(end));
  assert.equal(settlement(end), undefined);
  assert.equal(lastTurn(end).attempts, 1);
  assert.equal(s.chapters.length, 0);
  assert.equal(restoreArchive(archiveText(end)).turns.length, 30);
  const eight = await play(
    end,
    command('continue'),
    fake((t) => (t.name === 'scene' ? uniqueScene(8) : undefined))
  );
  assert.equal(eight.day, 8);
  assert.equal(eight.goal, end.chapters[0].nextGoal);
});

test('a permission request may not become a completed act in the opening or even an invented backstory', async () => {
  const s = market();
  const rewritten = { ...s.book, first: '她挑出一支蓝色的笔，先开口征求意见。' };
  const m = fake((t) => {
    if (t.name === 'world') return s.book;
    if (t.name === 'permission' && JSON.stringify(t.data).includes('勾勒阿棠'))
      return { act: '勾勒阿棠低头捆扎旧书脊的背影', consent: 'missing' };
    if (t.name === 'premise')
      return Object.fromEntries(
        ['premise', 'secret', 'first', 'past'].map((k) => [k, rewritten[k as keyof typeof rewritten]])
      );
  });
  const book = await createBook(m, s.seed);
  assert.equal(book.first, rewritten.first);
  assert.equal(book.goal, s.seed.desire);
  assert.equal(book.law, s.seed.rules);
  assert.ok(m.requests.some((t) => t.name === 'premise'));
  assert.equal(s.book.first.includes('勾勒'), true);
});

test('facility permits are checked for the specific act, with both earlier grants and withdrawals in order', async () => {
  const s = fresh();
  s.book.law = s.seed.rules = '必须经场务同意才能使用追光灯。';
  append(s, command('talk', '我猜你喜欢红色'), proposal({ action: '场务小林同意她今晚试灯。' }));
  s.remote = true;
  append(s, command('talk', '/独行 小林说什么？'), proposal({ action: '小林同意了后天试灯。', line: '' }));
  s.remote = false;
  append(s, command('meet'), proposal({ action: '小林忽然改口，撤销了许可。' }));
  const m = fake((t) => (t.name === 'permission' ? { act: '递给你夹子', consent: 'missing' } : undefined));
  assert.equal(await limitsIssue(m, s.seed, s.book, ['她递给你夹子。'], undefined, s, command('act')), '');
  assert.deepEqual(
    m.requests.map((t) => t.name),
    ['limits']
  );
  const trail = witnesses(s)!;
  assert.deepEqual(
    trail.map((t) => t.当时的动作),
    ['场务小林同意她今晚试灯。', '小林忽然改口，撤销了许可。']
  );
  assert.equal(JSON.stringify(m.requests[0].data).includes(JSON.stringify(trail)), true);
  assert.deepEqual(canon(s).第三人表态仅限当时明确同意的范围, trail);
  const probe = fake((t) =>
    t.name === 'permit' ? { action: '1', authorization: '', status: 'missing' } : undefined
  );
  assert.match(
    await limitsIssue(
      probe,
      s.seed,
      s.book,
      ['她把手放在追光灯的按钮上，毫不犹豫地按了下去。'],
      undefined,
      s,
      command('act')
    ),
    /尚未获准/
  );
  assert.equal(probe.requests.at(-1)?.name, 'permit');
  const hallucinated = fake((t) =>
    t.name === 'permit' ? { action: '1', authorization: '主任已经准许了', status: 'allowed' } : undefined
  );
  assert.ok(
    await limitsIssue(hallucinated, s.seed, s.book, ['她接通追光灯的电源。'], undefined, s, command('act'))
  );
  s.seed.rules = s.book.law = '得到明确同意后才能公开节目。';
  const media = fake();
  await limitsIssue(media, s.seed, s.book, ['她决定下周公开节目。'], undefined, s, command('act'));
  assert.ok(!media.requests.some((t) => t.name === 'permit'));
});

test('a condition can be acted upon, but cannot be cited as final permission', async () => {
  const s = fresh();
  s.book.law = s.seed.rules = '必须经场务同意才能使用追光灯。';
  const promise = '只要你先跟台上对好位置，今晚就让你用。';
  append(s, command('act'), proposal({ action: '场务隔着帘子喊道。', line: promise }));
  const trail = witnesses(s);
  assert.equal(trail?.[0].主角原话, promise);
  const use = ['未央按下了追光灯的开关。'];
  const attempt = (quote: string) =>
    limitsIssue(
      fake((t) =>
        t.name === 'permit' ? { action: '1', authorization: quote, status: 'allowed' } : undefined
      ),
      s.seed,
      s.book,
      use,
      undefined,
      s,
      command('act')
    );
  assert.ok(await attempt('今晚就让你用'));
  append(s, command('act'), proposal({ action: '小林确认过位置，明确同意了今晚使用追光灯。', line: '' }));
  assert.equal(await attempt('明确同意了今晚使用追光灯。'), '');
});

test('only the requested private use is covered by the player’s invitation', async () => {
  const s = market();
  const answer = fake((t) =>
    t.name === 'limits'
      ? { event: '画下你的背影', rule: '3', excerpt: '1', applies: 'missing', fix: '征求同意' }
      : undefined
  );
  const invite = command('talk', '请你画我吧，只留给我本人。');
  assert.equal(
    await limitsIssue(answer, s.seed, s.book, ['她画下你的背影，递给你。'], undefined, s, invite),
    ''
  );
  assert.ok(
    await limitsIssue(answer, s.seed, s.book, ['她画下你的背影，卖给旁边的陌生人。'], undefined, s, invite)
  );
  const witness = fake((t) =>
    t.name === 'limits'
      ? { event: '擅自使用', rule: '99', excerpt: '9', applies: 'forbidden', fix: '删掉' }
      : undefined
  );
  assert.equal(await limitsIssue(witness, s.seed, s.book, ['她整理了空白画纸。'], undefined, s), '');
});

test('a question about a work covers its present use, and only that work', async () => {
  const s = fresh();
  const say = (text: string) => {
    const c = command('talk', text);
    rememberChange(s, c);
    append(s, c, proposal());
  };
  say('我在山林录的鸟声叫《飞羽》。');
  say('《飞羽》可以播出。');
  say('《飞羽》的公开授权我撤回，只能私下听。');
  say('你可以公开播放《高原》。');
  const q = command('talk', '我刚才交给你的那段鸟声叫什么，接下来怎么用？');
  const scope = useQuestion(s, q);
  assert.equal(scope?.kind, 'private');
  assert.equal(useQuestion(s, command('talk', '《高原》用来干什么？'))?.kind, 'share');
  assert.equal(useQuestion(s, command('talk', '《愿望》该怎么用？')), undefined);
  assert.equal(useQuestion(s, command('talk', '门口的新售票机怎么用？')), undefined);
  assert.equal(useQuestion(s, command('talk', '那段鸟声叫什么？')), undefined);
  const { task, asking } = sceneTask(s, q);
  assert.ok(asking && JSON.stringify(task.data).includes(scope!.text));
  const line = '《飞羽》留给我自己听，不再上节目。';
  const explain = fake(() => ({ words: '不再上节目', reply: 'explained' }));
  assert.equal(await useReplyIssue(explain, q.text, scope!, line), '');
  assert.ok(await useReplyIssue(explain, q.text, scope!, '《飞羽》我收好了。'));
  assert.ok(
    await useReplyIssue(
      fake(() => ({ words: '上节目', reply: 'violated' })),
      q.text,
      scope!,
      '《飞羽》明天上节目。'
    )
  );
});

test('private sale refusals survive a question and an unrelated invitation', () => {
  const s = fresh();
  rememberChange(s, command('talk', '等会儿，那不是我吗？《远岸》我不同意卖，留着吧。'));
  rememberChange(s, command('talk', '你可以画我，留给我自己。'));
  assert.equal(s.threads.length, 1);
  assert.equal(s.threads[0].kind, 'private');
  assert.match(violation(s, '她把《远岸》卖给了旅客。'), /授权/);
  assert.equal(violation(s, '她把《山里》卖给了旅客。'), '');
});

test('a day change, muted or reframed prompts cannot lose a paid transaction', () => {
  const s = market(),
    repeat = s.turns[27];
  s.turns = s.turns.slice(0, 27);
  s.episodes = s.episodes.filter((e) => e.source.every((id) => s.turns.some((t) => t.id === id)));
  assert.match(JSON.stringify(receipts(s)), /付了二十元/);
  assert.match(JSON.stringify(canon(s)), /收好速写/);
  assert.match(repeatedDelivery(s, repeat.text, repeat.scene), /交易/);
  assert.equal(repeatedDelivery(s, '我想再买另一张画。', repeat.scene), '');
  const changed = proposal({ action: '她递给你一个小盒子。', line: '帮我把这盒糖捎过去吧。' });
  assert.equal(repeatedDelivery(s, repeat.text, changed), '');
});

test('solo activity remains in the player journal across messages, meetings, reloads and daily summaries', async () => {
  const begin = await play(fresh(), command('begin'), fake());
  const leave = await play(
    begin,
    command('leave'),
    fake((t) =>
      t.name === 'scene' ? proposal({ action: '', line: '先去忙吧，回头找我。', item: '' }) : undefined
    )
  );
  const walk = await play(
    leave,
    { ...command('move'), destination: '冬青街口' },
    fake((t) =>
      t.name === 'solo'
        ? {
            title: '城边',
            action: '冬青街口的路灯照亮一扇木门。',
            discovery: '小树杂货铺',
            cues: ['灯', '街', '门'],
            options: ['往前走几步', '看看天色'],
          }
        : undefined
    )
  );
  assert.equal(lastTurn(walk).scene.line, '');
  assert.equal(walk.remote, true);
  const solo = await play(
    walk,
    playerInput(walk, '/独行 我在袖口写下暗号“南瓜火车”。我答应明晚过来。'),
    fake((t) =>
      t.name === 'solo'
        ? {
            title: '街边偶遇',
            action: '店门旁的猫从藤椅上跳了下来。',
            discovery: '',
            cues: ['暗号', '藤椅', '南瓜火车'],
            options: ['留一会儿', '沿着小路散步'],
          }
        : undefined
    )
  );
  const copy = restoreArchive(archiveText(solo));
  const privateMoment = copy.episodes.at(-1)!;
  assert.equal(privateMoment.owner, 'player');
  assert.match(episodeText(copy, privateMoment), /南瓜火车/);
  assert.ok(!dayTurns(copy).some((t) => t.id === lastTurn(copy).id));
  assert.equal(copy.threads.length, 0);
  assert.doesNotMatch(JSON.stringify(recall(copy, '暗号', [])), /南瓜火车/);
  const probe = fake((t) =>
    t.name === 'scene'
      ? proposal({
          action: '',
          line: '我在排练室，刚结束。',
          item: '',
          options: ['等会联系', '那就歇会儿吧'],
        })
      : undefined
  );
  const after = await play(copy, command('talk', '你在做什么？'), probe);
  await reflect(probe, after);
  assert.doesNotMatch(JSON.stringify(probe.requests), /南瓜火车|藤椅|冬青街口|小树杂货铺/);
  assert.doesNotMatch(JSON.stringify(sceneTask(after, command('meet')).task), /南瓜火车|藤椅|冬青街口/);
  assert.equal(lastTurn(after).scene.action, '');
});

test('remote messages have no omniscient action, and private memories cannot be replayed in the wrong place', () => {
  const s = fresh();
  s.remote = true;
  assert.match(
    continuityIssue(
      proposal({ action: '玩家的手机响起一笔陌生定金的收款提示。' }),
      s,
      command('talk', '什么情况？')
    ),
    /分开/
  );
  const memory = {
    id: 'self:2',
    day: 2,
    owner: 'character' as const,
    title: '修水景',
    cues: ['水景'],
    original: '我在水景长廊夹出一枚卡住叶轮的锈屑。',
  };
  assert.ok(replaysDiary('她从怀表中摘出那枚卡住叶轮的锈屑。', [memory]));
  assert.equal(replaysDiary('她想起那枚卡住叶轮的锈屑。', [memory]), false);
});

test('explicit pauses advance the displayed time, with no inference from future plans', async () => {
  assert.equal(expressedPeriod('等到夜市亮灯才回来，问她想吃什么。'), 3);
  assert.equal(expressedPeriod('我在树下坐到深夜。'), 5);
  assert.equal(expressedPeriod('我们约好明天等到傍晚。'), undefined);
  assert.equal(expressedPeriod('如果等到天黑会怎么样？'), undefined);
  const s = await play(fresh(), command('begin'), fake());
  const after = await play(
    s,
    command('talk', '我独自坐到夜晚。'),
    fake((t) => (t.name === 'scene' ? uniqueScene(2) : undefined))
  );
  assert.equal(after.period, 4);
});

test('player suggestions cannot address the player as another actor and do not invalidate an accepted scene', async () => {
  const s = fresh();
  assert.equal(playable(s, command('talk'), '把粉笔扔回给夏初'), false);
  assert.ok(playable(s, command('talk'), '邀请未央试试粉笔'));
  const m = fake((t) =>
    t.name === 'scene'
      ? proposal({ options: ['把纽扣扔回给夏初', '问问剧务几点开场'] })
      : t.name === 'options'
        ? { options: ['搬个板凳坐下', '问问夏初去哪'] }
        : undefined
  );
  const result = await play(s, command('begin'), m);
  assert.deepEqual(lastTurn(result).scene.options, ['搬个板凳坐下']);
  assert.ok(!('options' in m.requests.find((t) => t.name === 'scene')!.fields));
  assert.doesNotMatch(
    JSON.stringify(m.requests.find((t) => t.name === 'options')!.data),
    /失物招领|后院|独自上台/
  );
  assert.equal(m.requests.filter((t) => t.name === 'scene').length, 1);
  const unavailable = fake((t) => {
    if (t.name === 'scene') return proposal({ options: ['问问夏初去哪里', '让她等等我'] });
    if (t.name === 'options') throw Error('503');
  });
  const saved = await play(s, command('begin'), unavailable);
  assert.deepEqual(lastTurn(restoreArchive(archiveText(saved))).scene.options, []);
  assert.equal(lastTurn(saved).scene.line, proposal().line);
});

test('delegating the turn to a character schedules an actual choice and rejects a weather-only cut', async () => {
  const s = await play(fresh(), command('begin'), fake());
  let i = 0;
  const m = fake((t) =>
    t.name === 'scene'
      ? i++
        ? proposal({ action: '未央剪掉了围巾上的价签。', line: '我还是留下它吧。', item: '' })
        : proposal({ action: '风把纸张吹走了。', line: '', item: '' })
      : undefined
  );
  const next = await play(s, command('act'), m);
  assert.equal(lastTurn(next).attempts, 2);
  assert.ok(m.requests.some((t) => t.name === 'decision'));
  assert.match(lastTurn(next).scene.action, /剪掉/);
});

test('switching topics never reinstates a contested, obsolete goal via the planning step', async () => {
  const s = await play(fresh(), command('begin'), fake());
  s.goal = '买走最后一束夜来香';
  s.plan.intent = '摆放夜来香';
  const bot = fake((t) => (t.name === 'scene' ? uniqueScene(7, true) : undefined));
  const next = await play(s, command('divert'), bot);
  for (const t of bot.requests.filter((t) => ['scene', 'decision'].includes(t.name)))
    assert.doesNotMatch(JSON.stringify(t.data), /夜来香|摆放夜来香/);
  assert.equal(next.goal, s.goal);
  assert.equal(settlement(next), undefined);
  assert.deepEqual(lastTurn(next).recalled, []);
});
test('a stale planner cannot move an explicit time cut back to opening credits', async () => {
  const s = await play(fresh(), command('begin'), fake());
  const bad = '片头字幕滚动在黑幕上';
  const bot = fake((t) =>
    t.name === 'scene'
      ? proposal({ action: '散场后，许多人一路聊到大门口。', line: '比排练的时候多了一句。', item: '' })
      : t.name === 'decision'
        ? { choice: '入场', result: bad, alternative: bad }
        : undefined
  );
  const after = await play(s, command('talk', '我坐到演职员表走完。'), bot);
  assert.ok(bot.requests.some((r) => r.name === 'decision'));
  assert.ok(
    bot.requests.filter((t) => t.name === 'scene').every((t) => !JSON.stringify(t.data).includes(bad))
  );
  assert.match(lastTurn(after).scene.action, /散场/);
});

test('an action outside a restricted facility is not the same as using it', async () => {
  const s = fresh();
  s.seed.rules = s.book.law = '只有经当班站务员同意才能用广播。不得独自靠近栏杆。';
  const critic = (rule = '1') =>
    fake((t) =>
      t.name === 'permit'
        ? { status: 'idle', action: '0', authorization: '' }
        : t.name === 'limits'
          ? {
              world: 'ok',
              conflict: '1',
              applies: 'forbidden',
              rule,
              excerpt: '1',
              event: '念完开场白',
              fix: '必须获得同意',
            }
          : undefined
    );
  const check = (line: string, rule = '1') =>
    limitsIssue(critic(rule), s.seed, s.book, [line], undefined, s, command('act'));
  const outside = '她离开广播室，跑向码头栏杆，迎着风大声念完开场白。';
  assert.equal(await check(outside), '');
  assert.match(await check(outside, '2'), /栏杆/);
  assert.match(await check('她走进广播室，按下开关，念完开场白。'), /广播/);
  assert.match(await check('她走进广播室，对着广播念完开场白。'), /广播/);
});

test('a greeting should not bury an entire success in a throwaway aside', async () => {
  const s = fresh();
  append(s, command('begin'), uniqueScene(0));
  let attempts = 0;
  const model = fake((t) => {
    if (t.name === 'scene') return ++attempts === 1 ? uniqueScene(7, true) : uniqueScene(1);
    if (t.name === 'review' && (t.data as { 本轮声称: string }).本轮声称 === 'achieved') {
      const { verdict } = t.fields as { verdict: { one: string[] } };
      assert.ok(verdict.one.includes('rushed'));
      return { verdict: 'rushed', draft: '演员自己登上舞台唱完戏', past: '', movement: 'step', source: '1' };
    }
  });
  const greeting = command('talk', '好久不见，那趟末班车还记得吗？');
  assert.match(sceneTask(s, greeting).task.instruction, /叙旧/);
  const next = await play(s, greeting, model);
  assert.equal(attempts, 2);
  assert.equal(lastTurn(next)?.scene.action, uniqueScene(1).action);
  assert.ok(!settlement(next));
  assert.doesNotMatch(JSON.stringify(next), /唱完戏/);
  assert.doesNotMatch(sceneTask(next, greeting).task.instruction, /这是玩家对开场/);
});

test('the very first reply can enable success without a turn or date lock', async () => {
  const s = fresh();
  append(s, command('begin'), uniqueScene(0));
  const model = fake((t) => (t.name === 'scene' ? uniqueScene(7, true) : undefined));
  const result = await play(s, command('talk', '我正想听你的戏，来唱一段吧。'), model);
  assert.equal(settlement(result)?.scene.goalStatus, 'achieved');
  assert.equal(model.requests.filter((t) => t.name === 'scene').length, 1);
  for (const c of [command('act'), command('talk', '我退到一旁，不打扰。'), command('talk', '换个话题')]) {
    assert.doesNotMatch(sceneTask(s, c).task.instruction, /这是玩家对开场/);
  }
});
