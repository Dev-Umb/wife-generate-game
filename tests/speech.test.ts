import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command } from '../story/types.ts';
import { closingOffer, offerIssue, separateSpeech } from '../story/speech.ts';
import { fresh, fake, proposal } from './fixtures.ts';

test('quoted speech and a trailing stage direction are attributed separately before remembering', () => {
  const s = fresh();
  const p = proposal({ action: '她锁上门', line: '“今晚只有海风能听见了。”她转身退回长椅。' });
  assert.equal(separateSpeech(s, p), '');
  assert.equal(p.line, '今晚只有海风能听见了。');
  assert.equal(p.action, '她锁上门。她转身退回长椅。');
  const title = proposal({ line: '“那一夜”是这出戏的名字。' });
  assert.equal(separateSpeech(s, title), '');
  assert.equal(title.line, '“那一夜”是这出戏的名字。');
  s.remote = true;
  const remote = proposal({ action: '', line: '「我在后台等你。」未央把灯打开了。' });
  assert.match(separateSpeech(s, remote), /旁白/);
  assert.equal(remote.action, '');
});

test('a closing invitation may be turned down but not ignored without addressing it', async () => {
  const c = command('resolve', '明天还愿意和我一起摆摊吗？');
  const p = proposal({ action: '', line: '我想回家。' });
  assert.equal(closingOffer(c), true);
  const m = fake(() => ({ subject: '一起摆摊', response: 'ignored' }));
  assert.match(await offerIssue(m, c, p), /一起摆摊/);
  for (const response of ['decline', 'counter', 'accept', 'reluctant']) {
    assert.equal(
      await offerIssue(
        fake(() => ({ subject: '一起摆摊', response })),
        c,
        p
      ),
      ''
    );
  }
  assert.equal(
    await offerIssue(
      fake(() => ({ subject: '来看戏', response: 'ignored' })),
      c,
      p
    ),
    ''
  );
  assert.equal(await offerIssue(m, command('resolve', '我先走了。'), p), '');
  assert.match(await offerIssue(m, command('talk', c.text), p), /一起摆摊/);
  assert.equal(await offerIssue(m, command('talk', '还记得一起摆摊那天吗？'), p), '');
  assert.equal(m.requests.length, 2);
});
