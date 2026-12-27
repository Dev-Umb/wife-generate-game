import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import type { DraftMetric } from '../story/revision.ts';
import { fresh, append, proposal, fake } from './fixtures.ts';

function initial() {
  const s = fresh();
  append(
    s,
    command('begin'),
    proposal({
      action: '未央低头看表盘，门外下着小雨。',
      line: '咱们谈谈唱歌的事吧，下午有课吗？',
      change: '窗外落雨',
      item: '',
    })
  );
  return s;
}
const styled = (line = '老师刚才把曲子寄来了。') =>
  proposal({ title: '回信', action: '未央低头看表盘，随后签收了新寄来的乐谱。', line, item: '' });
const invalid = () => proposal({ action: '你点头答应了她的要求。', line: '那我就放心了。', item: '' });

test('a familiar gesture alone costs at most one rewrite and never blocks a valid reply', async () => {
  const s = initial();
  const model = fake((t) => (t.name === 'scene' ? styled() : undefined));
  const next = await play(s, command('talk', '嗯，等你消息。'), model);
  assert.equal(model.requests.filter((t) => t.name === 'scene').length, 2);
  assert.equal(lastTurn(next).scene.title, '回信');
  assert.equal(lastTurn(next).attempts, 2);
  assert.equal(s.turns.length, 1);
});
test('if a rewrite takes control of the player, use the first fully checked draft, including its receipts', async () => {
  const s = initial();
  let i = 0;
  const model = fake((t) => (t.name === 'scene' ? (++i === 1 ? styled() : invalid()) : undefined));
  const next = await play(s, command('talk', '我不想结伴。'), model);
  assert.equal(i, 2);
  assert.equal(lastTurn(next).scene.line, styled().line);
  assert.equal(lastTurn(next).attempts, 2);
  assert.equal(next.turns.length, 2);
  assert.equal(next.items.length, 0);
});
test('one revision bundles suggestions, selects fewer faults and records no prose', async () => {
  const s = initial();
  const metrics: DraftMetric[] = [];
  let n = 0;
  const model = fake((t) =>
    t.name === 'scene'
      ? ++n === 1
        ? styled('咱们谈谈唱歌的事吧，老师又寄来新的曲子了。')
        : styled()
      : undefined
  );
  const next = await play(s, command('talk', '嗯，等你消息。'), model, undefined, undefined, {
    onDraft: (x) => metrics.push(x),
  });
  const correction = JSON.stringify(model.requests.filter((t) => t.name === 'scene')[1].data);
  assert.match(correction, /刚刚做过/);
  assert.match(correction, /相同的话头/);
  assert.equal(lastTurn(next).scene.line, styled().line);
  assert.ok(metrics[0].findings.length > metrics[1].findings.length);
  assert.equal(metrics[1].accepted, 2);
  assert.doesNotMatch(JSON.stringify(metrics), /乐谱|表盘|玩家|老师/);
});
test('cancellation during the style pass cannot silently accept a previous draft', async () => {
  const s = initial(),
    ctl = new AbortController();
  let n = 0;
  const model = fake((t) => {
    if (t.name !== 'scene') return;
    if (++n === 2) ctl.abort();
    return styled();
  });
  await assert.rejects(play(s, command('talk', '好啊。'), model, undefined, ctl.signal), {
    name: 'AbortError',
  });
  assert.equal(s.turns.length, 1);
});
test('a softer writing policy never admits a string of imposed choices or an unchanged scene', async () => {
  for (const draft of [invalid, () => initial().turns[0].scene]) {
    const s = initial(),
      original = structuredClone(s);
    const model = fake((t) => (t.name === 'scene' ? draft() : undefined));
    await assert.rejects(play(s, command('talk', '我不想结伴。'), model), /没有写入/);
    assert.equal(model.requests.filter((t) => t.name === 'scene').length, 3);
    assert.deepEqual(s, original);
  }
});
