import React, { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Feather, Plus, X } from 'lucide-react';
import type { Book, Seed } from '../story/types.ts';
import { choicesFor, tabs, toggleChoice, type Topic } from './choices.ts';
import { Tabs } from './ui.tsx';

interface Props {
  seed: Seed;
  setSeed: (seed: Seed) => void;
  note: string;
  setNote: (note: string) => void;
}

function ChoiceRow({ topic, value, set }: { topic: Topic; value: string; set: (text: string) => void }) {
  const id = useId();
  const [expanded, expand] = useState(false);
  const [editing, edit] = useState(false);
  const choices = topic.options;
  const max = topic.max ?? 320;
  const limit = topic.show ?? 4;
  const chosen = topic.many ? value.split('\n') : [value];
  const active = choices.filter((item) => chosen.includes(item.value));
  const manual = chosen.filter((line) => line && !choices.some((x) => x.value === line));
  const ages = topic.ages;
  const visible = choices.filter((item, i) => expanded || i < limit || active.includes(item));
  const custom = topic.key !== 'startTime' && topic.key !== 'reference';
  const hasMore = expanded || choices.length > visible.length;
  const entry = {
    id: id + '-edit',
    'aria-label': topic.label,
    value,
    autoFocus: true,
    maxLength: max,
    autoComplete: 'off',
    placeholder: topic.many ? '可以在新的一行补充自己的想法' : '写下你想要的选项',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape' || (!topic.rows && e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        edit(false);
        document.getElementById(id + '-toggle')?.focus();
      }
    },
  };
  return (
    <section className="choice-topic" role="group" aria-labelledby={id}>
      <div className="choice-label">
        <h3 id={id}>{topic.label}</h3>
        {topic.many && <small>多选</small>}
        <div>
          {hasMore && (
            <button
              aria-expanded={expanded}
              aria-label={(expanded ? '收起' : '更多') + topic.label}
              onClick={() => expand(!expanded)}
            >
              {expanded ? '收起' : '更多'}
              {expanded ? <ChevronUp /> : <ChevronDown />}
            </button>
          )}
          {custom && (
            <button
              id={id + '-toggle'}
              aria-expanded={editing}
              className="choice-custom"
              aria-label={(editing ? '完成编辑' : '自定义') + topic.label}
              onClick={() => edit(!editing)}
            >
              {editing ? (
                <>
                  <Check />
                  完成
                </>
              ) : (
                <>
                  <Plus />
                  自定义
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <div className="choice-list">
        {visible.map((item) => {
          const selected = active.includes(item);
          const next = toggleChoice(value, topic, item.value);
          return (
            <button
              key={item.label}
              aria-pressed={selected}
              title={item.value}
              disabled={!selected && next === value}
              onClick={() => {
                set(next);
                edit(false);
              }}
            >
              {selected && <Check aria-hidden="true" />}
              {item.label}
            </button>
          );
        })}
        {!!manual.length && !editing && (
          <div className="chosen-text">
            <button aria-label={'修改自定义' + topic.label} aria-pressed="true" onClick={() => edit(true)}>
              <Feather />
              <span>{topic.key === 'note' ? '已写私人手记' : manual.join(' · ')}</span>
            </button>
            {manual.length === 1 && topic.key !== 'note' && (
              <button
                aria-label={'移除自定义' + topic.label}
                onClick={() => set(chosen.filter((v) => !manual.includes(v)).join('\n'))}
              >
                <X />
              </button>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <div className="field choice-entry">
          {topic.rows ? <textarea {...entry} rows={topic.rows} /> : <input {...entry} />}
          <div>
            <span>
              {value.length} / {max}
            </span>
            <button
              onClick={() => {
                set('');
                edit(false);
              }}
              aria-label={'清空' + topic.label}
            >
              <X />
              清空
            </button>
          </div>
        </div>
      ) : (
        active.map((item) =>
          item.label === item.value || ages ? null : (
            <p className="choice-detail" key={item.label}>
              {item.value}
            </p>
          )
        )
      )}
      {ages && !editing && (
        <div className="choice-ages" role="group" aria-label="角色年龄">
          <p className="choice-hint">角色年龄</p>
          <div className="choice-list">
            {ages.map((age) => (
              <button
                key={age.label}
                aria-pressed={age.value === value}
                onClick={() => set(age.value === value ? ages[0].value : age.value)}
              >
                {age.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {topic.hint && <p className="choice-hint">{topic.hint}</p>}
    </section>
  );
}

export function StoryChoices({ seed, setSeed, note, setNote }: Props) {
  const [tab, choose] = useState<keyof typeof tabs>('begin');
  const topics = useMemo(() => choicesFor(seed.world, seed.job), [seed.world, seed.job]);
  const nav = useRef<HTMLDivElement>(null);
  return (
    <>
      <div className="choice-nav" ref={nav}>
        <Tabs
          label="故事设定"
          values={tabs}
          selected={tab}
          choose={(next) => {
            choose(next);
            const scroller = nav.current?.closest('.editor-content');
            if (scroller) scroller.scrollTop = 0;
          }}
        />
      </div>
      {topics
        .filter((item) => item.tab === tab)
        .map((topic) => {
          const key = topic.key;
          return (
            <ChoiceRow
              key={key}
              topic={topic}
              value={key === 'note' ? note : (seed[key] ?? '')}
              set={key === 'note' ? setNote : (value) => setSeed({ ...seed, [key]: value })}
            />
          );
        })}
    </>
  );
}

export function BookIntro({ book, seed, change }: { book: Book; seed: Seed; change?: () => void }) {
  return (
    <article className="book-intro">
      <small>{[book.places[0], book.startTime].filter(Boolean).join('　·　')}</small>
      <h2>{book.title}</h2>
      <p>{book.premise}</p>
      <h3>世界观</h3>
      <p>{book.world}</p>
      {book.law && <p>{book.law}</p>}
      <h3>角色卡</h3>
      <dl>
        <div>
          <dt>{book.name}</dt>
          <dd>{book.identity}</dd>
        </div>
        {book.voice && (
          <div>
            <dt>性格</dt>
            <dd>{book.voice}</dd>
          </div>
        )}
        {book.interests && (
          <div>
            <dt>日常</dt>
            <dd>{book.interests}</dd>
          </div>
        )}
        {book.look && (
          <div>
            <dt>外貌</dt>
            <dd>{book.look}</dd>
          </div>
        )}
        {seed.playerRole && (
          <div>
            <dt>{seed.player || '你'}</dt>
            <dd>{seed.playerRole}</dd>
          </div>
        )}
        {book.relation && (
          <div>
            <dt>你们</dt>
            <dd>{book.relation}</dd>
          </div>
        )}
        <div>
          <dt>这周的愿望</dt>
          <dd>{book.goal}</dd>
        </div>
      </dl>
      {change && (
        <button className="edit-proof" onClick={change}>
          <Feather />
          自定义修改
        </button>
      )}
    </article>
  );
}
