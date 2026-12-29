import { backdrop } from '../services/backdrop.ts';
import { ReplyLabel, Voices } from './Voices.tsx';
import { ClosingBond } from './ClosingBond.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Feather, X } from 'lucide-react';
import { stagePortrait } from '../services/illustration.ts';
import { forkAt } from '../services/novelStore.ts';
import type { RecordedPath } from '../services/readingPaths.ts';
import { hiddenSources, privateTurn, playerView, chapterSources } from '../story/memory.ts';
import { leftScene } from '../story/commands.ts';
import { timeOf, weekOf, type Save } from '../story/types.ts';
import { pad, useGame, type Amend } from './ui.tsx';
import { Stage } from './Stage.tsx';
import { puppetFor } from './Puppet.tsx';

/** Shelf artwork and introductory copy stay out of the original transcript,
 * the playable fork and every character's memory. */
export interface Frontispiece {
  title: string;
  image: string;
  alt: string;
  lines: string[];
}

/** Pure playback. Loading and paging do not write to the shelf, request a
 * completion or mark a memory as recalled. Branch creation is opt-in. */
export function Playback({
  s: main,
  choices,
  start = 0,
  sharedOnly,
  intro,
  restore,
  close,
}: {
  s: Save;
  choices?: RecordedPath[];
  start?: number;
  sharedOnly?: boolean;
  intro?: Frontispiece;
  restore: Amend;
  close: () => void;
}) {
  const [index, setIndex] = useState(start);
  const [alternate, preview] = useState<RecordedPath>();
  const s = alternate?.book ?? main;
  const seek = (to: number, side?: RecordedPath) => {
    preview(side);
    setIndex(to);
  };
  const dialog = useRef<HTMLDialogElement>(null);
  const { motion, run } = useGame();
  const t = s.turns[index];
  const choice = !alternate && choices?.find((path) => path.from === t.id);
  const p = t.scene;
  const chapter = t.kind === 'resolve' ? s.chapters[weekOf(t.day) - 1] : undefined;
  const coda = chapter && chapterSources(s, chapter);
  const visible = React.useMemo(() => {
    const hidden = sharedOnly ? hiddenSources(main) : undefined;
    return main.turns.flatMap((t, i) => (hidden?.has(t.id) ? [] : [i]));
  }, [main, sharedOnly]);
  const days = [...new Set(visible.map((i) => main.turns[i].day))];
  const position = visible.indexOf(index);
  const last = visible.at(-1)!;
  const cg = s.frames[t.id];
  const place = backdrop(s, t.location, t.period);
  const back = () => seek(visible[Math.max(position - 1, 0)]);
  const forward = () => seek(alternate ? index : visible[Math.min(position + 1, visible.length - 1)]);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const branch = () =>
    run('保留这一幕以前的记忆…', async (signal) => {
      await restore(forkAt(s, t.id), signal);
    });
  return (
    <dialog
      className="playback"
      ref={dialog}
      aria-label="逐幕回看"
      onCancel={(e) => {
        e.stopPropagation();
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.target instanceof HTMLSelectElement || e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === 'ArrowLeft') back();
        else if (e.key === 'ArrowRight') forward();
        else if (e.key === 'Home') seek(visible[0]);
        else if (e.key === 'End') seek(last);
        else return;
        e.preventDefault();
      }}
    >
      <main className="page reader replay">
        <Stage
          background={cg || place.image}
          brightness={cg ? undefined : place.brightness}
          illustration={!!cg}
          portrait={cg ? '' : stagePortrait(s, t.day, p.mood)}
          puppet={puppetFor(s, stagePortrait(s, t.day, p.mood))}
          line={p.line}
          name={s.book.name}
          mood={p.mood}
          period={t.period}
          remote={t.remote || leftScene(s, t)}
          motion={motion}
        />
        <header className="top reader-head">
          <button className="round" aria-label={sharedOnly ? '返回回忆' : '返回书架'} onClick={close}>
            <X />
          </button>
          <div className="day">
            <small>{alternate ? '另一条线 · 实玩片段' : '回看'}</small>
            <div>
              <span>{s.book.title}</span>
            </div>
          </div>
          <select
            aria-label="跳到某一天"
            value={t.day}
            onChange={(e) => seek(visible.find((i) => main.turns[i].day === Number(e.target.value))!)}
          >
            {days.map((d) => (
              <option key={d} value={d}>
                第 {d} 日
              </option>
            ))}
          </select>
        </header>
        <span className="where">
          {t.location}　·　{timeOf(t.period)}
          {privateTurn(t) ? '　/　独行' : t.remote ? '　/　传讯' : leftScene(s, t) ? '　/　已离场' : ''}
        </span>
        {index === 0 && intro && (
          <details className="frontispiece" open>
            <summary>
              {intro.title}
              <ChevronDown aria-hidden="true" />
            </summary>
            <div>
              <img src={intro.image} alt={intro.alt} />
              {intro.lines.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          </details>
        )}
        <section className="reading" aria-label="回看原文" aria-live="polite">
          <header className="scene-label">
            <span className="speaker">
              {p.guest ? '同场' : privateTurn(t) ? s.seed.player || '我' : s.book.name}
            </span>
            <span className="hairline" />
            <h2>{chapter?.title || p.title}</h2>
            <small>{alternate ? '另一次选择' : pad(position + 1) + '　/　' + pad(visible.length)}</small>
          </header>
          <div className="prose" key={t.id} tabIndex={0}>
            <ReplyLabel s={s} t={t} />
            {t.text && (
              <p className="utterance">
                {s.seed.player || '我'}　{sharedOnly ? t.text : playerView(s, t)}
              </p>
            )}
            {p.action && <p className="action">{p.action}</p>}
            <Voices scene={p} lead={s.book.name} />
            <ClosingBond s={s} bond={coda?.bond} turnId={t.id} />
            {coda?.echo && <p className="epilogue">本章完　·　{coda.echo}</p>}
          </div>
          {choice && (
            <div className="replay-picks" role="group" aria-label="看两次实玩的不同选择">
              <small>{choice.question}</small>
              <button className="glass" onClick={() => seek(index + 1, choice)}>
                {choice.alternate}
              </button>
              <button className="glass" onClick={forward}>
                {choice.original}
              </button>
            </div>
          )}
          <div className="replay-turn">
            <button className="glass" onClick={back} disabled={position === 0}>
              <ChevronLeft />
              {alternate ? '重选' : '上一幕'}
            </button>
            <button className="bare" onClick={branch} title="另存当前进度，不改变原书">
              <Feather />
              从这里续写
            </button>
            {index < last || alternate ? (
              <button className="primary" onClick={forward}>
                {alternate ? '回原线' : choice ? '沿原线' : '下一幕'}
                <ChevronRight />
              </button>
            ) : (
              <button className="primary" onClick={close}>
                读完了
              </button>
            )}
          </div>
          <progress aria-label="回看进度" value={position + 1} max={visible.length} />
        </section>
      </main>
    </dialog>
  );
}
