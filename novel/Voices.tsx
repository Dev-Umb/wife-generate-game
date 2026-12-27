import React from 'react';
import type { Scene } from '../story/types.ts';

function Line({
  name,
  words,
  count,
  guest,
}: {
  name?: string;
  words: string;
  count: number;
  guest?: boolean;
}) {
  const letters = Array.from(words);
  const n = Math.max(0, count);
  return (
    <p className={'spoken' + (guest ? ' guest-voice' : '')}>
      {name && <strong className={count < 0 ? 'voice-name unread' : 'voice-name'}>{name}</strong>}
      {count >= 0 ? '「' : ''}
      {letters.slice(0, n)}
      {n < letters.length && <span className="unread">{letters.slice(n)}</span>}
      {n >= letters.length ? '」' : ''}
    </p>
  );
}

/** In a two-voice scene, attach each name directly to its own line.
 * Older scenes keep their single nameplate and verbatim narration. */
export function Voices({ scene, lead, count = Infinity }: { scene: Scene; lead: string; count?: number }) {
  const { guest, line } = scene;
  const offset = guest ? Array.from(guest.line).length : 0;
  return (
    <>
      {guest && <Line name={guest.name} words={guest.line} count={count} guest />}
      {line && <Line name={guest ? lead : undefined} words={line} count={count - offset} />}
    </>
  );
}
