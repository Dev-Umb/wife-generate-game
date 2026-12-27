import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command, lastTurn } from '../story/types.ts';
import { fake, fresh, uniqueScene } from './fixtures.ts';
import { ferry } from './ferry-session.ts';
import { play } from '../story/engine.ts';
import { setAgreement } from '../story/commitments.ts';
import { chapterSources, formerChapters, privateTurn } from '../story/memory.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { wrongProtagonist, conclude } from '../story/director.ts';
import { chapter } from './fixtures.ts';

test('in a writing team only the director plans the next goal and a revision keeps the accepted ending', async () => {
  const s = structuredClone(ferry);
  s.chapters = [];
  s.seed.limits = '不要出现吸烟';
  const nextGoal = '我想学会用口哨回应隔壁的小鸟。';
  let attempts = 0;
  const team = fake((task) => {
    if (task.name === 'chapter') {
      assert.deepEqual(Object.keys(task.fields).sort(), ['after', 'bond', 'echo', 'outcome', 'title']);
      assert.ok(!JSON.stringify(task.data).includes('下一章的方向'));
      return { ...chapter, nextGoal: '我想溜出城去。' };
    }
    if (task.name === 'new_goal') {
      assert.deepEqual(Object.keys(task.fields).sort(), ['nextConflict', 'nextGoal', 'nextTitle']);
      assert.ok(JSON.stringify(task.data).includes(lastTurn(s).scene.line));
      if (!attempts++) return { nextGoal, nextTitle: '一支香烟' };
      assert.match(JSON.stringify(task.data), /排除了/);
      return { nextGoal, nextTitle: '邻居的哨声', title: '不能改尾声' };
    }
  });
  team.splitDirection = true;
  const end = await conclude(team, s);
  assert.equal(end.nextTitle, '邻居的哨声');
  assert.equal(end.nextGoal, nextGoal);
  assert.equal(end.title, chapter.title);
  assert.equal(attempts, 2);
  assert.equal(team.requests.filter((t) => t.name === 'chapter').length, 1);
  assert.equal(s.chapters.length, 0);
});

test('the next wish is the character’s, not a task for the player or a gift to the actor herself', async () => {
  const s = structuredClone(ferry);
  s.chapters = [];
  const other = '去旧书摊淘一本图鉴，作为送给林雾的谢礼。';
  assert.ok(wrongProtagonist(s, other));
  assert.ok(wrongProtagonist(s, '阿雨打算养一只小猫。'));
  assert.ok(!wrongProtagonist(s, '林雾想给一年后的自己写一封信。'));
  const newGoal = '想教隔壁的奶奶用画笔给她家的猫留一幅像。';
  const m = fake((t) =>
    t.name === 'chapter'
      ? { ...chapter, nextGoal: other }
      : t.name === 'new_goal'
        ? { nextGoal: newGoal, nextTitle: '隔壁' }
        : undefined
  );
  assert.equal((await conclude(m, s)).nextGoal, newGoal);
});

test('an explicit exclusion survives a chapter transition, including its title', async () => {
  const s = structuredClone(ferry);
  s.chapters = [];
  s.seed.limits = '不要出现吸烟';
  const m = fake((t) =>
    t.name === 'chapter'
      ? { ...chapter, nextGoal: '我想认识一下住在对面的人。', nextTitle: '一支香烟' }
      : t.name === 'new_goal'
        ? { nextGoal: '我想学会用口哨回应隔壁的小鸟。', nextTitle: '隔壁的哨声' }
        : undefined
  );
  const result = await conclude(m, s);
  assert.equal(result.nextTitle, '隔壁的哨声');
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'new_goal')!.data), /排除了/);
});
test('a callback at the end has a scene and day, and cannot copy a private or suppressed line into next week', () => {
  const s = structuredClone(ferry);
  const ch = s.chapters[0],
    first = s.turns.find((t) => t.scene.line.length >= 8)!,
    final = lastTurn(s);
  ch.after = first.scene.line;
  assert.equal(chapterSources(s, ch).source?.id, first.id);
  assert.ok(publicTranscript(s).includes('那时 · 第' + first.day + '日　' + first.scene.title));
  assert.deepEqual(formerChapters(s)[0].当周最后一幕以此为准, [
    final.day,
    final.text,
    final.scene.action,
    final.scene.line,
  ]);
  const hidden = s.turns.find(privateTurn)!;
  hidden.scene.action = '不可见的邮票';
  ch.echo = ch.after = ch.outcome = hidden.scene.action;
  assert.equal(chapterSources(s, ch).source, undefined);
  assert.equal(chapterSources(s, ch).echo, '');
  assert.doesNotMatch(JSON.stringify(formerChapters(s)) + publicTranscript(s), /不可见的邮票/);
  ch.after = first.scene.line;
  s.episodes.find((ep) => ep.source.includes(first.id))!.suppressed = true;
  assert.equal(chapterSources(s, ch).source, undefined);
});

test('every scene of the full exported week can be reopened without future scenes, chapters, items, diaries or locations', () => {
  const backup = archiveText(ferry);
  for (const [i, original] of ferry.turns.entries()) {
    const s = forkAt(ferry, original.id);
    assert.notEqual(s.id, ferry.id);
    assert.equal(s.parent, ferry.id);
    assert.equal(s.day, original.day);
    assert.equal(s.period, original.period);
    assert.equal(s.remote, original.remote);
    assert.equal(s.location, original.location);
    assert.equal(s.turns.length, i + 1);
    assert.equal(s.chapters.length, original.kind === 'resolve' ? 1 : 0);
    assert.ok(s.episodes.every((e) => e.day <= s.day && (!e.id.startsWith('self:') || e.day < s.day)));
    assert.ok(s.items.every((x) => s.turns.some((t) => x.id === t.id)));
    if (i < 10) assert.ok(!s.frames['place:石阶小巷']);
    if (i < 11) assert.doesNotMatch(JSON.stringify({ ...s, frames: {}, background: '' }), /鲸鱼怕痒/);
    const imported = restoreArchive(archiveText({ ...s, background: '', frames: {} }));
    assert.equal(lastTurn(imported).id, original.id);
  }
  assert.equal(archiveText(ferry), backup);
  assert.throws(() => forkAt(ferry, 'NO_SUCH_SCENE'));
});

test('an earlier agreement reopens before withdrawal and closes before a manual restoration, corrected names rewind too', async () => {
  const m = (n: number) =>
    fake((t) =>
      t.name === 'scene'
        ? {
            ...uniqueScene(n),
            anchors: ['纸船'],
            ...(n === 3 ? { replaces: '我同意《纸船》公开播出。' } : {}),
          }
        : undefined
    );
  const start = await play(fresh(), command('begin'), m(0));
  const personal = await play(start, command('talk', '我同意《纸船》公开播出。'), m(1));
  const rejected = await play(personal, command('talk', '我撤回《纸船》的公开授权。'), m(2));
  const next = await play(rejected, command('advance', '更正，《纸船》改成《木舟》。'), m(3));
  setAgreement(next.threads[0], lastTurn(next).id, 'open');
  const s = restoreArchive(archiveText(next));
  const original = forkAt(s, lastTurn(personal).id);
  const later = forkAt(s, lastTurn(rejected).id);
  assert.equal(original.threads[0].state, 'open');
  assert.equal(later.threads[0].state, 'cancelled');
  assert.ok(later.threads[0].resolution?.includes('撤回'));
  assert.equal(s.threads[0].state, 'open');
  assert.deepEqual(original.plan, personal.plan);
  assert.deepEqual(original.criterion, personal.criterion);
  assert.equal(original.score, personal.score);
  assert.doesNotMatch(JSON.stringify(original), /撤回|木舟/);
  assert.doesNotMatch(JSON.stringify(later), /木舟/);
  assert.ok(!later.episodes.some((e) => e.supersededBy));
  assert.doesNotThrow(() => restoreArchive(archiveText(later)));
});
