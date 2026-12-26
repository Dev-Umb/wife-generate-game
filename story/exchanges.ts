import type { Save, Turn } from './types.ts';

/** Some questions explicitly name the thing being named. The person
 * choosing the name is not enough to identify its owner. Keep an earlier
 * shared shot as a bridge for "I called it ...". Only use the name of a
 * concrete referent when the question supplies one. */
export function namingSubject(text: string) {
  const candidate =
    text.match(
      /(?:给|为|替)([\p{Script=Han}]{2,14}?)(?:起|取|想|编|选|改)(?:过|的|了|好|了个|了一个)?(?:个|什么|的那个|的什么)?(?:名|外号|绰号)/u
    )?.[1] ??
    text.match(
      /(?:养|收养|领养|捡到|救|捡|带回)(?:过|了)?的(?:那|这)?(?:[一两])?[只个条头匹位]?([\p{Script=Han}]{2,8}?)(?:的名字|叫(?:什么|啥)|取名)/u
    )?.[1] ??
    // "那张照片，我给它起了个名字" carries the subject across a
    // clause. Do not follow the pronoun past a second topic or speaker.
    text.match(
      /(?:这|那|第[一二三四五六七八九十\d]+)[张台只个本幅件顶辆座间封把条]([\p{Script=Han}]{2,12})[，,]\s*(?:后来|当时|那天)?我(?:昨夜|昨天|昨晚|后来|当时|曾经|那天|偷偷|亲自)?(?:给|为)它(?:取|起|改)(?:了|过|的)?(?:一个|个|什么|的什么)?(?:名|外号|绰号)/u
    )?.[1];
  if (!candidate) return;
  const name = candidate
    .replace(
      /(?:当时|后来|曾经|当初|以前|上次|亲自|自己|刚刚|好像|到底|原来|偷偷|临时|重新|究竟|的|又|还|都|也)+$/u,
      ''
    )
    .slice(-2);
  if (
    name.length < 2 ||
    /[你我他她它这那谁哪什么]/u.test(name) ||
    /朋友|家人|那个|名字|东西|孩子|两个|一次/.test(name)
  )
    return;
  return name;
}

/** “你替它取过什么名” asks who coined the name. Merely repeating
 * someone else's answer later doesn't turn the speaker into its author. */
export function roleNamingSubject(text: string) {
  if (/猜|要不要|帮我|不如|要不|重新|再给|想请|能不能|愿意|改成|更正/.test(text)) return;
  const phrase = text.match(
    /你(?:那天|当时|亲自|上周|之前|昨天|先前|上次|曾经)*(?:为|替|给)[\p{Script=Han}]{2,14}?(?:起|取|编|想|选)(?:的|过|了)(?:个|什么|的什么|的那个|一个)?(?:名字?|绰号|外号)/u
  );
  if (phrase) return namingSubject(phrase[0]);
}

/** A question may identify an object, but only a later disclosure can
 * establish its name. Build these edges from visible turns on demand so
 * saved forks, forgotten events and a later correction cannot leave
 * independent copies of a private fact behind. */
export interface NameExchange {
  topic: Turn;
  disclosure: Turn;
  subject: string;
  name: string;
}
export function nameExchanges(s: Save, hidden: Set<string>) {
  const links: NameExchange[] = [];
  for (let i = 1; i < s.turns.length; i++) {
    const topic = s.turns[i - 1],
      disclosure = s.turns[i];
    if (topic.day !== disclosure.day || hidden.has(topic.id) || hidden.has(disclosure.id)) continue;
    const asked =
      /(?:名[称字儿]?|外号|绰号|叫啥|叫什么|告诉我|说来听听|取的什么)/.test(topic.scene.line) &&
      /[?？]|说说|听听|告诉我|揭晓|请讲|想听|愿闻|想知道/.test(topic.scene.line);
    // When the player invited a guess, only an explicit, declarative
    // naming by that player on the next turn can correct the guess.
    const title = disclosure.text
      .trim()
      .match(
        /^[“「『"‘']?\s*(?:它叫|叫做|就叫|叫|名字是|名字叫|我叫它)[《“「『"‘']([^》”」』"’'\n]{2,20})[》”」』"’'](?=[。！.!]|[”」』"’']?$)/
      )?.[1];
    if (!asked && !(title && /(?:你猜|猜猜).{0,20}(?:叫什么|叫啥|名|外号|绰号)/.test(topic.text))) continue;
    const subject = namingSubject(topic.text);
    if (!subject || !/我.{0,6}(?:给|为)/.test(topic.text) || !/起|取|改/.test(topic.text)) continue;
    if (title) {
      links.push({ topic, disclosure, subject, name: title });
      continue;
    }
    const match = disclosure.text
      .trim()
      .match(
        /^[“「『"‘']?\s*(?:它叫|叫做|就叫|叫|是|名字是|名字叫|我叫它)?[“「『"‘']?([\p{L}\p{N}·]{2,14})(?=[”」』"’'。，！.!]|$)/u
      );
    const name = match?.[1];
    if (
      !name ||
      /不知道|没想好|不记得|算了|秘密|不告诉|猜|不是|其实|忘|不对|现在|明天|好吧|等一下|我|你|没取|没有|等等|不说/.test(
        name
      )
    )
      continue;
    // A short sentence alone might be a joke/refusal. Require a matching
    // index term or an explicit name marker, never a guessed word.
    if (
      !(disclosure.scene.anchors ?? []).includes(name) &&
      !/(?:它叫|叫做|就叫|名字是|名字叫|我叫它)/.test(match![0])
    )
      continue;
    links.push({ topic, disclosure, subject, name });
  }
  return links;
}

export function exchangeFor(s: Save, hidden: Set<string>, query: string, day?: number) {
  // An invitation to guess (or to recall a past guess) has a different
  // answer from the title subsequently disclosed by the player.
  if (/你.{0,10}猜|猜猜|猜过|猜的/.test(query) || roleNamingSubject(query)) return;
  const subject = namingSubject(query);
  const links = nameExchanges(s, hidden).filter((link) => {
    if (day && link.disclosure.day !== day) return false;
    if (subject) return link.subject === subject || link.subject.at(-1)! + '子' === subject;
    return (
      query.includes(link.subject) ||
      (link.subject.length === 2 && query.includes(link.subject.at(-1)! + '子'))
    );
  });
  if (links.length !== 1) return;
  const link = links[0];
  // Avoid silently restoring an old name after a rename in a later
  // encounter. Leave ambiguous queries for the ordinary recall reader.
  const changed = s.turns
    .slice(s.turns.indexOf(link.disclosure) + 1)
    .some(
      (t) =>
        !hidden.has(t.id) &&
        (!day || t.day === day) &&
        /改名|改叫|改成|取名|起名|更名|改口|不叫|新名字|现在叫|不再叫|重新取/.test(t.text) &&
        (t.text.includes(link.subject) || t.text.includes(link.name))
    );
  if (!changed) return link;
}
