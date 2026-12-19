#!/usr/bin/env node
/**
 * Hero audit.
 *
 * Opens the running site in headless Chrome and verifies the things a human eye
 * cannot check reliably: which car file each viewport actually fetched, whether
 * the model sits at a real 5.6 m on the floor, which quality tier the page
 * settled on, how many draw calls the stage costs, and whether the console is
 * clean. It also writes the frames the visual judgement needs.
 *
 *   npm run dev            # in one terminal
 *   npm run audit:hero     # in another
 *
 * Screenshots land in `.tmp/audit/` (gitignored). Exits non-zero on any failed
 * assertion, so it can gate a release.
 */
import { mkdirSync } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const URL_BASE = process.env.AUDIT_URL ?? 'http://localhost:5173/';
const OUT_DIR = process.env.AUDIT_OUT ?? '.tmp/audit';
const VIEWPORT_TIMEOUT = 90_000;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

const LAUNCH_ARGS = [
  '--enable-unsafe-swiftshader',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--hide-scrollbars',
  '--disable-gpu-sandbox',
];

const CHAPTERS = [0, 0.35, 0.7, 1];

const results = [];
function check(name, condition, detail) {
  results.push({ name, ok: Boolean(condition), detail });
  const status = condition ? 'PASS' : 'FAIL';
  console.log(`  ${status}  ${name}${detail === undefined ? '' : ` — ${detail}`}`);
  return Boolean(condition);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wait until the stage reports that nothing is moving (reveal finished, camera
 * arrived, sweep at rest, turntable off). Under software rendering a frame can
 * take half a second, so this polls against the app's own predicate instead of
 * guessing a sleep.
 */
async function waitForCameraArrived(page, timeout = VIEWPORT_TIMEOUT) {
  await page.waitForFunction(
    () => {
      const cam = window.__PITLANE_CAM__;
      if (!cam) return false;
      const [x, y, z] = cam.cam;
      const [gx, gy, gz] = cam.goal;
      return Math.hypot(x - gx, y - gy, z - gz) < 0.08;
    },
    { timeout, polling: 200 }
  );
}

async function waitForSettled(page, timeout = VIEWPORT_TIMEOUT) {
  await page.waitForFunction(() => window.__PITLANE_STATS__?.settled === true, {
    timeout,
    polling: 200,
  });
}

/**
 * Renderer counters are per-`render()` call, and shadow/contact passes reset
 * them mid-frame. Sampling one instant would report whichever pass happened to
 * run last, so measure the peak across a window of animation frames.
 */
async function measureRender(page, duration = 1800) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let calls = 0;
        let triangles = 0;
        const started = performance.now();
        const tick = () => {
          const stats = window.__PITLANE_RENDER__;
          if (stats) {
            calls = Math.max(calls, stats.calls);
            triangles = Math.max(triangles, stats.triangles);
          }
          if (performance.now() - started < ms) requestAnimationFrame(tick);
          else resolve({ calls, triangles });
        };
        requestAnimationFrame(tick);
      }),
    duration
  );
}

function resolveChrome() {
  const found = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `No Chrome binary found. Set CHROME_PATH. Tried:\n  ${CHROME_CANDIDATES.join('\n  ')}`
    );
  }
  return found;
}

async function openPage(browser, { viewport, deviceScaleFactor, reducedMotion, query = '' }) {
  const page = await browser.newPage();
  await page.setViewport({ width: viewport.width, height: viewport.height, deviceScaleFactor });
  if (reducedMotion) {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  } else {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  }

  const consoleErrors = [];
  const pageErrors = [];
  const glbRequests = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('response', (response) => {
    const url = response.url();
    if (url.endsWith('.glb')) glbRequests.push(url.split('/').pop() ?? url);
  });

  await page.goto(`${URL_BASE}${query}`, { waitUntil: 'domcontentloaded', timeout: VIEWPORT_TIMEOUT });
  await page.waitForFunction(() => Boolean(window.__PITLANE_CAR_INFO__), { timeout: VIEWPORT_TIMEOUT });
  // Wait for the whole handoff (preloader → lights out → dolly-in) to finish so
  // screenshots show a composed stage rather than a camera mid-flight.
  await waitForCameraArrived(page).catch(() => undefined);
  await sleep(300);

  return { page, consoleErrors, pageErrors, glbRequests };
}

async function readDiagnostics(page) {
  return page.evaluate(() => ({
    car: window.__PITLANE_CAR__ ?? null,
    info: window.__PITLANE_CAR_INFO__ ?? null,
    quality: window.__PITLANE_QUALITY__ ?? null,
    stats: window.__PITLANE_STATS__ ?? null,
    render: window.__PITLANE_RENDER__ ?? null,
    cam: window.__PITLANE_CAM__ ?? null,
    body: document.body.innerText,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
}

/**
 * Scroll until the requested chapter is live.
 *
 * Bisecting on the reported chapter (rather than assuming a linear
 * scroll → progress mapping) keeps the capture honest: if the scroll wiring
 * breaks, this fails instead of silently shooting the same frame four times.
 */
async function scrollToChapter(page, targetChapter) {
  let low = 0;
  let high = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  for (let attempt = 0; attempt < 9; attempt += 1) {
    const mid = Math.round((low + high) / 2);
    await page.evaluate((value) => window.scrollTo(0, value), mid);
    await sleep(600);
    const chapter = await page.evaluate(() => window.__PITLANE_CHAPTER__ ?? 0);
    if (chapter === targetChapter) {
      await sleep(1400);
      return true;
    }
    if (chapter < targetChapter) low = mid;
    else high = mid;
    if (high - low < 12) break;
  }
  await sleep(1400);
  return false;
}

async function shot(page, name) {
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

async function runDesktop(browser) {
  console.log('\ndesktop · 1440×900 @2x · ?quality=cinematic');
  const { page, consoleErrors, pageErrors, glbRequests } = await openPage(browser, {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: false,
    query: '?quality=cinematic',
  });

  const diag = await readDiagnostics(page);
  check('console is clean', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ') || 'none');
  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | ') || 'none');
  check('GLB path taken', diag.car === 'glb', diag.car);
  check('desktop fetched rb22.glb', glbRequests.includes('rb22.glb'), glbRequests.join(', ') || 'none');
  check('model is the 2026 RB22', String(diag.info?.model ?? '').includes('RB22'), diag.info?.model);
  check('LOD is desktop', diag.info?.lod === 'desktop', diag.info?.lod);
  check(
    'desktop triangle count',
    Number(diag.info?.triangles) > 80_000,
    `${diag.info?.triangles} tris`
  );
  const length = Number(diag.info?.size?.z ?? 0);
  check('car length ≈ 5.6 m', length > 5.2 && length < 6.0, `${length} m`);
  check('nose direction resolved', typeof diag.info?.frontAtPlusZ === 'boolean', `frontAtPlusZ=${diag.info?.frontAtPlusZ}`);
  check('quality tier reported', diag.quality === 'cinematic', diag.quality);
  check('pixel ratio honours the cinematic cap', (diag.stats?.dpr ?? 9) <= 1.25, `dpr ${diag.stats?.dpr}`);
  const chapterProgress = Number(diag.cam?.p ?? -1);
  check(
    'scroll progress is reported to the rig',
    chapterProgress >= 0 && chapterProgress <= 0.02,
    `p=${chapterProgress}`
  );
  const camDistance = Array.isArray(diag.cam?.cam) ? Math.hypot(...diag.cam.cam) : 0;
  check('camera sits at a studio distance', camDistance > 6 && camDistance < 26, `|cam|=${camDistance.toFixed(1)} m`);
  check('no horizontal overflow', diag.overflow <= 0, `${diag.overflow}px`);
  check('copy names the RB22', /2026.*rb22|red bull/i.test(diag.body), 'hero copy');
  check('attribution present', /2026 oracle red bull racing rb22/i.test(diag.body), 'credit in footer + hero');
  check('no RB16B references', !/RB16B/i.test(diag.body), 'copy check');

  const files = [];
  for (const [index, fraction] of CHAPTERS.entries()) {
    const reached = await scrollToChapter(page, index);
    check(
      `chapter ${index + 1} reached at scroll ${Math.round(fraction * 100)}%`,
      reached,
      reached ? 'reported by the hero' : `stuck at chapter ${index}`
    );
    // Let the camera and the sweep arrive before the frame is captured.
    await waitForCameraArrived(page).catch(() => undefined);
    files.push(await shot(page, `desktop-chapter-${Math.round(fraction * 100)}`));
  }
  check('chapter screenshots captured', files.length === CHAPTERS.length, files.map((file) => path.basename(file)).join(', '));
  await page.close();
}

async function runDrawCalls(browser) {
  console.log('\ndraw calls · 1440×900 · ?quality=reduced (composer off, so the count is scene cost)');
  const { page } = await openPage(browser, {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: false,
    query: '?quality=reduced',
  });
  const diag = await readDiagnostics(page);
  const peak = await measureRender(page);
  check('quality override honoured', diag.quality === 'reduced', diag.quality);
  check('reduced tier renders at pixel ratio 1', (diag.stats?.dpr ?? 9) <= 1, `dpr ${diag.stats?.dpr}`);
  check('draw calls ≤ 140', peak.calls > 0 && peak.calls <= 140, `${peak.calls} calls`);
  check('triangles drawn', peak.triangles > 80_000, `${peak.triangles.toLocaleString('en-GB')} tris`);
  await page.close();
}

async function runGovernor(browser) {
  console.log('\ngovernor · 1440×900 · unpinned (measures, then stops rendering when idle)');
  const { page, consoleErrors, pageErrors } = await openPage(browser, {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: false,
  });
  // Give the governor its warm-up window plus one full sampling window.
  await sleep(4000);
  await waitForSettled(page).catch(() => undefined);
  const diag = await readDiagnostics(page);
  const tier = diag.quality;
  const caps = { cinematic: 1.25, standard: 1, reduced: 1, 'reduced-motion': 1 };

  check('console is clean', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ') || 'none');
  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | ') || 'none');
  check('reports one of the four tiers', typeof tier === 'string' && tier in caps, tier);
  check('pixel ratio within the tier cap', (diag.stats?.dpr ?? 9) <= (caps[tier] ?? 0), `dpr ${diag.stats?.dpr} ≤ ${caps[tier]}`);
  check('stage reached a settled state', diag.stats?.settled === true, `settled=${diag.stats?.settled}`);
  check(
    'weak tier loads the cheap car',
    tier === 'reduced' || tier === 'reduced-motion' ? diag.info?.lod === 'mobile' : true,
    `${tier} → ${diag.info?.lod}`
  );

  // Demand rendering: a stage at rest must cost nothing. This is the check that
  // proves the idle loop actually stops, which no screenshot can show.
  const framesBefore = Number(diag.stats?.frames ?? 0);
  await sleep(1600);
  const framesAfter = await page.evaluate(() => window.__PITLANE_STATS__?.frames ?? 0);
  check(
    'idle stage stops rendering',
    framesAfter === framesBefore,
    `${framesBefore} → ${framesAfter} frames in 1.6 s`
  );
  await page.close();
}

async function runMobile(browser) {
  console.log('\nmobile · 390×844 @3x');
  const { page, consoleErrors, pageErrors, glbRequests } = await openPage(browser, {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    reducedMotion: false,
  });

  const diag = await readDiagnostics(page);
  check('console is clean', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ') || 'none');
  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | ') || 'none');
  check('mobile fetched rb22-mobile.glb', glbRequests.includes('rb22-mobile.glb'), glbRequests.join(', ') || 'none');
  check('LOD is mobile', diag.info?.lod === 'mobile', diag.info?.lod);
  check(
    'mobile triangle budget ≤ 90k',
    Number(diag.info?.triangles) > 0 && Number(diag.info?.triangles) <= 90_000,
    `${diag.info?.triangles} tris`
  );
  check('mobile tier avoids the composer', diag.quality === 'reduced', diag.quality);
  check('no horizontal overflow at 390 px', diag.overflow <= 0, `${diag.overflow}px`);
  await scrollToChapter(page, 1);
  await shot(page, 'mobile-chapter-20');
  await page.close();
}

async function runReducedMotion(browser) {
  console.log('\nreduced motion · 1440×900 · prefers-reduced-motion: reduce');
  const { page, consoleErrors } = await openPage(browser, {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: true,
  });
  const diag = await readDiagnostics(page);
  check('console is clean', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ') || 'none');
  check('tier is reduced-motion', diag.quality === 'reduced-motion', diag.quality);
  const preloaderVisible = await page.evaluate(() =>
    Boolean(document.querySelector('[aria-label="Loading the 2026 car"]'))
  );
  check('no preloader under reduced motion', !preloaderVisible, preloaderVisible ? 'overlay present' : 'none');
  check('camera is static (intro skipped)', diag.cam?.p === 0, `progress=${diag.cam?.p}`);
  await shot(page, 'reduced-motion');
  await page.close();
}

async function runRoutes(browser) {
  console.log('\nroutes · 1440×900');
  const expectations = [
    { route: '/live', minRows: 20 },
    { route: '/predictions', minRows: 20 },
    { route: '/drivers', minRows: 20 },
    { route: '/teams', minRows: 10 },
    { route: '/races', minRows: 0 },
    { route: '/results', minRows: 20 },
  ];
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(`${page.url()} ${error}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${page.url()} ${message.text()}`);
  });
  for (const { route, minRows } of expectations) {
    await page.goto(`${URL_BASE.replace(/\/$/, '')}${route}`, { waitUntil: 'domcontentloaded', timeout: VIEWPORT_TIMEOUT });
    await page.waitForFunction(
      () => (document.querySelector('main')?.innerText.length ?? 0) > 400,
      { timeout: VIEWPORT_TIMEOUT }
    );
    await sleep(1200);
    const stats = await page.evaluate(() => ({
      rows: document.querySelectorAll('tbody tr, .data-row').length,
      chars: document.querySelector('main')?.innerText.length ?? 0,
    }));
    // /races is a timeline, not a table: it has to render content, not rows.
    const ok = minRows > 0 ? stats.rows >= minRows : stats.chars > 800;
    check(
      `${route} renders its content`,
      ok,
      minRows > 0 ? `${stats.rows} rows (expected ≥${minRows})` : `${stats.chars} chars of copy`
    );
  }
  check(`${expectations.length} routes have a clean console`, errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  await page.close();
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = resolveChrome();
  console.log(`Chrome: ${executablePath}`);
  console.log(`Target: ${URL_BASE}`);
  console.log(`Output: ${OUT_DIR}`);

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: LAUNCH_ARGS,
    protocolTimeout: 600_000,
  });

  try {
    await runDesktop(browser);
    await runDrawCalls(browser);
    await runGovernor(browser);
    await runMobile(browser);
    await runReducedMotion(browser);
    await runRoutes(browser);
  } finally {
    await browser.close();
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) {
    console.error(`\n${failed.length} check(s) failed:`);
    for (const failure of failed) console.error(`  · ${failure.name} — ${failure.detail ?? 'no detail'}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`\nHero audit failed to run: ${error?.message ?? error}`);
  process.exitCode = 1;
});
