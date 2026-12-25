/** Real model replays from the fourth reader session. */
import assert from 'node:assert/strict';
import { play } from '../story/engine.ts';
import { command, lastTurn, type Command, type Save } from '../story/types.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { at, cloud } from './cloud-session.ts';
import { excludedTopic } from '../story/constraints.ts';
import { publicTranscript } from '../novel/Journal.tsx';
import { reflect } from '../story/director.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(task, signal) {
    const data = task.data as Record<string, unknown>;
    if (process.env.STORY_TRACE && (data.草稿作废原因 || data.改稿要求))
      console.log('revision', data.草稿作废原因 || data.改稿要求);
    const response = await base.ask(task, signal);
    if (process.env.STORY_TRACE) console.log(task.name, JSON.stringify(response));
    return response;
  },
};
async function go(s: Save, c: Command) {
  const start = Date.now();
  const result = await play(s, c, model);
  const { scene, day, location, attempts } = lastTurn(result);
  console.log(
    'D' + day,
    location,
    ((Date.now() - start) / 1000).toFixed(1) + 's',
    attempts,
    scene.action,
    scene.line,
    scene.options
  );
  return result;
}

const replay = (i: number) => go(at(i), command(cloud.turns[i].kind, cloud.turns[i].text));
const groups = process.argv.slice(2);
const run = (x: string) => !groups.length || groups.includes(x);
if (run('memory')) {
  const t = lastTurn(await replay(13));
  assert.match(t.scene.line, /跑垒员/);
  assert.match(t.scene.line, /你[的家]?妹/);
  assert.doesNotMatch(t.scene.options.join(' '), /你[的家]?妹/);
}
if (run('act')) {
  await go(at(26), command('act'));
}
if (run('advance')) {
  const changed = await replay(22);
  assert.equal(changed.location, '邮局露台');
  assert.equal(changed.period, 2);
  assert.doesNotMatch(lastTurn(changed).scene.line, /招牌|栗子|烤焦/);
}
if (run('end')) await replay(28);
if (run('constraints')) {
  const t = lastTurn(await replay(3));
  assert.equal(
    excludedTopic(cloud.seed.limits, [t.scene.action, t.scene.line, ...t.scene.options].join(' ')),
    ''
  );
  const m = lastTurn(await replay(4));
  assert.equal(m.location, '老球场');
  assert.equal(m.period, 0);
  assert.ok(m.remote);
  const own = await replay(10);
  assert.ok(own.remote);
  assert.ok(!lastTurn(own).scene.line);
  assert.doesNotMatch(publicTranscript(own), /我也害怕明年/);
}
if (run('roles')) await replay(19);
if (run('life')) {
  const diaries = [];
  for (const i of [4, 7, 11, 17, 22, 27]) {
    const s = at(i);
    s.episodes = s.episodes.filter((e) => e.owner !== 'character' || e.day === 0);
    s.episodes.push(...diaries);
    const e = await reflect(model, s);
    assert.ok(e.personal && e.index, 'a real diary was not available for this sample');
    diaries.push({
      owner: 'character' as const,
      day: s.day,
      id: 'self:' + s.day,
      cues: e.keys,
      title: e.index,
      body: e.personal,
      source: [],
    });
    console.log('private', s.day, e.index, e.intent);
  }
  assert.equal(new Set(diaries.map((d) => d.title)).size, 6);
}
