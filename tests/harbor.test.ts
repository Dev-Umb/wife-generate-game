import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { upcomingMeetings, missedMeeting, absenceContext } from '../story/meetings.ts';
import { currentConflict } from '../story/nextChapter.ts';
import { agreements, agreementTimeline } from '../story/timeline.ts';
import {
  replaySources,
  settlement,
  visibleTurns,
  chapterSources,
  availableMemories,
} from '../story/memory.ts';

const sample = (file: string) =>
  readFileSync(new URL('../docs/review/long-legged-fish' + file, import.meta.url), 'utf8');
const first = () => restoreArchive(sample('.afterseven.json'));
const revisited = () => restoreArchive(sample('-sequel.afterseven.json'));

test('the week rolls over without silently cancelling a boundary or treating past promises as errands', () => {
  const s = revisited();
  const view = (game: typeof s, words: string) =>
    agreementTimeline(game).find((r) => r.thread.text.includes(words))!;
  const previous = forkAt(s, s.turns[16].id);
  assert.equal(view(previous, '换我唱').status, 'open');
  assert.equal(view(previous, '下次换我请').status, 'open');
  const sung = view(s, '换我唱');
  assert.equal(sung.status, 'past');
  assert.equal(sung.thread.state, 'open');
  assert.equal(view(s, '下次换我请').status, 'history');
  assert.equal(view(s, '别告诉老孔').status, 'open');
  const prompt = agreements(s).join('');
  assert.doesNotMatch(prompt, /换我唱/);
  assert.match(prompt, /下次换我请。」。先核对后续/);
  assert.match(prompt, /别告诉老孔/);
  s.episodes.find((e) => e.id === 'scene:' + sung.thread.source)!.suppressed = true;
  assert.equal(view(s, '换我唱').status, 'muted');
  sung.thread.state = 'resolved';
  assert.equal(view(s, '换我唱').status, 'resolved');
});

test('the second date belongs to a third person and the private night belongs to the player', () => {
  const s = first();
  const early = forkAt(s, s.turns[3].id);
  assert.deepEqual(
    upcomingMeetings(early).map((m) => [m.day, m.time, m.place]),
    [[3, '晚七点', '旧灯塔栈桥']]
  );
  const apart = forkAt(s, s.turns[5].id);
  assert.equal(missedMeeting(apart, 3)?.source, s.turns[3].id);
  assert.doesNotMatch(JSON.stringify(absenceContext(apart, '昨天')), /船坞|纽扣|老孔/);
  assert.match(apart.turns[4].text, /紫色纽扣/);
  assert.ok(!visibleTurns(apart).some((t) => t.id === s.turns[4].id));
  assert.doesNotMatch(JSON.stringify(availableMemories(apart).entries), /紫色纽扣/);
  assert.ok(apart.episodes.some((e) => e.owner === 'character' && e.day === 3 && e.body?.includes('桃')));
  assert.doesNotMatch(publicTranscript(apart), /桃核|紫色纽扣/);
  assert.match(publicTranscript(apart, true), /紫色纽扣/);
  assert.equal(publicTranscript(s), sample('.txt'));
});

test('the day-six reply points to day one, while its rejected sibling is absent', () => {
  const s = first();
  const t = s.turns[14];
  assert.deepEqual(
    replaySources(s)(t).map((x) => x.source),
    [[s.turns[1].id]]
  );
  assert.match(t.scene.line, /半截绿线/);
  assert.match(t.scene.action, /点点头/);
  assert.doesNotMatch(JSON.stringify(t.scene), /晕船/);
  assert.doesNotMatch(archiveText(s), /绿线与晕船秘密/);
  assert.equal(s.turns[12].scene.guest?.name, '老孔');
  assert.ok(!s.turns[8].text);
  s.episodes.find((e) => e.id === 'scene:' + s.turns[1].id)!.suppressed = true;
  assert.deepEqual(replaySources(s)(t), []);
});

test('two actual openings preserve eighteen identical scenes and independently verifiable stakes', () => {
  const a = first(),
    b = revisited();
  assert.deepEqual(a.turns.slice(0, -1), b.turns.slice(0, -1));
  assert.deepEqual(a.chapters[0].bond, b.chapters[0].bond);
  assert.equal(settlement(a)?.day, 8);
  assert.equal(settlement(b), undefined);
  assert.match(b.criterion!.necessary, /旧物/);
  assert.equal(b.day, 8);
  assert.equal(b.turns.length, 19);
  const ch = b.chapters[0];
  assert.deepEqual(chapterSources(b, ch).bond?.source, [b.turns[6].id, b.turns[17].id]);
  assert.equal(ch.conflictSource?.id, b.turns[17].id);
  assert.equal(b.plan.friction, currentConflict(b));
  assert.ok(currentConflict(b));
  assert.equal(settlement(forkAt(b, b.turns[17].id))?.day, 2);
  b.episodes.find((e) => e.id === 'scene:' + b.turns[17].id)!.suppressed = true;
  assert.equal(currentConflict(b), '');
  assert.equal(chapterSources(b, ch).bond, undefined);
});
