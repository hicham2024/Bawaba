/* A publication is new for ten calendar days (publication date inclusive). */
(() => {
  'use strict';
  const DAY = 86400000;
  const labels = {ar:'جديد', fr:'Nouveau', en:'New', es:'Nuevo'};
  const months = new Map();
  const normalize = value => String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u065f]/g, '').toLowerCase();
  const arabicMonths = [
    'يناير', 'فبراير', 'مارس', 'أبريل ابريل', 'ماي مايو', 'يونيو يونيه',
    'يوليوز يوليو يوليه', 'غشت أغسطس اغسطس أوت', 'شتنبر سبتمبر',
    'أكتوبر اكتوبر', 'نونبر نوفمبر', 'دجنبر ديسمبر'
  ];
  arabicMonths.forEach((variants, i) => variants.split(' ').forEach(name => months.set(normalize(name), i+1)));
  for (const lang of ['fr','en','es']) {
    const formatter = new Intl.DateTimeFormat(lang, {month:'long', timeZone:'UTC'});
    for (let i=0;i<12;i++) months.set(normalize(formatter.format(new Date(Date.UTC(2026,i,1)))), i+1);
  }
  function dateNumber(year, month, day) {
    const value = Date.UTC(+year, +month-1, +day);
    const check = new Date(value);
    return check.getUTCFullYear() === +year && check.getUTCMonth() === +month-1 &&
      check.getUTCDate() === +day ? value/DAY : NaN;
  }
  function publicationDay(value) {
    const raw = normalize(value).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
    const iso = raw.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (iso) return dateNumber(iso[1],iso[2],iso[3]);
    const dmy = raw.match(/(?:^|\s)(\d{1,2})\s+(?:de\s+)?([\p{L}]+)\s+(?:de\s+)?(\d{4})(?!\d)/u);
    if (dmy) return dateNumber(dmy[3],months.get(dmy[2]),dmy[1]);
    const mdy = raw.match(/(?:^|\s)([\p{L}]+)\s+(\d{1,2}),?\s+(\d{4})(?!\d)/u);
    if (mdy) return dateNumber(mdy[3],months.get(mdy[1]),mdy[2]);
    return NaN;
  }
  const clock = new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Casablanca', year:'numeric', month:'numeric', day:'numeric'});
  function currentDay(now = new Date()) {
    const p = Object.fromEntries(clock.formatToParts(now).map(part => [part.type,part.value]));
    return dateNumber(p.year,p.month,p.day);
  }
  function isNew(value, today) {
    const age = today - publicationDay(value);
    return age >= 0 && age < 10;
  }
  function setBadge(title, published, today, label) {
    if (!title) return;
    let badge = title.querySelector('.article-new-label');
    if (!isNew(published, today)) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'article-new-label';
      title.append(badge);
    }
    if (badge.textContent !== label) badge.textContent = label;
  }
  function refresh() {
    const today = currentDay();
    const label = labels[document.documentElement.lang.slice(0,2)] || labels.ar;
    for (const card of document.querySelectorAll('.result-card, .latest-item, a.article[data-opinion], article.item')) {
      const date = card.querySelector('time[datetime]');
      const published = card.dataset.published || date?.getAttribute('datetime') ||
        card.querySelector('.result-meta span:last-child, .tag, .pub-date')?.textContent;
      // Retire any legacy permanent new indicator.
      card.querySelectorAll('.badge-new').forEach(el => el.remove());
      setBadge(card.querySelector('h2,h3'), published, today, label);
    }
    const slideDate = document.getElementById('carouselDate');
    if (slideDate) setBadge(document.getElementById('carouselTitle'),slideDate.textContent,today,label);
  }
  refresh();
  const slideDate = document.getElementById('carouselDate');
  const observer = new MutationObserver(refresh);
  if (slideDate) observer.observe(slideDate,{childList:true,characterData:true,subtree:true});
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',() => {if (!document.hidden) refresh();});
  setInterval(refresh,60000);
})();
