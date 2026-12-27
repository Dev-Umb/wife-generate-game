import { placeFrames, placeKey } from '../services/backdrop.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Dice5, Feather, Palette, RotateCw, Sparkle } from 'lucide-react';
import { JOBS_MAP, PERSONALITY_MAP, RACES_MAP, WORLD_OPTIONS } from '../story/presets.ts';
import {
  command,
  emptySeed,
  newSave,
  references,
  times,
  type Book,
  type Expressions,
  type Progress,
  type Save,
  type Seed,
} from '../story/types.ts';
import type { Model } from '../story/model.ts';
import { turnModels } from '../story/retry.ts';
import { artist, paper } from '../services/illustration.ts';
import { fromLegacy, legacySeed, playerNote } from '../services/novelStore.ts';
import { makeWriter, type DraftArt, type Study, type Workspace } from '../services/setupDraft.ts';
import { Artwork } from './Artwork.tsx';
import { useCutout } from './Stage.tsx';
import { Field, Mark, Panel, SettingsButton, Tabs, useGame, type Amend } from './ui.tsx';
import type { GameState } from '../types.ts';

export const sample: Seed = {
  ...emptySeed(),
  name: '林雾',
  job: '给地方杂志画插画的自由画师，26 岁',
  persona: '记得住很多无用的小事。遇到难题，先讲一个很冷的笑话。讨厌别人替她做决定。',
  world: '海边小城。电车沿着坡道开下去，末站是一座快停业的露天电影院。',
  appearance: '深蓝黑色齐颌短发，蓝眼睛，金色星星发夹。白衬衫敞开，深蓝内搭，炭灰长裤，手里一本蓝色速写本。',
  tone: '夏末的生活喜剧。克制，亲切，允许停顿。',
};
const tabs = { begin: '相遇', character: '人物', world: '世界' };
type EditorTab = keyof typeof tabs;
const cleanSeed = (seed: Seed) =>
  Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v?.trim() ?? ''])) as unknown as Seed;

function SeedEditor({
  seed,
  setSeed,
  note,
  setNote,
}: {
  seed: Seed;
  setSeed: (s: Seed) => void;
  note: string;
  setNote: (v: string) => void;
}) {
  const [tab, pick] = useState<EditorTab>('begin');
  const world = WORLD_OPTIONS.find((w) => seed.world.includes(w.id))?.id || 'Random';
  const field = (
    key: keyof Seed,
    label: string,
    placeholder: string,
    rows?: number,
    options?: string[],
    max = 320
  ) => (
    <Field
      label={label}
      value={seed[key] ?? ''}
      set={(v) => setSeed({ ...seed, [key]: v })}
      placeholder={placeholder}
      rows={rows}
      list={options}
      max={max}
    />
  );
  return (
    <>
      <Tabs label="故事设定" values={tabs} selected={tab} choose={pick} />
      {tab === 'begin' && (
        <>
          <div className="columns">
            {field('player', '你的称呼', '如何称呼你？', 0, [], 24)}
            {field('name', '角色名字', '留白，等一次意外的相遇', 0, [], 24)}
          </div>
          {field('world', '世界观', '现实、魔法，或一座每年都会换名字的城市…', 2, undefined, 600)}
          {field('desire', '角色自己的愿望', '即使你没有出现，这个人也想做的事', 2)}
          {field('premise', '故事大框架', '写下开端或长期矛盾，把结局留给选择。', 3, undefined, 680)}
        </>
      )}
      {tab === 'character' && (
        <>
          <div className="columns">
            {field('race', '种族', '可自由输入', 0, RACES_MAP[world])}
            {field('job', '身份与年龄', '例如 28 岁，夜班电台主持', 0, JOBS_MAP[world])}
          </div>
          <label className="field">
            <span>旁白中的角色称呼</span>
            <select
              value={seed.reference || ''}
              onChange={(e) => setSeed({ ...seed, reference: e.target.value as Seed['reference'] })}
            >
              <option value="">跟随人物设定</option>
              {references.map((value) => (
                <option key={value} value={value}>
                  {value === '姓名' ? '直接用角色名字' : value}
                </option>
              ))}
            </select>
          </label>
          {field('persona', '性格与口吻', '独特的习惯、缺点或说话方式', 0, PERSONALITY_MAP)}
          {field('interests', '工作以外的生活', '喜欢却不擅长的事、旧友、习惯或放不下的事。可以留白。', 2)}
          {field('appearance', '外貌与衣装', '发色、五官、身形、服装和配饰', 2)}
          {field('style', '绘画风格', '水彩、复古赛璐璐、铅笔线稿…')}
          {field('playerRole', '你扮演谁', '对方可以知道的职业和经历。想保密的事写在下一栏。', 2)}
          <Field
            label="只有我知道"
            value={note}
            set={setNote}
            rows={2}
            max={3500}
            placeholder="例如，我修了八年船帆，其实一直晕船。"
            hint="选填。只存入草稿和「我的手记」，不交给模型。完整备份会包含手记。"
          />
          {field(
            'playerLook',
            '你的外貌（仅双人插画）',
            '选填。发型、体貌与常穿衣物。留白时只画背影或手部。',
            2
          )}
          {field('relation', '你们的初始关系', '陌生人、通信多年的笔友、搭档…')}
        </>
      )}
      {tab === 'world' && (
        <>
          <div className="chips">
            {WORLD_OPTIONS.slice(1).map((w) => (
              <button key={w.id} onClick={() => setSeed({ ...seed, world: w.id })}>
                {w.id}
              </button>
            ))}
          </div>
          {field('world', '世界观', '地点、年代、文化和日常生活', 2, undefined, 600)}
          {field('rules', '不可打破的世界规则', '技术的边界、魔法的代价或现实条件', 2)}
          <div className="columns">
            {field('start', '开场地点', '从哪里见面？', 0, undefined, 36)}
            {field('places', '其他地点', '每行一处，也可用顿号分隔', 2)}
          </div>
          <label className="field">
            <span>开场时段</span>
            <select
              value={seed.startTime || ''}
              onChange={(e) => setSeed({ ...seed, startTime: e.target.value })}
            >
              <option value="">从故事推断</option>
              {times.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {field(
            'cast',
            '配角与势力',
            '每行一人，填写名字、来历、立场和诉求。留白由模型创作。',
            2,
            undefined,
            680
          )}
          {field('tone', '文风与氛围', '清淡的日常、轻喜剧或公路片…')}
          {field('limits', '不想出现的内容', '希望避开的情节和相处界限')}
        </>
      )}
    </>
  );
}
function BookEditor({ book, setBook }: { book: Book; setBook: (b: Book) => void }) {
  const field = (k: keyof Book, label: string, rows = 2) => (
    <Field
      label={label}
      value={Array.isArray(book[k]) ? book[k].join('\n') : (book[k] ?? '')}
      set={(v) => setBook({ ...book, [k]: k === 'cast' || k === 'places' ? v.split('\n') : v })}
      rows={rows}
      max={700}
    />
  );
  return (
    <div className="proof">
      <div className="columns">
        {field('title', '篇名', 0)}
        {field('name', '角色', 0)}
      </div>
      {field('identity', '身份')}
      {field('goal', '这周的愿望')}
      {field('premise', '故事开端')}
      <details>
        <summary>调整人物与世界</summary>
        {field('voice', '性格与口吻')}
        {field('interests', '工作以外的生活')}
        {field('look', '外观')}
        {field('relation', '双方关系')}
        {field('world', '世界')}
        {field('law', '世界法则')}
        <label className="field">
          <span>开场时段</span>
          <select
            value={book.startTime || times[0]}
            onChange={(e) => setBook({ ...book, startTime: e.target.value })}
          >
            {times.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        {field('places', '可去的地方 · 每行一处，第一处为开场', 4)}
        {field('cast', '配角 · 每行一人', 3)}
      </details>
      <details>
        <summary>查看幕后设定 · 含剧透</summary>
        {field('past', '个人经历')}
        {field('conflict', '内心矛盾')}
        {field('secret', '尚未告诉你的事')}
        {field('first', '开场行动')}
      </details>
    </div>
  );
}

interface Props {
  home: () => void;
  open: Amend;
  legacy?: GameState;
  draft?: Save;
  resumed?: Workspace;
}
export function Setup({ home, open, legacy, draft, resumed }: Props) {
  const { run, text, suggestions, fail } = useGame();
  const [seed, edit] = useState<Seed>(
    () => resumed?.seed ?? (legacy ? legacySeed(legacy) : draft?.seed || { ...sample })
  );
  const [proof, preview] = useState<Book | null>(resumed?.book ?? null);
  const [note, setNote] = useState(resumed?.openingNote ?? '');
  const [beforeEdit, editing] = useState(resumed?.beforeEdit);
  const [previous, stash] = useState<DraftArt['previous']>(resumed?.art.previous);
  const book = beforeEdit ? null : proof;
  const canReturn = beforeEdit && JSON.stringify(seed) === JSON.stringify(beforeEdit);
  const [portrait, show] = useState(
    resumed?.art.portrait ?? (legacy ? legacy.waifuImage || '' : (draft?.portrait ?? artist))
  );
  const { mask } = useCutout(portrait);
  const [faces, pose] = useState<Expressions>(resumed?.art.faces ?? draft?.faces ?? {});
  const [ground, setGround] = useState(
    resumed?.art.ground ?? (legacy ? legacy.initialSceneImage || '' : (draft?.background ?? ''))
  );
  const [placeArt, keepPlaceArt] = useState(resumed?.placeArt ?? !!draft);
  const [openingOnly, limitBackground] = useState(resumed ? !!resumed.openingOnly : !ground);
  const [places] = useState(
    () =>
      resumed?.art.places ??
      Object.fromEntries(Object.entries(draft?.frames ?? {}).filter(([key]) => key.startsWith('place:')))
  );
  const [studio, draw] = useState(false);
  const [study, remember] = useState<Study | undefined>(resumed?.art.study);
  const [generated, take] = useState<Book | undefined>(resumed?.generated);
  const [writer] = useState(() => makeWriter(resumed));
  const [unsaved, warn] = useState(false);
  const pictures = useMemo(
    () => ({ portrait, ground, faces, places, study }),
    [portrait, ground, faces, places, study]
  );
  const art = useMemo(() => ({ ...pictures, previous }), [pictures, previous]);
  const manuscript = useMemo(
    () => ({
      seed,
      openingNote: note,
      book: proof,
      beforeEdit,
      generated,
      placeArt,
      openingOnly,
      legacyId: legacy?.sessionId,
    }),
    [seed, note, proof, beforeEdit, generated, placeArt, openingOnly, legacy]
  );
  const restore = () => {
    if (!previous) return;
    const { text, pictures } = previous;
    edit(text.seed);
    setNote(text.openingNote ?? '');
    preview(text.book);
    editing(text.beforeEdit);
    take(text.generated);
    keepPlaceArt(text.placeArt);
    limitBackground(!!text.openingOnly);
    show(pictures.portrait);
    setGround(pictures.ground);
    pose(pictures.faces);
    remember(pictures.study);
    stash(undefined);
  };
  const revision = useMemo(() => ({ art, manuscript }), [art, manuscript]);
  const last = useRef(revision);
  const [receipt, saveReceipt] = useState({ revision, message: resumed ? '草稿已恢复' : '' });
  const status = receipt.revision === revision ? receipt.message : '正在保存…';
  useEffect(() => {
    if (last.current === revision) return;
    last.current = revision;
    const report = (message: string) => {
      if (last.current === revision) saveReceipt({ revision, message });
    };
    writer.save(revision.manuscript, revision.art).then(
      () => report('草稿已存到书架'),
      () => report('草稿未保存，请检查其他标签页或存储空间')
    );
  }, [revision, writer]);
  // A retry belongs to this click and its exact manuscript. Going back
  // to edit or asking for a different world creates a fresh attempt.
  const step = (
    label: string,
    job: (model: Model, signal: AbortSignal, progress: Progress) => Promise<void>
  ) => {
    const models = turnModels(text);
    return run(
      label,
      async (signal, progress) => {
        await job(models.attempt(), signal, progress);
        models.clear();
      },
      true
    );
  };
  const submit = () =>
    step('构思人物与世界…', async (model, signal) => {
      const data = cleanSeed(seed);
      const { createBook } = await import('../story/director.ts');
      signal.throwIfAborted();
      const next = await createBook(model, data, signal);
      signal.throwIfAborted();
      // Don't discard a hand-edited proof on a failed or cancelled request.
      if (proof)
        stash({
          text: beforeEdit ? { ...manuscript, seed: beforeEdit, beforeEdit: undefined } : manuscript,
          pictures,
        });
      else stash(undefined);
      editing(undefined);
      take(next);
      preview(next);
    });
  const begin = () =>
    step('揭开第一幕…', async (model, signal, progress) => {
      if (!book || !generated) return;
      const source = cleanSeed(seed);
      const ready: Book = {
        ...book,
        cast: book.cast.map((t) => t.trim()).filter(Boolean),
        places: [...new Set(book.places.map((t) => t.trim()).filter(Boolean))],
      };
      if (
        ![book.name, book.title, book.world, book.goal, book.first, ...book.places].every((t) => t.trim()) ||
        !ready.places.length
      )
        throw new Error('请填好篇名、姓名、愿望、世界、开场行动和地点，清掉空白地点行。');
      const actual = {
        ...source,
        name: ready.name,
        desire: ready.goal,
        appearance: ready.look,
        relation: ready.relation,
        rules: ready.law,
        world: ready.world !== generated.world ? ready.world : source.world,
        premise: ready.premise !== generated.premise ? ready.premise : source.premise,
        job: ready.identity !== generated.identity ? ready.identity : source.job,
        race: ready.identity !== generated.identity ? '' : source.race,
        persona: ready.voice !== generated.voice ? ready.voice : source.persona,
        interests: ready.interests !== generated.interests ? ready.interests : source.interests,
        places: book.places !== generated.places ? ready.places.join('、') : source.places,
        cast: book.cast !== generated.cast ? ready.cast.join('\n') : source.cast,
        start: ready.places[0],
        startTime: ready.startTime || times[0],
      };
      const state = legacy
        ? { ...fromLegacy(legacy, ready), seed: actual, portrait, background: ground }
        : newSave(actual, ready, portrait, ground);
      state.faces = faces;
      if (placeArt) Object.assign(state.frames, placeFrames(places, state.places));
      if (openingOnly && ground) {
        state.frames[placeKey(state.location, state.period)] = ground;
        state.background = '';
      }
      const { play } = await import('../story/engine.ts');
      signal.throwIfAborted();
      const started = await play(state, command('begin'), model, progress, signal, { suggestions });
      if (note.trim()) started.episodes.push(playerNote(started, note.trim()));
      await open(started, signal);
      try {
        await writer.finish();
      } catch {
        fail(new Error('故事已保存，草稿可能在另一页修改过，请到书架确认。'));
      }
    });
  const left = () => {
    if (book) editing(seed);
    else void writer.flush().then(home, () => warn(true));
  };
  const update = (s: Seed) => {
    if (portrait === artist && (s.name !== seed.name || s.appearance !== seed.appearance)) show('');
    edit(s);
  };
  return (
    <main className="setup page">
      <img className="land" src={ground || paper} alt="" />
      <header className="top">
        <button className="bare" onClick={left}>
          <ArrowLeft />
          {book ? '返回设定' : '标题页'}
        </button>
        <Mark />
        <SettingsButton />
      </header>
      <div className="setup-body">
        <aside className="preview">
          {portrait === artist ? (
            <img className="preview-actor" alt="当前立绘" src={portrait} />
          ) : portrait ? (
            <div className="preview-photo">
              <img
                alt="当前立绘"
                src={portrait}
                style={mask ? { maskImage: `url("${mask}")`, WebkitMaskImage: `url("${mask}")` } : undefined}
              />
            </div>
          ) : null}
          <div className="preview-info">
            <small className="eyebrow">CHARACTER　/　01</small>
            <h2>{book?.name || seed.name || '尚未相识'}</h2>
            <button className="glass" onClick={() => draw(true)}>
              <Palette />
              立绘与背景
              {study && <small>有草图</small>}
            </button>
          </div>
        </aside>
        <section className="editor" aria-label="创作故事">
          <div className="editor-title">
            <div className="draft-line">
              <span className="eyebrow">{book ? '02　/　PROLOGUE' : '01　/　ORIGIN'}</span>
              <small role="status">{status}</small>
            </div>
            <h1>{book ? '故事开始之前' : legacy ? '从旧日续写' : '从一次相遇开始'}</h1>
            {previous ? (
              <button className="recover-setup" onClick={restore}>
                <RotateCw size={14} />
                恢复刚才的内容
              </button>
            ) : (
              <p>
                {book
                  ? '可以改写起点。此刻，第七天的结局还不存在。'
                  : legacy
                    ? '承接原来的交谈、回忆和物品，生成一份独立的新存档。'
                    : '写下你在意的部分。其余留白，交给模型补全。'}
              </p>
            )}
          </div>
          <div className="editor-content" key={book ? 'book' : 'seed'}>
            {!book && Object.keys(places).length > 0 && (
              <label className="option-line">
                <input type="checkbox" checked={placeArt} onChange={(e) => keepPlaceArt(e.target.checked)} />
                沿用同名地点的背景画
              </label>
            )}
            {book ? (
              <BookEditor book={book} setBook={preview} />
            ) : (
              <SeedEditor seed={seed} setSeed={update} note={note} setNote={setNote} />
            )}
          </div>
          <footer className="editor-foot">
            {book ? (
              <button className="bare" onClick={submit}>
                <RotateCw />
                重新构思
              </button>
            ) : (
              !legacy && (
                <button
                  className="bare"
                  onClick={() => {
                    stash({ text: manuscript, pictures });
                    editing(undefined);
                    preview(null);
                    edit(seed.name || seed.world ? emptySeed() : { ...sample });
                    setNote('');
                    show(seed.name || seed.world ? '' : artist);
                    pose({});
                    remember(undefined);
                    take(undefined);
                    setGround('');
                    limitBackground(true);
                    keepPlaceArt(false);
                  }}
                >
                  {seed.name || seed.world ? (
                    <>
                      <Dice5 />
                      全部留白
                    </>
                  ) : (
                    <>
                      <Sparkle />
                      载入林雾
                    </>
                  )}
                </button>
              )
            )}
            <button
              className="primary"
              onClick={book ? begin : canReturn ? () => editing(undefined) : submit}
            >
              {book ? (
                <>
                  <Feather />
                  进入第一天
                </>
              ) : (
                <>
                  {canReturn ? '返回成稿' : '生成设定'}
                  <ArrowRight />
                </>
              )}
            </button>
          </footer>
        </section>
      </div>
      {unsaved && (
        <Panel
          title="草稿没有保存"
          close={() => warn(false)}
          foot={
            <>
              <button className="bare" onClick={home}>
                放弃未保存的改动
              </button>
              <button className="primary" onClick={() => warn(false)}>
                继续编辑
              </button>
            </>
          }
        >
          <p>请检查本机存储空间，或确认草稿是否在其他标签页改过。仍可下载画作，或独立进入第一天。</p>
        </Panel>
      )}
      {studio && (
        <Artwork
          portrait={portrait}
          study={study}
          remember={remember}
          faces={faces}
          background={ground}
          opening={{
            place: [book?.places[0] || seed.start, book?.startTime || seed.startTime || times[0]]
              .filter(Boolean)
              .join(' · '),
            only: openingOnly,
            set: limitBackground,
          }}
          look={book?.look || seed.appearance || [seed.name, seed.race, seed.job].join(' ')}
          style={seed.style}
          stage={[
            book?.world ?? seed.world,
            book?.places[0] ?? seed.start,
            book?.startTime || seed.startTime || times[0],
          ].join(' ')}
          close={() => draw(false)}
          apply={async (kind, img, _, face) =>
            face ? pose({ ...faces, [face]: img }) : kind === 'portrait' ? show(img) : setGround(img)
          }
        />
      )}
    </main>
  );
}
