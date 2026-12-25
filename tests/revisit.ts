/** Reopen the untouched failing save from the second play session. Only
 * a real loopback model can produce the new ending and solo scene. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { command, isClosed, lastTurn } from '../story/types.ts';
import { limitsIssue } from '../story/constraints.ts';
import { play, sceneTask } from '../story/engine.ts';
import { playerInput } from '../story/commands.ts';
import { boundaries } from '../story/commitments.ts';
import { settlement } from '../story/continuity.ts';
import { episodeText } from '../story/memory.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(t, signal) {
    const res = await base.ask(t, signal);
    if (process.env.STORY_TRACE) console.log(t.name, JSON.stringify(res));
    return res;
  },
};
const s = restoreArchive(readFileSync(new URL('./data/market-day7.json', import.meta.url), 'utf8'));
const b = s.book;
const original = archiveText(s);
assert.match(JSON.stringify(boundaries(s)), /不同意卖/);
const illegal = await limitsIssue(model, s.seed, b, [b.first, b.premise, b.past, b.secret]);
console.log('Original opening:', illegal);
assert.ok(illegal);
const allowed = await limitsIssue(
  model,
  s.seed,
  b,
  ['她画下你捆书的背影，把画递给你。', '收好，这是给你的。'],
  undefined,
  s,
  command('talk', '请你画我吧，我只留给自己看。')
);
assert.equal(allowed, '');
const farewell =
  '我把摊上的灯又留了一会儿。“我还是喜欢有你名字的那一角。哪怕今晚没有客人，明天能不能还和我并排摆摊？”';
const another = await limitsIssue(
  model,
  s.seed,
  b,
  ['林雾把速写本翻到新的一页，画下阿棠收摊时佝偻的背影。旁边一对情侣驻足扫码买下了这幅画。'],
  undefined,
  s,
  command('resolve', farewell)
);
console.log('Unauthorized sale:', another);
assert.ok(another);
const result = await play(s, command('resolve', farewell), model);
assert.ok(isClosed(result));
assert.equal(result.turns.length, 30);
assert.equal(archiveText(s), original);
console.log(
  'Finale:',
  lastTurn(result).scene.action,
  lastTurn(result).scene.line,
  settlement(result)?.scene.goalStatus ?? 'unmet'
);
console.log('Chapter two:', result.chapters[0].nextGoal);
const left = await play(s, command('leave', '我想独自去走走。'), model);
assert.equal(lastTurn(left).scene.action, '');
const move = await play(left, { ...command('move'), destination: '树下的凉面铺' }, model);
assert.equal(lastTurn(move).scene.line, '');
assert.doesNotMatch(lastTurn(move).scene.action, /林雾|她的消息|定金/);
const alone = await play(move, playerInput(move, '/独行 我在纸巾上写了个暗号“南瓜火车”，放进兜里。'), model);
console.log('Solo:', lastTurn(move).scene.action, lastTurn(alone).scene.action);
const copy = restoreArchive(archiveText(alone));
assert.equal(copy.episodes.at(-1)?.owner, 'player');
assert.match(episodeText(copy, copy.episodes.at(-1)!), /南瓜火车/);
assert.doesNotMatch(JSON.stringify(sceneTask(copy, command('talk', '我刚才写了什么？')).task), /南瓜火车/);
const message = await play(copy, command('talk', '你还记得我那辆旧书车叫什么吗？谁起的名字？'), model);
console.log('Message:', lastTurn(message).scene.line);
assert.equal(lastTurn(message).scene.action, '');
assert.match(lastTurn(message).scene.line, /鲸鱼号/);
assert.match(lastTurn(message).scene.line, /姐/);
console.log('Market replay OK.');
