import { defineConfig } from "vite";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";

async function findHtmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async entry => {
    const path = `${directory}/${entry.name}`;
    return entry.isDirectory() ? findHtmlFiles(path) : (entry.name.endsWith(".html") ? [path] : []);
  }));
  return files.flat();
}

const copyStaticDocuments = {
  name: "copy-static-documents",
  async closeBundle() {
    await mkdir("dist/client/guerredesables/assets", { recursive: true });
    await cp("guerredesables/assets", "dist/client/guerredesables/assets", {
      recursive: true
    });

    await mkdir("dist/client/treaties", { recursive: true });
    await cp(
      "treaties/treaties-england-morocco-1755.pdf",
      "dist/client/treaties/treaties-england-morocco-1755.pdf"
    );

    await mkdir("dist/client/opinions/images", { recursive: true });
    await cp("opinions/images", "dist/client/opinions/images", { recursive: true });

    await mkdir("dist/client/assets/cards", { recursive: true });
    await cp("assets/cards", "dist/client/assets/cards", { recursive: true });

    await mkdir("dist/client/morocco-iberian-diplomacy/images", {
      recursive: true
    });
    await cp(
      "morocco-iberian-diplomacy/images",
      "dist/client/morocco-iberian-diplomacy/images",
      { recursive: true }
    );

    await mkdir("dist/client/ceuta-melilla/images", {
      recursive: true
    });
    await cp(
      "ceuta-melilla/images",
      "dist/client/ceuta-melilla/images",
      { recursive: true }
    );

    // Homepage cards reference these stable nested URLs from runtime data.
    // Copy them explicitly because Vite cannot discover URLs inside JS strings.
    await mkdir("dist/client/cadderdz/images", { recursive: true });
    await cp(
      "cadderdz/images/hero-cadderdz-v2.jpg",
      "dist/client/cadderdz/images/hero-cadderdz-v2.jpg"
    );
    await cp(
      "cadderdz/images/abdelkader-serment-saint-cloud-1852.webp",
      "dist/client/cadderdz/images/abdelkader-serment-saint-cloud-1852.webp"
    );

    await mkdir("dist/client/degaulle/images", { recursive: true });
    await cp(
      "degaulle/images/charles-de-gaulle-1963.jpg",
      "dist/client/degaulle/images/charles-de-gaulle-1963.jpg"
    );

    const standalonePages = [
      "livres.html",
      "acheter.html",
      "acheter-recherche.html",
      "contact.html",
      "merci.html",
      "admin-wero.html",
      "admin-bank-transfer.html",
      "admin-books.html"
    ];
    for (const page of standalonePages) {
      await cp(page, `dist/client/${page}`);
    }

    for (const lang of ['fr','en','es']) {
      await mkdir(`dist/client/ceuta-melilla/${lang}`, {recursive:true});
      await cp(`ceuta-melilla/${lang}/index.html`, `dist/client/ceuta-melilla/${lang}/index.html`);
    }
    await mkdir('dist/client/images', {recursive:true});
    await cp('images/paypal-qr.png','dist/client/images/paypal-qr.png');
    await cp('images/bawaba-hero-heritage.webp','dist/client/images/bawaba-hero-heritage.webp');
    await cp('images/maghreb-political-titles-hero.webp','dist/client/images/maghreb-political-titles-hero.webp');
    await cp('images/reponse-pirates-hero.jpg','dist/client/images/reponse-pirates-hero.jpg');
    const homePath = "dist/client/index.html";
    let home = await readFile(homePath, "utf8");
    const newArticleCard = `
      <article class="item" data-era="modern contemporary" data-theme="borders diplomacy state colonial" data-type="document research reference" data-country="morocco spain">
        <a class="item-media" href="/ceuta-melilla/" aria-label="سبتة ومليلية: تاريخ الثغرين والنزاع السيادي">
          <img src="/assets/cards/ceuta-melilla.svg" alt="سبتة ومليلية: تاريخ الثغرين والنزاع السيادي" loading="eager">
        </a>
        <div class="meta">
          <span class="badge badge-new"><span class="material-symbols-rounded" aria-hidden="true">new_releases</span>الجديد</span>
          <span class="badge">بحث وثائقي</span>
          <span class="badge era">1415–اليوم</span>
        </div>
        <h3>سبتة ومليلية: تاريخ الثغرين والنزاع السيادي</h3>
        <p class="desc">دراسة موثقة في الاحتلال الإيبيري والحصارات المغربية والوضع الإداري الاستثنائي والمعاهدات والمطالبة المغربية المعاصرة.</p>
        <time class="pub-date" datetime="2026-09-04">نُشر في 4 شتنبر 2026</time>
        <a class="read" href="/ceuta-melilla/">قراءة البحث ←</a>
      </article>`;

    if (!home.includes('/ceuta-melilla/')) {
      home = home.replace(/(<section class="gallery"[^>]*>)/, `$1${newArticleCard}`);
      home = home.replace(/(<div class="gallery"[^>]*>)/, `$1${newArticleCard}`);
    }
    home = home.replace(/>10 ملفات</g, ">11 ملفات<");
    await writeFile(homePath, home, "utf8");

    const ceutaPath = "dist/client/ceuta-melilla/index.html";
    let ceuta = await readFile(ceutaPath, "utf8");

    // Split hero: Ceuta border fence + Melilla border fence, both sharp and clearly visible.
    ceuta = ceuta.replace(
      /\.cover\{min-height:92vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:70px 24px;color:#fff;background:linear-gradient\(145deg,#123b42,#24565e 62%,#b4863f\)\}/,
      `.cover{min-height:92vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:70px 24px;color:#fff;background:#123b42;position:relative;overflow:hidden;text-shadow:0 3px 18px rgba(0,0,0,.72)}.cover::before,.cover::after{content:"";position:absolute;top:0;bottom:0;width:50%;background-size:cover;background-repeat:no-repeat;z-index:0}.cover::before{left:0;background-image:linear-gradient(rgba(5,20,22,.22),rgba(5,20,22,.34)),url("https://upload.wikimedia.org/wikipedia/commons/a/a2/CeutaBorderFence.jpg");background-position:center 48%}.cover::after{right:0;background-image:linear-gradient(rgba(5,20,22,.22),rgba(5,20,22,.34)),url("https://upload.wikimedia.org/wikipedia/commons/0/05/Valla_melilla_0001.jpg");background-position:center}.cover>*{position:relative;z-index:2}`
    );

    if (!ceuta.includes('class="hero-credit"')) {
      ceuta = ceuta.replace(
        '<div class="author">إعداد: ولد صنهاجة</div></section>',
        '<div class="author">إعداد: ولد صنهاجة</div><div class="hero-credit">صور الغلاف: CeutaBorderFence.jpg (CC BY-SA 4.0) و Valla melilla 0001.jpg (CC BY-SA 2.0) — Wikimedia Commons</div></section>'
      );
    }

    // Turn the full-screen chapter separators into compact inline chapter headings.
    ceuta = ceuta.replace(
      /<section class="cc"><b>(الفصل\s+\d+)<\/b><h1>([\s\S]*?)<\/h1><p>([\s\S]*?)<\/p><\/section><section class="chapter" id="(c\d+)">/g,
      `<section class="chapter" id="$4"><header class="chapter-inline"><span class="chapter-number">$1</span><h2>$2</h2><p class="chapter-sub">$3</p></header>`
    );

    ceuta = ceuta.replace('<section class="front"><h1>مقدمة</h1>', '<section class="front" id="intro"><h1>مقدمة</h1>');
    ceuta = ceuta.replace('<section class="front"><h1>المحتويات</h1>', '<section class="front" id="contents"><h1>المحتويات</h1>');
    ceuta = ceuta.replace('<section class="front"><h1>الخط الزمني</h1>', '<section class="front" id="timeline"><h1>الخط الزمني</h1>');
    ceuta = ceuta.replace('<section class="refs"><h1>المصادر والمراجع</h1>', '<section class="refs" id="sources"><h1>المصادر والمراجع</h1>');

    // Remove the requested defensive expression.
    ceuta = ceuta.replace(
      'هذا لا يثبت تلقائيًا غياب السيادة الإسبانية، لكنه يثبت أن المدينتين لم تُعاملا تاريخيًا مثل مدريد أو إشبيلية أو برشلونة، وأن دمجهما المدني الكامل مر بمراحل طويلة.',
      'ويؤكد هذا المسار أن المدينتين لم تُعاملا تاريخيًا مثل مدريد أو إشبيلية أو برشلونة، وأن دمجهما المدني الكامل مر بمراحل طويلة.'
    );

    // Arabic is the main reading language: translate the visible Spanish/English quotations.
    const translations = [
      ['<div class="quote">«el propio rey de Fez, a cuyo dominio había pertenecido Ceuta»</div>', '<div class="quote">«ملك فاس نفسه، الذي كانت سبتة قد خضعت لسلطانه»<span class="original-quote" dir="ltr">الأصل الإسباني: el propio rey de Fez, a cuyo dominio había pertenecido Ceuta</span></div>'],
      ['<div class="quote">«los dos grandes cercos de Ceuta a cargo de los reyes de Fez y de Granada»</div>', '<div class="quote">«الحصاران الكبيران لسبتة على يد ملكي فاس وغرناطة»<span class="original-quote" dir="ltr">الأصل الإسباني: los dos grandes cercos de Ceuta a cargo de los reyes de Fez y de Granada</span></div>'],
      ['<div class="quote">«La armada dirigida por Pedro de Estopiñán ... ocupó la ciudad de Melilla en septiembre de 1497.»</div>', '<div class="quote">«الأسطول الذي قاده بيدرو دي إستوبينيان احتل مدينة مليلية في سبتمبر 1497»<span class="original-quote" dir="ltr">الأصل الإسباني: La armada dirigida por Pedro de Estopiñán ... ocupó la ciudad de Melilla en septiembre de 1497.</span></div>'],
      ['<div class="quote">«el sitio de Ceuta por un bloqueo de Marruecos»</div>', '<div class="quote">«حصار سبتة بواسطة طوق مغربي»<span class="original-quote" dir="ltr">الأصل الإسباني: el sitio de Ceuta por un bloqueo de Marruecos</span></div>'],
      ['<div class="quote">«ataque y defensa de la plaza de Melilla contra el exército del emperador de Marruecos, mandado por su misma persona desde el 9 de diciembre de 1774»</div>', '<div class="quote">«الهجوم والدفاع عن مليلية ضد جيش إمبراطور المغرب، الذي كان يقوده بنفسه منذ 9 ديسمبر 1774»<span class="original-quote" dir="ltr">الأصل الإسباني: ataque y defensa de la plaza de Melilla contra el exército del emperador de Marruecos, mandado por su misma persona desde el 9 de diciembre de 1774</span></div>'],
      ['<div class="quote">«Los territorios de soberanía del norte de África se organizarán en régimen autónomo en relación directa con el Poder central.»</div>', '<div class="quote">«تُنظَّم أراضي السيادة في شمال إفريقيا في نظام ذاتي يرتبط مباشرة بالسلطة المركزية»<span class="original-quote" dir="ltr">الأصل الإسباني: Los territorios de soberanía del norte de África se organizarán en régimen autónomo en relación directa con el Poder central.</span></div>'],
      ['<div class="quote">«no se permitirá desembarcar en ellas a los españoles que no vayan provistos de pasaporte»</div>', '<div class="quote">«لن يُسمح للإسبان بالنزول فيهما إذا لم يكونوا حاملين لجواز سفر»<span class="original-quote" dir="ltr">الأصل الإسباني: no se permitirá desembarcar en ellas a los españoles que no vayan provistos de pasaporte</span></div>'],
      ['<div class="quote">«Mando del Ejército del Norte de África y Gobierno General de las Plazas de Soberanía de Ceuta y Melilla»</div>', '<div class="quote">«قيادة جيش شمال إفريقيا والحكومة العامة لمواقع السيادة في سبتة ومليلية»<span class="original-quote" dir="ltr">الأصل الإسباني: Mando del Ejército del Norte de África y Gobierno General de las Plazas de Soberanía de Ceuta y Melilla</span></div>'],
      ['<div class="quote">«Ceuta y Melilla ... se utilizaron como cabezas de puente para el protectorado español en Marruecos.»</div>', '<div class="quote">«استُخدمت سبتة ومليلية كرأسي جسر للحماية الإسبانية في المغرب»<span class="original-quote" dir="ltr">الأصل الإسباني: Ceuta y Melilla ... se utilizaron como cabezas de puente para el protectorado español en Marruecos.</span></div>'],
      ['<div class="quote">«The autonomous cities of Ceuta and Melilla ... are an integral part of the Kingdom of Spain, which exercises full and total sovereignty over said territories.»</div>', '<div class="quote">«مدينتا سبتة ومليلية ذاتيتا الحكم جزء لا يتجزأ من مملكة إسبانيا، التي تمارس سيادة كاملة وتامة على هذه الأراضي»<span class="original-quote" dir="ltr">النص الأصلي المودع لدى الأمم المتحدة: The autonomous cities of Ceuta and Melilla ... are an integral part of the Kingdom of Spain, which exercises full and total sovereignty over said territories.</span></div>']
    ];
    for (const [from, to] of translations) ceuta = ceuta.replace(from, to);

    // Translate recurring Spanish labels in headings/body while preserving technical terms only in parentheses.
    ceuta = ceuta.replace(/Presidios وPlazas de Soberanía/g, 'الثغور العسكرية ومناطق السيادة');
    ceuta = ceuta.replace(/Presidios de África/g, 'الثغور الإفريقية العسكرية');
    ceuta = ceuta.replace(/Plazas fuertes/g, 'الحصون العسكرية');
    ceuta = ceuta.replace(/Plazas de Soberanía/g, 'مناطق السيادة');
    ceuta = ceuta.replace(/La ocupación de Melilla/g, 'احتلال مليلية');
    ceuta = ceuta.replace(/Ayuntamiento/g, 'مجلس بلدي');
    ceuta = ceuta.replace(/Junta de Arbitrios/g, 'هيئة التحكيم المحلية');
    ceuta = ceuta.replace(/Junta Municipal/g, 'الهيئة البلدية');

    const inlineChapterCss = `
.hero{width:100vw!important;max-width:none!important;min-height:clamp(620px,88vh,960px)!important;margin-inline:calc(50% - 50vw)!important;border-radius:0!important}.hero>img{width:100%!important;height:100%!important;object-fit:cover!important;object-position:center!important}@media(max-width:720px){.hero{min-height:78vh!important}}
.chapter-inline{padding:0 0 18px;margin:0 0 26px;border-bottom:1px solid var(--line)}.chapter-number{display:inline-block;color:#9b6b22;font-weight:800;font-size:.88rem;margin-bottom:5px}.chapter-inline h2{margin:0!important;color:var(--g)!important;font-size:clamp(1.8rem,4vw,2.65rem)!important;line-height:1.45}.chapter-sub{margin:7px 0 0;color:#697679;font-size:1rem}.chapter{scroll-margin-top:84px}.front,.refs{scroll-margin-top:84px}.hero-credit{position:absolute!important;bottom:14px;left:18px;right:18px;font-size:.63rem;color:rgba(255,255,255,.72);text-align:center;text-shadow:0 1px 4px rgba(0,0,0,.8)}.original-quote{display:block;margin-top:8px;padding-top:7px;border-top:1px solid rgba(113,93,54,.18);font-size:.73rem;line-height:1.6;color:#6d7475;font-weight:400;text-align:left}@media(max-width:720px){.chapter-inline h2{font-size:1.8rem!important}.chapter{padding-top:34px}.cover::before{width:100%;height:50%;bottom:auto}.cover::after{width:100%;height:50%;top:50%;right:0}.cover h1{font-size:3rem}.hero-credit{font-size:.55rem}.original-quote{font-size:.68rem}}`;
    ceuta = ceuta.replace('</style>', `${inlineChapterCss}</style>`);

    await writeFile(ceutaPath, ceuta, "utf8");

    // Give the new long-form study an immersive edge-to-edge opening image.
    const effortsPath = "dist/client/ceuta-melilla/efforts-marocains.html";
    let efforts = await readFile(effortsPath, "utf8");
    // Complete metadata for the standalone archival study in the published HTML.
    efforts = efforts.replace("</head>", `
<link rel="canonical" href="https://bawaba.eu/ceuta-melilla/efforts-marocains.html">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="article">
<meta property="og:title" content="حصارات سبتة ومليلية: وثائق من الأرشيف الإسباني | بوابة">
<meta property="og:description" content="دراسة موثقة حول محاولات المغرب استرجاع سبتة ومليلية، مع وثائق الحصارات والمراسلات الدبلوماسية.">
<meta property="og:url" content="https://bawaba.eu/ceuta-melilla/efforts-marocains.html">
<meta property="og:image" content="https://bawaba.eu/ceuta-melilla/images/ceuta-efforts-hero.webp">
<meta name="twitter:card" content="summary_large_image">
</head>`);
    const effortsHeroCss = `<style>.hero{width:100vw!important;max-width:none!important;min-height:clamp(620px,88vh,960px)!important;margin-inline:calc(50% - 50vw)!important;border-radius:0!important}.hero>img{width:100%!important;height:100%!important;object-fit:cover!important;object-position:center!important}.article-nav{position:sticky;top:0;z-index:90;background:#0b3b2e;color:#fff;border-bottom:3px solid #dba936;box-shadow:0 5px 18px rgba(0,0,0,.18)}.article-nav-inner{width:min(1120px,calc(100% - 32px));min-height:58px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:16px}.article-nav-brand{font-weight:800;color:#fff!important;border:0!important}.article-nav-home{display:inline-flex;align-items:center;gap:.5rem;padding:.45rem .9rem;border:1px solid rgba(255,255,255,.48)!important;border-radius:9px;color:#fff!important;background:rgba(255,255,255,.08);font-weight:700}.article-nav a:hover{border-color:#dba936!important}@media(max-width:720px){.hero{min-height:78vh!important}.article-nav-inner{min-height:54px}.article-nav-brand{font-size:.86rem}.article-nav-home{font-size:.82rem;padding:.35rem .65rem}}@media print{.article-nav{display:none}}</style>`;
    const articleNav = `<nav class="article-nav" aria-label="التنقل في بوابة البحوث التاريخية"><div class="article-nav-inner"><a class="article-nav-brand" href="/">بوابة البحوث التاريخية</a><a class="article-nav-home" href="/" aria-label="العودة إلى الصفحة الرئيسية لبوابة البحوث التاريخية">← العودة إلى الصفحة الرئيسية</a></div></nav>`;
    efforts = efforts.replace("</head>", `${effortsHeroCss}</head>`);
    efforts = efforts.replace("<body>", `<body>${articleNav}`);
    efforts = efforts.replace('<div class="note"><b>ملاحظة منهجية:</b> يستعمل المقال لفظ «الاسترجاع» لوصف الهدف المغربي كما يظهر في المصادر التاريخية. أما الوضع القانوني والسياسي المعاصر للمدينتين فهو محل خلاف بين المغرب وإسبانيا، ولا تحسمه هذه الوثائق التاريخية بمفردها.</div>', "");
    efforts = efforts.replace('<div class="note"><b>مرجع تمهيدي:</b> تاريخ احتلال سبتة سنة 1415 وانتقالها لاحقًا من البرتغال إلى إسبانيا موثق في الدراسات العامة عن التوسع البرتغالي في شمال إفريقيا. <a href="https://en.wikipedia.org/wiki/Portuguese_conquest_of_Ceuta" target="_blank" rel="noopener">فتح المرجع</a>.</div>', "");
    efforts = efforts.replace('<div class="evidence"><b>أهمية الواقعة:</b> هنا لم تكن محاولة استرجاع سبتة حصارًا مباشرًا للمدينة، بل استخدامًا لنتيجة عسكرية حاسمة في طنجة لفرض التزام بإعادتها إلى المغرب.</div>', "");
    efforts = efforts.replace('<p>للمراجعة العامة للواقعة: <a href="https://pt.wikipedia.org/wiki/Desastre_de_T%C3%A2nger" target="_blank" rel="noopener">Desastre de Tânger</a>. كما يعرض مؤلف أكاديمي من جامعة كامبريدج أن إنريكي اضطر إلى التعهد بتسليم سبتة مقابل المرور الآمن، مع إبقاء فرناندو رهينة لدى المرينيين.</p>', '<p>يعرض مؤلف أكاديمي صادر عن جامعة كامبريدج أن إنريكي اضطر إلى التعهد بتسليم سبتة مقابل المرور الآمن، مع إبقاء فرناندو رهينة لدى المرينيين.</p>');
    await writeFile(effortsPath, efforts, "utf8");

    // Make one accessible share component available on every article output.
    // The runtime script excludes the home, store, contact, checkout and admin pages.
    const shareStyle = '<link rel="stylesheet" href="/assets/article-share.css">';
    const shareScript = '<script src="/assets/article-share.js" defer></script>';
    for (const htmlPath of await findHtmlFiles("dist/client")) {
      let html = await readFile(htmlPath, "utf8");
      if (html.includes('/assets/article-share.js')) continue;
      html = html.replace('</head>', `${shareStyle}</head>`);
      html = html.replace('</body>', `${shareScript}</body>`);
      await writeFile(htmlPath, html, "utf8");
    }
  }
};

export default defineConfig({
  build: {
    outDir: "dist/client",
    // Zellige dossiers live under public/zellige-marocain/ and are copied
    // automatically by Vite publicDir. Do not list them as root Rollup inputs.
    rollupOptions: {
      input: {
        main: "index.html",
        books: "livres.html",
        checkout: "acheter.html",
        researchCheckout: "acheter-recherche.html",
        contact: "contact.html",
        thanks: "merci.html",
        adminWero: "admin-wero.html",
        adminBankTransfer: "admin-bank-transfer.html",
        adminBooks: "admin-books.html",
        cadderdz: "cadderdz/index.html",
        degaulle: "degaulle/index.html",
        guerredesables: "guerredesables/index.html",
        ifniSahara: "ifni-sahara/index.html",
        treaties: "treaties/index.html",
        moroccoIberianDiplomacy: "morocco-iberian-diplomacy/index.html",
        ceutaMelilla: "ceuta-melilla/index.html",
        ceutaMelillaFr: "ceuta-melilla/fr/index.html",
        ceutaMelillaEn: "ceuta-melilla/en/index.html",
        ceutaMelillaEs: "ceuta-melilla/es/index.html",
        ceutaMelillaEfforts: "ceuta-melilla/efforts-marocains.html",
        touat: "touat/index.html",
        algerieColoniale: "algerie-coloniale/index.html",
        algerieOttomane: "algerie-ottomane/index.html",
        maghrebPoliticalTitles: "maghreb-political-titles/index.html",
        maghrebPoliticalTitlesStandalone: "maghreb-political-titles.html",
        reponsePiratesHistoireIdentite: "reponse-pirates-histoire-identite/index.html",
        amarBelani: "resolution-quatrieme-commission-amar-belani/index.html",
        amarBelaniComplete: "resolution-quatrieme-commission-reponse-complete-amar-belani/index.html",
        opinions: "opinions/index.html",
      industrialOpinion2026: "opinions/maroc-souverainete-industrielle/index.html",
        saharaOpinion2026: "opinions/sahara-2797-draft-2026/index.html",
        saharaOpinionFrench2026: "opinions/sahara-2025-2026-analyse-fr/index.html",
        saharaOpinionEnglish2026: "opinions/sahara-2025-2026-analyse-en/index.html",
        saharaOpinionArabic2026: "opinions/sahara-2025-2026-analyse-ar/index.html",
        saharaOpinionSpanish2026: "opinions/sahara-2025-2026-analyse-es/index.html"
      }
    }
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"]
  },
  plugins: [copyStaticDocuments]
});
