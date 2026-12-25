// Uses isolated, synthetic saves and local request interception only.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_BIN || undefined,
});
const origin = 'https://fixture.invalid';
const player = '我回来了';
const line = '窗边那盏小灯还亮着。';
const fallback = '(Connection Error...)';
const fakeKey = 'offline-fixture-only';
function save(mode) {
  const changed = mode === 'world';
  const memo = mode === 'different' ? '周五要一起去看画展' : '周五的画展已取消';
  const intro = changed ? '序章-码头' : '序章-车站';
  const chatHistory = [
    { id: 'prologue', sender: 'system', text: intro, timestamp: 1 },
    { id: 'm1', sender: 'waifu', text: '好久不见。', timestamp: 2 },
  ];
  if (mode === 'spoken')
    chatHistory.push(
      { id: 'm2', sender: 'user', text: memo, timestamp: 3 },
      { id: 'm3', sender: 'waifu', text: '知道了。', timestamp: 4 }
    );
  return {
    sessionId: 'demo',
    lastUpdated: 1,
    hasApiKey: true,
    userName: '阿澈',
    waifu: {
      name: '林雾',
      age: '25',
      job: '插画师',
      race: '人类',
      personality: '谨慎',
      backstory: '爱画夜景',
      appearance: '短发',
      secret: '未揭晓的秘密',
      hiddenSecrets: ['未公开线索'],
      initialScenario: intro,
      initialMemoryTitle: '初遇',
      initialAffection: 40,
      openingMessage: '好久不见。',
    },
    waifuImage: null,
    initialSceneImage: null,
    currentSceneVisual: changed ? '画廊' : '公寓',
    visualState: {
      waifuPose: 'sit',
      waifuClothing: 'sweater',
      userAction: 'idle',
      envAtmosphere: 'night',
    },
    affectionScore: 40,
    chatHistory,
    suggestedReplies: [],
    inventory: changed
      ? [{ id: 'ticket', name: '展览门票', description: '周五入场', imageUrl: '', obtainedAt: 1 }]
      : [],
    memories: [{ id: 'memo', title: '展览的安排', description: memo, timestamp: 1 }],
    unlockedSecrets: [],
    isSeparated: changed,
    hasContactInfo: changed,
    artStyle: 'Anime',
    playerPersona: '夜班编辑',
    isCustomCharacter: false,
  };
}
function response(parts) {
  return { candidates: [{ index: 0, content: { role: 'model', parts }, finishReason: 'STOP' }] };
}
async function run(mode) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5500);
  const requests = [],
    errors = [];
  let suggested = 0,
    sawLine = false;
  let release;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.text().includes('Error message:') || msg.text().includes('Early return:'))
      errors.push(msg.text());
  });
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ path: 'dist/classic.html' });
    if (url.origin === origin && /^\/assets\/[a-zA-Z0-9_-]+\.js$/.test(url.pathname))
      return route.fulfill({ path: 'dist' + url.pathname, contentType: 'text/javascript' });
    if (url.hostname !== 'generativelanguage.googleapis.com') return route.abort();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname.includes(':streamGenerateContent')) {
      requests.push(req.postDataJSON());
      if (mode === 'pending') await waiting;
      const parts =
        mode === 'tool' && requests.length === 1
          ? [{ functionCall: { name: 'updateAffection', args: { change: 2 } } }]
          : [{ text: line }];
      return route.fulfill({
        headers,
        contentType: 'text/event-stream',
        body: 'data: ' + JSON.stringify(response(parts)) + '\n\n',
      });
    }
    suggested++;
    if (mode === 'bad-suggestions') {
      await page.getByText(line, { exact: true }).waitFor({ state: 'attached' });
      sawLine = true;
      return route.fulfill({ headers, status: 503, json: { error: { message: 'fixture error' } } });
    }
    return route.fulfill({ headers, json: response([{ text: '["下次再聊","听听看","晚安"]' }]) });
  });
  await page.addInitScript(
    ({ session, key }) => {
      localStorage.setItem('WAIFU_GAME_HISTORY_LIST', JSON.stringify([session]));
      localStorage.setItem('WAIFU_GAME_ACTIVE_SESSION_ID', session.sessionId);
      localStorage.setItem('WAIFU_GAME_ACTIVE_PHASE', 'chat');
      if (key) sessionStorage.setItem('gemini_api_key', key);
    },
    { session: save(mode), key: mode === 'cold' ? '' : fakeKey }
  );
  try {
    await page.goto(origin);
    if (mode === 'cold') {
      await page.waitForTimeout(350);
      await page.getByText(/手动输入 Key/).click();
      await page.locator('input[type=password]').fill(fakeKey);
      await page.getByText('确认进入', { exact: true }).click();
    }
    const input = page.locator('input[type=text]');
    await input.fill(player);
    await input.press('Enter');
    let saved;
    if (mode === 'pending') {
      await page.waitForTimeout(1700);
      saved = await page.evaluate(
        () =>
          new Promise((ok, fail) => {
            const op = indexedDB.open('WaifuGameDB');
            op.onerror = () => fail(op.error);
            op.onsuccess = () => {
              const q = op.result.transaction('sessions').objectStore('sessions').get('demo');
              q.onsuccess = () => ok(q.result.chatHistory.at(-1));
              q.onerror = () => fail(q.error);
            };
          })
      );
      release();
    }
    if (mode === 'bad-suggestions') {
      await page.getByText(line, { exact: true }).waitFor({ state: 'attached' });
      await page.waitForTimeout(400);
    } else await page.getByText('下次再聊', { exact: true }).waitFor({ state: 'attached' });
    const result = {
      mode,
      requests: requests.length,
      suggested,
      errors,
      placeholder: saved?.text,
      sawBeforeFailure: sawLine,
      hasAnswer: !!(await page.getByText(line, { exact: true }).count()),
      hasError: !!(await page.getByText(fallback, { exact: true }).count()),
    };
    console.log(JSON.stringify(result));
    return { ...result, body: requests[0], second: requests[1] };
  } finally {
    release();
    await ctx.close();
  }
}
try {
  const [a, b, c, d, tool, failed, pending, cold] = await Promise.all(
    ['base', 'different', 'world', 'spoken', 'tool', 'bad-suggestions', 'pending', 'cold'].map(run)
  );
  assert.ok(a.hasAnswer && a.body && JSON.stringify(a.body).includes(player));
  assert.notDeepEqual(a.body, b.body);
  assert.notDeepEqual(a.body, c.body);
  assert.notDeepEqual(a.body, d.body);
  assert.ok(
    a.body.tools?.[0].functionDeclarations.length === 11 && JSON.stringify(a.body).includes('序章-车站')
  );
  assert.ok(JSON.stringify(c.body).includes('展览门票'));
  assert.ok(
    tool.requests === 2 && tool.hasAnswer && JSON.stringify(tool.second).includes('functionResponse')
  );
  assert.ok(failed.sawBeforeFailure && failed.hasAnswer && !failed.hasError);
  assert.equal(pending.placeholder, '好久不见。');
  assert.ok(cold.requests === 1 && cold.hasAnswer);
  for (const test of [a, b, c, d, tool, failed, pending, cold]) assert.deepEqual(test.errors, []);
  console.log('Passed all eight classic regression checks.');
} finally {
  await browser.close();
}
