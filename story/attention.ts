import { grams, norm, isMuted } from './memory.ts';
import { weekOf, type Save, type Command } from './types.ts';

/** Keep an established way of addressing someone without turning it into
 * a prefix on every single reply. Never rewrite recorded quotations. */
export function varyAddress(s: Save, c: Command, line: string) {
  const name = s.seed.player.trim();
  const addressed = (v: string) => v.startsWith(name) && /^[，,、]\s*\S/.test(v.slice(name.length));
  if (!name || !addressed(line) || /叫我|喊我|叫我的|全名|称呼我|我的名字|原话|原样|逐字|怎么叫/.test(c.text))
    return line;
  const prior = s.turns.filter((t) => t.scene.line && !isMuted(s, t.id)).slice(-2);
  if (!prior.length || !prior.some((t) => addressed(t.scene.line))) return line;
  const rest = line.slice(name.length + 1).trim();
  return norm(rest).length >= 2 ? rest : line;
}

/** A recurring incidental prop can take over both the narrator's imagery
 * and the character's offstage life. Count distinct appearances in actual
 * prose, not appearances in a summary, a rejected plan, or an option. */
export function restingTopics(s: Save, input = '') {
  if (/还记得|记不记得|想起来|上次|刚才|你说过|那天|接着说|继续讲|再来一|再讲/.test(input)) return [];
  const recent = s.turns.filter((t) => !isMuted(s, t.id)).slice(-8);
  if (recent.length < 3) return [];
  const closed = s.turns.some(
    (t) => weekOf(t.day) === weekOf(s.day) && t.scene.goalProof && !isMuted(s, t.id)
  );
  const ongoing = [
    input,
    closed ? '' : s.goal,
    s.book.name,
    s.book.identity,
    s.book.world,
    s.book.law,
    s.seed.world,
    s.seed.rules,
    s.seed.player,
    s.seed.playerRole,
    ...s.book.cast,
    ...s.places,
    ...s.episodes
      .filter(
        (e) => e.pinned && e.owner !== 'player' && !e.suppressed && !e.source.some((x) => isMuted(s, x))
      )
      .flatMap((e) => e.cues),
    ...s.threads.filter((t) => t.state === 'open' && !isMuted(s, t.source)).map((t) => t.text),
  ].join(' ');
  const scenes = recent.map((t) => norm(t.scene.action + t.scene.line));
  const keys = new Set(
    recent
      .flatMap((t) => t.scene.cues)
      .flatMap((key) => {
        const word = norm(key);
        return [word, ...grams(word, 3)];
      })
  );
  const diaries = s.episodes
    .filter((ep) => ep.owner === 'character' && ep.day > 0 && !ep.suppressed)
    .slice(-3)
    .map((ep) => norm(ep.body || ''));
  const cooled: string[] = [];
  for (const w of keys) {
    if (
      w.length < 2 ||
      w.length > 12 ||
      ongoing.includes(w) ||
      /我|你|她|他们|谁|打算|决定|还是|有点|刚才|新的|对方|手中|赶紧|夜晚|清晨|明天|昨天|今天|放下|拿起|看着|走向|知道|时候|准备|突然|紧张|犹豫|开心|没有|自己|再次/.test(
        w
      )
    )
      continue;
    const hits = scenes.filter((t) => t.includes(w)).length;
    const repeats = diaries.filter((t) => t.includes(w)).length;
    const usedLately = scenes.slice(-4).filter((t) => t.includes(w)).length;
    if (usedLately && (hits >= 3 || (hits >= 2 && repeats >= 2))) cooled.push(w);
  }
  // Allow direct callbacks even under an abbreviated noun.
  return cooled
    .filter(
      (w) =>
        !cooled.some((short) => short !== w && w.includes(short)) &&
        !(input && w.length > 2 && (input.includes(w.slice(-2)) || input.includes(w.slice(0, 2))))
    )
    .slice(0, 10);
}
export const containsTopic = (topics: string[], text: string) => {
  const content = norm(text);
  return topics.some((w) => content.includes(w));
};

export function activePlan(s: Save, resting: string[]) {
  const keep = (part: string) => (containsTopic(resting, part) ? undefined : part);
  return { intent: keep(s.plan.intent), friction: keep(s.plan.friction), pressure: keep(s.plan.pressure) };
}
