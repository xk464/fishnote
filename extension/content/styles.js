/*
 * 鱼笺 · 网页笔记 v2 — 页面内 UI 样式
 * 分为两层：
 * 1) 随文档滚动的整页批注层（page host）
 * 2) 固定在视口的工具栏 / 选区工具 / 弹窗（UI host）
 */
globalThis.FishNoteStyles = String.raw`
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.fn-theme {
  --fn-bg: #fffdf7;
  --fn-bg-elevated: #ffffff;
  --fn-bg-soft: #f2f6f1;
  --fn-bg-tint: #eaf6f1;
  --fn-ink: #1c2b2b;
  --fn-ink-soft: #3d5351;
  --fn-muted: #71817d;
  --fn-faint: #97a49f;
  --fn-line: rgba(25, 48, 45, 0.11);
  --fn-line-strong: rgba(25, 48, 45, 0.19);
  --fn-accent: #0f766e;
  --fn-accent-strong: #115e59;
  --fn-accent-soft: #ddf3ed;
  --fn-accent-ink: #0f4f49;
  --fn-note-bg: #fffdf4;
  --fn-note-line: rgba(100, 87, 55, 0.55);
  --fn-note-accent: #c89826;
  --fn-text-halo:
    0 1px 2px rgba(255, 255, 255, 1),
    0 0 5px rgba(255, 252, 241, 0.92),
    0 0 10px rgba(255, 252, 241, 0.66);
  --fn-danger: #b4443f;
  --fn-danger-soft: #fbeceb;
  --fn-yellow: #d9ae00;
  --fn-green: #8f1d1d;
  --fn-pink: #e02b20;
  --fn-blue: #c9ab3c;
  --fn-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --fn-shadow: 0 22px 60px rgba(20, 42, 40, 0.22), 0 4px 14px rgba(20, 42, 40, 0.10);
  --fn-shadow-soft: 0 8px 24px rgba(20, 42, 40, 0.12);
  font-family: var(--fn-font);
  color: var(--fn-ink);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.fn-theme[data-theme="dark"] {
  --fn-bg: #15211f;
  --fn-bg-elevated: #1b2a27;
  --fn-bg-soft: #20312e;
  --fn-bg-tint: #18322d;
  --fn-ink: #eef5f1;
  --fn-ink-soft: #cad8d3;
  --fn-muted: #98aaa5;
  --fn-faint: #738681;
  --fn-line: rgba(232, 248, 241, 0.10);
  --fn-line-strong: rgba(232, 248, 241, 0.18);
  --fn-accent: #5eead4;
  --fn-accent-strong: #2dd4bf;
  --fn-accent-soft: rgba(45, 212, 191, 0.14);
  --fn-accent-ink: #9df2e4;
  --fn-note-bg: #1b2926;
  --fn-note-line: rgba(220, 244, 236, 0.46);
  --fn-note-accent: #e4c26b;
  --fn-text-halo:
    0 1px 2px rgba(0, 0, 0, 0.95),
    0 0 6px rgba(7, 16, 17, 0.88),
    0 0 12px rgba(7, 16, 17, 0.58);
  --fn-danger: #f2a6a0;
  --fn-danger-soft: rgba(244, 108, 99, 0.13);
  --fn-yellow: #ffd60a;
  --fn-green: #c24141;
  --fn-pink: #ff453a;
  --fn-blue: #f1dc82;
  --fn-shadow: 0 26px 70px rgba(0, 0, 0, 0.52), 0 4px 15px rgba(0, 0, 0, 0.28);
  --fn-shadow-soft: 0 8px 26px rgba(0, 0, 0, 0.28);
}
.fn-theme button {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
  border: 0;
  background: none;
  margin: 0;
  padding: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.fn-theme button:focus-visible,
.fn-theme textarea:focus-visible {
  outline: 2px solid var(--fn-accent);
  outline-offset: 2px;
}
.fn-theme svg { display: block; }
.fn-theme ::selection { background: var(--fn-accent-soft); }
.fn-theme [hidden] { display: none !important; }

/* ---------- 图片层（随网页滚动） ---------- */
.fn-page-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: visible;
}
.fn-notes-canvas {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: visible;
}
.fn-capture-layer {
  position: absolute;
  inset: 0;
  display: none;
  pointer-events: auto;
  cursor: crosshair;
  z-index: 2;
  background:
    radial-gradient(circle at 1px 1px, rgba(15, 118, 110, 0.11) 1px, transparent 1.3px) 0 0 / 18px 18px,
    rgba(28, 55, 50, 0.015);
}
.fn-theme[data-placing="true"] .fn-capture-layer { display: block; }
.fn-anchor-hover {
  position: fixed;
  pointer-events: none;
  z-index: 3;
  border: 1px dashed rgba(15, 118, 110, 0.75);
  border-radius: 3px;
  background: rgba(94, 234, 212, 0.08);
  display: none;
}
.fn-theme[data-placing="true"] .fn-anchor-hover.is-visible { display: block; }

/* ---------- 元素色块：点击展开 / 隐藏 ---------- */
.fn-theme .fn-element-tint {
  --tint: 217, 174, 0;
  pointer-events: auto;
  position: absolute;
  z-index: 3;
  padding: 0;
  margin: 0;
  border: 1.5px solid rgba(var(--tint), 0.58);
  border-radius: 6px;
  background: rgba(var(--tint), 0.075);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.13);
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}
.fn-element-tint[hidden] { display: none !important; }
.fn-element-tint.color-green { --tint: 143, 29, 29; }
.fn-element-tint.color-pink { --tint: 224, 43, 32; }
.fn-element-tint.color-blue { --tint: 201, 171, 60; }
.fn-element-tint:hover {
  background: rgba(var(--tint), 0.14);
  border-color: rgba(var(--tint), 0.82);
}
.fn-element-tint.is-active {
  z-index: 6;
  border: 2px solid rgba(var(--tint), 0.95);
  background: rgba(var(--tint), 0.19);
  box-shadow:
    0 0 0 3px rgba(var(--tint), 0.16),
    inset 0 0 0 1px rgba(255, 255, 255, 0.30);
}
.fn-element-tint.is-draft {
  pointer-events: none;
  border: 2px dashed rgba(var(--tint), 0.88);
  background: rgba(var(--tint), 0.13);
  box-shadow: 0 0 0 3px rgba(var(--tint), 0.09);
}
.fn-tint-count {
  position: absolute;
  top: -8px;
  right: -8px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.45);
  border-radius: 99px;
  background: rgba(var(--tint), 0.96);
  color: #fffdf4;
  font: 700 8px/1 var(--fn-font);
  box-shadow: 0 2px 7px rgba(20, 42, 40, 0.22);
}
.fn-theme[data-theme="dark"] .fn-element-tint {
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.06);
}
.fn-theme[data-theme="dark"] .fn-element-tint.is-active {
  background: rgba(var(--tint), 0.25);
}
.fn-note-wrap {
  position: absolute;
  width: 0;
  height: 0;
  pointer-events: none;
  z-index: 5;
}
.fn-anchor-dot {
  position: absolute;
  left: -5px;
  top: -5px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--fn-note-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--fn-note-accent) 20%, transparent), 0 1px 4px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  z-index: 2;
}
.fn-anchor-dot::after {
  content: "";
  position: absolute;
  left: 4px;
  top: 4px;
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.8);
}
.fn-anchor-dot.is-collapsed {
  pointer-events: auto;
  left: -9px;
  top: -9px;
  width: 18px;
  height: 18px;
  border: 2px solid var(--fn-ink-soft);
  cursor: pointer;
  z-index: 8;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--fn-note-bg) 78%, transparent), 0 2px 8px rgba(0, 0, 0, 0.28);
  transition: transform 130ms ease, box-shadow 130ms ease;
}
.fn-anchor-dot.is-collapsed::after {
  left: 50%;
  top: 50%;
  width: 5px;
  height: 5px;
  transform: translate(-50%, -50%);
  background: var(--fn-note-bg);
  opacity: 0.95;
}
.fn-anchor-dot.is-collapsed:hover {
  transform: scale(1.18);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--fn-note-accent) 24%, transparent), 0 2px 8px rgba(0, 0, 0, 0.28);
}
.fn-anchor-dot.is-collapsed:focus-visible {
  outline: 2px solid var(--fn-accent);
  outline-offset: 3px;
}
.fn-note-leader {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 1.5px;
  border-radius: 999px;
  pointer-events: none;
  z-index: 3;
  background: color-mix(in srgb, var(--fn-note-accent) 86%, var(--fn-note-line));
  transform-origin: 0 0;
  opacity: 0.86;
  transition: opacity 120ms ease;
}
.fn-note-wrap.is-dragging .fn-note-leader {
  background: var(--fn-note-accent);
  opacity: 1;
}
.fn-note-card {
  position: absolute;
  left: 17px;
  top: -13px;
  width: min(292px, calc(100vw - 38px));
  max-width: calc(100vw - 30px);
  display: flex;
  flex-direction: column;
  pointer-events: auto;
  background: color-mix(in srgb, var(--fn-note-bg) 6%, transparent);
  -webkit-backdrop-filter: blur(13px) saturate(1.08);
  backdrop-filter: blur(13px) saturate(1.08);
  border: 1px solid var(--fn-note-line);
  border-radius: 12px;
  box-shadow: 0 3px 13px rgba(20, 42, 40, 0.07);
  overflow: hidden;
  transition: box-shadow 160ms ease, border-color 160ms ease, background 160ms ease;
  z-index: 6;
}
.fn-theme[data-theme="dark"] .fn-note-card {
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
}
.fn-note-card:hover {
  background: color-mix(in srgb, var(--fn-note-bg) 9%, transparent);
  border-color: var(--fn-note-line);
  box-shadow: 0 6px 22px rgba(20, 42, 40, 0.11);
}
.fn-note-card.has-custom-height .fn-note-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.fn-note-card.has-custom-height .fn-note-text {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
}
.fn-note-card.has-custom-height .fn-note-foot {
  margin-top: auto;
}
.fn-note-wrap.is-left .fn-note-card {
  left: auto;
  right: 17px;
}
.fn-note-wrap.is-up .fn-note-card {
  top: auto;
  bottom: -13px;
}
.fn-note-wrap.is-active .fn-note-card {
  border-color: color-mix(in srgb, var(--fn-note-accent) 55%, var(--fn-note-line));
  box-shadow: var(--fn-shadow);
}
.fn-note-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--fn-note-accent);
  opacity: 0.82;
}
.fn-note-head {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 32px;
  padding: 8px 8px 2px 9px;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.fn-note-head:active { cursor: grabbing; }
.fn-note-head.is-drag-disabled { cursor: default; }
.fn-drag-grip {
  width: 14px;
  height: 18px;
  display: grid;
  place-items: center;
  color: var(--fn-faint);
  flex: 0 0 14px;
  opacity: 0.7;
}
.fn-drag-grip svg { width: 12px; height: 12px; }
.fn-note-brand {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--fn-note-accent);
  font-size: 8.5px;
  font-weight: 750;
  letter-spacing: 0.8px;
  text-transform: uppercase;
  flex: 0 0 auto;
  text-shadow: var(--fn-text-halo);
}
.fn-note-brand svg { width: 13px; height: 13px; }
.fn-note-time {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--fn-faint);
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex: 1 1 auto;
  text-shadow: var(--fn-text-halo);
}
.fn-card-icon {
  text-shadow: none;
}
.fn-note-head-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 0;
  flex: 0 0 auto;
}
.fn-card-icon {
  width: 23px;
  height: 23px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  color: var(--fn-faint);
  transition: color 130ms ease, background 130ms ease;
}
.fn-card-icon:hover {
  color: var(--fn-ink);
  background: var(--fn-bg-soft);
}
.fn-card-icon.is-danger:hover {
  color: var(--fn-danger);
  background: var(--fn-danger-soft);
}
.fn-card-icon svg { width: 13px; height: 13px; }
.fn-note-body {
  padding: 2px 12px 9px;
  min-height: 0;
}
.fn-note-quote {
  margin: 1px 0 7px;
  padding: 4px 8px;
  border-left: 2px solid var(--fn-note-accent);
  border-radius: 0;
  background: transparent;
  color: var(--fn-muted);
  font-size: 10px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
  text-shadow: var(--fn-text-halo);
}
.fn-note-text {
  max-height: 168px;
  overflow-y: auto;
  overscroll-behavior: contain;
  color: var(--fn-ink-soft);
  font-size: 12.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  scrollbar-width: thin;
  scrollbar-color: var(--fn-line-strong) transparent;
  text-shadow: var(--fn-text-halo);
}
.fn-note-text::-webkit-scrollbar { width: 5px; }
.fn-note-text::-webkit-scrollbar-thumb {
  background: var(--fn-line-strong);
  border-radius: 99px;
}
.fn-note-foot {
  min-height: 25px;
  padding: 0 19px 7px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--fn-faint);
  font-size: 8.5px;
  text-shadow: var(--fn-text-halo);
}
.fn-note-resizer {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 17px;
  height: 17px;
  z-index: 4;
  cursor: nwse-resize;
  touch-action: none;
  border: 0;
  border-right: 1.5px solid var(--fn-note-accent);
  border-bottom: 1.5px solid var(--fn-note-accent);
  border-bottom-right-radius: 9px;
  background: transparent;
  opacity: 0.65;
}
.fn-note-resizer::before,
.fn-note-resizer::after {
  content: "";
  position: absolute;
  right: 3px;
  bottom: 3px;
  background: var(--fn-note-accent);
  border-radius: 1px;
  opacity: 0.8;
}
.fn-note-resizer::before {
  width: 8px;
  height: 1.5px;
  transform: rotate(-45deg);
  transform-origin: right center;
}
.fn-note-resizer::after {
  width: 1.5px;
  height: 8px;
  transform: rotate(45deg);
  transform-origin: center bottom;
}
.fn-note-resizer:hover {
  opacity: 1;
}
.fn-note-resizer:hover::before,
.fn-note-resizer:hover::after {
  background: var(--fn-note-accent);
}
.fn-note-wrap.is-resizing .fn-note-card {
  transition: none;
}
.fn-note-wrap.is-dragging {
  z-index: 1200 !important;
}
.fn-note-wrap.is-dragging .fn-note-card {
  box-shadow: 0 18px 46px rgba(20, 42, 40, 0.22), 0 4px 12px rgba(20, 42, 40, 0.10);
  background: color-mix(in srgb, var(--fn-note-bg) 18%, transparent);
  transition: none;
}
.fn-note-wrap.is-dragging .fn-note-head {
  cursor: grabbing;
}
.fn-note-linked {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.fn-mini-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--fn-yellow);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.14);
  flex: 0 0 auto;
}
.fn-dot-yellow { background: var(--fn-yellow); }
.fn-dot-green { background: var(--fn-green); }
.fn-dot-pink { background: var(--fn-pink); }
.fn-dot-blue { background: var(--fn-blue); }
.fn-note-hint { opacity: 0.78; }
.fn-note-card:hover .fn-note-hint { opacity: 1; }
.fn-note-wrap.is-new .fn-note-card {
  animation: fn-note-in 190ms cubic-bezier(0.22, 1, 0.36, 1);
}
.fn-note-wrap.color-yellow { --fn-note-accent: var(--fn-yellow); }
.fn-note-wrap.color-green { --fn-note-accent: var(--fn-green); }
.fn-note-wrap.color-pink { --fn-note-accent: var(--fn-pink); }
.fn-note-wrap.color-blue { --fn-note-accent: var(--fn-blue); }
.fn-note-wrap.is-active .fn-note-card {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--fn-note-accent) 25%, transparent), var(--fn-shadow);
}
.fn-inline-edit {
  width: 100%;
  min-height: 72px;
  max-height: 150px;
  resize: vertical;
  padding: 8px;
  border: 1px solid var(--fn-line-strong);
  border-radius: 8px;
  background: var(--fn-bg);
  color: var(--fn-ink);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.65;
  outline: none !important;
}
.fn-inline-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 7px;
}
.fn-small-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--fn-line-strong);
  color: var(--fn-ink-soft);
  background: var(--fn-bg-elevated);
  font-size: 10.5px;
  font-weight: 600;
}
.fn-small-btn:hover { background: var(--fn-bg-soft); }
.fn-small-btn.is-primary {
  color: #f7fffd;
  background: var(--fn-accent-strong);
  border-color: var(--fn-accent-strong);
}
.fn-theme[data-theme="dark"] .fn-small-btn.is-primary {
  color: #072e29;
  background: var(--fn-accent);
  border-color: var(--fn-accent);
}
.fn-small-btn:disabled { opacity: 0.5; cursor: default; }

/* ---------- 新建便签编辑器（位于网页坐标） ---------- */
.fn-composer {
  position: absolute;
  left: 17px;
  top: -12px;
  width: min(330px, calc(100vw - 38px));
  pointer-events: auto;
  background: var(--fn-bg-elevated);
  border: 1px solid color-mix(in srgb, var(--fn-accent) 42%, var(--fn-line));
  border-radius: 13px;
  box-shadow: var(--fn-shadow);
  overflow: hidden;
  z-index: 30;
  animation: fn-note-in 190ms cubic-bezier(0.22, 1, 0.36, 1);
}
.fn-note-wrap.is-left .fn-composer {
  left: auto;
  right: 17px;
}
.fn-note-wrap.is-up .fn-composer {
  top: auto;
  bottom: -12px;
}
.fn-composer-head {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 10px 6px 12px;
}
.fn-composer-title {
  color: var(--fn-accent-ink);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.8px;
}
.fn-composer-anchor {
  color: var(--fn-faint);
  font-size: 8.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fn-composer-close {
  margin-left: auto;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  color: var(--fn-faint);
}
.fn-composer-close:hover { color: var(--fn-ink); background: var(--fn-bg-soft); }
.fn-composer-close svg { width: 13px; height: 13px; }
.fn-composer-quote {
  margin: 3px 11px 7px;
  padding: 5px 8px;
  border-left: 2px solid var(--fn-accent);
  border-radius: 2px 5px 5px 2px;
  background: var(--fn-bg-tint);
  color: var(--fn-muted);
  font-size: 10px;
  line-height: 1.55;
  max-height: 54px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}
.fn-composer-editor {
  display: block;
  width: calc(100% - 22px);
  margin: 0 11px;
  min-height: 88px;
  max-height: 200px;
  resize: none;
  border: 1px solid var(--fn-line);
  border-radius: 8px;
  padding: 9px;
  background: var(--fn-bg);
  color: var(--fn-ink);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.65;
  outline: none !important;
}
.fn-composer-editor::placeholder { color: var(--fn-faint); }
.fn-composer-editor:focus { border-color: color-mix(in srgb, var(--fn-accent) 48%, var(--fn-line)); }
.fn-composer-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 11px 10px;
}
.fn-composer-state {
  min-width: 0;
  flex: 1;
  color: var(--fn-faint);
  font-size: 8.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fn-composer-state.is-error { color: var(--fn-danger); }
.fn-composer-actions { display: flex; gap: 6px; flex: 0 0 auto; }
.fn-char-count {
  align-self: center;
  color: var(--fn-faint);
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
}
.fn-btn-primary {
  min-height: 30px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 7px;
  color: #f8fffd;
  background: var(--fn-accent-strong);
  font-size: 11px;
  font-weight: 650;
}
.fn-theme[data-theme="dark"] .fn-btn-primary {
  color: #072e29;
  background: var(--fn-accent);
}
.fn-btn-primary:hover { filter: brightness(1.05); }
.fn-btn-primary:disabled { opacity: 0.5; cursor: default; }
.fn-btn-primary svg { width: 12px; height: 12px; }
.fn-btn-quiet {
  min-height: 30px;
  padding: 0 9px;
  border-radius: 7px;
  color: var(--fn-muted);
  font-size: 10.5px;
}
.fn-btn-quiet:hover { color: var(--fn-ink); background: var(--fn-bg-soft); }

/* ---------- 固定在视口的工具栏 ---------- */
.fn-ui-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 40;
}
.fn-dock {
  pointer-events: auto;
  position: fixed;
  right: calc(18px + var(--fn-panel-width, 0px));
  bottom: 18px;
  transition: right 180ms ease;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border: 1px solid var(--fn-line);
  border-radius: 15px;
  background:
    radial-gradient(120% 100% at 100% 0%, rgba(94, 234, 212, 0.12), transparent 50%),
    var(--fn-bg);
  box-shadow: var(--fn-shadow);
  z-index: 50;
}
.fn-dock[hidden] { display: none !important; }
.fn-dock-brand {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 1px 3px 1px 2px;
  min-width: 0;
}
.fn-mark {
  width: 33px;
  height: 33px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  color: #0b4f47;
  background:
    radial-gradient(circle at 28% 24%, rgba(255, 255, 255, 0.95), transparent 42%),
    linear-gradient(145deg, #c8f5e9, #8ee4d2);
  border: 1px solid rgba(11, 79, 71, 0.10);
  flex: 0 0 33px;
}
.fn-theme[data-theme="dark"] .fn-mark {
  color: #062e29;
  border-color: rgba(255, 255, 255, 0.14);
}
.fn-mark svg { width: 23px; height: 23px; }
.fn-dock-meta { display: flex; flex-direction: column; line-height: 1.15; }
.fn-dock-name {
  font-size: 12px;
  font-weight: 720;
  letter-spacing: 0.2px;
  color: var(--fn-ink);
  white-space: nowrap;
}
.fn-dock-count {
  margin-top: 2px;
  font-size: 8.5px;
  color: var(--fn-faint);
  white-space: nowrap;
}
.fn-dock-divider {
  width: 1px;
  height: 25px;
  margin: 0 3px;
  background: var(--fn-line);
}
.fn-dock-btn {
  height: 31px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 8px;
  color: var(--fn-muted);
  font-size: 10px;
  font-weight: 550;
  white-space: nowrap;
  transition: background 130ms ease, color 130ms ease;
}
.fn-dock-btn svg { width: 14px; height: 14px; flex: 0 0 auto; }
.fn-dock-btn:hover { color: var(--fn-ink); background: var(--fn-bg-soft); }
.fn-dock-btn.is-primary {
  color: #f7fffd;
  background: var(--fn-accent-strong);
  font-weight: 650;
  box-shadow: 0 2px 7px rgba(15, 94, 86, 0.18);
}
.fn-theme[data-theme="dark"] .fn-dock-btn.is-primary {
  color: #072e29;
  background: var(--fn-accent);
}
.fn-dock-btn.is-primary:hover { filter: brightness(1.06); }
.fn-dock-btn.is-placing {
  color: var(--fn-accent-ink);
  background: var(--fn-accent-soft);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fn-accent) 20%, transparent);
}
.fn-dock-btn.is-icon {
  width: 30px;
  padding: 0;
  justify-content: center;
}
.fn-dock-btn.is-collapse {
  color: var(--fn-faint);
  width: 26px;
  padding: 0;
  justify-content: center;
}
.fn-dock-btn.is-collapse:hover { color: var(--fn-ink); }
.fn-dock-btn.is-collapse svg { width: 15px; height: 15px; }
.fn-bubble {
  pointer-events: auto;
  position: fixed;
  right: 22px;
  bottom: 22px;
  width: 54px;
  height: 54px;
  display: grid;
  place-items: center;
  border-radius: 18px;
  color: #0b4f47;
  background:
    radial-gradient(circle at 28% 22%, rgba(255, 255, 255, 0.95), transparent 45%),
    linear-gradient(145deg, #d3f8ee, #8ee4d2);
  border: 1px solid rgba(10, 78, 69, 0.16);
  box-shadow: 0 12px 32px rgba(10, 60, 52, 0.27), 0 2px 7px rgba(10, 60, 52, 0.13);
  z-index: 50;
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms ease;
}
.fn-theme[data-theme="dark"] .fn-bubble {
  color: #d6fff7;
  background:
    radial-gradient(circle at 28% 22%, rgba(153, 246, 228, 0.26), transparent 45%),
    linear-gradient(145deg, #1c4b45, #123b35);
  border-color: rgba(153, 246, 228, 0.22);
}
.fn-bubble:hover {
  transform: translateY(-3px) rotate(-2deg);
  box-shadow: 0 16px 40px rgba(10, 60, 52, 0.32), 0 3px 9px rgba(10, 60, 52, 0.15);
}
.fn-bubble:active { transform: scale(0.96); }
.fn-bubble[hidden] { display: none !important; }
.fn-bubble svg { width: 37px; height: 37px; }
.fn-bubble-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  display: none;
  align-items: center;
  justify-content: center;
  border-radius: 99px;
  color: #fffdf7;
  background: #b4534c;
  border: 2px solid var(--fn-bg);
  font-size: 9.5px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}
.fn-bubble-badge.has-count { display: inline-flex; }
.fn-bubble-tip {
  position: absolute;
  right: calc(100% + 9px);
  top: 50%;
  transform: translateY(-50%);
  padding: 5px 8px;
  border-radius: 7px;
  color: var(--fn-bg);
  background: var(--fn-ink);
  font-size: 10px;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease;
  box-shadow: var(--fn-shadow-soft);
}
.fn-bubble:hover .fn-bubble-tip { opacity: 1; }

/* ---------- 放置模式提示 ---------- */
.fn-placement-hint {
  pointer-events: none;
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%) translateY(-5px);
  display: none;
  align-items: center;
  gap: 7px;
  max-width: calc(100vw - 28px);
  padding: 8px 12px;
  border-radius: 10px;
  color: #f4fffb;
  background: rgba(19, 53, 47, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24);
  font-size: 10.5px;
  line-height: 1.5;
  z-index: 60;
  opacity: 0;
  visibility: hidden;
  transition: opacity 160ms ease, transform 160ms ease, visibility 160ms;
}
.fn-theme[data-placing="true"] .fn-placement-hint {
  display: flex;
  opacity: 1;
  visibility: visible;
  transform: translateX(-50%) translateY(0);
}
.fn-placement-hint svg { width: 14px; height: 14px; color: #87f2da; flex: 0 0 auto; }
.fn-placement-hint kbd {
  display: inline-flex;
  padding: 1px 5px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 4px;
  font-family: inherit;
  font-size: 8.5px;
  color: #d6fff6;
}
.fn-placement-hint .fn-hint-close {
  pointer-events: auto;
  width: 20px;
  height: 20px;
  margin-left: 2px;
  display: grid;
  place-items: center;
  border-radius: 5px;
  color: #d6fff6;
}
.fn-placement-hint .fn-hint-close:hover { background: rgba(255, 255, 255, 0.12); }
.fn-placement-hint .fn-hint-close svg { width: 12px; height: 12px; color: inherit; }

/* ---------- 右侧批注面板 ---------- */
.fn-notes-panel {
  pointer-events: auto;
  position: fixed;
  top: 16px;
  right: 16px;
  bottom: 16px;
  width: var(--fn-panel-width, 380px);
  max-width: calc(100vw - 32px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--fn-line);
  border-radius: 18px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.55), transparent 24%),
    var(--fn-bg);
  box-shadow: var(--fn-shadow);
  z-index: 60;
  animation: fn-note-in 180ms ease-out;
}
.fn-theme[data-theme="dark"] .fn-notes-panel {
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.045), transparent 24%),
    var(--fn-bg);
}
.fn-notes-panel[hidden] { display: none !important; }
.fn-notes-panel.is-resizing { user-select: none; }
.fn-panel-resizer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 9px;
  z-index: 4;
  cursor: col-resize;
  touch-action: none;
}
.fn-panel-resizer::after {
  content: "";
  position: absolute;
  left: 3px;
  top: 42%;
  width: 2px;
  height: 16%;
  border-radius: 99px;
  background: var(--fn-line-strong);
  opacity: 0.4;
  transition: opacity 140ms ease, background 140ms ease;
}
.fn-notes-panel:hover .fn-panel-resizer::after,
.fn-notes-panel.is-resizing .fn-panel-resizer::after { opacity: 1; background: var(--fn-accent); }
.fn-panel-resizer:focus-visible { outline: none; }
.fn-panel-resizer:focus-visible::after { opacity: 1; background: var(--fn-accent); }
.fn-panel-head {
  flex: 0 0 auto;
  min-height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 13px 13px 12px 17px;
  border-bottom: 1px solid var(--fn-line);
}
.fn-panel-heading { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.fn-panel-kicker {
  font-size: 13px;
  font-weight: 720;
  letter-spacing: 0.02em;
  color: var(--fn-ink);
}
.fn-panel-sub {
  color: var(--fn-faint);
  font-size: 8.5px;
  letter-spacing: 0.02em;
}
.fn-panel-actions { display: flex; align-items: center; gap: 2px; }
.fn-theme .fn-panel-action {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 7px;
  color: var(--fn-muted);
  background: transparent;
  cursor: pointer;
}
.fn-theme .fn-panel-action:hover { color: var(--fn-ink); background: var(--fn-bg-soft); }
.fn-panel-action svg { width: 14px; height: 14px; }
.fn-panel-close { margin-left: 3px; color: var(--fn-faint); }
.fn-panel-body {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 11px 18px;
  scrollbar-width: thin;
  scrollbar-color: var(--fn-line-strong) transparent;
}
.fn-panel-body::-webkit-scrollbar { width: 6px; }
.fn-panel-body::-webkit-scrollbar-thumb { border-radius: 99px; background: var(--fn-line-strong); }
.fn-panel-composer,
.fn-panel-selected {
  margin: 2px 0 12px;
  padding: 12px;
  border: 1px solid rgba(200, 152, 38, 0.32);
  border-radius: 12px;
  background:
    linear-gradient(135deg, rgba(217, 174, 0, 0.10), rgba(217, 174, 0, 0.025)),
    var(--fn-bg-elevated);
  box-shadow: 0 7px 22px rgba(20, 42, 40, 0.06);
}
.fn-theme[data-theme="dark"] .fn-panel-composer,
.fn-theme[data-theme="dark"] .fn-panel-selected {
  border-color: rgba(217, 174, 0, 0.25);
  background:
    linear-gradient(135deg, rgba(217, 174, 0, 0.10), rgba(217, 174, 0, 0.02)),
    var(--fn-bg-elevated);
}
.fn-panel-section-head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 19px;
}
.fn-panel-card-kicker {
  color: var(--fn-note-accent);
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.08em;
}
.fn-panel-anchor-tag,
.fn-panel-time {
  margin-left: auto;
  color: var(--fn-faint);
  font-size: 8.5px;
  white-space: nowrap;
}
.fn-panel-quote {
  margin-top: 9px;
  padding-left: 9px;
  border-left: 2px solid rgba(200, 152, 38, 0.46);
  color: var(--fn-muted);
  font-size: 10px;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.fn-panel-textarea {
  width: 100%;
  min-height: 108px;
  max-height: 260px;
  resize: vertical;
  display: block;
  margin-top: 9px;
  padding: 10px 11px;
  border: 1px solid var(--fn-line-strong);
  border-radius: 8px;
  outline: none;
  background: rgba(255, 253, 247, 0.65);
  color: var(--fn-ink);
  font: 11px/1.75 var(--fn-font);
}
.fn-theme[data-theme="dark"] .fn-panel-textarea { background: rgba(13, 25, 23, 0.55); }
.fn-panel-textarea:focus { border-color: var(--fn-accent); box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.10); }
.fn-panel-editor-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 5px;
  color: var(--fn-faint);
  font-size: 8px;
}
.fn-panel-state { color: var(--fn-faint); }
.fn-panel-state.is-error { color: var(--fn-danger); }
.fn-panel-count { white-space: nowrap; }
.fn-panel-editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 8px;
}
.fn-theme .fn-panel-btn {
  min-height: 27px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 9px;
  border: 1px solid var(--fn-line);
  border-radius: 6px;
  color: var(--fn-ink-soft);
  background: var(--fn-bg-elevated);
  font: 9px/1 var(--fn-font);
  cursor: pointer;
}
.fn-panel-btn svg { width: 12px; height: 12px; }
.fn-theme .fn-panel-btn:hover { border-color: var(--fn-line-strong); color: var(--fn-ink); }
.fn-panel-btn.is-primary {
  border-color: var(--fn-accent);
  color: #f7fffc;
  background: var(--fn-accent);
}
.fn-panel-btn.is-primary:hover { background: var(--fn-accent-strong); }
.fn-panel-btn.is-primary:disabled { opacity: 0.45; cursor: default; }
.fn-panel-btn.is-danger { color: var(--fn-danger); }
.fn-panel-btn.is-danger:hover { border-color: rgba(180, 68, 63, 0.35); background: var(--fn-danger-soft); }
.fn-panel-note-text {
  margin-top: 8px;
  color: var(--fn-ink);
  font-size: 11px;
  line-height: 1.8;
  white-space: pre-wrap;
  word-break: break-word;
}
.fn-panel-anchor-line {
  display: flex;
  justify-content: space-between;
  gap: 9px;
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid var(--fn-line);
  color: var(--fn-faint);
  font-size: 8px;
}
.fn-panel-note-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
.fn-panel-note-actions .fn-panel-btn { min-height: 25px; padding: 0 7px; }
.fn-mini-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 7px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.15);
}
.fn-panel-list-section + .fn-panel-list-section {
  margin-top: 13px;
  padding-top: 10px;
  border-top: 1px solid var(--fn-line);
}
.fn-panel-section-title {
  padding: 2px 4px 7px;
  color: var(--fn-faint);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.08em;
}
.fn-panel-note-row {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--fn-ink-soft);
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.fn-panel-note-row:hover { background: var(--fn-bg-soft); }
.fn-panel-note-row.is-selected {
  border-color: rgba(200, 152, 38, 0.28);
  background: rgba(217, 174, 0, 0.07);
}
.fn-panel-note-row .fn-mini-dot { margin-top: 4px; }
.fn-panel-row-copy { min-width: 0; flex: 1; display: block; border: 0; background: transparent; text-align: left; color: inherit; font: inherit; padding: 0; cursor: pointer; }
.fn-panel-row-text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--fn-ink-soft);
  font-size: 10px;
  line-height: 1.55;
  word-break: break-word;
}
.fn-panel-row-meta {
  display: block;
  margin-top: 3px;
  color: var(--fn-faint);
  font-size: 8px;
}
.fn-panel-row-state {
  flex: 0 0 auto;
  color: var(--fn-faint);
  font-size: 8px;
  padding-top: 3px;
}
.fn-panel-note-row.is-selected .fn-panel-row-state { color: var(--fn-note-accent); }
.fn-panel-highlight-row {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 5px;
  border-radius: 7px;
}
.fn-panel-highlight-row:hover { background: var(--fn-bg-soft); }
.fn-panel-highlight-row .fn-mini-dot { margin-top: 5px; }
.fn-panel-row-actions { display: flex; gap: 0; flex: 0 0 auto; }
.fn-panel-row-actions .fn-card-icon { width: 22px; height: 22px; border-radius: 6px; }
.fn-panel-empty {
  padding: 32px 16px 26px;
  text-align: center;
  color: var(--fn-faint);
}
.fn-panel-empty-mark {
  color: rgba(200, 152, 38, 0.35);
  font-family: Georgia, serif;
  font-size: 42px;
  line-height: 0.8;
}
.fn-panel-empty p {
  max-width: 240px;
  margin: 12px auto 15px;
  font-size: 10px;
  line-height: 1.7;
}
.fn-panel-foot {
  flex: 0 0 auto;
  min-height: 35px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 15px;
  border-top: 1px solid var(--fn-line);
  color: var(--fn-faint);
  font-size: 7.5px;
  letter-spacing: 0.02em;
}
.fn-panel-foot span:last-child { opacity: 0.7; }

/* ---------- 本页批注索引（旧版保留样式） ---------- */
.fn-index-panel {
  pointer-events: auto;
  position: fixed;
  right: 18px;
  bottom: 82px;
  width: min(334px, calc(100vw - 24px));
  max-height: min(54vh, 480px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--fn-line);
  border-radius: 14px;
  background: var(--fn-bg);
  box-shadow: var(--fn-shadow);
  z-index: 55;
  animation: fn-note-in 160ms ease-out;
}
.fn-index-panel[hidden] { display: none !important; }
.fn-index-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 12px;
  border-bottom: 1px solid var(--fn-line);
}
.fn-index-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--fn-ink);
}
.fn-index-sub {
  color: var(--fn-faint);
  font-size: 8.5px;
}
.fn-index-close {
  margin-left: auto;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  color: var(--fn-faint);
}
.fn-index-close:hover { color: var(--fn-ink); background: var(--fn-bg-soft); }
.fn-index-close svg { width: 13px; height: 13px; }
.fn-index-body {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 9px 10px;
  scrollbar-width: thin;
  scrollbar-color: var(--fn-line-strong) transparent;
}
.fn-index-section + .fn-index-section {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--fn-line);
}
.fn-index-section-title {
  padding: 2px 4px 6px;
  color: var(--fn-faint);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 1.1px;
  text-transform: uppercase;
}
.fn-index-row {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 6px;
  border-radius: 8px;
}
.fn-index-row:hover { background: var(--fn-bg-soft); }
.fn-index-row-main {
  min-width: 0;
  flex: 1;
  cursor: pointer;
  border: 0;
  padding: 0;
  margin: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
.fn-index-row-snippet {
  color: var(--fn-ink-soft);
  font-size: 10.5px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.fn-index-row-meta {
  margin-top: 2px;
  color: var(--fn-faint);
  font-size: 8.5px;
}
.fn-index-swatch {
  width: 7px;
  height: 7px;
  flex: 0 0 7px;
  border-radius: 50%;
  margin-top: 5px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.14);
}
.fn-index-row-actions {
  display: flex;
  align-items: center;
  gap: 1px;
  flex: 0 0 auto;
}
.fn-index-row-actions .fn-card-icon { width: 22px; height: 22px; }
.fn-index-empty {
  padding: 18px 12px;
  color: var(--fn-faint);
  font-size: 10px;
  line-height: 1.65;
  text-align: center;
}
.fn-locator-flash {
  position: fixed;
  pointer-events: none;
  z-index: 85;
  border: 2px solid var(--fn-accent);
  border-radius: 4px;
  background: rgba(94, 234, 212, 0.16);
  box-shadow: 0 0 0 3px rgba(94, 234, 212, 0.10);
  opacity: 0;
  transform: scale(1.035);
  transition: opacity 170ms ease, transform 200ms ease;
}
.fn-locator-flash.is-on { opacity: 1; transform: scale(1); }

/* ---------- 选字高亮工具 ---------- */
.fn-selection-toolbar {
  pointer-events: auto;
  position: fixed;
  display: none;
  align-items: center;
  gap: 4px;
  padding: 6px 7px;
  border-radius: 12px;
  color: #f6fffc;
  background: rgba(20, 37, 35, 0.97);
  border: 1px solid rgba(255, 255, 255, 0.11);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.28);
  z-index: 70;
  transform: translateY(-2px);
}
.fn-selection-toolbar[data-visible="true"] { display: flex; animation: fn-pop 120ms ease-out; }
.fn-selection-toolbar::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: -5px;
  width: 9px;
  height: 9px;
  margin-left: -4.5px;
  background: inherit;
  border-right: 1px solid rgba(255, 255, 255, 0.10);
  border-bottom: 1px solid rgba(255, 255, 255, 0.10);
  transform: rotate(45deg);
  border-radius: 0 0 2px 0;
}
.fn-selection-toolbar.is-below::after {
  top: -5px;
  bottom: auto;
  border: 0;
  border-left: 1px solid rgba(255, 255, 255, 0.10);
  border-top: 1px solid rgba(255, 255, 255, 0.10);
}
.fn-swatch {
  width: 23px;
  height: 23px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  transition: transform 120ms ease, border-color 120ms ease;
}
.fn-swatch:hover { transform: scale(1.12); border-color: rgba(255, 255, 255, 0.7); }
.fn-swatch[data-color="yellow"] { background: #ffd60a; }
.fn-swatch[data-color="green"] { background: #7f1d1d; }
.fn-swatch[data-color="pink"] { background: #ff3b30; }
.fn-swatch[data-color="blue"] { background: #fff19e; }
.fn-toolbar-divider {
  width: 1px;
  height: 18px;
  margin: 0 2px;
  background: rgba(255, 255, 255, 0.16);
}
.fn-toolbar-note {
  height: 24px;
  padding: 0 7px 0 5px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border-radius: 7px;
  color: #eafff9;
  font-size: 10.5px;
  white-space: nowrap;
}
.fn-toolbar-note:hover { background: rgba(255, 255, 255, 0.10); }
.fn-toolbar-note svg { width: 13px; height: 13px; }
.fn-toolbar-remove {
  height: 24px;
  padding: 0 6px 0 4px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border-radius: 7px;
  color: #ffe5df;
  background: rgba(255, 86, 71, 0.13);
  font-size: 10.5px;
  white-space: nowrap;
}
.fn-toolbar-remove:hover { background: rgba(255, 86, 71, 0.23); }
.fn-toolbar-remove svg { width: 13px; height: 13px; }
.fn-toolbar-remove[hidden],
.fn-toolbar-divider[hidden] { display: none; }

/* ---------- Toast / 弹窗 ---------- */
.fn-toast {
  pointer-events: none;
  position: fixed;
  left: 50%;
  top: 18px;
  transform: translate(-50%, -8px);
  max-width: min(440px, calc(100vw - 32px));
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 7px;
  border-radius: 10px;
  color: #f5fffc;
  background: rgba(20, 42, 39, 0.97);
  border: 1px solid rgba(255, 255, 255, 0.10);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.23);
  font-size: 11.5px;
  line-height: 1.5;
  opacity: 0;
  visibility: hidden;
  transition: opacity 160ms ease, transform 180ms ease, visibility 160ms;
  z-index: 90;
}
.fn-toast[data-show="true"] {
  opacity: 1;
  visibility: visible;
  transform: translate(-50%, 0);
}
.fn-toast.is-error { background: rgba(73, 29, 27, 0.97); }
.fn-toast-icon { display: inline-flex; flex: 0 0 auto; }
.fn-toast-icon svg { width: 13px; height: 13px; color: #7bf0d8; }
.fn-toast.is-error .fn-toast-icon svg { color: #ffb4ac; }
.fn-toast-text { min-width: 0; overflow-wrap: anywhere; }
.fn-modal-backdrop {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  display: none;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 24, 22, 0.30);
  backdrop-filter: blur(2px);
  z-index: 100;
}
.fn-modal-backdrop[data-open="true"] { display: flex; }
.fn-modal {
  width: min(336px, 100%);
  padding: 17px;
  border: 1px solid var(--fn-line);
  border-radius: 15px;
  background: var(--fn-bg-elevated);
  box-shadow: var(--fn-shadow);
  animation: fn-pop 170ms ease-out;
}
.fn-modal h2 { margin: 0; color: var(--fn-ink); font-size: 14px; font-weight: 700; }
.fn-modal p {
  margin: 7px 0 0;
  color: var(--fn-muted);
  font-size: 11.5px;
  line-height: 1.65;
  white-space: pre-wrap;
}
.fn-modal-actions { margin-top: 15px; display: flex; justify-content: flex-end; gap: 7px; }
.fn-modal-actions .fn-small-btn { height: 29px; padding: 0 12px; font-size: 11px; }
.fn-modal-actions .fn-small-btn.is-danger {
  color: #fff8f7;
  background: #a9433d;
  border-color: #a9433d;
}

@keyframes fn-note-in {
  from { opacity: 0; transform: translateY(5px) scale(0.975); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes fn-pop {
  from { opacity: 0; transform: translateY(3px) scale(0.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (max-width: 680px) {
  .fn-dock {
    right: 10px;
    bottom: max(10px, env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 20px);
    padding: 5px;
    gap: 2px;
  }
  .fn-dock-meta { display: none; }
  .fn-dock-brand { gap: 0; padding: 0 1px; }
  .fn-dock-divider { display: none; }
  .fn-dock-btn { padding: 0 7px; }
  .fn-dock-btn .fn-dock-label { display: none; }
  .fn-dock-btn.is-primary { padding: 0 9px; }
  .fn-dock-btn.is-primary .fn-dock-label { display: inline; }
  .fn-dock-btn.is-icon { width: 31px; padding: 0; justify-content: center; }
  .fn-notes-panel {
    top: auto;
    left: 10px;
    right: 10px;
    bottom: 72px;
    width: auto;
    max-width: none;
    height: min(58vh, 520px);
    border-radius: 16px;
  }
  .fn-panel-resizer { display: none; }
  .fn-panel-head { min-height: 56px; padding: 10px 11px 9px 14px; }
  .fn-panel-body { padding: 8px 9px 13px; }
  .fn-panel-foot { min-height: 30px; padding: 0 12px; font-size: 7px; }
  .fn-panel-foot span:last-child { display: none; }
  .fn-index-panel {
    right: 10px;
    bottom: 70px;
    width: min(340px, calc(100vw - 20px));
    max-height: 52vh;
  }
  .fn-bubble {
    right: 16px;
    bottom: max(16px, env(safe-area-inset-bottom, 0px));
    width: 52px;
    height: 52px;
    border-radius: 17px;
  }
  .fn-note-card, .fn-composer {
    width: min(300px, calc(100vw - 30px));
  }
  .fn-note-card { left: 13px; top: -10px; }
  .fn-note-wrap.is-left .fn-note-card { right: 13px; }
  .fn-composer { left: 13px; top: -10px; }
  .fn-note-wrap.is-left .fn-composer { right: 13px; }
  .fn-card-icon { width: 28px; height: 28px; border-radius: 7px; }
  .fn-note-resizer { width: 20px; height: 20px; right: 1px; bottom: 1px; }
  .fn-placement-hint { top: 9px; }
  .fn-selection-toolbar { gap: 3px; padding: 5px 6px; }
  .fn-swatch { width: 22px; height: 22px; }
  .fn-toolbar-note { padding-right: 4px; }
}
@media (max-width: 420px) {
  .fn-note-card, .fn-composer { width: min(286px, calc(100vw - 24px)); }
  .fn-note-card { padding-bottom: 0; }
  .fn-note-text { max-height: 140px; }
  .fn-dock-btn.is-primary { padding: 0 8px; }
  .fn-dock-name { font-size: 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .fn-note-card, .fn-composer, .fn-selection-toolbar, .fn-bubble, .fn-toast {
    transition: none !important;
    animation: none !important;
  }
}

/* 可读性微调 */
.fn-dock-name { font-size: 13px; }
.fn-dock-count { font-size: 9.5px; }
.fn-dock-btn { font-size: 11px; }
.fn-note-brand, .fn-note-time { font-size: 9.5px; }
.fn-note-quote { font-size: 10.5px; }
.fn-note-text { font-size: 13px; line-height: 1.72; }
.fn-note-foot { font-size: 9px; }
.fn-composer-title { font-size: 10.5px; }
.fn-composer-anchor { font-size: 9px; }
.fn-composer-quote { font-size: 10.5px; }
.fn-composer-editor { font-size: 13px; }
.fn-composer-state { font-size: 9px; }
.fn-char-count { font-size: 9px; }
.fn-btn-primary { min-height: 31px; font-size: 11.5px; }
.fn-btn-quiet { font-size: 11px; }
.fn-index-row-snippet { font-size: 11px; }
.fn-index-row-meta { font-size: 9px; }
.fn-index-empty { font-size: 10.5px; }
.fn-toast { font-size: 12px; }
`;
