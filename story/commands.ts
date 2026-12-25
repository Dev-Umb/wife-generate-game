import { command, type Save, type Command } from './types.ts';

// Also recognise a full-width slash and Chinese text without an intervening
// space. Never fall through to shared dialogue for a private command.
export const soloPrefix = /^\s*[／/](?:独行|solo\b)[：:\s]*/i;

export function parting(c: Command) {
  if (!['talk', 'advance'].includes(c.kind)) return false;
  const text = c.text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, '');
  if (/如果|假如|明天|不想|不去|没有|并没|还没|以后|[?？]/.test(text)) return false;
  return /我(?:和|跟|向)她(?:道了别|告别|说了再见)|我(?:自己|独自|一个人)(?:去|走到|前往|来到|回到|去了|(?:上下楼|下楼|上楼)?回家)|我们(?:分了手|各自离开|分头行动)/.test(
    text
  );
}

export function messaging(c: Command) {
  return /发(?:给|了?(?:一?条)?(?:消息|短信|信息)|去)|打电话|传话|寄信|告诉你|留言|写信|联系你|打给你|回你|跟你说/.test(
    c.text
  );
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
export function travelInProse(s: Save, c: Command) {
  if (!['talk', 'advance', 'leave', 'act', 'quiet'].includes(c.kind) || !c.text) return;
  const clauses = c.text.replace(/[“「『‘"]([^”」』’"\n]*)[”」』’"]/g, ' ').split(/[。！；!;\n]/);
  let found: string | undefined;
  for (const clause of clauses) {
    if (
      /如果|要是|假如|明天|后天|昨天|上次|以后|改天|等会|待会|下回|打算|有空|本来|本想|希望|要不|(?:不|别|没)去|[?？]|[吗呢吧]$/.test(
        clause.trim()
      )
    )
      continue;
    for (const fragment of clause.split(/[，,]/)) {
      const movement = fragment
        .trim()
        .replace(
          /^(?:天亮(?:后|时)?|一大早|日出(?:前|后|时)?|吃过早饭|天刚亮|今晨|头一次|第一次|一觉醒来)/,
          ''
        )
        .replace(
          /^(我(?:们)?(?:又|已经|就|正)?)(?:扛|拎|背|拿|提|带|拉|领|推|抱|捧|骑|开|撑|揣|牵)着(?![^，。？?]*(?:想|要|打算|希望|本该|准备|不|没))[^，。？?]{1,12}?(?=前往|走进|走到|来到|抵达|回到|赶到|去了)/u,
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
        (solo(s, c) || c.alone) &&
        /^(?:我)?(?:自己|独自|一个人)?(?:下楼|上楼|转身|径直|直接)?回(?:到自己)?家(?:了|里)?$/.test(movement)
      ) {
        const player = s.seed.player || '我';
        found = homeOf(s, player) || player + '的住处';
        continue;
      }
      const move = movement.match(
        /^(?:(?:今天|今早|今晚|清早|清晨|早晨|早上|上午|午前|中午|午后|下午|傍晚|薄暮|晚上|夜里|夜晚|深夜|现在|这会儿|轮到|然后|于是|随后|已经|就|先|还|直接|改|独自|自己|一个人|一早|正|我(?:们)?))*?(?:前往|走进|走到|来到|抵达|到了|回到|回去|赶到|留在|守着|守在|去了|去|回|到)(.+)$/u
      );
      if (!move || !/我|轮到|今天|^(?:前往|走进|走到|来到|抵达)/.test(fragment)) continue;
      const text = move[1].trim();
      const matches = s.places
        .flatMap((place) => {
          const alias = place.split('的').at(-1)!;
          return [...new Set([place, ...(alias.length >= 2 ? [alias] : [])])]
            .filter(
              (x) =>
                text.startsWith(x) &&
                /^(?:$|了|去|看|坐|替|等|帮|给|买|吃|请|打|听|迎|借|取|接|拿|找|上班|休息|干活|工作|值班|整理|交|陪|送|守|修|读|听|看看|试|聊|敲)/.test(
                  text.slice(x.length)
                )
            )
            .map((x) => ({ place, matched: x.length }));
        })
        .sort((a, b) => b.matched - a.matched);
      if (matches.length && matches[0].matched !== matches[1]?.matched) found = matches[0].place;
    }
  }
  return found;
}

/** Free prose with a second action is still delivered to the writer intact. */
export function playerInput(s: Save, text: string): Command {
  const line = text.trim();
  const phrase = line.replace(/[！。!.]+$/u, '');
  if (soloPrefix.test(line)) return { ...command('quiet', line.replace(soloPrefix, '')), alone: true };
  const travel = phrase.match(/^\/(?:去|go)\s+(.+)$/i);
  if (travel) return { ...command('move'), destination: travel[1].trim() };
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
