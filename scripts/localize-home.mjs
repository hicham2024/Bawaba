import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {ui,titles} from './home-translations.mjs';
import {summaries,labels} from './home-copy.mjs';
const root='dist/client';
export const homePaths={ar:'/',fr:'/fr/',en:'/en/',es:'/es/'};
const langs=['fr','en','es'];
const escape=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const descriptions=['Découvrez l’histoire du Maroc et du Maghreb à travers les manuscrits, les traités, les recherches et les documents d’archives.','Explore the history of Morocco and the Maghreb through manuscripts, treaties, research and archival documents.','Explore la historia de Marruecos y el Magreb mediante manuscritos, tratados, investigaciones y documentos de archivo.'];
const locales=['fr_FR','en_GB','es_ES'];
const month={يناير:0,فبراير:1,مارس:2,أبريل:3,ماي:4,يونيو:5,يوليوز:6,غشت:7,شتنبر:8,أكتوبر:9,نونبر:10,دجنبر:11};
function dateLabel(s,lang){const m=s.match(/^(\d{1,2}) (\S+) (\d{4})$/);return m&&month[m[2]]!==undefined?new Intl.DateTimeFormat(lang,{dateStyle:'long',timeZone:'UTC'}).format(new Date(Date.UTC(+m[3],month[m[2]],+m[1]))):s}
function articleURL(p,lang){if(p==='/zellige-marocain/'||p==='/maroc-protecteur-al-andalus/'||p==='/sahara-negociations-secretes/'||p==='/algerie-ojaq/')return p+lang+'/';if(p==='/unesco-rayonnement-maroc/'&&lang==='fr')return p+'fr/';return p;}
function replaceScriptSection(html,regex,replacement){if(!regex.test(html))throw Error('Homepage template changed: '+regex);return html.replace(regex,replacement)}
export function localizeHome(source,lang){
 const idx=langs.indexOf(lang), isAr=lang==='ar';
 const dict=isAr?{}:{...ui[lang],...Object.fromEntries(Object.entries(labels).map(([k,v])=>[k,v[idx]]))};
 const trans=s=>dict[s]||dateLabel(s,lang);
 let html=source;
 // Remove position-based client translations and use the actual static document language.
 html=replaceScriptSection(html,/const uiLang=[^\n]+;/,"const uiLang=document.documentElement.lang;");
 html=replaceScriptSection(html,/const ui=\{[\s\S]*?\n\s*\};\s*if\(uiLang!=='ar'\)\{[^\n]*\}/,'');
 html=replaceScriptSection(html,/const catalogueTranslations=\{[\s\S]*?\n\s*\};\s*if\(uiLang!=='ar'\)\{[^\n]*\}/,'');
 html=replaceScriptSection(html,/const u=new URL\(location.href\);u.searchParams.set\('lang',event.target.value\);location.href=u.pathname\+u.search\+u.hash/,"location.href=({ar:'/',fr:'/fr/',en:'/en/',es:'/es/'})[event.target.value]+location.hash");
 // The hero is translated directly in HTML below; disable its old runtime replacement.
 html=replaceScriptSection(html,/<script>\s*\/\* The hero follows the site's existing URL-based language state\. \*\/[\s\S]*?<\/script>/,'');
 // Preserve existing bookmarked query URLs without declaring them as canonicals.
 html=html.replace(/<head\b[^>]*>/i,m=>m+'<script>(function(){const l=new URLSearchParams(location.search).get("lang");const routes={ar:"/",fr:"/fr/",en:"/en/",es:"/es/"};if(Object.hasOwn(routes,l)){const u=new URL(location.href);u.searchParams.delete("lang");const p=routes[l]+u.search+u.hash;if(p!==location.pathname+location.search+location.hash)location.replace(p)}})();</script>');
 const nav='<nav aria-label="Languages" class="home-language-links">'+Object.entries(homePaths).map(([l,p])=>'<a href="'+p+'" lang="'+l+'"'+(l===lang?' aria-current="page"':'')+'>'+({ar:'العربية',fr:'Français',en:'English',es:'Español'})[l]+'</a>').join(' · ')+'</nav>';
 html=html.replace(/<\/header>/i,'</header>'+nav).replace('</head>','<style>.home-language-links{text-align:center;padding:8px 12px;background:#fffdf8;font-size:.8rem}.home-language-links a{padding:4px 6px}.home-language-links [aria-current=page]{font-weight:800}</style></head>');
 if(isAr)return html;
 html=html.replace(/<html\b[^>]*>/i,'<html lang="'+lang+'" dir="ltr">');
 const h1=labels['تاريخ المغرب: أبحاث ووثائق أرشيفية'][idx];
 html=html.replace(/<title>[\s\S]*?<\/title>/i,'<title>'+escape(h1)+' | Bawaba</title>').replace(/(<meta name="description" content=")[^"]*"/i,'$1'+escape(descriptions[idx])+'"').replace(/(<meta property="og:locale" content=")[^"]*"/i,'$1'+locales[idx]+'"');
 const label=['Lire le dossier','Read dossier','Leer el dossier'][idx], arabic=['en arabe','in Arabic','en árabe'][idx];
 function localizeCard(card){
  const p=card.match(/<a\b[^>]*href="([^"]+)"/)?.[1];
  if(!p||!titles[lang][p]||!summaries[p])throw Error('Missing '+lang+' translation for '+p);
  const title=titles[lang][p],desc=summaries[p][idx],dest=articleURL(p,lang);
  card=card.replace(/<h3\b[^>]*>[\s\S]*?<\/h3>/,'<h3>'+escape(title)+'</h3>').replace(/<p\b[^>]*>[\s\S]*?<\/p>/,'<p>'+escape(desc)+'</p>');
  card=card.replace(/<img\b[^>]*>/,m=>m.replace(/\balt="[^"]*"/,'alt="'+escape(title)+'"'));
  card=card.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g,(m)=>m.includes('href="'+p+'"')?'<a href="'+dest+'" aria-label="'+escape(label+': '+title)+'">'+escape(label+(dest===p?' ('+arabic+')':''))+'</a>':m);
  return card;
 }
 // Only translate document text and selected accessibility attributes, not CSS or executable source.
 html=html.replace(/<article class="result-card"[\s\S]*?<\/article>/g,localizeCard);
 html=html.replace(/<a class="latest-item[^"]*"[^>]*>[\s\S]*?<\/a>/g,card=>{
  const p=card.match(/href="([^"]+)"/)?.[1];if(!titles[lang][p])return card;
  const title=titles[lang][p],dest=articleURL(p,lang);
  return card.replace('href="'+p+'"','href="'+dest+'"').replace(/aria-label="[^"]*"/,'aria-label="'+escape(title+(dest===p?' ('+arabic+')':''))+'"').replace(/<h3>[\s\S]*?<\/h3>/,'<h3>'+escape(title)+'</h3>').replace(/<p>[\s\S]*?<\/p>/,'<p>'+escape(summaries[p][idx])+'</p>');
 });
 // Translate the already populated fallback before JavaScript is available.
 const rawSlides=source.match(/const featuredSlides=\[[\s\S]*?\n\s*\];/)?.[0];
 const staticSlides=[...(rawSlides||'').matchAll(/\{tag:'[^']*',title:'[^']*',description:'[^']*',date:'[^']*',meta:'[^']*',image:'[^']*',url:'[^']*'\}/g)].map(([entry])=>Object.fromEntries([...entry.matchAll(/(\w+):'([^']*)'/g)].map(m=>[m[1],m[2]])));
 if(!staticSlides.length)throw Error('Missing carousel fallback data');
 const translatedSlide=fields=>({...fields,tag:trans(fields.tag),title:titles[lang][fields.url],description:summaries[fields.url][idx],date:trans(fields.date),meta:trans(fields.meta),url:articleURL(fields.url,lang)});
 const first=translatedSlide(staticSlides[0]),prev=translatedSlide(staticSlides.at(-1)),next=translatedSlide(staticSlides[1]);
 function replaceElementText(id,text){
  const pattern=new RegExp('(<(?:span|h2|p)\\b[^>]*id="'+id+'"[^>]*>)[\\s\\S]*?(</(?:span|h2|p)>)');
  if(!pattern.test(html))throw Error('Missing static carousel element: '+id);
  html=html.replace(pattern,(_,start,end)=>start+escape(text)+end);
 }
 for(const [id,v] of Object.entries({carouselTag:first.tag,carouselTitle:first.title,carouselDescription:first.description,carouselDate:first.date,carouselMeta:first.meta,carouselPrevMeta:prev.meta,carouselNextMeta:next.meta}))replaceElementText(id,v);
 for(const [id,slide] of Object.entries({carouselImage:first,carouselPrevImage:prev,carouselNextImage:next})){
  const pattern=new RegExp('<img\\b[^>]*id="'+id+'"[^>]*>');
  if(!pattern.test(html))throw Error('Missing static carousel image: '+id);
  html=html.replace(pattern,tag=>tag.replace(/\balt="[^"]*"/,'alt="'+escape(slide.title)+'"'));
 }
 html=html.replace(/(<a\b[^>]*id="carouselLink"[^>]*href=")[^"]*"/,(_,start)=>start+escape(first.url)+'"');
 // Carousel entries use the same URL-keyed translations; preserve ordering and image assets.
 html=html.replace(/const featuredSlides=\[[\s\S]*?\n\s*\];/,block=>block.replace(/\{tag:'[^']*',title:'[^']*',description:'[^']*',date:'[^']*',meta:'[^']*',image:'[^']*',url:'[^']*'\}/g,entry=>{
  const fields=Object.fromEntries([...entry.matchAll(/(\w+):'([^']*)'/g)].map(m=>[m[1],m[2]])),p=fields.url;
  if(!titles[lang][p])throw Error('Missing featured translation '+p);
  return JSON.stringify({...fields,tag:trans(fields.tag),title:titles[lang][p],description:summaries[p][idx],date:trans(fields.date),meta:trans(fields.meta),url:articleURL(p,lang)});
 }));
 html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]+>|[^<]+/gi,chunk=>{
  if(/^<(script|style)\b/i.test(chunk))return chunk;
  if(chunk.startsWith('<'))return chunk.replace(/\b(aria-label|title|placeholder|alt)="([^"]*)"/g,(m,k,v)=>trans(v)===v?m:k+'="'+escape(trans(v))+'"');
  const t=chunk.trim();return t&&trans(t)!==t?chunk.replace(t,escape(trans(t))):chunk;
 });
 html=html.replace(/\/livres\.html\?lang=ar/g,'/livres.html?lang='+lang).replace(/<a class="brand" href="\/"/,'<a class="brand" href="'+homePaths[lang]+'"');
 html=html.replace(/(<select[^>]*id="siteLanguage"[^>]*>[\s\S]*?<\/select>)/,m=>m.replace('<option value="'+lang+'">','<option value="'+lang+'" selected>'));
 return html;
}
export async function generateHomes(){
 const source=await readFile(root+'/index.html','utf8');
 for(const [lang,p] of Object.entries(homePaths)){
  const out=root+p;
  await mkdir(out,{recursive:true});
  await writeFile(out+'index.html',localizeHome(source,lang));
 }
}
