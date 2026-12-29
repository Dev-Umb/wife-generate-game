import type { Atlas, Book, Edition, Puppet, Seed } from './types.ts';

export const stages = {
  book: '角色卡与世界观',
  atlas: '地点、事件与道具',
  map: '世界地图',
  objects: '道具插画',
  prologue: '序章插图',
  parts: 'Banana 3 拆件',
  puppet: 'Live2D 绑定',
};
export type StageId = keyof typeof stages;
export type PreparationMode = 'full' | 'keep' | 'text';
export type JobMode = PreparationMode | 'portrait';
export type Phase = 'queued' | 'running' | 'paused' | 'failed' | 'ready';
export interface Ticket {
  phase: Phase;
  mode: JobMode;
  /** A user-supplied parts sheet may only be bound locally. */
  manual?: boolean;
  current?: StageId;
  done: StageId[];
  errors: Partial<Record<StageId, string>>;
  book?: Book;
  atlas?: Atlas;
}
export interface Submission {
  seed: Seed;
  mode: JobMode;
  book?: Book;
  previous?: Pick<Book, 'premise' | 'title'>;
}
export interface Materials {
  book: Book;
  edition: Edition;
  portrait?: string;
  puppet?: Puppet;
}
export type BoundPortrait = { portrait: string; puppet: Puppet };
export function stagesFor(mode: JobMode) {
  const keys = Object.keys(stages) as StageId[];
  if (mode === 'portrait') return keys.slice(-2);
  return keys.slice(0, mode === 'full' ? 7 : mode === 'keep' ? 5 : 2);
}
export const phaseLabel: Record<Phase, string> = {
  queued: '等待筹备',
  running: '筹备中',
  paused: '已暂停',
  failed: '有步骤需要重试',
  ready: '准备好了',
};
