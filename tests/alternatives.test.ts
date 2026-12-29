import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invitationWithMemory, recallEvent } from '../story/recollection.ts';
import { rememberTurn, reopen } from '../story/memory.ts';
import { personalHistory } from '../story/timeline.ts';
import { play, sceneTask } from '../story/engine.ts';
import { freshOptions, playerOptions } from '../story/options.ts';
import { append, fresh, fake, proposal } from './fixtures.ts';
import { command, type Save, type Landmark } from '../story/types.ts';
import { canReconsider, contrast, instead } from '../story/alternatives.ts';
import { followLead, localLead, sighting } from '../story/atlas.ts';
import { addressedGuest, localGuest } from '../story/cast.ts';
import { aftermathScene, initiative } from '../story/arc.ts';
import { freeDay } from '../story/beats.ts';
import { memoryScenes } from '../story/moments.ts';
import { archiveText, restoreArchive } from '../services/archive.ts';
import { forkAt } from '../services/novelStore.ts';

const contact: Landmark = {
  place: '前厅',
  resident: '花姨',
  event: '花冠掉色',
  cause: '花姨在前厅替学生修补花冠，发现蓝色掉了。',
  object: '丝绒花瓣',
  provenance: '她借来的一片蓝丝绒。',
  use: '补回缺口。',
  action: '花姨，要不要把丝绒花瓣缝在另一边，试试不对称的花冠？',
};
function prep() {
  const s = fresh();
  s.edition = { atlas: { layout: 2, spots: [contact] } };
  append(s, command('begin'), proposal({ action: '未央把手里的剧本递给我。', line: '帮我对对台词？' }));
  return s;
}
function mute(s: Save, id: string) {
  s.episodes.push({
    id: 'withdrawn',
    owner: 'shared',
    day: s.day,
    title: '停用',
    source: [id],
    suppressed: true,
    cues: [],
  });
}
test('new suggestions for a past choice never see its outcome or mutate either timeline', async () => {
  const source = prep();
  const before = source.turns[0].id;
  append(source, command('talk', '暗号烟花早就准备好了'), proposal({ line: '明天就告诉你隐藏结局呀！' }));
  const prefix = forkAt(source, before);
  const original = structuredClone([source, prefix]);
  const client = fake(() => ({ options: ['我点点头。', '你想让我演谁？'] }));
  const signal = new AbortController().signal;
  const choices = await freshOptions(client, prefix, signal);
  assert.ok(choices.length);
  assert.equal(client.requests.length, 1);
  assert.doesNotMatch(JSON.stringify(client.requests), /暗号烟花|隐藏结局/);
  assert.deepEqual([source, prefix], original);
  mute(prefix, before);
  await assert.rejects(freshOptions(client, prefix, signal), /停用/);
  assert.equal(client.requests.length, 1);
});
test('a solo reader still has access to independent suggestions until the entry is muted', async () => {
  const s = prep();
  s.remote = true;
  append(
    s,
    { ...command('quiet', '我沿着路边往前走。'), alone: true },
    proposal({ action: '脚下有沙。', line: '', options: [] })
  );
  const t = s.turns.at(-1)!;
  assert.equal(rememberTurn(t).owner, 'player');
  s.episodes.push(rememberTurn(t));
  const client = fake(() => ({ options: ['我停了下来。', '我蹲下看一眼。'] }));
  const signal = new AbortController().signal;
  assert.ok((await freshOptions(client, s, signal)).length);
  assert.doesNotMatch(JSON.stringify(client.requests), /对对台词/);
  mute(s, t.id);
  await assert.rejects(freshOptions(client, s, signal), /停用/);
  assert.equal(client.requests.length, 1);
});
test('an edited card can be acted on here, at another site or alone. Do not address a bystander remotely', () => {
  const s = prep();
  const line = '花姨，我能看看吗？';
  const here = followLead(s, contact, line);
  assert.equal(here.kind, 'talk');
  assert.equal(localLead(s, here)?.线索, contact.cause);
  assert.equal(addressedGuest(s, here)?.name, '花姨');
  assert.equal(localGuest(s, '明天去找花姨，她忙吗？'), undefined);
  assert.equal(localGuest(s, '你觉得花姨会愿意吗？'), undefined);
  s.location = '厨房';
  assert.equal(localGuest(s, line), undefined);
  const away = followLead(s, contact, line);
  assert.equal(away.destination, '前厅');
  assert.equal(away.kind, 'move');
  assert.equal(localLead(s, away), undefined);
  s.location = contact.place;
  assert.equal(addressedGuest(s, away)?.name, '花姨');
  s.remote = true;
  const solo = followLead(s, contact, line);
  assert.ok(solo.alone);
  assert.equal(solo.kind, 'quiet');
  assert.equal(localLead(s, solo), undefined);
  assert.equal(addressedGuest(s, solo), undefined);
  assert.equal(localLead(s, solo, true)?.线索, contact.cause);
  assert.equal(s.items.length, 0);
});
test('sightings use witnessed speech on that branch only, even on a trip followed by a different location', () => {
  const s = prep();
  const start = s.turns[0].id;
  const c = followLead({ ...s, location: '厨房' }, contact, contact.action!);
  append(
    s,
    c,
    proposal({
      action: '花姨把针别在袖口。',
      guest: { name: '花姨', line: '花冠已经补好了。蓝丝绒还剩半片，送你啦。' },
      line: '果然好看多了。',
      item: '',
    })
  );
  assert.equal(sighting(s, contact)?.id, c.id);
  const lead = localLead(s, command('talk', '丝绒花瓣还有吗？'));
  assert.ok(JSON.stringify(lead).includes('已经补好了'));
  assert.ok(!JSON.stringify(lead).includes('发现蓝色掉了'));
  assert.equal(localLead(s, command('move')), undefined);
  const prefix = forkAt(s, start);
  assert.equal(sighting(prefix, contact), undefined);
  assert.equal(localLead(prefix, c)?.线索, contact.cause);
  s.location = '厨房';
  append(s, { ...command('move'), destination: s.location }, proposal());
  assert.equal(restoreArchive(archiveText(s)).turns[1].scene.guest?.name, '花姨');
  s.turns[1].location = s.location;
  assert.throws(() => restoreArchive(archiveText(s)));
  s.turns[1].location = contact.place;
  mute(s, c.id);
  assert.equal(sighting(s, contact), undefined);
});
test('the alternatives use the state immediately before the choice. No future answer, item, place or mutation', () => {
  const s = prep();
  const old = command('talk', '我上台去。');
  append(s, old, proposal({ discovery: '钟楼' }));
  s.places.push('钟楼');
  s.items.push({ id: old.id, label: '银色纽扣', day: 1 });
  s.frames[old.id] = 'hidden';
  const copy = forkAt(s, s.turns[0].id);
  assert.equal(canReconsider(s, 0), false);
  assert.equal(canReconsider(s, 1), true);
  assert.equal(copy.items.length, 0);
  assert.equal(copy.frames[old.id], undefined);
  assert.equal(copy.places.includes('钟楼'), false);
  assert.throws(() => instead(copy, 'move', { words: '', place: '钟楼', defer: false }));
  assert.equal(instead(copy, 'move', { words: '', defer: true }).kind, 'act');
  assert.ok(instead(copy, 'advance', { words: '', defer: true }).follow);
  assert.equal(
    instead(copy, 'advance', { place: '厨房', words: '先去做饭', defer: false }).destination,
    '厨房'
  );
  const alt = instead(copy, 'move', { words: '我想先帮你对对台词。', defer: false });
  append(copy, alt, proposal({ action: '她把剧本翻到最后一页。' }));
  assert.equal(contrast(s, copy)?.alternate.id, alt.id);
  assert.equal(contrast(s, copy)?.original.id, old.id);
  assert.equal(s.items.length, 1);
  mute(s, old.id);
  assert.equal(contrast(s, copy), undefined);
  assert.ok(!canReconsider(s, 1));
  assert.equal(memoryScenes(s).length, 1);
  copy.turns[0].remote = true;
  copy.turns[0].scene.line = '';
  assert.equal(canReconsider(copy, 1), false);
});
test('take a day to live with an outcome without awarding the goal, skipping a promise or muting player initiative', () => {
  const s = prep();
  s.goal = '和姐姐在礼堂一起演完新戏';
  s.turns[0].scene.line = '我去礼堂找姐姐。';
  s.day = 2;
  append(
    s,
    command('advance'),
    proposal({ action: '她走到礼堂门口。', line: '我跟姐姐和好了，刚才聊了半天。' })
  );
  const t = s.turns[1];
  assert.equal(aftermathScene(s, { consequence: t.id }), t);
  s.day = 3;
  s.episodes.push({
    id: 'yesterday',
    owner: 'shared',
    day: 2,
    title: '索引不能作为证据',
    source: [t.id],
    cues: [],
    consequence: t.id,
  });
  assert.equal(aftermathScene(s), t);
  assert.equal(initiative(s, command('act')), false);
  const player = { ...command('advance', '我在厨房做三明治。'), destination: '厨房' };
  const scene = freeDay(s, player);
  assert.equal(scene?.玩家本轮输入, player.text);
  assert.ok(JSON.stringify(scene).includes(t.scene.line));
  assert.ok(!JSON.stringify(scene).includes(s.episodes.at(-1)!.title));
  assert.equal(freeDay(s, command('talk', '那你和姐姐的演出什么时候开始？')), undefined);
  assert.equal(s.turns[1].scene.goalStatus, 'advanced');
  s.threads.push({ id: t.id, source: t.id, state: 'open', text: '明天去礼堂', day: 2 });
  assert.equal(aftermathScene(s), undefined);
  s.threads.length = 0;
  s.day = 4;
  assert.equal(aftermathScene(s), t);
  t.scene.line = '礼堂没开门，我白跑一趟。';
  assert.equal(aftermathScene(s), undefined);
  s.episodes.at(-1)!.aftermath = true;
  assert.equal(aftermathScene(s), t);
  s.day = 3;
  mute(s, t.id);
  assert.equal(aftermathScene(s), undefined);
});
test('mixed requests use the player as speaker in 我跟你说 and leave the present decision to the scene', async () => {
  const s = prep();
  append(
    s,
    command('talk', '我要半杯茶，不加蜂蜜。'),
    proposal({ line: '我喜欢两勺糖。', action: '未央记下了茶馆的地址。', cues: ['茶馆', '半杯茶', '蜂蜜'] })
  );
  const t = s.turns[1];
  s.episodes.push(rememberTurn(t));
  const question = '你还记得上回我在茶馆特意跟你说别加什么吗？';
  const now = '我再带两盒饼干来行吗？';
  for (const text of [question + now, now + question]) {
    const c = command('talk', text);
    const split = invitationWithMemory(s, c);
    assert.deepEqual(split, { past: question, now });
    const m = fake((task) => {
      assert.ok(!JSON.stringify(task.data).includes(now));
      assert.ok(!JSON.stringify(task.data).includes('我喜欢两勺糖'));
      return {
        first: '1',
        second: '0',
        quote: '不加蜂蜜',
        extra: '',
        line: '不加蜂蜜。',
        title: '半杯茶',
        mood: 'calm',
      };
    });
    const lookup = await recallEvent(m, s, { ...c, text: split!.past });
    assert.deepEqual(lookup?.ids, [t.id]);
    const selected = reopen(s, [{ id: 'scene:' + t.id }]);
    const { task, memories } = sceneTask(s, c, selected, undefined, split);
    assert.ok(JSON.stringify(task.data).includes(now));
    assert.ok(JSON.stringify(task.data).includes('不加蜂蜜'));
    assert.equal(memories.length, 1);
    assert.equal(s.threads.length, 0);
  }
  for (const pair of [
    question + '还有你以前说的是什么？',
    question + '其实是谁？',
    '要不要看书？今天行吗？',
    question + '那天你答应过我吗？',
  ])
    assert.equal(invitationWithMemory(s, command('talk', pair)), undefined);
  mute(s, t.id);
  assert.equal(reopen(s, [{ id: 'scene:' + t.id }]).length, 0);
});
test('later activity must not erase what she told the player about someone in the morning', () => {
  const s = prep();
  s.turns[0].scene.line = '小郑把我赢了。';
  for (let i = 0; i < 5; i++) append(s, command('talk'), proposal({ line: '午后' + i }));
  assert.deepEqual(personalHistory(s, 1), [
    [1, '小郑把我赢了。'],
    [1, '午后4'],
  ]);
  s.book.cast = ['小郑，棋手'];
  s.day = 2;
  append(s, command('talk'), proposal({ line: '我跟小郑借了支笔。' }));
  const past = personalHistory(s, 2);
  assert.deepEqual(past, [
    [1, '小郑把我赢了。'],
    [2, '我跟小郑借了支笔。'],
  ]);
  mute(s, s.turns[0].id);
  assert.deepEqual(personalHistory(s, 2), past.slice(1));
});
test('mentioning an old moment makes a new decision today, keeping only a verified pointer', async () => {
  const s = prep();
  s.episodes.push(rememberTurn(s.turns[0]));
  const source = s.turns[0];
  append(s, command('talk', '先别着急。'), proposal({ action: '未央望向门口。', line: '等一会吧。' }));
  const c = { ...command('talk', '我今天又想起这件事了。那时候你在想什么？'), replyTo: source.id };
  const model = fake((task) =>
    task.name === 'scene'
      ? proposal({
          title: '灯光亮起',
          action: '未央推开侧门，走进灯光里。',
          line: '我嘴上说对词，其实只想找个人陪我。',
          cues: ['陪伴', '台词', '演出'],
          item: '',
        })
      : undefined
  );
  const after = await play(s, c, model, undefined, undefined, { suggestions: false });
  const req = model.requests.find((t) => t.name === 'scene')!;
  const raw = (req.data as Record<string, string>).本轮引用的共同经历;
  assert.ok(raw.includes(source.scene.line));
  assert.ok(!raw.includes('等一会吧'));
  assert.ok(!model.requests.some((t) => t.name === 'recall'));
  const t = after.turns.at(-1)!;
  assert.ok(t.recalled.includes('scene:' + source.id));
  assert.equal(t.replyTo, source.id);
  assert.equal(t.text, c.text);
  assert.equal(restoreArchive(archiveText(after)).turns.at(-1)?.replyTo, source.id);
  t.replyTo = t.id;
  assert.throws(() => restoreArchive(archiveText(after)));
  assert.equal(s.turns.length, 2);
  const silent = fake();
  mute(s, source.id);
  await assert.rejects(play(s, c, silent), /不可用/);
  await assert.rejects(play(s, { ...c, replyTo: 'missing' }, silent), /不可用/);
  assert.equal(silent.requests.length, 0);
});
test('reply ideas can address the local speaker as well as the lead, without exposing their conversation to solo mode', async () => {
  const s = prep();
  const p = proposal({
    guest: { name: '花姨', line: '花冠缺了一块。' },
    action: '花姨递过来半朵花。',
    line: '你说呢？',
    options: [],
  });
  const model = fake(() => ({ options: ['花姨，我能试试吗？', '我摇摇头。'] }));
  const c = command('talk', '花姨，怎么了？');
  await playerOptions(model, s, c, p);
  assert.ok(JSON.stringify(model.requests[0].data).includes('花冠缺了一块'));
  assert.equal(addressedGuest(s, command('talk', p.options[0]))?.name, '花姨');
  const separate = fake(() => ({ options: ['我站起来。', '我看看周围。'] }));
  await playerOptions(
    { ...separate },
    { ...s, remote: true },
    { ...command('quiet'), alone: true },
    { ...p, options: [] }
  );
  assert.ok(!JSON.stringify(separate.requests[0]).includes('花冠缺了一块'));
});
