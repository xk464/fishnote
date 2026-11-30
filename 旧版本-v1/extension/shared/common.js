/*
 * 鱼笺 · 网页笔记 — 共享常量与纯函数
 * 供 MV3 service worker（importScripts）、content script（普通脚本）
 * 以及扩展页面（script 标签）共同使用。
 */
(function (root) {
  'use strict';

  const APP_NAME = '鱼笺';
  const APP_SUBTITLE = '网页笔记';
  const APP_VERSION = '1.0.0';
  const SCHEMA_VERSION = 1;

  const STORAGE_KEYS = Object.freeze({
    settings: 'fishnote.settings.v1',
    pages: 'fishnote.pages.v1',
    schema: 'fishnote.schema.v1'
  });

  const HIGHLIGHT_COLORS = Object.freeze(['yellow', 'green', 'pink', 'blue']);

  const HIGHLIGHT_COLOR_LABELS = Object.freeze({
    yellow: '暖黄',
    green: '青绿',
    pink: '桃粉',
    blue: '雾蓝'
  });

  const DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    theme: 'auto',
    side: 'right',
    width: 384,
    panelOpen: false,
    showBubble: true,
    selectionToolbar: true,
    defaultHighlightColor: 'yellow'
  });

  const NOTE_MAX_LENGTH = 20000;
  const QUOTE_MAX_LENGTH = 4000;
  const TITLE_MAX_LENGTH = 240;
  const PAGE_ARRAY_MAX = 5000;
  const IMPORT_MAX_BYTES = 8 * 1024 * 1024;

  const TRACKING_PARAM_PATTERNS = Object.freeze([
    /^utm_/i,
    /^ga_/i,
    /^pk_/i,
    /^mtm_/i,
    /^hsa_/i,
    /^vero_/i,
    /^oly_/i,
    /^at_/i,
    /^ref_/i
  ]);

  const TRACKING_PARAMS_EXACT = Object.freeze(new Set([
    'gclid', 'dclid', 'fbclid', 'msclkid', 'yclid', 'twclid', 'ttclid',
    'igshid', 'mc_cid', 'mc_eid', 'mkt_tok', '_ga', '_gl', '_hsenc',
    '_hsmi', 'hsctatracking', 'spm', 'scm', 'share_source', 'share_medium',
    'from_source', 'from', 'isappinstalled', 'clicktime', 'enterid'
  ]));

  const DEFAULT_EMPTY_PAGE = Object.freeze({
    notes: [],
    highlights: [],
    draft: ''
  });

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function clampInt(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function safeString(value, maxLength) {
    if (typeof value !== 'string') return '';
    const limit = Number.isFinite(maxLength) ? maxLength : NOTE_MAX_LENGTH;
    return value.replace(/\u0000/g, '').slice(0, limit);
  }

  function cleanSingleLine(value, maxLength) {
    return safeString(value, maxLength)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function uniqueId(prefix) {
    const tag = prefix || 'id';
    try {
      if (root.crypto && typeof root.crypto.randomUUID === 'function') {
        return `${tag}_${root.crypto.randomUUID()}`;
      }
    } catch (error) {
      /* fall through */
    }
    const random = Math.random().toString(36).slice(2, 12);
    return `${tag}_${Date.now().toString(36)}_${random}`;
  }

  function isValidHttpUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (error) {
      return false;
    }
  }

  function isTrackingParam(name) {
    const key = String(name || '').toLowerCase();
    if (TRACKING_PARAMS_EXACT.has(key)) return true;
    return TRACKING_PARAM_PATTERNS.some((pattern) => pattern.test(key));
  }

  /**
   * 将地址归一化为“页面笔记”的键：
   * - 只处理 http / https
   * - 去掉常见跟踪参数，保留会改变内容的查询参数
   * - 普通锚点 #section 不单独生成笔记；#/route、#!/route、#?a=b 视为前端路由保留
   * - 去掉重复 / 与末尾 /
   */
  function normalizePageKey(rawUrl) {
    if (!isValidHttpUrl(rawUrl)) return null;
    try {
      const parsed = new URL(rawUrl);
      parsed.username = '';
      parsed.password = '';

      const rawHash = parsed.hash || '';
      const keepHash = /^#!?\//.test(rawHash) || /^#\?/.test(rawHash) || /^#!/.test(rawHash);
      const routeHash = keepHash ? rawHash : '';

      const params = new URLSearchParams(parsed.search);
      const cleaned = new URLSearchParams();
      for (const [key, value] of params.entries()) {
        if (!isTrackingParam(key)) cleaned.append(key, value);
      }
      const search = cleaned.toString();

      let pathname = parsed.pathname.replace(/\/{2,}/g, '/');
      if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
      if (!pathname) pathname = '/';

      return `${parsed.origin}${pathname}${search ? `?${search}` : ''}${routeHash}`;
    } catch (error) {
      return null;
    }
  }

  function cleanPageTitle(title, fallbackUrl) {
    let result = cleanSingleLine(title, TITLE_MAX_LENGTH);
    if (!result) {
      result = '未命名页面';
      try {
        const parsed = new URL(fallbackUrl);
        result = parsed.hostname.replace(/^www\./, '') || result;
      } catch (error) {
        /* ignore */
      }
    }
    return result;
  }

  function normalizeSettings(input) {
    const source = isPlainObject(input) ? input : {};
    const theme = ['auto', 'light', 'dark'].includes(source.theme) ? source.theme : 'auto';
    const side = source.side === 'left' ? 'left' : 'right';
    const color = HIGHLIGHT_COLORS.includes(source.defaultHighlightColor)
      ? source.defaultHighlightColor
      : 'yellow';
    return {
      schemaVersion: SCHEMA_VERSION,
      theme,
      side,
      width: clampInt(source.width, 312, 560, DEFAULT_SETTINGS.width),
      panelOpen: source.panelOpen === true,
      showBubble: source.showBubble !== false,
      selectionToolbar: source.selectionToolbar !== false,
      defaultHighlightColor: color
    };
  }

  function normalizeAnchorPoint(value) {
    if (!isPlainObject(value)) return null;
    const path = safeString(value.path, 2000).trim();
    const offset = clampInt(value.offset, 0, Number.MAX_SAFE_INTEGER, 0);
    if (!path) return null;
    return { path, offset };
  }

  function normalizeNote(raw, now) {
    if (!isPlainObject(raw)) return null;
    const text = safeString(raw.text, NOTE_MAX_LENGTH).trim();
    const quote = safeString(raw.quote, QUOTE_MAX_LENGTH).trim();
    if (!text && !quote) return null;
    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : (now || Date.now());
    const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : createdAt;
    return {
      id: safeString(raw.id, 120) || uniqueId('note'),
      text,
      quote,
      highlightId: safeString(raw.highlightId, 120) || null,
      createdAt,
      updatedAt
    };
  }

  function normalizeHighlight(raw, now) {
    if (!isPlainObject(raw)) return null;
    const quote = safeString(raw.quote, QUOTE_MAX_LENGTH).trim();
    if (!quote) return null;
    const color = HIGHLIGHT_COLORS.includes(raw.color) ? raw.color : 'yellow';
    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : (now || Date.now());
    return {
      id: safeString(raw.id, 120) || uniqueId('hl'),
      color,
      quote,
      prefix: safeString(raw.prefix, 120),
      suffix: safeString(raw.suffix, 120),
      start: normalizeAnchorPoint(raw.start),
      end: normalizeAnchorPoint(raw.end),
      noteId: safeString(raw.noteId, 120) || null,
      createdAt
    };
  }

  function normalizePageRecord(raw, key, now) {
    if (!isPlainObject(raw) || !key) return null;
    const timestamp = now || Date.now();
    const notes = Array.isArray(raw.notes)
      ? raw.notes.map((note) => normalizeNote(note, timestamp)).filter(Boolean).slice(0, PAGE_ARRAY_MAX)
      : [];
    const highlights = Array.isArray(raw.highlights)
      ? raw.highlights.map((highlight) => normalizeHighlight(highlight, timestamp)).filter(Boolean).slice(0, PAGE_ARRAY_MAX)
      : [];
    const draft = safeString(raw.draft, NOTE_MAX_LENGTH);

    if (!notes.length && !highlights.length && !draft.trim()) return null;

    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : timestamp;
    const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : timestamp;

    return {
      key,
      url: key,
      title: cleanPageTitle(raw.title, key),
      notes: sortNotes(notes),
      highlights: highlights.sort((a, b) => b.createdAt - a.createdAt),
      draft,
      createdAt,
      updatedAt
    };
  }

  function sortNotes(notes) {
    return notes.slice().sort((a, b) => {
      if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });
  }

  function normalizePages(input) {
    const pages = {};
    if (!isPlainObject(input)) return pages;
    const now = Date.now();
    for (const [key, raw] of Object.entries(input)) {
      if (!isValidHttpUrl(key)) continue;
      const normalizedKey = normalizePageKey(key);
      if (!normalizedKey) continue;
      const page = normalizePageRecord(raw, normalizedKey, now);
      if (!page) continue;
      if (pages[normalizedKey]) {
        pages[normalizedKey] = mergePageRecords(pages[normalizedKey], page);
      } else {
        pages[normalizedKey] = page;
      }
    }
    return pages;
  }

  function pageStats(page) {
    const notes = page && Array.isArray(page.notes) ? page.notes.length : 0;
    const highlights = page && Array.isArray(page.highlights) ? page.highlights.length : 0;
    return { notes, highlights, total: notes + highlights };
  }

  function emptyPage(url, title) {
    const key = normalizePageKey(url || '');
    if (!key) return null;
    return {
      key,
      url: key,
      title: cleanPageTitle(title, key),
      notes: [],
      highlights: [],
      draft: '',
      createdAt: 0,
      updatedAt: 0,
      isNew: true
    };
  }

  function formatRelativeTime(timestamp, nowValue) {
    const value = Number(timestamp);
    if (!Number.isFinite(value) || value <= 0) return '';
    const now = Number.isFinite(Number(nowValue)) ? Number(nowValue) : Date.now();
    const diff = Math.max(0, now - value);
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (diff < 40 * 1000) return '刚刚';
    if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
    if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
    if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
    return formatDate(value);
  }

  function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date);
    } catch (error) {
      return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    }
  }

  function formatDateTime(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(date);
    } catch (error) {
      return `${date.getMonth() + 1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
  }

  function hostnameOf(rawUrl) {
    try {
      return new URL(rawUrl).hostname.replace(/^www\./, '');
    } catch (error) {
      return '';
    }
  }

  function pathOf(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      const hash = parsed.hash || '';
      const path = `${parsed.pathname}${parsed.search}${hash}`;
      return path === '/' ? '首页' : path;
    } catch (error) {
      return rawUrl || '';
    }
  }

  function truncateText(value, maxLength) {
    const text = safeString(value, NOTE_MAX_LENGTH);
    const limit = clampInt(maxLength, 8, 20000, 120);
    if (text.length <= limit) return text;
    return `${text.slice(0, limit - 1).trimEnd()}…`;
  }

  function countLabel(count, unit) {
    return `${Number(count) || 0} ${unit || '条'}`;
  }

  function bytesToSize(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  }

  function mergePageRecords(current, incoming) {
    if (!current) return incoming;
    if (!incoming) return current;
    const notesById = new Map();
    for (const note of current.notes || []) notesById.set(note.id, note);
    for (const note of incoming.notes || []) {
      const existing = notesById.get(note.id);
      if (!existing || (note.updatedAt || 0) >= (existing.updatedAt || 0)) notesById.set(note.id, note);
    }
    const highlightsById = new Map();
    for (const highlight of current.highlights || []) highlightsById.set(highlight.id, highlight);
    for (const highlight of incoming.highlights || []) {
      if (!highlightsById.has(highlight.id)) highlightsById.set(highlight.id, highlight);
    }
    const notes = sortNotes(Array.from(notesById.values()));
    const highlights = Array.from(highlightsById.values()).sort((a, b) => b.createdAt - a.createdAt);
    const draft = current.draft && incoming.draft
      ? (incoming.updatedAt > current.updatedAt ? incoming.draft : current.draft)
      : (current.draft || incoming.draft);
    return {
      key: current.key,
      url: current.key,
      title: incoming.title || current.title,
      notes,
      highlights,
      draft,
      createdAt: Math.min(current.createdAt || Date.now(), incoming.createdAt || Date.now()),
      updatedAt: Math.max(current.updatedAt || 0, incoming.updatedAt || 0)
    };
  }

  function makeExportPayload(pages, settings) {
    return {
      app: '鱼笺 · 网页笔记',
      appVersion: APP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings: normalizeSettings(settings),
      pages: normalizePages(pages)
    };
  }

  const Common = {
    APP_NAME,
    APP_SUBTITLE,
    APP_VERSION,
    SCHEMA_VERSION,
    STORAGE_KEYS,
    DEFAULT_SETTINGS,
    DEFAULT_EMPTY_PAGE,
    HIGHLIGHT_COLORS,
    HIGHLIGHT_COLOR_LABELS,
    NOTE_MAX_LENGTH,
    QUOTE_MAX_LENGTH,
    TITLE_MAX_LENGTH,
    IMPORT_MAX_BYTES,
    isPlainObject,
    clampInt,
    safeString,
    cleanSingleLine,
    uniqueId,
    isValidHttpUrl,
    isTrackingParam,
    normalizePageKey,
    cleanPageTitle,
    normalizeSettings,
    normalizeNote,
    normalizeHighlight,
    normalizePageRecord,
    normalizePages,
    sortNotes,
    pageStats,
    emptyPage,
    formatRelativeTime,
    formatDate,
    formatDateTime,
    hostnameOf,
    pathOf,
    truncateText,
    countLabel,
    bytesToSize,
    mergePageRecords,
    makeExportPayload
  };

  root.FishNoteCommon = Common;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Common;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
