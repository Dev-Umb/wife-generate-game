import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command } from '../story/types.ts';
import { objectHistory, objectIssue } from '../story/objects.ts';
import { outOfFrame } from '../story/setting.ts';
import { rememberTurn } from '../story/memory.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';

test('look up actual losses, not suggestions, private notes or unordered plans', () => {
  const s = fresh();
  append(
    s,
    command('talk', '这张旧报纸别交给我。'),
    proposal({ action: '她翻开了信。', line: '如果寄给你呢？' })
  );
  s.remote = true;
  append(s, command('quiet', '我把收据撕碎了。'), proposal({ action: '柜门响了一声。', line: '' }));
  s.remote = false;
  assert.equal(objectHistory(s), undefined);
  const discard = '未央把写了三次的稿纸揉成一团，投进了门外的垃圾桶。';
  append(s, command('act'), proposal({ action: discard, line: '我想明白了。' }));
  assert.deepEqual(objectHistory(s)?.原话, [[1, '现场', discard]]);
  const ep = rememberTurn(s.turns.at(-1)!);
  s.episodes.push({ ...ep, suppressed: true });
  assert.equal(objectHistory(s), undefined);
});

test('thinking of destroying a picture does not dispose of the picture or the letter in that sentence', async () => {
  const s = fresh();
  const m = fake(() => {
    throw Error('No actual transfer to adjudicate');
  });
  append(
    s,
    command('act'),
    proposal({ action: '她低下头。', line: '那张照片丑得连我自己都想销毁，你最好先备好道歉信。' })
  );
  append(
    s,
    command('talk', '我想把那张底片扔掉。'),
    proposal({ action: '她看着那封信。', line: '我恨不得亲手撕掉那张照片。' })
  );
  assert.equal(objectHistory(s), undefined);
  assert.equal(
    await objectIssue(
      m,
      s,
      command('advance'),
      proposal({ action: '她接过道歉信。', line: '那张照片我留着。' })
    ),
    ''
  );
  const discard = '她想了想，还是把照片撕掉了。';
  append(s, command('act'), proposal({ action: discard, line: '' }));
  assert.deepEqual(objectHistory(s)?.原话, [[1, '现场', discard]]);
});

test('the spent charge and its container are distinct in the same grounded record', async () => {
  const s = fresh();
  append(s, command('act'), proposal({ action: '未央打开手电筒，光亮越来越弱，直到电量耗尽。', line: '' }));
  const model = fake(() => ({ source: '1', item: '手电筒', use: '她拎起手电筒', result: 'same' }));
  assert.equal(
    await objectIssue(model, s, command('act'), proposal({ action: '她拎起手电筒去找新电池。', line: '' })),
    ''
  );
  assert.ok(model.requests.length);
});
test('using an already lost object needs two original passages, and can be explained by retrieval', async () => {
  const s = fresh(),
    c = command('act');
  const action = '未央把一张发黄的票根扔进了垃圾篓。';
  append(s, c, proposal({ action, line: '到此为止。' }));
  const t = proposal({ action: '她拉好外套。', line: '我把那张作废的票根塞进信封，算是赔罪礼。' });
  const proof = { source: '1', item: '票根', use: '把那张作废的票根塞进信封', result: 'same' };
  assert.match(
    await objectIssue(
      fake(() => proof),
      s,
      c,
      t
    ),
    /已不在/
  );
  for (const delta of [
    { source: '3' },
    { item: '奖状' },
    { use: '用票根包住书' },
    { result: 'memory' },
    { result: 'other' },
  ])
    assert.equal(
      await objectIssue(
        fake(() => ({ ...proof, ...delta })),
        s,
        c,
        t
      ),
      ''
    );
  append(
    s,
    command('talk', '我从垃圾篓里捡回票根，还给她。'),
    proposal({ action: '她怔了几秒。', line: '你呀。' })
  );
  const returned = fake(() => ({ ...proof, result: 'returned' }));
  assert.equal(await objectIssue(returned, s, c, t), '');
  assert.match(JSON.stringify(returned.requests[0].data), /捡回票根/);
  // The reader can catch a loss and still miss a later, explicit return.
  assert.equal(
    await objectIssue(
      fake(() => proof),
      s,
      c,
      t
    ),
    ''
  );
  for (const words of ['如果我捡回票根还给她呢？', '我捡回票根还给他弟弟。', '我把水瓶还给她。']) {
    const other = fresh();
    append(other, c, proposal({ action, line: '到此为止。' }));
    append(other, command('talk', words), proposal({ action: '她转过头来。', line: '嗯。' }));
    assert.match(
      await objectIssue(
        fake(() => proof),
        other,
        c,
        t
      ),
      /已不在/
    );
  }
  const noObject = fake();
  assert.equal(
    await objectIssue(noObject, s, c, proposal({ action: '她走上台。', line: '准备好了吗？' })),
    ''
  );
  assert.equal(noObject.requests.length, 0);
});
test('travelling across town is not a local interaction', () => {
  const s = fresh();
  for (const action of [
    '她骑着单车，拐进了商业街的胶片店。',
    '她转身离开前厅，冒着雨直奔码头站务室，敲响厚重的木门。',
  ])
    assert.equal(outOfFrame(s, action), true);
  assert.equal(outOfFrame(s, '她想起了那天骑车拐进旧书店的事。'), false);
  assert.equal(outOfFrame(s, '她朝码头的方向喊了一声。'), false);
});
