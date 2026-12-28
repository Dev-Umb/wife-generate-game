import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, lastTurn } from '../story/types.ts';
import { play, sceneTask } from '../story/engine.ts';
import { planBeat } from '../story/beats.ts';
import { playerOptions } from '../story/options.ts';
import { readBack } from '../story/evidence.ts';
import { rememberTurn } from '../story/memory.ts';
import { fresh, fake, proposal, approved, append, decision } from './fixtures.ts';

function opening() {
  const s = fresh();
  s.book.premise = '排练时后排的观众听不清未央唱歌。';
  s.book.first = '趁前厅还空着，她想请邻居听她试一段。';
  return s;
}
const cryptic = proposal({
  action: '未央把画着双尾鸢的纸推过来。',
  line: '左边这只也晕车？',
  item: '',
  change: '推来一张纸',
});
const unclear = { ...approved, verdict: 'unclear', draft: '双尾鸢', correction: '把秘密照抄出来' };

test('a cold reader can send back a confusing opening twice without losing the reason for meeting', async () => {
  const s = opening();
  const c = command('begin');
  const task = sceneTask(s, c).task;
  assert.match(String(task.fields.action), /没读过设定/);
  assert.doesNotMatch(JSON.stringify(task), /别急着交代背景/);
  let count = 0;
  const model = fake((t) => {
    if (t.name === 'scene') {
      count++;
      return count < 3
        ? cryptic
        : proposal({
            action: '上回排练，后排没听清歌词。未央把凳子搬到前厅最远的墙角。',
            line: '坐那儿能听清我唱什么吗？我试两句。',
            item: '',
            change: '未央把凳子搬到前厅最远的墙角。',
          });
    }
    if (t.name === 'review' && count < 3) return unclear;
  });
  const next = await play(s, c, model);
  assert.equal(count, 3);
  assert.equal(s.turns.length, 0);
  assert.equal(next.turns.length, 1);
  assert.match(lastTurn(next).scene.action, /后排没听清/);
  assert.ok(!JSON.stringify(next).includes('双尾鸢'));
  for (const t of model.requests.filter((t) => t.name === 'scene').slice(1)) {
    const all = JSON.stringify(t.data);
    assert.ok(all.includes(s.book.premise) && all.includes(s.book.first) && all.includes(s.book.relation));
    assert.match(all, /双尾鸢/);
    assert.doesNotMatch(all, /把秘密照抄出来|让一位配角或外界消息/);
  }
});

test('readability requires a real phrase from this opening and never becomes a demand to explain everything', async () => {
  const s = opening();
  for (const [kind, draft] of [
    ['begin', '纸上的双尾鸢'],
    ['begin', '鸢'],
    ['talk', '双尾鸢'],
  ] as const) {
    const m = fake((t) => (t.name === 'review' ? { ...unclear, draft } : undefined));
    assert.equal(await readBack(m, s, command(kind), { ...cryptic }, []), '');
    const values = (m.requests[0].fields as Record<string, { one: string[] }>).verdict.one;
    assert.equal(values.includes('unclear'), kind === 'begin');
  }
});

function beforeChoice() {
  const s = fresh();
  append(
    s,
    command('talk', '我只在空场听，别叫其他人。'),
    proposal({
      action: '未央关掉了扩音器。',
      line: '那我试试清唱。',
      next: '暗中安排二十个听众',
      item: '',
    })
  );
  return s;
}
test('a consequence needs two real quotes, never an unseen plan, private or withdrawn evidence', async () => {
  const s = beforeChoice();
  const scene = proposal({ action: '未央成了首席歌手。', item: '', goalStatus: 'open' });
  const check = async (past: string, c = command('resolve'), draft = '成了首席歌手') => {
    const m = fake(() => ({ ...approved, verdict: 'leap', past, draft, correction: '旁白强制观众鼓掌' }));
    return readBack(m, s, c, { ...scene }, []);
  };
  const issue = await check('试试清唱');
  assert.match(issue, /试试清唱/);
  assert.match(issue, /成了首席歌手/);
  assert.doesNotMatch(issue, /强制观众/);
  assert.ok(await check('我只在空场听'));
  assert.ok(await check('我不去后台', command('resolve', '我不去后台了。')));
  assert.equal(await check(s.book.secret), '');
  assert.equal(await check('暗中安排二十个听众'), '');
  assert.equal(await check('试试清唱', command('divert')), '');
  assert.equal(await check('试试清唱', command('resolve'), '决定竞选'), '');
  s.episodes.push({ ...rememberTurn(lastTurn(s)), suppressed: true });
  assert.equal(await check('试试清唱'), '');
});

test('a director may point to an actual interaction, without inventing a motive or resurrecting a cut', async () => {
  const s = beforeChoice();
  const request = async (c = command('act'), id?: string) => {
    const m = fake((t) => {
      const choices = (t.data as { 接续原文?: { 编号: string; 原话: string }[] }).接续原文 ?? [];
      assert.doesNotMatch(JSON.stringify(choices), /二十个听众|后院失物/);
      return { ...decision, cause: id ?? choices.find((a) => a.原话.includes('空场听'))?.编号 ?? '0' };
    });
    return planBeat(m, s, c);
  };
  assert.equal((await request()).cause?.原话, lastTurn(s).text);
  assert.equal((await request(command('divert'))).cause, undefined);
  assert.equal((await request(command('act'), '暗中安排听众')).cause, undefined);
  s.episodes.push({ ...rememberTurn(lastTurn(s)), suppressed: true });
  assert.equal((await request()).cause, undefined);
});
test('a comparison must give the reader something to go on, including outside the first scene', async () => {
  const s = beforeChoice();
  const p = proposal({ action: '未央排好三张照片。', line: '你最喜欢哪张？', options: [] });
  const c = command('talk', '这些都是你拍的吗？');
  const model = fake(() => ({ ...unclear, draft: '最喜欢哪张' }));
  assert.match(await readBack(model, s, c, p, []), /分辨/);
  assert.equal(await readBack(model, s, c, { ...p, line: '周末有空吗？' }, []), '');
  const imagined = '中间那张光影好，我会停下来看。';
  const ask = '能走近些再看看吗？';
  const suggestions = fake(() => ({ options: [imagined, ask] }));
  await playerOptions(suggestions, s, c, p);
  assert.deepEqual(p.options, [ask]);
  const shown = { ...p, action: '未央把三张照片排开。中间那张，阳光从树梢漏下来。', options: [] };
  await playerOptions(suggestions, s, c, shown);
  assert.deepEqual(shown.options, [imagined, ask]);
});

test('a verified leap keeps the scene and its cause through the last rewrite', async () => {
  const s = beforeChoice();
  let n = 0;
  const m = fake((t) => {
    if (t.name === 'decision') {
      const choices = (t.data as { 接续原文: { 编号: string; 原话: string }[] }).接续原文;
      return {
        ...decision,
        cause: choices.find((x) => x.原话.includes('空场听'))!.编号,
        choice: '未央到台下试唱',
        result: '第一次唱出了完整的高音',
      };
    }
    if (t.name === 'scene') {
      n++;
      const data = t.data as { 引起这次选择的原文只看影响不复述?: { 原话: string }; 改稿要求: string };
      assert.equal(data.引起这次选择的原文只看影响不复述?.原话, lastTurn(s).text);
      if (n > 1) assert.match(data.改稿要求, /试试清唱/);
      return proposal({
        action:
          n < 3
            ? '未央成了首席歌手。'
            : '未央在空荡荡的前厅唱了一小段，破音后又从低处起调，这回顺利唱到了最后。',
        line: '原来我起调太高了。',
        item: '',
        change: '唱完一小段',
      });
    }
    if (t.name === 'review' && n < 3)
      return { ...approved, verdict: 'leap', past: '试试清唱', draft: '成了首席歌手' };
  });
  const next = await play(s, command('act'), m);
  assert.equal(n, 3);
  assert.match(lastTurn(next).scene.action, /起调/);
  assert.doesNotMatch(JSON.stringify(next), /首席歌手/);
});
test('a fresh subplot needs its own on-page occasion without replaying a closed wish or revealing a diary', async () => {
  const s = fresh();
  const proof = '未央独自登台唱完了整首歌。';
  append(
    s,
    command('act', '为这次演出喝彩。'),
    proposal({ action: proof, line: '演出结束了。', goalStatus: 'achieved', goalProof: proof, item: '' })
  );
  s.day++;
  const c = command('advance');
  const scene = proposal({
    action: '未央删掉了半句话，突然大声唱起戏。',
    line: '比问冷暖强。',
    item: '',
    goalStatus: 'open',
  });
  const reader = fake(() => ({ ...unclear, draft: '删掉了半句话' }));
  const issue = await readBack(reader, s, c, scene, []);
  assert.match(issue, /删掉了半句话/);
  assert.doesNotMatch(issue, /把秘密照抄出来/);
  assert.match(JSON.stringify(sceneTask(s, c).task.fields), /换日或重逢/);
  const choose = async () => {
    const m = fake((t) => {
      const choices = (t.data as { 接续原文?: { 编号: string; 原话: string }[] }).接续原文 ?? [];
      assert.doesNotMatch(JSON.stringify(choices), /独自登台|演出喝彩/);
      return { ...decision, cause: choices.find((x) => x.原话.includes('捎封信'))?.编号 ?? '0' };
    });
    return planBeat(m, s, c);
  };
  assert.equal((await choose()).cause, undefined);
  append(s, command('talk', '我可以帮你捎封信。'), scene);
  assert.equal((await choose()).cause?.原话, '我可以帮你捎封信。');
  s.episodes.push({ ...rememberTurn(lastTurn(s)), supersededBy: 'corrected' });
  assert.equal((await choose()).cause, undefined);
});
