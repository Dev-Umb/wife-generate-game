import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { readPath } from '../services/readingPaths.ts';
import { sharedQuote } from '../story/memory.ts';
import { forkAt } from '../services/novelStore.ts';

const recording = (path = '') =>
  readFileSync(new URL(`../docs/playthrough/yuzu${path}.afterseven.json`, import.meta.url), 'utf8');
const main = restoreArchive(recording());
const labels = { question: 'choose', original: 'A', alternate: 'B' };

test('the playable recording has a closed week, working art assets and an exportable model', () => {
  assert.deepEqual([...new Set(main.turns.map((t) => t.day))], [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(main.turns.length, 27);
  assert.equal(main.turns.at(-1)?.kind, 'resolve');
  assert.equal(main.chapters.length, 1);
  assert.ok(main.edition?.map && main.edition.prologue && main.puppet);
  assert.equal(main.edition.objects?.length, main.edition.atlas.spots.length);
  assert.ok(main.frames[main.turns[2].id]);
  const files = unzipSync(Buffer.from(main.puppet.bundle, 'base64'));
  assert.equal(Buffer.from(files['character.moc3']).toString('ascii', 0, 4), 'MOC3');
  assert.equal(
    Object.keys(files).filter((k) => k.startsWith('parts/') && k.endsWith('.png')).length,
    main.puppet.layers
  );
  const model = JSON.parse(Buffer.from(files['character.model3.json']).toString());
  assert.ok(files[model.FileReferences.Moc]);
  for (const texture of model.FileReferences.Textures) assert.ok(files[texture]);
});
test('each alternate recording starts at the last shared scene and can be continued without the original future', () => {
  for (const [name, index] of [
    ['-station', 8],
    ['-music', 16],
    ['-then', 25],
  ] as const) {
    const { from, book } = readPath(main, recording(name), labels);
    assert.equal(from, main.turns[index - 1].id);
    const fork = restoreArchive(archiveText(forkAt(book, book.turns[index].id)));
    const t = fork.turns.at(-1)!;
    assert.equal(fork.turns.length, index + 1);
    assert.equal(fork.chapters.length, 0);
    assert.notEqual(t.id, main.turns[index].id);
    assert.equal(sharedQuote(fork, main.turns[index].id), undefined);
    assert.ok(fork.puppet && fork.frames[main.turns[2].id]);
    if (name === '-music') assert.equal(t.scene.guest?.name, '小顾');
    if (name === '-then') {
      assert.equal(t.replyTo, fork.turns[0].id);
      assert.match(sharedQuote(fork, t.replyTo!)!.original!, /柚子/);
      assert.match(t.scene.line, /柚子/);
      assert.equal(t.location, main.turns[index - 1].location);
    }
  }
});
test('matching identifiers alone cannot conceal changes to an earlier conversation', () => {
  const other = JSON.parse(recording('-music'));
  other.turns[2].scene.line = '重写过去的一句话';
  assert.throws(() => readPath(main, JSON.stringify(other), labels), /不匹配/);
});
