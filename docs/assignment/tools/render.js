const chromium=require('@sparticuz/chromium').default||require('@sparticuz/chromium');const p=require('puppeteer-core');const path=require('path');
const F='file:///tmp/asg/node_modules/@fontsource/';
const ff=(fam,pkg,file,w,s='normal')=>`@font-face{font-family:"${fam}";src:url(${F}${pkg}/files/${file}) format("woff2");font-weight:${w};font-style:${s}}`;
const fonts=[
 ...['400','700'].flatMap(w=>[ff('Times New Roman','tinos',`tinos-latin-${w}-normal.woff2`,w),ff('Times New Roman','tinos',`tinos-latin-${w}-italic.woff2`,w,'italic')]),
 ...['400','500','600','700'].flatMap(w=>[ff('Hind Siliguri','hind-siliguri',`hind-siliguri-bengali-${w}-normal.woff2`,w),ff('Hind Siliguri','hind-siliguri',`hind-siliguri-latin-${w}-normal.woff2`,w),ff('Segoe UI','hind-siliguri',`hind-siliguri-latin-${w}-normal.woff2`,w)]),
 ...['400','600'].map(w=>ff('JetBrains Mono','jetbrains-mono',`jetbrains-mono-latin-${w}-normal.woff2`,w)),
].join('\n');
(async()=>{
 const html=process.argv[2]; const pdf=process.argv[3]; const shots=process.argv[4];
 const b=await p.launch({executablePath:await chromium.executablePath(),args:[...chromium.args,'--allow-file-access-from-files'],headless:true});
 const pg=await b.newPage(); await pg.setViewport({width:1000,height:1400,deviceScaleFactor:2});
 await pg.setRequestInterception(true); pg.on('request',r=>/^https?:/.test(r.url())?r.abort():r.continue());
 await pg.goto('file://'+html,{waitUntil:'load'}); await pg.addStyleTag({content:fonts}); await pg.evaluateHandle('document.fonts.ready'); await new Promise(r=>setTimeout(r,800));
 const rep=await pg.evaluate(()=>[...document.querySelectorAll('.page')].map((s,i)=>{const c=s.querySelector('.content');const top=c.getBoundingClientRect().top;let max=0;c.querySelectorAll('*').forEach(e=>{const r=e.getBoundingClientRect();if(r.height>0)max=Math.max(max,r.bottom-top)});return {p:i+1,over:c.scrollHeight>c.clientHeight+1,fill:Math.round(max/c.clientHeight*100)}}));
 console.log(rep.map(r=>`${r.p}:${r.fill}%${r.over?' OVERFLOW':''}`).join('  '));
 if(pdf){await pg.emulateMediaType('print');await pg.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});}
 if(shots){await pg.emulateMediaType('screen');const els=await pg.$$('.vsc');const names=await pg.$$eval('.vsc-fig',fs=>fs.map(f=>f.querySelector('.vsc-tab').textContent.replace('✕','').replace(/^(TS|JS|SQL)/,'').trim()));
  require('fs').mkdirSync(shots,{recursive:true});for(let i=0;i<els.length;i++){await els[i].screenshot({path:path.join(shots,`code-${i+1}-${names[i].replace(/\W+/g,'-')}.png`)});}}
 if(process.argv[5]){await pg.emulateMediaType('print');for(const n of process.argv[5].split(',')){const el=await pg.$('#page-'+n);await el.screenshot({path:`/tmp/asg/page-${n}.png`});}}
 await b.close();})().catch(e=>{console.error(e);process.exit(1)});
