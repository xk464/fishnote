/*
 * 鱼笺 · 网页笔记 — 页面内主逻辑
 *
 * 设计要点：
 * 1. 全部 UI 放在 Shadow DOM 中，不篡改网页自己的 DOM / CSS。
 * 2. 笔记上下文由“归一化页面地址”决定，传统跳转与 SPA 路由切换都会自动换页。
 * 3. 面板开合状态写入同一份设置，因此刷新、站内跳转、新标签页都会沿用开合状态。
 * 4. 文字高亮使用 CSS Custom Highlight API，不包裹、不修改网页文字节点。
 * 5. 所有数据通过后台串行写入 chrome.storage.local，不上传网络。
 */
(function () {
  'use strict';

  if (window.top !== window) return;

  const C = globalThis.FishNoteCommon;
  const CSS_TEXT = globalThis.FishNoteStyles;
  if (!C || !CSS_TEXT) return;
  if (globalThis.__fishnoteContentLoaded) return;
  globalThis.__fishnoteContentLoaded = true;

  const HIGHLIGHT_GROUP_PREFIX = 'fishnote-';
  const MIN_PANEL_WIDTH = 312;
  const MAX_PANEL_WIDTH = 560;

  const state = {
    settings: C.normalizeSettings({}),
    page: null,
    currentKey: null,
    currentTitle: document.title,
    activeTab: 'notes',
    open: false,
    pageLoading: true,
    initialized: false,
    pendingQuote: null,
    editingNoteId: null,
    selection: null,
    highlightRanges: new Map(),
    unresolvedHighlights: new Set(),
    isAddingNote: false,
    highlightBusy: false,
    draftDirty: false,
    draftSaving: false,
    draftRevision: 0,
    draftTimer: null,
    restoreTimers: [],
    toastTimer: null,
    modalResolve: null,
    modalPreviousFocus: null,
    pageLoadToken: 0,
    lastHref: location.href,
    lastTitle: document.title,
    lastPageSignature: '',
    titleTouchTimer: null,
    titleTouchedValue: '',
    locationTimer: null,
    tickTimer: null,
    dragging: false,
    resizeStartX: 0,
    resizeStartWidth: 0
  };

  const refs = {};
  let host = null;
  let shadow = null;
  let root = null;
  let watchTimer = null;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const ICON_PATHS = Object.freeze({
    collapse: ['M12.5 4.5L7.5 10l5 5.5'],
    note: ['M4 16.2l1.2-4.1L13.9 3.4a1.8 1.8 0 012.6 0l.2.2a1.8 1.8 0 010 2.6L8 14.9l-4 1.3Z', 'M12.7 4.6l2.7 2.7'],
    highlight: ['M7.1 12.8L4.5 16.8l4.1-1.2 7.2-7.2-2.9-2.9-5.8 6.3Z', 'M11.6 6.9l2.9 2.9'],
    library: ['M3.5 4.2h5.3v5.3H3.5z', 'M11.2 4.2h5.3v5.3h-5.3z', 'M3.5 10.9h5.3v5.3H3.5z', 'M11.2 10.9h5.3v5.3h-5.3z'],
    shield: ['M10 2.8l6 2.2v5c0 3.6-2.6 6.5-6 7.4-3.4-.9-6-3.8-6-7.4v-5L10 2.8Z', 'M7.3 10.1l1.8 1.8 3.7-3.8'],
    check: ['M4.2 10.5l3.7 3.7 7.9-8.4'],
    close: ['M5 5l10 10', 'M15 5L5 15'],
    save: ['M3.8 10.4l4.1 4.1L16.5 5.7'],
    refresh: ['M16.2 8.3A6.4 6.4 0 104 13.9', 'M16.2 3.8v4.5h-4.5'],
    open: ['M11 4h5v5', 'M16 4l-7.2 7.2', 'M15 12.2V16H4V5h3.8'],
    locate: ['M10 2.5v3', 'M10 14.5v3', 'M2.5 10h3', 'M14.5 10h3', 'M10 6.8a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4Z'],
    trash: ['M4.5 5.5h11', 'M7 5.5V3.8h6v1.7', 'M5.8 5.5l.8 10.2h6.8l.8-10.2', 'M8.4 8.2v4.8', 'M11.6 8.2v4.8'],
    alert: ['M10 3.2l7.2 13H2.8l7.2-13Z', 'M10 7.6v3.8', 'M10 14.1v.2'],
    plus: ['M10 4v12', 'M4 10h12'],
    external: ['M8 4H4.5v11.5H16V12', 'M11.5 4H16v4.5', 'M9.2 10.8L16 4'],
    lock: ['M5.2 8.7h9.6v7.4H5.2z', 'M7.1 8.7V6.3a2.9 2.9 0 015.8 0v2.4']
  });

  function el(tag, options, children) {
    const node = document.createElement(tag);
    const opts = options || {};
    if (opts.className) node.className = opts.className;
    if (opts.text !== undefined && opts.text !== null) node.textContent = String(opts.text);
    if (opts.attrs) {
      for (const [name, value] of Object.entries(opts.attrs)) {
        if (value !== null && value !== undefined && value !== false) {
          node.setAttribute(name, String(value));
        }
      }
    }
    if (opts.dataset) {
      for (const [name, value] of Object.entries(opts.dataset)) {
        if (value !== null && value !== undefined) node.dataset[name] = String(value);
      }
    }
    if (opts.style) {
      for (const [name, value] of Object.entries(opts.style)) {
        node.style.setProperty(name, String(value));
      }
    }
    if (children) {
      for (const child of children) {
        if (child === null || child === undefined) continue;
        node.append(child);
      }
    }
    return node;
  }

  function svgNode(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [name, value] of Object.entries(attrs)) {
        node.setAttribute(name, String(value));
      }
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
    for (const d of ICON_PATHS[name] || []) {
      svg.appendChild(svgNode('path', { d }));
    }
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
    const body = svgNode('path', {
      d: 'M8.1 16.2C11.4 10.1 19 8.7 24.3 12c1.8 1.1 3.2 2.7 4.2 4.7-2.5 4.2-6.4 6.3-10.8 6.3-4.2 0-7.5-2.2-9.6-6.8Z',
      fill: 'currentColor'
    });
    const tail = svgNode('path', {
      d: 'M8.2 16.2C5.9 13.5 3.4 12 1.2 12.1c.8 2.1.9 4 .3 6 2 0 4.2-1 6.7-1.9Z',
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
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '0.9',
      'stroke-linecap': 'round',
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

  function makeFishArt() {
    const svg = svgNode('svg', {
      viewBox: '0 0 120 70',
      width: '100%',
      height: '100%',
      fill: 'none',
      'aria-hidden': 'true',
      focusable: 'false'
    });
    const line = svgNode('path', {
      d: 'M6 54c12-3 20-1 29 2 16 5 30 6 45 1 10-3 19-3 34 0',
      stroke: 'currentColor',
      'stroke-width': '1.5',
      'stroke-linecap': 'round',
      opacity: '0.18'
    });
    const scale = svgNode('g', {
      transform: 'translate(26 10) scale(1.6)',
      color: 'currentColor'
    });
    scale.appendChild(makeFish(40));
    const dot1 = svgNode('circle', { cx: '94', cy: '18', r: '2.2', fill: 'currentColor', opacity: '0.24' });
    const dot2 = svgNode('circle', { cx: '103', cy: '27', r: '1.3', fill: 'currentColor', opacity: '0.16' });
    const dot3 = svgNode('circle', { cx: '20', cy: '20', r: '1.4', fill: 'currentColor', opacity: '0.16' });
    svg.append(line, scale, dot1, dot2, dot3);
    return svg;
  }

  function iconButton(label, iconName, action) {
    const button = el('button', {
      className: 'fn-icon-btn',
      attrs: {
        type: 'button',
        title: label,
        'aria-label': label
      },
      dataset: action ? { action } : undefined
    });
    button.appendChild(makeIcon(iconName, 17));
    return button;
  }

  function emptyState(title, description) {
    const wrap = el('div', { className: 'fn-empty' });
    const art = el('div', { className: 'fn-empty-art' });
    art.appendChild(makeFishArt());
    wrap.append(
      art,
      el('div', { className: 'fn-empty-title', text: title }),
      el('div', { className: 'fn-empty-desc', text: description })
    );
    return wrap;
  }

  function buildUI() {
    const staleHost = document.getElementById('fishnote-root-7f3a9c');
    if (staleHost) staleHost.remove();
    host = document.createElement('div');
    host.id = 'fishnote-root-7f3a9c';
    host.style.setProperty('all', 'initial', 'important');
    host.style.setProperty('position', 'fixed', 'important');
    host.style.setProperty('inset', '0', 'important');
    host.style.setProperty('width', '0', 'important');
    host.style.setProperty('height', '0', 'important');
    host.style.setProperty('overflow', 'visible', 'important');
    host.style.setProperty('z-index', '2147483647', 'important');
    host.style.setProperty('pointer-events', 'none', 'important');
    host.style.setProperty('display', 'block', 'important');
    host.style.setProperty('border', '0', 'important');
    host.style.setProperty('background', 'transparent', 'important');
    shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    try {
      if ('adoptedStyleSheets' in shadow) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS_TEXT);
        shadow.adoptedStyleSheets = [sheet];
        style.remove();
      }
    } catch (error) {
      /* style 标签兜底 */
    }

    root = el('div', {
      className: 'fn-root',
      attrs: {
        'data-theme': 'light',
        'data-side': 'right',
        'data-open': 'false'
      }
    });
    root.style.setProperty('--fn-panel-width', '384px');

    refs.panel = buildPanel();
    refs.bubble = buildBubble();
    refs.toolbar = buildSelectionToolbar();
    refs.toast = buildToast();
    refs.modal = buildModal();

    root.append(refs.panel, refs.bubble, refs.toolbar, refs.toast, refs.modal.backdrop);
    shadow.append(style, root);
    document.documentElement.appendChild(host);

    bindEvents();
    installHighlightStyles();
  }

  function buildPanel() {
    const panel = el('aside', {
      className: 'fn-panel',
      attrs: {
        'aria-label': '鱼笺网页笔记',
        'aria-hidden': 'true'
      }
    });

    const resize = el('div', {
      className: 'fn-resize',
      attrs: { 'aria-hidden': 'true', title: '拖动调整笔记面板宽度' }
    });
    refs.resize = resize;

    const mark = el('div', { className: 'fn-mark' });
    mark.appendChild(makeFish(24));
    const wordmark = el('div', { className: 'fn-wordmark' }, [
      el('div', { className: 'fn-name' }, [
        el('span', { text: '鱼笺' }),
        el('small', { text: '网页笔记' })
      ]),
      el('div', { className: 'fn-tagline', text: '边读边记 · 只存本机' })
    ]);
    const brand = el('div', { className: 'fn-brand' }, [mark, wordmark]);
    refs.collapseBtn = iconButton('收起笔记面板', 'collapse', 'collapse');
    const header = el('header', { className: 'fn-header' }, [
      brand,
      el('div', { className: 'fn-header-actions' }, [refs.collapseBtn])
    ]);

    refs.siteAvatar = el('div', { className: 'fn-site-avatar', text: '页', attrs: { 'aria-hidden': 'true' } });
    refs.pageTitle = el('div', { className: 'fn-page-title', text: '正在读取页面…' });
    refs.pageUrl = el('div', { className: 'fn-page-url', text: '' });
    refs.pageState = el('div', { className: 'fn-page-state', text: '本页' });
    const pageCard = el('div', { className: 'fn-page-card' }, [
      refs.siteAvatar,
      el('div', { className: 'fn-page-text' }, [refs.pageTitle, refs.pageUrl]),
      refs.pageState
    ]);

    refs.noteTabCount = el('span', { className: 'fn-count', text: '0' });
    refs.highlightTabCount = el('span', { className: 'fn-count', text: '0' });
    refs.tabNotes = el('button', {
      className: 'fn-tab',
      attrs: {
        type: 'button',
        role: 'tab',
        id: 'fishnote-tab-notes',
        'aria-selected': 'true',
        'aria-controls': 'fishnote-view-notes',
        title: '页面笔记'
      },
      dataset: { tab: 'notes' }
    }, [makeIcon('note', 13), el('span', { text: '笔记' }), refs.noteTabCount]);
    refs.tabHighlights = el('button', {
      className: 'fn-tab',
      attrs: {
        type: 'button',
        role: 'tab',
        id: 'fishnote-tab-highlights',
        'aria-selected': 'false',
        'aria-controls': 'fishnote-view-highlights',
        title: '页面高亮'
      },
      dataset: { tab: 'highlights' }
    }, [makeIcon('highlight', 13), el('span', { text: '高亮' }), refs.highlightTabCount]);
    const tabs = el('div', {
      className: 'fn-tabs',
      attrs: { role: 'tablist', 'aria-label': '笔记与高亮' }
    }, [refs.tabNotes, refs.tabHighlights]);

    // —— 笔记视图 ——
    refs.quoteText = el('span', { className: 'fn-quote-pill-text' });
    refs.quoteClose = el('button', {
      className: 'fn-quote-close',
      attrs: { type: 'button', 'aria-label': '不关联这段高亮', title: '不关联这段高亮' },
      dataset: { action: 'discard-quote' }
    });
    refs.quoteClose.appendChild(makeIcon('close', 12));
    refs.quotePill = el('div', { className: 'fn-quote-pill', attrs: { hidden: '' } }, [
      refs.quoteText,
      refs.quoteClose
    ]);

    refs.editor = el('textarea', {
      className: 'fn-editor',
      attrs: {
        'aria-label': '页面笔记输入框',
        placeholder: '记点什么… 这段文字会自动跟着当前页面',
        maxlength: String(C.NOTE_MAX_LENGTH),
        spellcheck: 'false'
      }
    });
    refs.charCount = el('span', { className: 'fn-char-count', text: '0' });
    refs.draftState = el('span', { className: 'fn-draft-state', text: '草稿自动保存' });
    refs.saveNoteBtn = el('button', {
      className: 'fn-btn-save',
      attrs: { type: 'button', disabled: '' },
      dataset: { action: 'save-note' }
    }, [makeIcon('save', 12), el('span', { text: '保存' })]);
    const composer = el('div', { className: 'fn-composer' }, [
      refs.quotePill,
      refs.editor,
      el('div', { className: 'fn-composer-foot' }, [
        el('div', { className: 'fn-save-note' }, [refs.draftState]),
        el('div', { className: 'fn-editor-actions' }, [refs.charCount, refs.saveNoteBtn])
      ])
    ]);
    const composerWrap = el('div', { className: 'fn-composer-wrap' }, [composer]);

    refs.noteSummary = el('span', { className: 'fn-section-hint', text: '仅当前页面' });
    refs.noteList = el('div', {
      className: 'fn-note-list',
      attrs: { role: 'list', 'aria-label': '当前页面的笔记' }
    });
    const notesView = el('section', {
      className: 'fn-view',
      attrs: {
        id: 'fishnote-view-notes',
        role: 'tabpanel',
        'aria-labelledby': 'fishnote-tab-notes'
      }
    }, [
      composerWrap,
      el('div', { className: 'fn-section-head' }, [
        el('span', { className: 'fn-section-title', text: '页面笔记' }),
        refs.noteSummary
      ]),
      refs.noteList
    ]);
    refs.notesView = notesView;

    // —— 高亮视图 ——
    const introSwatches = el('div', { className: 'fn-hi-swatches', attrs: { 'aria-hidden': 'true' } }, [
      el('span', { className: 'fn-hi-swatch yellow' }),
      el('span', { className: 'fn-hi-swatch green' }),
      el('span', { className: 'fn-hi-swatch pink' }),
      el('span', { className: 'fn-hi-swatch blue' })
    ]);
    const intro = el('div', { className: 'fn-highlight-intro' }, [
      introSwatches,
      el('div', { className: 'fn-highlight-hint', text: '在网页上选中文字，点浮出的小气泡即可高亮；颜色可自由选择。' })
    ]);
    refs.refreshHighlightsBtn = el('button', {
      className: 'fn-text-btn',
      attrs: { type: 'button', title: '重新在当前页面标记高亮' },
      dataset: { action: 'refresh-highlights' }
    }, [makeIcon('refresh', 12), el('span', { text: '重新标记' })]);
    refs.highlightSummary = el('span', { className: 'fn-section-hint', text: '选中文字即可标记' });
    refs.highlightList = el('div', {
      className: 'fn-highlight-list',
      attrs: { role: 'list', 'aria-label': '当前页面的高亮' }
    });
    const highlightsView = el('section', {
      className: 'fn-view',
      attrs: {
        id: 'fishnote-view-highlights',
        role: 'tabpanel',
        'aria-labelledby': 'fishnote-tab-highlights',
        hidden: ''
      }
    }, [
      el('div', { className: 'fn-composer-wrap', style: { 'padding-bottom': '5px' } }, [intro]),
      el('div', { className: 'fn-section-head' }, [
        el('span', { className: 'fn-section-title', text: '页面高亮' }),
        el('div', { style: { display: 'flex', 'align-items': 'center', gap: '6px' } }, [
          refs.highlightSummary,
          refs.refreshHighlightsBtn
        ])
      ]),
      refs.highlightList
    ]);
    refs.highlightsView = highlightsView;

    const main = el('main', { className: 'fn-main' }, [notesView, highlightsView]);
    refs.main = main;

    const privacy = el('div', { className: 'fn-privacy' }, [
      makeIcon('shield', 11),
      el('span', { text: '笔记只保存在本机浏览器' })
    ]);
    refs.libraryBtn = el('button', {
      className: 'fn-library-btn',
      attrs: { type: 'button', title: '打开全部笔记' },
      dataset: { action: 'open-library' }
    }, [makeIcon('library', 12), el('span', { text: '全部笔记' })]);
    const footer = el('footer', { className: 'fn-footer' }, [privacy, refs.libraryBtn]);

    panel.append(resize, header, pageCard, tabs, main, footer);
    return panel;
  }

  function buildBubble() {
    const bubble = el('button', {
      className: 'fn-bubble',
      attrs: {
        type: 'button',
        'aria-label': '打开鱼笺笔记',
        'aria-expanded': 'false',
        title: '打开鱼笺笔记（Alt+Shift+N）'
      },
      dataset: { action: 'open-panel' }
    });
    bubble.appendChild(makeFish(36));
    refs.bubbleBadge = el('span', { className: 'fn-bubble-badge', attrs: { 'aria-hidden': 'true' } });
    bubble.appendChild(refs.bubbleBadge);
    refs.bubbleTip = el('span', { className: 'fn-bubble-tip', text: '打开鱼笺笔记' });
    bubble.appendChild(refs.bubbleTip);
    bubble.hidden = true;
    return bubble;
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
      const button = el('button', {
        className: 'fn-swatch',
        attrs: {
          type: 'button',
          'data-color': color,
          title: `用${label}色高亮`,
          'aria-label': `用${label}色高亮选中文字`
        }
      });
      toolbar.appendChild(button);
    }
    toolbar.appendChild(el('span', { className: 'fn-toolbar-divider', attrs: { 'aria-hidden': 'true' } }));
    const noteButton = el('button', {
      className: 'fn-toolbar-note',
      attrs: { type: 'button', title: '高亮并写一条关联笔记' },
      dataset: { action: 'selection-note' }
    }, [makeIcon('note', 13), el('span', { text: '记笔记' })]);
    toolbar.appendChild(noteButton);
    return toolbar;
  }

  function buildToast() {
    const toast = el('div', {
      className: 'fn-toast',
      attrs: { role: 'status', 'aria-live': 'polite', 'data-show': 'false' }
    });
    refs.toastIcon = el('span', { className: 'fn-toast-icon' });
    refs.toastText = el('span', { className: 'fn-toast-text' });
    toast.append(refs.toastIcon, refs.toastText);
    return toast;
  }

  function buildModal() {
    const title = el('h2', { text: '确认操作' });
    const message = el('p', { text: '' });
    const cancel = el('button', {
      className: 'fn-small-btn',
      attrs: { type: 'button' },
      dataset: { action: 'modal-cancel' }
    }, [el('span', { text: '取消' })]);
    const confirm = el('button', {
      className: 'fn-small-btn is-danger',
      attrs: { type: 'button' },
      dataset: { action: 'modal-confirm' }
    }, [el('span', { text: '删除' })]);
    const dialog = el('div', {
      className: 'fn-modal',
      attrs: {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'fishnote-modal-title'
      }
    }, [
      el('div', {}, [title, message]),
      el('div', { className: 'fn-modal-actions' }, [cancel, confirm])
    ]);
    title.id = 'fishnote-modal-title';
    const backdrop = el('div', {
      className: 'fn-modal-backdrop',
      attrs: { 'data-open': 'false' }
    }, [dialog]);
    return { backdrop, title, message, cancel, confirm };
  }

  function bindEvents() {
    root.addEventListener('click', handleRootClick);
    root.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
    root.addEventListener('mousedown', (event) => {
      event.stopPropagation();
    });
    refs.toolbar.addEventListener('pointerdown', (event) => {
      // 保持住网页中的文字选区，避免点按钮时选区丢失。
      event.preventDefault();
      event.stopPropagation();
    });
    root.addEventListener('keydown', handleRootKeydown);
    root.addEventListener('keyup', (event) => event.stopPropagation());
    root.addEventListener('keypress', (event) => event.stopPropagation());
    root.addEventListener('input', (event) => {
      event.stopPropagation();
      if (event.target === refs.editor) handleEditorInput();
    });
    refs.editor.addEventListener('input', fitEditor);
    refs.resize.addEventListener('pointerdown', beginResize);

    document.addEventListener('pointerdown', (event) => {
      if (event.composedPath().includes(host)) return;
      hideSelectionToolbar();
    }, true);
    document.addEventListener('selectionchange', scheduleSelectionCheck);
    document.addEventListener('mouseup', scheduleSelectionCheck);
    document.addEventListener('keyup', scheduleSelectionCheck);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hideSelectionToolbar();
    }, true);
    window.addEventListener('scroll', hideSelectionToolbar, { capture: true, passive: true });
    window.addEventListener('resize', debounce(() => {
      hideSelectionToolbar();
      applyTheme();
    }, 160));
    window.addEventListener('popstate', checkLocationSoon);
    window.addEventListener('hashchange', checkLocationSoon);
    window.addEventListener('pageshow', checkLocationSoon);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        saveDraftNow({ silent: true });
      } else {
        checkLocationSoon();
        refreshAutoTheme();
      }
    });
    window.addEventListener('pagehide', () => {
      saveDraftSnapshot();
    });
    window.addEventListener('beforeunload', () => {
      saveDraftSnapshot();
    });

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message || typeof message.type !== 'string') return false;
      if (message.type === 'TOGGLE_PANEL') {
        setPanelOpen(!state.open, {
          persist: true,
          focusComposer: !state.open && message.focusComposer !== false
        });
        sendResponse({ ok: true, open: state.open });
        return false;
      }
      if (message.type === 'OPEN_PANEL') {
        setPanelOpen(true, { persist: true, focusComposer: true });
        sendResponse({ ok: true, open: true });
        return false;
      }
      if (message.type === 'CLOSE_PANEL') {
        setPanelOpen(false, { persist: true });
        sendResponse({ ok: true, open: false });
        return false;
      }
      return false;
    });

    chrome.storage.onChanged.addListener(handleStorageChange);
  }

  async function init() {
    buildUI();
    renderStaticState();
    await loadPageForCurrentLocation({ initial: true });
    startWatcher();
    state.initialized = true;
  }

  function startWatcher() {
    if (watchTimer) clearInterval(watchTimer);
    state.lastHref = location.href;
    state.lastTitle = document.title;
    state.currentTitle = document.title;
    watchTimer = setInterval(() => {
      if (state.pageLoading) return;
      const href = location.href;
      if (href !== state.lastHref) {
        state.lastHref = href;
        checkLocationSoon(true);
      }
      const title = document.title;
      if (title !== state.lastTitle) {
        state.lastTitle = title;
        state.currentTitle = title;
        renderPageIdentity();
        scheduleTitleTouch();
      }
    }, 700);
  }

  function checkLocationSoon(immediate) {
    if (state.locationTimer) clearTimeout(state.locationTimer);
    const delay = immediate === true ? 0 : 130;
    state.locationTimer = setTimeout(handleLocationChange, delay);
  }

  async function handleLocationChange() {
    const href = location.href;
    state.lastHref = href;
    const newKey = C.normalizePageKey(href);
    if (!newKey) return;
    if (newKey === state.currentKey) {
      state.currentTitle = document.title;
      renderPageIdentity();
      scheduleTitleTouch();
      return;
    }

    // 先把旧页面未落盘的草稿写走，再切换上下文。
    saveDraftSnapshot();
    cancelDraftTimer();
    cancelHighlightRestores();
    hideSelectionToolbar();
    state.draftDirty = false;
    state.pendingQuote = null;
    state.editingNoteId = null;
    state.currentKey = newKey;
    state.currentTitle = document.title;
    state.page = null;
    await loadPageForCurrentLocation({ initial: false });
  }

  async function loadPageForCurrentLocation(options) {
    const opts = options || {};
    const token = ++state.pageLoadToken;
    const url = location.href;
    const key = C.normalizePageKey(url);
    if (!key) return;
    state.currentKey = key;
    state.pageLoading = true;
    state.lastHref = url;
    showLoadingState();
    setComposerEnabled(false);

    const response = await sendToBackground('GET_PAGE', {
      url,
      title: document.title || state.currentTitle
    });

    if (token !== state.pageLoadToken || state.currentKey !== key) return;

    if (!response || !response.ok) {
      const fallback = C.emptyPage(url, document.title || '当前页面');
      state.page = fallback || null;
      state.pageLoading = false;
      state.settings = C.normalizeSettings(state.settings);
      showToast((response && response.error) || '读取本地笔记失败，请刷新页面', { error: true, duration: 3600 });
      refs.pageTitle.textContent = C.cleanPageTitle(document.title, url);
      refs.pageTitle.title = refs.pageTitle.textContent;
      refs.pageUrl.textContent = displayUrl(url);
      refs.pageUrl.title = C.normalizePageKey(url) || url;
      refs.siteAvatar.textContent = siteInitial(url);
      refs.editor.disabled = false;
      setComposerEnabled(true);
      renderAll();
      return;
    }

    state.settings = C.normalizeSettings(response.settings);
    state.page = response.page;
    state.page.isNew = Boolean(response.page.isNew);
    state.currentTitle = document.title || response.page.title;
    state.lastPageSignature = pageSignature(state.page);
    state.pageLoading = false;
    refs.editor.value = response.page.draft || '';
    setComposerEnabled(true);
    applySettings(state.settings, { external: true });
    renderAll();
    fitEditor();
    refs.draftState.textContent = response.page.draft ? '已恢复上次草稿' : '草稿自动保存';
    rebuildHighlights();
    renderHighlights();
    scheduleHighlightRestores();
    updateBubble();
    if (!opts.initial && state.settings.panelOpen) {
      refreshAutoTheme();
    }
    if (!response.page.isNew) {
      maybeTouchTitle();
    }
  }

  function showLoadingState() {
    if (!refs.noteList) return;
    refs.noteList.replaceChildren(emptyState('正在翻到这一页…', '正在从本机读取与当前网页对应的笔记。'));
    refs.highlightList.replaceChildren(emptyState('正在读取高亮…', '页面变化时，笔记会自动切换到新页面。'));
    refs.noteTabCount.textContent = '0';
    refs.highlightTabCount.textContent = '0';
    refs.noteSummary.textContent = '仅当前页面';
    refs.highlightSummary.textContent = '选中文字即可标记';
    refs.pageTitle.textContent = C.cleanPageTitle(document.title, location.href);
    refs.pageTitle.title = refs.pageTitle.textContent;
    refs.pageUrl.textContent = displayUrl(location.href);
    refs.pageUrl.title = location.href;
    refs.siteAvatar.textContent = siteInitial(location.href);
    refs.draftState.textContent = '正在读取本地笔记…';
    refs.editor.placeholder = '正在切换页面上下文…';
    refs.editor.value = '';
    refs.charCount.textContent = `0/${C.NOTE_MAX_LENGTH}`;
    refs.saveNoteBtn.disabled = true;
    updateQuotePill();
  }

  function setComposerEnabled(enabled) {
    if (!refs.editor) return;
    refs.editor.disabled = !enabled;
    refs.saveNoteBtn.disabled = !enabled || !refs.editor.value.trim() || state.isAddingNote;
    if (enabled) {
      refs.editor.placeholder = '记点什么… 这段文字会自动跟着当前页面';
    }
    if (refs.quoteClose) refs.quoteClose.disabled = !enabled;
  }

  function applySettings(nextSettings, options) {
    const opts = options || {};
    const previous = state.settings;
    state.settings = C.normalizeSettings(nextSettings);
    root.dataset.side = state.settings.side;
    root.style.setProperty('--fn-panel-width', `${state.settings.width}px`);
    applyTheme();
    const shouldOpen = state.settings.panelOpen;
    if (state.open !== shouldOpen) {
      setPanelOpenState(shouldOpen);
      if (!shouldOpen) hideSelectionToolbar();
    }
    updateBubble();
    if (!state.settings.selectionToolbar) hideSelectionToolbar();
    if (opts.external && previous.selectionToolbar && !state.settings.selectionToolbar) {
      hideSelectionToolbar();
    }
  }

  function setPanelOpen(open, options) {
    const opts = options || {};
    const changed = state.open !== open;
    if (changed) {
      state.settings.panelOpen = open;
      setPanelOpenState(open);
      if (open) {
        refreshAutoTheme();
        if (state.page && state.page.highlights.length) {
          rebuildHighlights();
          if (state.activeTab === 'highlights') renderHighlights();
        }
      } else {
        hideSelectionToolbar();
        saveDraftNow({ silent: true });
        const active = shadow.activeElement;
        if (active && refs.panel.contains(active)) active.blur();
      }
    }
    if (opts.persist) {
      sendToBackground('SET_SETTINGS', { patch: { panelOpen: open } }).then((response) => {
        if (!response || !response.ok) {
          showToast('开合状态未保存，下次打开此页面可能需要重新展开', { error: true });
        }
      });
    }
    if (open && opts.focusComposer) {
      requestAnimationFrame(() => {
        try {
          refs.editor.focus({ preventScroll: true });
        } catch (error) {
          refs.editor.focus();
        }
      });
    }
  }

  function setPanelOpenState(open) {
    state.open = open;
    root.dataset.open = String(open);
    refs.panel.setAttribute('aria-hidden', String(!open));
    refs.bubble.setAttribute('aria-expanded', String(open));
    updateBubbleVisibility();
    if (open) applyTheme();
  }

  function updateBubbleVisibility() {
    if (!refs.bubble) return;
    refs.bubble.hidden = state.open || !state.settings.showBubble;
  }

  function updateBubble() {
    if (!refs.bubble) return;
    updateBubbleVisibility();
    const stats = pageStats();
    const total = stats.notes + stats.highlights;
    refs.bubbleBadge.textContent = total > 99 ? '99+' : String(total);
    refs.bubbleBadge.classList.toggle('has-count', total > 0);
    refs.noteTabCount.textContent = String(stats.notes);
    refs.highlightTabCount.textContent = String(stats.highlights);
    refs.bubbleTip.textContent = total > 0
      ? `打开笔记（本页 ${total} 条）`
      : '打开鱼笺笔记';
  }

  function pageStats() {
    if (!state.page) return { notes: 0, highlights: 0, total: 0 };
    return C.pageStats(state.page);
  }

  function renderStaticState() {
    if (!refs.bubble) return;
    refs.bubble.hidden = false;
    updateBubble();
    updateComposerUI();
    applyTheme();
  }

  function renderAll() {
    renderPageIdentity();
    renderTabs();
    renderComposer();
    renderNotes();
    renderHighlights();
    updateBubble();
  }

  function renderPageIdentity() {
    if (!refs.pageTitle) return;
    const title = pageDisplayTitle();
    refs.pageTitle.textContent = title;
    refs.pageTitle.title = title;
    const url = (state.page && state.page.url) || state.currentKey || location.href;
    refs.pageUrl.textContent = displayUrl(url);
    refs.pageUrl.title = url;
    refs.siteAvatar.textContent = siteInitial(url);
    refs.siteAvatar.title = C.hostnameOf(url) || '';
    refs.pageState.textContent = state.draftDirty ? '草稿' : '本页';
    refs.noteSummary.textContent = state.page && !state.page.isNew ? '仅当前页面' : '新的页面笔记';
    const stats = pageStats();
    refs.highlightSummary.textContent = stats.highlights ? `${stats.highlights} 处高亮` : '选中文字即可标记';
  }

  function pageDisplayTitle() {
    const liveTitle = document.title && document.title.trim();
    if (liveTitle) return C.cleanPageTitle(liveTitle, location.href);
    if (state.page && state.page.title && state.page.title !== '未命名页面') return state.page.title;
    return C.cleanPageTitle('', location.href);
  }

  function displayUrl(url) {
    const host = C.hostnameOf(url);
    let path = C.pathOf(url);
    if (path === '首页') return `${host} · 首页`;
    try {
      const parsed = new URL(url);
      path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch (error) {
      /* use C.pathOf */
    }
    return `${host} · ${path}`;
  }

  function siteInitial(url) {
    const host = C.hostnameOf(url);
    if (!host) return '页';
    const first = Array.from(host.replace(/^www\./, ''))[0] || '页';
    return first.toUpperCase();
  }

  function renderTabs() {
    const stats = pageStats();
    const isNotes = state.activeTab === 'notes';
    refs.tabNotes.setAttribute('aria-selected', String(isNotes));
    refs.tabHighlights.setAttribute('aria-selected', String(!isNotes));
    refs.notesView.hidden = !isNotes;
    refs.highlightsView.hidden = isNotes;
    refs.noteTabCount.textContent = String(stats.notes);
    refs.highlightTabCount.textContent = String(stats.highlights);
  }

  function setActiveTab(tab) {
    if (tab !== 'notes' && tab !== 'highlights') return;
    if (state.activeTab === tab) return;
    state.activeTab = tab;
    renderTabs();
    if (tab === 'highlights' && state.page && state.page.highlights.length) {
      // 打开高亮页时重新标记一次，兼容刚加载完动态内容的页面。
      rebuildHighlights();
      renderHighlights();
    }
  }

  function renderComposer() {
    if (!refs.editor) return;
    updateComposerUI();
    updateQuotePill();
  }

  function updateComposerUI() {
    if (!refs.charCount) return;
    const length = refs.editor.value.length;
    refs.charCount.textContent = `${length}/${C.NOTE_MAX_LENGTH}`;
    refs.saveNoteBtn.disabled = state.pageLoading || state.isAddingNote || !refs.editor.value.trim();
    refs.pageState.textContent = state.draftDirty ? '草稿' : '本页';
  }

  function updateQuotePill() {
    if (!refs.quotePill) return;
    const quote = state.pendingQuote;
    if (quote && quote.quote) {
      refs.quotePill.removeAttribute('hidden');
      refs.quoteText.textContent = quote.quote;
    } else {
      refs.quotePill.setAttribute('hidden', '');
      refs.quoteText.textContent = '';
    }
  }

  function renderNotes() {
    if (!refs.noteList) return;
    const list = refs.noteList;
    const previousScroll = list.scrollTop;
    list.replaceChildren();
    const notes = state.page && Array.isArray(state.page.notes) ? state.page.notes : [];
    if (!notes.length) {
      list.appendChild(emptyState(
        state.pageLoading ? '正在读取…' : '这一页还没有笔记',
        state.pageLoading ? '稍等片刻。' : '在下方写下第一条，保存后会跟着当前页面，并在下次打开时自动出现。'
      ));
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const note of notes) {
      fragment.appendChild(buildNoteElement(note));
    }
    list.appendChild(fragment);
    list.scrollTop = previousScroll;
  }

  function buildNoteElement(note) {
    const wrapper = el('article', {
      className: 'fn-note',
      attrs: { role: 'listitem', 'data-note-id': note.id }
    });
    const meta = el('div', { className: 'fn-note-meta' });
    const linkedHighlight = note.highlightId
      ? (state.page.highlights || []).find((item) => item.id === note.highlightId)
      : null;
    const dot = el('span', {
      className: `fn-mini-dot ${linkedHighlight ? `fn-dot-${linkedHighlight.color}` : ''}`,
      attrs: { 'aria-hidden': 'true' }
    });
    meta.appendChild(dot);
    meta.appendChild(el('span', { className: 'fn-note-time', text: friendlyTime(note.createdAt) }));
    if (linkedHighlight) {
      const label = el('button', {
        className: 'fn-note-link',
        attrs: { type: 'button', title: '定位到页面中的这段高亮' },
        dataset: { action: 'locate-highlight', id: linkedHighlight.id }
      }, [el('span', { text: '关联高亮' })]);
      meta.appendChild(label);
    }
    const tools = el('div', { className: 'fn-note-tools' });
    if (state.editingNoteId !== note.id) {
      tools.append(
        el('button', {
          className: 'fn-mini-btn',
          attrs: { type: 'button' },
          dataset: { action: 'edit-note', id: note.id }
        }, [el('span', { text: '编辑' })]),
        el('button', {
          className: 'fn-mini-btn is-danger',
          attrs: { type: 'button' },
          dataset: { action: 'delete-note', id: note.id }
        }, [el('span', { text: '删除' })])
      );
    }
    meta.appendChild(tools);
    wrapper.appendChild(meta);

    if (note.quote) {
      if (linkedHighlight) {
        const quoteButton = el('button', {
          className: 'fn-note-quote',
          attrs: { type: 'button', title: '定位到页面中的这段话' },
          dataset: { action: 'locate-highlight', id: linkedHighlight.id }
        }, [el('span', { text: note.quote })]);
        wrapper.appendChild(quoteButton);
      } else {
        wrapper.appendChild(el('div', { className: 'fn-note-quote' }, [el('span', { text: note.quote })]));
      }
    }

    if (state.editingNoteId === note.id) {
      const editor = el('textarea', {
        className: 'fn-inline-edit',
        attrs: { 'aria-label': '编辑笔记内容', maxlength: String(C.NOTE_MAX_LENGTH) }
      });
      editor.value = note.text;
      const actions = el('div', { className: 'fn-inline-actions' }, [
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
      ]);
      wrapper.append(editor, actions);
      requestAnimationFrame(() => {
        const current = refs.noteList.querySelector(`[data-note-id="${cssEscape(note.id)}"] .fn-inline-edit`);
        if (current) {
          current.focus();
          current.setSelectionRange(current.value.length, current.value.length);
        }
      });
    } else {
      wrapper.appendChild(el('div', { className: 'fn-note-body', text: note.text }));
    }
    return wrapper;
  }

  function renderHighlights() {
    if (!refs.highlightList) return;
    const list = refs.highlightList;
    const previousScroll = list.scrollTop;
    list.replaceChildren();
    const highlights = state.page && Array.isArray(state.page.highlights) ? state.page.highlights : [];
    if (!highlights.length) {
      list.appendChild(emptyState(
        '还没有高亮',
        '在网页上选中一段文字，会出现四色高亮小工具；也可以点“记笔记”把高亮和笔记关联起来。'
      ));
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const highlight of highlights) {
      fragment.appendChild(buildHighlightElement(highlight));
    }
    list.appendChild(fragment);
    list.scrollTop = previousScroll;
  }

  function buildHighlightElement(highlight) {
    const unresolved = state.unresolvedHighlights.has(highlight.id);
    const linkedNote = highlight.noteId
      ? (state.page.notes || []).find((note) => note.id === highlight.noteId)
      : null;
    const card = el('article', {
      className: `fn-highlight-card${unresolved ? ' is-unresolved' : ''}`,
      attrs: { role: 'listitem', 'data-color': highlight.color, 'data-highlight-id': highlight.id }
    });
    const quote = el('button', {
      className: 'fn-highlight-quote',
      attrs: { type: 'button', title: unresolved ? '页面已变化，点击尝试重新定位' : '定位到页面中的这段话' },
      dataset: { action: 'locate-highlight', id: highlight.id }
    }, [el('span', { text: highlight.quote })]);
    const meta = el('div', { className: 'fn-highlight-meta' });
    if (unresolved) {
      meta.appendChild(el('span', { className: 'fn-highlight-status is-lost', text: '暂未定位' }));
    } else if (linkedNote) {
      meta.appendChild(el('span', { className: 'fn-highlight-status is-linked', text: '已关联笔记' }));
    } else {
      meta.appendChild(el('span', { className: 'fn-highlight-status', text: '页面高亮' }));
    }
    meta.appendChild(el('span', { className: 'fn-highlight-status', text: friendlyTime(highlight.createdAt) }));
    const actions = el('div', { className: 'fn-highlight-actions' });
    actions.appendChild(el('button', {
      className: 'fn-mini-btn',
      attrs: { type: 'button', title: '滚动到高亮处' },
      dataset: { action: 'locate-highlight', id: highlight.id }
    }, [el('span', { text: '定位' })]));
    if (linkedNote) {
      actions.appendChild(el('button', {
        className: 'fn-mini-btn',
        attrs: { type: 'button', title: '查看关联笔记' },
        dataset: { action: 'show-note-for-highlight', id: linkedNote.id }
      }, [el('span', { text: '查看笔记' })]));
    } else {
      actions.appendChild(el('button', {
        className: 'fn-mini-btn',
        attrs: { type: 'button', title: '基于这段高亮写一条笔记' },
        dataset: { action: 'write-note-for-highlight', id: highlight.id }
      }, [el('span', { text: '写笔记' })]));
    }
    actions.appendChild(el('button', {
      className: 'fn-mini-btn is-danger',
      attrs: { type: 'button', title: '删除高亮' },
      dataset: { action: 'delete-highlight', id: highlight.id }
    }, [el('span', { text: '删除' })]));
    meta.appendChild(actions);
    card.append(quote, meta);
    return card;
  }

  async function handleRootClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    event.stopPropagation();

    const swatch = target.closest('.fn-selection-toolbar .fn-swatch[data-color]');
    if (swatch) {
      event.preventDefault();
      await createHighlightFromSelection(swatch.dataset.color, { openNote: false });
      return;
    }
    const tab = target.closest('.fn-tab[data-tab]');
    if (tab) {
      event.preventDefault();
      setActiveTab(tab.dataset.tab);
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
    try {
      switch (action) {
        case 'open-panel':
          setPanelOpen(true, { persist: true, focusComposer: true });
          break;
        case 'collapse':
          setPanelOpen(false, { persist: true });
          break;
        case 'open-library':
          await openLibrary();
          break;
        case 'save-note':
          await saveNewNote();
          break;
        case 'discard-quote':
          state.pendingQuote = null;
          updateQuotePill();
          break;
        case 'edit-note':
          state.editingNoteId = id;
          renderNotes();
          break;
        case 'cancel-edit':
          state.editingNoteId = null;
          renderNotes();
          break;
        case 'save-edit':
          await saveEditedNote(id);
          break;
        case 'delete-note':
          await deleteNote(id);
          break;
        case 'locate-highlight':
          locateHighlight(id);
          break;
        case 'write-note-for-highlight':
          await startNoteFromHighlight(id);
          break;
        case 'show-note-for-highlight':
          showNote(id);
          break;
        case 'delete-highlight':
          await deleteHighlight(id);
          break;
        case 'refresh-highlights':
          refreshHighlights();
          break;
        case 'add-highlight-note':
          await createHighlightFromSelection(state.settings.defaultHighlightColor, { openNote: true });
          break;
        case 'selection-note':
          await createHighlightFromSelection(state.settings.defaultHighlightColor, { openNote: true });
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
    } catch (error) {
      showToast(error && error.message ? error.message : '操作失败，请重试', { error: true });
    }
  }

  function handleRootKeydown(event) {
    event.stopPropagation();
    if (event.key === 'Escape') {
      if (refs.modal.backdrop.getAttribute('data-open') === 'true') {
        event.preventDefault();
        closeModal(false);
        return;
      }
      if (refs.toolbar.getAttribute('data-visible') === 'true') {
        event.preventDefault();
        hideSelectionToolbar();
        return;
      }
      const active = shadow.activeElement;
      if (refs.editor === active || (active && active.classList && active.classList.contains('fn-inline-edit'))) {
        return;
      }
      if (state.open) {
        event.preventDefault();
        setPanelOpen(false, { persist: true });
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      const target = event.target;
      if (target === refs.editor) {
        event.preventDefault();
        saveNewNote();
        return;
      }
      if (target && target.classList && target.classList.contains('fn-inline-edit')) {
        event.preventDefault();
        const note = target.closest('.fn-note');
        if (note) saveEditedNote(note.dataset.noteId);
      }
    }
  }

  function handleEditorInput() {
    if (!refs.editor || state.pageLoading) return;
    state.draftDirty = true;
    state.draftRevision += 1;
    if (state.page) state.page.draft = refs.editor.value;
    fitEditor();
    updateComposerUI();
    updateBubble();
    refs.draftState.textContent = '草稿稍后保存';
    refs.draftState.classList.remove('is-saving');
    scheduleDraftSave();
  }

  function scheduleDraftSave(delay) {
    if (state.draftTimer) clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(() => {
      state.draftTimer = null;
      saveDraftNow({ silent: false });
    }, typeof delay === 'number' ? delay : 550);
  }

  function cancelDraftTimer() {
    if (state.draftTimer) {
      clearTimeout(state.draftTimer);
      state.draftTimer = null;
    }
  }

  async function saveDraftNow(options) {
    const opts = options || {};
    if (!state.draftDirty || state.pageLoading || !state.currentKey || !refs.editor) return;
    const keyAtSend = state.currentKey;
    const titleAtSend = document.title || state.currentTitle;
    const textAtSend = refs.editor.value;
    const revisionAtSend = state.draftRevision;
    cancelDraftTimer();
    state.draftSaving = true;
    refs.draftState.textContent = '正在保存草稿…';
    refs.draftState.classList.add('is-saving');
    const response = await sendToBackground('SAVE_DRAFT', {
      url: keyAtSend,
      title: titleAtSend,
      draft: textAtSend
    });
    state.draftSaving = false;
    if (keyAtSend !== state.currentKey) return;
    if (!response || !response.ok) {
      refs.draftState.textContent = '草稿未保存';
      refs.draftState.classList.remove('is-saving');
      if (!opts.silent) {
        showToast((response && response.error) || '草稿保存失败，请检查扩展状态', { error: true });
      }
      return;
    }
    if (state.page) state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    if (revisionAtSend === state.draftRevision && refs.editor.value === textAtSend) {
      state.draftDirty = false;
      refs.draftState.textContent = '草稿已保存';
      refs.draftState.classList.remove('is-saving');
      refs.pageState.textContent = '本页';
    } else {
      refs.draftState.textContent = '正在保存新改动…';
      scheduleDraftSave(240);
    }
    updateBubble();
    updateComposerUI();
    if (response.page && response.page.notes.length !== (state.page ? state.page.notes.length : 0)) {
      // 通常不会发生；若后台返回了合并后的数据，保持界面一致。
      renderNotes();
    }
  }

  function saveDraftSnapshot() {
    if (!state.draftDirty || !state.currentKey || !refs.editor || state.pageLoading) return;
    const key = state.currentKey;
    const title = document.title || state.currentTitle;
    const draft = refs.editor.value;
    cancelDraftTimer();
    state.draftDirty = false;
    state.draftSaving = false;
    sendToBackground('SAVE_DRAFT', { url: key, title, draft }).catch(() => undefined);
  }

  async function saveNewNote() {
    if (!refs.editor || state.isAddingNote || state.pageLoading) return;
    const text = refs.editor.value.trim();
    if (!text) {
      showToast('先写一点内容再保存吧');
      refs.editor.focus();
      return;
    }
    const quote = state.pendingQuote;
    const keyAtSend = state.currentKey;
    cancelDraftTimer();
    state.isAddingNote = true;
    refs.saveNoteBtn.disabled = true;
    refs.saveNoteBtn.querySelector('span').textContent = '保存中…';
    refs.editor.readOnly = true;
    refs.quoteClose.disabled = true;
    const response = await sendToBackground('ADD_NOTE', {
      url: location.href,
      title: document.title || state.currentTitle,
      text,
      quote: quote ? quote.quote : '',
      highlightId: quote ? quote.highlightId : null
    });
    state.isAddingNote = false;
    refs.editor.readOnly = false;
    refs.quoteClose.disabled = false;
    refs.saveNoteBtn.querySelector('span').textContent = '保存';
    if (!response || !response.ok) {
      refs.saveNoteBtn.disabled = false;
      showToast((response && response.error) || '笔记保存失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    state.pendingQuote = null;
    state.draftDirty = false;
    refs.editor.value = '';
    refs.draftState.textContent = '笔记已保存';
    refs.draftState.classList.remove('is-saving');
    updateQuotePill();
    fitEditor();
    updateComposerUI();
    updateBubble();
    renderNotes();
    renderHighlights();
    renderPageIdentity();
    state.editingNoteId = null;
    if (state.activeTab !== 'notes') setActiveTab('notes');
    refs.noteList.scrollTop = 0;
    showToast('已记下，下次打开这个页面会自动出现');
    refs.editor.focus({ preventScroll: true });
  }

  async function saveEditedNote(noteId) {
    if (!noteId) return;
    const card = refs.noteList.querySelector(`[data-note-id="${cssEscape(noteId)}"]`);
    if (!card) return;
    const editor = card.querySelector('.fn-inline-edit');
    if (!editor) return;
    const text = editor.value.trim();
    if (!text) {
      showToast('笔记内容不能为空');
      editor.focus();
      return;
    }
    const button = card.querySelector('[data-action="save-edit"]');
    if (button) {
      button.disabled = true;
      button.textContent = '保存中…';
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
        button.textContent = '保存修改';
      }
      showToast((response && response.error) || '修改保存失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    state.editingNoteId = null;
    renderNotes();
    renderHighlights();
    renderPageIdentity();
    updateBubble();
    showToast('修改已保存');
  }

  async function deleteNote(noteId) {
    if (!noteId) return;
    const confirmed = await openConfirm({
      title: '删除这条笔记？',
      message: '删除后无法恢复。由这段文字生成的高亮会保留，你可以单独删除高亮。',
      confirmText: '删除笔记'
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
    renderAll();
    renderNotes();
    showToast('笔记已删除');
  }

  async function deleteHighlight(highlightId) {
    if (!highlightId) return;
    const confirmed = await openConfirm({
      title: '删除这处高亮？',
      message: '文字上的颜色标记会移除；已经写下的笔记会保留，只是不再关联这段高亮。',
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
    if (state.pendingQuote && state.pendingQuote.highlightId === highlightId) {
      state.pendingQuote = null;
      updateQuotePill();
    }
    rebuildHighlights();
    renderHighlights();
    renderNotes();
    renderPageIdentity();
    updateBubble();
    showToast('高亮已删除');
  }

  async function startNoteFromHighlight(highlightId) {
    const highlight = state.page && state.page.highlights.find((item) => item.id === highlightId);
    if (!highlight) {
      showToast('这段高亮已经不存在了', { error: true });
      return;
    }
    if (highlight.noteId) {
      showNote(highlight.noteId);
      return;
    }
    state.pendingQuote = {
      highlightId: highlight.id,
      quote: highlight.quote
    };
    state.activeTab = 'notes';
    renderTabs();
    updateQuotePill();
    setPanelOpen(true, { persist: true, focusComposer: true });
    showToast('写下的内容会关联这处高亮');
  }

  function showNote(noteId) {
    state.activeTab = 'notes';
    renderTabs();
    renderNotes();
    const card = refs.noteList.querySelector(`[data-note-id="${cssEscape(noteId)}"]`);
    if (card) {
      card.scrollIntoView({ block: 'nearest' });
      if (typeof card.animate === 'function') {
        card.animate(
          [{ backgroundColor: 'rgba(94, 234, 212, 0.28)' }, { backgroundColor: 'transparent' }],
          { duration: 900, easing: 'ease-out' }
        );
      }
    }
  }

  function openConfirm(options) {
    const opts = options || {};
    if (state.modalResolve) {
      state.modalResolve(false);
      state.modalResolve = null;
    }
    refs.modal.title.textContent = opts.title || '确认操作';
    refs.modal.message.textContent = opts.message || '';
    refs.modal.confirm.textContent = opts.confirmText || '确定';
    refs.modal.confirm.classList.add('is-danger');
    refs.modal.backdrop.setAttribute('data-open', 'true');
    state.modalPreviousFocus = shadow.activeElement;
    return new Promise((resolve) => {
      state.modalResolve = resolve;
      requestAnimationFrame(() => refs.modal.cancel.focus());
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
      requestAnimationFrame(() => previous.focus({ preventScroll: true }));
    }
  }

  async function openLibrary() {
    const response = await sendToBackground('OPEN_DASHBOARD', { hash: 'notes' });
    if (!response || !response.ok) {
      showToast((response && response.error) || '无法打开全部笔记页，请从扩展弹窗进入', { error: true });
    }
  }

  // —— 选区与高亮 ——

  let selectionTimer = null;

  function scheduleSelectionCheck() {
    if (!state.settings.selectionToolbar) return;
    if (selectionTimer) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(checkSelection, 190);
  }

  function checkSelection() {
    selectionTimer = null;
    if (!state.settings.selectionToolbar) {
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
    if (host && (startElement === host || startElement.closest('#fishnote-root-7f3a9c'))) {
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
    state.selection = {
      range: range.cloneRange(),
      quote,
      prefix: getSurroundingText(range.startContainer, quote, 'before'),
      suffix: getSurroundingText(range.endContainer, quote, 'after')
    };
    showSelectionToolbar(rect);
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
    const toolbar = refs.toolbar;
    toolbar.style.visibility = 'hidden';
    toolbar.setAttribute('data-visible', 'true');
    toolbar.classList.remove('is-below');
    const width = toolbar.offsetWidth || 224;
    const height = toolbar.offsetHeight || 38;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(viewportWidth - width - 8, left));
    let top = rect.top - height - 11;
    let below = false;
    if (top < 8) {
      top = rect.bottom + 11;
      below = true;
    }
    if (top + height > viewportHeight - 8) {
      top = Math.max(8, viewportHeight - height - 8);
    }
    toolbar.classList.toggle('is-below', below);
    toolbar.style.left = `${Math.round(left)}px`;
    toolbar.style.top = `${Math.round(top)}px`;
    toolbar.style.visibility = '';
  }

  function hideSelectionToolbar() {
    if (!refs.toolbar) return;
    if (refs.toolbar.getAttribute('data-visible') === 'true') {
      refs.toolbar.setAttribute('data-visible', 'false');
    }
    state.selection = null;
  }

  function getSurroundingText(node, quote, direction) {
    try {
      const parent = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      if (!parent) return '';
      const block = parent.closest('p, li, td, th, dd, dt, blockquote, figcaption, h1, h2, h3, h4, h5, h6, article, section, div') || parent;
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

  function serializeRange(range) {
    const start = range.startContainer;
    const end = range.endContainer;
    const quote = normalizeSelectionText(range.toString());
    if (!quote) return null;
    const startPath = nodePath(start);
    const endPath = nodePath(end);
    if (!startPath || !endPath) return null;
    return {
      quote,
      prefix: getSurroundingText(start, quote, 'before'),
      suffix: getSurroundingText(end, quote, 'after'),
      start: { path: startPath, offset: range.startOffset },
      end: { path: endPath, offset: range.endOffset }
    };
  }

  async function createHighlightFromSelection(color, options) {
    const opts = options || {};
    if (state.highlightBusy) return;
    if (!state.selection || !state.selection.range) {
      hideSelectionToolbar();
      return;
    }
    if (!isHighlightSupported()) {
      showToast('当前浏览器不支持网页文字高亮，请升级到较新的 Edge / Chrome', { error: true });
      return;
    }
    const range = state.selection.range;
    const serialized = serializeRange(range);
    if (!serialized) {
      showToast('这段文字已经变化，请重新选择后再试', { error: true });
      return;
    }
    state.highlightBusy = true;
    const chosenColor = C.HIGHLIGHT_COLORS.includes(color) ? color : state.settings.defaultHighlightColor;
    const keyAtSend = state.currentKey;
    const response = await sendToBackground('ADD_HIGHLIGHT', {
      url: location.href,
      title: document.title || state.currentTitle,
      highlight: {
        ...serialized,
        color: chosenColor
      }
    });
    state.highlightBusy = false;
    if (!response || !response.ok) {
      showToast((response && response.error) || '高亮保存失败', { error: true });
      return;
    }
    if (keyAtSend !== state.currentKey) return;
    state.page = response.page;
    state.lastPageSignature = pageSignature(state.page);
    const previousDefault = state.settings.defaultHighlightColor;
    if (chosenColor !== previousDefault) {
      state.settings.defaultHighlightColor = chosenColor;
      sendToBackground('SET_SETTINGS', {
        patch: { defaultHighlightColor: chosenColor }
      }).catch(() => undefined);
    }
    hideSelectionToolbar();
    rebuildHighlights();
    renderHighlights();
    renderNotes();
    updateBubble();
    if (response.duplicate) {
      showToast('这段文字已经有高亮了');
      return;
    }
    if (opts.openNote) {
      const highlight = response.highlight;
      state.pendingQuote = {
        highlightId: highlight.id,
        quote: highlight.quote
      };
      state.activeTab = 'notes';
      renderTabs();
      updateQuotePill();
      setPanelOpen(true, { persist: true, focusComposer: true });
      showToast('已高亮，写下笔记会自动关联');
    } else {
      showToast(`已用${C.HIGHLIGHT_COLOR_LABELS[chosenColor] || ''}色高亮`);
    }
  }

  // —— 高亮渲染与定位 ——

  function isHighlightSupported() {
    return Boolean(
      typeof CSS !== 'undefined' &&
      CSS.highlights &&
      typeof Highlight === 'function'
    );
  }

  function ensureHighlightStyles() {
    if (!isHighlightSupported()) return;
    const css = `
::highlight(fishnote-yellow) { background-color: rgba(255, 213, 74, 0.52); }
::highlight(fishnote-green) { background-color: rgba(108, 226, 184, 0.48); }
::highlight(fishnote-pink) { background-color: rgba(247, 166, 187, 0.50); }
::highlight(fishnote-blue) { background-color: rgba(145, 199, 243, 0.50); }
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
      /* fallback below */
    }
    if (document.getElementById('fishnote-highlight-style')) return;
    const style = document.createElement('style');
    style.id = 'fishnote-highlight-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  function installHighlightStyles() {
    ensureHighlightStyles();
  }

  function nodePath(node) {
    try {
      if (!node || node.getRootNode() !== document) return '';
      let current = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
      const parts = [];
      while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.documentElement) {
        const parent = current.parentNode;
        if (!parent) return '';
        const localName = current.localName || current.nodeName.toLowerCase();
        const siblings = Array.from(parent.children || []).filter((item) => (item.localName || item.nodeName.toLowerCase()) === localName);
        const index = siblings.indexOf(current) + 1;
        if (!index) return '';
        parts.unshift(`${localName}[${index}]`);
        current = parent;
      }
      if (!current || current !== document.documentElement) return '';
      let path = `/${document.documentElement.localName || 'html'}`;
      if (parts.length) path += `/${parts.join('/')}`;
      if (node.nodeType === Node.TEXT_NODE) {
        const texts = Array.from(node.parentNode.childNodes).filter((child) => child.nodeType === Node.TEXT_NODE);
        const textIndex = texts.indexOf(node) + 1;
        if (!textIndex) return '';
        path += `/text()[${textIndex}]`;
      }
      return path;
    } catch (error) {
      return '';
    }
  }

  function evaluatePath(path) {
    if (!path) return null;
    try {
      const result = document.evaluate(path, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
      return result.singleNodeValue || null;
    } catch (error) {
      return null;
    }
  }

  function rangeFromAnchors(highlight) {
    if (!highlight || !highlight.start || !highlight.end) return null;
    const startNode = evaluatePath(highlight.start.path);
    const endNode = evaluatePath(highlight.end.path);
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
      if (index === start) {
        return { node: nodes[i], offset: 0 };
      }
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
    range = findTextRangeInDocument(
      highlight.quote,
      highlight.prefix || '',
      highlight.suffix || ''
    );
    if (range && sameNormalizedText(range.toString(), highlight.quote)) return range;
    return null;
  }

  function rebuildHighlights() {
    if (!isHighlightSupported()) {
      state.unresolvedHighlights.clear();
      state.highlightRanges.clear();
      return { resolved: 0, unresolved: state.page ? state.page.highlights.length : 0 };
    }
    ensureHighlightStyles();
    for (const color of C.HIGHLIGHT_COLORS) {
      CSS.highlights.delete(`${HIGHLIGHT_GROUP_PREFIX}${color}`);
    }
    state.highlightRanges.clear();
    state.unresolvedHighlights.clear();
    if (!state.page || !Array.isArray(state.page.highlights) || !state.page.highlights.length) {
      return { resolved: 0, unresolved: 0 };
    }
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
          /* 某些页面 DOM 在渲染中变化，下一次刷新会恢复 */
        }
      }
    }
    return {
      resolved: state.highlightRanges.size,
      unresolved: state.unresolvedHighlights.size
    };
  }

  function scheduleHighlightRestores() {
    cancelHighlightRestores();
    if (!state.page || !state.page.highlights.length) return;
    const delays = [350, 1200, 3200];
    for (const delay of delays) {
      const timer = setTimeout(() => {
        if (!state.page || !state.page.highlights.length) return;
        const previousUnresolved = state.unresolvedHighlights.size;
        const result = rebuildHighlights();
        if (state.activeTab === 'highlights') renderHighlights();
        if (previousUnresolved > 0 && result.unresolved === 0) {
          cancelHighlightRestores();
        }
      }, delay);
      state.restoreTimers.push(timer);
    }
  }

  function cancelHighlightRestores() {
    for (const timer of state.restoreTimers) clearTimeout(timer);
    state.restoreTimers = [];
  }

  function refreshHighlights() {
    const result = rebuildHighlights();
    renderHighlights();
    updateBubble();
    if (!isHighlightSupported()) {
      showToast('当前浏览器不支持文字高亮，请升级 Edge / Chrome', { error: true });
    } else if (!state.page || !state.page.highlights.length) {
      showToast('当前页面还没有高亮');
    } else if (result.unresolved > 0) {
      showToast(`已定位 ${result.resolved} 处，${result.unresolved} 处因网页内容变化暂未找到`, { duration: 3200 });
    } else {
      showToast('高亮已重新标记');
    }
  }

  function locateHighlight(highlightId) {
    if (!highlightId) return;
    let range = state.highlightRanges.get(highlightId);
    if (!range) {
      rebuildHighlights();
      renderHighlights();
      range = state.highlightRanges.get(highlightId);
    }
    if (!range) {
      showToast('网页内容可能已经变化，暂时找不到这段高亮', { error: true, duration: 3000 });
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
      if (!rect || (!rect.width && !rect.height)) return;
      flashRect(rect);
    }, 320);
    showToast('已在页面中定位这段高亮', { duration: 1700 });
  }

  function flashRect(rect) {
    const flash = el('div', { className: 'fn-locator-flash', attrs: { 'aria-hidden': 'true' } });
    flash.style.left = `${Math.max(0, rect.left - 4)}px`;
    flash.style.top = `${Math.max(0, rect.top - 4)}px`;
    flash.style.width = `${Math.max(12, rect.width + 8)}px`;
    flash.style.height = `${Math.max(12, rect.height + 8)}px`;
    root.appendChild(flash);
    requestAnimationFrame(() => {
      flash.classList.add('is-on');
    });
    setTimeout(() => {
      flash.classList.remove('is-on');
      setTimeout(() => flash.remove(), 260);
    }, 900);
  }

  // —— 存储同步 ——

  function handleStorageChange(changes, areaName) {
    if (areaName !== 'local' || !state.initialized) return;
    if (changes[C.STORAGE_KEYS.settings]) {
      const next = C.normalizeSettings(changes[C.STORAGE_KEYS.settings].newValue || {});
      applySettings(next, { external: true });
    }
    if (changes[C.STORAGE_KEYS.pages] && state.currentKey) {
      if (state.editingNoteId) {
        // 自己在编辑时先保护输入框；完成编辑后下一次操作会拿到最新状态。
        return;
      }
      const allPages = changes[C.STORAGE_KEYS.pages].newValue || {};
      const raw = allPages[state.currentKey];
      const next = raw ? C.normalizePageRecord(raw, state.currentKey) : null;
      if (!next) {
        if (!state.page || state.page.isNew) return;
        const empty = C.emptyPage(location.href, document.title) || {
          key: state.currentKey,
          url: state.currentKey,
          title: document.title,
          notes: [],
          highlights: [],
          draft: '',
          createdAt: 0,
          updatedAt: 0
        };
        empty.isNew = true;
        if (state.draftDirty) empty.draft = refs.editor.value;
        state.page = empty;
        state.lastPageSignature = pageSignature(empty);
        state.pendingQuote = null;
        rebuildHighlights();
        renderAll();
        updateQuotePill();
        showToast('这个页面的笔记已在其他窗口删除');
        return;
      }
      const signature = pageSignature(next);
      if (signature === state.lastPageSignature) return;
      const oldHighlightIds = new Set((state.page && state.page.highlights ? state.page.highlights : []).map((item) => item.id));
      state.page = next;
      state.lastPageSignature = signature;
      if (state.pendingQuote && !next.highlights.some((item) => item.id === state.pendingQuote.highlightId)) {
        state.pendingQuote = null;
        updateQuotePill();
      }
      if (!state.draftDirty) {
        refs.editor.value = next.draft || '';
        fitEditor();
      }
      updateComposerUI();
      renderPageIdentity();
      renderTabs();
      renderNotes();
      const hasNewHighlights = next.highlights.some((item) => !oldHighlightIds.has(item.id));
      if (hasNewHighlights || state.highlightRanges.size !== next.highlights.length) {
        rebuildHighlights();
      }
      renderHighlights();
      updateBubble();
    }
  }

  function pageSignature(page) {
    if (!page) return '';
    const notes = (page.notes || []).map((note) => {
      return `${note.id}:${note.updatedAt}:${note.text.length}:${quickHash(note.text)}`;
    }).join(',');
    const highlights = (page.highlights || []).map((item) => {
      return `${item.id}:${item.color}:${item.noteId || ''}`;
    }).join(',');
    return `${page.updatedAt}|${page.draft.length}|${quickHash(page.draft)}|${notes}|${highlights}`;
  }

  function quickHash(value) {
    const text = String(value || '');
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) {
      hash = ((hash << 5) + hash) ^ text.charCodeAt(index);
    }
    return (hash >>> 0).toString(36);
  }

  // —— 标题同步与主题 ——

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
    const statePage = state.page;
    sendToBackground('TOUCH_PAGE', {
      url: state.currentKey,
      title
    }).then((response) => {
      if (response && response.ok && response.page && state.page === statePage) {
        state.page.title = response.page.title;
      }
    });
  }

  function applyTheme() {
    if (!root) return;
    let theme = state.settings.theme;
    if (theme === 'auto') theme = detectPageTheme();
    if (theme !== 'dark') theme = 'light';
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  }

  function refreshAutoTheme() {
    if (state.settings.theme === 'auto') applyTheme();
  }

  function detectPageTheme() {
    try {
      const htmlStyle = getComputedStyle(document.documentElement);
      const bodyStyle = document.body ? getComputedStyle(document.body) : null;
      const candidates = [
        bodyStyle ? bodyStyle.backgroundColor : '',
        htmlStyle.backgroundColor
      ];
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

  // —— 面板宽度拖动 ——

  function beginResize(event) {
    if (window.innerWidth <= 680) return;
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    state.dragging = true;
    state.resizeStartX = event.clientX;
    state.resizeStartWidth = refs.panel.getBoundingClientRect().width;
    root.dataset.dragging = 'true';
    refs.resize.classList.add('is-dragging');
    try {
      refs.resize.setPointerCapture(event.pointerId);
    } catch (error) {
      /* ignore */
    }
    window.addEventListener('pointermove', onResizeMove, true);
    window.addEventListener('pointerup', endResize, true);
    window.addEventListener('pointercancel', endResize, true);
  }

  function onResizeMove(event) {
    if (!state.dragging) return;
    const side = state.settings.side;
    const delta = side === 'right'
      ? state.resizeStartX - event.clientX
      : event.clientX - state.resizeStartX;
    const max = Math.min(MAX_PANEL_WIDTH, window.innerWidth - 48);
    const width = Math.round(Math.max(MIN_PANEL_WIDTH, Math.min(max, state.resizeStartWidth + delta)));
    root.style.setProperty('--fn-panel-width', `${width}px`);
    state.settings.width = width;
  }

  function endResize() {
    if (!state.dragging) return;
    state.dragging = false;
    root.dataset.dragging = 'false';
    refs.resize.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onResizeMove, true);
    window.removeEventListener('pointerup', endResize, true);
    window.removeEventListener('pointercancel', endResize, true);
    sendToBackground('SET_SETTINGS', { patch: { width: state.settings.width } }).then((response) => {
      if (!response || !response.ok) showToast('面板宽度未能保存', { error: true });
    });
  }

  // —— 通用工具 ——

  function fitEditor() {
    if (!refs.editor) return;
    refs.editor.style.height = 'auto';
    const height = Math.min(196, Math.max(76, refs.editor.scrollHeight));
    refs.editor.style.height = `${height}px`;
    updateComposerUI();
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
          finish({ ok: false, error: '扩展已重新加载，请刷新当前页面' });
          return;
        }
        chrome.runtime.sendMessage({ ...(payload || {}), type }, (response) => {
          if (chrome.runtime.lastError) {
            finish({ ok: false, error: '扩展已重新加载，请刷新当前页面后再试' });
            return;
          }
          finish(response || { ok: false, error: '后台没有响应，请重试' });
        });
      } catch (error) {
        finish({ ok: false, error: '扩展已重新加载，请刷新当前页面后再试' });
      }
    });
  }

  function debounce(fn, wait) {
    let timer = null;
    return function debounced() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, wait);
    };
  }

  function cssEscape(value) {
    if (globalThis.CSS && typeof CSS.escape === 'function') return CSS.escape(String(value));
    return String(value).replace(/["\\]/g, '\\$&');
  }

  // 启动。若页面连接被阻止或异常，至少不要反复抛出未处理错误。
  init().catch((error) => {
    try {
      if (host && host.isConnected) {
        showToast('鱼笺初始化失败，请刷新页面', { error: true });
      }
      console.error('[鱼笺] 初始化失败', error);
    } catch (nested) {
      console.error('[鱼笺] 初始化失败', error, nested);
    }
  });
})();
