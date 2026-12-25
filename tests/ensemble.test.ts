import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fake, fresh, proposal, append } from './fixtures.ts';
import { command, lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { addressedGuest } from '../story/cast.ts';
import { localReplyIssue, soloHistory, wantsReply } from '../story/solitude.ts';
import { farewellWords, travelInProse, meetsHere } from '../story/commands.ts';
import { isMuted, playerView, recall, rememberTurn } from '../story/memory.ts';
import { continuityIssue, reservationIssue } from '../story/continuity.ts';
import { timeIssue } from '../story/timeline.ts';
import { directOffer, offerIssue } from '../story/speech.ts';

const talk = (text: string) => command('talk', text);

test('only a direct, onstage question can hand the microphone to another member of the cast', () => {
  const s = fresh();
  for (const words of [
    '“小郑，今天轮到哪个班？”',
    '我朝柜台喊：“小郑老板，店里限购吗？”',
    '小郑老师，票给谁？',
    '我把花递给小郑。“您自己说吧，在写哪出戏？”',
    '我问小郑，想去吗？',
    '我转向小郑：“你们几位？”',
  ]) {
    assert.equal(addressedGuest(s, talk(words))?.name, '小郑', words);
  }
  for (const words of [
    '你觉得小郑会来吗？',
    '“小郑老板的朋友，这次会来吗？”',
    '你去问小郑好吗？',
    '明天去问小郑做什么？',
    '昨天问小郑买了多少？',
    '我想问小郑要点东西，你看好吗？',
    '你说“小郑，你怎么了？”是为啥？',
    '请替我问小郑，到底行不行？',
  ])
    assert.equal(addressedGuest(s, talk(words)), undefined, words);
  s.remote = true;
  assert.equal(addressedGuest(s, talk('小郑，你准备好了吗？')), undefined);
});
test('a guest speaks in the witnessed action, never as the lead or with secret knowledge', async () => {
  const s = await play(fresh(), command('begin'), fake());
  const model = fake((t) =>
    t.name === 'cast'
      ? {
          ...proposal({
            action: '小郑按下开关。',
            line: '看来我赶上了。',
            item: '',
            cues: ['上场', '灯光', '开关'],
          }),
          answer: '灯要灭两次才算正式开演。',
        }
      : undefined
  );
  const after = await play(s, talk('我问小郑：“什么时候开演？”'), model, undefined, undefined, {
    suggestions: false,
  });
  const req = model.requests.find((t) => t.name === 'cast')!;
  assert.ok(req);
  assert.ok(!JSON.stringify(req).includes(s.book.secret));
  assert.equal(lastTurn(after).scene.action, '小郑按下开关：“灯要灭两次才算正式开演。”');
  assert.equal(lastTurn(after).scene.line, '看来我赶上了。');
  assert.ok(lastTurn(after).scene.cues.includes('小郑'));
});

test('a private negotiation carries evidence only for this place and can produce a concrete refusal', async () => {
  const s = await play(fresh(), command('begin'), fake());
  s.seed.reference = '他';
  const site = '斜坡马戏场';
  s.places.push(site);
  s.remote = true;
  const privateRecord = (action: string) => {
    append(s, command('quiet', '我拿出样品。'), proposal({ action, line: '', item: '' }));
    s.episodes.push(rememberTurn(lastTurn(s)));
  };
  privateRecord('家里有只不想让旁人看见的独角海豹。');
  s.location = site;
  privateRecord('合伙人给了我对折的报价。');
  const input = talk('/独行 我等到合伙人给出明确答复。');
  const fail = '合伙人又摸了摸下巴，等待讨论结果。';
  let count = 0;
  const model = fake((t) =>
    t.name === 'solo'
      ? {
          action: ++count === 1 ? fail : '合伙人摇头：“对折太低，只能打八折。”',
          title: '折扣',
          discovery: '',
          cues: ['报价', '合伙人', '八折'],
          options: [],
        }
      : undefined
  );
  const result = await play(s, input, model, undefined, undefined, { suggestions: false });
  assert.equal(count, 2);
  const reqs = model.requests.filter((t) => t.name === 'solo');
  assert.equal(reqs.length, 2);
  for (const req of reqs) {
    const prompt = JSON.stringify(req);
    assert.match(prompt, /合伙人给了我对折/);
    assert.doesNotMatch(prompt, /独角海豹|本书叙述约定/);
    assert.ok(!prompt.includes(s.book.secret));
  }
  assert.ok(isMuted(result, lastTurn(result).id));
  assert.deepEqual(lastTurn(result).recalled, ['scene:' + lastTurn(s).id]);
  assert.equal(lastTurn(result).scene.line, '');
  assert.doesNotMatch(JSON.stringify(recall(result, '谁肯给我八折？', [])), /合伙人给了我对折|只能打八折/);
  s.episodes.at(-1)!.suppressed = true;
  assert.deepEqual(soloHistory(s, input), []);
  assert.equal(wantsReply('我不等他的答复了，直接出门。'), false);
  assert.equal(wantsReply('我问自己这样做对不对。'), false);
  assert.ok(localReplyIssue(s, input, fail));
  assert.ok(localReplyIssue(s, input, '他拿来一把椅子。'));
});
test('a named trip can start with a carried object or a short time jump', () => {
  const s = fresh();
  s.remote = true;
  assert.equal(travelInProse(s, talk('我带上租约去了排练室。')), '排练室');
  assert.equal(travelInProse(s, talk('我带上租约想要去排练室。')), undefined);
  assert.ok(meetsHere(s, talk('十分钟后我在前厅和未央碰面。')));
  assert.ok(!meetsHere(s, talk('十分钟后我在前厅和未央碰面好吗？')));
  assert.ok(!meetsHere(s, talk('半小时后我打算在前厅和未央碰面。')));
});

test('a farewell keeps the spoken sentence, while narration after the goodbye remains with the player', async () => {
  const s = await play(fresh(), command('begin'), fake());
  s.seed.reference = '他';
  const c = talk('“别乱动。”我挥挥手，“下次让我看你画的书签。”我和他道了别。回家给邻居写了一张便笺。');
  assert.equal(farewellWords(s, c), '别乱动。\n下次让我看你画的书签。');
  for (const text of [
    '我在心里说：“再见。”我和他道了别。',
    '我和他道了别。我在家说“好险。”',
    '“再见。”我只在心里默念。我和他道了别。',
    '我对门卫说：“看好家。”我和他道了别。',
  ])
    assert.equal(farewellWords(s, talk(text)), undefined, text);
  const model = fake((t) =>
    t.name === 'scene'
      ? proposal({ action: '', line: '下回见面再说吧。', change: '下回见面', item: '' })
      : undefined
  );
  const after = await play(s, c, model, undefined, undefined, { suggestions: false });
  assert.ok(after.remote);
  assert.equal(lastTurn(after).text, farewellWords(s, c));
  assert.equal(playerView(after, lastTurn(after)), c.text);
  assert.doesNotMatch(JSON.stringify(model.requests), /邻居写了一张便笺/);
  assert.doesNotMatch(JSON.stringify(recall(after, '那张便笺写给谁？', [])), /邻居写了一张便笺/);
});

test('a reserved place cannot be occupied by the player holding it for someone else', () => {
  const text = '我坐到票上写的第二排，给你空着倒数第二个座位。灯一暗，我就不说话了，坐到演职员表走完。';
  assert.ok(reservationIssue(text, '灯光骤灭，银幕亮起。你安坐第二排倒数第二位，直到片尾。', ''));
  assert.equal(reservationIssue(text, '灯亮后，你坐在第二排，未央坐在倒数第二个座位。', ''), '');
  assert.equal(reservationIssue(text, '你坐在倒数第二个座位旁边。', ''), '');
  assert.ok(reservationIssue('我帮你留了靠窗的位置。', '', '你坐在靠窗的地方。'));
  assert.equal(reservationIssue('我没有替你留靠窗的位置。', '', '你坐在靠窗的地方。'), '');
  assert.ok(timeIssue(text, '灯光骤灭，银幕亮起。片尾字幕很长。', '灯暗了，别乱动，好好看完整部片子。'));
  assert.equal(timeIssue(text, '片尾字幕走完，未央站了起来。', '我还是没能好好看完整场。'), '');
});
test('rephrasing the same prop retrieval does not advance a scene, returning it first does', () => {
  const s = fresh(),
    c = talk('我坐下。');
  const a = proposal({ action: '他从裤兜里掏出那张叠得方方正正的便笺，在桌面上拍了一下。' });
  const b = proposal({ action: '他从口袋里摸出那张黑底白字的便笺，指尖摩挲着纸面。' });
  append(s, c, a);
  assert.match(continuityIssue(b, s, c), /同一物件/);
  a.action += '他又把它塞回兜里。';
  assert.doesNotMatch(continuityIssue(b, s, c), /同一物件/);
});
test('the character can reject an invitation but ignoring the actual question triggers a revision', async () => {
  const c = talk('“那我就叫白云好了。可愿随我去看铺子？这次算约会。”');
  assert.ok(directOffer(c));
  assert.ok(!directOffer(talk('你还记得上次和我去看花的事情吗？')));
  assert.ok(
    await offerIssue(
      fake((t) => (t.name === 'invitation' ? { subject: '随我去看铺子', response: 'ignored' } : undefined)),
      c,
      proposal({ line: '白云这个名字很好听。' })
    )
  );
  assert.equal(
    await offerIssue(
      fake((t) => (t.name === 'invitation' ? { subject: '随我去看铺子', response: 'decline' } : undefined)),
      c,
      proposal({ line: '今天我想留在家。' })
    ),
    ''
  );
});
