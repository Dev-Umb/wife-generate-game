import React, { useState } from 'react';
import type { Emotion, Expressions } from '../story/types.ts';
import { checkedImage, expressionNames, illustrate } from '../services/illustration.ts';
import { Panel, useGame } from './ui.tsx';
import { PortraitProof } from './PortraitProof.tsx';

export const slots = Object.keys(expressionNames) as Emotion[];

interface SetProps {
  base: string;
  images: Expressions;
  saved: Expressions;
  promptFor: (face: Emotion) => string;
  preview: (face: Emotion, image: string) => void;
  adopt: (face: Emotion, image: string, signal: AbortSignal) => Promise<void>;
  back: () => void;
}

/** The parent owns each finished proof, so interrupting a run or returning
 * to the studio cannot throw away a successful (and billable) request. */
export function ExpressionBatch({ base, images, saved, promptFor, preview, adopt, back }: SetProps) {
  const { art, run } = useGame();
  const [agree, consent] = useState(false);
  const [error, report] = useState('');
  const [started, start] = useState(false);
  const [inspect, zoom] = useState<Emotion>();
  const missing = slots.filter((k) => !images[k]);
  const names = missing.map((k) => expressionNames[k]).join('、');
  const draw = (faces: Emotion[]) => {
    if (!agree || !faces.length) return;
    const reference = base;
    void run('准备表情立绘…', async (signal, progress) => {
      report('');
      start(true);
      for (const [i, face] of faces.entries()) {
        signal.throwIfAborted();
        const name = expressionNames[face];
        progress('绘制「' + name + '」　' + (i + 1) + ' / ' + faces.length + '…');
        try {
          const image = await checkedImage(
            await illustrate(art, 'portrait', promptFor(face), signal, reference)
          );
          signal.throwIfAborted();
          preview(face, image);
        } catch (err) {
          if (signal.aborted) throw err;
          report(
            '「' +
              name +
              '」没有画好。已完成的草图都还在。' +
              (err instanceof Error ? err.message : '请稍后再试。')
          );
          return;
        }
      }
    });
  };
  return (
    <Panel
      title="常驻表情"
      extra="wide"
      close={back}
      caption="EXPRESSION SHEET"
      foot={
        <>
          <button className="subtle" onClick={back}>
            回到画室
          </button>
          {missing.length > 0 && (
            <button className="primary" disabled={!agree} onClick={() => draw(missing)}>
              {started ? '继续生成' : '确认生成'} {missing.length} 张
            </button>
          )}
        </>
      }
    >
      <div className="expression-plan">
        <img src={base} alt="所有表情共用的常驻立绘" />
        <div>
          <h3>{missing.length ? '还缺 ' + missing.length + ' 种表情' : '六种表情都有画了'}</h3>
          {missing.length > 0 && <p>{names}</p>}
          <p className="hint">
            {missing.length ? '将按顺序调用 ' + missing.length + ' 次 Aimon · gpt-image。' : ''}每次重画另调用
            1 次，会产生费用。可以中途取消。
          </p>
        </div>
      </div>
      <label className="option-line expression-consent">
        <input
          type="checkbox"
          aria-label="同意发送常驻立绘"
          checked={agree}
          onChange={(e) => consent(e.target.checked)}
        />
        同意每次将上方常驻立绘和对应描述发送给 Aimon。网关会保留图片，请避开隐私内容。
      </label>
      {error && (
        <p role="alert" className="batch-alert">
          {error}
        </p>
      )}
      <p className="hint">点图放大，逐张采用。未采用的草图保留到关闭画室。</p>
      <div className="expression-grid">
        {slots.map((face) => {
          const img = images[face],
            name = expressionNames[face];
          return (
            <div key={face}>
              <button
                className="face-proof"
                aria-label={'预览「' + name + '」'}
                disabled={!img}
                onClick={() => zoom(face)}
              >
                {img ? <img src={img} alt={name} /> : <span>{name}</span>}
              </button>
              <strong>{name}</strong>
              {img && (
                <div>
                  {saved[face] === img ? (
                    <small>已采用</small>
                  ) : (
                    <button
                      aria-label={'采用「' + name + '」'}
                      onClick={() => run('保存表情…', (signal) => adopt(face, img, signal))}
                    >
                      采用
                    </button>
                  )}
                  <button disabled={!agree} aria-label={'重画「' + name + '」'} onClick={() => draw([face])}>
                    重画
                  </button>
                </div>
              )}
              <details>
                <summary>描述</summary>
                <p>{promptFor(face)}</p>
              </details>
            </div>
          );
        })}
      </div>
      {inspect && (
        <Panel title={expressionNames[inspect]} close={() => zoom(undefined)}>
          <div className="face-large">
            <PortraitProof src={images[inspect]!} alt={expressionNames[inspect]} />
          </div>
        </Panel>
      )}
    </Panel>
  );
}
