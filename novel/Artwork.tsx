import React, { useRef, useState } from 'react';
import { Download, ImagePlus, Palette, RotateCcw, Upload } from 'lucide-react';
import {
  artist,
  artistFaces,
  expressionNames,
  artPrompt,
  playerFraming,
  canGuide,
  checkedImage,
  fileImage,
  illustrate,
  paper,
  type CanvasKind,
} from '../services/illustration.ts';
import type { Emotion, Expressions } from '../story/types.ts';
import type { Study } from '../services/setupDraft.ts';
import { Field, Panel, SettingsButton, Tabs, useGame } from './ui.tsx';
import { ExpressionBatch, slots } from './ExpressionBatch.tsx';
import { PortraitProof } from './PortraitProof.tsx';
import { PuppetStudio, type PuppetTarget } from './PuppetStudio.tsx';
import { studioJob } from '../services/preparation.ts';

export interface ArtworkProps {
  portrait: string;
  dynamic?: PuppetTarget;
  background: string;
  backgroundNote?: string;
  opening?: { place: string; only: boolean; set: (only: boolean) => void };
  look: string;
  style: string;
  playerLook?: string;
  together?: boolean;
  stage: string;
  scene?: string;
  frame?: string;
  item?: { label: string; image?: string };
  begin?: CanvasKind;
  memoryTitle?: string;
  faces?: Expressions;
  outfit?: { day: number; portrait: string; faces: Expressions };
  study?: Study;
  remember?: (study?: Study) => void;
  mood?: Emotion;
  apply: (
    kind: CanvasKind,
    image: string,
    signal: AbortSignal,
    face?: Emotion,
    todayOnly?: boolean
  ) => Promise<void>;
  close: () => void;
}
const labels = { portrait: '角色立绘', background: '背景', scene: '本幕插画', item: '物品绘制' };
export function Artwork(props: ArtworkProps) {
  const { art, run, fail } = useGame();
  const { item, portrait, background, frame, scene, close, study, remember } = props;
  const [kind, toKind] = useState<CanvasKind>(item ? 'item' : study?.kind || props.begin || 'portrait');
  const [slot, pickSlot] = useState<Emotion | ''>(study?.face || '');
  const [daily, setDaily] = useState(
    !!props.outfit?.portrait || !!Object.keys(props.outfit?.faces ?? {}).length
  );
  const todayOnly = kind === 'portrait' && daily;
  const dayReference =
    props.outfit?.portrait && (kind === 'scene' || (todayOnly && !!slot)) ? props.outfit.portrait : '';
  const reference = dayReference || portrait;
  const guideLabel = dayReference ? '这次参考当日造型' : '这次参考常驻立绘';
  const [batch, openBatch] = useState(false);
  const [animate, animateIn] = useState(false);
  const [includePlayer, showPlayer] = useState(false);
  const [guide, setGuide] = useState('');
  const [rerouted, report] = useState('');
  const eligible = canGuide(art, kind, reference) && (kind === 'scene' || todayOnly || !!slot);
  const guided = eligible && guide === reference;
  const [images, change] = useState<Record<string, string>>({
    portrait,
    background,
    scene: frame || '',
    item: item?.image || '',
    ...(portrait === artist ? artistFaces : {}),
    ...props.faces,
    today: props.outfit?.portrait || '',
    ...Object.fromEntries(
      Object.entries(props.outfit?.faces ?? {}).map(([face, data]) => ['today:' + face, data ?? ''])
    ),
    ...(study ? { [study.face || study.kind]: study.image } : {}),
  });
  const key = todayOnly ? (slot ? 'today:' + slot : 'today') : kind === 'portrait' && slot ? slot : kind;
  const builtInFace = slot ? artistFaces[slot] : undefined;
  const current = images[key] || '';
  const savedToday = slot ? props.outfit?.faces[slot] : props.outfit?.portrait;
  const newOutfit = todayOnly && !savedToday && !current;
  const image = (next: string) => change((old) => ({ ...old, [key]: next }));
  const promptFor = (k: CanvasKind, face = slot, onDay = daily) =>
    artPrompt(
      k,
      props.look,
      k === 'item' ? item!.label : k === 'scene' ? scene || '' : props.stage,
      props.style,
      k === 'portrait' && onDay && !face
        ? '为今天设计另一套符合角色身份和时代的衣装。若有参考图，保留同一张脸、发型、五官、身形、画风和构图，只改衣装和配饰。新衣着以你补充的描述为准。'
        : k === 'portrait' && face
          ? '表情立绘。镜头构图、衣装保持一致，此刻的神情是「' +
            expressionNames[face] +
            '」，用眉眼和自然的姿态表现。若有参考图，保持原有画布、位置、拍摄距离、服装和面部特征，只调整表情。遵循上方的背景要求。'
          : '',
      { aimonPortrait: art.provider === 'aimon', includePlayer, playerLook: props.playerLook }
    );
  const [prompt, setPrompt] = useState(() => study?.prompt || promptFor(kind));
  const hasStudy = study && (study.face || study.kind) === key;
  const file = useRef<HTMLInputElement>(null);
  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    try {
      image(await checkedImage(await fileImage(selected)));
    } catch (err) {
      fail(err);
    }
  };
  const render = () =>
    run('绘制' + labels[kind] + '…', async (signal) => {
      let actual = art.model;
      const result = await checkedImage(
        await illustrate(art, kind, prompt, signal, guided ? reference : undefined, (name) => {
          actual = name;
        })
      );
      signal.throwIfAborted();
      report(art.model !== actual ? result : '');
      image(result);
      if (kind === 'portrait' || kind === 'background')
        remember?.({ kind, face: (kind === 'portrait' && slot) || undefined, image: result, prompt });
    });
  const apply = () =>
    run('保存画作…', async (signal) => {
      await props.apply(kind, current, signal, kind === 'portrait' && slot ? slot : undefined, todayOnly);
      if (hasStudy) remember?.();
      close();
    });
  const options = scene
    ? { portrait: '角色立绘', background: '此地背景', scene: '本幕插画' }
    : { portrait: '角色立绘', background: '故事背景' };
  const batchAvailable = kind === 'portrait' && !todayOnly && canGuide(art, 'portrait', portrait);
  if (animate && props.dynamic)
    return (
      <PuppetStudio
        target={props.dynamic}
        portrait={portrait}
        look={props.look}
        style={props.style}
        close={close}
        back={() => animateIn(false)}
      />
    );
  if (batch && batchAvailable)
    return (
      <ExpressionBatch
        base={portrait}
        images={images}
        saved={{ ...(portrait === artist ? artistFaces : {}), ...props.faces }}
        promptFor={(face) => promptFor('portrait', face, false)}
        preview={(face, data) => change((old) => ({ ...old, [face]: data }))}
        adopt={async (face, data, signal) => {
          await props.apply('portrait', data, signal, face, false);
          if (study?.face === face) remember?.();
        }}
        back={() => openBatch(false)}
      />
    );
  return (
    <Panel
      title={
        props.memoryTitle ? '绘制「' + props.memoryTitle + '」' : item ? '绘制「' + item.label + '」' : '画室'
      }
      caption="ILLUSTRATION"
      close={close}
      extra="wide"
      foot={
        <>
          <SettingsButton label="绘图设置" />
          <button
            className="primary"
            onClick={apply}
            disabled={
              newOutfit || (kind === 'background' && !!props.backgroundNote && !props.background && !current)
            }
          >
            {todayOnly
              ? (current || newOutfit ? '采用' : '移除') +
                '当日' +
                (slot ? '「' + expressionNames[slot] + '」立绘' : '造型')
              : kind === 'portrait' && slot
                ? current
                  ? '采用「' + expressionNames[slot] + '」立绘'
                  : '使用常驻立绘'
                : current
                  ? '采用这张' + labels[kind]
                  : '移除' + labels[kind]}
          </button>
        </>
      }
    >
      {!item && !props.memoryTitle && (
        <Tabs
          values={options}
          label="画布"
          selected={kind as keyof typeof options}
          choose={(k) => {
            toKind(k);
            setPrompt(
              study?.kind === k && (k !== 'portrait' || (study.face || '') === slot)
                ? study.prompt
                : promptFor(k)
            );
          }}
        />
      )}
      <div className="studio">
        <div className={'easel ' + kind}>
          {current ? (
            kind === 'portrait' ? (
              <PortraitProof src={current} alt={labels[kind]} />
            ) : (
              <img src={current} alt={labels[kind]} />
            )
          ) : (
            <ImagePlus />
          )}
        </div>
        <div>
          {kind === 'portrait' && props.dynamic && (
            <>
              <button className="subtle puppet-launch" onClick={() => animateIn(true)}>
                {props.dynamic.puppet ? '查看与调整动态立绘' : '制作动态立绘'} · Live2D
              </button>
              {studioJob(props.dynamic.id) && (
                <small className="hint">上次提交的立绘可在这里查看和领取。</small>
              )}
            </>
          )}
          {kind === 'portrait' && props.outfit && (
            <label className="option-line">
              <input
                type="checkbox"
                checked={daily}
                onChange={(e) => {
                  const value = e.target.checked;
                  setGuide('');
                  setDaily(value);
                  pickSlot('');
                  setPrompt(promptFor('portrait', '', value));
                }}
              />
              只在第 {props.outfit.day} 日换装
            </label>
          )}
          {kind === 'portrait' && (
            <label className="field">
              <span>随剧情切换表情</span>
              <select
                value={slot}
                onChange={(e) => {
                  const face = e.target.value as Emotion | '';
                  pickSlot(face);
                  setPrompt(
                    study?.kind === 'portrait' && (study.face || '') === face
                      ? study.prompt
                      : promptFor('portrait', face)
                  );
                }}
              >
                <option value="">{daily ? '当日造型' : '常驻立绘'}</option>
                {Object.entries(expressionNames).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                    {k === props.mood ? ' · 此刻' : ''}
                    {images[daily ? 'today:' + k : k] ? ' · 已配置' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {batchAvailable && (
            <button className="bare expression-open" onClick={() => openBatch(true)}>
              {slots.some((face) => !images[face]) ? '生成缺少的表情' : '查看全部表情'}
            </button>
          )}
          {kind === 'scene' && props.together && (
            <label className="option-line">
              <input
                type="checkbox"
                checked={includePlayer}
                onChange={(e) => {
                  const next = e.target.checked;
                  const before = playerFraming({ includePlayer, playerLook: props.playerLook });
                  const after = playerFraming({ includePlayer: next, playerLook: props.playerLook });
                  setPrompt((text) => {
                    if (text.includes(before)) return text.replace(before, () => after);
                    const look = props.playerLook?.trim();
                    return after + '\n' + (!next && look ? text.replace(look, '') : text);
                  });
                  showPlayer(next);
                }}
              />
              让玩家也入镜{props.playerLook?.trim() ? ' · 使用设定中的外貌' : ' · 只画背影或手部'}
            </label>
          )}
          <Field label="发给绘图模型的全部描述" value={prompt} set={setPrompt} rows={7} max={3000} />
          {kind === 'background' && props.backgroundNote && <p className="hint">{props.backgroundNote}</p>}
          {kind === 'background' && props.opening && (
            <label className="option-line">
              <input
                type="checkbox"
                checked={props.opening.only}
                onChange={(e) => props.opening?.set(e.target.checked)}
              />
              只在开场地点{props.opening.place ? '「' + props.opening.place + '」' : ''}
              使用。取消后作为各地通用底图。
            </label>
          )}
          {eligible && (
            <label className="reference">
              <img alt="本次可选的参考图" src={reference} />
              <span>
                <strong>
                  {guideLabel}
                  {kind === 'scene' ? ' · 有助保持角色一致' : ''}
                </strong>
                <small>
                  勾选后，每次生成都会将这张图和描述发送给
                  Aimon。关闭画室前会保留勾选状态，可随时取消。网关会保留图片，请避开隐私内容。
                </small>
              </span>
              <input
                type="checkbox"
                aria-label={guideLabel}
                checked={guided}
                onChange={(e) => setGuide(e.target.checked ? reference : '')}
              />
            </label>
          )}
          <div className="actions">
            <button className="subtle" disabled={!prompt.trim()} onClick={render}>
              <Palette />
              {(guided ? '发图生成' : '生成') + labels[kind]}
            </button>
            <button className="bare" onClick={() => file.current?.click()}>
              <Upload />
              上传图片
            </button>
            <input
              hidden
              type="file"
              aria-label="本地图片"
              accept="image/png,image/jpeg,image/webp"
              ref={file}
              onChange={upload}
            />
          </div>
          <p className="hint">
            {art.provider === 'aimon'
              ? 'Aimon · ' + (art.model === 'gpt-image' ? 'gpt-image' : 'Banana 3')
              : '绘图服务 · ' + (art.model || 'Gradio')}
            {guided ? '。将附上参考图。' : '。本次生图只发送文字。'}
            {art.provider === 'aimon' && '由云端生成，可能产生费用。'}
            {art.provider === 'aimon' &&
              !guided &&
              art.model === 'gpt-image' &&
              '若 GPT 拒绝新会话，改由 Banana 3 绘制一次。'}
            {todayOnly
              ? '当天的每一幕都会使用这套造型。可另配当日表情，次日恢复常驻立绘。插画优先。'
              : kind === 'portrait'
                ? slot
                  ? '未配置时沿用常驻立绘。新立绘外貌可能变化。'
                  : '透明图直接用作立绘。纯色底可以在「设置 · 阅读」里选择隐藏底色，其余图片以动态肖像卡呈现。'
                : ''}
          </p>
          {rerouted && rerouted === current && (
            <p role="status">GPT 会话未建立，这张由 Aimon · Banana 3 绘制。</p>
          )}
          <div className="actions minor">
            {hasStudy && (
              <button
                className="bare"
                onClick={() => {
                  image(
                    kind === 'background'
                      ? background
                      : slot
                        ? (props.faces?.[slot] ?? (portrait === artist ? artistFaces[slot] : '') ?? '')
                        : portrait
                  );
                  remember?.();
                  setPrompt(promptFor(kind));
                }}
              >
                舍弃草图
              </button>
            )}
            {current && (
              <a download={labels[kind]} href={current} className="bare">
                <Download />
                下载
              </a>
            )}
            {(kind === 'background' || (kind === 'portrait' && !slot && !todayOnly)) && (
              <button className="bare" onClick={() => image(kind === 'portrait' ? artist : paper)}>
                <RotateCcw />
                封面原画
              </button>
            )}
            {kind === 'portrait' && !todayOnly && portrait === artist && builtInFace && (
              <button className="bare" onClick={() => image(builtInFace)}>
                <RotateCcw />
                林雾原画
              </button>
            )}
            {current && (
              <button className="bare" onClick={() => image('')}>
                移除
              </button>
            )}
          </div>
        </div>
      </div>
      {!item && (
        <p className="hint">
          {remember
            ? '开场前会在本机暂存最近生成的一张草图。选「采用」才会带入故事。'
            : '每次采用当前页的一张画。未采用的草稿在关闭后丢弃。'}
        </p>
      )}
    </Panel>
  );
}
