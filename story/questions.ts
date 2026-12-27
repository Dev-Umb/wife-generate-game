/** Separate a quoted question from completed actions and earlier remarks.
 * Keep the entire input for storytelling. This narrower view only decides
 * if an explicit lookup is called for. Two real questions stay together. */
export function questionFocus(text: string) {
  const speech = Array.from(text.matchAll(/[“「『"]([^”」』"\n]+)[”」』"]/gu), (m) => m[1]);
  if (speech.length < 2) return text;
  const last = speech.at(-1)!;
  if (!/[?？]/.test(last) || speech.slice(0, -1).some((line) => /[?？]|还记得|记不记得/.test(line)))
    return text;
  if (/(?:打算|准备|想去|要[去哪排找]|会去)/.test(last)) return last;
  // A lead-in can supply the day or the subject of an elliptical question.
  if (/那[天个时次件晚]|当时|之前|那会|原话|来着|它|约的|哪天|几点|记得/.test(last)) return text;
  return last;
}

/** “我说过……怎么办来着？” asks about a past answer, not for
 * fresh advice. A hypothetical new problem remains a normal turn. */
export const recallingAdvice = (text: string) =>
  /(?:[你我](?:们)?(?:当时|之前|昨天|昨晚|上次|那天)?(?:说|提|教|告诉|答应)|记得|说过).{0,58}(?:怎么办|该怎么|要怎么|怎么做|怎么用).{0,9}(?:来着|过|记得|[？?])/.test(
    text
  ) && /当时|之前|昨天|昨晚|上次|那天|说过|来着/.test(text);

export const asksOriginal = (text: string) => /原话|原文|逐字|一字不差|原句|复述|再念/.test(text);

/** Only a separate, earlier question may be answered aloud. In
 * “还记得吗？点点头就好” the question itself is confidential. */
export function quietQuestion(text: string) {
  const gesture = text.match(/点(?:点|一下|个)?头|眨(?:眨|一下|个)?眼|打个手势|给个眼色/)?.[0];
  if (!/记得|记不记|想得起|有印象|还记着|没忘/.test(text)) return;
  if (
    !/(?:别|不要|不用|不许|不必|不能)(?:再|当众|直接|把它)?(?:说出来|说出口|说破|复述|讲出来|念出来|说出[来去]?|出声|开口)|保密就好/.test(
      text
    ) &&
    !(
      gesture &&
      /(?:就|只要?|光)(?:给我)?(?:点|眨|打个手势|给个眼色)|(?:头|眼|手势|眼色)(?:就好|就行|就够)/.test(text)
    )
  )
    return;
  const split = /([^“「『"。！？!?]+[？?])[”」』"\s]*[“「『"]?(?:还有|另外|至于|关于|再有|另一件)/.exec(text);
  const open = split?.[1].trim() ?? '';
  const silent = split ? text.slice(split.index + split[0].length) : text;
  return { open, silent, gesture };
}

/** Asking whether something can happen later is no order to stage it now. */
export function asksAboutPlans(text: string) {
  const part = questionFocus(text);
  return (
    !/当时|来着|还记得|假如|昨天|昨晚|以前|之前|上次|上回|已经/.test(part) &&
    /(?:今晚|今天晚[上间]|今夜|明晚|明天|后天|下周|下次|以后|过会儿|到时候|几点).{0,15}(?:能|会|可以|有机会|来得及|打算|准备).{0,16}[？?]/.test(
      part
    )
  );
}
