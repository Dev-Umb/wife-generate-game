import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function readingChecks({ page, origin, click, free, screenshot, dialog }) {
  const novel = JSON.parse(readFileSync('docs/playthrough/cinema.afterseven.json', 'utf8'));
  const sample = novel.turns[19];
  const url = '**/assets/cinema.afterseven-*.json';
  await page.route(url, (route) => route.fulfill({ json: novel }));
  const tests = [
    [1440, 900],
    [390, 844],
  ];
  for (const [width, height] of tests) {
    await page.setViewportSize({ width, height });
    for (const count of [20, 80, 300]) {
      sample.text =
        '我在退潮前沿着石阶走到码头，回头看清了你留在招牌下的那一小串贝壳。'.repeat(12).slice(0, count - 2) +
        '到了';
      sample.scene.action = count === 20 ? '' : '她把杯子放在摊主擦得锃亮的玻璃台面，顺手替我取了双筷子。';
      sample.scene.line =
        count === 20
          ? '有点想你了。'
          : '我明明已经下班，还在想最后那卷该怎么接。回去路上看见有人坐在路边吃冰，才发现我也可以停下来，坐在这里和你一起吃完这碗红豆沙。这回算我请客吧。';
      if (count > 20) assert.equal(sample.scene.line.length, 70);
      sample.scene.options = [];
      await page.goto(origin + '/?read=cinema&scene=20');
      await dialog('逐幕回看').waitFor();
      await click('从这里续写');
      await free().waitFor();
      await page
        .locator('.reader .hero img')
        .first()
        .evaluate((img) => img.decode());
      await page
        .locator('.reader .land')
        .first()
        .evaluate((img) => img.decode());
      const p = page.locator('.reading .utterance');
      await p.filter({ hasText: /到了/ }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const spoken = page.locator('.reading .spoken').first();
      assert.ok((await spoken.textContent()).includes(sample.scene.line));
      await spoken.scrollIntoViewIfNeeded();
      const box = await spoken.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= height);
      assert.ok(
        await spoken.evaluate(
          (e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1
        )
      );
      await screenshot('reading-' + width + '-' + count);
      const metrics = await p.evaluate((e) => [e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight]);
      const more = page.getByRole('button', { name: '展开我的话' });
      if (metrics[3] > metrics[2] + 1) {
        await more.press('Enter');
        assert.equal(await p.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), true);
        await screenshot('unfolded-' + width + '-' + count);
        await page.getByRole('button', { name: '收起我的话' }).press('Space');
      }
      assert.equal(await p.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), true);
      assert.ok((await p.textContent()).includes(sample.text));
      const composer = await free().boundingBox();
      assert.ok(composer.y >= 0 && composer.y + composer.height <= height);
    }
  }
  // Exercise a shelf with legacy and time-specific paintings for the same place.
  novel.frames['place:夜市@清晨'] = '/art/twilight.png';
  novel.frames['place:夜市@夜晚'] = novel.frames['place:夜市'];
  for (const [width, height] of tests) {
    await page.setViewportSize({ width, height });
    for (const n of [22, 24]) {
      await page.goto(origin + '/?read=cinema&scene=' + n);
      await dialog('逐幕回看').waitFor();
      await page
        .locator('.replay .hero img')
        .first()
        .evaluate((img) => img.decode());
      const land = page.locator('.replay .land');
      await land.evaluate((img) => img.decode());
      assert.deepEqual(
        await land.evaluate((img) => [img.src.endsWith('twilight.png'), getComputedStyle(img).filter]),
        [n === 24, 'none']
      );
      await screenshot('place-' + width + '-' + n);
    }
  }
  sample.text = '林姐，你同意我把照片放在这里吗？';
  sample.scene.action = '林姐收起照相机。';
  sample.scene.guest = { name: '林姐', line: '我同意。只摆在糖水摊，别往外传。' };
  sample.scene.line = '那我去拿个相框。';
  for (const [width, height] of tests) {
    await page.setViewportSize({ width, height });
    await page.goto(origin + '/?read=cinema&scene=20');
    await dialog('逐幕回看').waitFor();
    const names = page.locator('.reading .prose .voice-name');
    assert.deepEqual(await names.allTextContents(), ['林姐', '许汐']);
    await click('从这里续写');
    await free().waitFor();
    await page.locator('.reading .prose').click();
    assert.deepEqual(await names.allTextContents(), ['林姐', '许汐']);
    const story = page.locator('.reading .prose');
    assert.match(
      (await story.textContent()).replace(/\s+/g, ''),
      /林姐收起照相机。林姐「我同意。只摆在糖水摊，别往外传。」许汐「那我去拿个相框。」/
    );
    await page
      .locator('.reader .hero img')
      .first()
      .evaluate((img) => img.decode());
    await screenshot('voices-' + width);
    await click('手账');
    await page.locator('.log').filter({ hasText: '林姐收起照相机' }).waitFor();
    const download = page.waitForEvent('download');
    await click('导出正文');
    const text = readFileSync(await (await download).path(), 'utf8');
    assert.match(text, /林姐收起照相机。\n林姐：我同意。只摆在糖水摊，别往外传。\n角色：那我去拿个相框。/);
  }
  await page.unroute(url);
  const original = JSON.parse(readFileSync('docs/playthrough/cinema.afterseven.json', 'utf8'));
  const pair = [original.turns[1], original.turns[28]];
  original.chapters[0].bond = {
    text: '从「' + pair[0].scene.line + '」到「' + pair[1].scene.line + '」',
    source: pair.map((t) => t.id),
  };
  await page.route(url, (route) => route.fulfill({ json: original }));
  for (const [width, height] of tests) {
    await page.setViewportSize({ width, height });
    await page.goto(origin + '/?read=cinema&scene=30');
    await dialog('逐幕回看').waitFor();
    await page.locator('.replay .epilogue').filter({ hasText: '我们之间' }).waitFor();
    await click('从这里续写');
    await page.locator('.coda .bond').waitFor();
    await page
      .locator('.reader .hero img')
      .first()
      .evaluate((img) => img.decode());
    await page.evaluate(() => document.fonts.ready);
    assert.match(await page.locator('.coda .bond').innerText(), /票你出.*走回去/s);
    assert.ok(await page.locator('.coda').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await screenshot('coda-' + width);
    const next = page.getByRole('button', { name: '开启下一章' });
    const bounds = await next.boundingBox();
    assert.ok(bounds.y + bounds.height <= height);
    await page.getByRole('region', { name: '本章尾声' }).press('End');
    await page.locator('.coda-story').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await screenshot('coda-end-' + width);
    assert.deepEqual(await next.boundingBox(), bounds);
  }
  await page.unroute(url);
}
