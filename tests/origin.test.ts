import { test } from 'node:test';
import assert from 'node:assert/strict';
import { replay } from './cinema-session.ts';
import { availableMemories, recall, rememberTurn } from '../story/memory.ts';
import { sceneTask } from '../story/engine.ts';
import { agencyContext } from '../story/arc.ts';
import { command, lastTurn, newSave } from '../story/types.ts';
import { append, fake, proposal, world, fresh } from './fixtures.ts';
import { createBook } from '../story/director.ts';
import { forkAt } from '../services/novelStore.ts';
import { restoreArchive, archiveText } from '../services/archive.ts';

test('the actual bottle in the cinema story has left the bedside in planning and local recall', () => {
  const { s, choice } = replay(17);
  const old = s.book.secret;
  const q = command('talk', '床头那瓶玻璃珠呢？');
  const context = JSON.stringify(sceneTask(s, q).task.data);
  assert.match(context, /瓶子还你/);
  assert.doesNotMatch(context, /摆在她床头/);
  assert.match(JSON.stringify(sceneTask(s, choice).task.data), /瓶子还你/);
  assert.doesNotMatch(JSON.stringify(agencyContext(s, command('act'))), /摆在她床头/);
  assert.equal(availableMemories(s).resolve('origin'), undefined);
  assert.equal(
    recall(s, q.text, []).find((e) => e.id === 'origin'),
    undefined
  );
  assert.equal(s.book.secret, old);
  s.episodes.find((e) => e.source.includes(s.turns[0].id))!.suppressed = true;
  assert.equal(availableMemories(s).resolve('origin')?.original, old);
});
const bottle = '欠夏初的蓝玻璃瓶没还，里面还装着我捡的玻璃珠。';
function archive() {
  const s = newSave(fresh().seed, { ...world, secret: bottle });
  append(s, command('begin'), proposal({ item: '', action: '未央关上门。', line: '想去海边吗？' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  return s;
}
test('a witnessed return invalidates an old secret on this branch alone', () => {
  const s = archive();
  append(
    s,
    command('act'),
    proposal({ item: '', action: '未央把蓝玻璃瓶递回你的手里。', line: '蓝玻璃瓶还你。' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  const restored = restoreArchive(archiveText(s));
  assert.equal(availableMemories(restored, 'diary').resolve('origin'), undefined);
  assert.equal(availableMemories(forkAt(restored, s.turns[0].id)).resolve('origin')?.original, bottle);
  assert.equal(s.episodes[0].body, bottle);
});
test('an ambiguous later change travels with the secret, never by itself as a current fact', () => {
  const s = archive();
  const action = '未央把蓝玻璃瓶搬到了柜台后面。';
  append(s, command('act'), proposal({ action, line: '我先收着。', item: '' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const source = recall(s, '里面装着我捡的玻璃珠吗？', []).find((x) => x.id === 'origin');
  assert.ok(source);
  assert.ok(source.original.includes(action));
  assert.match(source.original, /以正文为准/);
  assert.ok(source.original.includes(bottle));
  const current = s.episodes.find((e) => e.source.includes(lastTurn(s).id))!;
  current.suppressed = true;
  assert.equal(availableMemories(s).resolve('origin')?.original, bottle);
});
test('plans, private actions, different objects and bare player claims cannot overturn a secret', () => {
  for (const [line, action, remote] of [
    ['明晚再把蓝玻璃瓶还你。', '未央在屋檐下躲雨。', false],
    ['钥匙还你。', '未央把钥匙递给你。', false],
    ['', '你把蓝玻璃瓶交还给摊主。', true],
    ['别逗。', '未央摇了摇头。', false],
    ['蓝玻璃瓶还你？', '她准备把蓝玻璃瓶交给你。', false],
  ] as const) {
    const s = archive();
    s.remote = remote;
    append(s, command('talk', '那只蓝玻璃瓶你早就还我了。'), proposal({ action, line, item: '' }));
    s.episodes.push(rememberTurn(lastTurn(s)));
    assert.equal(availableMemories(s).resolve('origin')?.original, bottle);
    assert.ok(recall(s, '玻璃珠', []).find((m) => m.id === 'origin'));
  }
});
test('the setup review fixes only a contradiction with two exact excerpts and rejects a fabricated correction', async () => {
  const first = '她已经把蓝玻璃瓶交还给了夏初。';
  const book = { ...world, first, secret: bottle };
  const replacement = '她把沿海捡到的玻璃珠留在了自己的铁盒里。';
  for (const real of [true, false]) {
    const seed = { ...fresh().seed, premise: '夏初收到的是空瓶。' };
    const m = fake((t) =>
      t.name === 'world'
        ? book
        : t.name === 'limits'
          ? {
              world: 'ok',
              applies: 'unrelated',
              origin: { old: '蓝玻璃瓶没还', now: real ? first : '她把瓶子摔碎了。', replacement },
            }
          : undefined
    );
    const created = await createBook(m, seed);
    assert.equal(created.secret, real ? replacement : bottle);
    assert.equal(created.first, first);
    assert.equal(created.premise, seed.premise);
    assert.equal(created.past, book.past);
    const check = m.requests.find((t) => t.name === 'limits')!;
    assert.match(JSON.stringify(check.fields), /origin/);
    assert.match(JSON.stringify(check.data), /夏初收到的是空瓶/);
    assert.equal(m.requests.filter((t) => t.name === 'world').length, 1);
  }
});
test('a character can reveal a secret in dialogue, including when the player has no set name', () => {
  const s = newSave(
    { ...fresh().seed, player: '' },
    { ...world, secret: '我从没告诉你我怕舞台灯光，连第一排都不敢坐。' }
  );
  append(s, command('begin'), proposal({ action: '她指了指头顶。', line: '其实我怕舞台灯光。', item: '' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  assert.equal(availableMemories(s).originSupersededBy, lastTurn(s).id);
  assert.equal(availableMemories(s).resolve('origin'), undefined);
});
test('a repaired secret still has to obey the player’s exclusions', async () => {
  const s = fresh();
  s.seed.limits = '禁止出现吸烟。';
  const first = '她已经把蓝玻璃瓶交还给了夏初。';
  const m = fake((t) =>
    t.name === 'world'
      ? { ...world, secret: bottle, first }
      : t.name === 'limits'
        ? {
            world: 'ok',
            applies: 'unrelated',
            origin: { old: '蓝玻璃瓶没还', now: first, replacement: '未央一直躲在后台吸烟。' },
          }
        : undefined
  );
  const result = await createBook(m, s.seed);
  assert.equal(result.secret, '');
  assert.equal(result.first, first);
});
