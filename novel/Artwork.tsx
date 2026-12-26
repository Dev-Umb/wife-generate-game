import React, { useRef, useState } from 'react';
import { Download, ImagePlus, Palette, RotateCcw, Upload } from 'lucide-react';
import {
  artist,
  artistFaces,
  expressionNames,
  artPrompt,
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

export interface ArtworkProps {
  portrait: string;
  background: string;
  opening?: { place: string; only: boolean; set: (only: boolean) => void };
  look: string;
  style: string;
  stage: string;
  scene?: string;
  frame?: string;
  item?: { label: string; image?: string };
  begin?: CanvasKind;
  faces?: Expressions;
  study?: Study;
  remember?: (study?: Study) => void;
  mood?: Emotion;
  apply: (kind: CanvasKind, image: string, signal: AbortSignal, face?: Emotion) => Promise<void>;
  close: () => void;
}
const labels = { portrait: '角色立绘', background: '背景', scene: '本幕插画', item: '物品绘制' };
export function Artwork(props: ArtworkProps) {
  const { art, run, fail } = useGame();
  const { item, portrait, background, frame, scene, close, study, remember } = props;
  const [kind, toKind] = useState<CanvasKind>(item ? 'item' : study?.kind || props.begin || 'portrait');
  const [slot, pickSlot] = useState<Emotion | ''>(study?.face || '');
  const [guide, setGuide] = useState(false);
  const eligible = canGuide(art, kind, portrait) && (kind === 'scene' || !!slot);
  const guided = eligible && guide;
  const [images, change] = useState<Record<string, string>>({
    portrait,
    background,
    scene: frame || '',
    item: item?.image || '',
    ...(portrait === artist ? artistFaces : {}),
    ...props.faces,
    ...(study ? { [study.face || study.kind]: study.image } : {}),
  });
  const key = kind === 'portrait' && slot ? slot : kind;
  const builtInFace = slot ? artistFaces[slot] : undefined;
  const current = images[key] || '';
  const image = (next: string) => change((old) => ({ ...old, [key]: next }));
  const promptFor = (k: CanvasKind, face = slot) =>
    artPrompt(
      k,
      props.look,
      k === 'item' ? item!.label : k === 'scene' ? scene || '' : props.stage,
      props.style,
      k === 'portrait' && face
        ? '表情立绘。镜头构图、衣装保持一致，此刻的神情是「' +
            expressionNames[face] +
            '」，用眉眼和自然的姿态表现。若有参考图，保持原有画布、位置、拍摄距离、服装和面部特征，只调整表情。人物之外的区域必须全透明。'
        : ''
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
      setGuide(false);
      const result = await checkedImage(
        await illustrate(art, kind, prompt, signal, guided ? portrait : undefined)
      );
      signal.throwIfAborted();
      image(result);
      if (kind === 'portrait' || kind === 'background')
        remember?.({ kind, face: (kind === 'portrait' && slot) || undefined, image: result, prompt });
    });
  const apply = () =>
    run('保存画作…', async (signal) => {
      await props.apply(kind, current, signal, kind === 'portrait' && slot ? slot : undefined);
      if (hasStudy) remember?.();
      close();
    });
  const options = scene
    ? { portrait: '角色立绘', background: '此地背景', scene: '本幕插画' }
    : { portrait: '角色立绘', background: '故事背景' };
  return (
    <Panel
      title={item ? '绘制「' + item.label + '」' : '画室'}
      caption="ILLUSTRATION"
      close={close}
      extra="wide"
      foot={
        <>
          <SettingsButton label="绘图设置" />
          <button className="primary" onClick={apply}>
            {kind === 'portrait' && slot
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
      {!item && (
        <Tabs
          values={options}
          label="画布"
          selected={kind as keyof typeof options}
          choose={(k) => {
            setGuide(false);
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
          {current ? <img src={current} alt={labels[kind]} /> : <ImagePlus />}
        </div>
        <div>
          {kind === 'portrait' && (
            <label className="field">
              <span>随剧情切换表情</span>
              <select
                value={slot}
                onChange={(e) => {
                  const face = e.target.value as Emotion | '';
                  setGuide(false);
                  pickSlot(face);
                  setPrompt(
                    study?.kind === 'portrait' && (study.face || '') === face
                      ? study.prompt
                      : promptFor('portrait', face)
                  );
                }}
              >
                <option value="">常驻立绘</option>
                {Object.entries(expressionNames).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                    {k === props.mood ? ' · 此刻' : ''}
                    {images[k] ? ' · 已配置' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Field label="发给绘图模型的全部描述" value={prompt} set={setPrompt} rows={7} max={3000} />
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
              <img alt="本次可选的参考图" src={portrait} />
              <span>
                <strong>这次参考常驻立绘</strong>
                <small>勾选并生成会把这张图和上方描述一同发往 Aimon。网关会保留图片，请避开隐私内容。</small>
              </span>
              <input
                type="checkbox"
                aria-label="这次参考常驻立绘"
                checked={guided}
                onChange={(e) => setGuide(e.target.checked)}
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
            {art.provider === 'aimon' ? 'Aimon · gpt-image' : '绘图服务 · ' + (art.model || 'Gradio')}
            {guided ? '。将附上参考图。' : '。本次生图只发送文字。'}
            {art.provider === 'aimon' && '由云端生成，可能产生费用。'}
            {kind === 'portrait'
              ? slot
                ? '未配置时沿用常驻立绘。新立绘外貌可能变化。'
                : '透明图直接用作立绘。白底图可以在「设置 · 阅读」里选择隐藏底色，其余图片以动态肖像卡呈现。'
              : ''}
          </p>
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
            {(kind === 'background' || (kind === 'portrait' && !slot)) && (
              <button className="bare" onClick={() => image(kind === 'portrait' ? artist : paper)}>
                <RotateCcw />
                封面原画
              </button>
            )}
            {kind === 'portrait' && portrait === artist && builtInFace && (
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
