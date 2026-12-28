import { placeFrames, placeKey } from '../services/backdrop.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Dice5, Feather, Palette, RotateCw, Sparkle } from 'lucide-react';
import { initialSeed, sample } from './choices.ts';
import { BookIntro, StoryChoices } from './StoryChoices.tsx';
import {
  command,
  emptySeed,
  newSave,
  times,
  type Book,
  type Expressions,
  type Progress,
  type Save,
  type Seed,
} from '../story/types.ts';
import type { Model } from '../story/model.ts';
import { turnModels } from '../story/retry.ts';
import { openingBrief } from '../story/openings.ts';
import { artist, paper } from '../services/illustration.ts';
import { fromLegacy, legacySeed, playerNote } from '../services/novelStore.ts';
import { makeWriter, type DraftArt, type Study, type Workspace } from '../services/setupDraft.ts';
import { Artwork } from './Artwork.tsx';
import { useCutout } from './Stage.tsx';
import { Field, Mark, Panel, SettingsButton, useGame, type Amend } from './ui.tsx';
import type { GameState } from '../types.ts';

const cleanSeed = (seed: Seed) =>
  Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v?.trim() ?? ''])) as unknown as Seed;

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
    () => resumed?.seed ?? (legacy ? legacySeed(legacy) : draft?.seed || { ...initialSeed })
  );
  const [adjusting, adjust] = useState(false);
  const [editorId, resetEditor] = useState(0);
  const [proof, preview] = useState<Book | null>(resumed?.book ?? null);
  const [note, setNote] = useState(resumed?.openingNote ?? '');
  const [beforeEdit, editing] = useState(resumed?.beforeEdit);
  const [previous, stash] = useState<DraftArt['previous']>(resumed?.art.previous);
  const book = beforeEdit ? null : proof;
  const canReturn =
    beforeEdit &&
    (Object.keys({ ...seed, ...beforeEdit }) as (keyof Seed)[]).every(
      (key) => (seed[key] ?? '') === (beforeEdit[key] ?? '')
    );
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
    resetEditor((n) => n + 1);
    adjust(false);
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
  const submit = () => {
    const opening = openingBrief(book ?? undefined);
    return step('构思人物与世界…', async (model, signal) => {
      const data = cleanSeed(seed);
      const { createBook } = await import('../story/director.ts');
      signal.throwIfAborted();
      const next = await createBook(model, data, signal, opening);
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
      adjust(false);
    });
  };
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
    if (book) {
      adjust(false);
      editing(seed);
    } else void writer.flush().then(home, () => warn(true));
  };
  const filled =
    !!note ||
    Object.values(seed).some(Boolean) ||
    !!portrait ||
    !!ground ||
    !!study ||
    !!proof ||
    Object.keys(faces).length > 0;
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
            <h1>{book ? '故事开始之前' : legacy ? '从旧日续写' : '想遇见怎样的故事？'}</h1>
            {previous ? (
              <button className="recover-setup" onClick={restore}>
                <RotateCw size={14} />
                恢复刚才的内容
              </button>
            ) : (
              <p>
                {book
                  ? adjusting
                    ? '改动会自动保存。可以随时回到简介。'
                    : '读一读开端。之后的事，留给你们两个。'
                  : legacy
                    ? '承接原来的交谈、回忆和物品，生成一份独立的新存档。'
                    : '点选喜欢的标签，再点取消。没选的交给故事。'}
              </p>
            )}
          </div>
          <div className="editor-content" key={book ? (adjusting ? 'adjust' : 'book') : 'seed' + editorId}>
            {!book && Object.keys(places).length > 0 && (
              <label className="option-line">
                <input type="checkbox" checked={placeArt} onChange={(e) => keepPlaceArt(e.target.checked)} />
                沿用同名地点的背景画
              </label>
            )}
            {book ? (
              adjusting ? (
                <>
                  <button className="edit-proof" onClick={() => adjust(false)}>
                    <ArrowLeft />
                    回到简介
                  </button>
                  <BookEditor book={book} setBook={preview} />
                </>
              ) : (
                <BookIntro seed={seed} book={book} change={() => adjust(true)} />
              )
            ) : (
              <StoryChoices seed={seed} setSeed={update} note={note} setNote={setNote} />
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
                    resetEditor((n) => n + 1);
                    edit(filled ? emptySeed() : { ...sample });
                    setNote('');
                    show(filled ? '' : artist);
                    pose({});
                    remember(undefined);
                    take(undefined);
                    setGround('');
                    limitBackground(true);
                    keepPlaceArt(false);
                  }}
                >
                  {filled ? (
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
