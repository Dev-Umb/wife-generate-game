import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptySeed } from '../story/types.ts';
import { choicesFor, toggleChoice, sample, initialSeed, worlds, type Topic } from '../novel/choices.ts';
import { createBook } from '../story/director.ts';
import { openingBrief } from '../story/openings.ts';
import { fake, world } from './fixtures.ts';

const get = (key: Topic['key'], world = '') => choicesFor(world).find((row) => row.key === key)!;

test('every creation field is selectable, keeping private notes separate from the shared seed', () => {
  for (const stage of [...worlds.map((x) => x.value), '', '时光回廊']) {
    const items = choicesFor(stage);
    assert.deepEqual(
      items.map((x) => x.key).sort(),
      [...Object.keys(emptySeed()), 'reference', 'playerLook', 'startTime', 'note'].sort()
    );
    for (const item of items) {
      assert.ok(item.options.length > 1, item.key);
      assert.equal(item.options.length, new Set(item.options.map((x) => x.label)).size, item.key);
      assert.equal(item.options.length, new Set(item.options.map((x) => x.value)).size, item.key);
      for (const tag of item.options) {
        assert.ok(tag.value && tag.value.length <= (item.max ?? 320));
        assert.equal(toggleChoice('', item, tag.value), tag.value);
        assert.equal(toggleChoice(tag.value, item, tag.value), '');
      }
    }
  }
  for (const seed of [sample, initialSeed]) {
    for (const [key, value] of Object.entries(seed))
      if (value)
        assert.ok(
          choicesFor(seed.world)
            .find((g) => g.key === key)
            ?.options.some((x) => x.value === value),
          key
        );
  }
});

test('recommendations follow the setting without erasing an authored role or changing other selections', () => {
  assert.ok(get('job', '东方古风').options.some((x) => x.label === '琴师'));
  assert.ok(get('job', '未来科幻').options.some((x) => x.label === '机甲驾驶员'));
  assert.notEqual(get('desire', '现代都市').options[0].value, get('desire', '奇幻异界').options[0].value);
  const group = get('relation');
  assert.equal(toggleChoice('自填旧关系', group, group.options[1].value), group.options[1].value);
  const interests = get('interests');
  const raw = '旧爱好\n不太擅长的事';
  const withTag = toggleChoice(raw, interests, interests.options[1].value);
  assert.equal(toggleChoice(withTag, interests, interests.options[1].value), raw);
  const full = '木'.repeat(320);
  assert.equal(toggleChoice(full, interests, interests.options[1].value), full);
});

test('age is optional, follows a preset job change and never rewrites a custom biography', () => {
  const jobs = (job: string) => choicesFor('奇幻异界', job).find((t) => t.key === 'job')!;
  const withAge = jobs('骑士').ages!.find((x) => x.label === '25 岁')!.value;
  assert.equal(withAge, '骑士，25 岁');
  assert.equal(jobs(withAge).options.find((x) => x.label === '旅店老板')!.value, '旅店老板，25 岁');
  assert.equal(jobs(withAge).ages![0].value, '骑士');
  const afterSwitch = choicesFor('未来科幻', withAge).find((t) => t.key === 'job')!;
  assert.equal(afterSwitch.options.find((t) => t.label === '骑士')?.value, withAge);
  assert.equal(afterSwitch.ages![0].value, '骑士');
  assert.equal(jobs('来自远方的骑士，25 岁').ages, undefined);
  assert.equal(jobs(sample.job).ages, undefined);
});

test('choices supply author constraints, never a generated ending, a private note or a player portrait', async () => {
  const seed = { ...emptySeed(), world: '奇幻异界' };
  const chosen = (key: Topic['key']) => get(key, seed.world).options[0].value;
  Object.assign(seed, {
    relation: chosen('relation'),
    desire: chosen('desire'),
    playerLook: chosen('playerLook'),
    job: chosen('job'),
    start: chosen('start'),
  });
  const model = fake();
  const book = await createBook(model, seed);
  assert.equal(book.relation, seed.relation);
  assert.equal(book.goal, seed.desire);
  assert.ok(book.identity.includes(seed.job));
  assert.equal(book.places[0], seed.start);
  const request = JSON.stringify(model.requests);
  assert.ok(!request.includes(chosen('note')));
  assert.ok(!request.includes(chosen('playerLook')));
  assert.ok(!request.includes('长脚鱼'));
});

test('a new idea rotates the prompt, preserves all chosen tags and never sends the discarded draft', async () => {
  const first = openingBrief();
  const previous = {
    ...world,
    title: '半张桌子的灯',
    premise: '她帮着收碗换来半张空桌试摆照片。另一人提着一束向日葵。',
    secret: '旧稿无人知晓的相册',
  };
  const opening = openingBrief(previous);
  assert.notEqual(first.angle, opening.angle);
  const seed = { ...emptySeed(), job: '自由摄影师，25 岁', start: '夜市', desire: '挣到第一笔钱。' };
  const again = { ...world, title: '半张桌子', premise: '她取回风景照片，在夜市借了半张桌子试摆。' };
  const fresh = { ...world, title: '拍完别走', premise: '邻居捧着相机在等她合影。' };
  let tries = 0;
  const model = fake((task) => (task.name === 'world' ? (++tries === 1 ? again : fresh) : undefined));
  const book = await createBook(model, seed, undefined, opening);
  assert.equal(book.title, fresh.title);
  assert.equal(book.identity, seed.job);
  assert.equal(book.goal, seed.desire);
  assert.equal(book.places[0], seed.start);
  assert.doesNotMatch(JSON.stringify(model.requests), /向日葵|无人知晓/);
  const calls = model.requests.filter((r) => r.name === 'world');
  assert.equal(calls.length, 2);
  assert.notEqual(JSON.stringify(calls[0].data), JSON.stringify(calls[1].data));
  const same = fake((t) => (t.name === 'world' ? again : undefined));
  await assert.rejects(createBook(same, seed, undefined, opening), /保留原稿/);
  assert.equal(same.requests.filter((r) => r.name === 'world').length, 2);
  assert.equal(previous.title, '半张桌子的灯');
});

test('two stories can begin with the same chosen frame and contain the same requested places', async () => {
  const seed = { ...emptySeed(), premise: world.premise };
  const m = fake();
  const result = await createBook(m, seed, undefined, openingBrief(world));
  assert.equal(result.premise, seed.premise);
  assert.equal(m.requests.filter((r) => r.name === 'world').length, 1);
  assert.doesNotMatch(JSON.stringify(m.requests[0].data), /取材方向/);
  const anchored = openingBrief({ title: '古代剧院的光', premise: '她在剧院排练，外面在下雨。' });
  assert.ok(
    !anchored.repeats(
      { ...emptySeed(), start: '古代剧院' },
      { ...world, title: '古代剧院', premise: '她在剧院门口看别人排练。' }
    )
  );
});
