import React, { useState } from 'react';
import { PlugZap } from 'lucide-react';
import {
  askAimon,
  artDefaults,
  artProviders,
  defaults,
  endpoint,
  storyPreference,
  savedArt,
  remoteArtEndpoint,
  testConnection,
} from '../story/model.ts';
import type { TextConfig, ArtConfig } from '../story/types.ts';
import { banana, together, writingTeam } from '../story/collaboration.ts';
import { Done, Field, Panel, Tabs, useGame } from './ui.tsx';

export interface Preferences {
  text: TextConfig;
  art: ArtConfig;
  motion: boolean;
  isolate: boolean;
  suggestions: boolean;
}
const session = 'after-seven.apis';
const address = (config: TextConfig | ArtConfig) => config.provider + '|' + config.base;
function load<T>(store: Storage, key: string, fallback: T): T {
  try {
    return JSON.parse(store.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
type Keys = Record<string, { endpoint: string; value: string }>;
export function getPreferences(): Preferences {
  const preferred = import.meta.env.VITE_AFTER_SEVEN_STORY;
  const fallback = {
    text: storyPreference(undefined, preferred),
    art: artDefaults,
    motion: true,
    isolate: true,
    suggestions: true,
  };
  try {
    const saved = load<Partial<Preferences> & { artVersion?: number; textVersion?: number }>(
      localStorage,
      session,
      {}
    );
    const prefs = {
      ...fallback,
      ...saved,
      text: storyPreference(saved.text, preferred, saved.textVersion),
      art: savedArt(saved.art, saved.artVersion),
    };
    const secrets = load<Keys>(sessionStorage, session, {});
    for (const which of ['text', 'art'] as const) {
      const config = prefs[which];
      config.key =
        config.provider !== 'aimon' && secrets[which]?.endpoint === address(config)
          ? secrets[which].value
          : '';
    }
    return prefs;
  } catch {
    return fallback;
  }
}
function putPreferences(p: Preferences) {
  const secrets: Keys = {};
  for (const which of ['text', 'art'] as const) {
    if (p[which].key) secrets[which] = { endpoint: address(p[which]), value: p[which].key };
  }
  localStorage.setItem(
    session,
    JSON.stringify({
      textVersion: 1,
      text: { ...p.text, key: '' },
      artVersion: 2,
      art: { ...p.art, key: '' },
      motion: p.motion,
      isolate: p.isolate,
      suggestions: p.suggestions,
    })
  );
  sessionStorage.setItem(session, JSON.stringify(secrets));
}
const modes = { story: '故事模型', art: '绘图模型', read: '阅读' };
const naming = {
  llama: '本机模型',
  openai: 'OpenAI 兼容',
  gemini: 'Gemini',
  gradio: 'Gradio',
  aimon: 'Aimon · 本机转发',
};
const options = <T extends TextConfig | ArtConfig>(
  conf: T,
  choices: Record<string, T>,
  set: (c: T) => void,
  models: string[],
  catalog: () => void
) => {
  const p = conf.provider;
  const noKey = p === 'llama' || p === 'aimon';
  const cloudArt = p === 'aimon' && 'size' in conf;
  const team = !('size' in conf) && writingTeam(conf);
  return (
    <>
      <label className="field">
        <span>服务</span>
        <select aria-label="服务" value={p} onChange={(e) => set({ ...choices[e.target.value] })}>
          {Object.keys(choices).map((k) => (
            <option key={k} value={k}>
              {naming[k as keyof typeof naming]}
            </option>
          ))}
        </select>
      </label>
      {p !== 'gemini' && p !== 'aimon' && (
        <Field
          label={p === 'gradio' ? 'Gradio 调用地址' : '服务地址'}
          value={conf.base}
          placeholder={p === 'gradio' ? 'https://…/gradio_api/call/generate' : 'https://…/v1'}
          set={(base) => set({ ...conf, base, key: '' })}
        />
      )}
      {p === 'aimon' && !cloudArt && (
        <label className="field">
          <span>创作分工</span>
          <select
            value={team ? 'team' : 'single'}
            onChange={(e) => set({ ...conf, ...(e.target.value === 'team' ? together : defaults.aimon) })}
          >
            <option value="team">Opus 5.6 导演 · Gemini Neon 写作</option>
            <option value="single">指定一个模型</option>
          </select>
          {team && (
            <small className="hint">
              Opus 负责角色计划、事件推进、记忆索引和校对。Neon 写旁白、对白、日记和尾声。使用服务端专用凭据。
            </small>
          )}
        </label>
      )}
      {p !== 'gradio' && !cloudArt && !team && (
        <Field
          label="模型名"
          value={conf.model}
          list={p === 'aimon' ? models : undefined}
          set={(model) => set({ ...conf, model })}
        />
      )}
      {cloudArt && (
        <label className="field">
          <span>云端绘图 · 服务端授权</span>
          <select value={conf.model} onChange={(e) => set({ ...conf, model: e.target.value })}>
            <option value="gpt-image">gpt-image · 支持参考图</option>
            <option value={banana}>Banana 3 · 文字生图</option>
          </select>
        </label>
      )}
      {p === 'aimon' && !cloudArt && !team && (
        <>
          <button className="subtle" onClick={catalog}>
            从 Aimon 读取模型
          </button>
          {models.length > 0 && (
            <label className="field">
              <span>可选模型</span>
              <select
                value={models.includes(conf.model) ? conf.model : ''}
                onChange={(e) => set({ ...conf, model: e.target.value })}
              >
                <option disabled value="">
                  选择一个模型
                </option>
                {models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          )}
          <p className="hint">
            故事专用 Key 支持 Gemini Neon 和 Opus 5.6。读取目录或使用其他模型需另设 AIMON_API_KEY。
          </p>
        </>
      )}
      {!noKey && (
        <Field
          secret
          label="API 密钥"
          value={conf.key}
          set={(key) => set({ ...conf, key })}
          hint="仅保存在当前标签页的会话中。更换服务地址会清空密钥。"
        />
      )}
    </>
  );
};
export function PreferencesPanel({ close, apply }: { close: () => void; apply: (p: Preferences) => void }) {
  const game = useGame();
  const [text, setText] = useState(game.text);
  const [art, setArt] = useState(game.art);
  const [motion, setMotion] = useState(game.motion);
  const [isolate, setIsolate] = useState(game.isolate);
  const [suggestions, setSuggestions] = useState(game.suggestions);
  const [tab, tabTo] = useState<keyof typeof modes>('story');
  const [status, report] = useState('');
  const [catalog, load] = useState<string[]>([]);
  const refresh = () =>
    game.run('读取可用模型…', async (signal) => {
      const models = (await askAimon({ kind: 'catalog' }, signal)).models;
      if (!Array.isArray(models) || !models.length) throw new Error('Aimon 没有返回可用的模型。');
      load(models);
    });
  const artName = (v: string) => /image|banana/i.test(v);
  const test = () => {
    report('');
    game.run('向模型问好…', async (signal) => report(await testConnection(text, signal)));
  };
  const save = () => {
    try {
      for (const c of [text, art]) {
        if (c.provider !== 'gemini' && c.provider !== 'aimon') {
          if ('size' in c) remoteArtEndpoint(c.base);
          else endpoint(c.base);
        }
        if (c.provider !== 'gradio' && !c.model.trim()) throw new Error('模型名不能为空');
      }
      const p = { text, art, motion, isolate, suggestions };
      putPreferences(p);
      apply(p);
      close();
    } catch (err) {
      game.fail(err);
    }
  };
  return (
    <Panel title="设置" caption="PREFERENCES" close={close} foot={<Done onClick={save} />}>
      <Tabs label="设置类别" values={modes} selected={tab} choose={tabTo} />
      {tab === 'story' && (
        <>
          {options(
            text,
            { ...defaults, aimon: together },
            (c) => {
              report('');
              setText(c);
            },
            catalog.filter((m) => !artName(m)),
            refresh
          )}
          <p className="hint">
            {text.provider === 'llama' &&
            /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?=[:/]|$)/.test(text.base)
              ? '本机 Qwen3.6 35B A3B 可用 npm run play -- --local 启动，也可指定支持 JSON Schema 的本地服务。'
              : '故事服务会收到设定、近期对白、相关回忆和角色私事。独行时还会发送你的行动和相关独行片段。手账里手写的便笺不会发送。请使用可信服务，调用可能产生费用。'}
          </p>
          <button className="subtle" onClick={test}>
            <PlugZap />
            测试连接
          </button>
          {status && (
            <span className="success" role="status">
              已连通 · {status}
            </span>
          )}
        </>
      )}
      {tab === 'art' && (
        <>
          {options<ArtConfig>(art, artProviders, setArt, catalog.filter(artName), refresh)}
          {art.provider === 'gemini' && art.model.startsWith('gemini-3') && (
            <label className="field">
              <span>尺寸</span>
              <select
                value={art.size}
                onChange={(e) => setArt({ ...art, size: e.target.value as ArtConfig['size'] })}
              >
                <option>1K</option>
                <option>2K</option>
                <option>4K</option>
              </select>
            </label>
          )}
          <p className="hint">
            {art.provider === 'gradio'
              ? '接口依次接收提示词、高度和宽度，返回同源图片。'
              : art.provider === 'aimon' && art.model === 'gpt-image'
                ? '默认只发画室描述。可勾选参考立绘，在本次画室中沿用。批量表情需另行确认。Aimon 会保留图片，调用可能产生费用。'
                : '只会发送画室里显示的文字，不上传立绘或聊天记录。调用可能产生费用。'}
          </p>
        </>
      )}
      {tab === 'read' && (
        <>
          <label className="option-line">
            <input type="checkbox" checked={isolate} onChange={(e) => setIsolate(e.target.checked)} />
            让白底立绘融入场景（含指定纯色底）
          </label>
          <p className="hint">
            画室会预览舞台去底效果。只识别白底或指定的纯绿、洋红、亮蓝底。若发丝或衣角被遮住，关闭后恢复肖像卡。始终保留原图。
          </p>
          <label className="option-line">
            <input type="checkbox" checked={motion} onChange={(e) => setMotion(e.target.checked)} />
            逐字阅读与卡片动效
          </label>
          <p className="hint">
            点文字或按空格读完这一幕。轻点角色可互动，在手机上左右拖动立绘可改变视角。系统开启减少动态效果时会自动关闭动画。
          </p>
          <label className="option-line">
            <input type="checkbox" checked={suggestions} onChange={(e) => setSuggestions(e.target.checked)} />
            自动生成回应选项
          </label>
          <p className="hint">
            关闭后直接自由输入，大多数场景能少等一次模型回复。想找灵感时，打开故事菜单，选「给我一点灵感」。
          </p>
          <p className="hint">
            存档和画作保存在当前浏览器与站点。清除站点数据会删除存档。原版游戏可在标题页单独进入。
          </p>
        </>
      )}
    </Panel>
  );
}
