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
    const mark = document.getElementById('demoMark');
    const anchor = document.getElementById('demoAnchor');
    const line = document.getElementById('demoLine');
    const note = document.getElementById('demoNote');
    const point = document.getElementById('demoPoint');
    const status = document.getElementById('demoStatus');
    const collapse = document.querySelector('[data-demo-collapse]');
    const cancel = document.querySelector('[data-demo-cancel]');
    const reset = document.querySelector('[data-demo-reset]');
    const swatches = Array.from(document.querySelectorAll('[data-demo-color]'));
    if (!stage || !mark || !anchor || !line || !note || !point || !status) return;

    const tones = {
      yellow: { label: '亮黄', status: '亮黄色高亮；便签仍然留在原文旁边。' },
      green: { label: '深红', status: '深红色高亮；深红使用浅色文字，适合标记重点。' },
      pink: { label: '亮红', status: '亮红色高亮；想换颜色，直接点另一个色点。' },
      blue: { label: '浅黄', status: '浅黄色高亮；高亮不会写入网页源码。' }
    };
    let collapsed = false;
    let cancelled = false;
    let activeTone = 'yellow';
    let frame = 0;

    function stageRect() {
      return stage.getBoundingClientRect();
    }

    function markAnchor() {
      const rects = Array.from(mark.getClientRects()).filter((rect) => rect.width || rect.height);
      const markRect = rects.length ? rects[rects.length - 1] : mark.getBoundingClientRect();
      const frameRect = stageRect();
      return {
        x: markRect.right - frameRect.left - 5,
        y: markRect.top - frameRect.top + markRect.height / 2
      };
    }

    function drawLine(anchorX, anchorY) {
      if (collapsed) {
        line.style.opacity = '0';
        return;
      }
      const frameRect = stageRect();
      const noteRect = note.getBoundingClientRect();
      const noteBox = {
        left: noteRect.left - frameRect.left,
        top: noteRect.top - frameRect.top,
        right: noteRect.right - frameRect.left,
        bottom: noteRect.bottom - frameRect.top
      };
      const endX = Math.max(noteBox.left, Math.min(noteBox.right, anchorX));
      const endY = Math.max(noteBox.top, Math.min(noteBox.bottom, anchorY));
      const dx = endX - anchorX;
      const dy = endY - anchorY;
      const length = Math.hypot(dx, dy);
      if (length < 6) {
        line.style.opacity = '0';
        return;
      }
      const offset = 7;
      const ux = dx / length;
      const uy = dy / length;
      const startX = anchorX + ux * offset;
      const startY = anchorY + uy * offset;
      const stopX = endX - ux * 2;
      const stopY = endY - uy * 2;
      const visibleLength = Math.hypot(stopX - startX, stopY - startY);
      line.style.left = `${startX}px`;
      line.style.top = `${startY}px`;
      line.style.width = `${Math.max(0, visibleLength)}px`;
      line.style.transform = `rotate(${Math.atan2(stopY - startY, stopX - startX)}rad)`;
      line.style.opacity = '1';
    }

    function positionDemo() {
      frame = 0;
      const frameRect = stageRect();
      const anchorPoint = markAnchor();
      anchor.style.left = `${anchorPoint.x - 6}px`;
      anchor.style.top = `${anchorPoint.y - 6}px`;
      point.style.left = `${anchorPoint.x}px`;
      point.style.top = `${anchorPoint.y}px`;

      if (collapsed) {
        line.style.opacity = '0';
        return;
      }
      const noteWidth = Math.min(note.offsetWidth || 294, Math.max(220, frameRect.width - 60));
      const noteHeight = note.offsetHeight || 130;
      let left = anchorPoint.x + 58;
      let top = anchorPoint.y - noteHeight / 2;
      if (frameRect.width < 620) {
        left = 22;
        top = anchorPoint.y + 74;
      } else {
        if (left + noteWidth > frameRect.width - 22) left = anchorPoint.x - noteWidth - 58;
        left = Math.max(22, Math.min(frameRect.width - noteWidth - 22, left));
        top = Math.max(22, Math.min(frameRect.height - noteHeight - 25, top));
      }
      top = Math.max(22, Math.min(frameRect.height - noteHeight - 25, top));
      note.style.left = `${left}px`;
      note.style.top = `${top}px`;
      drawLine(anchorPoint.x, anchorPoint.y);
    }

    function schedulePosition() {
      if (frame) return;
      frame = requestAnimationFrame(positionDemo);
    }

    function setTone(tone) {
      if (!tones[tone]) return;
      activeTone = tone;
      cancelled = false;
      mark.classList.remove('is-cancelled');
      mark.dataset.tone = tone;
      swatches.forEach((swatch) => swatch.classList.toggle('is-active', swatch.dataset.demoColor === tone));
      status.textContent = tones[tone].status;
      status.classList.add('is-accent');
      schedulePosition();
    }

    function setCollapsed(next) {
      collapsed = next;
      note.classList.toggle('is-hidden', collapsed);
      point.hidden = !collapsed;
      anchor.style.opacity = collapsed ? '1' : '0.76';
      status.textContent = collapsed
        ? '已收起为原位置圆点。卡片和引线都隐藏了，点圆点展开。'
        : '便签已展开，按原来的偏移复位。';
      status.classList.toggle('is-accent', collapsed);
      schedulePosition();
    }

    if (collapse) {
      collapse.addEventListener('click', () => setCollapsed(true));
    }
    point.addEventListener('click', () => setCollapsed(false));

    swatches.forEach((swatch) => {
      swatch.addEventListener('click', () => setTone(swatch.dataset.demoColor));
    });

    if (cancel) {
      cancel.addEventListener('click', () => {
        cancelled = true;
        mark.classList.add('is-cancelled');
        mark.removeAttribute('data-tone');
        swatches.forEach((swatch) => swatch.classList.remove('is-active'));
        status.textContent = '高亮已取消；便签仍然保留，可以继续阅读或重新选色。';
        status.classList.add('is-accent');
        schedulePosition();
      });
    }

    if (reset) {
      reset.addEventListener('click', () => {
        setTone('yellow');
        setCollapsed(false);
        status.textContent = '已重置演示：亮黄高亮、便签展开。点减号试试收起。';
      });
    }

    if ('ResizeObserver' in window) {
      const resizeObserver = new ResizeObserver(schedulePosition);
      resizeObserver.observe(stage);
      resizeObserver.observe(note);
    }
    window.addEventListener('resize', schedulePosition, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedulePosition).catch(() => {});
    setCollapsed(false);
    requestAnimationFrame(positionDemo);
  }

  initDemo();
})();
