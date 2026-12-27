import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, fake, append, proposal, uniqueScene, chapter } from './fixtures.ts';
import { command, lastTurn, type Save } from '../story/types.ts';
import { canon, conclude } from '../story/director.ts';
import { chapterSources, rememberTurn } from '../story/memory.ts';
import { agencyContext } from '../story/arc.ts';
import { play } from '../story/engine.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';

const first = '你在前厅等就好，别进后台。';
const warmer = '以后你来，敲两下就进来。';
const colder = '钥匙还我吧，今后你不用再来接我了。';
function run(achieved: boolean) {
  const s = fresh();
  for (let n = 1; n <= 7; n++) {
    s.day = n;
    const action = n === 5 && achieved ? '她独自唱完了整场戏。' : '光从百叶窗下漏进来。';
    append(
      s,
      command(n === 1 ? 'begin' : 'advance'),
      proposal({
        line: n === 1 ? first : n === 6 ? (achieved ? colder : warmer) : '灯亮了。',
        action,
        item: '',
        goalStatus: n === 5 && achieved ? 'achieved' : 'open',
        goalProof: n === 5 && achieved ? action : '',
        bond: n === 6 ? (achieved ? 'apart' : 'closer') : 'steady',
      })
    );
    s.episodes.push(rememberTurn(lastTurn(s)));
  }
  append(
    s,
    command('resolve'),
    proposal({ action: '幕后最后一盏灯熄灭了。', line: '晚安。', item: '', goalStatus: 'open' })
  );
  s.episodes.push(rememberTurn(lastTurn(s)));
  return s;
}
async function ending(s: Save) {
  const m = fake((t) => (t.name === 'chapter' ? { ...chapter, bond: { first: '1', last: '2' } } : undefined));
  const ch = await conclude(m, s);
  assert.match(JSON.stringify(m.requests.find((t) => t.name === 'chapter')!.fields), /"bond"/);
  return ch;
}
test('a fulfilled wish can end with distance and an unfinished one with closeness', async () => {
  for (const achieved of [true, false]) {
    const s = run(achieved);
    const ch = await ending(s);
    assert.deepEqual(ch.bond?.source, [s.turns[0].id, s.turns[5].id]);
    assert.ok(ch.bond!.text.includes(first) && ch.bond!.text.includes(achieved ? colder : warmer));
    assert.doesNotMatch(ch.bond!.text, /好感|分数|爱上|喜欢上/);
    s.chapters.push(ch);
    const restored = restoreArchive(archiveText(s));
    assert.equal(chapterSources(restored, restored.chapters[0]).bond?.text, ch.bond!.text);
    assert.ok(publicTranscript(restored).includes('我们之间'));
    assert.equal(forkAt(restored, s.turns[5].id).chapters.length, 0);
    const m = fake((t) => (t.name === 'scene' ? uniqueScene(8) : undefined));
    const next = await play(restored, command('continue'), m);
    assert.ok(JSON.stringify(m.requests.find((t) => t.name === 'scene')!.data).includes(ch.bond!.text));
    assert.ok(JSON.stringify(canon(next)).includes(ch.bond!.text));
    assert.ok(JSON.stringify(agencyContext(next, command('continue'))).includes(ch.bond!.text));
  }
});
test('muting either side removes the comparison from replay, export and tomorrow’s prompts', async () => {
  const s = run(false);
  const ch = await ending(s);
  s.chapters.push(ch);
  for (const id of ch.bond!.source) {
    const e = s.episodes.find((e) => e.source.includes(id))!;
    e.suppressed = true;
    assert.equal(chapterSources(s, ch).bond, undefined);
    assert.ok(!publicTranscript(s).includes('我们之间'));
    assert.ok(!JSON.stringify(canon(s)).includes(ch.bond!.text));
    e.suppressed = false;
  }
});
test('a forged, non-existent, hidden or out-of-order relationship source cannot speak for the player', async () => {
  const s = run(false);
  const ch = await ending(s);
  s.chapters.push(ch);
  const saved = structuredClone(ch.bond!);
  ch.bond!.text = '玩家爱上了未央。';
  assert.equal(chapterSources(s, ch).bond, undefined);
  assert.throws(() => restoreArchive(archiveText(s)));
  for (const source of [
    ['missing'],
    [...saved.source].reverse(),
    [s.turns[3].id, ...saved.source.slice(1)],
  ]) {
    ch.bond = { ...saved, source };
    assert.equal(chapterSources(s, ch).bond, undefined);
    assert.throws(() => restoreArchive(archiveText(s)));
  }
  delete ch.bond;
  assert.ok(restoreArchive(archiveText(s)));
});
test('no public relationship evidence leaves the book unlabelled', async () => {
  const s = run(false);
  s.turns[0].scene.line = '灯亮了。';
  s.turns[5].remote = true;
  s.turns[5].scene.action = warmer;
  s.turns[5].scene.line = '';
  const m = fake((t) => (t.name === 'chapter' ? { ...chapter, bond: { first: '1', last: '2' } } : undefined));
  assert.equal((await conclude(m, s)).bond, undefined);
  assert.doesNotMatch(JSON.stringify(m.requests), /敲两下/);
});
