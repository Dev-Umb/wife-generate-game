import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt, playerNote } from '../services/novelStore.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { availableMemories, recall, visibleTurns } from '../story/memory.ts';
import { play } from '../story/engine.ts';
import { command } from '../story/types.ts';
import { fake, fresh, uniqueScene } from './fixtures.ts';
import { artist, expressionFor } from '../services/illustration.ts';

test('portable backups include images, original text and private notes, exclude connection settings and restore into a separate book', async () => {
  const s = await play(fresh(), command('begin'), fake());
  s.episodes.push({
    id: 'paper',
    owner: 'player',
    title: 'private',
    day: 1,
    cues: [],
    source: [],
    body: '只有我知道',
  });
  s.portrait = 'data:image/png;base64,YWJjZA==';
  s.faces = { shy: s.portrait, glad: '' };
  s.background = '/art/twilight.png';
  const raw = archiveText(
    Object.assign(s, { apiKey: 'not-for-export', settings: { token: 'not-for-export' } })
  );
  assert.ok(!raw.includes('not-for-export'));
  const opened = restoreArchive(raw);
  assert.notEqual(opened.id, s.id);
  assert.equal(opened.parent, s.id);
  assert.equal(opened.revision, 0);
  assert.equal(opened.portrait, s.portrait);
  assert.deepEqual(opened.episodes, s.episodes);
  assert.deepEqual(opened.faces, s.faces);
  assert.deepEqual(opened.turns, s.turns);
  const next = await play(
    opened,
    command('talk', '观众已经入场了。'),
    fake((t) => (t.name === 'scene' ? uniqueScene(3) : undefined))
  );
  assert.equal(next.turns.length, 2);
  assert.equal(s.turns.length, 1);
});
test('invalid backup or embedded external content cannot overwrite or trigger external image loads', async () => {
  const s = await play(fresh(), command('begin'), fake());
  const check = (changes: object) =>
    assert.throws(() => restoreArchive(JSON.stringify({ ...s, ...changes })), /不完整/);
  assert.throws(() => restoreArchive('no'), /不完整/);
  check({ version: 2 });
  check({ day: 3 });
  check({ chapters: [{}] });
  check({ turns: [s.turns[0], s.turns[0]] });
  check({ portrait: 'https://external.invalid/a.png' });
  check({ faces: { shy: 'https://external.invalid/a.png' } });
  check({ frames: { malicious: 'data:image/svg+xml;base64,PHN2Zz4=' } });
  check({ episodes: [{ ...s.episodes[1], source: ['not-mine'] }] });
  check({ turns: [{ ...s.turns[0], kind: 'continue' }] });
});
test('expressions are scoped to a portrait and never bleed onto a custom character', () => {
  assert.equal(expressionFor(artist, undefined, 'glad'), '/art/artist-glad.png');
  assert.equal(expressionFor(artist, { glad: '' }, 'glad'), artist);
  assert.equal(expressionFor('my-portrait', undefined, 'glad'), 'my-portrait');
  assert.equal(expressionFor('my-portrait', { shy: 'from-sketchbook' }, 'shy'), 'from-sketchbook');
  assert.equal(expressionFor('my-portrait', { shy: 'from-sketchbook' }, 'calm'), 'my-portrait');
});
test('an opening note stays in the notebook through a fork, never in either transcript or recall', async () => {
  const s = await play(fresh(), command('begin'), fake());
  const body = '锈花怀表每天慢七分钟。CLOVER-927';
  s.episodes.push(playerNote(s, body));
  const actor = fake((t) => (t.name === 'scene' ? uniqueScene(3) : undefined));
  const next = await play(restoreArchive(archiveText(s)), command('talk', '我带了一块怀表。'), actor);
  const beforeReveal = forkAt(next, next.turns[0].id);
  assert.equal(beforeReveal.episodes.filter((e) => e.owner === 'player' && e.body === body).length, 1);
  assert.equal(visibleTurns(beforeReveal).length, 1);
  assert.doesNotMatch(JSON.stringify(actor.requests), /CLOVER-927|慢七分钟/);
  assert.doesNotMatch(publicTranscript(next), /CLOVER-927|慢七分钟/);
  assert.doesNotMatch(publicTranscript(next, true), /CLOVER-927|慢七分钟/);
  assert.doesNotMatch(JSON.stringify(availableMemories(beforeReveal).entries), /CLOVER-927|慢七分钟/);
  assert.doesNotMatch(JSON.stringify(recall(next, body, [])), /CLOVER-927|慢七分钟/);
});
