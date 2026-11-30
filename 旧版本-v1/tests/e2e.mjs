/*
 * FishNote end-to-end smoke test over CDP.
 * Requires a headless Edge started with:
 *   --remote-debugging-port=9340 --load-extension=<repo>/extension
 * and the local fixture server on :8787.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS = path.join(__dirname, 'artifacts');
const CDP = 'http://127.0.0.1:9340';
const APP = 'http://127.0.0.1:8787';
const VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
let extensionId = '';

const exceptions = [];
const consoleErrors = [];
const results = [];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Client {
  constructor(target) {
    this.target = target;
    this.socket = new WebSocket(target.webSocketDebuggerUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.contexts = [];
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', (event) => this.onMessage(event));
  }

  onMessage(event) {
    const message = JSON.parse(event.data);
    if (message.id !== undefined && this.pending.has(message.id)) {
      const handler = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) handler.reject(new Error(JSON.stringify(message.error)));
      else handler.resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push({ target: this.target.url, details: message.params.exceptionDetails });
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push({
        target: this.target.url,
        text: message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')
      });
    }
    if (message.method === 'Runtime.executionContextCreated') {
      this.contexts.push(message.params.context);
    }
  }

  async send(method, params = {}) {
    await this.ready;
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true
    });
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
      throw new Error(`Page evaluation failed: ${description}`);
    }
    return result.result ? result.result.value : undefined;
  }

  async screenshot(filename) {
    const shot = await this.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false
    });
    const target = path.join(ARTIFACTS, filename);
    await writeFile(target, Buffer.from(shot.data, 'base64'));
    return target;
  }

  close() {
    try {
      this.socket.close();
    } catch (error) {
      /* ignore */
    }
  }
}

async function listTargets() {
  const response = await fetch(`${CDP}/json/list`);
  return response.json();
}

async function findTarget(predicate) {
  const targets = await listTargets();
  return targets.find(predicate) || null;
}

async function waitForTarget(predicate, timeout = 8000, label = 'target') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const target = await findTarget(predicate).catch(() => null);
    if (target) return target;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function newTarget(url) {
  const response = await fetch(`${CDP}/json/new?${url}`, { method: 'PUT' });
  if (!response.ok) throw new Error(`Could not create tab: ${response.status}`);
  return response.json();
}

async function closeTarget(id) {
  await fetch(`${CDP}/json/close/${id}`).catch(() => undefined);
}

async function connectToPageTarget(target) {
  const client = new Client(target);
  await client.ready;
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable').catch(() => undefined);
  return client;
}

function pageExpression() {
  return `(() => {
    const host = document.getElementById('fishnote-root-7f3a9c');
    const root = host && host.shadowRoot ? host.shadowRoot.querySelector('.fn-root') : null;
    if (!root) return null;
    const panel = root.querySelector('.fn-panel');
    const rect = panel ? panel.getBoundingClientRect() : null;
    return {
      open: root.getAttribute('data-open') === 'true',
      theme: root.getAttribute('data-theme'),
      side: root.getAttribute('data-side'),
      bubbleHidden: root.querySelector('.fn-bubble').hidden,
      notes: Array.from(root.querySelectorAll('.fn-note-body')).map((node) => node.textContent),
      highlights: Array.from(root.querySelectorAll('.fn-highlight-card')).map((node) => ({
        quote: node.querySelector('.fn-highlight-quote')?.textContent || '',
        color: node.getAttribute('data-color'),
        unresolved: node.classList.contains('is-unresolved')
      })),
      noteTabCount: root.querySelectorAll('.fn-tab .fn-count')[0]?.textContent || '',
      highlightTabCount: root.querySelectorAll('.fn-tab .fn-count')[1]?.textContent || '',
      pageTitle: root.querySelector('.fn-page-title')?.textContent || '',
      pageUrl: root.querySelector('.fn-page-url')?.textContent || '',
      editorDisabled: root.querySelector('.fn-editor')?.disabled || false,
      editorValue: root.querySelector('.fn-editor')?.value || '',
      pendingQuoteVisible: !root.querySelector('.fn-quote-pill')?.hasAttribute('hidden'),
      pendingQuote: root.querySelector('.fn-quote-pill-text')?.textContent || '',
      activeTab: root.querySelector('.fn-tab[aria-selected="true"]')?.getAttribute('data-tab') || '',
      panelRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
      toast: {
        visible: root.querySelector('.fn-toast')?.getAttribute('data-show') === 'true',
        text: root.querySelector('.fn-toast-text')?.textContent || ''
      }
    };
  })()`;
}

async function snapshot(client) {
  const value = await client.eval(pageExpression());
  if (!value) throw new Error('FishNote UI not found');
  return value;
}

async function waitForUI(client, predicate, timeout, label) {
  return waitUntil(async () => {
    const ui = await snapshot(client).catch(() => null);
    return ui && predicate(ui) ? ui : null;
  }, timeout, label);
}

async function waitUntil(fn, timeout = 7000, label = 'condition') {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`);
}

async function openPanel(client) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
    if (root.getAttribute('data-open') !== 'true') root.querySelector('.fn-bubble').click();
    return true;
  })()`);
  return waitForUI(client, (ui) => ui.open, 4000, 'panel open');
}

async function setEditor(client, text) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
    const editor = root.querySelector('.fn-editor');
    editor.focus();
    editor.value = ${JSON.stringify(text)};
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return editor.value;
  })()`);
}

async function addNote(client, text, expectedCount) {
  await setEditor(client, text);
  const saveReady = await waitUntil(() => client.eval(`(() => {
    const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
    return !root.querySelector('.fn-btn-save').disabled;
  })()`), 3000, 'save button enabled');
  if (!saveReady) throw new Error('save button never enabled');
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
    root.querySelector('.fn-btn-save').click();
    return true;
  })()`);
  return waitForUI(client, (ui) => ui.notes.includes(text) && ui.notes.length >= expectedCount, 6000, 'saved note');
}

async function selectText(client, needle) {
  const result = await client.eval(`(() => {
    const needle = ${JSON.stringify(needle)};
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.includes(needle)) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('script,style,textarea,option')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const node = walker.nextNode();
    if (!node) return { ok: false, reason: 'text not found' };
    const start = node.nodeValue.indexOf(needle);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + needle.length);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange', { bubbles: true }));
    return { ok: true, quote: selection.toString() };
  })()`);
  if (!result || !result.ok) throw new Error(`Could not select text: ${JSON.stringify(result)}`);
  return waitUntil(() => client.eval(`(() => {
    const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
    return root.querySelector('.fn-selection-toolbar')?.getAttribute('data-visible') === 'true';
  })()`), 3000, 'selection toolbar');
}

async function highlightWithSwatch(client, needle, color) {
  await selectText(client, needle);
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
    root.querySelector('.fn-selection-toolbar .fn-swatch[data-color=${JSON.stringify(color)}]').click();
    return true;
  })()`);
  await sleep(500);
}

async function waitForPageReady(client) {
  await client.send('Page.bringToFront').catch(() => undefined);
  await client.send('Emulation.setDeviceMetricsOverride', VIEWPORT).catch(() => undefined);
  await waitUntil(async () => {
    const state = await client.eval(`({ ready: document.readyState, host: Boolean(document.getElementById('fishnote-root-7f3a9c')), hasToken: Boolean(document.getElementById('fishnote-root-7f3a9c')?.shadowRoot?.querySelector('.fn-root')) })`).catch(() => null);
    return state && state.ready === 'complete' && state.host && state.hasToken ? state : null;
  }, 12000, 'page/content ready');
  await sleep(700);
}

async function screenshot(client, filename, prepare) {
  if (prepare) await client.eval(prepare);
  await sleep(350);
  const file = await client.screenshot(filename);
  console.log(`  screenshot: ${file}`);
  return file;
}

async function step(name, fn) {
  const start = Date.now();
  try {
    const detail = await fn();
    const duration = Date.now() - start;
    results.push({ name, status: 'PASS', duration, detail: detail || '' });
    console.log(`PASS  ${name} (${duration}ms)${detail ? ` — ${detail}` : ''}`);
    return detail;
  } catch (error) {
    results.push({ name, status: 'FAIL', duration: Date.now() - start, error: error.message });
    console.log(`FAIL  ${name} — ${error.message}`);
    throw error;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

let articleAClient;
let dashboardClient;

async function main() {
  await mkdir(ARTIFACTS, { recursive: true });
  console.log('FishNote E2E');
  console.log('==========================================');

  let articleTarget = await findTarget((item) => item.type === 'page' && item.url.includes('article-a.html'));
  if (!articleTarget) {
    articleTarget = await newTarget(`${APP}/article-a.html`);
  }
  articleAClient = await connectToPageTarget(articleTarget);
  await waitForPageReady(articleAClient);
  const extensionContext = articleAClient.contexts.find((context) => {
    return typeof context.origin === 'string' && context.origin.startsWith('chrome-extension://');
  });
  if (!extensionContext) throw new Error('Could not discover the loaded extension context');
  extensionId = extensionContext.origin.replace('chrome-extension://', '').split('/')[0];
  console.log(`extension: ${extensionId}`);

  await step('reset extension storage through dashboard page', async () => {
    const dashboard = await newTarget(`chrome-extension://${extensionId}/dashboard/dashboard.html`);
    const client = await connectToPageTarget(dashboard);
    await waitUntil(async () => {
      const state = await client.eval(`document.readyState`).catch(() => '');
      return state === 'complete';
    }, 5000, 'reset dashboard load');
    const cleared = await client.eval(`new Promise((resolve) => chrome.storage.local.clear(() => resolve(true)))`);
    assert(cleared === true, 'storage clear failed');
    await closeTarget(dashboard.id);
    client.close();
    await articleAClient.send('Page.navigate', { url: `${APP}/article-a.html` });
    await waitForPageReady(articleAClient);
    return 'cleared local storage, reloaded article';
  });

  await step('initial page state is closed with a floating bubble', async () => {
    const ui = await snapshot(articleAClient);
    assert(!ui.open, 'panel should start closed');
    assert(ui.bubbleHidden === false, 'bubble should be visible');
    assert(ui.editorDisabled === false, 'editor should be ready');
    return `theme=${ui.theme}, width=${Math.round(ui.panelRect.width)}`;
  });

  await step('open panel from floating bubble', async () => {
    const ui = await openPanel(articleAClient);
    assert(ui.open, 'panel should be open');
    assert(ui.bubbleHidden, 'bubble should hide while open');
    assert(ui.pageTitle.includes('信息洪流'), 'page title should be current page title');
    return ui.pageTitle;
  });

  await step('write and save a page note', async () => {
    const testNote = '读到这里想到：把想法留在它出现的页面，比搬进另一个收藏夹更自然。';
    const ui = await addNote(articleAClient, testNote, 1);
    assert(ui.notes.includes(testNote), 'saved note content missing');
    assert(ui.noteTabCount === '1', `note count should be 1, got ${ui.noteTabCount}`);
    return `${ui.notes.length} note, count tab=${ui.noteTabCount}`;
  });

  await step('highlight selected page text with yellow color', async () => {
    const quote = '真正有用的笔记，不是把网页复制一遍，而是把此刻的理解留在原地。';
    await highlightWithSwatch(articleAClient, quote, 'yellow');
    const ui = await waitForUI(articleAClient, (value) => value.highlightTabCount === '1', 5000, 'highlight count 1');
    assert(ui.highlights[0]?.quote.includes('真正有用的笔记'), 'highlight quote missing');
    const grouped = await articleAClient.eval(`(() => {
      const group = CSS.highlights.get('fishnote-yellow');
      return { supported: Boolean(CSS.highlights), size: group ? group.size : 0 };
    })()`);
    assert(grouped.supported, 'CSS Custom Highlight API unavailable');
    assert(grouped.size === 1, `expected one yellow highlight range, got ${grouped.size}`);
    await articleAClient.eval(`window.getSelection().removeAllRanges()`);
    return `highlight tab=${ui.highlightTabCount}, ranges=${grouped.size}`;
  });

  await step('create a linked note from selected text', async () => {
    const quote = '把笔记从上下文里抽出来，放进另一个庞大的系统里，有时反而会失去它的来处。';
    await selectText(articleAClient, quote);
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-toolbar-note').click();
      return true;
    })()`);
    const pending = await waitForUI(articleAClient, (ui) => ui.pendingQuoteVisible && ui.pendingQuote.includes('把笔记从上下文里抽出来'), 5000, 'pending quote');
    assert(pending.open, 'panel should be open when writing linked note');
    const testNote = '这条笔记来自高亮，之后可以顺着颜色找到原文。';
    const ui = await addNote(articleAClient, testNote, 2);
    assert(ui.notes.length === 2, `expected 2 notes, got ${ui.notes.length}`);
    assert(ui.highlightTabCount === '2', `expected 2 highlights, got ${ui.highlightTabCount}`);
    await articleAClient.eval(`window.getSelection().removeAllRanges()`);
    return `linked note saved, ${ui.highlightTabCount} highlights`;
  });

  await step('screenshots: desktop panel with notes and highlights', async () => {
    await articleAClient.eval(`(() => {
      window.scrollTo(0, 0);
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-tab[data-tab="notes"]').click();
      root.querySelector('.fn-note-list').scrollTop = 0;
      root.querySelector('.fn-toast').setAttribute('data-show', 'false');
      return true;
    })()`);
    await screenshot(articleAClient, 'fishnote-panel-light.png');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-tab[data-tab="highlights"]').click();
      return true;
    })()`);
    await screenshot(articleAClient, 'fishnote-highlights-light.png');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-tab[data-tab="notes"]').click();
      return true;
    })()`);
    return 'saved light screenshots';
  });

  await step('collapse, reload, notes are closed but persisted', async () => {
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('[data-action="collapse"]').click();
      return true;
    })()`);
    await waitForUI(articleAClient, (ui) => !ui.open && !ui.bubbleHidden, 4000, 'panel collapsed');
    await articleAClient.send('Page.reload', { ignoreCache: false });
    await sleep(500);
    const ui = await waitForUI(articleAClient, (value) => !value.open && !value.bubbleHidden, 12000, 'closed state after reload');
    assert(ui.notes.length === 2, 'notes should persist after reload');
    const highlighted = await articleAClient.eval(`CSS.highlights.get('fishnote-yellow')?.size || 0`);
    assert(highlighted === 2, `expected 2 restored highlight ranges, got ${highlighted}`);
    return `closed after reload, ${ui.notes.length} notes, ${highlighted} highlight ranges`;
  });

  await step('reopen after reload and restore page context', async () => {
    const ui = await openPanel(articleAClient);
    assert(ui.notes.length === 2, 'notes should be present after reopen');
    assert(ui.highlightTabCount === '2', 'highlight count should persist');
    assert(ui.pageUrl.includes('article-a.html'), 'page URL should be article-a');
    return `${ui.notes.length} notes, ${ui.highlightTabCount} highlights`;
  });

  await step('SPA navigation switches note context without page reload', async () => {
    await articleAClient.send('Page.navigate', { url: `${APP}/spa/one` });
    await waitForPageReady(articleAClient);
    let ui = await waitForUI(articleAClient, (value) => value.open && value.pageUrl.includes('/spa/one'), 8000, 'SPA first page');
    assert(ui.notes.length === 0, 'new SPA route should have no notes');
    await addNote(articleAClient, '第一章：不刷新，也要换一页笔记。', 1);
    await articleAClient.eval(`document.querySelector('nav button[data-route="two"]').click()`);
    ui = await waitForUI(articleAClient, (value) => value.pageUrl.includes('/spa/two') && value.pageTitle.includes('第二章'), 8000, 'SPA second page context');
    assert(ui.notes.length === 0, 'chapter two should start with no notes');
    await addNote(articleAClient, '第二章：pushState 之后，笔记也知道换页了。', 1);
    await articleAClient.eval(`document.querySelector('nav button[data-route="one"]').click()`);
    ui = await waitForUI(articleAClient, (value) => value.pageUrl.includes('/spa/one') && value.notes.some((note) => note.includes('第一章')), 8000, 'SPA back to first page');
    assert(ui.notes.length === 1, `chapter one should have 1 note, got ${ui.notes.length}`);
    return 'chapter one and two keep separate notes';
  });

  await step('new tab inherits open state and auto dark theme', async () => {
    const target = await newTarget(`${APP}/article-b.html`);
    const client = await connectToPageTarget(target);
    await waitForPageReady(client);
    const ui = await waitForUI(client, (value) => value.open && value.theme === 'dark', 10000, 'dark new-tab panel');
    assert(ui.pageTitle.includes('夜航札记'), 'dark page title should be current page');
    assert(ui.notes.length === 0, 'new page should have no notes');
    await addNote(client, '夜航测试：新标签页也自动打开了笔记面板。', 1);
    await client.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-toast').setAttribute('data-show', 'false');
      return true;
    })()`);
    await screenshot(client, 'fishnote-panel-dark.png');
    globalThis.articleBClient = client;
    globalThis.articleBTarget = target;
    return `theme=${ui.theme}, panel open in new tab`;
  });

  await step('dashboard opens and shows library data', async () => {
    const articleB = globalThis.articleBClient;
    await articleB.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('[data-action="open-library"]').click();
      return true;
    })()`);
    const target = await waitForTarget((item) => item.type === 'page' && item.url.includes('dashboard/dashboard.html'), 8000, 'dashboard page');
    dashboardClient = await connectToPageTarget(target);
    await waitUntil(async () => {
      const state = await dashboardClient.eval(`({ ready: document.readyState, cards: document.querySelectorAll('.page-card').length, error: !document.getElementById('load-error').hidden })`).catch(() => null);
      return state && state.ready === 'complete' && (state.cards >= 4 || state.error) ? state : null;
    }, 10000, 'dashboard data');
    await dashboardClient.send('Page.bringToFront');
    await dashboardClient.send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    const summary = await dashboardClient.eval(`(() => ({
      cards: document.querySelectorAll('.page-card').length,
      pages: document.getElementById('stat-pages').textContent,
      notes: document.getElementById('stat-notes').textContent,
      highlights: document.getElementById('stat-highlights').textContent,
      storage: document.getElementById('stat-storage').textContent,
      error: document.getElementById('load-error').hidden ? '' : document.getElementById('load-error-text').textContent
    }))()`);
    assert(!summary.error, `dashboard load error: ${summary.error}`);
    assert(Number(summary.pages) >= 4, `expected >=4 pages, got ${summary.pages}`);
    assert(Number(summary.notes) >= 5, `expected >=5 notes, got ${summary.notes}`);
    assert(Number(summary.highlights) >= 2, `expected >=2 highlights, got ${summary.highlights}`);
    return `${summary.cards} cards, ${summary.pages} pages, ${summary.notes} notes, ${summary.highlights} highlights`;
  });

  await step('dashboard search and expand details', async () => {
    await dashboardClient.eval(`(() => {
      const input = document.getElementById('search-input');
      input.value = '第一章';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await waitUntil(async () => {
      return await dashboardClient.eval(`document.querySelectorAll('.page-card').length === 1`) ? true : false;
    }, 3000, 'filtered search cards');
    const emptyVisible = await dashboardClient.eval(`!document.getElementById('no-results').hidden`);
    assert(!emptyVisible, 'search results should not be empty');
    await dashboardClient.eval(`(() => {
      const input = document.getElementById('search-input');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(250);
    await dashboardClient.eval(`document.querySelector('.page-card [data-action="toggle-details"]').click()`);
    const detailsVisible = await dashboardClient.eval(`!document.querySelector('.page-card .page-details').hidden`);
    assert(detailsVisible, 'expanded details should be visible');
    await dashboardClient.eval(`(() => {
      const toast = document.getElementById('toast');
      toast.classList.remove('is-show');
      return true;
    })()`);
    await screenshot(dashboardClient, 'fishnote-library.png');
    return 'search produced 1 result, details opened';
  });

  await step('dashboard theme control applies and saves', async () => {
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="settings"]').click()`);
    await sleep(250);
    await dashboardClient.eval(`(() => {
      const select = document.getElementById('setting-theme');
      select.value = 'light';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await waitUntil(() => dashboardClient.eval(`document.documentElement.dataset.theme === 'light'`), 2500, 'dashboard light theme');
    await sleep(500);
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="notes"]').click()`);
    await sleep(400);
    await screenshot(dashboardClient, 'fishnote-library-light.png');
    await dashboardClient.eval(`(() => {
      document.querySelector('.nav-item[data-view="settings"]').click();
      const select = document.getElementById('setting-theme');
      select.value = 'auto';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await waitUntil(() => dashboardClient.eval(`(async () => {
      const settings = await new Promise((resolve) => chrome.storage.local.get('fishnote.settings.v1', (value) => resolve(value['fishnote.settings.v1'] || {})));
      return settings.theme === 'auto';
    })()`).catch(() => false), 4000, 'theme restored to auto');
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="notes"]').click()`);
    return 'switched to light and captured light library, restored auto';
  });

  await step('settings view is reachable and data actions exist', async () => {
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="settings"]').click()`);
    await sleep(300);
    const settings = await dashboardClient.eval(`(() => ({
      visible: !document.getElementById('settings-view').hidden,
      theme: document.getElementById('setting-theme').value,
      width: document.getElementById('setting-width').value,
      dataButtons: document.querySelectorAll('#data-card .button').length,
      shortcut: document.getElementById('shortcut-display').textContent
    }))()`);
    assert(settings.visible, 'settings view should be visible');
    assert(settings.theme === 'auto', `expected auto theme, got ${settings.theme}`);
    assert(settings.dataButtons >= 4, 'data action buttons missing');
    await screenshot(dashboardClient, 'fishnote-settings.png');
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="notes"]').click()`);
    return `theme=${settings.theme}, width=${settings.width}, shortcut=${settings.shortcut}`;
  });

  await step('mobile layout becomes a bottom sheet', async () => {
    await articleAClient.send('Page.bringToFront');
    await articleAClient.send('Emulation.setDeviceMetricsOverride', {
      width: 420,
      height: 820,
      deviceScaleFactor: 1,
      mobile: true
    });
    await sleep(450);
    const ui = await snapshot(articleAClient);
    assert(ui.open, 'mobile panel should still be open');
    assert(ui.panelRect.width > 380, `mobile panel too narrow: ${ui.panelRect.width}`);
    assert(ui.panelRect.y > 100, `mobile panel should sit at bottom, y=${ui.panelRect.y}`);
    await articleAClient.eval(`window.scrollTo(0, 0)`);
    await screenshot(articleAClient, 'fishnote-mobile.png');
    await articleAClient.send('Emulation.clearDeviceMetricsOverride');
    await articleAClient.send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    return `panel ${Math.round(ui.panelRect.width)}×${Math.round(ui.panelRect.height)} at y=${Math.round(ui.panelRect.y)}`;
  });

  await step('edit an existing note and delete a temporary note', async () => {
    await articleAClient.send('Page.navigate', { url: `${APP}/article-a.html` });
    await waitForPageReady(articleAClient);
    await waitForUI(articleAClient, (ui) => ui.open && ui.notes.length === 2, 8000, 'article A notes');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-note [data-action="edit-note"]').click();
      return true;
    })()`);
    await waitUntil(() => articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      return Boolean(root.querySelector('.fn-inline-edit'));
    })()`), 2500, 'inline note editor');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      const editor = root.querySelector('.fn-inline-edit');
      editor.value = '编辑后的笔记：笔记应该待在它出现的地方。';
      root.querySelector('[data-action="save-edit"]').click();
      return true;
    })()`);
    await waitForUI(articleAClient, (ui) => ui.notes.includes('编辑后的笔记：笔记应该待在它出现的地方。'), 5000, 'edited note saved');

    await addNote(articleAClient, '这是一条准备删除的临时笔记。', 3);
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      const target = Array.from(root.querySelectorAll('.fn-note')).find((note) => note.querySelector('.fn-note-body')?.textContent.includes('临时笔记'));
      if (!target) return false;
      target.querySelector('[data-action="delete-note"]').click();
      return true;
    })()`);
    const modalOpen = await waitUntil(() => articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      return root.querySelector('.fn-modal-backdrop')?.getAttribute('data-open') === 'true';
    })()`), 2500, 'delete confirmation modal');
    assert(modalOpen, 'delete modal did not open');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('[data-action="modal-confirm"]').click();
      return true;
    })()`);
    const ui = await waitForUI(articleAClient, (value) => value.notes.length === 2 && !value.notes.some((note) => note.includes('临时笔记')), 5000, 'temporary note deleted');
    assert(ui.notes.some((note) => note.includes('编辑后的笔记')), 'edited note should remain');
    return 'edit and delete flows work';
  });

  await step('selection toolbar and page highlight are visible', async () => {
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('[data-action="collapse"]').click();
      return true;
    })()`);
    await waitForUI(articleAClient, (ui) => !ui.open && !ui.bubbleHidden, 4000, 'panel collapsed for selection screenshot');
    await articleAClient.eval(`(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      const quote = document.querySelector('blockquote');
      if (quote) window.scrollTo(0, quote.getBoundingClientRect().top + window.scrollY - 300);
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      root.querySelector('.fn-toast').setAttribute('data-show', 'false');
      return true;
    })()`);
    await selectText(articleAClient, '真正有用的笔记，不是把网页复制一遍');
    const toolbarRect = await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-root-7f3a9c').shadowRoot.querySelector('.fn-root');
      const toolbar = root.querySelector('.fn-selection-toolbar');
      const rect = toolbar.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, visible: toolbar.getAttribute('data-visible') === 'true' };
    })()`);
    assert(toolbarRect.visible && toolbarRect.width > 100, 'selection toolbar should be visible');
    await screenshot(articleAClient, 'fishnote-selection-toolbar.png');
    await articleAClient.eval(`(() => {
      window.getSelection().removeAllRanges();
      document.dispatchEvent(new Event('selectionchange', { bubbles: true }));
      return true;
    })()`);
    await sleep(400);
    const restored = await articleAClient.eval(`CSS.highlights.get('fishnote-yellow')?.size || 0`);
    assert(restored === 2, `expected 2 page highlight ranges, got ${restored}`);
    await screenshot(articleAClient, 'fishnote-page-highlight.png');
    return `toolbar at (${Math.round(toolbarRect.x)}, ${Math.round(toolbarRect.y)}), ${restored} ranges visible`;
  });

  await step('no unexpected extension exceptions were raised', async () => {
    const relevant = exceptions.filter((item) => {
      const text = JSON.stringify(item.details);
      return text.includes('fishnote') || text.includes('chrome-extension');
    });
    assert(relevant.length === 0, `extension exceptions: ${relevant.length}`);
    return `total page exceptions=${exceptions.length}, extension exceptions=0`;
  });

  console.log('==========================================');
  console.log('SUMMARY');
  for (const result of results) {
    console.log(`${result.status}  ${result.name}${result.error ? ` — ${result.error}` : ''}`);
  }
  console.log('screenshots directory:', ARTIFACTS);
  console.log('console errors:', consoleErrors.length);
  if (consoleErrors.length) {
    for (const error of consoleErrors.slice(0, 10)) console.log('  CONSOLE ERROR', error.target, error.text);
  }
  const failed = results.filter((result) => result.status !== 'PASS');
  await writeFile(path.join(ARTIFACTS, 'e2e-results.json'), JSON.stringify({ results, exceptions, consoleErrors }, null, 2));
  if (failed.length) process.exitCode = 1;
  process.exit(failed.length ? 1 : 0);
}

main().catch(async (error) => {
  console.error('\nE2E FAILED:', error.stack || error.message);
  try {
    const target = await findTarget((item) => item.type === 'page' && item.url.includes('article-a.html'));
    if (target) {
      const client = new Client(target);
      await client.ready;
      await client.send('Page.enable');
      await client.send('Page.bringToFront').catch(() => undefined);
      await client.send('Emulation.setDeviceMetricsOverride', VIEWPORT).catch(() => undefined);
      await client.screenshot('e2e-failure.png');
      client.close();
    }
  } catch (nested) {
    console.error('failure screenshot failed', nested.message);
  }
  console.error('exceptions:', JSON.stringify(exceptions.slice(-4), null, 2));
  console.error('console errors:', JSON.stringify(consoleErrors.slice(-8), null, 2));
  process.exit(1);
});

