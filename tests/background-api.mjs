/* v2 后台数据接口测试：导入、合并去重、删除页面。需要先运行 e2e 并保持管理页打开。 */
const CDP = 'http://127.0.0.1:9340';
const targets = await (await fetch(`${CDP}/json/list`)).json();
const dash = targets.find((item) => item.url.includes('dashboard/dashboard.html'));
if (!dash) throw new Error('dashboard target missing');
const socket = new WebSocket(dash.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const handler = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) handler.reject(new Error(JSON.stringify(message.error)));
    else handler.resolve(message.result);
  }
});
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
await send('Runtime.enable');
async function evalInPage(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
const importResult = await evalInPage(`(async () => {
  const key = 'https://example.com/fishnote-v2-import-test';
  const now = Date.now();
  const data = {
    app: '鱼笺 · 网页笔记',
    schemaVersion: 2,
    pages: {
      [key]: {
        title: '导入接口测试页',
        notes: [
          {
            id: 'note_import_test_1',
            text: '导入的整页便签。',
            quote: '',
            anchor: { path: '', xRatio: 0.4, yRatio: 0.5, pageX: 240, pageY: 360, tag: 'div', snippet: '导入测试' },
            createdAt: now,
            updatedAt: now
          }
        ],
        highlights: [],
        composerDraft: null,
        createdAt: now,
        updatedAt: now
      }
    }
  };
  const imported = await chrome.runtime.sendMessage({ type: 'IMPORT_DATA', data });
  const all = await chrome.runtime.sendMessage({ type: 'GET_ALL' });
  const page = all.pages[key];
  const layout = await chrome.runtime.sendMessage({
    type: 'UPDATE_NOTE',
    url: key,
    title: '导入接口测试页',
    noteId: 'note_import_test_1',
    width: 336,
    height: 144,
    offsetX: 72,
    offsetY: 26,
    collapsed: true,
    anchor: { path: '', xRatio: 0.45, yRatio: 0.55, pageX: 260, pageY: 380, tag: 'div', snippet: '更新后的锚点' }
  });
  const duplicate = await chrome.runtime.sendMessage({ type: 'IMPORT_DATA', data });
  const allAfterDuplicate = await chrome.runtime.sendMessage({ type: 'GET_ALL' });
  const duplicateNotes = allAfterDuplicate.pages[key]?.notes.length;
  const deleted = await chrome.runtime.sendMessage({ type: 'DELETE_PAGE', url: key });
  const finalAll = await chrome.runtime.sendMessage({ type: 'GET_ALL' });
  return {
    imported,
    pageExists: Boolean(page),
    noteText: page?.notes[0]?.text || '',
    anchor: page?.notes[0]?.anchor || null,
    layout: layout?.page?.notes?.[0] || layout || null,
    duplicate,
    duplicateNotes,
    deleted,
    removed: !finalAll.pages[key]
  };
})()`);
console.log(JSON.stringify(importResult, null, 2));
if (!importResult.imported?.ok) throw new Error('import failed');
if (!importResult.pageExists || importResult.noteText !== '导入的整页便签。') throw new Error('imported data missing');
if (!importResult.anchor || importResult.anchor.pageX !== 240) throw new Error('anchor lost during import');
if (!importResult.layout || importResult.layout.width !== 336 || importResult.layout.height !== 144 || importResult.layout.offsetX !== 72 || importResult.layout.offsetY !== 26 || !importResult.layout.collapsed) throw new Error('note layout update failed');
if (importResult.layout.anchor.pageX !== 260) throw new Error('note anchor update failed');
if (importResult.duplicateNotes !== 1) throw new Error('merge import duplicated an existing note');
if (!importResult.removed) throw new Error('delete page failed');
console.log('BACKGROUND API TEST PASSED');
process.exit(0);
