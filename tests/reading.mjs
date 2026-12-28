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
      if (count !== 80) await dialogueContrast(page);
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
  // Only the question and answer survive in this old branch. No new
  // thread or manual promise is required to show an accepted meeting.
  novel.turns[5].text = '许汐，明天晚上七点在影院见，好吗？';
  novel.turns[5].scene.line = '明晚七点，行。我跟小齐把麻将改到后天。';
  novel.threads = [];
  for (const [width, height] of tests) {
    await page.setViewportSize({ width, height });
    await page.goto(origin + '/?read=cinema&scene=6');
    await dialog('逐幕回看').waitFor();
    await click('从这里续写');
    await free().waitFor();
    await click('探索');
    await click('约定');
    const meeting = page.locator('.entry').filter({ hasText: '两人约好' });
    await meeting.locator('summary').click();
    assert.match(
      await meeting.innerText(),
      /第 3 日.*晚七点.*白帆影院门厅.*明天晚上七点在影院见.*麻将改到后天/s
    );
    assert.equal(await page.getByText('目前还没有约定。').count(), 0);
    await screenshot('calendar-' + width);

    await page.goto(origin + '/?read=fish&scene=19');
    await dialog('逐幕回看').waitFor();
    await click('从这里续写');
    await free().waitFor();
    await click('探索');
    await click('约定');
    const status = (words) => page.locator('.entry').filter({ hasText: words }).locator('small').innerText();
    assert.match(await status('换我唱'), /日期已过/);
    assert.match(await status('下次换我请'), /往期原话/);
    assert.match(await status('别告诉老孔'), /有效/);
    await screenshot('agreement-' + width);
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
  // When the comparison ends on the exact line we have just read,
  // both replay and live reading should show it only once by default.
  const final = original.turns[29];
  final.scene.line = '你以后收摊别躲在窗里等了，直接出来牵我。';
  original.chapters[0].bond = {
    text: '从「' + pair[0].scene.line + '」到「' + final.scene.line + '」',
    source: [pair[0].id, final.id],
  };
  await page.goto(origin + '/?read=cinema&scene=30');
  await dialog('逐幕回看').waitFor();
  for (const selector of ['.replay .prose', '.coda-story']) {
    if (selector === '.coda-story') await click('从这里续写');
    const region = page.locator(selector);
    const toggle = region.locator('.bond summary');
    await toggle.waitFor();
    assert.match(await toggle.innerText(), /我们之间.*01.*07/);
    assert.equal((await region.innerText()).split(final.scene.line).length, 2);
    await toggle.click();
    assert.ok((await region.innerText()).includes(original.chapters[0].bond.text));
    await toggle.click();
    assert.equal((await region.innerText()).split(final.scene.line).length, 2);
  }
  await page.unroute(url);
}
// Keep the real panel gradient but paint the scene solid white, the
// worst case for light dialogue. Sample its brightest visible row.
async function dialogueContrast(page) {
  const rows = await page.locator('.reading .prose').evaluate((el) => {
    const frame = el.getBoundingClientRect();
    return Array.from(el.querySelectorAll('.utterance, .action, .spoken')).flatMap((p) => {
      const b = p.getBoundingClientRect();
      const top = Math.ceil(Math.max(b.top, frame.top));
      if (top >= Math.min(b.bottom, frame.bottom)) return [];
      return [{ top, x: Math.ceil(b.left + 2), color: getComputedStyle(p).color, kind: p.className }];
    });
  });
  assert.ok(rows.some((r) => r.kind.includes('spoken')));
  const style = await page.addStyleTag({
    content:
      '.reader .story-stage {background:white!important; opacity:1!important; filter:none!important} .reader .story-stage > *, .reading .prose > *{visibility:hidden!important;}',
  });
  try {
    const data = await page.screenshot();
    const ratios = await page.evaluate(
      async ({ image, rows }) => {
        const img = new Image();
        img.src = image;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        function light(rgb) {
          const [r, g, b] = Array.from(rgb, (v) => v / 255).map((v) =>
            v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
          );
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }
        return rows.map(({ x, top, color, kind }) => {
          const fg = light(color.match(/\d+/g).map(Number));
          const bg = light(ctx.getImageData(x, top, 1, 1).data);
          return [kind, Number(((fg + 0.05) / (bg + 0.05)).toFixed(2))];
        });
      },
      { image: 'data:image/png;base64,' + data.toString('base64'), rows }
    );
    for (const [kind, ratio] of ratios) assert.ok(ratio >= 4.5, kind + ' contrast ' + ratio);
  } finally {
    await style.evaluate((el) => el.remove());
  }
}
