/** A real contradiction slipped through in a generated seven-day story.
 * Re-use the original words to distinguish a loss from remembering it. */
import assert from 'node:assert/strict';
import { command } from '../story/types.ts';
import { createModel, localDefaults } from '../story/model.ts';
import { objectIssue } from '../story/objects.ts';
import { append, fresh, proposal } from './fixtures.ts';

const base = createModel(localDefaults);
const model: typeof base = {
  label: base.label,
  async ask(task, signal) {
    const response = await base.ask(task, signal);
    if (process.env.STORY_TRACE) console.log(task.name, JSON.stringify(response));
    return response;
  },
};
const s = fresh();
s.seed.player = '陆一';
s.book.name = '千粒';
s.location = '地下便利店';
s.day = 6;
append(
  s,
  command('advance'),
  proposal({
    action: '千粒将那张印着旧日期的废票根投入角落的红色垃圾篓，纸页落下的声音在空旷的便利店里显得格外清脆。',
    line: '既然她不想见，这张票根留着也是占地方，不如扔了清净。',
  })
);
async function check(action: string, line: string) {
  const issue = await objectIssue(model, s, command('act'), proposal({ action, line }));
  console.log(action, line, issue);
  return issue;
}
const letter = '我把那张作废的票根塞进信封，算是赔罪礼。';
const office = '她转过身来。';
assert.ok(await check(office, letter));
assert.ok(await check('千粒把票根夹进那本摔跤杂志，合上了书。', '下回一起看吧。'));
assert.equal(await check(office, '刚才扔掉的票根，我有点舍不得。'), '');
assert.equal(await check('她把新买的另一张门票塞进手袋。', '这次不留票根了。'), '');
append(
  s,
  command('talk', '我把刚才那张票根从垃圾篓里捡回来，擦干净还给千粒。'),
  proposal({ action: '千粒把它接了过来。', line: '' })
);
assert.equal(await check(office, letter), '');
console.log('A discarded object can be remembered and retrieved but cannot reappear on its own.');
