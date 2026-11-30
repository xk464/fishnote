/*
 * 鱼笺 v2 端到端测试（CDP）
 * 前置：
 *   node tests/server.mjs
 *   Edge --headless=new --remote-debugging-port=9340
 *        --load-extension=<repo>/extension --disable-extensions-except=<repo>/extension
 * 运行：
 *   node tests/e2e.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS = path.join(__dirname, 'artifacts');
const CDP = 'http://127.0.0.1:9340';
const APP = 'http://127.0.0.1:8787';
const VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };

const exceptions = [];
const consoleErrors = [];
const results = [];
let extensionId = '';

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
    try { this.socket.close(); } catch (error) { /* ignore */ }
  }
}

async function listTargets() {
  return (await fetch(`${CDP}/json/list`)).json();
}

async function findTarget(predicate) {
  return (await listTargets()).find(predicate) || null;
}

async function waitForTarget(predicate, timeout = 9000, label = 'target') {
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
  await client.send('Emulation.setDeviceMetricsOverride', VIEWPORT).catch(() => undefined);
  return client;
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

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function snapshotExpression() {
  return `(() => {
    const pageHost = document.getElementById('fishnote-v2-page');
    const uiHost = document.getElementById('fishnote-v2-ui');
    const pageRoot = pageHost && pageHost.shadowRoot ? pageHost.shadowRoot.querySelector('.fn-page-layer') : null;
    const uiRoot = uiHost && uiHost.shadowRoot ? uiHost.shadowRoot.querySelector('.fn-ui-layer') : null;
    if (!pageHost || !uiHost || !pageRoot || !uiRoot) return null;
    const getRects = (selector) => Array.from(pageRoot.querySelectorAll(selector)).map((node) => {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, styleLeft: node.style.left, styleTop: node.style.top };
    });
    const noteWraps = Array.from(pageRoot.querySelectorAll('.fn-note-wrap[data-kind="note"]'));
    const alphaOf = (color) => {
      if (!color) return 1;
      const slash = color.lastIndexOf('/');
      if (slash !== -1) return Number(color.slice(slash + 1).replace(')', '').trim()) || 0;
      if (color.indexOf('rgba(') === 0) {
        const open = color.lastIndexOf(',');
        return open === -1 ? 1 : Number(color.slice(open + 1).replace(')', '').trim()) || 0;
      }
      return 1;
    };
    return {
      layerOpen: !uiRoot.querySelector('.fn-dock').hidden,
      pageHostDisplay: getComputedStyle(pageHost).display,
      pageHostSize: (() => { const rect = pageHost.getBoundingClientRect(); return { width: rect.width, height: rect.height }; })(),
      docSize: {
        clientWidth: document.documentElement.clientWidth,
        clientHeight: document.documentElement.clientHeight,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight
      },
      bubbleHidden: uiRoot.querySelector('.fn-bubble').hidden,
      dockText: uiRoot.querySelector('.fn-dock-count')?.textContent || '',
      placing: pageRoot.getAttribute('data-placing') === 'true',
      captureDisplay: getComputedStyle(pageRoot.querySelector('.fn-capture-layer')).display,
      notes: noteWraps.map((wrap) => {
        const card = wrap.querySelector('.fn-note-card');
        const floating = card || wrap.querySelector('.fn-note-collapsed');
        const leader = wrap.querySelector('.fn-note-leader');
        const style = card ? getComputedStyle(card) : null;
        return {
          text: wrap.querySelector('.fn-note-text')?.textContent || '',
          quote: wrap.querySelector('.fn-note-quote')?.textContent || '',
          anchorLeft: wrap.style.left,
          anchorTop: wrap.style.top,
          styleLeft: wrap.style.left,
          styleTop: wrap.style.top,
          cardLeft: floating ? floating.style.left : '',
          cardTop: floating ? floating.style.top : '',
          cardOffsetLeft: floating ? floating.offsetLeft : 0,
          cardOffsetTop: floating ? floating.offsetTop : 0,
          cardPageTop: (parseFloat(wrap.style.top) || 0) + (floating ? floating.offsetTop : 0),
          visibility: wrap.style.visibility || 'visible',
          customOffset: wrap.dataset.customOffset === 'true',
          leaderWidth: leader ? parseFloat(leader.style.width) || 0 : 0,
          leaderTransform: leader ? leader.style.transform : '',
          styleWidth: card ? card.style.width : '',
          styleHeight: card ? card.style.height : '',
          collapsed: wrap.dataset.collapsed === 'true',
          bgAlpha: style ? alphaOf(style.backgroundColor) : 1,
          backdrop: style ? style.backdropFilter : '',
          headerButtons: card ? card.querySelectorAll('.fn-note-head-actions button').length : 0,
          resizer: Boolean(card && card.querySelector('.fn-note-resizer')),
          card: card ? (() => { const rect = card.getBoundingClientRect(); return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }; })() : null,
          hasLinkedHighlight: Boolean(wrap.querySelector('.fn-note-linked'))
        };
      }),
      collapsedCount: pageRoot.querySelectorAll('.fn-anchor-dot.is-collapsed').length,
      noteCardRects: getRects('.fn-note-card'),
      composer: Boolean(pageRoot.querySelector('.fn-composer')),
      composerText: pageRoot.querySelector('.fn-composer-editor')?.value || '',
      composerStatus: pageRoot.querySelector('.fn-composer-state')?.textContent || '',
      composerQuote: pageRoot.querySelector('.fn-composer-quote')?.textContent || '',
      indexOpen: !uiRoot.querySelector('.fn-index-panel').hidden,
      indexNotes: uiRoot.querySelectorAll('.fn-index-section:first-of-type .fn-index-row').length,
      indexHighlights: uiRoot.querySelectorAll('.fn-index-section:last-of-type .fn-index-row').length,
      cssHighlightGroups: (() => {
        const out = {};
        if (window.CSS && CSS.highlights) {
          for (const [name, group] of CSS.highlights.entries()) out[name] = group.size;
        }
        return out;
      })(),
      theme: uiRoot.getAttribute('data-theme'),
      toast: {
        visible: uiRoot.querySelector('.fn-toast')?.getAttribute('data-show') === 'true',
        text: uiRoot.querySelector('.fn-toast-text')?.textContent || ''
      },
      scrollY: window.scrollY,
      modalOpen: uiRoot.querySelector('.fn-modal-backdrop')?.getAttribute('data-open') === 'true'
    };
  })()`;
}

async function snapshot(client) {
  const value = await client.eval(snapshotExpression());
  assert(value, 'FishNote v2 UI not found');
  return value;
}

async function waitForUI(client, predicate, timeout, label) {
  return waitUntil(async () => {
    const ui = await snapshot(client).catch(() => null);
    return ui && predicate(ui) ? ui : null;
  }, timeout, label);
}

async function preparePage(client) {
  await client.send('Page.bringToFront').catch(() => undefined);
  await client.send('Emulation.setDeviceMetricsOverride', VIEWPORT).catch(() => undefined);
  await waitUntil(async () => {
    const state = await client.eval(`({ ready: document.readyState, host: Boolean(document.getElementById('fishnote-v2-page')?.shadowRoot?.querySelector('.fn-page-layer')), ui: Boolean(document.getElementById('fishnote-v2-ui')?.shadowRoot?.querySelector('.fn-ui-layer')) })`).catch(() => null);
    return state && state.ready === 'complete' && state.host && state.ui ? state : null;
  }, 12000, 'content ready');
  await sleep(500);
}

async function openLayer(client) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
    const dock = root.querySelector('.fn-dock');
    if (dock.hidden) root.querySelector('.fn-bubble').click();
    return true;
  })()`);
  return waitForUI(client, (ui) => ui.layerOpen && ui.pageHostDisplay === 'block', 5000, 'layer open');
}

async function closeLayer(client) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
    const dock = root.querySelector('.fn-dock');
    if (!dock.hidden) root.querySelector('[data-action="collapse-layer"]').click();
    return true;
  })()`);
  return waitForUI(client, (ui) => !ui.layerOpen && ui.bubbleHidden === false, 5000, 'layer closed');
}

async function clickAdd(client) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
    root.querySelector('[data-action="start-placing"]').click();
    return true;
  })()`);
  return waitForUI(client, (ui) => ui.placing && ui.captureDisplay === 'block', 4000, 'placement mode');
}

async function scrollTargetIntoView(client, selector, offsetY) {
  return client.eval(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const target = document.querySelector(${JSON.stringify(selector)});
    if (!target) return null;
    const top = target.getBoundingClientRect().top + window.scrollY - ${Number(offsetY) || 260};
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
}

async function clickVisibleParagraph(client, selector, offsetX = 32, offsetY = 12) {
  await scrollTargetIntoView(client, selector, 260);
  await sleep(180);
  const point = await client.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: Math.round(rect.left + ${offsetX}), y: Math.round(rect.top + Math.min(rect.height - 8, ${offsetY})), top: Math.round(rect.top), scrollY: window.scrollY };
  })()`);
  assert(point, `target ${selector} not found`);
  await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none', buttons: 0 });
  await sleep(120);
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
  const hasComposer = await client.eval(`Boolean(document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-composer'))`);
  if (!hasComposer) {
    // 个别情况下目标被便签卡片挡住，换到页面空白区域尝试一次。
    await client.eval(`(() => {
      const u = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-capture-layer');
      const ev = new MouseEvent('click', { bubbles: true, composed: true, clientX: ${point.x}, clientY: Math.min(window.innerHeight - 80, 120) });
      u.dispatchEvent(ev);
      return true;
    })()`);
  }
  return waitForUI(client, (ui) => ui.composer, 4000, 'composer open');
}

async function setComposerText(client, text) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
    const editor = root.querySelector('.fn-composer-editor');
    if (!editor) return false;
    editor.focus();
    editor.value = ${JSON.stringify(text)};
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return true;
  })()`);
}

async function saveComposer(client, expectedCount) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
    const save = root.querySelector('[data-action="save-note"]');
    if (save) save.click();
    return true;
  })()`);
  return waitForUI(client, (ui) => ui.notes.length >= expectedCount && !ui.composer, 6000, 'note saved');
}

async function addNoteAt(client, selector, text, expectedCount, offsets) {
  await openLayer(client);
  await clickAdd(client);
  await clickVisibleParagraph(client, selector, offsets ? offsets.x : 32, offsets ? offsets.y : 12);
  await setComposerText(client, text);
  await sleep(100);
  return saveComposer(client, expectedCount);
}

async function dragMouse(client, start, dx, dy, steps = 6) {
  await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start.x, y: start.y, button: 'none', buttons: 0 });
  await sleep(80);
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: start.x, y: start.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let index = 1; index <= steps; index += 1) {
    await client.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: start.x + (dx * index) / steps,
      y: start.y + (dy * index) / steps,
      button: 'left',
      buttons: 1
    });
    await sleep(28);
  }
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: start.x + dx, y: start.y + dy, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(180);
}

async function reloadAndRestoreLayer(client) {
  await client.send('Page.reload', { ignoreCache: false });
  await sleep(500);
  await preparePage(client);
  await waitForUI(client, (ui) => ui.layerOpen && ui.pageHostDisplay === 'block', 8000, 'layer restored after reload');
  await hideToast(client);
  return snapshot(client);
}

async function bringNoteIntoView(client) {
  await client.eval(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const card = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-note-card');
    if (!card) return false;
    const rect = card.getBoundingClientRect();
    if (rect.top < 80 || rect.bottom > window.innerHeight - 90) {
      window.scrollBy(0, rect.top - 170);
    }
    return true;
  })()`);
  await sleep(150);
}

async function selectTextRange(client, selectorContains, needle) {
  return client.eval(`(() => {
    const needle = ${JSON.stringify(needle)};
    const containers = Array.from(document.querySelectorAll('p,blockquote,li,td,th,h1,h2,h3,h4,h5,h6,div'));
    let node = null;
    for (const container of containers) {
      if (!container.textContent.includes(needle)) continue;
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (walker.currentNode.nodeValue.includes(needle)) { node = walker.currentNode; break; }
      }
      if (node) break;
    }
    if (!node) return { ok: false };
    const start = node.nodeValue.indexOf(needle);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + needle.length);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange', { bubbles: true }));
    return { ok: true, text: selection.toString() };
  })()`);
}

async function waitSelectionToolbar(client) {
  return waitUntil(async () => {
    return await client.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      const bar = root.querySelector('.fn-selection-toolbar');
      if (bar.getAttribute('data-visible') !== 'true') return null;
      return {
        width: bar.offsetWidth,
        height: bar.offsetHeight,
        cancelHidden: root.querySelector('.fn-toolbar-remove').hidden,
        cancelText: root.querySelector('.fn-toolbar-remove').textContent,
        swatches: Array.from(bar.querySelectorAll('.fn-swatch')).map((item) => getComputedStyle(item).backgroundColor)
      };
    })()`);
  }, 3000, 'selection toolbar');
}

async function hideToast(client) {
  await client.eval(`(() => {
    const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
    root.querySelector('.fn-toast').setAttribute('data-show', 'false');
    return true;
  })()`).catch(() => undefined);
}

async function screenshot(client, filename, prepare) {
  if (prepare) await client.eval(prepare);
  await hideToast(client);
  await sleep(320);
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

let articleAClient = null;
let articleBClient = null;
let dashboardClient = null;

async function main() {
  await mkdir(ARTIFACTS, { recursive: true });
  console.log('FishNote v2 E2E');
  console.log('==========================================');

  let articleTarget = await findTarget((item) => item.type === 'page' && item.url.includes('article-a.html'));
  if (!articleTarget) articleTarget = await newTarget(`${APP}/article-a.html`);
  articleAClient = await connectToPageTarget(articleTarget);
  await preparePage(articleAClient);
  const extensionContext = articleAClient.contexts.find((context) => {
    return typeof context.origin === 'string' && context.origin.startsWith('chrome-extension://');
  });
  if (!extensionContext) throw new Error('Could not discover extension context');
  extensionId = extensionContext.origin.replace('chrome-extension://', '').split('/')[0];
  console.log(`extension: ${extensionId}`);

  await step('reset local test storage through dashboard', async () => {
    const target = await newTarget(`chrome-extension://${extensionId}/dashboard/dashboard.html`);
    const client = await connectToPageTarget(target);
    await waitUntil(async () => (await client.eval('document.readyState')) === 'complete', 6000, 'dashboard load');
    const cleared = await client.eval(`new Promise((resolve) => chrome.storage.local.clear(() => resolve(true)))`);
    assert(cleared === true, 'storage clear failed');
    await closeTarget(target.id);
    client.close();
    await articleAClient.send('Page.navigate', { url: `${APP}/article-a.html` });
    await preparePage(articleAClient);
    return 'storage cleared, article reloaded';
  });

  await step('starts as a full-page bubble entry, closed', async () => {
    const ui = await snapshot(articleAClient);
    assert(!ui.layerOpen, 'layer should start closed');
    assert(ui.bubbleHidden === false, 'bubble should be visible');
    assert(ui.pageHostDisplay === 'none', 'full-page annotation layer should be hidden');
    assert(ui.notes.length === 0, 'new page should have no notes');
    return `theme=${ui.theme}`;
  });

  await step('open full-page annotation layer without horizontal overflow', async () => {
    const ui = await openLayer(articleAClient);
    assert(ui.layerOpen, 'layer should be open');
    assert(ui.bubbleHidden, 'bubble should hide while open');
    assert(ui.pageHostSize.height >= ui.docSize.scrollHeight - 2, `page layer ${ui.pageHostSize.height} should cover ${ui.docSize.scrollHeight}`);
    assert(ui.pageHostSize.width <= ui.docSize.clientWidth + 1, `page layer ${ui.pageHostSize.width} wider than client ${ui.docSize.clientWidth}`);
    assert(ui.docSize.scrollWidth <= ui.docSize.clientWidth + 1, `horizontal overflow: ${ui.docSize.scrollWidth} > ${ui.docSize.clientWidth}`);
    assert(ui.dockText.includes('在任意位置落笔'), `hint missing: ${ui.dockText}`);
    return `page layer ${Math.round(ui.pageHostSize.width)}×${Math.round(ui.pageHostSize.height)}, no horizontal overflow`;
  });

  await step('enter placement mode and click an actual page element', async () => {
    const placing = await clickAdd(articleAClient);
    assert(placing.placing, 'placement mode should be active');
    assert(placing.captureDisplay === 'block', 'full-page click catcher should be visible');
    const ui = await clickVisibleParagraph(articleAClient, 'blockquote', 48, 18);
    assert(ui.composer, 'clicking page should open a note composer');
    assert(ui.placing === false, 'placement mode should end after click');
    return 'composer anchored from a real page click';
  });

  await step('write and save a note anchored at that page position', async () => {
    const text = '这张便签来自网页任意位置，会跟着原文移动。';
    await setComposerText(articleAClient, text);
    await sleep(100);
    const ui = await saveComposer(articleAClient, 1);
    assert(ui.notes.some((note) => note.text === text), 'saved note text missing');
    assert(ui.notes[0].styleTop && ui.notes[0].styleLeft, 'note anchor coordinates missing');
    return `${ui.notes.length} note, anchor ${ui.notes[0].styleLeft},${ui.notes[0].styleTop}`;
  });

  await step('note scrolls with the webpage and follows element layout changes', async () => {
    const before = await snapshot(articleAClient);
    const topBefore = parseFloat(before.notes[0].styleTop);
    await articleAClient.eval(`(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollBy(0, -300);
      return window.scrollY;
    })()`);
    await sleep(250);
    const afterScroll = await snapshot(articleAClient);
    assert(Math.abs(parseFloat(afterScroll.notes[0].styleTop) - topBefore) < 2, 'page-coordinate anchor should not change on scroll');
    const cardViewportDelta = afterScroll.notes[0].card.top - before.notes[0].card.top;
    assert(Math.abs(cardViewportDelta - 300) < 8, `card should scroll with page, viewport delta ${cardViewportDelta}px`);
    await articleAClient.eval(`(() => {
      const spacer = document.createElement('div');
      spacer.id = 'fishnote-test-spacer';
      spacer.style.height = '170px';
      spacer.style.background = 'rgba(15,118,110,.06)';
      document.querySelector('main').before(spacer);
      return true;
    })()`);
    await sleep(1200);
    const shifted = await snapshot(articleAClient);
    const topShifted = parseFloat(shifted.notes[0].styleTop);
    assert(topShifted - topBefore > 100, `note should follow moved element: ${topBefore} -> ${topShifted}`);
    await articleAClient.eval(`document.getElementById('fishnote-test-spacer').remove()`);
    await sleep(1000);
    return `scrolls with page; anchor moved ${Math.round(topShifted - topBefore)}px with layout`;
  });

  await step('close layer hides the whole annotation surface and highlights', async () => {
    await closeLayer(articleAClient);
    const ui = await snapshot(articleAClient);
    assert(ui.pageHostDisplay === 'none', 'annotation surface should be hidden');
    assert(!ui.layerOpen && !ui.bubbleHidden, 'bubble should remain');
    assert(Object.keys(ui.cssHighlightGroups).length === 0, 'highlight groups should be cleared on close');
    return 'layer hidden, bubble remains';
  });

  await step('reopen layer after reload restores notes, highlights and state', async () => {
    await articleAClient.eval(`document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); true`);
    await closeLayer(articleAClient).catch(() => undefined);
    await articleAClient.send('Page.reload', { ignoreCache: false });
    await sleep(500);
    await preparePage(articleAClient);
    const opened = await openLayer(articleAClient);
    assert(opened.notes.length === 1, `expected 1 restored note, got ${opened.notes.length}`);
    const highlights = await articleAClient.eval(`CSS.highlights.get('fishnote-v2-yellow')?.size || 0`);
    assert(highlights === 0, 'no highlights yet');
    await scrollTargetIntoView(articleAClient, 'blockquote', 260);
    await hideToast(articleAClient);
    await screenshot(articleAClient, 'v2-note-anchor.png');
    return 'note restored in its page position after reload';
  });

  await step('note is a transparent outline card and can be resized persistently', async () => {
    await bringNoteIntoView(articleAClient);
    const before = await snapshot(articleAClient);
    const note = before.notes[0];
    assert(note, 'note missing before style check');
    assert(note.bgAlpha <= 0.12, `note should be mostly transparent, alpha=${note.bgAlpha}`);
    assert(/blur\(/i.test(note.backdrop), `note should use backdrop blur: ${note.backdrop}`);
    assert(note.headerButtons === 4, `expected copy/collapse/edit/delete actions, got ${note.headerButtons}`);
    assert(note.resizer, 'note resize handle missing');
    const handle = await articleAClient.eval(`(() => {
      const card = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-note-card');
      const rect = card.querySelector('.fn-note-resizer').getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    await dragMouse(articleAClient, handle, 56, 32);
    const resized = await waitForUI(articleAClient, (ui) => ui.notes[0] && parseFloat(ui.notes[0].styleWidth) > 300, 5000, 'note resized');
    const width = parseFloat(resized.notes[0].styleWidth);
    const height = parseFloat(resized.notes[0].styleHeight);
    await sleep(700);
    const reloaded = await reloadAndRestoreLayer(articleAClient);
    assert(reloaded.notes[0], 'note lost after resize reload');
    assert(Math.abs(parseFloat(reloaded.notes[0].styleWidth) - width) < 2, `resized width did not persist: ${width} -> ${reloaded.notes[0].styleWidth}`);
    assert(Math.abs(parseFloat(reloaded.notes[0].styleHeight) - height) < 2, `resized height did not persist: ${height} -> ${reloaded.notes[0].styleHeight}`);
    await bringNoteIntoView(articleAClient);
    await hideToast(articleAClient);
    await screenshot(articleAClient, 'v21-transparent-resize.png');
    return `transparent alpha ${note.bgAlpha}, resized to ${Math.round(width)}×${Math.round(height)} and persisted`;
  });

  await step('note follows its element, keeps anchor, draws a leader line and collapses to a point', async () => {
    await bringNoteIntoView(articleAClient);
    const before = await snapshot(articleAClient);
    const grip = await articleAClient.eval(`(() => {
      const card = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-note-card');
      const rect = card.querySelector('.fn-drag-grip').getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    await dragMouse(articleAClient, grip, 48, 30);
    const moved = await waitUntil(async () => {
      const ui = await snapshot(articleAClient);
      return ui.notes[0].customOffset && Math.abs(ui.notes[0].cardOffsetLeft - before.notes[0].cardOffsetLeft) > 20 ? ui : null;
    }, 4000, 'note dragged');
    assert(moved.notes[0].anchorLeft === before.notes[0].anchorLeft && moved.notes[0].anchorTop === before.notes[0].anchorTop, 'dragging must keep the original anchor fixed');
    assert(moved.notes[0].cardOffsetLeft > before.notes[0].cardOffsetLeft, 'dragged card should move away from the anchor');
    assert(moved.notes[0].leaderWidth > 20, `leader line missing: ${moved.notes[0].leaderWidth}`);
    await sleep(800);
    const reloaded = await reloadAndRestoreLayer(articleAClient);
    assert(reloaded.notes[0].customOffset, 'custom card offset did not persist');
    assert(Math.abs(parseFloat(reloaded.notes[0].anchorLeft) - parseFloat(before.notes[0].anchorLeft)) < 2, `anchor moved on reload: ${before.notes[0].anchorLeft} -> ${reloaded.notes[0].anchorLeft}`);
    assert(Math.abs(reloaded.notes[0].cardOffsetLeft - moved.notes[0].cardOffsetLeft) < 2, `card offset lost: ${moved.notes[0].cardOffsetLeft} -> ${reloaded.notes[0].cardOffsetLeft}`);
    assert(reloaded.notes[0].leaderWidth > 20, 'leader line did not restore');
    // 页面插入内容导致元素移动时，锚点、卡片和引线应一起跟随。
    const beforeShift = await snapshot(articleAClient);
    await articleAClient.eval(`(() => {
      const spacer = document.createElement('div');
      spacer.id = 'fishnote-follow-spacer';
      spacer.style.height = '120px';
      spacer.style.background = 'rgba(15,118,110,.05)';
      document.querySelector('main').before(spacer);
      return true;
    })()`);
    await sleep(1200);
    const shifted = await snapshot(articleAClient);
    assert(parseFloat(shifted.notes[0].anchorTop) - parseFloat(beforeShift.notes[0].anchorTop) > 100, 'anchor should follow the moved element');
    assert(shifted.notes[0].cardPageTop - beforeShift.notes[0].cardPageTop > 100, 'card should follow the moved anchor');
    assert(Math.abs(shifted.notes[0].leaderWidth - beforeShift.notes[0].leaderWidth) < 2, 'leader length should stay stable when anchor and card move together');
    await articleAClient.eval(`document.getElementById('fishnote-follow-spacer').remove()`);
    await sleep(1000);
    await bringNoteIntoView(articleAClient);
    await hideToast(articleAClient);
    await screenshot(articleAClient, 'v21-drag-leader.png');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      root.querySelector('[data-action="copy-note"]').click();
      return true;
    })()`);
    const copied = await waitForUI(articleAClient, (ui) => ui.toast.visible && ui.toast.text.includes('已复制'), 4000, 'note copied');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      root.querySelector('[data-action="collapse-note"]').click();
      return true;
    })()`);
    const collapsed = await waitForUI(articleAClient, (ui) => ui.collapsedCount === 1 && ui.notes[0].collapsed, 5000, 'note collapsed');
    assert(!collapsed.notes[0].card, 'collapsed note should not render a full card');
    assert(collapsed.notes[0].leaderWidth === 0, 'collapsed point should not keep a leader line');
    await hideToast(articleAClient);
    await bringNoteIntoView(articleAClient).catch(() => undefined);
    await screenshot(articleAClient, 'v21-collapsed-point.png');
    const collapsedReload = await reloadAndRestoreLayer(articleAClient);
    assert(collapsedReload.collapsedCount === 1 && collapsedReload.notes[0].collapsed, 'collapsed point did not persist');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      root.querySelector('.fn-anchor-dot.is-collapsed').click();
      return true;
    })()`);
    const expanded = await waitForUI(articleAClient, (ui) => ui.collapsedCount === 0 && ui.notes[0].card, 5000, 'note expanded');
    assert(expanded.notes[0].headerButtons === 4, 'actions missing after expand');
    return `anchor fixed, card offset ${before.notes[0].cardOffsetLeft}->${moved.notes[0].cardOffsetLeft}, leader ${Math.round(moved.notes[0].leaderWidth)}px; copied/collapsed/expanded`;
  });

  await step('directly highlight actual webpage text and cancel it with four new colors', async () => {
    const selected = await selectTextRange(articleAClient, 'blockquote', '真正有用的笔记，不是把网页复制一遍，而是把此刻的理解留在原地。');
    assert(selected.ok, 'text selection failed');
    const bar = await waitSelectionToolbar(articleAClient);
    assert(bar.swatches.length === 4, `expected four color swatches, got ${bar.swatches.length}`);
    assert(new Set(bar.swatches).size === 4, `swatch colors should be distinct: ${bar.swatches.join(',')}`);
    assert(bar.swatches.includes('rgb(255, 214, 10)') && bar.swatches.includes('rgb(127, 29, 29)'), `unexpected swatch colors: ${bar.swatches.join(',')}`);
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('.fn-selection-toolbar .fn-swatch[data-color="yellow"]').click();
      return true;
    })()`);
    const ui = await waitForUI(articleAClient, (value) => (value.cssHighlightGroups['fishnote-v2-yellow'] || 0) === 1, 5000, 'yellow highlight');
    await articleAClient.eval(`window.getSelection().removeAllRanges()`);
    // 选中已有高亮，工具条出现“取消高亮”
    await selectTextRange(articleAClient, 'blockquote', '真正有用的笔记，不是把网页复制一遍，而是把此刻的理解留在原地。');
    const cancelBar = await waitSelectionToolbar(articleAClient);
    assert(!cancelBar.cancelHidden, 'cancel-highlight button should appear on highlighted text');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('.fn-toolbar-remove').click();
      return true;
    })()`);
    await waitForUI(articleAClient, (value) => (value.cssHighlightGroups['fishnote-v2-yellow'] || 0) === 0, 5000, 'highlight canceled');
    // 重新加上亮黄，继续后续“高亮 + 便签”测试
    await selectTextRange(articleAClient, 'blockquote', '真正有用的笔记，不是把网页复制一遍，而是把此刻的理解留在原地。');
    await waitSelectionToolbar(articleAClient);
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('.fn-selection-toolbar .fn-swatch[data-color="yellow"]').click();
      return true;
    })()`);
    await waitForUI(articleAClient, (value) => (value.cssHighlightGroups['fishnote-v2-yellow'] || 0) === 1, 5000, 'yellow highlight restored');
    await articleAClient.eval(`window.getSelection().removeAllRanges()`);
    return `four colors ${bar.swatches.join(' / ')}, added, canceled, re-added`;
  });

  await step('highlight plus linked note from selected webpage text', async () => {
    const selected = await selectTextRange(articleAClient, 'p', '把笔记从上下文里抽出来，放进另一个庞大的系统里，有时反而会失去它的来处。');
    assert(selected.ok, 'second selection failed');
    await waitSelectionToolbar(articleAClient);
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('.fn-toolbar-note').click();
      return true;
    })()`);
    const composer = await waitForUI(articleAClient, (ui) => ui.composer && ui.composerQuote.includes('把笔记从上下文里抽出来'), 5000, 'linked composer');
    assert(composer.cssHighlightGroups['fishnote-v2-yellow'] === 2, `expected 2 highlight ranges, got ${composer.cssHighlightGroups['fishnote-v2-yellow']}`);
    await setComposerText(articleAClient, '这条便签与网页中的高亮文字关联。');
    await sleep(100);
    const ui = await saveComposer(articleAClient, 2);
    assert(ui.notes.some((note) => note.hasLinkedHighlight), 'linked note marker missing');
    await hideToast(articleAClient);
    await selectTextRange(articleAClient, 'blockquote', '真正有用的笔记').catch(() => undefined);
    await articleAClient.eval(`window.getSelection().removeAllRanges()`).catch(() => undefined);
    await articleAClient.eval(`(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      const quote = document.querySelector('blockquote');
      window.scrollTo(0, quote.getBoundingClientRect().top + window.scrollY - 230);
      return true;
    })()`);
    await sleep(300);
    await screenshot(articleAClient, 'v2-full-page-notes.png');
    return `notes=${ui.notes.length}, highlights=${ui.cssHighlightGroups['fishnote-v2-yellow']}`;
  });

  await step('auto-save a composer draft and restore it after reload', async () => {
    await articleAClient.eval(`(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, 0);
      return true;
    })()`);
    await clickAdd(articleAClient);
    await clickVisibleParagraph(articleAClient, 'h1', 24, 20);
    const draftText = '自动暂存的便签草稿，刷新后应该还在。';
    await setComposerText(articleAClient, draftText);
    await waitUntil(async () => {
      const ui = await snapshot(articleAClient);
      return /已暂存/.test(ui.composerStatus) ? true : false;
    }, 5000, 'composer draft saved');
    await articleAClient.send('Page.reload', { ignoreCache: false });
    await sleep(500);
    await preparePage(articleAClient);
    await waitForUI(articleAClient, (ui) => ui.layerOpen, 8000, 'layer reopened after reload');
    const restored = await waitForUI(articleAClient, (ui) => ui.composer && ui.composerText === draftText, 6000, 'composer draft restored');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      root.querySelector('[data-action="cancel-composer"]').click();
      return true;
    })()`);
    const modal = await waitForUI(articleAClient, (ui) => ui.modalOpen, 3000, 'cancel confirm');
    assert(modal, 'confirm modal did not open');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('[data-action="modal-confirm"]').click();
      return true;
    })()`);
    await waitForUI(articleAClient, (ui) => !ui.composer, 4000, 'composer canceled');
    return 'draft autosaved and restored after reload';
  });

  await step('open page index and edit a saved note', async () => {
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('[data-action="toggle-index"]').click();
      return true;
    })()`);
    const indexed = await waitForUI(articleAClient, (ui) => ui.indexOpen && ui.indexNotes >= 2 && ui.indexHighlights >= 2, 4000, 'index rendered');
    assert(indexed.indexNotes === 2 && indexed.indexHighlights === 2, `index counts ${indexed.indexNotes}/${indexed.indexHighlights}`);
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      root.querySelector('.fn-note-wrap[data-kind="note"] [data-action="edit-note"]').click();
      return true;
    })()`);
    await waitUntil(() => articleAClient.eval(`Boolean(document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-inline-edit'))`), 2500, 'inline editor');
    await articleAClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      const editor = root.querySelector('.fn-inline-edit');
      editor.value = '编辑后的便签：钉在网页上的位置不变。';
      root.querySelector('[data-action="save-edit"]').click();
      return true;
    })()`);
    const ui = await waitForUI(articleAClient, (value) => value.notes.some((note) => note.text.includes('编辑后的便签')), 5000, 'note edited');
    return `index ${indexed.indexNotes} notes / ${indexed.indexHighlights} highlights, note edited`;
  });

  await step('SPA routing keeps per-page annotations separate', async () => {
    await articleAClient.send('Page.navigate', { url: `${APP}/spa/one` });
    await preparePage(articleAClient);
    await waitUntil(() => articleAClient.eval(`location.pathname.endsWith('/spa/one')`), 4000, 'SPA one URL');
    let ui = await waitForUI(articleAClient, (value) => value.layerOpen && value.notes.length === 0, 8000, 'SPA first page empty');
    await addNoteAt(articleAClient, 'h1', '第一章的整页便签。', 1);
    await articleAClient.eval(`document.querySelector('nav button[data-route="two"]').click()`);
    await waitUntil(() => articleAClient.eval(`location.pathname.endsWith('/spa/two') && document.title.includes('第二章')`), 5000, 'SPA two URL/title');
    ui = await waitForUI(articleAClient, (value) => value.layerOpen && value.notes.length === 0, 8000, 'SPA second page empty');
    await addNoteAt(articleAClient, 'h1', '第二章的整页便签。', 1);
    await articleAClient.eval(`document.querySelector('nav button[data-route="one"]').click()`);
    await waitUntil(() => articleAClient.eval(`location.pathname.endsWith('/spa/one') && document.title.includes('第一章')`), 5000, 'SPA one URL back');
    ui = await waitForUI(articleAClient, (value) => value.notes.some((note) => note.text.includes('第一章')), 8000, 'SPA chapter one restored');
    return `${ui.notes.length} note returned on chapter one`;
  });

  await step('new tab inherits layer and auto dark theme', async () => {
    const target = await newTarget(`${APP}/article-b.html`);
    articleBClient = await connectToPageTarget(target);
    await preparePage(articleBClient);
    const ui = await waitForUI(articleBClient, (value) => value.layerOpen && value.theme === 'dark', 10000, 'dark new tab layer');
    const bothThemes = await articleBClient.eval(`(() => {
      const pageRoot = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      const uiRoot = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      return { page: pageRoot.getAttribute('data-theme'), ui: uiRoot.getAttribute('data-theme') };
    })()`);
    assert(bothThemes.page === 'dark' && bothThemes.ui === 'dark', `theme mismatch: ${JSON.stringify(bothThemes)}`);
    assert(ui.notes.length === 0, 'new tab should start with no notes');
    await addNoteAt(articleBClient, 'h1', '夜航时贴在网页上的便签。', 1);
    await hideToast(articleBClient);
    await sleep(300);
    await articleBClient.eval(`(() => { document.documentElement.style.scrollBehavior='auto'; window.scrollTo(0,0); return true; })()`);
    await articleBClient.screenshot('v2-dark-page.png');
    globalThis.articleBTarget = target;
    return `theme=${ui.theme}, layer inherited`;
  });

  await step('dashboard lists all pages and notes', async () => {
    await articleBClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      root.querySelector('[data-action="open-library"]').click();
      return true;
    })()`);
    const target = await waitForTarget((item) => item.type === 'page' && item.url.includes('dashboard/dashboard.html'), 8000, 'dashboard page');
    dashboardClient = await connectToPageTarget(target);
    await dashboardClient.send('Page.bringToFront');
    await dashboardClient.send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    await waitUntil(async () => {
      const value = await dashboardClient.eval(`({ ready: document.readyState, cards: document.querySelectorAll('.page-card').length, error: !document.getElementById('load-error').hidden })`).catch(() => null);
      return value && value.ready === 'complete' && (value.cards >= 4 || value.error) ? value : null;
    }, 10000, 'dashboard data');
    const summary = await dashboardClient.eval(`(() => ({
      cards: document.querySelectorAll('.page-card').length,
      pages: document.getElementById('stat-pages').textContent,
      notes: document.getElementById('stat-notes').textContent,
      highlights: document.getElementById('stat-highlights').textContent,
      storage: document.getElementById('stat-storage').textContent,
      error: document.getElementById('load-error').hidden ? '' : document.getElementById('load-error-text').textContent
    }))()`);
    assert(!summary.error, `dashboard error: ${summary.error}`);
    assert(Number(summary.pages) >= 4, `expected >=4 pages, got ${summary.pages}`);
    assert(Number(summary.notes) >= 5, `expected >=5 notes, got ${summary.notes}`);
    assert(Number(summary.highlights) >= 2, `expected >=2 highlights, got ${summary.highlights}`);
    await dashboardClient.eval(`(() => {
      const input = document.getElementById('search-input');
      input.value = '第一章';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await waitUntil(() => dashboardClient.eval(`document.querySelectorAll('.page-card').length === 1`), 3000, 'dashboard search');
    await dashboardClient.eval(`(() => {
      const input = document.getElementById('search-input');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    await dashboardClient.eval(`document.querySelector('.page-card [data-action="toggle-details"]').click()`);
    assert(await dashboardClient.eval(`!document.querySelector('.page-card .page-details').hidden`), 'details did not open');
    await hideToast(dashboardClient);
    await screenshot(dashboardClient, 'v2-library.png');
    return `${summary.cards} cards, ${summary.pages} pages, ${summary.notes} notes, ${summary.highlights} highlights`;
  });

  await step('dashboard settings and data actions exist', async () => {
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="settings"]').click()`);
    await sleep(250);
    const settings = await dashboardClient.eval(`(() => ({
      visible: !document.getElementById('settings-view').hidden,
      theme: document.getElementById('setting-theme').value,
      layer: document.getElementById('setting-layer-open').checked,
      color: document.getElementById('setting-highlight-color').value,
      dataButtons: document.querySelectorAll('#data-card .button').length
    }))()`);
    assert(settings.visible, 'settings not visible');
    assert(settings.layer === true, 'layer open setting expected true');
    assert(settings.dataButtons >= 4, 'data buttons missing');
    await hideToast(dashboardClient);
    await screenshot(dashboardClient, 'v2-settings.png');
    await dashboardClient.eval(`document.querySelector('.nav-item[data-view="notes"]').click()`);
    return `theme=${settings.theme}, color=${settings.color}`;
  });

  await step('toolbar popup shows current page and toggles layer', async () => {
    const version = await (await fetch(`${CDP}/json/version`)).json();
    const browser = new Client({ webSocketDebuggerUrl: version.webSocketDebuggerUrl, url: 'browser' });
    await browser.ready;
    const target = await findTarget((item) => item.type === 'page' && item.url.includes('article-b.html'));
    if (!target) throw new Error('article B target missing');
    await browser.send('Target.activateTarget', { targetId: target.id });
    await sleep(200);
    const opened = await dashboardClient.eval(`(async () => {
      try { await chrome.action.openPopup(); return true; } catch (error) { return error.message; }
    })()`);
    assert(opened === true, `openPopup failed: ${opened}`);
    const popup = await waitForTarget((item) => item.type === 'page' && item.url.includes('popup/popup.html'), 5000, 'popup');
    const popupClient = await connectToPageTarget(popup);
    await waitUntil(() => popupClient.eval(`document.readyState === 'complete'`), 4000, 'popup ready');
    const data = await waitUntil(async () => {
      const value = await popupClient.eval(`(async () => ({
        title: document.getElementById('page-title').textContent,
        url: document.getElementById('page-url').textContent,
        notes: document.getElementById('note-count').textContent,
        highlights: document.getElementById('highlight-count').textContent,
        label: document.getElementById('open-panel-label').textContent,
        shortcut: document.getElementById('shortcut').textContent,
        quickShortcut: document.getElementById('shortcut-quick').textContent,
        commands: (await chrome.commands.getAll()).map((item) => ({ name: item.name, shortcut: item.shortcut })),
        unsupported: !document.getElementById('unsupported').hidden
      }))()`);
      return !value.unsupported ? value : null;
    }, 5000, 'popup current tab');
    assert(data.title.includes('夜航札记'), `popup title: ${data.title}`);
    assert(data.notes === '1' && data.highlights === '0', `popup counts ${data.notes}/${data.highlights}`);
    const commandNames = data.commands.map((item) => item.name);
    assert(commandNames.includes('quick-note') && commandNames.includes('toggle-layer'), `commands missing: ${commandNames.join(',')}`);
    const quickCommand = data.commands.find((item) => item.name === 'quick-note');
    assert(quickCommand && quickCommand.shortcut, 'quick-note shortcut is not registered');
    assert(data.quickShortcut.replace(/\s/g, '').includes('Q'), `popup quick shortcut label: ${data.quickShortcut}`);
    await popupClient.screenshot('v2-popup.png');
    await popupClient.eval(`document.getElementById('open-panel').click()`);
    await sleep(700);
    const ui = await snapshot(articleBClient);
    assert(!ui.layerOpen, 'popup should close the layer');
    await hideToast(articleBClient);
    await popupClient.close();
    browser.close();
    return `popup ${data.notes} notes, toggled layer off`;
  });

  await step('mobile layout keeps notes and toolbar inside viewport', async () => {
    await articleBClient.eval(`(() => { const u=document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer'); if (u.querySelector('.fn-dock').hidden) u.querySelector('.fn-bubble').click(); return true; })()`);
    await sleep(300);
    await articleBClient.send('Emulation.setDeviceMetricsOverride', {
      width: 420,
      height: 820,
      deviceScaleFactor: 1,
      mobile: true
    });
    await sleep(500);
    const ui = await snapshot(articleBClient);
    assert(ui.layerOpen, 'mobile layer should be open');
    const dock = await articleBClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-ui-layer');
      const dockRect = root.querySelector('.fn-dock').getBoundingClientRect();
      const noteRect = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-note-card').getBoundingClientRect();
      return { dock: { left: dockRect.left, right: dockRect.right, bottom: dockRect.bottom }, note: { left: noteRect.left, right: noteRect.right, width: noteRect.width } };
    })()`);
    assert(dock.dock.left >= 0 && dock.dock.right <= 421, `dock overflow: ${JSON.stringify(dock.dock)}`);
    assert(dock.note.left >= 0 && dock.note.right <= 421, `note overflow: ${JSON.stringify(dock.note)}`);
    await screenshot(articleBClient, 'v2-mobile.png');
    await articleBClient.send('Emulation.clearDeviceMetricsOverride');
    return `dock ${Math.round(dock.dock.left)}..${Math.round(dock.dock.right)}, note width ${Math.round(dock.note.width)}`;
  });

  await step('multiple inner scroll panes keep notes and points attached', async () => {
    const target = await newTarget(`${APP}/panes.html`);
    const panesClient = await connectToPageTarget(target);
    await preparePage(panesClient);
    await waitForUI(panesClient, (ui) => ui.layerOpen && ui.pageHostDisplay === 'block', 8000, 'panes layer open');
    await addNoteAt(panesClient, '#left-pane p:nth-of-type(3)', '左栏内部滚动时，便签应该跟着元素移动。', 1);
    const before = await snapshot(panesClient);
    assert(before.notes.length === 1, 'pane note missing');
    assert(before.notes[0].visibility !== 'hidden', 'pane note should initially be visible');
    await panesClient.eval(`(() => { const pane = document.getElementById('left-pane'); pane.scrollTop = 40; return pane.scrollTop; })()`);
    await sleep(650);
    const leftScrolled = await snapshot(panesClient);
    assert(parseFloat(before.notes[0].anchorTop) - parseFloat(leftScrolled.notes[0].anchorTop) > 25, `note should follow left pane scroll: ${before.notes[0].anchorTop} -> ${leftScrolled.notes[0].anchorTop}`);
    assert(leftScrolled.notes[0].visibility !== 'hidden', 'pane note should remain visible inside the scrollport');
    assert(before.notes[0].cardPageTop - leftScrolled.notes[0].cardPageTop > 25, 'note card should follow left pane scroll');
    const leftStableTop = leftScrolled.notes[0].anchorTop;
    await panesClient.eval(`(() => { const pane = document.getElementById('right-pane'); pane.scrollTop = 130; return pane.scrollTop; })()`);
    await sleep(650);
    const rightScrolled = await snapshot(panesClient);
    assert(Math.abs(parseFloat(rightScrolled.notes[0].anchorTop) - parseFloat(leftStableTop)) < 2, 'right pane scroll must not move the left pane note');
    await panesClient.eval(`(() => {
      const root = document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-page-layer');
      root.querySelector('[data-action="collapse-note"]').click();
      return true;
    })()`);
    const collapsed = await waitForUI(panesClient, (ui) => ui.collapsedCount === 1, 5000, 'pane note collapsed');
    const pointTop = collapsed.notes[0].anchorTop;
    await panesClient.eval(`(() => { const pane = document.getElementById('left-pane'); pane.scrollTop = 240; return pane.scrollTop; })()`);
    await sleep(650);
    const pointScrolled = await snapshot(panesClient);
    assert(parseFloat(pointScrolled.notes[0].anchorTop) < parseFloat(pointTop) - 30, 'collapsed point should follow its inner scroll pane');
    assert(pointScrolled.notes[0].visibility === 'hidden', 'collapsed point should hide when its anchor leaves the scrollport');
    await panesClient.eval(`(() => { const pane = document.getElementById('left-pane'); pane.scrollTop = 40; return pane.scrollTop; })()`);
    await sleep(650);
    const restored = await snapshot(panesClient);
    assert(restored.notes[0].visibility !== 'hidden', 'collapsed point should return when the anchor scrolls back');
    await hideToast(panesClient);
    await screenshot(panesClient, 'v21-pane-scroll.png');
    panesClient.close();
    return 'left pane follows; right pane independent; point hides outside scrollport and returns';
  });

  await step('no unexpected extension errors', async () => {
    const relevant = exceptions.filter((item) => JSON.stringify(item.details).includes('chrome-extension'));
    assert(relevant.length === 0, `extension exceptions: ${relevant.length}`);
    assert(consoleErrors.length === 0, `console errors: ${consoleErrors.length}`);
    return `page exceptions=${exceptions.length}, extension exceptions=0, console errors=0`;
  });

  console.log('==========================================');
  console.log('SUMMARY');
  for (const result of results) {
    console.log(`${result.status}  ${result.name}${result.error ? ` — ${result.error}` : ''}`);
  }
  console.log('screenshots:', ARTIFACTS);
  await writeFile(path.join(ARTIFACTS, 'e2e-v2-results.json'), JSON.stringify({ results, exceptions, consoleErrors }, null, 2));
  process.exit(results.some((result) => result.status !== 'PASS') ? 1 : 0);
}

main().catch(async (error) => {
  console.error('\nE2E FAILED:', error.stack || error.message);
  try {
    if (articleAClient) {
      await articleAClient.send('Page.bringToFront').catch(() => undefined);
      await articleAClient.screenshot('e2e-v2-failure.png');
    }
  } catch (nested) {
    console.error('failure screenshot failed:', nested.message);
  }
  console.error('exceptions:', JSON.stringify(exceptions.slice(-4), null, 2));
  console.error('console errors:', JSON.stringify(consoleErrors.slice(-8), null, 2));
  process.exit(1);
});
