import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import assert from 'node:assert/strict';
import { append, fake, fresh, proposal } from './fixtures.ts';
import { play } from '../story/engine.ts';
import { startTomorrow } from '../story/commands.ts';
import { expressedPeriod } from '../story/timeline.ts';
import { testimony } from '../story/testimony.ts';
import { asksForEvent, moments } from '../story/recollection.ts';
import { hiddenSources, rememberTurn, settlement, visibleTurns } from '../story/memory.ts';
import { command, lastTurn, type Save } from '../story/types.ts';
import { exchangeFor } from '../story/exchanges.ts';

test('the first question on arrival can retrieve a previous choice without losing the trip', async () => {
  const s = fresh();
  const choice = command('begin');
  append(s, choice, proposal({ line: '去露台西角，那里能看到日落。', goalStatus: 'open' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  for (const kind of ['advance', 'move'] as const) {
    const c =
      kind === 'advance'
        ? startTomorrow(s, '/去 厨房｜周二午后，我在水池边洗杯子。“你昨天挑的是哪儿来着？”')
        : { ...command('move', '“你刚才挑的是哪儿来着？”'), destination: '厨房' };
    const m = fake((t) =>
      t.name === 'recollection'
        ? {
            first: '1',
            quote: '露台西角',
            second: '0',
            extra: '',
            line: '露台西角，那里能看到日落。',
            title: '放下杯子',
            mood: 'calm',
          }
        : undefined
    );
    const result = await play(s, c, m, undefined, undefined, { suggestions: false });
    const t = lastTurn(result);
    assert.equal(t.kind, kind);
    assert.equal(t.location, '厨房');
    assert.equal(t.text, c.text);
    assert.equal(t.day, kind === 'advance' ? 2 : 1);
    if (kind === 'advance') {
      assert.equal(t.period, 2);
      assert.ok(result.episodes.some((e) => e.id === 'day:1'));
    }
    assert.deepEqual(t.recalled, ['scene:' + choice.id]);
    assert.match(t.scene.line, /露台西角/);
    assert.ok(!m.requests.some((r) => r.name === 'scene' || r.name === 'decision'));
    const conversation = m.requests.find((r) => r.name === 'recollection')!;
    assert.doesNotMatch(JSON.stringify(conversation.data), /修好幕后|修花瓶/);
  }
});

test('new day cues distinguish a weekday heading from quoted and future meeting times', () => {
  assert.equal(expressedPeriod('周二午后，明晚那场的票刚开卖。', true), 2);
  assert.equal(expressedPeriod('星期三晚上七点半，我来找她。', true), 4);
  assert.equal(expressedPeriod('礼拜六早上，我买菜回来。', true), 0);
  assert.equal(expressedPeriod('我对她说：“周二午后见。”', true), undefined);
  assert.equal(expressedPeriod('我们约好周二午后见。', true), undefined);
  assert.equal(expressedPeriod('周三晚上你有空吗？', true), undefined);
  assert.equal(expressedPeriod('周三晚上行不行？', true), undefined);
  assert.equal(expressedPeriod('周三晚上见。', true), undefined);
  assert.equal(expressedPeriod('周三晚上我会来。'), undefined);
});

test('the second bridge run reopens different sources for the name, guess and actual shutter call', () => {
  const s = restoreArchive(readFileSync(new URL('./data/dragon-other-day8.json', import.meta.url), 'utf8'));
  const at = (n: number) => s.turns[n - 1];
  const before = (n: number) => forkAt(s, at(n - 1).id);
  const addresses = (n: number) =>
    at(n).recalled.map((id) => s.turns.findIndex((t) => 'scene:' + t.id === id) + 1);
  assert.match(at(11).text, /雪豹/);
  assert.doesNotMatch(JSON.stringify(visibleTurns(before(15))), /雪豹/);
  const ask = (n: number) => command('talk', at(n).text);
  assert.deepEqual(testimony(before(33), ask(33)).exact, ['打烊前的雪豹']);
  assert.deepEqual(addresses(33), [15, 14]);
  assert.deepEqual(testimony(before(34), ask(34)).exact, ['请出示证件']);
  assert.deepEqual(addresses(34), [14]);
  assert.deepEqual(testimony(before(35), ask(35)).exact, []);
  assert.ok(moments(before(35), at(35).text).some((t) => t.id === at(13).id));
  assert.deepEqual(addresses(35), [13]);
  assert.match(at(35).scene.line, /证件过期了/);
  const market = before(21);
  assert.deepEqual(settlement(market)?.scene.goalSources, [at(17).id, at(19).id]);
  assert.equal(settlement(before(20)), undefined);
  market.episodes.find((e) => e.id === 'scene:' + at(17).id)!.suppressed = true;
  assert.equal(settlement(market), undefined);
});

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
