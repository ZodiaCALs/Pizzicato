// Helpers for driving the Pizzicato web build like a person would: find buttons
// and fields by the names a screen reader would read, tap only what is really on
// top (screens underneath stay in the page), and wait for text to show.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const SHOTS = process.env.SHOTS ?? path.join(os.tmpdir(), 'pizzicato-web-smoke');
fs.mkdirSync(SHOTS, { recursive: true });
const BASE = process.env.BASE ?? 'http://localhost:8081';
const SCHEME = process.env.SCHEME === 'dark' ? 'dark' : 'light';
let shotNo = 0;

async function phone(browser, name, options = {}) {
  const context = await browser.newContext({
    viewport: { width: Number(process.env.WIDTH ?? 412), height: 860 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    colorScheme: SCHEME,
    timezoneId: 'America/New_York',
    ...options,
  });
  const page = await context.newPage();
  page.name = name;
  page.on('pageerror', (e) => console.log(`[${name}] PAGE ERROR:`, e.message));
  page.on('console', (m) => {
    const t = m.text();
    if (page.offline && /ERR_FAILED/.test(t)) return;
    if ((m.type() === 'error' || m.type() === 'warning') && !/useNativeDriver|"lock" option|DevTools/.test(t)) {
      console.log(`[${name}] console.${m.type()}:`, t.slice(0, 400), /^Failed to load/.test(t) ? m.location().url : '');
    }
  });
  // The app draws its own alerts; a browser dialog would mean something slipped through.
  page.on('dialog', async (d) => {
    console.log(`[${name}] UNEXPECTED BROWSER DIALOG:`, d.message());
    await d.accept();
  });
  return page;
}

// The same phone, with everything on it, in another time zone.
async function travel(browser, page, timezoneId) {
  const storageState = await page.context().storageState();
  await page.context().close();
  return phone(browser, page.name, { timezoneId, storageState });
}

// What a clock in a time zone shows: { day: 'Fri 25 Dec', time: '23:00' }, in the app's own words.
function clock(when, timeZone) {
  const options = { hourCycle: 'h23', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone };
  const parts = (at) => Object.fromEntries(new Intl.DateTimeFormat('en-US', options).formatToParts(at).map((p) => [p.type, p.value]));
  const at = parts(new Date(when));
  const year = at.year === parts(new Date()).year ? '' : ` ${at.year}`;
  return { day: `${at.weekday} ${at.day} ${at.month}${year}`, time: `${at.hour}:${at.minute}` };
}

// The moment today at which a clock in a time zone shows a time.
function at(time, timeZone) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  const guess = Date.parse(`${today}T${time}:00Z`);
  const shown = (when) => Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' }).format(when).replace(' ', 'T')}Z`);
  return guess - (shown(guess) - guess);
}

async function shot(page, label) {
  await page.waitForTimeout(500);
  const file = `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${page.name}-${label}.png`;
  await page.screenshot({ path: file });
  return file;
}

// The matches of `locator` that are on screen and not covered by anything,
// scrolling each into the middle of its list first if needed.
async function onTop(page, locator, what, { last = false, timeout = 15000 } = {}) {
  const until = Date.now() + timeout;
  while (true) {
    const found = [];
    const n = await locator.count();
    for (let i = 0; i < n; i++) {
      const el = locator.nth(i);
      const hit = await el
        .evaluate((node) => {
          if (!node.checkVisibility()) return false;
          const test = () => {
            const r = node.getBoundingClientRect();
            if (!r.width || !r.height) return false;
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return !!top && (node === top || node.contains(top));
          };
          if (test()) return true;
          node.scrollIntoView({ block: 'center' });
          return test();
        })
        .catch(() => false);
      if (hit) {
        found.push(el);
        if (!last) break;
      }
    }
    if (found.length) return last ? found[found.length - 1] : found[0];
    if (Date.now() > until) throw new Error(`[${page.name}] nothing on screen for ${what}`);
    await page.waitForTimeout(250);
  }
}

// Anything a person could tap that reads `name`: its label, or its text.
function named(page, name, exact) {
  let loc = page.getByText(name, { exact });
  for (const role of ['button', 'link', 'tab', 'checkbox', 'radio', 'switch']) {
    loc = loc.or(page.getByRole(role, { name, exact }));
  }
  return loc;
}

async function tap(page, name, exact = true) {
  await (await onTop(page, named(page, name, exact), `"${name}"`)).click();
}

// A fast double tap, which should do no more than one tap.
async function tapTwice(page, name) {
  await (await onTop(page, named(page, name, true), `"${name}"`)).dblclick();
}

// The last match on the screen, e.g. a form's Approve button below the
// Approve/Decline switch.
async function tapLast(page, name) {
  await (await onTop(page, named(page, name, true), `"${name}"`, { last: true })).click();
}

// A text box, found by its label (fields without a visible label are labelled
// with their placeholder).
async function field(page, label, timeout) {
  const boxes = page.locator('input, textarea').and(page.getByLabel(label, { exact: true }));
  return onTop(page, boxes, `the field "${label}"`, { timeout });
}

async function fill(page, label, value) {
  await (await field(page, label)).fill(value);
}

async function check(page, role, name) {
  await (await onTop(page, page.getByRole(role, { name, exact: true }), `the ${role} "${name}"`)).click();
}

function visibleText(page, text, exact = true) {
  return page.getByText(text, { exact }).filter({ visible: true }).first();
}

async function see(page, text, timeout = 15000) {
  await visibleText(page, text, false).waitFor({ timeout });
}

// Tab names gain ", 2 new" when there is something new, so match the start.
async function tab(page, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await (await onTop(page, page.getByRole('tab', { name: new RegExp(`^${escaped}(,|$)`) }), `the ${name} tab`)).click();
}

async function signIn(page, username, password) {
  await page.goto(`${BASE}/`);
  await visibleText(page, 'Sign In').waitFor({ timeout: 60000 });
  await fill(page, 'Username', username);
  await fill(page, 'Password', password);
  await tap(page, 'Sign In');
}

// Cuts the page off from the server (never from the app's own files), and back.
// The server can also stay silent, or answer everything with an error number.
const SERVER = /^https?:\/\/[^/]+\/(rest|auth|functions)\/v1\//;
async function goOffline(page, how = 'no connection') {
  page.offline = true;
  await page.route(SERVER, (route) => {
    if (how === 'silent') return;
    if (how === 'no connection') return route.abort();
    return route.fulfill({ status: how, headers: { 'access-control-allow-origin': '*' }, body: 'Unavailable' });
  });
}
async function goOnline(page) {
  await page.unroute(SERVER);
  page.offline = false;
}

// Puts the app in the background for a moment, and returns what it kept for its next start. By the phone's clock,
// that can be for longer.
async function leave(page, seconds = 1) {
  return page.evaluate(async (longer) => {
    const become = (value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    become('hidden');
    await new Promise((resolve) => setTimeout(resolve, 1000)); // it still loads what has changed
    const saved = localStorage.getItem('pizzicato.last-visit') ?? '';
    const now = Date.now;
    Date.now = () => now() + longer;
    become('visible');
    return saved;
  }, (seconds - 1) * 1000);
}

// Gives a phone a screen lock, so that the app is locked as well. The test says what comes of the next questions.
async function addScreenLock(page) {
  const lock = { asked: 0, answer: 'passed' };
  await page.exposeFunction('askPhone', () => {
    lock.asked += 1;
    return lock.answer;
  });
  return lock;
}

// A photo as large as a phone's camera makes them.
async function makePhoto(page) {
  const url = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 2400, height: 1800 });
    const g = canvas.getContext('2d');
    const colors = g.createLinearGradient(0, 0, 2400, 1800);
    colors.addColorStop(0, '#f5a623');
    colors.addColorStop(1, '#5856d6');
    g.fillStyle = colors;
    g.fillRect(0, 0, 2400, 1800);
    return canvas.toDataURL('image/jpeg', 0.9);
  });
  return Buffer.from(url.split(',')[1], 'base64');
}

// Waits for a photo that is `pixels` wide in reality, whatever its size on screen.
async function seePhoto(page, pixels) {
  await page
    .waitForFunction(
      (width) => [...document.images].some((image) => image.checkVisibility() && image.naturalWidth === width),
      pixels,
      { timeout: 15000 },
    )
    .catch(async () => {
      const widths = await page.evaluate(() => [...document.images].filter((i) => i.checkVisibility()).map((i) => i.naturalWidth));
      throw new Error(`[${page.name}] no photo ${pixels} pixels wide, only: ${widths.join(', ') || 'none'}`);
    });
}

async function back(page) {
  await (await onTop(page, page.getByRole('button', { name: 'Back', exact: true }), 'the Back button')).click();
}

function step(name) {
  console.log(`\n== ${name}`);
}

module.exports = {
  chromium,
  phone,
  travel,
  clock,
  at,
  shot,
  onTop,
  field,
  fill,
  check,
  tap,
  tapTwice,
  tapLast,
  see,
  tab,
  back,
  signIn,
  step,
  visibleText,
  goOffline,
  goOnline,
  leave,
  addScreenLock,
  makePhoto,
  seePhoto,
  BASE,
};
