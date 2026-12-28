import { command, type Save, type Command, type Turn } from './types.ts';
import { FormatError, type Model } from './model.ts';

const pronouns = (s: Save) =>
  s.seed.reference && s.seed.reference !== '姓名' ? [s.seed.reference] : ['她', '他'];
const companion = (s: Save) => [s.book.name, '你', ...pronouns(s)].filter(Boolean);
const travelPrefix = /^[\/／](?:去|go)[\s：:]+([\s\S]+)$/i;

/** Navigation is opt-in. Typing an action always takes precedence over
 * following a character. Distance alone never implies a rendezvous. */
export function startTomorrow(s: Save, words: string, place = ''): Command {
  const c = command('advance', words.trim());
  if (travelPrefix.test(c.text)) {
    const trip = playerInput(s, c.text);
    return { ...c, destination: trip.destination, text: trip.text };
  }
  if (place) return { ...c, destination: place };
  if (!c.text && !s.remote) return { ...c, follow: true };
  return c;
}

/** Last frame of a shared scene. Seeing someone walk out is still a
 * shared memory. Do not mark the entire last exchange as a remote one. */
export function leftScene(s: Save, t?: Turn) {
  if (!t || t.remote || !t.scene.action) return false;
  const action = t.scene.action.replace(/[“「『"]([^”」』"\n]*)[”」』"]/g, ' ');
  if (
    /走回来|走了回来|折返|折了回来|又回来|又回到|转身回来|退回|停(?:在|下)|回头看你|等着你|和你一起|拉着你|跟着你/.test(
      action
    )
  )
    return false;
  const mark = t.scene.observation;
  if (mark && mark.subject === s.book.name && mark.state === 'gone' && action.includes(mark.quote))
    return true;
  const exit =
    /(?:转身|大步|径直|匆匆|头也不回地)?(?:离开了?|走了|走出|走下|跑出|冲出|跨出|推门而出|告辞|扬长而去|钻进.{0,6}(?:车里|车厢)|下了?楼|走进.{0,10}(?:雨中|夜色|黑暗|晨雾|人群)|消失在.{0,12}(?:尽头|拐角|街角|门外|转角|人群))/;
  for (const sentence of action.split(/[。！？；\n]/)) {
    const match = exit.exec(sentence);
    if (
      !match ||
      /没(?:有)?|准备|打算|正要|想要|试图|仿佛|一旦|如果|等到|不肯|不愿|还没|差点|就要|将要|没能|想起|看着|看见|目送|阻止|拦住/.test(
        sentence.slice(0, match.index)
      )
    )
      continue;
    const prefix = sentence.slice(0, match.index);
    if (
      !prefix
        .split(/[，,]/)
        .some(
          (v) =>
            v.startsWith(s.book.name) ||
            (pronouns(s).includes(v[0]) && !/^(?:们|的(?:手|头发|眼|嘴))/.test(v.slice(1)))
        )
    )
      continue;
    if (/(?:你|姐|妹|哥|弟|阿姨|朋友|同伴|行人|客人|观众)(?:也|就|已经|先)?$/.test(prefix)) continue;
    if (
      /(?:走了|离开了?|走下)(?:一|几|两|三|半|片刻|不远|椅子|座位|桌边|柜台|舞台)/.test(
        sentence.slice(match.index)
      )
    )
      continue;
    return true;
  }
  return false;
}

// Also recognise a full-width slash and Chinese text without an intervening
// space. Never fall through to shared dialogue for a private command.
export const soloPrefix = /^\s*[／/](?:独行|solo\b)[：:\s]*/i;

export function parting(s: Save, c: Command) {
  if (!['talk', 'advance'].includes(c.kind)) return false;
  const text = c.text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, '');
  if (/如果|假如|明天|不想|不去|没有|并没|还没|以后|[?？]/.test(text)) return false;
  if (
    companion(s).some((who) =>
      ['我和', '我跟', '我向'].some((lead) => {
        const words = lead + who;
        const at = text.indexOf(words);
        return at >= 0 && /^(?:道了别|告别|说了再见)/.test(text.slice(at + words.length));
      })
    )
  )
    return true;
  return /我(?:自己|独自|一个人)(?:去|走到|前往|来到|回到|去了|(?:上下楼|下楼|上楼)?回家)|我们(?:分了手|各自离开|分头行动)/.test(
    text
  );
}

// Dialogue before an explicit farewell was audible. Do not forward
// narration or anything said or thought after the two have parted.
export function farewellWords(s: Save, c: Command) {
  if (s.remote || c.alone || c.kind !== 'talk' || !parting(s, c)) return;
  const said: string[] = [];
  let end = 0;
  for (const q of c.text.matchAll(/[“「『"]([^”」』"\n]+)[”」』"]/gu)) {
    const lead = c.text.slice(end, q.index).trim();
    if (
      /告别|道了别|说了再见|分了手|各自离开|分头行动|独自|回家|我自己|一个人|写|心里|默念|想|自言自语|没说|没敢|没能|发给|传给|草稿/.test(
        lead
      )
    )
      break;
    if (
      lead &&
      !/^(?:[，,。！! ]*)?我(?:挥挥手|摆摆手|说|对你说|跟你说|喊|笑道|补了一句|回头说)[，,：:。！! ]*$/.test(
        lead
      )
    )
      break;
    said.push(q[1]);
    end = q.index + q[0].length;
  }
  const exit = c.text.slice(end);
  if (
    !/道了别|告别|说了再见|各自离开|分头行动/.test(exit) ||
    /只是想|心里|没(?:有)?说|并没|没敢|没能|没讲|草稿|默念|自言自语|没出声|腹诽/.test(exit)
  )
    return;
  return said.join('\n').trim() || undefined;
}

export function messaging(c: Command) {
  if (c.delivered) return true;
  return /发(?:给|了?(?:一?条)?(?:消息|短信|信息)|去)|打电话|传话|寄信|告诉你|留言|写信|联系你|打给你|回你|跟你说/.test(
    c.text
  );
}

const plain = (text: string) => text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, ' ');
const future =
  /如果|要是|假如|明天|明晚|后天|昨天|上次|以后|改天|等会|待会|下回|打算|有空|本来|本想|希望|要不|想去|准备去|要去|(?:不|别|没)去/;
const sceneTime =
  /^(?:(?:(?:[一二两三四五六七八九十百\d]{1,4}(?:分钟|小时|刻钟)|半小时|一会儿|片刻)(?:之|过)?后|今天|当天|天亮(?:后|时)?|天刚亮|日出(?:前|后|时)?|一大早|一早|早上|今晨|今早|清早|清晨|早晨|天黑后|吃过早饭|午前|上午|中午|午后|下午|傍晚|薄暮|晚上|今晚|夜里|夜晚|深夜|此刻|现在|这会儿|一觉醒来)[，,\s]*){1,2}/;
// A narrator can place a meeting on the clock. The prefix has no effect
// on future, quoted, conditional, or cancelled appointments.
const atTime = (v: string) =>
  v
    .trim()
    .replace(sceneTime, '')
    .replace(
      /^(?:[一二两三四五六七八九十零\d]{1,3}点(?:半|[一二三四五六七八九十零\d]{1,3}分)?|\d{1,2}[:：]\d{2})(?:整|钟)?[，,\s]*/u,
      ''
    );

/** Resolve only a standalone statement of attendance. A named destination,
 * quotation, declined invitation or plan to go isn't an implicit arrival. */
export function attendsAppointment(c: Command, statedPeriod: number | undefined) {
  if (c.kind !== 'advance' || c.destination || c.alone) return false;
  // Only remove day parts that expressedPeriod can check against the date.
  // Do not discard an exact hour, a relative delay or an expectation.
  const act = c.text
    .trim()
    .replace(statedPeriod === undefined ? /^(?:今天|现在|此刻)[，,\s]*/u : sceneTime, '')
    .replace(/^我/, '')
    .replace(/[。！!.]+$/u, '');
  if (/^(?:按约|如约|依约)(?:来|赶)?到了?$/u.test(act)) return true;
  return /^(?:准时|按时|按约|如约|依约)?(?:赴了?约|(?:来|赶)?到了?(?:约好|约定)的(?:地点|地方))$/u.test(act);
}
const reunion = /^(?:碰头|碰面|见面|会合|汇合|重逢|见了面|碰了头)/;
function meets(s: Save, words: string) {
  return companion(s).some((p) =>
    ['和', '跟', '同', '与'].some((link) => {
      const phrase = link + p;
      const at = words.indexOf(phrase);
      return at >= 0 && reunion.test(words.slice(at + phrase.length));
    })
  );
}

/** Only an actual rendezvous changes an existing separation. Passing by a
 * place, inviting someone, or saying that you're waiting doesn't. */
export function meetsHere(s: Save, c: Command, place?: string) {
  if (!s.remote || c.alone || !['talk', 'advance', 'move'].includes(c.kind)) return false;
  for (const line of plain(c.text).split(/[。！；!;\n]/)) {
    const prefix = line.split(/碰头|碰面|见面|会合|汇合|重逢|见了面|碰了头/, 1)[0];
    if (
      future.test(prefix) ||
      /要不要|约好|没能|或许|可能|打算|想和|想跟|想与|想同|准备|还没|不想|没见|(?:不|没|没有|不用|别|不再|不必|不愿|不打算)(?:和|跟|同|与)|取消|下周|下个月|明年/.test(
        prefix
      ) ||
      /[?？]|[吧吗]$|(?:碰头|碰面|见面|会合|汇合)(?:之前|以前|的话|未遂|失败|没成功)/.test(line.trim())
    )
      continue;
    if (!/^(?:我(?!们?的)|来到|到达|抵达)/.test(atTime(line))) continue;
    if (
      meets(s, line) &&
      ((place && line.includes(place)) ||
        line.includes(s.location) ||
        /在这里|在这儿|在此|当场|碰了头|见了面/.test(line))
    )
      return true;
  }
  return false;
}

/** A quoted message has two audiences. The player can read their entire
 * input in their journal. Only what was sent enters the companion's turn.
 * A message directed to some other named person is never a reunion. */
export function addressedMessages(s: Save, c: Command) {
  if (c.alone || !['talk', 'move', 'advance', 'leave'].includes(c.kind)) return;
  const toRole: string[] = [];
  let privatePart = false;
  const redacted = c.text.replace(
    /([^。！；？!?，,\n“”「」『』"]{1,65})[：:\s]*[“「『"]([^”」』"\n]+)[”」』"]/gu,
    (all: string, prefix: string, body: string) => {
      const lead = prefix.trim();
      if (
        !body.trim() ||
        /^(?:她|他|它|你|您|对方)/.test(lead) ||
        !/(?:发|回|捎|传|留|寄)[^。！]{0,12}(?:消息|短信|信息|语音|微信|邮件|短讯|口信|私信)|打(?:了个|了)?电话|留言|发去|发给|传讯/.test(
          lead
        )
      )
        return all;
      const recipient = lead.match(
        /(?:给|向|联系)(.{1,18}?)(?=发|回|打|传|留|寄|捎|的(?:短信|消息)|[：:]?$)/
      )?.[1];
      const role = recipient
        ? companion(s).includes(recipient)
        : companion(s).some((p) => lead.includes('回' + p)) ||
          (s.remote && /^(?:我)?(?:发|回复|回了|打了|传讯)/.test(lead));
      if (
        future.test(lead) ||
        /没发|还没|不发|没有|打算|准备|想发|想给|刚要|差点|写好没|草稿/.test(lead) ||
        (recipient && !role)
      ) {
        // A draft or a message explicitly addressed to a different
        // person is not addressed to the companion, even in chat mode.
        privatePart = true;
        return lead.replace(/[：:]\s*$/, '');
      }
      if (role) toRole.push(body.trim());
      return all;
    }
  );
  if (privatePart || toRole.length)
    return { delivered: toRole.join('\n') || undefined, redacted: privatePart ? redacted : undefined };
}

/** Travelling or looking around after leaving is private unless the player
 * explicitly sends word. A separate command can mark free prose as private. */
export function solo(s: Save, c: Command) {
  if (!s.remote) return false;
  if (c.kind === 'quiet' || c.alone) return true;
  return ['move', 'use', 'divert'].includes(c.kind) && !messaging(c);
}

const residence = /(?:住处|住所|套间|小屋|公寓|房间|住宅|家|卧室|出租屋|租屋|家门口|宿舍|阁楼|客房)$/;
function homeOf(s: Save, person: string) {
  const choices = s.places.filter((p) => p.startsWith(person) && residence.test(p));
  if (choices.length === 1) return choices[0];
}
export function playerHome(s: Save) {
  const player = s.seed.player || '我';
  return homeOf(s, player) || player + '的住处';
}
/** Explicitly withholding a journey is equivalent to solo exploration.
 * Don't treat a quote, or someone else withholding a fact, as a departure. */
export function privateArrival(s: Save, c: Command, place?: string) {
  const narration = plain(c.text);
  if (
    place === playerHome(s) &&
    !/(?:我们|一起|一块|跟我|[带和][你她他它])[^，。]{0,10}回(?:到)?(?:我|自己)?(?:的)?家/.test(narration)
  )
    return true;
  const fragments = narration.split(/[，。！？；,\n]/).map(atTime);
  return fragments.some((fragment) => {
    const part =
      /^(?:我)?(?:全程|悄悄|故意|也|并|事先)?(?:(?:没有|没|未|不曾)(?:事先|提前|特意)?(?:告诉|通知|告知|跟|和|对|让)|瞒着)(.+)$/.exec(
        fragment
      );
    return (
      !!part &&
      companion(s).some((name) => part[1] === name || part[1] === name + '说' || part[1] === name + '知道')
    );
  });
}
export function atDoor(s: Save, c: Command) {
  if (!s.book.name) return false;
  const words = c.text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, ' ');
  return (
    words.includes(s.book.name + '家') && /敲(?:响|开|了|了敲)?[^，。]{1,18}门|门槛外|站在.+门口/.test(words)
  );
}

/** Resolve only explicit player movement. The last move wins, but a short
 * place name (e.g. "画室" in "桥上的画室") must have a unique referent.
 * No generative inference here: an invitation is not a trip. */
type Purpose = { place: string; route: string; rest: string };
export function travelInProse(s: Save, c: Command, pending?: Purpose[]) {
  if (!['talk', 'advance', 'leave', 'act', 'quiet'].includes(c.kind) || !c.text) return;
  const clauses = plain(c.text).split(/[。！；!;\n]/);
  let found: string | undefined;
  for (const clause of clauses) {
    // Future plans after a comma cannot undo a completed arrival. A
    // conditional premise before the trip still governs the rest of it.
    if (/[,，]\s*(?:可以|行不行|好不好|行|好|成|如何|怎么样)[吗呢吧？?]*$/.test(clause.trim())) continue;
    let playerSubject = false;
    for (const fragment of clause.split(/[，,]/)) {
      if (future.test(fragment) || /[?？]|[吗呢吧]$/.test(fragment.trim())) break;
      let spoken = atTime(fragment);
      // Compound subjects convey the player's movement. They cannot
      // silently end a separation, or turn quoted speech into a trip.
      if (!s.remote) {
        const together = spoken.match(/^我(?:跟着?|和|同|与|带着?|领着?|陪着?|拉着|牵着)/)?.[0];
        const partner = together && companion(s).find((p) => spoken.startsWith(together + p));
        if (together && partner) {
          const tail = spoken.slice(together.length + partner.length);
          // “带她走进” reports arrival. “带她去吧” and
          // “带她去看电影” can still be mere proposals.
          if (
            !/^我(?:带|领|陪|拉|牵)/.test(together) ||
            /^(?:一起|一块儿?|一道)?(?:来到了?|走进|走到|前往|抵达|回到|赶到|去了|到了)/.test(tail)
          )
            spoken = '我们' + tail;
        }
        spoken = spoken.replace(/^我们(?:俩|两个)?(?:一起|一块儿?|一道)?/u, '我们');
      }
      if (/^我(?!们?的)/.test(spoken)) playerSubject = true;
      else if (/^(?:她|他|它|大家|你)/.test(spoken) || (s.book.name && spoken.startsWith(s.book.name)))
        playerSubject = false;
      const movement = spoken
        .replace(/^(?:头一次|第一次)/, '')
        .replace(
          /^(我们?)沿着?(?![^，。？?]{0,16}(?:准备|打算|想|要|不|没|可能|如果|是否|看到|看着|见|望着|盯着|听说|目送|他|她|你))[^，。？?]{1,16}?(?=走到|走进|抵达|回到|赶到|来到)/u,
          '$1'
        )
        .replace(
          /^(我(?:们)?(?:又|已经|就|正)?)(?:(?:扛|拎|背|拿|提|带|拉|领|推|抱|捧|骑|开|撑|揣|牵)着|(?:带|拿|背|扛|拎|揣|骑|提)上)(?![^，。？?]*(?:想|要|打算|希望|本该|准备|不|没))[^，。？?]{1,12}?(?=前往|走进|走到|来到|抵达|回到|赶到|去了)/u,
          '$1'
        );
      if (
        atDoor(s, c) &&
        movement.includes(s.book.name + '家') &&
        /^(?:我)?(?:敲(?:开|响|了敲|了)?|站在|到|走到|来到)/.test(movement)
      ) {
        const home = homeOf(s, s.book.name);
        if (home) found = home;
        continue;
      }
      // Private journeys can end somewhere outside the starting map.
      // A new place will still be checked by the ordinary travel guard.
      if (
        (playerSubject || solo(s, c) || c.alone) &&
        /^(?:我(?:们)?)?(?:自己|独自|一个人|一起|先|然后|随后|终于|已经|就|又|下楼|上楼|转身|径直|直接)*回(?:到)?(?:自己(?:的)?)?家(?:了|里)?(?:$|做|煮|烧|洗|睡|吃|收|等|拿|换|写|读|休息|准备|找|看|开|关|把|冲|躺)/.test(
          movement
        )
      ) {
        found = playerHome(s);
        continue;
      }
      const move = movement.match(
        /^(?:(?:今天|今早|今晚|清早|清晨|早晨|早上|上午|午前|中午|午后|下午|傍晚|薄暮|晚上|夜里|夜晚|深夜|现在|这会儿|轮到|然后|于是|随后|已经|就|先|还|直接|改|独自|自己|一个人|一早|正|准时|如约|按时|我(?:们)?))*?(?:前往|走进|走到|来到|抵达|到了|回到|回去|赶到|留在|守着|守在|去了|去|回|到)(.+)$/u
      );
      if (
        !move ||
        (!/我|轮到|今天|^(?:前往|走进|走到|来到|抵达)/.test(fragment) &&
          !(
            playerSubject &&
            /^(?:然后|终于|随后|已经|再|直接|先|就)?(?:到了?|回到|抵达|走到|去了?|赶到)/.test(movement)
          ))
      )
        continue;
      const text = move[1].trim();
      const matches = s.places
        .flatMap((place) => {
          const alias = place.split('的').at(-1)!;
          return [...new Set([place, ...(alias.length >= 2 ? [alias] : [])])]
            .filter(
              (x) =>
                text.startsWith(x) &&
                (/^(?:$|了|去|看|坐|替|等|帮|给|买|吃|请|打|听|迎|借|取|接|拿|找|问|上班|休息|干活|工作|值班|值夜班|上夜班|整理|交|陪|送|守|修|读|试|聊|敲|学习?|练|上课|租|跑|玩|逛|游|参观|准备|参加|报名|拜访|取回|散步|打听|办|做|画|写|跳|唱|跟随|拍)/.test(
                  text.slice(x.length)
                ) ||
                  (/^[和跟与同]/.test(text.slice(x.length)) && meets(s, text.slice(x.length))))
            )
            .map((x) => ({ place, matched: x.length }));
        })
        .sort((a, b) => b.matched - a.matched);
      if (matches.length && matches[0].matched !== matches[1]?.matched) found = matches[0].place;
      if (!found && pending && !matches.length) {
        const place = s.places.filter((p) => text.startsWith(p)).sort((a, b) => b.length - a.length)[0];
        const rest = place && text.slice(place.length);
        if (
          !rest ||
          rest.length > 54 ||
          place === s.location ||
          /^(?:的|边|附近|旁|那边|对面|前|后|门|外|方向|那条|隔壁|楼|上面|下面|左|右|路|途中|时|之前|以前|以后|之后|的话|好|行|怎么|吗|能|可以)/.test(
            rest
          )
        )
          continue;
        pending.push({ place, route: spoken, rest });
      }
    }
  }
  return found;
}

/** An uncommon verb right after a mapped place might be an activity
 * there, or a continuation of a different place name. Only ask about
 * an explicit journey that passed the subject/time/quotation filters.
 * The reader cannot supply a location or expand the map. */
export async function resolveTravel(s: Save, c: Command, model: Model, signal?: AbortSignal) {
  const choices: Purpose[] = [];
  const found = travelInProse(s, c, choices);
  if (found || !choices.length) return found;
  const { place, route, rest } = choices.at(-1)!;
  try {
    const result = await model.ask<{ activity: string; destination: 'here' | 'other' }>(
      {
        name: 'arrival',
        temperature: 0.05,
        maxTokens: 100,
        instruction:
          '判断当前玩家是否已前往给出的完整地点做某事。只有地名后紧接在当地做的动作，才选 here 并摘出该动作。地名只是另一个地址的一部分、谈到、准备、经过、邀请、疑问或不确定时选 other。不能增写。',
        data: { 原文片段: route, 地图地点: place },
        fields: {
          activity: '逐字摘录地名之后在此地做什么，以动词开头，否则空',
          destination: { one: ['here', 'other'] },
        },
      },
      signal
    );
    if (result.destination === 'here' && result.activity.length >= 2 && rest.startsWith(result.activity))
      return place;
  } catch (error) {
    if (!(error instanceof FormatError)) throw error;
  }
}

/** Free prose with a second action is still delivered to the writer intact. */
export function playerInput(s: Save, text: string): Command {
  const line = text.trim();
  const phrase = line.replace(/[！。!.]+$/u, '');
  if (soloPrefix.test(line)) return { ...command('quiet', line.replace(soloPrefix, '')), alone: true };
  const travel = line.match(travelPrefix);
  if (travel) {
    const body = travel[1].trim();
    // A known name may itself contain spaces or start with a shorter
    // place name. Keep the rest as player speech, never as map metadata.
    const exact = body.replace(/[！。!.]+$/u, '');
    if (s.places.includes(exact)) return { ...command('move'), destination: exact };
    const divider = body.search(/[|｜\r\n]/u);
    if (divider > 0)
      return {
        ...command('move', body.slice(divider + 1).trim()),
        destination: body.slice(0, divider).trim(),
      };
    const known = s.places
      .filter((p) => p && body.startsWith(p) && /^[\s，。；、：:|｜]/u.test(body.slice(p.length)))
      .sort((a, b) => b.length - a.length)[0];
    const split = body.search(/[，。；]/u);
    const name = known || (split > 0 ? body.slice(0, split) : exact);
    const action = body.slice(name.length).replace(/^[\s，。；、：:|｜]+/u, '');
    return { ...command('move', known || split > 0 ? action : ''), destination: name.trim() };
  }
  for (const p of s.places) {
    if (
      p !== s.location &&
      ['我去', '我前往', '前往', '我走到', '我来到', '我走进', '我现在去', '我们去'].some(
        (x) => phrase === x + p
      )
    )
      return { ...command('move', line), destination: p };
  }
  if (!s.remote && /^(?:我们)?(?:先)?(?:暂时分开|暂时分别|分头行动|各忙各的)(?:吧)?$/.test(phrase))
    return command('leave', line);
  if (s.remote && /^(?:我们)?(?:在这里|就地)(?:会合|碰面|见面)(?:吧)?$/.test(phrase))
    return { ...command('meet', line), destination: s.location };
  if (/^\/(?:跳过|skip)$|^(?:跳过这一幕|跳出这一幕|不想再解释这一幕)$/i.test(phrase))
    return command('divert');
  if (/^\/(?:安静|quiet)$/i.test(phrase)) return command('quiet');
  if (/^\/(?:行动|act)$/i.test(phrase)) return command('act');
  return command('talk', line);
}
