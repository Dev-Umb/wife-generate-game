import { backdrop, placeKey, placeFrames } from '../services/backdrop.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { through } from './cinema-session.ts';
import { forkAt } from '../services/novelStore.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { lastTurn } from '../story/types.ts';

test('a fork keeps every known time at a visited place, including the legacy key, but no later location', () => {
  const s = through(29);
  s.frames['place:夜市@清晨'] = '/art/twilight.png';
  s.frames['place:夜市@夜晚'] = s.frames['place:夜市'];
  s.frames['place:许汐家的窗下@午后'] = '/art/twilight.png';
  const t = s.turns[19];
  const branch = forkAt(s, t.id);
  assert.equal(branch.frames['place:夜市@清晨'], '/art/twilight.png');
  assert.ok(branch.frames['place:夜市@夜晚']);
  assert.ok(branch.frames['place:夜市']);
  assert.equal(branch.frames['place:许汐家的窗下@午后'], undefined);
  const restored = restoreArchive(archiveText(branch));
  assert.equal(restored.frames['place:夜市@夜晚'].length, branch.frames['place:夜市'].length);
  assert.equal(lastTurn(restored).id, t.id);
});
test('exact, legacy, closest period and general backgrounds resolve deterministically', () => {
  const name = '旧城@港口';
  const s = {
    background: 'default',
    frames: {
      [placeKey(name, 3)]: 'dusk',
      [placeKey(name, 0)]: 'dawn',
      [placeKey(name)]: 'older',
      [placeKey(name + '二号', 5)]: 'other',
    },
  };
  assert.equal(placeKey(name, 0), 'place:旧城@港口@清晨');
  assert.equal(backdrop(s, name, 0).image, 'dawn');
  assert.equal(backdrop(s, name, 3).image, 'dusk');
  assert.equal(backdrop(s, name, 3).brightness, undefined);
  assert.deepEqual(backdrop(s, name, 2), { image: 'older', source: 'legacy' });
  assert.equal(backdrop(s, '港口', 2).image, 'default');
  const reused = placeFrames(s.frames, [name, '山门']);
  assert.deepEqual(Object.values(reused).sort(), ['dawn', 'dusk', 'older']);
  delete s.frames[placeKey(name)];
  assert.equal(backdrop(s, name, 1).image, 'dawn');
  assert.equal(backdrop(s, name, 5).image, 'dusk');
  assert.ok(backdrop(s, name, 5).brightness! < 1);
  assert.ok(backdrop(s, name, 1).brightness! > 1);
  assert.equal(backdrop(s, '夜市', 5).brightness, undefined);
});
