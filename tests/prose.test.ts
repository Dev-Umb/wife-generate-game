import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneTask, play } from '../story/engine.ts';
import { DraftChecks } from '../story/revision.ts';
import { continuityIssue } from '../story/continuity.ts';
import { command, lastTurn } from '../story/types.ts';
import { fresh, append, proposal, fake } from './fixtures.ts';
import { frame, replay } from './cinema-session.ts';

test('small talk can breathe, including a reply with no gesture', async () => {
  const s = fresh();
  append(s, command('begin'), proposal({ item: '' }));
  const c = command('talk', '今天过得真快。');
  const { task } = sceneTask(s, c);
  assert.match(String(task.fields.line), /8至30字/);
  assert.match(task.instruction, /一句话只推进一件事/);
  assert.match(String(task.fields.action), /留空/);
  const next = await play(
    s,
    c,
    fake((t) =>
      t.name === 'scene' ? proposal({ action: '', line: '明天我想请半天假。', item: '' }) : undefined
    )
  );
  assert.equal(lastTurn(next).scene.action, '');
  assert.equal(lastTurn(next).scene.line, '明天我想请半天假。');
});

test('questions, invitations and decisions may take two or three sentences without padding', () => {
  for (const n of [14, 20, 27, 30]) {
    const { s, choice } = replay(n);
    const task = sceneTask(s, choice).task;
    assert.match(String(task.fields.line), /两三句.*70字/, 'cinema ' + n);
    assert.doesNotMatch(String(task.fields.action), /20至45字/);
  }
  const s = fresh();
  s.remote = true;
  assert.match(String(sceneTask(s, command('talk', '你愿意跟我一起去吗')).task.fields.line), /70字/);
  assert.match(String(sceneTask(s, command('talk', '晚安。')).task.fields.line), /8至30字/);
});

function gestures(n: number, action = frame(n).scene.action) {
  const { s, choice } = replay(n);
  const checks = new DraftChecks();
  continuityIssue({ ...frame(n).scene, action }, s, choice, false, checks);
  return checks.findings.filter((f) => f.rule === 'pause');
}

test('the cinema stop-and-pause variants are the same soft note, including six scenes apart', () => {
  for (const n of [6, 20, 30])
    assert.deepEqual(
      gestures(n).map((f) => f.level),
      ['soft'],
      'cinema ' + n
    );
  for (const action of [
    '公交车刚好在街角停住。',
    '许汐没有停下脚步。',
    '许汐没停住，冲进雨里。',
    '雨停了两秒。',
  ])
    assert.deepEqual(gestures(20, action), []);
});
test('a new encounter after a wish has its own referent and does not replay the finished one', () => {
  const { s, choice } = replay(12);
  s.day++;
  s.location = frame(12).location;
  const plan = sceneTask(s, choice).task;
  assert.match(String(plan.instruction), /另一次|另一件/);
  assert.doesNotMatch(JSON.stringify(plan.data), /跟林姐换了天学车假/);
});
