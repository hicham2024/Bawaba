import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

// Run after npm run build. Check the published output, including post-build copies.
const root = new URL('../dist/client/', import.meta.url);
const home = await readFile(new URL('index.html', root), 'utf8');
for (const [, attributes, code] of home.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!/\bsrc=|\btype=/i.test(attributes)) new Script(code);
}
const sitemap = await readFile(new URL('sitemap.xml', root), 'utf8');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.equal(new Set(urls).size, urls.length, 'Sitemap URLs must be unique');
const cards = [...home.matchAll(/<article class="result-card"[^>]*>[\s\S]*?<\/article>/g)];
assert.ok(cards.length >= 13, 'The catalogue must exist before JavaScript runs');
for (const [card] of cards) {
  const href = card.match(/<a\b[^>]*href="([^"]+)"/)[1];
  assert.ok(urls.includes(new URL(href, 'https://bawaba.eu').href), `Missing catalogue URL: ${href}`);
  assert.match(card, /data-era="[^"]+"/);
  assert.match(card, /data-topic="[^"]+"/);
}
assert.equal((home.match(/<h1\b/g) || []).length, 1, 'Homepage must have one main heading');
assert.match(home, /\.result-card\[hidden\]\s*\{\s*display:\s*none\s*\}/, 'Filtered cards must stay hidden');

// These two publications are served by existing Netlify proxies, not local files.
const proxied = new Set(['/mourabitoun/', '/lalamaghnia/']);
for (const url of urls) {
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://bawaba.eu');
  if (proxied.has(parsed.pathname)) continue;
  const path = parsed.pathname.endsWith('/') ? `${parsed.pathname}index.html`
    : parsed.pathname.endsWith('.html') ? parsed.pathname : `${parsed.pathname}.html`;
  const html = await readFile(new URL(path.slice(1), root), 'utf8');
  assert.ok(!/<meta[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(html), `Noindex page in sitemap: ${url}`);
  const canonical = [...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"[^>]*>/g)];
  assert.equal(canonical.length, 1, `Expected one canonical: ${url}`);
  assert.equal(canonical[0][1], url, `Canonical differs from sitemap: ${url}`);
}
console.log(`SEO checks passed: ${cards.length} static cards, ${urls.length} sitemap URLs, matching local canonicals.`);

// Metadata must be present in the delivered HTML before any browser scripts run.
for (const url of urls) {
 const pathname=new URL(url).pathname;
 if(proxied.has(pathname)) continue;
 const path=pathname.endsWith('/')?`${pathname}index.html`:pathname.endsWith('.html')?pathname:`${pathname}.html`;
 const html=await readFile(new URL(path.slice(1),root),'utf8');
 const count=(html.match(/<h1\b/gi)||[]).length;
 assert.equal(count,1,`One H1 required: ${url}`);
 for(const name of ['description','og:title','og:description','og:url','og:image','twitter:card']) {
  const tag=[...html.matchAll(/<meta\b[^>]*>/gi)].find(([t])=>new RegExp(`(?:name|property)="${name}"`).test(t));
  assert.ok(tag && /content="[^"]+"/.test(tag[0]),`Missing ${name}: ${url}`);
 }
 const blocks=[...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
 assert.ok(blocks.length,`Missing structured data: ${url}`);
 for(const [,raw] of blocks){
  const data=JSON.parse(raw);assert.equal(data['@context'],'https://schema.org');
  assert.ok((data['@graph'] || [data]).some(n=>n.url===url || n.mainEntityOfPage===url || n.mainEntityOfPage?.['@id']===url),`Schema must describe canonical URL: ${url}`);
 }
 assert.ok(!/<img\b[^>]*src="data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]{16000}/i.test(html),`Large inline image: ${url}`);
}
assert.ok(!urls.some(u=>u.includes('/monazara/')),'Redirects must not be listed in sitemap');
const llms=await readFile(new URL('llms.txt',root),'utf8');
assert.ok(llms.includes('https://bawaba.eu/zellige-marocain/'));
const {enrichHtml,normalizeOutline}=await import('./seo-html.mjs');
const example='<html lang="en"><head><title>A &amp; B</title></head><body><h1>Title</h1><h1 id="chapter">Chapter</h1><h2>Detail</h2><script>const x="<h1>Do not alter</h1>";</script></body></html>';
const enriched=enrichHtml(example,'/example/');
assert.match(enriched,/<h2 id="chapter" class="seo-original-h1">Chapter<\/h2>/);
assert.match(enriched,/<h3 class="seo-original-h2">Detail<\/h3>/);
assert.ok(enriched.includes('const x="<h1>Do not alter</h1>";'),'Application markup strings must be preserved');
assert.equal(normalizeOutline(normalizeOutline(example)),normalizeOutline(example),'Outline transform must be idempotent');
console.log('Metadata, H1, schema, image extraction and proxy transformation checks passed.');


const robots=await readFile(new URL('robots.txt',root),'utf8');
assert.match(robots,/^Sitemap:\s*https:\/\/bawaba\.eu\/sitemap\.xml\s*$/m);
const groups=[
 {ar:'/',fr:'/fr/',en:'/en/',es:'/es/'},
 {ar:'/zellige-marocain/',fr:'/zellige-marocain/fr/',en:'/zellige-marocain/en/',es:'/zellige-marocain/es/'},
 {ar:'/ceuta-melilla/',fr:'/ceuta-melilla/fr/',en:'/ceuta-melilla/en/',es:'/ceuta-melilla/es/'},
 {ar:'/unesco-rayonnement-maroc/',fr:'/unesco-rayonnement-maroc/fr/'},
  {ar:'/algerie-ojaq/',fr:'/algerie-ojaq/fr/',en:'/algerie-ojaq/en/',es:'/algerie-ojaq/es/'},
  {ar:'/maroc-protecteur-al-andalus/',fr:'/maroc-protecteur-al-andalus/fr/',en:'/maroc-protecteur-al-andalus/en/',es:'/maroc-protecteur-al-andalus/es/'}
];
for(const group of groups){
 for(const [lang,p] of Object.entries(group)){
  const html=await readFile(new URL(p.slice(1)+'index.html',root),'utf8');
  assert.equal(html.match(/<html\b[^>]*\blang=["']([^"']+)/i)?.[1],lang,'Language mismatch: '+p);
  const links=[...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)];
  assert.equal(links.length,Object.keys(group).length+1,'Hreflang count: '+p);
  for(const [code,target] of Object.entries({...group,'x-default':group.ar})){
   assert.ok(links.some(m=>m[1]===code && m[2]==='https://bawaba.eu'+target),'Missing reciprocal hreflang: '+p+' '+code);
  }
 }
}
console.log('Robots sitemap declaration and reciprocal hreflang checks passed.');

const {titles}=await import('./home-translations.mjs');
for(const lang of ['fr','en','es']){
 const html=await readFile(new URL(lang+'/index.html',root),'utf8');
 assert.equal((html.match(/<article class="result-card"/g)||[]).length,cards.length,'Localized catalogue must keep all cards');
 for(const [attrs,code] of [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(m=>[m[1],m[2]]))if(!/\bsrc=|\btype=/i.test(attrs))new Script(code);
 assert.ok(!html.includes('catalogueTranslations[uiLang][n]'),'Position-based translation must be removed');
 for(const [url,title] of Object.entries(titles[lang]))assert.ok(html.includes(title.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')),'Missing title '+lang+' '+url);
 assert.ok(urls.includes('https://bawaba.eu/'+lang+'/'));
}
console.log('Static homepage translations and catalogue checks passed.');

// Regression: the first featured article must render without any client script.
for(const lang of ['ar','fr','en','es']){
 const html=await readFile(new URL((lang==='ar'?'':lang+'/')+'index.html',root),'utf8');
 const staticCarousel=html.match(/<article class="feature-card"[^>]*>[\s\S]*?<\/article>/)?.[0];
 assert.ok(staticCarousel,'Missing static carousel '+lang);
 assert.match(staticCarousel,/<img\b[^>]*id="carouselImage"[^>]*src="[^"]+"[^>]*alt="[^"]+"/,'Missing cover '+lang);
 for(const id of ['carouselTag','carouselTitle','carouselDescription','carouselDate','carouselMeta'])assert.match(staticCarousel,new RegExp('id="'+id+'"[^>]*>[^<]+<'),'Empty carousel '+id+' '+lang);
 const ojaqPath='/algerie-ojaq/'+(lang==='ar'?'':lang+'/');
 assert.ok(staticCarousel.includes('id="carouselLink" href="'+ojaqPath+'"'),'Missing localized fallback article link '+lang);
 assert.ok(html.includes('href="'+ojaqPath+'"'),'Missing localized catalogue link '+lang);
 const title=lang==='ar'?'الجزائر تحت حكم الأوجاق العثمانيين':titles[lang]['/algerie-ojaq/'];
 assert.ok(staticCarousel.includes(title),'Static carousel title not localized '+lang);
 assert.match(html,/try\{localStorage\.setItem\('bawaba-lang',uiLang\)\}catch\{\}/,'Storage errors must not block carousel');
}
console.log('Carousel fallback and localization checks passed in all four languages.');

// Ojaq translations preserve all image assets and reference anchors.
const ojaqBase=await readFile(new URL('algerie-ojaq/index.html',root),'utf8');
const ojaqRefs=s=>[...s.matchAll(/\bid="fn\d+"/g)].map(m=>m[0]);
const ojaqImages=s=>[...s.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]);
for(const lang of ['ar','fr','en','es']){
 const p='algerie-ojaq/'+(lang==='ar'?'':lang+'/');
 const article=await readFile(new URL(p+'index.html',root),'utf8');
 assert.equal(ojaqRefs(article).length,18);
 assert.deepEqual(ojaqRefs(article),ojaqRefs(ojaqBase));
 assert.deepEqual(ojaqImages(article),ojaqImages(ojaqBase));
 for(const code of ['ar','fr','en','es'])assert.ok(article.includes('href="/algerie-ojaq/'+(code==='ar'?'':code+'/')+'" lang="'+code+'"'));
 assert.match(article,/<nav[^>]*class="article-languages"/);
}
console.log('Ojaq language navigation, document images and 18 references verified.');

// Netlify automatically uses a root 404.html for an unresolved static route.
const errorPage=await readFile(new URL('404.html',root),'utf8');
assert.match(errorPage,/name="robots" content="noindex, follow"/);
for(const lang of ['ar','fr','en','es'])assert.ok(errorPage.includes(`lang="${lang}"`),`Missing 404 language: ${lang}`);
assert.ok(!urls.some(url=>url.includes('/404.html')),'404 must stay out of sitemap');
const dossier=await readFile(new URL('cadderdz/index.html',root),'utf8');
for(const name of ['fillias-tangier-britain.png','abd-surrender-scene.jpg','surrender-letter.jpg','amboise-castle.jpg','abd-napoleon-meeting.jpg','gallica-henri-iv.jpg','abdelkader-serment-saint-cloud-1852.webp']){
 assert.ok(dossier.includes(`href="images/${name}"`),`Evidence link missing: ${name}`);
 const original=await readFile(new URL('../cadderdz/images/'+name,import.meta.url));
 assert.deepEqual(await readFile(new URL('cadderdz/images/'+name,root)),original,`Full-size evidence altered: ${name}`);
}
console.log('Custom 404 and seven unaltered full-size evidence links verified.');
