(function () {
  'use strict';

  const header = document.querySelector('.site-header');
  const nav = document.querySelector('[data-nav]');
  const navToggle = document.querySelector('[data-nav-toggle]');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function syncHeader() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 22);
  }

  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  if (navToggle && nav) {
    navToggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('no-scroll', open);
    });
    nav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        nav.classList.remove('is-open');
        navToggle.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('no-scroll');
      });
    });
  }

  // Reveal on scroll, with a static fallback if IntersectionObserver is unavailable.
  const revealNodes = Array.from(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window && !reduceMotion) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealNodes.forEach((node) => observer.observe(node));
  } else {
    revealNodes.forEach((node) => node.classList.add('is-visible'));
  }

  function initDemo() {
    const stage = document.getElementById('demoStage');
    const page = document.getElementById('demoPage');
    const target = document.getElementById('demoTarget');
    const tint = document.getElementById('demoTint');
    const panel = document.getElementById('demoPanel');
    const hint = document.getElementById('demoHint');
    const row = document.querySelector('[data-demo-row]');
    const status = document.getElementById('demoStatus');
    const toggle = document.querySelector('[data-demo-toggle]');
    const reset = document.querySelector('[data-demo-reset]');
    const resizer = document.getElementById('demoResizer');
    if (!stage || !page || !target || !tint || !panel || !status) return;

    let active = true;
    let frame = 0;
    let resizing = false;
    let resizeStartX = 0;
    let resizeStartWidth = 0;

    function positionTint() {
      frame = 0;
      const pageRect = page.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      tint.style.left = `${Math.round(targetRect.left - pageRect.left)}px`;
      tint.style.top = `${Math.round(targetRect.top - pageRect.top)}px`;
      tint.style.width = `${Math.round(targetRect.width)}px`;
      tint.style.height = `${Math.round(targetRect.height)}px`;
    }

    function schedulePosition() {
      if (frame) return;
      frame = requestAnimationFrame(positionTint);
    }

    function setActive(next, announce) {
      active = Boolean(next);
      tint.classList.toggle('is-active', active);
      tint.setAttribute('aria-pressed', String(active));
      stage.classList.toggle('is-hidden-note', !active);
      if (hint) hint.hidden = active;
      if (row) row.querySelector('.demo-row-state').textContent = active ? '收起' : '展开';
      if (announce !== false) {
        status.innerHTML = active
          ? '便签已展开：<strong>元素颜色加深</strong>，右侧显示详情。再点一次收起。'
          : '便签已隐藏：<strong>只保留淡色元素标记</strong>，再点一次重新展开。';
        status.classList.add('is-accent');
      }
    }

    function toggleNote() {
      setActive(!active, true);
    }

    tint.addEventListener('click', toggleNote);
    tint.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleNote();
      }
    });
    if (row) row.addEventListener('click', toggleNote);
    if (toggle) toggle.addEventListener('click', toggleNote);
    if (reset) {
      reset.addEventListener('click', () => {
        stage.style.setProperty('--demo-panel-width', '322px');
        setActive(true, false);
        status.innerHTML = '已重置：<strong>元素展开、面板 322px</strong>。点左侧色块或面板便签试试。';
        status.classList.add('is-accent');
        schedulePosition();
      });
    }

    if (resizer) {
      resizer.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || window.innerWidth <= 760) return;
        event.preventDefault();
        resizing = true;
        resizeStartX = event.clientX;
        resizeStartWidth = parseFloat(getComputedStyle(panel).width) || 322;
        try { resizer.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
      });
      window.addEventListener('pointermove', (event) => {
        if (!resizing) return;
        const next = Math.max(260, Math.min(380, resizeStartWidth - (event.clientX - resizeStartX)));
        stage.style.setProperty('--demo-panel-width', `${Math.round(next)}px`);
        schedulePosition();
      });
      const endResize = () => {
        if (!resizing) return;
        resizing = false;
        status.innerHTML = `面板宽度已调到 <strong>${Math.round(parseFloat(getComputedStyle(panel).width))}px</strong>；真实扩展会记住这个宽度。`;
        status.classList.add('is-accent');
        schedulePosition();
      };
      window.addEventListener('pointerup', endResize);
      window.addEventListener('pointercancel', endResize);
    }

    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(schedulePosition);
      observer.observe(page);
      observer.observe(target);
      observer.observe(panel);
    }
    window.addEventListener('resize', schedulePosition, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedulePosition).catch(() => {});
    setActive(true, false);
    requestAnimationFrame(positionTint);
  }

  initDemo();
})();
