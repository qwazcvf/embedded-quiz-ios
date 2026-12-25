const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..', '..');
const htmlPath = path.join(root, 'Web', 'index.html');
const shots = path.join(root, 'test-artifacts');
fs.mkdirSync(shots, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function startServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      fs.createReadStream(htmlPath).pipe(res);
      return;
    }
    res.writeHead(204);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate;
  throw new Error('No Chromium browser found. Set CHROME_PATH.');
}

async function installEventCounters(page) {
  await page.evaluate(() => {
    window.__touchEvents = { start: 0, move: 0, end: 0, cancel: 0 };
    const card = document.getElementById('card');
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      card.addEventListener(type, () => {
        window.__touchEvents[type.replace('touch', '')] += 1;
      }, { passive: true });
    }
  });
}

async function state(page) {
  return page.evaluate(() => {
    const q = cur();
    return {
      curId: S.curId,
      questionId: q && q.id,
      progress: document.getElementById('prog').textContent,
      records: Object.keys(S.records).length,
      selected: selected.slice(),
      events: window.__touchEvents,
      transform: document.getElementById('card').style.transform,
    };
  });
}

async function freshPage(page) {
  await page.goto(page.__url, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#card .opt');
  await page.evaluate(() => window.scrollTo(0, 0));
  await installEventCounters(page);
  const s = await state(page);
  assert.equal(s.curId, 1, 'fresh state should start at question 1');
  assert.equal(s.records, 0, 'fresh state should have no answers');
}

function touchPoint(x, y) {
  return [{ x: Math.round(x), y: Math.round(y) }];
}

async function gesture(page, cdp, x1, y1, x2, y2, options = {}) {
  const steps = options.steps || 10;
  const delay = options.delay || 16;
  const startPoint = touchPoint(x1, y1);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: startPoint });
  } catch (error) {
    throw new Error(`touchStart rejected at ${JSON.stringify(startPoint)}: ${error.message}`);
  }
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: touchPoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t),
    });
    await sleep(delay);
  }
  if (options.cancel) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  } else {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await sleep(options.settle || 750);
}

async function geometry(page) {
  return page.evaluate(() => {
    const card = document.getElementById('card').getBoundingClientRect();
    const option = document.querySelector('.opt').getBoundingClientRect();
    return {
      card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom },
      option: { left: option.left, right: option.right, top: option.top, bottom: option.bottom, width: option.width, height: option.height },
      width: innerWidth,
    };
  });
}

async function swipeLeft(page, cdp, distance) {
  const g = await geometry(page);
  const y = g.option.top + Math.min(g.option.height / 2, 28);
  const x1 = g.card.right - 24;
  await gesture(page, cdp, x1, y, x1 - distance, y);
}

async function swipeRight(page, cdp, distance) {
  const g = await geometry(page);
  const y = g.option.top + Math.min(g.option.height / 2, 28);
  const x1 = g.card.left + 24;
  await gesture(page, cdp, x1, y, x1 + distance, y);
}

(async () => {
  const server = await startServer();
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });
  const page = await context.newPage();
  page.__url = `http://127.0.0.1:${server.address().port}/`;
  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  const cdp = await context.newCDPSession(page);
  await freshPage(page);

  const touchAction = await page.evaluate(() => ({
    html: getComputedStyle(document.documentElement).touchAction,
    body: getComputedStyle(document.body).touchAction,
    card: getComputedStyle(document.getElementById('card')).touchAction,
    count: QUESTIONS.length,
    unique: new Set(QUESTIONS.map((q) => q.id)).size,
  }));
  assert.deepEqual({ html: touchAction.html, body: touchAction.body, card: touchAction.card }, {
    html: 'pan-y', body: 'pan-y', card: 'pan-y',
  });
  assert.equal(touchAction.count, 238);
  assert.equal(touchAction.unique, 238);
  console.log('PASS  touch-action=pan-y on html/body/card; bank retains 238 unique questions');

  await page.evaluate(() => {
    window.__cardTransitions = [];
    const card = document.getElementById('card');
    for (const phase of ['transitionstart', 'transitionend', 'transitioncancel']) {
      card.addEventListener(phase, (event) => {
        if (event.propertyName === 'transform') {
          window.__cardTransitions.push({ phase, curId: S.curId, time: performance.now() });
        }
      });
    }
  });

  await swipeLeft(page, cdp, 150);
  let s = await state(page);
  assert.equal(s.curId, 2, 'left swipe should move to next question');
  assert.equal(s.records, 0, 'left swipe must not answer an option');
  assert.ok(s.events.start >= 1 && s.events.move >= 2 && s.events.end >= 1, 'touch events must fire');
  assert.equal(s.progress, '2/238（全库238）');
  const motion = await page.evaluate(() => window.__cardTransitions);
  assert.ok(motion.some((e) => e.phase === 'transitionstart' && e.curId === 1), 'old card should animate out before render');
  assert.ok(motion.some((e) => e.phase === 'transitionstart' && e.curId === 2), 'new card should animate in after render');
  assert.ok(motion.some((e) => e.phase === 'transitionend' && e.curId === 2), 'incoming slide should finish cleanly');
  console.log('PASS  left swipe 150px from an option: 1 -> 2, touchstart/move/end fired, answer count stays 0');
  console.log('PASS  continuous two-stage page slide: old card out, next card in, both transitions observed');

  await swipeRight(page, cdp, 150);
  s = await state(page);
  assert.equal(s.curId, 1, 'right swipe should move to previous question');
  assert.equal(s.records, 0, 'right swipe must not answer an option');
  assert.equal(s.selected.length, 0);
  console.log('PASS  right swipe 150px from an option: 2 -> 1, answer count stays 0');

  await swipeLeft(page, cdp, 63);
  s = await state(page);
  assert.equal(s.curId, 1, '63px left swipe must not switch');
  assert.equal(s.records, 0, 'sub-threshold swipe must suppress the synthetic click');
  assert.equal(s.transform, '', 'card must settle back after a cancelled swipe');
  await swipeLeft(page, cdp, 65);
  s = await state(page);
  assert.equal(s.curId, 2, '65px left swipe must switch');
  assert.equal(s.records, 0);
  console.log('PASS  strict 64px threshold: 63px does not switch, 65px switches, no accidental click');

  await swipeRight(page, cdp, 65);
  s = await state(page);
  assert.equal(s.curId, 1);
  assert.equal(s.records, 0);

  const g = await geometry(page);
  const y = g.option.top + Math.min(g.option.height / 2, 28);
  await gesture(page, cdp, g.card.right - 24, y, g.card.right - 29, y - 140);
  s = await state(page);
  assert.equal(s.curId, 1, 'vertical swipe must not switch question');
  assert.equal(s.records, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  console.log('PASS  vertical gesture does not change question');

  const g2 = await geometry(page);
  const cancelX = g2.card.right - 24;
  const cancelY = g2.option.top + Math.min(g2.option.height / 2, 28);
  await gesture(page, cdp, cancelX, cancelY, cancelX - 40, cancelY, { cancel: true });
  s = await state(page);
  assert.equal(s.curId, 1, 'touchcancel must not switch question');
  assert.equal(s.records, 0, 'touchcancel must suppress click');
  assert.equal(s.transform, '', 'touchcancel must reset card transform');
  await page.screenshot({ path: path.join(shots, 'quiz-mobile.png'), fullPage: false });
  console.log('PASS  touchcancel resets card, does not switch, and suppresses click');

  await sleep(550);
  const g3 = await geometry(page);
  const tapX = (g3.option.left + g3.option.right) / 2;
  const tapY = (g3.option.top + g3.option.bottom) / 2;
  await page.touchscreen.tap(tapX, tapY);
  await sleep(500);
  s = await state(page);
  assert.equal(s.records, 1, 'normal tap after the suppression window must still answer');
  assert.equal(s.curId, 1);
  console.log('PASS  normal option tap still works after the click-suppression window');

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#card .opt');
  s = await state(page);
  assert.equal(s.records, 1, 'answer progress should persist in localStorage');
  console.log('PASS  quiz progress persists across reload');

  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#card .opt');
  let day = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    bodyColor: getComputedStyle(document.body).color,
    cardBg: getComputedStyle(document.getElementById('card')).backgroundColor,
    buttonText: document.getElementById('themeBtn').textContent,
  }));
  assert.equal(day.theme, 'day');
  assert.equal(day.bodyBg, 'rgb(244, 246, 248)');
  assert.equal(day.bodyColor, 'rgb(28, 39, 51)');
  assert.equal(day.cardBg, 'rgb(255, 255, 255)');
  assert.ok(day.buttonText.includes('夜间'));
  await page.screenshot({ path: path.join(shots, 'quiz-day.png'), fullPage: false });
  console.log('PASS  day theme applies light background and dark text');

  await page.locator('#themeBtn').click();
  await sleep(350);
  let night = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    bodyColor: getComputedStyle(document.body).color,
    cardBg: getComputedStyle(document.getElementById('card')).backgroundColor,
    buttonText: document.getElementById('themeBtn').textContent,
    storedTheme: JSON.parse(localStorage.getItem('embedded-quiz-238-v1')).theme,
  }));
  assert.equal(night.theme, 'night');
  assert.equal(night.bodyBg, 'rgb(0, 0, 0)');
  assert.equal(night.bodyColor, 'rgb(245, 245, 247)');
  assert.equal(night.cardBg, 'rgb(17, 18, 20)');
  assert.equal(night.storedTheme, 'night');
  assert.ok(night.buttonText.includes('日间'));
  await sleep(300);
  await page.screenshot({ path: path.join(shots, 'quiz-night.png'), fullPage: false });
  console.log('PASS  night theme applies pure-black page, white text, and dark card');

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#card .opt');
  night = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    buttonText: document.getElementById('themeBtn').textContent,
  }));
  assert.equal(night.theme, 'night');
  assert.equal(night.bodyBg, 'rgb(0, 0, 0)');
  assert.ok(night.buttonText.includes('日间'));
  console.log('PASS  night theme survives reload');

  await page.locator('#themeBtn').click();
  await sleep(350);
  day = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    storedTheme: JSON.parse(localStorage.getItem('embedded-quiz-238-v1')).theme,
    buttonText: document.getElementById('themeBtn').textContent,
  }));
  assert.equal(day.theme, 'day');
  assert.equal(day.bodyBg, 'rgb(244, 246, 248)');
  assert.equal(day.storedTheme, 'day');
  assert.ok(day.buttonText.includes('夜间'));
  console.log('PASS  switching back to day theme works and is saved');

  const chapterOne = await page.evaluate(() => QUESTIONS.find((q) => q.id === 1).chapter);
  await page.evaluate((chapter) => {
    S.records = {
      1: { picked: ['A'], result: 'wrong' },
      2: { picked: ['D'], result: 'right' },
      6: { picked: ['A'], result: 'wrong' },
      7: { picked: ['B'], result: 'right' },
    };
    S.favs = [6];
    S.chapter = '';
    S.filter = 'all';
    S.curId = 1;
    selected = [];
    render();
    document.getElementById('chapter').value = '';
  }, chapterOne);
  await page.locator('#sheetBtn').click();
  assert.equal(await page.locator('#sheetStats').textContent(), '已答 4 / 238 题');
  await page.locator('#resetBtn').click();
  assert.ok((await page.locator('#resetContext').textContent()).includes('全部章节'));
  assert.equal(await page.locator('#resetAll').isVisible(), false, 'all-records option is redundant when all chapters are already selected');
  assert.ok((await page.locator('#resetCurrent').innerText()).includes('已答 4 题'));
  assert.ok((await page.locator('#resetWrong').innerText()).includes('错题 2 题'));
  await page.locator('#resetClose').click();
  console.log('PASS  reset dialog shows current-scope, wrong-only, and all-records counts');

  await page.selectOption('#chapter', { label: chapterOne });
  await page.locator('#sheetBtn').click();
  await page.locator('#resetBtn').click();
  assert.ok((await page.locator('#resetContext').textContent()).includes(chapterOne));
  assert.ok((await page.locator('#resetCurrent').innerText()).includes('已答 2 题'));
  assert.equal(await page.locator('#resetAll').isVisible(), true);
  await page.locator('#resetCurrent').click();
  assert.ok((await page.locator('#resetConfirmText').innerText()).includes('2'));
  await page.locator('#resetDo').click();
  await sleep(250);
  let resetState = await page.evaluate(() => ({
    ids: Object.keys(S.records).map(Number).sort((a, b) => a - b),
    favs: S.favs.slice(),
    chapter: S.chapter,
    filter: S.filter,
    curId: S.curId,
    theme: S.theme,
    toast: document.getElementById('toast').textContent,
  }));
  assert.deepEqual(resetState.ids, [6, 7], 'current-chapter reset must keep records from other chapters');
  assert.deepEqual(resetState.favs, [6]);
  assert.equal(resetState.chapter, chapterOne);
  assert.equal(resetState.filter, 'all');
  assert.equal(resetState.curId, 1);
  assert.equal(resetState.theme, 'day');
  assert.ok(resetState.toast.includes('已重置'));
  console.log('PASS  redo current chapter clears only that chapter and keeps favorites/theme/other chapters');

  await page.locator('#sheetBtn').click();
  await page.locator('#resetBtn').click();
  assert.ok((await page.locator('#resetWrong').innerText()).includes('错题 1 题'));
  await page.locator('#resetWrong').click();
  await page.locator('#resetDo').click();
  await sleep(250);
  resetState = await page.evaluate(() => ({
    ids: Object.keys(S.records).map(Number).sort((a, b) => a - b),
    favs: S.favs.slice(),
    theme: S.theme,
  }));
  assert.deepEqual(resetState.ids, [7], 'wrong-only reset must keep correctly answered questions');
  assert.deepEqual(resetState.favs, [6]);
  assert.equal(resetState.theme, 'day');
  console.log('PASS  redo wrong questions clears only wrong records and preserves correct answers');

  await page.locator('#sheetBtn').click();
  await page.locator('#resetBtn').click();
  await page.locator('#resetAll').click();
  assert.ok((await page.locator('#resetConfirmText').innerText()).includes('全库'));
  await page.locator('#resetDo').click();
  await sleep(250);
  resetState = await page.evaluate(() => ({
    count: Object.keys(S.records).length,
    favs: S.favs.slice(),
    chapter: S.chapter,
    theme: S.theme,
    toast: document.getElementById('toast').textContent,
  }));
  assert.equal(resetState.count, 0);
  assert.deepEqual(resetState.favs, [6]);
  assert.equal(resetState.chapter, chapterOne);
  assert.equal(resetState.theme, 'day');
  assert.ok(resetState.toast.includes('已清空'));
  await page.locator('#sheetBtn').click();
  await page.locator('#resetBtn').click();
  assert.equal(await page.locator('#resetCurrent').isDisabled(), true);
  assert.equal(await page.locator('#resetWrong').isDisabled(), true);
  assert.equal(await page.locator('#resetAll').isDisabled(), true);
  await page.locator('#resetClose').click();
  console.log('PASS  clear-all removes every answer record, preserves favorites and chapter, and disables empty resets');

  await page.locator('#themeBtn').click();
  await page.locator('#sheetBtn').click();
  await page.locator('#resetBtn').click();
  await page.screenshot({ path: path.join(shots, 'quiz-reset-night.png'), fullPage: false });
  await page.locator('#resetClose').click();
  await page.locator('#themeBtn').click();

  const androidPage = await context.newPage();
  androidPage.on('pageerror', (error) => consoleErrors.push('android bridge: ' + String(error)));
  await androidPage.addInitScript(() => {
    window.__androidBridge = { themes: [], saves: 0 };
    window.AndroidQuizStorage = {
      load() { return window.name || ''; },
      save(json) {
        window.name = json;
        window.__androidBridge.saves += 1;
      },
      setTheme(night) { window.__androidBridge.themes.push(Boolean(night)); },
    };
  });
  await androidPage.goto(page.__url, { waitUntil: 'load' });
  await androidPage.waitForSelector('#card .opt');
  await androidPage.evaluate(() => {
    localStorage.setItem('android-probe', 'persisted-through-native-bridge');
  });
  let androidState = await androidPage.evaluate(() => ({
    saved: window.AndroidQuizStorage.load(),
    themes: window.__androidBridge.themes.slice(),
    saves: window.__androidBridge.saves,
    theme: document.documentElement.dataset.theme,
  }));
  assert.ok(androidState.saved.includes('persisted-through-native-bridge'));
  assert.ok(androidState.saves >= 1);
  assert.equal(androidState.themes.at(-1), false);
  assert.equal(androidState.theme, 'day');
  await androidPage.reload({ waitUntil: 'load' });
  await androidPage.waitForSelector('#card .opt');
  await androidPage.locator('#themeBtn').click();
  await sleep(300);
  androidState = await androidPage.evaluate(() => ({
    probe: localStorage.getItem('android-probe'),
    saved: window.AndroidQuizStorage.load(),
    themes: window.__androidBridge.themes.slice(),
    theme: document.documentElement.dataset.theme,
    bodyBg: getComputedStyle(document.body).backgroundColor,
  }));
  assert.equal(androidState.probe, 'persisted-through-native-bridge', 'Android bridge must back the synchronous localStorage API');
  const androidStored = JSON.parse(androidState.saved);
  assert.equal(JSON.parse(androidStored['embedded-quiz-238-v1']).theme, 'night');
  assert.equal(androidState.themes.at(-1), true, 'night theme must notify Android system bars');
  assert.equal(androidState.theme, 'night');
  assert.equal(androidState.bodyBg, 'rgb(0, 0, 0)');
  await androidPage.reload({ waitUntil: 'load' });
  await androidPage.waitForSelector('#card .opt');
  androidState = await androidPage.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    themes: window.__androidBridge.themes.slice(),
    bodyBg: getComputedStyle(document.body).backgroundColor,
  }));
  assert.equal(androidState.theme, 'night', 'Android bridge must restore the saved night theme before first paint');
  assert.equal(androidState.themes.at(-1), true);
  assert.equal(androidState.bodyBg, 'rgb(0, 0, 0)');
  await androidPage.close();
  console.log('PASS  Android native storage bridge, theme sync and night restore work end-to-end');

  assert.deepEqual(consoleErrors, [], `unexpected browser errors: ${consoleErrors.join('; ')}`);
  await browser.close();
  server.close();
  console.log('ALL BROWSER TESTS PASSED');
})().catch((error) => {
  console.error(error.stack || error);
  process.exit(1);
});
