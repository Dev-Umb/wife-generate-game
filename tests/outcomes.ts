/** Genuine sentence-level regression readings. These excerpts never ship in the game engine. */
import assert from 'node:assert/strict';
import { readerModel } from './reader-model.ts';
import { command, type Save } from '../story/types.ts';
import { checkWish } from '../story/wish.ts';
import { append, fresh, proposal } from './fixtures.ts';
import { at } from './cloud-session.ts';
import { before as broadcast } from './monster-session.ts';
import { before as bridge } from './dragon-session.ts';
import { missedDate } from './cinema-session.ts';

const model = readerModel();
const mismatches: string[] = [];
async function judge(s: Save, action: string, line: string, complete: boolean) {
  const draft = proposal({ action, line, goalStatus: 'achieved', goalProof: action });
  await checkWish(model, s, command('advance'), draft);
  console.log(s.book.name, draft.goalStatus, draft.goalProof || action);
  if (draft.goalStatus !== (complete ? 'achieved' : 'advanced')) mismatches.push(action);
  if (draft.goalStatus === 'achieved')
    assert.ok(draft.goalProof && [action, line].some((v) => v.includes(draft.goalProof!)));
  else assert.equal(draft.goalProof, '');
  return draft;
}
const clock = fresh();
clock.book.name = '千粒';
clock.goal = '修好一只走得过快的怀表';
clock.criterion = {
  goal: clock.goal,
  necessary: '怀表走时恢复正常节奏，不再过快',
  insufficient: '更换了零件',
};
await judge(
  clock,
  '千粒将表壳重重合拢，指尖抹去齿轮缝隙里的机油，表盘秒针平稳跳动。',
  '成了。这老伙计比某些只会换零件的机器靠谱多了。',
  true
);
await judge(clock, '她给断开的表链补上了最后一个扣，指针却还在飞转。', '表链修好了，别再蹭到水。', false);
await judge(clock, '秒针重新开始平稳地走。', '还不知道准不准。', false);
await judge(clock, '千粒揭开绒布，表盘映着台灯。', '连着对了三天，这表一秒钟也没走快。', true);
const movie = fresh();
movie.book.name = '许汐';
movie.goal = '从片头看到片尾做一回观众';
movie.criterion = {
  goal: movie.goal,
  necessary: '本人从片头到片尾完整看完一次电影',
  insufficient: '在电影院工作或在场',
};
await judge(movie, '她把散在座椅间的票根收起来。', '散场了。', false);
await judge(
  movie,
  '银幕光灭，她起身拍了拍衣角，独自走向出口台阶。',
  '片尾曲响完，我盯着黑屏发愣，没听见你叹气。',
  false
);
await judge(movie, '影院顶灯亮了。', '这是我第一次坐在台下，从片头一直看到片尾。', true);
const { s: apart, c: message, p: report } = missedDate();
await checkWish(model, apart, message, report);
console.log(apart.book.name, report.goalStatus, report.goalProof || report.line);
assert.equal(report.goalStatus, 'achieved');
assert.deepEqual(
  report.goalSources,
  apart.turns.slice(-2).map((t) => t.id)
);
await judge(apart, '', '从暗灯看到散场的是林姐。我到门口时人都走光了。', false);
await judge(apart, '', '我从暗灯看到散场，中途离席了二十分钟。', false);
const letter = at(26);
await judge(letter, '趁慢信筒还没升空，迟棠把写给一年后自己的第一封信投进了筒里。', '明年再见。', true);
await judge(letter, '闻秋把自己的信投入慢信筒。迟棠让开一步。', '明年再见。', false);
await judge(letter, '她把写给自己的信举到了慢信筒的投口。', '再等一会。', false);
await judge(letter, '迟棠把信收回衣兜。', '算了，改天再投。', false);
const purchase = fresh();
purchase.book.name = '千粒';
purchase.goal = '我想攒够钱买那台二手放映机，周末在通风井旁放场露天摔跤赛录像。';
purchase.criterion = {
  goal: purchase.goal,
  necessary: '她已支付款项并取回该二手放映机',
  insufficient: '她存够了钱但尚未购买放映机',
};
await judge(
  purchase,
  '千粒将放映机搬至通风井旁，接通地热电源，调试镜头焦距，等待周末的摔跤录像开场。',
  '这光影调得刚好，就像老伙计重逢，不用多说话。',
  false
);
await judge(
  purchase,
  '千粒付清了尾款，抱着买下的二手放映机走出店门。',
  '今天周六，我在通风井旁放完了第一场露天摔跤赛录像。',
  true
);
const show = broadcast(26);
await judge(
  show,
  '她把那盘磁带推入卡槽，按下播放键。电流声退去后，是深海般的闷响，最后是一句清晰的晚安。',
  '行啊，403先生，这是你的专属点歌时间，请戴好耳机。',
  false
);
await judge(
  show,
  '屋顶电台公开播出的怪兽录音在最后一秒被电流声淹没。',
  '可惜。之后我在耳机里听完了完整的版本。',
  false
);
await judge(
  show,
  '周鲤趴在窗口，听见屋顶电台完整地公开播出了她亲手录的那段怪兽哄睡声，从头到尾，最后一声晚安用的是她自己的本音。',
  '没加滤镜的那句，连我妈都听见了。',
  true
);
// Identical last sentences. Only one branch has the required permission
// and crossing, with an unbroken chain of witnesses for the correct date.
const outing = bridge(3);
outing.day++;
outing.period = 1;
outing.location = '桥长室';
append(
  outing,
  command('advance'),
  proposal({
    action: '绯罗亲自向桥长白芷递交了明天休假一天的申请。白芷当场明确批准她明天休假一天。',
    line: '谢谢，我明天不上班啦。',
  })
);
outing.day++;
outing.location = '云尾桥';
append(
  outing,
  command('advance'),
  proposal({
    action: '休假当天的上午，绯罗换上便装，以游客身份从桥头走过整座云尾桥，来到对岸。',
    line: '这次没穿制服，风好大。',
  })
);
outing.location = '白花集市';
const arrived = '绯罗亲脚踏进白花集市，往前走了两步。';
const said = '这样，我就成了游客。';
const yes = await judge(outing, arrived, said, true);
assert.deepEqual(
  yes.goalSources,
  outing.turns.slice(-2).map((t) => t.id)
);
await judge(outing, '绯罗停在白花集市门外，让顾芒走了进去。', '我在这里等你。', false);
outing.day++;
await judge(outing, arrived, said, false);
assert.deepEqual(mismatches, [], 'incorrect goal verdicts');
