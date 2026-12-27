import { calledGuest } from './reference.ts';
import { castName } from './voices.ts';
import type { Chapter, Save, Turn } from './types.ts';

/** A coda shows what changed through the character's own words or a
 * witnessed gesture. The model can select moments, never write a verdict
 * about how the player feels. */
function moment(t: Turn) {
  const directed =
    /(?:你|您|我们|咱们|一起|两个人|彼此|对方|互相|两人|陪我|等我|再来|下次|算我一个|喊我|叫我)/;
  const { line, action } = t.scene;
  if (line && line.length <= 85 && directed.test(line)) return '「' + line + '」';
  if (!t.remote && action.length <= 90 && directed.test(action)) return action;
  return '';
}

/** A line containing 你 may be addressed to someone else at the table.
 * Keep mentions of a guest. Skip a clear vocative or an exchange staged
 * solely between the speaker and a guest, without a player prompt. */
function concernsPlayer(s: Save, t: Turn) {
  const { action, line } = t.scene;
  if (calledGuest(s, line)) return false;
  if (t.remote || t.text || /你|您/.test(action)) return true;
  const player = s.seed.player;
  if (player && player !== '我' && (action.includes(player) || line.startsWith(player))) return true;
  return !s.book.cast.map(castName).some((name) => name && name !== player && action.includes(name));
}

export function relationshipChoices(s: Save, turns: Turn[]) {
  const choices = turns.filter((t) => moment(t) && concernsPlayer(s, t));
  return choices.length <= 24 ? choices : [...choices.slice(0, 5), ...choices.slice(-19)];
}
export const relationshipData = (choices: Turn[]) => choices.map((t, i) => [String(i + 1), t.day, moment(t)]);

function pair(turns: Turn[]) {
  if (!turns.length || turns.length > 2) return;
  const lines = turns.map(moment);
  if (lines.some((line) => !line) || new Set(lines).size !== lines.length) return;
  const text = lines.length === 2 ? '从' + lines[0] + '到' + lines[1] : lines[0];
  return { text, source: turns.map((t) => t.id) };
}
export function chooseBond(choices: Turn[], selection?: { first: string; last: string }) {
  if (!selection) return;
  const first = Number(selection.first),
    last = Number(selection.last);
  if (!Number.isInteger(last) || !Number.isInteger(first) || first < 0 || !choices[last - 1] || first >= last)
    return;
  return pair(first ? [choices[first - 1], choices[last - 1]] : [choices[last - 1]]);
}

/** The caption is not independent evidence. Rebuild it from the visible
 * sources, in order, to reject edits, omissions and cross-week references. */
export function readBond(visible: Turn[], bond?: Chapter['bond'], s?: Save) {
  if (!bond) return;
  const turns = visible.filter((t) => bond.source.includes(t.id));
  // Old archives keep their original sources. Reassess the addressee
  // when displaying or recalling a caption, not during format validation.
  if (s && !turns.every((t) => concernsPlayer(s, t))) return;
  const current = pair(turns);
  if (
    current &&
    current.text === bond.text &&
    current.source.length === bond.source.length &&
    current.source.every((id, i) => id === bond.source[i])
  )
    return current;
}
