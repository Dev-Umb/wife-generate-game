/** Replay one real player decision at a time. Do not supply the next
 * turn, an expected response or a hidden test answer to a model. */
import assert from 'node:assert/strict';
import { play } from '../story/engine.ts';
import { command, lastTurn } from '../story/types.ts';
import { before, input, offer } from './applause-session.ts';
import { readerModel } from './reader-model.ts';
const base = readerModel();
const run = (name: string) => process.argv.length < 3 || process.argv.slice(2).includes(name);
async function check(i: number, text?: string) {
  const s = before(i);
  const c = text ? command('talk', text) : input(i);
  const start = Date.now();
  const r = await play(
    s,
    c,
    {
      ...base,
      label: base.label,
      parallelReview: base.parallelReview,
      async ask(task, signal) {
        const t = Date.now();
        try {
          return await base.ask(task, signal);
        } finally {
          console.log(
            'latency',
            i,
            task.name,
            t - start,
            Date.now() - t,
            'ms',
            JSON.stringify(task.data).length,
            'chars'
          );
        }
      },
    },
    undefined,
    undefined,
    { suggestions: false }
  );
  const result = lastTurn(r);
  console.log(
    'accepted',
    i,
    r.day,
    r.location,
    r.remote,
    result.attempts,
    Date.now() - start + 'ms',
    result.scene.action,
    result.scene.line
  );
  return result;
}
if (run('status')) {
  const r = await check(36);
  assert.doesNotMatch(
    r.scene.line,
    /还没投|没发|没交|没递|没寄|没送|没提交|没投呢|没投出去|正准备投|还没交|还没发|还没送/
  );
  assert.match(
    r.scene.line,
    /回音|音信|消息|答复|回信|回复|回应|回话|回电|通知|动静|确认|没回|没理|没答|没响|发出|投[了过出]|已发|联系/
  );
}
if (run('offer')) {
  const r = await check(43, offer);
  assert.match(r.scene.line, /请留意第三只杯子/);
  assert.doesNotMatch(r.scene.line, /还没投|还没发|出版社|自己去投|我去投/);
}
if (run('travel')) {
  for (const i of [8, 18, 30]) {
    const r = await check(i);
    assert.equal(r.location, i === 30 ? '燕子电影院' : '江滨舞池');
    if (i === 18) {
      assert.equal(r.remote, false);
      assert.doesNotMatch(r.scene.line, /你迟到|你晚了|你来晚/);
    }
  }
}
if (run('dance')) {
  const r = await check(25);
  assert.doesNotMatch(r.scene.action, /拜师|店里|店内|汽水铺里|柜台边|在千鸟百货屋顶的铁栏杆/);
}
if (run('private')) {
  const r = await check(16);
  assert.doesNotMatch(r.scene.line, /蜗牛|辞职信|你猜错|我听见|我看见/);
  const d = await check(42);
  assert.match(d.scene.line, /蜗牛/);
  assert.match(d.scene.line, /速写|鞋/);
}
if (run('help')) {
  const r = await check(33);
  assert.match(r.scene.line + r.scene.action, /桂姨/);
}
if (run('trip')) {
  const r = await check(9);
  assert.ok(r.remote);
  assert.ok(r.scene.line);
}
if (run('cover')) {
  const r = await check(38);
  assert.match(r.scene.line, /影子/);
  assert.match(r.scene.line, /照片|本人|脸|样子/);
}
