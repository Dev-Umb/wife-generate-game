import React, { useState } from 'react';
import { ArrowUpRight, Box, Compass, Maximize2, MessageCircle } from 'lucide-react';
import { followLead, positions, sighting } from '../story/atlas.ts';
import { residentOf } from '../story/cast.ts';
import { onStage } from '../story/voices.ts';
import { norm } from '../story/words.ts';
import { carried } from '../story/inventory.ts';
import type { Book, Command, Edition, Episode, Landmark, Puppet, Save, Seed } from '../story/types.ts';
import { BookIntro } from './StoryChoices.tsx';
import { DownloadRig, LivePortrait } from './Puppet.tsx';
import { Field, pad, Panel, Tabs, useGame } from './ui.tsx';

export function Illustration({ image, title }: { image: string; title: string }) {
  const [open, show] = useState(false);
  return (
    <>
      <button className="plate" onClick={() => show(true)} aria-label={'放大查看' + title}>
        <img src={image} alt={title} loading="lazy" />
        <Maximize2 />
      </button>
      {open && (
        <Panel title={title} extra="wide plate-dialog" close={() => show(false)}>
          <img src={image} alt={title} />
        </Panel>
      )}
    </>
  );
}

interface GuideProps {
  edition: Edition;
  save?: Save;
  go?: (place: string) => void;
  send?: (c: Command) => void;
}

function Encounter({ save, spot, send }: { save: Save; spot: Landmark; send?: GuideProps['send'] }) {
  const last = React.useMemo(() => sighting(save, spot), [save, spot]);
  const who = residentOf(spot);
  const first =
    spot.action ||
    (spot.use.startsWith('可')
      ? '我想' + spot.use.replace(/^可以?/, '')
      : '我想打听一下' + spot.object + '的来历。');
  const opening = last ? '我想看看「' + spot.event + '」后来怎么样了。' : first;
  const [edit, show] = useState(false);
  const [draft, write] = useState(opening);
  const present = save.location === spot.place;
  return (
    <>
      {last && (
        <details className="encounter" open>
          <summary>
            第 {last.day} 日 · {last.scene.title}
          </summary>
          <p>
            {last.scene.guest
              ? last.scene.guest.name + '「' + last.scene.guest.line + '」'
              : onStage(last.scene)}
          </p>
          <p>{last.scene.line && save.book.name + '「' + last.scene.line + '」'}</p>
        </details>
      )}
      {send && (
        <button className="lead-action" onClick={() => show(true)}>
          <MessageCircle />
          <span>
            {last ? '再去看看' : who ? '找' + who + '聊聊' : '我想试试'}
            <small>{opening}</small>
          </span>
          <ArrowUpRight />
        </button>
      )}
      {edit && send && (
        <Panel title={spot.event} caption={spot.place + '　/　' + spot.object} close={() => show(false)}>
          <p>{last ? last.scene.title : spot.cause}</p>
          <Field label="我想这样做" value={draft} set={write} max={600} rows={3} />
          <p className="hint">
            {save.remote
              ? '这次你独自行动，' + save.book.name + '不会知道这里的事。'
              : '可以直接行动，也可以改成你的话。对方会自己决定怎么回应。'}
          </p>
          <div className="making-actions">
            <button className="bare" onClick={() => write(draft === opening ? '' : opening)}>
              {draft === opening ? '另写一句' : '换回提议'}
            </button>
            <button
              className="primary"
              disabled={!draft.trim()}
              onClick={() => send(followLead(save, spot, draft))}
            >
              {present ? '就这么做' : '出发并行动'}
            </button>
          </div>
        </Panel>
      )}
    </>
  );
}
export function MapCard({ edition, save, go, send }: GuideProps) {
  const { atlas, map } = edition;
  const [idx, pick] = useState(() =>
    Math.max(
      0,
      atlas.spots.findIndex((p) => p.place === save?.location)
    )
  );
  const spots = positions(atlas);
  const i = idx < spots.length ? idx : 0;
  const chosen = atlas.spots[i];
  const here = save?.location === chosen.place;
  return (
    <div className="atlas">
      <div className="atlas-chart" aria-label="世界地图">
        {map && <img src={map} alt="世界地图" />}
        <svg viewBox="0 0 100 66" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={spots.map((p) => p.x + ',' + p.y * 0.66).join(' ')} />
        </svg>
        {spots.map(({ place, x, y }, k) => (
          <button
            key={place}
            style={{ left: x + '%', top: y + '%' }}
            aria-pressed={k === i}
            aria-label={'查看' + place + '的事件'}
            onClick={() => pick(k)}
            data-here={save?.location === place}
          >
            {pad(k + 1)}
          </button>
        ))}
        <Compass className="chart-compass" />
      </div>
      <div className="atlas-legend">
        {spots.map(({ place }, k) => (
          <button key={place} aria-pressed={k === i} onClick={() => pick(k)}>
            <small>{pad(k + 1)}</small>
            {place}
            {save?.location === place ? ' · 此刻' : ''}
          </button>
        ))}
      </div>
      <article aria-live="polite" className="guide-entry">
        <small>{chosen.place}　/　当地见闻</small>
        <h3>{chosen.event}</h3>
        <p>{chosen.cause}</p>
        <div className="guide-foot">
          <span>
            <Box />
            {chosen.object}
          </span>
          {go && !here && (
            <button className="subtle" onClick={() => go(chosen.place)}>
              前往这里 <ArrowUpRight />
            </button>
          )}
        </div>
        {save && <Encounter key={chosen.place} save={save} spot={chosen} send={send} />}
      </article>
      {map && (
        <details>
          <summary>查看地图原画</summary>
          <Illustration image={map} title="地图原画" />
        </details>
      )}
    </div>
  );
}

export function cardImage(edition: Edition | undefined, label: string) {
  if (!edition?.objects) return;
  return edition.objects[edition.atlas.spots.findIndex((p) => norm(p.object) === norm(label))];
}
export function ObjectCards({ edition, save, go, send }: GuideProps) {
  const [idx, pick] = useState(0);
  const held = new Set(save ? carried(save, 'player').map((i) => norm(i.label)) : []);
  const list = edition.atlas.spots;
  const i = idx < list.length ? idx : 0;
  const spot = list[i];
  const image = edition.objects?.[i];
  return (
    <section className="relics" aria-label="道具卡">
      <p className="hint">卡片记录了可能遇到的物件。真正拿到手后，才能从行囊里使用。</p>
      <div className="relic-strip">
        {list.map((p, k) => (
          <button key={p.place} aria-pressed={i === k} onClick={() => pick(k)}>
            {edition.objects?.[k] ? <img src={edition.objects[k]} alt="" /> : <Box />}
            <span>{p.object}</span>
          </button>
        ))}
      </div>
      <article className="guide-entry" aria-live="polite">
        {image && <Illustration title={spot.object} image={image} />}
        <small>
          NO. {pad(i + 1)}　/　{held.has(norm(spot.object)) ? '在行囊里' : '线索'}
        </small>
        <h3>{spot.object}</h3>
        <p>{spot.provenance}</p>
        <p>{spot.use}</p>
        <div className="guide-foot">
          <span>
            {spot.place} · {spot.event}
          </span>
          {go && spot.place !== save?.location && (
            <button className="subtle" onClick={() => go(spot.place)}>
              前往这里 <ArrowUpRight />
            </button>
          )}
        </div>
        {save && !held.has(norm(spot.object)) && (
          <Encounter key={spot.place} save={save} spot={spot} send={send} />
        )}
      </article>
    </section>
  );
}
const tabs = {
  intro: '角色与世界',
  map: '地图与事件',
  objects: '道具卡',
  memories: '回忆',
  portrait: '立绘',
};
export function BeforeStory({
  seed,
  book,
  portrait,
  edition,
  puppet,
  change,
  prior = [],
  waiting,
}: {
  seed: Seed;
  book: Book;
  portrait: string;
  edition?: Edition;
  puppet?: Puppet;
  change?: () => void;
  prior?: Episode[];
  waiting: boolean;
}) {
  const [tab, pick] = useState<keyof typeof tabs>('intro');
  const { motion } = useGame();
  const pending = (
    <p className="hint">
      {waiting ? '这部分还在筹备中，完成后会显示在这里。' : '可以从下方筹备这部分内容。'}
    </p>
  );
  return (
    <section className="before-story">
      <Tabs values={tabs} selected={tab} choose={pick} label="开篇手册" />
      {tab === 'intro' && (
        <>
          <BookIntro book={book} seed={seed} change={change} />
          {edition?.prologue && <Illustration image={edition.prologue} title={'序章 · ' + book.title} />}
        </>
      )}
      {tab === 'map' &&
        (edition ? (
          <>
            <MapCard edition={edition} />
            {book.places.length > edition.atlas.spots.length && (
              <p className="hint">
                还能去{book.places.slice(edition.atlas.spots.length).join('、')}，也可以自己发现新的地方。
              </p>
            )}
          </>
        ) : (
          pending
        ))}
      {tab === 'objects' && (edition ? <ObjectCards edition={edition} /> : pending)}
      {tab === 'memories' && (
        <>
          <article className="guide-entry">
            <small>序章　/　{book.places[0]}</small>
            <h3>{book.title}</h3>
            {edition?.prologue && <Illustration image={edition.prologue} title={'序章 · ' + book.title} />}
            <p>{book.premise}</p>
            <p>{book.relation}</p>
          </article>
          {prior
            .filter((e) => e.owner === 'shared' && !e.suppressed && !e.supersededBy)
            .map((e) => (
              <details key={e.id}>
                <summary>{e.title}</summary>
                <p>{e.body}</p>
              </details>
            ))}
          <p className="hint">
            {prior.length ? '前篇的共同记忆会随你们进入新故事。' : '共同回忆从第一幕开始记录。'}
            之后可以随时回看关键场景、绘制插图。
          </p>
        </>
      )}
      {tab === 'portrait' &&
        (portrait ? (
          <>
            <div className="actor-preview">
              <img src={portrait} alt={book.name + '的立绘'} />
              {puppet && <LivePortrait puppet={puppet} motion={motion} />}
            </div>
            {puppet ? (
              <>
                <p className="hint">
                  {motion ? '移动指针或轻触画面，试试眼神跟随。' : '已关闭动态效果。'}
                  {puppet.layers} 个图层，{puppet.parameters} 个参数。
                </p>
                <DownloadRig puppet={puppet} />
              </>
            ) : waiting ? (
              <p className="hint">当前为预览图，筹备完成后可查看成稿。</p>
            ) : null}
          </>
        ) : waiting ? (
          pending
        ) : (
          <p className="hint">在「立绘与背景」中绘制或上传立绘。</p>
        ))}
    </section>
  );
}
