import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileImage, artPrompt, illustrate } from '../services/illustration.ts';
import {
  artProviders,
  artDefaults,
  savedArt,
  remoteArtEndpoint,
  createModel,
  defaults,
  endpoint,
  FormatError,
  list,
  readObject,
  sendJson,
  testConnection,
} from '../story/model.ts';
import { command, lastTurn } from '../story/types.ts';
import { rememberPlayer, rememberTurn, isMuted, selectByMeaning, recall } from '../story/memory.ts';
import { append, fake, fresh, proposal } from './fixtures.ts';
import { gameRequest, localOrigin, credentialScope } from '../scripts/aimon.ts';

function mockFetch(t: import('node:test').TestContext, reply: (url: string, init: RequestInit) => object) {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (url, init) => Response.json(reply(String(url), init!));
}
test('schema handles fences, rejects partial values and duplicates and drops unexpected properties', () => {
  assert.deepEqual(readObject('```json\n{"hello":" 世界 ", "rogue":"debug"}\n```', { hello: 'greeting' }), {
    hello: '世界',
  });
  assert.throws(() => readObject('{"x":["a","a"]}', { x: list('test', 2, 4) }), FormatError);
  assert.throws(() => readObject('{"x":["min","max"]}', { x: list('索引', 2, 4) }), FormatError);
  assert.deepEqual(readObject('{"x":["Max","小宇"]}', { x: list('人名', 2, 4) }), { x: ['Max', '小宇'] });
  assert.throws(() => readObject('[]', { hello: 'test' }), FormatError);
  assert.throws(() => readObject('{"x": "maybe"}', { x: { one: ['no', 'yes'] } }), FormatError);
  assert.deepEqual(readObject('{"ix": 1}', { ix: { one: ['0', '1'] } }), { ix: '1' });
  assert.throws(() => readObject('{"ix": 10}', { ix: { one: ['0', '1'] } }), FormatError);
  assert.throws(() => readObject('{"line": 1}', { line: '对白' }), FormatError);
  const field = { x: { ...list('一格一字', 4, 4), letters: true } };
  assert.deepEqual(readObject('{"x":["平","平","安","安"]}', field), { x: ['平', '平', '安', '安'] });
  assert.throws(() => readObject('{"x":["平平","安","安","。"]}', field), FormatError);
  assert.throws(() => readObject('{"x":["平","安","安"]}', field), FormatError);
});
test('text adapters isolate credentials, provider JSON mode and request shapes', async (t) => {
  const inputs: { url: string; header: Headers; data: Record<string, any> }[] = [];
  mockFetch(t, (url, init) => {
    const header = new Headers(init.headers),
      data = JSON.parse(String(init.body));
    inputs.push({ url, header, data });
    assert.doesNotMatch(url + init.body, /test-secret/);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    const text = '{"word":"你好"}';
    return url.includes('googleapis')
      ? { candidates: [{ content: { parts: [{ thought: true, text: 'ignore' }, { text }] } }] }
      : { choices: [{ message: { content: text } }] };
  });
  for (const k of ['llama', 'openai', 'gemini'] as const)
    assert.equal(await testConnection({ ...defaults[k], key: k === 'llama' ? '' : 'test-secret' }), '你好');
  assert.equal(inputs[0].data.response_format.type, 'json_schema');
  assert.equal(inputs[0].header.get('authorization'), null);
  assert.equal(inputs[1].header.get('authorization'), 'Bearer test-secret');
  assert.equal(inputs[1].data.response_format.type, 'json_object');
  assert.equal(inputs[2].header.get('x-goog-api-key'), 'test-secret');
  assert.ok(inputs[2].data.generationConfig.responseJsonSchema);
});
test('endpoint must be HTTPS or loopback, never inline credentials', async (t) => {
  assert.equal(endpoint('http://localhost:4567/v1/'), 'http://localhost:4567/v1');
  for (const bad of [
    'http://example.org',
    'https://test:x@example.org',
    'https://example.org?key=secret',
    'file://host/file',
  ])
    assert.throws(() => endpoint(bad));
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async () => new Response('a sensitive response', { status: 429 });
  await assert.rejects(
    sendJson('https://example.invalid', {}, {}),
    (e) => e instanceof Error && /429/.test(e.message) && !e.message.includes('sensitive')
  );
});
test('art inputs are text only and only include the subject needed on that canvas', async (t) => {
  const encoded = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const bodies: Record<string, any>[] = [];
  mockFetch(t, (url, init) => {
    bodies.push(JSON.parse(String(init.body)));
    if (url.includes('googleapis'))
      return {
        candidates: [{ content: { parts: [{ inlineData: { data: encoded, mimeType: 'image/png' } }] } }],
      };
    if (url.includes('images/generations')) return { data: [{ b64_json: encoded }] };
    assert.equal(url, '/__after-seven/aimon');
    return { result: encoded };
  });
  const portrait = artPrompt('portrait', '深棕色外套', '柜台边等候', '');
  assert.ok(!portrait.includes('柜台'));
  const background = artPrompt('background', '深棕色外套', '柜台边等候', '');
  assert.ok(!background.includes('外套'));
  for (const k of ['gemini', 'openai', 'aimon'] as const) {
    const img = await illustrate({ ...artProviders[k], key: 'test-key' }, 'portrait', portrait);
    assert.equal(img, 'data:image/png;base64,' + encoded);
  }
  assert.equal(bodies[0].generationConfig.imageConfig.aspectRatio, '3:4');
  assert.equal(bodies[1].size, '1024x1536');
  assert.equal(bodies[1].background, 'transparent');
  assert.deepEqual(bodies[2], { kind: 'art', model: 'gpt-image', size: '1024x1536', prompt: portrait });
  assert.throws(() => fileImage(new Blob(['invalid'], { type: 'text/html' })));
});
test('image route refuses third-party file URLs from a Gradio reply', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  let calls = 0;
  globalThis.fetch = async () =>
    ++calls === 1
      ? Response.json({ event_id: '1234' })
      : new Response('event: complete\ndata: [{"url":"https://other.invalid/some.png"}]\n\n');
  await assert.rejects(
    illustrate({ ...artProviders.gradio, base: 'https://test.invalid/call/demo' }, 'item', '水彩'),
    /同一个/
  );
  assert.equal(calls, 2);
});
test('Aimon relay limits origin, API path, fields and one image per request', () => {
  assert.equal(localOrigin('127.0.0.1:3000', 'http://127.0.0.1:3000', '127.0.0.1'), true);
  assert.equal(localOrigin('localhost:4173', 'http://localhost:4173', '::1'), true);
  assert.equal(localOrigin('localhost:3000', 'http://127.0.0.1:3000', '::1'), false);
  assert.equal(localOrigin('localhost:3000', 'http://localhost:3000', '192.168.0.1'), false);
  const body = {
    kind: 'art',
    model: 'gpt-image',
    prompt: '立绘',
    role: 'user',
    size: '1024x1536',
    n: 40,
    url: 'https://other.invalid',
  };
  const request = gameRequest(body);
  assert.equal(request?.url, 'https://aimon.umb.ink/v1/images/generations');
  assert.deepEqual(request?.data, {
    model: 'gpt-image',
    prompt: '立绘',
    size: '1024x1536',
    n: 1,
    response_format: 'b64_json',
    output_format: 'png',
  });
  assert.equal(gameRequest({ ...body, kind: 'other' }), undefined);
  assert.equal(gameRequest({ ...body, model: '../test' }), undefined);
  assert.equal(gameRequest({ ...body, model: 'banana' }), undefined);
  assert.equal(credentialScope(body), 'image');
  assert.equal(credentialScope({ kind: 'text', model: 'gpt-image' }), 'text');
  assert.equal(credentialScope({ kind: 'catalog', model: 'gpt-image' }), 'text');
  assert.equal(credentialScope({ kind: 'art', model: 'another' }), undefined);
  assert.equal(gameRequest({ ...body, prompt: 'p'.repeat(3001) }), undefined);
  const story = gameRequest({ ...body, kind: 'text', instruction: '写故事', model: 'gemini-3.8-flash' });
  assert.equal(story?.url, 'https://aimon.umb.ink/v1/chat/completions');
  assert.ok(story?.data && 'messages' in story.data);
  assert.equal(story?.data?.store, undefined);
  assert.deepEqual(story?.data?.response_format, { type: 'json_object' });
  const text = { ...body, kind: 'text', instruction: '写故事' };
  const claude = gameRequest({ ...text, model: 'claude-sonnet-5-6' });
  assert.ok(claude?.data && 'messages' in claude.data);
  assert.equal(claude?.data?.response_format, undefined);
  assert.equal(claude?.data?.store, undefined);
  const gpt = gameRequest({ ...text, model: 'gpt-6.3-astra' });
  assert.ok(gpt?.data && 'messages' in gpt.data);
  assert.equal(gpt?.data?.store, false);
  assert.deepEqual(gpt?.data?.response_format, { type: 'json_object' });
});
test('one deliberately supplied inline portrait is sent as a file only for supported canvases', async (t) => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const reference = 'data:image/png;base64,' + png;
  const base = { kind: 'art', model: 'gpt-image', prompt: '好奇', size: '1024x1536', reference };
  const guided = gameRequest(base);
  assert.equal(guided?.url, 'https://aimon.umb.ink/v1/images/edits');
  assert.ok(guided?.form);
  assert.equal(guided.form.getAll('image[]').length, 1);
  const picture = guided.form.get('image[]') as Blob;
  assert.equal(picture.type, 'image/png');
  assert.equal(Buffer.from(await picture.arrayBuffer()).toString('base64'), png);
  assert.equal(guided.form.get('n'), '1');
  for (const patch of [
    { model: 'gemini-nano-banana-3' },
    { kind: 'text' },
    { kind: 'catalog' },
    { size: '1024x1024' },
    { reference: 'https://server.example/private.png' },
    { reference: 'data:image/jpeg;base64,' + png },
    { reference: '/tmp/local.png' },
    { reference: reference + '!' },
    { reference: {} },
  ]) {
    assert.equal(gameRequest({ ...base, ...patch }), undefined);
  }
  const requests: unknown[] = [];
  mockFetch(t, (_, init) => {
    const { reference } = JSON.parse(String(init.body));
    requests.push([new Headers(init.headers).get('x-after-seven-reference'), reference]);
    return { result: png };
  });
  await assert.rejects(illustrate(artProviders.aimon, 'item', '道具', undefined, reference));
  await assert.rejects(illustrate(artProviders.openai, 'scene', '场景', undefined, reference));
  await assert.rejects(
    illustrate(artProviders.aimon, 'portrait', '表情', undefined, reference + 'A'.repeat(12 * 1024 * 1024)),
    /8 MB/
  );
  await assert.rejects(
    illustrate(artProviders.aimon, 'portrait', '立绘', undefined, 'https://third.example/')
  );
  await illustrate(artProviders.aimon, 'portrait', '表情', undefined, reference);
  await illustrate(artProviders.aimon, 'scene', '场景');
  assert.deepEqual(requests, [
    ['1', reference],
    [null, undefined],
  ]);
});
test('Aimon repairs malformed replies once without replaying a transport failure', async () => {
  const field = {
    name: 'judge',
    instruction: '判断',
    fields: { ix: { one: ['0', '1'] } },
    data: { text: '现在' },
  };
  let calls = 0;
  const m = createModel(defaults.aimon, async () => ({ result: ++calls === 2 ? '{"ix": 0}' : '{"ix": 7}' }));
  assert.deepEqual(await m.ask(field), { ix: '0' });
  await assert.rejects(m.ask(field), FormatError);
  assert.equal(calls, 4);
  const failed = createModel(defaults.aimon, async () => {
    calls++;
    throw new Error('quota');
  });
  await assert.rejects(failed.ask(field), /quota/);
  assert.equal(calls, 5);
});
test('Aimon in browser sends no credential or upstream location', async (t) => {
  const b64 = 'a'.repeat(128);
  mockFetch(t, (url, init) => {
    assert.equal(url, '/__after-seven/aimon');
    assert.equal(new Headers(init.headers).has('authorization'), false);
    assert.doesNotMatch(String(init.body), /test-secret/);
    return { result: JSON.parse(String(init.body)).kind === 'art' ? b64 : '{"word":"早上好"}' };
  });
  assert.equal(await testConnection({ ...defaults.aimon, key: 'test-secret' }), '早上好');
  assert.equal(
    await illustrate({ ...artProviders.aimon, key: 'test-secret' }, 'portrait', '夏天'),
    'data:image/png;base64,' + b64
  );
});
test('semantic lookup sees only compact cues; foreign keys and player notes never cross the boundary', async () => {
  const s = fresh();
  append(
    s,
    command('talk', '我给蓝风筝起名水母。'),
    proposal({ anchors: ['蓝风筝', '水母'], action: '风筝从远处飘入草丛。', line: '别跑！' })
  );
  rememberPlayer(s, lastTurn(s));
  append(s, command('act'), proposal());
  s.episodes.push(rememberTurn(lastTurn(s)));
  s.episodes.push({
    id: 'private',
    owner: 'player',
    day: 1,
    title: '秘密编号425',
    source: [],
    body: '不要发出',
    cues: [],
  });
  const model = fake(() => ({ ids: ['1', '98765', 'private'] }));
  const result = await selectByMeaning(s, '还记得上回飞起来的那个吗？', model, () => {});
  assert.equal(result.length, 1);
  assert.match(result[0].original, /风筝从远处飘入草丛/);
  assert.doesNotMatch(JSON.stringify(model.requests), /秘密编号|不要发出|远处飘入草丛/);
  const next = fake(() => {
    throw new Error('unavailable');
  });
  assert.deepEqual(await selectByMeaning(s, '你记得吗？', next, () => {}), []);
});
test('correction retires the old claim but leaves historical dialogue intact', () => {
  const s = fresh();
  const old = command('talk', '我的自行车叫红豆。');
  append(s, old, proposal({ anchors: ['自行车', '红豆'] }));
  s.episodes.push(rememberTurn(lastTurn(s)));
  rememberPlayer(s, lastTurn(s));
  append(s, command('talk', '说错了，我的自行车其实叫绿豆。'), proposal({ anchors: ['绿豆'] }));
  rememberPlayer(s, lastTurn(s), old.text);
  assert.equal(isMuted(s, old.id), true);
  const selected = recall(s, '红豆 自行车', []);
  assert.equal(selected[0].owner, 'about');
  assert.match(selected[0].original, /绿豆/);
  assert.equal(s.turns[0].text, old.text);
  assert.equal(
    selected.some((e) => e.original.includes(old.text)),
    false
  );
});

test('retired and unconfigured renderers use Aimon only, failed art never retries locally', async (t) => {
  assert.equal(artDefaults.model, 'gpt-image');
  assert.equal(artDefaults.provider, 'aimon');
  assert.equal('local' in artProviders, false);
  const old = JSON.parse('{"provider":"local","model":"z-image-turbo","key":"unused"}');
  assert.deepEqual(savedArt(old), artDefaults);
  assert.deepEqual(savedArt({ ...artProviders.aimon, model: 'invalid' }, 2), artDefaults);
  assert.deepEqual(savedArt({ ...artProviders.gradio, base: 'http://127.0.0.1:7860/' }, 2), artDefaults);
  for (const target of [
    'https://localhost:7680',
    'http://127.0.0.1',
    'https://127.0.0.1',
    'https://[::1]',
    'https://local-machine.local/api',
  ])
    assert.throws(() => remoteArtEndpoint(target));
  const urls: string[] = [];
  mockFetch(t, (url) => {
    urls.push(url);
    return { error: '上游不可用' };
  });
  await assert.rejects(illustrate(old, 'scene', '云海'), /本机绘图已关闭/);
  await assert.rejects(illustrate(artDefaults, 'portrait', '红发'), /上游不可用/);
  assert.deepEqual(urls, ['/__after-seven/aimon']);
});

test('the classic reader also draws via the server, one prompt and no implicit uploads', async (t) => {
  const { generateWaifuImage, generateSceneImage, generateItemImage } = await import(
    '../services/geminiService.ts'
  );
  const received: string[] = [];
  mockFetch(t, (url, init) => {
    const body = JSON.parse(String(init.body));
    assert.equal(url, '/__after-seven/aimon');
    assert.equal(body.kind, 'art');
    assert.equal(body.model, 'gpt-image');
    assert.equal(body.reference, undefined);
    assert.ok(!body.prompt.includes('private-file'));
    received.push(body.size);
    return { result: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB' };
  });
  await generateWaifuImage('一位成年女摄影师', '1K', false, 'private-file');
  await generateSceneImage(
    '女摄影师',
    { waifuPose: '站立', waifuClothing: '风衣', userAction: '问好', envAtmosphere: '午后' },
    '秋天',
    '1K',
    false,
    'Anime',
    false,
    'private-file'
  );
  await generateItemImage('老式玻璃相机');
  assert.deepEqual(received, ['1024x1536', '1536x1024', '1024x1024']);
});
