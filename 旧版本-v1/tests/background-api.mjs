/* Tests data import/delete via the extension dashboard's privileged context. */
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
  const key = 'https://example.com/fishnote-import-test';
  const now = Date.now();
  const data = {
    app: '鱼笺 · 网页笔记',
    schemaVersion: 1,
    pages: {
      [key]: {
        title: '导入接口测试页',
        notes: [
          { id: 'note_import_test_1', text: '导入的笔记内容。', quote: '', createdAt: now, updatedAt: now }
        ],
        highlights: [],
        draft: '',
        createdAt: now,
        updatedAt: now
      }
    }
  };
  const imported = await chrome.runtime.sendMessage({ type: 'IMPORT_DATA', data });
  const all = await chrome.runtime.sendMessage({ type: 'GET_ALL' });
  const page = all.pages[key];
  const duplicate = await chrome.runtime.sendMessage({ type: 'IMPORT_DATA', data });
  const allAfterDuplicate = await chrome.runtime.sendMessage({ type: 'GET_ALL' });
  const duplicateNotes = allAfterDuplicate.pages[key]?.notes.length;
  const deleted = await chrome.runtime.sendMessage({ type: 'DELETE_PAGE', url: key });
  const finalAll = await chrome.runtime.sendMessage({ type: 'GET_ALL' });
  return {
    imported,
    pageExists: Boolean(page),
    noteText: page?.notes[0]?.text || '',
    duplicate,
    duplicateNotes,
    deleted,
    removed: !finalAll.pages[key]
  };
})()`);
console.log(JSON.stringify(importResult, null, 2));
if (!importResult.imported.ok) throw new Error('import failed');
if (!importResult.pageExists || importResult.noteText !== '导入的笔记内容。') throw new Error('imported data missing');
if (importResult.duplicateNotes !== 1) throw new Error('merge import duplicated an existing note');
if (!importResult.removed) throw new Error('delete page failed');
console.log('BACKGROUND API TEST PASSED');
process.exit(0);
