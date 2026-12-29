import React, { useState } from 'react';
import { GitBranch, Sparkle } from 'lucide-react';
import { createModel } from '../story/model.ts';
import { freshOptions } from '../story/options.ts';
import { forkAt } from '../services/novelStore.ts';
import { contrast, decisionText, instead } from '../story/alternatives.ts';
import { turnModels } from '../story/retry.ts';
import { lastTurn, type Turn, type Save } from '../story/types.ts';
import { sharedQuote } from '../story/memory.ts';
import { onStage } from '../story/voices.ts';
import { Field, Panel, pad, useGame, type Amend } from './ui.tsx';

function SceneQuote({ t, name }: { t: Turn; name: string }) {
  return (
    <>
      <p>{onStage(t.scene)}</p>
      {t.scene.line && (
        <p>
          {name}「{t.scene.line}」
        </p>
      )}
    </>
  );
}

export function WhatIf({
  s,
  index,
  amend,
  close,
}: {
  s: Save;
  index: number;
  amend: Amend;
  close: () => void;
}) {
  const [prefix] = useState(() => forkAt(s, s.turns[index - 1].id));
  const before = lastTurn(prefix),
    change = s.turns[index];
  const [words, write] = useState('');
  const [extra, suggest] = useState<string[]>();
  const [place, visit] = useState('');
  const [defer, wait] = useState(false);
  const { run, text, suggestions } = useGame();
  const [keepReference, refer] = useState(true);
  const reference =
    change.replyTo &&
    sharedQuote(s, change.replyTo) &&
    sharedQuote(prefix, change.replyTo) &&
    prefix.turns.find((t) => t.id === change.replyTo);
  const tomorrow = change.kind === 'advance';
  const valid = defer || !!words.trim() || !!place;
  const send = () => {
    const c = instead(prefix, change.kind, { words, place, defer });
    if (reference && keepReference && c.kind === 'talk' && !c.alone) c.replyTo = reference.id;
    const models = turnModels(text);
    return run(
      '看看另一个选择会发生什么…',
      async (signal, progress) => {
        const { play } = await import('../story/engine.ts');
        signal.throwIfAborted();
        const next = await play(prefix, c, models.attempt(), progress, signal, { suggestions });
        await amend(next, signal);
        models.clear();
      },
      true
    );
  };
  const places = prefix.places.filter((p) => tomorrow || p !== prefix.location);
  const options = tomorrow ? [] : (extra ?? before.scene.options).filter((v) => v !== change.text);
  const ideas = () =>
    run('想想当时还能怎么回应…', async (signal) => {
      const picks = await freshOptions(createModel(text), prefix, signal);
      if (!picks.some((v) => v !== change.text)) throw new Error('没有想出不同的做法。换个方向试试吧。');
      suggest(picks);
    });
  return (
    <Panel title="如果当时…" close={close} caption={'第 ' + pad(before.day) + ' 日　/　' + before.location}>
      <section className="guide-entry yesterday">
        <small>做决定之前</small>
        <SceneQuote t={before} name={s.book.name} />
        <details>
          <summary>当时我的选择</summary>
          <p>{decisionText(change)}</p>
          {change.text && (
            <button
              className="bare"
              onClick={() => {
                wait(false);
                visit('');
                write(change.text);
              }}
            >
              改一改这句话
            </button>
          )}
        </details>
      </section>
      <div className="alternate">
        <p>{tomorrow ? '第二天，换一种开场' : '这次我想…'}</p>
        <div className="alternate-picks">
          <button aria-pressed={defer} onClick={() => wait(!defer)}>
            {tomorrow ? '看看对方明天的安排' : '让' + s.book.name + '先行动'}
          </button>
          {options.map((v, i) => (
            <button
              key={i}
              aria-pressed={!defer && words === v}
              onClick={() => {
                wait(false);
                visit('');
                write(v);
              }}
            >
              {v}
            </button>
          ))}
          {!tomorrow && (
            <button onClick={ideas} title="请故事模型结合当时的场景给出建议">
              <Sparkle aria-hidden="true" size={14} />
              生成其他回应
            </button>
          )}
          {places.length > 0 && (
            <select
              aria-label="换个地方"
              value={defer ? '' : place}
              onChange={(e) => {
                wait(false);
                visit(e.target.value);
              }}
            >
              <option value="">{place && !defer ? '取消换地点' : '换个地方'}</option>
              {places.map((p) => (
                <option key={p} value={p}>
                  去{p}
                </option>
              ))}
            </select>
          )}
        </div>
        {!defer && (
          <Field
            label={place ? '到' + place + '后 · 可留白' : '换一句话或一个动作'}
            rows={2}
            value={words}
            set={write}
            max={1200}
          />
        )}
        {reference && !place && !defer && (
          <label className="option-line">
            <input type="checkbox" checked={keepReference} onChange={(e) => refer(e.target.checked)} />
            对话时仍然聊起「{reference.scene.title}」
          </label>
        )}
        <p className="hint">新故事从这里分开，之前的经历保留。原来的故事仍在书架上。</p>
        <button className="primary" disabled={!valid} onClick={send}>
          <GitBranch />
          试试这个选择
        </button>
      </div>
    </Panel>
  );
}

/** Both books stay independent, even while comparing their first replies. */
export function Compare({
  origin,
  copy,
  back,
  close,
}: {
  origin: Save;
  copy: Save;
  back: () => void;
  close: () => void;
}) {
  const pair = contrast(origin, copy);
  return (
    <Panel
      title="两条故事线"
      caption={pair ? '第 ' + pad(pair.from.day) + ' 日　/　' + pair.from.scene.title : copy.book.title}
      close={close}
    >
      {pair ? (
        <div className="compare-lines">
          {(
            [
              ['原来的选择', pair.original],
              ['这次的选择', pair.alternate],
            ] as const
          ).map(([heading, t]) => (
            <article className="guide-entry" key={t.id}>
              <small>
                {heading}　·　{t.location}
              </small>
              <h3>{decisionText(t)}</h3>
              <SceneQuote t={t} name={copy.book.name} />
            </article>
          ))}
        </div>
      ) : (
        <p className="hint">两条线都有各自的存档。有不同的共同场景之后，可以在这里对照。</p>
      )}
      <button className="primary" onClick={back}>
        回到原线
      </button>
    </Panel>
  );
}
