/*
 * 鱼笺 · 网页笔记 — 页面内 UI 样式（注入 Shadow DOM，避免污染网页）
 * 通过 globalThis.FishNoteStyles 交给 content.js 使用。
 */
globalThis.FishNoteStyles = String.raw`
:host {
  all: initial;
}
*, *::before, *::after {
  box-sizing: border-box;
}
.fn-root {
  --fn-bg: #fffdf7;
  --fn-bg-elevated: #ffffff;
  --fn-bg-soft: #f4f7f3;
  --fn-bg-tint: #edf7f3;
  --fn-ink: #1c2b2b;
  --fn-ink-soft: #3e5351;
  --fn-muted: #72817e;
  --fn-faint: #99a6a2;
  --fn-line: rgba(25, 48, 45, 0.11);
  --fn-line-strong: rgba(25, 48, 45, 0.18);
  --fn-accent: #0f766e;
  --fn-accent-strong: #115e59;
  --fn-accent-soft: #dff3ee;
  --fn-accent-ink: #0f4f49;
  --fn-danger: #b4443f;
  --fn-danger-soft: #fbeceb;
  --fn-shadow: 0 30px 80px rgba(20, 42, 40, 0.20), 0 5px 18px rgba(20, 42, 40, 0.10);
  --fn-shadow-soft: 0 8px 28px rgba(20, 42, 40, 0.10);
  --fn-radius: 22px;
  --fn-yellow: #d5a11c;
  --fn-green: #278b63;
  --fn-pink: #c35f78;
  --fn-blue: #3e78b8;
  --fn-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  pointer-events: none;
  color: var(--fn-ink);
  font-family: var(--fn-font);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.fn-root[data-theme="dark"] {
  --fn-bg: #15211f;
  --fn-bg-elevated: #1b2a27;
  --fn-bg-soft: #20312e;
  --fn-bg-tint: #18342f;
  --fn-ink: #eef5f1;
  --fn-ink-soft: #cad8d3;
  --fn-muted: #98aaa5;
  --fn-faint: #738681;
  --fn-line: rgba(232, 248, 241, 0.10);
  --fn-line-strong: rgba(232, 248, 241, 0.18);
  --fn-accent: #5eead4;
  --fn-accent-strong: #99f6e4;
  --fn-accent-soft: rgba(45, 212, 191, 0.14);
  --fn-accent-ink: #9df2e4;
  --fn-danger: #f2a6a0;
  --fn-danger-soft: rgba(244, 108, 99, 0.13);
  --fn-shadow: 0 34px 90px rgba(0, 0, 0, 0.50), 0 4px 18px rgba(0, 0, 0, 0.28);
  --fn-shadow-soft: 0 8px 26px rgba(0, 0, 0, 0.22);
  --fn-yellow: #f4cf68;
  --fn-green: #6ee7b7;
  --fn-pink: #f4a3b5;
  --fn-blue: #8fc5f4;
}
.fn-root button {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
  border: 0;
  background: none;
  padding: 0;
  margin: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.fn-root button:focus-visible,
.fn-root textarea:focus-visible,
.fn-root input:focus-visible {
  outline: 2px solid var(--fn-accent);
  outline-offset: 2px;
}
.fn-root svg {
  display: block;
}
.fn-root ::selection {
  background: var(--fn-accent-soft);
}
.fn-panel {
  pointer-events: auto;
  position: absolute;
  top: 14px;
  bottom: 14px;
  width: var(--fn-panel-width, 384px);
  max-width: calc(100vw - 28px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(110% 48% at 100% 0%, rgba(94, 234, 212, 0.10), transparent 58%),
    var(--fn-bg);
  border: 1px solid var(--fn-line);
  border-radius: var(--fn-radius);
  box-shadow: var(--fn-shadow);
  opacity: 0;
  visibility: hidden;
  transform: translateY(10px) scale(0.985);
  transform-origin: bottom right;
  transition: opacity 180ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1), visibility 180ms;
}
.fn-root[data-side="right"] .fn-panel {
  right: 14px;
}
.fn-root[data-side="left"] .fn-panel {
  left: 14px;
  transform-origin: bottom left;
}
.fn-root[data-open="true"] .fn-panel {
  opacity: 1;
  visibility: visible;
  transform: translateY(0) scale(1);
}
.fn-root[data-open="false"] .fn-panel {
  pointer-events: none;
}
.fn-resize {
  position: absolute;
  top: 24px;
  bottom: 24px;
  width: 9px;
  cursor: col-resize;
  z-index: 3;
  touch-action: none;
  display: none;
}
.fn-root[data-side="right"] .fn-resize { left: -3px; }
.fn-root[data-side="left"] .fn-resize { right: -3px; }
.fn-resize::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 3px;
  height: 42px;
  margin: -21px 0 0 -1.5px;
  border-radius: 4px;
  background: var(--fn-line-strong);
  opacity: 0;
  transition: opacity 160ms ease;
}
.fn-panel:hover .fn-resize::after,
.fn-resize.is-dragging::after {
  opacity: 1;
}
@media (min-width: 681px) {
  .fn-resize { display: block; }
}
.fn-header {
  flex: 0 0 auto;
  padding: 15px 14px 9px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.fn-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.fn-mark {
  width: 35px;
  height: 35px;
  flex: 0 0 35px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  color: #0b4f47;
  background:
    radial-gradient(circle at 28% 24%, rgba(255, 255, 255, 0.95), transparent 42%),
    linear-gradient(145deg, #c8f5e9, #8ee4d2);
  border: 1px solid rgba(11, 79, 71, 0.10);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
}
.fn-root[data-theme="dark"] .fn-mark {
  color: #062e29;
  border-color: rgba(255, 255, 255, 0.14);
}
.fn-mark svg {
  width: 24px;
  height: 24px;
}
.fn-wordmark {
  min-width: 0;
  line-height: 1.15;
}
.fn-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15.5px;
  font-weight: 720;
  letter-spacing: 0.3px;
  color: var(--fn-ink);
}
.fn-name small {
  padding: 2px 5px;
  border-radius: 5px;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.4px;
  color: var(--fn-accent-ink);
  background: var(--fn-accent-soft);
  border: 1px solid color-mix(in srgb, var(--fn-accent) 15%, transparent);
}
.fn-tagline {
  margin-top: 2px;
  font-size: 10.5px;
  letter-spacing: 0.7px;
  color: var(--fn-muted);
}
.fn-header-actions {
  display: flex;
  align-items: center;
  gap: 3px;
}
.fn-icon-btn {
  width: 31px;
  height: 31px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  color: var(--fn-muted);
  transition: color 140ms ease, background 140ms ease, transform 140ms ease;
}
.fn-icon-btn svg {
  width: 17px;
  height: 17px;
}
.fn-icon-btn:hover {
  color: var(--fn-ink);
  background: var(--fn-bg-soft);
}
.fn-icon-btn:active {
  transform: scale(0.94);
}
.fn-page-card {
  flex: 0 0 auto;
  margin: 1px 14px 10px;
  padding: 10px 11px;
  display: flex;
  align-items: center;
  gap: 10px;
  background: color-mix(in srgb, var(--fn-bg-elevated) 76%, transparent);
  border: 1px solid var(--fn-line);
  border-radius: 14px;
}
.fn-site-avatar {
  width: 31px;
  height: 31px;
  flex: 0 0 31px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--fn-accent-ink);
  background: var(--fn-accent-soft);
  border: 1px solid color-mix(in srgb, var(--fn-accent) 13%, transparent);
}
.fn-page-text {
  min-width: 0;
  flex: 1;
}
.fn-page-title {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--fn-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fn-page-url {
  margin-top: 3px;
  font-size: 10.5px;
  line-height: 1.35;
  color: var(--fn-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fn-page-state {
  flex: 0 0 auto;
  font-size: 9.5px;
  font-weight: 650;
  letter-spacing: 0.35px;
  color: var(--fn-accent-ink);
  background: var(--fn-accent-soft);
  border-radius: 999px;
  padding: 3px 7px;
}
.fn-tabs {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0 14px;
  padding: 3px;
  border-radius: 11px;
  background: var(--fn-bg-soft);
  border: 1px solid var(--fn-line);
}
.fn-tab {
  flex: 1;
  min-width: 0;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--fn-muted);
  transition: background 150ms ease, color 150ms ease, box-shadow 150ms ease;
}
.fn-tab svg {
  width: 13px;
  height: 13px;
}
.fn-tab .fn-count {
  min-width: 16px;
  padding: 0 4px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--fn-muted);
  background: color-mix(in srgb, var(--fn-ink) 6%, transparent);
}
.fn-tab[aria-selected="true"] {
  color: var(--fn-ink);
  background: var(--fn-bg-elevated);
  box-shadow: 0 1px 4px rgba(15, 40, 37, 0.09);
}
.fn-tab[aria-selected="true"] .fn-count {
  color: var(--fn-accent-ink);
  background: var(--fn-accent-soft);
}
.fn-section-hint {
  font-size: 9.5px;
  color: var(--fn-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fn-main {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.fn-view {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.fn-view[hidden] {
  display: none !important;
}
.fn-composer-wrap {
  flex: 0 0 auto;
  padding: 12px 14px 9px;
}
.fn-composer {
  overflow: hidden;
  background: var(--fn-bg-elevated);
  border: 1px solid var(--fn-line-strong);
  border-radius: 14px;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.fn-composer:focus-within {
  border-color: color-mix(in srgb, var(--fn-accent) 55%, var(--fn-line-strong));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--fn-accent) 10%, transparent);
}
.fn-quote-pill {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 8px 8px 0;
  padding: 7px 8px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--fn-ink-soft);
  background: var(--fn-bg-tint);
  border-left: 3px solid var(--fn-accent);
  border-radius: 5px 9px 9px 5px;
}
.fn-quote-pill[hidden] {
  display: none;
}
.fn-quote-pill-text {
  flex: 1;
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}
.fn-quote-close {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  display: grid;
  place-items: center;
  border-radius: 5px;
  color: var(--fn-muted);
}
.fn-quote-close:hover {
  color: var(--fn-ink);
  background: var(--fn-line);
}
.fn-quote-close svg {
  width: 12px;
  height: 12px;
}
.fn-editor {
  display: block;
  width: 100%;
  min-height: 76px;
  max-height: 196px;
  resize: none;
  padding: 11px 12px 4px;
  border: 0;
  background: transparent;
  color: var(--fn-ink);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.65;
  outline: none !important;
  overflow-y: auto;
}
.fn-editor::placeholder {
  color: var(--fn-faint);
}
.fn-editor:disabled {
  opacity: 0.58;
  cursor: default;
}
.fn-editor[readonly] {
  opacity: 0.72;
}
.fn-composer-foot {
  min-height: 34px;
  padding: 3px 7px 7px 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.fn-save-note {
  padding: 3px 5px;
  font-size: 9.5px;
  color: var(--fn-faint);
  user-select: text;
  line-height: 1.3;
}
.fn-draft-state.is-saving {
  color: var(--fn-accent);
}
.fn-editor-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.fn-char-count {
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
  color: var(--fn-faint);
}
.fn-btn-save {
  height: 28px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 650;
  color: #f7fffd;
  background: var(--fn-accent-strong);
  box-shadow: 0 2px 7px rgba(15, 94, 86, 0.22);
  transition: transform 130ms ease, filter 130ms ease, opacity 130ms ease;
}
.fn-root[data-theme="dark"] .fn-btn-save {
  color: #072e29;
  background: var(--fn-accent);
}
.fn-btn-save:hover { filter: brightness(1.06); }
.fn-btn-save:active { transform: translateY(1px); }
.fn-btn-save:disabled {
  opacity: 0.48;
  cursor: default;
  filter: none;
  transform: none;
}
.fn-btn-save svg { width: 12px; height: 12px; }
.fn-section-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px 6px;
}
.fn-section-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  color: var(--fn-faint);
}
.fn-text-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 5px;
  border-radius: 6px;
  font-size: 10.5px;
  color: var(--fn-muted);
}
.fn-text-btn:hover {
  color: var(--fn-accent);
  background: var(--fn-accent-soft);
}
.fn-text-btn svg {
  width: 12px;
  height: 12px;
}
.fn-note-list,
.fn-highlight-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 3px 14px 14px;
  scrollbar-width: thin;
  scrollbar-color: var(--fn-line-strong) transparent;
}
.fn-note-list::-webkit-scrollbar,
.fn-highlight-list::-webkit-scrollbar,
.fn-editor::-webkit-scrollbar {
  width: 7px;
}
.fn-note-list::-webkit-scrollbar-thumb,
.fn-highlight-list::-webkit-scrollbar-thumb,
.fn-editor::-webkit-scrollbar-thumb {
  background: var(--fn-line-strong);
  border-radius: 99px;
  border: 2px solid transparent;
  background-clip: padding-box;
}
.fn-note {
  position: relative;
  padding: 11px 11px 10px;
  margin-bottom: 8px;
  background: color-mix(in srgb, var(--fn-bg-elevated) 88%, transparent);
  border: 1px solid var(--fn-line);
  border-radius: 13px;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
.fn-note:hover {
  border-color: var(--fn-line-strong);
  box-shadow: 0 4px 13px rgba(25, 48, 45, 0.05);
}
.fn-note:last-child { margin-bottom: 0; }
.fn-note-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  min-height: 17px;
}
.fn-note-time {
  font-size: 9.5px;
  color: var(--fn-faint);
  font-variant-numeric: tabular-nums;
}
.fn-note-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px 1px 4px;
  border-radius: 5px;
  font-size: 9px;
  color: var(--fn-muted);
  background: var(--fn-bg-soft);
}
.fn-mini-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: var(--fn-yellow);
}
.fn-dot-yellow { background: var(--fn-yellow); }
.fn-dot-green { background: var(--fn-green); }
.fn-dot-pink { background: var(--fn-pink); }
.fn-dot-blue { background: var(--fn-blue); }
.fn-note-tools {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 1px;
  opacity: 0;
  transition: opacity 130ms ease;
}
.fn-note:hover .fn-note-tools,
.fn-note:focus-within .fn-note-tools {
  opacity: 1;
}
.fn-mini-btn {
  padding: 2px 5px;
  border-radius: 5px;
  color: var(--fn-faint);
  font-size: 9.5px;
  line-height: 1.5;
}
.fn-mini-btn:hover {
  color: var(--fn-ink);
  background: var(--fn-bg-soft);
}
.fn-mini-btn.is-danger:hover {
  color: var(--fn-danger);
  background: var(--fn-danger-soft);
}
.fn-note-quote {
  margin: 0 0 7px;
  padding: 5px 8px;
  border-top: 0;
  border-right: 0;
  border-bottom: 0;
  border-left: 2px solid var(--fn-accent);
  border-radius: 2px 6px 6px 2px;
  background: var(--fn-bg-soft);
  color: var(--fn-muted);
  font-size: 10.5px;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: pointer;
  word-break: break-word;
  width: 100%;
  text-align: left;
}
.fn-note-quote:hover { color: var(--fn-ink-soft); }
.fn-note-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  color: var(--fn-ink-soft);
  font-size: 12.5px;
  line-height: 1.7;
}
.fn-inline-edit {
  width: 100%;
  min-height: 76px;
  padding: 8px;
  resize: vertical;
  border: 1px solid var(--fn-line-strong);
  border-radius: 8px;
  background: var(--fn-bg);
  color: var(--fn-ink);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.65;
  outline: none;
}
.fn-inline-actions {
  margin-top: 7px;
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.fn-small-btn {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--fn-line-strong);
  border-radius: 7px;
  font-size: 10.5px;
  color: var(--fn-ink-soft);
  background: var(--fn-bg-elevated);
}
.fn-small-btn:hover { background: var(--fn-bg-soft); }
.fn-small-btn.is-primary {
  color: #f7fffd;
  background: var(--fn-accent-strong);
  border-color: var(--fn-accent-strong);
}
.fn-root[data-theme="dark"] .fn-small-btn.is-primary {
  color: #072e29;
  background: var(--fn-accent);
  border-color: var(--fn-accent);
}
.fn-small-btn:disabled { opacity: 0.5; cursor: default; }
.fn-empty {
  min-height: 170px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 18px 20px 26px;
  color: var(--fn-muted);
}
.fn-empty-art {
  width: 92px;
  height: 58px;
  margin-bottom: 10px;
  opacity: 0.72;
  color: var(--fn-accent);
}
.fn-empty-title {
  font-size: 12px;
  font-weight: 650;
  color: var(--fn-ink-soft);
}
.fn-empty-desc {
  margin-top: 4px;
  max-width: 235px;
  font-size: 10.5px;
  line-height: 1.65;
  color: var(--fn-faint);
}
.fn-highlight-intro {
  margin: 3px 0 10px;
  padding: 10px 11px;
  display: flex;
  align-items: center;
  gap: 9px;
  border-radius: 12px;
  background: var(--fn-bg-tint);
  border: 1px solid color-mix(in srgb, var(--fn-accent) 12%, transparent);
}
.fn-hi-swatches {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.fn-hi-swatch {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.06);
}
.fn-hi-swatch.yellow { background: #ffd96a; }
.fn-hi-swatch.green { background: #8fe3c0; }
.fn-hi-swatch.pink { background: #f6b6c5; }
.fn-hi-swatch.blue { background: #a4ccf3; }
.fn-highlight-hint {
  font-size: 10px;
  line-height: 1.55;
  color: var(--fn-muted);
}
.fn-highlight-card {
  position: relative;
  margin-bottom: 8px;
  padding: 10px 11px 9px 14px;
  overflow: hidden;
  background: color-mix(in srgb, var(--fn-bg-elevated) 88%, transparent);
  border: 1px solid var(--fn-line);
  border-radius: 12px;
}
.fn-highlight-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 3px;
  border-radius: 0 4px 4px 0;
  background: var(--fn-yellow);
}
.fn-highlight-card[data-color="green"]::before { background: var(--fn-green); }
.fn-highlight-card[data-color="pink"]::before { background: var(--fn-pink); }
.fn-highlight-card[data-color="blue"]::before { background: var(--fn-blue); }
.fn-highlight-card.is-unresolved { opacity: 0.72; }
.fn-highlight-quote {
  width: 100%;
  padding: 0;
  border: 0;
  text-align: left;
  background: transparent;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--fn-ink-soft);
  white-space: pre-wrap;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.fn-highlight-quote:hover {
  color: var(--fn-ink);
}
.fn-highlight-meta {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.fn-highlight-status {
  font-size: 9px;
  color: var(--fn-faint);
}
.fn-highlight-status.is-linked {
  color: var(--fn-accent-ink);
  background: var(--fn-accent-soft);
  border-radius: 4px;
  padding: 1px 5px;
}
.fn-highlight-status.is-lost {
  color: var(--fn-danger);
  background: var(--fn-danger-soft);
  border-radius: 4px;
  padding: 1px 5px;
}
.fn-highlight-actions {
  margin-left: auto;
  display: flex;
  gap: 1px;
}
.fn-highlight-actions .fn-mini-btn {
  opacity: 0.75;
}
.fn-highlight-card:hover .fn-mini-btn { opacity: 1; }
.fn-footer {
  flex: 0 0 auto;
  min-height: 42px;
  padding: 8px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-top: 1px solid var(--fn-line);
  background: color-mix(in srgb, var(--fn-bg) 85%, transparent);
}
.fn-privacy {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 9.5px;
  color: var(--fn-faint);
}
.fn-privacy svg { width: 11px; height: 11px; flex: 0 0 auto; }
.fn-privacy span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fn-library-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
  color: var(--fn-accent);
  flex: 0 0 auto;
}
.fn-library-btn:hover { background: var(--fn-accent-soft); }
.fn-library-btn svg { width: 12px; height: 12px; }
.fn-bubble {
  pointer-events: auto;
  position: absolute;
  bottom: max(22px, env(safe-area-inset-bottom, 0px));
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  border-radius: 18px;
  color: #0b4f47;
  background:
    radial-gradient(circle at 28% 22%, rgba(255, 255, 255, 0.95), transparent 45%),
    linear-gradient(145deg, #d3f8ee, #8ee4d2);
  border: 1px solid rgba(10, 78, 69, 0.16);
  box-shadow: 0 10px 30px rgba(10, 60, 52, 0.25), 0 2px 7px rgba(10, 60, 52, 0.12);
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms ease, opacity 160ms ease;
  z-index: 4;
}
.fn-root[data-side="right"] .fn-bubble { right: 22px; }
.fn-root[data-side="left"] .fn-bubble { left: 22px; }
.fn-root[data-theme="dark"] .fn-bubble {
  color: #d6fff7;
  background:
    radial-gradient(circle at 28% 22%, rgba(153, 246, 228, 0.26), transparent 45%),
    linear-gradient(145deg, #1c4b45, #123b35);
  border-color: rgba(153, 246, 228, 0.22);
}
.fn-bubble:hover {
  transform: translateY(-3px) rotate(-2deg);
  box-shadow: 0 14px 38px rgba(10, 60, 52, 0.30), 0 3px 9px rgba(10, 60, 52, 0.14);
}
.fn-bubble:active { transform: translateY(0) scale(0.96); }
.fn-bubble[hidden] { display: none !important; }
.fn-bubble svg {
  width: 36px;
  height: 36px;
}
.fn-bubble-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  display: none;
  align-items: center;
  justify-content: center;
  border-radius: 99px;
  font-size: 9.5px;
  font-weight: 750;
  color: #fffdf7;
  background: #b4534c;
  border: 2px solid var(--fn-bg);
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
  background: var(--fn-ink);
  color: var(--fn-bg);
  font-size: 10px;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease;
  box-shadow: var(--fn-shadow-soft);
}
.fn-root[data-side="left"] .fn-bubble-tip {
  right: auto;
  left: calc(100% + 9px);
}
.fn-bubble:hover .fn-bubble-tip { opacity: 1; }
.fn-selection-toolbar {
  pointer-events: auto;
  position: absolute;
  display: none;
  align-items: center;
  gap: 4px;
  padding: 6px 7px;
  border-radius: 12px;
  color: #f6fffc;
  background: rgba(20, 37, 35, 0.97);
  border: 1px solid rgba(255, 255, 255, 0.11);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.28);
  z-index: 10;
  transform: translateY(-2px);
}
.fn-root[data-theme="dark"] .fn-selection-toolbar {
  background: rgba(8, 20, 18, 0.98);
}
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
.fn-selection-toolbar[data-visible="true"] {
  display: flex;
  animation: fn-pop 120ms ease-out;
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
.fn-swatch[data-color="yellow"] { background: #ffd96a; }
.fn-swatch[data-color="green"] { background: #7fe0b8; }
.fn-swatch[data-color="pink"] { background: #f3a6b8; }
.fn-swatch[data-color="blue"] { background: #93c7f3; }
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
.fn-toast {
  pointer-events: none;
  position: absolute;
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
  z-index: 30;
}
.fn-toast[data-show="true"] {
  opacity: 1;
  visibility: visible;
  transform: translate(-50%, 0);
}
.fn-toast svg { width: 13px; height: 13px; flex: 0 0 auto; color: #7bf0d8; }
.fn-toast.is-error svg { color: #ffb4ac; }
.fn-toast.is-error { background: rgba(73, 29, 27, 0.97); }
.fn-toast-icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
}
.fn-toast-text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.fn-locator-flash {
  position: absolute;
  pointer-events: none;
  z-index: 15;
  border: 2px solid var(--fn-accent);
  border-radius: 4px;
  background: rgba(94, 234, 212, 0.16);
  box-shadow: 0 0 0 3px rgba(94, 234, 212, 0.10);
  opacity: 0;
  transform: scale(1.035);
  transition: opacity 180ms ease, transform 220ms ease;
}
.fn-locator-flash.is-on {
  opacity: 1;
  transform: scale(1);
}
.fn-modal-backdrop {
  pointer-events: auto;
  position: absolute;
  inset: 0;
  display: none;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 24, 22, 0.28);
  backdrop-filter: blur(2px);
  z-index: 20;
}
.fn-modal-backdrop[data-open="true"] { display: flex; }
.fn-modal {
  width: min(330px, 100%);
  padding: 17px;
  border-radius: 15px;
  background: var(--fn-bg-elevated);
  border: 1px solid var(--fn-line);
  box-shadow: var(--fn-shadow);
  animation: fn-modal-in 170ms cubic-bezier(0.22, 1, 0.36, 1);
}
.fn-modal h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--fn-ink);
}
.fn-modal p {
  margin: 7px 0 0;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--fn-muted);
  white-space: pre-wrap;
}
.fn-modal-actions {
  margin-top: 15px;
  display: flex;
  justify-content: flex-end;
  gap: 7px;
}
.fn-modal .fn-small-btn {
  height: 29px;
  padding: 0 12px;
  font-size: 11px;
}
.fn-modal .fn-small-btn.is-danger {
  color: #fff8f7;
  background: #a9433d;
  border-color: #a9433d;
}
.fn-skeleton {
  border-radius: 8px;
  background: linear-gradient(90deg, var(--fn-bg-soft) 25%, var(--fn-line) 37%, var(--fn-bg-soft) 63%);
  background-size: 400% 100%;
  animation: fn-shimmer 1.3s ease infinite;
}
.fn-root[data-dragging="true"] {
  cursor: col-resize;
  user-select: none;
}
.fn-root[data-dragging="true"] .fn-panel {
  transition: none;
}
@keyframes fn-pop {
  from { opacity: 0; transform: translateY(1px) scale(0.96); }
  to { opacity: 1; transform: translateY(-2px) scale(1); }
}
@keyframes fn-modal-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes fn-shimmer {
  0% { background-position: 100% 50%; }
  100% { background-position: 0 50%; }
}
@media (max-width: 680px) {
  .fn-panel {
    top: auto;
    bottom: max(8px, env(safe-area-inset-bottom, 0px));
    left: 8px !important;
    right: 8px !important;
    width: auto !important;
    max-width: none;
    height: min(64vh, 570px);
    height: min(64dvh, 570px);
    border-radius: 20px;
    transform: translateY(22px) scale(0.99);
    transform-origin: bottom center;
  }
  .fn-root[data-open="true"] .fn-panel { transform: translateY(0) scale(1); }
  .fn-root[data-side="left"] .fn-panel { transform-origin: bottom center; }
  .fn-bubble {
    bottom: max(17px, env(safe-area-inset-bottom, 0px));
    width: 50px;
    height: 50px;
    border-radius: 17px;
  }
  .fn-root[data-side="right"] .fn-bubble { right: 17px; }
  .fn-root[data-side="left"] .fn-bubble { left: 17px; }
  .fn-resize { display: none; }
  .fn-header { padding-top: 12px; }
  .fn-editor { max-height: 140px; }
  .fn-page-card { margin-bottom: 8px; }
}
@media (max-width: 420px) {
  .fn-panel {
    bottom: 0;
    left: 0 !important;
    right: 0 !important;
    height: 70vh;
    height: 70dvh;
    border-radius: 20px 20px 0 0;
    border-bottom: 0;
  }
  .fn-header { padding: 13px 13px 8px; }
  .fn-page-card { margin-left: 13px; margin-right: 13px; }
  .fn-tabs { margin: 0 13px; }
  .fn-composer-wrap { padding: 10px 13px 7px; }
  .fn-note-list, .fn-highlight-list { padding-left: 13px; padding-right: 13px; }
  .fn-section-head { padding-left: 13px; padding-right: 13px; }
  .fn-footer { padding-left: 13px; padding-right: 13px; }
  .fn-tagline { display: none; }
  .fn-page-state { display: none; }
  .fn-selection-toolbar { gap: 3px; padding: 5px 6px; }
  .fn-swatch { width: 22px; height: 22px; }
  .fn-toolbar-note { padding-right: 4px; }
}
@media (hover: none) {
  .fn-note-tools { opacity: 1; }
  .fn-highlight-actions .fn-mini-btn { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .fn-panel,
  .fn-bubble,
  .fn-selection-toolbar,
  .fn-toast,
  .fn-modal {
    transition: none !important;
    animation: none !important;
  }
}

/* 可读性微调：在保持紧凑的前提下把正文与操作文字放大一档 */
.fn-name { font-size: 16px; }
.fn-tagline { font-size: 11px; }
.fn-page-title { font-size: 13.5px; }
.fn-page-url { font-size: 11px; }
.fn-page-state { font-size: 10px; }
.fn-tab { font-size: 12.5px; }
.fn-tab .fn-count { font-size: 10px; }
.fn-editor { font-size: 13.5px; }
.fn-section-title { font-size: 10.5px; }
.fn-section-hint { font-size: 10px; }
.fn-draft-state,
.fn-char-count { font-size: 10px; }
.fn-btn-save { font-size: 12px; }
.fn-note-time { font-size: 10px; }
.fn-note-link { font-size: 9.5px; }
.fn-note-quote { font-size: 11.5px; }
.fn-note-body { font-size: 13px; line-height: 1.72; }
.fn-inline-edit { font-size: 13px; }
.fn-mini-btn { font-size: 10px; }
.fn-empty-title { font-size: 13px; }
.fn-empty-desc { font-size: 11px; }
.fn-highlight-hint { font-size: 10.5px; }
.fn-highlight-quote { font-size: 12px; }
.fn-highlight-status { font-size: 9.5px; }
.fn-library-btn { font-size: 10.5px; }
.fn-privacy { font-size: 10px; }
.fn-toolbar-note { font-size: 11px; }
.fn-toast { font-size: 12px; }
.fn-modal h2 { font-size: 15px; }
.fn-modal p { font-size: 12px; }
@media (max-width: 420px) {
  .fn-panel {
    left: 8px !important;
    right: 8px !important;
    bottom: max(8px, env(safe-area-inset-bottom, 0px));
    height: min(68vh, 620px);
    height: min(68dvh, 620px);
    border-radius: 20px;
    border-bottom: 1px solid var(--fn-line);
  }
}
`;
