import React, { useState } from 'react';
import { BookLock, Download, EyeOff, GitBranch, Pin, PinOff, Plus, Search, Trash2 } from 'lucide-react';
import { forkAt, playerNote } from '../services/novelStore.ts';
import {
  availableMemories,
  episodeText,
  isMuted,
  norm,
  original,
  privateTurn,
  playerView,
  chapterSources,
  replaySources,
} from '../story/memory.ts';
import { lastTurn, timeOf, type Command, type Episode, type Save, type Turn } from '../story/types.ts';
import { expressionNames } from '../services/illustration.ts';
import { Moments } from './Moments.tsx';
import { DownloadRig } from './Puppet.tsx';
import { exportText, Field, pad, Panel, Tabs, useGame, type Amend } from './ui.tsx';

const tabs = {
  log: '回放',
  moments: '关键回忆',
  shared: '共同记忆',
  about: '关于我',
  player: '我的手记',
  character: '角色私记',
  archive: '画册',
};
const paths = { local: '线索联想', index: '索引回读', place: '故地重访', source: '原文查证' };
export type JournalTab = keyof typeof tabs;
interface Props {
  s: Save;
  amend: Amend;
  send?: (command: Command) => void;
  close: () => void;
  start?: JournalTab;
}
export function publicTranscript(s: Save, includeSolo = false) {
  const body = ['《' + s.book.title + '》', s.book.name + '　×　' + (s.seed.player || '我'), ''];
  for (const t of s.turns) {
    if (!includeSolo && privateTurn(t)) continue;
    body.push('【' + t.scene.title + '】', original(includeSolo ? { ...t, text: playerView(s, t) } : t), '');
    if (t.kind === 'resolve') {
      const ch = s.chapters.find((c) => c.week === Math.ceil(t.day / 7));
      if (ch) {
        body.push('本章完 · ' + ch.title);
        const { source, bond } = chapterSources(s, ch);
        if (bond) body.push('我们之间　' + bond.text);
        if (source) body.push('那时 · 第' + source.day + '日　' + source.scene.title, ch.after);
        body.push('');
      }
    }
  }
  return body.join('\n');
}
function Sources({ s, t, from }: { s: Save; t: Turn; from: ReturnType<typeof replaySources> }) {
  const [open, show] = useState(false);
  const links = from(t);
  if (!links.length) return null;
  return (
    <div className="past-sources">
      <button className="bare" aria-expanded={open} onClick={() => show(!open)}>
        {open ? '收起关联原文' : '查看关联原文'} · {links.length}
      </button>
      {open && (
        <div className="original">
          <small>当时调取过、现在仍可查的片段。私记留在各自的手账中。</small>
          {links.map((e) => {
            const path = t.context?.via[e.id];
            return (
              <section key={e.id}>
                <small>
                  {e.day ? '第 ' + pad(e.day) + ' 日' : '相遇以前'}　{tabs[e.owner]}
                  {path && ' · ' + paths[path]}
                </small>
                <p>{episodeText(s, e)}</p>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
export function Journal({ s, amend, send, close, start = 'log' }: Props) {
  const { run } = useGame();
  const [tab, pick] = useState<JournalTab>(start);
  const [phrase, search] = useState('');
  const [note, write] = useState('');
  const [unlocked, reveal] = useState(false);
  const [includeSolo, setIncludeSolo] = useState(false);
  const [editing, edit] = useState('');
  const [index, newIndex] = useState(false);
  const [usedOnly, showUsed] = useState(false);
  const [active, select] = useState<string>('');
  const [removing, remove] = useState('');
  const [branchAt, choosePage] = useState('');
  const match = (text: string) => norm(text).includes(norm(phrase));
  const current = lastTurn(s);
  const from = React.useMemo(() => replaySources(s), [s]);
  const memories = React.useMemo(
    () => (unlocked && tab === 'character' ? availableMemories(s) : undefined),
    [s, unlocked, tab]
  );
  const inspiration = React.useMemo(
    () => new Map((memories?.entries ?? []).map((e) => [e.id, e])),
    [memories]
  );
  const read = current.context?.window;
  const used = new Set(current.recalled);
  const count = s.episodes.filter((e) => e.owner === tab && used.has(e.id)).length;
  const entries = s.episodes
    .filter(
      (e) =>
        e.owner === tab &&
        (!usedOnly || used.has(e.id)) &&
        (!index || !e.id.startsWith('scene:')) &&
        (!phrase || match([e.title, ...e.cues, episodeText(s, e)].join(' ')))
    )
    .reverse();
  const update = (eps: Episode[], after?: () => void) =>
    run('装订记忆…', async (signal) => {
      await amend({ ...s, episodes: eps }, signal);
      after?.();
    });
  const editOne = (e: Episode, changes: Partial<Episode>) =>
    update(s.episodes.map((ep) => (ep.id === e.id ? { ...e, ...changes } : ep)));
  const addNote = () => {
    const body = note.trim();
    if (!body) return;
    const value = { title: body.slice(0, 32), body, notedAt: current.id };
    const entries = editing
      ? s.episodes.map((e) => (e.id === editing ? { ...e, ...value } : e))
      : [...s.episodes, playerNote(s, body)];
    update(entries, () => {
      write('');
      edit('');
    });
  };
  const photos = [
    ...(s.edition?.prologue ? [['序章 · ' + s.book.title, s.edition.prologue]] : []),
    ...(s.edition?.map ? [['世界地图', s.edition.map]] : []),
    ...(s.edition?.objects?.map((url, i) => [s.edition?.atlas.spots[i]?.object || '道具', url]) ?? []),
    ...(s.portrait ? [['立绘', s.portrait]] : []),
    ...(s.background ? [['背景', s.background]] : []),
    ...Object.entries(s.faces ?? {})
      .filter(([, url]) => url)
      .map(([k, url]) => ['立绘 · ' + expressionNames[k as keyof typeof expressionNames], url]),
    ...Object.entries(s.frames).map(([id, url]) => [
      s.turns.find((t) => t.id === id)?.scene.title ||
        s.episodes.find((e) => e.id === id)?.title ||
        id.replace(/^place:/, ''),
      url,
    ]),
    ...s.items.filter((i) => i.image).map((i) => [i.label, i.image!]),
  ];
  return (
    <Panel caption="MEMORIES" title="时光手账" close={close} extra="journal wide">
      <Tabs
        values={tabs}
        selected={tab}
        choose={(k) => {
          pick(k);
          search('');
          newIndex(false);
          showUsed(false);
          reveal(false);
          choosePage('');
          select('');
        }}
        label="手账分类"
      />
      {tab === 'character' && !unlocked ? (
        <div className="lock">
          <BookLock />
          <h3>在你看不见的日子里</h3>
          <p>
            这里是{s.book.name}
            没有说出口的往事，以及每天结束后独自做的事。阅读它们会提前知道情节。游戏里的你仍不知情。
          </p>
          <button className="subtle" onClick={() => reveal(true)}>
            进入幕后
          </button>
        </div>
      ) : tab === 'moments' ? (
        <Moments s={s} amend={amend} send={send} />
      ) : tab === 'archive' ? (
        <>
          {s.puppet && <DownloadRig puppet={s.puppet} />}
          <div className="photos">
            {photos.map(([label, url], i) => (
              <a key={i} href={url} download={label}>
                <img src={url} loading="lazy" alt={label} />
                <span>
                  {label}
                  <Download />
                </span>
              </a>
            ))}
          </div>
          {!photos.length && <p className="hint">画室采用的立绘、背景和插画会留在这里。</p>}
        </>
      ) : (
        <>
          {tab === 'player' && (
            <>
              <Field
                label="只给自己看的话"
                value={note}
                set={write}
                max={3500}
                rows={3}
                placeholder="手写便笺只保存在存档中，不交给故事模型。"
              />
              <div className="actions">
                <button className="subtle" disabled={!note.trim()} onClick={addNote}>
                  <Plus />
                  {editing ? '保存修改' : '记一笔'}
                </button>
                {editing && (
                  <button
                    className="bare"
                    onClick={() => {
                      edit('');
                      write('');
                    }}
                  >
                    放弃修改
                  </button>
                )}
              </div>
            </>
          )}
          <div className="searchbar">
            <Search />
            <input
              aria-label="检索原文"
              type="search"
              placeholder="按名字、片段或线索检索"
              value={phrase}
              onChange={(e) => search(e.target.value)}
            />
            {tab === 'log' && (
              <button
                className="bare"
                onClick={() => exportText(publicTranscript(s, includeSolo), s.book.title + '.txt')}
              >
                <Download />
                导出正文
              </button>
            )}
          </div>
          {tab === 'log' ? (
            <>
              <p className="hint">导出会按顺序收录所有共同经历，不含手写私记和幕后设定。</p>
              {(s.turns.some(privateTurn) ||
                s.episodes.some((e) => e.owner === 'player' && e.id.startsWith('context:'))) && (
                <label className="option-line">
                  <input
                    type="checkbox"
                    checked={includeSolo}
                    onChange={(e) => setIncludeSolo(e.target.checked)}
                  />
                  同时导出独行片段（含传讯时没有发给对方的内容）
                </label>
              )}
              {s.turns
                .filter((t) => match(t.scene.title + original(t) + playerView(s, t)))
                .map((t) => (
                  <article key={t.id} className="log">
                    <small>
                      第 {pad(t.day)} 日　{timeOf(t.period)}　·　{t.location}
                      {t.remote ? (t.scene.line ? '　/　传讯' : '　/　独行') : ''}
                    </small>
                    <h3>{t.scene.title}</h3>
                    {s.frames[t.id] && <img src={s.frames[t.id]} alt={t.scene.title} loading="lazy" />}
                    {t.text && (
                      <p className="mine">
                        {s.seed.player || '我'}　{playerView(s, t)}
                      </p>
                    )}
                    <p>{t.scene.action}</p>
                    {t.scene.guest && (
                      <p className="quote">
                        {t.scene.guest.name}　「{t.scene.guest.line}」
                      </p>
                    )}
                    {t.scene.line && (
                      <p className="quote">
                        {s.book.name}　「{t.scene.line}」
                      </p>
                    )}
                    <Sources s={s} t={t} from={from} />
                    {t.id !== current.id &&
                      (branchAt === t.id ? (
                        <div className="branch-prompt">
                          <p>另存到这一幕，保留当前角色造型。此后的故事和记忆只留在原档。</p>
                          <div className="actions minor">
                            <button className="bare" onClick={() => choosePage('')}>
                              取消
                            </button>
                            <button
                              className="subtle"
                              onClick={() => run('保存新分支…', (signal) => amend(forkAt(s, t.id), signal))}
                            >
                              从这一幕继续
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button className="bare branch-here" onClick={() => choosePage(t.id)}>
                          <GitBranch />
                          从这里分支
                        </button>
                      ))}
                  </article>
                ))}
            </>
          ) : (
            <>
              <div className="memory-filters">
                {tab === 'shared' && (
                  <label className="option-line">
                    <input
                      type="checkbox"
                      checked={index}
                      onChange={(e) => {
                        newIndex(e.target.checked);
                        showUsed(false);
                      }}
                    />
                    只看整日索引和前篇
                  </label>
                )}
                {(count > 0 || usedOnly) && (
                  <label className="option-line">
                    <input
                      type="checkbox"
                      checked={usedOnly}
                      onChange={(e) => {
                        showUsed(e.target.checked);
                        newIndex(false);
                      }}
                    />
                    只看本幕调取的 {count} 条
                  </label>
                )}
              </div>
              {tab === 'about' && (
                <p className="hint">
                  角色从你亲口说过的话里记下了这些细节。有变化时直接告诉对方。更正后旧话仍可回看，不再用作当前事实。
                </p>
              )}
              {tab === 'player' && (
                <p className="hint">
                  独行片段不会告诉角色。你独自回到同一地点时，故事模型可以接着上次的事往下写。展开片段可停用这段回忆，原文仍可回看。
                </p>
              )}
              {tab !== 'player' && (
                <p className="hint">
                  点开可读完整原文。「本幕调取」标出这次写作或查证用到的片段。停用后排除原文和包含它的索引，不会改写历史、已经衍生的故事或物品。
                  {read && read.dropped > 0 && (
                    <> 本幕给新对话留出空间，暂时略去 {read.dropped} 条背景或旧对话。原文仍在手账里。</>
                  )}
                </p>
              )}
              {entries.map((e) => {
                const correction =
                  e.id === 'origin' && memories?.originSupersededBy
                    ? s.turns.find((t) => t.id === memories.originSupersededBy)
                    : undefined;
                const basis = e.inspiredBy ? inspiration.get(e.inspiredBy) : undefined;
                const off =
                  !!correction ||
                  e.suppressed ||
                  (!!e.inspiredBy && !basis) ||
                  !!e.supersededBy ||
                  (e.owner !== 'player' && e.source.some((id) => isMuted(s, id)));
                const path = current.context?.via[e.id];
                const turning =
                  e.consequence && !off ? s.turns.find((t) => t.id === e.consequence) : undefined;
                return (
                  <div className={'entry' + (off ? ' muted' : '')} key={e.id}>
                    <button
                      className="index"
                      aria-expanded={active === e.id}
                      onClick={() => select(active === e.id ? '' : e.id)}
                    >
                      <small>
                        {e.day ? '第 ' + pad(e.day) + ' 日' : '相遇以前'}　
                        {e.id.startsWith('day:') ? '日记索引' : e.id.startsWith('scene:') ? '片段' : ''}
                        {used.has(e.id) && <b>本幕调取{path && ' · ' + paths[path]}</b>}
                        {off && <b>{e.supersededBy || correction ? '已更正' : '已停用'}</b>}
                        {e.pinned && <Pin />}
                      </small>
                      <strong>{e.title}</strong>
                      {e.cues.length > 0 && <span>{e.cues.join(' · ')}</span>}
                    </button>
                    {e.id === active && (
                      <div className="original">
                        {turning && <small>影响后来的一幕　{turning.scene.title}</small>}
                        {correction && (
                          <small>
                            第 {correction.day} 日的「{correction.scene.title}
                            」已改变这件事。相遇前的原文只供回看。
                          </small>
                        )}
                        <p>{episodeText(s, e)}</p>
                        {basis && !off && (
                          <details>
                            <summary>
                              {basis.owner === 'shared'
                                ? '写这篇之前说过的话'
                                : '想起第 ' + basis.day + ' 日的私记'}
                            </summary>
                            <p className="mine">
                              {basis.owner === 'shared'
                                ? s.turns.find((t) => t.id === basis.source[0])?.scene.line
                                : basis.body}
                            </p>
                          </details>
                        )}
                        {e.impression && !isMuted(s, e.impression.source) && (
                          <>
                            <small>{s.book.name}记住的一句话</small>
                            <p className="mine">「{e.impression.quote}」</p>
                            <small>{s.book.name}想这样与你相处</small>
                            <p>{e.impression.idea}</p>
                          </>
                        )}
                        <div className="actions">
                          {e.owner !== 'player' ? (
                            <>
                              <button
                                className="bare"
                                disabled={off}
                                onClick={() => editOne(e, { pinned: !e.pinned })}
                              >
                                {e.pinned ? <PinOff /> : <Pin />}
                                {e.pinned ? '取消置顶' : '优先回忆'}
                              </button>
                              <button
                                className="bare"
                                disabled={off && !e.suppressed}
                                onClick={() => editOne(e, { suppressed: !e.suppressed })}
                              >
                                <EyeOff />
                                {e.suppressed ? '恢复回忆' : off ? '上级或子片段已停用' : '停用回忆'}
                              </button>
                            </>
                          ) : e.source.length ? (
                            <button
                              className="bare"
                              onClick={() => editOne(e, { suppressed: !e.suppressed })}
                            >
                              <EyeOff />
                              {e.suppressed ? '恢复独行回忆' : '停用独行回忆'}
                            </button>
                          ) : (
                            <>
                              <button
                                className="bare"
                                onClick={() => {
                                  edit(e.id);
                                  write(e.body || '');
                                }}
                              >
                                修改手记
                              </button>
                              <button
                                className="bare danger"
                                onClick={() =>
                                  removing === e.id
                                    ? update(
                                        s.episodes.filter((x) => x.id !== e.id),
                                        () => {
                                          remove('');
                                          select('');
                                          write('');
                                          edit('');
                                        }
                                      )
                                    : remove(e.id)
                                }
                              >
                                <Trash2 />
                                {removing === e.id ? '确认删除这条手记' : '删除'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {!entries.length && <p className="hint">这里还没有符合的记忆。</p>}
            </>
          )}
        </>
      )}
    </Panel>
  );
}
