import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  ChevronRight,
  Copy,
  Download,
  Feather,
  Layers,
  Library,
  Settings2,
  Sparkle,
  Trash2,
  Upload,
} from 'lucide-react';
import { artist } from '../services/illustration.ts';
import { books, commit, fork, removeBook } from '../services/novelStore.ts';
import { drafts, dropDraft, recoverDraft, type Draft, type Workspace } from '../services/setupDraft.ts';
import { DraftProgress } from './Preparation.tsx';
import { removePreparations, studioJob } from '../services/preparation.ts';
import { getAllSessions } from '../services/storageService.ts';
import type { GameState } from '../types.ts';
import type { Save } from '../story/types.ts';
import { writingTeam } from '../story/collaboration.ts';
import { TemporaryModelError } from '../story/model.ts';
import { Stage } from './Stage.tsx';
import { Setup } from './Setup.tsx';
import { Reader } from './Reader.tsx';
import { Playback, type Frontispiece } from './Playback.tsx';
import type { RecordedPath } from '../services/readingPaths.ts';
import {
  Context,
  Busy,
  dateLabel,
  exportText,
  Mark,
  pad,
  Panel,
  SettingsButton,
  useGame,
  type Amend,
  type Job,
} from './ui.tsx';
import { getPreferences, PreferencesPanel } from './Preferences.tsx';

interface ShelfProps {
  library: Save[];
  unfinished: Draft[];
  reopen: (draft: Draft) => void;
  discard: (draft: Draft) => void;
  open: (s: Save) => void;
  duplicate: (s: Save) => void;
  remove: (s: Save) => void;
  adapt: (s: GameState) => void;
  close: () => void;
  edit: (s: Save) => void;
  restore: Amend;
}
// Fixed local archives only. The query string cannot supply a file or URL.
const readings = [
  {
    key: 'yuzu',
    cover: '/art/cover-yuzu.webp',
    title: '柚子与早班车',
    chapter: '这回不谈分成',
    label: '翻开闻夏与江野的实玩',
    caption: '闻夏 × 江野　·　27 幕　·　三处分岔',
    detail: '小顾吹了两遍小号，哪一遍装了弱音器？猜错了，刚画好的画就归他。两种选择都可以试。',
    file: new URL('../docs/playthrough/yuzu.afterseven.json', import.meta.url),
    paths: [
      {
        question: '闻夏要去邻镇找老朋友吃顿午饭。你跟她去吗？',
        original: '买票，一起上车',
        alternate: '留下帮忙看摊',
        file: new URL('../docs/playthrough/yuzu-station.afterseven.json', import.meta.url),
      },
      {
        question: '哪一遍的喇叭口里塞了铝罩？猜错了，画归小顾。',
        original: '赌第二遍',
        alternate: '赌第一遍',
        file: new URL('../docs/playthrough/yuzu-music.afterseven.json', import.meta.url),
      },
      {
        question: '理发师还没剪完另一边的刘海，你打算…',
        original: '给她画张像',
        alternate: '聊起初见',
        file: new URL('../docs/playthrough/yuzu-then.afterseven.json', import.meta.url),
      },
    ],
  },
  {
    key: 'fish',
    cover: '/art/artist.png',
    title: '长脚的鱼',
    chapter: '这回不找借口',
    label: '翻开秦澄与陆禾的实玩',
    caption: '秦澄 × 陆禾　·　19 幕',
    detail: '秦澄刻了枚橡皮章，图案是条穿鞋的鱼。她想知道，会有人选它盖在明信片上吗？',
    intro: {
      title: '橡皮章试印 · 长脚鱼',
      image: '/art/fish-stamp.svg',
      alt: '印章里，一条鱼长了两条腿，穿着鞋往前跑。',
      lines: [
        '你叫陆禾，在西堤修船帆。卖船票的秦澄和你在早点摊拼过几回桌。',
        '上回她刻的灯塔章，人人夸好，却没人留着用。这回她想听句实话。这条穿鞋的鱼，会有人选来盖明信片吗？',
      ],
    },
    file: new URL('../docs/review/long-legged-fish-sequel.afterseven.json', import.meta.url),
  },
  {
    key: 'dragon',
    cover: '/art/cover-dragon.webp',
    title: '请走旅客通道',
    chapter: '不用再找由头',
    label: '翻开绯罗与顾芒的实玩',
    caption: '绯罗 × 顾芒　·　31 幕',
    detail: '她给别人盖了十年章，头一回自己过桥当游客。我打赌输了，得戴着一顶缀满樱桃的黄帽子回家。',
    file: new URL('../docs/playthrough/dragon-other.afterseven.json', import.meta.url),
  },
  {
    key: 'cinema',
    cover: '/art/cover-cinema.webp',
    title: '夏末留座',
    chapter: '散场后绕点远路',
    label: '翻开许汐与阿澄的实玩',
    caption: '许汐 × 阿澄　·　30 幕',
    detail:
      '她在白帆影院放电影，想做一回普通观众。散场后，我问能不能在她放片时向她挥手。她说不行，得盯紧胶片。',
    file: new URL('../docs/playthrough/cinema.afterseven.json', import.meta.url),
  },
  {
    key: 'monster',
    cover: '/art/cover-monster.webp',
    title: '请小声毁灭地球',
    chapter: '底噪里的晚安',
    label: '翻开周鲤与任夏的实玩',
    caption: '周鲤 × 任夏　·　28 幕',
    detail: '楼上住着给怪兽配音的姑娘。我去敲门投诉噪音，她戴着一只大虾钳。',
    file: new URL('../docs/playthrough/monster.afterseven.json', import.meta.url),
  },
  {
    key: 'summer',
    cover: '/art/cover-summer.webp',
    title: '第二份，算夏天的',
    chapter: '尾车雪落无声',
    label: '翻开温檐与路砚的实玩',
    caption: '温檐 × 路砚　·　45 幕',
    detail: '极夜里，车上按分钟卖太阳。分手四年，前任说，抱一下不算试吃，得另收费。',
    file: new URL('../docs/playthrough/summer.afterseven.json', import.meta.url),
  },
  {
    key: 'bicycle',
    cover: '/art/cover-bicycle.webp',
    title: '魔王大人，请靠右',
    chapter: '胡萝卜与晨钟',
    label: '翻开黛芙与岑野的实玩',
    caption: '黛芙 × 岑野　·　49 幕',
    detail: '停战三年后，前魔王骑车撞上了我的店门。她不会骑车，巧得很，前骑士也不会。',
    file: new URL('../docs/playthrough/bicycle.afterseven.json', import.meta.url),
  },
  {
    key: 'applause',
    cover: '/art/cover-applause.webp',
    title: '请别替我鼓掌',
    chapter: '开张了',
    label: '翻开钟弥与杜弦的实玩',
    caption: '钟弥 × 杜弦　·　41 幕',
    detail: '屋顶的魔术师只想要陌生观众的赏钱。偏偏停下来看她的，是三年前一起等车的那个人。',
    file: new URL('../docs/playthrough/applause.afterseven.json', import.meta.url),
  },
  {
    key: 'actor',
    cover: '/art/cover-actor.webp',
    title: '江满今天不领盒饭',
    chapter: '排练室的灰尘',
    label: '翻开江满与程栗的实玩',
    caption: '江满 × 程栗　·　56 幕',
    detail: '花圈送到了盒饭店。挽联上那位本人还在吃饭，他想演一次能活到谢幕的角色。',
    file: new URL('../docs/playthrough/actor.afterseven.json', import.meta.url),
  },
  {
    key: 'week',
    cover: '/art/cover-cloud.webp',
    title: '明年秋天，最后一炉',
    chapter: '半个脆皮',
    label: '翻开实玩存档',
    caption: '闻秋 × 迟棠　·　29 幕',
    detail: '她替一座城寄了五年慢信，一次也没写过自己的地址。',
    file: new URL('../docs/playthrough/cloud.afterseven.json', import.meta.url),
  },
  {
    key: 'again',
    cover: '/art/cover-autumn.webp',
    title: '明年秋天，最后一炉',
    chapter: '灯装在哪一边',
    label: '翻开另一次栖云实玩',
    caption: '同一设定，另一次相遇　·　41 幕',
    detail: '这一次，我没催她落笔。街角那间招租的旧洗衣店还亮着灯。',
    file: new URL('../docs/playthrough/autumn.afterseven.json', import.meta.url),
  },
];
const readingByLink = () =>
  readings.find((r) => r.key === new URLSearchParams(window.location.search).get('read'));
function Shelf({
  library,
  unfinished,
  reopen,
  discard,
  open,
  duplicate,
  remove,
  adapt,
  close,
  edit,
  restore,
}: ShelfProps) {
  const [legacy, load] = useState<GameState[]>();
  const [removing, ask] = useState<Save>();
  const [deleting, askDiscard] = useState<Draft>();
  const [backingUp, confirm] = useState<Save>();
  const [playback, show] = useState<{
    s: Save;
    start?: number;
    intro?: Frontispiece;
    choices?: RecordedPath[];
  }>();
  const file = useRef<HTMLInputElement>(null);
  const { run } = useGame();
  const sample = (entry: (typeof readings)[number], restart = false, scene = 1) =>
    run('翻开实玩存档…', async (signal) => {
      const { openReading } = await import('../services/readingPaths.ts');
      const { s, choices } = await openReading(entry.file, restart ? undefined : entry.paths, signal);
      if (restart) edit(s);
      else
        show({
          s,
          choices,
          intro: entry.intro,
          start: scene >= 1 && scene <= s.turns.length ? scene - 1 : 0,
        });
    });
  useEffect(() => {
    const entry = readingByLink();
    if (!entry) return;
    // Only the bundled example can open by link. Do not import a URL or
    // automatically create a save. A refresh after branching should not
    // keep opening the sample.
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const url = new URL(window.location.href);
      const scene = url.searchParams.get('scene') || '';
      url.searchParams.delete('read');
      url.searchParams.delete('scene');
      window.history.replaceState(window.history.state, '', url);
      void sample(entry, false, /^\d+$/.test(scene) ? Number(scene) : 1);
    });
    return () => {
      active = false;
    };
  }, []);
  const backup = (book: Save) =>
    run('装订完整备份…', async (signal) => {
      const { archiveText } = await import('../services/archive.ts');
      signal.throwIfAborted();
      exportText(
        archiveText(book),
        book.book.title + '-day' + book.day + '.afterseven.json',
        'application/json'
      );
      confirm(undefined);
    });
  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target.files?.[0];
    e.target.value = '';
    if (input)
      run('检查存档…', async (signal) => {
        const { restoreArchive, ARCHIVE_LIMIT } = await import('../services/archive.ts');
        if (input.size > ARCHIVE_LIMIT) throw new Error('请选择 128 MB 以内的备份。');
        const save = restoreArchive(await input.text());
        signal.throwIfAborted();
        await restore(save, signal);
      });
  };
  const getLegacy = () =>
    run('查找原版存档…', async (signal) => {
      const records: GameState[] = await getAllSessions();
      signal.throwIfAborted();
      load(records.filter((g) => g.waifu && g.chatHistory));
    });
  if (playback) return <Playback {...playback} restore={restore} close={() => show(undefined)} />;
  return (
    <Panel
      title={legacy ? '从原版续写' : '我的书架'}
      caption="LIBRARY"
      extra="wide"
      close={close}
      back={legacy ? () => load(undefined) : undefined}
      foot={
        legacy ? (
          <p className="hint">新篇章单独保存。原版存档不会改动。</p>
        ) : (
          <>
            <button className="bare" onClick={getLegacy}>
              <Layers />
              从原版续写
            </button>
            <input type="file" ref={file} hidden accept=".json" onChange={upload} aria-label="存档备份文件" />
            <button className="subtle" onClick={() => file.current?.click()}>
              <Upload />
              导入存档
            </button>
          </>
        )
      }
    >
      {legacy ? (
        <>
          {!legacy.length && <p>这个站点还没有找到原版存档。</p>}
          {legacy.map((g) => (
            <button className="volume" key={g.sessionId} onClick={() => adapt(g)}>
              <span>
                {g.waifu!.name}
                <small>
                  {dateLabel(g.lastUpdated)} · {g.chatHistory.length} 条记录
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </>
      ) : (
        <>
          {unfinished.map((d) => {
            const title = d.book?.title || d.seed.name || '未命名的故事';
            return (
              <article className="book-row draft-row" key={d.id}>
                <button
                  className="volume sample"
                  aria-label={'继续创作「' + title + '」'}
                  onClick={() => reopen(d)}
                >
                  <Feather />
                  <span>
                    <small>草稿　·　{dateLabel(d.updated)}</small>
                    <strong>{title}</strong>
                    {d.preparation ? (
                      <DraftProgress id={d.preparation} />
                    ) : (
                      <small>{d.book ? '故事开始之前' : '人物与世界'}　·　继续创作</small>
                    )}
                    <DraftProgress id={studioJob(d.id)} studio />
                  </span>
                  <ChevronRight />
                </button>
                <button
                  className="bare"
                  aria-label={'删除草稿「' + title + '」'}
                  onClick={() => askDiscard(d)}
                >
                  <Trash2 />
                </button>
              </article>
            );
          })}
          {!library.length && !unfinished.length && (
            <p className="hint">书架还空着。创作草稿和开始后的故事都会自动保存在这里。</p>
          )}
          {library.map((s) => (
            <article key={s.id} className="book-row">
              <button className="volume" onClick={() => open(s)}>
                {s.portrait ? <img src={s.portrait} alt="" /> : <Bookmark />}
                <div>
                  <small>
                    DAY {pad(s.day)}　·　{s.book.name}
                    {s.parent?.startsWith('classic:') ? '　/　续篇' : s.parent ? '　/　分支' : ''}
                  </small>
                  <h3>{s.book.title}</h3>
                  <small>
                    {s.location}　·　第 {s.turns.length} 幕　·　{dateLabel(s.updated)}
                  </small>
                  <DraftProgress id={studioJob(s.id)} studio />
                </div>
                <ChevronRight />
              </button>
              <div className="actions minor">
                <button className="bare" onClick={() => show({ s })}>
                  <BookOpen />
                  逐幕回看
                </button>
                <button className="bare" onClick={() => confirm(s)}>
                  <Download />
                  备份
                </button>
                <button className="bare" onClick={() => duplicate(s)}>
                  <Copy />
                  创建分支
                </button>
                <button className="bare" onClick={() => edit(s)}>
                  <Feather />
                  沿用设定重开
                </button>
                <button className="bare" onClick={() => ask(s)}>
                  <Trash2 />
                  删除
                </button>
              </div>
            </article>
          ))}
          <section className="examples" aria-label="七日实玩">
            <h3>七日实玩</h3>
            <p className="hint">点开即可逐幕阅读。可以从任意一幕分支，也可以只带走设定和画作。</p>
            {readings.map((entry) => (
              <article className="sample-row" key={entry.key}>
                <button className="volume sample" onClick={() => sample(entry)} aria-label={entry.label}>
                  <img className={'reading-cover ' + entry.key} src={entry.cover} alt="" loading="lazy" />
                  <span>
                    <small>{entry.caption}</small>
                    <strong>
                      {entry.title}
                      <span>{entry.chapter}</span>
                    </strong>
                    <small>{entry.detail}</small>
                  </span>
                  <ChevronRight />
                </button>
                <button
                  className="bare"
                  onClick={() => sample(entry, true)}
                  aria-label={'沿用「' + entry.chapter + '」的设定重开'}
                >
                  <Feather />
                  沿用设定重开
                </button>
              </article>
            ))}
          </section>
        </>
      )}
      {deleting && (
        <Panel
          title="删除这份草稿？"
          close={() => askDiscard(undefined)}
          foot={
            <>
              <button className="bare" onClick={() => askDiscard(undefined)}>
                保留
              </button>
              <button
                className="primary destructive"
                onClick={() => {
                  discard(deleting);
                  askDiscard(undefined);
                }}
              >
                删除草稿
              </button>
            </>
          }
        >
          <p>这份草稿的设定和画作将从此浏览器删除。已开始的故事不受影响。</p>
          {(deleting.preparation || studioJob(deleting.id)) && (
            <p>同时停止后台任务并删除未领取的素材。已发出的请求可能仍会计费。</p>
          )}
        </Panel>
      )}
      {backingUp && (
        <Panel
          title="保存完整备份？"
          close={() => confirm(undefined)}
          foot={
            <>
              <button className="bare" onClick={() => confirm(undefined)}>
                返回
              </button>
              <button className="primary" onClick={() => backup(backingUp)}>
                下载完整存档
              </button>
            </>
          }
        >
          <p>
            《{backingUp.book.title}
            》的备份包含正文、画作、个人手记和角色私记。文件没有加密，请妥善保管。导入时会另建一份存档。
          </p>
          <p className="hint">只想分享故事时，可以到手账的「回放」里导出正文。</p>
        </Panel>
      )}
      {removing && (
        <Panel
          title="删除这本故事？"
          close={() => ask(undefined)}
          foot={
            <>
              <button className="bare" onClick={() => ask(undefined)}>
                保留
              </button>
              <button
                className="primary destructive"
                onClick={() => {
                  remove(removing);
                  ask(undefined);
                }}
              >
                确认删除
              </button>
            </>
          }
        >
          <p>
            《{removing.book.title}》第 {removing.day}{' '}
            天的这份存档、手记和插画将从此浏览器移除。其他分支仍会保留。
          </p>
          {studioJob(removing.id) && <p>同时停止画室任务并删除未领取的立绘。已发出的请求可能仍会计费。</p>}
        </Panel>
      )}
    </Panel>
  );
}
function Cover({
  fresh,
  shelf,
  count,
  latest,
  resume,
}: {
  fresh: () => void;
  shelf: () => void;
  count: number;
  latest?: Save;
  resume: () => void;
}) {
  const { motion, text, settings } = useGame();
  return (
    <main className="cover page">
      <Stage home portrait={artist} motion={motion} />
      <header className="top">
        <Mark />
        <SettingsButton />
      </header>
      <section className="cover-main">
        <div className="wordmark">
          <span className="eyebrow">
            <i /> A VISUAL NOVEL <i />
          </span>
          <h1>
            第八日
            <Sparkle className="twinkle" strokeWidth={1} />
          </h1>
          <p>第七天以后，我们还会见面吗？</p>
        </div>
        <nav className="bookmarks">
          {latest && (
            <button className="cover-play" onClick={resume}>
              <BookOpen />
              <span>
                继续故事
                <small>
                  DAY {pad(latest.day)}　·　{latest.book.title}
                </small>
              </span>
              <ArrowRight />
            </button>
          )}
          <button className={latest ? 'cover-alt' : 'cover-play'} onClick={fresh}>
            <Feather />
            新的故事
            <ArrowRight />
          </button>
          {!latest && (
            <a
              className="cover-alt sample-bet"
              href="?read=yuzu&scene=16"
              title="在海堤猜小号，体验两条实玩路线。无需生成。"
            >
              <BookOpen />
              先玩一幕
              <ChevronRight />
            </a>
          )}
          <button className="cover-alt" onClick={shelf}>
            <Library />
            我的书架
            {count > 0 && (
              <small className="draft-count" aria-hidden="true">
                草稿 {count}
              </small>
            )}
            <ChevronRight />
          </button>
        </nav>
      </section>
      <footer className="cover-footer">
        {writingTeam(text) ? (
          <button className="story-models" onClick={settings} aria-label="查看云端故事模型">
            Aimon　·　Opus 5.6 导演　/　Neon 写作
          </button>
        ) : (
          <span>
            01　—　07　 <i />
            　08
          </span>
        )}
        <a href="/classic.html">
          进入原版 <ArrowRight />
        </a>
      </footer>
    </main>
  );
}
export function NovelApp() {
  const [prefs, configure] = useState(getPreferences);
  const [settings, show] = useState(false);
  const [screen, go] = useState<'cover' | 'setup' | 'reader'>('cover');
  const [library, order] = useState<Save[]>([]);
  const [s, openBook] = useState<Save>();
  const [legacy, adapt] = useState<GameState>();
  const [draft, edit] = useState<Save>();
  const [resumed, recover] = useState<Workspace>();
  const [unfinished, sync] = useState<Draft[]>([]);
  const [shelf, list] = useState(() => !!readingByLink());
  const [busy, status] = useState('');
  const lock = useRef<AbortController | null>(null);
  const [error, say] = useState<{ message: string; stage?: string; retry?: () => void }>();
  const fail = (e: unknown) => say({ message: e instanceof Error ? e.message : '操作未完成，请重试' });
  useEffect(() => {
    let active = true;
    drafts()
      .then((rows) => {
        if (active) sync(rows);
      })
      .catch((e) => {
        if (active) fail(e);
      });
    books()
      .then((values) => {
        if (active) order(values);
      })
      .catch((e) => {
        if (active) fail(e);
      });
    return () => {
      active = false;
      lock.current?.abort();
    };
  }, []);
  const run = async (label: string, job: Job, retryable = false) => {
    if (lock.current) return false;
    const ctl = new AbortController();
    lock.current = ctl;
    let stage = label;
    status(label);
    try {
      await job(ctl.signal, (newLabel) => {
        if (!ctl.signal.aborted) {
          stage = newLabel;
          status(newLabel);
        }
      });
      return !ctl.signal.aborted;
    } catch (e) {
      if (!ctl.signal.aborted) {
        ctl.abort();
        if (retryable && e instanceof TemporaryModelError) {
          say({
            message: e.message,
            stage: stage.replace(/[….]+$/u, ''),
            retry: () => {
              say(undefined);
              void run(label, job, true);
            },
          });
        } else fail(e);
      }
      return false;
    } finally {
      if (lock.current === ctl) {
        lock.current = null;
        status('');
      }
    }
  };
  const start = (record?: GameState, base?: Save, workspace?: Workspace) => {
    list(false);
    adapt(record);
    edit(base);
    recover(workspace);
    go('setup');
  };
  const reopen = (row: Draft) =>
    run('打开草稿…', async (signal) => {
      const workspace = await recoverDraft(row.id);
      const record = workspace.legacyId
        ? (await getAllSessions()).find((g) => g.sessionId === workspace.legacyId)
        : undefined;
      signal.throwIfAborted();
      if (workspace.legacyId && !record) throw new Error('找不到用于续写的原版存档。草稿仍然保留。');
      start(record, undefined, workspace);
    });
  const discard = (row: Draft) =>
    run('删除草稿…', async () => {
      await dropDraft(row);
      sync((old) => old.filter((d) => d.id !== row.id));
      await removePreparations(row.id, row.preparation);
    });
  const read = (save: Save) => {
    list(false);
    recover(undefined);
    edit(undefined);
    adapt(undefined);
    openBook(save);
    go('reader');
  };
  const amend = async (next: Save, signal?: AbortSignal) => {
    const saved = await commit(next, signal);
    order((old) => [saved, ...old.filter((x) => x.id !== saved.id)]);
    read(saved);
  };
  const duplicate = (record: Save) => run('保存新分支…', (signal) => amend(fork(record), signal));
  const remove = (record: Save) =>
    run('删除存档…', async () => {
      await removeBook(record);
      order((prev) => prev.filter((r) => r.id !== record.id));
      if (s?.id === record.id) go('cover');
      await removePreparations(record.id);
    });
  const showShelf = () =>
    run('整理书架…', async (signal) => {
      const [updated, work] = await Promise.all([books(), drafts()]);
      signal.throwIfAborted();
      order(updated);
      sync(work);
      list(true);
    });
  const resume = () =>
    run('打开存档…', async (signal) => {
      const latest = await books();
      signal.throwIfAborted();
      order(latest);
      if (latest.length) read(latest[0]);
      else list(true);
    });
  const origin =
    s?.parent && s.turns.length
      ? library.find((b) => b.id === s.parent && b.turns[0]?.id === s.turns[0].id)
      : undefined;
  const back = () =>
    run('打开原来的故事…', async (signal) => {
      const updated = await books();
      signal.throwIfAborted();
      order(updated);
      const base = updated.find((b) => b.id === origin?.id);
      if (!base) throw new Error('找不到原来的故事。当前分支仍保留在书架。');
      read(base);
    });
  const home = () => {
    go('cover');
    openBook(undefined);
    recover(undefined);
    edit(undefined);
    adapt(undefined);
    drafts().then(sync).catch(fail);
    books().then(order).catch(fail);
  };
  return (
    <Context.Provider value={{ ...prefs, settings: () => show(true), run, fail }}>
      {screen === 'cover' && (
        <Cover
          fresh={() => start()}
          shelf={showShelf}
          latest={library[0]}
          resume={resume}
          count={unfinished.length}
        />
      )}
      {screen === 'setup' && (
        <Setup home={home} open={amend} legacy={legacy} draft={draft} resumed={resumed} />
      )}
      {screen === 'reader' && s && (
        <Reader
          key={s.id}
          s={s}
          amend={amend}
          home={home}
          branch={() => duplicate(s)}
          shelf={showShelf}
          origin={origin}
          back={back}
        />
      )}
      {shelf && (
        <Shelf
          library={library}
          unfinished={unfinished}
          reopen={reopen}
          discard={discard}
          open={(record) => {
            read(record);
            list(false);
          }}
          duplicate={duplicate}
          restore={amend}
          adapt={start}
          edit={(base) => start(undefined, base)}
          remove={remove}
          close={() => list(false)}
        />
      )}
      {settings && <PreferencesPanel close={() => show(false)} apply={configure} />}
      {busy && (
        <Busy
          message={busy}
          story={screen === 'reader' && !shelf && !settings ? s : undefined}
          cancel={() => {
            status('正在取消…');
            lock.current?.abort();
          }}
        />
      )}
      {error && (
        <Panel
          extra="small-panel"
          title="这一步没完成"
          close={() => say(undefined)}
          foot={
            <>
              {!settings && (
                <button
                  className="bare"
                  onClick={() => {
                    say(undefined);
                    show(true);
                  }}
                >
                  <Settings2 />
                  设置
                </button>
              )}
              <button className={error.retry ? 'bare' : 'primary'} onClick={() => say(undefined)}>
                返回
              </button>
              {error.retry && (
                <button className="primary" onClick={error.retry}>
                  重试这一步
                </button>
              )}
            </>
          }
        >
          {error.stage && <p>进度停在「{error.stage}」</p>}
          <p role="alert">{error.message}</p>
          {error.retry && (
            <p className="hint">
              {prefs.text.provider === 'aimon' ? '重试会沿用这次已经收到的相同回复。' : ''}
              新的请求可能计费。返回后可以修改输入。
            </p>
          )}
        </Panel>
      )}
    </Context.Provider>
  );
}
