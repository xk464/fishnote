/*
 * 鱼笺 · 网页笔记 v2 — 全页批注
 *
 * 核心结构：
 * - pageHost：随文档滚动、覆盖整张网页的批注层，承载便签与放置点击层
 * - uiHost：固定在视口上的小鱼入口 / 工具栏 / 选区高亮条 / 索引 / 弹窗
 *
 * 便签锚点同时保存：
 * - DOM 元素 XPath + 元素内比例，页面自适应或元素移动时继续跟随
 * - 绝对页面坐标，DOM 结构变化后的兜底
 */
(function () {
  'use strict';

  if (window.top !== window) return;

  const C = globalThis.FishNoteCommon;
  const CSS_TEXT = globalThis.FishNoteStyles;
  if (!C || !CSS_TEXT) return;
  if (globalThis.__fishnoteV2Loaded) return;
  globalThis.__fishnoteV2Loaded = true;

  const PAGE_HOST_ID = 'fishnote-v2-page';
  const UI_HOST_ID = 'fishnote-v2-ui';
  const HIGHLIGHT_GROUP_PREFIX = 'fishnote-v2-';
  const NOTE_CARD_GAP = 17;

  const state = {
    settings: C.normalizeSettings({}),
    page: null,
    currentKey: null,
    currentTitle: document.title,
    layerOpen: false,
    placing: false,
    pageLoading: true,
    initialized: false,
    composer: null,
    composerDirty: false,
    composerSaving: false,
    composerRevision: 0,
    composerTimer: null,
    composerStatus: '',
    editingNoteId: null,
    selectedNoteId: null,
    indexOpen: false,
    panelResizing: false,
    panelResizeStartX: 0,
    panelResizeStartWidth: 0,
    panelResizePointerId: null,
    selection: null,
    selectionTimer: null,
    highlightRanges: new Map(),
    unresolvedHighlights: new Set(),
    restoreTimers: [],
    pageLoadToken: 0,
    lastHref: location.href,
    lastTitle: document.title,
    lastPageSignature: '',
    titleTouchTimer: null,
    titleTouchedValue: '',
    newNoteId: null,
    newNoteTimer: null,
    toastTimer: null,
    modalResolve: null,
    modalPreviousFocus: null,
    locationTimer: null,
    tickTimer: null,
    resizeRaf: null,
    hoverRaf: null,
    hoverTarget: null,
    docHeight: 0,
    docWidth: 0,
    initializedTheme: '',
    suppressPageStorage: false,
    draggingNoteId: null,
    dragPointerId: null,
    dragStartClientX: 0,
    dragStartClientY: 0,
    dragStartOffsetX: 0,
    dragStartOffsetY: 0,
    dragMoved: false,
    resizingNoteId: null,
    resizePointerId: null,
    resizeStartClientX: 0,
    resizeStartClientY: 0,
    resizeStartWidth: 0,
    resizeStartHeight: 0,
    resizeCurrentWidth: 0,
    resizeCurrentHeight: 0,
    resizeMoved: false,
    resizeCard: null,
    repositionFrame: 0,
    scrollTargets: new Map()
  };

  const refs = {};
  let pageHost = null;
  let uiHost = null;
  let pageShadow = null;
  let uiShadow = null;
  let pageWrapper = null;
  let uiWrapper = null;
  let notesCanvas = null;
  let captureLayer = null;
  let resizeObserver = null;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const ICON_PATHS = Object.freeze({
    plus: ['M10 4v12', 'M4 10h12'],
    close: ['M5 5l10 10', 'M15 5L5 15'],
    edit: ['M4 16.2l1.2-4.1L13.9 3.4a1.8 1.8 0 012.6 0l.2.2a1.8 1.8 0 010 2.6L8 14.9l-4 1.3Z', 'M12.7 4.6l2.7 2.7'],
    trash: ['M4.5 5.5h11', 'M7 5.5V3.8h6v1.7', 'M5.8 5.5l.8 10.2h6.8l.8-10.2', 'M8.4 8.2v4.8', 'M11.6 8.2v4.8'],
    copy: ['M7 7h9v10H7z', 'M13 7V4.8c0-.7-.6-1.3-1.3-1.3H5.3c-.7 0-1.3.6-1.3 1.3v8.4c0 .7.6 1.3 1.3 1.3H7'],
    unhighlight: ['M10 3.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13Z', 'M5.8 5.8l8.4 8.4'],
    minus: ['M5 10h10'],
    grip: ['M8 6h.01', 'M12 6h.01', 'M8 10h.01', 'M12 10h.01', 'M8 14h.01', 'M12 14h.01'],
    locate: ['M10 2.5v3', 'M10 14.5v3', 'M2.5 10h3', 'M14.5 10h3', 'M10 6.8a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4Z'],
    list: ['M4 5.5h2M9 5.5h7', 'M4 10h2M9 10h7', 'M4 14.5h2M9 14.5h7', 'M4 4v3M4 8.5v3M4 13v3'],
    library: ['M3.5 4.2h5.3v5.3H3.5z', 'M11.2 4.2h5.3v5.3h-5.3z', 'M3.5 10.9h5.3v5.3H3.5z', 'M11.2 10.9h5.3v5.3h-5.3z'],
    collapse: ['M5 8l5 4.5L15 8'],
    check: ['M4.2 10.5l3.7 3.7 7.9-8.4'],
    alert: ['M10 3.2l7.2 13H2.8l7.2-13Z', 'M10 7.6v3.8', 'M10 14.1v.2'],
    note: ['M4 16.2l1.2-4.1L13.9 3.4a1.8 1.8 0 012.6 0l.2.2a1.8 1.8 0 010 2.6L8 14.9l-4 1.3Z', 'M12.7 4.6l2.7 2.7'],
    pin: ['M12.8 3.2l4 4-2.2 2.2-1 4.1-2.6-2.6-4.6 4.6-.9-1 4.6-4.6-2.6-2.6 4.1-1 2.2-2.1Z'],
    target: ['M10 5.3a4.7 4.7 0 100 9.4 4.7 4.7 0 000-9.4Z', 'M10 2.5v2.8M10 14.7v2.8M2.5 10h2.8M14.7 10h2.8'],
    external: ['M11.5 4H16v4.5', 'M16 4l-7.2 7.2', 'M15 12.2V16H4V5h3.8'],
    lock: ['M5.2 8.7h9.6v7.4H5.2z', 'M7.1 8.7V6.3a2.9 2.9 0 015.8 0v2.4']
  });

  function el(tag, options, children) {
    const node = document.createElement(tag);
    const opts = options || {};
    if (opts.className) node.className = opts.className;
    if (opts.text !== undefined && opts.text !== null) node.textContent = String(opts.text);
    if (opts.attrs) {
      for (const [name, value] of Object.entries(opts.attrs)) {
        if (value !== undefined && value !== null && value !== false) node.setAttribute(name, String(value));
      }
    }
    if (opts.dataset) {
      for (const [name, value] of Object.entries(opts.dataset)) {
        if (value !== undefined && value !== null) node.dataset[name] = String(value);
      }
    }
    if (children) {
      for (const child of children) {
        if (child !== null && child !== undefined) node.append(child);
      }
    }
    return node;
  }

  function svgNode(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
    }
    return node;
  }

  function makeIcon(name, size) {
    const dimension = size || 16;
    const svg = svgNode('svg', {
      viewBox: '0 0 20 20',
      width: dimension,
      height: dimension,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.65,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false'
    });
    for (const d of ICON_PATHS[name] || []) svg.appendChild(svgNode('path', { d }));
    return svg;
  }

  function makeFish(size) {
    const dimension = size || 32;
    const svg = svgNode('svg', {
      viewBox: '0 0 32 32',
      width: dimension,
      height: dimension,
      'aria-hidden': 'true',
      focusable: 'false'
    });
    const tail = svgNode('path', {
      d: 'M8.2 16.2C5.9 13.5 3.4 12 1.2 12.1c.8 2.1.9 4 .3 6 2 0 4.2-1 6.7-1.9Z',
      fill: 'currentColor'
    });
    const body = svgNode('path', {
      d: 'M8.1 16.2C11.4 10.1 19 8.7 24.3 12c1.8 1.1 3.2 2.7 4.2 4.7-2.5 4.2-6.4 6.3-10.8 6.3-4.2 0-7.5-2.2-9.6-6.8Z',
      fill: 'currentColor'
    });
    const fin = svgNode('path', {
      d: 'M16.7 10.4c1-2 2.7-3 4.8-3.1-.2 1.6-1 2.9-2.4 3.9',
      fill: 'currentColor',
      opacity: '0.72'
    });
    const belly = svgNode('path', {
      d: 'M12.2 19c3 1.5 6.5 1.1 9.2-.7-2.3 3-6.7 3.9-9.9 2.1',
      fill: '#ffffff',
      opacity: '0.22'
    });
    const eyeWhite = svgNode('circle', { cx: '22.1', cy: '14.1', r: '1.65', fill: '#fffdf7' });
    const pupil = svgNode('circle', { cx: '22.4', cy: '14.1', r: '0.67', fill: '#0b4f47' });
    const mouth = svgNode('path', {
      d: 'M24.9 17.1c.9.2 1.7.1 2.4-.3',
      stroke: 'currentColor',
      'stroke-width': '0.9',
      'stroke-linecap': 'round',
      fill: 'none',
      opacity: '0.55'
    });
    const bubbleA = svgNode('circle', {
      cx: '28.5', cy: '9.2', r: '1.2', fill: 'none', stroke: 'currentColor',
      'stroke-width': '1.1', opacity: '0.55'
    });
    const bubbleB = svgNode('circle', {
      cx: '25.8', cy: '5.6', r: '0.75', fill: 'none', stroke: 'currentColor',
      'stroke-width': '0.9', opacity: '0.4'
    });
    svg.append(tail, body, fin, belly, eyeWhite, pupil, mouth, bubbleA, bubbleB);
    return svg;
  }

  // ---------------------------------------------------------------
  // UI 构建
  // ---------------------------------------------------------------

  function adoptStyles(shadow) {
    try {
      if ('adoptedStyleSheets' in shadow) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS_TEXT);
        shadow.adoptedStyleSheets = [sheet];
        return null;
      }
    } catch (error) {
      /* fallback */
    }
    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    return style;
  }

  function buildHosts() {
    for (const id of [PAGE_HOST_ID, UI_HOST_ID]) {
      const stale = document.getElementById(id);
      if (stale) stale.remove();
    }

    pageHost = document.createElement('div');
    pageHost.id = PAGE_HOST_ID;
    pageHost.style.cssText = [
      'all: initial !important',
      'position: absolute !important',
      'top: 0 !important',
      'left: 0 !important',
      'width: 100% !important',
      'height: 100px !important',
      'margin: 0 !important',
      'padding: 0 !important',
      'border: 0 !important',
      'background: transparent !important',
      'overflow: visible !important',
      'display: none !important',
      'pointer-events: none !important',
      'z-index: 2147483645 !important'
    ].join(';');

    uiHost = document.createElement('div');
    uiHost.id = UI_HOST_ID;
    uiHost.style.cssText = [
      'all: initial !important',
      'position: fixed !important',
      'inset: 0 !important',
      'width: 0 !important',
      'height: 0 !important',
      'margin: 0 !important',
      'padding: 0 !important',
      'border: 0 !important',
      'background: transparent !important',
      'overflow: visible !important',
      'display: block !important',
      'pointer-events: none !important',
      'z-index: 2147483647 !important'
    ].join(';');

    pageShadow = pageHost.attachShadow({ mode: 'open' });
    uiShadow = uiHost.attachShadow({ mode: 'open' });
    const pageStyle = adoptStyles(pageShadow);
    const uiStyle = adoptStyles(uiShadow);

    pageWrapper = el('div', {
      className: 'fn-theme fn-page-layer',
      attrs: { 'data-theme': 'light', 'data-placing': 'false' }
    });
    notesCanvas = el('div', { className: 'fn-notes-canvas' });
    captureLayer = el('div', {
      className: 'fn-capture-layer',
      attrs: { 'aria-hidden': 'true' }
    });
    pageWrapper.append(notesCanvas, captureLayer);
    if (pageStyle) pageShadow.append(pageStyle);
    pageShadow.append(pageWrapper);

    uiWrapper = el('div', {
      className: 'fn-theme fn-ui-layer',
      attrs: { 'data-theme': 'light', 'data-placing': 'false' }
    });
    buildUi(uiWrapper);
    if (uiStyle) uiShadow.append(uiStyle);
    uiShadow.append(uiWrapper);

    document.documentElement.append(pageHost, uiHost);
    updatePageBounds();
  }

  function buildUi(parent) {
    refs.dockCount = el('div', { className: 'fn-dock-count', text: '正在读取本页…' });
    const mark = el('div', { className: 'fn-mark' });
    mark.appendChild(makeFish(23));
    const meta = el('div', { className: 'fn-dock-meta' }, [
      el('div', { className: 'fn-dock-name', text: '鱼笺' }),
      refs.dockCount
    ]);
    const brand = el('div', { className: 'fn-dock-brand' }, [mark, meta]);

    refs.addLabel = el('span', { className: 'fn-dock-label', text: '贴便签' });
    refs.addButton = el('button', {
      className: 'fn-dock-btn is-primary',
      attrs: { type: 'button', title: '在网页任意位置贴一张便签', 'aria-label': '在网页任意位置贴一张便签' },
      dataset: { action: 'start-placing' }
    }, [makeIcon('plus', 14), refs.addLabel]);

    refs.indexButton = el('button', {
      className: 'fn-dock-btn is-icon',
      attrs: { type: 'button', title: '本页批注面板', 'aria-label': '打开本页批注面板', 'aria-expanded': 'false' },
      dataset: { action: 'toggle-index' }
    }, [makeIcon('list', 15)]);

    refs.libraryButton = el('button', {
      className: 'fn-dock-btn is-icon',
      attrs: { type: 'button', title: '全部笔记', 'aria-label': '打开全部笔记' },
      dataset: { action: 'open-library' }
    }, [makeIcon('library', 15)]);

    refs.collapseButton = el('button', {
      className: 'fn-dock-btn is-collapse',
      attrs: { type: 'button', title: '收起整页批注层（Alt+Shift+N）', 'aria-label': '收起整页批注层' },
      dataset: { action: 'collapse-layer' }
    }, [makeIcon('collapse', 15)]);

    refs.dock = el('div', { className: 'fn-dock', attrs: { hidden: '' } }, [
      brand,
      el('span', { className: 'fn-dock-divider', attrs: { 'aria-hidden': 'true' } }),
      refs.addButton,
      refs.indexButton,
      refs.libraryButton,
      el('span', { className: 'fn-dock-divider', attrs: { 'aria-hidden': 'true' } }),
      refs.collapseButton
    ]);

    refs.bubbleBadge = el('span', { className: 'fn-bubble-badge', attrs: { 'aria-hidden': 'true' } });
    const bubbleTip = el('span', { className: 'fn-bubble-tip', text: '打开全页批注' });
    refs.bubble = el('button', {
      className: 'fn-bubble',
      attrs: {
        type: 'button',
        title: '打开鱼笺批注层（Alt+Shift+N）',
        'aria-label': '打开鱼笺批注层',
        'aria-expanded': 'false'
      },
      dataset: { action: 'open-layer' }
    });
    refs.bubble.append(makeFish(37), refs.bubbleBadge, bubbleTip);
    refs.bubble.hidden = true;

    refs.placementHint = el('div', {
      className: 'fn-placement-hint',
      attrs: { role: 'status' }
    }, [
      makeIcon('pin', 14),
      el('span', { text: '点击网页元素，在右侧写便签' }),
      el('kbd', { text: 'Esc' }),
      el('button', {
        className: 'fn-hint-close',
        attrs: { type: 'button', 'aria-label': '退出放置模式', title: '退出放置模式' },
        dataset: { action: 'cancel-placing' }
      }, [makeIcon('close', 12)])
    ]);

    refs.anchorHover = el('div', {
      className: 'fn-anchor-hover',
      attrs: { 'aria-hidden': 'true' }
    });

    refs.selectionToolbar = buildSelectionToolbar();

    refs.indexSub = el('span', { className: 'fn-panel-sub', text: '' });
    refs.indexBody = el('div', { className: 'fn-panel-body' });
    refs.panelResizer = el('div', {
      className: 'fn-panel-resizer',
      attrs: {
        role: 'separator',
        'aria-orientation': 'vertical',
        'aria-label': '拖动调整批注面板宽度',
        title: '拖动调整面板宽度',
        tabindex: '0'
      }
    });
    refs.indexPanel = el('aside', {
      className: 'fn-notes-panel',
      attrs: { hidden: '', 'aria-label': '本页批注面板' }
    }, [
      refs.panelResizer,
      el('header', { className: 'fn-panel-head' }, [
        el('div', { className: 'fn-panel-heading' }, [
          el('span', { className: 'fn-panel-kicker', text: '本页批注' }),
          refs.indexSub
        ]),
        el('div', { className: 'fn-panel-actions' }, [
          el('button', {
            className: 'fn-panel-action',
            attrs: { type: 'button', title: '贴一张新便签', 'aria-label': '贴一张新便签' },
            dataset: { action: 'start-placing' }
          }, [makeIcon('plus', 14)]),
          el('button', {
            className: 'fn-panel-action',
            attrs: { type: 'button', title: '全部批注', 'aria-label': '打开全部批注' },
            dataset: { action: 'open-library' }
          }, [makeIcon('library', 14)]),
          el('button', {
            className: 'fn-panel-action fn-panel-close',
            attrs: { type: 'button', title: '收起右侧面板', 'aria-label': '收起右侧面板' },
            dataset: { action: 'close-index' }
          }, [makeIcon('close', 13)])
        ])
      ]),
      refs.indexBody,
      el('footer', { className: 'fn-panel-foot' }, [
        el('span', { text: '点击网页色块展开 / 隐藏便签' }),
        el('span', { text: '拖动左边缘缩放' })
      ])
    ]);

    refs.locatorFlash = el('div', { className: 'fn-locator-flash', attrs: { 'aria-hidden': 'true' } });

    refs.toast = buildToast();
    refs.modal = buildModal();

    parent.append(
      refs.dock,
      refs.bubble,
      refs.placementHint,
      refs.anchorHover,
      refs.selectionToolbar,
      refs.indexPanel,
      refs.locatorFlash,
      refs.toast,
      refs.modal.backdrop
    );
  }

  function buildSelectionToolbar() {
    const toolbar = el('div', {
      className: 'fn-selection-toolbar',
      attrs: {
        role: 'toolbar',
        'aria-label': '高亮选中文字',
        'data-visible': 'false'
      }
    });
    for (const color of C.HIGHLIGHT_COLORS) {
      const label = C.HIGHLIGHT_COLOR_LABELS[color] || color;
      toolbar.appendChild(el('button', {
        className: 'fn-swatch',
        attrs: {
          type: 'button',
          'data-color': color,
          title: `用${label}色高亮`,
          'aria-label': `用${label}色高亮选中的文字`
        }
      }));
    }
    toolbar.appendChild(el('span', { className: 'fn-toolbar-divider', attrs: { 'aria-hidden': 'true' } }));
    toolbar.appendChild(el('button', {
      className: 'fn-toolbar-note',
      attrs: { type: 'button', title: '高亮这段文字并贴一张关联便签' },
      dataset: { action: 'selection-note' }
    }, [makeIcon('note', 13), el('span', { text: '贴便签' })]));
    const removeDivider = el('span', {
      className: 'fn-toolbar-divider',
      attrs: { 'aria-hidden': 'true' }
    });
    removeDivider.hidden = true;
    const removeButton = el('button', {
      className: 'fn-toolbar-remove',
      attrs: {
        type: 'button',
        title: '取消选中文字上的网页高亮',
        'aria-label': '取消选中文字上的网页高亮'
      },
      dataset: { action: 'selection-unhighlight' }
    }, [makeIcon('unhighlight', 13), el('span', { text: '取消高亮' })]);
    removeButton.hidden = true;
    toolbar.append(removeDivider, removeButton);
    refs.selectionRemoveDivider = removeDivider;
    refs.selectionCancel = removeButton;
    return toolbar;
  }

  function buildModal() {
    refs.modalTitle = el('h2', { text: '确认操作' });
    refs.modalMessage = el('p', { text: '' });
    refs.modalCancel = el('button', {
      className: 'fn-small-btn',
      attrs: { type: 'button' },
      dataset: { action: 'modal-cancel' }
    }, [el('span', { text: '取消' })]);
    refs.modalConfirm = el('button', {
      className: 'fn-small-btn is-danger',
      attrs: { type: 'button' },
      dataset: { action: 'modal-confirm' }
    }, [el('span', { text: '删除' })]);
    refs.modalDialog = el('div', {
      className: 'fn-modal',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fishnote-v2-modal-title' }
    }, [
      refs.modalTitle,
      refs.modalMessage,
      el('div', { className: 'fn-modal-actions' }, [refs.modalCancel, refs.modalConfirm])
    ]);
    refs.modalTitle.id = 'fishnote-v2-modal-title';
    const backdrop = el('div', {
      className: 'fn-modal-backdrop',
      attrs: { 'data-open': 'false' }
    }, [refs.modalDialog]);
    return { backdrop };
  }

  function buildToast() {
    refs.toastIcon = el('span', { className: 'fn-toast-icon' });
    refs.toastText = el('span', { className: 'fn-toast-text' });
    return el('div', {
      className: 'fn-toast',
      attrs: { role: 'status', 'aria-live': 'polite', 'data-show': 'false' }
    }, [refs.toastIcon, refs.toastText]);
  }

  // ---------------------------------------------------------------
  // 绑定事件与启动
  // ---------------------------------------------------------------

  function bindEvents() {
    uiShadow.addEventListener('click', handleUiClick);
    uiShadow.addEventListener('pointerdown', (event) => event.stopPropagation());
    uiShadow.addEventListener('keydown', handleUiKeydown);
    uiShadow.addEventListener('input', handleUiInput);
    refs.panelResizer.addEventListener('pointerdown', startPanelResize);
    refs.panelResizer.addEventListener('keydown', handlePanelResizerKeydown);
    pageShadow.addEventListener('click', handlePageClick);
    pageShadow.addEventListener('pointerdown', handlePagePointerDown);
    pageShadow.addEventListener('dblclick', handlePageDoubleClick);
    pageShadow.addEventListener('mousedown', (event) => event.stopPropagation());
    pageShadow.addEventListener('keydown', handlePageKeydown);
    pageShadow.addEventListener('keyup', (event) => event.stopPropagation());
    pageShadow.addEventListener('keypress', (event) => event.stopPropagation());
    pageShadow.addEventListener('input', handlePageInput);
    refs.selectionToolbar.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    captureLayer.addEventListener('click', handlePlacementClick);
    captureLayer.addEventListener('pointermove', handlePlacementMove);
    captureLayer.addEventListener('pointerleave', () => {
      if (refs.anchorHover) refs.anchorHover.classList.remove('is-visible');
    });

    document.addEventListener('selectionchange', scheduleSelectionCheck);
    document.addEventListener('mouseup', scheduleSelectionCheck);
    document.addEventListener('keyup', scheduleSelectionCheck);
    document.addEventListener('pointerdown', (event) => {
      const path = event.composedPath ? event.composedPath() : [];
      if (path.includes(pageHost) || path.includes(uiHost)) return;
      hideSelectionToolbar();
      if (state.indexOpen) closeIndex();
    }, true);
    document.addEventListener('keydown', handleDocumentKeydown);
    window.addEventListener('pointermove', handleNoteGestureMove, true);
    window.addEventListener('pointerup', handleNoteGestureEnd, true);
    window.addEventListener('pointercancel', handleNoteGestureCancel, true);
    window.addEventListener('pointermove', handlePanelResizeMove, true);
    window.addEventListener('pointerup', endPanelResize, true);
    window.addEventListener('pointercancel', endPanelResize, true);
    window.addEventListener('scroll', handlePageScroll, { capture: true, passive: true });
    document.addEventListener('scroll', handlePageScroll, { capture: true, passive: true });
    window.addEventListener('scroll', () => hideSelectionToolbar(), { passive: true });
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('popstate', checkLocationSoon);
    window.addEventListener('hashchange', checkLocationSoon);
    window.addEventListener('pageshow', () => {
      checkLocationSoon();
      refreshTheme();
      updatePageBounds();
      repositionAll();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        saveComposerDraftNow({ silent: true });
      } else {
        checkLocationSoon();
        refreshTheme();
        updatePageBounds();
        repositionAll();
      }
    });
    window.addEventListener('pagehide', saveComposerSnapshot);
    window.addEventListener('beforeunload', saveComposerSnapshot);

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message || typeof message.type !== 'string') return false;
      if (message.type === 'TOGGLE_LAYER') {
        setLayerOpen(!state.layerOpen, { persist: true, announce: true });
        sendResponse({ ok: true, open: state.layerOpen });
        return false;
      }
      if (message.type === 'OPEN_LAYER') {
        setLayerOpen(true, { persist: true });
        sendResponse({ ok: true, open: true });
        return false;
      }
      if (message.type === 'CLOSE_LAYER') {
        setLayerOpen(false, { persist: true });
        sendResponse({ ok: true, open: false });
        return false;
      }
      if (message.type === 'START_PLACING') {
        if (!state.layerOpen) setLayerOpen(true, { persist: true });
        const started = setPlacing(true);
        sendResponse({ ok: started !== false, open: state.layerOpen, placing: state.placing });
        return false;
      }
      return false;
    });

    chrome.storage.onChanged.addListener(handleStorageChange);
  }

  async function init() {
    buildHosts();
    bindEvents();
    installHighlightStyles();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        updatePageBounds();
        repositionAll();
      }).catch(() => undefined);
    }
    if ('ResizeObserver' in window && document.body) {
      try {
        resizeObserver = new ResizeObserver(() => {
          if (state.layerOpen) {
            updatePageBounds();
            repositionAll();
          }
        });
        resizeObserver.observe(document.body);
      } catch (error) {
        /* ignore */
      }
    }
    await loadPageForCurrentLocation({ initial: true });
    startWatcher();
    state.initialized = true;
    updateChrome();
  }

  function startWatcher() {
    if (state.tickTimer) clearInterval(state.tickTimer);
    const tick = () => {
      if (!state.initialized || state.pageLoading) return;
      const href = location.href;
      if (href !== state.lastHref) {
        state.lastHref = href;
        checkLocationSoon();
      }
      if (document.title !== state.lastTitle) {
        state.lastTitle = document.title;
        state.currentTitle = document.title;
        scheduleTitleTouch();
      }
      if (state.layerOpen) {
        const docHeight = document.documentElement.scrollHeight;
        const docWidth = Math.max(document.documentElement.scrollWidth, window.innerWidth);
        if (docHeight !== state.docHeight || docWidth !== state.docWidth) {
          updatePageBounds();
          repositionAll();
        }
      }
    };
    state.tickTimer = setInterval(tick, 800);
  }

  function checkLocationSoon() {
    if (state.locationTimer) clearTimeout(state.locationTimer);
    state.locationTimer = setTimeout(handleLocationChange, 140);
  }

  async function handleLocationChange() {
    if (state.pageLoading) return;
    const href = location.href;
    state.lastHref = href;
    const newKey = C.normalizePageKey(href);
    if (!newKey) return;
    if (newKey === state.currentKey) {
      state.currentTitle = document.title;
      scheduleTitleTouch();
      return;
    }

    saveComposerSnapshot();
    hideSelectionToolbar();
    cancelNoteGestures();
    resetScrollTracking();
    setPlacing(false);
    closeIndex();
    cancelHighlightRestores();
    cancelComposerTimer();
    state.editingNoteId = null;
    state.composer = null;
    state.composerDirty = false;
    state.composerRevision = 0;
    state.pending = null;
    state.currentKey = newKey;
    state.currentTitle = document.title;
    state.page = null;
    state.newNoteId = null;
    if (notesCanvas) notesCanvas.replaceChildren();
    updateChrome();
    await loadPageForCurrentLocation({ initial: false });
  }

  async function loadPageForCurrentLocation(options) {
    const token = ++state.pageLoadToken;
    const url = location.href;
    const key = C.normalizePageKey(url);
    if (!key) return;
    state.currentKey = key;
    state.pageLoading = true;
    state.lastHref = url;
    updatePageBounds();

    const response = await sendToBackground('GET_PAGE', {
      url,
      title: document.title || state.currentTitle
    });
    if (token !== state.pageLoadToken || state.currentKey !== key) return;

    if (!response || !response.ok) {
      state.page = C.emptyPage(url, document.title || '当前页面');
      state.pageLoading = false;
      state.layerOpen = false;
      hideLayerVisual();
      updateChrome();
      showToast((response && response.error) || '读取本地批注失败，请刷新页面', { error: true, duration: 3600 });
      return;
    }

    state.settings = C.normalizeSettings(response.settings);
    state.page = response.page;
    state.selectedNoteId = null;
    state.editingNoteId = null;
    state.page.isNew = Boolean(response.page.isNew);
    state.currentTitle = document.title || response.page.title;
    state.lastPageSignature = pageSignature(state.page);
    state.pageLoading = false;
    state.composer = response.page.composerDraft
      ? { ...response.page.composerDraft, restored: true }
      : null;
    state.composerDirty = false;
    state.composerRevision = 0;
    state.composerSaving = false;

    applyTheme();
    if (state.settings.layerOpen) {
      state.layerOpen = true;
      state.indexOpen = true;
      showLayerVisual();
      updatePanelLayout();
      renderOverlay();
      renderIndex();
      rebuildHighlights();
      scheduleHighlightRestores();
    } else {
      state.layerOpen = false;
      hideLayerVisual();
    }
    updateChrome();
    if (state.layerOpen && state.composer) {
      requestAnimationFrame(() => focusComposer());
    }
    if (!response.page.isNew) maybeTouchTitle();
  }

  // ---------------------------------------------------------------
  // 显示 / 隐藏与主题
  // ---------------------------------------------------------------

  function setLayerOpen(open, options) {
    const opts = options || {};
    if (open === state.layerOpen) {
      updateChrome();
      if (open && opts.announce) showToast('批注层已经打开了');
      return;
    }
    if (!open) {
      if (state.composer && !(state.composer.text || '').trim() && !state.composer.quote) {
        cancelComposerTimer();
        const key = state.currentKey;
        sendToBackground('SAVE_COMPOSER_DRAFT', {
          url: key,
          title: document.title || state.currentTitle,
          draft: null
        }).catch(() => undefined);
        state.composer = null;
        state.composerStatus = '';
      } else {
        saveComposerDraftNow({ silent: true });
      }
    }
    state.layerOpen = open;
    state.settings.layerOpen = open;
    if (open) {
      state.indexOpen = true;
      showLayerVisual();
      updatePanelLayout();
      renderOverlay();
      renderIndex();
      rebuildHighlights();
      scheduleHighlightRestores();
      updateChrome();
      if (state.composer) requestAnimationFrame(() => focusComposer());
      if (opts.announce) {
        const total = pageStats().total;
        showToast(total ? '批注层已打开，点网页色块展开便签' : '点「贴便签」，再点网页元素开始', { duration: 2800 });
      }
    } else {
      hideLayerVisual();
      updateChrome();
    }
    if (opts.persist !== false) {
      sendToBackground('SET_SETTINGS', { patch: { layerOpen: open } }).then((response) => {
        if (!response || !response.ok) showToast('批注层开关未能保存', { error: true });
      });
    }
  }

  function showLayerVisual() {
    if (!pageHost) return;
    applyTheme();
    pageHost.style.setProperty('display', 'block', 'important');
    updatePageBounds();
    pageWrapper.dataset.placing = state.placing ? 'true' : 'false';
    uiWrapper.dataset.placing = state.placing ? 'true' : 'false';
  }

  function hideLayerVisual() {
    if (!pageHost) return;
    cancelNoteGestures();
    resetScrollTracking();
    setPlacing(false);
    closeIndex();
    hideSelectionToolbar();
    pageHost.style.setProperty('display', 'none', 'important');
    if (notesCanvas) notesCanvas.replaceChildren();
    clearAllHighlightGroups();
    state.editingNoteId = null;
    updateChrome();
  }

  function cancelNoteGestures() {
    if (state.draggingNoteId) {
      const wrap = notesCanvas && notesCanvas.querySelector(`[data-kind="note"][data-note-id="${cssEscape(state.draggingNoteId)}"]`);
      clearDragState(wrap || null);
      renderOverlay();
    }
    if (state.resizingNoteId) {
      clearResizeState();
    }
    state.suppressPageStorage = false;
  }

  function updateChrome() {
    if (!refs.dock) return;
    refs.dock.hidden = !state.layerOpen;
    refs.bubble.hidden = state.layerOpen || !state.initialized;
    refs.bubble.setAttribute('aria-expanded', String(state.layerOpen));
    refs.addButton.classList.toggle('is-placing', state.placing);
    refs.addButton.setAttribute('aria-pressed', String(state.placing));
    refs.addLabel.textContent = state.placing ? '取消放置' : '贴便签';
    refs.indexButton.setAttribute('aria-expanded', String(state.indexOpen));
    const stats = pageStats();
    const total = stats.notes + stats.highlights;
    refs.bubbleBadge.textContent = total > 99 ? '99+' : String(total);
    refs.bubbleBadge.classList.toggle('has-count', total > 0);
    refs.bubble.title = total > 0 ? `打开全页批注（本页 ${total} 条）` : '打开全页批注';
    if (state.layerOpen) {
      if (!state.page || state.pageLoading) {
        refs.dockCount.textContent = '正在读取本页…';
      } else if (!total) {
        refs.dockCount.textContent = '本页 · 点元素写便签';
      } else {
        refs.dockCount.textContent = `${stats.notes} 条便签 · ${stats.highlights} 处高亮`;
      }
    }
    updatePanelLayout();
  }

  function applyTheme() {
    if (!pageWrapper || !uiWrapper) return;
    let theme = state.settings.theme;
    if (theme === 'auto') theme = detectPageTheme();
    if (theme !== 'dark') theme = 'light';
    pageWrapper.dataset.theme = theme;
    uiWrapper.dataset.theme = theme;
    pageWrapper.style.colorScheme = theme;
    uiWrapper.style.colorScheme = theme;
    state.initializedTheme = theme;
  }

  function refreshTheme() {
    if (state.settings.theme === 'auto') applyTheme();
  }

  function detectPageTheme() {
    try {
      const htmlStyle = getComputedStyle(document.documentElement);
      const bodyStyle = document.body ? getComputedStyle(document.body) : null;
      const candidates = [bodyStyle ? bodyStyle.backgroundColor : '', htmlStyle.backgroundColor];
      for (const value of candidates) {
        const rgba = parseCssColor(value);
        if (!rgba || rgba.alpha < 0.05) continue;
        const luminance = (0.2126 * rgba.r + 0.7152 * rgba.g + 0.0722 * rgba.b) / 255;
        return luminance < 0.48 ? 'dark' : 'light';
      }
      const schemes = `${htmlStyle.colorScheme || ''} ${bodyStyle ? bodyStyle.colorScheme || '' : ''}`;
      if (/\bdark\b/.test(schemes) && !/\blight\b/.test(schemes)) return 'dark';
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) {
        const content = (meta.getAttribute('content') || '').toLowerCase();
        if (content.includes('dark') && !content.includes('light')) return 'dark';
      }
    } catch (error) {
      /* ignore */
    }
    return 'light';
  }

  function parseCssColor(value) {
    if (!value) return null;
    const match = String(value).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i);
    if (!match) return null;
    let alpha = 1;
    if (match[4] !== undefined) {
      alpha = match[4].endsWith('%') ? Number.parseFloat(match[4]) / 100 : Number.parseFloat(match[4]);
    }
    return {
      r: Number.parseFloat(match[1]),
      g: Number.parseFloat(match[2]),
      b: Number.parseFloat(match[3]),
      alpha: Number.isFinite(alpha) ? alpha : 1
    };
  }

  function pageStats() {
    if (!state.page) return { notes: 0, highlights: 0, total: 0 };
    return C.pageStats(state.page);
  }

  // ---------------------------------------------------------------
  // 整页边界、锚点与便签渲染
  // ---------------------------------------------------------------

  function updatePageBounds() {
    if (!pageHost) return;
    const docEl = document.documentElement;
    const body = document.body;
    const viewportWidth = docEl.clientWidth || window.innerWidth;
    const viewportHeight = docEl.clientHeight || window.innerHeight;
    const height = Math.max(
      docEl.scrollHeight,
      body ? body.scrollHeight : 0,
      viewportHeight
    );
    // 宽度不要用 window.innerWidth / html.scrollWidth：前者包含滚动条，
    // 后者会被我们绝对定位的整页层本身撑大，形成横向滚动条。
    const width = Math.max(
      body ? body.scrollWidth : 0,
      viewportWidth
    );
    state.docHeight = height;
    state.docWidth = width;
    pageHost.style.setProperty('width', `${width}px`, 'important');
    pageHost.style.setProperty('height', `${height}px`, 'important');
  }

  function handleWindowResize() {
    hideSelectionToolbar();
    if (state.resizeRaf) cancelAnimationFrame(state.resizeRaf);
    state.resizeRaf = requestAnimationFrame(() => {
      updatePageBounds();
      repositionAll();
      if (state.layerOpen) {
        refreshTheme();
        if (state.indexOpen) renderIndex();
      }
    });
  }

  function isOwnElement(element) {
    if (!element) return true;
    if (element === pageHost || element === uiHost) return true;
    const root = element.getRootNode ? element.getRootNode() : null;
    if (root === pageShadow || root === uiShadow) return true;
    if (element.closest && element.closest(`#${PAGE_HOST_ID}, #${UI_HOST_ID}`)) return true;
    return false;
  }

  function pageElementFromPoint(clientX, clientY) {
    const elements = document.elementsFromPoint(clientX, clientY) || [];
    for (const element of elements) {
      if (!(element instanceof Element)) continue;
      if (isOwnElement(element)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return element;
    }
    return document.body || document.documentElement;
  }

  function anchorFromElementPoint(element, clientX, clientY) {
    const rect = element.getBoundingClientRect();
    const pageX = clientX + window.scrollX;
    const pageY = clientY + window.scrollY;
    let path = '';
    try {
      path = elementXPath(element);
    } catch (error) {
      path = '';
    }
    const width = rect.width || 1;
    const height = rect.height || 1;
    return {
      path,
      xRatio: C.clampNumber((clientX - rect.left) / width, 0, 1, 0.5),
      yRatio: C.clampNumber((clientY - rect.top) / height, 0, 1, 0.5),
      pageX,
      pageY,
      tag: element.localName || '',
      snippet: noteSnippet(element)
    };
  }

  function anchorFromPoint(clientX, clientY) {
    const element = pageElementFromPoint(clientX, clientY);
    return anchorFromElementPoint(element, clientX, clientY);
  }

  function anchorFromRange(range) {
    let rect = range.getBoundingClientRect();
    const startNode = range.startContainer;
    let startElement = startNode.nodeType === Node.ELEMENT_NODE ? startNode : startNode.parentElement;
    if (!startElement) startElement = document.body;
    if (!rect || (!rect.width && !rect.height)) {
      rect = startElement.getBoundingClientRect();
    }
    let target = startElement.closest('p, li, blockquote, td, th, h1, h2, h3, h4, h5, h6, figcaption') || startElement;
    if (!target || !target.getBoundingClientRect) target = document.body;
    const targetRect = target.getBoundingClientRect();
    const clientX = (rect.left || targetRect.left) + Math.min(12, Math.max(2, rect.width / 2));
    const clientY = (rect.bottom || targetRect.bottom) + 5;
    const anchor = anchorFromElementPoint(target, clientX, clientY);
    anchor.pageX = (rect.left || targetRect.left) + Math.min(12, Math.max(2, rect.width / 2)) + window.scrollX;
    anchor.pageY = (rect.bottom || targetRect.bottom) + window.scrollY + 5;
    return anchor;
  }

  function noteSnippet(element) {
    if (!element || element === document.body || element === document.documentElement) return '';
    try {
      return C.safeString((element.textContent || '').trim().replace(/\s+/g, ' '), 90);
    } catch (error) {
      return '';
    }
  }

  function elementXPath(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return '';
    if (element.getRootNode() !== document) return '';
    if (element.namespaceURI && element.namespaceURI !== 'http://www.w3.org/1999/xhtml') return '';
    if (element === document.documentElement) return '/html';
    const parts = [];
    let current = element;
    while (current && current !== document.documentElement) {
      if (current.nodeType !== Node.ELEMENT_NODE) return '';
      const parent = current.parentElement;
      if (!parent) return '';
      const tag = current.localName;
      const sameTag = Array.from(parent.children).filter((child) => child.localName === tag);
      const index = sameTag.indexOf(current) + 1;
      if (!index) return '';
      parts.unshift(`${tag}[${index}]`);
      current = parent;
    }
    if (!current) return '';
    return `/html/${parts.join('/')}`;
  }

  function evaluateXPath(path) {
    if (!path) return null;
    try {
      const result = document.evaluate(path, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
      return result.singleNodeValue || null;
    } catch (error) {
      return null;
    }
  }

  function resolveAnchorPoint(anchor) {
    if (!anchor) return { x: 0, y: 0, resolved: false };
    if (anchor.path) {
      const target = evaluateXPath(anchor.path);
      if (target && target.nodeType === Node.ELEMENT_NODE && target.isConnected) {
        const rect = target.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          return {
            x: rect.left + window.scrollX + (rect.width || 1) * anchor.xRatio,
            y: rect.top + window.scrollY + (rect.height || 1) * anchor.yRatio,
            resolved: true
          };
        }
      }
    }
    return {
      x: Number.isFinite(anchor.pageX) ? anchor.pageX : 0,
      y: Number.isFinite(anchor.pageY) ? anchor.pageY : 0,
      resolved: false
    };
  }

  function buildNoteWrap(note, index) {
    const wrap = el('div', {
      className: 'fn-note-wrap',
      attrs: { 'data-kind': 'note', role: 'article', 'aria-label': '网页便签' }
    });
    wrap.dataset.noteId = note.id;
    wrap.dataset.collapsed = note.collapsed ? 'true' : 'false';
    wrap.style.zIndex = String(5 + Math.max(0, (state.page.notes.length - index)));
    if (state.newNoteId === note.id) wrap.classList.add('is-new');
    const linkedHighlight = getLinkedHighlight(note);
    if (linkedHighlight) wrap.classList.add(`color-${linkedHighlight.color}`);
    if (note.collapsed) {
      const dot = el('button', {
        className: 'fn-anchor-dot is-collapsed',
        attrs: {
          type: 'button',
          title: '展开便签',
          'aria-label': '展开便签',
          'aria-expanded': 'false'
        },
        dataset: { action: 'expand-note', id: note.id }
      });
      wrap.append(dot);
      return wrap;
    }
    const line = el('span', {
      className: 'fn-note-leader',
      attrs: { 'aria-hidden': 'true' }
    });
    const dot = el('span', {
      className: 'fn-anchor-dot',
      attrs: { 'aria-hidden': 'true' }
    });
    const card = buildNoteCard(note, linkedHighlight);
    if (hasCustomOffset(note)) {
      wrap.dataset.customOffset = 'true';
      card.style.left = `${note.offsetX}px`;
      card.style.top = `${note.offsetY}px`;
    }
    wrap.append(line, dot, card);
    return wrap;
  }

  function hasCustomOffset(note) {
    return Boolean(note) && Number.isFinite(note.offsetX) && Number.isFinite(note.offsetY);
  }

  function updateLeaderLine(wrap) {
    if (!wrap) return;
    const line = wrap.querySelector('.fn-note-leader');
    const floating = wrap.querySelector('.fn-note-card');
    if (!line || !floating) {
      if (line) line.style.width = '0px';
      return;
    }
    const x = floating.offsetLeft;
    const y = floating.offsetTop;
    const w = floating.offsetWidth;
    const h = floating.offsetHeight;
    const endX = Math.max(x, Math.min(0, x + w));
    const endY = Math.max(y, Math.min(0, y + h));
    const fullLength = Math.hypot(endX, endY);
    if (fullLength < 9) {
      line.style.width = '0px';
      line.style.opacity = '0';
      return;
    }
    const ux = endX / fullLength;
    const uy = endY / fullLength;
    const startX = ux * 5;
    const startY = uy * 5;
    const stopX = endX - ux * 2;
    const stopY = endY - uy * 2;
    const length = Math.hypot(stopX - startX, stopY - startY);
    if (length < 2) {
      line.style.width = '0px';
      line.style.opacity = '0';
      return;
    }
    line.style.left = `${startX}px`;
    line.style.top = `${startY}px`;
    line.style.width = `${length}px`;
    line.style.transform = `rotate(${Math.atan2(stopY - startY, stopX - startX)}rad)`;
    line.style.opacity = '1';
  }

  function buildNoteCard(note, linkedHighlight) {
    const card = el('article', { className: 'fn-note-card' });
    if (Number.isFinite(note.width)) {
      card.style.width = `${C.clampInt(note.width, C.NOTE_MIN_WIDTH, C.NOTE_MAX_WIDTH, C.NOTE_MIN_WIDTH)}px`;
    }
    if (Number.isFinite(note.height)) {
      card.style.height = `${C.clampInt(note.height, C.NOTE_MIN_HEIGHT, C.NOTE_MAX_HEIGHT, C.NOTE_MIN_HEIGHT)}px`;
      card.classList.add('has-custom-height');
    }
    const head = el('div', {
      className: `fn-note-head${state.editingNoteId === note.id ? ' is-drag-disabled' : ''}`
    });
    const grip = el('span', {
      className: 'fn-drag-grip',
      attrs: { title: '按住拖动便签', 'aria-hidden': 'true' }
    }, [makeIcon('grip', 12)]);
    const brand = el('span', { className: 'fn-note-brand' }, [
      makeIcon('pin', 12),
      el('span', { text: '便签' })
    ]);
    const time = el('span', { className: 'fn-note-time', text: friendlyTime(note.createdAt) });
    const actions = el('div', { className: 'fn-note-head-actions' });
    if (state.editingNoteId !== note.id) {
      actions.append(
        iconMiniButton('复制便签', 'copy', 'copy-note', note.id),
        iconMiniButton('收起为圆点', 'minus', 'collapse-note', note.id),
        iconMiniButton('编辑便签', 'edit', 'edit-note', note.id),
        iconMiniButton('删除便签', 'trash', 'delete-note', note.id, true)
      );
    }
    head.append(grip, brand, time, actions);
    card.appendChild(head);

    const body = el('div', { className: 'fn-note-body' });
    if (note.quote) {
      const quote = el('div', { className: 'fn-note-quote', text: note.quote });
      if (linkedHighlight) quote.title = '来自网页高亮';
      body.appendChild(quote);
    }
    if (state.editingNoteId === note.id) {
      const editor = el('textarea', {
        className: 'fn-inline-edit',
        attrs: { 'aria-label': '编辑便签内容', maxlength: String(C.NOTE_MAX_LENGTH) }
      });
      editor.value = note.text;
      body.appendChild(editor);
      body.appendChild(el('div', { className: 'fn-inline-actions' }, [
        el('button', {
          className: 'fn-small-btn',
          attrs: { type: 'button' },
          dataset: { action: 'cancel-edit' }
        }, [el('span', { text: '取消' })]),
        el('button', {
          className: 'fn-small-btn is-primary',
          attrs: { type: 'button' },
          dataset: { action: 'save-edit', id: note.id }
        }, [el('span', { text: '保存修改' })])
      ]));
    } else {
      body.appendChild(el('div', { className: 'fn-note-text', text: note.text }));
    }
    card.appendChild(body);

    const foot = el('div', { className: 'fn-note-foot' });
    if (linkedHighlight) {
      const linked = el('span', { className: 'fn-note-linked' });
      linked.append(
        el('span', { className: `fn-mini-dot fn-dot-${linkedHighlight.color}`, attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: '关联高亮' })
      );
      foot.appendChild(linked);
    } else {
      foot.appendChild(el('span', { className: 'fn-note-hint', text: '钉在网页元素上' }));
    }
    if (state.editingNoteId !== note.id) {
      foot.dataset.action = 'edit-note';
      foot.dataset.id = note.id;
      foot.style.cursor = 'pointer';
      foot.appendChild(el('span', { className: 'fn-note-hint', text: '点此编辑' }));
    }
    card.appendChild(foot);

    if (state.editingNoteId !== note.id) {
      const resizer = el('button', {
        className: 'fn-note-resizer',
        attrs: {
          type: 'button',
          title: '拖动缩放便签；双击恢复默认大小',
          'aria-label': '拖动缩放便签'
        }
      });
      card.appendChild(resizer);
    }
    return card;
  }

  function iconMiniButton(label, iconName, action, id, danger) {
    const attrs = { type: 'button', 'aria-label': label, title: label };
    const button = el('button', {
      className: `fn-card-icon${danger ? ' is-danger' : ''}`,
      attrs
    }, [makeIcon(iconName, 13)]);
    button.dataset.action = action;
    button.dataset.id = id;
    return button;
  }

  function getLinkedHighlight(note) {
    if (!note || !note.highlightId || !state.page) return null;
    return (state.page.highlights || []).find((item) => item.id === note.highlightId) || null;
  }

  function buildComposerWrap() {
    if (!state.composer) return null;
    const composer = state.composer;
    const wrap = el('div', {
      className: 'fn-note-wrap',
      attrs: { 'data-kind': 'composer', role: 'region', 'aria-label': '新建便签' }
    });
    wrap.style.zIndex = '1000';
    const dot = el('span', { className: 'fn-anchor-dot', attrs: { 'aria-hidden': 'true' } });
    const card = el('div', { className: 'fn-composer' });
    const head = el('div', { className: 'fn-composer-head' });
    head.append(
      el('span', { className: 'fn-composer-title', text: '新便签' }),
      el('span', { className: 'fn-composer-anchor', text: composer.anchor && composer.anchor.tag ? `钉在 <${composer.anchor.tag}>` : '钉在当前网页' }),
      el('button', {
        className: 'fn-composer-close',
        attrs: { type: 'button', 'aria-label': '取消这条便签', title: '取消' },
        dataset: { action: 'cancel-composer' }
      }, [makeIcon('close', 13)])
    );
    card.appendChild(head);
    if (composer.quote) {
      card.appendChild(el('div', { className: 'fn-composer-quote', text: composer.quote }));
    }
    const editor = el('textarea', {
      className: 'fn-composer-editor',
      attrs: {
        'aria-label': '新便签内容',
        placeholder: '在这里写下想法… 可以直接贴在网页任意位置',
        maxlength: String(C.NOTE_MAX_LENGTH)
      }
    });
    editor.value = composer.text || '';
    card.appendChild(editor);
    refs.composerEditor = editor;
    refs.composerState = el('span', {
      className: 'fn-composer-state',
      text: composer.restored ? '已恢复上次未保存的便签' : '草稿会自动暂存'
    });
    refs.composerCharCount = el('span', { className: 'fn-char-count', text: `0/${C.NOTE_MAX_LENGTH}` });
    refs.composerSaveButton = el('button', {
      className: 'fn-btn-primary',
      attrs: { type: 'button' },
      dataset: { action: 'save-note' }
    }, [makeIcon('check', 12), el('span', { text: '贴上去' })]);
    refs.composerSaveButton.disabled = !composer.text.trim();
    const foot = el('div', { className: 'fn-composer-foot' }, [
      refs.composerState,
      refs.composerCharCount,
      el('div', { className: 'fn-composer-actions' }, [
        el('button', {
          className: 'fn-btn-quiet',
          attrs: { type: 'button' },
          dataset: { action: 'cancel-composer' }
        }, [el('span', { text: '取消' })]),
        refs.composerSaveButton
      ])
    ]);
    card.appendChild(foot);
    wrap.append(dot, card);
    return wrap;
  }

  function groupPageNotes() {
    const groups = new Map();
    const notes = state.page && Array.isArray(state.page.notes) ? state.page.notes : [];
    for (const note of notes) {
      const key = note.anchor && note.anchor.path ? note.anchor.path : `fallback:${note.id}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(note);
    }
    return groups;
  }

  function buildElementTint(group, primary) {
    const linked = getLinkedHighlight(primary);
    const tint = el('button', {
      className: `fn-element-tint${group.some((note) => note.id === state.selectedNoteId) ? ' is-active' : ''}${linked ? ` color-${linked.color}` : ''}`,
      attrs: {
        type: 'button',
        title: group.length > 1 ? `${group.length} 条便签 · 点击展开/隐藏` : '点击展开/隐藏便签',
        'aria-label': group.length > 1 ? `${group.length} 条便签，点击展开或隐藏` : '点击展开或隐藏便签'
      },
      dataset: { action: 'toggle-tint', id: primary.id }
    });
    if (group.length > 1) {
      tint.appendChild(el('span', {
        className: 'fn-tint-count',
        text: String(group.length),
        attrs: { 'aria-hidden': 'true' }
      }));
    }
    return tint;
  }

  function buildDraftTint(anchor) {
    const tint = el('div', {
      className: 'fn-element-tint is-draft',
      attrs: { 'aria-hidden': 'true' }
    });
    tint.dataset.draft = 'true';
    tint._anchor = anchor;
    return tint;
  }

  function anchorElement(anchor) {
    if (!anchor || !anchor.path) return null;
    try {
      const node = evaluateXPath(anchor.path);
      return node && node.isConnected ? node : null;
    } catch (error) {
      return null;
    }
  }

  function intersectRect(a, b) {
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);
    if (right - left < 2 || bottom - top < 2) return null;
    return { left, top, right, bottom };
  }

  function visibleAnchorRect(anchor) {
    const element = anchorElement(anchor);
    if (!element) {
      const point = resolveAnchorPoint(anchor);
      return {
        left: Math.max(0, point.x - 70),
        top: Math.max(0, point.y - 24),
        width: 160,
        height: 54
      };
    }
    const viewportRect = element.getBoundingClientRect();
    let clipped = {
      left: viewportRect.left,
      top: viewportRect.top,
      right: viewportRect.right,
      bottom: viewportRect.bottom
    };
    if (viewportRect.width < 2 || viewportRect.height < 2) return null;
    for (const container of state.scrollTargets.keys()) {
      if (!container.contains(element)) continue;
      const bounds = container.getBoundingClientRect();
      clipped = intersectRect(clipped, {
        left: bounds.left,
        top: bounds.top,
        right: bounds.right,
        bottom: bounds.bottom
      });
      if (!clipped) return null;
    }
    return {
      left: clipped.left + window.scrollX,
      top: clipped.top + window.scrollY,
      width: clipped.right - clipped.left,
      height: clipped.bottom - clipped.top
    };
  }

  function positionOneTint(tint, anchor) {
    const rect = visibleAnchorRect(anchor);
    if (!rect) {
      tint.hidden = true;
      return;
    }
    tint.hidden = false;
    tint.style.left = `${Math.round(rect.left)}px`;
    tint.style.top = `${Math.round(rect.top)}px`;
    tint.style.width = `${Math.round(rect.width)}px`;
    tint.style.height = `${Math.round(rect.height)}px`;
  }

  function positionElementTints() {
    if (!notesCanvas || !state.page) return;
    for (const tint of notesCanvas.querySelectorAll('.fn-element-tint')) {
      if (tint.dataset.draft === 'true') {
        positionOneTint(tint, tint._anchor);
        continue;
      }
      const note = state.page.notes.find((item) => item.id === tint.dataset.id);
      if (!note) continue;
      positionOneTint(tint, note.anchor);
    }
  }

  function renderOverlay() {
    if (!notesCanvas || !state.layerOpen) return;
    updatePageBounds();
    ensureScrollTracking();
    notesCanvas.replaceChildren();
    const groups = groupPageNotes();
    for (const group of groups.values()) {
      notesCanvas.appendChild(buildElementTint(group, group[0]));
    }
    if (state.composer) notesCanvas.appendChild(buildDraftTint(state.composer.anchor));
    positionElementTints();
    updateComposerChrome();
    if (state.indexOpen) renderIndex();
    updateChrome();
  }

  function positionAllWraps() {
    if (!notesCanvas) return;
    const pageWidth = state.docWidth || (document.documentElement.clientWidth || window.innerWidth);
    const pageHeight = state.docHeight || (document.documentElement.clientHeight || window.innerHeight);
    const wraps = notesCanvas.querySelectorAll('.fn-note-wrap');
    for (const wrap of wraps) {
      let anchor = null;
      let floating = null;
      let note = null;
      if (wrap.dataset.kind === 'composer') {
        if (!state.composer) continue;
        anchor = state.composer.anchor;
        floating = wrap.querySelector('.fn-composer');
      } else {
        note = state.page && state.page.notes.find((item) => item.id === wrap.dataset.noteId);
        if (!note) continue;
        anchor = note.anchor;
        floating = wrap.querySelector('.fn-note-card');
      }
      if (!anchor) continue;
      const point = resolveAnchorPoint(anchor);
      wrap.style.left = `${Math.max(0, point.x)}px`;
      wrap.style.top = `${Math.max(0, point.y)}px`;
      wrap.style.visibility = isAnchorInsideScrollports(anchor, point) ? '' : 'hidden';
      wrap.classList.remove('is-left', 'is-up');
      const customOffset = Boolean(note) && hasCustomOffset(note);
      if (note) wrap.dataset.customOffset = customOffset ? 'true' : 'false';
      if (floating) {
        if (customOffset) {
          floating.style.left = `${note.offsetX}px`;
          floating.style.top = `${note.offsetY}px`;
        } else if (note) {
          floating.style.left = '';
          floating.style.top = '';
        }
      }
      if (note && note.collapsed) {
        wrap.dataset.customOffset = 'false';
        const line = wrap.querySelector('.fn-note-leader');
        if (line) {
          line.style.width = '0px';
          line.style.opacity = '0';
        }
        continue;
      }
      if (!customOffset) {
        const floatingWidth = floating ? floating.offsetWidth : 292;
        const floatingHeight = floating ? floating.offsetHeight : 90;
        if (point.x + NOTE_CARD_GAP + floatingWidth > pageWidth - 8) {
          wrap.classList.add('is-left');
        }
        if (point.y + floatingHeight + 12 > pageHeight - 8) {
          wrap.classList.add('is-up');
        }
      }
      if (note) updateLeaderLine(wrap);
    }
  }

  function repositionAll() {
    if (!state.layerOpen) return;
    updatePageBounds();
    ensureScrollTracking();
    positionElementTints();
    // 布局重排只更新页面色块，不重建右侧面板；
    // 面板里的输入框必须保持焦点与光标。
  }

  function handlePageScroll(event) {
    if (!state.layerOpen) return;
    const target = event ? event.target : null;
    // 元素色块按元素 rect 定位，窗口滚动也重排一次，兼顾 sticky 与懒加载布局。
    if (!target || target === window || target === document || target === document.documentElement || target === document.body) {
      schedulePageReposition();
      return;
    }
    schedulePageReposition();
  }

  function schedulePageReposition() {
    if (!state.layerOpen || state.repositionFrame) return;
    state.repositionFrame = requestAnimationFrame(() => {
      state.repositionFrame = 0;
      if (!state.layerOpen) return;
      positionElementTints();
    });
  }

  function isScrollableAncestor(element) {
    if (!element || element.nodeType !== 1) return false;
    try {
      const style = getComputedStyle(element);
      const scrollY = /(auto|scroll|overlay)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
      const scrollX = /(auto|scroll|overlay)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
      return scrollY || scrollX;
    } catch (error) {
      return false;
    }
  }

  function trackScrollContainer(element) {
    if (!element || state.scrollTargets.has(element)) return;
    const handler = () => schedulePageReposition();
    element.addEventListener('scroll', handler, { passive: true });
    state.scrollTargets.set(element, handler);
  }

  function isAnchorInsideScrollports(anchor, point) {
    if (!anchor || !anchor.path) return true;
    let element = null;
    try {
      element = evaluateXPath(anchor.path);
    } catch (error) {
      element = null;
    }
    if (!element || !element.isConnected) return true;
    const viewportX = point.x - window.scrollX;
    const viewportY = point.y - window.scrollY;
    let node = element;
    while (node && node !== document.documentElement) {
      if (state.scrollTargets.has(node)) {
        const rect = node.getBoundingClientRect();
        if (viewportX < rect.left - 2 || viewportX > rect.right + 2 || viewportY < rect.top - 2 || viewportY > rect.bottom + 2) {
          return false;
        }
      }
      node = node.parentElement;
    }
    return true;
  }

  function ensureScrollTracking() {
    if (!state.layerOpen) return;
    const anchors = [];
    if (state.page && Array.isArray(state.page.notes)) {
      for (const note of state.page.notes) {
        if (note.anchor) anchors.push(note.anchor);
      }
    }
    if (state.composer && state.composer.anchor) anchors.push(state.composer.anchor);
    for (const anchor of anchors) {
      let element = null;
      if (anchor.path) {
        try {
          element = evaluateXPath(anchor.path);
        } catch (error) {
          element = null;
        }
      }
      if (!element || !element.isConnected) continue;
      let node = element;
      while (node && node !== document.documentElement) {
        if (isScrollableAncestor(node)) trackScrollContainer(node);
        node = node.parentElement;
      }
    }
  }

  function resetScrollTracking() {
    for (const [element, handler] of state.scrollTargets) {
      try {
        element.removeEventListener('scroll', handler);
      } catch (error) {
        /* ignore detached nodes */
      }
    }
    state.scrollTargets.clear();
    if (state.repositionFrame) {
      cancelAnimationFrame(state.repositionFrame);
      state.repositionFrame = 0;
    }
  }

  function focusComposer() {
    const editor = refs.composerEditor && refs.composerEditor.isConnected
      ? refs.composerEditor
      : refs.indexBody && refs.indexBody.querySelector('.fn-panel-textarea');
    if (!editor) return;
    try {
      editor.focus({ preventScroll: true });
    } catch (error) {
      editor.focus();
    }
    updateComposerChrome();
  }

  function updateComposerChrome() {
    if (!state.composer || !refs.composerEditor || !refs.composerEditor.isConnected) return;
    const length = refs.composerEditor.value.length;
    if (refs.composerCharCount) refs.composerCharCount.textContent = `${length}/${C.NOTE_MAX_LENGTH}`;
    if (refs.composerSaveButton) refs.composerSaveButton.disabled = !refs.composerEditor.value.trim() || state.composerSaving;
    if (refs.composerState) {
      refs.composerState.textContent = state.composerStatus || (state.composer.restored ? '已恢复上次未保存的便签' : '草稿会自动暂存');
      refs.composerState.classList.toggle('is-error', /失败/.test(state.composerStatus || ''));
    }
  }

  // ---------------------------------------------------------------
  // 本页索引
  // ---------------------------------------------------------------

  function maxPanelWidthForViewport() {
    if (window.innerWidth <= 760) return 620;
    return Math.max(300, Math.min(620, window.innerWidth - 380));
  }

  function updatePanelLayout() {
    if (!refs.indexPanel || !uiWrapper) return;
    const open = state.layerOpen && state.indexOpen;
    const requested = C.normalizeSettings(state.settings).panelWidth;
    const width = Math.min(requested, maxPanelWidthForViewport());
    refs.indexPanel.hidden = !open;
    refs.indexPanel.style.setProperty('--fn-panel-width', `${width}px`);
    uiWrapper.style.setProperty('--fn-panel-width', open ? `${width}px` : '0px');
    if (refs.indexButton) refs.indexButton.setAttribute('aria-expanded', String(state.indexOpen));
  }

  function openIndex() {
    if (!state.layerOpen) setLayerOpen(true, { persist: true });
    state.indexOpen = true;
    updatePanelLayout();
    renderIndex();
    updateChrome();
    if (state.composer) requestAnimationFrame(() => focusComposer());
  }

  function closeIndex() {
    state.indexOpen = false;
    state.selectedNoteId = null;
    state.editingNoteId = null;
    refs.composerEditor = null;
    refs.noteEditor = null;
    if (refs.indexBody) refs.indexBody.replaceChildren();
    updatePanelLayout();
    if (state.layerOpen) renderOverlay();
    updateChrome();
  }

  function panelSectionTitle(text) {
    return el('div', { className: 'fn-panel-section-title', text });
  }

  function appendComposerPanel(container) {
    const composer = state.composer;
    const section = el('section', { className: 'fn-panel-composer' });
    section.appendChild(el('div', { className: 'fn-panel-section-head' }, [
      el('span', { className: 'fn-panel-card-kicker', text: '新便签' }),
      el('span', {
        className: 'fn-panel-anchor-tag',
        text: `钉在 <${(composer.anchor && composer.anchor.tag) || '网页元素'}>`
      })
    ]));
    if (composer.quote) {
      section.appendChild(el('div', { className: 'fn-panel-quote', text: composer.quote }));
    }
    const editor = el('textarea', {
      className: 'fn-panel-textarea',
      attrs: {
        'aria-label': '新便签内容',
        maxlength: String(C.NOTE_MAX_LENGTH),
        placeholder: '写下读到这里时的想法…'
      }
    });
    editor.value = composer.text || '';
    refs.composerEditor = editor;
    section.appendChild(editor);
    refs.composerState = el('span', { className: 'fn-panel-state' });
    refs.composerCharCount = el('span', { className: 'fn-panel-count' });
    section.appendChild(el('div', { className: 'fn-panel-editor-meta' }, [
      refs.composerState,
      refs.composerCharCount
    ]));
    refs.composerSaveButton = el('button', {
      className: 'fn-panel-btn is-primary',
      attrs: { type: 'button' },
      dataset: { action: 'save-note' }
    }, [el('span', { text: '贴上去' })]);
    section.appendChild(el('div', { className: 'fn-panel-editor-actions' }, [
      el('button', {
        className: 'fn-panel-btn',
        attrs: { type: 'button' },
        dataset: { action: 'cancel-composer' }
      }, [el('span', { text: '取消' })]),
      refs.composerSaveButton
    ]));
    container.appendChild(section);
    updateComposerChrome();
  }

  function appendSelectedNote(container, note) {
    const highlight = getLinkedHighlight(note);
    const section = el('section', { className: 'fn-panel-selected' });
    section.appendChild(el('div', { className: 'fn-panel-section-head' }, [
      el('span', { className: `fn-mini-dot fn-dot-${highlight ? highlight.color : 'yellow'}`, attrs: { 'aria-hidden': 'true' } }),
      el('span', { className: 'fn-panel-card-kicker', text: '正在查看' }),
      el('span', { className: 'fn-panel-time', text: friendlyTime(note.createdAt) })
    ]));
    if (note.quote) section.appendChild(el('div', { className: 'fn-panel-quote', text: note.quote }));
    if (state.editingNoteId === note.id) {
      const editor = el('textarea', {
        className: 'fn-panel-textarea',
        attrs: { 'aria-label': '编辑便签内容', maxlength: String(C.NOTE_MAX_LENGTH) }
      });
      editor.value = note.text;
      refs.noteEditor = editor;
      section.appendChild(editor);
      section.appendChild(el('div', { className: 'fn-panel-editor-actions' }, [
        el('button', {
          className: 'fn-panel-btn',
          attrs: { type: 'button' },
          dataset: { action: 'panel-cancel-edit' }
        }, [el('span', { text: '取消' })]),
        el('button', {
          className: 'fn-panel-btn is-primary',
          attrs: { type: 'button' },
          dataset: { action: 'panel-save-edit', id: note.id }
        }, [el('span', { text: '保存修改' })])
      ]));
    } else {
      section.appendChild(el('div', { className: 'fn-panel-note-text', text: note.text }));
      section.appendChild(el('div', { className: 'fn-panel-anchor-line' }, [
        el('span', { text: `锚点：<${(note.anchor && note.anchor.tag) || '网页元素'}>` }),
        note.quote ? el('span', { text: '含高亮原文' }) : el('span', { text: '本地保存' })
      ]));
      section.appendChild(el('div', { className: 'fn-panel-note-actions' }, [
        el('button', {
          className: 'fn-panel-btn',
          attrs: { type: 'button' },
          dataset: { action: 'panel-edit-note', id: note.id }
        }, [makeIcon('edit', 12), el('span', { text: '编辑' })]),
        el('button', {
          className: 'fn-panel-btn',
          attrs: { type: 'button' },
          dataset: { action: 'panel-locate-note', id: note.id }
        }, [makeIcon('locate', 12), el('span', { text: '定位' })]),
        el('button', {
          className: 'fn-panel-btn',
          attrs: { type: 'button' },
          dataset: { action: 'panel-copy-note', id: note.id }
        }, [makeIcon('copy', 12), el('span', { text: '复制' })]),
        el('button', {
          className: 'fn-panel-btn is-danger',
          attrs: { type: 'button' },
          dataset: { action: 'panel-delete-note', id: note.id }
        }, [makeIcon('trash', 12), el('span', { text: '删除' })])
      ]));
    }
    container.appendChild(section);
  }

  function appendNotesList(container) {
    if (!state.page || !state.page.notes.length) return;
    const section = el('section', { className: 'fn-panel-list-section' });
    section.appendChild(panelSectionTitle(`本页便签 · ${state.page.notes.length}`));
    for (const note of state.page.notes) {
      const highlight = getLinkedHighlight(note);
      const color = highlight ? highlight.color : 'yellow';
      const row = el('button', {
        className: `fn-panel-note-row${note.id === state.selectedNoteId ? ' is-selected' : ''}`,
        attrs: {
          type: 'button',
          'aria-pressed': String(note.id === state.selectedNoteId),
          title: note.id === state.selectedNoteId ? '再次点击收起这条便签' : '展开这条便签'
        },
        dataset: { action: 'panel-select-note', id: note.id }
      }, [
        el('span', { className: `fn-mini-dot fn-dot-${color}`, attrs: { 'aria-hidden': 'true' } }),
        el('span', { className: 'fn-panel-row-copy' }, [
          el('span', { className: 'fn-panel-row-text', text: note.text }),
          el('span', { className: 'fn-panel-row-meta', text: `${friendlyTime(note.createdAt)} · <${(note.anchor && note.anchor.tag) || '网页元素'}>` })
        ]),
        el('span', { className: 'fn-panel-row-state', text: note.id === state.selectedNoteId ? '收起' : '展开' })
      ]);
      section.appendChild(row);
    }
    container.appendChild(section);
  }

  function appendHighlightsList(container) {
    if (!state.page || !state.page.highlights.length) return;
    const section = el('section', { className: 'fn-panel-list-section' });
    section.appendChild(panelSectionTitle(`本页高亮 · ${state.page.highlights.length}`));
    for (const highlight of state.page.highlights) {
      const row = el('div', {
        className: 'fn-panel-highlight-row',
        dataset: { id: highlight.id }
      }, [
        el('span', { className: `fn-mini-dot fn-dot-${highlight.color}`, attrs: { 'aria-hidden': 'true' } }),
        el('button', {
          className: 'fn-panel-row-copy',
          attrs: { type: 'button', title: '定位这处高亮' },
          dataset: { action: 'panel-locate-highlight', id: highlight.id }
        }, [
          el('span', { className: 'fn-panel-row-text', text: highlight.quote }),
          el('span', { className: 'fn-panel-row-meta', text: `${friendlyTime(highlight.createdAt)}${highlight.noteId ? ' · 已关联便签' : ''}` })
        ]),
        el('div', { className: 'fn-panel-row-actions' }, [
          iconMiniButton('定位高亮', 'locate', 'panel-locate-highlight', highlight.id),
          iconMiniButton('删除高亮', 'trash', 'panel-delete-highlight', highlight.id, true)
        ])
      ]);
      section.appendChild(row);
    }
    container.appendChild(section);
  }

  function renderIndex() {
    if (!refs.indexBody || !state.indexOpen) return;
    // 输入中的 textarea 不能被重建：草稿自动保存、布局观察器和跨标签页
    // storage 事件都可能触发面板刷新，重建会直接丢掉焦点、光标和 IME 组合串。
    const activeEditor = refs.composerEditor || refs.noteEditor;
    if (activeEditor && activeEditor.isConnected
      && uiShadow && uiShadow.activeElement === activeEditor
      && (state.composer || state.editingNoteId)) {
      return;
    }
    const scrollTop = refs.indexBody.scrollTop;
    if (state.selectedNoteId || state.editingNoteId) {
      const selectedExists = state.page && state.page.notes.some((note) => note.id === state.selectedNoteId);
      if (!selectedExists) {
        state.selectedNoteId = null;
        state.editingNoteId = null;
      }
    }
    refs.indexBody.replaceChildren();
    refs.composerEditor = null;
    refs.noteEditor = null;
    const stats = pageStats();
    refs.indexSub.textContent = `${stats.notes} 便签 · ${stats.highlights} 高亮`;
    if (state.composer) appendComposerPanel(refs.indexBody);
    const selected = state.page && state.selectedNoteId
      ? state.page.notes.find((note) => note.id === state.selectedNoteId)
      : null;
    if (selected) appendSelectedNote(refs.indexBody, selected);
    appendNotesList(refs.indexBody);
    appendHighlightsList(refs.indexBody);
    if (!state.composer && !selected && !stats.notes && !stats.highlights) {
      refs.indexBody.appendChild(el('div', { className: 'fn-panel-empty' }, [
        el('div', { className: 'fn-panel-empty-mark', text: '“' }),
        el('p', { text: '这一页还没有批注。点“贴便签”，再点网页上的任意元素。' }),
        el('button', {
          className: 'fn-panel-btn is-primary',
          attrs: { type: 'button' },
          dataset: { action: 'start-placing' }
        }, [el('span', { text: '贴第一张便签' })])
      ]));
    }
    refs.indexBody.scrollTop = scrollTop;
  }

  function selectNote(noteId, options) {
    const opts = options || {};
    if (!state.page) return;
    if (state.composer) {
      state.indexOpen = true;
      updatePanelLayout();
      renderIndex();
      updateChrome();
      showToast('先保存或取消当前新便签');
      requestAnimationFrame(() => focusComposer());
      return;
    }
    const note = state.page.notes.find((item) => item.id === noteId);
    if (!note) return;
    if (state.selectedNoteId === noteId && opts.toggle) {
      state.selectedNoteId = null;
      state.editingNoteId = null;
      renderOverlay();
      renderIndex();
      updateChrome();
      return;
    }
    state.selectedNoteId = noteId;
    state.editingNoteId = null;
    state.indexOpen = true;
    updatePanelLayout();
    renderOverlay();
    renderIndex();
    updateChrome();
    requestAnimationFrame(() => {
      const detail = refs.indexBody && refs.indexBody.querySelector('.fn-panel-selected');
      if (detail) detail.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  function locateNote(noteId) {
    if (!noteId) return;
    if (!state.layerOpen) setLayerOpen(true, { persist: true });
    const note = state.page && state.page.notes.find((item) => item.id === noteId);
    if (!note) {
      showToast('这条便签暂时不在页面上', { error: true });
      return;
    }
    selectNote(noteId);
    const element = anchorElement(note.anchor);
    if (element) {
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else {
      const point = resolveAnchorPoint(note.anchor);
      window.scrollTo({ top: Math.max(0, point.y - window.innerHeight / 2), behavior: 'smooth' });
    }
  }

  // ---------------------------------------------------------------
  // 放置便签模式
  // ---------------------------------------------------------------

  function setPlacing(placing) {
    if (placing) {
      if (state.composer) {
        showToast('先保存或取消当前便签，再贴下一张');
        focusComposer();
        return false;
      }
      if (!state.layerOpen) setLayerOpen(true, { persist: true });
      state.placing = true;
      hideSelectionToolbar();
      closeIndex();
      pageWrapper.dataset.placing = 'true';
      uiWrapper.dataset.placing = 'true';
      updatePageBounds();
      updateChrome();
      return true;
    }
    state.placing = false;
    if (pageWrapper) pageWrapper.dataset.placing = 'false';
    if (uiWrapper) uiWrapper.dataset.placing = 'false';
    if (refs.anchorHover) refs.anchorHover.classList.remove('is-visible');
    updateChrome();
    return false;
  }

  function handlePlacementClick(event) {
    if (!state.placing) return;
    event.preventDefault();
    event.stopPropagation();
    const anchor = anchorFromPoint(event.clientX, event.clientY);
    setPlacing(false);
    openComposer(anchor);
  }

  function handlePlacementMove(event) {
    if (!state.placing || !refs.anchorHover) return;
    if (state.hoverRaf) cancelAnimationFrame(state.hoverRaf);
    const x = event.clientX;
    const y = event.clientY;
    state.hoverRaf = requestAnimationFrame(() => {
      state.hoverRaf = null;
      if (!state.placing) return;
      const element = pageElementFromPoint(x, y);
      if (!element) return;
      const rect = element.getBoundingClientRect();
      refs.anchorHover.style.left = `${Math.max(0, rect.left)}px`;
      refs.anchorHover.style.top = `${Math.max(0, rect.top)}px`;
      refs.anchorHover.style.width = `${Math.max(4, rect.width)}px`;
      refs.anchorHover.style.height = `${Math.max(4, rect.height)}px`;
      refs.anchorHover.classList.add('is-visible');
    });
  }

  // ---------------------------------------------------------------
  // 便签编辑器（新建）
  // ---------------------------------------------------------------

  function openComposer(anchor, options) {
    if (!anchor) {
      showToast('没有找到可放置的位置，请重试', { error: true });
      return;
    }
    const opts = options || {};
    state.composer = {
      text: opts.text || '',
      quote: opts.quote || '',
      highlightId: opts.highlightId || null,
      anchor,
      restored: false
    };
    state.composerDirty = false;
    state.composerRevision = 0;
    state.composerSaving = false;
    state.composerStatus = opts.status || '';
    state.editingNoteId = null;
    state.selectedNoteId = null;
    state.indexOpen = true;
    setPlacing(false);
    hideSelectionToolbar();
    updatePanelLayout();
    renderOverlay();
    renderIndex();
    updateChrome();
    requestAnimationFrame(() => focusComposer());
  }

  function handlePageInput(event) {
    event.stopPropagation();
    const target = event.target;
    if (target && target.classList && target.classList.contains('fn-inline-edit')) {
      updateInlineEditState(target);
    }
  }

  function handleUiInput(event) {
    if (event.target === refs.composerEditor) {
      handleComposerInput();
    }
  }

  function updateInlineEditState() {
    /* 预留：内联编辑目前只在点击保存时校验 */
  }

  function handleComposerInput() {
    if (!state.composer) return;
    state.composer.text = refs.composerEditor ? refs.composerEditor.value : state.composer.text;
    state.composerDirty = true;
    state.composerRevision += 1;
    state.composerStatus = '草稿待暂存';
    updateComposerChrome();
    scheduleComposerDraftSave();
  }

  function scheduleComposerDraftSave() {
    cancelComposerTimer();
    state.composerTimer = setTimeout(() => {
      state.composerTimer = null;
      saveComposerDraftNow({ silent: false });
    }, 650);
  }

  function cancelComposerTimer() {
    if (state.composerTimer) {
      clearTimeout(state.composerTimer);
      state.composerTimer = null;
    }
  }

  async function saveComposerDraftNow(options) {
    const opts = options || {};
    if (!state.composer || !state.currentKey || state.pageLoading) return;
    const composer = state.composer;
    const keyAtSend = state.currentKey;
    const textAtSend = refs.composerEditor && refs.composerEditor.isConnected
      ? refs.composerEditor.value
      : composer.text;
    const revisionAtSend = state.composerRevision;
    cancelComposerTimer();
    const titleAtSend = document.title || state.currentTitle;
    const draft = textAtSend.trim()
      ? {
          text: textAtSend,
          quote: composer.quote || '',
          highlightId: composer.highlightId || null,
          anchor: composer.anchor
        }
      : null;
    if (!draft) {
      state.composerStatus = '空白便签暂不保存';
      updateComposerChrome();
      sendToBackground('SAVE_COMPOSER_DRAFT', { url: keyAtSend, title: titleAtSend, draft: null }).catch(() => undefined);
      return;
    }
    state.composerSaving = true;
    state.composerStatus = '正在暂存草稿…';
    updateComposerChrome();
    const response = await sendToBackground('SAVE_COMPOSER_DRAFT', {
      url: keyAtSend,
      title: titleAtSend,
      draft
    });
    state.composerSaving = false;
    if (state.currentKey !== keyAtSend) return;
    if (!response || !response.ok) {
      state.composerStatus = '草稿暂存失败';
      updateComposerChrome();
      if (!opts.silent) showToast((response && response.error) || '草稿暂存失败', { error: true });
      return;
    }
    if (state.composer) {
      state.composerDirty = revisionAtSend !== state.composerRevision;
      state.composerStatus = state.composerDirty ? '草稿待暂存' : '草稿已暂存';
      updateComposerChrome();
      if (state.composerDirty) scheduleComposerDraftSave();
    }
  }

  function saveComposerSnapshot() {
    if (!state.composer || !state.currentKey) return;
    cancelComposerTimer();
    const text = state.composer.text || '';
    const draft = text.trim()
      ? {
          text,
          quote: state.composer.quote || '',
          highlightId: state.composer.highlightId || null,
          anchor: state.composer.anchor
        }
      : null;
    sendToBackground('SAVE_COMPOSER_DRAFT', {
      url: state.currentKey,
      title: document.title || state.currentTitle,
      draft
    }).catch(() => undefined);
  }

  async function saveNewNote() {
    if (!state.composer || state.composerSaving || state.pageLoading) return;
    const composer = state.composer;
    const text = refs.composerEditor && refs.composerEditor.isConnected
      ? refs.composerEditor.value.trim()
      : (composer.text || '').trim();
    if (!text) {
      showToast('先写一点内容再贴上去');
      focusComposer();
      return;
    }
    const keyAtSend = state.currentKey;
    cancelComposerTimer();
    state.composerSaving = true;
    state.composerStatus = '正在保存…';
    if (refs.composerSaveButton) {
      refs.composerSaveButton.disabled = true;
      refs.composerSaveButton.querySelector('span').textContent = '保存中…';
    }
    const response = await sendToBackground('ADD_NOTE', {
      url: location.href,
      title: document.title || state.currentTitle,
      text,
      quote: composer.quote || '',
      highlightId: composer.highlightId || null,
      anchor: composer.anchor
    });
    state.composerSaving = false;
    if (refs.composerSaveButton) {
      refs.composerSaveButton.querySelector('span').textContent = '贴上去';
    }
    if (!response || !response.ok) {
      state.composerStatus = '保存失败';
      updateComposerChrome();
      if (refs.composerSaveButton) refs.composerSaveButton.disabled = false;
      showToast((response && response.error) || '便签保存失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    state.composer = null;
    state.composerDirty = false;
    state.composerStatus = '';
    state.selectedNoteId = response.note ? response.note.id : null;
    state.indexOpen = true;
    updatePanelLayout();
    renderOverlay();
    renderIndex();
    rebuildHighlights();
    updateChrome();
    showToast(response.note && response.note.highlightId ? '已贴好，便签已经关联这处高亮' : '便签已贴到网页上');
  }

  async function cancelComposer() {
    if (!state.composer) return;
    const text = (state.composer.text || '').trim();
    if (text) {
      const confirmed = await openConfirm({
        title: '放弃这条未保存的便签？',
        message: '如果这段文字来自网页高亮，高亮标记会保留，只丢弃尚未贴上的便签内容。',
        confirmText: '放弃便签'
      });
      if (!confirmed) return;
    }
    cancelComposerTimer();
    const key = state.currentKey;
    const hadHighlight = state.composer.highlightId;
    sendToBackground('SAVE_COMPOSER_DRAFT', {
      url: key,
      title: document.title || state.currentTitle,
      draft: null
    }).catch(() => undefined);
    state.composer = null;
    state.composerDirty = false;
    state.composerStatus = '';
    renderOverlay();
    renderIndex();
    updateChrome();
    if (hadHighlight) showToast('便签已取消，高亮保留在网页上');
  }

  // ---------------------------------------------------------------
  // 便签动作
  // ---------------------------------------------------------------

  function renderIndexIfOpen() {
    if (state.indexOpen) renderIndex();
  }

  async function saveEditedNote(noteId) {
    if (!noteId) return;
    const editor = refs.noteEditor && refs.noteEditor.isConnected ? refs.noteEditor : null;
    if (!editor) return;
    const text = editor.value.trim();
    if (!text) {
      showToast('便签内容不能为空');
      editor.focus();
      return;
    }
    const button = refs.indexBody && refs.indexBody.querySelector('[data-action="panel-save-edit"]');
    if (button) {
      button.disabled = true;
      button.querySelector('span').textContent = '保存中…';
    }
    const keyAtSend = state.currentKey;
    const response = await sendToBackground('UPDATE_NOTE', {
      url: location.href,
      title: document.title || state.currentTitle,
      noteId,
      text
    });
    if (!response || !response.ok) {
      if (button) {
        button.disabled = false;
        button.querySelector('span').textContent = '保存修改';
      }
      showToast((response && response.error) || '修改保存失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    state.editingNoteId = null;
    state.selectedNoteId = noteId;
    renderOverlay();
    renderIndex();
    rebuildHighlights();
    updateChrome();
    showToast('便签修改已保存');
  }

  async function deleteNote(noteId) {
    if (!noteId) return;
    const confirmed = await openConfirm({
      title: '删除这张便签？',
      message: '删除后无法恢复。由它关联的网页高亮会保留，可以单独在高亮列表中删除。',
      confirmText: '删除便签'
    });
    if (!confirmed) return;
    const keyAtSend = state.currentKey;
    const response = await sendToBackground('DELETE_NOTE', {
      url: location.href,
      noteId
    });
    if (!response || !response.ok) {
      showToast((response && response.error) || '删除失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    if (state.editingNoteId === noteId) state.editingNoteId = null;
    if (state.selectedNoteId === noteId) state.selectedNoteId = null;
    renderOverlay();
    renderIndex();
    rebuildHighlights();
    updateChrome();
    showToast('便签已删除');
  }

  async function removeSelectionHighlights() {
    const selectionState = state.selection;
    const ids = selectionState && Array.isArray(selectionState.highlightIds)
      ? selectionState.highlightIds.slice()
      : [];
    if (!ids.length) return;
    hideSelectionToolbar();
    if (window.getSelection) window.getSelection().removeAllRanges();
    const keyAtSend = state.currentKey;
    let lastPage = null;
    for (const highlightId of ids) {
      const response = await sendToBackground('DELETE_HIGHLIGHT', {
        url: location.href,
        highlightId
      });
      if (keyAtSend !== state.currentKey) return;
      if (!response || !response.ok) {
        if (lastPage) {
          state.page = lastPage;
          state.lastPageSignature = pageSignature(state.page);
          rebuildHighlights();
          renderOverlay();
          updateChrome();
          renderIndexIfOpen();
        }
        showToast((response && response.error) || '取消高亮失败', { error: true });
        return;
      }
      lastPage = response.page;
      if (state.composer && state.composer.highlightId === highlightId) state.composer.highlightId = null;
    }
    state.page = lastPage;
    state.lastPageSignature = pageSignature(state.page);
    rebuildHighlights();
    renderOverlay();
    updateChrome();
    renderIndexIfOpen();
    showToast(ids.length > 1 ? `已取消 ${ids.length} 处高亮` : '网页高亮已取消');
  }

  async function deleteHighlight(highlightId) {
    if (!highlightId) return;
    const confirmed = await openConfirm({
      title: '删除这处网页高亮？',
      message: '网页上的颜色标记会移除；已经写下的便签会保留，只是不再与这段文字关联。',
      confirmText: '删除高亮'
    });
    if (!confirmed) return;
    const keyAtSend = state.currentKey;
    const response = await sendToBackground('DELETE_HIGHLIGHT', {
      url: location.href,
      highlightId
    });
    if (!response || !response.ok) {
      showToast((response && response.error) || '删除失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    if (state.composer && state.composer.highlightId === highlightId) state.composer.highlightId = null;
    rebuildHighlights();
    renderOverlay();
    updateChrome();
    renderIndexIfOpen();
    showToast('网页高亮已删除');
  }

  // ---------------------------------------------------------------
  // 事件处理
  // ---------------------------------------------------------------

  function handleUiKeydown(event) {
    event.stopPropagation();
    // Esc / Enter 在中文输入法组合期间属于候选词操作，不能关闭面板或保存。
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      if (state.composer) {
        event.preventDefault();
        cancelComposer();
      } else if (state.editingNoteId) {
        event.preventDefault();
        state.editingNoteId = null;
        renderIndex();
      } else if (state.indexOpen) {
        event.preventDefault();
        closeIndex();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      if (event.target === refs.composerEditor) {
        event.preventDefault();
        saveNewNote();
      } else if (event.target === refs.noteEditor) {
        event.preventDefault();
        saveEditedNote(state.selectedNoteId);
      }
    }
  }

  function setPanelWidth(width, options) {
    const opts = options || {};
    const next = Math.max(300, Math.min(maxPanelWidthForViewport(), Math.round(width)));
    state.settings.panelWidth = next;
    updatePanelLayout();
    if (opts.persist) {
      sendToBackground('SET_SETTINGS', { patch: { panelWidth: next } }).then((response) => {
        if (response && !response.ok) showToast('面板宽度未能保存', { error: true });
      });
    }
  }

  function startPanelResize(event) {
    if (!state.indexOpen || event.button !== 0) return;
    if (window.innerWidth <= 760) return;
    event.preventDefault();
    event.stopPropagation();
    state.panelResizing = true;
    state.panelResizePointerId = event.pointerId;
    state.panelResizeStartX = event.clientX;
    state.panelResizeStartWidth = refs.indexPanel.getBoundingClientRect().width;
    refs.indexPanel.classList.add('is-resizing');
  }

  function handlePanelResizeMove(event) {
    if (!state.panelResizing || event.pointerId !== state.panelResizePointerId) return;
    event.preventDefault();
    const delta = state.panelResizeStartX - event.clientX;
    setPanelWidth(state.panelResizeStartWidth + delta);
  }

  function endPanelResize(event) {
    if (!state.panelResizing) return;
    if (event && event.pointerId !== state.panelResizePointerId) return;
    state.panelResizing = false;
    state.panelResizePointerId = null;
    if (refs.indexPanel) refs.indexPanel.classList.remove('is-resizing');
    sendToBackground('SET_SETTINGS', { patch: { panelWidth: state.settings.panelWidth } }).then((response) => {
      if (response && !response.ok) showToast('面板宽度未能保存', { error: true });
    });
  }

  function handlePanelResizerKeydown(event) {
    if (!state.indexOpen) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === 'ArrowLeft' ? 24 : -24;
      setPanelWidth(state.settings.panelWidth + step, { persist: true });
    }
  }

  function handleUiClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    event.stopPropagation();
    const swatch = target.closest('.fn-selection-toolbar .fn-swatch[data-color]');
    if (swatch) {
      event.preventDefault();
      createHighlightFromSelection(swatch.dataset.color, { withNote: false });
      return;
    }
    if (target === refs.modal.backdrop) {
      closeModal(false);
      return;
    }
    const actionTarget = target.closest('[data-action]');
    if (!actionTarget) return;
    event.preventDefault();
    const action = actionTarget.dataset.action;
    const id = actionTarget.dataset.id || '';
    switch (action) {
      case 'open-layer':
        setLayerOpen(true, { persist: true });
        break;
      case 'collapse-layer':
        setLayerOpen(false, { persist: true });
        break;
      case 'start-placing':
        if (state.placing) setPlacing(false);
        else setPlacing(true);
        break;
      case 'cancel-placing':
        setPlacing(false);
        break;
      case 'toggle-index':
        if (state.indexOpen) closeIndex();
        else {
          if (!state.layerOpen) setLayerOpen(true, { persist: true });
          hideSelectionToolbar();
          openIndex();
        }
        break;
      case 'close-index':
        closeIndex();
        break;
      case 'open-library':
        openLibrary();
        break;
      case 'selection-note':
        createHighlightFromSelection(state.settings.defaultHighlightColor, { withNote: true });
        break;
      case 'selection-unhighlight':
        removeSelectionHighlights();
        break;
      case 'save-note':
        saveNewNote();
        break;
      case 'cancel-composer':
        cancelComposer();
        break;
      case 'panel-select-note':
        selectNote(id, { toggle: true });
        break;
      case 'panel-edit-note':
        state.selectedNoteId = id;
        state.editingNoteId = id;
        renderIndex();
        requestAnimationFrame(() => {
          if (refs.noteEditor) {
            refs.noteEditor.focus();
            refs.noteEditor.setSelectionRange(refs.noteEditor.value.length, refs.noteEditor.value.length);
          }
        });
        break;
      case 'panel-cancel-edit':
        state.editingNoteId = null;
        renderIndex();
        break;
      case 'panel-save-edit':
        saveEditedNote(id);
        break;
      case 'panel-locate-note':
        locateNote(id);
        break;
      case 'panel-copy-note':
        copyNote(id);
        break;
      case 'panel-delete-note':
        deleteNote(id);
        break;
      case 'panel-locate-highlight':
        locateHighlight(id, { fromIndex: true });
        break;
      case 'panel-delete-highlight':
        deleteHighlight(id);
        break;
      case 'index-locate-note':
        locateNote(id);
        break;
      case 'index-delete-note':
        deleteNote(id);
        break;
      case 'index-locate-highlight':
        locateHighlight(id, { fromIndex: true });
        break;
      case 'index-delete-highlight':
        deleteHighlight(id);
        break;
      case 'modal-cancel':
        closeModal(false);
        break;
      case 'modal-confirm':
        closeModal(true);
        break;
      default:
        break;
    }
  }

  function handlePageClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    event.stopPropagation();
    const actionTarget = target.closest('[data-action]');
    if (!actionTarget) return;
    event.preventDefault();
    const action = actionTarget.dataset.action;
    const id = actionTarget.dataset.id || '';
    switch (action) {
      case 'toggle-tint':
        selectNote(id, { toggle: true });
        break;
      case 'save-note':
        saveNewNote();
        break;
      case 'cancel-composer':
        cancelComposer();
        break;
      case 'edit-note': {
        state.editingNoteId = id;
        renderOverlay();
        const editor = notesCanvas.querySelector(`[data-note-id="${cssEscape(id)}"] .fn-inline-edit`);
        if (editor) {
          requestAnimationFrame(() => {
            editor.focus();
            editor.setSelectionRange(editor.value.length, editor.value.length);
          });
        }
        break;
      }
      case 'cancel-edit':
        state.editingNoteId = null;
        renderOverlay();
        break;
      case 'save-edit':
        saveEditedNote(id);
        break;
      case 'delete-note':
        deleteNote(id);
        break;
      case 'copy-note':
        copyNote(id);
        break;
      case 'collapse-note':
        setNoteCollapsed(id, true);
        break;
      case 'expand-note':
        setNoteCollapsed(id, false);
        break;
      case 'locate-highlight':
        locateHighlight(id);
        break;
      default:
        break;
    }
  }

  function handlePagePointerDown(event) {
    event.stopPropagation();
    if (!state.layerOpen || event.button !== 0 || event.isPrimary === false) return;
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const wrap = target.closest('.fn-note-wrap[data-kind="note"]');
    if (!wrap || state.editingNoteId) return;
    if (target.closest('.fn-note-resizer')) {
      const card = wrap.querySelector('.fn-note-card');
      if (!card) return;
      event.preventDefault();
      event.stopPropagation();
      startNoteResize(event, wrap, card);
      return;
    }
    if (target.closest('.fn-note-head') && !target.closest('button') && !target.closest('textarea')) {
      event.preventDefault();
      event.stopPropagation();
      startNoteDrag(event, wrap);
    }
  }

  function handlePageDoubleClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const resizer = target.closest('.fn-note-resizer');
    if (!resizer) return;
    event.preventDefault();
    event.stopPropagation();
    const wrap = resizer.closest('.fn-note-wrap[data-kind="note"]');
    if (!wrap) return;
    resetNoteSize(wrap.dataset.noteId);
  }

  function startNoteDrag(event, wrap) {
    const note = findNote(wrap.dataset.noteId);
    if (!note) return;
    const card = wrap.querySelector('.fn-note-card');
    if (!card) return;
    const startOffsetX = card.offsetLeft;
    const startOffsetY = card.offsetTop;
    if (!Number.isFinite(startOffsetX) || !Number.isFinite(startOffsetY)) return;
    state.draggingNoteId = note.id;
    state.dragPointerId = event.pointerId;
    state.dragStartClientX = event.clientX;
    state.dragStartClientY = event.clientY;
    state.dragStartOffsetX = startOffsetX;
    state.dragStartOffsetY = startOffsetY;
    state.dragMoved = false;
    wrap.classList.add('is-dragging');
    refs.anchorHover.classList.remove('is-visible');
    hideSelectionToolbar();
  }

  function handleNoteGestureMove(event) {
    if (state.draggingNoteId) {
      if (event.pointerId !== state.dragPointerId) return;
      event.preventDefault();
      const dx = event.clientX - state.dragStartClientX;
      const dy = event.clientY - state.dragStartClientY;
      if (Math.abs(dx) + Math.abs(dy) <= 2) return;
      state.dragMoved = true;
      const wrap = notesCanvas.querySelector(`[data-kind="note"][data-note-id="${cssEscape(state.draggingNoteId)}"]`);
      if (!wrap) return;
      const card = wrap.querySelector('.fn-note-card');
      if (!card) return;
      const pageWidth = state.docWidth || document.documentElement.clientWidth;
      const pageHeight = state.docHeight || document.documentElement.scrollHeight;
      const anchorX = parseFloat(wrap.style.left) || 0;
      const anchorY = parseFloat(wrap.style.top) || 0;
      const minX = 4 - anchorX;
      const maxX = Math.max(minX, pageWidth - anchorX - card.offsetWidth - 4);
      const minY = 4 - anchorY;
      const maxY = Math.max(minY, pageHeight - anchorY - card.offsetHeight - 4);
      const nextOffsetX = Math.max(minX, Math.min(maxX, state.dragStartOffsetX + dx));
      const nextOffsetY = Math.max(minY, Math.min(maxY, state.dragStartOffsetY + dy));
      wrap.dataset.customOffset = 'true';
      wrap.classList.remove('is-left', 'is-up');
      card.style.left = `${nextOffsetX}px`;
      card.style.top = `${nextOffsetY}px`;
      updateLeaderLine(wrap);
      return;
    }
    if (state.resizingNoteId) {
      if (event.pointerId !== state.resizePointerId) return;
      event.preventDefault();
      const dx = event.clientX - state.resizeStartClientX;
      const dy = event.clientY - state.resizeStartClientY;
      if (Math.abs(dx) + Math.abs(dy) > 2) state.resizeMoved = true;
      const pageWidth = state.docWidth || document.documentElement.clientWidth;
      const maxWidth = Math.max(C.NOTE_MIN_WIDTH, Math.min(C.NOTE_MAX_WIDTH, pageWidth - 34));
      const width = C.clampInt(state.resizeStartWidth + dx, C.NOTE_MIN_WIDTH, maxWidth, state.resizeStartWidth);
      const height = C.clampInt(state.resizeStartHeight + dy, C.NOTE_MIN_HEIGHT, C.NOTE_MAX_HEIGHT, state.resizeStartHeight);
      state.resizeCurrentWidth = width;
      state.resizeCurrentHeight = height;
      if (state.resizeCard) {
        state.resizeCard.style.width = `${width}px`;
        state.resizeCard.style.height = `${height}px`;
        state.resizeCard.classList.add('has-custom-height');
        updateLeaderLine(state.resizeCard.closest('.fn-note-wrap'));
      }
      return;
    }
  }

  async function handleNoteGestureEnd(event) {
    if (state.draggingNoteId && event.pointerId === state.dragPointerId) {
      const noteId = state.draggingNoteId;
      const moved = state.dragMoved;
      const wrap = notesCanvas.querySelector(`[data-kind="note"][data-note-id="${cssEscape(noteId)}"]`);
      const card = wrap ? wrap.querySelector('.fn-note-card') : null;
      const offsetX = card ? card.offsetLeft : 0;
      const offsetY = card ? card.offsetTop : 0;
      clearDragState(wrap);
      if (!moved || !wrap) return;
      await persistNoteLayout(noteId, { offsetX, offsetY }, { rerender: false });
      positionElementTints();
      return;
    }
    if (state.resizingNoteId && event.pointerId === state.resizePointerId) {
      const noteId = state.resizingNoteId;
      const moved = state.resizeMoved;
      const width = state.resizeCurrentWidth;
      const height = state.resizeCurrentHeight;
      const card = state.resizeCard;
      clearResizeState();
      if (!moved) return;
      await persistNoteLayout(noteId, { width, height }, { rerender: false });
      positionElementTints();
    }
  }

  function handleNoteGestureCancel(event) {
    if (state.draggingNoteId && event.pointerId === state.dragPointerId) {
      const wrap = notesCanvas.querySelector(`[data-kind="note"][data-note-id="${cssEscape(state.draggingNoteId)}"]`);
      clearDragState(wrap);
      renderOverlay();
    }
    if (state.resizingNoteId && event.pointerId === state.resizePointerId) {
      const card = state.resizeCard;
      if (card) {
        card.style.width = `${state.resizeStartWidth}px`;
        card.style.height = `${state.resizeStartHeight}px`;
      }
      clearResizeState();
      renderOverlay();
    }
  }

  function clearDragState(wrap) {
    if (wrap) wrap.classList.remove('is-dragging');
    state.draggingNoteId = null;
    state.dragPointerId = null;
    state.dragMoved = false;
  }

  function clearResizeState() {
    if (state.resizeCard) state.resizeCard.classList.remove('is-resizing');
    state.resizingNoteId = null;
    state.resizePointerId = null;
    state.resizeMoved = false;
    state.resizeCurrentWidth = 0;
    state.resizeCurrentHeight = 0;
    state.resizeCard = null;
  }

  function startNoteResize(event, wrap, card) {
    state.resizingNoteId = wrap.dataset.noteId;
    state.resizePointerId = event.pointerId;
    state.resizeStartClientX = event.clientX;
    state.resizeStartClientY = event.clientY;
    state.resizeStartWidth = card.offsetWidth;
    state.resizeStartHeight = card.offsetHeight;
    state.resizeCurrentWidth = state.resizeStartWidth;
    state.resizeCurrentHeight = state.resizeStartHeight;
    state.resizeMoved = false;
    state.resizeCard = card;
    wrap.classList.add('is-resizing');
    hideSelectionToolbar();
  }

  async function persistNoteLayout(noteId, patch, options) {
    const opts = options || {};
    if (!noteId || !state.currentKey) return false;
    const keyAtSend = state.currentKey;
    state.suppressPageStorage = true;
    const response = await sendToBackground('UPDATE_NOTE', {
      url: location.href,
      noteId,
      ...patch
    });
    state.suppressPageStorage = false;
    if (keyAtSend !== state.currentKey) return false;
    if (!response || !response.ok) {
      showToast((response && response.error) || '便签位置或大小保存失败', { error: true });
      renderOverlay();
      return false;
    }
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    if (opts.rerender) renderOverlay();
    updateChrome();
    renderIndexIfOpen();
    return true;
  }

  async function resetNoteSize(noteId) {
    const note = findNote(noteId);
    if (!note) return;
    if (!Number.isFinite(note.width) && !Number.isFinite(note.height)) {
      showToast('这张便签已经是默认大小');
      return;
    }
    state.suppressPageStorage = true;
    const keyAtSend = state.currentKey;
    const response = await sendToBackground('UPDATE_NOTE', {
      url: location.href,
      noteId,
      width: null,
      height: null
    });
    state.suppressPageStorage = false;
    if (keyAtSend !== state.currentKey) return;
    if (!response || !response.ok) {
      showToast((response && response.error) || '恢复默认大小失败', { error: true });
      return;
    }
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    renderOverlay();
    renderIndexIfOpen();
    updateChrome();
  }

  function findNote(noteId) {
    if (!state.page || !Array.isArray(state.page.notes)) return null;
    return state.page.notes.find((item) => item.id === noteId) || null;
  }

  async function setNoteCollapsed(noteId, collapsed) {
    const note = findNote(noteId);
    if (!note || note.collapsed === collapsed) return;
    const ok = await persistNoteLayout(noteId, { collapsed }, { rerender: true });
    if (ok && collapsed) showToast('已收起为圆点，点击原位置圆点可展开');
  }

  function copyNote(noteId) {
    const note = findNote(noteId);
    if (!note) return;
    const text = note.quote ? `> ${note.quote}\n\n${note.text}` : note.text;
    copyText(text).then((ok) => {
      showToast(ok ? '便签内容已复制' : '复制失败，请检查剪贴板权限', { error: !ok });
    });
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        textarea.remove();
        return ok;
      } catch (nested) {
        return false;
      }
    }
  }

  function handlePageKeydown(event) {
    event.stopPropagation();
    if (event.key === 'Escape') {
      if (state.placing) {
        event.preventDefault();
        setPlacing(false);
        return;
      }
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      const target = event.target;
      if (target === refs.composerEditor) {
        event.preventDefault();
        saveNewNote();
        return;
      }
      if (target && target.classList && target.classList.contains('fn-inline-edit')) {
        event.preventDefault();
        const wrap = target.closest('.fn-note-wrap');
        if (wrap) saveEditedNote(wrap.dataset.noteId);
      }
    }
  }

  function handleDocumentKeydown(event) {
    if (event.key !== 'Escape') return;
    if (refs.modal.backdrop.getAttribute('data-open') === 'true') {
      event.preventDefault();
      closeModal(false);
      return;
    }
    if (state.placing) {
      event.preventDefault();
      setPlacing(false);
      return;
    }
    if (refs.selectionToolbar.getAttribute('data-visible') === 'true') {
      hideSelectionToolbar();
      return;
    }
    if (state.indexOpen) {
      closeIndex();
    }
  }

  async function openLibrary() {
    const response = await sendToBackground('OPEN_DASHBOARD', { hash: 'notes' });
    if (!response || !response.ok) {
      showToast((response && response.error) || '无法打开全部笔记页，请从扩展弹窗进入', { error: true });
    }
  }

  // ---------------------------------------------------------------
  // 选区高亮
  // ---------------------------------------------------------------

  function scheduleSelectionCheck() {
    if (!state.settings.selectionToolbar) return;
    if (state.selectionTimer) clearTimeout(state.selectionTimer);
    state.selectionTimer = setTimeout(checkSelection, 190);
  }

  function checkSelection() {
    state.selectionTimer = null;
    if (!state.settings.selectionToolbar || !state.layerOpen || state.placing || state.composer || state.editingNoteId) {
      hideSelectionToolbar();
      return;
    }
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      hideSelectionToolbar();
      return;
    }
    const range = selection.getRangeAt(0);
    if (!range || range.collapsed) {
      hideSelectionToolbar();
      return;
    }
    const startNode = range.startContainer;
    const startElement = startNode.nodeType === Node.ELEMENT_NODE ? startNode : startNode.parentElement;
    if (!startElement) {
      hideSelectionToolbar();
      return;
    }
    if (startElement.getRootNode() === pageShadow || startElement.getRootNode() === uiShadow) {
      hideSelectionToolbar();
      return;
    }
    if (isEditableElement(startElement)) {
      hideSelectionToolbar();
      return;
    }
    if (range.startContainer.getRootNode() !== document || range.endContainer.getRootNode() !== document) {
      hideSelectionToolbar();
      return;
    }
    const quote = normalizeSelectionText(range.toString());
    if (!quote) {
      hideSelectionToolbar();
      return;
    }
    const rect = getRangeAnchorRect(range);
    if (!rect) {
      hideSelectionToolbar();
      return;
    }
    const anchor = anchorFromRange(range);
    state.selection = {
      range: range.cloneRange(),
      quote,
      prefix: getSurroundingText(range.startContainer, quote, 'before'),
      suffix: getSurroundingText(range.endContainer, quote, 'after'),
      anchor
    };
    const overlapping = findHighlightsInSelection(range);
    state.selection.highlightIds = overlapping.map((item) => item.id);
    if (refs.selectionCancel) {
      refs.selectionCancel.hidden = overlapping.length === 0;
      refs.selectionCancel.querySelector('span').textContent = overlapping.length > 1
        ? `取消 ${overlapping.length} 处高亮`
        : '取消高亮';
    }
    if (refs.selectionRemoveDivider) refs.selectionRemoveDivider.hidden = overlapping.length === 0;
    showSelectionToolbar(rect);
  }

  function findHighlightsInSelection(range) {
    if (!range || !state.page || !Array.isArray(state.page.highlights)) return [];
    const matches = [];
    for (const highlight of state.page.highlights) {
      const live = state.highlightRanges.get(highlight.id);
      if (!live) continue;
      try {
        // 这两个常量的比较方向与字面直觉相反：START_TO_END 比较本范围 end 与目标 start。
        const endAfterStart = range.compareBoundaryPoints(Range.START_TO_END, live) > 0;
        const startBeforeEnd = range.compareBoundaryPoints(Range.END_TO_START, live) < 0;
        if (endAfterStart && startBeforeEnd) matches.push(highlight);
      } catch (error) {
        /* ranges from different roots cannot intersect */
      }
    }
    return matches;
  }

  function normalizeSelectionText(text) {
    return C.safeString(text, C.QUOTE_MAX_LENGTH)
      .replace(/\u00a0/g, ' ')
      .replace(/\u200b/g, '')
      .trim();
  }

  function isEditableElement(element) {
    if (!element || element.nodeType !== 1) return false;
    return Boolean(element.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
  }

  function getRangeAnchorRect(range) {
    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 || rect.height > 0);
    if (!rects.length) {
      const rect = range.getBoundingClientRect();
      if (!rect || (!rect.width && !rect.height)) return null;
      return rect;
    }
    let best = rects[0];
    for (const rect of rects) {
      if (rect.bottom > best.bottom) best = rect;
    }
    return best;
  }

  function showSelectionToolbar(rect) {
    const toolbar = refs.selectionToolbar;
    toolbar.style.visibility = 'hidden';
    toolbar.setAttribute('data-visible', 'true');
    toolbar.classList.remove('is-below');
    const width = toolbar.offsetWidth || 224;
    const height = toolbar.offsetHeight || 36;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(vw - width - 8, left));
    let top = rect.top - height - 11;
    let below = false;
    if (top < 8) {
      top = rect.bottom + 11;
      below = true;
    }
    if (top + height > vh - 8) top = Math.max(8, vh - height - 8);
    toolbar.classList.toggle('is-below', below);
    toolbar.style.left = `${Math.round(left)}px`;
    toolbar.style.top = `${Math.round(top)}px`;
    toolbar.style.visibility = '';
  }

  function hideSelectionToolbar() {
    if (!refs.selectionToolbar) return;
    if (refs.selectionToolbar.getAttribute('data-visible') === 'true') {
      refs.selectionToolbar.setAttribute('data-visible', 'false');
    }
    state.selection = null;
  }

  function getSurroundingText(node, quote, direction) {
    try {
      const parent = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      if (!parent) return '';
      const block = parent.closest('p, li, td, th, dd, dt, blockquote, figcaption, h1, h2, h3, h4, h5, h6, div') || parent;
      const text = (block.textContent || '').replace(/\u00a0/g, ' ');
      const index = text.indexOf(quote);
      if (index < 0) return '';
      return direction === 'before'
        ? text.slice(Math.max(0, index - 60), index)
        : text.slice(index + quote.length, index + quote.length + 60);
    } catch (error) {
      return '';
    }
  }

  async function createHighlightFromSelection(color, options) {
    const opts = options || {};
    if (!state.selection || !state.selection.range) return;
    if (!isHighlightSupported()) {
      showToast('当前浏览器不支持网页文字高亮，请使用较新的 Edge / Chrome', { error: true });
      return;
    }
    const selection = state.selection;
    const serialized = serializeRange(selection.range);
    if (!serialized) {
      showToast('这段文字已经变化，请重新选择', { error: true });
      return;
    }
    const colorChoice = C.HIGHLIGHT_COLORS.includes(color) ? color : state.settings.defaultHighlightColor;
    const keyAtSend = state.currentKey;
    hideSelectionToolbar();
    const response = await sendToBackground('ADD_HIGHLIGHT', {
      url: location.href,
      title: document.title || state.currentTitle,
      highlight: { ...serialized, color: colorChoice }
    });
    if (!response || !response.ok) {
      showToast((response && response.error) || '高亮保存失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    if (colorChoice !== state.settings.defaultHighlightColor) {
      state.settings.defaultHighlightColor = colorChoice;
      sendToBackground('SET_SETTINGS', { patch: { defaultHighlightColor: colorChoice } }).catch(() => undefined);
    }
    rebuildHighlights();
    renderOverlay();
    updateChrome();
    renderIndexIfOpen();
    try {
      window.getSelection().removeAllRanges();
    } catch (error) {
      /* ignore */
    }
    const highlight = response.highlight;
    if (opts.withNote) {
      if (response.duplicate && highlight && highlight.noteId) {
        const existing = state.page.notes.find((note) => note.id === highlight.noteId);
        if (existing) locateNote(existing.id);
        showToast('这段文字已经关联了一张便签');
        return;
      }
      openComposer(selection.anchor, {
        quote: highlight.quote,
        highlightId: highlight.id,
        text: '',
        status: '写下便签后会自动关联这处高亮'
      });
      showToast('文字已高亮，写下便签后会自动关联');
    } else if (response.duplicate) {
      showToast('这段文字已经有高亮了');
    } else {
      showToast(`已用${C.HIGHLIGHT_COLOR_LABELS[colorChoice] || ''}色高亮`);
    }
  }

  // ---------------------------------------------------------------
  // 高亮的序列化与恢复
  // ---------------------------------------------------------------

  function isHighlightSupported() {
    return Boolean(typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function');
  }

  function ensureHighlightStyles() {
    if (!isHighlightSupported()) return;
    const css = `
::highlight(fishnote-v2-yellow) { background-color: rgba(255, 214, 10, 0.78); color: #241b00; }
::highlight(fishnote-v2-green) { background-color: rgba(127, 29, 29, 0.84); color: #fff5f5; }
::highlight(fishnote-v2-pink) { background-color: rgba(255, 59, 48, 0.64); color: #2b0505; }
::highlight(fishnote-v2-blue) { background-color: rgba(255, 241, 158, 0.74); color: #241f00; }
`;
    try {
      if ('adoptedStyleSheets' in document) {
        if (state.highlightSheet && document.adoptedStyleSheets.includes(state.highlightSheet)) return;
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        state.highlightSheet = sheet;
        return;
      }
    } catch (error) {
      /* fallback */
    }
    if (document.getElementById('fishnote-v2-highlight-style')) return;
    const style = document.createElement('style');
    style.id = 'fishnote-v2-highlight-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  function installHighlightStyles() {
    ensureHighlightStyles();
  }

  function nodePath(node) {
    try {
      if (!node || node.getRootNode() !== document) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentNode;
        const parentPath = elementXPath(parent);
        if (!parentPath) return '';
        const texts = Array.from(parent.childNodes).filter((child) => child.nodeType === Node.TEXT_NODE);
        const index = texts.indexOf(node) + 1;
        if (!index) return '';
        return `${parentPath}/text()[${index}]`;
      }
      return elementXPath(node);
    } catch (error) {
      return '';
    }
  }

  function serializeRange(range) {
    const quote = normalizeSelectionText(range.toString());
    if (!quote) return null;
    const startPath = nodePath(range.startContainer);
    const endPath = nodePath(range.endContainer);
    if (!startPath || !endPath) return null;
    return {
      quote,
      prefix: getSurroundingText(range.startContainer, quote, 'before'),
      suffix: getSurroundingText(range.endContainer, quote, 'after'),
      start: { path: startPath, offset: range.startOffset },
      end: { path: endPath, offset: range.endOffset }
    };
  }

  function maxOffset(node) {
    if (!node) return 0;
    if (node.nodeType === Node.TEXT_NODE) return node.data.length;
    return node.childNodes.length;
  }

  function sameNormalizedText(left, right) {
    return normalizeWhitespace(left) === normalizeWhitespace(right);
  }

  function normalizeWhitespace(value) {
    return String(value || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\u200b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function rangeFromAnchors(highlight) {
    if (!highlight || !highlight.start || !highlight.end) return null;
    const startNode = evaluateXPath(highlight.start.path);
    const endNode = evaluateXPath(highlight.end.path);
    if (!startNode || !endNode) return null;
    if (!document.documentElement.contains(startNode) || !document.documentElement.contains(endNode)) return null;
    try {
      const range = document.createRange();
      range.setStart(startNode, Math.min(highlight.start.offset, maxOffset(startNode)));
      range.setEnd(endNode, Math.min(highlight.end.offset, maxOffset(endNode)));
      if (range.collapsed) return null;
      if (!sameNormalizedText(range.toString(), highlight.quote)) return null;
      if (!range.getClientRects().length) return null;
      return range;
    } catch (error) {
      return null;
    }
  }

  function findTextRangeInDocument(quote, prefix, suffix) {
    if (!document.body) return null;
    const nodes = [];
    const starts = [];
    let fullText = '';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.localName;
        if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'textarea' || tag === 'option') {
          return NodeFilter.FILTER_REJECT;
        }
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let node = walker.nextNode();
    let charCount = 0;
    while (node) {
      nodes.push(node);
      starts.push(charCount);
      fullText += node.nodeValue;
      charCount += node.nodeValue.length;
      if (charCount > 4000000) break;
      node = walker.nextNode();
    }
    if (!fullText) return null;
    let searchFrom = 0;
    let best = null;
    let bestScore = -1;
    let occurrences = 0;
    while (occurrences < 60) {
      const index = fullText.indexOf(quote, searchFrom);
      if (index < 0) break;
      occurrences += 1;
      searchFrom = index + Math.max(1, quote.length);
      const endIndex = index + quote.length;
      const range = rangeFromAbsoluteOffsets(nodes, starts, index, endIndex);
      if (!range) continue;
      if (!sameNormalizedText(range.toString(), quote)) continue;
      if (!range.getClientRects().length) continue;
      let score = 0;
      const prefixActual = fullText.slice(Math.max(0, index - 80), index);
      const suffixActual = fullText.slice(endIndex, endIndex + 80);
      if (prefix && prefixActual.endsWith(prefix)) score += 2;
      if (suffix && suffixActual.startsWith(suffix)) score += 2;
      if (score > bestScore) {
        best = range;
        bestScore = score;
      }
    }
    return best;
  }

  function rangeFromAbsoluteOffsets(nodes, starts, startIndex, endIndex) {
    const start = locateTextPosition(nodes, starts, startIndex);
    const end = locateTextPosition(nodes, starts, endIndex);
    if (!start || !end) return null;
    try {
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    } catch (error) {
      return null;
    }
  }

  function locateTextPosition(nodes, starts, index) {
    for (let i = 0; i < nodes.length; i += 1) {
      const start = starts[i];
      const length = nodes[i].nodeValue.length;
      if (index >= start && index < start + length) {
        return { node: nodes[i], offset: index - start };
      }
      if (index === start) return { node: nodes[i], offset: 0 };
    }
    if (nodes.length && index === starts[starts.length - 1] + nodes[nodes.length - 1].nodeValue.length) {
      const last = nodes[nodes.length - 1];
      return { node: last, offset: last.nodeValue.length };
    }
    return null;
  }

  function resolveHighlightRange(highlight) {
    let range = rangeFromAnchors(highlight);
    if (range) return range;
    range = findTextRangeInDocument(highlight.quote, highlight.prefix || '', highlight.suffix || '');
    if (range && sameNormalizedText(range.toString(), highlight.quote)) return range;
    return null;
  }

  function clearAllHighlightGroups() {
    if (!isHighlightSupported()) return;
    for (const color of C.HIGHLIGHT_COLORS) {
      CSS.highlights.delete(`${HIGHLIGHT_GROUP_PREFIX}${color}`);
    }
    state.highlightRanges.clear();
    state.unresolvedHighlights.clear();
  }

  function rebuildHighlights() {
    if (!isHighlightSupported() || !state.layerOpen) {
      clearAllHighlightGroups();
      return;
    }
    ensureHighlightStyles();
    for (const color of C.HIGHLIGHT_COLORS) CSS.highlights.delete(`${HIGHLIGHT_GROUP_PREFIX}${color}`);
    state.highlightRanges.clear();
    state.unresolvedHighlights.clear();
    if (!state.page || !Array.isArray(state.page.highlights) || !state.page.highlights.length) return;
    const grouped = new Map(C.HIGHLIGHT_COLORS.map((color) => [color, []]));
    for (const highlight of state.page.highlights) {
      try {
        const range = resolveHighlightRange(highlight);
        if (!range) {
          state.unresolvedHighlights.add(highlight.id);
          continue;
        }
        state.highlightRanges.set(highlight.id, range);
        const bucket = grouped.get(highlight.color) || grouped.get('yellow');
        bucket.push(range);
      } catch (error) {
        state.unresolvedHighlights.add(highlight.id);
      }
    }
    for (const color of C.HIGHLIGHT_COLORS) {
      const ranges = grouped.get(color);
      if (ranges && ranges.length) {
        try {
          CSS.highlights.set(`${HIGHLIGHT_GROUP_PREFIX}${color}`, new Highlight(...ranges));
        } catch (error) {
          /* ignore */
        }
      }
    }
    if (state.indexOpen) renderIndex();
  }

  function scheduleHighlightRestores() {
    cancelHighlightRestores();
    if (!state.layerOpen || !state.page || !state.page.highlights.length) return;
    const delays = [350, 1200, 3200];
    for (const delay of delays) {
      const timer = setTimeout(() => {
        if (!state.page || !state.page.highlights.length) return;
        const before = state.unresolvedHighlights.size;
        rebuildHighlights();
        if (before > 0 && state.unresolvedHighlights.size === 0) cancelHighlightRestores();
        if (state.layerOpen) repositionAll();
      }, delay);
      state.restoreTimers.push(timer);
    }
  }

  function cancelHighlightRestores() {
    for (const timer of state.restoreTimers) clearTimeout(timer);
    state.restoreTimers = [];
  }

  function locateHighlight(highlightId, options) {
    if (!highlightId) return;
    if (!state.layerOpen) setLayerOpen(true, { persist: true });
    let range = state.highlightRanges.get(highlightId);
    if (!range) {
      rebuildHighlights();
      range = state.highlightRanges.get(highlightId);
    }
    if (!range) {
      showToast('网页内容可能发生了变化，暂时找不到这处高亮', { error: true, duration: 3000 });
      return;
    }
    const container = range.startContainer;
    const element = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
    if (element) {
      try {
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } catch (error) {
        element.scrollIntoView();
      }
    }
    setTimeout(() => {
      const rect = range.getBoundingClientRect();
      if (rect && (rect.width || rect.height)) flashRect(rect);
    }, 320);
    if (!options || !options.silent) showToast('已定位到网页高亮', { duration: 1500 });
  }

  function flashRect(rect) {
    const flash = refs.locatorFlash;
    if (!flash) return;
    flash.style.left = `${Math.max(0, rect.left - 4)}px`;
    flash.style.top = `${Math.max(0, rect.top - 4)}px`;
    flash.style.width = `${Math.max(12, rect.width + 8)}px`;
    flash.style.height = `${Math.max(12, rect.height + 8)}px`;
    flash.classList.add('is-on');
    setTimeout(() => flash.classList.remove('is-on'), 900);
  }

  // ---------------------------------------------------------------
  // 存储同步、标题、弹窗和工具
  // ---------------------------------------------------------------

  function pageSignature(page) {
    if (!page) return '';
    const notes = (page.notes || []).map((note) => {
      const anchor = note.anchor || {};
      return [
        note.id,
        note.updatedAt,
        quickHash(note.text),
        note.highlightId || '',
        note.width || '',
        note.height || '',
        note.offsetX ?? '',
        note.offsetY ?? '',
        note.collapsed ? 'c' : 'o',
        anchor.pageX,
        anchor.pageY
      ].join(':');
    }).join(',');
    const highlights = (page.highlights || []).map((item) => `${item.id}:${item.color}:${item.noteId || ''}`).join(',');
    const draft = page.composerDraft
      ? `${page.composerDraft.updatedAt}:${quickHash(page.composerDraft.text)}`
      : '';
    return `${page.updatedAt}|${notes}|${highlights}|${draft}`;
  }

  function quickHash(value) {
    const text = String(value || '');
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) {
      hash = ((hash << 5) + hash) ^ text.charCodeAt(index);
    }
    return (hash >>> 0).toString(36);
  }

  function handleStorageChange(changes, areaName) {
    if (areaName !== 'local' || !state.initialized) return;
    if (changes[C.STORAGE_KEYS.settings]) {
      const next = C.normalizeSettings(changes[C.STORAGE_KEYS.settings].newValue || {});
      const previous = state.settings;
      state.settings = next;
      applyTheme();
      if (next.layerOpen !== state.layerOpen) {
        if (next.layerOpen) {
          state.layerOpen = true;
          showLayerVisual();
          renderOverlay();
          rebuildHighlights();
          scheduleHighlightRestores();
        } else {
          state.layerOpen = false;
          hideLayerVisual();
        }
      }
      if (!next.selectionToolbar) hideSelectionToolbar();
      if (previous.defaultHighlightColor !== next.defaultHighlightColor) {
        // 只更新默认颜色，不影响已存在的高亮
      }
      updateChrome();
    }

    if (changes[C.STORAGE_KEYS.pages] && state.currentKey) {
      if (state.suppressPageStorage || state.draggingNoteId || state.resizingNoteId) return;
      const allPages = changes[C.STORAGE_KEYS.pages].newValue || {};
      const raw = allPages[state.currentKey];
      const next = raw ? C.normalizePageRecord(raw, state.currentKey) : null;
      if (!next) {
        if (!state.page || state.page.isNew) return;
        state.page = C.emptyPage(location.href, document.title);
        state.lastPageSignature = '';
        state.composer = null;
        state.editingNoteId = null;
        if (state.layerOpen) {
          renderOverlay();
          rebuildHighlights();
        }
        updateChrome();
        showToast('这个页面的批注已在其他窗口删除');
        return;
      }
      const signature = pageSignature(next);
      if (signature === state.lastPageSignature) return;
      state.page = next;
      state.lastPageSignature = signature;
      const hadLocalComposer = Boolean(state.composer && (state.composer.text || '').trim());
      if (!hadLocalComposer && next.composerDraft) {
        state.composer = { ...next.composerDraft, restored: true };
      }
      if (state.layerOpen) {
        if (state.composer || state.editingNoteId) {
          // 不重绘编辑中的输入框，避免光标和内容丢失；等待下一次保存/取消后再刷新。
          // 尤其不能在草稿自动暂存触发 storage 变更时 renderIndex()：
          // 那会重建 textarea，导致每 650ms 丢失一次焦点，几乎无法连续输入。
          updateChrome();
        } else {
          renderOverlay();
          rebuildHighlights();
        }
      }
      updateChrome();
    }
  }

  function scheduleTitleTouch() {
    if (!state.page || state.page.isNew) return;
    if (state.titleTouchTimer) clearTimeout(state.titleTouchTimer);
    state.titleTouchTimer = setTimeout(() => {
      state.titleTouchTimer = null;
      maybeTouchTitle();
    }, 900);
  }

  function maybeTouchTitle() {
    if (!state.page || state.page.isNew || !state.currentKey) return;
    const title = C.cleanPageTitle(document.title, state.currentKey);
    if (!title || title === state.page.title || title === state.titleTouchedValue) return;
    state.titleTouchedValue = title;
    const pageAtSend = state.page;
    sendToBackground('TOUCH_PAGE', { url: state.currentKey, title }).then((response) => {
      if (response && response.ok && response.page && state.page === pageAtSend) {
        state.page.title = response.page.title;
      }
    });
  }

  function openConfirm(options) {
    const opts = options || {};
    if (state.modalResolve) {
      state.modalResolve(false);
      state.modalResolve = null;
    }
    refs.modalTitle.textContent = opts.title || '确认操作';
    refs.modalMessage.textContent = opts.message || '';
    refs.modalConfirm.textContent = opts.confirmText || '确定';
    refs.modalConfirm.classList.add('is-danger');
    refs.modal.backdrop.setAttribute('data-open', 'true');
    state.modalPreviousFocus = document.activeElement;
    return new Promise((resolve) => {
      state.modalResolve = resolve;
      requestAnimationFrame(() => refs.modalCancel.focus());
    });
  }

  function closeModal(result) {
    if (refs.modal.backdrop.getAttribute('data-open') !== 'true') return;
    refs.modal.backdrop.setAttribute('data-open', 'false');
    const resolve = state.modalResolve;
    state.modalResolve = null;
    if (resolve) resolve(Boolean(result));
    const previous = state.modalPreviousFocus;
    state.modalPreviousFocus = null;
    if (previous && typeof previous.focus === 'function') {
      requestAnimationFrame(() => {
        try {
          previous.focus({ preventScroll: true });
        } catch (error) {
          /* ignore */
        }
      });
    }
  }

  function showToast(message, options) {
    if (!refs.toast) return;
    const opts = options || {};
    if (state.toastTimer) clearTimeout(state.toastTimer);
    refs.toastText.textContent = message;
    refs.toast.classList.toggle('is-error', Boolean(opts.error));
    refs.toastIcon.replaceChildren(makeIcon(opts.error ? 'alert' : 'check', 13));
    refs.toast.setAttribute('data-show', 'true');
    const duration = Number(opts.duration) > 0 ? Number(opts.duration) : (opts.error ? 3200 : 2300);
    state.toastTimer = setTimeout(() => {
      if (refs.toast) refs.toast.setAttribute('data-show', 'false');
      state.toastTimer = null;
    }, duration);
  }

  function friendlyTime(timestamp) {
    const date = new Date(Number(timestamp) || 0);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const sameDay = date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (sameDay) return `今天 ${time}`;
    return C.formatDateTime(timestamp);
  }

  function sendToBackground(type, payload) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      try {
        if (!chrome || !chrome.runtime || !chrome.runtime.id) {
          finish({ ok: false, error: '扩展已重新加载，请刷新页面' });
          return;
        }
        chrome.runtime.sendMessage({ ...(payload || {}), type }, (response) => {
          if (chrome.runtime.lastError) {
            finish({ ok: false, error: '扩展已重新加载，请刷新页面后再试' });
            return;
          }
          finish(response || { ok: false, error: '后台没有响应，请重试' });
        });
      } catch (error) {
        finish({ ok: false, error: '扩展已重新加载，请刷新页面后再试' });
      }
    });
  }

  function cssEscape(value) {
    if (globalThis.CSS && typeof CSS.escape === 'function') return CSS.escape(String(value));
    return String(value).replace(/["\\]/g, '\\$&');
  }

  init().catch((error) => {
    try {
      if (refs.toast) showToast('鱼笺初始化失败，请刷新页面', { error: true });
      console.error('[鱼笺 v2] 初始化失败', error);
    } catch (nested) {
      console.error('[鱼笺 v2] 初始化失败', error, nested);
    }
  });
})();
