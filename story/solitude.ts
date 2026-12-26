import { grams, privateTurn, norm } from './memory.ts';
import { timeOf, type Save, type Command } from './types.ts';
import { localGuest } from './cast.ts';

/** What the player saw last time. Never selected by the companion's
 * index. The narrator sees witnessed events, not unsent journal entries,
 * the other person's plans, or text suppressed by the reader. */
export function soloHistory(s: Save, c: Command) {
  const muted = new Set(s.episodes.filter((e) => e.suppressed || e.supersededBy).flatMap((e) => e.source));
  const terms = grams(norm(c.text));
  const candidates = s.turns.filter((t) => privateTurn(t) && !muted.has(t.id) && !t.scene.line);
  const here = candidates.filter((t) => t.location === s.location);
  const ids = new Set(here.slice(-2).map((t) => t.id));
  // A conversation can resume on a later visit. Look up a matching cue
  // without presuming that the NPC heard anything from another place.
  const prior = here
    .filter((t) => !ids.has(t.id))
    .map((t) => {
      const keys = grams(norm([t.scene.title, ...t.scene.cues].join(' ')));
      const score = [...keys].filter((g) => terms.has(g) && !s.location.includes(g)).length;
      return { id: t.id, score };
    })
    .reverse()
    .sort((a, b) => b.score - a.score)[0];
  if (prior?.score) ids.add(prior.id);
  return here
    .filter((t) => ids.has(t.id))
    .map((t) => ({
      id: 'scene:' + t.id,
      day: t.day,
      time: timeOf(t.period),
      input: t.text,
      result: t.scene.action,
    }));
}

// When the reader waits for a decision, provide the response itself.
// A refusal or a concrete counter-offer can move the story forward.
export function wantsReply(text: string, s?: Save) {
  const action = text.replace(/[“「『"][^”」』"\n]*[”」』"]/g, '');
  if (/不(?:再)?等|没等|不想听|没听|没问|不问|如果|假如|以后再|默默问|问自己|在心里/.test(action))
    return false;
  if (/自言自语|想象|心想|回想|写下|写信|留了?言|发消息|打电话|背诵|练习|假装/.test(action)) return false;
  if (s && localGuest(s, text)) return true;
  if (
    /等(?:待)?[^。！？；]{0,15}(?:说完|开口|作答|表态|把话说完)/.test(action) &&
    /[？?]|答复|回复|回答|怎么说/.test(text)
  )
    return true;
  return /(?:等(?:待|到)?|听(?:完|听|到)?|讨|要|请|让|给出|听取|得到|收到)[^。！？；]{0,22}(?:答复|回应|回复|回话|回答|答话|答应|决定|结果|回信|说法|开价|条件|最后.{0,5}句话|怎么说|怎么答|报个价)|(?:我(?:便|转而|又|就|当面|直接)?|当场)(?:问|询问|追问|打听)(?!自己|了自己)|我[^。！？；]{0,16}(?:喊住|叫住|向|找)[^。！？；]{1,10}(?:询问|问道|打听|追问|请教|问了)|(?:行不行|同不同意|答不答应|肯不肯|去不去)[，,。]?(?:今天|现在|当场)?(?:说定|给个|说清楚)/.test(
    action
  );
}

export function localReplyIssue(s: Save, c: Command, action: string) {
  if (/^[她他它](?!们|的)/.test(action))
    return '独处时称玩家为「你」。若是现场的人在行动，先写出此人的称呼，不用代词起句。';
  if (!wantsReply(c.text, s)) return '';
  const voice = /[“「『‘"']([^”」』’"'\n]{1,108})[”」』’"']/u.exec(action);
  if (
    !voice ||
    !action.slice(0, voice.index).trim() ||
    /(?:^|[，。；])你(?:说|答|问|喊)/.test(action.slice(0, voice.index)) ||
    /(?:等待|等着|等他|等她|没(?:有)?(?:回答|答复)|沉默不语|没有(?:开口|表态))/.test(
      action.slice(0, voice.index)
    ) ||
    /^(?:嗯|呃|唔|哦|哎|稍等|等一下|再说|让我想想|容我想想|再考虑考虑)?[。，！？…~\s]*$/.test(voice[1])
  )
    return '玩家已经听完。写现场受询人的称呼和一句带引号的原话，说出具体结果、拒绝的原因或不同条件。不要复述问题或写等待。';
  if (s.seed.player && action.startsWith(s.seed.player))
    return '不要替玩家作答。先点明现场受询人的身份或称呼，再写这个人的原话。';
  return '';
}
