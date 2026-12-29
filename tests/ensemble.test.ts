import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fake, fresh, proposal, append } from './fixtures.ts';
import { command, lastTurn } from '../story/types.ts';
import { play } from '../story/engine.ts';
import { addressedGuest } from '../story/cast.ts';
import { localReplyIssue, soloHistory, wantsReply } from '../story/solitude.ts';
import { farewellWords, travelInProse, meetsHere, resolveTravel } from '../story/commands.ts';
import { isMuted, playerView, recall, rememberTurn, statements, rememberPlayer } from '../story/memory.ts';
import { continuityIssue, reservationIssue, stepsBack } from '../story/continuity.ts';
import { asksForEvent } from '../story/recollection.ts';
import { testimony } from '../story/testimony.ts';
import { agreements, timeIssue } from '../story/timeline.ts';
import { directOffer, offerIssue, replyRequest, replyDirection } from '../story/speech.ts';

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
test('a named guest speaks in person, never as the lead or with secret knowledge', async () => {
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
  assert.equal(lastTurn(after).scene.action, '小郑按下开关。');
  assert.deepEqual(lastTurn(after).scene.guest, { name: '小郑', line: '灯要灭两次才算正式开演。' });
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
test('a shared journey and an invitation to go together do not change the same state', () => {
  const s = fresh();
  for (const trip of [
    '我跟她一起走进厨房，递上纸条。',
    '我和未央来到厨房。',
    '我们俩一块儿去了厨房。',
    '我跟着你到了厨房。',
  ])
    assert.equal(travelInProse(s, talk(trip)), '厨房', trip);
  for (const stay of [
    '我约她一起去厨房。',
    '我跟她说明天去厨房。',
    '我跟她一起去厨房好吗？',
    '我们一起来谈谈去厨房。',
    '你和未央到了厨房。',
  ])
    assert.equal(travelInProse(s, talk(stay)), undefined, stay);
});
test('hypothetical lives use dialogue and do not add player facts or rewrite history', () => {
  const s = fresh();
  for (const words of [
    '我翻开地图。“要是当时我跟你上船了，后来会怎么样？”',
    '如果那天我没有离开，咱俩会住在哪里？',
    '假设我嫁给了小郑。我们现在会是什么样？',
  ]) {
    const c = talk(words);
    assert.equal(asksForEvent(s, c), false, words);
    assert.deepEqual(testimony(s, c).exact, []);
    assert.match(replyDirection(replyRequest(c)!), /假设/);
  }
  const sentence = '我在港口开了一家小店。';
  assert.deepEqual(statements(sentence + '假如那年我去了首都，可能就结婚了。'), [sentence]);
  assert.deepEqual(statements('如果你愿意，我明早带伞来。'), ['如果你愿意，我明早带伞来。']);
  append(s, talk('假设我嫁给了小郑。'), proposal({ anchors: ['小郑'] }));
  rememberPlayer(s, lastTurn(s));
  assert.ok(!s.episodes.some((e) => e.owner === 'about'));
});
test('stepping aside hands the initiative to the character without forcing a result', () => {
  assert.ok(stepsBack(talk('我退到书摊之后，把说话的机会留给她和老人。')));
  assert.ok(!stepsBack(talk('你要把机会让给她吗？')));
  assert.ok(!stepsBack(talk('我把机会留给自己。')));
});
test('an unfamiliar activity must be grounded after the known place, never inferred from dialogue or a future plan', async () => {
  const s = fresh();
  const model = fake((t) => (t.name === 'arrival' ? { destination: 'here', activity: '烘布景' } : undefined));
  for (const words of [
    '我到舞台隔壁的仓库烘布景。',
    '我准备到舞台烘布景。',
    '你去舞台烘布景。',
    '我问：“去舞台烘布景吗？”',
    '明天我到舞台烘布景。',
  ]) {
    assert.equal(await resolveTravel(s, talk(words), model), undefined, words);
  }
  assert.equal(model.requests.length, 0);
  assert.equal(await resolveTravel(s, talk('我收好衣服，去舞台烘布景。“私人谈话。”'), model), '舞台');
  assert.equal(model.requests.length, 1);
  assert.doesNotMatch(JSON.stringify(model.requests), /私人谈话|收好衣服/);
  assert.equal(await resolveTravel(s, talk('我到舞台晾衬衫。'), model), undefined);
});
test('a named trip can start with a carried object or a short time jump', () => {
  const s = fresh();
  s.remote = true;
  assert.equal(travelInProse(s, talk('我带上租约去了排练室。')), '排练室');
  assert.equal(travelInProse(s, talk('我带上租约想要去排练室。')), undefined);
  assert.ok(meetsHere(s, talk('十分钟后我在前厅和未央碰面。')));
  const visit = talk('我买了一袋面包，到排练室跟未央碰头。拣一个递给她。“要一起散步吗？”');
  assert.equal(travelInProse(s, visit), '排练室');
  assert.ok(meetsHere(s, visit, travelInProse(s, visit)));
  assert.equal(travelInProse(s, talk('我买了面包，她一早出门，到排练室跟你碰头。')), undefined);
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
  assert.match(reservationIssue(text, '散场后她走向倒数第二排坐下。', ''), /座号/);
  assert.equal(reservationIssue(text, '散场后她已经离开倒数第二排。', ''), '');
  assert.equal(reservationIssue('我给你留了倒数第二排第二个座位。', '她走向倒数第二排坐下。', ''), '');
  assert.ok(reservationIssue('我帮你留了靠窗的位置。', '', '你坐在靠窗的地方。'));
  assert.equal(reservationIssue('我没有替你留靠窗的位置。', '', '你坐在靠窗的地方。'), '');
  assert.ok(timeIssue(text, '灯光骤灭，银幕亮起。片尾字幕很长。', '灯暗了，别乱动，好好看完整部片子。'));
  assert.equal(timeIssue(text, '片尾字幕走完，未央站了起来。', '我还是没能好好看完整场。'), '');
});
test('a private message cannot hand over a real object or offer an immediate taste', () => {
  const s = fresh();
  s.remote = true;
  const check = (line: string) => continuityIssue(proposal({ action: '', line }), s, command('advance'));
  for (const message of [
    '我把试吃块拌进了热可可的搅拌棒里递过去，路先生，您尝尝这口咸甜。',
    '来，尝尝我这一碗。',
    '我把刚捡的小猫塞到你怀里了，暖和吧。',
  ])
    assert.match(check(message), /双方分开/, message);
  for (const message of [
    '我刚刚递给了那个小孩，他尝了一口。',
    '等你回来，尝尝我这一碗。',
    '那天我把钥匙塞到你手里了。',
    '我跟他说「来，尝尝我这一碗」，他笑了。',
    '要不要来试试这个游戏？',
  ])
    assert.equal(check(message), '', message);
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
test('a wager made with a guest stays theirs on a return visit', async () => {
  const s = await play(fresh(), command('begin'), fake());
  const wager = '猜错了就把我的画送你';
  const model = fake((t) =>
    t.name === 'cast'
      ? {
          ...proposal({
            action: '小郑藏起硬币。',
            line: '我来作证。',
            agreement: wager,
            item: '',
            cues: ['硬币', '正面', '画'],
          }),
          answer: '行，你先猜。',
        }
      : undefined
  );
  const first = await play(s, talk('小郑，' + wager + '。我们猜正反，好吗？'), model, undefined, undefined, {
    suggestions: false,
  });
  const turn = lastTurn(first);
  assert.equal(turn.scene.guest?.name, '小郑');
  assert.equal(first.threads.length, 0);
  const old = { id: turn.id, text: wager, state: 'open' as const, day: first.day, source: turn.id };
  first.threads.push(old);
  assert.deepEqual(agreements(first), []);
  first.threads[0].manual = true;
  assert.deepEqual(agreements(first), [wager]);
  first.threads = [];
  const ask = fake((t) =>
    t.name === 'cast'
      ? {
          ...proposal({ action: '小郑松开手。', line: '猜得好！', item: '', cues: ['硬币', '正面', '画'] }),
          answer: '正面朝上，猜对了。',
        }
      : undefined
  );
  await play(first, talk('小郑，我猜正面朝上，能揭晓了吗？'), ask, undefined, undefined, {
    suggestions: false,
  });
  assert.ok(JSON.stringify(ask.requests.find((t) => t.name === 'cast')?.data).includes(wager));
});
