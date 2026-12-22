import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const ROOT = "/formation-ai/";
const ADMIN = "/formation-ai/admin/";
const COOKIE = "__Secure-bawaba_course";
const TTL = 8 * 60 * 60;
const MAX_UPLOAD = 1_500_000;
const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  // Preserve Origin for same-site POST forms without sending referrers to external sites.
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function html(body,status=200,extra={}) {
  return new Response(body,{status,headers:{...PAGE_HEADERS,...extra}});
}
function shell(title,content){
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | بوابة التكوين</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f7f1e6;color:#17251f;font:16px/1.85 Tahoma,Arial,sans-serif}header{background:#0b3b2e;padding:22px max(24px,calc((100vw - 1060px)/2));color:#fff;border-bottom:3px solid #dba936;display:flex;align-items:center;justify-content:space-between;gap:12px}header a{color:inherit;text-decoration:none;font-weight:bold}main{max-width:670px;margin:6vh auto;padding:24px}article{border:1px solid #ded2bf;background:#fffdf8;padding:clamp(20px,5vw,36px);border-radius:16px;box-shadow:0 12px 32px #17251f12}h1{color:#0b3b2e;font-size:clamp(24px,4vw,36px);line-height:1.55;margin:.2em 0}label{display:block;font-weight:bold;margin:20px 0 7px}input{display:block;width:100%;padding:13px;border:1px solid #aaa;border-radius:8px;font:inherit;background:#fff;color:#17251f}button{background:#0b3b2e;color:white;font:inherit;font-weight:bold;border:0;border-radius:9px;padding:13px 20px;width:100%;margin-top:20px;cursor:pointer}a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #dba936;outline-offset:3px}.stats{display:flex;flex-wrap:wrap;gap:10px 24px;color:#0b3b2e;font-weight:bold;border-block:1px solid #ded2bf;padding:12px 0;margin:20px 0}.notice{padding:10px 14px;border:1px solid #c96642;border-radius:8px;background:#fff4ed;color:#6b2613}.muted{color:#52645b}footer{text-align:center;color:#52645b;padding:15px}</style>
  <body><header><a href="/">بوابة</a><a href="/">العودة إلى الرئيسية</a></header><main><article>${content}</article><footer>بوابة التكوين في الذكاء الاصطناعي</footer></main></body></html>`;
}
function login(message="", status=200){
  return html(shell("التكوين الشامل في الذكاء الاصطناعي 2027",`<h1>التكوين الشامل في الذكاء الاصطناعي 2027</h1><p class="muted">من الصفر إلى إدارة وتطوير وكلاء الذكاء الاصطناعي.</p><div class="stats"><span>10 مراحل</span><span>150 درساً وتمريناً</span><span>10 مشاريع</span></div>${message?`<p class="notice" role="alert">${esc(message)}</p>`:""}<form method="post" action="${ROOT}"><label for="password">كلمة مرور التكوين</label><input id="password" name="password" type="password" autocomplete="current-password" maxlength="256" required><button type="submit">دخول إلى الدروس</button></form><p class="muted">اطلب كلمة المرور من إدارة البوابة.</p>`),status);
}
const unavailable=()=>html(shell("التكوين غير متاح", "<h1>التكوين غير متاح مؤقتاً</h1><p>يرجى المحاولة لاحقاً.</p>"),503);
const digest = s => createHash("sha256").update(s).digest();
function eq(a,b){return a.length===b.length && timingSafeEqual(a,b)}
function passwordSpec(env){
  const [salt,hash,...rest] = (env.FORMATION_AI_PASSWORD_HASH||"").split(":");
  if(rest.length || !/^[0-9a-f]{32}$/i.test(salt||"") || !/^[0-9a-f]{64}$/i.test(hash||"")) return null;
  return {salt:Buffer.from(salt,"hex"), hash:Buffer.from(hash,"hex")};
}
function sessionKey(env){
  const raw=env.FORMATION_AI_SESSION_SECRET||"";
  return /^[0-9a-f]{64}$/i.test(raw)?Buffer.from(raw,"hex"):null;
}
function matchesPassword(value,spec){
  return typeof value==="string" && value.length>0 && value.length<=256 &&
    eq(scryptSync(value,spec.salt,32),spec.hash);
}
function sign(value,key,spec){
  return createHmac("sha256",key).update("formation-ai:v1:"+spec.hash.toString("hex")+":"+value).digest("base64url");
}
function sessionCookie(key,spec,now){
  const value=`${Math.floor(now/1000)+TTL}.${randomBytes(18).toString("base64url")}`;
  return `${COOKIE}=${value}.${sign(value,key,spec)}; Path=/formation-ai; Max-Age=${TTL}; HttpOnly; Secure; SameSite=Strict`;
}
function hasSession(req,key,spec,now){
  const token=(req.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
  if(!token || !/^\d{10}\.[\w-]{24}\.([\w-]{43})$/.test(token))return false;
  const [expires,nonce,signature]=token.split(".");
  if(Number(expires)<=Math.floor(now/1000)||Number(expires)>Math.floor(now/1000)+TTL) return false;
  return eq(Buffer.from(signature),Buffer.from(sign(`${expires}.${nonce}`,key,spec)));
}
function redirect(cookie){
  return new Response(null,{status:303,headers:{...PAGE_HEADERS,Location:ROOT,"Set-Cookie":cookie}});
}
function sameOrigin(req){
  return req.headers.get("origin")===new URL(req.url).origin;
}
function adminForm(message="",status=200){
  return html(shell("إدارة محتوى التكوين",`<h1>رفع محتوى التكوين</h1>${message?`<p ${status>=400?'class="notice" role="alert"':'role="status" style="color:#0b3b2e;font-weight:bold"' }>${esc(message)}</p>${status===200?`<p><a href="${ROOT}">فتح بوابة المتدربين</a></p>`:""}`:""}<p class="muted">اختر الملف الأصلي Formation-AI-2027-Arabe.html الذي يحتوي على الدروس، وليس صفحة محفوظة من المتصفح.</p><form action="${ADMIN}" method="post" enctype="multipart/form-data"><label for="token">رمز الإدارة (ليس كلمة مرور المتدربين)</label><input name="token" id="token" type="password" required autocomplete="off" maxlength="256"><label for="file">ملف المنهج HTML</label><input name="file" id="file" type="file" accept=".html,text/html" required><button>حفظ في التخزين الخاص</button></form>`),status);
}
async function backingStore(){
  const { getStore } = await import("@netlify/blobs");
  return getStore("formation-ai-private",{consistency:"strong"});
}
// Content-format check: reject accidentally saved browser pages before replacing the private course.
// This checks the course document structure, not the trustworthiness of arbitrary HTML.
function isCourseDocument(course){
  if(typeof course!=="string" || !/^\s*<!doctype html>/i.test(course) ||
     !/<body(?:\s[^>]*)?>/i.test(course) ||
     !/<title>\s*التكوين في الذكاء الاصطناعي\s*—\s*2027\s*<\/title>/u.test(course))return false;
  const lessons=course.match(/<article\b[^>]*\bclass\s*=\s*["']lesson["'][^>]*>/gi)||[];
  if(lessons.length<150)return false;
  return Array.from({length:10},(_,i)=>i+1).every(i=>
    new RegExp('<section\\b[^>]*\\bid\\s*=\\s*["\']module-'+i+'["\'][^>]*>','i').test(course));
}
function renderCourse(course){
  if(!isCourseDocument(course))return null;
  const toolbar=`<aside dir="rtl" style="padding:10px 20px;background:#0b3b2e;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:12px"><a style="color:#fff;text-decoration:none" href="/">بوابة — التكوين</a><form method="post" action="${ROOT}" style="margin:0"><input type="hidden" name="logout" value="1"><button type="submit" style="background:#fff;color:#0b3b2e;border:0;border-radius:8px;padding:7px 12px;cursor:pointer">تسجيل الخروج</button></form></aside>`;
  return course.replace(/<body(?:\s[^>]*)?>/i,match=>match+toolbar);
}
export function createHandler({env=process.env,clock=()=>Date.now(),store=backingStore}={}){
  return async function handler(req){
    const path=new URL(req.url).pathname.replace(/\/$/,"");
    const isAdmin=path==="/formation-ai/admin";
    if(path!=="/formation-ai" && !isAdmin)return html("Not found",404);
    if(req.method!=="GET"&&req.method!=="POST")return html("Method not allowed",405,{Allow:"GET, POST"});
    try {
      if(isAdmin){
        const adminHash=env.FORMATION_AI_ADMIN_HASH||"";
        if(!/^[a-f0-9]{64}$/i.test(adminHash))return unavailable();
        if(req.method==="GET")return adminForm();
        if(!sameOrigin(req))return html("Forbidden",403);
        if(Number(req.headers.get("content-length")||0)>MAX_UPLOAD+100_000)return html("File too large",413);
        const form=await req.formData();
        const token=form.get("token");
        if(typeof token!=="string" || token.length>256 || !eq(digest(token),Buffer.from(adminHash,"hex")))return adminForm("رمز الإدارة غير صحيح.",403);
        const file=form.get("file");
        if(!file || typeof file.text!=="function" || file.size>MAX_UPLOAD || file.size<100 ||
           !/\.html?$/i.test(file.name||""))return adminForm("يرجى اختيار ملف HTML صالح دون تجاوز 1.5 MB.",400);
        const content=await file.text();
        if(!isCourseDocument(content))return adminForm("الملف المرفوع ليس ملف التكوين الصحيح (150 درساً و10 مراحل). حمّل Formation-AI-2027-Arabe.html الأصلي، ولا تحفظ صفحة ChatGPT.",400);
        const db=await store();
        await db.set("course.html",content);
        return adminForm("تم حفظ محتوى التكوين في التخزين الخاص.",200);
      }
      const spec=passwordSpec(env),key=sessionKey(env);
      if(!spec||!key)return unavailable();
      if(req.method==="POST"){
        if(!sameOrigin(req))return html("Forbidden",403);
        if(Number(req.headers.get("content-length")||0)>4096)return html("Request too large",413);
        const form=await req.formData();
        if(form.get("logout")==="1")return redirect(`${COOKIE}=; Path=/formation-ai; Max-Age=0; Secure; HttpOnly; SameSite=Strict`);
        if(!matchesPassword(form.get("password"),spec))return login("كلمة المرور غير صحيحة. حاول مجدداً.",401);
        return redirect(sessionCookie(key,spec,clock()));
      }
      if(!hasSession(req,key,spec,clock()))return login();
      const db=await store(),course=await db.get("course.html",{type:"text"});
      const rendered=renderCourse(course);
      return rendered?html(rendered):unavailable();
    } catch {return unavailable();}
  };
}
export default createHandler();
export const config={
  path:["/formation-ai","/formation-ai/","/formation-ai/admin","/formation-ai/admin/"],
  rateLimit:{windowLimit:25,windowSize:60,aggregateBy:["ip","domain"]}
};
