/* 鱼笺 · 网页笔记 — 工具栏弹窗 */
(function () {
  'use strict';

  const C = globalThis.FishNoteCommon;
  if (!C) return;

  const refs = {};
  let activeTab = null;
  let supported = false;
  let currentLayerOpen = false;

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    cacheRefs();
    applyInitialTheme();
    const shortcut = await getShortcutLabel('toggle-layer');
    if (shortcut) refs.shortcut.textContent = shortcut;
    const quickShortcut = await getShortcutLabel('quick-note');
    if (quickShortcut) refs.shortcutQuick.textContent = quickShortcut;
    refs.version.textContent = `v${chrome.runtime.getManifest().version}`;
    bindActions();
    await hydrate();
  }

  function cacheRefs() {
    refs.loading = document.getElementById('loading');
    refs.pageSection = document.getElementById('page-section');
    refs.pageAvatar = document.getElementById('page-avatar');
    refs.pageTitle = document.getElementById('page-title');
    refs.pageUrl = document.getElementById('page-url');
    refs.pageBadge = document.getElementById('page-badge');
    refs.unsupported = document.getElementById('unsupported');
    refs.unsupportedDesc = document.getElementById('unsupported-desc');
    refs.stats = document.getElementById('stats');
    refs.noteCount = document.getElementById('note-count');
    refs.highlightCount = document.getElementById('highlight-count');
    refs.error = document.getElementById('error');
    refs.openPanel = document.getElementById('open-panel');
    refs.openPanelLabel = document.getElementById('open-panel-label');
    refs.openLibrary = document.getElementById('open-library');
    refs.settingsButton = document.getElementById('settings-button');
    refs.shortcut = document.getElementById('shortcut');
    refs.shortcutQuick = document.getElementById('shortcut-quick');
    refs.version = document.getElementById('version');
  }

  function bindActions() {
    refs.openPanel.addEventListener('click', openPanel);
    refs.openLibrary.addEventListener('click', () => openDashboard('notes'));
    refs.settingsButton.addEventListener('click', () => openDashboard('settings'));
  }

  async function hydrate() {
    refs.loading.hidden = false;
    refs.pageSection.hidden = true;
    refs.stats.hidden = true;
    refs.unsupported.hidden = true;
    refs.error.hidden = true;

    const settings = await readSettings();
    applyTheme(settings);

    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      activeTab = tabs && tabs[0] ? tabs[0] : null;
    } catch (error) {
      activeTab = null;
    }

    if (!activeTab || !activeTab.id) {
      showUnsupported('没有找到当前标签页，请重新打开弹窗。');
      return;
    }

    const pageKey = C.normalizePageKey(activeTab.url || '');
    supported = Boolean(pageKey);
    renderPageIdentity(activeTab, pageKey);

    if (!supported) {
      showUnsupported(pageUnsupportedReason(activeTab.url || ''));
      return;
    }

    const response = await sendToBackground('GET_PAGE', {
      url: activeTab.url,
      title: activeTab.title || ''
    });
    if (!response || !response.ok) {
      showError((response && response.error) || '读取本地笔记失败，请刷新页面后重试。');
      showSupportedShell();
      refs.noteCount.textContent = '0';
      refs.highlightCount.textContent = '0';
      return;
    }

    showSupportedShell();
    const stats = C.pageStats(response.page);
    refs.noteCount.textContent = String(stats.notes);
    refs.highlightCount.textContent = String(stats.highlights);
    refs.pageBadge.textContent = stats.total > 0 ? `${stats.total} 条` : '新页面';
    refs.pageBadge.title = stats.total > 0 ? '当前页面已有本地批注' : '当前页面还没有批注';
    currentLayerOpen = response.settings && response.settings.layerOpen === true;
    updateLayerButton();
  }

  function renderPageIdentity(tab, pageKey) {
    const title = (tab && tab.title) || '当前页面';
    refs.pageTitle.textContent = title;
    refs.pageTitle.title = title;
    const url = (tab && tab.url) || pageKey || '';
    let display = '';
    if (pageKey) {
      const host = C.hostnameOf(pageKey);
      const path = C.pathOf(pageKey);
      display = path === '首页' ? `${host} · 首页` : `${host} · ${path}`;
    } else {
      display = url.replace(/^https?:\/\//, '');
    }
    refs.pageUrl.textContent = display;
    refs.pageUrl.title = url;
    const host = pageKey ? C.hostnameOf(pageKey) : '';
    refs.pageAvatar.textContent = host ? Array.from(host)[0].toUpperCase() : '页';
    refs.pageSection.hidden = false;
  }

  function updateLayerButton() {
    if (!refs.openPanelLabel) return;
    refs.openPanelLabel.textContent = currentLayerOpen ? '收起整页批注' : '打开整页批注';
  }

  function showSupportedShell() {
    refs.loading.hidden = true;
    refs.unsupported.hidden = true;
    refs.stats.hidden = false;
    refs.openPanel.disabled = false;
    updateLayerButton();
  }

  function showUnsupported(description) {
    refs.loading.hidden = true;
    refs.pageSection.hidden = false;
    refs.stats.hidden = true;
    refs.unsupported.hidden = false;
    refs.unsupportedDesc.textContent = description;
    refs.openPanel.disabled = true;
    refs.openPanelLabel.textContent = '此页面不可用';
    refs.error.hidden = true;
  }

  function showError(message) {
    refs.loading.hidden = true;
    refs.unsupported.hidden = true;
    refs.error.hidden = false;
    refs.error.textContent = message;
  }

  function pageUnsupportedReason(url) {
    if (/^chrome-extension:\/\//i.test(url)) {
      return '扩展自己的页面不叠加批注层。请切换到普通网页。';
    }
    if (/^chrome:\/\//i.test(url) || /^edge:\/\//i.test(url)) {
      return '浏览器内部页面（chrome://、edge:// 等）不允许扩展注入批注层。打开普通网页后即可使用。';
    }
    if (/^file:\/\//i.test(url)) {
      return '本地文件页面默认不加载扩展。你可以在扩展管理页开启“允许访问文件网址”，或通过本地服务器打开这个页面。';
    }
    if (/\.pdf($|[?#])/i.test(url)) {
      return '这是 PDF 文件。部分 PDF 阅读器不允许叠加扩展批注层，可在普通 HTML 页面使用。';
    }
    return '这个地址不支持网页批注。目前只支持 http / https 普通网页。';
  }

  async function openPanel() {
    if (!activeTab || !activeTab.id || !supported) return;
    refs.openPanel.disabled = true;
    refs.openPanelLabel.textContent = currentLayerOpen ? '正在收起…' : '正在打开…';
    try {
      await chrome.tabs.sendMessage(activeTab.id, {
        type: currentLayerOpen ? 'CLOSE_LAYER' : 'OPEN_LAYER'
      });
      window.close();
    } catch (error) {
      refs.openPanel.disabled = false;
      updateLayerButton();
      showError('没有连接到当前页面的鱼笺。请刷新网页后再试；如果刚安装或更新了扩展，这一步通常是必需的。');
    }
  }

  async function openDashboard(hash) {
    const safeHash = ['notes', 'settings', 'data'].includes(hash) ? hash : 'notes';
    try {
      await chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard/dashboard.html#${safeHash}`) });
      window.close();
    } catch (error) {
      showError('无法打开全部笔记页，请重试。');
    }
  }

  async function readSettings() {
    try {
      const data = await chrome.storage.local.get(C.STORAGE_KEYS.settings);
      return C.normalizeSettings(data[C.STORAGE_KEYS.settings] || {});
    } catch (error) {
      return C.normalizeSettings({});
    }
  }

  function applyInitialTheme() {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = prefersDark ? 'dark' : 'light';
  }

  function applyTheme(settings) {
    let theme = settings && settings.theme ? settings.theme : 'auto';
    if (theme === 'auto') {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      theme = prefersDark ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  }

  function getShortcutLabel(commandName) {
    return new Promise((resolve) => {
      try {
        chrome.commands.getAll((commands) => {
          if (chrome.runtime.lastError) {
            resolve('');
            return;
          }
          const command = (commands || []).find((item) => item.name === (commandName || 'toggle-layer'));
          const shortcut = command && command.shortcut ? command.shortcut : '';
          resolve(shortcut ? shortcut.replace(/\s*\+\s*/g, ' + ') : '');
        });
      } catch (error) {
        resolve('');
      }
    });
  }

  function sendToBackground(type, payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ ...(payload || {}), type }, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: '扩展后台暂时不可用，请稍后重试。' });
            return;
          }
          resolve(response || { ok: false, error: '扩展后台没有响应。' });
        });
      } catch (error) {
        resolve({ ok: false, error: '扩展已重新加载，请关闭弹窗后重试。' });
      }
    });
  }
})();

