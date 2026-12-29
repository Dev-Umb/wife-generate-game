import { backdrop } from '../services/backdrop.ts';
import React, { useState } from 'react';
import { wishHistory } from '../story/arc.ts';
import { effects } from '../story/effects.ts';
import { carried } from '../story/inventory.ts';
import { lastVisits, original } from '../story/memory.ts';
import {
  ArrowUpRight,
  ChevronRight,
  Compass,
  Forward,
  MapPin,
  MessageCircle,
  Milestone,
  Moon,
  Palette,
  Play,
  Route,
  Users,
} from 'lucide-react';
import {
  command,
  dayOf,
  isClosed,
  lastTurn,
  timeOf,
  type Save,
  type Command,
  type Thread,
} from '../story/types.ts';
import { Field, Panel, Tabs, useGame, type Amend } from './ui.tsx';
import { settlement } from '../story/continuity.ts';
import { setAgreement } from '../story/commitments.ts';
import { upcomingMeetings } from '../story/meetings.ts';
import { visibleReceipt } from '../story/fulfillment.ts';
import { agreementTimeline } from '../story/timeline.ts';
import { MapCard, ObjectCards, cardImage } from './FieldGuide.tsx';

const labels = {
  open: '有效',
  resolved: '已兑现',
  cancelled: '已取消',
  past: '日期已过 · 待核对',
  history: '往期原话',
  muted: '原文已停用',
};

const tabs = { map: '去别处', act: '行动', profile: '设定', items: '行囊', threads: '约定' };
export type WorldTab = keyof typeof tabs;
interface Props {
  s: Save;
  tab: WorldTab;
  close: () => void;
  amend: Amend;
  send: (c: Command) => void;
  sketch: (itemId: string) => void;
}
export function World({ s, tab, close, send, amend, sketch }: Props) {
  const [page, pick] = useState<WorldTab>(tab);
  const [place, target] = useState('');
  const [remark, write] = useState('');
  const { run } = useGame();
  const locked = isClosed(s);
  const visits = React.useMemo(() => lastVisits(s), [s]);
  const inventory = React.useMemo(() => carried(s, 'player'), [s]);
  const changes = React.useMemo(() => effects(s).slice(-6).reverse(), [s]);
  const b = s.book;
  const last = lastTurn(s);
  const decided = settlement(s);
  const meetings = React.useMemo(() => (page === 'threads' ? upcomingMeetings(s) : []), [s, page]);
  const story = React.useMemo(() => (page === 'profile' ? wishHistory(s) : []), [s, page]);
  const change = (t: Thread, state: Thread['state']) =>
    run('更新约定…', (signal) => {
      const changed = { ...t };
      setAgreement(changed, last.id, state);
      return amend({ ...s, threads: s.threads.map((x) => (x.id === t.id ? changed : x)) }, signal);
    });
  const mark = () =>
    run('记下约定…', (signal) =>
      amend(
        {
          ...s,
          threads: [
            ...s.threads,
            { id: last.id, text: last.text, source: last.id, state: 'open', day: last.day, manual: true },
          ],
        },
        signal
      )
    );
  const go = (destination: string, meet = false) =>
    send({ ...command(meet ? 'meet' : 'move', remark.trim()), destination, alone: s.remote && !meet });
  return (
    <Panel title="世界手册" caption={'DAY ' + s.day + '　/　' + timeOf(s.period)} extra="wide" close={close}>
      <Tabs values={tabs} selected={page} choose={pick} label="世界手册" />
      {locked && <p className="hint">本章已收束。进入下一章后可继续行动。</p>}
      {page === 'map' && (
        <>
          {s.edition && (
            <MapCard
              edition={s.edition}
              save={s}
              go={locked ? undefined : go}
              send={locked ? undefined : send}
            />
          )}
          {!locked && (
            <Field
              label="抵达时想说的话或动作 · 可留白"
              value={remark}
              set={write}
              rows={2}
              max={600}
              placeholder={
                s.remote
                  ? '选会合时对方才会听到。独自去别处时，这些话只写进你的手记。'
                  : '选好地点就会出发，可以先在这里写下抵达时的第一件事。'
              }
            />
          )}
          <div className="location-list">
            {s.places.map((p, i) => {
              const visit = visits.get(p);
              const picture = backdrop({ frames: s.frames, background: '' }, p, s.period).image;
              return (
                <div key={p} className={p === s.location ? 'here' : ''}>
                  <button className="place" onClick={() => go(p)} disabled={p === s.location || locked}>
                    {picture ? (
                      <img src={picture} alt="" loading="lazy" />
                    ) : p === s.location ? (
                      <MapPin />
                    ) : (
                      <Milestone />
                    )}
                    <span>
                      <small>
                        {p === s.location ? '此刻在这里' : i >= b.places.length ? '旅途中发现' : '目的地'}
                      </small>
                      {p}
                    </span>
                    {p !== s.location && !locked && <ChevronRight />}
                  </button>
                  {s.remote && (
                    <button
                      className="bare"
                      aria-label={'在' + p + '会合'}
                      disabled={locked}
                      onClick={() => go(p, true)}
                    >
                      <Users />
                      在此会合
                    </button>
                  )}
                  {visit && (
                    <details className="visit">
                      <summary>
                        {visit.id === last.id ? '此刻' : '上次一起'} · 第 {visit.day} 天　{visit.scene.title}
                      </summary>
                      <p>{original(visit)}</p>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
          <Field label="想去地图外的地方" placeholder="写一个新的地名" value={place} set={target} max={36} />
          <p className="hint">
            也可以直接输入「/去 地名」。
            {s.remote
              ? '独自旅行时，双方仍然分开。'
              : '输入「/独行」加上你的动作即可单独离开，内容只记在你的手记。'}
          </p>
          <button
            className="subtle"
            disabled={locked || !place.trim() || place.trim() === s.location}
            onClick={() => go(place.trim())}
          >
            <Compass />
            探索新地点
          </button>
        </>
      )}
      {page === 'act' && (
        <>
          <Field
            label="出发前想说的话或动作 · 可留白"
            value={remark}
            set={write}
            rows={2}
            max={600}
            placeholder="可一起写下动作。选择独自行动时，对方看不到这里的内容。"
          />
          <div className="action-list">
            <button disabled={locked} onClick={() => send(command('act', remark))}>
              <Play />
              <span>
                让角色行动<small>看看{b.name}会自己做什么。</small>
              </span>
            </button>
            {!s.remote && (
              <button disabled={locked} onClick={() => send({ ...command('quiet', remark), alone: true })}>
                <Compass />
                <span>
                  独自行动<small>直接离开。你在这里写的内容不会告诉对方。</small>
                </span>
              </button>
            )}
            <button disabled={locked} onClick={() => send(command('quiet', remark))}>
              <Moon />
              <span>
                {s.remote ? '独自行动' : '静静相伴'}
                <small>{s.remote ? '留在你的手记里，对方不会知道。' : '留一段没有对白的时光。'}</small>
              </span>
            </button>
            {s.remote ? (
              <button disabled={locked} onClick={() => go(s.location, true)}>
                <Users />
                <span>
                  在这里重逢<small>也可以在地图上另选会合地点。</small>
                </span>
              </button>
            ) : (
              <button disabled={locked} onClick={() => send(command('leave', remark))}>
                <Route />
                <span>
                  暂时分别<small>各自生活，在故事允许的方式下远程联系。</small>
                </span>
              </button>
            )}
            <button disabled={locked} onClick={() => send(command('divert', remark))}>
              <Forward />
              <span>
                跳出这一幕<small>略过反复解释的细节，让一个决定产生后果。</small>
              </span>
            </button>
            <button disabled={locked} onClick={() => pick('map')}>
              <Compass />
              <span>
                换个地方<small>选择目的地或自由探索。</small>
              </span>
            </button>
            <button
              disabled={locked}
              onClick={() => send(command(dayOf(s.day) === 7 ? 'resolve' : 'advance', remark))}
            >
              <ArrowUpRight />
              <span>
                {dayOf(s.day) === 7 ? '收束本章' : '结束今天'}
                <small>角色会根据现在的处境继续过自己的生活。</small>
              </span>
            </button>
          </div>
        </>
      )}
      {page === 'profile' && (
        <>
          <h3>{b.name}</h3>
          <dl className="profile">
            {Object.entries({
              本章愿望: s.goal,
              已经发生: story.length > 0 && (
                <div aria-label="愿望相关原文" role="group">
                  {story.map(({ turn, quote }) => (
                    <details key={turn.id} className="visit">
                      <summary>
                        第 {turn.day} 日　{quote}
                      </summary>
                      <p>{original(turn)}</p>
                    </details>
                  ))}
                </div>
              ),
              愿望的去向: decided?.scene.goalProof && (
                <details className="visit">
                  <summary>
                    第 {decided.day} 日　{decided.scene.goalProof}
                  </summary>
                  <p>{original(decided)}</p>
                </details>
              ),
              身份: b.identity,
              个性: b.voice,
              工作以外的生活: s.seed.interests,
              形象: b.look,
              我: s.seed.playerRole.startsWith(s.seed.player)
                ? s.seed.playerRole
                : [s.seed.player, s.seed.playerRole].filter(Boolean).join(' · '),
              初始关系: b.relation,
              世界: s.seed.world || b.world,
              城市日常: b.world === s.seed.world ? '' : b.world,
              世界规则: b.law,
              故事起点: s.seed.premise || b.premise,
              配角: [
                ...new Set(
                  [...s.seed.cast.split(/\r?\n/), ...b.cast].map((line) => line.trim()).filter(Boolean)
                ),
              ].join('\n'),
              基调: s.seed.tone,
              界限: s.seed.limits,
              共同知道: s.known.join('\n'),
            }).map(
              ([key, v]) =>
                v && (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{v}</dd>
                  </div>
                )
            )}
          </dl>
          {changes.length > 0 && (
            <section aria-label="现场变化">
              <h3>现场变化</h3>
              {changes.map((change) => {
                const source = s.turns.find((t) => t.id === change.id);
                if (!source) return null;
                return (
                  <details className="visit" key={change.key}>
                    <summary>
                      第 {change.day} 日　{change.location}　·　{change.key}　{change.evidence}
                    </summary>
                    <p>{original(source)}</p>
                  </details>
                );
              })}
            </section>
          )}
        </>
      )}
      {page === 'items' && (
        <>
          {s.edition && (
            <>
              <ObjectCards
                edition={s.edition}
                save={s}
                go={locked ? undefined : go}
                send={locked ? undefined : send}
              />
              <h3>随身行囊</h3>
            </>
          )}
          {!inventory.length && (
            <p className="hint">行囊还是空的。只有在故事里真正交到你手里的东西才会收进来。</p>
          )}
          {inventory.map((i) => (
            <article key={i.id} className="entry">
              <h3>{i.label}</h3>
              {(i.image || cardImage(s.edition, i.label)) && (
                <img className="item-photo" alt={i.label} src={i.image || cardImage(s.edition, i.label)} />
              )}
              <div className="actions">
                <button
                  className="subtle"
                  disabled={locked}
                  onClick={() => send({ ...command('use'), itemId: i.id })}
                >
                  <ArrowUpRight />
                  使用
                </button>
                <button className="bare" onClick={() => sketch(i.id)}>
                  <Palette />
                  绘制
                </button>
              </div>
            </article>
          ))}
        </>
      )}
      {page === 'threads' && (
        <>
          {meetings.map(({ day, time, place, turn, reply }) => (
            <div className="entry" key={reply.id}>
              <small>
                两人约好　·　第 {day} 日　{time}
              </small>
              <h3>{place}</h3>
              <details>
                <summary>核对双方原话</summary>
                <p>
                  {turn === reply ? s.seed.player : b.name}　{turn === reply ? turn.text : turn.scene.line}
                </p>
                <p>
                  {turn === reply ? b.name : s.seed.player}　{turn === reply ? reply.scene.line : reply.text}
                </p>
              </details>
              <p className="hint">计划有变，可以在自由行动里告诉对方。</p>
            </div>
          ))}
          <p className="hint">
            你可以更正每条约定。续章时，导演会按原文核对一次性的承诺。你亲自记下或改过的条目保留原样。
          </p>
          {last.text &&
            !(last.remote && !last.scene.line) &&
            !s.threads.some((t) => t.source === last.id) &&
            !locked && (
              <div className="entry">
                <p>{last.text}</p>
                <button className="bare" onClick={mark}>
                  <MessageCircle />
                  记下刚才这句话
                </button>
              </div>
            )}
          {!s.threads.length && !meetings.length && <p className="hint">目前还没有约定。</p>}
          {agreementTimeline(s)
            .reverse()
            .map(({ thread: t, status }) => {
              const receipt = visibleReceipt(s, t);
              return (
                <div key={t.id} className="entry">
                  <small>
                    第 {t.day} 日　{labels[status]}
                  </small>
                  <p>{t.text}</p>
                  {receipt && (
                    <details>
                      <summary>第 {receipt.day} 日的行动原文</summary>
                      <p>{receipt.quote}</p>
                    </details>
                  )}
                  <div className="actions">
                    {t.state === 'open' ? (
                      <>
                        <button className="bare" onClick={() => change(t, 'resolved')}>
                          已兑现
                        </button>
                        <button className="bare" onClick={() => change(t, 'cancelled')}>
                          取消约定
                        </button>
                      </>
                    ) : (
                      <button className="bare" onClick={() => change(t, 'open')}>
                        恢复有效
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </>
      )}
    </Panel>
  );
}
