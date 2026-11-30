/* 鱼笺 · 网页笔记 — 全部笔记 / 设置页 */
(function () {
  'use strict';

  const C = globalThis.FishNoteCommon;
  if (!C) return;

  const state = {
    pages: [],
    pagesByKey: new Map(),
    rawPages: {},
    settings: C.normalizeSettings({}),
    stats: { pages: 0, notes: 0, highlights: 0 },
    bytes: 0,
    query: '',
    view: 'notes',
    expanded: new Set(),
    dialogResolve: null,
    pendingSettingsPatch: null,
    settingsTimer: null,
    reloadTimer: null,
    toastTimer: null,
    loading: true,
    appVersion: C.APP_VERSION
  };

  const refs = {};
  const VIEW_META = {
    notes: {
      eyebrow: 'LIBRARY',
      heading: '全部笔记',
      subheading: '按网页归档，随时找回读过和写下的内容。'
    },
    settings: {
      eyebrow: 'PREFERENCES',
      heading: '偏好设置',
      subheading: '把笔记面板调成适合你的样子。所有偏好都保存在本机。'
    }
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    cacheRefs();
    bindEvents();
    applyInitialTheme();
    refs.sideVersion.textContent = `v${chrome.runtime.getManifest().version}`;
    refs.aboutVersion.textContent = chrome.runtime.getManifest().version;
    loadShortcut();
    await loadAll({ initial: true });
    handleInitialHash();
    window.addEventListener('hashchange', handleHashChange);
    chrome.storage.onChanged.addListener(handleStorageChange);
  }

  function cacheRefs() {
    refs.navCount = document.getElementById('nav-count');
    refs.pageEyebrow = document.getElementById('page-eyebrow');
    refs.pageHeading = document.getElementById('page-heading');
    refs.pageSubheading = document.getElementById('page-subheading');
    refs.notesActions = document.getElementById('notes-actions');
    refs.loadError = document.getElementById('load-error');
    refs.loadErrorText = document.getElementById('load-error-text');
    refs.retryButton = document.getElementById('retry-button');
    refs.notesView = document.getElementById('notes-view');
    refs.settingsView = document.getElementById('settings-view');
    refs.pagesList = document.getElementById('pages-list');
    refs.emptyState = document.getElementById('empty-state');
    refs.noResults = document.getElementById('no-results');
    refs.resultCount = document.getElementById('result-count');
    refs.searchInput = document.getElementById('search-input');
    refs.clearSearch = document.getElementById('clear-search');
    refs.refreshButton = document.getElementById('refresh-button');
    refs.exportButton = document.getElementById('export-button');
    refs.importButton = document.getElementById('import-button');
    refs.importButtonSettings = document.getElementById('import-button-settings');
    refs.exportJsonSettings = document.getElementById('export-json-settings');
    refs.exportMdButton = document.getElementById('export-md-button');
    refs.clearAllButton = document.getElementById('clear-all-button');
    refs.fileInput = document.getElementById('file-input');
    refs.statPages = document.getElementById('stat-pages');
    refs.statNotes = document.getElementById('stat-notes');
    refs.statHighlights = document.getElementById('stat-highlights');
    refs.statStorage = document.getElementById('stat-storage');
    refs.dataSummaryText = document.getElementById('data-summary-text');
    refs.dataBytes = document.getElementById('data-bytes');
    refs.settingTheme = document.getElementById('setting-theme');
    refs.settingSide = document.getElementById('setting-side');
    refs.settingWidth = document.getElementById('setting-width');
    refs.settingWidthLabel = document.getElementById('setting-width-label');
    refs.settingPanelOpen = document.getElementById('setting-panel-open');
    refs.settingSelection = document.getElementById('setting-selection');
    refs.settingBubble = document.getElementById('setting-bubble');
    refs.shortcutDisplay = document.getElementById('shortcut-display');
    refs.aboutVersion = document.getElementById('about-version');
    refs.sideVersion = document.getElementById('side-version');
    refs.dataCard = document.getElementById('data-card');
    refs.toast = document.getElementById('toast');
    refs.dialog = document.getElementById('confirm-dialog');
    refs.dialogTitle = document.getElementById('dialog-title');
    refs.dialogMessage = document.getElementById('dialog-message');
    refs.dialogCancel = document.getElementById('dialog-cancel');
    refs.dialogConfirm = document.getElementById('dialog-confirm');
    refs.pageTemplate = document.getElementById('page-template');
    refs.navItems = Array.from(document.querySelectorAll('.nav-item[data-view]'));
  }

  function bindEvents() {
    for (const item of refs.navItems) {
      item.addEventListener('click', () => switchView(item.dataset.view, true));
    }
    refs.searchInput.addEventListener('input', () => {
      state.query = refs.searchInput.value;
      renderPages();
    });
    refs.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && refs.searchInput.value) {
        refs.searchInput.value = '';
        state.query = '';
        renderPages();
        event.stopPropagation();
      }
    });
    refs.clearSearch.addEventListener('click', () => {
      refs.searchInput.value = '';
      state.query = '';
      renderPages();
      refs.searchInput.focus();
    });
    refs.refreshButton.addEventListener('click', () => loadAll({ toastMessage: '已刷新本地笔记' }));
    refs.retryButton.addEventListener('click', () => loadAll({}));
    refs.exportButton.addEventListener('click', exportJson);
    refs.exportJsonSettings.addEventListener('click', exportJson);
    refs.exportMdButton.addEventListener('click', exportMarkdown);
    refs.importButton.addEventListener('click', () => refs.fileInput.click());
    refs.importButtonSettings.addEventListener('click', () => refs.fileInput.click());
    refs.fileInput.addEventListener('change', handleFilePicked);
    refs.clearAllButton.addEventListener('click', clearAllData);
    refs.pagesList.addEventListener('click', handlePageAction);
    refs.settingTheme.addEventListener('change', () => {
      updateSettings({ theme: refs.settingTheme.value });
      applyTheme();
    });
    refs.settingSide.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-side]');
      if (!button) return;
      updateSettings({ side: button.dataset.side });
      syncSideControl();
    });
    refs.settingWidth.addEventListener('input', () => {
      const width = Number(refs.settingWidth.value);
      refs.settingWidthLabel.textContent = `${width} px`;
      updateSettings({ width });
    });
    refs.settingPanelOpen.addEventListener('change', () => {
      updateSettings({ panelOpen: refs.settingPanelOpen.checked });
    });
    refs.settingSelection.addEventListener('change', () => {
      updateSettings({ selectionToolbar: refs.settingSelection.checked });
    });
    refs.settingBubble.addEventListener('change', () => {
      updateSettings({ showBubble: refs.settingBubble.checked });
    });
    refs.dialogCancel.addEventListener('click', () => resolveDialog(false));
    refs.dialogConfirm.addEventListener('click', () => resolveDialog(true));
    refs.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      resolveDialog(false);
    });
    refs.dialog.addEventListener('close', () => {
      if (state.dialogResolve) resolveDialog(false);
    });
    document.addEventListener('keydown', handleGlobalKeydown);
    document.addEventListener('click', (event) => {
      const action = event.target.closest('[data-open-view]');
      if (!action) return;
      switchView(action.dataset.openView, true);
    });
  }

  function handleGlobalKeydown(event) {
    const target = event.target;
    const isEditing = target && (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    );
    if (event.key === '/' && !isEditing) {
      event.preventDefault();
      if (state.view !== 'notes') switchView('notes', true);
      refs.searchInput.focus();
    }
    if (event.key === 'Escape' && document.activeElement === refs.searchInput) {
      refs.searchInput.blur();
    }
  }

  async function loadAll(options) {
    const opts = options || {};
    state.loading = true;
    refs.loadError.hidden = true;
    if (opts.initial) refs.resultCount.textContent = '正在读取…';
    const response = await sendToBackground('GET_ALL');
    state.loading = false;
    if (!response || !response.ok) {
      refs.loadError.hidden = false;
      refs.loadErrorText.textContent = (response && response.error) || '读取本地笔记失败，请重试。';
      refs.resultCount.textContent = '读取失败';
      return;
    }
    state.pages = Array.isArray(response.list) ? response.list : [];
    state.pagesByKey = new Map(state.pages.map((page) => [page.key, page]));
    state.rawPages = response.pages || {};
    state.settings = C.normalizeSettings(response.settings);
    state.stats = response.stats || calculateStats(state.pages);
    state.bytes = Number(response.bytes) || 0;
    state.appVersion = response.appVersion || C.APP_VERSION;
    state.expanded = new Set(Array.from(state.expanded).filter((key) => state.pagesByKey.has(key)));
    applyTheme();
    populateSettingsControls();
    renderStats();
    renderPages();
    updateViewChrome();
    if (opts.toastMessage) showToast(opts.toastMessage);
  }

  function renderStats() {
    refs.statPages.textContent = String(state.stats.pages || 0);
    refs.statNotes.textContent = String(state.stats.notes || 0);
    refs.statHighlights.textContent = String(state.stats.highlights || 0);
    refs.statStorage.textContent = C.bytesToSize(state.bytes);
    refs.navCount.textContent = String(state.stats.pages || 0);
    refs.dataSummaryText.textContent = `${state.stats.pages || 0} 个页面 · ${state.stats.notes || 0} 条笔记 · ${state.stats.highlights || 0} 处高亮`;
    refs.dataBytes.textContent = C.bytesToSize(state.bytes);
  }

  function renderPages() {
    const query = state.query.trim().toLowerCase();
    const filtered = state.pages.filter((page) => matchesQuery(page, query));
    refs.pagesList.replaceChildren();
    refs.emptyState.hidden = true;
    refs.noResults.hidden = true;

    if (!state.pages.length) {
      refs.resultCount.textContent = '0 个页面';
      refs.emptyState.hidden = false;
      return;
    }
    if (!filtered.length) {
      refs.resultCount.textContent = `0 / ${state.pages.length} 个页面`;
      refs.noResults.hidden = false;
      return;
    }
    refs.resultCount.textContent = query
      ? `${filtered.length} / ${state.pages.length} 个页面`
      : `${state.pages.length} 个页面`;

    const fragment = document.createDocumentFragment();
    for (const page of filtered) {
      fragment.appendChild(buildPageCard(page));
    }
    refs.pagesList.appendChild(fragment);
  }

  function buildPageCard(page) {
    const fragment = refs.pageTemplate.content.cloneNode(true);
    const card = fragment.querySelector('.page-card');
    card.dataset.key = page.key;
    const stats = C.pageStats(page);
    const avatar = fragment.querySelector('.site-avatar');
    avatar.textContent = initialOf(page.url);
    fragment.querySelector('.page-title').textContent = page.title || '未命名页面';
    fragment.querySelector('.page-title').title = page.title || page.url;
    fragment.querySelector('.page-domain').textContent = C.hostnameOf(page.url);
    fragment.querySelector('.page-url').textContent = page.url;
    fragment.querySelector('.page-url').title = page.url;
    fragment.querySelector('.meta-updated').textContent = `更新于 ${C.formatRelativeTime(page.updatedAt)}`;
    fragment.querySelector('.meta-notes').textContent = `${stats.notes} 条笔记`;
    fragment.querySelector('.meta-highlights').textContent = `${stats.highlights} 处高亮`;
    fragment.querySelector('.meta-draft').hidden = !page.draft;
    renderPagePreview(fragment, page);
    const details = fragment.querySelector('.page-details');
    const toggleButton = fragment.querySelector('[data-action="toggle-details"]');
    const isExpanded = state.expanded.has(page.key);
    details.hidden = !isExpanded;
    toggleButton.textContent = isExpanded ? '收起内容' : '展开内容';
    toggleButton.setAttribute('aria-expanded', String(isExpanded));
    if (isExpanded) renderPageDetails(fragment.querySelector('.details-inner'), page);
    return fragment;
  }

  function renderPagePreview(fragment, page) {
    const preview = fragment.querySelector('.page-preview');
    const notes = page.notes || [];
    const highlights = page.highlights || [];
    if (notes.length) {
      for (const note of notes.slice(0, 2)) {
        const row = document.createElement('div');
        row.className = 'preview-note';
        if (note.quote) {
          const bar = document.createElement('span');
          bar.className = 'preview-quote';
          row.appendChild(bar);
        }
        const text = document.createElement('span');
        text.textContent = note.text.replace(/\s+/g, ' ');
        row.appendChild(text);
        preview.appendChild(row);
      }
      if (notes.length > 2) {
        const more = document.createElement('div');
        more.className = 'preview-more';
        more.textContent = `还有 ${notes.length - 2} 条笔记…`;
        preview.appendChild(more);
      }
    } else if (highlights.length) {
      const row = document.createElement('div');
      row.className = 'preview-note';
      const dot = document.createElement('span');
      dot.className = `highlight-swatch ${highlights[0].color || 'yellow'}`;
      row.appendChild(dot);
      const text = document.createElement('span');
      text.textContent = `高亮：${highlights[0].quote}`;
      row.appendChild(text);
      preview.appendChild(row);
    } else if (page.draft) {
      const row = document.createElement('div');
      row.className = 'preview-note';
      const text = document.createElement('span');
      text.textContent = `草稿：${page.draft.replace(/\s+/g, ' ')}`;
      row.appendChild(text);
      preview.appendChild(row);
    }
  }

  function renderPageDetails(container, page) {
    if (container.dataset.rendered === 'true') return;
    container.dataset.rendered = 'true';
    container.replaceChildren();
    const notes = page.notes || [];
    const highlights = page.highlights || [];

    if (page.draft) {
      const draftBlock = buildDetailBlock('草稿（未保存）');
      const note = document.createElement('div');
      note.className = 'detail-note';
      const body = document.createElement('div');
      body.className = 'detail-note-body';
      body.textContent = page.draft;
      note.appendChild(body);
      draftBlock.appendChild(note);
      container.appendChild(draftBlock);
    }

    const notesBlock = buildDetailBlock('页面笔记', notes.length);
    if (!notes.length) {
      notesBlock.appendChild(buildDetailEmpty('这个页面还没有笔记。'));
    } else {
      for (const item of notes) {
        const note = document.createElement('div');
        note.className = 'detail-note';
        const time = document.createElement('div');
        time.className = 'detail-note-time';
        time.textContent = C.formatDateTime(item.createdAt);
        note.appendChild(time);
        if (item.quote) {
          const quote = document.createElement('div');
          quote.className = 'detail-note-quote';
          quote.textContent = item.quote;
          note.appendChild(quote);
        }
        if (item.text) {
          const body = document.createElement('div');
          body.className = 'detail-note-body';
          body.textContent = item.text;
          note.appendChild(body);
        }
        notesBlock.appendChild(note);
      }
    }
    container.appendChild(notesBlock);

    const highlightsBlock = buildDetailBlock('页面高亮', highlights.length);
    if (!highlights.length) {
      highlightsBlock.appendChild(buildDetailEmpty('还没有高亮。在网页中选中文字即可标记。'));
    } else {
      for (const item of highlights) {
        const row = document.createElement('div');
        row.className = 'detail-highlight';
        const swatch = document.createElement('span');
        swatch.className = `highlight-swatch ${item.color || 'yellow'}`;
        row.appendChild(swatch);
        const text = document.createElement('span');
        text.className = 'detail-highlight-text';
        text.textContent = item.quote;
        row.appendChild(text);
        if (item.noteId) {
          const mark = document.createElement('span');
          mark.className = 'detail-highlight-note';
          mark.textContent = '已关联笔记';
          row.appendChild(mark);
        }
        highlightsBlock.appendChild(row);
      }
    }
    container.appendChild(highlightsBlock);
  }

  function buildDetailBlock(title, count) {
    const block = document.createElement('section');
    const heading = document.createElement('div');
    heading.className = 'detail-block-title';
    heading.textContent = title;
    if (typeof count === 'number') {
      const badge = document.createElement('span');
      badge.textContent = String(count);
      heading.appendChild(badge);
    }
    block.appendChild(heading);
    return block;
  }

  function buildDetailEmpty(text) {
    const empty = document.createElement('div');
    empty.className = 'detail-empty';
    empty.textContent = text;
    return empty;
  }

  function handlePageAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const card = button.closest('.page-card');
    if (!card) return;
    const page = state.pagesByKey.get(card.dataset.key);
    if (!page) return;
    const action = button.dataset.action;
    if (action === 'toggle-details') {
      const details = card.querySelector('.page-details');
      const willOpen = details.hidden;
      if (willOpen) {
        state.expanded.add(page.key);
        renderPageDetails(card.querySelector('.details-inner'), page);
        details.hidden = false;
        button.textContent = '收起内容';
        button.setAttribute('aria-expanded', 'true');
      } else {
        state.expanded.delete(page.key);
        details.hidden = true;
        button.textContent = '展开内容';
        button.setAttribute('aria-expanded', 'false');
      }
      return;
    }
    if (action === 'open-url') {
      openPage(page);
      return;
    }
    if (action === 'copy-page') {
      copyPageToClipboard(page);
      return;
    }
    if (action === 'delete-page') {
      deletePage(page);
    }
  }

  async function openPage(page) {
    try {
      await chrome.tabs.create({ url: page.url });
    } catch (error) {
      showToast('无法打开这个网页，请检查地址', { error: true });
    }
  }

  async function copyPageToClipboard(page) {
    const text = pageToPlainText(page);
    const success = await copyText(text);
    showToast(success ? '这个页面的全部笔记已复制' : '复制失败，请检查剪贴板权限', { error: !success });
  }

  async function deletePage(page) {
    const confirm = await showConfirm({
      title: '删除这个页面的全部内容？',
      message: `“${page.title}”的笔记、草稿与高亮将从本机永久删除。\n\n如果只是想让页面干净一点，可以先在笔记面板里单独删除某一条。`,
      confirmText: '删除此页笔记',
      danger: true
    });
    if (!confirm) return;
    const response = await sendToBackground('DELETE_PAGE', { url: page.key });
    if (!response || !response.ok) {
      showToast((response && response.error) || '删除失败', { error: true });
      return;
    }
    state.expanded.delete(page.key);
    await loadAll({ toastMessage: '页面笔记已删除' });
  }

  function switchView(view, updateHash) {
    const next = view === 'settings' ? 'settings' : 'notes';
    state.view = next;
    refs.notesView.hidden = next !== 'notes';
    refs.settingsView.hidden = next !== 'settings';
    refs.notesActions.hidden = next !== 'notes';
    for (const item of refs.navItems) {
      item.classList.toggle('is-active', item.dataset.view === next);
    }
    const meta = VIEW_META[next];
    refs.pageEyebrow.textContent = meta.eyebrow;
    refs.pageHeading.textContent = meta.heading;
    refs.pageSubheading.textContent = meta.subheading;
    if (next === 'notes') {
      renderPages();
    }
    if (updateHash) {
      const desired = next === 'notes' ? 'notes' : 'settings';
      if (location.hash !== `#${desired}`) {
        history.replaceState(null, '', `#${desired}`);
      }
    }
  }

  function handleInitialHash() {
    const hash = (location.hash || '#notes').replace(/^#/, '');
    if (hash === 'settings') {
      switchView('settings', false);
      return;
    }
    if (hash === 'data') {
      switchView('settings', false);
      requestAnimationFrame(() => refs.dataCard.scrollIntoView({ block: 'start', behavior: 'smooth' }));
      return;
    }
    switchView('notes', false);
  }

  function handleHashChange() {
    const hash = (location.hash || '#notes').replace(/^#/, '');
    if (hash === 'settings' || hash === 'data') {
      switchView('settings', false);
      if (hash === 'data') refs.dataCard.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else {
      switchView('notes', false);
    }
  }

  function updateViewChrome() {
    if (state.view === 'notes') switchView('notes', false);
  }

  async function loadShortcut() {
    try {
      chrome.commands.getAll((commands) => {
        if (chrome.runtime.lastError) return;
        const command = (commands || []).find((item) => item.name === 'toggle-panel');
        if (command && command.shortcut) {
          const label = command.shortcut.replace(/\s*\+\s*/g, ' + ');
          refs.shortcutDisplay.textContent = label;
          refs.shortcutDisplay.title = label;
        }
      });
    } catch (error) {
      /* keep default */
    }
  }

  function populateSettingsControls() {
    refs.settingTheme.value = state.settings.theme;
    refs.settingWidth.value = String(state.settings.width);
    refs.settingWidthLabel.textContent = `${state.settings.width} px`;
    refs.settingPanelOpen.checked = state.settings.panelOpen;
    refs.settingSelection.checked = state.settings.selectionToolbar;
    refs.settingBubble.checked = state.settings.showBubble;
    syncSideControl();
    refs.aboutVersion.textContent = state.appVersion;
    refs.sideVersion.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  function syncSideControl() {
    for (const button of refs.settingSide.querySelectorAll('button[data-side]')) {
      button.classList.toggle('is-active', button.dataset.side === state.settings.side);
    }
  }

  function updateSettings(patch) {
    state.settings = C.normalizeSettings({ ...state.settings, ...patch });
    state.pendingSettingsPatch = { ...(state.pendingSettingsPatch || {}), ...patch };
    if (state.settingsTimer) clearTimeout(state.settingsTimer);
    state.settingsTimer = setTimeout(flushSettings, 260);
    applyTheme();
  }

  async function flushSettings() {
    state.settingsTimer = null;
    const patch = state.pendingSettingsPatch;
    state.pendingSettingsPatch = null;
    if (!patch) return;
    const response = await sendToBackground('SET_SETTINGS', { patch });
    if (!response || !response.ok) {
      showToast((response && response.error) || '设置保存失败', { error: true });
      return;
    }
    state.settings = C.normalizeSettings(response.settings);
    applyTheme();
    populateSettingsControls();
  }

  function applyTheme() {
    let theme = state.settings.theme;
    if (theme === 'auto') {
      const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      theme = dark ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  }

  function applyInitialTheme() {
    const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }

  function matchesQuery(page, query) {
    if (!query) return true;
    const pieces = [
      page.title,
      page.url,
      page.draft,
      ...(page.notes || []).map((note) => `${note.text} ${note.quote || ''}`),
      ...(page.highlights || []).map((highlight) => highlight.quote || '')
    ];
    const haystack = pieces.join('\n').toLowerCase();
    return query.split(/\s+/).filter(Boolean).every((term) => haystack.includes(term));
  }

  function initialOf(url) {
    const host = C.hostnameOf(url);
    if (!host) return '页';
    return Array.from(host.replace(/^www\./, ''))[0].toUpperCase();
  }

  function calculateStats(pages) {
    return pages.reduce((result, page) => {
      const stats = C.pageStats(page);
      result.pages += 1;
      result.notes += stats.notes;
      result.highlights += stats.highlights;
      return result;
    }, { pages: 0, notes: 0, highlights: 0 });
  }

  function pageToPlainText(page) {
    const lines = [];
    lines.push(`# ${page.title}`);
    lines.push(page.url);
    lines.push(`更新时间：${C.formatDateTime(page.updatedAt)}`);
    if (page.notes && page.notes.length) {
      lines.push('', '## 笔记');
      page.notes.forEach((note, index) => {
        lines.push('', `### ${index + 1} · ${C.formatDateTime(note.createdAt)}`);
        if (note.quote) lines.push(`> ${note.quote.replace(/\n/g, '\n> ')}`);
        if (note.text) lines.push(note.text);
      });
    }
    if (page.highlights && page.highlights.length) {
      lines.push('', '## 高亮');
      page.highlights.forEach((highlight) => {
        lines.push(`- [${C.HIGHLIGHT_COLOR_LABELS[highlight.color] || '高亮'}] ${highlight.quote}`);
      });
    }
    return `${lines.join('\n')}\n`;
  }

  function buildMarkdownExport() {
    const pages = state.pages;
    const lines = [];
    lines.push('# 鱼笺 · 网页笔记导出');
    lines.push('');
    lines.push(`导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`);
    lines.push(`共 ${pages.length} 个页面，${state.stats.notes} 条笔记，${state.stats.highlights} 处高亮。`);
    lines.push('');
    for (const page of pages) {
      lines.push('---', '');
      lines.push(`## ${page.title}`);
      lines.push('');
      lines.push(`<${page.url}>`);
      lines.push('');
      lines.push(`> 更新于 ${C.formatDateTime(page.updatedAt)}`);
      lines.push('');
      if (page.draft) {
        lines.push('### 未保存草稿', '', page.draft, '');
      }
      if (page.notes && page.notes.length) {
        lines.push(`### 笔记（${page.notes.length}）`, '');
        page.notes.forEach((note, index) => {
          lines.push(`#### ${index + 1}. ${C.formatDateTime(note.createdAt)}`, '');
          if (note.quote) {
            lines.push(`> ${note.quote.replace(/\n/g, '\n> ')}`, '');
          }
          lines.push(note.text, '');
        });
      }
      if (page.highlights && page.highlights.length) {
        lines.push(`### 高亮（${page.highlights.length}）`, '');
        for (const highlight of page.highlights) {
          lines.push(`- **${C.HIGHLIGHT_COLOR_LABELS[highlight.color] || '高亮'}**：${highlight.quote.replace(/\n/g, ' ')}`);
        }
        lines.push('');
      }
    }
    return `${lines.join('\n')}\n`;
  }

  function exportJson() {
    if (!state.pages.length) {
      showToast('还没有可以导出的笔记');
      return;
    }
    try {
      const payload = C.makeExportPayload(state.rawPages, state.settings);
      const content = JSON.stringify(payload, null, 2);
      downloadFile(`fishnote-backup-${fileStamp()}.json`, 'application/json;charset=utf-8', content);
      showToast('JSON 备份已开始下载');
    } catch (error) {
      showToast('生成备份失败，请重试', { error: true });
    }
  }

  function exportMarkdown() {
    if (!state.pages.length) {
      showToast('还没有可以导出的笔记');
      return;
    }
    try {
      const content = buildMarkdownExport();
      downloadFile(`fishnote-notes-${fileStamp()}.md`, 'text/markdown;charset=utf-8', content);
      showToast('Markdown 已开始下载');
    } catch (error) {
      showToast('生成 Markdown 失败，请重试', { error: true });
    }
  }

  function downloadFile(filename, mimeType, content) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function fileStamp() {
    const date = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  }

  async function handleFilePicked() {
    const file = refs.fileInput.files && refs.fileInput.files[0];
    refs.fileInput.value = '';
    if (!file) return;
    if (file.size > C.IMPORT_MAX_BYTES) {
      showToast('备份文件超过 8 MB，无法导入', { error: true });
      return;
    }
    let data = null;
    try {
      const text = await file.text();
      data = JSON.parse(text);
    } catch (error) {
      showToast('文件不是有效的 JSON 备份', { error: true });
      return;
    }
    if (!data || typeof data !== 'object' || !data.pages || typeof data.pages !== 'object') {
      showToast('备份文件缺少 pages 数据，无法识别', { error: true });
      return;
    }
    let normalized;
    try {
      normalized = C.normalizePages(data.pages);
    } catch (error) {
      normalized = {};
    }
    const keys = Object.keys(normalized || {});
    if (!keys.length) {
      showToast('备份里没有有效的网页笔记', { error: true });
      return;
    }
    let notes = 0;
    let highlights = 0;
    for (const page of Object.values(normalized)) {
      const stats = C.pageStats(page);
      notes += stats.notes;
      highlights += stats.highlights;
    }
    const confirmed = await showConfirm({
      title: '合并导入这份备份？',
      message: `文件：${file.name}\n包含 ${keys.length} 个页面、${notes} 条笔记、${highlights} 处高亮。\n\n导入会与本机现有笔记合并，不会删除现有内容。相同笔记以更新时间较新的版本为准。`,
      confirmText: '合并导入',
      danger: false
    });
    if (!confirmed) return;
    const response = await sendToBackground('IMPORT_DATA', { data });
    if (!response || !response.ok) {
      showToast((response && response.error) || '导入失败', { error: true, duration: 4000 });
      return;
    }
    await loadAll({});
    showToast(`已合并 ${response.importedPages} 个页面（新增 ${response.addedPages}，合并 ${response.mergedPages}）`);
  }

  async function clearAllData() {
    if (!state.pages.length) {
      showToast('现在没有可清空的笔记');
      return;
    }
    const confirmed = await showConfirm({
      title: '清空全部网页笔记？',
      message: `将删除本机上的 ${state.stats.pages} 个页面、${state.stats.notes} 条笔记和 ${state.stats.highlights} 处高亮。\n\n这个操作无法撤销。建议先导出 JSON 备份。你的浏览器设置和扩展偏好不会被删除。`,
      confirmText: '清空全部笔记',
      danger: true
    });
    if (!confirmed) return;
    const response = await sendToBackground('CLEAR_PAGES');
    if (!response || !response.ok) {
      showToast((response && response.error) || '清空失败', { error: true });
      return;
    }
    state.expanded.clear();
    await loadAll({ toastMessage: '所有网页笔记已清空' });
  }

  function showConfirm(options) {
    if (state.dialogResolve) resolveDialog(false);
    refs.dialogTitle.textContent = options.title || '确认操作';
    refs.dialogMessage.textContent = options.message || '';
    refs.dialogConfirm.textContent = options.confirmText || '确定';
    refs.dialogConfirm.className = options.danger === false ? 'button' : 'button danger';
    return new Promise((resolve) => {
      state.dialogResolve = resolve;
      if (!refs.dialog.open) refs.dialog.showModal();
      requestAnimationFrame(() => refs.dialogCancel.focus());
    });
  }

  function resolveDialog(result) {
    const resolve = state.dialogResolve;
    if (!resolve) {
      if (refs.dialog.open) refs.dialog.close();
      return;
    }
    state.dialogResolve = null;
    if (refs.dialog.open) refs.dialog.close();
    resolve(Boolean(result));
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
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        textarea.remove();
        return copied;
      } catch (nested) {
        return false;
      }
    }
  }

  function showToast(message, options) {
    const opts = options || {};
    if (state.toastTimer) clearTimeout(state.toastTimer);
    refs.toast.textContent = message;
    refs.toast.classList.toggle('is-error', Boolean(opts.error));
    refs.toast.classList.add('is-show');
    const duration = Number(opts.duration) > 0 ? Number(opts.duration) : (opts.error ? 3800 : 2600);
    state.toastTimer = setTimeout(() => {
      refs.toast.classList.remove('is-show');
      state.toastTimer = null;
    }, duration);
  }

  function handleStorageChange(changes, areaName) {
    if (areaName !== 'local') return;
    const pagesChanged = Boolean(changes[C.STORAGE_KEYS.pages]);
    const settingsChanged = Boolean(changes[C.STORAGE_KEYS.settings]);
    if (!pagesChanged && !settingsChanged) return;
    const active = document.activeElement;
    if (active && active.closest && active.closest('#settings-view')) {
      if (settingsChanged) return;
    }
    if (state.reloadTimer) clearTimeout(state.reloadTimer);
    state.reloadTimer = setTimeout(() => {
      state.reloadTimer = null;
      if (state.dialogResolve) return;
      loadAll({});
    }, 320);
  }

  function sendToBackground(type, payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ ...(payload || {}), type }, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: '扩展后台暂时不可用，请刷新页面重试。' });
            return;
          }
          resolve(response || { ok: false, error: '扩展后台没有响应。' });
        });
      } catch (error) {
        resolve({ ok: false, error: '扩展已重新加载，请刷新页面后再试。' });
      }
    });
  }
})();
