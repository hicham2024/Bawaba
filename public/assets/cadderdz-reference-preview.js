(() => {
  const links = [...document.querySelectorAll('a[href^="#fn"]')].filter(link =>
    /^#fn\d+$/.test(link.getAttribute('href')) && document.getElementById(link.hash.slice(1))
  );
  if (!links.length) return;

  const panel = document.createElement('div');
  panel.className = 'reference-preview print-hide';
  panel.hidden = true;
  panel.setAttribute('role', 'tooltip');
  const heading = document.createElement('strong');
  heading.className = 'reference-preview-heading';
  heading.id = 'reference-preview-heading';
  const content = document.createElement('div');
  content.id = 'reference-preview-content';
  content.dir = 'auto';
  const actions = document.createElement('div');
  actions.className = 'reference-preview-actions';
  actions.hidden = true;
  const jump = document.createElement('a');
  jump.textContent = 'الانتقال إلى المرجع';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'إغلاق';
  actions.append(jump, close);
  panel.append(heading, content, actions);
  document.body.append(panel);

  let active = null;
  let pinned = false;
  let timer;
  let pointerType = '';
  let priorDescription = null;

  function cancelHide() {
    clearTimeout(timer);
  }
  function hide() {
    cancelHide();
    if (active) {
      if (priorDescription === null) active.removeAttribute('aria-describedby');
      else active.setAttribute('aria-describedby', priorDescription);
    }
    active = null;
    pinned = false;
    panel.hidden = true;
    actions.hidden = true;
    panel.setAttribute('role', 'tooltip');
    panel.removeAttribute('aria-labelledby');
  }
  function scheduleHide() {
    cancelHide();
    if (pinned) return;
    timer = setTimeout(hide, 180);
  }
  function position() {
    if (!active || panel.hidden) return;
    const rect = active.getBoundingClientRect();
    const margin = 12;
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const box = panel.getBoundingClientRect();
    const left = Math.max(margin, Math.min(rect.left + rect.width / 2 - box.width / 2, width - box.width - margin));
    const below = rect.bottom + 8;
    const top = below + box.height <= height - margin ? below :
      Math.max(margin, rect.top - box.height - 8);
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
  }
  function show(link, touch = false) {
    cancelHide();
    if (active !== link) {
      hide();
      active = link;
      priorDescription = link.getAttribute('aria-describedby');
      link.setAttribute('aria-describedby', [priorDescription, content.id].filter(Boolean).join(' '));
      const note = document.getElementById(link.hash.slice(1)).cloneNode(true);
      note.querySelectorAll('.back-ref').forEach(back => back.remove());
      heading.textContent = 'المرجع [' + link.hash.slice(3) + ']';
      content.textContent = note.textContent.replace(/\s+/g, ' ').trim();
      jump.href = link.hash;
    }
    pinned = touch || pinned;
    actions.hidden = !pinned;
    panel.setAttribute('role', pinned ? 'dialog' : 'tooltip');
    if (pinned) panel.setAttribute('aria-labelledby', heading.id);
    panel.hidden = false;
    position();
  }

  links.forEach(link => {
    link.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') show(link);
    });
    link.addEventListener('pointerleave', event => {
      if (event.pointerType === 'mouse' && active === link && document.activeElement !== link) scheduleHide();
    });
    link.addEventListener('focus', () => show(link));
    link.addEventListener('blur', () => {
      if (active === link && !panel.matches(':hover')) scheduleHide();
    });
    link.addEventListener('pointerdown', event => { pointerType = event.pointerType; });
    link.addEventListener('click', event => {
      const touch = event.pointerType === 'touch' || (event.detail > 0 && pointerType === 'touch');
      pointerType = '';
      if (touch) {
        event.preventDefault();
        show(link, true);
      } else {
        hide(); // Desktop click and keyboard Enter retain the original anchor.
      }
    });
  });
  panel.addEventListener('pointerenter', cancelHide);
  panel.addEventListener('pointerleave', () => {
    if (document.activeElement !== active) scheduleHide();
  });
  close.addEventListener('click', hide);
  jump.addEventListener('click', hide);
  document.addEventListener('pointerdown', event => {
    if (active && !panel.contains(event.target) && !active.contains(event.target)) hide();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active) {
      event.preventDefault();
      hide();
    }
  });
  window.addEventListener('scroll', () => {
    if (active && pinned) position();
    else if (active) hide();
  }, {passive: true});
  window.addEventListener('resize', position);
  window.addEventListener('hashchange', hide);
})();
