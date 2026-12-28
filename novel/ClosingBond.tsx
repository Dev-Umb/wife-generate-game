import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { Chapter, Save } from '../story/types.ts';
import { pad } from './ui.tsx';

/** Only render a comparison already validated by chapterSources. If one
 * half is on screen, leave the full quotation one tap away. */
export function ClosingBond({ s, bond, turnId }: { s: Save; bond: Chapter['bond']; turnId: string }) {
  if (!bond) return null;
  const dates = s.turns.filter((t) => bond.source.includes(t.id)).map((t) => '第 ' + pad(t.day) + ' 日');
  if (dates.length !== bond.source.length) return null;
  const label = <small>我们之间　·　{dates.join(' → ')}</small>;
  return (
    <aside className="bond epilogue" aria-label="我们之间">
      {bond.source.includes(turnId) ? (
        <details>
          <summary>
            {label}
            <ChevronDown aria-hidden="true" />
          </summary>
          <p>{bond.text}</p>
        </details>
      ) : (
        <>
          {label}
          <p>{bond.text}</p>
        </>
      )}
    </aside>
  );
}
