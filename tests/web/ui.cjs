// Helpers for driving the Pizzicato web build like a person would: find fields
// by their label, tap what is on screen, and wait for text to show.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const SHOTS = process.env.SHOTS ?? path.join(os.tmpdir(), 'pizzicato-web-smoke');
fs.mkdirSync(SHOTS, { recursive: true });
const BASE = process.env.BASE ?? 'http://localhost:8081';
let shotNo = 0;

async function phone(browser, name) {
  const context = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  page.name = name;
  page.on('pageerror', (e) => console.log(`[${name}] PAGE ERROR:`, e.message));
  page.on('console', (m) => {
    const t = m.text();
    if ((m.type() === 'error' || m.type() === 'warning') && !/useNativeDriver|"lock" option|DevTools/.test(t)) console.log(`[${name}] console.${m.type()}:`, t.slice(0, 400));
  });
  page.on('dialog', async (d) => {
    console.log(`[${name}] DIALOG:`, d.message());
    await d.accept();
  });
  return page;
}

async function shot(page, label) {
  await page.waitForTimeout(500);
  const file = `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${page.name}-${label}.png`;
  await page.screenshot({ path: file });
  return file;
}

async function field(page, label) {
  for (let i = 0; i < 40; i++) {
    const found = await findField(page, label);
    if (found) return found;
    await page.waitForTimeout(250);
  }
  throw new Error(`[${page.name}] no field "${label}"`);
}

async function findField(page, label) {
  const id = await page.evaluate((label) => {
    for (const el of document.querySelectorAll('input:not([type=checkbox]), textarea')) {
      if (!el.checkVisibility()) continue;
      let n = el;
      for (let i = 0; i < 4 && n; i++) {
        n = n.parentElement;
        if (n && n.innerText.trim()) {
          if (n.innerText.trim().split('\n')[0] === label) {
            const id = 'f' + Math.random().toString(36).slice(2);
            el.setAttribute('data-smoke', id);
            return id;
          }
          break;
        }
      }
    }
    return null;
  }, label);
  return id ? page.locator(`[data-smoke="${id}"]`) : null;
}

async function fill(page, label, value) {
  const box = await field(page, label);
  await box.fill(value);
}

function visibleText(page, text, exact = true) {
  return page.getByText(text, { exact }).filter({ visible: true }).first();
}

async function tap(page, text, exact = true) {
  const target = visibleText(page, text, exact);
  await target.waitFor({ timeout: 15000 });
  await target.click();
}

// The last match on the screen, e.g. a form's submit button below a same-named tab.
async function tapLast(page, text) {
  const target = page.getByText(text, { exact: true }).filter({ visible: true }).last();
  await target.waitFor({ timeout: 15000 });
  await target.click();
}

async function see(page, text, timeout = 15000) {
  await visibleText(page, text, false).waitFor({ timeout });
}

async function tab(page, name) {
  const target = page.getByRole('tab', { name }).filter({ visible: true }).first();
  await target.click();
}

async function signIn(page, username, password) {
  await page.goto(`${BASE}/`);
  await visibleText(page, 'Sign in').waitFor({ timeout: 30000 });
  await fill(page, 'Username', username);
  await fill(page, 'Password', password);
  await tap(page, 'Sign in');
}

// Clicks the element with this accessible label that is really on top (tabs keep
// hidden copies of their headers).
async function tapLabel(page, label) {
  const all = page.getByLabel(label, { exact: true });
  for (let attempt = 0; attempt < 40; attempt++) {
    const n = await all.count();
    for (let i = 0; i < n; i++) {
      const el = all.nth(i);
      const onTop = await el.evaluate((node) => {
        const r = node.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!hit && (node === hit || node.contains(hit));
      }).catch(() => false);
      if (onTop) return el.click();
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`[${page.name}] nothing labelled "${label}" on top`);
}

async function back(page) {
  const button = page.getByRole('link', { name: /back$/i }).or(page.getByRole('button', { name: /back$/i })).filter({ visible: true }).first();
  await button.click();
}

function step(name) {
  console.log(`\n== ${name}`);
}

module.exports = { chromium, phone, shot, field, fill, tap, tapLast, tapLabel, see, tab, back, signIn, step, visibleText, BASE };
