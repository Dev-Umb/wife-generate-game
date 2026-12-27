import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, append, proposal, fake, uniqueScene } from './fixtures.ts';
import { command, lastTurn, type Save } from '../story/types.ts';
import { rememberTurn, settlement } from '../story/memory.ts';
import { groundGoal } from '../story/continuity.ts';
import { play, sceneTask } from '../story/engine.ts';
import { canon, conclude } from '../story/director.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';

const second = '我改主意了，这周我还是要独自上台。';
const final = '未央独自登上舞台，唱完了那首歌。';
function base(state: 'released' | 'deferred' | 'achieved' = 'released') {
  const s = fresh();
  append(s, command('begin'), uniqueScene(0));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const proof = state === 'released' ? '我放弃独自上台了。' : state === 'deferred' ? '我下周再上台。' : final;
  append(
    s,
    command('talk', '我在这儿。'),
    proposal({ goalStatus: state, goalProof: proof, line: proof, item: '' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  return s;
}
function reconsider(s: Save, line = second, words = '要不要再试试独自上台？') {
  const c = command('talk', words);
  const p = proposal({ action: '她拆开信封。', line, item: '', goalStatus: 'open' });
  groundGoal(s, c, p);
  append(s, c, p);
  s.episodes.push(rememberTurn(lastTurn(s)));
  return p;
}
test('after dropping or deferring a wish the character can resume it, without being handed a win', () => {
  for (const state of ['released', 'deferred'] as const) {
    const s = base(state),
      prior = lastTurn(s);
    assert.equal(settlement(s)?.id, prior.id);
    assert.match(JSON.stringify(canon(s)), /改主意/);
    const p = reconsider(s);
    assert.equal(p.resumed, true);
    assert.equal(p.resumeProof, second);
    assert.equal(p.resumeFrom, prior.id);
    assert.equal(settlement(s), undefined);
    assert.equal(canon(s).内在冲突, s.book.conflict);
    const restored = restoreArchive(archiveText(s));
    assert.equal(settlement(restored), undefined);
    assert.equal(settlement(forkAt(restored, prior.id))?.id, prior.id);
    const e = restored.episodes.find((e) => e.source.includes(lastTurn(restored).id))!;
    e.suppressed = true;
    assert.equal(settlement(restored)?.scene.goalStatus, state);
    delete e.suppressed;
    lastTurn(restored).scene.line = '我还没决定。';
    assert.equal(settlement(restored)?.scene.goalStatus, state);
    assert.throws(() => restoreArchive(archiveText(restored)));
  }
});
test('a request, a quote, a different wish, conditional language and a future week cannot reopen the goal', () => {
  for (const line of [
    '不要。',
    '我改主意了，我打算重新学琴。',
    '如果可以，我要重新上台。',
    '我改主意了，不想再上台。',
    '下周我想重新上台。',
    '你说“我决定重新上台”，对吧？',
    '我决定重新上台吗？',
    '我没说过我要重新上台。',
    '我一直没忘自己上台的事。',
    '我改主意了。你替我上台吧。',
  ]) {
    const s = base();
    assert.equal(reconsider(s, line).resumed, undefined, line);
    assert.equal(settlement(s)?.scene.goalStatus, 'released');
  }
  const s = base('achieved');
  assert.equal(reconsider(s).resumed, undefined);
  assert.equal(settlement(s)?.scene.goalStatus, 'achieved');
});
test('a new witnessed result counts only after a valid reversal and cannot be reversed again', () => {
  const s = base();
  reconsider(s);
  const c = command('act');
  const p = proposal({ line: '听见了吗？', action: final, goalStatus: 'achieved', goalProof: final });
  groundGoal(s, c, p);
  append(s, c, p);
  s.episodes.push(rememberTurn(lastTurn(s)));
  assert.equal(settlement(s)?.scene.goalStatus, 'achieved');
  assert.equal(reconsider(s).resumed, undefined);
  assert.equal(settlement(s)?.scene.goalStatus, 'achieved');
  s.episodes.find((e) => e.source.includes(s.turns[2].id))!.suppressed = true;
  assert.equal(settlement(s)?.scene.goalStatus, 'released');
});
test('the playable path accepts a voluntary return, and later narration keeps the quote', async () => {
  const s = base('deferred');
  const m = fake((t) => (t.name === 'scene' ? proposal({ ...uniqueScene(1), line: second }) : undefined));
  const next = await play(s, command('talk', '我陪你再试一次，但决定权在你。'), m);
  assert.equal(lastTurn(next).scene.resumeProof, second);
  assert.equal(settlement(next), undefined);
  assert.ok(JSON.stringify(sceneTask(next, command('act')).task.data).includes(second));
  assert.equal(settlement(s)?.scene.goalStatus, 'deferred');
});
test('a private solo turn cannot reopen a decision, and the next chapter has its own history', () => {
  const s = base();
  s.remote = true;
  assert.equal(reconsider(s, '', '/独行 ' + second).resumed, undefined);
  assert.equal(settlement(s)?.scene.goalStatus, 'released');
  s.day = 8;
  assert.equal(reconsider(s).resumed, undefined);
  assert.equal(settlement(s), undefined);
});
test('the seventh-day coda sees a wish as unfinished, fulfilled or dropped independently of a player appeal', async () => {
  for (const state of ['unfinished', 'fulfilled', 'dropped'] as const) {
    const s = base('released');
    const start = s.turns[1].id;
    reconsider(s, state === 'dropped' ? '谢谢你，但我不想再上台了。' : second);
    s.day = 7;
    const end = command('resolve');
    const p = proposal({
      line: '回去吧。',
      action: state === 'fulfilled' ? final : '剧院外的最后一盏灯暗了。',
      goalProof: state === 'fulfilled' ? final : '',
      goalStatus: state === 'fulfilled' ? 'achieved' : 'open',
    });
    groundGoal(s, end, p);
    append(s, end, p);
    s.episodes.push(rememberTurn(lastTurn(s)));
    const expected = state === 'fulfilled' ? 'achieved' : state === 'dropped' ? 'released' : undefined;
    const m = fake();
    await conclude(m, s);
    const data = m.requests.find((t) => t.name === 'chapter')!.data as ReturnType<typeof canon>;
    assert.equal(data.已落定的结果?.[0], expected);
    assert.equal(settlement(s)?.scene.goalStatus, expected);
    if (state === 'dropped') assert.equal(settlement(s)?.id, start);
  }
});
