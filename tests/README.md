# v2 测试说明

本目录是 v2（整页批注）的开发期测试工具，不属于扩展运行时。扩展本身没有构建步骤，直接加载根目录的 `extension/`。

## 文件

| 文件 | 用途 |
| --- | --- |
| `server.mjs` | 本地静态测试服务器（默认 `127.0.0.1:8787`） |
| `fixtures/article-a.html` | 浅色长文测试页，含引语、侧栏和可点击元素 |
| `fixtures/article-b.html` | 深色文章测试页 |
| `fixtures/spa.html` | `history.pushState` 前端路由测试页 |
| `fixtures/panes.html` | 双栏独立滚动、可验证内部 scrollTop 跟随的测试页 |
| `e2e.mjs` | 通过 CDP 操作真实 Edge 的 22 项 v2.1 端到端测试 |
| `background-api.mjs` | 通过管理页验证导入 / 去重 / 删除接口 |

## 运行 E2E

需要 Node.js 24+、Microsoft Edge / Chrome，以及一个已加载 `extension/` 的无头浏览器。

### 1. 启动测试服务器

```bash
node tests/server.mjs
```

### 2. 启动浏览器

Windows + Edge 示例，路径按实际情况替换：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --headless=new `
  --no-sandbox `
  --disable-gpu `
  --remote-debugging-port=9340 `
  --user-data-dir="C:\path\to\fishnote-v2-test" `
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

- `v2-note-anchor.png`
- `v21-transparent-resize.png`
- `v21-drag-leader.png`
- `v21-collapsed-point.png`
- `v2-full-page-notes.png`
- `v2-popup.png`
- `v21-pane-scroll.png`
- `v2-dark-page.png`
- `v2-library.png`
- `v2-settings.png`
- `v2-mobile.png`
- `e2e-v2-results.json`

扩展 ID 会从页面的隔离执行上下文自动发现，不需要修改脚本。

测试覆盖透明描边、拖动（原锚点+细线）、缩放持久化、收起为原位置圆点、复制、四色高亮、选区取消高亮、双栏内部滚动跟随/裁切、快捷命令注册、弹窗双快捷键、浅色/深色、移动端与无横向滚动等。

## 补测后台数据接口

在 E2E 运行后、管理页仍打开的情况下执行：

```bash
node tests/background-api.mjs
```

它会验证 v2 备份的导入、锚点保留、便签布局更新（宽高/偏移/收起状态/锚点）、重复合并、删除页面及读回结果，不保留测试页。

## 说明

- 测试页与批注均为虚构内容，不涉及外部站点或用户数据。
- 部分受限环境需要放宽浏览器启动权限，否则 Edge 无法创建渲染子进程；普通本地开发环境无需额外处理。
- 旧版 v1 的测试和说明保存在 `../旧版本-v1/tests/`。

