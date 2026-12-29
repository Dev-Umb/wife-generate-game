import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Feather, Settings2, X } from 'lucide-react';
import type { ArtConfig, Progress, Save, TextConfig } from '../story/types.ts';
import { timeOf } from '../story/types.ts';
import { hiddenSources } from '../story/memory.ts';

export type Job = (signal: AbortSignal, progress: Progress) => Promise<void>;
export interface Environment {
  text: TextConfig;
  art: ArtConfig;
  motion: boolean;
  isolate: boolean;
  suggestions: boolean;
  run: (label: string, job: Job, retryable?: boolean) => Promise<boolean>;
  settings: () => void;
  fail: (reason: unknown) => void;
}
export type Amend = (next: Save, signal?: AbortSignal) => Promise<void>;
export const Context = createContext<Environment | null>(null);
export const useGame = () => useContext(Context)!;
export const pad = (n: number) => String(n).padStart(2, '0');
export const dateLabel = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
export function Mark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="mark">
      <img alt="" width="28" height="28" src="/mark.svg" />
      {compact ? '第八日' : 'AFTER SEVEN'}
    </span>
  );
}
export function Panel({
  title,
  caption,
  back,
  close,
  children,
  extra = '',
  foot,
  locked = false,
}: {
  title: string;
  caption?: string;
  close: () => void;
  children: React.ReactNode;
  extra?: string;
  foot?: React.ReactNode;
  back?: () => void;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    if (locked) dialog.querySelector<HTMLElement>('[role=status]')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'panel ' + extra}
      onCancel={(e) => {
        e.stopPropagation();
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (!locked && e.target === e.currentTarget) close();
      }}
    >
      <div className="sheet">
        <header className="panel-head">
          {back && (
            <button className="icon" aria-label="返回" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <div>
            {caption && <small className="eyebrow">{caption}</small>}
            <h2>{title}</h2>
          </div>
          {!locked && (
            <button className="icon close" aria-label="关闭" onClick={close}>
              <X />
            </button>
          )}
        </header>
        <div className="panel-content">{children}</div>
        {foot && <footer className="panel-foot">{foot}</footer>}
      </div>
    </dialog>
  );
}
interface FieldProps {
  label: string;
  value: string;
  set: (value: string) => void;
  placeholder?: string;
  rows?: number;
  max?: number;
  list?: string[];
  hint?: string;
  secret?: boolean;
  type?: string;
}
export function Field({
  label,
  value,
  set,
  placeholder,
  rows,
  max = 440,
  list,
  hint,
  secret,
  type,
}: FieldProps) {
  const id = React.useId();
  const common = {
    'aria-label': label,
    value,
    placeholder,
    maxLength: max,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
  };
  return (
    <label className="field">
      <span>{label}</span>
      {rows ? (
        <textarea {...common} rows={rows} />
      ) : (
        <input
          {...common}
          autoComplete={secret ? 'new-password' : 'off'}
          type={secret ? 'password' : type || 'text'}
          list={list ? id : undefined}
        />
      )}
      {list && (
        <datalist id={id}>
          {list.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      )}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Tabs<T extends string>({
  values,
  selected,
  choose,
  label,
}: {
  values: Partial<Record<T, string>>;
  selected: NoInfer<T>;
  choose: (key: NoInfer<T>) => void;
  label: string;
}) {
  return (
    <nav className="tabs" aria-label={label}>
      {(Object.keys(values) as T[]).map((key) => (
        <button key={key} aria-pressed={selected === key} onClick={() => choose(key)}>
          {values[key]}
        </button>
      ))}
    </nav>
  );
}
export function SettingsButton({ label = '设置' }: { label?: string }) {
  const { settings } = useGame();
  return (
    <button className="bare" onClick={settings}>
      <Settings2 />
      {label}
    </button>
  );
}
function Elapsed() {
  const [seconds, show] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const tick = window.setInterval(() => show(Math.floor((performance.now() - start) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, []);
  return (
    <small role="timer" aria-live="off">
      {pad(Math.floor(seconds / 60))} ∶ {pad(seconds % 60)}
    </small>
  );
}

function Recap({ s }: { s: Save }) {
  const hidden = hiddenSources(s);
  const turns = s.turns
    .filter((t) => !hidden.has(t.id))
    .slice(-5)
    .reverse();
  if (!turns.length) return null;
  return (
    <details className="recap">
      <summary>回看上文</summary>
      <div className="recap-lines" tabIndex={0} role="region" aria-label="最近的场景">
        {turns.map((t) => (
          <article key={t.id}>
            <small>
              第 {pad(t.day)} 日　·　{timeOf(t.period)}　{t.remote ? '传讯' : t.location}
            </small>
            {t.text && (
              <p>
                {s.seed.player || '我'}　{t.text}
              </p>
            )}
            {t.scene.action && <p>{t.scene.action}</p>}
            {t.scene.guest && (
              <p className="recap-quote">
                {t.scene.guest.name}　「{t.scene.guest.line}」
              </p>
            )}
            {t.scene.line && (
              <p className="recap-quote">
                {s.book.name}「{t.scene.line}」
              </p>
            )}
          </article>
        ))}
      </div>
    </details>
  );
}

export function Busy({ message, cancel, story }: { message: string; cancel: () => void; story?: Save }) {
  return (
    <Panel title="故事正在继续" close={cancel} locked extra="small-panel waiting">
      <div role="status" tabIndex={-1} aria-live="polite">
        <Feather />
        <p>{message}</p>
        <i />
      </div>
      <Elapsed />
      {story && <Recap s={story} />}
      <button className="bare" onClick={cancel}>
        取消生成
      </button>
    </Panel>
  );
}
export function Done({ onClick, text = '保存' }: { onClick: () => void; text?: string }) {
  return (
    <button className="primary" onClick={onClick}>
      <Check />
      {text}
    </button>
  );
}
export function exportText(text: string, filename: string, mime = 'text/plain') {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
  a.download = filename.replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
