// Wraps raw app captures in a Google Chrome (Windows) window frame.
// Usage: LD_LIBRARY_PATH=/tmp/asg/libs/lib node frame.js <rawDir> <outDir>
const chromium = require('@sparticuz/chromium').default || require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const RAW = process.argv[2] || '/tmp/asg/raw';
const OUT = process.argv[3] || '/home/user/City-Problem-Reporter/docs/assignment/images/screenshots';
const HOST = 'city-problem-reporter.vercel.app';
const APP = ' · নগর সেবা';
const SHOTS = [
  ['01-homepage', '/', 'হোম'],
  ['02-register', '/register', 'নিবন্ধন'],
  ['03-login', '/login', 'লগইন'],
  ['04-report-form', '/complaints/new', 'নতুন অভিযোগ'],
  ['05-my-complaints', '/complaints/my', 'আমার অভিযোগসমূহ'],
  ['06-complaint-detail', '/complaint/6d03bba5-b6d6-4026-bcd6-c7a36ccde476', 'অভিযোগের বিস্তারিত'],
  ['07-public-map', '/map', 'অভিযোগের মানচিত্র'],
  ['08-admin-dashboard', '/admin', 'অ্যাডমিন ড্যাশবোর্ড'],
  ['09-admin-manage', '/admin/complaints', 'অভিযোগ ব্যবস্থাপনা'],
  ['10-ai-chatbot', '/dashboard', 'আমার ড্যাশবোর্ড'],
  ['11-track', '/track?id=d93cf4c9-a921-4f31-a1f1-dac0f8d9b32e', 'অভিযোগ ট্র্যাক করুন'],
  ['12-dark-mode', '/dashboard', 'আমার ড্যাশবোর্ড', true],
];
const NM = '/tmp/asg/node_modules/@fontsource';
const b64 = (f) => fs.readFileSync(f).toString('base64');
const FONTS = [400, 500, 600].map((w) =>
  `@font-face{font-family:UI;font-weight:${w};src:url(data:font/woff2;base64,${b64(`${NM}/inter/files/inter-latin-${w}-normal.woff2`)}) format('woff2');}` +
  `@font-face{font-family:UI;font-weight:${w};unicode-range:U+0980-09FF,U+200C-200D,U+25CC;src:url(data:font/woff2;base64,${b64(`${NM}/hind-siliguri/files/hind-siliguri-bengali-${w}-normal.woff2`)}) format('woff2');}`
).join('');
const FAVICON = 'data:image/svg+xml;base64,' + b64('/home/user/City-Problem-Reporter/src/public/images/favicon.svg');

const I = {
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  fwd: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  ext: '<path d="M9 4h4v3a2 2 0 1 0 4 0V4h3v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4v-6h3a2 2 0 1 0 0-4H4V4z"/>',
  tune: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
};
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

function html(img, urlPath, title, dark) {
  const c = dark
    ? { strip: '#202124', tab: '#35363a', bar: '#35363a', omni: '#202124', fg: '#e8eaed', mute: '#9aa0a6', line: '#3c4043', host: '#e8eaed' }
    : { strip: '#dfe3e8', tab: '#ffffff', bar: '#ffffff', omni: '#eef1f4', fg: '#1f1f1f', mute: '#5f6368', line: '#d6d9dd', host: '#1f1f1f' };
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:transparent;font-family:UI,sans-serif;padding:0}
  .win{width:1280px;border-radius:10px;overflow:hidden;border:1px solid ${dark ? '#4a4d51' : '#c4c8cd'};background:${c.bar};color:${c.fg}}
  .strip{height:42px;background:${c.strip};display:flex;align-items:flex-end;padding-left:10px;position:relative}
  .tab{position:relative;height:34px;width:250px;background:${c.tab};border-radius:9px 9px 0 0;display:flex;align-items:center;gap:9px;padding:0 10px 0 13px;font-size:12.5px}
  .tab:before,.tab:after{content:"";position:absolute;bottom:0;width:10px;height:10px;background:transparent}
  .tab:before{left:-10px;border-bottom-right-radius:9px;box-shadow:4px 4px 0 4px ${c.tab}}
  .tab:after{right:-10px;border-bottom-left-radius:9px;box-shadow:-4px 4px 0 4px ${c.tab}}
  .tab img{width:16px;height:16px}
  .tab .t{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent)}
  .tab .x{color:${c.mute};font-size:15px;line-height:1}
  .tab2{height:34px;width:210px;white-space:nowrap;overflow:hidden;display:flex;align-items:center;gap:9px;padding:0 13px;font-size:12.5px;color:${c.mute};position:relative}
  .tab2:after{content:"";position:absolute;right:0;top:9px;bottom:9px;width:1px;background:${dark ? '#5f6368' : '#a8adb3'}}
  .tab2 .dot{width:16px;height:16px;border-radius:50%;background:${dark ? '#5f6368' : '#b9bec4'}}
  .plus{height:34px;width:34px;display:flex;align-items:center;justify-content:center;font-size:20px;color:${c.fg};font-weight:300}
  .ctrl{position:absolute;right:0;top:0;height:34px;display:flex}
  .ctrl span{width:46px;height:34px;display:flex;align-items:center;justify-content:center;color:${c.fg}}
  .bar{height:46px;display:flex;align-items:center;gap:4px;padding:0 10px;border-bottom:1px solid ${c.line}}
  .ib{width:32px;height:32px;display:flex;align-items:center;justify-content:center;color:${c.mute};border-radius:50%}
  .omni{flex:1;height:34px;border-radius:17px;background:${c.omni};display:flex;align-items:center;gap:10px;padding:0 6px 0 8px;margin:0 8px;font-size:14px}
  .tune{width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:${c.mute};background:${dark ? '#35363a' : '#fff'}}
  .url{flex:1;letter-spacing:.1px}
  .url b{font-weight:400;color:${c.host}} .url i{font-style:normal;color:${c.mute}}
  .av{width:26px;height:26px;border-radius:50%;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;margin:0 4px}
  .dots{width:24px;display:flex;flex-direction:column;align-items:center;gap:3px}.dots i{width:3.5px;height:3.5px;border-radius:50%;background:${c.mute}}
  .shot{display:block;width:1280px;height:800px}
  </style></head><body><div class="win" id="win">
  <div class="strip">
    <div class="tab"><img src="${FAVICON}"><span class="t">${title}${APP}</span><span class="x">✕</span></div>
    <div class="tab2" style="margin-left:10px"><span class="dot"></span><span>GitHub · almoidfahad/City-Problem-Reporter</span></div>
    <div class="plus">+</div>
    <div class="ctrl">
      <span><svg width="11" height="11" viewBox="0 0 11 11"><path d="M0 5.5h11" stroke="currentColor"/></svg></span>
      <span><svg width="11" height="11" viewBox="0 0 11 11"><rect x=".5" y=".5" width="10" height="10" fill="none" stroke="currentColor"/></svg></span>
      <span><svg width="11" height="11" viewBox="0 0 11 11"><path d="M0 0l11 11M11 0L0 11" stroke="currentColor"/></svg></span>
    </div>
  </div>
  <div class="bar">
    <span class="ib">${svg(I.back)}</span><span class="ib" style="opacity:.45">${svg(I.fwd)}</span><span class="ib">${svg(I.reload)}</span>
    <div class="omni"><span class="tune">${svg(I.tune, 15)}</span>
      <span class="url"><b>${HOST}</b><i>${urlPath === '/' ? '' : urlPath.replace(/&/g, '&amp;')}</i></span>
      <span class="ib" style="width:28px;height:28px">${svg(I.star, 17)}</span></div>
    <span class="ib">${svg(I.ext)}</span><span class="av">F</span><span class="dots"><i></i><i></i><i></i></span>
  </div>
  <img class="shot" src="${img}"></div></body></html>`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 1300, height: 960, deviceScaleFactor: 1.5 });
  const only = process.argv.slice(4);
  for (const [name, urlPath, title, dark] of SHOTS) {
    if (only.length && !only.some((o) => name.includes(o))) continue;
    const src = path.join(RAW, name + '.png');
    if (!fs.existsSync(src)) { console.warn('missing', src); continue; }
    await page.setContent(html('data:image/png;base64,' + b64(src), urlPath, title, dark), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const el = await page.$('#win');
    await el.screenshot({ path: path.join(OUT, name + '.png'), omitBackground: true });
    console.log('framed', name);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
