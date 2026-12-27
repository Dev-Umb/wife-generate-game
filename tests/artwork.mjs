import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** The only portrait in this test is an example bundled with the game.
 * Hold the fifth response until the player cancels it. */
export async function artworkChecks({ page, origin, click, free, idle, dialog, screenshot, db }) {
  const book = JSON.parse(readFileSync('docs/playthrough/cinema.afterseven.json', 'utf8'));
  const portrait = (emotion) =>
    readFileSync('public/art/artist' + (emotion ? '-' + emotion : '') + '.png').toString('base64');
  book.portrait = 'data:image/png;base64,' + portrait('');
  book.faces = {};
  const url = '**/assets/cinema.afterseven-*.json',
    gateway = '**/__after-seven/aimon';
  const sent = [];
  // Several forks of this chapter can coexist in the same library.
  const savedFaces = () =>
    page.evaluate(
      async () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('AfterSevenLibrary');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const connection = req.result;
            const query = connection.transaction('books').objectStore('books').getAll();
            query.onsuccess = () => {
              const latest = query.result.sort((a, b) => b.updated - a.updated)[0];
              resolve(
                Object.keys(latest.faces)
                  .filter((k) => latest.faces[k]?.startsWith('data:image/'))
                  .sort()
              );
              connection.close();
            };
            query.onerror = () => reject(query.error);
          };
        })
    );
  let release;
  await page.route(url, (r) => r.fulfill({ json: book }));
  await page.route(gateway, async (route) => {
    const payload = route.request().postDataJSON();
    assert.equal(payload.model, 'gpt-image');
    assert.equal(payload.kind, 'art');
    assert.ok(payload.reference === book.portrait);
    const name = payload.prompt.match(/此刻的神情是「(.+?)」/u)?.[1];
    sent.push(name);
    if (sent.length === 3) return route.fulfill({ status: 503, json: {} });
    if (sent.length === 5)
      await new Promise((done) => {
        release = done;
      });
    const emotion = { 平静: '', 开心: 'glad', 沉思: 'pensive', 惊讶: 'surprised', 坚定: 'firm', 害羞: 'shy' }[
      name
    ];
    return route.fulfill({ json: { result: portrait(emotion) } }).catch(() => {});
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/?read=cinema&scene=20');
  await dialog('逐幕回看').waitFor();
  await click('从这里续写');
  await free().waitFor();
  await click('画室');
  await click('生成缺少的表情');
  const batch = dialog('常驻表情');
  const consent = batch.getByLabel('同意发送常驻立绘');
  assert.equal(await consent.isChecked(), false);
  const start = batch.getByRole('button', { name: '确认生成 6 张' });
  assert.ok(await start.isDisabled());
  assert.equal(sent.length, 0);
  assert.match(await batch.innerText(), /平静、开心、沉思、惊讶、坚定、害羞/);
  await screenshot('confirm-1440');
  await consent.check();
  await start.click();
  await batch.getByRole('alert').waitFor();
  assert.deepEqual(sent, ['平静', '开心', '沉思']);
  assert.equal(await batch.getByRole('button', { name: /^采用「/ }).count(), 2);
  await click('采用「开心」', batch);
  await idle();
  assert.deepEqual(await savedFaces(), ['glad']);
  await click('继续生成 4 张', batch);
  await dialog('故事正在继续').getByText(/惊讶/).waitFor();
  for (let i = 0; i < 50 && !release; i++) await page.waitForTimeout(50);
  assert.ok(release);
  await click('取消生成');
  release();
  await idle();
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot('batch-390');
  assert.equal(sent.length, 5);
  await click('继续生成 3 张', batch);
  await idle();
  assert.deepEqual(sent, ['平静', '开心', '沉思', '沉思', '惊讶', '惊讶', '坚定', '害羞']);
  await click('重画「坚定」', batch);
  await idle();
  assert.deepEqual(sent.slice(8), ['坚定']);
  await click('采用「坚定」', batch);
  await idle();
  assert.deepEqual(await savedFaces(), ['firm', 'glad']);
  await page.setViewportSize({ width: 1440, height: 900 });
  await batch
    .locator('img')
    .last()
    .evaluate((i) => i.decode());
  await batch.locator('.panel-content').evaluate((e) => (e.scrollTop = 0));
  await screenshot('batch-1440');
  await click('回到画室', batch);
  await page.getByLabel('随剧情切换表情').selectOption('pensive');
  assert.ok((await page.locator('.easel img').first().getAttribute('src'))?.startsWith('data:image/'));
  await page.unroute(url);
  await page.unroute(gateway);
}
