/*
 * 鱼笺 · 网页笔记 v2 — MV3 后台 Service Worker
 *
 * v2 的笔记可以钉在网页任意位置，因此每条笔记都带 anchor：
 * - path + xRatio/yRatio：跟随 DOM 元素
 * - pageX/pageY：DOM 变化时回退到绝对页面坐标
 *
 * 所有写入仍在这里串行处理，避免多标签页并发读改写覆盖数据。
 */
importScripts('shared/common.js');

const C = self.FishNoteCommon;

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
    return page && (page.notes.length || page.highlights.length || page.composerDraft);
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

function pageKeyFromPayload(payload) {
  const raw = payload && typeof payload.url === 'string' ? payload.url : '';
  const key = C.normalizePageKey(raw);
  assert(key, '当前页面不支持批注（仅支持 http / https 页面）');
  return key;
}

function pageTitle(payload, key) {
  return C.cleanPageTitle(payload && payload.title, key);
}

function basePage(key, title) {
  const now = Date.now();
  return {
    key,
    url: key,
    title: C.cleanPageTitle(title, key),
    notes: [],
    highlights: [],
    composerDraft: null,
    createdAt: now,
    updatedAt: now
  };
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
  const normalized = C.normalizePageRecord(page, key);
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
  const key = pageKeyFromPayload(payload);
  const [pages, settings] = await Promise.all([readPages(), readSettings()]);
  const existing = pages[key];
  const page = existing
    ? { ...existing, isNew: false }
    : { ...C.emptyPage(key, pageTitle(payload, key)), isNew: true };
  return { ok: true, page, settings, supported: true };
}

async function handleSaveComposerDraft(payload) {
  return enqueueWrite(async () => {
    const key = pageKeyFromPayload(payload);
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const incoming = payload.draft;
    let normalizedDraft = null;
    if (C.isPlainObject(incoming)) {
      normalizedDraft = C.normalizeComposerDraft({
        ...incoming,
        updatedAt: Date.now()
      });
      assert(incoming.text === '' || normalizedDraft, '便签草稿内容为空或位置无效');
    }
    if (!normalizedDraft) {
      page.composerDraft = null;
    } else {
      page.composerDraft = normalizedDraft;
      // 草稿里的高亮引用必须仍然存在。
      if (page.composerDraft.highlightId && !findHighlight(page, page.composerDraft.highlightId)) {
        page.composerDraft.highlightId = null;
      }
    }
    page.updatedAt = Date.now();
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved };
  });
}

async function handleTouchPage(payload) {
  return enqueueWrite(async () => {
    const key = pageKeyFromPayload(payload);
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
    const key = pageKeyFromPayload(payload);
    const text = C.safeString(payload.text, C.NOTE_MAX_LENGTH).trim();
    assert(text, '便签内容不能为空');
    const anchor = C.normalizeAnchor(payload.anchor);
    assert(anchor, '便签位置无效，请重新放置');
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const now = Date.now();
    let quote = C.safeString(payload.quote, C.QUOTE_MAX_LENGTH).trim();
    let highlightId = C.safeString(payload.highlightId, 120) || null;
    const highlight = findHighlight(page, highlightId);
    if (highlight) {
      quote = highlight.quote;
      for (const oldNote of page.notes) {
        if (oldNote.highlightId === highlightId) oldNote.highlightId = null;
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
      anchor,
      createdAt: now,
      updatedAt: now
    };
    page.notes.unshift(note);
    page.composerDraft = null;
    page.updatedAt = now;
    if (highlight) highlight.noteId = note.id;
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved, note };
  });
}

async function handleUpdateNote(payload) {
  return enqueueWrite(async () => {
    const key = pageKeyFromPayload(payload);
    const noteId = C.safeString(payload.noteId, 120);
    assert(noteId, '缺少便签标识');
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const note = page.notes.find((item) => item.id === noteId);
    assert(note, '这条便签已不存在，请刷新页面');
    let recognized = false;
    let changed = false;

    if (Object.prototype.hasOwnProperty.call(payload, 'text')) {
      recognized = true;
      const text = C.safeString(payload.text, C.NOTE_MAX_LENGTH).trim();
      assert(text, '便签内容不能为空');
      if (note.text !== text) {
        note.text = text;
        changed = true;
      }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'collapsed')) {
      recognized = true;
      const collapsed = payload.collapsed === true;
      if (note.collapsed !== collapsed) {
        note.collapsed = collapsed;
        changed = true;
      }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'width')) {
      recognized = true;
      if (payload.width === null) {
        if (note.width !== null) {
          note.width = null;
          changed = true;
        }
      } else {
        const width = Number(payload.width);
        assert(Number.isFinite(width), '便签宽度无效');
        const normalized = C.clampInt(width, C.NOTE_MIN_WIDTH, C.NOTE_MAX_WIDTH, C.NOTE_MIN_WIDTH);
        if (note.width !== normalized) {
          note.width = normalized;
          changed = true;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'height')) {
      recognized = true;
      if (payload.height === null) {
        if (note.height !== null) {
          note.height = null;
          changed = true;
        }
      } else {
        const height = Number(payload.height);
        assert(Number.isFinite(height), '便签高度无效');
        const normalized = C.clampInt(height, C.NOTE_MIN_HEIGHT, C.NOTE_MAX_HEIGHT, C.NOTE_MIN_HEIGHT);
        if (note.height !== normalized) {
          note.height = normalized;
          changed = true;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'offsetX') || Object.prototype.hasOwnProperty.call(payload, 'offsetY')) {
      recognized = true;
      const hasX = Object.prototype.hasOwnProperty.call(payload, 'offsetX');
      const hasY = Object.prototype.hasOwnProperty.call(payload, 'offsetY');
      assert(hasX && hasY, '便签偏移量必须同时提供');
      if (payload.offsetX === null && payload.offsetY === null) {
        if (note.offsetX !== null || note.offsetY !== null) {
          note.offsetX = null;
          note.offsetY = null;
          changed = true;
        }
      } else {
        const x = Number(payload.offsetX);
        const y = Number(payload.offsetY);
        assert(Number.isFinite(x) && Number.isFinite(y), '便签偏移量无效');
        const offsetX = C.clampInt(x, -C.NOTE_OFFSET_LIMIT, C.NOTE_OFFSET_LIMIT, 17);
        const offsetY = C.clampInt(y, -C.NOTE_OFFSET_LIMIT, C.NOTE_OFFSET_LIMIT, -13);
        if (note.offsetX !== offsetX || note.offsetY !== offsetY) {
          note.offsetX = offsetX;
          note.offsetY = offsetY;
          changed = true;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'anchor')) {
      recognized = true;
      const anchor = C.normalizeAnchor(payload.anchor);
      assert(anchor, '便签位置无效');
      note.anchor = anchor;
      changed = true;
    }

    assert(recognized, '没有需要更新的便签内容');
    if (!changed) {
      return { ok: true, page, note };
    }
    note.updatedAt = Date.now();
    page.updatedAt = note.updatedAt;
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved, note };
  });
}

async function handleDeleteNote(payload) {
  return enqueueWrite(async () => {
    const key = pageKeyFromPayload(payload);
    const noteId = C.safeString(payload.noteId, 120);
    assert(noteId, '缺少便签标识');
    const pages = await readPages();
    const page = pages[key];
    assert(page, '页面批注不存在');
    const index = page.notes.findIndex((item) => item.id === noteId);
    assert(index >= 0, '这条便签已不存在');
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
    const key = pageKeyFromPayload(payload);
    const source = payload.highlight;
    assert(C.isPlainObject(source), '高亮数据无效');
    const quote = C.safeString(source.quote, C.QUOTE_MAX_LENGTH).trim();
    assert(quote, '没有可高亮的文字');
    const pages = await readPages();
    const page = getOrBasePage(pages, key, pageTitle(payload, key));
    const color = C.HIGHLIGHT_COLORS.includes(source.color) ? source.color : 'yellow';
    const start = C.normalizeTextPoint(source.start);
    const end = C.normalizeTextPoint(source.end);
    assert(start && end, '高亮位置无效，请重新选择文字');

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
      prefix: C.safeString(source.prefix, 160),
      suffix: C.safeString(source.suffix, 160),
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
    const key = pageKeyFromPayload(payload);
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
    if (page.composerDraft && page.composerDraft.highlightId === highlightId) {
      page.composerDraft.highlightId = null;
    }
    page.updatedAt = Date.now();
    const saved = putPage(pages, page, key);
    await writePages(pages);
    return { ok: true, page: saved };
  });
}

async function handleDeletePage(payload) {
  return enqueueWrite(async () => {
    const key = pageKeyFromPayload(payload);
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
    const allowed = ['theme', 'layerOpen', 'selectionToolbar', 'defaultHighlightColor', 'panelWidth'];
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
    return Number(await chrome.storage.local.getBytesInUse(null)) || 0;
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
    if (page.composerDraft) result.drafts += 1;
    return result;
  }, { pages: 0, notes: 0, highlights: 0, drafts: 0 });
  return { ok: true, pages, list, settings, stats, bytes, appVersion: C.APP_VERSION };
}

async function handleImportData(payload) {
  return enqueueWrite(async () => {
    const data = payload.data;
    assert(C.isPlainObject(data), '导入文件格式不正确');
    const rawPages = C.isPlainObject(data.pages) ? data.pages : null;
    assert(rawPages, '导入文件中没有页面批注数据');
    let sourceText = '';
    try {
      sourceText = JSON.stringify(rawPages);
    } catch (error) {
      sourceText = '';
    }
    assert(
      sourceText && new TextEncoder().encode(sourceText).length <= C.IMPORT_MAX_BYTES,
      '导入文件过大（上限 8 MB）'
    );
    const incoming = C.normalizePages(rawPages);
    const incomingKeys = Object.keys(incoming);
    assert(incomingKeys.length > 0, '导入文件中没有有效的网页批注');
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
    return { ok: true, importedPages: incomingKeys.length, addedPages, mergedPages };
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
    case 'SAVE_COMPOSER_DRAFT':
      return handleSaveComposerDraft(payload);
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
        console.warn('[鱼笺 v2] 后台操作失败', error);
      }
      sendResponse({ ok: false, error: messageText });
    });
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  ensureInstalled().catch((error) => console.warn('[鱼笺 v2] 初始化失败', error));
});

chrome.runtime.onStartup.addListener(() => {
  ensureInstalled().catch(() => undefined);
});

async function flashUnsupportedBadge(tabId) {
  try {
    if (!tabId) return;
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#0f766e' });
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: '此页面不支持网页批注，请打开普通网页' });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: '' }).catch(() => undefined);
    }, 2200);
  } catch (error) {
    /* 受限页可能不允许角标 */
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-layer' && command !== 'quick-note') return;
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.id) return;
    try {
      if (command === 'toggle-layer') {
        await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_LAYER', focusAction: true });
      } else {
        await chrome.tabs.sendMessage(tab.id, { type: 'START_PLACING' });
      }
    } catch (error) {
      await flashUnsupportedBadge(tab.id);
    }
  } catch (error) {
    console.warn('[鱼笺 v2] 快捷键处理失败', error);
  }
});

ensureInstalled().catch(() => undefined);
