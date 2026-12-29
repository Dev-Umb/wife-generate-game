/** Independent Chromium profile. No live provider, user library or external network. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { canned, uniqueScene, proposal, privateEntry, world } from './fixtures.ts';
import { readingChecks } from './reading.mjs';

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_BIN || undefined,
});
const ctx = await browser.newContext({
  serviceWorkers: 'block',
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  hasTouch: true,
});
const origin = 'http://127.0.0.1:3000';
const sketches = [];
const privateOpening = '我从没跟她说过那张船票。TIDE-681';
const disclosedOpening = [];
const greetings = [];
const requested = [],
  errors = [];
const headers = {
  'access-control-allow-origin': origin,
  'access-control-allow-headers': 'content-type,authorization',
  'access-control-allow-methods': 'POST,OPTIONS',
};
const mime = {
  '.html': 'text/html',
  '.json': 'application/json',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};
let mode = 'ok',
  release;
let serial = 0;
const scenes = [
  proposal({
    action: '林雾推开侧门，斜放的板凳险些绊倒她。她拿脚尖捎住凳腿，把它拖上了舞台。',
    line: '嘘，轻点。今晚我要试试，不演任何人的替身。',
    title: '空座位',
    item: '',
    cues: ['未央', '板凳', '侧门'],
  }),
  proposal({ item: '银色纽扣', agreement: '周六去看戏' }),
  ...Array.from({ length: 6 }, (_, i) => uniqueScene(i)),
  uniqueScene(7, true),
  uniqueScene(8),
];
const loadedStoryModules = new Set();
await ctx.route('**/*', async (route) => {
  const req = route.request(),
    url = new URL(req.url());
  if (req.postData()?.includes('TIDE-681') || url.href.includes('TIDE-681'))
    disclosedOpening.push(url.pathname);
  if (url.origin === origin) {
    const storyChunk = url.pathname.match(/^\/assets\/(engine|director)-[\w-]+\.js$/);
    if (storyChunk) loadedStoryModules.add(storyChunk[1]);
    if (url.pathname === '/__after-seven/aimon') {
      const { kind, model, reference, prompt, instruction } = req.postDataJSON();
      if (kind === 'text') {
        assert.match(instruction, /问候/);
        assert.ok(['gemini-4-neon', 'claude-opus-5-6'].includes(model));
        greetings.push(model);
        return route.fulfill({
          json: { result: JSON.stringify({ word: model === 'gemini-4-neon' ? '窗外有雪' : '请进' }) },
        });
      }
      assert.equal(model, 'gpt-image');
      assert.ok(prompt);
      sketches.push(Boolean(reference));
      const original = readFileSync(path.resolve('public/art/artist.png')).toString('base64');
      if (reference) assert.equal(reference, 'data:image/png;base64,' + original);
      return route.fulfill({ json: { result: original } });
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^(?:index\.html|mark\.svg|(?:assets|art)\/[\w.-]+)$/.test(file)) return route.abort();
    return route.fulfill({ path: path.resolve('dist', file), contentType: mime[path.extname(file)] });
  }
  if (url.hostname !== '127.0.0.1' || url.port !== '8790' || url.pathname !== '/v1/chat/completions')
    return route.abort();
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
  const payload = req.postDataJSON();
  const name = payload.response_format.json_schema.name;
  if (process.env.STORY_TRACE) {
    const d = JSON.parse(payload.messages[1].content);
    console.log('request', name, d.改稿要求 || d.草稿作废原因 || '');
  }
  requested.push({ name, payload });
  if (name === 'world' && mode === 'world-fail')
    return route.fulfill({ status: 502, headers, json: { error: 'offline' } });
  let out = canned[name];
  if (name === 'world_cards') {
    const places = JSON.parse(payload.messages[1].content).地点;
    out = Object.fromEntries(
      Object.entries({
        events: '借用画板',
        causes: '写生班的学生想找一块画板。',
        objects: '木画板',
        origins: '画室借给学生的板子。',
        uses: '垫在画纸下面。',
        residents: '画师',
        actions: '我想去借木画板',
      }).map(([k, v]) => [k, places.map((_, i) => v + (i + 1))])
    );
  }
  if (name === 'world' && mode === 'new-start') {
    mode = 'ok';
    out = { ...out, premise: '门卫拿来两张退票，未央临时改了主意。' };
  }
  if (mode === 'slow-hints' && name === 'options') {
    mode = 'ok';
    await new Promise((resolve) => {
      release = resolve;
    });
    out = { options: ['迟来的选项不应写到别处', '我等着看新的风景'] };
    return route
      .fulfill({ headers, json: { choices: [{ message: { content: JSON.stringify(out) } }] } })
      .catch(() => {});
  }
  if (name === 'review') {
    const d = JSON.parse(payload.messages[1].content);
    out = { ...out, effect: d.候选稿[0].text };
    if (d.候选稿[0].text.includes('板凳'))
      Object.assign(out, { detail: '1', subject: '板凳', state: 'placed' });
  }
  if (name === 'life') {
    out = privateEntry(JSON.parse(payload.messages[1].content).第几日);
    const choice = payload.response_format.json_schema.schema.properties.nextPlace;
    if (choice) out.nextPlace = choice.enum[1] || choice.enum[0];
  }
  if (name === 'scene') {
    if (mode === 'fail') return route.fulfill({ status: 503, headers, json: { error: 'offline' } });
    if (mode === 'block') {
      await new Promise((resolve) => {
        release = resolve;
      });
      return route.abort().catch(() => {});
    }
    out = scenes[serial++];
    // Local decoding enforces exactly one choice for computed fields,
    // e.g. 'change' is derived from the accepted wording after sampling.
    if (out) {
      const properties = payload.response_format.json_schema.schema.properties;
      out = Object.fromEntries(
        Object.entries(properties).map(([k, f]) => [
          k,
          f.enum?.length === 1 ? f.enum[0] : f.maxItems === 0 ? [] : out[k],
        ])
      );
    }
  }
  assert.ok(out, 'Missing fixture ' + name);
  return route.fulfill({ headers, json: { choices: [{ message: { content: JSON.stringify(out) } }] } });
});
const page = await ctx.newPage();
const init = (p) => {
  p.setDefaultTimeout(7000);
  p.on('pageerror', (e) => errors.push(e.message));
};
init(page);
const b = (name, p = page) => p.getByRole('button', { name, exact: typeof name === 'string' });
const click = (name, p) => b(name, p).click();
const custom = async (name, p = page) => {
  const field = p.getByRole('textbox', { name, exact: true });
  if (!(await field.isVisible())) await click('自定义' + name, p);
  await field.waitFor();
  return field;
};
const dialog = (name, p = page) => p.getByRole('dialog', { name, exact: true });
const idle = async (p = page) => dialog('故事正在继续', p).waitFor({ state: 'hidden' });
const screenshot = async (name) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, name + '.png') });
};
const fits = async () =>
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
const db = async (p = page) =>
  p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('AfterSevenLibrary');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const conn = open.result,
            op = conn.transaction('books').objectStore('books').getAll();
          op.onsuccess = () => {
            conn.close();
            resolve(op.result);
          };
          op.onerror = () => reject(op.error);
        };
      })
  );
const readDay = async (day, p = page) =>
  p.locator('.day strong').getByText(String(day).padStart(2, '0'), { exact: true }).waitFor();
const free = (p = page) => p.getByRole('textbox', { name: '自由行动' });
const close = async (p = page) => click('关闭', p);
const waitForRequest = async (name) => {
  const end = Date.now() + 5000;
  while (!requested.some((r) => r.name === name) && Date.now() < end) await page.waitForTimeout(20);
  assert.ok(requested.some((r) => r.name === name));
};
try {
  await page.goto(origin + '/?read=week');
  await dialog('逐幕回看').waitFor();
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await page.keyboard.press('Escape');
  await dialog('我的书架').waitFor();
  const covers = page.locator('.reading-cover');
  assert.equal(await page.locator('.reading-cover:not(.fish)').count(), 10);
  assert.equal(await covers.count(), 11);
  // Native lazy loading only fetches the covers near the viewport.
  for (const cover of await covers.all()) {
    await cover.scrollIntoViewIfNeeded();
    await cover.evaluate((img) => img.decode());
  }
  await covers.first().scrollIntoViewIfNeeded();
  await screenshot('shelf-eleven');
  await close();
  await page.getByRole('link', { name: '先玩一幕' }).click();
  const bet = dialog('逐幕回看');
  await bet.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '赌第一遍' }).waitFor();
  assert.match(await bet.innerText(), /哪遍塞了东西/);
  assert.doesNotMatch(await bet.innerText(), /猜错啦|猜对了/);
  await screenshot('yuzu-choice');
  await click('赌第一遍');
  assert.match(await bet.innerText(), /你的画我赢不走/);
  assert.doesNotMatch(await bet.innerText(), /猜错啦/);
  await click('重选');
  await click('赌第二遍');
  assert.match(await bet.innerText(), /猜错啦/);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel('跳到某一天').selectOption('3');
  await click('下一幕');
  await click('留下帮忙看摊');
  assert.match(await bet.innerText(), /香菜算成芹菜/);
  await click('回原线');
  assert.match(await bet.innerText(), /同乘一班车/);
  await page.getByLabel('跳到某一天').selectOption('7');
  await click('聊起初见');
  assert.match(await bet.innerText(), /说起第 1 日/);
  assert.match(await bet.innerText(), /直接剥了分你一半/);
  await click('回原线');
  assert.match(await bet.innerText(), /半边歪刘海/);
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await click('返回书架');
  await click('翻开秦澄与陆禾的实玩');
  await dialog('逐幕回看').waitFor();
  assert.match(await dialog('逐幕回看').innerText(), /桌沿上的两条鱼/);
  const insert = page.locator('.frontispiece');
  assert.match(await insert.innerText(), /橡皮章试印.*长脚鱼/);
  assert.match(await insert.innerText(), /人人夸好，却没人留着用/);
  assert.doesNotMatch(await insert.innerText(), /晕船|紫色纽扣/);
  await insert.locator('img').evaluate((el) => el.decode());
  await screenshot('stamp-1440');
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot('stamp-390');
  await insert.locator('summary').click();
  assert.equal(await insert.locator('img').isVisible(), false);
  await click('下一幕');
  assert.equal(await insert.count(), 0);
  await click('上一幕');
  assert.ok(await insert.locator('img').isVisible());
  await page.setViewportSize({ width: 1440, height: 900 });
  await click('返回书架');
  await click('翻开许汐与阿澄的实玩');
  const screening = dialog('逐幕回看');
  await screening.waitFor();
  assert.match(await screening.innerText(), /夏末留座/);
  assert.equal(await insert.count(), 0);
  await page.getByLabel('跳到某一天').selectOption('3');
  assert.match(await screening.innerText(), /头回正经坐台下/);
  await click('下一幕');
  assert.match(await screening.innerText(), /从头看到尾/);
  await page.getByLabel('跳到某一天').selectOption('4');
  await screening.locator('.land').evaluate((el) => el.decode());
  await screening.locator('.hero img').evaluate((el) => el.decode());
  assert.match(await screening.innerText(), /洗化的薄荷糖/);
  await screenshot('cinema-beach');
  await click('返回书架');
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await close();
  await page.goto(origin + '/?read=fish&scene=15');
  const harbor = dialog('逐幕回看');
  await harbor.waitFor();
  assert.equal(await page.getByLabel('跳到某一天').inputValue(), '6');
  assert.match(await harbor.innerText(), /轻轻点点头/);
  assert.doesNotMatch(await harbor.innerText(), /晕船/);
  await page.getByLabel('跳到某一天').selectOption('7');
  await click('下一幕');
  await click('下一幕');
  assert.match(await harbor.innerText(), /空着十张桌/);
  await click('下一幕');
  assert.match(await harbor.innerText(), /鱼骨街有旧物集/);
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await click('返回书架');
  await close();
  await page.goto(origin + '/?read=dragon&scene=13');
  const voyage = dialog('逐幕回看');
  await voyage.waitFor();
  assert.match(await voyage.innerText(), /请走旅客通道/);
  const travelDay = page.getByLabel('跳到某一天');
  const cutout = voyage.locator('.hero img');
  assert.equal(await travelDay.inputValue(), '3');
  assert.equal(new URL(page.url()).search, '');
  await voyage.locator('.illustrated .land').evaluate((el) => el.decode());
  assert.equal(await cutout.count(), 0);
  assert.match(await voyage.innerText(), /证件过期了/);
  await screenshot('dragon-camera');
  await travelDay.selectOption('4');
  await click('下一幕');
  await cutout.evaluate((el) => el.decode());
  const holiday = await cutout.evaluateHandle((el) => ({ src: el.src }));
  const wearsHat = () => cutout.evaluate((el, outfit) => el.src === outfit.src, holiday);
  await click('下一幕');
  assert.match(await voyage.innerText(), /盖章放行/);
  assert.equal(await wearsHat(), true);
  await voyage.locator('.land').evaluate((el) => el.decode());
  await screenshot('dragon-visit');
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await screenshot('dragon-visit-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  await travelDay.selectOption('1');
  await cutout.evaluate((el) => el.decode());
  assert.equal(await wearsHat(), false);
  await holiday.dispose();
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await click('返回书架');
  await close();
  await page.goto(origin + '/?read=monster');
  await dialog('逐幕回看').waitFor();
  const heroine = page.locator('.story-stage .cutout img');
  await heroine.waitFor();
  assert.match(await heroine.evaluate((el) => getComputedStyle(el).maskImage), /blob:/);
  assert.match(await dialog('逐幕回看').innerText(), /周鲤/);
  await page.getByLabel('跳到某一天').selectOption('3');
  for (let i = 0; i < 2; i++) await click('下一幕');
  assert.match(await dialog('逐幕回看').innerText(), /紫薯没得罪我/);
  await heroine.waitFor();
  await screenshot('monster-sweets');
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await screenshot('monster-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel('跳到某一天').selectOption('7');
  for (let i = 0; i < 2; i++) await click('下一幕');
  await page.locator('.story-stage.illustrated .land').evaluate((el) => el.decode());
  assert.match(await dialog('逐幕回看').innerText(), /增益旋钮/);
  await screenshot('monster-night');
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await click('返回书架');
  await close();
  await click('设置');
  const textService = dialog('设置').getByLabel('服务', { exact: true });
  await textService.selectOption('aimon');
  const team = dialog('设置').getByLabel(/创作分工/);
  assert.equal(await team.inputValue(), 'team');
  assert.equal(await dialog('设置').locator('input[type=password]').count(), 0);
  assert.equal(await dialog('设置').getByText('从 Aimon 读取模型').count(), 0);
  await team.selectOption('single');
  await dialog('设置').getByText('从 Aimon 读取模型').waitFor();
  await team.selectOption('team');
  assert.deepEqual(greetings, []);
  await click('测试连接');
  await dialog('设置')
    .getByText(/导演「请进」 · 写作「窗外有雪」/)
    .waitFor();
  assert.deepEqual(greetings.sort(), ['claude-opus-5-6', 'gemini-4-neon']);
  await click('保存');
  await page.reload();
  {
    // Team mode publishes the manuscript first. A closed tab must never
    // submit twice, start a story, or silently re-enable paid artwork.
    let posted = 0,
      key = '',
      ready = false,
      removed = false;
    const endpoint = '**/__after-seven/preparation';
    const atlas = {
      layout: 32,
      spots: [
        {
          place: world.places[0],
          event: '掉了一朵花',
          cause: '花姨捡到一朵花。',
          object: '绢花',
          provenance: '一朵白绢花。',
          use: '可以别在帽上。',
        },
      ],
    };
    await page.route(endpoint, (route) => {
      const { action, ticket, input } = route.request().postDataJSON();
      if (action === 'submit') {
        posted++;
        key = ticket;
        assert.equal(input.mode, 'text');
        assert.equal(input.seed.playerLook, undefined);
      }
      assert.equal(ticket, key);
      if (action === 'result') return route.fulfill({ json: { book: world, edition: { atlas } } });
      if (action === 'remove') {
        removed = true;
        return route.fulfill({ json: { missing: true } });
      }
      return route.fulfill({
        json: {
          book: world,
          mode: 'text',
          phase: ready ? 'ready' : 'running',
          current: ready ? undefined : 'atlas',
          done: ready ? ['book', 'atlas'] : ['book'],
          atlas: ready ? atlas : undefined,
          errors: {},
        },
      });
    });
    await click('新的故事');
    const picker = page.getByLabel('后台筹备方式');
    await picker.selectOption('text');
    await page.getByText('草稿已存到书架').waitFor();
    await page.reload();
    await click('我的书架');
    await click(/^继续创作「/);
    assert.equal(await picker.inputValue(), 'text');
    await click('提交后台筹备');
    await page.getByRole('heading', { name: '角色卡' }).waitFor();
    assert.match(await page.locator('.book-intro').innerText(), /世界观/);
    assert.equal(await b('进入第一天').count(), 0);
    assert.equal((await db()).length, 0);
    await click('返回标题页');
    await click('我的书架');
    await page
      .locator('.draft-row')
      .getByText(/筹备中/)
      .waitFor();
    ready = true;
    await page.reload();
    await click('我的书架');
    await click(/^继续创作「/);
    await b('进入第一天').waitFor();
    await click('道具卡');
    assert.match(await page.locator('.relics').innerText(), /绢花/);
    await click('重新构思');
    assert.equal(await picker.inputValue(), 'text');
    await click('返回');
    assert.equal(posted, 1);
    assert.equal(removed, true);
    assert.equal((await db()).length, 0);
    await page.reload();
    await click('我的书架');
    await click('删除草稿「测试档」');
    await click('删除草稿');
    await page.locator('.draft-row').waitFor({ state: 'detached' });
    await close();
    await page.unroute(endpoint);
  }
  await click('查看云端故事模型');
  assert.equal(await team.inputValue(), 'team');
  await textService.selectOption('llama');
  await click('保存');
  await dialog('设置').waitFor({ state: 'hidden' });
  const togglePaper = async () => {
    await click('设置');
    await click('阅读');
    await page.getByLabel('让白底立绘融入场景').click();
    await click('保存');
    await dialog('设置').waitFor({ state: 'hidden' });
  };
  await togglePaper();
  await page.goto(origin + '/?read=monster');
  await dialog('逐幕回看').waitFor();
  const originalCard = page.locator('.story-stage .cameo img');
  await originalCard.evaluate((el) => el.decode());
  assert.equal(await originalCard.evaluate((el) => getComputedStyle(el).maskImage), 'none');
  await click('返回书架');
  await close();
  await togglePaper();
  await page.goto(origin + '/?read=summer&scene=999999');
  await dialog('逐幕回看').waitFor();
  assert.equal(await b('上一幕').isDisabled(), true);
  assert.match(await dialog('逐幕回看').innerText(), /温檐/);
  await page.getByLabel('跳到某一天').selectOption('4');
  for (let i = 0; i < 7; i++) await click('下一幕');
  const hug = page.locator('.story-stage.illustrated .land');
  await hug.waitFor();
  await hug.evaluate((el) => el.decode());
  assert.match(await dialog('逐幕回看').innerText(), /得另收费/);
  await screenshot('summer');
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await screenshot('summer-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  await click('返回书架');
  await close();
  await page.goto(origin + '/?read=actor');
  await dialog('逐幕回看').waitFor();
  assert.match(await dialog('逐幕回看').innerText(), /江满/);
  assert.equal(requested.length, 0);
  assert.equal((await db()).length, 0);
  await click('返回书架');
  await close();
  await page.goto(origin + '/?read=bicycle');
  await dialog('逐幕回看').waitFor();
  assert.match(await dialog('逐幕回看').innerText(), /黛芙/);
  await page.getByLabel('跳到某一天').selectOption('7');
  for (let i = 0; i < 4; i++) await click('下一幕');
  const lap = page.locator('.story-stage.illustrated .land');
  await lap.waitFor();
  await lap.evaluate((el) => el.decode());
  assert.match(await dialog('逐幕回看').innerText(), /绕喷泉一周/);
  await screenshot('bicycle');
  await click('下一幕');
  assert.match(await dialog('逐幕回看').innerText(), /四十天|胡萝卜/);
  assert.equal((await db()).length, 0);
  assert.equal(requested.length, 0);
  await click('返回书架');
  await close();
  await page.goto(origin + '/?read=applause');
  await dialog('逐幕回看').waitFor();
  assert.match(await dialog('逐幕回看').innerText(), /钟弥/);
  await page.getByLabel('跳到某一天').selectOption('2');
  for (let i = 0; i < 4; i++) await click('下一幕');
  const illustration = page.locator('.story-stage.illustrated .land');
  await illustration.waitFor();
  await illustration.evaluate((el) => el.decode());
  assert.equal(await illustration.evaluate((el) => getComputedStyle(el).filter), 'none');
  await screenshot('applause');
  assert.equal((await db()).length, 0);
  assert.equal(requested.length, 0);
  await click('返回书架');
  await close();
  await page.reload();
  await click('新的故事');
  assert.equal(await page.locator('.editor :is(input,textarea)').count(), 0);
  await click('我');
  await (await custom('你的称呼')).fill('夏初');
  await click('相遇');
  assert.equal(
    loadedStoryModules.size,
    0,
    'Reading and editing a seed should not load the generation engine'
  );
  await (await custom('角色自己的愿望')).fill('独自上台');
  await click('人物');
  await click('她');
  await (await custom('工作以外的生活')).fill('下雨天喜欢和邻居比跳格子。');
  await click('我');
  const openingNote = await custom('只有我知道');
  await openingNote.fill(privateOpening);
  await click('世界');
  await (await custom('其他地点')).fill('老礼堂\n东侧门厅\n斜坡上的菜场');
  mode = 'world-fail';
  await click('生成设定');
  await dialog('这一步没完成')
    .getByText(/进度停在「构思人物与世界」/)
    .waitFor();
  assert.equal((await db()).length, 0);
  assert.equal(await (await custom('其他地点')).inputValue(), '老礼堂\n东侧门厅\n斜坡上的菜场');
  mode = 'ok';
  await click('重试这一步');
  const intro = page.locator('.before-story');
  await intro.getByText('世界观', { exact: true }).waitFor();
  await intro.getByText('角色卡', { exact: true }).waitFor();
  await click('地图与事件', intro);
  await intro.getByText('借用画板1', { exact: true }).waitFor();
  await intro.locator('.atlas-legend button').nth(1).click();
  await intro.getByText('借用画板2', { exact: true }).waitFor();
  await click('道具卡', intro);
  await intro.locator('.relic-strip button').nth(1).click();
  await intro.locator('.guide-entry h3').getByText('木画板2').waitFor();
  assert.equal(await intro.locator('.lead-action').count(), 0);
  await click('回忆', intro);
  assert.equal((await db()).length, 0);
  await click('角色与世界', intro);
  await click('自定义修改');
  await page.getByLabel('篇名').fill('在这里等我');
  assert.deepEqual([...loadedStoryModules], ['director']);
  await click('立绘与背景');
  await click('故事背景');
  const openingOnly = page.getByLabel(/只在开场地点/);
  assert.equal(await openingOnly.isChecked(), true);
  await click('封面原画');
  await click('采用这张背景');
  const draftSaved = () => page.getByText('草稿已存到书架', { exact: true }).waitFor();
  await draftSaved();
  const beforeReload = requested.length;
  await page.reload();
  await click('我的书架');
  await click('继续创作「在这里等我」');
  await page.getByText('草稿已恢复').waitFor();
  await click('自定义修改');
  assert.equal(await page.getByLabel('篇名').inputValue(), '在这里等我');
  await click('立绘与背景');
  await click('故事背景');
  assert.equal(await openingOnly.isChecked(), true);
  await close();
  assert.equal(requested.length, beforeReload);
  const goal = page.getByLabel('这周的愿望');
  const editedGoal = '想把那段独白留给自己';
  const ground = () => page.locator('.setup .land').getAttribute('src');
  const firstPainting = await ground();
  const firstPortrait = await page.locator('.preview img').getAttribute('src');
  await goal.fill(editedGoal);
  await click('返回设定');
  await click('我');
  await custom('只有我知道');
  assert.equal(await openingNote.inputValue(), privateOpening);
  await click('返回成稿');
  await click('自定义修改');
  assert.equal(await goal.inputValue(), editedGoal);
  assert.equal(requested.length, beforeReload);
  mode = 'new-start';
  await click('重新构思');
  await idle();
  await page.getByText('门卫拿来两张退票，未央临时改了主意。', { exact: true }).waitFor();
  await click('自定义修改');
  assert.notEqual(await goal.inputValue(), editedGoal);
  await click('恢复刚才的内容');
  await click('自定义修改');
  assert.equal(await goal.inputValue(), editedGoal);
  assert.equal(await ground(), firstPainting);
  await click('返回设定');
  await click('全部留白');
  await draftSaved();
  await click('我');
  assert.equal(await (await custom('你的称呼')).inputValue(), '');
  await custom('只有我知道');
  assert.equal(await openingNote.inputValue(), '');
  assert.equal(await page.locator('.preview img').count(), 0);
  await page.reload();
  await click('我的书架');
  await click('继续创作「未命名的故事」');
  await click('恢复刚才的内容');
  await click('我');
  assert.equal(await (await custom('你的称呼')).inputValue(), '夏初');
  await custom('只有我知道');
  assert.equal(await openingNote.inputValue(), privateOpening);
  await openingNote.fill(privateOpening + '。');
  await screenshot('opening-note');
  await click('返回成稿');
  await click('自定义修改');
  assert.equal(await goal.inputValue(), editedGoal);
  assert.equal(await page.getByLabel('篇名').inputValue(), '在这里等我');
  assert.equal(await ground(), firstPainting);
  assert.equal(await page.locator('.preview img').getAttribute('src'), firstPortrait);
  await goal.fill('独自上台');
  await draftSaved();
  mode = 'fail';
  await click('进入第一天');
  await dialog('这一步没完成')
    .getByText(/进度停在/)
    .waitFor();
  assert.equal((await db()).length, 0);
  assert.equal(await page.getByLabel('篇名').inputValue(), '在这里等我');
  await screenshot('opening-retry');
  mode = 'ok';
  await click('重试这一步');
  await free().waitFor();
  const [firstBook] = await db();
  const expectPrivateOpening = (s) => {
    const privateNotes = s.episodes.filter((e) => e.owner === 'player' && e.body === privateOpening + '。');
    assert.equal(privateNotes.length, 1);
    assert.equal(privateNotes[0].notedAt, s.turns[0].id);
    assert.doesNotMatch(
      JSON.stringify({ ...s, episodes: s.episodes.filter((e) => e.owner !== 'player') }),
      /TIDE-681/
    );
  };
  expectPrivateOpening(firstBook);
  assert.ok(loadedStoryModules.has('engine'));
  assert.equal(firstBook.seed.reference, '她');
  assert.equal(firstBook.background, '');
  assert.equal(
    firstBook.frames['place:' + firstBook.location + '@' + firstBook.book.startTime],
    '/art/twilight.png'
  );
  assert.ok(['老礼堂', '东侧门厅', '斜坡上的菜场'].every((place) => firstBook.places.includes(place)));
  assert.ok(!firstBook.places.some((place) => place.includes('老礼堂 东侧门厅')));
  await click('故事菜单');
  await click('隐藏文字看画面');
  assert.equal(await free().isVisible(), false);
  await click('恢复阅读');
  await free().fill('H');
  await free().press('h');
  assert.equal(await free().inputValue(), 'Hh');
  await free().fill('');
  const onStage = page.locator('.story-stage .hero img');
  assert.equal(await onStage.getAttribute('src'), '/art/artist-glad.png');
  await click('画室');
  const expression = page.getByLabel('随剧情切换表情');
  await click('绘图设置');
  await click('绘图模型');
  const artService = dialog('设置').getByLabel('服务', { exact: true });
  assert.equal(await artService.inputValue(), 'aimon');
  assert.equal(await artService.locator('option[value=local]').count(), 0);
  assert.match(await dialog('设置').innerText(), /gpt-image/);
  assert.equal(await dialog('设置').locator('input[type=password]').count(), 0);
  await click('保存');
  const guide = page.getByLabel('这次参考常驻立绘');
  assert.equal(await guide.count(), 0);
  await expression.selectOption('shy');
  assert.ok(!(await guide.isChecked()));
  await guide.check();
  await click('发图生成角色立绘');
  await idle();
  await page.locator('.easel img[src^="data:image/"]').waitFor();
  assert.ok(await guide.isChecked());
  await guide.uncheck();
  await click('生成角色立绘');
  await idle();
  assert.deepEqual(sketches, [true, false]);
  await guide.check();
  await expression.selectOption('glad');
  assert.ok(await guide.isChecked());
  await page.getByLabel('本地图片').setInputFiles(path.resolve('public/art/artist.png'));
  await page.locator('.easel img[src^="data:image/"]').waitFor();
  await click('采用「开心」立绘');
  await idle();
  await page.locator('.story-stage .hero img[src^="data:image/"]').waitFor();
  assert.ok((await db())[0].faces.glad.startsWith('data:image/png;'));
  await click('画室');
  await expression.selectOption('glad');
  await click('移除');
  await click('使用常驻立绘');
  await idle();
  await page.locator('.story-stage .hero img[src="/art/artist.png"]').waitFor();
  await click('画室');
  const todayOnly = page.getByLabel(/只在第 1 日换装/);
  await todayOnly.check();
  assert.equal(await page.getByRole('button', { name: '采用当日造型' }).isDisabled(), true);
  assert.equal(await guide.isChecked(), false);
  await guide.check();
  await todayOnly.uncheck();
  assert.equal(await guide.count(), 0);
  await todayOnly.check();
  assert.equal(await guide.isChecked(), false);
  await page.getByLabel('本地图片').setInputFiles(path.resolve('public/art/artist-shy.png'));
  await page.locator('.easel img[src^="data:image/"]').waitFor();
  await click('采用当日造型');
  await idle();
  const dressed = (await db())[0];
  assert.ok(dressed.frames['outfit:1'].startsWith('data:image/png;'));
  assert.equal(dressed.portrait, '/art/artist.png');
  assert.equal(await onStage.getAttribute('src'), dressed.frames['outfit:1']);
  await click('画室');
  assert.equal(await todayOnly.isChecked(), true);
  await expression.selectOption('shy');
  const dayGuide = page.getByLabel('这次参考当日造型');
  assert.equal(await dayGuide.isChecked(), false);
  await dayGuide.check();
  await expression.selectOption('');
  assert.equal(await guide.isChecked(), false);
  await click('移除');
  await click('移除当日造型');
  await idle();
  assert.equal((await db())[0].frames['outfit:1'], undefined);
  await page.locator('.story-stage .hero img[src="/art/artist.png"]').waitFor();
  await screenshot('reader');
  await fits();
  await click('探索');
  await click('设定');
  const changes = page.getByRole('region', { name: '现场变化' });
  await changes.locator('summary').first().click();
  assert.match(await changes.locator('p').first().innerText(), /她拿脚尖捎住凳腿/);
  await close();
  const stageAligned = async () =>
    assert.equal(
      await page.locator('main.reader').evaluate((el) => {
        el.scrollLeft = 225;
        return el.scrollLeft === 0 && el.querySelector('.reader-head').getBoundingClientRect().left >= 0;
      }),
      true
    );
  await stageAligned();
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot('mreader');
  await fits();
  await stageAligned();
  // Use Chromium's actual touch hit testing rather than calling React.
  const touches = await ctx.newCDPSession(page);
  const gesture = (type, x) =>
    touches.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 220 }] });
  const stage = page.locator('.story-stage');
  const offset = () => stage.evaluate((el) => el.style.getPropertyValue('--x'));
  assert.equal(await offset(), '');
  const atRest = requested.length;
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await gesture('touchStart', 192);
  await gesture('touchMove', 229);
  await gesture('touchMove', 266);
  await page.locator('.story-stage[data-dragging]').waitFor();
  assert.ok(Number(await offset()) > 0);
  await gesture('touchEnd');
  assert.equal(await offset(), '');
  assert.equal(await dialog('林雾').count(), 0);
  await page.touchscreen.tap(192, 220);
  await dialog('林雾').waitFor();
  await close();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await touches.detach();
  assert.equal(requested.length, atRest);
  assert.equal((await db()).length, 1);
  const before = (await db())[0];
  assert.equal(before.revision, 5); // opening, two expression edits and two outfit edits
  assert.equal(before.turns.length, 1);
  const guideStart = requested.length;
  await click('道具卡');
  const fieldGuide = dialog('世界手册');
  await fieldGuide.locator('.relic-strip button').nth(1).click();
  await fieldGuide.locator('.lead-action').click();
  assert.equal(await page.getByLabel('我想这样做').inputValue(), '我想去借木画板2');
  await page.keyboard.press('Escape');
  await close();
  assert.equal(requested.length, guideStart);
  assert.deepEqual((await db())[0], before);
  assert.equal(before.seed.player, '夏初');
  assert.equal(before.book.interests, '下雨天喜欢和邻居比跳格子。');
  await click('手账');
  await click('我的手记');
  await page.locator('.index').filter({ hasText: 'TIDE-681' }).waitFor();
  const note = '只有玩家能看到的 MINK-719-X';
  await page.getByLabel('只给自己看的话').fill(note);
  await click('记一笔');
  await idle();
  await page.locator('.index').filter({ hasText: 'MINK' }).waitFor();
  await screenshot('journal-phone');
  await close();
  const afterNote = (await db())[0];
  assert.ok(afterNote.episodes.some((e) => e.owner === 'player' && e.body === note));
  mode = 'block';
  await free().fill('周六去看戏');
  const beforeSend = requested.length;
  const sent = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().endsWith('/chat/completions')
  );
  await free().press('Enter');
  await sent;
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  assert.equal(requested.length, beforeSend + 1);
  assert.deepEqual((await db())[0], afterNote);
  await page.locator('.recap summary').click();
  const recap = page.getByRole('region', { name: '最近的场景' });
  assert.match(await recap.innerText(), /板凳/);
  assert.ok(!(await recap.innerText()).includes(note));
  assert.equal(requested.length, beforeSend + 1);
  await page.getByRole('timer').waitFor();
  await screenshot('recap');
  await click('取消生成');
  release();
  await idle();
  assert.equal(await free().inputValue(), '周六去看戏');
  assert.deepEqual((await db())[0], afterNote);
  mode = 'fail';
  await click('发送');
  await dialog('这一步没完成').waitFor();
  await dialog('这一步没完成').getByText('重试这一步').waitFor();
  const failedRequests = requested.length;
  await click('重试这一步');
  await dialog('这一步没完成').waitFor();
  assert.equal(requested.length, failedRequests + 1);
  await click('返回');
  assert.equal(await free().inputValue(), '周六去看戏');
  assert.deepEqual((await db())[0], afterNote);
  mode = 'ok';
  const toggleHints = async () => {
    await click('故事菜单');
    await click('设置');
    await click('阅读');
    await page.getByLabel('自动生成回应选项').click();
    await click('保存');
    await dialog('设置').waitFor({ state: 'hidden' });
    await close();
  };
  await toggleHints();
  const beforeHint = requested.filter((x) => x.name === 'options').length;
  mode = 'fail';
  await click('发送');
  await dialog('这一步没完成').waitFor();
  assert.deepEqual((await db())[0], afterNote);
  mode = 'ok';
  await click('重试这一步');
  await page.getByText('试试', { exact: true }).waitFor();
  await screenshot('reader-post');
  const committed = (await db())[0];
  assert.equal(await free().inputValue(), '');
  assert.equal(committed.revision, afterNote.revision + 1);
  assert.equal(committed.threads[0].text, '周六去看戏');
  assert.equal(committed.items.length, 1);
  assert.deepEqual(committed.turns.at(-1).scene.options, []);
  assert.equal(requested.filter((x) => x.name === 'options').length, beforeHint);
  await click('换个选择');
  await dialog('如果当时…').getByText('当时我的选择').click();
  await click('改一改这句话');
  assert.equal(await page.getByLabel('换一句话或一个动作').inputValue(), committed.turns.at(-1).text);
  assert.equal(requested.filter((x) => x.name === 'options').length, beforeHint);
  await click('生成其他回应');
  // The prior scene may already offer the same options. Wait until the
  // suggestion request has finished and the editor is interactive again.
  await idle();
  await dialog('如果当时…').getByRole('button', { name: '等谢幕' }).waitFor();
  const advice = requested.filter((x) => x.name === 'options');
  assert.equal(advice.length, beforeHint + 1);
  assert.doesNotMatch(JSON.stringify(advice.at(-1)), /周六去看戏/);
  assert.equal(await page.getByLabel('换一句话或一个动作').inputValue(), committed.turns.at(-1).text);
  await page.getByLabel('换个地方').selectOption({ index: 1 });
  await page.getByLabel(/后 · 可留白/).focus();
  await page.keyboard.press('Escape');
  await dialog('如果当时…').waitFor({ state: 'hidden' });
  assert.deepEqual((await db())[0], committed);
  await click('关键回忆');
  await click('所有共同场景');
  await click('如果当时…');
  await page.getByLabel('换一句话或一个动作').fill('如果我没答应呢？');
  await screenshot('alternative');
  await page.keyboard.press('Escape');
  await close();
  assert.deepEqual((await db())[0], committed);
  await free().fill('这一句我还没写完');
  await click('故事菜单');
  await click('给我一点灵感');
  await page.locator('.suggest button').first().waitFor();
  assert.equal(await free().inputValue(), '这一句我还没写完');
  assert.equal(requested.filter((x) => x.name === 'options').length, beforeHint + 2);
  assert.deepEqual((await db())[0], committed);
  await free().fill('');
  await toggleHints();
  await click('探索');
  const locations = page.locator('.location-list');
  assert.ok((await locations.innerText()).includes('斜坡上的菜场'));
  await locations.locator('summary').first().click();
  assert.ok((await locations.locator('.visit p').first().innerText()).includes('周六去看戏'));
  assert.ok(!(await locations.innerText()).includes(note));
  await page.getByLabel('抵达时想说的话或动作').fill('举起手电筒照照门牌。');
  await screenshot('places-mobile');
  assert.ok(await locations.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await click('约定');
  await click('取消约定');
  await idle();
  await close();
  await page.reload();
  await click(/继续故事/);
  await free().waitFor();
  assert.equal((await db())[0].threads[0].state, 'cancelled');
  const second = await ctx.newPage();
  init(second);
  await second.goto(origin);
  await click(/继续故事/, second);
  await free(second).waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  const advance = async (day) => {
    await click('下一天');
    const where = page.getByLabel('明天从哪里开始');
    await where.waitFor();
    if (day === 2) {
      assert.equal(await where.inputValue(), '');
      await screenshot('next-day');
    }
    const explicit = day === 3 ? await where.selectOption({ index: 1 }) : undefined;
    await click('去下一天');
    await idle();
    await readDay(day);
    const saved = (await db())[0];
    if (explicit) assert.equal(saved.location, explicit[0]);
    if (day === 2) assert.notEqual(saved.location, before.location);
  };
  mode = 'slow-hints';
  const slowOption = page.waitForRequest(
    (req) =>
      req.method() === 'POST' &&
      req.url().endsWith('/chat/completions') &&
      req.postDataJSON().response_format?.json_schema?.name === 'options'
  );
  await advance(2);
  await slowOption;
  await page.locator('.hint-pending').waitFor();
  await free().fill('等不等选项都可以回复。');
  assert.equal(await free().inputValue(), '等不等选项都可以回复。');
  assert.deepEqual((await db())[0].turns.at(-1).scene.options, []);
  await free().fill('');
  await waitForRequest('reflect');
  await click('手账', second);
  await click('我的手记', second);
  await second.getByLabel('只给自己看的话').fill('另一个标签页');
  await click('记一笔', second);
  const alert = second.getByRole('alert');
  await alert.waitFor();
  assert.match(await alert.innerText(), /存档已在其他地方/);
  await second.close();
  assert.equal((await db())[0].day, 2);
  await click('手账');
  await click('共同记忆');
  await page.locator('.index').filter({ hasText: '日记索引' }).first().click();
  assert.match(await page.locator('.original').innerText(), /周六去看戏/);
  await screenshot('memories');
  await close();
  await advance(3);
  release();
  await page.locator('.hint-pending').waitFor({ state: 'hidden' });
  const dayThree = (await db())[0];
  assert.equal(dayThree.day, 3);
  assert.deepEqual(dayThree.turns.at(-2).scene.options, []);
  assert.ok(!JSON.stringify(dayThree).includes('迟来的选项'));
  assert.ok(dayThree.turns.at(-1).scene.options.length);
  for (let i = 4; i <= 7; i++) await advance(i);
  await click('收束本章');
  await click('写下结局');
  await b('开启下一章').waitFor();
  const place = await page.getByLabel('新章起点').selectOption({ index: 1 });
  await screenshot('end');
  assert.equal((await db())[0].chapters.length, 1);
  await click('开启下一章');
  await idle();
  await readDay(8);
  assert.equal((await db())[0].location, place[0]);
  await click('故事菜单');
  await click('从这里创建分支');
  await idle();
  assert.equal((await db()).length, 2);
  await click('故事菜单');
  await click('打开书架');
  await dialog('我的书架').waitFor();
  await screenshot('library');
  await page.locator('.book-row').first().getByRole('button', { name: '删除' }).click();
  await click('确认删除');
  await idle();
  assert.equal((await db()).length, 1);
  assert.equal((await db())[0].id, before.id);
  const downloadEvent = page.waitForEvent('download');
  await click('备份');
  await click('下载完整存档');
  const file = await (await downloadEvent).path();
  await idle();
  const prior = requested.length;
  await page.getByLabel('存档备份文件').setInputFiles(file);
  await idle();
  await readDay(8);
  const restored = await db();
  assert.equal(restored.length, 2);
  assert.equal(restored.find((s) => s.id !== before.id).parent, before.id);
  assert.equal(requested.length, prior);
  assert.equal(restored[0].turns.length, restored[1].turns.length);
  for (const saved of restored) {
    expectPrivateOpening(saved);
    assert.ok(saved.episodes.some((e) => e.owner === 'player' && e.body === note));
  }
  await click('手账');
  await b('从这里分支').first().click();
  await screenshot('before-fork');
  await click('从这一幕继续');
  await idle();
  await readDay(1);
  const branched = await db();
  assert.equal(branched.length, 3);
  const prefix = branched.find((x) => x.day === 1);
  assert.equal(prefix.seed.reference, '她');
  assert.equal(prefix.turns.length, 1);
  assert.equal(prefix.items.length, 0);
  assert.equal(prefix.chapters.length, 0);
  assert.equal(prefix.threads.length, 0);
  expectPrivateOpening(prefix);
  assert.ok(prefix.episodes.some((e) => e.owner === 'player' && e.body === note));
  assert.equal(requested.length, prior);
  await click('故事菜单');
  await click('打开书架');
  await page.locator('.book-row').filter({ hasText: 'DAY 08' }).first().locator('.volume').click();
  await readDay(8);
  assert.ok(!JSON.stringify(requested).includes('MINK'));
  assert.deepEqual(disclosedOpening, []);
  await click('故事菜单');
  await click('打开书架');
  await click('翻开实玩存档');
  await idle();
  await dialog('逐幕回看').waitFor();
  assert.equal(await page.getByLabel('跳到某一天').inputValue(), '1');
  assert.ok(await b('上一幕').isDisabled());
  await click('下一幕');
  await screenshot('sample');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await b('上一幕').isDisabled());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('跳到某一天').selectOption('7');
  await screenshot('sample-mobile');
  await page.keyboard.press('Escape');
  await dialog('我的书架').waitFor();
  assert.equal((await db()).length, 3);
  await click('翻开另一次栖云实玩');
  await idle();
  await dialog('逐幕回看').waitFor();
  assert.match(await dialog('逐幕回看').innerText(), /41/);
  await click('返回书架');
  await click('沿用「灯装在哪一边」的设定重开');
  await idle();
  await click('人物');
  assert.equal(await (await custom('角色名字')).inputValue(), '迟棠');
  assert.ok(await page.getByLabel('沿用同名地点的背景画').isChecked());
  assert.equal((await db()).length, 3);
  await click('标题页');
  await click('我的书架');
  await page.locator('.examples').scrollIntoViewIfNeeded();
  await screenshot('example-shelf');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page
    .locator('.book-row')
    .filter({ hasText: 'DAY 08' })
    .first()
    .getByRole('button', { name: '逐幕回看' })
    .click();
  await click('下一幕');
  await click('从这里续写');
  await idle();
  await readDay(1);
  assert.equal((await db()).length, 4);
  assert.ok((await db()).some((s) => s.turns.length === 2));
  assert.equal(requested.length, prior);
  await page.reload();
  await click('我的书架');
  await dialog('我的书架').waitFor();
  assert.equal(await page.locator('.draft-row').count(), 0);
  await close();
  await click('新的故事');
  await click('人物');
  await (await custom('角色名字')).fill('合欢');
  await click('立绘与背景');
  await click('生成角色立绘');
  await idle();
  await page.locator('.easel img[src^="data:image/"]').waitFor();
  await draftSaved();
  const generatedCount = sketches.length;
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot('draft-shelf-cover');
  await click('我的书架');
  await click('继续创作「合欢」');
  await page.getByText('草稿已恢复').waitFor();
  await fits();
  await click(/立绘与背景/);
  await page.locator('.easel img[src^="data:image/"]').waitFor();
  assert.equal(sketches.length, generatedCount);
  assert.equal(await page.locator('img[alt="当前立绘"]').count(), 0);
  await click('采用这张角色立绘');
  await idle();
  await draftSaved();
  // A white-ground portrait should look the same in a draft as on stage.
  const whitePortrait = JSON.parse(readFileSync('docs/playthrough/monster.afterseven.json', 'utf8')).portrait;
  await click(/立绘与背景/);
  await page.getByLabel('本地图片').setInputFiles({
    name: 'portrait.webp',
    mimeType: 'image/webp',
    buffer: Buffer.from(whitePortrait.split(',')[1], 'base64'),
  });
  await page.locator('.easel img[src^="data:image/webp"]').waitFor();
  await click('采用这张角色立绘');
  await idle();
  await draftSaved();
  const paperPreview = (tab) => tab.locator('.preview-photo img[style*="blob:"]');
  await paperPreview(page).waitFor();
  assert.equal(await paperPreview(page).evaluate((img) => getComputedStyle(img).maskSize), 'cover');
  await fits();
  await screenshot('draft-cutout-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.equal(await paperPreview(page).evaluate((img) => getComputedStyle(img).maskSize), 'contain');
  await screenshot('draft-cutout');
  await togglePaper();
  assert.equal(
    await page.locator('.preview-photo img').evaluate((img) => getComputedStyle(img).maskImage),
    'none'
  );
  await togglePaper();
  await page.setViewportSize({ width: 390, height: 844 });
  const parallel = await ctx.newPage();
  await parallel.goto(origin);
  await click('我的书架', parallel);
  await click('继续创作「合欢」', parallel);
  await paperPreview(parallel).waitFor();
  assert.equal(await paperPreview(parallel).getAttribute('src'), whitePortrait);
  await click('我');
  await (await custom('你的称呼')).fill('白山');
  await draftSaved();
  await click('我', parallel);
  await (await custom('你的称呼', parallel)).fill('另一个玩家');
  await parallel.getByText(/草稿未保存/).waitFor();
  await click('标题页', parallel);
  await click('放弃未保存的改动', parallel);
  await parallel.close();
  await page.reload();
  await click('我的书架');
  await page.locator('.draft-row').waitFor();
  await screenshot('draft-shelf');
  await click('继续创作「合欢」');
  await click('我');
  assert.equal(await (await custom('你的称呼')).inputValue(), '白山');
  await click('标题页');
  await click('我的书架');
  await click('删除草稿「合欢」');
  await click('删除草稿');
  await idle();
  assert.equal(await page.locator('.draft-row').count(), 0);
  assert.equal((await db()).length, 4);
  const callsBeforeImport = requested.length;
  await page.getByLabel('存档备份文件').setInputFiles(path.resolve('tests/data/actor-day8.json'));
  await idle();
  await readDay(8);
  await click('手账');
  await click('我的手记');
  const solo = page.locator('.index').filter({ hasText: '信封被妥帖塞进租约夹层' });
  await solo.click();
  const episode = async () =>
    (await db())
      .find((s) => s.book.name === '江满')
      .episodes.find((e) => e.title.includes('信封被妥帖塞进租约夹层'));
  await click('停用独行回忆');
  await idle();
  assert.ok((await episode()).suppressed);
  await close();
  await click('手账');
  await click('我的手记');
  assert.match(await solo.innerText(), /已停用/);
  await solo.click();
  await click('恢复独行回忆');
  await idle();
  assert.equal((await episode()).suppressed, false);
  assert.equal(requested.length, callsBeforeImport);
  await close();
  await page.goto(origin + '/?read=monster');
  await dialog('逐幕回看').waitFor();
  await page.getByLabel('跳到某一天').selectOption('4');
  for (let i = 0; i < 3; i++) await click('下一幕');
  await click('从这里续写');
  await idle();
  await readDay(4);
  await click('探索');
  await click('设定');
  const progress = page.getByRole('group', { name: '愿望相关原文' });
  await progress.locator('summary').last().click();
  assert.match(await progress.locator('details[open] p').innerText(), /第3日.*芋泥大王/);
  await fits();
  await screenshot('wish-source');
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await screenshot('wish-source-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  await close();
  await click('手账');
  const lastLog = page.locator('.log').last();
  await lastLog.getByRole('button', { name: /查看关联原文/ }).click();
  assert.match(await lastLog.locator('.past-sources').innerText(), /糯米炮，我爸给起的名/);
  await fits();
  await screenshot('rewind-sources');
  await click('共同记忆');
  const filter = page.getByLabel(/只看本幕调取的/);
  await filter.check();
  const sources = page.locator('.entry .index');
  assert.equal(await sources.count(), 1);
  await sources.first().click();
  assert.match(await page.locator('.original').innerText(), /糯米炮，我爸给起的名/);
  await screenshot('source-link');
  await page.getByLabel('只看整日索引和前篇').check();
  assert.ok(!(await filter.isChecked()));
  assert.ok((await sources.count()) >= 3);
  await close();
  await page.goto(origin + '/?read=cinema&scene=12');
  await dialog('逐幕回看').waitFor();
  await click('从这里续写');
  await idle();
  await readDay(5);
  await click('手账');
  await click('角色私记');
  const diaryQuote = page.getByText('写这篇之前说过的话', { exact: true });
  assert.equal(await diaryQuote.count(), 0);
  await click('进入幕后');
  const fourth = page.locator('.entry .index').filter({ hasText: /第 04 日/ });
  await fourth.click();
  await diaryQuote.click();
  assert.match(await page.locator('.entry details[open]').innerText(), /先敲两下你那扇小窗/);
  await fits();
  await screenshot('diary-source');
  await close();
  await click('故事菜单');
  await click('打开书架');
  await dialog('我的书架').waitFor();
  await page.getByLabel('存档备份文件').setInputFiles(path.resolve('tests/data/cinema-day8.json'));
  await idle();
  await readDay(8);
  await click('探索');
  await click('约定');
  const purchase = page.locator('.entry').filter({ hasText: '我替咱俩买票。' });
  await purchase.locator('summary').click();
  assert.match(await purchase.innerText(), /付清票钱/);
  await fits();
  await screenshot('promise-source');
  await purchase.getByRole('button', { name: '恢复有效' }).click();
  await idle();
  assert.equal(await purchase.locator('summary').count(), 0);
  await close();
  await page.reload();
  await click(/继续故事/);
  await free().waitFor();
  await click('探索');
  await click('约定');
  assert.equal(await purchase.getByRole('button', { name: '取消约定' }).count(), 1);
  assert.equal(requested.length, callsBeforeImport);
  await readingChecks({ page, origin, click, free, screenshot, dialog });
  const { artworkChecks } = await import('./artwork.mjs');
  await artworkChecks({ page, origin, click, free, idle, dialog, screenshot, db });
  await page.goto(origin);
  await click('新的故事');
  const noTyping = async () =>
    assert.equal(await page.locator('.editor input:not([type="checkbox"]), .editor textarea').count(), 0);
  const beforeChoices = requested.length;
  await noTyping();
  await page.setViewportSize({ width: 1440, height: 900 });
  await screenshot('choices-1440');
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot('choices-390');
  await click('奇幻异界');
  await click('多年好友');
  await click('独立接委托');
  await click('慢热心动');
  await click('人物');
  await noTyping();
  await click('有点慢热');
  await click('嘴硬心软');
  await click('有点慢热');
  assert.equal(await b('嘴硬心软').getAttribute('aria-pressed'), 'true');
  assert.equal(await b('有点慢热').getAttribute('aria-pressed'), 'false');
  await click('更多身份与年龄');
  await click('骑士');
  await click('25 岁');
  assert.equal(await b('骑士').getAttribute('aria-pressed'), 'true');
  await noTyping();
  await click('世界');
  await noTyping();
  const placeOptions = (label) => page.getByRole('group', { name: label, exact: true });
  await click('旅人酒馆', placeOptions('开场地点'));
  await click('魔法书铺', placeOptions('其他地点'));
  await click('城门集市', placeOptions('其他地点'));
  await click('我');
  await noTyping();
  await click('小夏');
  await click('其实很怕高');
  await click('相遇');
  await noTyping();
  assert.equal(await b('独立接委托').getAttribute('aria-pressed'), 'true');
  await click('海边小城');
  await click('人物');
  await noTyping();
  assert.equal(await b('骑士').getAttribute('aria-pressed'), 'true');
  assert.equal(await b('25 岁').getAttribute('aria-pressed'), 'true');
  await click('相遇');
  await click('移除自定义角色自己的愿望');
  await noTyping();
  await click('奇幻异界');
  await click('独立接委托');
  assert.equal(requested.length, beforeChoices);
  await screenshot('choices-selected');
  await click('生成设定');
  await page.locator('.book-intro').waitFor();
  await noTyping();
  await screenshot('book-intro');
  const worldInput = JSON.parse(
    requested.slice(beforeChoices).find((x) => x.name === 'world').payload.messages[1].content
  ).创作约束;
  assert.equal(worldInput.player, '小夏');
  assert.match(worldInput.desire, /师父/);
  assert.equal(worldInput.job, '骑士，25 岁');
  assert.doesNotMatch(JSON.stringify(worldInput), /其实很怕高/);
  serial = 0;
  await click('进入第一天');
  await free().waitFor();
  const fromTags = (await db()).find((x) => x.seed.player === '小夏');
  assert.ok(fromTags.episodes.some((e) => e.owner === 'player' && e.body === '其实很怕高'));
  assert.equal(fromTags.book.goal, worldInput.desire);
  assert.equal(fromTags.location, '旅人酒馆');
  assert.ok(fromTags.places.includes('魔法书铺') && fromTags.places.includes('城门集市'));
  assert.doesNotMatch(JSON.stringify(requested.slice(beforeChoices)), /其实很怕高/);
  await free().fill('这句话还没写完');
  await click('更多行动');
  await click(/^静静相伴/);
  await idle();
  await page.locator('.reading h2').getByText('试试').waitFor();
  assert.equal(await free().inputValue(), '这句话还没写完');
  await click('下一天');
  await click('去下一天');
  await readDay(2);
  assert.equal(await free().inputValue(), '');
  await click('关键回忆');
  await click('所有共同场景');
  await b('如果当时…').last().click();
  await page.getByLabel('换一句话或一个动作').fill('今天我想去看看风向。');
  await click('试试这个选择');
  await idle();
  const paths = await db();
  const fork = paths.find((f) => f.parent === fromTags.id);
  assert.equal(fork.turns.at(-1).text, '今天我想去看看风向。');
  assert.equal(fork.turns.at(-2).id, paths.find((f) => f.id === fromTags.id).turns.at(-2).id);
  await click('故事菜单');
  await click('对照两条故事线');
  await page.locator('.compare-lines').getByText('今天我想去看看风向。').waitFor();
  await click('回到原线');
  await idle();
  await click('故事菜单');
  assert.equal(await b('对照两条故事线').count(), 0);
  await close();
  assert.deepEqual(errors, []);
  console.log(
    'Passed browser flow: new book, mobile reader, private note, double submit, abort, 503, optional hints, draft retention, reload, conflicting tabs, recall, week one, day eight, fork, delete, backup and restore.'
  );
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-800));
  await screenshot('browser-error');
  throw e;
} finally {
  release?.();
  await browser.close();
}
