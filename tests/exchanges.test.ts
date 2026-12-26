import { test } from 'node:test';
import assert from 'node:assert/strict';
import { append, fresh, proposal } from './fixtures.ts';
import { testimony } from '../story/testimony.ts';
import { asksForEvent, moments } from '../story/recollection.ts';
import { hiddenSources, rememberTurn } from '../story/memory.ts';
import { command, lastTurn, type Save } from '../story/types.ts';
import { exchangeFor } from '../story/exchanges.ts';

function add(s: Save, text: string, line: string) {
  append(s, command('talk', text), proposal({ action: '', line }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  return lastTurn(s);
}

test('an explicit title can resolve a guessing game across two utterances with a pronoun', () => {
  const s = fresh();
  const q = command('talk', '我给你拍的第一张证件照，后来我给它起了什么绰号？');
  const prompt = add(s, '上回那张证件照，我昨夜给它取了个名。你猜我会管它叫什么？', '准叫“请出示证件”。');
  assert.deepEqual(testimony(s, q).exact, []);
  const truth = add(s, '“叫《打烊前的雪豹》。那天其实只是饿过头了。”', '我才没那么凶。');
  const found = testimony(s, q);
  assert.deepEqual(found.exact, ['打烊前的雪豹']);
  assert.equal(found.quotes[0].turn, truth.id);
  assert.equal(found.contextTurn, prompt.id);
  const guess = command('talk', '当时你猜我给那张证件照起了什么名字？');
  assert.ok(asksForEvent(s, guess));
  assert.ok(!testimony(s, guess).exact.includes('打烊前的雪豹'));
  assert.equal(exchangeFor(s, hiddenSources(s), '你猜我给那张证件照起了什么名字？'), undefined);
  assert.equal(exchangeFor(s, hiddenSources(s), '你给马甲起的外号是什么？'), undefined);
  assert.equal(exchangeFor(s, hiddenSources(s), q.text, 4), undefined);
  for (const id of [prompt.id, truth.id]) {
    const e = s.episodes.find((v) => v.id === 'scene:' + id)!;
    e.suppressed = true;
    assert.equal(exchangeFor(s, hiddenSources(s), q.text), undefined);
    assert.deepEqual(testimony(s, q).exact, []);
    e.suppressed = false;
  }
});

test('a guess or a new proposal after an invitation to guess is not a title disclosure', () => {
  for (const text of ['叫《一条河》？', '叫《一条河》怎么样？', '我还没取。', '明天再说。']) {
    const s = fresh();
    add(s, '那本小报，我给它取了个名字。你猜叫什么？', '我猜是“一阵风”。');
    add(s, text, '嗯？');
    assert.equal(exchangeFor(s, hiddenSources(s), '我给小报取的名字是什么？'), undefined, text);
  }
});

test('the first quoted idea is not a binding verbatim answer when the speaker changed their mind', () => {
  const s = fresh();
  const scene = add(
    s,
    '我每次拍照前都让人喊茄子。你给我想个别的口令？',
    '喊“小鹅来了”倒管用，可先躲开的肯定是我。换个别的——预备，证件过期了。'
  );
  const c = command('talk', '那天换你给我拍照，你说不用喊茄子，那句口令怎么喊的？');
  assert.deepEqual(testimony(s, c).exact, []);
  assert.ok(asksForEvent(s, c));
  assert.ok(moments(s, c.text).includes(scene));
  scene.scene.line = '喊“今天免单”就行。';
  assert.deepEqual(testimony(s, c).exact, ['今天免单']);
  scene.scene.line = '这次改成“周末愉快”就好。';
  assert.deepEqual(testimony(s, c).exact, ['周末愉快']);
});
