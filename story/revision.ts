import type { Proposal } from './composition.ts';
import type { Turn } from './types.ts';
import { FormatError } from './model.ts';

type Finding = { level: 'soft' | 'hard'; rule: string; issue: string };
export interface DraftMetric {
  attempt: number;
  milliseconds: number;
  findings: Pick<Finding, 'level' | 'rule'>[];
  accepted?: number;
}
export type DraftObserver = (metric: DraftMetric) => void;

export class DraftChecks {
  readonly findings: Finding[] = [];
  suggest(rule: string, issue: string) {
    if (!this.findings.some((f) => f.rule === rule)) this.findings.push({ level: 'soft', rule, issue });
  }
  reject(rule: string, issue: string) {
    if (issue) this.findings.push({ level: 'hard', rule, issue });
    return issue;
  }
  get advice() {
    return this.findings.map((f) => f.issue).join(' ');
  }
}
export type Render = {
  proposal: Proposal;
  recalled: string[];
  context?: Turn['context'];
  /** A per-turn filter for suggestions. Never part of a save or model input. */
  allowOption?: (text: string) => boolean;
};

/** Keep an entire approved candidate, never fragments from different attempts.
 * Only a completed hard review admits a candidate. Abort and transport failures
 * still reject the transaction, even with a previous candidate available. */
export async function chooseDraft(
  write: (attempt: number, issue: string, checks: DraftChecks) => Promise<Render | string>,
  signal?: AbortSignal,
  observe?: DraftObserver
) {
  let best: { render: Render; cost: number; attempt: number } | undefined;
  let issue = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    signal?.throwIfAborted();
    const started = performance.now();
    const checks = new DraftChecks();
    const polishing = !!best;
    let draft: Render | string;
    try {
      draft = await write(attempt, issue, checks);
    } catch (e) {
      if (!(e instanceof FormatError)) throw e;
      draft = checks.reject('format', e.message);
    }
    signal?.throwIfAborted();
    if (typeof draft === 'string') {
      issue = draft;
      if (!checks.findings.some((f) => f.level === 'hard')) checks.reject('evidence', issue);
    } else {
      if (checks.findings.some((f) => f.level === 'hard')) throw new Error('草稿尚未通过事实核对。');
      const cost = checks.findings.length;
      if (!best || cost < best.cost) best = { render: draft, cost, attempt };
      issue = checks.advice;
    }
    const done = best && (best.cost === 0 || polishing || attempt === 3);
    observe?.({
      attempt,
      milliseconds: Math.round(performance.now() - started),
      findings: checks.findings.map(({ level, rule }) => ({ level, rule })),
      ...(done ? { accepted: best?.attempt } : {}),
    });
    if (done && best) return { ...best.render, attempts: attempt };
  }
  return issue;
}
