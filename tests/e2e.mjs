/*
 * 鱼笺 v2.2.2 端到端测试（CDP）
 * 前置：
 *   node tests/server.mjs
 *   Edge --headless=new --remote-debugging-port=9340
 *        --load-extension=<repo>/extension --disable-extensions-except=<repo>/extension
 * 运行：
 *   node tests/e2e.mjs
 *
 * 本套测试覆盖：整页元素色块、右侧可缩放批注面板、点击元素展开/隐藏、
 * 面板编辑与持久化、窗口滚动、内部滚动、高亮联动、SPA、移动端和仪表盘。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS = path.join(__dirname, 'artifacts');
const CDP = 'http://127.0.0.1:9340';
const APP = 'http://127.0.0.1:8787';
const VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const TYPED_NOTE_TEXT = '连续输入测试：草稿自动保存时，右侧输入框不能丢焦点。';

const exceptions = [];
const consoleErrors = [];
const results = [];
let extensionId = '';
let dashboardClient = null;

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
    await writeFile(path.join(ARTIFACTS, filename), Buffer.from(shot.data, 'base64'));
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

async function waitForTarget(predicate, timeout = 10000, label = 'target') {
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

async function connectToPageTarget(target) {
  const client = new Client(target);
  await client.ready;
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable').catch(() => undefined);
  await client.send('Emulation.setDeviceMetricsOverride', VIEWPORT).catch(() => undefined);
  return client;
}

async function waitUntil(fn, timeout = 8000, label = 'condition') {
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

const SNAPSHOT = `(() => {
  const pageHost = document.getElementById('fishnote-v2-page');
  const uiHost = document.getElementById('fishnote-v2-ui');
  const pageRoot = pageHost && pageHost.shadowRoot ? pageHost.shadowRoot.querySelector('.fn-page-layer') : null;
  const uiRoot = uiHost && uiHost.shadowRoot ? uiHost.shadowRoot.querySelector('.fn-ui-layer') : null;
  if (!pageHost || !uiHost || !pageRoot || !uiRoot) return null;
  const panel = uiRoot.querySelector('.fn-notes-panel');
  const panelBody = uiRoot.querySelector('.fn-panel-body');
  const pageRect = (node) => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  };
  return {
    layerOpen: !uiRoot.querySelector('.fn-dock').hidden,
    bubbleHidden: uiRoot.querySelector('.fn-bubble').hidden,
    pageHostDisplay: getComputedStyle(pageHost).display,
    pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    doc: {
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      scrollY: window.scrollY
    },
    panel: {
      hidden: !panel || panel.hidden,
      width: panel ? panel.getBoundingClientRect().width : 0,
      left: panel ? panel.getBoundingClientRect().left : 0,
      top: panel ? panel.getBoundingClientRect().top : 0,
      right: panel ? panel.getBoundingClientRect().right : 0,
      sub: uiRoot.querySelector('.fn-panel-sub')?.textContent || '',
      bodyText: panelBody ? panelBody.textContent.slice(0, 600) : '',
      noteCount: uiRoot.querySelectorAll('.fn-panel-note-row').length,
      highlightCount: uiRoot.querySelectorAll('.fn-panel-highlight-row').length,
      selected: Boolean(uiRoot.querySelector('.fn-panel-selected')),
      selectedText: uiRoot.querySelector('.fn-panel-selected .fn-panel-note-text')?.textContent || '',
      editing: Boolean(uiRoot.querySelector('.fn-panel-selected .fn-panel-textarea')),
      composer: Boolean(uiRoot.querySelector('.fn-panel-composer')),
      composerText: uiRoot.querySelector('.fn-panel-composer .fn-panel-textarea')?.value || '',
      composerQuote: uiRoot.querySelector('.fn-panel-composer .fn-panel-quote')?.textContent || '',
      hasEditor: Boolean(uiRoot.querySelector('.fn-panel-textarea')),
      actionCount: uiRoot.querySelectorAll('.fn-panel-note-actions [data-action]').length
    },
    tintCount: pageRoot.querySelectorAll('.fn-element-tint').length,
    tints: Array.from(pageRoot.querySelectorAll('.fn-element-tint')).map((node) => {
      const style = getComputedStyle(node);
      return {
        id: node.dataset.id || '',
        active: node.classList.contains('is-active'),
        draft: node.classList.contains('is-draft'),
        hidden: node.hidden,
        className: node.className,
        border: style.borderColor,
        background: style.backgroundColor,
        rect: pageRect(node)
      };
    }),
    cardCount: pageRoot.querySelectorAll('.fn-note-card').length,
    oldPointCount: pageRoot.querySelectorAll('.fn-note-collapsed').length,
    placing: pageRoot.dataset.placing === 'true',
    captureDisplay: getComputedStyle(pageRoot.querySelector('.fn-capture-layer')).display,
    cssGroups: (() => {
      const out = {};
      if (window.CSS && CSS.highlights) {
        for (const [name, highlight] of CSS.highlights.entries()) out[name] = highlight.size;
      }
      return out;
    })(),
    dockRight: uiRoot.querySelector('.fn-dock').getBoundingClientRect().right,
    toolbarVisible: uiRoot.querySelector('.fn-selection-toolbar')?.dataset.visible === 'true',
    toolbarButtons: Array.from(uiRoot.querySelectorAll('.fn-selection-toolbar button')).map((button) => ({
      color: button.dataset.color || '',
      action: button.dataset.action || '',
      hidden: button.hidden,
      text: button.textContent.trim()
    })),
    theme: pageRoot.dataset.theme,
    version: '2.2.2'
  };
})()`;

async function getSnap(client) {
  return client.eval(SNAPSHOT);
}

async function waitForExtension(client, timeout = 30000) {
  try {
    return await waitUntil(async () => {
      const ok = await client.eval(`Boolean(document.getElementById('fishnote-v2-ui')?.shadowRoot?.querySelector('.fn-bubble'))`);
      return ok;
    }, timeout, 'FishNote extension injection');
  } catch (error) {
    await client.send('Page.reload', { ignoreCache: true }).catch(() => undefined);
    await sleep(1200);
    return waitUntil(async () => {
      return client.eval(`Boolean(document.getElementById('fishnote-v2-ui')?.shadowRoot?.querySelector('.fn-bubble'))`);
    }, timeout, 'FishNote extension injection after reload');
  }
}

async function reloadPage(client) {
  await client.send('Page.reload', { ignoreCache: true });
  await sleep(1200);
  await waitForExtension(client);
  await sleep(450);
}

async function navigateTo(client, url) {
  await client.send('Page.navigate', { url });
  await sleep(1300);
  await waitForExtension(client);
  await sleep(450);
}

async function ensureLayer(client) {
  const snap = await getSnap(client);
  assert(snap, 'FishNote UI missing');
  if (!snap.layerOpen) {
    await client.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('.fn-bubble').click(); return true; })()`);
    await waitUntil(async () => (await getSnap(client)).layerOpen, 4000, 'layer open');
    await sleep(250);
  }
}

async function ensurePanel(client) {
  await ensureLayer(client);
  const snap = await getSnap(client);
  if (snap.panel.hidden) {
    await client.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('[data-action="toggle-index"]').click(); return true; })()`);
    await waitUntil(async () => !(await getSnap(client)).panel.hidden, 4000, 'panel open');
    await sleep(200);
  }
}

async function clickAt(client, x, y) {
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function placeOn(client, selector, text) {
  await ensureLayer(client);
  await client.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('.fn-dock [data-action="start-placing"]').click(); return true; })()`);
  await waitUntil(async () => (await getSnap(client)).placing, 3000, 'placement mode');
  const point = await client.eval(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.left + Math.min(80, r.width/2), y:r.top + Math.min(30, r.height/2)}; })()`);
  assert(point, `target not found: ${selector}`);
  await clickAt(client, point.x, point.y);
  await waitUntil(async () => (await getSnap(client)).panel.composer, 5000, 'right-side composer');
  await sleep(180);
  if (text) {
    await client.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; const ta=sr.querySelector('.fn-panel-composer .fn-panel-textarea'); ta.value=${JSON.stringify(text)}; ta.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    await client.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('[data-action="save-note"]').click(); return true; })()`);
    await waitUntil(async () => !(await getSnap(client)).panel.composer, 5000, 'note saved');
  }
  await sleep(300);
  return getSnap(client);
}

async function selectParagraph(client, needle) {
  const result = await client.eval(`(() => {
    const p=[...document.querySelectorAll('p')].find((el)=>el.textContent.includes(${JSON.stringify(needle)}));
    if(!p) return null;
    const range=document.createRange();
    range.selectNodeContents(p);
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,clientX:300,clientY:320}));
    return selection.toString().slice(0,40);
  })()`);
  assert(result, `paragraph not found: ${needle}`);
  await waitUntil(async () => (await getSnap(client)).toolbarVisible, 3000, 'selection toolbar');
  return result;
}

async function clickUi(client, selector) {
  return client.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; const el=sr.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.click(); return true; })()`);
}

async function confirmModal(client) {
  await waitUntil(async () => (await getSnap(client)).panel, 3000, 'ui');
  await clickUi(client, '[data-action="modal-confirm"]');
  await sleep(500);
}

async function resizePanel(client, delta) {
  const rect = await client.eval(`document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('.fn-notes-panel').getBoundingClientRect().toJSON()`);
  const x = rect.left + 4;
  const y = rect.top + rect.height / 2;
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  for (const step of [0.25, 0.55, 0.85, 1]) {
    await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - delta * step, y, button: 'left' });
    await sleep(55);
  }
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x - delta, y, button: 'left', clickCount: 1 });
  await sleep(900);
  return (await getSnap(client)).panel.width;
}

async function step(name, fn) {
  const started = Date.now();
  process.stdout.write(`• ${name} ... `);
  try {
    const value = await fn();
    const ms = Date.now() - started;
    results.push({ name, ok: true, ms, value: value === undefined ? null : value });
    console.log(`PASS (${ms}ms)`);
    return value;
  } catch (error) {
    const ms = Date.now() - started;
    results.push({ name, ok: false, ms, error: error.message });
    console.log(`FAIL (${ms}ms)\n  ${error.message}`);
    throw error;
  }
}

async function main() {
  await mkdir(ARTIFACTS, { recursive: true });
  const pageTarget = await waitForTarget((target) => target.type === 'page' && target.url.includes('article-a'), 12000, 'article-a page');
  const article = await connectToPageTarget(pageTarget);
  await article.send('Page.bringToFront');
  await waitForExtension(article);

  const extContext = await waitUntil(async () => {
    return article.contexts.find((context) => typeof context.origin === 'string' && context.origin.startsWith('chrome-extension://')) || null;
  }, 8000, 'extension execution context');
  extensionId = extContext.origin.replace('chrome-extension://', '').split('/')[0];

  await step('reset local test storage through dashboard', async () => {
    const target = await newTarget(`chrome-extension://${extensionId}/dashboard/dashboard.html`);
    dashboardClient = await connectToPageTarget(target);
    await waitUntil(async () => (await dashboardClient.eval('document.readyState')) === 'complete', 6000, 'dashboard load');
    const cleared = await dashboardClient.eval(`new Promise((resolve) => chrome.storage.local.clear(() => resolve(true)))`);
    assert(cleared === true, 'storage clear failed');
    await navigateTo(article, `${APP}/article-a.html`);
    await article.send('Page.bringToFront');
    return 'storage cleared, article reloaded';
  });

  await step('starts closed with a full-page bubble entry', async () => {
    const snap = await getSnap(article);
    assert(snap, 'FishNote UI missing');
    assert(!snap.layerOpen, 'layer should start closed');
    assert(!snap.bubbleHidden, 'bubble should be visible');
    assert(snap.pageHostDisplay === 'none', 'page host should be hidden');
    assert(snap.tintCount === 0 && snap.cardCount === 0, 'new page should have no annotations');
  });

  await step('opens full-page layer and right resizable panel without overflow', async () => {
    await ensureLayer(article);
    const snap = await getSnap(article);
    assert(snap.layerOpen, 'layer should be open');
    assert(snap.bubbleHidden, 'bubble should hide');
    assert(!snap.panel.hidden, 'right panel should be open by default');
    assert(snap.panel.width >= 300 && snap.panel.width <= 620, `panel width ${snap.panel.width}`);
    assert(!snap.pageOverflow, `horizontal overflow: ${snap.doc.scrollWidth} > ${snap.doc.width}`);
    assert(snap.dockRight <= snap.panel.left + 1, `dock should sit left of panel: dock ${snap.dockRight}, panel ${snap.panel.left}`);
    assert(snap.cardCount === 0, 'floating note cards should be gone');
    assert(snap.panel.bodyText.includes('还没有批注'), 'empty panel copy missing');
    await article.screenshot('v22-panel-empty.png');
  });

  await step('placement opens a right-side composer, not a floating card', async () => {
    await ensureLayer(article);
    await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('.fn-dock [data-action="start-placing"]').click(); return true; })()`);
    await waitUntil(async () => (await getSnap(article)).placing, 3000, 'placement mode');
    const point = await article.eval(`(() => { const r=document.querySelector('h1').getBoundingClientRect(); return {x:r.left+80,y:r.top+r.height/2}; })()`);
    await clickAt(article, point.x, point.y);
    await waitUntil(async () => (await getSnap(article)).panel.composer, 5000, 'panel composer');
    const snap = await getSnap(article);
    assert(snap.panel.composer, 'composer should be in right panel');
    assert(snap.panel.hasEditor, 'panel textarea missing');
    assert(snap.cardCount === 0, 'page should not render a floating composer/card');
    assert(snap.tintCount === 1 && snap.tints[0].draft, 'draft element tint missing');

    // 真实键盘输入跨越草稿自动暂存（650ms），焦点和 textarea 身份都必须保持。
    const editorPoint = await article.eval(`(() => {
      const sr=document.getElementById('fishnote-v2-ui').shadowRoot;
      const ta=sr.querySelector('.fn-panel-composer .fn-panel-textarea');
      window.__fnEditor = ta;
      const r=ta.getBoundingClientRect();
      return {x:r.left+60, y:r.top+28};
    })()`);
    await clickAt(article, editorPoint.x, editorPoint.y);
    await sleep(150);
    await article.send('Input.insertText', { text: '连续输入测试：草稿自动保存时，' });
    await sleep(950);
    const afterAutoSave = await article.eval(`(() => {
      const host=document.getElementById('fishnote-v2-ui');
      const sr=host.shadowRoot;
      const ta=sr.querySelector('.fn-panel-composer .fn-panel-textarea');
      return {
        value: ta ? ta.value : '',
        focused: document.activeElement === host && sr.activeElement === ta,
        same: window.__fnEditor === ta,
        connected: Boolean(ta && ta.isConnected)
      };
    })()`);
    assert(afterAutoSave.focused, 'composer textarea lost focus after draft autosave');
    assert(afterAutoSave.same && afterAutoSave.connected, 'composer textarea was rebuilt after draft autosave');
    assert(afterAutoSave.value.includes('连续输入测试'), 'typed text lost after draft autosave');
    await article.send('Input.insertText', { text: '右侧输入框不能丢焦点。' });
    await sleep(300);
    return 'right-side composer open and typing stable';
  });

  await step('saves a note as a clickable element tint', async () => {
    const text = TYPED_NOTE_TEXT;
    await clickUi(article, '[data-action="save-note"]');
    await waitUntil(async () => !(await getSnap(article)).panel.composer, 5000, 'composer close');
    const snap = await getSnap(article);
    assert(snap.panel.noteCount === 1, `expected 1 note row, got ${snap.panel.noteCount}`);
    assert(snap.panel.selectedText === text, `saved note not selected in panel: ${snap.panel.selectedText}`);
    assert(snap.panel.sub.includes('1 便签'), `panel count should include note: ${snap.panel.sub}`);
    assert(snap.tintCount === 1 && snap.tints[0].active, 'saved note should have an active element tint');
    assert(snap.tints[0].rect.width > 20 && snap.tints[0].rect.height > 20, 'tint has no size');
    assert(snap.cardCount === 0, 'no note cards allowed');
    const h1 = await article.eval(`document.querySelector('h1').getBoundingClientRect().toJSON()`);
    assert(Math.abs(snap.tints[0].rect.top - h1.top) < 4, `tint should cover the h1: tint ${snap.tints[0].rect.top}, h1 ${h1.top}`);
    await article.screenshot('v22-panel-saved.png');
  });

  await step('clicking the element hides and reveals the note with deeper color', async () => {
    const active = await getSnap(article);
    await article.eval(`(() => { document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-element-tint').click(); return true; })()`);
    await article.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 500 });
    await sleep(250);
    const hidden = await getSnap(article);
    assert(!hidden.panel.selected, 'clicking element should hide selected note detail');
    assert(!hidden.tints[0].active, 'hidden note tint should return to light state');
    assert(active.tints[0].active, 'note should start in deep state');
    await article.eval(`(() => { document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-element-tint').click(); return true; })()`);
    await sleep(250);
    const shown = await getSnap(article);
    assert(shown.panel.selected && shown.tints[0].active, 'clicking element again should reveal the note and deepen color');
    await article.screenshot('v22-element-toggle.png');
    return 'toggle works';
  });

  await step('note edit in the right panel persists after reload', async () => {
    await ensurePanel(article);
    if (!(await getSnap(article)).panel.selected) {
      await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('.fn-panel-note-row')?.click(); return true; })()`);
      await waitUntil(async () => (await getSnap(article)).panel.selected, 3000, 'note selected');
    }
    await clickUi(article, '[data-action="panel-edit-note"]');
    await waitUntil(async () => (await getSnap(article)).panel.editing, 3000, 'note editor');
    const edited = '右侧面板修改后的内容，刷新后仍然在。';
    await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; const ta=sr.querySelector('.fn-panel-selected .fn-panel-textarea'); ta.value=${JSON.stringify(edited)}; ta.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    await clickUi(article, '[data-action="panel-save-edit"]');
    await waitUntil(async () => (await getSnap(article)).panel.selectedText === edited, 5000, 'edit saved');
    await reloadPage(article);
    const snap = await getSnap(article);
    assert(snap.panel.hidden === false, 'panel should reopen after reload');
    assert(snap.panel.noteCount === 1, `note lost after reload: ${snap.panel.noteCount}`);
    assert(snap.panel.bodyText.includes(edited), 'edited text lost after reload');
    assert(snap.tintCount === 1, 'tint lost after reload');
    return 'edit persisted';
  });

  await step('panel resize persists and dock follows', async () => {
    await ensurePanel(article);
    const before = (await getSnap(article)).panel.width;
    const width = await resizePanel(article, 120);
    assert(width > before + 80, `panel should widen: ${before} -> ${width}`);
    const afterResize = await getSnap(article);
    assert(afterResize.dockRight <= afterResize.panel.left + 1, 'dock should follow panel width');
    await reloadPage(article);
    const snap = await getSnap(article);
    assert(Math.abs(snap.panel.width - width) < 3, `panel width not persisted: ${width} -> ${snap.panel.width}`);
    await article.screenshot('v22-panel-resized.png');
  });

  await step('window scrolling keeps the tint aligned to its element', async () => {
    const before = await getSnap(article);
    const h1Before = await article.eval(`document.querySelector('h1').getBoundingClientRect().top`);
    await article.eval(`window.scrollTo(0, 220); true`);
    await sleep(450);
    const after = await getSnap(article);
    const h1After = await article.eval(`document.querySelector('h1').getBoundingClientRect().top`);
    assert(after.tints[0], 'tint vanished while scrolling');
    assert(Math.abs(after.tints[0].rect.top - h1After) < 3, `tint should follow h1: ${after.tints[0].rect.top} vs ${h1After}`);
    assert(Math.abs((before.tints[0].rect.top - 220) - after.tints[0].rect.top) < 3, 'tint should move with window scroll');
    await article.eval(`window.scrollTo(0,0); true`);
    await sleep(300);
  });

  await step('closing the panel keeps tints; clicking a tint reopens it', async () => {
    await clickUi(article, '[data-action="close-index"]');
    await waitUntil(async () => (await getSnap(article)).panel.hidden, 3000, 'panel close');
    const closed = await getSnap(article);
    assert(closed.panel.hidden, 'panel should be hidden');
    assert(closed.tintCount === 1, 'tint should remain while panel is closed');
    assert(!closed.tints[0].active, 'closing panel should clear selected/deep state');
    await article.eval(`(() => { document.getElementById('fishnote-v2-page').shadowRoot.querySelector('.fn-element-tint').click(); return true; })()`);
    await sleep(350);
    const reopened = await getSnap(article);
    assert(!reopened.panel.hidden, 'clicking tint should reopen panel');
    assert(reopened.panel.selected && reopened.tints[0].active, 'clicking tint should select note');
  });

  await step('four-color highlight and cancel-highlight work from the selection toolbar', async () => {
    await selectParagraph(article, '我们每天划过');
    const bar = await getSnap(article);
    const colors = bar.toolbarButtons.filter((button) => button.color).map((button) => button.color);
    assert(colors.length === 4 && new Set(colors).size === 4, `expected four swatches, got ${colors.join(',')}`);
    await clickUi(article, '.fn-selection-toolbar .fn-swatch[data-color="yellow"]');
    await waitUntil(async () => (await getSnap(article)).cssGroups['fishnote-v2-yellow'] >= 1, 5000, 'yellow highlight');
    const highlighted = await getSnap(article);
    assert(highlighted.panel.highlightCount === 1, `panel should list highlight: ${highlighted.panel.highlightCount}`);
    await selectParagraph(article, '我们每天划过');
    const cancelBar = await getSnap(article);
    assert(cancelBar.toolbarButtons.some((button) => button.action === 'selection-unhighlight' && !button.hidden), 'cancel-highlight button should be visible');
    await clickUi(article, '[data-action="selection-unhighlight"]');
    await waitUntil(async () => !(await getSnap(article)).cssGroups['fishnote-v2-yellow'], 5000, 'highlight cancelled');
    const cancelled = await getSnap(article);
    assert(cancelled.panel.highlightCount === 0, 'highlight should be removed from panel');
    await article.screenshot('v22-highlight-cancel.png');
  });

  await step('highlight can create a linked note in the right panel', async () => {
    await selectParagraph(article, '直到某一句话');
    await clickUi(article, '[data-action="selection-note"]');
    await waitUntil(async () => (await getSnap(article)).panel.composer, 6000, 'linked composer');
    const composer = await getSnap(article);
    assert(composer.panel.composer && composer.panel.composerQuote.length > 0, 'highlight quote missing from panel composer');
    const text = '这处高亮已经在右侧面板里关联了一条便签。';
    await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; const ta=sr.querySelector('.fn-panel-composer .fn-panel-textarea'); ta.value=${JSON.stringify(text)}; ta.dispatchEvent(new Event('input',{bubbles:true})); sr.querySelector('[data-action="save-note"]').click(); return true; })()`);
    await waitUntil(async () => (await getSnap(article)).panel.noteCount === 2, 6000, 'linked note saved');
    const saved = await getSnap(article);
    assert(saved.panel.highlightCount === 1, `expected linked highlight row, got ${saved.panel.highlightCount}`);
    assert(saved.tintCount === 2, `expected two tints, got ${saved.tintCount}`);
    assert(saved.tints.some((tint) => /(?:^|\s)color-/.test(tint.className)), 'linked tint should carry the highlight color class');
    await article.screenshot('v22-linked-note.png');
  });

  await step('composer draft auto-saves and restores after reload', async () => {
    await ensureLayer(article);
    await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('.fn-dock [data-action="start-placing"]').click(); return true; })()`);
    await waitUntil(async () => (await getSnap(article)).placing, 3000, 'draft placement');
    const point = await article.eval(`(() => { const r=document.querySelector('.article-body p')?.getBoundingClientRect() || document.querySelector('p').getBoundingClientRect(); return {x:r.left+20,y:r.top+10}; })()`);
    await clickAt(article, point.x, point.y);
    await waitUntil(async () => (await getSnap(article)).panel.composer, 4000, 'draft composer');
    const draft = '这是一条尚未贴上的草稿，刷新后应该还在右侧编辑器里。';
    await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; const ta=sr.querySelector('.fn-panel-composer .fn-panel-textarea'); ta.value=${JSON.stringify(draft)}; ta.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    await sleep(1100);
    await reloadPage(article);
    const restored = await getSnap(article);
    assert(restored.panel.composer, 'restored composer missing');
    assert(restored.panel.composerText.includes(draft), `draft text lost: ${restored.panel.composerText}`);
    await article.screenshot('v22-draft-restored.png');
    await clickUi(article, '[data-action="cancel-composer"]');
    await sleep(250);
    await clickUi(article, '[data-action="modal-confirm"]');
    await waitUntil(async () => !(await getSnap(article)).panel.composer, 4000, 'draft cancelled');
  });

  await step('deleting a note removes its tint and updates panel counts', async () => {
    await ensurePanel(article);
    const before = await getSnap(article);
    const row = await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; const row=sr.querySelector('.fn-panel-note-row'); if(row) row.click(); return Boolean(row); })()`);
    assert(row, 'note row missing');
    await sleep(250);
    await article.eval(`(() => { const sr=document.getElementById('fishnote-v2-ui').shadowRoot; sr.querySelector('[data-action="panel-delete-note"]').click(); return true; })()`);
    await waitUntil(async () => Boolean(await article.eval(`document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('[data-action="modal-confirm"]')`)), 3000, 'delete note modal');
    await confirmModal(article);
    await waitUntil(async () => (await getSnap(article)).panel.noteCount === before.panel.noteCount - 1, 5000, 'note deleted');
    const after = await getSnap(article);
    assert(after.tintCount === before.tintCount - 1, `tint not removed: ${before.tintCount} -> ${after.tintCount}`);
    assert(after.panel.highlightCount >= 1, 'linked highlight should remain after note deletion');
    await clickUi(article, '[data-action="panel-delete-highlight"]');
    await waitUntil(async () => Boolean(await article.eval(`document.getElementById('fishnote-v2-ui').shadowRoot.querySelector('[data-action="modal-confirm"]')`)), 3000, 'delete highlight modal');
    await confirmModal(article);
    await waitUntil(async () => (await getSnap(article)).panel.highlightCount === 0, 5000, 'highlight deleted');
    const final = await getSnap(article);
    assert(final.panel.highlightCount === 0, `highlight not deleted: ${final.panel.highlightCount}`);
  });

  await step('multi-pane inner scroll follows and clips the element tint', async () => {
    await navigateTo(article, `${APP}/panes.html`);
    await ensurePanel(article);
    await placeOn(article, '.pane .block', '左边区块里的便签，滚动内部容器时也必须跟着元素。');
    const before = await getSnap(article);
    const block = await article.eval(`document.querySelector('.pane .block').getBoundingClientRect().toJSON()`);
    assert(before.tintCount === 1, 'pane note tint missing');
    assert(Math.abs(before.tints[0].rect.top - block.top) < 4, 'tint should cover pane block');
    const topBefore = before.tints[0].rect.top;
    await article.eval(`(() => { const pane=document.querySelector('.pane'); pane.scrollTop=220; pane.dispatchEvent(new Event('scroll',{bubbles:false})); return pane.scrollTop; })()`);
    await sleep(600);
    const after = await getSnap(article);
    assert(Math.abs((topBefore - 220) - after.tints[0].rect.top) < 6, `tint should follow pane scroll: ${topBefore} -> ${after.tints[0].rect.top}`);
    await article.eval(`(() => { const pane=document.querySelector('.pane'); pane.scrollTop=1200; pane.dispatchEvent(new Event('scroll',{bubbles:false})); return pane.scrollTop; })()`);
    await sleep(600);
    const out = await getSnap(article);
    assert(out.tints[0].hidden, 'tint should hide when anchor leaves scrollport');
    await article.eval(`(() => { const pane=document.querySelector('.pane'); pane.scrollTop=0; pane.dispatchEvent(new Event('scroll',{bubbles:false})); return pane.scrollTop; })()`);
    await sleep(600);
    const back = await getSnap(article);
    assert(!back.tints[0].hidden, 'tint should return when scrollport comes back');
    await article.screenshot('v22-panes.png');
  });

  await step('SPA routing keeps per-page notes separate', async () => {
    await navigateTo(article, `${APP}/spa/one`);
    await ensurePanel(article);
    await placeOn(article, '#title', '第一章的右侧便签。');
    const one = await getSnap(article);
    assert(one.panel.noteCount === 1, 'SPA chapter one note missing');
    await article.eval(`(() => { document.querySelector('[data-route="two"]').click(); return true; })()`);
    await waitUntil(async () => (await getSnap(article)).panel.noteCount === 0, 6000, 'SPA route two page load');
    const two = await getSnap(article);
    assert(two.tintCount === 0, 'route two should not show route one tint');
    await article.eval(`(() => { document.querySelector('[data-route="one"]').click(); return true; })()`);
    await waitUntil(async () => (await getSnap(article)).panel.noteCount === 1, 6000, 'SPA route one restore');
    const back = await getSnap(article);
    assert(back.tintCount === 1, 'route one tint missing after back');
  });

  await step('new tab inherits layer state and uses dark theme with no notes', async () => {
    const target = await newTarget(`${APP}/article-b.html`);
    const other = await connectToPageTarget(target);
    await other.send('Page.bringToFront');
    await waitForExtension(other);
    await sleep(700);
    const snap = await getSnap(other);
    assert(snap.layerOpen, 'layer state should be inherited');
    assert(!snap.panel.hidden, 'panel should be open in new tab');
    assert(snap.panel.noteCount === 0 && snap.tintCount === 0, 'new page should have no notes');
    assert(snap.theme === 'dark', `new tab should be dark: ${snap.theme}`);
    await other.screenshot('v22-dark-tab.png');
    other.close();
    await article.send('Page.bringToFront');
  });

  await step('mobile layout uses a bottom panel and keeps tint clickable', async () => {
    await article.send('Page.bringToFront');
    await navigateTo(article, `${APP}/article-a.html`);
    await ensurePanel(article);
    await article.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(500);
    const snap = await getSnap(article);
    assert(snap.panel.width >= 360, `mobile panel width ${snap.panel.width}`);
    assert(snap.panel.top > 200, `mobile panel should sit at bottom: ${snap.panel.top}`);
    assert(!snap.pageOverflow, 'mobile should not overflow horizontally');
    assert(snap.tintCount >= 1, 'annotated element tint missing on mobile');
    await article.screenshot('v22-mobile.png');
    await article.send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    await sleep(350);
  });

  await step('dashboard shows v2.2.2 and the page notes', async () => {
    assert(dashboardClient, 'dashboard client missing');
    await dashboardClient.send('Page.bringToFront');
    await dashboardClient.send('Page.reload', { ignoreCache: true });
    await sleep(1500);
    const info = await dashboardClient.eval(`({
      ready: document.readyState,
      version: document.getElementById('side-version')?.textContent || '',
      cards: document.querySelectorAll('.page-card').length,
      error: !document.getElementById('load-error')?.hidden
    })`);
    assert(info.ready === 'complete', 'dashboard not ready');
    assert(!info.error, 'dashboard load error');
    assert(info.version.includes('2.2.2'), `dashboard version: ${info.version}`);
    assert(info.cards >= 3, `expected at least 3 pages, got ${info.cards}`);
    await dashboardClient.screenshot('v22-dashboard.png');
  });

  await step('no floating cards, no extension errors', async () => {
    const snap = await getSnap(article);
    assert(snap.cardCount === 0, `floating cards still present: ${snap.cardCount}`);
    assert(snap.oldPointCount === 0, 'old collapsed points still present');
    const relevant = exceptions.filter((item) => JSON.stringify(item.details).includes('chrome-extension'));
    assert(relevant.length === 0, `extension exceptions: ${JSON.stringify(relevant.slice(0, 2))}`);
    assert(consoleErrors.length === 0, `console errors: ${JSON.stringify(consoleErrors.slice(0, 2))}`);
  });

  const passed = results.filter((item) => item.ok).length;
  console.log(`\n${passed} / ${results.length} passed`);
  await writeFile(path.join(ARTIFACTS, 'e2e-v22-results.json'), JSON.stringify({ results, exceptions, consoleErrors, extensionId }, null, 2));
  article.close();
  if (dashboardClient) dashboardClient.close();
  process.exit(0);
}

main().catch(async (error) => {
  console.error('\nE2E failed:', error.message);
  try {
    await writeFile(path.join(ARTIFACTS, 'e2e-v22-results.json'), JSON.stringify({ results, exceptions, consoleErrors, extensionId }, null, 2));
  } catch (writeError) {
    /* ignore */
  }
  process.exit(1);
});
