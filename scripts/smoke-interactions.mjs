import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// Start the built gallery with `npm run preview`, or set SMOKE_BUILD_DIR=dist.
// PLAYWRIGHT_PATH can point to an existing Playwright package or its entry file.
const require = createRequire(import.meta.url);
const playwright = process.env.PLAYWRIGHT_PATH
  ? await import(pathToFileURL(require.resolve(resolve(process.env.PLAYWRIGHT_PATH))))
  : await import('playwright');
const { chromium } = playwright.chromium ? playwright : playwright.default;
const baseUrl = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4321/sprites-gallery/');
if (baseUrl.pathname === '/') baseUrl.pathname = '/sprites-gallery/';
if (!baseUrl.pathname.endsWith('/')) baseUrl.pathname += '/';
const buildDir = process.env.SMOKE_BUILD_DIR ? await realpath(process.env.SMOKE_BUILD_DIR) : null;

const pokemon = {
  1: { slug: 'bulbasaur', name: 'Bulbasaur', ja: 'フシギダネ', zh: '妙蛙种子', types: ['grass', 'poison'] },
  2: { slug: 'ivysaur', name: 'Ivysaur', ja: 'フシギソウ', zh: '妙蛙草', types: ['grass', 'poison'] },
  152: { slug: 'chikorita', name: 'Chikorita', ja: 'チコリータ', zh: '菊草叶', types: ['grass'] },
};
const spriteRoot = new URL('../public/favicons/msikma_pokesprite/pokemon-gen8/', import.meta.url);
const fixtures = new Map(await Promise.all(Object.entries(pokemon).map(async ([id, entry]) => {
  const regular = await readFile(new URL(`regular/${entry.slug}.png`, spriteRoot));
  const shiny = await readFile(new URL(`shiny/${entry.slug}.png`, spriteRoot));
  return [Number(id), { ...entry, regular, shiny }];
})));
const screenshotDir = await mkdtemp(join('/tmp', 'sprites-gallery-smoke-'));
const launchOptions = {
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
  args: process.env.CHROMIUM_SINGLE_PROCESS === '1' ? ['--single-process', '--disable-gpu'] : undefined,
};
const languages = { en: 'English', zh: '中文' };

async function assertLanguages(page, activeLang) {
  assert.equal(await page.locator('html').getAttribute('lang'), activeLang);
  for (const [lang, label] of Object.entries(languages)) {
    const link = page.getByRole('link', { name: label, exact: true });
    assert.equal(await link.getAttribute('href'), new URL(`${lang}/`, baseUrl).pathname);
    assert.equal(await link.getAttribute('aria-current'), lang === activeLang ? 'page' : null);
  }
}

async function serveBuildAsset(route, pathname) {
  if (!pathname.startsWith(baseUrl.pathname)) return route.fulfill({ status: 404 });
  const relativeUrl = decodeURIComponent(pathname.slice(baseUrl.pathname.length));
  const fileName = pathname.endsWith('/') ? `${relativeUrl}index.html` : relativeUrl;
  const localPath = resolve(buildDir, fileName);
  const isOutsideBuild = (filePath) => {
    const fromBuild = relative(buildDir, filePath);
    return fromBuild === '..' || fromBuild.startsWith(`..${sep}`) || isAbsolute(fromBuild);
  };
  if (isOutsideBuild(localPath)) return route.fulfill({ status: 404 });
  const file = await realpath(localPath).catch((error) => {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  });
  if (!file || isOutsideBuild(file)) return route.fulfill({ status: 404 });
  return route.fulfill({ path: file });
}

async function openGallery(browser, lang, options) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  await context.addInitScript(() => { Math.random = () => 0; });
  const spriteRequests = [];
  let spriteCdnAvailable = true;
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseUrl.origin) {
      return buildDir ? serveBuildAsset(route, url.pathname) : route.continue();
    }

    if (url.hostname === 'pokeapi.co') {
      const match = url.pathname.match(/^\/api\/v2\/(pokemon|pokemon-species)\/(\d+)\/?$/);
      const entry = match && fixtures.get(Number(match[2]));
      if (!entry) return route.fulfill({ status: 404 });
      const json = match[1] === 'pokemon' ? {
        name: entry.slug,
        types: entry.types.map((name) => ({ type: { name } })),
      } : {
        names: [['en', entry.name], ['ja-hrkt', entry.ja], ['zh-hans', entry.zh]]
          .map(([nameOfLanguage, name]) => ({ name, language: { name: nameOfLanguage } })),
      };
      return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
    }

    if (['raw.githubusercontent.com', 'play.pokemonshowdown.com'].includes(url.hostname)) {
      const id = Number(url.pathname.match(/\/(\d+)\.(?:png|svg)$/)?.[1]);
      const entry = fixtures.get(id);
      const isLegacy = url.pathname.includes('/generation-i/');
      const isBroken = id === 2 && url.pathname.includes('/dream-world/');
      spriteRequests.push({ id, isLegacy, path: url.pathname, type: route.request().resourceType() });
      const headers = { 'access-control-allow-origin': '*' };
      if (!spriteCdnAvailable) return route.fulfill({ status: 503, headers });
      if (!entry || (isLegacy && id > 151) || isBroken || url.hostname === 'play.pokemonshowdown.com') {
        return route.fulfill({ status: 404, headers });
      }
      const body = url.pathname.includes('/shiny/') ? entry.shiny : entry.regular;
      if (url.pathname.endsWith('.svg')) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><image width="32" height="32" href="data:image/png;base64,${body.toString('base64')}"/></svg>`;
        return route.fulfill({ body: svg, contentType: 'image/svg+xml', headers });
      }
      return route.fulfill({ body, contentType: 'image/png', headers });
    }

    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL(`${lang}/`, baseUrl).href, { waitUntil: 'domcontentloaded' });
  await page.locator('#poke-name').getByText('Bulbasaur', { exact: true }).waitFor();
  await assertLanguages(page, lang);
  return {
    context, page, errors, spriteRequests,
    setSpriteCdnAvailable(available) { spriteCdnAvailable = available; },
  };
}

const card = (page, source) => page.locator(`[data-source-id="${source}"]`);
const action = (page, source, name) => card(page, source).locator(`[data-action="${name}"]`);
const generation = (page) => page.locator('#gen-filter');

async function waitForSelected(page, source, pressed) {
  await action(page, source, 'favicon').and(page.locator(`[aria-pressed="${pressed}"]`)).waitFor({ state: 'attached' });
}

async function waitForFavicon(page, asset) {
  await page.waitForFunction(async (expected) => {
    const icon = document.getElementById('pokemon-favicon');
    const preview = document.getElementById('favicon-preview-img');
    if (!icon?.href || preview?.src !== icon.href || !preview.complete || !preview.naturalWidth) return false;
    if (!expected) return true;
    const response = await fetch(icon.href);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return response.ok && btoa(String.fromCharCode(...bytes)) === expected;
  }, asset?.toString('base64') ?? null);
}

async function gridRects(page) {
  return page.locator('#sprite-grid, #sprite-grid > [data-source-id]:not([hidden])').evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return [rect.x, rect.y + window.scrollY, rect.width, rect.height].map((value) => Math.round(value * 100) / 100);
    }),
  );
}

async function cardTreatment(sourceCard) {
  return sourceCard.evaluate(async (element) => {
    await new Promise(requestAnimationFrame);
    await Promise.all(element.getAnimations({ subtree: true })
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .map((animation) => animation.finished.catch(() => {})));
    const treatment = (node) => {
      const style = getComputedStyle(node);
      return [style.opacity, style.backgroundColor, style.borderColor, style.boxShadow, style.outlineStyle];
    };
    return [treatment(element), ...Array.from(element.querySelectorAll('[data-action]'), treatment)];
  });
}

async function assertLayout(page, width) {
  const layout = await page.evaluate(() => {
    const grid = document.getElementById('sprite-grid');
    const trackCount = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const names = ['github-btn', 'actions-btn', 'theme-toggle'];
    const headerActions = names.map((id) => {
      const rect = document.getElementById(id).getBoundingClientRect();
      return [rect.width, rect.height, rect.y + rect.height / 2];
    });
    const undersizedTargets = Array.from(document.querySelectorAll('[data-action]:not(:disabled), .language-link'))
      .filter((element) => element.getClientRects().length > 0)
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return Math.min(rect.width, rect.height) < 24;
      })
      .map((element) => element.getAttribute('aria-label') ?? element.textContent.trim());
    return { overflow: document.documentElement.scrollWidth - innerWidth, trackCount, headerActions, undersizedTargets };
  });
  const tracks = width >= 1280 ? 6 : width >= 1024 ? 4 : width >= 640 ? 3 : 2;
  assert.ok(layout.overflow <= 1, `horizontal overflow at ${width}px (${layout.overflow}px)`);
  assert.equal(layout.trackCount, tracks, `grid columns at ${width}px`);
  assert.deepEqual(layout.undersizedTargets, [], `visible source and language targets have 24px sides at ${width}px`);
  const [first, ...others] = layout.headerActions;
  assert.ok(first[0] >= 40 && first[1] >= 40, 'header icon actions have usable hit areas');
  for (const other of others) {
    assert.ok(other.every((value, index) => Math.abs(value - first[index]) <= 0.5),
      `header icon hit areas and vertical centers align at ${width}px`);
  }
}

async function assertUnavailable(page, source) {
  await card(page, source).locator('.show-placeholder').waitFor({ state: 'visible' });
  assert.ok(await action(page, source, 'copy').isDisabled(), `${source} copy unavailable`);
  assert.ok(await action(page, source, 'favicon').isDisabled(), `${source} favicon unavailable`);
}

async function desktopSmoke(browser) {
  const { context, page, errors, spriteRequests, setSpriteCdnAvailable } = await openGallery(browser, 'en', {
    viewport: { width: 1280, height: 956 },
    colorScheme: 'light',
  });
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl.origin });
    assert.equal(await page.locator('html').evaluate((html) => html.classList.contains('dark')), false);
    await assertLayout(page, 1280);
    await waitForFavicon(page);

    const firstCard = card(page, 'default');
    const rest = await cardTreatment(firstCard);
    const baseline = await gridRects(page);
    await firstCard.hover();
    assert.notDeepEqual(await cardTreatment(firstCard), rest, 'source card has a hover treatment');
    assert.deepEqual(await gridRects(page), baseline, 'hover leaves card and grid rectangles stable');
    await page.screenshot({ path: join(screenshotDir, 'desktop-hover-en-light.png') });

    await page.mouse.move(0, 0);
    await generation(page).focus();
    await page.keyboard.press('Tab');
    const copy = action(page, 'default', 'copy');
    assert.ok(await copy.evaluate((button) => button.matches(':focus-visible')), 'Tab reveals a focus-visible source action');
    assert.notDeepEqual(await cardTreatment(firstCard), rest, 'source card shows the focused action');
    assert.deepEqual(await gridRects(page), baseline, 'keyboard focus leaves card and grid rectangles stable');
    await page.screenshot({ path: join(screenshotDir, 'desktop-keyboard-en-light.png') });
    await page.keyboard.press('Enter');
    const spriteUrl = await firstCard.locator('img.sprite-img').getAttribute('src');
    await page.waitForFunction(async (url) => (await navigator.clipboard.readText()) === url, spriteUrl);
    await page.waitForFunction(() => {
      const toast = document.querySelector('#toast[aria-live]');
      return /copied/i.test(toast?.textContent ?? '') && Number(getComputedStyle(toast).opacity) > 0;
    });

    const id = page.locator('#poke-id');
    await generation(page).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await id.inputValue(), '1', 'generation select keeps its keyboard input away from gallery shortcuts');

    const shiny = fixtures.get(1).shiny;
    await action(page, 'shiny', 'favicon').click();
    await waitForSelected(page, 'shiny', true);
    await waitForFavicon(page, shiny);
    await page.locator('h1').click();
    await page.keyboard.press('ArrowRight');
    await page.locator('#poke-name').getByText('Ivysaur', { exact: true }).waitFor();
    assert.equal(await id.inputValue(), '2');
    await waitForSelected(page, 'shiny', false);
    await waitForFavicon(page, shiny);
    await card(page, 'dream-world').scrollIntoViewIfNeeded();
    await assertUnavailable(page, 'dream-world');

    await generation(page).selectOption('Gen I');
    assert.ok(await card(page, 'shiny').isHidden(), 'Gen I filters out shiny');
    assert.deepEqual(await page.locator('#sprite-grid > [data-source-id]:visible').evaluateAll((cards) =>
      cards.map((node) => node.dataset.sourceId)), ['gen1-rb', 'gen1-yellow', 'favicon-preview']);
    await waitForFavicon(page, shiny);
    await generation(page).selectOption('');
    assert.ok(await card(page, 'shiny').isVisible());

    await page.locator('h1').click();
    await page.keyboard.press('ArrowLeft');
    await waitForSelected(page, 'shiny', true);
    await page.keyboard.press('ArrowRight');
    await page.locator('#poke-name').getByText('Ivysaur', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => [
      localStorage.getItem('preferred-pokemon-id'),
      localStorage.getItem('preferred-sprite-source'),
    ]), ['1', 'shiny'], 'browsing preserves the explicit favicon choice');
    const sourceFetches = () => spriteRequests.filter((request) =>
      request.type === 'fetch' && request.path.endsWith('/shiny/1.png')).length;
    const previousFetches = sourceFetches();
    setSpriteCdnAvailable(false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSelected(page, 'shiny', true);
    await waitForFavicon(page, shiny);
    await assertUnavailable(page, 'shiny');
    assert.equal(await id.inputValue(), '1');
    assert.equal(sourceFetches(), previousFetches, 'reload restores the cached favicon during a CDN outage');

    await page.evaluate(() => localStorage.removeItem('preferred-favicon-url'));
    setSpriteCdnAvailable(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSelected(page, 'shiny', true);
    await waitForFavicon(page, shiny);
    assert.equal(await id.inputValue(), '1');
    assert.ok(sourceFetches() > previousFetches, 'an identity-only legacy preference restores from the canonical source');

    for (const width of [639, 640, 1023, 1024, 1279]) {
      await page.setViewportSize({ width, height: 956 });
      await assertLayout(page, width);
    }
    await page.getByRole('link', { name: languages.zh, exact: true }).click();
    await page.waitForURL(new URL('zh/', baseUrl).href);
    await assertLanguages(page, 'zh');
    assert.deepEqual(errors, [], 'desktop has no uncaught browser errors');
  } finally {
    await context.close();
  }
}

async function mobileSmoke(browser) {
  const { context, page, errors, spriteRequests } = await openGallery(browser, 'zh', {
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    isMobile: true,
    hasTouch: true,
  });
  try {
    assert.deepEqual(await page.evaluate(() => [
      document.documentElement.classList.contains('dark'),
      matchMedia('(hover: none)').matches,
      matchMedia('(prefers-reduced-motion: reduce)').matches,
    ]), [true, true, true]);
    await assertLayout(page, 440);
    await generation(page).selectOption('Gen VI+');
    const choose = action(page, 'shiny', 'favicon');
    assert.ok(await choose.isVisible(), 'favicon action is available on touch');
    assert.ok(await choose.evaluate((button) => {
      const style = getComputedStyle(button);
      const seconds = [style.transitionDuration, style.animationDuration]
        .flatMap((list) => list.split(',').map((duration) =>
          parseFloat(duration) * (duration.trim().endsWith('ms') ? 0.001 : 1)));
      return Math.max(...seconds) <= 0.01;
    }), 'source action honors reduced motion');
    await choose.tap();
    await waitForSelected(page, 'shiny', true);
    await waitForFavicon(page, fixtures.get(1).shiny);
    await page.locator('#toast.show').waitFor({ state: 'detached' });
    await page.screenshot({ path: join(screenshotDir, 'mobile-touch-zh-dark.png') });

    await generation(page).selectOption('Gen I');
    const id = page.locator('#poke-id');
    await id.fill('152');
    await id.press('Tab');
    await page.locator('#poke-name').getByText('Chikorita', { exact: true }).waitFor();
    await assertUnavailable(page, 'gen1-rb');
    await assertUnavailable(page, 'gen1-yellow');
    assert.ok(!spriteRequests.some((request) => request.id === 152 && request.isLegacy),
      'generation I does not request sprites outside its ID range');
    await waitForFavicon(page, fixtures.get(1).shiny);
    assert.deepEqual(errors, [], 'mobile has no uncaught browser errors');
  } finally {
    await context.close();
  }
}

for (const smoke of [desktopSmoke, mobileSmoke]) {
  const browser = await chromium.launch(launchOptions);
  try {
    await smoke(browser);
  } finally {
    await browser.close();
  }
}
console.log(`Gallery interaction smoke passed. Screenshots: ${screenshotDir}`);
