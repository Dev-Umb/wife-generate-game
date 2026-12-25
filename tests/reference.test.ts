import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';
import { play } from '../story/engine.ts';
import { addressedMessages, parting, leftScene } from '../story/commands.ts';
import { referenceIssue } from '../story/reference.ts';
import { command } from '../story/types.ts';
import { recallLine, type Testimony } from '../story/testimony.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';

test('a choice of address governs new narration and travels with the book, never editing old dialogue', async () => {
  const s = fresh();
  s.seed.reference = '他';
  s.book.past = '母亲说过「她要上台」。';
  let calls = 0;
  const model = fake((t) =>
    t.name === 'scene'
      ? proposal({
          action: (++calls === 1 ? '她' : '他') + '捧起花束，递给你一枚银色纽扣。',
          line: '我妈说她来不了。',
        })
      : undefined
  );
  const result = await play(s, command('begin'), model);
  assert.equal(calls, 2);
  assert.equal(result.turns.length, 1);
  assert.match(result.turns[0].scene.action, /^他/);
  assert.equal(result.turns[0].scene.line, '我妈说她来不了。');
  assert.ok(model.requests.every((t) => t.instruction.includes('使用「他」或姓名')));
  const restored = restoreArchive(archiveText(result));
  assert.equal(restored.book.past, s.book.past);
  assert.equal(restored.seed.reference, '他');
  assert.equal(forkAt(restored, restored.turns[0].id).seed.reference, '他');
  result.seed.reference = '姓名';
  assert.equal(restoreArchive(archiveText(result)).seed.reference, '姓名');
  delete result.seed.reference;
  assert.equal(restoreArchive(archiveText(result)).seed.reference, undefined);
});
test('wrong pronouns for cast members cannot trigger a departure or send the companion someone else’s message', () => {
  const s = fresh();
  s.seed.reference = '他';
  const talk = (text: string) => command('talk', text);
  assert.equal(referenceIssue(s, talk('我朝小郑打招呼。'), '她笑着跑来。'), '');
  assert.equal(referenceIssue(s, talk('早。'), '他的母亲拉上门。'), '');
  assert.ok(referenceIssue(s, talk('早。'), '她正推开门。'));
  assert.equal(addressedMessages(s, talk('我给她发消息「在侧门见。」'))?.delivered, undefined);
  assert.equal(addressedMessages(s, talk('我给他发消息「在侧门见。」'))?.delivered, '在侧门见。');
  assert.equal(parting(s, talk('我跟他告别。')), true);
  assert.equal(parting(s, talk('我跟她告别。')), false);
  assert.equal(parting(s, talk('我向未央道了别。')), true);
  append(s, talk('再见。'), proposal({ action: '她转身离开了。' }));
  assert.equal(leftScene(s, s.turns[0]), false);
  s.seed.reference = '它';
  assert.equal(addressedMessages(s, talk('我给它发消息「欢迎回来。」'))?.delivered, '欢迎回来。');
  assert.equal(parting(s, talk('我和它说了再见。')), true);
  s.seed.reference = '姓名';
  assert.ok(referenceIssue(s, talk('好。'), '他看了看台历。'));
  assert.equal(referenceIssue(s, talk('好。'), '未央看了看台历。'), '');
});
test('a warning in the question does not become an accusation in a recollection', async () => {
  const s = fresh();
  const c = command('talk', '昨天你说自己坐哪儿来着？今天你算观众，可不许逃票。');
  const facts: Testimony = {
    exact: ['第二排', '倒数第二'],
    quotes: [{ turn: 'e1', day: 1, speaker: '角色', text: '我坐在第二排倒数第二个位置。' }],
  };
  const line = async (text: string) =>
    (
      await recallLine(
        fake((t) => (t.name === 'answer' ? { title: '座位', line: text, mood: 'glad' } : undefined)),
        s,
        c,
        facts
      )
    )?.line;
  assert.equal(await line('昨天说第二排倒数第二，今天你逃票了。'), '昨天说第二排倒数第二。');
  assert.equal(await line('第二排倒数第二，我又没逃票。'), '第二排倒数第二，我又没逃票。');
  assert.equal(await line('第二排倒数第二，要是你逃票了就得补。'), '第二排倒数第二，要是你逃票了就得补。');
  assert.equal(await line('你逃票了，我坐第二排倒数第二。'), undefined);
});
