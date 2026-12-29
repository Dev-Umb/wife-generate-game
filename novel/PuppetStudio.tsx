import React, { useEffect, useState } from 'react';
import { Check, Upload, WandSparkles } from 'lucide-react';
import { fileImage } from '../services/illustration.ts';
import { attachStudio, detachStudio, preparation, studioJob } from '../services/preparation.ts';
import { type BoundPortrait } from '../story/preparation.ts';
import type { Emotion, Puppet } from '../story/types.ts';
import { LivePortrait, DownloadRig } from './Puppet.tsx';
import { Track, usePreparation } from './Preparation.tsx';
import { Field, Panel, useGame } from './ui.tsx';

export interface PuppetTarget {
  id: string;
  puppet?: Puppet;
  start?: () => Promise<void>;
  adopt: (result: BoundPortrait, signal: AbortSignal) => Promise<void>;
}

const expressions: { mood: Emotion; label: string }[] = [
  { mood: 'calm', label: '自然' },
  { mood: 'glad', label: '微笑' },
  { mood: 'pensive', label: '低落' },
  { mood: 'shy', label: '害羞' },
  { mood: 'surprised', label: '惊讶' },
  { mood: 'firm', label: '认真' },
];

export function PuppetStudio({
  target,
  portrait,
  look,
  style,
  back,
  close,
}: {
  target: PuppetTarget;
  portrait: string;
  look: string;
  style: string;
  back: () => void;
  close: () => void;
}) {
  const { run, motion } = useGame();
  const [ticket, attach] = useState(() => studioJob(target.id));
  const { state, refresh } = usePreparation(ticket);
  const [preview, show] = useState<BoundPortrait>();
  const [error, problem] = useState('');
  const [attempt, retry] = useState(0);
  const [description, describe] = useState(look);
  const [expression, pose] = useState<Emotion>('calm');
  const [speak, voice] = useState('');
  const ready = state?.s?.phase === 'ready';
  useEffect(() => {
    if (!ticket || !ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    problem('');
    void preparation
      .portraitResult(ticket, signal)
      .then((result) => {
        if (!signal.aborted && result.puppet && result.portrait) show(result);
      })
      .catch(() => {
        if (!signal.aborted) problem('成稿尚未领取。可以重试，不会重复绘制。');
      });
    return () => controller.abort();
  }, [ticket, ready, attempt]);

  const detach = () => {
    detachStudio(target.id, ticket);
    attach(undefined);
    show(undefined);
    problem('');
  };
  const start = (file?: File) =>
    run('提交立绘…', async (signal) => {
      if (file && file.size > 8 * 1024 * 1024) throw new Error('拆件图请控制在 8 MB 内。');
      const reference = file ? await fileImage(file) : undefined;
      await target.start?.();
      signal.throwIfAborted();
      const found = studioJob(target.id);
      if (found) {
        attach(found);
        return;
      }
      const id = crypto.randomUUID();
      attachStudio(target.id, id);
      try {
        await preparation.submitPortrait(id, description.trim(), style, signal, reference);
      } finally {
        attach(id);
        refresh();
      }
    });
  const finish = (use: boolean) =>
    run(use ? '保存动态立绘…' : '移除预览…', async (signal) => {
      if (!preview || !ticket) return;
      if (use) await target.adopt(preview, signal);
      await preparation.change(ticket, 'remove', signal).catch(() => {
        /* expires with the job */
      });
      detach();
      if (use) close();
    });

  const active = preview?.puppet ?? target.puppet;
  return (
    <Panel
      title="动态立绘"
      caption="LIVE2D"
      extra="wide"
      back={back}
      close={close}
      foot={
        preview ? (
          <>
            <button className="bare" onClick={() => finish(false)}>
              放弃这张
            </button>
            <button className="primary" onClick={() => finish(true)}>
              <Check />
              采用动态立绘
            </button>
          </>
        ) : undefined
      }
    >
      {ticket && !preview && (
        <>
          <Track
            id={ticket}
            state={state}
            refresh={refresh}
            remove={detach}
            receiveError={error}
            fallback={false}
            retryResult={() => retry((n) => n + 1)}
          />
          <p className="hint">可暂时关闭画室。保持本机服务开启，稍后再回到这本故事的「动态立绘」领取。</p>
        </>
      )}
      <div className="studio puppet-workbench">
        <div className="actor-preview">
          {(preview || portrait) && (
            <img src={preview?.portrait ?? portrait} alt={preview ? '动态立绘预览' : '当前立绘'} />
          )}
          {active && <LivePortrait puppet={active} motion={motion} mood={expression} line={speak} />}
        </div>
        <div>
          {active && (
            <>
              <small>
                {active.layers} 个分层　·　{active.parameters} 个参数
              </small>
              <div className="rig-poses">
                {expressions.map(({ label, mood }) => (
                  <button
                    key={mood}
                    aria-pressed={expression === mood}
                    onClick={() => {
                      pose(mood);
                      voice((line) => (line === '这样呢？' ? '看得清吗？' : '这样呢？'));
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="hint">
                {motion
                  ? '移动指针或轻触画面试试跟随。浏览器或系统关闭动效时会展示静态立绘。'
                  : '已关闭动效，在阅读设置中可以重新开启。'}
              </p>
              <DownloadRig puppet={active} />
            </>
          )}
          {preview ? (
            <p className="hint">采用后会替换常驻立绘与对应的静态表情。单独选择的每日造型仍然优先显示。</p>
          ) : (
            !ticket && (
              <>
                <Field label="外貌与衣装" value={description} set={describe} rows={3} max={650} />
                <p className="hint">
                  Aimon · Banana 3 按文字绘制一张全新拆件图，不上传现有立绘。云端会保存图片，可能产生费用。
                </p>
                <button className="subtle" disabled={!description.trim()} onClick={() => start()}>
                  <WandSparkles />
                  生成动态立绘
                </button>
                <hr />
                <label className="load-sheet">
                  <Upload />
                  导入已有拆件图
                  <input
                    aria-label="本机拆件图"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void start(f);
                    }}
                  />
                </label>
                <p className="hint">
                  本机绑定，不调用绘图模型。用 8 MB 内、3:2
                  的绿底或品红底图。左边是穿好衣服的无头身体，右上是留白脸和头发，右下依次摆放一对眉、一对眼和嘴。
                </p>
              </>
            )
          )}
        </div>
      </div>
    </Panel>
  );
}
