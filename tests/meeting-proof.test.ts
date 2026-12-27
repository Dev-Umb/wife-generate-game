import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, proposal, append } from './fixtures.ts';
import { command, lastTurn } from '../story/types.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { meetingOn } from '../story/meetings.ts';
import { createModel } from '../story/model.ts';
import { together, director, writer } from '../story/collaboration.ts';
import { sceneTask } from '../story/engine.ts';
import { observeDraft } from '../story/context.ts';
import { composeScene } from '../story/composition.ts';
import { rememberTurn } from '../story/memory.ts';

const invitation = '明天薄暮，前厅。我留个座给你，来不来？';
const assent = '说好了，我一定到。';
const valid = {
  proposer: 'character',
  day: '2',
  period: '薄暮',
  place: '前厅',
  offer: invitation,
  answer: assent,
};
async function act(meeting: unknown, words = assent, earlier = invitation, fromPlayer = false) {
  const s = fresh();
  append(s, command('begin'), proposal({ line: fromPlayer ? '来啦。' : earlier, item: '' }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  const c = command('talk', fromPlayer ? earlier : words);
  const calls: { model: string; prompt: string; instruction: string }[] = [];
  const m = createModel(together, async (body) => {
    const request = body as (typeof calls)[number];
    calls.push(request);
    return {
      result: JSON.stringify(
        request.model === writer
          ? {
              title: '天色',
              action: '她拎起空水壶。',
              line: fromPlayer ? words : '那就这么办。',
              mood: 'glad',
            }
          : { ...proposal({ item: '' }), meeting }
      ),
    };
  });
  const draft = await composeScene(observeDraft(), m, s, c, () => {}, sceneTask(s, c).task);
  append(s, c, { ...draft, change: '她拎起空水壶。', options: [] });
  s.episodes.push(rememberTurn(lastTurn(s)));
  return { s, calls };
}

test('the existing director pass can connect a split invitation and its answer using original quotes', async () => {
  const { s, calls } = await act(valid);
  assert.deepEqual(
    calls.map((c) => c.model),
    [writer, director]
  );
  assert.doesNotMatch(calls[0].instruction, /"meeting"/);
  assert.match(calls[1].instruction, /"meeting"/);
  assert.match(calls[1].prompt, /我留个座/);
  assert.doesNotMatch(calls[1].prompt, /失物招领处/);
  assert.equal(lastTurn(s).scene.meeting?.place, '前厅');
  const restored = restoreArchive(archiveText(s));
  assert.equal(meetingOn(restored, 2)?.place, '前厅');
  assert.equal(meetingOn(restored, 2)?.slot, 3);
  assert.equal(meetingOn(forkAt(restored, s.turns[0].id), 2), undefined);
  restored.episodes.find((e) => e.source.includes(s.turns[0].id))!.suppressed = true;
  assert.equal(meetingOn(restored, 2), undefined);
});
test('a player can also invite, and a stored proof is rechecked after loading', async () => {
  const { s } = await act({ ...valid, proposer: 'player' }, assent, invitation, true);
  assert.equal(meetingOn(s, 2)?.slot, 3);
  const loaded = restoreArchive(archiveText(s));
  lastTurn(loaded).scene.line = '不去。';
  assert.equal(meetingOn(loaded, 2), undefined);
});
test('invented quotes, wrong speakers, dates, slots and places never become plans', async () => {
  for (const overrides of [
    { offer: '明天薄暮在前厅等我。' },
    { answer: '我们说好了。' },
    { day: '3' },
    { period: '午后' },
    { place: '厨房' },
    { place: '秘密基地' },
    { proposer: 'player' },
    { offer: '前厅' },
  ]) {
    const { s } = await act({ ...valid, ...overrides });
    assert.equal(lastTurn(s).scene.meeting, undefined, JSON.stringify(overrides));
    assert.equal(meetingOn(s, 2), undefined);
  }
});
test('an excerpt cannot clip a refusal or condition into consent', async () => {
  for (const text of ['如果下班早，' + assent, '他说“' + assent + '”我不去。', '我一定到？我可没说过。']) {
    const { s } = await act({ ...valid, answer: '我一定到' }, text);
    assert.equal(lastTurn(s).scene.meeting, undefined);
    assert.equal(meetingOn(s, 2), undefined);
  }
});
test('no proposal or a malformed optional index falls back without paying for an extra generation', async () => {
  for (const raw of [null, undefined, '', 42, {}, [1]]) {
    const { s, calls } = await act(raw, '好啊。', '明天傍晚在前厅见面吗？');
    assert.equal(calls.length, 2);
    assert.equal(lastTurn(s).scene.meeting, undefined);
    assert.equal(meetingOn(s, 2)?.place, '前厅');
  }
});
