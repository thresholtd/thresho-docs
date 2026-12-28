import { expect, test } from '@playwright/test';
import { copyPath, contentPages, loadSidebar } from '../scripts/finish.mjs';
import { readText } from '../scripts/io.mjs';
import { elementRoute, readSdk } from '../scripts/sdk.mjs';

const root = process.cwd();
const sdk = await readSdk(root);
const { pages } = await contentPages(root, await loadSidebar(root));
const example = 'COLLECTION_FIELD_OUTSIDE_LIST';
const diagnostics = '/reference/diagnostics/';
const missing = '/missing-docs-page/';
const origin = 'http://127.0.0.1:' + (process.env.E2E_PORT ?? 4321);

function mobileMenu(page) {
  return page.locator('button[popovertarget="starlight__sidebar"]');
}

function sidebar(page) {
  return page.locator('#starlight__sidebar');
}

async function search(page, query) {
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(dialog).toBeVisible();
  await dialog.locator('input').fill(query);
  const first = dialog.getByRole('link').first();
  await expect(first).toHaveAttribute('href', diagnostics);
  return dialog;
}

async function noOverflow(page, width) {
  await expect.poll(() => page.evaluate(() => ({
    width: window.innerWidth,
    root: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }))).toEqual({ width, root: width, body: width });
}

for (const { code, docsAnchor } of sdk.records) {
  test('diagnostic link scrolls to ' + code, async ({ page }) => {
    const response = await page.goto(diagnostics.slice(0, -1) + '#' + docsAnchor);
    expect(response.status()).toBe(200);
    expect(response.request().redirectedFrom()).not.toBeNull();
    await expect(page).toHaveURL(origin + diagnostics + '#' + docsAnchor);
    const heading = page.locator('h3#' + docsAnchor);
    await expect(heading).toHaveText(code);
    await expect(heading).toBeInViewport();
  });
}

for (const [namespace, components] of sdk.namespaces) {
  test(namespace + ' renders all components', async ({ page }) => {
    await page.goto(elementRoute(namespace));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(namespace);
    for (const { id, name } of components) await expect(page.locator('h2#' + id)).toHaveText(name);
  });
}

for (const [route, { title }] of [...pages, ['/404', { title: 'Page not found' }]]) {
  test('360px, both themes and live search on ' + route, async ({ context, page }) => {
    const errors = [];
    const external = [];
    context.on('request', request => {
      if (new URL(request.url()).origin !== origin) external.push(request.url());
    });
    page.on('console', message => {
      if (['error', 'warning'].includes(message.type())) errors.push(message.type() + ': ' + message.text());
    });
    page.on('pageerror', error => errors.push(error.message));
    await context.addInitScript(() => {
      window.cspViolations = [];
      document.addEventListener('securitypolicyviolation', event => {
        window.cspViolations.push([event.effectiveDirective, event.blockedURI]);
      });
    });
    await page.setViewportSize({ width: 360, height: 800 });
    const response = await page.goto(route);
    expect(response.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await noOverflow(page, 360);

    await mobileMenu(page).click();
    await expect(sidebar(page)).toBeVisible();
    const theme = sidebar(page).locator('starlight-theme-select select');
    for (const mode of ['dark', 'light']) {
      await theme.selectOption(mode);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      await noOverflow(page, 360);
    }
    await page.keyboard.press('Escape');
    await expect(sidebar(page)).not.toBeVisible();

    const dialog = await search(page, example);
    await noOverflow(page, 360);
    await expect(dialog.getByRole('link', { name: example })).toHaveAttribute('href',
      diagnostics + '#collection-field-outside-list');
    await expect(dialog.locator('a[href$=".md"], a[href*="/404"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    expect(await context.cookies()).toEqual([]);
  });
}

test('the home page demo changes the design and keeps the chosen code line', async ({ page }) => {
  await page.goto('/');
  const part = page.getByRole('button', { name: 'Show the code for Product.Name' });
  await part.focus();
  const line = page.locator('.xray__line.is-on');
  await expect(line).toContainText('<Product.Name />');
  const before = await part.boundingBox();
  await page.getByRole('button', { name: 'Loud', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Loud', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.xray__page img[aria-hidden]')).toHaveCount(2);
  await expect(page.locator('[data-look-image="night"]')).toHaveCSS('opacity', '1');
  await expect(line).toContainText('<Product.Name />');
  expect((await part.boundingBox()).height).toBeGreaterThan(before.height * 2);
});

test('Pagefind ranks every exact code first and indexes only canonical pages', async ({ page }) => {
  await page.goto('/');
  const reports = await page.evaluate(async ({ codes, routes }) => {
    const pagefind = await import('/pagefind/pagefind.js');
    const invalid = [];
    const wrongFirst = [];
    for (const code of codes) {
      const { results } = await pagefind.search(code);
      const matches = await Promise.all(results.map(result => result.data()));
      if (matches[0]?.url !== '/reference/diagnostics/') wrongFirst.push([code, matches[0]?.url]);
      for (const result of matches) if (!routes.includes(result.url)) invalid.push(result.url);
    }
    const missingPage = await pagefind.search('Page not found');
    for (const result of missingPage.results) {
      const data = await result.data();
      if (!routes.includes(data.url)) invalid.push(data.url);
    }
    return { wrongFirst, invalid };
  }, { codes: sdk.records.map(({ code }) => code), routes: [...pages.keys()] });
  expect(reports).toEqual({ wrongFirst: [], invalid: [] });
});

test('Pages serves the exact security and content headers and custom 404', async ({ request, page }) => {
  const headers = await readText('dist/_headers');
  const csp = /^  Content-Security-Policy: (.*)$/m.exec(headers)[1];
  const samples = [
    ['/', 200, 'text/html; charset=utf-8'],
    ['/' + copyPath(diagnostics), 200, 'text/markdown; charset=utf-8'],
    ['/llms.txt', 200, 'text/plain; charset=utf-8'],
    [missing, 404, 'text/html; charset=utf-8'],
  ];
  for (const [path, status, contentType] of samples) {
    const response = await request.get(path);
    expect(response.status()).toBe(status);
    expect(response.headers()).toMatchObject({
      'content-type': contentType,
      'content-security-policy': csp,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'x-frame-options': 'DENY',
      'strict-transport-security': 'max-age=31536000',
    });
    expect(response.headers()['set-cookie']).toBeUndefined();
  }
  await page.goto(missing);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Search these docs or go to the home page.');
  await page.getByRole('link', { name: 'home page', exact: true }).click();
  await expect(page).toHaveURL(origin + '/');
});

for (const width of [390, 1440]) {
  test('review screenshots and clickable navigation at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await noOverflow(page, width);
    await page.screenshot({ path: testInfo.outputPath('home-' + width + '.png') });

    if (width === 390) await mobileMenu(page).click();
    await expect(sidebar(page)).toBeVisible();
    await noOverflow(page, width);
    await page.screenshot({ path: testInfo.outputPath('navigation-' + width + '.png') });
    await sidebar(page).locator('a[href="' + diagnostics + '"]').click();
    await expect(page).toHaveURL(origin + diagnostics);
    await noOverflow(page, width);
    await page.screenshot({ path: testInfo.outputPath('diagnostics-' + width + '.png') });

    const dialog = await search(page, example);
    await noOverflow(page, width);
    await page.screenshot({ path: testInfo.outputPath('search-' + width + '.png') });
    await dialog.getByRole('link', { name: example }).click();
    await expect(page).toHaveURL(origin + diagnostics + '#collection-field-outside-list');
    await expect(page.locator('#collection-field-outside-list')).toBeInViewport();
  });
}
