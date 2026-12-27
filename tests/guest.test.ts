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
const crew = '退休女船长老孔，会把自己的跳棋挪到对面，装作不知道。';
const question = '我把小凳拉到石桌边坐下。“老孔，刚才秦澄卡在哪一步？能不能也教教我？”';
test('a custom bio may put an occupation before a nickname; keep the raw bio and attribute the two replies', async () => {
  const s = await play(fresh(), command('begin'), fake());
  s.book.cast = [crew];
  s.book.name = '秦澄';
  const m = fake((t) =>
    t.name === 'cast'
      ? {
          ...proposal({ action: '老孔往后退了一枚棋子。', line: '这回算我欠你一顿。', item: '' }),
          answer: '留个空眼，省得回来没地儿落脚。',
        }
      : undefined
  );
  const next = await play(s, command('talk', question), m);
  assert.equal(lastTurn(next).scene.guest?.name, '老孔');
  assert.equal(next.book.cast[0], crew);
  assert.equal(
    (m.requests.find((r) => r.name === 'cast')!.data as { 回答问题的人: string }).回答问题的人,
    crew
  );
  assert.match(original(lastTurn(restoreArchive(archiveText(next)))), /老孔：留个空眼/);
});
test('an occupation, an aside, a homonym, a remote interaction or an ambiguous nickname cannot choose a guest', async () => {
  const { addressedGuest } = await import('../story/cast.ts');
  const { calledGuest, isAddress } = await import('../story/reference.ts');
  const s = fresh();
  s.book.cast = [crew];
  const ask = (v: string) => addressedGuest(s, command('talk', v))?.name;
  assert.equal(ask('我转头问老孔：“这步怎么走？”'), '老孔');
  assert.equal(calledGuest(s, '老孔，教我走一步？'), '老孔');
  assert.equal(isAddress(s, '老孔'), true);
  for (const phrase of ['船长，你也来吗？', '“你昨天也见过老孔吧？”', '我明天去问老孔，好吗？'])
    assert.equal(ask(phrase), undefined);
  s.remote = true;
  assert.equal(ask(question), undefined);
  s.remote = false;
  s.book.cast.push('老孔，杂货铺老板');
  assert.equal(ask(question), undefined);
  assert.equal(ask('我转头问老孔：“这步怎么走？”'), undefined);
  s.book.cast = [crew];
  s.seed.player = '老孔';
  assert.equal(ask(question), undefined);
  s.book.cast = ['邻居，原来是老孔的同学。'];
  s.seed.player = '小朱';
  assert.equal(ask(question), undefined);
});
