import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bicycle, before, input, readNote } from './bicycle-session.ts';
import { fake, proposal, fresh, append } from './fixtures.ts';
import { testimony } from '../story/testimony.ts';
import { recallEvent } from '../story/recollection.ts';
import { exchangeFor } from '../story/exchanges.ts';
import { recall, hiddenSources, rememberTurn } from '../story/memory.ts';
import { command, lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { meetsHere, privateArrival, travelInProse, playerHome } from '../story/commands.ts';
import { carried, custodyIssue, receive } from '../story/inventory.ts';
import { readPage, shownText } from '../story/reading.ts';
import { incompleteReply, requestForHelp, separateSpeech } from '../story/speech.ts';
import { keepsake, keepsakeIssue, readBack, mentions } from '../story/evidence.ts';
import { checkSentenceLengths } from '../story/model.ts';
import { turningPoints, applyReading } from '../story/arc.ts';
import { wrongProtagonist } from '../story/director.ts';
import { continuityIssue } from '../story/continuity.ts';
import { settingIssue } from '../story/setting.ts';

test('questions point to names given in a later reply, never in a private or forgotten scene', async () => {
  const secret = before(9);
  assert.deepEqual(testimony(secret, input(9)).exact, []);
  assert.doesNotMatch(JSON.stringify(recall(secret, input(9).text, [])), /停战二号/);
  for (const i of [34, 35]) {
    const s = before(i),
      c = input(i);
    const facts = testimony(s, c);
    assert.deepEqual(facts.exact, ['停战二号']);
    assert.equal(facts.contextTurn, s.turns[9].id);
    assert.equal(facts.quotes[0].turn, s.turns[10].id);
    const actor = fake((t) =>
      t.name === 'answer' ? { line: '叫停战二号。', mood: 'glad', title: '盒子' } : undefined
    );
    const r = lastTurn(await play(s, c, actor, undefined, undefined, { suggestions: false }));
    assert.deepEqual(new Set(r.recalled), new Set([9, 10].map((i) => 'scene:' + s.turns[i].id)));
    assert.doesNotMatch(JSON.stringify(actor.requests), /没跟任何人说|没听说，你取的名儿/);
    const reminder = recall(s, '我手里攥着那只纸盒。', [])[0];
    assert.match(reminder.original, /纸盒取了个名儿/);
    assert.match(reminder.original, /停战二号/);
    for (const n of [9, 10]) {
      const e = s.episodes.find((e) => e.id === 'scene:' + s.turns[n].id)!;
      e.suppressed = true;
      assert.equal(exchangeFor(s, hiddenSources(s), c.text), undefined);
      assert.ok(!testimony(s, c).exact.includes('停战二号'));
      e.suppressed = false;
    }
  }
});
test('an unverified guess, alternate name or unrelated day cannot supply an exchange', () => {
  const s = fresh();
  function add(text: string, line: string, anchors: string[] = []) {
    append(s, command('talk', text), proposal({ action: '', line, anchors }));
    s.episodes.push(rememberTurn(lastTurn(s)));
  }
  const q = '还记得我给旧相机取的名字是什么吗？';
  add('我给旧相机起了个名字，你猜？', '那叫啥？');
  add('我还没想好。', '我猜是红茶。', ['我还没想好']);
  assert.equal(exchangeFor(s, hiddenSources(s), q), undefined);
  add('我给旧相机起了个名字，你想听吗？', '取了什么名字？');
  add('山核桃。是外公最喜欢的。', '不怕把牙硌掉？', ['山核桃']);
  assert.deepEqual(testimony(s, command('talk', q)).exact, ['山核桃']);
  assert.equal(exchangeFor(s, hiddenSources(s), q, 2), undefined);
  assert.equal(exchangeFor(s, hiddenSources(s), '我的新手表叫什么来着？'), undefined);
  add('那台相机我改名叫小熊了。', '这个好。');
  assert.equal(exchangeFor(s, hiddenSources(s), q), undefined);
});
test('a question after an old quote never leaks a dangling mark into a recalled promise', async () => {
  const s = before(50);
  const m = fake((t) =>
    t.name === 'recollection'
      ? {
          quote: '还想陪我走四十天',
          first: '1',
          second: '0',
          extra: '',
          line: '你说过四十天。',
          mood: 'calm',
          title: '约好',
        }
      : undefined
  );
  const r = await recallEvent(m, s, input(50));
  assert.match(r!.reply.line, /四十天/);
  assert.doesNotMatch(r!.reply.line, /^[“「]/);
});

test('travel in normal prose respects a changing time, subject, separation and a private return', async () => {
  for (const [n, place] of [
    [14, '河滩练车场'],
    [20, '老广场喷泉'],
    [41, '停战桥'],
    [30, '岑野的住处'],
  ] as const)
    assert.equal(travelInProse(before(n), input(n)), place);
  const s = before(20);
  assert.equal(meetsHere(s, input(20), '老广场喷泉'), true);
  for (const text of [
    '我不和黛芙在这里会合',
    '清早我去老广场喷泉，不和黛芙会合。',
    '我们的邻居去老广场喷泉和黛芙会合。',
    '“我去老广场喷泉和黛芙会合。”',
    '如果清早我去老广场喷泉和黛芙会合呢？',
  ])
    assert.equal(meetsHere(s, command('talk', text), '老广场喷泉'), false, text);
  assert.equal(privateArrival(s, input(14), '河滩练车场'), true);
  assert.equal(privateArrival(s, command('talk', '“没告诉黛芙。” 我到了停战桥。'), '停战桥'), false);
  assert.equal(privateArrival(s, command('talk', '我们一起回家。'), playerHome(s)), false);
  for (const text of [
    '我等到傍晚，她去停战桥找店主。',
    '我们的朋友走了，去停战桥找店主。',
    '我明天去停战桥。',
    '要是我回家做饭呢？',
  ])
    assert.equal(travelInProse(s, command('talk', text)), undefined, text);
  const model = fake((t) =>
    t.name === 'solo'
      ? { title: '热气', action: '屋里的锅正冒着热气。', options: [], discovery: '', cues: [] }
      : undefined
  );
  const back = await play(before(30), input(30), model);
  const home = lastTurn(back);
  assert.equal(home.location, playerHome(back));
  assert.equal(home.scene.line, '');
  assert.ok(hiddenSources(back).has(home.id));
  assert.ok(!model.requests.some((t) => t.name === 'scene'));
});
test('an item returned to a third party cannot be silently handed back in the same turn or reappear on reload', () => {
  const s = before(27),
    t = bicycle.turns[27];
  assert.match(custodyIssue(s, input(27), t.scene), /离手/);
  assert.equal(receive(s, t), '');
  const old = before(28);
  assert.ok(old.items.some((i) => i.label === '扳手'));
  assert.deepEqual(carried(old), []);
  assert.deepEqual(carried(old, 'player'), []);
  for (const words of [
    '我把扳手还给黛芙。',
    '我把扳手还给她。',
    '要是我还了扳手呢？',
    '没还扳手。',
    '扳手还在。',
    '昨天还了扳手。',
    '我还了扳手，又借了扳手。',
  ])
    assert.equal(custodyIssue(s, command('talk', words), t.scene), '', words);
  assert.equal(custodyIssue(s, input(27), proposal({ action: '她把另一把扳手递给你。', item: '扳手' })), '');
  // A definite correction matters even in a save missing the earlier return.
  lastTurn(old).text = '我借了扳手。';
  assert.equal(carried(old).length, 1);
  append(old, input(28), proposal({ action: '', line: '我弄错了。' }));
  assert.deepEqual(carried(old), []);
});
test('opening an offered note reveals the actual entry, including after one stalled response', async () => {
  for (const [i, c] of [
    [28, input(28)],
    [28, command('talk', readNote)],
    [29, input(29)],
  ] as const) {
    const s = before(i);
    assert.equal(shownText(s, c)?.last.id, s.turns[27].id);
    const model = fake((t) =>
      t.name === 'inscription'
        ? { versions: ['弯黄瓜', '竹笋'] }
        : t.name === 'scene'
          ? proposal({ action: '「弯黄瓜」', line: '你看它弯得像不像月亮？', goalStatus: 'open', item: '' })
          : undefined
    );
    const result = lastTurn(await play(s, c, model, undefined, undefined, { suggestions: false }));
    assert.equal(result.scene.action, '「弯黄瓜」');
    assert.deepEqual(result.recalled, ['scene:' + s.turns[27].id]);
    assert.match(JSON.stringify(model.requests[0].data), /最丑的菜/);
    assert.doesNotMatch(JSON.stringify(model.requests[0].data), /绕喷泉/);
  }
  const s = before(28);
  for (const words of [
    '我翻开另一本书阅读。',
    '我没展开便签。',
    '如果我看清那行字呢？',
    '我展开她锁起来的日记。',
  ])
    assert.equal(shownText(s, command('talk', words)), undefined, words);
  for (const hidden of [
    '她当着你的面合上日记。',
    '她偷偷写下字条，把它锁在你面前的抽屉里。',
    '她把便签放在你面前，上面写着“柿子”。',
    '她把便签放进她的口袋。',
  ]) {
    lastTurn(s).scene.action = hidden;
    assert.equal(shownText(s, input(28)), undefined, hidden);
  }
  const skipped = before(29);
  lastTurn(skipped).scene.line = '你看过了，轮到我走了。';
  assert.equal(shownText(skipped, input(29)), undefined);
  const lost = before(29);
  lost.episodes.find((e) => e.id === 'scene:' + lost.turns[27].id)!.suppressed = true;
  assert.equal(await readPage(fake(), lost, input(29)), undefined);
  assert.match(separateSpeech(s, proposal({ line: '黛芙指尖微顿，嘴角勾起一抹玩味的弧度。' })), /动作/);
  assert.equal(separateSpeech(s, proposal({ line: '她看着我，问我叫什么名字。' })), '');
});

test('a promised detail needs to surface in the scene, not only in its title or index', () => {
  const s = before(39);
  const q = input(39);
  const item = keepsake(s, q);
  assert.equal(item?.thing, '大黄鸭');
  assert.deepEqual(item?.ids, [s.turns[33].id]);
  const miss = proposal({ title: '大黄鸭的安顿', line: '在书架上。', cues: ['大黄鸭'] });
  assert.match(keepsakeIssue(item!.thing, miss), /大黄鸭/);
  assert.ok(!keepsakeIssue(item!.thing, bicycle.turns[39].scene));
  assert.ok(!keepsakeIssue(item!.thing, proposal({ line: '我还没看。' })));
  s.episodes.find((e) => e.id === 'scene:' + s.turns[33].id)!.suppressed = true;
  assert.equal(keepsake(s, q), undefined);
  const v = fresh();
  append(
    v,
    command('talk', '衣领有一枚铜纽扣，别把它弄丢了。'),
    proposal({ anchors: ['衣领', '铜纽扣'], cues: ['铜纽扣', '外套'], line: '会留着的。' })
  );
  const check = command('talk', '衣领上那位朋友还好吗？');
  assert.equal(keepsake(v, check)?.thing, '铜纽扣');
  append(v, command('talk', '说错了，那不是铜纽扣，是木头的。'), proposal());
  assert.equal(keepsake(v, check), undefined);
  assert.equal(keepsake(v, command('talk', '纽扣盒子还好吗？')), undefined);
});
test('practical questions get answers or refusals, never a preamble or an old punchline', async () => {
  assert.equal(requestForHelp(input(16)), 'comfort');
  assert.equal(requestForHelp(input(17)), 'method');
  assert.equal(requestForHelp(input(18)), 'method');
  assert.equal(requestForHelp(input(22)), undefined);
  for (const v of [
    '不用教我怎么学。',
    '我还记得你是怎么练的吗？',
    '怎么做好这件事，我还不知道。',
    '你想怎么练就怎么练好吗？',
  ])
    assert.equal(requestForHelp(command('talk', v)), undefined, v);
  assert.ok(incompleteReply(input(16), proposal({ line: '我只说一次，听好。' })));
  const s = before(16);
  const line = bicycle.turns[16].scene.line;
  assert.match(continuityIssue(bicycle.turns[16].scene, s, input(16)), /相同|旧话|同一个梗/);
  assert.equal(
    continuityIssue(proposal({ line, action: '' }), s, command('talk', '麻烦再说一遍原话。'), true),
    ''
  );
  const empty = proposal({ line: '现在就不理你了。', action: '', goalStatus: 'open' });
  const skip = fake((t) =>
    t.name === 'review'
      ? { verdict: 'ignored', draft: empty.line, movement: 'aside', source: '0' }
      : undefined
  );
  assert.match(await readBack(skip, before(18), input(18), empty, []), /做法/);
  assert.ok(!incompleteReply(input(18), proposal({ line: '我自己还不会，教不了你。' })));
  const h = fake((t) =>
    t.name === 'scene'
      ? proposal({ line: '我先练起步，别的我也不会。', action: '', item: '', goalStatus: 'open' })
      : undefined
  );
  await play(s, input(16), h, undefined, undefined, { suggestions: false });
  assert.doesNotMatch(JSON.stringify(h.requests), /桃子|小木椅|膝盖传来/);
});
test('respect the latest visible attempt, appearance and the physical limit on a local draft', () => {
  const s = before(22);
  assert.match(settingIssue(s, input(22), bicycle.turns[22].scene), /发色/);
  for (const action of [
    '她拨了拨额前的银发。',
    '她正和黑发的顾客交谈。',
    '她拿了一根黑发带。',
    '她把头发染成黑色，撩起黑发。',
    '她帮你拨开眼前的黑发。',
  ])
    assert.ok(!settingIssue(s, input(22), proposal({ action })), action);
  const session = before(23);
  assert.match(continuityIssue(bicycle.turns[23].scene, session, input(23)), /意外/);
  const reaction = (line: string) => proposal({ line, action: '' });
  assert.match(continuityIssue(reaction('两块地砖就摔？'), session, input(23)), /意外/);
  assert.match(continuityIssue(reaction('你连两块砖都跨不过去。'), session, input(23)), /程度/);
  assert.doesNotMatch(
    continuityIssue(reaction('两块地砖就摔？'), session, command('talk', '我骑了两块地砖，真的摔倒了。')),
    /意外/
  );
  assert.throws(() => checkSentenceLengths({ action: '整'.repeat(110) + '终于' }), /结尾/);
  assert.doesNotThrow(() => checkSentenceLengths({ action: '整'.repeat(111) + '。' }));
  assert.doesNotThrow(() => checkSentenceLengths({ line: '不必了' }));
});
test('gestures and private affection do not advance a technical wish, but her attempts count', () => {
  const s = before(48);
  const points = turningPoints(s).map((x) => s.turns.findIndex((t) => x.id === t.id));
  for (const i of [27, 33, 36, 37, 39]) assert.ok(!points.includes(i), 'unrelated ' + i);
  for (const i of [22, 46, 47]) assert.ok(points.includes(i), 'real attempt ' + i);
  const good = structuredClone(s.turns[36].scene);
  applyReading(before(36), input(36), good, 'choice', '1');
  assert.equal(good.pivot, undefined);
  const related = before(36);
  related.goal = '主动向一个老朋友伸出手，和好';
  related.criterion = { goal: related.goal, necessary: '主动伸出手掌', insufficient: '等对方先开口' };
  applyReading(related, input(36), good, 'step', '1');
  assert.ok(good.pivot);
  assert.ok(wrongProtagonist(s, bicycle.chapters[0].nextGoal));
  assert.ok(!wrongProtagonist(s, '我想请岑野去看灯。'));
});

test('an agreed change can be phrased as a question, while a guess, condition or refusal is never consent', async () => {
  const question = input(51);
  const source = (s: ReturnType<typeof fresh>) => s.turns[36];
  const available = async (s: ReturnType<typeof fresh>) => {
    const m = fake((t) =>
      t.name === 'recollection'
        ? { quote: '', first: '0', extra: '', second: '0', line: '想不起来。', mood: 'calm', title: '桥' }
        : undefined
    );
    await recallEvent(m, s, question);
    type Row = { 你提出而我当场接受的建议: string };
    return (m.requests[0].data as { 共同经历: Row[] }).共同经历
      .map((r) => r.你提出而我当场接受的建议)
      .filter(Boolean);
  };
  const s = before(51);
  assert.deepEqual(await available(s), ['改握手']);
  for (const line of [
    '那我不同意',
    '你自己看着办。',
    '除非重写，否则我没答应过。',
    '如果没有别人，那就按你说的办。',
  ]) {
    source(s).scene.line = line;
    assert.deepEqual(await available(s), [], line);
  }
  const absent = before(51);
  absent.episodes.find((e) => e.id === 'scene:' + source(absent).id)!.suppressed = true;
  assert.deepEqual(await available(absent), []);
});
