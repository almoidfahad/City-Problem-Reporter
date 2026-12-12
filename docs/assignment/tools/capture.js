// Captures the 12 output screenshots of the running app (http://localhost:3000).
// Demo credentials come from DEMO_CITIZEN_EMAIL / DEMO_CITIZEN_PASSWORD / DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD.
// Usage: LD_LIBRARY_PATH=/tmp/asg/libs/lib node capture.js [only-name ...]
const { launch, settle, login, twemojify } = require('./capture-lib');
const fs = require('fs');
const OUT = '/tmp/asg/raw';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:3000';
const ONLY = process.argv.slice(2);
const want = (n) => !ONLY.length || ONLY.some((o) => n.includes(o));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POTHOLE = '6d03bba5-b6d6-4026-bcd6-c7a36ccde476';
const WATERLOG = 'd93cf4c9-a921-4f31-a1f1-dac0f8d9b32e';
const MIRPUR = { latitude: 23.8069, longitude: 90.3687, accuracy: 12 };
const meta = {};

async function shot(page, name, urlPath) {
  await settle(page, 400);
  await twemojify(page);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  meta[name] = urlPath;
  console.log('captured', name);
}
async function go(page, p, wait = 1200) {
  await page.goto(BASE + p, { waitUntil: 'networkidle0' });
  await page.evaluate(() => { document.querySelectorAll('[data-chat-teaser]').forEach((e) => e.remove()); });
  await settle(page, wait);
}
async function grantGeo(browser, page) {
  await browser.defaultBrowserContext().overridePermissions(BASE, ['geolocation']);
  await page.setGeolocation(MIRPUR);
}

(async () => {
  // ---------- Public pages ----------
  {
    const { browser, page } = await launch({ width: 1280, height: 800, dpr: 2 });
    page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 160)));
    if (want('01-homepage')) { await go(page, '/', 1600); await shot(page, '01-homepage', '/'); }
    if (want('02-register')) {
      await go(page, '/register');
      for (const [sel, v] of [['#name', 'Almoid Fahad'], ['#email', 'fahad@example.com'], ['#phone', '01712345678']]) {
        if (await page.$(sel)) await page.type(sel, v);
      }
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await shot(page, '02-register', '/register');
    }
    if (want('03-login')) {
      await go(page, '/login');
      await page.type('#email', 'citizen@city.com');
      await page.type('#password', process.env.DEMO_CITIZEN_PASSWORD || '');
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await shot(page, '03-login', '/login');
    }
    if (want('06-complaint-detail')) {
      await go(page, `/complaint/${POTHOLE}`, 1500);
      await page.evaluate(() => {
        const m = (window.__maps || [])[0];
        if (m) m.setView([23.8069, 90.3687], 16, { animate: false });
        window.scrollTo(0, 745);
      });
      await new Promise((r) => setTimeout(r, 1600));
      await shot(page, '06-complaint-detail', `/complaint/${POTHOLE.slice(0, 8)}…`);
    }
    if (want('07-public-map')) {
      await go(page, '/map', 1500);
      await page.evaluate(() => {
        const m = (window.__maps || [])[0];
        if (m) { m.options.zoomSnap = 0.25; m.setView([23.776, 90.392], 13.5, { animate: false }); }
      });
      await sleep(1500);
      await shot(page, '07-public-map', '/map');
    }
    if (want('11-track')) { await go(page, `/track?id=${WATERLOG}`); await shot(page, '11-track', `/track?id=${WATERLOG.slice(0, 8)}…`); }
    await browser.close();
  }

  // ---------- Citizen pages ----------
  if (ONLY.length === 0 || ['04', '05', '10', '12'].some((k) => ONLY.some((o) => o.includes(k)))) {
    const { browser, page } = await launch({ width: 1280, height: 800, dpr: 2 });
    page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 160)));
    await login(page, process.env.DEMO_CITIZEN_EMAIL, process.env.DEMO_CITIZEN_PASSWORD);
    await grantGeo(browser, page);
    if (want('04-report-form')) {
      await go(page, '/complaints/new', 1500);
      await page.type('#title', 'মিরপুর ১০ গোলচত্বরে রাস্তায় বড় গর্ত');
      await page.click('input[name=category][value=POTHOLE]', { delay: 10 }).catch(async () => {
        await page.evaluate(() => { const r = document.querySelector('input[name=category][value=POTHOLE]'); r.closest('label').click(); });
      });
      await page.type('#description', 'গোলচত্বরের পূর্ব পাশে প্রায় দুই ফুট চওড়া গভীর গর্ত তৈরি হয়েছে। রাতে রিকশা ও মোটরসাইকেল দুর্ঘটনার ঝুঁকি বাড়ছে।');
      const detect = await page.$('[data-detect-location]');
      if (detect) { await detect.click(); await sleep(2500); }
      await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
      await shot(page, '04-report-form', '/complaints/new');
    }
    if (want('05-my-complaints')) { await go(page, '/complaints/my', 1500); await shot(page, '05-my-complaints', '/complaints/my'); }
    if (want('10-ai-chatbot')) {
      await go(page, '/dashboard', 1200);
      await page.click('[data-chat-open]');
      await sleep(1200);
      await page.type('[data-chat-input]', 'আমাদের এলাকার রাস্তায় বিশাল গর্ত হয়েছে, গাড়ি চলতে খুব সমস্যা হচ্ছে।');
      await page.click('[data-chat-send]');
      await page.waitForSelector('[data-chip="location"]', { timeout: 20000 });
      await sleep(800);
      await page.click('[data-chip="location"]');
      await page.waitForFunction(() => /নিশ্চিত/.test(document.querySelector('[data-chat-log]').innerText), { timeout: 25000 });
      await sleep(1500);
      await page.evaluate(() => { const l = document.querySelector('[data-chat-log]'); l.scrollTop = l.scrollHeight; document.activeElement && document.activeElement.blur(); });
      await shot(page, '10-ai-chatbot', '/dashboard');
    }
    if (want('12-dark-mode')) {
      await page.evaluate(() => localStorage.setItem('theme', 'dark'));
      await go(page, '/dashboard', 1500);
      await shot(page, '12-dark-mode', '/dashboard');
      await page.evaluate(() => localStorage.removeItem('theme'));
    }
    await browser.close();
  }

  // ---------- Admin pages ----------
  if (want('08-admin-dashboard') || want('09-admin-manage')) {
    const { browser, page } = await launch({ width: 1280, height: 800, dpr: 2 });
    page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 160)));
    await login(page, process.env.DEMO_ADMIN_EMAIL, process.env.DEMO_ADMIN_PASSWORD);
    if (want('08-admin-dashboard')) { await go(page, '/admin', 2200); await shot(page, '08-admin-dashboard', '/admin'); }
    if (want('09-admin-manage')) { await go(page, '/admin/complaints', 1500); await shot(page, '09-admin-manage', '/admin/complaints'); }
    await browser.close();
  }
  const metaFile = `${OUT}/meta.json`;
  const prev = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  fs.writeFileSync(metaFile, JSON.stringify({ ...prev, ...meta }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
