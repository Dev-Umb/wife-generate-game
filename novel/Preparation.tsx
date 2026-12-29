import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, LoaderCircle, Pause, Play, RotateCcw, Upload } from 'lucide-react';
import { phaseLabel, stages, stagesFor, type PreparationMode, type Ticket } from '../story/preparation.ts';
import { preparation, type Action } from '../services/preparation.ts';
import { fileImage } from '../services/illustration.ts';
import { useGame } from './ui.tsx';

export function usePreparation(id?: string) {
  const [record, receive] = useState<{ id: string; s?: Ticket; problem?: string; missing?: boolean }>();
  const [nonce, refresh] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const poll = async () => {
      const signal = controller.signal;
      let delay = 2200;
      try {
        const s = await preparation.status(id, signal);
        if (signal.aborted) return;
        if ('missing' in s) {
          receive({ id, missing: true, problem: '本机找不到这项筹备，可能尚未提交或已过期。原草稿仍在。' });
          return;
        }
        receive({ id, s });
        if (s.phase !== 'running' && s.phase !== 'queued') return;
      } catch {
        if (signal.aborted) return;
        receive((last) => ({
          id,
          s: last?.id === id ? last.s : undefined,
          problem: '暂时连不上本机服务。重连时会核对进度。',
        }));
        delay = 5000;
      }
      timer = window.setTimeout(poll, delay);
    };
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [id, nonce]);
  return { state: id && record?.id === id ? record : undefined, refresh: () => refresh((n) => n + 1) };
}
export function DraftProgress({ id, studio }: { id?: string; studio?: boolean }) {
  const { state } = usePreparation(id);
  if (!id) return null;
  const job = state?.s;
  return (
    <small role="status">
      {studio && '画室 · '}
      {state?.problem
        ? '检查筹备进度'
        : job
          ? (job.book?.title ? '《' + job.book.title + '》 · ' : '') +
            phaseLabel[job.phase] +
            (job.current ? ' · ' + stages[job.current] : '')
          : '读取筹备进度…'}
    </small>
  );
}

export function PreparationModePicker({
  mode,
  choose,
  custom,
}: {
  mode: PreparationMode;
  choose: (m: PreparationMode) => void;
  custom: boolean;
}) {
  return (
    <div className="production-mode">
      <label>
        后台筹备
        <select
          aria-label="后台筹备方式"
          value={mode}
          onChange={(e) => choose(e.target.value as PreparationMode)}
        >
          <option value="full">全套绘制 · 含 Live2D</option>
          {custom && <option value="keep">保留我的立绘</option>}
          <option value="text">仅文字设定与地图</option>
        </select>
      </label>
      <small>
        {mode === 'text'
          ? '仅调用 Aimon 文字模型，不绘图。'
          : `Aimon · Banana 3 绘制${mode === 'keep' ? '三' : '四'}张素材，可能产生费用。${mode === 'full' && custom ? '按设定另绘新角色。' : '不上传原画。'}`}
      </small>
    </div>
  );
}

interface TrackProps {
  id: string;
  state: ReturnType<typeof usePreparation>['state'];
  refresh: () => void;
  remove: () => void;
  fallback: boolean;
  receiveError?: string;
  retryResult: () => void;
}
export function Track({ id, state, refresh, remove, fallback, receiveError, retryResult }: TrackProps) {
  const { run } = useGame();
  const job = state?.s;
  const active = job?.phase === 'running' || job?.phase === 'queued';
  const waiting = job?.phase === 'failed' || job?.phase === 'paused';
  const [confirm, ask] = useState(false);
  const change = (action: Exclude<Action, 'status' | 'submit'>, file?: File) =>
    run('更新筹备…', async (signal) => {
      if (file && file.size > 8 * 1024 * 1024) throw new Error('请选择 8 MB 内的 PNG、JPG 或 WebP 拆件图。');
      const source = file ? await fileImage(file) : undefined;
      await preparation.change(id, action, signal, source);
      if (action === 'remove') remove();
      else refresh();
    });
  const list = job ? stagesFor(job.mode) : [];
  const title =
    job?.phase === 'ready'
      ? '正在接收成稿…'
      : job?.phase === 'running' && job.current
        ? stages[job.current]
        : job
          ? phaseLabel[job.phase]
          : '连接本机服务…';
  return (
    <section className="making" aria-label="后台筹备">
      <div className="making-label" role="status">
        {active ? <LoaderCircle className="rotating" /> : waiting ? <AlertCircle /> : <Check />}
        <strong>{receiveError ? '成稿尚未领取' : title}</strong>
        {job && (
          <small>
            {job.done.filter((id) => list.includes(id)).length} / {list.length}
          </small>
        )}
      </div>
      <div className="thread-track">
        {list.map((key) => (
          <i
            key={key}
            title={stages[key]}
            className={
              job?.done.includes(key)
                ? 'complete'
                : job?.errors[key]
                  ? 'miss'
                  : job?.current === key
                    ? 'working'
                    : ''
            }
          />
        ))}
      </div>
      {job && !job.book && job.mode !== 'portrait' && (
        <p>先写好角色卡和世界观。等你确认开场后，第一幕才会发生。</p>
      )}
      {state?.problem && <p role="alert">{state.problem}</p>}
      {job &&
        list.map(
          (k) =>
            job.errors[k] && (
              <p role="alert" key={k}>
                {stages[k]} · {job.errors[k]}
              </p>
            )
        )}
      {receiveError && <p role="alert">{receiveError}</p>}
      {waiting &&
        list.some((k) => k !== 'puppet' && !(job.manual && k === 'parts') && !job.done.includes(k)) && (
          <small>只继续尚未完成的步骤。已发出的请求可能已计费，重试前请先核对。</small>
        )}
      <div className="making-actions">
        {state?.problem && (
          <button className="bare" onClick={refresh}>
            重新连接
          </button>
        )}
        {active && (
          <button className="bare" onClick={() => change('pause')}>
            <Pause />
            暂停
          </button>
        )}
        {waiting && !(job.manual && job.mode !== 'keep' && !job.done.includes('parts')) && (
          <button className="subtle" onClick={() => change('retry')}>
            {job.phase === 'paused' ? (
              <>
                <Play />
                继续筹备
              </>
            ) : (
              <>
                <RotateCcw />
                重试未完成的步骤
              </>
            )}
          </button>
        )}
        {receiveError && (
          <button className="subtle" onClick={retryResult}>
            重新领取
          </button>
        )}
        {waiting &&
          (job.mode === 'portrait' || (job.mode === 'full' && job.atlas)) &&
          !job.done.includes('puppet') && (
            <>
              {job.mode === 'full' && (
                <button className="bare" onClick={() => change('keep')}>
                  {fallback ? '改用已有立绘' : '先保留其他素材'}
                </button>
              )}
              <label className="load-sheet">
                <Upload />
                导入拆件图
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void change('sheet', f);
                  }}
                />
              </label>
            </>
          )}
        {(waiting || state?.missing) && (
          <button className="bare" onClick={() => ask(true)}>
            放弃本次筹备
          </button>
        )}
      </div>
      {waiting && job.mode === 'full' && job.atlas && (
        <small>
          用 3:2 绿底图（PNG、JPG 或
          WebP）。左边为穿衣身体，右上为留白的脸与发型，右下分三排放眉、眼、嘴。拆件图只在本机绑定。
        </small>
      )}
      {confirm && (
        <div className="making-actions">
          <span>删除这次筹备的成果，回到原草稿？</span>
          <button className="bare" onClick={() => ask(false)}>
            取消
          </button>
          <button className="subtle" onClick={() => change('remove')}>
            确定放弃
          </button>
        </div>
      )}
    </section>
  );
}
