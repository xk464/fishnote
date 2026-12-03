# v2.2.1 测试说明

本目录是 v2.2.1（元素色块 + 右侧可缩放面板）的开发期测试工具，不属于扩展运行时。扩展本身没有构建步骤，直接加载根目录的 `extension/`。

## 文件

| 文件 | 用途 |
| --- | --- |
| `server.mjs` | 本地静态测试服务器（默认 `127.0.0.1:8787`） |
| `fixtures/article-a.html` | 浅色长文测试页，含引语、侧栏和可点击元素 |
| `fixtures/article-b.html` | 深色文章测试页 |
| `fixtures/spa.html` | `history.pushState` 前端路由测试页 |
| `fixtures/panes.html` | 双栏独立滚动测试页 |
| `e2e.mjs` | 通过 CDP 操作真实 Edge 的 20 项 v2.2.1 端到端测试 |
| `background-api.mjs` | 通过管理页验证导入 / 去重 / 删除接口 |

## 运行 E2E

需要 Node.js 24+、Microsoft Edge / Chrome，以及一个**全新 profile**，这样测试开始时的 storage 清理和扩展注入更稳定。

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
  --user-data-dir="C:\path\to\fishnote-v22-test" `
  --disable-extensions-except="C:\path\to\网页笔记\extension" `
  --load-extension="C:\path\to\网页笔记\extension" `
  --window-size=1440,1000 `
  --no-first-run `
  --no-default-browser-check `
  http://127.0.0.1:8787/article-a.html
```

> 首次启动后留出几秒让 unpacked extension 注入；E2E 自身会等待，必要时自动刷新一次。

### 3. 执行

```bash
node tests/e2e.mjs
```

结果输出到终端，同时写入 `tests/artifacts/`：

- `v22-panel-empty.png`
- `v22-panel-saved.png`
- `v22-element-toggle.png`
- `v22-panel-resized.png`
- `v22-highlight-cancel.png`
- `v22-linked-note.png`
- `v22-draft-restored.png`
- `v22-panes.png`
- `v22-dark-tab.png`
- `v22-mobile.png`
- `v22-dashboard.png`
- `e2e-v22-results.json`

扩展 ID 会从页面的隔离执行上下文自动发现，不需要修改脚本。

## 覆盖范围

- 右侧面板默认打开、工具栏避让、无横向溢出
- 放置元素后右侧出现编辑器，不产生浮动卡片
- 真实键盘输入跨越草稿自动暂存（650ms）时，textarea 保持焦点和身份，内容不丢
- 保存后元素色块、便签列表、正文一致
- 点击元素隐藏/展开右侧详情，色块颜色加深/变淡
- 面板编辑、刷新恢复
- 拖动面板宽度、刷新后持久化
- 窗口滚动与元素对齐
- 关闭面板后色块仍可点击重新打开
- 四色高亮与选区“取消高亮”
- 高亮生成关联便签
- 草稿自动暂存/刷新恢复
- 删除便签与删除高亮
- 双栏内部滚动跟随、滚出隐藏、滚回恢复
- SPA 路由分页
- 新标签页继承层状态、自动深色
- 移动端底部面板与无横向溢出
- Dashboard 版本与页面数据
- 无旧浮动卡片/圆点、无扩展异常

## 补测后台数据接口

在 E2E 运行后、Dashboard 标签仍打开的情况下执行：

```bash
node tests/background-api.mjs
```

它会验证 v2 备份的导入、锚点保留、便签布局更新（宽高/偏移/收起状态/锚点）、重复合并、删除页面及读回结果，不保留测试页。v2.2 不再渲染这些布局字段，但接口保留兼容。

## 说明

- 测试页与批注均为虚构内容，不涉及外部站点或用户数据。
- 部分受限环境需要放宽浏览器启动权限，否则 Edge 无法创建渲染子进程；普通本地开发环境无需额外处理。
- 旧版 v1 的测试和说明保存在 `../旧版本-v1/tests/`。
