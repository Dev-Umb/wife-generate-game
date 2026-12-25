import type { Save, Turn } from './types.ts';

/** Some questions explicitly name the thing being named. The person
 * choosing the name is not enough to identify its owner. Keep an earlier
 * shared shot as a bridge for "I called it ...". Only use the name of a
 * concrete referent when the question supplies one. */
export function namingSubject(text: string) {
  const candidate =
    text.match(
      /(?:给|为)([\p{Script=Han}]{2,14}?)(?:起|取|想|编|选|改)(?:过|的|了|好|了个|了一个)?(?:个|什么|的那个|的什么)?(?:名|外号|绰号)/u
    )?.[1] ??
    text.match(
      /(?:养|收养|领养|捡到|救|捡|带回)(?:过|了)?的(?:那|这)?(?:[一两])?[只个条头匹位]?([\p{Script=Han}]{2,8}?)(?:的名字|叫(?:什么|啥)|取名)/u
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
    if (
      !/(?:名[称字儿]?|外号|绰号|叫啥|叫什么|告诉我|说来听听|取的什么)/.test(topic.scene.line) ||
      !/[?？]|说说|听听|告诉我|揭晓|请讲|想听|愿闻|想知道/.test(topic.scene.line)
    )
      continue;
    const subject = namingSubject(topic.text);
    if (!subject || !/我.{0,6}(?:给|为)/.test(topic.text) || !/起|取|改/.test(topic.text)) continue;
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
  const subject = namingSubject(query);
  const links = nameExchanges(s, hidden).filter((link) => {
    if (day && link.disclosure.day !== day) return false;
    if (subject) return link.subject === subject;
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
