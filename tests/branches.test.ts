import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { command, lastTurn } from '../story/types.ts';
import { fake, fresh, uniqueScene } from './fixtures.ts';
import { ferry } from './ferry-session.ts';
import { play } from '../story/engine.ts';
import { setAgreement } from '../story/commitments.ts';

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
