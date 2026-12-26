import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { setAgreement } from '../story/commitments.ts';
import { canon } from '../story/director.ts';
import { fulfilledPromises, visibleReceipt } from '../story/fulfillment.ts';
import { rememberTurn } from '../story/memory.ts';
import { agreements } from '../story/timeline.ts';
import { command, lastTurn } from '../story/types.ts';
import { frame, through } from './cinema-session.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';

test('only a witnessed later action can be selected, never a private, hypothetical or misdated one', async () => {
  const s = fresh();
  const act = (text: string) => {
    append(s, command('talk', text), proposal({ line: '我早就买好了车票。' }));
    const ep = rememberTurn(lastTurn(s));
    s.episodes.push(ep);
    return ep;
  };
  act('我已经买好了车票。');
  const text = '我明晚替咱俩买车票。';
  act(text);
  const source = lastTurn(s).id;
  s.threads.push({ day: s.day, source, id: source, state: 'open', text });
  act('我提前买好了车票。');
  s.day += 1;
  for (const line of [
    '小郑替我买好了车票。',
    '我弟已经买好了车票。',
    '我没买到车票。',
    '“我买好了车票。”',
    '我正要出门买车票。',
    '我打算买好车票。',
    '我把车票买好了吗？',
  ])
    act(line);
  s.remote = true;
  act('我悄悄买好了车票。');
  s.remote = false;
  act('我找朋友买好了车票。').suppressed = true;
  const m = fake(() => ({ p1: '1' }));
  assert.deepEqual(await fulfilledPromises(s, m), []);
  assert.equal(m.requests.length, 0);
  const quote = '我付清票款，买好车票。';
  act(quote + '“要不要一起吃个饭？”');
  assert.deepEqual(
    await fulfilledPromises(
      s,
      fake(() => ({ p1: '2' }))
    ),
    []
  );
  const [kept] = await fulfilledPromises(s, m);
  assert.equal(kept.quote, quote);
  assert.equal(kept.at, lastTurn(s).id);
  assert.equal(kept.thread.state, 'open');
  assert.doesNotMatch(JSON.stringify(m.requests[0].data), /悄悄|提前|早就|朋友|吃个饭/);
});

test('manually edited promises, recurring tasks, consent and boundaries stay under player control', async () => {
  const s = fresh();
  for (const text of [
    '我替你买车票。',
    '以后每天我都买车票。',
    '我同意公开车票。',
    '我替你买车票，别告诉别人。',
    '我帮忙买车票。',
    '我给你买车票。',
  ]) {
    const c = command('talk', text);
    append(s, c, proposal());
    s.threads.push({ id: c.id, source: c.id, day: 1, text, state: 'open' });
  }
  s.threads[0].manual = true;
  s.threads[4].kind = 'private';
  setAgreement(s.threads[5], lastTurn(s).id, 'open');
  append(s, command('talk', '我买好了车票。'), proposal());
  s.day = 8;
  assert.ok(agreements(s).includes('以后每天我都买车票。'));
  s.day = 1;
  const m = fake();
  assert.deepEqual(await fulfilledPromises(s, m), []);
  assert.equal(m.requests.length, 0);
});

test('a receipt follows the selected action through a fork, archive, withdrawn evidence and manual undo', async () => {
  const s = through(30);
  const m = fake(() => ({ p1: '1', p2: '0', p3: '1', p4: '0' }));
  const kept = await fulfilledPromises(s, m);
  assert.deepEqual(
    kept.map((k) => k.at),
    [frame(6).id, frame(14).id]
  );
  assert.equal(m.requests[0].name, 'fulfillment');
  for (const k of kept) setAgreement(k.thread, k.at, 'resolved', k.quote);
  const saved = restoreArchive(archiveText(s));
  const id = kept[0].thread.id;
  const first = saved.threads.find((t) => t.id === id)!;
  assert.equal(first.state, 'resolved');
  assert.equal(visibleReceipt(saved, first)?.day, 2);
  assert.match(JSON.stringify(canon(saved).已结束的约定), /付清票钱/);
  assert.ok(!agreements(saved).includes(first.text));
  const before = forkAt(saved, frame(5).id);
  assert.ok(agreements(before).includes(first.text));
  assert.equal(before.threads.find((t) => t.id === id)?.resolution, undefined);
  assert.equal(forkAt(saved, frame(6).id).threads.find((t) => t.id === id)?.state, 'resolved');
  const proof = saved.episodes.find((e) => e.id === 'scene:' + frame(6).id)!;
  proof.suppressed = true;
  assert.equal(visibleReceipt(saved, first), undefined);
  assert.doesNotMatch(JSON.stringify(canon(saved).已结束的约定), /付清票钱/);
  proof.suppressed = false;
  setAgreement(first, lastTurn(saved).id, 'open');
  assert.equal(visibleReceipt(saved, first), undefined);
  assert.ok(agreements(saved).includes(first.text));
  const again = fake(() => ({}));
  await fulfilledPromises(saved, again);
  assert.doesNotMatch(JSON.stringify(again.requests), /我替咱俩买票/);
});
