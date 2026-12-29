import React, { useMemo, useState } from 'react';
import { GalleryHorizontal, GitBranch, Palette, Play, MessagesSquare } from 'lucide-react';
import { backdrop } from '../services/backdrop.ts';
import { dayLook, paper, stagePortrait } from '../services/illustration.ts';
import { leftScene } from '../story/commands.ts';
import { memoryScenes } from '../story/moments.ts';
import { command, timeOf, type Command, type Save, type Turn } from '../story/types.ts';
import { availableMemories } from '../story/memory.ts';
import { onStage } from '../story/voices.ts';
import { Artwork } from './Artwork.tsx';
import { Illustration } from './FieldGuide.tsx';
import { Playback } from './Playback.tsx';
import { WhatIf } from './WhatIf.tsx';
import { Field, Panel, pad, type Amend } from './ui.tsx';

type Send = (c: Command) => void;
function Mention({ s, t, send, close }: { s: Save; t: Turn; send: Send; close: () => void }) {
  const choices = [
    '我今天又想起这件事了。那时候你在想什么？',
    '换成现在，你还会那么做吗？',
    ...(!t.remote && t.location !== s.location ? ['哪天我们再去一趟' + t.location + '，好不好？'] : []),
  ];
  const [draft, write] = useState(choices[0]);
  return (
    <Panel close={close} title="聊起这件事" caption={'第 ' + pad(t.day) + ' 日　·　' + t.scene.title}>
      <div className="guide-entry yesterday">
        {t.text && (
          <p>
            {s.seed.player || '我'}　{t.text}
          </p>
        )}
        <p>{onStage(t.scene)}</p>
        {t.scene.line && (
          <p>
            {s.book.name}「{t.scene.line}」
          </p>
        )}
      </div>
      <div className="alternate">
        <p>今天，想和{s.book.name}说什么？</p>
        <div className="alternate-picks">
          {choices.map((line) => (
            <button key={line} aria-pressed={line === draft} onClick={() => write(line)}>
              {line}
            </button>
          ))}
        </div>
        <Field label="也可以用自己的话" value={draft} set={write} rows={2} max={600} />
        <p className="hint">把这一幕带进今天的对话。对方记得当时的事，今天可以有不同的想法。</p>
        <button
          disabled={!draft.trim()}
          className="primary"
          onClick={() => send({ ...command('talk', draft.trim()), replyTo: t.id })}
        >
          <MessagesSquare />
          {s.remote ? '发给' : '告诉'}
          {s.book.name}
        </button>
      </div>
    </Panel>
  );
}

export function Moments({ s, amend, send }: { s: Save; amend: Amend; send?: Send }) {
  const scenes = useMemo(() => memoryScenes(s), [s]);
  const [all, every] = useState(false);
  const [start, play] = useState<number>();
  const [target, draw] = useState<Turn>();
  const [branch, reread] = useState<number>();
  const [quote, mention] = useState<Turn>();
  const shared = useMemo(() => availableMemories(s, 'shared'), [s]);
  const legacy = s.episodes.filter(
    (e) => e.owner === 'shared' && e.day === 0 && !e.suppressed && !e.supersededBy
  );
  return (
    <>
      <div className="moment-head">
        <p className="hint">
          点画面回看。{send ? '想听听今天的想法，可以聊起旧事。' : ''}
          用「如果当时」换个选择，原来的故事会保留。
        </p>
        <button className="bare" aria-pressed={all} onClick={() => every(!all)}>
          <GalleryHorizontal />
          {all ? '只看关键节点' : '所有共同场景'}
        </button>
      </div>
      <div className="moments">
        {scenes
          .filter((row) => all || row.title)
          .map(({ t, index, title, art, canChange }) => {
            const scene = t.scene;
            const opening = t.kind === 'begin' ? s.edition?.prologue : undefined;
            const actor = !t.remote && !leftScene(s, t) && stagePortrait(s, t.day, scene.mood);
            const picture = art || opening;
            return (
              <article key={t.id}>
                <button className="postcard" aria-label={'回看' + scene.title} onClick={() => play(index)}>
                  <img
                    alt=""
                    src={picture || backdrop(s, t.location, t.period).image || paper}
                    loading="lazy"
                  />
                  {!picture && actor && <img className="still" src={actor} alt="" loading="lazy" />}
                  <small>
                    {title || '共同经历'}　/　{art ? '插图' : opening ? '序章原画' : '场景回放'}
                  </small>
                  <Play />
                </button>
                <small>
                  第 {pad(t.day)} 日　·　{timeOf(t.period)}　·　{t.location}
                </small>
                <h3>{scene.title}</h3>
                {scene.guest && (
                  <p>
                    {scene.guest.name}「{scene.guest.line}」
                  </p>
                )}
                <p>{scene.line ? '「' + scene.line + '」' : scene.action}</p>
                <div className="actions">
                  {picture && <Illustration image={picture} title={scene.title} />}
                  {send &&
                    index < s.turns.length - 1 &&
                    shared.resolve('scene:' + t.id)?.owner === 'shared' && (
                      <button className="bare" onClick={() => mention(t)}>
                        <MessagesSquare />
                        聊起这件事
                      </button>
                    )}
                  <button className="bare" onClick={() => draw(t)}>
                    <Palette />
                    {art ? '调整插图' : '绘制插图'}
                  </button>
                  {canChange && (
                    <button className="bare" onClick={() => reread(index)}>
                      <GitBranch />
                      如果当时…
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        {legacy.map((e) => (
          <article key={e.id}>
            {s.frames[e.id] && <Illustration image={s.frames[e.id]} title={e.title} />}
            <small>前篇</small>
            <h3>{e.title}</h3>
            <p>{e.body}</p>
          </article>
        ))}
      </div>
      {!scenes.length && !legacy.length && <p className="hint">这里还没有可以回看的共同场景。</p>}
      {start !== undefined && (
        <Playback s={s} start={start} sharedOnly restore={amend} close={() => play(undefined)} />
      )}
      {branch !== undefined && <WhatIf s={s} index={branch} amend={amend} close={() => reread(undefined)} />}
      {quote && send && <Mention s={s} t={quote} send={send} close={() => mention(undefined)} />}
      {target && (
        <Artwork
          begin="scene"
          memoryTitle={target.scene.title}
          portrait={s.portrait}
          outfit={dayLook(s, target.day)}
          look={s.book.look}
          background=""
          style={s.seed.style}
          stage={[s.book.world, target.location, timeOf(target.period)].join(' ')}
          frame={s.frames[target.id]}
          scene={[target.location, timeOf(target.period), target.scene.action].join(' ')}
          close={() => draw(undefined)}
          apply={async (kind, url, signal) => {
            if (kind !== 'scene') return;
            const frames = { ...s.frames };
            if (url) frames[target.id] = url;
            else delete frames[target.id];
            await amend({ ...s, frames }, signal);
          }}
        />
      )}
    </>
  );
}
