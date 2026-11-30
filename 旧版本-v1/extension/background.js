/*
 * 鱼笺 · 网页笔记 — MV3 后台 Service Worker
 *
 * 所有笔记读写都经过这里串行处理：
 * - 避免多个标签页同时写 chrome.storage.local 造成覆盖
 * - 统一做字段清洗、数量限制与错误转换
 * - 页面脚本、弹窗、全部笔记页均通过 runtime message 调用
 */
importScripts('shared/common.js');

const C = self.FishNoteCommon;

const WRITE_KEYS = new Set([
  'SAVE_DRAFT',
  'TOUCH_PAGE',
  'ADD_NOTE',
  'UPDATE_NOTE',
  'DELETE_NOTE',
  'ADD_HIGHLIGHT',
  'DELETE_HIGHLIGHT',
  'DELETE_PAGE',
  'IMPORT_DATA',
  'CLEAR_PAGES'
]);

let writeQueue = Promise.resolve();

function enqueueWrite(task) {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserError';
  }
}

function assert(condition, message) {
  if (!condition) throw new UserError(message);
}

async function readRawPages() {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.pages);
  return data[C.STORAGE_KEYS.pages] || {};
}

async function readPages() {
  return C.normalizePages(await readRawPages());
}

async function writePages(pages) {
  const key = C.STORAGE_KEYS.pages;
  const hasContent = Object.values(pages).some((page) => {
    return page && (page.notes.length || page.highlights.length || page.draft.trim());
  });
  if (hasContent) {
    await chrome.storage.local.set({ [key]: pages });
  } else {
    await chrome.storage.local.remove(key);
  }
}

async function readSettings() {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.settings);
  return C.normalizeSettings(data[C.STORAGE_KEYS.settings] || {});
}

async function writeSettings(settings) {
  await chrome.storage.local.set({ [C.STORAGE_KEYS.settings]: settings });
}

async function readSchema() {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.schema);
  return data[C.STORAGE_KEYS.schema] || null;
}

async function ensureInstalled() {
  const [raw, schema] = await Promise.all([
    chrome.storage.local.get(C.STORAGE_KEYS.settings),
    readSchema()
  ]);
  const patch = {};
  if (!raw[C.STORAGE_KEYS.settings]) {
    patch[C.STORAGE_KEYS.settings] = C.normalizeSettings({});
  }
  if (!schema) {
    patch[C.STORAGE_KEYS.schema] = {
      version: C.SCHEMA_VERSION,
      installedAt: Date.now(),
      appVersion: C.APP_VERSION
    };
  }
  if (Object.keys(patch).length) {
    await chrome.storage.local.set(patch);
  }
}

function pageUrlFromPayload(payload) {
  const raw = payload && typeof payload.url === 'string' ? payload.url : '';
  const key = C.normalizePageKey(raw);
  assert(key, '当前页面不支持笔记（仅支持 http / https 页面）');
  return key;
}

function basePage(key, title) {
  const now = Date.now();
  return {
    key,
    url: key,
    title: C.cleanPageTitle(title, key),
    notes: [],
    highlights: [],
    draft: '',
    createdAt: now,
    updatedAt: now
  };
}

function pageTitle(payload, key) {
  return C.cleanPageTitle(payload && payload.title, key);
}

function pruneAndNormalize(page, key) {
  // normalizePageRecord 在没有任何内容时返回 null，用来顺手清理空记录。
  const normalized = C.normalizePageRecord(page, key);
  return normalized;
}

function getOrBasePage(pages, key, title) {
  const existing = pages[key];
  if (existing) {
    if (title) existing.title = title;
    return existing;
  }
  return basePage(key, title);
}

function putPage(pages, page, key) {
  const normalized = pruneAndNormalize(page, key);
  if (normalized) {
    normalized.updatedAt = Math.max(normalized.updatedAt || 0, page.updatedAt || 0);
    pages[key] = normalized;
  } else {
    delete pages[key];
  }
  return normalized || C.emptyPage(key, page.title);
}

function newId(prefix) {
  if (self.crypto && typeof self.crypto.randomUUID === 'function') {
    return `${prefix}_${self.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function findHighlight(page, highlightId) {
  if (!highlightId) return null;
  return page.highlights.find((item) => item.id === highlightId) || null;
}

async function handleGetPage(payload) {
  const key = pageUrlFromPayload(payload);
  const [pages, settings] = await Promise.all([readPages(), readSettings()]);
  const existing = pages[key];
  const page = existing
    ? { ...existing, isNew: false }
    : {
        ...C.emptyPage(key, pageTitle(payload, key)),
        isNew: true
      };
  return {
    ok: true,
    page,
    settings,
    supported: true
  };
}

async function handleSaveDraft(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const draft = C.safeString(payload.draft, C.NOTE_MAX_LENGTH);
    if (page.draft === draft) {
      return { ok: true, page: pruneAndNormalize(page, key) || C.emptyPage(key, page.title) };
    }
    page.draft = draft;
    page.updatedAt = Date.now();
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved };
  });
}

async function handleTouchPage(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const pages = await readPages();
    const existing = pages[key];
    if (!existing) return { ok: true, touched: false };
    const title = pageTitle(payload, key);
    if (existing.title === title) return { ok: true, touched: false };
    existing.title = title;
    pages[key] = existing;
    await writePages(pages);
    return { ok: true, touched: true, page: existing };
  });
}

async function handleAddNote(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const text = C.safeString(payload.text, C.NOTE_MAX_LENGTH).trim();
    assert(text, '笔记内容不能为空');
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const now = Date.now();
    let quote = C.safeString(payload.quote, C.QUOTE_MAX_LENGTH).trim();
    let highlightId = C.safeString(payload.highlightId, 120) || null;
    const highlight = findHighlight(page, highlightId);
    if (highlight) {
      quote = highlight.quote;
      // 一段高亮只关联一条笔记；若已有旧关联则解除，避免两侧指向不一致。
      for (const note of page.notes) {
        if (note.highlightId === highlightId) note.highlightId = null;
      }
      highlight.noteId = null;
    } else {
      highlightId = null;
    }
    const note = {
      id: newId('note'),
      text,
      quote,
      highlightId,
      createdAt: now,
      updatedAt: now
    };
    page.notes.unshift(note);
    page.draft = '';
    page.updatedAt = now;
    if (highlight) highlight.noteId = note.id;
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved, note };
  });
}

async function handleUpdateNote(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const noteId = C.safeString(payload.noteId, 120);
    assert(noteId, '缺少笔记标识');
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const note = page.notes.find((item) => item.id === noteId);
    assert(note, '这条笔记已不存在，请刷新面板');
    const text = C.safeString(payload.text, C.NOTE_MAX_LENGTH).trim();
    assert(text, '笔记内容不能为空');
    note.text = text;
    note.updatedAt = Date.now();
    page.updatedAt = note.updatedAt;
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved, note };
  });
}

async function handleDeleteNote(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const noteId = C.safeString(payload.noteId, 120);
    assert(noteId, '缺少笔记标识');
    const pages = await readPages();
    const page = pages[key];
    assert(page, '页面笔记不存在');
    const index = page.notes.findIndex((item) => item.id === noteId);
    assert(index >= 0, '这条笔记已不存在');
    page.notes.splice(index, 1);
    for (const highlight of page.highlights) {
      if (highlight.noteId === noteId) highlight.noteId = null;
    }
    page.updatedAt = Date.now();
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved };
  });
}

async function handleAddHighlight(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const source = payload.highlight;
    assert(C.isPlainObject(source), '高亮数据无效');
    const quote = C.safeString(source.quote, C.QUOTE_MAX_LENGTH).trim();
    assert(quote, '没有可高亮的文字');
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const color = C.HIGHLIGHT_COLORS.includes(source.color) ? source.color : 'yellow';
    const normalizedSource = C.normalizeHighlight(source);
    const start = normalizedSource.start;
    const end = normalizedSource.end;

    // 同一个选择框重复点高亮时直接复用，避免叠出多层颜色。
    const duplicate = page.highlights.find((item) => {
      return item.quote === quote &&
        item.start && start && item.end && end &&
        item.start.path === start.path &&
        item.start.offset === start.offset &&
        item.end.path === end.path &&
        item.end.offset === end.offset;
    });
    if (duplicate) {
      return { ok: true, page, highlight: duplicate, duplicate: true };
    }

    const now = Date.now();
    const highlight = {
      id: newId('hl'),
      color,
      quote,
      prefix: C.safeString(source.prefix, 120),
      suffix: C.safeString(source.suffix, 120),
      start,
      end,
      noteId: null,
      createdAt: now
    };
    page.highlights.unshift(highlight);
    page.updatedAt = now;
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved, highlight };
  });
}

async function handleDeleteHighlight(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const highlightId = C.safeString(payload.highlightId, 120);
    assert(highlightId, '缺少高亮标识');
    const pages = await readPages();
    const page = pages[key];
    assert(page, '页面高亮不存在');
    const index = page.highlights.findIndex((item) => item.id === highlightId);
    assert(index >= 0, '这条高亮已不存在');
    page.highlights.splice(index, 1);
    for (const note of page.notes) {
      if (note.highlightId === highlightId) note.highlightId = null;
    }
    page.updatedAt = Date.now();
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved };
  });
}

async function handleDeletePage(payload) {
  return enqueueWrite(async () => {
    const key = pageUrlFromPayload(payload);
    const pages = await readPages();
    if (!pages[key]) return { ok: true, deleted: false };
    delete pages[key];
    await writePages(pages);
    return { ok: true, deleted: true };
  });
}

async function handleSetSettings(payload) {
  return enqueueWrite(async () => {
    const current = await readSettings();
    const patch = C.isPlainObject(payload.patch) ? payload.patch : {};
    const merged = { ...current };
    const allowed = [
      'theme', 'side', 'width', 'panelOpen', 'showBubble',
      'selectionToolbar', 'defaultHighlightColor'
    ];
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) merged[key] = patch[key];
    }
    const settings = C.normalizeSettings(merged);
    await writeSettings(settings);
    return { ok: true, settings };
  });
}

async function getStorageBytes() {
  try {
    const bytes = await chrome.storage.local.getBytesInUse(null);
    return Number(bytes) || 0;
  } catch (error) {
    return 0;
  }
}

async function handleGetAll() {
  const [pages, settings, bytes] = await Promise.all([
    readPages(),
    readSettings(),
    getStorageBytes()
  ]);
  const list = Object.values(pages).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const stats = list.reduce((result, page) => {
    const item = C.pageStats(page);
    result.pages += 1;
    result.notes += item.notes;
    result.highlights += item.highlights;
    return result;
  }, { pages: 0, notes: 0, highlights: 0 });
  return {
    ok: true,
    pages,
    list,
    settings,
    stats,
    bytes,
    appVersion: C.APP_VERSION
  };
}

async function handleImportData(payload) {
  return enqueueWrite(async () => {
    const data = payload.data;
    assert(C.isPlainObject(data), '导入文件格式不正确');
    const rawPages = C.isPlainObject(data.pages) ? data.pages : null;
    assert(rawPages, '导入文件中没有页面笔记数据');

    let sourceText = '';
    try {
      sourceText = JSON.stringify(rawPages);
    } catch (error) {
      sourceText = '';
    }
    assert(sourceText && new TextEncoder().encode(sourceText).length <= C.IMPORT_MAX_BYTES, '导入文件过大（上限 8 MB）');

    const incoming = C.normalizePages(rawPages);
    const incomingKeys = Object.keys(incoming);
    assert(incomingKeys.length > 0, '导入文件中没有有效的网页笔记');

    const existing = await readPages();
    let addedPages = 0;
    let mergedPages = 0;
    for (const key of incomingKeys) {
      if (existing[key]) {
        existing[key] = C.mergePageRecords(existing[key], incoming[key]);
        mergedPages += 1;
      } else {
        existing[key] = incoming[key];
        addedPages += 1;
      }
    }
    await writePages(existing);
    return {
      ok: true,
      importedPages: incomingKeys.length,
      addedPages,
      mergedPages
    };
  });
}

async function handleClearPages() {
  return enqueueWrite(async () => {
    await chrome.storage.local.remove(C.STORAGE_KEYS.pages);
    return { ok: true };
  });
}

async function handleOpenDashboard(payload) {
  const hash = payload && typeof payload.hash === 'string' ? payload.hash : 'notes';
  const safeHash = ['notes', 'settings', 'data'].includes(hash) ? hash : 'notes';
  const url = chrome.runtime.getURL(`dashboard/dashboard.html#${safeHash}`);
  await chrome.tabs.create({ url });
  return { ok: true };
}

async function handleMessage(message, sender) {
  if (sender && sender.id && sender.id !== chrome.runtime.id) {
    return { ok: false, error: '拒绝来自未知扩展的消息' };
  }
  const type = message && message.type;
  const payload = message || {};
  switch (type) {
    case 'PING':
      return { ok: true, version: C.APP_VERSION };
    case 'GET_PAGE':
      return handleGetPage(payload);
    case 'GET_ALL':
      return handleGetAll();
    case 'SAVE_DRAFT':
      return handleSaveDraft(payload);
    case 'TOUCH_PAGE':
      return handleTouchPage(payload);
    case 'ADD_NOTE':
      return handleAddNote(payload);
    case 'UPDATE_NOTE':
      return handleUpdateNote(payload);
    case 'DELETE_NOTE':
      return handleDeleteNote(payload);
    case 'ADD_HIGHLIGHT':
      return handleAddHighlight(payload);
    case 'DELETE_HIGHLIGHT':
      return handleDeleteHighlight(payload);
    case 'DELETE_PAGE':
      return handleDeletePage(payload);
    case 'SET_SETTINGS':
      return handleSetSettings(payload);
    case 'IMPORT_DATA':
      return handleImportData(payload);
    case 'CLEAR_PAGES':
      return handleClearPages();
    case 'OPEN_DASHBOARD':
      return handleOpenDashboard(payload);
    default:
      return { ok: false, error: `未知操作：${String(type || '')}` };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((result) => sendResponse(result))
    .catch((error) => {
      const messageText = error && error.message ? error.message : '操作失败，请重试';
      if (!(error instanceof UserError)) {
        console.warn('[鱼笺] 后台操作失败', error);
      }
      sendResponse({ ok: false, error: messageText });
    });
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  ensureInstalled().catch((error) => {
    console.warn('[鱼笺] 初始化失败', error);
  });
});

chrome.runtime.onStartup.addListener(() => {
  ensureInstalled().catch(() => undefined);
});

async function flashUnsupportedBadge(tabId) {
  try {
    if (tabId) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#0f766e' });
      await chrome.action.setBadgeText({ tabId, text: '!' });
      await chrome.action.setTitle({ tabId, title: '此页面不支持叠加笔记，可尝试刷新或打开普通网页' });
      setTimeout(() => {
        chrome.action.setBadgeText({ tabId, text: '' }).catch(() => undefined);
      }, 2200);
    }
  } catch (error) {
    /* 某些受限页不允许设置角标，忽略即可 */
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-panel') return;
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.id) return;
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_PANEL', focusComposer: true });
    } catch (error) {
      // chrome://、扩展页、PDF 阅读器等无法注入 content script 的页面
      await flashUnsupportedBadge(tab.id);
    }
  } catch (error) {
    console.warn('[鱼笺] 快捷键处理失败', error);
  }
});

// 首次安装时把 schema 信息也准备好；storage.local 在安装前可能完全为空。
ensureInstalled().catch(() => undefined);
