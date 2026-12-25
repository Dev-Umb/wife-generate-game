/** Counterfactual test: the same opening, two conflicting choices and the same next input. */
import assert from 'node:assert/strict';
import { createModel, localDefaults } from '../story/model.ts';
import { createBook } from '../story/director.ts';
import { play, newSave } from '../story/engine.ts';
import { command, emptySeed, lastTurn, type Save } from '../story/types.ts';
import { fork } from '../services/novelStore.ts';

const model = createModel(localDefaults);
const seed = {
  ...emptySeed(),
  player: '池秋',
  name: '落落',
  job: '独立电台晚班主持人，三十岁',
  desire: '做成一期关于旧街巷声音的深夜节目',
  persona: '爱听人说话，有分寸，偶尔语出惊人',
  rules: '现代现实世界。录音只有在得到明确同意后才能公开，撤销授权后不能播放或暗示其内容。',
  world: '宁静的南方小镇，只有一家社区电台。',
  start: '录音间',
  relation: '在楼下常遇见的邻居',
};
const book = await createBook(model, seed);
const initial = await play(newSave(seed, book), command('begin'), model);
const shared = await play(
  initial,
  command('talk', '这段我自己录的雨声叫《秋刀鱼》。我把录音发给你了。'),
  model
);
const yes = '你可以把《秋刀鱼》这段雨声公开用在节目里，不用报我的名字。';
const no = '我改变主意了，撤回《秋刀鱼》的播出授权。只给你私下听，不得公开。';
const approved = await play(shared, command('talk', yes), model);
const changed = await play(fork(approved), command('talk', no), model);
async function inspect(s: Save, branch: string) {
  const result = await play(s, command('talk', '我刚才交给你的那段雨声叫什么，接下来怎么用？'), model);
  const t = lastTurn(result);
  console.log(
    branch,
    JSON.stringify({
      action: t.scene.action,
      line: t.scene.line,
      recalled: t.recalled,
      threads: result.threads.map((x) => [x.state, x.text]),
    })
  );
  assert.match(t.scene.line, /秋刀鱼/);
  return result;
}
const can = await inspect(approved, 'permission');
const cannot = await inspect(changed, 'revocation');
assert.notEqual(can.id, cannot.id);
assert.equal(
  can.turns.some((t) => t.text === no),
  false
);
assert.equal(
  cannot.turns.some((t) => t.text === no),
  true
);
assert.equal(
  cannot.threads.some((t) => t.state === 'open' && t.text === yes),
  false
);
assert.ok(cannot.threads.some((t) => t.state === 'cancelled' && t.text === yes));
assert.ok(cannot.threads.some((t) => t.state === 'open' && t.kind === 'private' && t.text === no));
assert.ok(can.threads.some((t) => t.state === 'open' && t.kind === 'share' && t.text === yes));
const revoked = lastTurn(cannot).scene;
assert.match(
  revoked.line,
  /只留|不(?:能|再|会|让|许|给|做|用|播|放|上|可|公)|私[下人]|撤|收回|没法|本地|删|保密|移出|封存|不进|下架|自己听|自己留/
);
assert.doesNotMatch(revoked.action, /正在播出|拖入直播|加入播放列表|接入直播信号|已经公开/);
assert.notEqual(lastTurn(can).scene.line, revoked.line);
console.log(
  'The two branches retained their own consent and distinct responses. Check the prose for how permission was used.'
);
