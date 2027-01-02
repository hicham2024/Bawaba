import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import {boundedForm,RequestError} from "../lib/request-security.mjs";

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
  <body><header><a href="/">بوابة</a><a href="/">العودة إلى الرئيسية</a></header><main><article>${content}</article><footer>بوابة التكوين في الذكاء الاصطناعي · <a href="/formation-ai/?lang=ar&amp;view=privacy">الخصوصية</a></footer></main></body></html>`;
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
export function createLegacyHandler({env=process.env,clock=()=>Date.now(),store=backingStore}={}){
  return async function handler(req){
    const path=new URL(req.url).pathname.replace(/\/$/,"");
    const isAdmin=path==="/formation-ai/admin";
    if(path!=="/formation-ai" && !isAdmin)return html("Not found",404);
    if(req.method!=="GET"&&req.method!=="POST")return html("Method not allowed",405,{Allow:"GET, POST"});
    if(!isAdmin&&req.method==="GET"&&new URL(req.url).searchParams.get("view")==="privacy")return privacyInfo(locale(new URL(req.url).searchParams.get("lang")));
    try {
      if(isAdmin){
        const adminHash=env.FORMATION_AI_ADMIN_HASH||"";
        if(!/^[a-f0-9]{64}$/i.test(adminHash))return unavailable();
        if(req.method==="GET")return adminForm();
        if(!sameOrigin(req))return html("Forbidden",403);
        if(Number(req.headers.get("content-length")||0)>MAX_UPLOAD+100_000)return html("File too large",413);
        const form=await boundedForm(req,MAX_UPLOAD+100000);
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
        const form=await boundedForm(req,4096);
        if(form.get("logout")==="1")return redirect(`${COOKIE}=; Path=/formation-ai; Max-Age=0; Secure; HttpOnly; SameSite=Strict`);
        if(!matchesPassword(form.get("password"),spec))return login("كلمة المرور غير صحيحة. حاول مجدداً.",401);
        return redirect(sessionCookie(key,spec,clock()));
      }
      if(!hasSession(req,key,spec,clock()))return login();
      const db=await store(),course=await db.get("course.html",{type:"text"});
      const rendered=renderCourse(course);
      return rendered?html(rendered):unavailable();
    } catch(error) {if(error instanceof RequestError)return html(error.message,error.status);return unavailable();}
  };
}


// Academy v1. The paid learning content and answer bank are imported by the
// owner into a private, site-wide Blob, never committed to the repository.
const LANGS = ["ar","fr","en","es"];
const ACTIVE = "academy/active";
const BUNDLE = "academy/bundle-v1.json";
const STUDENT = "academy/students/";
const COOKIE_V2 = "__Secure-bawaba_academy";
const SCORE_TO_PASS = 8;
const MODULE_COUNT = 10;
const TOTAL_QUESTIONS = 10;
const I18N = {
 ar:{home:"مساري",title:"أكاديمية بوابة للذكاء الاصطناعي",subtitle:"تعلّم، طبّق، ثم افتح المستوى التالي.",welcome:"مرحباً",login:"الدخول إلى مسارك",access:"رمز دخولك الشخصي",enter:"ابدأ الرحلة",ask:"اطلب رمزك الفردي من إدارة الأكاديمية. لا ترسل رمزك إلى الآخرين.",badCode:"رمز غير صحيح أو غير نشط.",logout:"خروج",level:"المستوى",levels:"المستويات المجتازة",points:"نقاط الخبرة",progress:"تقدمك",locked:"مغلق",ready:"متاح",passed:"مجتاز",resume:"تابع التحدي",start:"ابدأ التحدي",study:"استكشف الدروس",review:"راجع الدروس",quiz:"تحدي المعرفة",quizIntro:"10 أسئلة متنوعة، دون مؤقت. تحتاج 8 إجابات صحيحة لفتح المستوى التالي.",question:"السؤال",of:"من",submit:"تأكيد الإجابة",back:"العودة إلى مساري",continue:"تابع",success:"أحسنت! لقد فتحت المستوى التالي.",complete:"رائع! اجتزت المستويات العشرة.",retry:"اقتربت من النجاح. راجع ما يلي ثم حاول مجدداً.",tryAgain:"محاولة جديدة بأسئلة متجددة",result:"نتيجة التحدي",correct:"الإجابة الصحيحة",your:"إجابتك",why:"التفسير",practice:"تطبيق عملي",lesson:"الدرس",project:"مهمة تطبيقية",notes:"راجع الأدلة والمفاهيم قبل التحدي.",badges:"شاراتك المكتسبة",earn:"شارات جديدة مع كل مستوى مجتاز.",cert:"شهادة إتمام المسار",certNote:"إفادة تعليمية غير معتمدة؛ تؤكد اجتياز اختبارات المعرفة، لا إثبات الكفاءة المهنية أو تنفيذ المشاريع.",certificate:"إفادة إتمام",print:"اطبع هذه الصفحة من متصفحك.",resources:"المراجع",guide:"دليل الدراسة",final:"المشروع النهائي",score:"أفضل نتيجة",attempts:"المحاولات",saved:"تقدمك محفوظ تلقائياً.",wait:"تحديث في المسار. أعد فتح الصفحة.",closed:"هذا المستوى مغلق. اجتز المستوى السابق أولاً.",unavailable:"المسار غير متاح مؤقتاً.",concept:"فهم المفهوم",scenario:"موقف عملي",analysis:"تحليل",challenge:"تحدي سريع",synthesis:"قرار هندسي",none:"لا توجد شارة بعد",next:"المستوى التالي",rule:"حد النجاح: 8/10 (80%)",noTimer:"دون مؤقت",finish:"إكمال الرحلة",optional:"المشاريع للتدريب العملي؛ لا تُحتسب آلياً ضمن النتيجة.",noAccount:"يُصدر المدير رمزك بدون تسجيل بريد إلكتروني.",journey:"رحلة من 10 مستويات",select:"اختر إجابة للمتابعة",private:"المحتوى والنتائج محفوظة في التخزين الخاص",conflict:"تم تحديث تقدمك في نافذة أخرى. تابع من آخر نقطة محفوظة.",languages:"اللغات",focusReview:"راجع هذه الدروس",retryLow:"بداية جيدة! خذ وقتك في مراجعة الدروس التالية ثم جرّب تحدياً جديداً.",totalLevels:"المستويات",lessonCount:"درساً",questionCount:"أسئلة"},
 fr:{home:"Mon parcours",title:"Bawaba Academy — Formation IA",subtitle:"Apprenez, expérimentez, débloquez le niveau suivant.",welcome:"Bienvenue",login:"Accéder à mon parcours",access:"Votre code d'accès individuel",enter:"Commencer l'aventure",ask:"Demandez votre code personnel à l'administrateur. Ne le partagez pas.",badCode:"Code invalide ou accès désactivé.",logout:"Déconnexion",level:"Niveau",levels:"Niveaux validés",points:"Points d'expérience",progress:"Votre progression",locked:"Verrouillé",ready:"Disponible",passed:"Validé",resume:"Reprendre le défi",start:"Lancer le défi",study:"Explorer les cours",review:"Réviser les cours",quiz:"Défi de connaissances",quizIntro:"10 questions variées, sans chronomètre. 8 bonnes réponses débloquent le niveau suivant.",question:"Question",of:"sur",submit:"Valider ma réponse",back:"Retour à mon parcours",continue:"Continuer",success:"Bravo ! Vous avez débloqué le niveau suivant.",complete:"Félicitations ! Les dix niveaux sont validés.",retry:"Vous y êtes presque. Révisez les points ci-dessous puis retentez le défi.",tryAgain:"Nouveau défi, questions renouvelées",result:"Résultat du défi",correct:"Bonne réponse",your:"Votre réponse",why:"Explication",practice:"Mise en pratique",lesson:"Cours",project:"Mission pratique",notes:"Révisez les concepts avant de relever le défi.",badges:"Compétences débloquées",earn:"Une nouvelle compétence à chaque niveau validé.",cert:"Attestation de fin de parcours",certNote:"Attestation pédagogique non diplômante : valide les tests de connaissances, pas l'exécution des projets ni une qualification professionnelle.",certificate:"Attestation de réussite",print:"Imprimez cette page depuis votre navigateur.",resources:"Références",guide:"Guide d'étude",final:"Projet final",score:"Meilleur score",attempts:"Tentatives",saved:"Votre progression est sauvegardée automatiquement.",wait:"Le parcours a été mis à jour. Rouvrez la page.",closed:"Ce niveau est verrouillé. Validez d'abord le niveau précédent.",unavailable:"Le parcours est temporairement indisponible.",concept:"Compréhension",scenario:"Situation concrète",analysis:"Analyse",challenge:"Défi express",synthesis:"Décision technique",none:"Aucune compétence validée pour le moment",next:"Niveau suivant",rule:"Réussite : 8/10 (80 %)",noTimer:"Sans chronomètre",finish:"Terminer le parcours",optional:"Les projets servent à la pratique : ils ne sont pas notés automatiquement.",noAccount:"Le code est fourni par l'administration, sans inscription par e-mail.",journey:"Votre aventure en 10 niveaux",select:"Choisissez une réponse pour continuer",private:"Contenu et résultats stockés en privé",conflict:"Votre progression a changé dans un autre onglet. Reprenez au dernier point enregistré.",languages:"Langues",focusReview:"Cours à revoir",retryLow:"C’est un début ! Prenez le temps de revoir les cours suivants puis relevez un nouveau défi.",totalLevels:"Niveaux",lessonCount:"cours",questionCount:"questions"},
 en:{home:"My journey",title:"Bawaba Academy — AI Training",subtitle:"Learn, experiment and unlock the next level.",welcome:"Welcome",login:"Access my journey",access:"Your individual access code",enter:"Start the adventure",ask:"Ask the academy administrator for your personal code. Do not share it.",badCode:"Invalid or inactive code.",logout:"Sign out",level:"Level",levels:"Levels completed",points:"Experience points",progress:"Your progress",locked:"Locked",ready:"Available",passed:"Passed",resume:"Resume challenge",start:"Start challenge",study:"Explore lessons",review:"Review lessons",quiz:"Knowledge challenge",quizIntro:"10 varied questions, no timer. 8 correct answers unlock the next level.",question:"Question",of:"of",submit:"Submit answer",back:"Back to my journey",continue:"Continue",success:"Well done! You unlocked the next level.",complete:"Congratulations! All ten levels are complete.",retry:"You're close. Review the points below and try the challenge again.",tryAgain:"New challenge, refreshed questions",result:"Challenge result",correct:"Correct answer",your:"Your answer",why:"Explanation",practice:"Practical exercise",lesson:"Lesson",project:"Practical mission",notes:"Review the concepts before the challenge.",badges:"Skills unlocked",earn:"Unlock a new skill with each passed level.",cert:"Completion statement",certNote:"Non-accredited educational statement: confirms knowledge-test completion, not project execution or professional qualification.",certificate:"Completion statement",print:"Print this page from your browser.",resources:"References",guide:"Study guide",final:"Final project",score:"Best score",attempts:"Attempts",saved:"Your progress is saved automatically.",wait:"The course was updated. Reopen this page.",closed:"This level is locked. Pass the previous level first.",unavailable:"The course is temporarily unavailable.",concept:"Understanding",scenario:"Real-world situation",analysis:"Analysis",challenge:"Quick challenge",synthesis:"Engineering decision",none:"No skill badges yet",next:"Next level",rule:"Pass: 8/10 (80%)",noTimer:"No timer",finish:"Complete journey",optional:"Projects are for practice; they are not graded automatically.",noAccount:"The administrator issues your code without email sign-up.",journey:"Your ten-level adventure",select:"Choose an answer to continue",private:"Content and results stored privately",conflict:"Your progress changed in another tab. Resume from the last saved point.",languages:"Languages",focusReview:"Lessons to review",retryLow:"A good start! Take your time reviewing these lessons, then try a new challenge.",totalLevels:"Levels",lessonCount:"lessons",questionCount:"questions"},
 es:{home:"Mi recorrido",title:"Bawaba Academy — Formación IA",subtitle:"Aprenda, practique y desbloquee el siguiente nivel.",welcome:"Bienvenido/a",login:"Acceder a mi recorrido",access:"Su código de acceso individual",enter:"Comenzar la aventura",ask:"Solicite su código personal a la administración. No lo comparta.",badCode:"Código no válido o desactivado.",logout:"Cerrar sesión",level:"Nivel",levels:"Niveles superados",points:"Puntos de experiencia",progress:"Su progreso",locked:"Bloqueado",ready:"Disponible",passed:"Superado",resume:"Reanudar desafío",start:"Iniciar desafío",study:"Explorar lecciones",review:"Repasar lecciones",quiz:"Desafío de conocimientos",quizIntro:"10 preguntas variadas, sin cronómetro. 8 aciertos desbloquean el siguiente nivel.",question:"Pregunta",of:"de",submit:"Validar respuesta",back:"Volver a mi recorrido",continue:"Continuar",success:"¡Muy bien! Ha desbloqueado el siguiente nivel.",complete:"¡Felicidades! Ha superado los diez niveles.",retry:"Está cerca. Repase los puntos y vuelva a intentarlo.",tryAgain:"Nuevo desafío con preguntas renovadas",result:"Resultado del desafío",correct:"Respuesta correcta",your:"Su respuesta",why:"Explicación",practice:"Práctica",lesson:"Lección",project:"Misión práctica",notes:"Repase conceptos antes del desafío.",badges:"Competencias desbloqueadas",earn:"Una competencia nueva por cada nivel superado.",cert:"Constancia de finalización",certNote:"Constancia educativa no acreditada: confirma las pruebas de conocimientos, no la realización de proyectos ni una cualificación profesional.",certificate:"Constancia de finalización",print:"Imprima esta página desde el navegador.",resources:"Referencias",guide:"Guía de estudio",final:"Proyecto final",score:"Mejor puntuación",attempts:"Intentos",saved:"Su progreso se guarda automáticamente.",wait:"El itinerario se ha actualizado. Abra la página de nuevo.",closed:"Este nivel está bloqueado. Supere primero el anterior.",unavailable:"El itinerario no está disponible temporalmente.",concept:"Comprensión",scenario:"Situación práctica",analysis:"Análisis",challenge:"Desafío rápido",synthesis:"Decisión técnica",none:"Sin insignias todavía",next:"Siguiente nivel",rule:"Aprobado: 8/10 (80 %)",noTimer:"Sin cronómetro",finish:"Completar recorrido",optional:"Los proyectos son prácticos; no se califican automáticamente.",noAccount:"La administración emite su código sin registro de correo.",journey:"Su aventura de diez niveles",select:"Seleccione una respuesta para continuar",private:"Contenido y resultados guardados en privado",conflict:"Su progreso cambió en otra pestaña. Reanude desde el último punto guardado.",languages:"Idiomas",focusReview:"Lecciones para repasar",retryLow:"¡Es un comienzo! Tómese el tiempo de repasar estas lecciones y luego intente un nuevo desafío.",totalLevels:"Niveles",lessonCount:"lecciones",questionCount:"preguntas"}
};
function locale(value){return LANGS.includes(value)?value:"ar"}
function url(lang,view="",module=0){
  const q=new URLSearchParams({lang:locale(lang)});
  if(view)q.set("view",view);if(module)q.set("m",String(module));
  return ROOT+"?"+q.toString();
}
const link=(href,label,cls="button secondary")=>'<a class="'+esc(cls)+'" href="'+esc(href)+'">'+esc(label)+'</a>';
const hidden=(name,value)=>'<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';
const field=(label,name,type="text",attrs="")=>'<label class="field">'+esc(label)+'<input type="'+type+'" name="'+name+'" '+attrs+' required></label>';
function actionForm(lang,action,mod,label,cls="button",additional=""){
  return '<form method="post" action="'+esc(url(lang))+'" class="inline">'+hidden("action",action)+hidden("lang",lang)+(mod?hidden("m",mod):"")+additional+'<button class="'+cls+'" type="submit">'+esc(label)+'</button></form>';
}
function languageLinks(lang,view="",m=0,n=0){
  return '<nav class="languages" aria-label="'+esc(I18N[lang].languages)+'">'+LANGS.map((l,i)=>'<a lang="'+l+'" class="'+(lang===l?'active':'')+'" '+(lang===l?'aria-current="true"':'')+' href="'+esc(url(l,view,m)+(view==="lesson"&&n?"&n="+n:""))+'">'+['العربية','Français','English','Español'][i]+'</a>').join("")+'</nav>';
}
const ACADEMY_CSS = `
:root{color-scheme:light;--ink:#172a38;--muted:#54707a;--navy:#102d36;--green:#116c5a;--gold:#ffda8b;--line:#dce7e4;--paper:#f4f8f6;--success:#0b6d51;--card:#fff}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:18px}body{margin:0;color:var(--ink);background:var(--paper);overflow-wrap:anywhere;font:16px/1.65 "Segoe UI",Tahoma,Arial,sans-serif}
a{color:inherit;text-decoration:none}a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #e3aa3c;outline-offset:3px}
.top{background:var(--navy);color:#fff;padding:12px max(18px,calc((100vw - 1140px)/2));display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:3px solid var(--gold)}
.brand{font-size:19px;font-weight:850;letter-spacing:.015em;white-space:nowrap}.brand span{color:var(--gold)}.languages{display:flex;gap:5px;flex-wrap:wrap}.languages a{display:inline-flex;align-items:center;min-height:44px;font-size:13px;border:1px solid #ffffff40;color:#e3f2ef;padding:5px 9px;border-radius:8px}.languages a.active{background:#fff;color:var(--navy);font-weight:800}.top .button{background:#ffffff16;color:#fff;border:1px solid #ffffff40;font-size:13px}
main{width:min(1140px,100%);margin:auto;padding:28px 20px 60px}h1,h2,h3,p{margin:0 0 12px}h1{font-size:clamp(28px,5vw,44px);line-height:1.2;font-weight:850}h2{font-size:24px;line-height:1.35}h3{font-size:19px;line-height:1.45}p{line-height:1.7}small,.muted{color:var(--muted);font-size:14px}.hero{background:linear-gradient(125deg,#102d36,#174e49);color:#fff;padding:clamp(22px,4vw,36px);border-radius:20px;margin-bottom:24px;box-shadow:0 15px 32px #102d3617}.hero p{color:#d7e9e4}.eyebrow{color:var(--gold);font-size:13px;font-weight:750;margin-bottom:10px}.hero .button{background:var(--gold);color:#102d36}.hero .button.secondary{background:#ffffff12;color:white;border:1px solid #ffffff44}
.hero-grid{display:grid;grid-template-columns:1.5fr 1fr;gap:24px;align-items:center}.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:20px 0}.stat{background:#ffffff12;border:1px solid #ffffff30;padding:12px 14px;border-radius:12px;min-width:0}.stat strong{font-size:25px;display:block;font-variant-numeric:tabular-nums;line-height:1.3}.stat span{font-size:12px;color:#d9ebe7}.review-links{padding:0;list-style:none}.review-links .button{width:100%;justify-content:flex-start;text-align:start}.progress-row{display:flex;justify-content:space-between;gap:12px;font-size:14px;font-weight:700;margin-bottom:6px}.progress-track{height:13px;border-radius:99px;background:#ffffff25;overflow:hidden}.progress-fill{background:var(--gold);height:100%;border-radius:99px}
.toolbar{display:flex;gap:9px;justify-content:flex-start;align-items:center;flex-wrap:wrap;margin:15px 0}.button{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--green);color:white;border:1px solid transparent;border-radius:11px;padding:11px 17px;font:inherit;font-weight:750;cursor:pointer;text-align:center;line-height:1.4;min-height:44px}.button:hover{filter:brightness(.93)}.button.secondary{color:var(--green);background:#fff;border:1px solid #b6d4ca}.button.block{width:100%}.inline{margin:0;display:inline}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px}.stage{position:relative;display:flex;flex-direction:column;min-width:0;gap:7px;background:white;border:1px solid var(--line);border-radius:15px;padding:19px;box-shadow:0 3px 12px #16392d08}.stage.ready{border:2px solid #318671;background:#fafffc;box-shadow:0 5px 24px #116c5a15}.stage.passed{border-color:#bddace}.stage.locked{background:#edf1ef;color:#53656a}.stage h3{margin:3px 0 0}.stage p{margin:0;font-size:14px}.stage .button{margin-top:auto}.stage .state{display:flex;justify-content:space-between;align-items:center;gap:5px;color:var(--muted);font-size:12px;font-weight:700}.levelnum{display:inline-grid;place-items:center;min-width:38px;height:38px;border-radius:10px;background:#e6eeed;color:var(--navy);font-weight:800;font-size:17px}.ready .levelnum,.passed .levelnum{background:#d6eee5;color:var(--success)}.tag{display:inline-block;background:#e8f4ee;color:#12654f;font-weight:700;font-size:12px;padding:4px 9px;border-radius:99px}.tag.lock{background:#e2e8e5;color:#51656a}.tag.gold{background:#fff0d2;color:#805719}.card{background:white;border:1px solid var(--line);border-radius:16px;padding:clamp(16px,3vw,26px);margin:18px 0;box-shadow:0 4px 18px #16392d08}.narrow{max-width:760px;margin:20px auto}.login{max-width:540px;margin:5vh auto}.login .hero{margin-bottom:0;border-radius:16px 16px 0 0}.login .card{margin:0;border-top:0;border-radius:0 0 16px 16px}.field{display:block;font-weight:700;margin:14px 0}.field input,.field select{display:block;width:100%;border:1px solid #b8c9c6;border-radius:10px;background:white;color:var(--ink);font:inherit;padding:12px;margin:5px 0 10px;min-height:46px}.field input[type=password]{direction:ltr}
.notice{padding:13px 15px;background:#fff2df;border:1px solid #e5c27d;border-radius:12px;color:#644610;margin:15px 0}.notice.ok{color:#115a42;background:#e5f8ee;border-color:#a6d9bf}.lesson{background:#fff;border:1px solid var(--line);border-radius:12px;margin:10px 0;overflow:hidden}.lesson summary{cursor:pointer;padding:15px 17px;font-weight:750;min-height:54px}.lesson summary small{display:block;margin-inline-start:18px;font-weight:400}.lesson .body{padding:0 20px 16px}.lesson-number{display:inline-block;font-size:12px;color:var(--green);margin-inline-end:8px}.exercise,.note{background:#eaf5f1;border-inline-start:4px solid #379478;border-radius:8px;padding:13px 15px;margin-top:12px}.project{background:#102d36;color:white;border-radius:16px;padding:23px;margin:24px 0}.project p{color:#d9eae6}.project .eyebrow{color:var(--gold)}.code,pre{direction:ltr;text-align:left;background:#162c3c;color:#ecf6f7;border-radius:12px;padding:15px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 Consolas,monospace}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;min-width:280px}th,td{text-align:start;border-bottom:1px solid var(--line);padding:10px 12px;vertical-align:top}th{background:#ecf5f2}ul,ol{padding-inline-start:25px}li{margin:6px 0}.references a{text-decoration:underline;color:var(--green);overflow-wrap:anywhere}
.quiz{max-width:770px;margin:auto}.quiz .hero{padding:20px 24px}.quiz .hero h1{font-size:28px}.quiz .progress-track{height:9px}.question-card{background:white;border:1px solid var(--line);border-radius:18px;padding:clamp(18px,4vw,30px);box-shadow:0 12px 32px #16392d12}.question-card h2{font-size:clamp(22px,4vw,28px);line-height:1.45;margin:15px 0 20px}.choices{display:grid;gap:11px;margin:15px 0 24px}.choice{position:relative;display:flex;align-items:flex-start;gap:12px;border:2px solid var(--line);padding:14px 15px;border-radius:13px;cursor:pointer;font-weight:600;line-height:1.6}.choice:hover{border-color:#67a996;background:#f5fbf8}.choice:has(input:checked){border-color:var(--green);background:#e7f5ec}.choice input{margin-top:5px;width:19px;height:19px;accent-color:var(--green);flex:0 0 auto}.choice span{overflow-wrap:anywhere}.review-item{border:1px solid var(--line);border-radius:12px;padding:16px;margin:10px 0}.review-item.correct{border-inline-start:4px solid #448c72}.review-item.wrong{border-inline-start:4px solid #d5a155}.review-item a{text-decoration:underline;color:var(--green);font-weight:700}.badges{display:flex;gap:8px;flex-wrap:wrap}.badge-earned{border:1px solid #b8d7ca;color:#18533f;background:#eaf7ed;border-radius:99px;padding:7px 12px;font-size:14px;font-weight:650}.certificate{border:3px double #c49a46;background:#fffcf5;padding:35px;text-align:center;border-radius:18px}.certificate h1{color:#19463c}.certificate strong{font-size:26px}.token{font-family:monospace;overflow-wrap:anywhere;direction:ltr;color:#16473a;background:#edf7ef;padding:15px;border:1px dashed #7baa97;border-radius:10px;user-select:all;white-space:normal}.admin-table{overflow:auto}.admin-table td{font-size:14px}.admin-table .button{font-size:13px}.admin-table form{min-width:210px}
footer{text-align:center;color:var(--muted);font-size:13px;padding:15px}
@media(max-width:850px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.hero-grid{grid-template-columns:1fr}.top{justify-content:center}}
@media(max-width:540px){main{padding:18px 12px 40px}.top{padding:10px 12px}.brand{font-size:17px}.grid{grid-template-columns:1fr;gap:10px}.stage{padding:15px}.stats{gap:5px}.stat{padding:9px 7px}.stat strong{font-size:20px}.stat span{font-size:11px}.hero{border-radius:15px}.button{padding:11px 14px}.toolbar{gap:7px}.quiz .button.block{min-height:50px}.languages a{padding:5px 7px}.question-card{padding:17px}.choice{padding:13px}.certificate{padding:20px}}
@media print{.top,.toolbar,.button,footer{display:none!important}.certificate{max-width:100%;border:3px double #b59750}body{background:white}}
`;
function page(lang,title,body,{student=false,view="",m=0,n=0,status=200,extra={}}={}){
  const t=I18N[lang];
  return html('<!doctype html><html lang="'+lang+'" dir="'+(lang==="ar"?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' · Bawaba Academy</title><style>'+ACADEMY_CSS+'</style></head><body><header class="top"><a class="brand" href="'+esc(url(lang))+'">BAWABA <span>ACADEMY</span></a>'+languageLinks(lang,view,m,n)+(student?actionForm(lang,"logout",0,t.logout,"button secondary"):"")+'</header><main>'+body+'</main><footer>'+esc(t.private)+' · Bawaba Academy 2027 · <a href="'+esc(url(lang,"privacy"))+'">'+esc({ar:'الخصوصية',fr:'Confidentialité',en:'Privacy',es:'Privacidad'}[lang])+'</a></footer></body></html>',status,extra);
}

// Academy-specific technical privacy information; separate from site-wide legal notices.
// Read-only and public: this view must not load a course, student or admin record.
function privacyInfo(lang){
  const copy={
    ar:["الخصوصية في الأكاديمية","عند تفعيل الحسابات الفردية، يُحفظ الاسم أو الاسم المستعار، ومعرّف الحساب، وبصمة رمز الدخول، والتقدم والنتائج ومحاولة الاختبار الحالية لربطها بحسابك. يستخدم التكوين ملف تعريف ارتباط للدخول؛ سجّل الخروج بعد استخدام جهاز مشترك.","لا تشارك رمز الدخول. يستطيع المسؤول إدارة حسابك والاطلاع على نتائجك وتجديد رمزك أو تعطيله. للاستفسار عن بياناتك أو طلب تصحيحها، تواصل مع إدارة البوابة."],
    fr:["Confidentialité dans l’Académie","Une fois les comptes individuels activés, le nom ou pseudonyme, l’identifiant du compte, l’empreinte du code d’accès, la progression, les résultats et la tentative en cours sont conservés pour les rattacher au compte. La formation utilise un cookie de session ; déconnectez-vous sur un appareil partagé.","Ne partagez pas votre code. L’administrateur peut gérer votre compte, consulter vos résultats, renouveler votre code ou le désactiver. Pour toute question ou demande de correction de vos données, contactez l’administration de Bawaba."],
    en:["Privacy in the Academy","When individual accounts are activated, the name or pseudonym, account identifier, access-code hash, progress, results and current quiz attempt are stored and associated with the account. The course uses a session cookie; sign out on shared devices.","Do not share your access code. The administrator can manage your account, view results and rotate or disable your code. Contact the Bawaba administration for questions about your data or to request corrections."],
    es:["Privacidad en la Academia","Una vez activadas las cuentas individuales, se guardan el nombre o seudónimo, el identificador de cuenta, el hash del código de acceso, el progreso, los resultados y el intento de examen en curso para asociarlos a la cuenta. La formación utiliza una cookie de sesión; cierra sesión en dispositivos compartidos.","No compartas tu código de acceso. La administración puede gestionar tu cuenta, consultar los resultados, renovar tu código o desactivarlo. Contacta con la administración de Bawaba para consultas sobre tus datos o para solicitar correcciones."]
  }[lang];
  return page(lang,copy[0],'<div class="card narrow"><h1>'+esc(copy[0])+'</h1><p>'+esc(copy[1])+'</p><p>'+esc(copy[2])+'</p>'+link(url(lang),I18N[lang].back)+'</div>',{view:"privacy"});
}
function notice(text,good=false){return '<div class="notice'+(good?' ok':'')+'" role="status">'+esc(text)+'</div>'}
function errorPage(lang,message,status=400,student=false){return page(lang,I18N[lang].title,'<div class="card narrow">'+notice(message)+link(url(lang),I18N[lang].back)+'</div>',{status,student})}
function academyLogin(lang,message="",status=200){
  const t=I18N[lang];
  return page(lang,t.login,'<div class="login"><div class="hero"><div class="eyebrow">2027 · '+esc(t.journey)+'</div><h1>'+esc(t.title)+'</h1><p>'+esc(t.subtitle)+'</p><div class="stats"><div class="stat"><strong>10</strong><span>'+esc(t.totalLevels)+'</span></div><div class="stat"><strong>150</strong><span>'+esc(t.lessonCount)+'</span></div><div class="stat"><strong>4</strong><span>'+esc(t.languages)+'</span></div></div></div><div class="card"><h2>'+esc(t.login)+'</h2>'+(message?notice(message):'')+'<form method="post" action="'+esc(url(lang))+'">'+hidden("action","login")+hidden("lang",lang)+field(t.access,"code","password",'maxlength="80" autocomplete="current-password"')+'<button class="button block">'+esc(t.enter)+'</button></form><p class="muted" style="margin-top:14px">'+esc(t.ask)+'</p><p class="muted">'+esc(t.noAccount)+'</p></div></div>',{status});
}
function validText(v,max=10000){return typeof v==="string"&&v.length>0&&v.length<=max}
function validBlocks(xs){
  if(!Array.isArray(xs)||xs.length>80)return false;
  return xs.every(x=>{
    if(!x||typeof x!=="object")return false;
    if(["heading","paragraph","code","note"].includes(x.type))return validText(x.text);
    if(x.type==="list")return Array.isArray(x.items)&&x.items.length<=50&&x.items.every(v=>validText(v));
    if(x.type==="table")return Array.isArray(x.rows)&&x.rows.length<=50&&x.rows.every(r=>Array.isArray(r)&&r.length<=10&&r.every(v=>typeof v==="string"&&v.length<=10000));
    if(x.type==="links")return Array.isArray(x.items)&&x.items.length<=50&&x.items.every(v=>v&&validText(v.text,500)&&validText(v.href,1500)&&/^https:\/\//.test(v.href));
    return false;
  });
}
export function validateBundle(b){
  if(!b||b.schema!=="bawaba-academy-v1"||!validText(b.revision,60)||!b.languages||!Array.isArray(b.questions)||b.questions.length!==10)return false;
  for(const l of LANGS){
    const c=b.languages[l];
    if(!c||!validText(c.title,200)||!Array.isArray(c.modules)||c.modules.length!==10||!["intro","tutorial","final","references"].every(k=>validBlocks(c[k])))return false;
    for(const [i,m] of c.modules.entries()){
      if(!m||!validText(m.title,200)||!validText(m.technical,200)||!Array.isArray(m.lessons)||m.lessons.length!==15||!m.project||!["title","brief","criteria"].every(k=>validText(m.project[k]))||typeof m.example!=="string"||m.example.length>10000)return false;
      if(!m.lessons.every((x,j)=>x&&x.id===i*15+j+1&&["title","explanation","exercise"].every(k=>validText(x[k]))&&typeof x.technical==="string"&&x.technical.length<=300))return false;
    }
  }
  for(const [i,qs] of b.questions.entries()){
    if(!Array.isArray(qs)||qs.length<25||qs.length>100||new Set(qs.map(q=>q?.id)).size!==qs.length)return false;
    const kinds=["concept","scenario","analysis","challenge","synthesis"];const counts={};
    for(const q of qs){
      if(!q||!validText(q.id,90)||!/^[-\w]+$/.test(q.id)||!kinds.includes(q.kind)||!Number.isInteger(q.lesson)||q.lesson<=i*15||q.lesson>(i+1)*15||!q.locales)return false;
      counts[q.kind]=(counts[q.kind]||0)+1;
      for(const l of LANGS){
        const x=q.locales[l];
        if(!x||!validText(x.prompt,2500)||!validText(x.feedback,3000)||!Array.isArray(x.options)||x.options.length!==3||new Set(x.options).size!==3||!x.options.every(a=>validText(a,2500)))return false;
      }
    }
    if(counts.concept<15||counts.scenario<4||counts.analysis<3||counts.challenge<1||counts.synthesis<2)return false;
    // The test builder needs different learning objectives across case types.
    const cases=qs.filter(q=>["scenario","analysis","synthesis"].includes(q.kind));
    if(new Set(cases.map(q=>q.lesson)).size<9||new Set(qs.filter(q=>q.kind==="concept").map(q=>q.lesson)).size!==15)return false;
  }
  return true;
}
function renderBlocks(xs){
  return xs.map(x=>{
    if(x.type==="heading")return '<h3>'+esc(x.text)+'</h3>';
    if(x.type==="paragraph")return '<p>'+esc(x.text)+'</p>';
    if(x.type==="note")return '<p class="note">'+esc(x.text)+'</p>';
    if(x.type==="code")return '<pre class="code">'+esc(x.text)+'</pre>';
    if(x.type==="list"){const tag=x.ordered?"ol":"ul";return '<'+tag+'>'+x.items.map(t=>'<li>'+esc(t)+'</li>').join("")+'</'+tag+'>'}
    if(x.type==="table")return '<div class="table-wrap"><table>'+x.rows.map((r,i)=>'<tr>'+r.map(v=>i===0?'<th>'+esc(v)+'</th>':'<td>'+esc(v)+'</td>').join("")+'</tr>').join("")+'</table></div>';
    if(x.type==="links")return '<ul class="references">'+x.items.map(v=>'<li><a href="'+esc(v.href)+'" rel="noopener noreferrer">'+esc(v.text)+'</a></li>').join("")+'</ul>';
    return "";
  }).join("");
}
function progressOf(s){return s.progress||{}}
function passedCount(s){return Object.values(progressOf(s)).filter(x=>x.passed===true).length}
function unlocked(s){let n=1;while(n<=10&&progressOf(s)[n]?.passed===true)n++;return n}
function canAccess(s,m){return Number.isInteger(m)&&m>=1&&m<=10&&(m<=unlocked(s)||progressOf(s)[m]?.passed===true)}
function progressBar(n,label){return '<div class="progress-track" role="progressbar" aria-label="'+esc(label)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+n+'"><div class="progress-fill" style="width:'+n+'%"></div></div>'}
function statsEntry(score,label){return '<div class="stat"><strong>'+esc(score)+'</strong><span>'+esc(label)+'</span></div>'}
function dashboard(lang,student,bundle){
  const t=I18N[lang],c=bundle.languages[lang],p=progressOf(student),n=passedCount(student),next=unlocked(student);
  const average=n?Math.round(Object.values(p).filter(v=>v.passed).reduce((a,v)=>a+v.best,0)*10/n):0;
  const resume=next<=10&&student.attempt?.module===next&&!student.attempt.done;
  let content='<div class="hero"><div class="eyebrow">'+esc(t.journey)+'</div><div class="hero-grid"><div><h1>'+esc(t.welcome)+', '+esc(student.name)+'</h1><p>'+esc(t.subtitle)+'</p><div class="toolbar">'+(next<=10?link(url(lang,resume?"quiz":"module",next),(resume?t.resume:t.study)+" · "+t.level+" "+next,"button"):link(url(lang,"certificate"),t.certificate,"button"))+link(url(lang,"guide"),t.guide,"button secondary")+'</div></div><div><div class="progress-row"><span>'+esc(t.progress)+'</span><span>'+n*10+'%</span></div>'+progressBar(n*10,t.progress)+'<div class="stats">'+statsEntry(n+"/10",t.levels)+statsEntry(n*100+" XP",t.points)+statsEntry(n?average+"%":"—",lang==="fr"?"Moyenne des réussites":lang==="ar"?"متوسط النجاح":lang==="es"?"Media de aprobados":"Passed-level average")+'</div><p class="muted" style="color:#d8eae5;margin-bottom:0">'+esc(t.saved)+'</p></div></div></div>';
  if(n===10)content+=notice(t.complete,true);
  content+='<h2>'+esc(t.home)+'</h2><section class="grid">';
  for(let i=1;i<=10;i++){
    const m=c.modules[i-1],pass=p[i]?.passed===true,available=canAccess(student,i),status=pass?t.passed:available?t.ready:t.locked;
    const active=available&&!pass&&student.attempt?.module===i&&!student.attempt.done;
    content+='<article class="stage '+(pass?'passed':available?'ready':'locked')+'"><div class="state"><span class="levelnum">'+String(i).padStart(2,"0")+'</span><span class="tag '+(!available?'lock':pass?'':'gold')+'">'+esc((pass?'✓ ':!available?'🔒 ':'')+status)+'</span></div><h3>'+esc(m.title)+'</h3><p class="muted">'+esc(m.technical)+'</p><p>'+esc(p[i]?.best!=null?t.score+" : "+p[i].best+"/10":available?"15 "+t.lessonCount+" · 10 "+t.questionCount:"")+'</p>'+(available?link(url(lang,active?"quiz":"module",i),active?t.resume:pass?t.review:t.study,"button "+(pass?"secondary":"")):"")+'</article>';
  }
  content+='</section><div class="card"><h2>'+esc(t.badges)+'</h2><p class="muted">'+esc(t.earn)+'</p><div class="badges">'+(n?c.modules.map((m,i)=>p[i+1]?.passed?'<span class="badge-earned">✓ '+esc(m.title)+'</span>':"").join(""):esc(t.none))+'</div></div><div class="toolbar">'+link(url(lang,"resources"),t.resources)+(n===10?link(url(lang,"final"),t.final):"")+'</div>';
  return page(lang,t.home,content,{student:true});
}
function modulePage(lang,s,bundle,number){
  const t=I18N[lang],c=bundle.languages[lang],m=c.modules[number-1],p=progressOf(s)[number],pass=p?.passed===true,ongoing=s.attempt?.module===number&&!s.attempt.done;
  let content='<div class="toolbar">'+link(url(lang),t.back)+'</div><div class="hero"><div class="eyebrow">'+esc(t.level)+" "+number+"/10"+(pass?" · ✓ "+esc(t.passed):"")+'</div><h1>'+esc(m.title)+'</h1><p>'+esc(m.technical)+'</p><div class="toolbar">'+(pass?link(url(lang,number===10?"certificate":"module",number===10?0:number+1),number===10?t.finish:t.next,"button"):ongoing?link(url(lang,"quiz",number),t.resume,"button"):actionForm(lang,"start",number,t.start,"button"))+'</div><p>'+esc(t.quizIntro)+'</p></div>';
  if(number===1) content+='<details class="card"><summary>'+esc(c.tutorial[0]?.text||t.practice)+'</summary>'+renderBlocks(c.tutorial)+'</details>';
  content+='<h2>15 '+esc(t.lessonCount)+'</h2>';
  for(const lesson of m.lessons){
    content+='<details class="lesson" id="lesson-'+lesson.id+'"><summary><span class="lesson-number">'+esc(t.lesson)+' '+String(lesson.id).padStart(3,"0")+'</span>'+esc(lesson.title)+(lesson.technical?'<small>'+esc(lesson.technical)+'</small>':"")+'</summary><div class="body"><p>'+esc(lesson.explanation)+'</p><div class="exercise"><strong>'+esc(t.practice)+'</strong><p style="margin-bottom:0">'+esc(lesson.exercise)+'</p></div></div></details>';
  }
  if(m.example)content+='<div class="note">'+esc(m.example)+'</div>';
  content+='<div class="project"><div class="eyebrow">'+esc(t.project)+'</div><h2>'+esc(m.project.title)+'</h2><p>'+esc(m.project.brief)+'</p><p>'+esc(m.project.criteria)+'</p><p style="font-size:13px">'+esc(t.optional)+'</p></div><div class="card"><h2>'+esc(t.quiz)+'</h2><p>'+esc(t.quizIntro)+'</p><div class="toolbar">'+(pass?'<span class="tag">✓ '+esc(t.passed)+" · "+p.best+'/10</span>':ongoing?link(url(lang,"quiz",number),t.resume,"button"):actionForm(lang,"start",number,t.start))+'</div></div>';
  // Use native anchor targets; CSS :target displays the definition via a separate open lesson view in feedback.
  return page(lang,m.title,content,{student:true,view:"module",m:number});
}
function ancillaryPage(lang,s,bundle,view){
  const t=I18N[lang],c=bundle.languages[lang];
  const title=view==="resources"?t.resources:view==="guide"?t.guide:t.final;
  const blocks=view==="resources"?c.references:view==="guide"?c.intro:c.final;
  return page(lang,title,'<div class="toolbar">'+link(url(lang),t.back)+'</div><div class="card narrow"><h2>'+esc(title)+'</h2>'+renderBlocks(blocks)+'</div>',{student:true,view});
}
function certificatePage(lang,s){
  const t=I18N[lang],p=progressOf(s),avg=Math.round(Object.values(p).filter(v=>v.passed).reduce((a,v)=>a+v.best,0));
  const finished=Object.values(p).map(v=>v.completedAt||0).reduce((a,b)=>Math.max(a,b),0);
  return page(lang,t.certificate,'<div class="toolbar">'+link(url(lang),t.back)+link(url(lang,"final"),t.final)+'</div><div class="certificate narrow"><div class="eyebrow" style="color:#805719">BAWABA ACADEMY · 2027</div><h1>'+esc(t.certificate)+'</h1><p><strong>'+esc(s.name)+'</strong></p><p>AI Agent Manager · Applied LLM Engineering</p><p>10/10 '+esc(t.levels)+' · '+avg+'% · 1 000 XP</p><p>'+esc(new Intl.DateTimeFormat(lang,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(finished)))+'</p><p class="muted">'+esc(t.certNote)+'</p></div><p class="muted narrow">'+esc(t.print)+'</p>',{student:true,view:"certificate"});
}
function lessonReview(lang,s,bundle,m,n){
  const t=I18N[lang],lesson=bundle.languages[lang].modules[m-1].lessons.find(x=>x.id===n);
  if(!lesson)return errorPage(lang,t.unavailable,404,true);
  return page(lang,lesson.title,'<div class="toolbar">'+link(url(lang,"quiz",m),t.result)+link(url(lang,"module",m),t.review)+'</div><div class="card narrow"><span class="tag">'+esc(t.lesson)+" "+lesson.id+'</span><h2 style="margin-top:12px">'+esc(lesson.title)+'</h2><p>'+esc(lesson.explanation)+'</p><div class="exercise"><strong>'+esc(t.practice)+'</strong><p>'+esc(lesson.exercise)+'</p></div></div>',{student:true,view:"lesson",m,n:lesson.id});
}
function shuffle(xs){
  const a=xs.slice();for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a;
}
function makeAttempt(bundle,hash,m,previous,now){
  const pool=bundle.questions[m-1],used=new Set(),last=new Set(previous?.module===m?previous.items.map(x=>x.id):[]);
  function take(kind,count){
    const opts=shuffle(pool.filter(q=>q.kind===kind&&!used.has(q.lesson))).sort((a,b)=>Number(last.has(a.id))-Number(last.has(b.id)));
    const selected=[];
    for(const q of opts){if(used.has(q.lesson))continue;selected.push(q);used.add(q.lesson);if(selected.length===count)break}
    if(selected.length!==count)throw new Error("Insufficient independent question objectives");
    return selected;
  }
  const quick=take("challenge",1),scenario=take("scenario",3),analysis=take("analysis",1),synthesis=take("synthesis",1),concept=take("concept",4);
  const sequence=[...shuffle([...concept,...scenario,...analysis,...quick]),...synthesis];
  return {id:randomBytes(18).toString("base64url"),module:m,hash,items:sequence.map(q=>({id:q.id,order:shuffle([0,1,2])})),answers:[],done:false,startedAt:now};
}
function questionFor(bundle,a,i){const item=a.items[i];return bundle.questions[a.module-1].find(q=>q.id===item?.id)}
function quizPage(lang,s,bundle,hash,m){
  const t=I18N[lang],a=s.attempt;
  if(!a||a.module!==m||a.hash!==hash)return page(lang,t.quiz,'<div class="card narrow"><h1>'+esc(t.quiz)+'</h1><p>'+esc(t.quizIntro)+'</p>'+actionForm(lang,"start",m,t.start)+'<div class="toolbar">'+link(url(lang,"module",m),t.review)+'</div></div>',{student:true,view:"quiz",m});
  if(a.done)return resultsPage(lang,s,bundle,a);
  const index=a.answers.length,question=questionFor(bundle,a,index),x=question.locales[lang],item=a.items[index];
  const choices=item.order.map((original,position)=>'<label class="choice"><input type="radio" name="answer" value="'+position+'" required><span>'+esc(x.options[original])+'</span></label>').join("");
  const content='<div class="quiz"><div class="toolbar">'+link(url(lang,"module",m),t.review)+link(url(lang),t.back)+'</div><div class="hero"><div class="progress-row"><span>'+esc(t.question)+' '+(index+1)+' '+esc(t.of)+' 10</span><span>'+esc(t.noTimer)+'</span></div>'+progressBar(index*10,t.quiz)+'<h1 style="margin-top:14px">'+esc(t.level)+' '+m+' · '+esc(t.quiz)+'</h1><p style="margin-bottom:0">'+esc(t.rule)+'</p></div><section class="question-card"><span class="tag gold">'+esc(t[question.kind])+'</span><h2>'+esc(x.prompt)+'</h2><form method="post" action="'+esc(url(lang))+'">'+hidden("action","answer")+hidden("lang",lang)+hidden("m",m)+hidden("attempt",a.id)+hidden("step",index)+'<div class="choices" role="radiogroup" aria-label="'+esc(t.select)+'">'+choices+'</div><button type="submit" class="button block">'+esc(t.submit)+'</button></form></section><p class="muted" style="margin-top:14px">'+esc(t.saved)+'</p></div>';
  return page(lang,t.quiz,content,{student:true,view:"quiz",m});
}
function resultsPage(lang,s,bundle,a){
  const t=I18N[lang],m=a.module,success=a.score>=SCORE_TO_PASS;
  let content='<div class="quiz"><div class="hero"><div class="eyebrow">'+esc(t.level)+" "+m+' · '+esc(t.result)+'</div><h1>'+a.score+'/10 · '+a.score*10+'%</h1>'+progressBar(a.score*10,t.result)+'<p style="margin-top:16px">'+esc(success?(m===10?t.complete:t.success):a.score<=4?t.retryLow:t.retry)+'</p>'+(success?'<span class="tag gold">✓ +100 XP · '+esc(t.passed)+'</span>':"")+'<div class="toolbar">'+(success?link(url(lang,m===10?"certificate":"module",m===10?0:m+1),m===10?t.certificate:t.next,"button"):actionForm(lang,"start",m,t.tryAgain,"button"))+link(url(lang),t.back,"button secondary")+'</div></div>';
  const missed=a.items.map((_,i)=>a.answers[i]!==0?questionFor(bundle,a,i)?.lesson:null).filter(n=>n!=null);
  if(missed.length){
    const lessons=bundle.languages[lang].modules[m-1].lessons;
    content+='<div class="card"><h2>'+esc(t.focusReview)+'</h2><ul class="review-links">'+[...new Set(missed)].map(n=>'<li>'+link(url(lang,"lesson",m)+"&n="+n,t.lesson+" "+n+" · "+(lessons.find(x=>x.id===n)?.title||""),"button secondary")+'</li>').join("")+'</ul></div>';
  }
  content+='<div class="card"><h2>'+esc(t.result)+'</h2>';
  for(let i=0;i<10;i++){
    const q=questionFor(bundle,a,i),x=q.locales[lang],answer=a.answers[i],right=answer===0;
    const reviewLink=url(lang,"lesson",m)+"&n="+q.lesson;
    content+='<article class="review-item '+(right?'correct':'wrong')+'"><span class="tag '+(right?'':'gold')+'">'+(right?'✓':'×')+' '+esc(t.question)+' '+(i+1)+'</span><h3 style="margin-top:10px">'+esc(x.prompt)+'</h3><p><strong>'+esc(t.your)+':</strong> '+esc(x.options[answer])+'</p><p><strong>'+esc(t.correct)+':</strong> '+esc(x.options[0])+'</p><p><strong>'+esc(t.why)+':</strong> '+esc(x.feedback)+'</p><a href="'+esc(reviewLink)+'">'+esc(t.review)+' · '+esc(t.lesson)+' '+q.lesson+'</a></article>';
  }
  content+='</div></div>';
  return page(lang,t.result,content,{student:true,view:"quiz",m});
}
function makeCode(id){
  const secret=randomBytes(24).toString("base64url");
  return {code:"BAWABA."+id+"."+secret,codeHash:digest(secret).toString("hex"),epoch:randomBytes(12).toString("hex")};
}
function studentIdFromCode(code){return typeof code==="string"&&/^BAWABA\.[a-f0-9]{24}\.[\w-]{32}$/.test(code.trim())?code.trim().split(".")[1]:null}
function validStudent(s){return s&&/^[a-f0-9]{24}$/.test(s.id||"")&&/^[a-f0-9]{24}$/.test(s.epoch||"")&&/^[a-f0-9]{64}$/.test(s.codeHash||"")&&typeof s.name==="string"&&s.progress&&typeof s.progress==="object"}
function studentSign(value,key){return createHmac("sha256",key).update("bawaba-academy:v1:"+value).digest("base64url")}
function studentCookie(s,key,now){
  const value=[Math.floor(now/1000)+TTL,s.id,s.epoch,randomBytes(12).toString("hex")].join(".");
  return COOKIE_V2+"="+value+"."+studentSign(value,key)+"; Path=/formation-ai; Max-Age="+TTL+"; HttpOnly; Secure; SameSite=Strict";
}
function sessionClaims(req,key,now){
  const token=(req.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(COOKIE_V2+"="))?.slice(COOKIE_V2.length+1);
  if(!token||!/^\d{10}\.[a-f0-9]{24}\.[a-f0-9]{24}\.[a-f0-9]{24}\.[\w-]{43}$/.test(token))return null;
  const [exp,id,epoch,nonce,signature]=token.split(".");
  if(Number(exp)<=Math.floor(now/1000)||Number(exp)>Math.floor(now/1000)+TTL||!eq(Buffer.from(signature),Buffer.from(studentSign([exp,id,epoch,nonce].join("."),key))))return null;
  return {id,epoch};
}
function studentRedirect(lang,view="",m=0,cookie=""){
  return new Response(null,{status:303,headers:{...PAGE_HEADERS,Location:url(lang,view,m),...(cookie?{"Set-Cookie":cookie}:{})}});
}
function logoutCookie(){return COOKIE_V2+"=; Path=/formation-ai; Max-Age=0; HttpOnly; Secure; SameSite=Strict"}
function adminAuthorized(form,env){
  const hash=env.FORMATION_AI_ADMIN_HASH||"",token=form.get("token");
  return /^[a-f0-9]{64}$/i.test(hash)&&typeof token==="string"&&token.length>0&&token.length<=256&&eq(digest(token),Buffer.from(hash,"hex"));
}
function adminPage(active,message="",status=200,extra=""){
  const tokenField=()=>field("Code administrateur / رمز الإدارة","token","password",'maxlength="256" autocomplete="off"');
  function formStart(action,enc=""){return '<form method="post" action="'+ADMIN+'" '+enc+'>'+hidden("action",action)}
  const content='<div class="hero"><div class="eyebrow">Bawaba Academy · Administration</div><h1>Gestion de la formation</h1><p>إدارة التكوين والحسابات الفردية</p><span class="tag '+(active?'':'gold')+'">'+(active?'✓ Académie active — accès individuels':'Ancienne formation active — import en attente')+'</span></div>'+(message?notice(message,status<400):'')+extra+
  '<div class="card"><h2>1. Importer le programme Academy 2027</h2><p class="muted">Importez uniquement la dernière version JSON validée de la formation ; les cours et les corrigés restent dans le stockage privé. Avant la première activation, préparez et transmettez les codes individuels à toutes les personnes ayant déjà accès (section 2). L’activation remplace le mot de passe collectif par les codes personnels sans supprimer l’ancien fichier.</p>'+formStart("import",'enctype="multipart/form-data"')+tokenField()+field("Fichier JSON Academy 2027 (version validée)","file","file",'accept=".json,application/json"')+'<button class="button block">Activer / mettre à jour le parcours</button></form></div>'+
  '<div class="card"><h2>2. Créer un accès individuel</h2><p class="muted">Un nom ou pseudonyme suffit. Le code est affiché une seule fois ; transmettez-le en privé à l’étudiant. Les résultats restent attachés à son profil.</p>'+formStart("create")+tokenField()+field("Nom / pseudonyme de l’étudiant","name","text",'maxlength="80" autocomplete="off"')+'<button class="button block">Générer le code individuel</button></form></div>'+
  '<div class="card"><h2>3. Suivi des étudiants</h2>'+formStart("list")+tokenField()+'<button class="button block">Afficher les résultats et les accès</button></form></div>'+
  '<div class="card"><h2>4. Vérifier la version importée / التحقق من الإصدار المستورد</h2><p class="muted">Lecture seule : confirmez la révision et l’empreinte SHA-256 enregistrées à l’import, sans afficher les cours ni les profils étudiants.</p>'+formStart("verify")+tokenField()+'<button class="button block">Vérifier la version importée</button></form></div>'+
  (!active?'<details class="card"><summary>Ancien programme (avant activation uniquement)</summary><p class="muted">Vous pouvez encore importer le fichier HTML original jusqu’à l’activation.</p><form method="post" action="'+ADMIN+'" enctype="multipart/form-data">'+tokenField()+field("Fichier HTML","file","file",'accept=".html,.htm,text/html"')+'<button class="button block">Enregistrer l’ancien contenu</button></form></details>':'')+
  '<div class="toolbar">'+link(ROOT,"Ouvrir la formation")+'</div>';
  return page("fr","Administration",content,{status});
}
async function listStudents(db){
  const entries=(await db.list({prefix:STUDENT})).blobs||[];
  const result=[];
  // Bound UI fetches; owners can manage an individual account by its ID from the receipt.
  for(let i=0;i<Math.min(entries.length,200);i+=20){
    const chunk=await Promise.all(entries.slice(i,i+20).map(x=>db.get(x.key,{type:"json"})));
    result.push(...chunk.filter(validStudent));
  }
  return {students:result,total:entries.length};
}
function adminStudents(list){
  let h='<div class="card"><h2>Comptes étudiants ('+list.total+')</h2><p class="muted">Au maximum 200 profils affichés. Pour un code oublié, régénérez l’accès sans perdre les résultats.</p><div class="admin-table"><table><thead><tr><th>Étudiant</th><th>Niveaux validés</th><th>Scores</th><th>Accès</th></tr></thead><tbody>';
  for(const s of list.students){
    const scores=Array.from({length:10},(_,i)=>progressOf(s)[i+1]?.best==null?"—":String(progressOf(s)[i+1].best)+"/10").join(" · ");
    h+='<tr><td>'+esc(s.name)+'<br><small>'+esc(s.id)+'</small></td><td>'+passedCount(s)+'/10</td><td>'+esc(scores)+'</td><td>'+esc(s.revoked?"Désactivé":"Actif")+'</td></tr>';
  }
  h+='</tbody></table></div><h3 style="margin-top:20px">Gérer un accès par identifiant</h3><form method="post" action="'+ADMIN+'">'+field("Code administrateur","token","password",'maxlength="256" autocomplete="off"')+field("Identifiant de l’étudiant (affiché dans le tableau)","id","text",'maxlength="24" pattern="[a-f0-9]{24}"')+'<div class="toolbar"><button class="button" name="action" value="rotate">Régénérer le code / réactiver</button><button class="button secondary" name="action" value="revoke">Désactiver l’accès</button></div></form></div>';
  return h;
}
function codeReceipt(name,id,code){
  return '<div class="card"><h2>Accès individuel créé</h2><p>Étudiant : <strong>'+esc(name)+'</strong></p><p>Identifiant : <code>'+esc(id)+'</code></p><p class="muted">Copiez et transmettez ce code par un canal privé. Il ne sera plus affiché.</p><div class="token" dir="ltr">'+esc(code)+'</div><p style="margin-top:12px"><a class="button secondary" href="'+ROOT+'">Page de connexion étudiant</a></p></div>';
}
async function readRecord(db,id){return db.getWithMetadata(STUDENT+id,{type:"json"})}
async function updateRecord(db,record,data){
  if(!record?.etag)return false;
  const result=await db.setJSON(STUDENT+data.id,data,{onlyIfMatch:record.etag});
  return result?.modified===true;
}
async function adminHandler(req,db,active,env,clock,legacy){
  if(req.method==="GET")return adminPage(active);
  if(!sameOrigin(req))return html("Forbidden",403);
  if(Number(req.headers.get("content-length")||0)>MAX_UPLOAD+100000)return html("File too large",413);
  const form=await boundedForm(req,MAX_UPLOAD+100000),action=form.get("action");
  if(!action&&!active)return legacy(new Request(req.url,{method:"POST",headers:{origin:req.headers.get("origin")},body:form}));
  if(!adminAuthorized(form,env))return adminPage(active,"Code administrateur incorrect / رمز الإدارة غير صحيح.",403);
  if(action==="import"){
    if(!sessionKey(env))return adminPage(active,"La clé de session Netlify est absente ou invalide. Activation annulée.",503);
    const f=form.get("file");
    if(!f||typeof f.text!=="function"||f.size>MAX_UPLOAD||f.size<100||!/\.json$/i.test(f.name||""))return adminPage(active,"Choisissez le fichier JSON Academy valide (maximum 1,5 Mo).",400);
    const raw=await f.text();let data;
    try{data=JSON.parse(raw)}catch{return adminPage(active,"Ce fichier n’est pas un programme JSON Academy.",400)}
    if(!validateBundle(data))return adminPage(active,"Programme incomplet ou invalide : 4 langues, 10 modules, 150 cours et banque d’examens exigés.",400);
    const hash=digest(raw).toString("hex");
    await db.setJSON(BUNDLE,{hash,data});
    // Activate only after the complete bundle was saved. Prior course blob is left intact.
    await db.set(ACTIVE,"v1");
    return adminPage(true,"Programme Academy activé : accès individuels, 10 niveaux et banque privée importés.");
  }
  if(action==="create"){
    const name=typeof form.get("name")==="string"?form.get("name").trim():"";
    if(!name||name.length>80||/[\u0000-\u001f]/.test(name))return adminPage(active,"Indiquez un nom ou pseudonyme valide (80 caractères maximum).",400);
    const id=randomBytes(12).toString("hex"),c=makeCode(id);
    const data={id,name,codeHash:c.codeHash,epoch:c.epoch,createdAt:clock(),revoked:false,progress:{},attempt:null};
    const stored=await db.setJSON(STUDENT+id,data,{onlyIfNew:true});
    if(!stored?.modified)return adminPage(active,"Collision de création : réessayez.",409);
    return adminPage(active,"L’accès est prêt.",200,codeReceipt(name,id,c.code));
  }
  if(action==="verify"){
    if(!active)return adminPage(false,"Aucun programme Academy individuel n’est activé.",409);
    const stored=await db.get(BUNDLE,{type:"json"});
    if(!stored||!/^[a-f0-9]{64}$/.test(stored.hash||"")||!validateBundle(stored.data))return adminPage(true,"Version importée introuvable ou invalide. Aucune modification effectuée.",503);
    const receipt='<div class="card"><h2>Version importée — contrôle en lecture seule</h2><p>Révision : <code dir="ltr" style="overflow-wrap:anywhere">'+esc(stored.data.revision)+'</code></p><p>SHA-256 enregistré à l’import : <code dir="ltr" style="overflow-wrap:anywhere">'+esc(stored.hash)+'</code></p><p class="muted">Comparez ces valeurs avec le fichier validé. Ce contrôle ne teste ni la connexion étudiant ni la sauvegarde de sa progression.</p></div>';
    return adminPage(true,"",200,receipt);
  }
  if(action==="list")return adminPage(active,"",200,adminStudents(await listStudents(db)));
  if(action==="rotate"||action==="revoke"){
    const id=form.get("id");if(typeof id!=="string"||!/^[a-f0-9]{24}$/.test(id))return adminPage(active,"Identifiant invalide.",400);
    const record=await readRecord(db,id);if(!record||!validStudent(record.data))return adminPage(active,"Étudiant introuvable.",404);
    const data={...record.data};
    if(action==="revoke"){
      data.revoked=true;data.epoch=randomBytes(12).toString("hex");
      if(!await updateRecord(db,record,data))return adminPage(active,"Modification concurrente : rechargez puis réessayez.",409);
      return adminPage(active,"Accès désactivé ; les résultats sont conservés.");
    }
    const c=makeCode(id);Object.assign(data,{codeHash:c.codeHash,epoch:c.epoch,revoked:false});
    if(!await updateRecord(db,record,data))return adminPage(active,"Modification concurrente : rechargez puis réessayez.",409);
    return adminPage(active,"Code régénéré ; l’ancien code et les anciennes sessions sont invalidés.",200,codeReceipt(data.name,id,c.code));
  }
  return adminPage(active,"Action non reconnue.",400);
}
export function createHandler({env=process.env,clock=()=>Date.now(),store=backingStore}={}){
  const legacy=createLegacyHandler({env,clock,store});
  let cache=null;
  async function getBundle(db){
    // Use ETags to avoid downloading the private bundle repeatedly in a warm function.
    const found=await db.getWithMetadata(BUNDLE,{type:"json",...(cache?.etag?{etag:cache.etag}:{})});
    if(!found)return null;
    if(cache&&found.etag===cache.etag&&found.data===null)return cache.value;
    const value=found.data;
    if(!value||!/^[a-f0-9]{64}$/.test(value.hash||"")||!validateBundle(value.data))return null;
    cache={etag:found.etag,value};
    return value;
  }
  return async function handler(req){
    const u=new URL(req.url),path=u.pathname.replace(/\/$/,""),isAdmin=path==="/formation-ai/admin";
    if(path!=="/formation-ai"&&!isAdmin)return html("Not found",404);
    if(req.method!=="GET"&&req.method!=="POST")return html("Method not allowed",405,{Allow:"GET, POST"});
    if(req.method==="POST"&&!sameOrigin(req))return html("Forbidden",403);
    const initialLang=locale(u.searchParams.get("lang"));
    let lang=initialLang;
    if(!isAdmin&&req.method==="GET"&&u.searchParams.get("view")==="privacy")return privacyInfo(lang);
    try{
      const db=await store(),activeValue=await db.get(ACTIVE,{type:"text"});
      if(activeValue!==null&&activeValue!=="v1")return errorPage(lang,I18N[lang].unavailable,503);
      const active=activeValue==="v1";
      if(isAdmin){
        if(!/^[a-f0-9]{64}$/i.test(env.FORMATION_AI_ADMIN_HASH||""))return unavailable();
        return await adminHandler(req,db,active,env,clock,legacy);
      }
      // Old collective access remains usable until the owner imports the new bundle.
      // Once activated, the legacy password and v1 cookies cannot access the new curriculum.
      if(!active)return await legacy(req);
      const key=sessionKey(env);if(!key)return errorPage(lang,I18N[lang].unavailable,503);
      let form=null,action="";
      if(req.method==="POST"){
        if(Number(req.headers.get("content-length")||0)>4096)return html("Request too large",413);
        form=await boundedForm(req,4096);lang=locale(form.get("lang")||lang);action=form.get("action");
        if(action==="logout")return studentRedirect(lang,"",0,logoutCookie());
        if(action==="login"){
          const code=form.get("code"),id=studentIdFromCode(code);
          if(!id)return academyLogin(lang,I18N[lang].badCode,401);
          const s=await db.get(STUDENT+id,{type:"json"}),secret=code.trim().split(".")[2];
          if(!validStudent(s)||s.revoked||!eq(digest(secret),Buffer.from(s.codeHash,"hex")))return academyLogin(lang,I18N[lang].badCode,401);
          return studentRedirect(lang,"",0,studentCookie(s,key,clock()));
        }
      }
      const claims=sessionClaims(req,key,clock());if(!claims)return academyLogin(lang);
      const record=await readRecord(db,claims.id),s=record?.data;
      if(!validStudent(s)||s.revoked||s.epoch!==claims.epoch)return academyLogin(lang,I18N[lang].badCode,401);
      const wrapped=await getBundle(db);
      if(!wrapped)return errorPage(lang,I18N[lang].unavailable,503,true);
      const bundle=wrapped.data,hash=wrapped.hash,t=I18N[lang];
      if(form){
        const m=Number(form.get("m"));
        if(!canAccess(s,m))return errorPage(lang,t.closed,403,true);
        const current=s.attempt;
        if(action==="start"){
          if(progressOf(s)[m]?.passed)return studentRedirect(lang,"module",m);
          if(current?.module===m&&current.hash===hash&&!current.done)return studentRedirect(lang,"quiz",m);
          s.attempt=makeAttempt(bundle,hash,m,current,clock());
          if(!await updateRecord(db,record,s))return errorPage(lang,t.conflict,409,true);
          return studentRedirect(lang,"quiz",m);
        }
        if(action==="answer"){
          if(!current||current.hash!==hash||current.module!==m||current.id!==form.get("attempt")||current.done)return errorPage(lang,t.wait,409,true);
          const step=Number(form.get("step")),choice=form.get("answer");
          if(!Number.isInteger(step)||step!==current.answers.length||step<0||step>=10||!["0","1","2"].includes(choice))return errorPage(lang,t.conflict,409,true);
          const selected=current.items[step].order[Number(choice)];
          current.answers.push(selected);
          if(current.answers.length===10){
            current.done=true;current.score=current.answers.filter(v=>v===0).length;
            const prev=progressOf(s)[m]||{best:0,attempts:0,passed:false};
            const passed=prev.passed===true||current.score>=SCORE_TO_PASS;
            s.progress[m]={best:Math.max(prev.best,current.score),attempts:prev.attempts+1,passed,completedAt:passed?(prev.completedAt||clock()):null};
          }
          if(!await updateRecord(db,record,s))return errorPage(lang,t.conflict,409,true);
          return studentRedirect(lang,"quiz",m);
        }
        return errorPage(lang,t.wait,400,true);
      }
      const view=u.searchParams.get("view")||"",m=Number(u.searchParams.get("m"));
      if(["module","quiz","lesson"].includes(view)){
        if(!canAccess(s,m))return errorPage(lang,t.closed,403,true);
        if(view==="module")return modulePage(lang,s,bundle,m);
        if(view==="lesson")return lessonReview(lang,s,bundle,m,Number(u.searchParams.get("n")));
        if(progressOf(s)[m]?.passed&&!(s.attempt?.module===m&&s.attempt.done&&s.attempt.hash===hash))return studentRedirect(lang,"module",m);
        return quizPage(lang,s,bundle,hash,m);
      }
      if(view==="certificate"||view==="final"){
        if(unlocked(s)!==11)return errorPage(lang,t.closed,403,true);
        return view==="certificate"?certificatePage(lang,s):ancillaryPage(lang,s,bundle,view);
      }
      if(["guide","resources"].includes(view))return ancillaryPage(lang,s,bundle,view);
      return dashboard(lang,s,bundle);
    }catch(error){
      if(error instanceof RequestError)return html(error.message,error.status);
      // Do not log request bodies, passwords, codes or private exercises.
      return errorPage(lang,I18N[lang].unavailable,503);
    }
  };
}
export default createHandler();
export const config={
  path:["/formation-ai","/formation-ai/","/formation-ai/admin","/formation-ai/admin/"],
  rateLimit:{windowLimit:80,windowSize:60,aggregateBy:["ip"]}
};
