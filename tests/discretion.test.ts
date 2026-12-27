import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, lastTurn } from '../story/types.ts';
import { rememberTurn } from '../story/memory.ts';
import { play } from '../story/engine.ts';
import { quietQuestion } from '../story/questions.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';

const question =
  '“这次我请。”我把买来的两瓶冰白柠檬搁到桌上，凑到秦澄耳边放低声音。“还记得头一天下午，咱们拿什么比划鱼鞋跟上的海草吗？还有我那件不能让老孔知道的事，记得的话就点点头，别说出来。”';
const quiet = '还记得我让你保密的那件事吗？记得就点点头，别说出来。';
const proof = { source: '1', quote: '半截绿线', privateSource: '1', withheld: '晕船' };
const nod = { title: '两下', action: '秦澄朝你轻轻点了两下头。', line: '', mood: 'glad' };
const reply = { ...nod, line: '半截绿线，拐了个弯儿。' };
function week() {
  const s = fresh();
  s.book.name = '秦澄';
  s.seed.player = '陆禾';
  s.book.cast = ['退休女船长老孔'];
  append(
    s,
    command(
      'talk',
      '“左边那条的鞋底太干净了。刚上岸，鞋跟怎么也该挂根海草吧？”我从裤兜里掏出半截绿线，绕了个弯，搁在纸上比给她看。“其实我晕船，每回过海都得盯着一个不动的东西。你给它双能踩实地的鞋，我就觉得它已经挺走运了。这事可别告诉老孔。”'
    ),
    proposal({
      title: '海草',
      action: '秦澄在鞋跟旁补了一笔。',
      line: '行，我嘴严。',
      item: '',
      cues: ['绿线', '海草'],
    })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  s.day = 6;
  return s;
}

test('answer the open half and acknowledge the rest without naming it in the title, scene or choices', async () => {
  const s = week();
  const m = fake(({ name }) => {
    // What the ordinary recall shortcut did on day six.
    if (name === 'recollection')
      return {
        first: '1',
        quote: '半截绿线',
        second: '0',
        extra: '',
        title: '绿线与晕船秘密',
        line: '那回你掏出半截绿线比划的。你晕船这事我不说。',
        mood: 'glad',
      };
    if (name === 'verify_memory') return proof;
    if (name === 'discreet_reply') return reply;
    if (name === 'options') return { options: ['我也晕船。', '那我去买份早点。'] };
  });
  const t = lastTurn(await play(s, command('talk', question), m));
  assert.doesNotMatch(JSON.stringify(t.scene), /晕船/);
  assert.equal(t.text, question);
  assert.match(t.scene.line, /半截绿线/);
  assert.match(t.scene.action, /点了两下头/);
  assert.deepEqual(t.recalled, ['scene:' + s.turns[0].id]);
  assert.deepEqual(t.scene.options, ['那我去买份早点。']);
  const writers = m.requests.filter((t) => ['discreet_reply', 'options'].includes(t.name));
  assert.equal(writers.length, 2);
  assert.doesNotMatch(JSON.stringify(writers), /晕船|老孔|不能让|踩实地/);
  assert.ok(m.requests.some((t) => t.name === 'limits'));
});
test('silence alone can be answered without inventing a spoken line', async () => {
  const m = fake(({ name }) =>
    name === 'verify_memory' ? proof : name === 'discreet_reply' ? nod : undefined
  );
  const t = lastTurn(
    await play(week(), command('talk', quiet), m, undefined, undefined, { suggestions: false })
  );
  assert.equal(t.scene.action, nod.action);
  assert.equal(t.scene.change, nod.action);
  assert.equal(t.scene.line, '');
  assert.equal(t.recalled.length, 1);
  assert.doesNotMatch(JSON.stringify(t.scene), /晕船|绿线/);
  assert.ok(!m.requests.some((t) => t.name === 'recollection'));
});

test('a private or withdrawn turn is never read or claimed, even after an attempted nod', async () => {
  for (const mode of ['private', 'muted', 'future']) {
    const s = week();
    if (mode === 'muted') s.episodes.at(-1)!.suppressed = true;
    if (mode === 'private') s.turns[0].text = '/独行 ' + s.turns[0].text;
    if (mode === 'future') s.turns[0].day = 7;
    let tries = 0;
    const m = fake(({ name }) =>
      name === 'discreet_reply'
        ? ++tries === 1
          ? { ...nod, action: '秦澄点点头。' }
          : { ...nod, action: '秦澄一脸茫然，摇了摇头。' }
        : undefined
    );
    const t = lastTurn(
      await play(s, command('talk', quiet), m, undefined, undefined, { suggestions: false })
    );
    assert.equal(tries, 2);
    assert.deepEqual(t.recalled, []);
    assert.doesNotMatch(JSON.stringify(m.requests), /晕船|半截绿线/);
  }
});

test('the two excerpts must be literal, in range and distinct before sending an answer to the writer', async () => {
  for (const wrong of [
    { privateSource: '4' },
    { withheld: '恐高' },
    { source: '0' },
    { quote: '一截绿线' },
    { quote: '晕船' },
    { quote: '其实我晕船' },
  ]) {
    const m = fake(({ name }) =>
      name === 'verify_memory'
        ? { ...proof, ...wrong }
        : name === 'discreet_reply'
          ? { ...nod, action: '秦澄微微侧过脸。' }
          : undefined
    );
    const t = lastTurn(
      await play(week(), command('talk', question), m, undefined, undefined, { suggestions: false })
    );
    const writer = m.requests.find((t) => t.name === 'discreet_reply');
    assert.ok(writer);
    assert.doesNotMatch(JSON.stringify(writer), /晕船|恐高|绿线/);
    assert.equal(t.scene.line, '');
  }
});

test('disclosure in any field fails closed, including titles, and never falls through to ordinary recall', async () => {
  const s = week();
  const original = structuredClone(s);
  const leaks = [
    { title: '晕·船' },
    { action: '秦澄比划了一个晕船的动作。' },
    { line: '半截绿线，你晕船。' },
  ];
  const m = fake(({ name }) =>
    name === 'verify_memory' ? proof : name === 'discreet_reply' ? { ...reply, ...leaks.shift() } : undefined
  );
  await assert.rejects(play(s, command('talk', question), m), /守住约定/);
  assert.equal(leaks.length, 0);
  assert.deepEqual(s, original);
  assert.equal(m.requests.filter((t) => t.name === 'recollection').length, 0);
});

test('messages only contain a discreet signal, never a gesture the sender could not see', async () => {
  const s = week();
  s.remote = true;
  const m = fake(({ name }) =>
    name === 'verify_memory'
      ? proof
      : name === 'discreet_reply'
        ? { ...nod, line: '👌', action: '' }
        : undefined
  );
  const t = lastTurn(await play(s, command('talk', quiet), m, undefined, undefined, { suggestions: false }));
  assert.equal(t.scene.line, '👌');
  assert.equal(t.scene.action, '');
  assert.equal(t.remote, true);
});
test('only a clearly separate earlier question is open for a spoken reply', () => {
  assert.equal(quietQuestion(question)?.open, '还记得头一天下午，咱们拿什么比划鱼鞋跟上的海草吗？');
  for (const q of [quiet, '记得我昨天说的事吗？只眨一下眼就行。', '你还记得那天吗？不用说出来。']) {
    assert.equal(quietQuestion(q)?.open, '');
  }
  for (const q of [
    '你还记得他当时说了什么吗？',
    '记得别再解释这件事。',
    '别说话，听我讲。',
    '我点点头。你还记得那首歌吗？',
  ]) {
    assert.equal(quietQuestion(q), undefined);
  }
});
test('the editor can reject a paraphrase without revealing it to the writer on retry', async () => {
  let edits = 0,
    drafts = 0;
  const s = week();
  const m = fake(({ name, data }) => {
    if (name === 'verify_memory') return proof;
    if (name === 'discreet_reply') return ++drafts === 1 ? { ...reply, title: '一上船就吐' } : reply;
    if (name === 'limits') {
      assert.match(JSON.stringify(data), /禁止提及或暗示「晕船」/);
      if (++edits === 1) return { world: 'excluded', conflict: '1' };
    }
  });
  const result = await play(s, command('talk', question), m, undefined, undefined, { suggestions: false });
  assert.equal(lastTurn(result).scene.title, nod.title);
  assert.equal(lastTurn(result).attempts, 2);
  assert.equal(result.seed.limits, s.seed.limits);
  assert.doesNotMatch(JSON.stringify(m.requests.filter((t) => t.name === 'discreet_reply')), /晕船|上船就吐/);
});

test('delayed suggestions stay filtered and get no earlier transcript', async () => {
  let later: ((a: AbortSignal) => Promise<string[]>) | undefined;
  const m = fake(({ name }) => {
    if (name === 'verify_memory') return proof;
    if (name === 'discreet_reply') return reply;
    if (name === 'options') return { options: ['晕，船。', '去街角看看？'] };
  });
  const result = await play(week(), command('talk', question), m, undefined, undefined, {
    deferOptions: (task) => {
      later = task;
    },
  });
  assert.doesNotThrow(() => structuredClone(result));
  assert.ok(later);
  assert.deepEqual(await later(new AbortController().signal), ['去街角看看？']);
  assert.doesNotMatch(JSON.stringify(m.requests.at(-1)), /绿线与晕船秘密|老孔|晕船/);
});
