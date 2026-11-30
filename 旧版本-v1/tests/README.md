# 测试说明

本目录是开发期验证工具，不属于扩展运行时。扩展本身没有构建步骤，直接加载 `extension/` 即可。

## 文件

| 文件 | 用途 |
| --- | --- |
| `server.mjs` | 本地静态测试服务器（默认 `127.0.0.1:8787`） |
| `fixtures/article-a.html` | 浅色长文测试页，含可选引语与侧栏 |
| `fixtures/article-b.html` | 深色文章测试页 |
| `fixtures/spa.html` | 用 `history.pushState` 模拟前端路由的测试页 |
| `e2e.mjs` | 通过 CDP 操作真实 Edge 的 19 项端到端测试 |
| `background-api.mjs` | 通过管理页验证导入/去重/删除接口 |

## 运行 E2E

需要：Node.js 24+、Microsoft Edge / Chrome、已启动的测试服务器、启用了扩展的无头浏览器。

### 1. 启动测试服务器

```bash
node tests/server.mjs
```

### 2. 启动浏览器

以下示例为 Windows + Edge，路径按实际位置替换：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --headless=new `
  --no-sandbox `
  --disable-gpu `
  --remote-debugging-port=9340 `
  --user-data-dir="C:\path\to\fishnote-test-profile" `
  --load-extension="C:\path\to\网页笔记\extension" `
  --disable-extensions-except="C:\path\to\网页笔记\extension" `
  --window-size=1440,1000 `
  --no-first-run `
  --no-default-browser-check `
  http://127.0.0.1:8787/article-a.html
```

### 3. 执行

```bash
node tests/e2e.mjs
```

结果输出到终端，同时写入 `tests/artifacts/`：

- `fishnote-panel-light.png`
- `fishnote-highlights-light.png`
- `fishnote-panel-dark.png`
- `fishnote-library.png`
- `fishnote-library-light.png`
- `fishnote-settings.png`
- `fishnote-mobile.png`
- `fishnote-selection-toolbar.png`
- `fishnote-page-highlight.png`
- `e2e-results.json`

扩展 ID 会从页面的隔离执行上下文自动发现，无需修改脚本。

## 补测后台数据接口

在 E2E 运行后管理页仍打开的情况下执行：

```bash
node tests/background-api.mjs
```

它会验证导入、重复合并、删除页面及读回结果，不会保留测试页。

## 说明

- 测试页与笔记均为虚构内容，不涉及外部站点或用户数据。
- 部分受 DSH 沙箱限制的环境需要在浏览器启动命令上获得更宽的进程权限，否则 Edge 无法创建渲染子进程；普通本地开发环境无需额外处理。
