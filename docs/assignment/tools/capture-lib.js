// Shared browser setup for offline screenshots of the local app.
const chromium = require('@sparticuz/chromium').default || require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const NM = '/tmp/asg/node_modules';
const font = (p) => fs.readFileSync(path.join(NM, '@fontsource', p));
const TW = fs.readFileSync('/tmp/asg/tw-out.css', 'utf8') +
  "\nbody,.font-sans{font-family:Inter,'Hind Siliguri',ui-sans-serif,system-ui,sans-serif,'Noto Color Emoji'}.font-bangla{font-family:'Hind Siliguri',Inter,sans-serif,'Noto Color Emoji'}";
const LEAFLET_JS = fs.readFileSync(path.join(NM, 'leaflet/dist/leaflet.js'), 'utf8');
// Patch Leaflet as soon as it assigns window.L (the original file keeps its SRI hash valid).
const BASEMAP_HOOK =
  'window.__CPR_ROADS__=' + fs.readFileSync('/tmp/asg/roads.json', 'utf8') + ';' +
  '(function(){var _L;Object.defineProperty(window,"L",{configurable:true,get:function(){return _L;},set:function(v){_L=v;if(v&&v.GridLayer&&!v.__patched){v.__patched=true;(function(){' +
  fs.readFileSync('/tmp/asg/basemap.js', 'utf8') + '})();}}});})();';
const LEAFLET_CSS = fs.readFileSync(path.join(NM, 'leaflet/dist/leaflet.css'), 'utf8');
const CHART_JS = fs.readFileSync(path.join(NM, 'chart.js/dist/chart.umd.js'), 'utf8');

const ff = (fam, file, w) => `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(https://fonts.gstatic.com/local/${file}) format('woff2');}`;
const FONT_CSS = [
  ...[400, 500, 600, 700, 800].map((w) => ff('Inter', `inter/files/inter-latin-${w}-normal.woff2`, w)),
  ...[400, 500, 600, 700].flatMap((w) => [
    ff('Hind Siliguri', `hind-siliguri/files/hind-siliguri-bengali-${w}-normal.woff2`, w),
    ff('Hind Siliguri', `hind-siliguri/files/hind-siliguri-latin-${w}-normal.woff2`, w),
  ]),
].join('\n') + '\n' +
  fs.readFileSync(path.join(NM, '@fontsource/noto-color-emoji/index.css'), 'utf8')
    .replace(/url\(\.\/files\//g, 'url(https://fonts.gstatic.com/local/noto-color-emoji/files/')
    .replace(/,\s*url\([^)]*\.woff\) format\('woff'\)/g, '');
// Tailwind Play CDN replacement: inject the pre-compiled stylesheet and accept the inline config.
const TW_JS = `window.tailwind={config:{}};(function(){var s=document.createElement('style');s.id='tw-compiled';s.textContent=${JSON.stringify(TW)};document.head.appendChild(s);})();`;

async function launch(opts = {}) {
  let browser;
  for (let attempt = 1; ; attempt++) {
    try {
      browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, '--lang=bn-BD'], headless: true });
      break;
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  const page = await browser.newPage();
  await page.setBypassCSP(true);
  await page.evaluateOnNewDocument(BASEMAP_HOOK);
  await page.setViewport({ width: opts.width || 1440, height: opts.height || 900, deviceScaleFactor: opts.dpr || 1 });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    const ok = (body, type) => req.respond({ status: 200, contentType: type, body, headers: { 'access-control-allow-origin': '*' } });
    if (url.startsWith('http://localhost:3000/api/geocode/reverse'))
      return ok(JSON.stringify({ success: true, message: 'OK', data: { address: 'Mirpur 10 Roundabout, Mirpur, Dhaka 1216' } }), 'application/json');
    if (url.startsWith('http://localhost:3000') || url.startsWith('data:') || url.startsWith('blob:')) return req.continue();
    if (url.startsWith('https://twemoji.local/')) {
      const f = path.join(NM, '@twemoji/svg', url.split('/').pop());
      return fs.existsSync(f) ? ok(fs.readFileSync(f), 'image/svg+xml') : req.respond({ status: 404, body: '' });
    }
    if (url.startsWith('https://cdn.tailwindcss.com')) return ok(TW_JS, 'application/javascript');
    if (url.startsWith('https://fonts.googleapis.com/css2')) return ok(FONT_CSS, 'text/css');
    if (url.startsWith('https://fonts.gstatic.com/local/')) return ok(font(url.split('/local/')[1]), 'font/woff2');
    if (url.includes('leaflet') && url.endsWith('leaflet.js')) return ok(LEAFLET_JS, 'application/javascript');
    if (url.includes('leaflet') && url.endsWith('leaflet.css')) return ok(LEAFLET_CSS, 'text/css');
    if (url.includes('chart.js') || url.includes('chart.umd')) return ok(CHART_JS, 'application/javascript');
    return req.abort();
  });
  return { browser, page };
}

// The bundled Chromium cannot paint colour-emoji fonts, so swap emoji for Twemoji SVG images.
async function twemojify(page) {
  await page.evaluate(() => {
    const re = /\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) { re.lastIndex = 0; if (re.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode); }
    re.lastIndex = 0;
    nodes.forEach((n) => {
      if (n.parentElement && /^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(n.parentElement.tagName)) return;
      const frag = document.createDocumentFragment();
      let last = 0;
      n.nodeValue.replace(re, (m, off) => {
        frag.appendChild(document.createTextNode(n.nodeValue.slice(last, off)));
        const cps = [...m].map((c) => c.codePointAt(0)).filter((c) => c !== 0xfe0f).map((c) => c.toString(16));
        const img = document.createElement('img');
        img.src = 'https://twemoji.local/' + cps.join('-') + '.svg';
        img.alt = m;
        img.style.cssText = 'display:inline-block;height:1.1em;width:1.1em;vertical-align:-0.2em;margin:0 .05em';
        frag.appendChild(img);
        last = off + m.length;
        return m;
      });
      frag.appendChild(document.createTextNode(n.nodeValue.slice(last)));
      n.parentNode.replaceChild(frag, n);
    });
  });
  await new Promise((r) => setTimeout(r, 400));
}

async function settle(page, ms = 1200) {
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, ms));
}

async function login(page, email, password) {
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle0' });
  await page.type('#email', email);
  await page.type('#password', password);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('button[type=submit][data-submit]')]);
}

module.exports = { launch, settle, login, twemojify };
