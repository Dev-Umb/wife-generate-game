import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, proposal, fake } from './fixtures.ts';
import { command, lastTurn } from '../story/types.ts';
import { original, episodeText } from '../story/memory.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { play } from '../story/engine.ts';
import { witnesses } from '../story/constraints.ts';
import { continuityIssue, groundGoal } from '../story/continuity.ts';
import { slices, applyReading } from '../story/arc.ts';

const guest = { name: '小郑', line: '我同意。只许在剧场里用这张图。' };
async function ask() {
  const s = await play(fresh(), command('begin'), fake());
  s.seed.rules = '使用海报前必须先取得小郑本人同意。';
  const model = fake((t) =>
    t.name === 'cast'
      ? { ...proposal({ action: '小郑合上图册。', line: '那我贴在前厅。', item: '' }), answer: guest.line }
      : undefined
  );
  const after = await play(s, command('talk', '小郑，能借你的图印海报吗？'), model);
  return { after, model };
}
test('the named guest keeps their own voice through review, evidence lookup, recall, export and reload', async () => {
  const { after, model } = await ask();
  const s = restoreArchive(archiveText(after));
  const t = lastTurn(s);
  assert.deepEqual(t.scene.guest, guest);
  assert.equal(t.scene.action, '小郑合上图册。');
  assert.equal(t.scene.line, '那我贴在前厅。');
  assert.match(original(t), /小郑合上图册。\n小郑：我同意。只许在剧场里用这张图。\n角色：那我贴在前厅。/u);
  const memory = s.episodes.find((e) => e.source.includes(t.id))!;
  assert.ok(episodeText(s, memory).includes(guest.line));
  const review = JSON.stringify(model.requests.filter((r) => r.name === 'limits').at(-1)?.data);
  assert.ok(review.includes('小郑') && review.includes('我同意'));
  assert.deepEqual(witnesses(s)?.at(-1)?.配角原话, guest);
  assert.equal(witnesses(s)?.at(-1)?.主角原话, t.scene.line);
  memory.suppressed = true;
  assert.ok(!JSON.stringify(witnesses(s) ?? []).includes('我同意'));
});
test('guest speech is checked for duplicates and cannot complete the lead’s ambition', async () => {
  const { after: s } = await ask();
  const p = proposal({ guest, line: '那晚点再拿给你。', action: '小郑推开门。', item: '' });
  assert.match(continuityIssue(p, s, command('talk', '小郑，明天还可以吗？')), /配角/);
  const other = proposal({
    guest: { name: '小郑', line: '我已经独自上台了。' },
    line: '恭喜啊！',
    goalStatus: 'achieved',
    goalProof: '我已经独自上台了。',
  });
  const part = slices(other).find((x) => x.text === other.guest!.line);
  assert.match(part?.speaker ?? '', /小郑/);
  applyReading(s, command('talk', '小郑，结果呢？'), other, 'step', part?.id);
  groundGoal(s, command('talk', '结果呢？'), other);
  assert.equal(other.goalStatus, 'open');
  assert.equal(other.pivot, undefined);
});
test('legacy quotes stay in the narration, and permissions still retain the original wording', async () => {
  const { after: s } = await ask();
  const t = lastTurn(s);
  delete t.scene.guest;
  t.scene.action = '小郑合上图册：“我同意。”';
  const reloaded = restoreArchive(archiveText(s));
  assert.equal(lastTurn(reloaded).scene.action, t.scene.action);
  assert.equal(witnesses(reloaded)?.at(-1)?.当时的动作, t.scene.action);
});
