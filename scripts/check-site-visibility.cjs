// Run against a dedicated, running CMS test instance with Playwright Core and Chromium.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

const origin = process.env.CMS_TEST_ORIGIN;
const username = process.env.CMS_ADMIN_USERNAME;
const password = process.env.CMS_ADMIN_PASSWORD;
const executablePath = process.env.CHROMIUM_PATH;
const shortWait = { timeout: 10000 };

async function main() {
  assert(
    origin && username && password && executablePath,
    'Set CMS_TEST_ORIGIN, CMS_ADMIN_USERNAME, CMS_ADMIN_PASSWORD and CHROMIUM_PATH.'
  );
  assert(
    ['127.0.0.1', 'localhost'].includes(new URL(origin).hostname),
    'Use a local test instance.'
  );
  const browser = await chromium.launch({ executablePath });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admin = await context.newPage();
    const errors = [];
    context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
    const publicSite = '/api/public/site';
    const adminSite = '/api/admin/site';
    const list = await context.request.get(origin + publicSite);
    assert(list.ok());
    const records = await list.json();
    assert(
      records.some((row) => row.key === 'home-hero'),
      'The test database must contain the site seeds.'
    );

    await admin.goto(origin + '/admin/#articles');
    await admin.locator('#login-username').fill(username);
    await admin.locator('#login-password').fill(password);
    await admin.locator('#login-form button[type=submit]').click();
    await admin.getByRole('heading', { name: '新闻文章', exact: true }).waitFor(shortWait);

    const session = await (await context.request.get(origin + '/api/admin/session')).json();
    const originals = await Promise.all(
      records
        .filter(
          (row) => row.kind === 'image' || row.kind === 'banner' || row.key === 'home-hero-chip'
        )
        .map(async (row) => {
          const result = await context.request.get(origin + adminSite + '/' + row.id);
          assert(result.ok());
          return result.json();
        })
    );
    async function put(row, updates) {
      const result = await context.request.put(origin + adminSite + '/' + row.id, {
        headers: { 'X-CSRF-Token': session.csrfToken },
        data: { ...row, ...updates }
      });
      assert.equal(result.status(), 200, row.key);
    }
    const hero = originals.find((row) => row.key === 'home-hero');
    const heroAsset = '/assets/generated/hero-farm.webp';
    const badAssetRequests = [];
    try {
      await put(hero, { enabled: true, imageUrl: heroAsset });
      await admin.reload();
      const home = await context.newPage();
      await home.goto(origin + '/');
      await home.waitForFunction(
        (asset) =>
          getComputedStyle(document.querySelector('#home')).backgroundImage.includes(asset),
        heroAsset,
        shortWait
      );
      await put(hero, { enabled: false });
      await home.reload({ waitUntil: 'networkidle' });
      await home.waitForFunction(
        () => getComputedStyle(document.querySelector('#home')).backgroundImage === 'none',
        null,
        shortWait
      );
      assert(await home.locator('#home h1').isVisible(), 'The hero caption is kept.');
      const read = await (await context.request.get(origin + publicSite)).json();
      assert.deepEqual(read.find((row) => row.key === hero.key).imageUrl, '');
      const preview = await context.newPage();
      await preview.goto(origin + '/?cmsPreview=banner%3Ahome-hero');
      await preview.getByText('CMS 预览 · 此配置已停用').waitFor(shortWait);
      assert.equal(
        await preview
          .locator('#home')
          .evaluate((element) => getComputedStyle(element).backgroundImage),
        'none'
      );
      const cold = await context.newPage();
      cold.on('request', (req) => {
        if (new URL(req.url()).pathname === heroAsset) badAssetRequests.push(req.url());
      });
      await cold.goto(origin + '/', { waitUntil: 'networkidle' });
      assert.deepEqual(
        badAssetRequests,
        [],
        'Disabled hero must not request the original background on first load.'
      );
      console.log('PASS 默认首页、已打开首页和预览均隐藏停用 Banner；冷加载未请求原图');

      await put(hero, { enabled: true, imageUrl: heroAsset });
      await preview.reload({ waitUntil: 'networkidle' });
      await preview.waitForFunction(
        (asset) =>
          getComputedStyle(document.querySelector('#home')).backgroundImage.includes(asset),
        heroAsset,
        shortWait
      );
      await put(hero, { enabled: true, imageUrl: '' });
      await cold.reload({ waitUntil: 'networkidle' });
      assert.equal(
        await cold.locator('#home').evaluate((node) => getComputedStyle(node).backgroundImage),
        'none'
      );
      console.log('PASS 重新启用恢复图片；清空该 Banner 背景后保持纯色');

      const imageRows = originals.filter((row) => row.kind === 'image');
      for (const row of imageRows) await put(row, { enabled: false });
      const copy = originals.find((row) => row.key === 'home-hero-chip');
      if (copy) await put(copy, { enabled: false });

      const seen = new Set();
      for (const route of [
        '/',
        '/solutions.html',
        '/ecosystem.html',
        '/about.html',
        '/news.html',
        '/join.html',
        '/contact.html',
        '/news-detail.html',
        '/job-detail.html'
      ]) {
        const page = await context.newPage({ viewport: { width: 390, height: 844 } });
        const response = await page.goto(origin + route, { waitUntil: 'networkidle' });
        assert.equal(response.status(), 200, route);
        const results = await page.evaluate(() => [
          ...[...document.querySelectorAll('[data-cms-image]')].map((node) => [
            node.dataset.cmsImage,
            node.hidden && !node.hasAttribute('src') && getComputedStyle(node).display === 'none'
          ]),
          ...[...document.querySelectorAll('[data-cms-background]')].map((node) => [
            node.dataset.cmsBackground,
            getComputedStyle(node).backgroundImage === 'none'
          ]),
          ...[...document.querySelectorAll('[data-scene-panel]')].map((panel) => {
            const frame = panel.querySelector('.da-frame');
            return [
              'home-app-' + panel.dataset.scenePanel,
              frame.hidden &&
                !frame.querySelector('img')?.hasAttribute('src') &&
                getComputedStyle(frame).display === 'none'
            ];
          })
        ]);
        for (const [key, hidden] of results) {
          assert(hidden, route + ' must hide ' + key);
          seen.add(key);
        }
        assert(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          route + ' mobile overflow'
        );
        if (route === '/' && copy)
          assert(await page.locator('[data-cms-copy="home-hero-chip"]').isHidden());
        await page.close();
      }
      assert.deepEqual([...seen].sort(), imageRows.map((row) => row.key).sort());
      console.log(
        `PASS 九个门户页面，全部 ${seen.size} 个配置图片位均按停用状态隐藏，移动端无横向溢出`
      );
      assert.deepEqual(errors, []);
    } finally {
      for (const row of originals) await put(row, {});
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
