// Optional browser regression. Requires Playwright/Chromium in the test environment,
// not on the deployed site. PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE can point
// to the preinstalled browser tools. No external requests or real submissions.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {extname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../dist/client/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.pdf':'application/pdf','.xml':'application/xml'};
const server=createServer(async(req,res)=>{
 try{
  let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(path==='/contact')path='/contact.html';if(path==='/maghreb-political-titles/')path='/maghreb-political-titles.html';
  let filename=resolve(root,'.'+path);if(!filename.startsWith(root)&&filename!==root.slice(0,-1)){res.writeHead(404);res.end();return;}
  if((await stat(filename)).isDirectory())filename=resolve(filename,'index.html');
  const data=await readFile(filename);res.writeHead(200,{'content-type':mime[extname(filename)]||'application/octet-stream'});res.end(data);
 }catch{const data=await readFile(resolve(root,'404.html'));res.writeHead(404,{'content-type':mime['.html']});res.end(data);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']});
const context=()=>browser.newContext({reducedMotion:'reduce'}).then(async c=>{await c.route('**/*',r=>r.request().url().startsWith(base)||r.request().url().startsWith('data:')?r.continue():r.abort());return c});
const urls=[...(await readFile(resolve(root,'sitemap.xml'),'utf8')).matchAll(/<loc>https:\/\/bawaba\.eu([^<]+)<\/loc>/g)].map(x=>x[1]).filter(x=>!['/mourabitoun/','/lalamaghnia/'].includes(x));
const cases=[...urls.map(path=>({path,w:320,h:568})),...['/','/fr/','/en/','/es/','/livres.html','/contact.html','/acheter-recherche.html','/acheter.html','/merci.html'].flatMap(path=>[{path,w:360,h:640},{path,w:390,h:844},{path,w:768,h:1024},{path,w:1024,h:768}])];
let index=0,completed=0;const failures=[];
async function worker(){const c=await context(),p=await c.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message));try{while(index<cases.length){const {path,w,h}=cases[index++];errors=[];try{await p.setViewportSize({width:w,height:h});const r=await p.goto(base+path,{waitUntil:'domcontentloaded',timeout:15000});await p.waitForTimeout(100);assert.equal(r.status(),200);const d=await p.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,cta:document.querySelector('#bawabaV2CTA')?.getBoundingClientRect().bottom,broken:[...document.images].filter(img=>img.complete&&!img.naturalWidth&&img.src.startsWith(location.origin)).map(x=>x.src)}));assert.ok(d.scroll<=w+3,`horizontal page overflow ${d.scroll} / ${w}`);if(d.cta!==undefined)assert.ok(d.cta<h,`primary CTA below fold ${d.cta}/${h}`);assert.deepEqual(errors,[],'JS errors');assert.deepEqual(d.broken,[],'local image errors');completed++;}catch(e){failures.push(`${path} ${w}x${h}: ${e.message}`)}}}finally{await c.close()}}
try{
 await Promise.all([worker(),worker()]);
 for(const path of ['/','/fr/','/en/','/es/']){
  const c=await context(),p=await c.newPage({viewport:{width:360,height:640}});await p.setViewportSize({width:360,height:640});await p.goto(base+path,{waitUntil:'domcontentloaded'});
  assert.equal(await p.locator('.result-card').count(),24);
  assert.equal(await p.locator('.carousel-picker option').count(),24);
  await p.locator('.carousel-picker').selectOption('23');assert.equal(await p.locator('.carousel-counter').textContent(),'24 / 24');
  const selected=await p.locator('#carouselLink').getAttribute('href');assert.ok(selected.startsWith('/'));
  await p.locator('#carouselNext').click();assert.equal(await p.locator('.carousel-counter').textContent(),'1 / 24');
  await p.locator('#bawabaV2CTA').click();assert.ok(p.url().endsWith('#results'));
  await p.locator('#articleSearch').fill('this-string-cannot-match-any-historical-article-123');assert.equal(await p.locator('.result-card:not([hidden])').count(),0);
  await p.locator('#articleSearch').fill('');assert.equal(await p.locator('.result-card:not([hidden])').count(),24);
  await p.locator('#menuButton').click();assert.equal(await p.locator('#menuButton').getAttribute('aria-expanded'),'true');
  await p.locator('#siteLanguage').selectOption(path==='/fr/'?'en':'fr');await p.waitForURL(/\/(en|fr)\/(?:#results)?$/);
  await c.close();
 }
 const c=await context();const p=await c.newPage();await p.setViewportSize({width:390,height:844});
 // A valid browser-local route, custom 404 with status 404, no false soft 404.
 const missing=await p.goto(base+'/test-route-absente-bawaba-audit',{waitUntil:'domcontentloaded'});assert.equal(missing.status(),404);assert.equal(await p.locator('h1').textContent(),'404');assert.match(await p.locator('meta[name=robots]').getAttribute('content'),/noindex/);assert.ok(await p.locator('a[href="/fr/"]').count());
 await p.goto(base+'/contact.html',{waitUntil:'domcontentloaded'});
 assert.equal(await p.locator('form').evaluate(f=>f.checkValidity()),false);
 await p.locator('#name').fill('   ');await p.locator('#email').fill('invalid-email');await p.locator('#message').fill('   ');
 for(const field of ['#name','#email','#message'])assert.equal(await p.locator(field).evaluate(f=>f.checkValidity()),false);
 await p.locator('#name').fill('x'.repeat(500));await p.locator('#email').fill('visitor@example.com');await p.locator('#message').fill('a'.repeat(5000));
 assert.ok((await p.locator('#name').inputValue()).length<=120);assert.ok((await p.locator('#message').inputValue()).length<=4000);assert.equal(await p.locator('form').evaluate(f=>f.checkValidity()),true);
 await c.close();
 const cBlocked=await context();await cBlocked.addInitScript(()=>{Storage.prototype.getItem=()=>{throw new Error('test blocked storage')};Storage.prototype.setItem=()=>{throw new Error('test blocked storage')}});const blocked=await cBlocked.newPage();await blocked.goto(base+'/livres.html?lang=fr&category=youth#idrissides',{waitUntil:'domcontentloaded'});assert.equal(await blocked.locator('#idrissides').count(),1);await cBlocked.close();
 console.log(`${completed}/${cases.length} viewport/route cases; home catalogue, search, menu, locale and carousel controls in 4 languages; 404 HTTP status, contact validation, storage-denial book link tested locally.`);
 if(failures.length)throw Error(failures.join('\n'));
}finally{await browser.close();await new Promise(r=>server.close(r))}
