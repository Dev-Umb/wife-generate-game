import { placeFrames, placeKey } from '../services/backdrop.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Dice5, Feather, Palette, RotateCw, Sparkle } from 'lucide-react';
import { initialSeed, sample } from './choices.ts';
import { StoryChoices } from './StoryChoices.tsx';
import { BeforeStory } from './FieldGuide.tsx';
import { LivePortrait } from './Puppet.tsx';
import { PreparationModePicker, Track, usePreparation } from './Preparation.tsx';
import { openWithStudio, preparation, studioJob } from '../services/preparation.ts';
import { writingTeam } from '../story/collaboration.ts';
import type { PreparationMode } from '../story/preparation.ts';
import {
  command,
  emptySeed,
  newSave,
  times,
  type Book,
  type Edition,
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

function cleanBook(book: Book): Book {
  const ready = {
    ...book,
    cast: book.cast.map((t) => t.trim()).filter(Boolean),
    places: [...new Set(book.places.map((t) => t.trim()).filter(Boolean))],
  };
  if (
    ![book.name, book.title, book.world, book.goal, book.first, ...book.places].every((t) => t.trim()) ||
    !ready.places.length
  )
    throw new Error('请填好篇名、姓名、愿望、世界、开场行动和地点，清掉空白地点行。');
  return ready;
}
const setting = (b: Book) =>
  JSON.stringify([
    b.name,
    b.identity,
    b.look,
    b.world,
    b.law,
    b.premise,
    b.startTime,
    b.places,
    b.goal,
    b.relation,
    b.interests,
    b.cast,
  ]);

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
  const { run, text, art: artConfig, motion, suggestions, fail } = useGame();
  const team = writingTeam(text);
  const [seed, edit] = useState<Seed>(
    () => resumed?.seed ?? (legacy ? legacySeed(legacy) : draft?.seed || { ...initialSeed })
  );
  const [adjusting, adjust] = useState(false);
  const [editorId, resetEditor] = useState(0);
  const [proof, preview] = useState<Book | null>(resumed?.book ?? null);
  const [note, setNote] = useState(resumed?.openingNote ?? '');
  const [beforeEdit, editing] = useState(resumed?.beforeEdit);
  const [previous, stash] = useState<DraftArt['previous']>(resumed?.art.previous);
  const [ticket, setTicket] = useState(resumed?.preparation);
  const { state: activity, refresh } = usePreparation(ticket);
  const [edition, publish] = useState<Edition | undefined>(resumed?.art.edition);
  const [prepared, setPrepared] = useState(resumed?.prepared);
  const [receiveError, problem] = useState<string>();
  const [attempt, retry] = useState(0);
  const job = activity?.s;
  const book = ticket ? (job?.book ?? null) : beforeEdit ? null : proof;
  const needsCards = book && (!edition || !prepared || setting(book) !== setting(prepared));
  const shown = ticket ? (job?.atlas ? { atlas: job.atlas } : undefined) : needsCards ? undefined : edition;
  const prior = useMemo(
    () => (legacy && book ? fromLegacy(legacy, book).episodes : undefined),
    [legacy, book]
  );
  const canReturn =
    beforeEdit &&
    (Object.keys({ ...seed, ...beforeEdit }) as (keyof Seed)[]).every(
      (key) => (seed[key] ?? '') === (beforeEdit[key] ?? '')
    );
  const [portrait, show] = useState(
    resumed?.art.portrait ?? (legacy ? legacy.waifuImage || '' : (draft?.portrait ?? artist))
  );
  const { mask } = useCutout(portrait);
  const [puppet, bind] = useState(resumed?.art.puppet ?? draft?.puppet);
  const [writer] = useState(() => makeWriter(resumed));
  const pendingPortrait = studioJob(writer.id);
  const custom = !!pendingPortrait || (!!portrait && portrait !== artist);
  const [redraft, confirmRedraft] = useState(false);
  const [selection, choose] = useState<PreparationMode | undefined>(resumed?.preparationMode);
  const mode =
    selection === 'keep' && !custom
      ? 'text'
      : (selection ?? (artConfig.provider !== 'aimon' ? 'text' : custom ? 'keep' : 'full'));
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
  const [unsaved, warn] = useState(false);
  const pictures = useMemo(
    () => ({ portrait, ground, faces, places, study, edition, puppet }),
    [portrait, ground, faces, places, study, edition, puppet]
  );
  const art = useMemo(() => ({ ...pictures, previous }), [pictures, previous]);
  const manuscript = useMemo(
    () => ({
      seed,
      openingNote: note,
      book: proof,
      beforeEdit,
      generated,
      preparation: ticket,
      preparationMode: selection,
      prepared,
      placeArt,
      openingOnly,
      legacyId: legacy?.sessionId,
    }),
    [seed, note, proof, beforeEdit, generated, placeArt, openingOnly, legacy, ticket, selection, prepared]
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
    setPrepared(text.prepared);
    publish(pictures.edition);
    bind(pictures.puppet);
    choose(text.preparationMode);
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
  // Keep the ticket in IndexedDB until the new proof and ALL images have
  // committed together. Closing this screen during the download is safe.
  useEffect(() => {
    if (!ticket || job?.phase !== 'ready') return;
    const controller = new AbortController();
    const { signal } = controller;
    const receive = async () => {
      const result = await preparation.result(ticket, signal);
      signal.throwIfAborted();
      const retained = proof
        ? {
            text: { ...manuscript, preparation: undefined, seed: beforeEdit ?? seed, beforeEdit: undefined },
            pictures,
          }
        : undefined;
      const original =
        job.done.includes('book') && proof && setting(proof) === setting(result.book) && generated
          ? generated
          : result.book;
      const cover = result.portrait || portrait;
      const nextFaces = result.portrait ? {} : faces;
      const nextPuppet = result.portrait ? result.puppet : puppet;
      const reusing = job.mode === 'text' ? ('text' as const) : undefined;
      const next = {
        ...manuscript,
        preparation: undefined,
        preparationMode: reusing,
        beforeEdit: undefined,
        book: result.book,
        generated: original,
        prepared: result.book,
      };
      const images = {
        ...pictures,
        portrait: cover,
        faces: nextFaces,
        edition: result.edition,
        puppet: nextPuppet,
        previous: retained,
      };
      await writer.save(next, images);
      void preparation.change(ticket, 'remove').catch(() => {
        /* expires on the server */
      });
      if (signal.aborted) return;
      stash(retained);
      editing(undefined);
      take(original);
      preview(result.book);
      setPrepared(result.book);
      show(cover);
      pose(nextFaces);
      publish(result.edition);
      bind(nextPuppet);
      choose(reusing);
      adjust(false);
      setTicket(undefined);
      problem(undefined);
    };
    void receive().catch(() => {
      if (!signal.aborted) problem('成稿已留在后台。请检查本机存储和其他标签页后重新领取。');
    });
    return () => controller.abort();
  }, [
    ticket,
    job,
    attempt,
    proof,
    manuscript,
    beforeEdit,
    seed,
    pictures,
    generated,
    portrait,
    faces,
    puppet,
    writer,
  ]);
  const create = (existing?: Book) => {
    if (team) {
      return run('提交后台筹备…', async (signal) => {
        const revised = existing ? cleanBook(existing) : undefined;
        const id = crypto.randomUUID();
        const data = cleanSeed(seed);
        await writer.save({ ...manuscript, preparation: id }, art);
        problem(undefined);
        adjust(false);
        // A lost reply may still mean acceptance. Reconnect by the same id.
        try {
          await preparation.submit(
            id,
            {
              mode,
              seed: data,
              book: revised,
              previous: book && !existing ? { title: book.title, premise: book.premise } : undefined,
            },
            signal
          );
        } finally {
          setTicket(id);
          refresh();
        }
      });
    }
    const opening = openingBrief(book ?? undefined);
    return step('构思人物与世界…', async (model, signal, progress) => {
      const data = cleanSeed(seed);
      const { createBook } = await import('../story/director.ts');
      const { createAtlas } = await import('../story/atlas.ts');
      signal.throwIfAborted();
      const next = existing ? cleanBook(existing) : await createBook(model, data, signal, opening);
      progress('整理地图与道具卡…');
      const atlas = await createAtlas(model, next, data, signal);
      signal.throwIfAborted();
      // Don't discard a hand-edited proof on a failed or cancelled request.
      if (proof)
        stash({
          text: beforeEdit ? { ...manuscript, seed: beforeEdit, beforeEdit: undefined } : manuscript,
          pictures,
        });
      else stash(undefined);
      editing(undefined);
      take(existing && generated ? generated : next);
      setPrepared(next);
      publish({ atlas });
      preview(next);
      adjust(false);
    });
  };
  const submit = () => create();
  const begin = () =>
    step('揭开第一幕…', async (model, signal, progress) => {
      if (!book || !generated || ticket || needsCards) return;
      const source = cleanSeed(seed);
      const ready = cleanBook(book);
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
      state.edition = edition;
      state.puppet = puppet;
      if (placeArt) Object.assign(state.frames, placeFrames(places, state.places));
      if (openingOnly && ground) {
        state.frames[placeKey(state.location, state.period)] = ground;
        state.background = '';
      }
      const { play } = await import('../story/engine.ts');
      signal.throwIfAborted();
      const started = await play(state, command('begin'), model, progress, signal, { suggestions });
      if (note.trim()) started.episodes.push(playerNote(started, note.trim()));
      await openWithStudio(writer.id, started.id, () => open(started, signal));
      try {
        await writer.finish();
      } catch {
        fail(new Error('故事已保存，草稿可能在另一页修改过，请到书架确认。'));
      }
    });
  const left = () => {
    if (book && !ticket) {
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
          {book && !ticket ? '返回设定' : '标题页'}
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
              {puppet && <LivePortrait puppet={puppet} motion={motion} />}
            </div>
          ) : null}
          <div className="preview-info">
            <small className="eyebrow">CHARACTER　/　01</small>
            <h2>{book?.name || seed.name || '尚未相识'}</h2>
            <button className="glass" disabled={!!ticket} onClick={() => draw(true)}>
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
            <h1>
              {book
                ? '故事开始之前'
                : ticket
                  ? '正在准备新故事'
                  : legacy
                    ? '从旧日续写'
                    : '想遇见怎样的故事？'}
            </h1>
            {ticket ? (
              <p>可以关掉页面，保留本机服务运行。稍后从书架继续。</p>
            ) : previous ? (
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
            {!ticket && pendingPortrait && (
              <button className="subtle" onClick={() => draw(true)}>
                <Palette size={15} /> 画室有一份动态立绘，开局后也可领取
              </button>
            )}
            {ticket && (
              <Track
                id={ticket}
                state={activity}
                refresh={refresh}
                fallback={!!portrait}
                receiveError={receiveError}
                retryResult={() => {
                  problem(undefined);
                  retry((n) => n + 1);
                }}
                remove={() => {
                  setTicket(undefined);
                  problem(undefined);
                }}
              />
            )}
            {!ticket && !book && Object.keys(places).length > 0 && (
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
                <BeforeStory
                  seed={seed}
                  book={book}
                  portrait={portrait}
                  edition={shown}
                  puppet={puppet}
                  change={ticket ? undefined : () => adjust(true)}
                  prior={prior}
                  waiting={!!ticket}
                />
              )
            ) : (
              !ticket && <StoryChoices seed={seed} setSeed={update} note={note} setNote={setNote} />
            )}
          </div>
          {team && !ticket && !canReturn && (!book || needsCards) && (
            <PreparationModePicker mode={mode} choose={choose} custom={custom} />
          )}
          {ticket ? (
            <footer className="editor-foot">
              <small>从「我的书架」查看进度</small>
              <button className="primary" onClick={left}>
                返回标题页 <ArrowRight />
              </button>
            </footer>
          ) : (
            <footer className="editor-foot">
              {book ? (
                <button className="bare" onClick={team ? () => confirmRedraft(true) : submit}>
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
                      setPrepared(undefined);
                      publish(undefined);
                      bind(undefined);
                      choose(mode === 'text' ? 'text' : undefined);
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
                onClick={
                  book
                    ? needsCards
                      ? () => create(book)
                      : begin
                    : canReturn
                      ? () => editing(undefined)
                      : submit
                }
              >
                {book ? (
                  <>
                    <Feather />
                    {needsCards ? '筹备地图与道具' : '进入第一天'}
                  </>
                ) : (
                  <>
                    {canReturn ? '返回成稿' : team ? '提交后台筹备' : '生成设定'}
                    <ArrowRight />
                  </>
                )}
              </button>
            </footer>
          )}
        </section>
      </div>
      {redraft && (
        <Panel
          title="重新构思"
          close={() => confirmRedraft(false)}
          foot={
            <>
              <button className="bare" onClick={() => confirmRedraft(false)}>
                返回
              </button>
              <button
                className="primary"
                onClick={() => {
                  confirmRedraft(false);
                  submit();
                }}
              >
                重新筹备
              </button>
            </>
          }
        >
          <p>保留标签和自定义设定，重新生成角色卡、世界与开场。成稿后可退回这一版。</p>
          <PreparationModePicker mode={mode} choose={choose} custom={custom} />
        </Panel>
      )}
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
          dynamic={{
            id: writer.id,
            puppet,
            start: () => writer.save(manuscript, art),
            adopt: async (next, signal) => {
              const assets = { ...pictures, ...next, faces: {}, study: undefined };
              const restored = { text: manuscript, pictures };
              signal.throwIfAborted();
              await writer.save(manuscript, { ...assets, previous: restored });
              stash(restored);
              show(next.portrait);
              pose({});
              bind(next.puppet);
              remember(undefined);
              choose(mode === 'text' ? 'text' : 'keep');
            },
          }}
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
          close={() => {
            if (studioJob(writer.id) && mode === 'full') choose('keep');
            draw(false);
          }}
          apply={async (kind, img, _, face) => {
            if (face) pose({ ...faces, [face]: img });
            else if (kind === 'portrait') {
              show(img);
              choose(mode === 'text' ? 'text' : undefined);
              if (img !== portrait) bind(undefined);
            } else setGround(img);
          }}
        />
      )}
    </main>
  );
}
