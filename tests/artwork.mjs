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
  book.seed.style = '铅笔线稿';
  book.seed.playerLook = '左耳银圈，橄榄色夹克。';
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
  const prompt = dialog('画室').getByLabel('发给绘图模型的全部描述');
  assert.ok((await prompt.inputValue()).startsWith('铅笔线稿'));
  assert.doesNotMatch(await prompt.inputValue(), /橄榄色|赛璐璐/);
  await click('本幕插画');
  const appear = page.getByLabel(/让玩家也入镜/);
  assert.equal(await appear.isChecked(), false);
  assert.doesNotMatch(await prompt.inputValue(), /橄榄色/);
  await prompt.fill((await prompt.inputValue()) + '\n保留我画的门。');
  await appear.check();
  assert.match(await prompt.inputValue(), /左耳银圈/);
  assert.equal(await page.getByLabel('这次参考常驻立绘').isChecked(), false);
  assert.match(await dialog('画室').innerText(), /关闭画室前.*勾选状态/);
  await appear.uncheck();
  assert.doesNotMatch(await prompt.inputValue(), /左耳银圈/);
  assert.match(await prompt.inputValue(), /保留我画的门/);
  await click('角色立绘');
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
  const original = JSON.parse(readFileSync('docs/playthrough/monster.afterseven.json', 'utf8')).portrait;
  const upload = async (src) => {
    const mimeType = src.split(';')[0].slice(5);
    await page.getByLabel('本地图片').setInputFiles({
      name: 'portrait.' + mimeType.split('/')[1],
      mimeType,
      buffer: Buffer.from(src.split(',')[1], 'base64'),
    });
  };
  await upload(original);
  const masked = page.getByAltText('去底预览');
  await masked.waitFor();
  assert.match(await masked.evaluate((img) => getComputedStyle(img).maskImage), /blob:/);
  assert.ok((await masked.getAttribute('src')) === original);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await masked.scrollIntoViewIfNeeded();
    await screenshot('cutout-proof-' + width);
  }
  await upload(book.portrait);
  await page.getByText('原图透明 · 直接使用', { exact: true }).waitFor();
  assert.equal(await masked.count(), 0);
  await page.unroute(url);
  await page.unroute(gateway);
}
