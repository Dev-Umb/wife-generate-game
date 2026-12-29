import { backdrop, placeKey } from '../services/backdrop.ts';
import { ReplyLabel, Voices } from './Voices.tsx';
import { ClosingBond } from './ClosingBond.tsx';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Album,
  Box,
  BookMarked,
  Check,
  ChevronLeft,
  Compass,
  Ellipsis,
  Feather,
  GitBranch,
  Image as Picture,
  MapPin,
  Menu,
  Moon,
  Palette,
  Send,
  Sunrise,
  Users,
} from 'lucide-react';
import {
  command,
  dayOf,
  isClosed,
  lastTurn,
  timeOf,
  weekOf,
  type Command,
  type Save,
} from '../story/types.ts';
import type { Suggest } from '../story/engine.ts';
import { cacheSuggestions } from '../services/novelStore.ts';
import { settlement } from '../story/continuity.ts';
import { carried } from '../story/inventory.ts';
import { playerInput, leftScene, startTomorrow } from '../story/commands.ts';
import { freshOptions } from '../story/options.ts';
import { privateTurn, playerView, chapterSources } from '../story/memory.ts';
import { createModel } from '../story/model.ts';
import { turnModels } from '../story/retry.ts';
import { Stage } from './Stage.tsx';
import { puppetFor } from './Puppet.tsx';
import { Field, pad, Panel, SettingsButton, useGame, type Amend } from './ui.tsx';
import { Journal, type JournalTab } from './Journal.tsx';
import { World, type WorldTab } from './World.tsx';
import { Compare, WhatIf } from './WhatIf.tsx';
import { canReconsider } from '../story/alternatives.ts';
import { Artwork } from './Artwork.tsx';
import { dayLook, outfitKey, stagePortrait } from '../services/illustration.ts';

type Overlay = 'world' | 'art' | 'log' | 'end' | 'menu' | 'interact' | 'compare' | 'instead' | null;
interface Props {
  s: Save;
  amend: Amend;
  home: () => void;
  branch: () => void;
  origin?: Save;
  back: () => void;
  shelf: () => void;
}

function PlayerWords({ children, reconsider }: { children: string; reconsider?: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, expand] = useState(false);
  const [clips, showToggle] = useState(false);
  const id = React.useId();
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => showToggle(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children, expanded]);
  return (
    <div className="player-words">
      <p id={id} ref={ref} className={'utterance' + (expanded ? '' : ' brief')}>
        {children}
      </p>
      {(clips || expanded) && (
        <button
          className="bare"
          aria-controls={id}
          aria-expanded={expanded}
          aria-label={expanded ? '收起我的话' : '展开我的话'}
          onClick={(event) => {
            event.stopPropagation();
            expand(!expanded);
          }}
        >
          {expanded ? '收起' : '展开'}
        </button>
      )}
      {reconsider && (
        <button
          className="bare replay-choice"
          onClick={(event) => {
            event.stopPropagation();
            reconsider();
          }}
          title="从刚才做决定的地方分开，保留原来的故事"
        >
          <GitBranch aria-hidden="true" size={14} />
          换个选择
        </button>
      )}
    </div>
  );
}

function Prose({
  s,
  reconsider,
  voice,
}: {
  s: Save;
  reconsider?: () => void;
  voice: (turn: string) => void;
}) {
  const t = lastTurn(s),
    { motion } = useGame();
  const { action, line } = t.scene;
  const words = Array.from(action + (t.scene.guest?.line ?? '') + line);
  const [n, set] = useState(
    motion && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : words.length
  );
  const full = n >= words.length;
  // Keep her listening while the narrator and the guest have the floor.
  const speaking = !!line && n > words.length - Array.from(line).length;
  useEffect(() => {
    if (speaking) voice(t.id);
  }, [speaking, voice, t.id]);
  const showAll = () => set(words.length);
  useEffect(() => {
    if (full) return;
    const advance = () => set((prev) => Math.min(words.length, prev + 1));
    const shortcut = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target === document.body || e.target === document.documentElement)) {
        e.preventDefault();
        showAll();
      }
    };
    const tick = window.setInterval(advance, 23);
    window.addEventListener('keydown', shortcut);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('keydown', shortcut);
    };
  }, [full, words.length]);
  const a = Array.from(action);
  return (
    <div className="prose" onClick={showAll}>
      <ReplyLabel s={s} t={t} />
      {t.text && (
        <PlayerWords reconsider={reconsider}>{(s.seed.player || '我') + '　' + playerView(s, t)}</PlayerWords>
      )}
      {action && (
        <p className="action">
          {a.slice(0, n)}
          <span className="unread">{a.slice(n)}</span>
        </p>
      )}
      <Voices scene={t.scene} lead={s.book.name} count={n - a.length} />
    </div>
  );
}

export function Reader({ s, amend, home, branch, shelf, origin, back }: Props) {
  const { run, motion, text, suggestions } = useGame();
  const [inspiration, inspire] = useState<{ id: string; options: string[]; automatic?: boolean }>();
  const hintJob = useRef<AbortController | null>(null);
  const [waitingForHints, waitForHints] = useState('');
  useEffect(() => {
    waitForHints('');
    return () => {
      hintJob.current?.abort();
      hintJob.current = null;
    };
  }, [s.id, suggestions, text]);
  function stopHints() {
    hintJob.current?.abort();
    hintJob.current = null;
    waitForHints('');
  }
  async function loadHints(task: Suggest, id: string, revision: number) {
    const ctl = new AbortController();
    hintJob.current = ctl;
    waitForHints(id);
    try {
      const options = await task(ctl.signal);
      if (!options.length || ctl.signal.aborted) return;
      inspire({ id, options, automatic: true });
      await cacheSuggestions(s.id, id, revision, options, ctl.signal);
    } catch {
      // The page is already saved. A failed suggestion cannot fail it.
    } finally {
      if (hintJob.current === ctl) {
        hintJob.current = null;
        waitForHints('');
      }
    }
  }
  const [overlay, toggle] = useState<Overlay>(null);
  const [speakingTurn, voice] = useState('');
  const [artOnly, showArt] = useState(false);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('dialog[open]') ||
        (event.target instanceof HTMLElement &&
          event.target.matches('input,textarea,select,[contenteditable]'))
      )
        return;
      if (event.code === 'KeyH') showArt((visible) => !visible);
      if (event.code === 'Escape') showArt(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const [worldPage, viewWorld] = useState<WorldTab>('map');
  const [logPage, viewLog] = useState<JournalTab>('log');
  const [sketch, paint] = useState('');
  const [input, type] = useState('');
  const [lastWord, after] = useState('');
  const [startPlace, chooseStart] = useState('');
  const [tomorrowPlace, chooseTomorrow] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const close = () => toggle(null);
  const world = (page: WorldTab) => {
    viewWorld(page);
    toggle('world');
  };
  const journal = (page: JournalTab) => {
    viewLog(page);
    toggle('log');
  };
  const art = (id = '') => {
    paint(id);
    toggle('art');
  };
  const turn = lastTurn(s),
    scene = turn.scene;
  const canChange = React.useMemo(() => canReconsider(s, s.turns.length - 1), [s]);
  const week = weekOf(s.day),
    today = dayOf(s.day),
    ending = isClosed(s),
    final = today === 7;
  const chapter = s.chapters.at(-1);
  const coda = ending && chapter ? chapterSources(s, chapter) : undefined;
  const decided = settlement(s);
  const title = week === 1 ? s.book.title : s.chapters[week - 2]?.nextTitle;
  const foreground = s.frames[turn.id];
  const away = leftScene(s, turn);
  const portrait = stagePortrait(s, s.day, scene.mood);
  const background = backdrop(s, s.location, turn.period);
  const item = s.items.find((i) => i.id === sketch);
  const send = (c: Command, consumeInput = false) => {
    const models = turnModels(text);
    return run(
      '翻到下一页…',
      async (signal, progress) => {
        stopHints();
        let suggest: Suggest | undefined;
        const { play } = await import('../story/engine.ts');
        signal.throwIfAborted();
        const next = await play(s, c, models.attempt(), progress, signal, {
          suggestions,
          deferOptions: (task) => {
            suggest = task;
          },
        });
        models.clear();
        await amend(next, signal);
        if (consumeInput) type((current) => (current === input ? '' : current));
        after('');
        inspire(undefined);
        chooseStart('');
        chooseTomorrow('');
        close();
        if (suggest && !signal.aborted) void loadHints(suggest, c.id, next.revision + 1);
      },
      true
    );
  };
  const talk = () => input.trim() && send(playerInput(s, input), true);
  // These are disposable reading aids. Asking for hints never advances
  // time, replaces the draft in the composer, or changes another open tab.
  const offered =
    inspiration?.id === turn.id && (!inspiration.automatic || suggestions)
      ? inspiration.options
      : suggestions
        ? scene.options
        : [];
  const ideas = () =>
    run('看看还能怎么回应…', async (signal) => {
      stopHints();
      const options = await freshOptions(createModel(text), s, signal);
      inspire({ id: turn.id, options });
      close();
    });
  const nextDay = () => {
    after(input);
    toggle('end');
  };
  const actButton = ending ? '开启下一章' : final ? '收束本章' : '下一天';
  const newItem = React.useMemo(() => carried(s, 'player').find((i) => i.id === turn.id), [s, turn.id]);
  const activeThread = s.threads.find((t) => t.source === turn.id && t.state === 'open');
  return (
    <main className={'page reader' + (artOnly ? ' art-only' : '')}>
      <Stage
        portrait={foreground ? '' : portrait}
        puppet={puppetFor(s, portrait)}
        line={ending || speakingTurn === turn.id ? scene.line : ''}
        background={foreground || background.image}
        brightness={foreground ? undefined : background.brightness}
        illustration={!!foreground}
        name={s.book.name}
        mood={scene.mood}
        motion={motion}
        period={turn.period}
        remote={s.remote || away}
        click={ending || artOnly ? undefined : () => toggle('interact')}
      />
      {artOnly && (
        <button autoFocus className="restore-text" onClick={() => showArt(false)} aria-label="恢复阅读">
          <span>轻触画面，恢复阅读</span>
        </button>
      )}
      <header className="top reader-head">
        <button onClick={() => toggle('menu')} className="round" aria-label="故事菜单">
          <Menu />
        </button>
        <div className="day">
          <small>DAY</small>
          <strong>{pad(s.day)}</strong>
          <div>
            <span>{title}</span>
            <div className="markers" aria-label={'第 ' + week + ' 章，第 ' + today + ' 日'}>
              {Array.from({ length: 7 }, (_, i) => (
                <i key={i} data-now={i + 1 === today} data-read={i + 1 <= today} />
              ))}
            </div>
          </div>
        </div>
        <nav>
          <button className="bare" onClick={() => world('map')} aria-label="探索">
            <Compass />
            <span>探索</span>
          </button>
          <button className="bare" onClick={() => world('items')} aria-label="道具卡" title="道具卡与行囊">
            <Box />
            <span>道具卡</span>
          </button>
          <button className="bare" onClick={() => journal('moments')} aria-label="关键回忆" title="关键回忆">
            <Album />
            <span>回忆</span>
          </button>
          <button className="bare" onClick={() => journal('log')} aria-label="手账">
            <BookMarked />
            <span>手账</span>
          </button>
          <button className="bare" onClick={() => art()} aria-label="画室">
            <Palette />
            <span>画室</span>
          </button>
        </nav>
      </header>
      <button className="where" onClick={() => world('map')}>
        <MapPin />
        {s.location}　·　{timeOf(s.period)}
        {s.remote ? (scene.line ? '　/　传讯' : '　/　独行') : away ? '　/　已离场' : ''}
      </button>
      {!portrait && !foreground && !s.remote && !away && (
        <button className="add-art glass" onClick={() => art()}>
          <Picture />
          添加立绘
        </button>
      )}
      {!ending && (
        <section className="reading" aria-label="当前场景">
          <header className="scene-label">
            <button onClick={() => world('profile')} className="speaker">
              {scene.guest ? '人物' : s.remote && !scene.line ? s.seed.player || '独行' : s.book.name}
            </button>
            <span className="hairline" />
            <h2>{scene.title}</h2>
            <button
              className="bare save-state"
              onClick={() => journal(s.remote && !scene.line ? 'player' : 'shared')}
              title="查看记忆索引"
            >
              <Check />
              已记下
            </button>
          </header>
          <Prose
            key={turn.id}
            s={s}
            voice={voice}
            reconsider={canChange ? () => toggle('instead') : undefined}
          />
          {(newItem || activeThread || scene.discovery) && (
            <div className="clues">
              {newItem && <button onClick={() => world('items')}>＋ {newItem.label}</button>}
              {activeThread && <button onClick={() => world('threads')}>记下约定</button>}
              {scene.discovery && <button onClick={() => world('map')}>发现 {scene.discovery}</button>}
            </div>
          )}
          {offered.length > 0 && (
            <div className="suggest">
              {offered.map((o, i) => (
                <button
                  key={o}
                  onClick={() => {
                    type(privateTurn(turn) ? '/独行 ' + o : o);
                    area.current?.focus({ preventScroll: true });
                  }}
                >
                  <i>{pad(i + 1)}</i>
                  {o}
                </button>
              ))}
            </div>
          )}
          {!offered.length && suggestions && waitingForHints === turn.id && (
            <div role="status" className="hint-pending">
              正在想回应选项，你可以直接写下行动。
            </div>
          )}
          <footer className="composer">
            <button className="bare more" onClick={() => world('act')} aria-label="更多行动">
              <Ellipsis />
              <span>行动</span>
            </button>
            <div className="compose">
              <textarea
                ref={area}
                rows={1}
                aria-label="自由行动"
                maxLength={1200}
                value={input}
                placeholder={
                  s.remote
                    ? '发送消息，或输入 /独行 加动作…'
                    : away
                      ? '对方离开了。你可以追上去、发消息，或 /独行…'
                      : '说些什么，或写下你的行动…'
                }
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229 &&
                    !e.shiftKey &&
                    !e.repeat
                  ) {
                    e.preventDefault();
                    talk();
                  }
                }}
              />
              <button aria-label="发送" onClick={talk} disabled={!input.trim()}>
                <Send />
              </button>
            </div>
            <button onClick={nextDay} className="day-next">
              {final ? <Feather /> : <Moon />}
              {actButton}
            </button>
          </footer>
        </section>
      )}
      {ending && chapter && (
        <section className="coda">
          <div className="coda-story" role="region" aria-label="本章尾声" tabIndex={0}>
            <small className="eyebrow">CHAPTER　{pad(week)}　/　FIN</small>
            <h1>{chapter.title}</h1>
            {scene.action && <p>{scene.action}</p>}
            {scene.line && <p className="spoken">「{scene.line}」</p>}
            <p className="echo">
              {
                { achieved: '如愿', deferred: '留待以后', released: '放下', open: '未竟', advanced: '未竟' }[
                  decided?.scene.goalStatus || 'open'
                ]
              }
              　·　{s.goal}
            </p>
            <ClosingBond s={s} bond={coda?.bond} turnId={turn.id} />
            {decided && decided.id !== turn.id && decided.scene.goalProof && (
              <blockquote>
                <small>第 {pad(decided.day)} 日</small>
                <br />
                {decided.scene.goalProof}
              </blockquote>
            )}
            {coda?.source && !coda.bond?.source.includes(coda.source.id) && (
              <blockquote>
                <small>
                  那时 · 第 {pad(coda.source.day)} 日　{coda.source.scene.title}
                </small>
                <br />
                {coda.source.scene.line.includes(chapter.after) ? '「' + chapter.after + '」' : chapter.after}
              </blockquote>
            )}
            {coda?.echo && <p className="echo">留下的记忆　{coda.echo}</p>}
          </div>
          <label className="next-place">
            新章起点
            <select value={startPlace || s.location} onChange={(e) => chooseStart(e.target.value)}>
              {s.places.map((place) => (
                <option key={place} value={place}>
                  {place}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button className="glass" onClick={() => journal('log')}>
              <BookMarked />
              回看这一周
            </button>
            <button
              className="primary"
              onClick={() => send({ ...command('continue'), destination: startPlace || s.location })}
            >
              {actButton}
              <ArrowRight />
            </button>
          </div>
        </section>
      )}
      {overlay === 'world' && (
        <World s={s} close={close} send={send} amend={amend} tab={worldPage} sketch={art} />
      )}
      {overlay === 'log' && (
        <Journal s={s} amend={amend} send={ending ? undefined : send} close={close} start={logPage} />
      )}
      {overlay === 'end' && (
        <Panel
          caption={'DAY　' + pad(s.day)}
          title={final ? '如何告别这一章？' : '把今天写进回忆'}
          close={close}
          foot={
            <>
              <button className="bare" onClick={close}>
                <ChevronLeft />
                再留一会儿
              </button>
              <button
                className="primary"
                onClick={() =>
                  send(
                    final ? command('resolve', lastWord.trim()) : startTomorrow(s, lastWord, tomorrowPlace),
                    !!input.trim() && lastWord.includes(input.trim())
                  )
                }
              >
                {final ? <Feather /> : <Sunrise />}
                {final ? '写下结局' : '去下一天'}
              </button>
            </>
          }
        >
          <p>
            {final
              ? '角色会根据自己的愿望和你的选择作出决定。你们的记忆会延续到下一章。'
              : s.book.name + '会趁你不在时安排自己的生活。下一次见面，也许已经有事情悄悄变了。'}
          </p>
          {!final && (
            <label className="field">
              <span>明天从哪里开始</span>
              <select value={tomorrowPlace} onChange={(e) => chooseTomorrow(e.target.value)}>
                <option value="">
                  {s.remote
                    ? '继续分开，各自行动'
                    : lastWord.trim()
                      ? '跟随你的行动'
                      : '让' + s.book.name + '安排见面地点'}
                </option>
                {s.places.map((place) => (
                  <option key={place} value={place}>
                    {place}
                    {place === s.location ? ' · 原地' : ''}
                  </option>
                ))}
              </select>
              <small className="hint">
                {s.remote
                  ? '选地点只会改变你的去处。想见面可以写下会合的动作。'
                  : '留白时，角色可以按自己的计划选个地方。你写下的去处优先。'}
              </small>
            </label>
          )}
          <Field
            label={final ? '你最后的选择 · 可留白' : '带到明天的话或行动 · 可留白'}
            value={lastWord}
            rows={3}
            max={1200}
            placeholder={final ? '这次由你自己决定。' : '留白，让角色自己行动。'}
            set={after}
          />
        </Panel>
      )}
      {overlay === 'instead' && canChange && (
        <WhatIf s={s} index={s.turns.length - 1} amend={amend} close={close} />
      )}
      {overlay === 'compare' && origin && <Compare origin={origin} copy={s} back={back} close={close} />}
      {overlay === 'menu' && (
        <Panel title={title} caption={'CHAPTER　' + pad(week)} close={close}>
          <p className="hint">
            已自动保存至本机 · 第 {s.day} 日，第 {s.turns.length} 幕
          </p>
          <div className="link-list">
            <button onClick={() => world('profile')}>人物与世界</button>
            <button onClick={() => world('items')}>道具卡与行囊</button>
            <button onClick={() => journal('moments')}>关键回忆</button>
            <button onClick={() => world('threads')}>约定与界限</button>
            <button onClick={() => journal('shared')}>记忆索引</button>
            {!ending && <button onClick={ideas}>给我一点灵感</button>}
            <button
              onClick={() => {
                close();
                showArt(true);
              }}
              aria-keyshortcuts="H"
            >
              隐藏文字看画面
            </button>
            {canChange && <button onClick={() => toggle('instead')}>换掉刚才的选择</button>}
            <button onClick={branch}>从这里创建分支</button>
            {origin && <button onClick={() => toggle('compare')}>对照两条故事线</button>}
            {origin && <button onClick={back}>回到原线</button>}
            <button
              onClick={() => {
                close();
                shelf();
              }}
            >
              打开书架
            </button>
            <SettingsButton />
            <button onClick={home}>返回标题页</button>
          </div>
        </Panel>
      )}
      {overlay === 'interact' && (
        <Panel title={s.book.name} caption="INTERACTION" close={close}>
          <p className="hint">
            {decided ? '本章的愿望' : '此刻的愿望'}　{s.goal}
          </p>
          <div className="action-list">
            <button onClick={() => send(command('act'))}>
              <Users />
              让角色行动
            </button>
            <button onClick={() => send(command('quiet'))}>
              <Moon />
              静静相伴
            </button>
            <button
              onClick={() => {
                close();
                area.current?.focus();
              }}
            >
              <Feather />
              写下动作
            </button>
            <button onClick={() => art()}>
              <Picture />
              调整立绘
            </button>
          </div>
        </Panel>
      )}
      {overlay === 'art' && (
        <Artwork
          portrait={s.portrait}
          dynamic={{
            id: s.id,
            puppet: s.puppet,
            adopt: (next, signal) => amend({ ...s, ...next, faces: {} }, signal),
          }}
          outfit={dayLook(s, s.day)}
          faces={s.faces}
          mood={scene.mood}
          background={background.source === 'exact' || background.source === 'legacy' ? background.image : ''}
          backgroundNote={
            s.location +
            ' · ' +
            timeOf(turn.period) +
            '。新画只用于此地的这个时段。' +
            (background.source === 'borrowed'
              ? '目前借用' + timeOf(background.period!) + '的画。'
              : background.source === 'legacy'
                ? '预览为此地点的旧画，移除会影响沿用它的时段。'
                : '')
          }
          look={s.book.look}
          playerLook={s.seed.playerLook}
          together={!s.remote && !away}
          style={s.seed.style}
          stage={[s.book.world, s.location, timeOf(s.period)].join(' ')}
          frame={foreground}
          scene={[s.location, timeOf(s.period), scene.action].join(' ')}
          item={item}
          close={close}
          apply={async (kind, image, signal, face, todayOnly) => {
            const next = structuredClone(s);
            if (kind === 'portrait' && todayOnly) {
              const key = outfitKey(s.day, face);
              if (image) next.frames[key] = image;
              else delete next.frames[key];
            } else if (kind === 'portrait' && face) next.faces = { ...s.faces, [face]: image };
            else if (kind === 'portrait') {
              if (next.portrait !== image) delete next.puppet;
              next.portrait = image;
            } else if (kind === 'item') next.items.find((i) => i.id === sketch)!.image = image;
            else {
              const key =
                kind === 'scene'
                  ? turn.id
                  : placeKey(s.location, !image && background.source === 'legacy' ? undefined : turn.period);
              if (image) next.frames[key] = image;
              else delete next.frames[key];
            }
            await amend(next, signal);
          }}
        />
      )}
    </main>
  );
}
