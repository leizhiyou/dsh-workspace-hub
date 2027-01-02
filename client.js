/* global window, document, fetch, localStorage, setInterval, clearInterval, setTimeout, clearTimeout */
window.__ModuleLoader__.load({
  id: '@local/dsh-workspace-hub',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const ROUTE = '/workspace-hub-6b1e';
    const PANEL_ID = 'workspace-hub';
    const TAB_ID = 'workspace-hub-tasks';
    const TAB_KIND = 'workspace-hub-tasks';
    const WS_STORAGE_KEY = 'workspaceHub.workspace';

    const CSS = `
      /* ===== tokens ===== */
      .wh-page, .wh-tasks-tab, .wh-embed, .wh-navicon, .wh-toast-layer {
        --wh-bg: var(--dsw-alias-bg-base, #17181b);
        --wh-panel: var(--dsw-alias-bg-layer-1, #1f2025);
        --wh-raised: var(--dsw-alias-bg-layer-2, #25262b);
        --wh-border: var(--dsw-alias-border-l1, #2e3038);
        --wh-text: var(--dsw-alias-label-primary, #ececf1);
        --wh-text2: var(--dsw-alias-label-secondary, #a8a9b4);
        --wh-accent: var(--dsw-alias-brand-primary, #5b7cfa);
        --wh-green: var(--dsw-alias-state-success-primary, #49c58a);
        --wh-amber: var(--dsw-alias-state-warn-primary, #e6b450);
        --wh-red: var(--dsw-alias-state-error-primary, #f0736d);
        --wh-purple: #9b8cff;
        --wh-muted: color-mix(in srgb, var(--wh-text2) 82%, transparent);
        --wh-soft: color-mix(in srgb, var(--wh-text) 5%, transparent);
        --wh-soft2: color-mix(in srgb, var(--wh-text) 8.5%, transparent);
        --wh-line: color-mix(in srgb, var(--wh-border) 72%, transparent);
        --wh-accent-soft: color-mix(in srgb, var(--wh-accent) 14%, transparent);
        --wh-accent-fill: #3f63ea;
        --wh-accent-fill-hover: #3555d2;
        --wh-danger-fill: #d64545;
        --wh-danger-fill-hover: #b73737;
        --wh-green-soft: color-mix(in srgb, var(--wh-green) 13%, transparent);
        --wh-amber-soft: color-mix(in srgb, var(--wh-amber) 14%, transparent);
        --wh-red-soft: color-mix(in srgb, var(--wh-red) 13%, transparent);
        --wh-purple-soft: color-mix(in srgb, var(--wh-purple) 14%, transparent);
        --wh-accent-text: color-mix(in srgb, var(--wh-accent) 72%, var(--wh-text));
        --wh-green-text: color-mix(in srgb, var(--wh-green) 72%, var(--wh-text));
        --wh-amber-text: color-mix(in srgb, var(--wh-amber) 68%, var(--wh-text));
        --wh-red-text: color-mix(in srgb, var(--wh-red) 72%, var(--wh-text));
        --wh-purple-text: color-mix(in srgb, var(--wh-purple) 72%, var(--wh-text));
        --wh-mono: "Cascadia Code", Consolas, "SFMono-Regular", monospace;
      }

      /* ===== base ===== */
      .wh-page { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--wh-bg); color: var(--wh-text); font-family: "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; font-size: 13px; line-height: 1.5; overflow: hidden; }
      .wh-tasks-tab { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; padding: 8px 12px 10px; overflow: hidden; font-family: "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; font-size: 12px; line-height: 1.5; color: var(--wh-text); background: transparent; }
      .wh-page *, .wh-tasks-tab * { box-sizing: border-box; }
      .wh-page button, .wh-tasks-tab button, .wh-page input, .wh-tasks-tab input, .wh-page select, .wh-tasks-tab select, .wh-page textarea, .wh-tasks-tab textarea { font: inherit; color: inherit; }
      .wh-page ::-webkit-scrollbar, .wh-tasks-tab ::-webkit-scrollbar { width: 8px; height: 8px; }
      .wh-page ::-webkit-scrollbar-thumb, .wh-tasks-tab ::-webkit-scrollbar-thumb { background: var(--wh-soft2); border-radius: 4px; }
      .wh-page ::-webkit-scrollbar-track, .wh-tasks-tab ::-webkit-scrollbar-track { background: transparent; }

      /* ===== header ===== */
      .wh-head { display: flex; align-items: center; gap: 8px; padding: 12px 22px 0; flex-shrink: 0; flex-wrap: wrap; row-gap: 8px; }
      .wh-title { font-size: 16px; font-weight: 600; letter-spacing: .2px; white-space: nowrap; margin-right: 2px; }
      .wh-ws { height: 28px; display: inline-flex; align-items: center; gap: 5px; padding: 0 8px; border: 1px solid var(--wh-border); border-radius: 8px; background: var(--wh-panel); color: var(--wh-text2); font-size: 11.5px; max-width: 300px; }
      .wh-ws select { border: none; background: transparent; color: var(--wh-text); outline: none; font-size: 11.5px; max-width: 190px; cursor: pointer; }
      .wh-ws select option, .wh-fselect option, .wh-input option { background: var(--wh-panel); color: var(--wh-text); }
      .wh-fselect { height: 26px; border: 1px solid var(--wh-line); border-radius: 7px; padding: 0 4px; max-width: 160px; background: transparent; color: var(--wh-text); font-size: 10.5px; outline: none; cursor: pointer; }
      .wh-spacer { flex: 1; }
      .wh-search { width: 230px; height: 30px; border: 1px solid var(--wh-border); border-radius: 8px; background: var(--wh-panel); display: flex; align-items: center; gap: 6px; padding: 0 9px; color: var(--wh-muted); }
      .wh-search:focus-within { border-color: color-mix(in srgb, var(--wh-accent) 55%, var(--wh-border)); }
      .wh-search input { flex: 1; min-width: 0; border: none; background: transparent; outline: none; color: var(--wh-text); font-size: 11.5px; height: 26px; }
      .wh-search input::placeholder { color: var(--wh-muted); }
      .wh-inbox-count { min-width: 17px; height: 17px; padding: 0 4px; border-radius: 9px; background: var(--wh-amber); color: #231b08; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }

      /* ===== buttons ===== */
      .wh-btn { height: 30px; padding: 0 11px; border-radius: 8px; border: 1px solid var(--wh-border); background: var(--wh-panel); color: var(--wh-text2); font-size: 11.5px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; cursor: pointer; white-space: nowrap; line-height: 1.2; }
      .wh-btn:hover { color: var(--wh-text); background: var(--wh-soft); }
      .wh-btn.primary { background: var(--wh-accent-fill); border-color: var(--wh-accent-fill); color: #fff; font-weight: 600; }
      .wh-btn.primary:hover { background: var(--wh-accent-fill-hover); color: #fff; }
      .wh-btn.danger { color: var(--wh-red-text); border-color: color-mix(in srgb, var(--wh-red) 35%, var(--wh-border)); }
      .wh-btn.danger:hover { background: var(--wh-red-soft); }
      .wh-btn.danger-solid { background: var(--wh-danger-fill); border-color: var(--wh-danger-fill); color: #fff; font-weight: 600; }
      .wh-btn.danger-solid:hover { background: var(--wh-danger-fill-hover); }
      .wh-btn.ghost { background: transparent; }
      .wh-btn.sm { height: 26px; padding: 0 9px; font-size: 11px; border-radius: 7px; }
      .wh-btn.xs { height: 22px; padding: 0 6px; font-size: 10.5px; border-radius: 6px; }
      .wh-btn:disabled { opacity: .42; cursor: not-allowed; }
      .wh-btn.linklike { border-color: transparent; background: transparent; color: var(--wh-accent-text); padding: 0 4px; height: 22px; font-size: 11px; }
      .wh-btn.linklike:hover { background: transparent; text-decoration: underline; color: var(--wh-accent-text); }
      .wh-x { border: none; background: transparent; color: var(--wh-muted); cursor: pointer; width: 22px; height: 22px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; font-size: 15px; line-height: 1; padding: 0; flex-shrink: 0; }
      .wh-x:hover { background: var(--wh-soft2); color: var(--wh-text); }

      /* ===== tabs ===== */
      .wh-tabs { display: flex; align-items: flex-end; gap: 24px; padding: 0 22px; min-height: 42px; border-bottom: 1px solid var(--wh-line); flex-shrink: 0; margin-top: 8px; }
      .wh-tab { height: 42px; display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--wh-text2); border-bottom: 2px solid transparent; margin-bottom: -1px; cursor: pointer; background: transparent; border-top: none; border-left: none; border-right: none; padding: 0; white-space: nowrap; }
      .wh-tab:hover { color: var(--wh-text); }
      .wh-tab.on { color: var(--wh-text); border-bottom-color: var(--wh-accent); font-weight: 600; }
      .wh-pill { min-width: 17px; height: 17px; padding: 0 4px; border-radius: 9px; background: var(--wh-amber-soft); color: var(--wh-amber-text); font-size: 10px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
      .wh-view-switch { margin-left: auto; align-self: center; display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-panel); margin-bottom: 7px; }
      .wh-view-switch button { height: 26px; padding: 0 10px; border: none; background: transparent; color: var(--wh-text2); font-size: 11px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      .wh-view-switch button.on { background: var(--wh-soft2); color: var(--wh-text); }
      .wh-sync { margin-left: auto; align-self: center; color: var(--wh-muted); font-size: 10.5px; white-space: nowrap; padding-bottom: 2px; margin-bottom: 6px; }
      .wh-sync { max-width: 440px; overflow: hidden; text-overflow: ellipsis; }
      .wh-view-switch + .wh-sync { margin-left: 12px; }
      .wh-sync.err { color: var(--wh-red-text); cursor: pointer; background: transparent; border: none; text-decoration: underline dotted; }

      /* ===== body + panes ===== */
      .wh-body { flex: 1; min-height: 0; display: flex; overflow: hidden; }
      .wh-list-pane { width: 392px; flex-shrink: 0; border-right: 1px solid var(--wh-line); display: flex; flex-direction: column; min-height: 0; min-width: 0; }
      .wh-pane-head { min-height: 46px; display: flex; align-items: center; gap: 7px; padding: 8px 14px 4px 18px; flex-wrap: wrap; }
      .wh-pane-title { font-size: 13px; font-weight: 600; }
      .wh-pane-count { font-size: 11px; color: var(--wh-muted); }
      .wh-seg { margin-left: auto; display: inline-flex; padding: 2px; border-radius: 8px; background: var(--wh-panel); border: 1px solid var(--wh-line); }
      .wh-seg button { height: 24px; padding: 0 9px; border: none; background: transparent; color: var(--wh-text2); border-radius: 6px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap; }
      .wh-seg button.on { background: var(--wh-soft2); color: var(--wh-text); }
      .wh-filters { padding: 2px 14px 6px 18px; display: flex; gap: 5px; flex-wrap: wrap; align-items: center; }
      .wh-filter-chip { height: 24px; padding: 0 8px; border-radius: 999px; border: 1px solid transparent; background: var(--wh-soft); color: var(--wh-text2); font-size: 10.5px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap; }
      .wh-filter-chip:hover { color: var(--wh-text); }
      .wh-filter-chip.on { background: var(--wh-accent-soft); color: var(--wh-accent-text); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-filter-chip .n { color: var(--wh-muted); }
      .wh-filter-chip.on .n { color: var(--wh-accent-text); }
      .wh-filter-row { padding: 0 14px 8px 18px; display: flex; align-items: center; gap: 5px 6px; flex-wrap: wrap; }
      .wh-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 10px 10px 12px; }
      .wh-list-hint { margin: 4px 4px 12px; padding: 8px 10px; border: 1px dashed var(--wh-line); border-radius: 8px; color: var(--wh-muted); font-size: 10.5px; line-height: 1.55; background: var(--wh-soft); }
      .wh-list-hint b { color: var(--wh-text2); font-weight: 500; }
      .wh-list-foot { padding: 6px 14px 8px 18px; border-top: 1px solid var(--wh-line); flex-shrink: 0; }
      .wh-empty { flex: 1; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 7px; color: var(--wh-text2); padding: 28px 20px; text-align: center; min-height: 140px; }
      .wh-empty b { color: var(--wh-text); font-size: 14px; font-weight: 600; }
      .wh-empty span { font-size: 11.5px; color: var(--wh-muted); max-width: 440px; line-height: 1.6; }
      .wh-empty-actions { display: flex; gap: 8px; margin-top: 4px; flex-wrap: wrap; justify-content: center; }

      /* ===== chips / tags / dots ===== */
      .wh-chip { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 7px; border-radius: 6px; background: var(--wh-soft); color: var(--wh-text2); font-size: 10.5px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; flex-shrink: 0; }
      .wh-chip.mono { font-family: var(--wh-mono); font-size: 10px; }
      .wh-chip.accent { background: var(--wh-accent-soft); color: var(--wh-accent-text); }
      .wh-chip.good { background: var(--wh-green-soft); color: var(--wh-green-text); }
      .wh-chip.amber { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-chip.red { background: var(--wh-red-soft); color: var(--wh-red-text); }
      .wh-chip.purple { background: var(--wh-purple-soft); color: var(--wh-purple-text); }
      .wh-chip.btn { border: none; cursor: pointer; font: inherit; font-size: 10.5px; }
      .wh-chip.btn:hover { filter: brightness(1.12); }
      .wh-ttype { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: 4px; font-size: 9.5px; font-weight: 600; white-space: nowrap; flex-shrink: 0; letter-spacing: .1px; }
      .wh-ttype.feature { background: var(--wh-accent-soft); color: var(--wh-accent-text); }
      .wh-ttype.bug { background: var(--wh-red-soft); color: var(--wh-red-text); }
      .wh-ttype.research { background: var(--wh-purple-soft); color: var(--wh-purple-text); }
      .wh-ttype.refactor { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-ttype.docs { background: color-mix(in srgb, #2fb3a0 16%, transparent); color: color-mix(in srgb, #2fb3a0 72%, var(--wh-text)); }
      .wh-ttype.chore { background: var(--wh-soft); color: var(--wh-text2); }
      .wh-prio { font-family: var(--wh-mono); font-size: 9.5px; padding: 1px 5px; border-radius: 4px; background: var(--wh-soft); color: var(--wh-text2); white-space: nowrap; flex-shrink: 0; }
      .wh-prio.p0 { background: var(--wh-red-soft); color: var(--wh-red-text); }
      .wh-prio.p1 { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-prio.p2 { background: var(--wh-accent-soft); color: var(--wh-accent-text); }
      .wh-prio.p3 { background: var(--wh-soft); color: var(--wh-muted); }
      .wh-mod { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 5px; border-radius: 4px; font-size: 9.5px; color: var(--wh-accent-text); background: var(--wh-accent-soft); font-family: var(--wh-mono); white-space: nowrap; max-width: 140px; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; }
      .wh-mod::before { content: "▣"; font-size: 8px; opacity: .8; }
      .wh-status { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; white-space: nowrap; flex-shrink: 0; color: var(--wh-text2); }
      .wh-status.is-run { color: var(--wh-accent-text); }
      .wh-status.is-amber { color: var(--wh-amber-text); }
      .wh-status.is-done { color: var(--wh-green-text); }
      .wh-status.is-red { color: var(--wh-red-text); }
      .wh-status.is-muted { color: var(--wh-muted); }
      .wh-status.is-purple { color: var(--wh-purple-text); }
      .wh-d-title-row .wh-status { height: 22px; padding: 0 8px; border-radius: 6px; font-size: 11px; font-weight: 500; background: var(--wh-soft); }
      .wh-d-title-row .wh-status.is-run { background: var(--wh-accent-soft); }
      .wh-d-title-row .wh-status.is-amber { background: var(--wh-amber-soft); }
      .wh-d-title-row .wh-status.is-done { background: var(--wh-green-soft); }
      .wh-d-title-row .wh-status.is-red { background: var(--wh-red-soft); }
      .wh-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; display: inline-block; background: var(--wh-muted); }
      .wh-dot.run { background: var(--wh-accent); }
      .wh-dot.amber { background: var(--wh-amber); }
      .wh-dot.done { background: var(--wh-green); }
      .wh-dot.red { background: var(--wh-red); }
      .wh-dot.purple { background: var(--wh-purple); }
      .wh-dot.muted { background: var(--wh-muted); }
      .wh-dot.hollow { background: transparent; border: 1px solid var(--wh-amber); }
      .wh-claim-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 6px; border: 1px dashed color-mix(in srgb, var(--wh-amber) 55%, transparent); background: var(--wh-amber-soft); color: var(--wh-amber-text); font-size: 10px; font-weight: 600; white-space: nowrap; flex-shrink: 0; }
      .wh-t-id { font-family: var(--wh-mono); font-size: 9.5px; color: var(--wh-muted); flex-shrink: 0; white-space: nowrap; }
      .wh-mem-id { font-family: var(--wh-mono); font-size: 10px; color: var(--wh-text2); background: var(--wh-soft); border: 1px solid var(--wh-line); padding: 1px 5px; border-radius: 4px; flex-shrink: 0; white-space: nowrap; line-height: 1.4; }
      .wh-req-id { font-family: var(--wh-mono); font-size: 9.5px; color: var(--wh-purple-text); background: var(--wh-purple-soft); padding: 1px 5px; border-radius: 4px; flex-shrink: 0; white-space: nowrap; }
      .wh-caret { width: 14px; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; color: var(--wh-muted); flex-shrink: 0; }
      .wh-muted { color: var(--wh-muted); font-size: 11px; }
      .wh-code, .wh-text code, .wh-quote code, .wh-newlines code, .wh-tcard-body code, .wh-ev-desc code, .wh-mem-text code, .wh-gnode-title code, .wh-d-title code { font-family: var(--wh-mono); font-size: 10.5px; padding: 1px 4px; border-radius: 4px; background: var(--wh-soft2); color: var(--wh-text); }

      /* ===== task list ===== */
      .wh-req-group { margin: 2px 2px 6px; padding: 9px 10px 8px; border-radius: 10px; background: var(--wh-soft); border: 1px solid var(--wh-line); cursor: pointer; }
      .wh-req-group:hover { border-color: var(--wh-border); }
      .wh-req-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .wh-req-title { font-size: 12.5px; font-weight: 600; color: var(--wh-text); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .wh-req-meta { display: flex; align-items: center; gap: 5px; margin-top: 5px; flex-wrap: wrap; font-size: 9.5px; color: var(--wh-muted); }
      .wh-req-segs { display: inline-flex; gap: 3px; align-items: center; margin-left: auto; }
      .wh-req-segs i { display: block; width: 16px; height: 3px; border-radius: 2px; background: var(--wh-soft2); }
      .wh-req-segs i.run { background: var(--wh-accent); }
      .wh-req-segs i.review { background: var(--wh-amber); }
      .wh-req-segs i.done { background: var(--wh-green); }
      .wh-group-sep { display: flex; align-items: center; gap: 8px; margin: 10px 6px 4px; color: var(--wh-muted); font-size: 10px; letter-spacing: .4px; cursor: pointer; user-select: none; }
      .wh-group-line { flex: 1; height: 1px; background: var(--wh-line); }
      .wh-trow { border-radius: 9px; padding: 8px 8px 8px 10px; border: 1px solid transparent; margin: 1px 2px; cursor: pointer; outline: none; }
      .wh-trow.child { margin-left: 8px; }
      .wh-trow:hover { background: var(--wh-soft); }
      .wh-trow:focus-visible { border-color: color-mix(in srgb, var(--wh-accent) 45%, transparent); }
      .wh-trow.selected { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-trow.unclaimed { border: 1px dashed color-mix(in srgb, var(--wh-amber) 32%, transparent); background: color-mix(in srgb, var(--wh-amber) 3%, transparent); }
      .wh-trow.unclaimed.selected { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-trow.archived { opacity: .66; }
      .wh-trow-l1 { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .wh-t-title { font-size: 12px; font-weight: 500; color: var(--wh-text); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .wh-trow.selected .wh-t-title { font-weight: 600; }
      .wh-trow-l2 { display: flex; align-items: center; gap: 5px; margin-top: 5px; flex-wrap: wrap; }
      .wh-trow-sess { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; color: var(--wh-muted); white-space: nowrap; }
      .wh-trow-time { margin-left: auto; font-size: 9.5px; color: var(--wh-muted); white-space: nowrap; }
      .wh-trow-l3 { display: flex; align-items: center; gap: 5px; margin-top: 4px; min-width: 0; font-size: 10px; line-height: 1.45; color: var(--wh-text2); }
      .wh-trow-l3 .wh-flow-step { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-trow-l3 .wh-flow-meta { color: var(--wh-muted); white-space: nowrap; flex-shrink: 0; }
      .wh-flow-badge { display: inline-flex; align-items: center; flex-shrink: 0; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--wh-line); background: var(--wh-soft); font-size: 9.5px; font-weight: 600; line-height: 1.5; white-space: nowrap; }
      .wh-flow-badge.is-run { color: var(--wh-accent-text); border-color: color-mix(in srgb, var(--wh-accent) 38%, transparent); background: var(--wh-accent-soft); }
      .wh-flow-badge.is-amber { color: var(--wh-amber-text); border-color: color-mix(in srgb, var(--wh-amber) 38%, transparent); background: var(--wh-amber-soft); }
      .wh-flow-badge.is-red { color: var(--wh-red-text); border-color: color-mix(in srgb, var(--wh-red) 42%, transparent); background: var(--wh-red-soft); }
      .wh-flow-badge.is-good { color: var(--wh-green-text); border-color: color-mix(in srgb, var(--wh-green) 38%, transparent); background: var(--wh-green-soft); }
      .wh-flow-badge.is-muted { color: var(--wh-muted); }
      .wh-flow-card { margin: 0 22px 10px; padding: 10px 13px; border: 1px solid var(--wh-line); border-radius: 11px; background: var(--wh-panel); flex-shrink: 0; }
      .wh-flow-card.is-stalled { border-color: color-mix(in srgb, var(--wh-red) 40%, transparent); background: color-mix(in srgb, var(--wh-red) 4%, var(--wh-panel)); }
      .wh-flow-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
      .wh-flow-title { font-size: 11.5px; font-weight: 600; color: var(--wh-text); }
      .wh-flow-note { font-size: 10.5px; color: var(--wh-muted); margin-left: auto; }
      .wh-flow-grid { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 4px 10px; font-size: 11px; line-height: 1.55; }
      .wh-flow-k { color: var(--wh-muted); }
      .wh-flow-v { color: var(--wh-text2); min-width: 0; overflow-wrap: anywhere; }
      .wh-flow-stall { margin-top: 7px; padding-top: 6px; border-top: 1px dashed color-mix(in srgb, var(--wh-red) 35%, transparent); font-size: 10.5px; line-height: 1.55; color: var(--wh-red-text); }
      .wh-delivery-box { margin: 0 0 10px; padding: 8px 10px; border: 1px solid var(--wh-line); border-radius: 9px; background: var(--wh-soft); display: flex; flex-direction: column; gap: 5px; }
      .wh-delivery-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; line-height: 1.55; color: var(--wh-text2); }
      .wh-delivery-row b { color: var(--wh-text); font-weight: 600; }

      /* ===== detail panes ===== */
      .wh-detail { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
      .wh-detail-head { display: flex; align-items: flex-start; gap: 12px; padding: 14px 22px 10px; flex-shrink: 0; flex-wrap: wrap; }
      .wh-detail-titlewrap { flex: 1; min-width: 0; }
      .wh-crumbs { font-size: 10.5px; color: var(--wh-muted); margin-bottom: 5px; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-crumbs .wh-sep { color: var(--wh-muted); opacity: .65; }
      .wh-d-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .wh-d-title { font-size: 18px; font-weight: 600; letter-spacing: .1px; line-height: 1.35; word-break: break-word; }
      .wh-d-chips { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-head-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-top: 4px; }
      .wh-banners { padding: 0 22px 8px; display: flex; flex-direction: column; gap: 5px; flex-shrink: 0; }
      .wh-banner { padding: 7px 10px; border: 1px solid var(--wh-line); border-radius: 9px; font-size: 11.5px; line-height: 1.55; color: var(--wh-text2); background: var(--wh-soft); }
      .wh-banner.warn { border-color: color-mix(in srgb, var(--wh-amber) 36%, transparent); background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-banner.red { border-color: color-mix(in srgb, var(--wh-red) 36%, transparent); background: var(--wh-red-soft); color: var(--wh-red-text); }
      .wh-banner.good { border-color: color-mix(in srgb, var(--wh-green) 36%, transparent); background: var(--wh-green-soft); color: var(--wh-green-text); }
      .wh-banner.info { border-color: color-mix(in srgb, var(--wh-accent) 30%, transparent); background: var(--wh-accent-soft); color: var(--wh-accent-text); }
      .wh-banner b { font-weight: 600; }
      .wh-meta-strip { margin: 0 22px 10px; padding: 9px 13px; border: 1px solid var(--wh-line); background: var(--wh-panel); border-radius: 11px; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px 14px; flex-shrink: 0; }
      .wh-kv { min-width: 0; }
      .wh-kv-label { font-size: 10px; color: var(--wh-muted); margin-bottom: 3px; }
      .wh-kv-val { font-size: 11.5px; color: var(--wh-text); display: flex; align-items: center; gap: 5px; flex-wrap: wrap; min-width: 0; word-break: break-word; }
      .wh-kv-val code { font-family: var(--wh-mono); font-size: 10px; padding: 1px 4px; border-radius: 4px; background: var(--wh-soft2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; vertical-align: bottom; }
      .wh-node-track { margin: 0 22px 10px; padding: 8px 13px 9px; border: 1px solid var(--wh-line); background: var(--wh-panel); border-radius: 11px; display: flex; align-items: center; gap: 8px; flex-shrink: 0; overflow-x: auto; }
      .wh-nt-label { flex-shrink: 0; padding-right: 10px; border-right: 1px solid var(--wh-line); margin-right: 2px; }
      .wh-nt-l { font-size: 11px; font-weight: 600; color: var(--wh-text2); white-space: nowrap; }
      .wh-nt-c { font-size: 9.5px; color: var(--wh-muted); font-family: var(--wh-mono); }
      .wh-node { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; flex-shrink: 0; }
      .wh-node-dot { width: 18px; height: 18px; border-radius: 50%; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; font-size: 9.5px; font-weight: 600; border: 1px solid var(--wh-border); background: var(--wh-bg); color: var(--wh-muted); }
      .wh-node.done .wh-node-dot { border-color: color-mix(in srgb, var(--wh-green) 55%, transparent); background: var(--wh-green-soft); color: var(--wh-green-text); }
      .wh-node.active .wh-node-dot { border-color: var(--wh-amber); background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-node-name { font-size: 11.5px; color: var(--wh-text2); }
      .wh-node.done .wh-node-name { color: var(--wh-text); }
      .wh-node.active .wh-node-name { color: var(--wh-amber-text); font-weight: 600; }
      .wh-node.pending .wh-node-name { color: var(--wh-muted); }
      .wh-node-time { font-size: 9.5px; color: var(--wh-muted); }
      .wh-node-sep { flex: 1 1 12px; min-width: 10px; height: 1px; background: var(--wh-line); }
      .wh-detail-cols { flex: 1; min-height: 0; display: flex; flex-wrap: wrap; gap: 8px 20px; padding: 2px 22px 16px; overflow-y: auto; align-content: flex-start; }
      .wh-detail-main { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
      .wh-detail-aside { width: 272px; flex: 0 1 272px; min-width: 220px; display: flex; flex-direction: column; gap: 10px; }
      .wh-sec { min-width: 0; }
      .wh-sec-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
      .wh-sec-title { font-size: 11.5px; font-weight: 600; color: var(--wh-text2); margin: 0 0 6px; letter-spacing: .2px; }
      .wh-sec-head .wh-sec-title { margin-bottom: 0; }
      .wh-sec-head .wh-sec-link { margin-left: auto; }
      .wh-aside-card { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 11px; padding: 10px 12px 11px; min-width: 0; }
      .wh-text { font-size: 12.5px; line-height: 1.65; color: var(--wh-text); margin: 0; white-space: pre-wrap; word-break: break-word; }
      .wh-quote { background: var(--wh-soft); border: 1px solid var(--wh-line); border-radius: 10px; padding: 10px 12px; font-size: 12.5px; color: var(--wh-text); line-height: 1.7; white-space: pre-wrap; word-break: break-word; }
      .wh-bullets { margin: 6px 0 0; padding-left: 18px; font-size: 11.5px; line-height: 1.65; color: var(--wh-text2); display: flex; flex-direction: column; gap: 3px; }
      .wh-detail-foot { flex-shrink: 0; border-top: 1px solid var(--wh-line); background: color-mix(in srgb, var(--wh-bg) 82%, transparent); padding: 9px 22px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .wh-foot-hint { color: var(--wh-muted); font-size: 11px; line-height: 1.5; flex: 1 1 240px; min-width: 0; }
      .wh-foot-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
      .wh-detail.is-narrow .wh-detail-head, .wh-detail.is-narrow .wh-banners { padding-left: 16px; padding-right: 16px; }
      .wh-detail.is-narrow .wh-meta-strip, .wh-detail.is-narrow .wh-node-track { margin-left: 16px; margin-right: 16px; }
      .wh-detail.is-narrow .wh-detail-cols { padding-left: 16px; padding-right: 16px; flex-direction: column; flex-wrap: nowrap; }
      .wh-detail.is-narrow .wh-detail-foot { padding-left: 16px; padding-right: 16px; }
      .wh-detail.is-narrow .wh-detail-aside { width: auto; flex: 0 0 auto; min-width: 0; flex-direction: row; flex-wrap: wrap; }
      .wh-detail.is-narrow .wh-detail-aside > * { flex: 1 1 220px; }
      .wh-detail.is-narrow .wh-detail-main { flex: 0 0 auto; }

      /* ===== checks / results / memory items ===== */
      .wh-check-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
      .wh-check-item { display: flex; gap: 7px; align-items: flex-start; font-size: 12px; color: var(--wh-text); line-height: 1.55; }
      .wh-check-box { width: 15px; height: 15px; border-radius: 4px; border: 1px solid var(--wh-border); background: transparent; flex-shrink: 0; margin-top: 2px; display: inline-flex; align-items: center; justify-content: center; font-size: 9.5px; color: var(--wh-green-text); cursor: pointer; padding: 0; line-height: 1; }
      .wh-check-box.on { border-color: color-mix(in srgb, var(--wh-green) 55%, transparent); background: var(--wh-green-soft); }
      .wh-check-box:disabled { cursor: default; opacity: .7; }
      .wh-check-box.static { cursor: default; }
      .wh-check-text { flex: 1; min-width: 0; word-break: break-word; }
      .wh-check-text.done { color: var(--wh-muted); text-decoration: line-through; }
      .wh-check-add { display: flex; gap: 6px; margin-top: 7px; }
      .wh-check-add .wh-input { height: 28px; font-size: 11.5px; }
      .wh-result-card { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 11px; padding: 11px 13px 12px; }
      .wh-result-summary { margin: 0 0 8px; font-size: 12px; color: var(--wh-text); line-height: 1.65; white-space: pre-wrap; word-break: break-word; }
      .wh-result-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 7px; margin-top: 4px; }
      .wh-result-cell { background: var(--wh-soft); border-radius: 8px; padding: 6px 8px 7px; min-width: 0; }
      .wh-result-cell .wh-kv-label { margin-bottom: 2px; }
      .wh-result-val { font-size: 11.5px; color: var(--wh-text); white-space: pre-wrap; word-break: break-word; line-height: 1.55; }
      .wh-result-stack { display: flex; flex-direction: column; gap: 9px; }
      .wh-result-block { border-top: 1px solid var(--wh-line); padding-top: 8px; }
      .wh-result-block:first-child { border-top: none; padding-top: 0; }
      .wh-result-block h4 { margin: 0 0 4px; font-size: 11.5px; font-weight: 650; color: var(--wh-text); }
      .wh-result-block.risk { background: var(--wh-amber-soft); border: 1px solid color-mix(in srgb, var(--wh-amber) 22%, transparent); border-radius: 9px; padding: 8px 10px; }
      .wh-result-block.risk h4 { color: var(--wh-amber-text); }
      .wh-result-text { font-size: 11.5px; line-height: 1.65; color: var(--wh-text); white-space: pre-wrap; word-break: break-word; }
      .wh-result-points { margin: 0; padding-left: 18px; font-size: 11.5px; line-height: 1.65; color: var(--wh-text); display: flex; flex-direction: column; gap: 3px; }
      .wh-readable-lines { margin: 0; padding-left: 18px; font-size: inherit; line-height: 1.7; color: inherit; display: flex; flex-direction: column; gap: 4px; }
      .wh-readable-lines li { margin: 0; }
      .wh-readable-line { display: block; margin: 0 0 3px; line-height: 1.7; }
      .wh-readable-line:last-child { margin-bottom: 0; }
      .wh-readable-para { margin: 0 0 5px; }
      .wh-readable-para:last-child { margin-bottom: 0; }
      .wh-desc-item-text.wh-readable-sentences { display: flex; flex-direction: column; gap: 3px; }
      .wh-result-summary .wh-readable-lines { padding-left: 18px; }
      .wh-evidence-lines { font-size: 11.5px; line-height: 1.65; color: var(--wh-text); }
      .wh-msgcard-summary .wh-readable-lines { font-size: 12px; line-height: 1.65; color: var(--wh-text); }
      .wh-result-trace { margin-top: 9px; border-top: 1px dashed var(--wh-line); padding-top: 7px; font-size: 10.5px; color: var(--wh-muted); }
      .wh-result-trace summary { cursor: pointer; color: var(--wh-accent-text); }
      .wh-result-trace-grid { display: grid; grid-template-columns: 82px minmax(0, 1fr); gap: 4px 8px; margin-top: 6px; }
      .wh-result-trace-grid dt { color: var(--wh-muted); }
      .wh-result-trace-grid dd { margin: 0; color: var(--wh-text2); overflow-wrap: anywhere; }
      .wh-delivery-nav { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
      .wh-delivery-receipt { margin-bottom: 8px; }
      .wh-delegated-status { min-width: 0; max-width: 100%; flex-shrink: 1; white-space: normal; overflow-wrap: anywhere; }
      .wh-d-title-row .wh-delegated-status { height: auto; min-height: 22px; }
      .wh-delegated-copy { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
      .wh-delegated-detail { margin: 4px 0; font-size: 11px; color: var(--wh-text2); line-height: 1.55; }
      .wh-delivery-history { margin-top: 8px; }
      .wh-delivery-history > summary { cursor: pointer; color: var(--wh-accent-text); }
      .wh-delivery-history-entry { margin-top: 8px; }
      .wh-artifacts { border-top: 1px solid var(--wh-line); margin-top: 9px; padding-top: 8px; }
      .wh-artifact-list { list-style: none; padding: 0; margin: 6px 0; display: grid; gap: 6px; }
      .wh-artifact-item { background: var(--wh-soft); padding: 7px 9px; border-radius: 8px; min-width: 0; overflow-wrap: anywhere; }
      .wh-artifact-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin: 5px 0 0; }
      .wh-artifact-select { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--wh-text); }
      .wh-artifact-preview { color: var(--wh-text); max-height: 280px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.6 var(--wh-mono); }
      .wh-artifact-image { display: block; max-width: 100%; max-height: 280px; object-fit: contain; margin: 6px 0; }
      .wh-artifact-form { margin-top: 8px; }
      .wh-artifact-form .wh-form-grid { margin-top: 6px; }
      .wh-evidence-card { border: 1px solid var(--wh-line); border-radius: 10px; background: var(--wh-panel); padding: 9px 10px; }
      .wh-evidence-card + .wh-evidence-card { margin-top: 7px; }
      .wh-evidence-card.current { border-color: color-mix(in srgb, var(--wh-accent) 28%, var(--wh-line)); background: color-mix(in srgb, var(--wh-accent-soft) 45%, var(--wh-panel)); }
      .wh-evidence-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 5px; }
      .wh-evidence-text { font-size: 11.5px; line-height: 1.65; color: var(--wh-text); white-space: pre-wrap; word-break: break-word; }
      .wh-evidence-meta { margin-top: 5px; font-size: 10.5px; color: var(--wh-muted); line-height: 1.5; }
      .wh-evidence-late { margin-top: 8px; padding: 8px 9px; border: 1px dashed color-mix(in srgb, var(--wh-amber) 35%, var(--wh-line)); border-radius: 9px; background: var(--wh-amber-soft); }
      .wh-evidence-late .wh-evidence-text { color: var(--wh-text); }
      .wh-evidence-history { margin-top: 8px; border-top: 1px dashed var(--wh-line); padding-top: 7px; }
      .wh-evidence-history summary { cursor: pointer; color: var(--wh-text2); font-size: 11px; }
      .wh-evidence-history-item { margin-top: 7px; padding-top: 7px; border-top: 1px dashed var(--wh-line); }
      .wh-msgcard-reminder { margin: 6px 0 0; padding: 6px 8px; border-radius: 7px; background: var(--wh-amber-soft); color: var(--wh-amber-text); font-size: 11px; line-height: 1.5; }
      .wh-mem-group { display: flex; align-items: center; gap: 4px; margin-top: 8px; font-size: 9.5px; color: var(--wh-muted); letter-spacing: .3px; }
      .wh-mem-group:first-of-type { margin-top: 2px; }
      .wh-mem-group.amber { color: var(--wh-amber-text); }
      .wh-mem-group .n { font-family: var(--wh-mono); font-size: 9.5px; opacity: .85; }
      .wh-mem-item { padding: 7px 0; border-top: 1px solid var(--wh-line); min-width: 0; }
      .wh-mem-item:first-of-type { border-top: none; padding-top: 2px; }
      .wh-mem-item.produced { margin: 4px -4px 0; padding: 6px 7px; background: var(--wh-amber-soft); border-radius: 7px; border-top: none; }
      .wh-mem-title { font-size: 11.5px; color: var(--wh-text); line-height: 1.5; font-weight: 500; word-break: break-word; cursor: pointer; }
      .wh-mem-title:hover { color: var(--wh-accent-text); }
      .wh-mem-text { font-size: 11px; color: var(--wh-text2); line-height: 1.5; margin-top: 2px; word-break: break-word; }
      .wh-mem-structured { margin-top: 3px; min-width: 0; }
      .wh-mem-structured .wh-desc { font-size: 11px; line-height: 1.62; color: var(--wh-text2); }
      .wh-mem-structured .wh-desc-heading { margin: 6px 0 2px; font-size: 11px; line-height: 1.5; font-weight: 650; color: var(--wh-text2); }
      .wh-mem-structured .wh-desc-heading:first-child { margin-top: 0; }
      .wh-mem-structured .wh-desc-list { margin-bottom: 4px; }
      .wh-mem-structured.collapsed .wh-mem-structured-body { max-height: 86px; overflow: hidden; -webkit-mask-image: linear-gradient(to bottom, #000 62%, transparent 100%); mask-image: linear-gradient(to bottom, #000 62%, transparent 100%); }
      .wh-mem-expand { display: inline-flex; margin-top: 3px; color: var(--wh-accent-text); }
      .wh-mem-src { font-size: 9.5px; color: var(--wh-muted); margin-top: 3px; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-link-row { display: flex; align-items: center; gap: 6px; padding: 6px 0; border-top: 1px solid var(--wh-line); font-size: 11.5px; color: var(--wh-text); min-width: 0; }
      .wh-link-row:first-of-type { border-top: none; padding-top: 2px; }
      .wh-link-row.clickable { cursor: pointer; }
      .wh-link-row.clickable:hover .wh-link-title { color: var(--wh-accent-text); }
      .wh-link-title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .wh-link-row .wh-link-go { color: var(--wh-accent-text); font-size: 10px; white-space: nowrap; flex-shrink: 0; }
      .wh-art-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 0; border-top: 1px solid var(--wh-line); font-size: 11.5px; color: var(--wh-text2); min-width: 0; }
      .wh-art-row:first-of-type { border-top: none; padding-top: 1px; }
      .wh-art-row > span:first-child { flex-shrink: 0; color: var(--wh-muted); font-size: 10.5px; }
      .wh-art-row > span:last-child { min-width: 0; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wh-text); display: inline-flex; align-items: center; gap: 5px; }
      .wh-act-list { display: flex; flex-direction: column; gap: 6px; }
      .wh-act-item { display: flex; gap: 7px; align-items: flex-start; font-size: 11px; color: var(--wh-text2); line-height: 1.5; }
      .wh-act-item .wh-dot { margin-top: 5px; }
      .wh-act-body { flex: 1; min-width: 0; }
      .wh-act-time { color: var(--wh-muted); font-size: 9.5px; }
      .wh-act-title { color: var(--wh-text); word-break: break-word; }

      /* ===== acceptance guide (task-owned steps) ===== */
      .wh-acc-head-actions { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
      .wh-acc-hint { font-size: 10.5px; color: var(--wh-muted); line-height: 1.55; margin: 0 0 6px; }
      .wh-acc-card { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 11px; padding: 9px 10px 10px; }
      .wh-acc-step { display: grid; grid-template-columns: 20px 20px minmax(0, 1fr); gap: 7px; align-items: flex-start; padding: 8px 9px; border: 1px solid var(--wh-line); border-radius: 9px; background: var(--wh-panel); margin-top: 6px; }
      .wh-acc-step:first-of-type { margin-top: 0; }
      .wh-acc-step.done { background: color-mix(in srgb, var(--wh-green-soft) 55%, var(--wh-panel)); border-color: color-mix(in srgb, var(--wh-green) 24%, var(--wh-line)); }
      .wh-acc-step.readonly { background: var(--wh-soft); cursor: default; }
      .wh-acc-step.readonly.done { background: color-mix(in srgb, var(--wh-green-soft) 55%, var(--wh-panel)); }
      .wh-acc-check { width: 18px; height: 18px; margin-top: 1px; border-radius: 50%; border: 1.5px solid var(--wh-border); background: var(--wh-panel); display: inline-flex; align-items: center; justify-content: center; padding: 0; font-size: 10px; font-weight: 700; color: transparent; cursor: pointer; line-height: 1; flex: none; }
      .wh-acc-check:hover { border-color: var(--wh-green); }
      .wh-acc-check.on { background: var(--wh-green); border-color: var(--wh-green); color: #fff; }
      .wh-acc-check:disabled { cursor: default; opacity: .55; }
      .wh-acc-check:disabled.on, .wh-acc-check.readonly { opacity: 1; cursor: default; }
      .wh-acc-no { font-family: var(--wh-mono); font-size: 10px; color: var(--wh-muted); text-align: right; padding-top: 2px; }
      .wh-acc-main { min-width: 0; }
      .wh-acc-action { font-size: 12px; font-weight: 600; color: var(--wh-text); line-height: 1.55; word-break: break-word; }
      .wh-acc-step.done .wh-acc-action { color: var(--wh-text2); }
      .wh-acc-expect { margin-top: 2px; display: flex; align-items: flex-start; gap: 5px; font-size: 11.5px; line-height: 1.55; color: var(--wh-text2); word-break: break-word; }
      .wh-acc-expect-tag { flex: none; font-size: 9.5px; font-weight: 600; color: var(--wh-green-text); background: var(--wh-green-soft); border-radius: 4px; padding: 1px 5px; margin-top: 2px; white-space: nowrap; }
      .wh-acc-step-note { margin-top: 4px; font-size: 10.5px; line-height: 1.5; color: var(--wh-amber-text); background: var(--wh-amber-soft); border-radius: 6px; padding: 3px 7px; display: inline-block; }
      .wh-acc-note { margin-top: 7px; font-size: 11px; line-height: 1.55; color: var(--wh-text2); background: var(--wh-soft); border: 1px dashed var(--wh-line); border-radius: 8px; padding: 6px 8px; white-space: pre-wrap; word-break: break-word; }
      .wh-acc-empty { border: 1px dashed var(--wh-border); border-radius: 10px; padding: 11px 12px; color: var(--wh-muted); font-size: 11.5px; line-height: 1.6; background: var(--wh-soft); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .wh-acc-lock { font-size: 10.5px; color: var(--wh-muted); display: inline-flex; align-items: center; gap: 4px; }
      .wh-acc-callout { border-radius: 9px; padding: 8px 10px; margin: 8px 0; font-size: 11.5px; line-height: 1.55; color: var(--wh-text); }
      .wh-acc-callout.warn { background: var(--wh-amber-soft); border: 1px solid color-mix(in srgb, var(--wh-amber) 28%, var(--wh-line)); }
      .wh-acc-callout.ok { background: var(--wh-green-soft); border: 1px solid color-mix(in srgb, var(--wh-green) 26%, var(--wh-line)); }
      .wh-acc-callout b { font-weight: 600; }
      .wh-acc-callout.warn b { color: var(--wh-amber-text); }
      .wh-acc-callout.ok b { color: var(--wh-green-text); }
      .wh-acc-callout ul { margin: 4px 0 3px; padding-left: 17px; display: flex; flex-direction: column; gap: 2px; }
      .wh-acc-callout .wnote { color: var(--wh-text2); font-size: 11px; margin-top: 3px; }
      .wh-acc-callout.none { background: var(--wh-soft); border: 1px solid var(--wh-line); color: var(--wh-text2); }
      .wh-acc-aside-num { display: flex; align-items: baseline; gap: 5px; margin: 2px 0 5px; }
      .wh-acc-aside-num b { font-size: 21px; line-height: 1.1; font-weight: 700; color: var(--wh-text); }
      .wh-acc-aside-num span { font-size: 10.5px; color: var(--wh-muted); }
      .wh-acc-bar { height: 5px; border-radius: 99px; background: var(--wh-line); overflow: hidden; margin-bottom: 7px; }
      .wh-acc-bar > i { display: block; height: 100%; border-radius: 99px; background: var(--wh-accent); }
      .wh-acc-bar.ok > i { background: var(--wh-green); }
      .wh-acc-mini { display: inline-flex; align-items: center; gap: 3px; font-size: 10px; color: var(--wh-muted); white-space: nowrap; }
      .wh-acc-mini b { font-weight: 600; color: var(--wh-text2); }
      .wh-acc-mini.ok { color: var(--wh-green-text); }
      .wh-acc-mini.ok b { color: var(--wh-green-text); }
      .wh-acc-edit-intro { background: var(--wh-accent-soft); border: 1px solid color-mix(in srgb, var(--wh-accent) 25%, var(--wh-line)); border-radius: 9px; padding: 7px 9px; font-size: 11px; line-height: 1.55; color: var(--wh-text2); margin: 2px 0 9px; }
      .wh-acc-edit-row { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 7px; border: 1px solid var(--wh-line); background: var(--wh-soft); border-radius: 10px; padding: 8px 9px; margin-bottom: 7px; }
      .wh-acc-edit-no { font-family: var(--wh-mono); font-size: 10px; color: var(--wh-muted); text-align: right; padding-top: 18px; }
      .wh-acc-edit-fields { display: grid; gap: 5px; min-width: 0; }
      .wh-acc-edit-line { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 7px; }
      .wh-acc-edit-field { min-width: 0; }
      .wh-acc-edit-field label { display: block; font-size: 10px; color: var(--wh-muted); margin-bottom: 2px; }
      .wh-acc-edit-field .wh-input { height: 29px; font-size: 11.5px; padding: 0 7px; background: var(--wh-panel); }
      .wh-acc-edit-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 1px; }
      .wh-acc-edit-remove { border: none; background: transparent; color: var(--wh-muted); font-size: 10.5px; padding: 0; cursor: pointer; }
      .wh-acc-edit-remove:hover { color: var(--wh-red-text); }
      .wh-acc-edit-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 7px; flex-wrap: wrap; }
      .wh-acc-add-step { border: 1px dashed var(--wh-border); background: transparent; color: var(--wh-accent-text); font-size: 11px; font-weight: 600; border-radius: 7px; padding: 5px 9px; cursor: pointer; }
      .wh-acc-add-step:hover { background: var(--wh-accent-soft); border-color: var(--wh-accent); }
      .wh-acc-edit-note-label { font-size: 10px; color: var(--wh-muted); }

      /* ===== forms ===== */
      .wh-input { width: 100%; height: 32px; border: 1px solid var(--wh-border); border-radius: 8px; background: var(--wh-bg); color: var(--wh-text); padding: 0 9px; font-size: 12px; outline: none; }
      .wh-input:focus { border-color: color-mix(in srgb, var(--wh-accent) 60%, var(--wh-border)); box-shadow: 0 0 0 2px var(--wh-accent-soft); }
      .wh-textarea { height: auto; min-height: 68px; padding: 7px 9px; line-height: 1.55; resize: vertical; font-family: inherit; display: block; }
      .wh-textarea.mono { font-family: var(--wh-mono); font-size: 11px; }
      .wh-input::placeholder, .wh-textarea::placeholder { color: var(--wh-muted); }
      .wh-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .wh-field-label { font-size: 11px; color: var(--wh-text2); font-weight: 500; }
      .wh-req-star { color: var(--wh-red); font-style: normal; }
      .wh-field-hint { font-size: 10.5px; color: var(--wh-muted); line-height: 1.5; }
      .wh-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .wh-form-grid .span2 { grid-column: 1 / -1; }
      .wh-form-err { margin-top: 8px; padding: 7px 9px; border-radius: 8px; background: var(--wh-red-soft); color: var(--wh-red-text); font-size: 11.5px; line-height: 1.5; }
      .wh-dialog-text { font-size: 12px; color: var(--wh-text2); line-height: 1.65; margin: 0 0 8px; }
      .wh-confirm-body .wh-quote { margin-top: 6px; font-size: 12px; }
      .wh-confirm-body .wh-bullets { margin-top: 7px; }
      .wh-checkline { display: flex; align-items: flex-start; gap: 7px; font-size: 11.5px; color: var(--wh-text); line-height: 1.55; cursor: pointer; }
      .wh-checkline input { margin: 2px 0 0; accent-color: var(--wh-accent); }
      .wh-radio-list { display: flex; flex-direction: column; gap: 5px; max-height: 240px; overflow-y: auto; padding-right: 2px; }
      .wh-radio-row { display: flex; align-items: center; gap: 8px; padding: 7px 9px; border: 1px solid var(--wh-line); border-radius: 8px; cursor: pointer; font-size: 11.5px; line-height: 1.45; background: transparent; text-align: left; width: 100%; }
      .wh-radio-row:hover { background: var(--wh-soft); }
      .wh-radio-row.on { border-color: color-mix(in srgb, var(--wh-accent) 50%, transparent); background: var(--wh-accent-soft); }
      .wh-radio-row .wh-rr-main { flex: 1; min-width: 0; }
      .wh-radio-row .wh-rr-title { color: var(--wh-text); word-break: break-word; }
      .wh-radio-row .wh-rr-sub { color: var(--wh-muted); font-size: 10.5px; margin-top: 2px; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-radio-dot { width: 12px; height: 12px; border-radius: 50%; border: 1px solid var(--wh-border); flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; }
      .wh-radio-row.on .wh-radio-dot { border-color: var(--wh-accent); }
      .wh-radio-row.on .wh-radio-dot::after { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--wh-accent); }
      .wh-form-note { padding: 7px 9px; border-radius: 8px; background: var(--wh-soft); color: var(--wh-text2); font-size: 11px; line-height: 1.55; }
      .wh-form-warning { padding: 8px 10px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--wh-amber) 36%, transparent); background: var(--wh-amber-soft); color: var(--wh-amber-text); font-size: 11px; line-height: 1.6; margin-bottom: 9px; }
      .wh-form-warning b { font-weight: 600; }
      .wh-form-warning-sub { margin-top: 3px; color: var(--wh-text2); }
      .wh-confirm-facts { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 1.65; }
      .wh-confirm-fact b { font-weight: 600; color: var(--wh-text); }
      .wh-form-taglist { display: flex; gap: 5px; flex-wrap: wrap; }
      .wh-delegated-policy { display: grid; gap: 10px; min-width: 0; overflow-wrap: anywhere; }
      .wh-delegated-group { min-width: 0; margin: 0; padding: 6px 8px; border: 1px solid var(--wh-line); border-radius: 8px; }
      .wh-delegated-group > legend { padding: 0 4px; }
      .wh-delegated-options { display: grid; gap: 4px; max-height: 140px; overflow-y: auto; }
      .wh-delegated-policy .wh-checkline span { min-width: 0; }
      .wh-delegated-focus { margin: 0; }
      .wh-delegated-unit { display: grid; gap: 6px; padding: 8px 10px; }
      .wh-delegated-unit summary { cursor: pointer; color: var(--wh-accent-text); }
      .wh-delegated-unit details > :not(summary) { margin-top: 6px; }

      /* ===== modal ===== */
      .wh-modal-mask { position: absolute; inset: 0; z-index: 100; background: rgba(0,0,0,.46); display: flex; align-items: center; justify-content: center; padding: 22px; }
      .wh-modal { width: 520px; max-width: 100%; max-height: 100%; background: var(--wh-panel); color: var(--wh-text); border: 1px solid var(--wh-border); border-radius: 14px; box-shadow: 0 24px 64px rgba(0,0,0,.45); display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
      .wh-modal-head { display: flex; align-items: flex-start; gap: 10px; padding: 13px 14px 10px 18px; border-bottom: 1px solid var(--wh-line); flex-shrink: 0; }
      .wh-modal-titles { flex: 1; min-width: 0; }
      .wh-modal-title { font-size: 14px; font-weight: 600; line-height: 1.4; }
      .wh-modal-sub { font-size: 11px; color: var(--wh-muted); margin-top: 3px; line-height: 1.5; word-break: break-word; }
      .wh-modal-body { padding: 13px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; min-height: 0; flex: 1; }
      .wh-modal-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 10px 18px 13px; border-top: 1px solid var(--wh-line); flex-shrink: 0; flex-wrap: wrap; }
      .wh-foot-left { margin-right: auto; color: var(--wh-muted); font-size: 10.5px; }

      /* ===== toast / inbox ===== */
      .wh-toast-layer { position: fixed; top: 64px; left: 50%; transform: translateX(-50%); z-index: 10000; width: min(760px, calc(100vw - 32px)); display: flex; justify-content: center; pointer-events: none; }
      .wh-toast-layer.hub { top: 112px; }
      .wh-toast { pointer-events: none; display: inline-flex; align-items: center; justify-content: center; max-width: 100%; padding: 10px 14px; border-radius: 12px; background: var(--wh-raised); border: 1px solid var(--wh-border); color: var(--wh-text); font-size: 12.5px; line-height: 1.5; box-shadow: 0 12px 32px rgba(0,0,0,.28); text-align: center; word-break: break-word; white-space: pre-wrap; }
      .wh-toast.err { border-color: color-mix(in srgb, var(--wh-red) 50%, var(--wh-border)); color: var(--wh-red-text); }
      .wh-inbox-mask { position: absolute; inset: 0; z-index: 40; }
      .wh-inbox-returnbar { display: flex; align-items: center; gap: 10px; margin: 6px 22px 0; padding: 5px 10px; border: 1px solid color-mix(in srgb, var(--wh-accent) 32%, var(--wh-border)); border-radius: 8px; background: var(--wh-soft); color: var(--wh-text2); font-size: 11.5px; flex-shrink: 0; }
      .wh-inbox-returnbar .wh-btn { margin-left: auto; }
      .wh-inbox-pop { position: absolute; top: 54px; left: 50%; transform: translateX(-50%); right: auto; width: min(1040px, calc(100% - 44px)); height: min(74vh, 720px); max-height: calc(100% - 76px); z-index: 45; background: var(--wh-panel); border: 1px solid var(--wh-border); border-radius: 12px; box-shadow: 0 18px 48px rgba(0,0,0,.4); display: flex; flex-direction: column; overflow: hidden; }
      .wh-inbox-head { display: flex; align-items: center; gap: 8px; padding: 11px 13px; border-bottom: 1px solid var(--wh-line); flex-shrink: 0; }
      .wh-inbox-head b { font-size: 12.5px; }
      .wh-inbox-tabs { display: flex; align-items: center; gap: 4px; padding: 0 8px; border-bottom: 1px solid var(--wh-line); flex-shrink: 0; }
      .wh-inbox-tab { appearance: none; border: none; background: transparent; color: var(--wh-muted); font: inherit; font-size: 11px; padding: 7px 7px 6px; border-bottom: 2px solid transparent; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
      .wh-inbox-tab:hover { color: var(--wh-text); }
      .wh-inbox-tab.on { color: var(--wh-text); border-bottom-color: var(--wh-accent); font-weight: 600; }
      .wh-inbox-tab-count { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: var(--wh-soft); color: var(--wh-text2); font-size: 9.5px; display: inline-flex; align-items: center; justify-content: center; }
      .wh-inbox-tab-count.unread { background: var(--wh-accent); color: #fff; font-weight: 700; }
      .wh-inbox-body { overflow-y: auto; padding: 6px 8px 10px; }
      .wh-inbox-group { margin-top: 6px; }
      .wh-inbox-group-title { display: flex; align-items: center; gap: 6px; padding: 4px 6px; font-size: 10.5px; color: var(--wh-muted); }
      .wh-inbox-group-title b { color: var(--wh-text2); font-weight: 600; }
      .wh-inbox-item { display: flex; align-items: center; gap: 7px; width: 100%; text-align: left; padding: 7px 8px; border: 1px solid transparent; border-radius: 8px; background: transparent; cursor: pointer; font-size: 11.5px; color: var(--wh-text); line-height: 1.45; }
      .wh-inbox-item:hover { background: var(--wh-soft); border-color: var(--wh-line); }
      .wh-inbox-item-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-inbox-go { color: var(--wh-muted); font-size: 10px; flex-shrink: 0; }
      .wh-inbox-empty { padding: 26px 16px; text-align: center; color: var(--wh-muted); font-size: 11.5px; line-height: 1.6; }
      .wh-inbox-empty b { display: block; color: var(--wh-text); font-size: 13px; margin-bottom: 4px; }
      .wh-inbox-report-bar { display: flex; align-items: center; gap: 6px; padding: 5px 6px 3px; font-size: 10px; color: var(--wh-muted); }
      .wh-inbox-report-group { margin-top: 7px; }
      .wh-inbox-report-group-title { display: flex; align-items: center; gap: 6px; padding: 3px 6px; font-size: 10.5px; color: var(--wh-muted); }
      .wh-inbox-report-group-title b { color: var(--wh-text2); font-weight: 600; }
      .wh-inbox-report { border: 1px solid var(--wh-line); border-radius: 8px; padding: 7px 8px; margin-top: 5px; background: var(--wh-soft); cursor: default; text-align: left; }
      .wh-inbox-report.unread { border-color: color-mix(in srgb, var(--wh-accent) 45%, var(--wh-line)); }
      .wh-inbox-report:hover { background: var(--wh-soft2); }
      .wh-inbox-report.on { border-color: color-mix(in srgb, var(--wh-accent) 70%, var(--wh-border)); box-shadow: inset 2px 0 0 var(--wh-accent); }
      .wh-inbox-report.dismissed { background: transparent; border-style: dashed; }
      .wh-inbox-report-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-inbox-report-title { font-size: 11.5px; font-weight: 600; color: var(--wh-text); line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .wh-inbox-report-summary { margin-top: 3px; font-size: 10.5px; color: var(--wh-text2); line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
      .wh-inbox-report-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 3px; font-size: 9.5px; color: var(--wh-muted); }
      .wh-inbox-history-tag { color: var(--wh-muted); font-size: 9.5px; }
      .wh-inbox-report-actions { display: flex; align-items: center; gap: 5px; margin-top: 5px; flex-wrap: wrap; }
      .wh-inbox-unread-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--wh-accent); flex-shrink: 0; display: inline-block; }
      .wh-inbox-card-main { display: block; width: 100%; padding: 0; margin: 0; border: none; background: transparent; color: inherit; text-align: left; cursor: pointer; border-radius: 5px; }
      .wh-inbox-card-main:focus-visible { outline: 2px solid var(--wh-accent); outline-offset: 2px; }
      .wh-inbox-readstate { font-size: 9.5px; color: var(--wh-muted); }
      .wh-inbox-readstate.unread { color: var(--wh-amber-text); }
      .wh-inbox-mono-tag { font-family: var(--wh-mono); font-size: 9.5px; color: var(--wh-muted); white-space: nowrap; }
      .wh-inbox-split { flex: 1; min-height: 0; display: flex; }
      .wh-inbox-list { width: 330px; flex-shrink: 0; min-height: 0; overflow-y: auto; padding: 6px 8px 10px; border-right: 1px solid var(--wh-line); }
      .wh-inbox-list-head { display: flex; align-items: center; gap: 6px; padding: 5px 6px 3px; font-size: 10px; color: var(--wh-muted); }
      .wh-inbox-detail { flex: 1; min-width: 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
      .wh-inbox-detail-head { flex-shrink: 0; padding: 12px 16px 9px; border-bottom: 1px solid var(--wh-line); background: var(--wh-panel); }
      .wh-inbox-detail-content { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 16px 16px; }
      .wh-inbox-detail-inner { max-width: 720px; }
      .wh-inbox-detail-empty { flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; color: var(--wh-muted); font-size: 11.5px; line-height: 1.7; padding: 24px; }
      .wh-inbox-detail-empty b { color: var(--wh-text); font-size: 13px; }
      .wh-inbox-detail-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-bottom: 6px; color: var(--wh-muted); }
      .wh-inbox-detail-title { margin: 0 0 4px; font-size: 15px; line-height: 1.5; color: var(--wh-text); font-weight: 600; }
      .wh-inbox-detail-meta { font-size: 10.5px; color: var(--wh-muted); margin-bottom: 8px; }
      .wh-inbox-snapshot-note { border: 1px solid color-mix(in srgb, var(--wh-amber) 35%, var(--wh-line)); background: color-mix(in srgb, var(--wh-amber) 8%, var(--wh-panel)); border-radius: 8px; padding: 7px 10px; font-size: 11px; line-height: 1.65; color: var(--wh-text2); margin-bottom: 10px; }
      .wh-inbox-full { border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); padding: 10px 12px; margin-bottom: 0; }
      .wh-inbox-full-heading { margin: 0 0 6px; font-size: 12px; color: var(--wh-text); }
      .wh-inbox-full-body { font-size: 12px; line-height: 1.75; color: var(--wh-text); overflow-wrap: anywhere; }
      .wh-inbox-full-body .wh-desc-heading { font-size: 12px; }
      .wh-inbox-full-body .wh-desc-list { font-size: 12px; }
      .wh-inbox-detail-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .wh-inbox-read-note { font-size: 10.5px; color: var(--wh-muted); }
      .wh-inbox-history { margin-top: 10px; border-top: 1px dashed var(--wh-line); padding-top: 4px; }
      .wh-inbox-history-title { padding-top: 4px; }
      .wh-inbox-history-note { font-size: 10px; }
      .wh-inbox-action-hint { font-size: 10.5px; }
      .wh-inbox-pending-progress { font-size: 11px; line-height: 1.65; color: var(--wh-text2); margin: 0 0 10px; }
      .wh-inbox-no-target { font-size: 11px; }
      .wh-inbox-empty.compact { padding: 12px 8px; text-align: left; }
      .wh-inbox-empty-sub { margin-top: 4px; }
      .wh-inbox-mobile-back { display: none; margin-bottom: 8px; }

      /* ===== board ===== */
      .wh-board-wrap { flex: 1; min-width: 0; min-height: 0; display: flex; }
      .wh-board-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .wh-board { flex: 1; min-width: 0; overflow-x: auto; padding: 12px 14px 14px; display: flex; gap: 10px; align-items: flex-start; min-height: 0; }
      .wh-board-col { flex: 1 0 224px; min-width: 224px; max-width: 330px; background: var(--wh-soft); border: 1px solid var(--wh-line); border-radius: 12px; padding: 8px; display: flex; flex-direction: column; max-height: 100%; min-height: 0; }
      .wh-board-col-head { display: flex; align-items: center; gap: 6px; padding: 2px 3px 8px; flex-shrink: 0; }
      .wh-board-col-title { font-size: 11.5px; font-weight: 600; color: var(--wh-text2); }
      .wh-board-col-count { font-size: 10px; color: var(--wh-muted); margin-left: auto; }
      .wh-board-cards { display: flex; flex-direction: column; gap: 6px; overflow-y: auto; min-height: 30px; padding: 1px; }
      .wh-board-empty { font-size: 10.5px; color: var(--wh-muted); padding: 8px 4px; }
      .wh-bcard { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 10px; padding: 8px 9px; cursor: pointer; display: flex; flex-direction: column; gap: 5px; outline: none; flex-shrink: 0; }
      .wh-bcard:hover { border-color: var(--wh-border); }
      .wh-bcard:focus-visible { border-color: var(--wh-accent); }
      .wh-bcard.selected { border-color: color-mix(in srgb, var(--wh-accent) 55%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--wh-accent) 30%, transparent); }
      .wh-bcard.unclaimed { border-style: dashed; border-color: color-mix(in srgb, var(--wh-amber) 40%, transparent); }
      .wh-bcard.archived { opacity: .66; }
      .wh-bcard-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-bcard-title { font-size: 12px; font-weight: 500; color: var(--wh-text); line-height: 1.45; word-break: break-word; }
      .wh-bcard-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 10px; color: var(--wh-muted); }
      .wh-bcard-flow { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 10px; color: var(--wh-text2); }
      .wh-bcard-flow .wh-flow-step { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-board-wrap > .wh-detail.is-narrow { width: 480px; flex: 0 0 480px; min-width: 340px; border-left: 1px solid var(--wh-line); }

      /* ===== requirements ===== */
      .wh-req-card { margin: 0 2px 5px; padding: 9px 10px; border-radius: 10px; border: 1px solid transparent; cursor: pointer; outline: none; }
      .wh-req-card:hover { background: var(--wh-soft); }
      .wh-req-card:focus-visible { border-color: color-mix(in srgb, var(--wh-accent) 45%, transparent); }
      .wh-req-card.selected { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-req-card.archived { opacity: .68; }
      .wh-req-card-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .wh-req-card-title { font-size: 12px; font-weight: 500; color: var(--wh-text); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .wh-req-card.selected .wh-req-card-title { font-weight: 600; }
      .wh-req-card-meta { display: flex; align-items: center; gap: 5px; margin-top: 6px; flex-wrap: wrap; font-size: 9.5px; color: var(--wh-muted); }
      .wh-mini-bar { height: 3px; border-radius: 2px; background: var(--wh-soft2); margin-top: 7px; overflow: hidden; display: flex; gap: 2px; }
      .wh-mini-bar i { display: block; height: 100%; border-radius: 2px; background: var(--wh-soft2); flex: 1 1 0; min-width: 4px; max-width: 40px; }
      .wh-mini-bar i.run { background: var(--wh-accent); }
      .wh-mini-bar i.review { background: var(--wh-amber); }
      .wh-mini-bar i.done { background: var(--wh-green); }
      .wh-mini-bar i.muted { background: var(--wh-muted); }
      .wh-rel-task { display: flex; align-items: center; gap: 6px; padding: 7px 9px; border: 1px solid var(--wh-line); background: var(--wh-panel); border-radius: 9px; margin-bottom: 6px; min-width: 0; cursor: pointer; }
      .wh-rel-task:hover { border-color: var(--wh-border); }
      .wh-rt-title { font-size: 12px; color: var(--wh-text); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 40px; }
      .wh-rt-owner { font-size: 10px; color: var(--wh-muted); white-space: nowrap; flex-shrink: 0; }
      .wh-rt-actions { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; }
      .wh-req-tasks-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
      .wh-req-tasks-head .wh-sec-title { margin: 0; }

      /* ===== memory list ===== */
      .wh-mem-pane .wh-scroll { padding-top: 0; }
      .wh-mem-group-title { padding: 8px 6px 5px; font-size: 10px; color: var(--wh-muted); letter-spacing: .4px; display: flex; align-items: center; gap: 6px; }
      .wh-mem-group-title .n { color: var(--wh-muted); font-family: var(--wh-mono); font-size: 9.5px; }
      .wh-mem-group-title.amber { color: var(--wh-amber-text); }
      .wh-mem-group-note { margin-left: auto; font-size: 9.5px; opacity: .8; letter-spacing: 0; }
      .wh-mem-card { margin: 0 0 5px; padding: 8px 9px 9px; border-radius: 10px; border: 1px solid transparent; cursor: pointer; outline: none; }
      .wh-mem-card.wh-mem-card-button { display: block; width: 100%; box-sizing: border-box; text-align: left; font: inherit; color: inherit; background: transparent; }
      .wh-mem-card:hover { background: var(--wh-soft); }
      .wh-mem-card:focus-visible { border-color: color-mix(in srgb, var(--wh-accent) 45%, transparent); }
      .wh-mem-card.selected { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-mem-card.candidate { border: 1px dashed color-mix(in srgb, var(--wh-amber) 42%, transparent); background: color-mix(in srgb, var(--wh-amber) 4%, transparent); }
      .wh-mem-card.candidate.selected { background: var(--wh-accent-soft); border: 1px solid color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-mem-card.superseded .wh-mem-card-title, .wh-mem-card.superseded .wh-mem-card-text { color: var(--wh-muted); }
      .wh-mem-card-top { display: flex; align-items: center; gap: 5px; margin-bottom: 4px; }
      .wh-mem-card-top .wh-mem-id { margin-left: auto; }
      .wh-mem-card-title { font-size: 11.5px; font-weight: 500; color: var(--wh-text); line-height: 1.5; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .wh-mem-card-text { font-size: 11px; line-height: 1.5; color: var(--wh-text2); margin-top: 2px; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .wh-mem-card-src { margin-top: 5px; font-size: 9.5px; color: var(--wh-muted); display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-mem-moved { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 4px 4px 8px; padding: 7px 9px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--wh-accent) 30%, transparent); background: var(--wh-accent-soft); color: var(--wh-accent-text); font-size: 11px; line-height: 1.55; }
      .wh-mem-moved-text { flex: 1 1 150px; min-width: 0; word-break: break-word; }
      .wh-mem-flow-banner { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .wh-mem-flow-text { flex: 1 1 220px; min-width: 0; word-break: break-word; }
      .wh-mem-mobile-back { display: none; align-self: flex-start; margin: 10px 14px 0; flex-shrink: 0; }

      /* ===== memory graph ===== */
      .wh-graph-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .wh-graph-toolbar { display: flex; align-items: center; gap: 7px; padding: 8px 16px; border-bottom: 1px solid var(--wh-line); flex-shrink: 0; flex-wrap: wrap; }
      .wh-graph-toolbar .wh-seg { margin-left: 0; }
      .wh-viz-title { font-size: 12.5px; font-weight: 600; }
      .wh-viz-toggle { height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--wh-line); background: transparent; color: var(--wh-text2); font-size: 10.5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      .wh-viz-toggle.on { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); color: var(--wh-accent-text); }
      .wh-viz-btn { height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--wh-line); background: var(--wh-soft); color: var(--wh-text2); font-size: 10.5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      .wh-viz-btn:hover { color: var(--wh-text); }
      .wh-viz-btn:disabled { opacity: .42; cursor: default; }
      .wh-viz-zoom { display: inline-flex; align-items: center; height: 24px; border: 1px solid var(--wh-line); border-radius: 6px; overflow: hidden; background: var(--wh-soft); font-size: 10px; color: var(--wh-text2); }
      .wh-viz-zoom button { border: none; background: transparent; color: var(--wh-text2); height: 22px; width: 24px; cursor: pointer; font-size: 12px; padding: 0; }
      .wh-viz-zoom button:hover { background: var(--wh-soft2); color: var(--wh-text); }
      .wh-viz-zoom span { padding: 0 5px; min-width: 42px; text-align: center; font-family: var(--wh-mono); font-size: 10px; }
      .wh-detail.wh-graph-detail { flex: 0 0 388px; width: 388px; border-left: 1px solid var(--wh-line); }
      .wh-tree-scroll { flex: 1; min-height: 0; overflow: auto; padding: 10px 16px 16px 18px; }
      .wh-tree-root, .wh-tree-group { display: flex; align-items: center; gap: 6px; min-height: 34px; border-radius: 7px; padding: 0 8px; cursor: pointer; font-size: 11.5px; color: var(--wh-text); user-select: none; }
      .wh-tree-root { font-weight: 600; font-size: 12px; min-height: 36px; }
      .wh-tree-root:hover, .wh-tree-group:hover { background: var(--wh-soft); }
      .wh-tree-group { margin-top: 4px; color: var(--wh-text2); font-weight: 500; min-height: 30px; }
      .wh-tree-group-title { flex: 1; min-width: 0; }
      .wh-tree-count { font-size: 9.5px; color: var(--wh-muted); flex-shrink: 0; }
      .wh-tree-children { margin-left: 14px; border-left: 1px solid var(--wh-line); padding-left: 7px; }
      .wh-tree-mem { border-radius: 7px; }
      .wh-tree-mem.selected { background: var(--wh-accent-soft); }
      .wh-tree-row { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 3px 7px; border-radius: 7px; cursor: pointer; font-size: 11.5px; color: var(--wh-text); outline: none; }
      .wh-tree-row:hover { background: var(--wh-soft); }
      .wh-tree-mem.selected .wh-tree-row:hover { background: transparent; }
      .wh-tree-row:focus-visible { box-shadow: inset 0 0 0 1px var(--wh-accent); }
      .wh-caret-btn { width: 18px; height: 20px; border: none; background: transparent; color: var(--wh-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; padding: 0; border-radius: 4px; flex-shrink: 0; }
      .wh-caret-btn:hover { background: var(--wh-soft2); color: var(--wh-text); }
      .wh-tree-id { font-family: var(--wh-mono); font-size: 9px; color: var(--wh-muted); flex-shrink: 0; }
      .wh-tree-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-tree-mem.selected .wh-tree-title { color: var(--wh-accent-text); font-weight: 500; }
      .wh-tree-mem.superseded .wh-tree-title, .wh-tree-mem.superseded .wh-chip { opacity: .66; }
      .wh-tree-meta { flex-shrink: 0; font-size: 9.5px; color: var(--wh-muted); white-space: nowrap; }
      .wh-tree-rels { margin: 0 6px 6px 24px; border-left: 1px solid var(--wh-line); padding-left: 10px; display: flex; flex-direction: column; gap: 1px; }
      .wh-trel { display: flex; align-items: center; gap: 6px; min-height: 27px; font-size: 11px; color: var(--wh-text2); border-radius: 6px; padding: 1px 4px; min-width: 0; }
      .wh-trel.clickable { cursor: pointer; }
      .wh-trel.clickable:hover { background: var(--wh-soft); color: var(--wh-text); }
      .wh-trel-kind { display: inline-flex; align-items: center; height: 17px; padding: 0 5px; border-radius: 4px; font-size: 9px; background: var(--wh-soft); color: var(--wh-text2); flex-shrink: 0; }
      .wh-trel-kind.src { background: var(--wh-green-soft); color: var(--wh-green-text); }
      .wh-trel-kind.cite { background: var(--wh-accent-soft); color: var(--wh-accent-text); }
      .wh-trel-kind.prod { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-trel-kind.super { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-trel-kind.req { background: var(--wh-purple-soft); color: var(--wh-purple-text); }
      .wh-trel-id { font-family: var(--wh-mono); font-size: 9px; color: var(--wh-muted); flex-shrink: 0; }
      .wh-trel-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-trel-open { font-size: 9.5px; color: var(--wh-accent-text); flex-shrink: 0; }
      .wh-trel-empty { font-size: 10.5px; color: var(--wh-muted); padding: 3px 4px; }
      .wh-tree-foot { padding: 10px 8px 0 10px; font-size: 10px; color: var(--wh-muted); line-height: 1.55; }
      .wh-star-stage { flex: 1; min-height: 0; position: relative; display: flex; overflow: hidden; }
      .wh-star-wrap { flex: 1; min-width: 0; min-height: 0; overflow: auto; background-color: var(--wh-bg); background-image: radial-gradient(var(--wh-soft2) 1px, transparent 1px); background-size: 22px 22px; }
      .wh-star-sizer { position: relative; margin: 8px; }
      .wh-star-inner { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
      .wh-gedge { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; }
      .wh-gedge path { fill: none; stroke-width: 1.5; }
      .wh-gedge .e-src { stroke: rgba(73, 197, 138, .62); }
      .wh-gedge .e-cite { stroke: rgba(127, 151, 255, .65); }
      .wh-gedge .e-super { stroke: rgba(230, 180, 80, .75); stroke-dasharray: 5 5; }
      .wh-gnode { position: absolute; width: 214px; height: 86px; border-radius: 11px; background: var(--wh-panel); border: 1px solid var(--wh-border); padding: 7px 9px; box-shadow: 0 8px 22px rgba(0,0,0,.18); display: flex; flex-direction: column; gap: 4px; overflow: hidden; cursor: pointer; outline: none; }
      .wh-gnode:hover { border-color: color-mix(in srgb, var(--wh-accent) 55%, var(--wh-border)); }
      .wh-gnode:focus-visible { box-shadow: 0 0 0 2px var(--wh-accent-soft); }
      .wh-gnode.static { cursor: default; }
      .wh-gnode.center { width: 260px; height: 118px; padding: 10px 12px; cursor: default; background: linear-gradient(180deg, var(--wh-panel), color-mix(in srgb, var(--wh-accent) 10%, var(--wh-panel))); border-color: color-mix(in srgb, var(--wh-accent) 58%, var(--wh-border)); box-shadow: 0 0 0 1px var(--wh-accent-soft), 0 16px 40px rgba(0,0,0,.28); }
      .wh-gnode.center:hover { border-color: color-mix(in srgb, var(--wh-accent) 58%, var(--wh-border)); }
      .wh-gnode.req-node { border-color: color-mix(in srgb, var(--wh-purple) 42%, var(--wh-border)); }
      .wh-gnode.mem-node { border-color: color-mix(in srgb, var(--wh-accent) 38%, var(--wh-border)); }
      .wh-gnode.super-node { border-style: dashed; opacity: .82; }
      .wh-gnode-top { display: flex; align-items: center; gap: 4px; flex-wrap: nowrap; overflow: hidden; flex-shrink: 0; }
      .wh-gnode-id { font-family: var(--wh-mono); font-size: 9px; color: var(--wh-muted); margin-left: auto; flex-shrink: 0; }
      .wh-gnode-title { font-size: 11.5px; line-height: 1.4; color: var(--wh-text); font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
      .wh-gnode.center .wh-gnode-title { font-size: 13px; -webkit-line-clamp: 3; }
      .wh-gnode-meta { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; overflow: hidden; font-size: 9.5px; color: var(--wh-muted); margin-top: auto; white-space: nowrap; }
      .wh-glabel { position: absolute; display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px 0 5px; border-radius: 7px; background: color-mix(in srgb, var(--wh-bg) 88%, transparent); border: 1px solid var(--wh-line); font-size: 10px; color: var(--wh-text2); white-space: nowrap; cursor: pointer; z-index: 2; outline: none; }
      .wh-glabel:hover { color: var(--wh-text); }
      .wh-glabel.amber { border-color: color-mix(in srgb, var(--wh-amber) 34%, transparent); color: var(--wh-amber-text); }
      .wh-glabel-tog { width: 15px; height: 15px; border-radius: 4px; background: var(--wh-soft2); display: inline-flex; align-items: center; justify-content: center; font-size: 10px; color: var(--wh-text2); }
      .wh-glabel.amber .wh-glabel-tog { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-glabel .cnt { color: var(--wh-muted); font-size: 9.5px; }
      .wh-glegend { position: absolute; left: 16px; bottom: 10px; display: flex; align-items: center; gap: 10px; padding: 5px 9px; border: 1px solid var(--wh-line); border-radius: 8px; background: color-mix(in srgb, var(--wh-bg) 88%, transparent); font-size: 9.5px; color: var(--wh-text2); z-index: 3; flex-wrap: wrap; max-width: calc(100% - 32px); pointer-events: none; }
      .wh-lg { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      .wh-ldot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
      .wh-ldot.mem { background: #7f97ff; }
      .wh-ldot.req { background: #a99bff; }
      .wh-ldot.task { background: #49c58a; }
      .wh-ldot.super { background: #e6b450; }
      .wh-lline { width: 14px; height: 0; border-top: 1.5px solid rgba(127,151,255,.8); display: inline-block; }
      .wh-lline.src { border-top-color: rgba(73,197,138,.8); }
      .wh-lline.super { border-top-style: dashed; border-top-color: rgba(230,180,80,.9); }
      .wh-ghint { position: absolute; right: 16px; bottom: 10px; font-size: 9.5px; color: var(--wh-muted); background: color-mix(in srgb, var(--wh-bg) 86%, transparent); padding: 4px 8px; border-radius: 6px; border: 1px solid var(--wh-line); z-index: 3; max-width: 46%; text-align: right; line-height: 1.45; }

      /* ===== history ===== */
      .wh-history-body { flex: 1; min-height: 0; display: flex; gap: 18px; padding: 14px 22px 0; overflow: hidden; }
      .wh-hist-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .wh-hist-aside { width: 262px; flex-shrink: 0; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; padding-bottom: 14px; }
      .wh-hist-facets { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; flex-shrink: 0; }
      .wh-hist-count { margin-left: auto; color: var(--wh-muted); font-size: 10.5px; }
      .wh-hist-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 6px 16px 2px; }
      .wh-tl-day { margin-bottom: 14px; }
      .wh-tl-day-head { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; flex-wrap: wrap; }
      .wh-tl-date { font-size: 12.5px; font-weight: 600; color: var(--wh-text); }
      .wh-tl-day-sub { font-size: 10px; color: var(--wh-muted); }
      .wh-tl-day-stats { margin-left: auto; display: flex; align-items: center; gap: 6px; font-size: 10px; color: var(--wh-muted); flex-wrap: wrap; }
      .wh-ev { display: flex; gap: 8px; position: relative; padding-bottom: 7px; }
      .wh-ev-time { width: 38px; flex-shrink: 0; text-align: right; padding-top: 10px; font-family: var(--wh-mono); font-size: 10px; color: var(--wh-muted); }
      .wh-ev-axis { width: 14px; flex-shrink: 0; position: relative; display: flex; justify-content: center; }
      .wh-ev-axis::before { content: ""; position: absolute; top: 0; bottom: -8px; left: 50%; width: 1px; background: var(--wh-line); }
      .wh-ev:last-child .wh-ev-axis::before { bottom: 14px; }
      .wh-ev-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 13px; position: relative; z-index: 1; background: var(--wh-accent); box-shadow: 0 0 0 3px var(--wh-bg); }
      .wh-ev-dot.req { background: var(--wh-amber); }
      .wh-ev-dot.mem { background: var(--wh-purple); }
      .wh-ev-dot.cleanup { background: var(--wh-muted); }
      .wh-ev-dot.task { background: var(--wh-accent); }
      .wh-ev-card { flex: 1; min-width: 0; background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 10px; padding: 8px 10px 9px; }
      .wh-ev-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .wh-ev-kind { font-size: 9.5px; font-weight: 600; padding: 1px 5px; border-radius: 4px; background: var(--wh-soft); color: var(--wh-text2); flex-shrink: 0; }
      .wh-ev-kind.task { background: var(--wh-accent-soft); color: var(--wh-accent-text); }
      .wh-ev-kind.mem { background: var(--wh-purple-soft); color: var(--wh-purple-text); }
      .wh-ev-kind.req { background: var(--wh-amber-soft); color: var(--wh-amber-text); }
      .wh-ev-kind.cleanup { background: var(--wh-soft); color: var(--wh-text2); }
      .wh-ev-title { font-size: 12px; font-weight: 500; color: var(--wh-text); flex: 1 1 200px; min-width: 0; word-break: break-word; }
      .wh-ev-desc { font-size: 11px; line-height: 1.55; color: var(--wh-text2); margin-top: 3px; word-break: break-word; white-space: pre-wrap; }
      .wh-ev-meta { display: flex; align-items: center; gap: 5px; margin-top: 6px; flex-wrap: wrap; }
      .wh-ev-link { margin-left: auto; font-size: 10px; color: var(--wh-accent-text); background: transparent; border: none; cursor: pointer; padding: 0 2px; white-space: nowrap; }
      .wh-ev-link:hover { text-decoration: underline; }
      .wh-ev.detail .wh-ev-card { background: transparent; }
      .wh-hist-search-form { display: flex; align-items: center; gap: 7px; margin-bottom: 9px; flex-shrink: 0; flex-wrap: wrap; }
      .wh-hist-search-box { flex: 1; min-width: 220px; height: 38px; border: 1px solid var(--wh-border); background: var(--wh-panel); border-radius: 10px; display: flex; align-items: center; gap: 8px; padding: 0 11px; color: var(--wh-muted); }
      .wh-hist-search-box:focus-within { border-color: color-mix(in srgb, var(--wh-accent) 60%, var(--wh-border)); box-shadow: 0 0 0 2px var(--wh-accent-soft); }
      .wh-hist-search-box input { flex: 1; min-width: 0; border: none; background: transparent; outline: none; color: var(--wh-text); font-size: 12px; height: 34px; }
      .wh-hist-search-box input::placeholder { color: var(--wh-muted); }
      .wh-hit-card { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 11px; padding: 10px 12px 11px; margin-bottom: 8px; cursor: pointer; outline: none; }
      .wh-hit-card:hover { border-color: var(--wh-border); }
      .wh-hit-card:focus-visible { border-color: color-mix(in srgb, var(--wh-accent) 55%, transparent); }
      .wh-hit-top { display: flex; align-items: center; gap: 7px; margin-bottom: 5px; flex-wrap: wrap; }
      .wh-hit-title { font-size: 12.5px; font-weight: 500; color: var(--wh-text); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-hit-time { font-size: 10px; color: var(--wh-muted); white-space: nowrap; }
      .wh-hit-snippet { font-size: 11.5px; line-height: 1.65; color: var(--wh-text2); word-break: break-word; white-space: pre-wrap; }
      .wh-hit-snippet mark { background: var(--wh-amber-soft); color: var(--wh-amber-text); border-radius: 3px; padding: 0 2px; }
      .wh-hit-meta { display: flex; align-items: center; gap: 5px; margin-top: 7px; flex-wrap: wrap; }
      .wh-hit-open { margin-left: auto; }
      .wh-hist-note { font-size: 11px; color: var(--wh-muted); line-height: 1.6; margin: 0; }
      .wh-inline-note { display: flex; align-items: center; gap: 7px; font-size: 11px; color: var(--wh-muted); margin: 2px 2px 8px; line-height: 1.5; flex-wrap: wrap; }
      .wh-inline-note .wh-inline-note-main { flex: 1; min-width: 160px; }

      /* ===== right session tab ===== */
      .wh-tab-head { display: flex; align-items: center; gap: 7px; flex-shrink: 0; flex-wrap: wrap; }
      .wh-tab-title { font-size: 13px; font-weight: 600; }
      .wh-tab-count { font-size: 10.5px; color: var(--wh-muted); }
      .wh-tab-head-btn { margin-left: auto; }
      .wh-tab-summary { display: flex; align-items: center; gap: 7px; font-size: 10.5px; color: var(--wh-muted); flex-wrap: wrap; flex-shrink: 0; }
      .wh-tab-summary .wh-linklike { margin-left: auto; }
      .wh-sess { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; white-space: nowrap; color: var(--wh-text2); }
      .wh-tab-req { display: flex; align-items: center; gap: 6px; font-size: 10.5px; color: var(--wh-text2); padding: 6px 8px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); cursor: pointer; flex-shrink: 0; min-width: 0; outline: none; text-align: left; width: 100%; }
      .wh-tab-req:hover { border-color: var(--wh-border); }
      .wh-tab-req:focus-visible { border-color: var(--wh-accent); }
      .wh-tab-req-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wh-text); }
      .wh-tab-req-counts { color: var(--wh-muted); white-space: nowrap; flex-shrink: 0; font-size: 10px; }
      .wh-tab-scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding: 1px 2px 8px 0; }
      .wh-section-label { font-size: 10px; color: var(--wh-muted); letter-spacing: .3px; margin-top: 4px; display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .wh-section-label::after { content: ""; flex: 1; height: 1px; background: var(--wh-line); }
      .wh-claim-row { display: flex; align-items: center; gap: 6px; padding: 6px 7px; border: 1px dashed color-mix(in srgb, var(--wh-amber) 30%, transparent); background: color-mix(in srgb, var(--wh-amber) 3%, transparent); border-radius: 9px; flex-shrink: 0; }
      .wh-claim-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 5px; cursor: pointer; outline: none; border-radius: 5px; }
      .wh-claim-main.wh-claim-with-review { flex-wrap: wrap; }
      .wh-claim-with-review > .wh-delegated-detail { flex-basis: 100%; margin: 0; }
      .wh-claim-main:hover .wh-claim-title { color: var(--wh-accent-text); }
      .wh-claim-main:focus-visible { box-shadow: 0 0 0 1px var(--wh-accent); }
      .wh-claim-title { font-size: 11.5px; color: var(--wh-text); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-claim-row .wh-btn { flex-shrink: 0; }
      .wh-tcard { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 10px; padding: 8px 9px; flex-shrink: 0; min-width: 0; }
      .wh-tcard.pending { border-color: color-mix(in srgb, var(--wh-accent) 42%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--wh-accent) 8%, var(--wh-panel)), var(--wh-panel)); }
      .wh-tcard-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; min-width: 0; }
      .wh-tcard-title { font-size: 12px; font-weight: 500; color: var(--wh-text); flex: 1 1 120px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
      .wh-tcard-title:hover { color: var(--wh-accent-text); }
      .wh-tcard-meta { display: flex; align-items: center; gap: 5px; margin-top: 6px; flex-wrap: wrap; font-size: 10px; color: var(--wh-muted); }
      .wh-tcard-body { margin: 6px 0 0; font-size: 11px; line-height: 1.55; color: var(--wh-text2); white-space: pre-wrap; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .wh-tcard-actions { display: flex; gap: 5px; margin-top: 7px; align-items: center; flex-wrap: wrap; }
      .wh-tcard-actions .wh-spacer { flex: 1; }
      .wh-attached-row { display: flex; align-items: center; gap: 6px; padding: 6px 8px; font-size: 11px; color: var(--wh-text2); border: 1px dashed var(--wh-line); border-radius: 9px; cursor: pointer; flex-shrink: 0; min-width: 0; outline: none; }
      .wh-attached-row:hover { background: var(--wh-soft); }
      .wh-attached-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-tab-foot { margin-top: auto; border-top: 1px solid var(--wh-line); padding-top: 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--wh-muted); font-size: 10px; flex-shrink: 0; flex-wrap: wrap; }
      .wh-tab-note { flex: 1 1 140px; line-height: 1.45; }
      .wh-tab-empty { padding: 16px 8px; text-align: center; color: var(--wh-muted); font-size: 11px; line-height: 1.6; }
      .wh-tab-error { padding: 8px 9px; border-radius: 8px; background: var(--wh-red-soft); color: var(--wh-red-text); font-size: 11px; line-height: 1.5; }
      .wh-tab-loading { padding: 24px 8px; text-align: center; color: var(--wh-muted); font-size: 11.5px; }

      /* ===== requirement acceptance manual ===== */
      .wh-req-subtabs { display: flex; align-items: stretch; gap: 22px; border-bottom: 1px solid var(--wh-line); padding: 0 22px; flex-shrink: 0; }
      .wh-req-subtab { border: none; background: transparent; border-bottom: 2px solid transparent; padding: 8px 0 9px; font-size: 12px; color: var(--wh-muted); cursor: pointer; }
      .wh-req-subtab:hover { color: var(--wh-text); }
      .wh-req-subtab.on { color: var(--wh-text); font-weight: 650; border-bottom-color: var(--wh-text); }
      .wh-acc-manual { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 22px 16px; }
      .wh-manual-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin: 4px 0 10px; }
      .wh-manual-head h3 { margin: 0 0 3px; font-size: 14px; font-weight: 650; color: var(--wh-text); }
      .wh-manual-head p { margin: 0; font-size: 11px; color: var(--wh-muted); line-height: 1.55; }
      .wh-manual-progress { display: flex; align-items: center; gap: 9px; padding-top: 2px; }
      .wh-manual-progress .nums { text-align: right; font-size: 10.5px; color: var(--wh-muted); white-space: nowrap; }
      .wh-manual-progress .nums b { font-size: 16px; font-weight: 700; color: var(--wh-text); letter-spacing: -.2px; }
      .wh-manual-progress .wh-acc-bar { width: 100px; margin: 0; }
      .wh-manual-layout { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; }
      .wh-manual-left { flex: 0 1 320px; min-width: 240px; display: flex; flex-direction: column; gap: 10px; }
      .wh-manual-right { flex: 1 1 360px; min-width: 0; }
      .wh-manual-card { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 11px; padding: 10px 11px; min-width: 0; }
      .wh-manual-guide-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; font-size: 11px; font-weight: 650; color: var(--wh-text); }
      .wh-manual-gtag { font-size: 9.5px; font-weight: 600; color: var(--wh-accent-text); background: var(--wh-accent-soft); border-radius: 4px; padding: 1px 5px; white-space: nowrap; }
      .wh-manual-guide-input { width: 100%; min-height: 92px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--wh-text2); font: inherit; font-size: 11.5px; line-height: 1.65; padding: 4px 5px; margin: 0; resize: vertical; display: block; }
      .wh-manual-guide-input:hover { border-color: var(--wh-line); background: var(--wh-soft); }
      .wh-manual-guide-input:focus { outline: none; border-color: color-mix(in srgb, var(--wh-accent) 55%, var(--wh-border)); background: var(--wh-panel); box-shadow: 0 0 0 2px var(--wh-accent-soft); }
      .wh-manual-guide-input:disabled { opacity: .7; }
      .wh-manual-guide-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; flex-wrap: wrap; }
      .wh-manual-guide-foot .wh-muted { font-size: 10px; line-height: 1.5; }
      .wh-manual-order-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 1px 2px 6px; font-size: 11px; font-weight: 650; color: var(--wh-text); }
      .wh-manual-order-head span { font-size: 10px; font-weight: 500; color: var(--wh-muted); }
      .wh-manual-order-item { display: flex; align-items: flex-start; gap: 8px; padding: 7px 6px; border: 1px solid transparent; border-radius: 9px; cursor: pointer; min-width: 0; }
      .wh-manual-order-item:hover { background: var(--wh-soft); }
      .wh-manual-order-item.on { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 34%, var(--wh-line)); }
      .wh-manual-order-item:focus-visible { outline: 2px solid color-mix(in srgb, var(--wh-accent) 55%, transparent); outline-offset: 1px; }
      .wh-manual-order-no { width: 20px; height: 20px; flex: none; border-radius: 50%; border: 1px solid var(--wh-line); background: var(--wh-panel); color: var(--wh-muted); font-family: var(--wh-mono); font-size: 10px; display: inline-flex; align-items: center; justify-content: center; margin-top: 1px; }
      .wh-manual-order-item.on .wh-manual-order-no { background: var(--wh-accent); border-color: var(--wh-accent); color: #fff; font-weight: 700; }
      .wh-manual-order-main { flex: 1; min-width: 0; }
      .wh-manual-order-title { display: block; font-size: 11.5px; font-weight: 600; color: var(--wh-text); line-height: 1.5; word-break: break-word; }
      .wh-manual-order-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 3px; }
      .wh-manual-order-meta .wh-chip { height: 19px; padding: 0 6px; font-size: 10px; }
      .wh-manual-order-progress { margin-left: auto; font-size: 10px; color: var(--wh-muted); white-space: nowrap; }
      .wh-manual-order-progress.ok { color: var(--wh-green-text); font-weight: 600; }
      .wh-manual-order-moves { display: inline-flex; flex-direction: column; gap: 2px; flex: none; }
      .wh-acc-move { width: 19px; height: 19px; padding: 0; border: 1px solid var(--wh-line); border-radius: 5px; background: var(--wh-panel); color: var(--wh-muted); font-size: 9px; line-height: 1; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .wh-acc-move:hover:not(:disabled) { border-color: var(--wh-border); color: var(--wh-text); }
      .wh-acc-move:disabled { opacity: .35; cursor: default; }
      .wh-manual-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 6px; flex-wrap: wrap; }
      .wh-manual-detail-title { margin: 0 0 5px; font-size: 13px; font-weight: 650; color: var(--wh-text); line-height: 1.5; word-break: break-word; }
      .wh-manual-detail-title .wh-mono { font-family: var(--wh-mono); font-size: 11px; font-weight: 500; color: var(--wh-muted); margin-right: 3px; }
      .wh-manual-detail-chips { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-manual-detail-hint { display: flex; align-items: center; gap: 5px; font-size: 10.5px; line-height: 1.5; color: var(--wh-muted); margin: 6px 0 8px; }
      .wh-manual-detail-note { margin-top: 7px; font-size: 10.5px; line-height: 1.55; color: var(--wh-text2); background: var(--wh-soft); border: 1px solid var(--wh-line); border-radius: 8px; padding: 6px 8px; white-space: pre-wrap; word-break: break-word; }
      .wh-manual-detail-note b { color: var(--wh-amber-text); font-weight: 600; }
      .wh-manual-detail-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 9px; flex-wrap: wrap; }
      .wh-manual-detail-foot .wh-muted { font-size: 10.5px; line-height: 1.5; flex: 1 1 180px; }
      .wh-manual-empty { border: 1px dashed var(--wh-border); border-radius: 11px; padding: 22px 16px; text-align: center; color: var(--wh-muted); font-size: 11.5px; line-height: 1.7; background: var(--wh-panel); }
      @media (max-width: 1120px) {
        .wh-manual-left { flex-basis: 100%; max-width: none; min-width: 0; }
      }

      /* ===== responsive ===== */
      @media (max-width: 1240px) {
        .wh-hist-aside { display: none; }
        .wh-list-pane { width: 356px; }
        .wh-detail.wh-graph-detail { flex-basis: 340px; width: 340px; }
      }
      @media (max-width: 1020px) {
        .wh-head { padding-left: 14px; padding-right: 14px; }
        .wh-tabs { padding-left: 14px; padding-right: 14px; gap: 18px; }
        .wh-search { width: 170px; }
        .wh-list-pane { width: 306px; }
        .wh-detail-head, .wh-banners { padding-left: 14px; padding-right: 14px; }
        .wh-meta-strip, .wh-node-track, .wh-collab-summary { margin-left: 14px; margin-right: 14px; }
        .wh-flow-card { margin-left: 14px; margin-right: 14px; }
        .wh-detail-cols { padding-left: 14px; padding-right: 14px; }
        .wh-detail-foot { padding-left: 14px; padding-right: 14px; }
        .wh-history-body { padding-left: 14px; padding-right: 14px; }
        .wh-detail.wh-graph-detail { flex-basis: 300px; width: 300px; }
        .wh-board-wrap > .wh-detail.is-narrow { width: 370px; flex-basis: 370px; min-width: 300px; }
        .wh-inbox-pop { right: 12px; }
      }
      @media (max-width: 860px) {
        .wh-detail-aside { width: 100%; flex-basis: 100%; flex-direction: row; flex-wrap: wrap; }
        .wh-detail-aside > * { flex: 1 1 200px; }
        .wh-detail.wh-graph-detail { display: none; }
        .wh-mem-body > .wh-list-pane { width: 100%; flex: 1 1 auto; border-right: none; }
        .wh-mem-body > .wh-detail { display: none; }
        .wh-mem-body.mobile-detail > .wh-list-pane { display: none; }
        .wh-mem-body.mobile-detail > .wh-detail { display: flex; flex: 1 1 auto; width: 100%; }
        .wh-mem-mobile-back { display: inline-flex; }
      }
      @media (max-width: 960px) {
        .wh-inbox-pop { top: 8px; left: 8px; right: 8px; width: auto; height: calc(100% - 16px); max-height: none; transform: none; border-radius: 10px; }
        .wh-inbox-split { display: block; overflow: hidden; }
        .wh-inbox-list { width: 100%; height: 100%; border-right: none; }
        .wh-inbox-detail { display: none; width: 100%; height: 100%; }
        .wh-inbox-split.mobile-detail .wh-inbox-list { display: none; }
        .wh-inbox-split.mobile-detail .wh-inbox-detail { display: flex; }
        .wh-inbox-detail-head { padding: 10px 14px 8px; }
        .wh-inbox-detail-content { padding: 10px 14px 14px; }
        .wh-inbox-mobile-back { display: inline-flex; }
        .wh-inbox-returnbar { margin-left: 14px; margin-right: 14px; flex-wrap: wrap; }
      }

      /* ===== conversation / composer embeds ===== */
      .wh-embed { color: var(--wh-text); font-family: "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; font-size: 12px; line-height: 1.5; }
      .wh-embed *, .wh-navicon * { box-sizing: border-box; }
      .wh-embed button { font: inherit; color: inherit; }
      .wh-navicon { position: relative; display: inline-flex; align-items: center; justify-content: center; }
      .wh-navbadge { position: absolute; top: -5px; right: -8px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 7px; background: #c53030; color: #fff; font: 700 9px/14px "Segoe UI", "Microsoft YaHei", sans-serif; text-align: center; box-shadow: 0 0 0 2px var(--dsw-alias-bg-base, #17181b); pointer-events: none; letter-spacing: 0; }

      /* Input-dock status bar: use the same geometry and floating-card tokens as DSH's GoalBar/TodoPanel, so it
         tracks the composer width instead of a fixed pixel width. */
      .wh-reqbar-wrap {
        box-sizing: border-box;
        display: block;
        width: calc(100% - (var(--dsh-composer-side-clearance, 16px) * 2) - (var(--dsh-composer-dock-inset, 8px) * 4));
        max-width: calc(var(--dsh-composer-card-max-width, 912px) - (var(--dsh-composer-dock-inset, 8px) * 4));
        margin: 0 auto;
        padding: 0 0 6px;
      }
      .wh-reqbar {
        position: relative;
        isolation: isolate;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        min-width: 0;
        height: 36px;
        margin: 0 auto;
        padding: 4px 5px 4px 12px;
        border: 0;
        border-radius: var(--dsw-radius-md, 12px);
        background: var(--dsw-specific-menu, var(--wh-panel));
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1, var(--wh-border));
        -webkit-backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        box-shadow: var(--dsw-elevation-panel, 0 1px 2px color-mix(in srgb, var(--wh-text) 8%, transparent), 0 1px 8px color-mix(in srgb, var(--wh-text) 6%, transparent));
        color: var(--dsw-alias-label-primary, var(--wh-text));
        cursor: pointer;
        text-align: left;
        font-family: inherit;
        font-size: 13px;
        line-height: 20px;
        transition: box-shadow .12s;
      }
      .wh-reqbar:focus-visible { outline: 2px solid color-mix(in srgb, var(--wh-accent) 55%, transparent); outline-offset: 2px; }
      .wh-reqbar-glyph { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; flex: none; color: var(--dsw-alias-label-tertiary, var(--wh-muted)); }
      .wh-reqbar-label { flex: none; color: var(--dsw-alias-label-primary, var(--wh-text)); font-size: 13px; font-weight: 500; line-height: 24px; white-space: nowrap; }
      .wh-reqbar-objective { display: flex; align-items: baseline; gap: 6px; flex: 1 1 auto; min-width: 0; overflow: hidden; color: var(--dsw-alias-label-primary-dimmed, var(--wh-text2)); font-size: 13px; line-height: 20px; white-space: nowrap; }
      .wh-reqbar-id { flex: none; font-family: var(--wh-mono); font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary, var(--wh-text2)); }
      .wh-reqbar-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-reqbar-meta { flex: 0 1 auto; min-width: 0; max-width: 38%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary, var(--wh-muted)); font-size: 12px; line-height: 20px; }
      .wh-reqbar-go { display: inline-flex; align-items: center; gap: 3px; flex: none; height: 28px; padding: 0 7px; border-radius: 6px; color: var(--dsw-alias-label-secondary, var(--wh-text2)); font-size: 11.5px; line-height: 1; white-space: nowrap; transition: background .12s, color .12s; }
      .wh-reqbar:hover .wh-reqbar-go { background: var(--dsw-alias-interactive-bg-hover, var(--wh-soft2)); color: var(--dsw-alias-label-primary, var(--wh-text)); }

      .wh-msg-wrap { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 840px; margin: 0 auto 8px; padding: 0 16px; }
      .wh-msgcard { border: 1px solid var(--wh-line); background: var(--wh-panel); border-radius: 12px; padding: 10px 12px 11px; color: var(--wh-text); box-shadow: 0 1px 2px color-mix(in srgb, var(--wh-text) 5%, transparent); }
      .wh-msgcard-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 4px; }
      .wh-msgcard-kicker { font-size: 10px; font-weight: 750; letter-spacing: .06em; color: var(--wh-accent-text); }
      .wh-msgcard-id { font-family: var(--wh-mono); font-size: 11px; color: var(--wh-text2); }
      .wh-msgcard-title { font-size: 13px; font-weight: 650; margin: 1px 0 4px; color: var(--wh-text); }
      .wh-msgcard-summary { font-size: 12px; color: var(--wh-text); white-space: pre-wrap; overflow-wrap: anywhere; }
      .wh-msgcard-details { margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--wh-line); }
      .wh-msgcard-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; }
      .wh-msgcard-cell { min-width: 0; }
      .wh-msgcard-cell .k { font-size: 10px; color: var(--wh-muted); margin-bottom: 1px; }
      .wh-msgcard-cell .v { font-size: 11.5px; color: var(--wh-text); overflow-wrap: anywhere; white-space: pre-wrap; }
      .wh-msgcard-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 9px; }
      .wh-msgcard-confirm { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px; padding: 7px 9px; border-radius: 8px; background: var(--wh-amber-soft); color: var(--wh-text); font-size: 11.5px; }
      .wh-msgcard-confirm .txt { flex: 1; min-width: 140px; }
      .wh-msgcard-error { margin-top: 6px; font-size: 11.5px; color: var(--wh-red-text); }
      @media (max-width: 760px) { .wh-reqbar-meta, .wh-reqbar-go-text { display: none; } }
      @media (max-width: 640px) { .wh-msgcard-grid { grid-template-columns: 1fr; } .wh-msg-wrap { padding: 0 10px; } }

      /* ===== routing advice & history extras ===== */
      .wh-route-box { margin: 0 14px 10px; padding: 9px 11px; border: 1px solid var(--wh-line); border-radius: 10px; background: color-mix(in srgb, var(--wh-accent) 4%, var(--wh-panel)); }
      .wh-route-head { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 11px; font-weight: 650; color: var(--wh-text); }
      .wh-route-head .hint { font-weight: 400; color: var(--wh-muted); font-size: 10.5px; }
      .wh-route-item { display: flex; gap: 6px; align-items: baseline; padding: 2px 0; font-size: 11.5px; line-height: 1.45; }
      .wh-route-item .rec { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--wh-line); margin-top: 5px; }
      .wh-route-item.best .rec { background: var(--wh-accent); box-shadow: 0 0 0 3px var(--wh-accent-soft); }
      .wh-route-item .kind { flex: none; font-weight: 650; color: var(--wh-text); }
      .wh-route-item.best .kind { color: var(--wh-accent-text); }
      .wh-route-item .why { color: var(--wh-text2); font-size: 11px; }
      .wh-route-item .tag-best { flex: none; font-size: 9px; padding: 0 4px; border-radius: 4px; background: var(--wh-accent-soft); color: var(--wh-accent-text); font-weight: 650; }
      .wh-hit-relations { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 6px; padding-top: 6px; border-top: 1px dashed var(--wh-line); }
      .wh-hit-relations .lbl { font-size: 10px; color: var(--wh-muted); margin-right: 1px; }
      .wh-chip.linklike { cursor: pointer; border: 1px solid transparent; }
      .wh-chip.linklike:hover { border-color: var(--wh-border); background: var(--wh-soft2); }
      .wh-hist-search-filters { padding: 0 2px; margin-bottom: 8px; }
      .wh-tree-legend { display: flex; flex-wrap: wrap; gap: 10px; padding: 6px 12px 8px; font-size: 10px; color: var(--wh-text2); align-items: center; border-top: 1px solid var(--wh-line); flex-shrink: 0; }
      .wh-tree-legend .lg { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      .wh-tree-legend .sw { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
      .wh-tree-legend .sw.mem { background: var(--wh-accent); }
      .wh-tree-legend .sw.req { background: var(--wh-purple); }
      .wh-tree-legend .sw.task { background: var(--wh-green); }
      .wh-tree-legend .sw.super { background: var(--wh-muted); }
      .wh-tree-legend .ln { width: 14px; height: 0; border-top: 1.5px solid var(--wh-line); display: inline-block; }
      .wh-tree-legend .ln.super { border-top-style: dashed; }
      .wh-tree-legend .ln.cite { border-top-color: var(--wh-accent); }

      /* ===== v4 workspace manager, session ledger & memory collaboration ===== */
      .wh-wsm-intro { font-size: 11.5px; line-height: 1.65; color: var(--wh-text2); padding: 8px 10px; border: 1px solid var(--wh-line); border-radius: 9px; background: var(--wh-soft); margin-bottom: 10px; }
      .wh-wsm-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 7px; font-size: 11.5px; font-weight: 600; color: var(--wh-text); }
      .wh-wsm-row { border: 1px solid var(--wh-line); border-radius: 10px; padding: 10px 11px; margin-bottom: 8px; background: var(--wh-panel); }
      .wh-wsm-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
      .wh-wsm-main { min-width: 0; flex: 1; }
      .wh-wsm-title { font-size: 12.5px; font-weight: 650; color: var(--wh-text); line-height: 1.5; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .wh-wsm-path { font-family: var(--wh-mono); font-size: 10px; color: var(--wh-muted); font-weight: 400; overflow-wrap: anywhere; }
      .wh-wsm-stats { margin-top: 2px; font-size: 10.5px; color: var(--wh-muted); line-height: 1.5; }
      .wh-wsm-mode { display: inline-flex; gap: 3px; padding: 3px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); flex: none; }
      .wh-wsm-modebtn { border: none; background: transparent; color: var(--wh-text2); border-radius: 6px; padding: 4px 8px; font-size: 10.5px; white-space: nowrap; }
      .wh-wsm-modebtn.on { background: var(--wh-panel); color: var(--wh-text); font-weight: 650; box-shadow: 0 1px 4px color-mix(in srgb, var(--wh-text) 10%, transparent); }
      .wh-wsm-remove { border: none; background: transparent; color: var(--wh-muted); font-size: 10px; padding: 3px 0 0; }
      .wh-wsm-remove:hover { color: var(--wh-red-text); text-decoration: underline; }
      .wh-wsm-empty { padding: 14px; border: 1px dashed var(--wh-line); border-radius: 10px; color: var(--wh-muted); font-size: 11.5px; line-height: 1.65; text-align: center; }
      .wh-wsm-addrow { display: flex; align-items: flex-start; gap: 8px; border: 1px solid var(--wh-line); border-radius: 9px; padding: 8px 9px; margin-bottom: 7px; cursor: pointer; }
      .wh-wsm-addrow:hover { border-color: var(--wh-accent); background: var(--wh-accent-soft); }
      .wh-wsm-addrow input { margin: 5px 0 0; flex: none; }
      .wh-wsm-footnote { margin-top: 8px; font-size: 10.5px; line-height: 1.6; color: var(--wh-muted); }

      .wh-sessions-view { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 22px 28px; }
      .wh-sessions-inner { max-width: 1040px; }
      .wh-sessions-head { margin-bottom: 12px; }
      .wh-sessions-head h2 { margin: 0 0 4px; font-size: 16px; font-weight: 650; color: var(--wh-text); }
      .wh-sessions-head p { margin: 0; max-width: 760px; font-size: 11.5px; line-height: 1.65; color: var(--wh-muted); }
      .wh-session-card { background: var(--wh-panel); border: 1px solid var(--wh-line); border-radius: 11px; padding: 11px 12px; margin-bottom: 9px; }
      .wh-session-top { display: flex; align-items: flex-start; gap: 8px; flex-wrap: wrap; }
      .wh-session-title { font-size: 12.5px; font-weight: 650; color: var(--wh-text); line-height: 1.5; flex: 1; min-width: 150px; }
      .wh-session-excerpt { font-size: 11px; line-height: 1.6; color: var(--wh-text2); margin-top: 3px; overflow-wrap: anywhere; }
      .wh-session-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 5px; font-size: 10px; color: var(--wh-muted); }
      .wh-session-links { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; align-items: center; }
      .wh-session-links-label { font-size: 10px; color: var(--wh-muted); margin-right: 2px; }
      .wh-slink-section { display: flex; flex-direction: column; gap: 4px; margin-top: 7px; min-width: 0; }
      .wh-slink-block { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .wh-slink-list { display: flex; flex-direction: column; gap: 4px; }
      .wh-slink-row { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; padding: 6px 8px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); color: var(--wh-text); text-align: left; cursor: pointer; }
      .wh-slink-row:hover { background: var(--wh-soft2); border-color: var(--wh-border); }
      .wh-slink-row:disabled { opacity: .65; cursor: default; }
      .wh-slink-main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
      .wh-slink-title { font-size: 11.5px; line-height: 1.4; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-slink-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 10px; line-height: 1.35; color: var(--wh-muted); }
      .wh-slink-id { font-family: var(--wh-mono); font-size: 9.5px; }
      .wh-slink-go { flex: none; color: var(--wh-accent-text); font-size: 10px; }
      .wh-slink-toggle { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 8px; border: 1px dashed var(--wh-border); border-radius: 8px; background: transparent; color: var(--wh-text2); font-size: 10.5px; text-align: left; }
      .wh-slink-toggle:hover { background: var(--wh-soft); }
      .wh-slink-toggle-hint { color: var(--wh-muted); font-size: 10px; }
      .wh-slink-chev { margin-left: auto; color: var(--wh-muted); font-size: 10px; }
      .wh-slink-history { display: flex; flex-direction: column; gap: 4px; max-height: 190px; overflow: auto; padding: 5px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); }
      .wh-slink-history .wh-slink-row { background: var(--wh-panel); padding: 5px 7px; }
      .wh-slink-empty { font-size: 10.5px; line-height: 1.5; color: var(--wh-muted); padding: 2px 0; }
      .wh-session-mem { margin-top: 8px; border-top: 1px dashed var(--wh-line); padding-top: 7px; }
      .wh-session-mem .wh-mem-card { background: var(--wh-soft); }
      .wh-session-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }

      /* ===== sessions master-detail (T-51) ===== */
      .wh-sessions-view.wh-sessions-page { flex: 1; min-height: 0; overflow: hidden; padding: 0; display: flex; flex-direction: column; }
      .wh-sessions-master { flex: 1; min-height: 0; display: flex; align-items: stretch; }
      .wh-sessions-list { width: 330px; flex: 0 0 330px; min-width: 0; min-height: 0; display: flex; flex-direction: column; border-right: 1px solid var(--wh-line); background: var(--wh-panel); }
      .wh-sessions-list-head { padding: 12px 12px 8px; flex-shrink: 0; display: flex; flex-direction: column; gap: 6px; }
      .wh-sessions-list-title { font-size: 15px; font-weight: 650; color: var(--wh-text); }
      .wh-sessions-list-hint { font-size: 10.5px; line-height: 1.5; color: var(--wh-muted); }
      .wh-session-search { height: 29px; font-size: 11px; padding: 0 8px; }
      .wh-session-filter { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
      .wh-session-filter-btn { height: 24px; padding: 0 9px; border-radius: 6px; border: 1px solid var(--wh-line); background: var(--wh-soft); color: var(--wh-text2); font-size: 10.5px; cursor: pointer; }
      .wh-session-filter-btn:hover { border-color: var(--wh-border); color: var(--wh-text); }
      .wh-session-filter-btn.on { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 40%, transparent); color: var(--wh-accent-text); font-weight: 600; }
      .wh-session-filter-btn:focus-visible { outline: 2px solid color-mix(in srgb, var(--wh-accent) 55%, transparent); outline-offset: 1px; }
      .wh-session-list-count { font-size: 10px; color: var(--wh-muted); }
      .wh-sessions-list-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 12px; }
      .wh-session-row { display: flex; flex-direction: column; gap: 4px; width: 100%; min-width: 0; padding: 8px 9px; margin: 0 0 4px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--wh-text); text-align: left; font: inherit; cursor: pointer; outline: none; }
      .wh-session-row:hover { background: var(--wh-soft); }
      .wh-session-row:focus-visible { border-color: color-mix(in srgb, var(--wh-accent) 50%, transparent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--wh-accent) 24%, transparent); }
      .wh-session-row.selected { background: var(--wh-accent-soft); border-color: color-mix(in srgb, var(--wh-accent) 36%, transparent); }
      .wh-session-row.archived .wh-session-row-title { color: var(--wh-text2); }
      .wh-session-row-title { font-size: 12px; font-weight: 550; line-height: 1.45; color: var(--wh-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wh-session-row-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 10px; line-height: 1.4; color: var(--wh-muted); }
      .wh-session-row-counts { white-space: nowrap; }
      .wh-session-row-time { white-space: nowrap; }
      .wh-session-empty { padding: 18px 10px; text-align: center; color: var(--wh-muted); font-size: 11px; line-height: 1.65; display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .wh-session-empty-title { font-size: 12px; font-weight: 600; color: var(--wh-text2); }
      .wh-sessions-detail { flex: 1; min-width: 0; min-height: 0; overflow-y: auto; padding: 14px 18px 28px; }
      .wh-session-mobile-back { display: none; margin-bottom: 8px; align-self: flex-start; }
      .wh-session-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
      .wh-session-detail-titlewrap { min-width: 0; flex: 1 1 220px; }
      .wh-session-detail-title { margin: 0 0 5px; font-size: 15px; font-weight: 650; line-height: 1.45; color: var(--wh-text); word-break: break-word; }
      .wh-session-detail-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; color: var(--wh-muted); }
      .wh-session-detail-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .wh-session-detail-note { font-size: 10.5px; line-height: 1.6; color: var(--wh-muted); margin: 2px 0 9px; }
      .wh-session-notice { margin-bottom: 9px; }
      .wh-session-sec { margin-bottom: 14px; }
      .wh-session-sec-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
      .wh-session-sec-title { margin: 0; font-size: 11.5px; font-weight: 600; color: var(--wh-text2); letter-spacing: .2px; }
      .wh-session-sec-hint { font-size: 10px; color: var(--wh-muted); }
      .wh-session-sec-actions { margin-left: auto; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-session-hint { font-size: 10.8px; line-height: 1.6; color: var(--wh-muted); }
      .wh-session-mem-list { display: flex; flex-direction: column; gap: 0; }
      .wh-session-mem-list .wh-mem-card { background: var(--wh-panel); }
      .wh-session-snap { border: 1px solid var(--wh-line); border-radius: 11px; background: var(--wh-panel); padding: 10px 12px; }
      .wh-session-snap-meta { display: flex; align-items: center; gap: 6px 10px; flex-wrap: wrap; font-size: 10.5px; color: var(--wh-muted); margin-bottom: 6px; }
      .wh-session-snap-id { font-family: var(--wh-mono); font-size: 10px; color: var(--wh-accent-text); }
      .wh-session-snap-body { border-top: 1px dashed var(--wh-line); padding-top: 8px; }
      .wh-session-snap-body .wh-sec-title { margin-top: 8px; }
      .wh-session-snap-body .wh-sec-title:first-child { margin-top: 0; }
      .wh-session-snap-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--wh-line); }
      .wh-session-snap-actions .wh-session-hint { flex: 1 1 220px; }
      .wh-session-proposed { font-size: 11px; line-height: 1.55; color: var(--wh-amber-text); font-weight: 550; }
      .wh-session-snap-empty { border: 1px dashed var(--wh-border); border-radius: 11px; padding: 10px 12px; background: var(--wh-soft); display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
      .wh-session-snap-empty-title { font-size: 11.5px; font-weight: 600; color: var(--wh-amber-text); }
      @media (max-width: 860px) {
        .wh-sessions-master > .wh-sessions-list { width: 100%; flex: 1 1 auto; border-right: none; }
        .wh-sessions-master > .wh-sessions-detail { display: none; }
        .wh-sessions-master.mobile-detail > .wh-sessions-list { display: none; }
        .wh-sessions-master.mobile-detail > .wh-sessions-detail { display: block; flex: 1 1 auto; width: 100%; }
        .wh-session-mobile-back { display: inline-flex; }
        .wh-sessions-detail { padding: 12px 14px 24px; }
        .wh-session-sec-actions { margin-left: 0; width: 100%; }
      }

      .wh-v4-block { margin: 9px 0 5px; padding-top: 9px; border-top: 1px dashed var(--wh-line); }
      .wh-v4-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 5px; font-size: 11px; font-weight: 650; color: var(--wh-text); }
      .wh-v4-head .hint { margin-left: auto; font-size: 10px; font-weight: 400; color: var(--wh-muted); }
      .wh-v4-links { display: flex; flex-wrap: wrap; gap: 4px; }
      .wh-mem-card { border: 1px solid var(--wh-line); background: var(--wh-panel); border-radius: 9px; padding: 8px 9px; margin-top: 6px; }
      .wh-mem-title { font-size: 12.5px; line-height: 1.48; font-weight: 650; color: var(--wh-text); overflow-wrap: anywhere; }
      .wh-mem-meta { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: 4px; font-size: 10px; color: var(--wh-muted); }
      .wh-mem-preview { margin-top: 6px; font-size: 11px; line-height: 1.65; color: var(--wh-text2); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .wh-mem-body { margin-top: 6px; overflow-wrap: anywhere; }
      .wh-mem-body .wh-desc { font-size: 11.5px; line-height: 1.68; }
      .wh-mem-body .wh-desc-heading { margin-top: 8px; font-size: 11.5px; }
      .wh-mem-body .wh-desc-heading:first-child { margin-top: 0; }
      .wh-mem-body .wh-desc-list { margin-bottom: 6px; }
      .wh-mem-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: 6px; }
      .wh-mem-actions { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
      .wh-mem-toggle { margin-left: auto; }
      .wh-v4-mem-actions { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: 5px; }
      .wh-v4-field { flex: 1 1 140px; min-width: 0; }
      .wh-v4-note { margin-top: 6px; padding: 7px 8px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); font-size: 10.8px; line-height: 1.6; color: var(--wh-text2); }
      .wh-v4-note b { color: var(--wh-text); }
      .wh-v4-em { color: var(--wh-muted); font-size: 10.5px; line-height: 1.55; }
      .wh-v4-mem-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--wh-muted); flex: none; }
      .wh-v4-mem-dot.exec { background: var(--wh-accent); }
      .wh-v4-mem-dot.collab { background: var(--wh-purple); }
      .wh-v4-fork-bind { margin: 4px 0 7px; padding: 7px 8px; border: 1px dashed var(--wh-line); border-radius: 8px; background: var(--wh-soft); }
      .wh-v4-fork-title { font-size: 10.8px; font-weight: 650; color: var(--wh-amber-text); margin-bottom: 2px; }
      .wh-v4-fork-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 5px; }
      .wh-v4-fork-row select { flex: 1 1 150px; min-width: 0; font-size: 10.5px; height: 26px; padding: 0 5px; }

      /* readability: object references named in prose */
      .wh-refs { margin-top: 9px; padding: 8px 10px; border: 1px solid var(--wh-line); border-radius: 9px; background: var(--wh-soft); }
      .wh-refs-title { font-size: 10.5px; font-weight: 650; color: var(--wh-text2); margin-bottom: 4px; }
      .wh-ref-list { display: flex; flex-direction: column; gap: 3px; }
      .wh-ref-item { display: flex; align-items: baseline; flex-wrap: wrap; gap: 5px 7px; width: 100%; padding: 3px 5px; border: 1px solid transparent; border-radius: 6px; background: transparent; text-align: left; color: var(--wh-text); font-size: 11.5px; line-height: 1.55; }
      .wh-ref-item.btn { cursor: pointer; }
      .wh-ref-item.btn:hover { border-color: var(--wh-border); background: var(--wh-panel); }
      .wh-ref-kind { flex: none; font-size: 10px; color: var(--wh-muted); }
      .wh-ref-id { flex: none; font-family: var(--wh-mono); font-size: 10.5px; color: var(--wh-accent-text); }
      .wh-ref-title { min-width: 0; overflow-wrap: anywhere; }
      .wh-ref-status { flex: none; font-size: 10px; color: var(--wh-text2); }
      .wh-desc { font-size: 12px; line-height: 1.72; color: var(--wh-text); overflow-wrap: anywhere; }
      .wh-desc-heading { margin: 10px 0 3px; font-size: 12.5px; line-height: 1.5; font-weight: 650; color: var(--wh-text); }
      .wh-desc-heading:first-child { margin-top: 0; }
      .wh-desc-para { margin: 0 0 6px; white-space: pre-wrap; }
      .wh-desc-para:last-child { margin-bottom: 0; }
      .wh-desc-verbatim { margin: 0; white-space: pre-wrap; font-family: var(--wh-mono); }
      .wh-desc-literal { white-space: pre-wrap; }
      .wh-desc-list { margin: 0 0 8px; padding: 0; list-style: none; }
      .wh-desc-item { margin: 0; padding: 0; }
      .wh-desc-item + .wh-desc-item { margin-top: 3px; }
      .wh-desc-item-line { display: flex; align-items: flex-start; gap: 5px; }
      .wh-desc-num { flex: none; min-width: 1.5em; color: var(--wh-muted); font-variant-numeric: tabular-nums; font-size: .92em; line-height: inherit; white-space: nowrap; }
      .wh-desc-item-text { flex: 1; min-width: 0; }
      .wh-desc-item > .wh-desc-list { margin: 3px 0 2px .45em; padding-left: 9px; border-left: 1px solid var(--wh-line); }
      .wh-desc-code { padding: 0 3px; border-radius: 4px; background: var(--wh-soft2); font-family: var(--wh-mono); font-size: .92em; }

      /* multi-select batch actions in task lists */
      .wh-bulk-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0 14px 8px 18px; padding: 6px 8px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); font-size: 10.5px; color: var(--wh-text2); }
      .wh-bulk-count { margin-right: auto; color: var(--wh-text); font-weight: 600; }
      .wh-bulk-check { flex: none; width: 13px; height: 13px; margin: 0; accent-color: var(--wh-accent); }
      .wh-bulk-pad { display: inline-block; flex: none; width: 13px; }
      .wh-collab-sec { margin-top: 4px; }
      .wh-collab-people { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 5px; }
      .wh-collab-person { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--wh-line); border-radius: 8px; background: var(--wh-soft); padding: 4px 6px; font-size: 10.5px; color: var(--wh-text2); }
      .wh-collab-person b { color: var(--wh-text); font-weight: 600; }
      .wh-collab-person button { border: none; background: transparent; color: var(--wh-muted); padding: 0 1px; font-size: 12px; line-height: 1; }
      .wh-collab-person button:hover { color: var(--wh-red-text); }
      .wh-collab-notes { margin-top: 7px; }
      .wh-collab-note { border: 1px solid var(--wh-line); border-radius: 8px; padding: 7px 9px; margin-top: 6px; background: var(--wh-panel); }
      .wh-collab-note.pending { border-style: dashed; border-color: color-mix(in srgb, var(--wh-amber) 40%, var(--wh-line)); }
      .wh-collab-note-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-bottom: 2px; font-size: 10px; color: var(--wh-muted); }
      .wh-collab-note-top b { color: var(--wh-text2); font-weight: 600; }
      .wh-collab-note-text { font-size: 11px; line-height: 1.65; color: var(--wh-text); overflow-wrap: anywhere; }
      .wh-collab-add { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
      .wh-collab-add select { height: 26px; border: 1px solid var(--wh-border); border-radius: 7px; background: var(--wh-bg); color: var(--wh-text); font-size: 10.5px; max-width: 190px; }
      .wh-collab-add input { height: 26px; border: 1px solid var(--wh-border); border-radius: 7px; background: var(--wh-bg); color: var(--wh-text); font-size: 10.5px; padding: 0 7px; min-width: 120px; flex: 1 1 140px; }
      .wh-collab-subhead { display: flex; align-items: center; gap: 6px; margin-top: 9px; font-size: 10px; color: var(--wh-muted); }
      .wh-collab-subhead b { color: var(--wh-text2); font-weight: 600; }
      .wh-collab-list { display: flex; flex-direction: column; gap: 5px; margin-top: 5px; }
      .wh-collab-row { border: 1px solid var(--wh-line); border-radius: 8px; padding: 6px 8px; background: var(--wh-soft); font-size: 10.5px; line-height: 1.5; color: var(--wh-text2); min-width: 0; }
      .wh-collab-row.pending { border-style: dashed; border-color: color-mix(in srgb, var(--wh-amber) 40%, var(--wh-line)); }
      .wh-collab-row.history { background: transparent; border-color: transparent; padding: 2px 0; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
      .wh-collab-row-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .wh-collab-row-title { font-size: 11px; font-weight: 600; color: var(--wh-text); min-width: 0; }
      .wh-collab-row-meta { margin-top: 2px; color: var(--wh-muted); overflow-wrap: anywhere; }
      .wh-collab-row-actions { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 5px; }
      .wh-collab-summary { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0 22px 10px; padding: 7px 12px; border: 1px solid var(--wh-line); border-radius: 10px; background: var(--wh-soft); font-size: 10.5px; color: var(--wh-text2); flex-shrink: 0; }
      .wh-collab-summary-title { font-weight: 600; color: var(--wh-text2); }
      .wh-collab-summary-chip { border: 1px solid var(--wh-line); background: var(--wh-panel); color: var(--wh-text2); border-radius: 999px; padding: 3px 8px; font-size: 10.5px; line-height: 1.45; cursor: pointer; text-align: left; }
      .wh-collab-summary-chip:hover { color: var(--wh-text); border-color: color-mix(in srgb, var(--wh-accent) 50%, var(--wh-border)); }
      .wh-collab-summary-chip:focus-visible { outline: 2px solid var(--wh-accent); outline-offset: 2px; }
      .wh-collab-block { min-width: 0; }
      .wh-collab-block:focus-visible { outline: 2px solid var(--wh-accent); outline-offset: 2px; }
      .wh-collab-divider { height: 1px; background: var(--wh-line); margin: 10px 0 2px; }
      .wh-collab-owner { margin-left: auto; color: var(--wh-muted); font-size: 9.5px; }
      .wh-wait-counts { color: var(--wh-text2); }
      .wh-wait-meta { display: flex; flex-wrap: wrap; gap: 2px 10px; margin-top: 3px; color: var(--wh-muted); font-size: 10px; }
      .wh-wait-meta span { overflow-wrap: anywhere; }
      .wh-wait-failed { color: var(--wh-red-text); }
      .wh-wait-card.cancelled { opacity: .78; }
      .wh-collab-perm-hint { font-size: 9.5px; color: var(--wh-muted); }
      .wh-collab-perm-note { margin-top: 4px; font-size: 10px; line-height: 1.55; }
      .wh-invite-block { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
      .wh-queue-block { border: 1px solid var(--wh-line); border-radius: 10px; padding: 7px 8px; margin-bottom: 8px; background: var(--wh-soft); }
      .wh-queue-head { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 11px; color: var(--wh-text2); }
      .wh-queue-head b { font-weight: 600; color: var(--wh-text); }
      .wh-queue-current { margin-top: 5px; font-size: 10.5px; color: var(--wh-text2); line-height: 1.45; overflow-wrap: anywhere; }
      .wh-queue-current[role="button"] { cursor: pointer; }
      .wh-queue-current[role="button"]:hover { color: var(--wh-accent-text); }
      .wh-queue-row { display: flex; align-items: center; gap: 6px; margin-top: 4px; padding: 4px 5px; border-radius: 6px; background: var(--wh-panel); border: 1px solid var(--wh-line); font-size: 10.5px; color: var(--wh-text2); cursor: pointer; min-width: 0; }
      .wh-queue-row:hover { border-color: var(--wh-accent); }
      .wh-queue-pos { width: 16px; height: 16px; border-radius: 8px; background: var(--wh-soft); color: var(--wh-muted); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 9px; }
      .wh-queue-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wh-text); }
      .wh-invite-card { border: 1px solid color-mix(in srgb, var(--wh-amber) 42%, var(--wh-line)); background: var(--wh-amber-soft); border-radius: 10px; padding: 8px 9px; }
      .wh-invite-card-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 10px; color: var(--wh-muted); }
      .wh-invite-card-title { margin-top: 3px; font-size: 12px; font-weight: 600; color: var(--wh-text); line-height: 1.45; overflow-wrap: anywhere; cursor: pointer; }
      .wh-invite-card-title:hover { color: var(--wh-accent-text); }
      .wh-invite-card-reason { margin-top: 3px; font-size: 10.5px; color: var(--wh-text2); overflow-wrap: anywhere; }
      .wh-invite-card-summary { margin-top: 4px; font-size: 10.5px; color: var(--wh-text2); line-height: 1.6; overflow-wrap: anywhere; white-space: pre-wrap; }
      .wh-invite-card-actions { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 6px; }
      .wh-invite-watch { border: 1px solid var(--wh-line); border-radius: 9px; padding: 7px 8px; background: var(--wh-soft); font-size: 10.5px; color: var(--wh-text2); }
    `;

    function installStyles() {
      const style = document.createElement('style');
      style.dataset.workspaceHub = '1';
      style.textContent = CSS;
      document.head.appendChild(style);
      return () => style.remove();
    }

    // ------------------------------------------------------------------
    // Host services / cross-panel navigation (tiny module-level bridge)
    // ------------------------------------------------------------------
    let hostCtx = null;
    const hubNav = { pending: null, listeners: new Set() };

    function hostService(name) {
      try {
        return hostCtx && typeof hostCtx.get === 'function' ? hostCtx.get(name) : null;
      } catch (e) {
        return null;
      }
    }

    function tryOpenPanel() {
      try {
        const layout = hostService('layout');
        if (layout && typeof layout.selectPanel === 'function') {
          layout.selectPanel(PANEL_ID);
          return true;
        }
      } catch (e) { /* ignore */ }
      return false;
    }

    function tryOpenSession(id) {
      if (!id) return false;
      try {
        const svc = hostService('uiWorkspace');
        if (svc && typeof svc.openSession === 'function') {
          const ret = svc.openSession(id);
          if (ret && typeof ret.catch === 'function') ret.catch(() => {});
          return true;
        }
      } catch (e) { /* ignore */ }
      return false;
    }

    function requestHubNav(intent) {
      if (hubNav.listeners.size > 0) {
        for (const listener of Array.from(hubNav.listeners)) {
          try { listener(intent); } catch (e) { /* ignore */ }
        }
      } else {
        hubNav.pending = intent;
      }
    }

    function openTaskSidebar(sessionId) {
      if (!sessionId) return false;
      try {
        const right = hostService('sidebarRight');
        if (right && typeof right.openTabIn === 'function') {
          const ret = right.openTabIn(sessionId, TAB_ID);
          if (ret && typeof ret.catch === 'function') ret.catch(() => {});
          return true;
        }
      } catch (e) { /* ignore */ }
      return false;
    }

    // Shared frame-wide toast bridge. The actual pill is rendered in shell.overlay,
    // so actions from the task page or the session right tab share one position.
    const whToastState = { current: null, listeners: new Set(), timer: null };
    function showWhToast(text, isError, area) {
      const value = String(text || '');
      if (!value) return;
      if (whToastState.timer) {
        clearTimeout(whToastState.timer);
        whToastState.timer = null;
      }
      whToastState.current = { text: value, error: !!isError, area: area === 'hub' ? 'hub' : 'session' };
      for (const listener of Array.from(whToastState.listeners)) {
        try { listener(whToastState.current); } catch (e) { /* ignore */ }
      }
      whToastState.timer = setTimeout(() => {
        whToastState.timer = null;
        whToastState.current = null;
        for (const listener of Array.from(whToastState.listeners)) {
          try { listener(null); } catch (e) { /* ignore */ }
        }
      }, isError ? 4500 : 3000);
    }
    function useWhToast() {
      const [toast, setToast] = React.useState(whToastState.current);
      React.useEffect(() => {
        const listener = (next) => setToast(next);
        whToastState.listeners.add(listener);
        setToast(whToastState.current);
        return () => { whToastState.listeners.delete(listener); };
      }, []);
      return toast;
    }
    function WhToastOverlay() {
      const toast = useWhToast();
      if (!toast) return null;
      return h('div', { className: 'wh-toast-layer ' + toast.area },
        h('div', {
          className: 'wh-toast' + (toast.error ? ' err' : ''),
          role: toast.error ? 'alert' : 'status',
        }, toast.text),
      );
    }

    // Sidebar pending-count badge: the plugin polls inbox counts so the badge is
    // correct even before the task center page has been opened in this launch.
    const hubBadge = { count: 0, listeners: new Set() };
    function setHubBadge(n) {
      const next = Math.max(0, Number(n) || 0);
      if (next === hubBadge.count) return;
      hubBadge.count = next;
      for (const listener of Array.from(hubBadge.listeners)) {
        try { listener(); } catch (e) { /* ignore */ }
      }
    }
    function useHubBadge() {
      const [count, setCount] = React.useState(hubBadge.count);
      React.useEffect(() => {
        const sync = () => setCount(hubBadge.count);
        hubBadge.listeners.add(sync);
        sync();
        return () => { hubBadge.listeners.delete(sync); };
      }, []);
      return count;
    }

    // Session the HubPage was opened from (right-sidebar quick actions only).
    // New tasks/requirements created during that visit remember it as origin.
    let hubOriginSessionId = '';
    let hubOriginSetAt = 0;
    function getHubOriginSessionId() {
      return hubOriginSessionId || '';
    }

    // ------------------------------------------------------------------
    // Constants and label maps
    // ------------------------------------------------------------------
    const TASK_TYPES = {
      feature: { label: '功能', cls: 'feature' },
      bug: { label: '缺陷', cls: 'bug' },
      research: { label: '调研', cls: 'research' },
      refactor: { label: '重构', cls: 'refactor' },
      docs: { label: '文档', cls: 'docs' },
      chore: { label: '杂务', cls: 'chore' },
    };
    const TASK_TYPE_KEYS = Object.keys(TASK_TYPES);
    const TYPE_NODES = {
      feature: '认领 → 实现 → 自检 → 提交 → 验收',
      bug: '认领 → 复现 → 修复 → 回归 → 验收',
      research: '认领 → 调研 → 结论 → 验收',
      refactor: '认领 → 改造 → 回归 → 提交 → 验收',
      docs: '认领 → 处理 → 提交 → 验收',
      chore: '认领 → 处理 → 提交 → 验收',
    };
    const FIXED_NODES = { claim: 1, submit: 1, accept: 1 };
    const TASK_STATUS = {
      unclaimed: { label: '待认领', tone: 'amber', dot: 'hollow' },
      assigned: { label: '已分派·待接取', tone: 'run', dot: 'run' },
      in_progress: { label: '进行中', tone: 'run', dot: 'run' },
      blocked: { label: '阻塞', tone: 'amber', dot: 'amber' },
      review: { label: '待验收', tone: 'amber', dot: 'amber' },
      done: { label: '已完成', tone: 'done', dot: 'done' },
      failed: { label: '失败', tone: 'red', dot: 'red' },
      cancelled: { label: '已取消', tone: 'muted', dot: 'muted' },
    };
    const TASK_STATUS_ORDER = ['unclaimed', 'assigned', 'in_progress', 'blocked', 'review', 'done', 'failed', 'cancelled'];
    const BOARD_COLUMNS = ['unclaimed', 'assigned', 'in_progress', 'blocked', 'review', 'done'];
    const REQ_STATUS = {
      draft: { label: '草案', tone: 'muted' },
      confirmed: { label: '已确认', tone: 'run' },
      active: { label: '进行中', tone: 'run' },
      done: { label: '已完成', tone: 'done' },
      on_hold: { label: '搁置', tone: 'amber' },
      cancelled: { label: '已取消', tone: 'muted' },
    };
    const REQ_STATUS_KEYS = ['draft', 'confirmed', 'active', 'on_hold', 'done', 'cancelled'];
    const MEM_KINDS = { convention: '约定', decision: '决策', architecture: '架构', pitfall: '踩坑', summary: '总结' };
    const MEM_KIND_KEYS = Object.keys(MEM_KINDS);
    const MEMORY_TYPE_HINTS = {
      convention: '约定：按“## 规则 / ## 适用 / ## 例外”分段；每条单独一行并编号，可用 1.1、1.1.1 展开子项。',
      decision: '决策：按“## 决定 / ## 原因 / ## 影响与边界”分段；每个决定、原因或边界单独一行，可用 1.、1.1、1.1.1；不要把多个信息点挤进一条。',
      architecture: '架构：按“## 结构 / ## 约束 / ## 取舍”分段；结构可用 1. 编号与 1.1、1.1.1 子项。',
      pitfall: '踩坑：按“## 现象 / ## 原因 / ## 规避”分段；现象与规避用 1. 编号，原因可展开子项。',
      summary: '总结：需求收口按“## 目标达成情况 / ## 关键决策 / ## 任务 / ## 关联背景 / ## 遗留”组织；目标达成情况保留背景描述、任务目标、完成后的样子，以及可选的“本轮范围”（写本轮实际纳入并交付的能力边界，不含任务流水、测试步骤或长期规划；也可补“不在本轮范围”）。每个决策、任务一个小节，每个信息点单独一行；日常复盘可写“结果 / 关键点 / 遗留”。',
    };
    const MEMORY_TYPE_PLACEHOLDERS = {
      convention: '## 规则\n1. 先写一条明确规则\n   1.1 补充触发条件\n## 适用\n1. 适用范围\n## 例外\n1. 什么情况下不适用',
      decision: '## 决定\n1. AI 识别相关会话后先发邀请\n   1.1 被邀请方判断是否需要协同\n      1.1.1 接受前不展示共享笔记正文\n## 原因\n1. 先确认协作意愿\n## 影响与边界\n1. 待回复时没有共享内容访问权',
      architecture: '## 结构\n1. 核心层负责什么\n   1.1 它与哪一层交互\n## 约束\n1. 必须遵守的限制\n## 取舍\n1. 选择了什么，放弃了什么',
      pitfall: '## 现象\n1. 观察到的问题\n## 原因\n1. 触发它的真实原因\n## 规避\n1. 如何避免再次发生\n   1.1 可执行的检查方式',
      summary: '## 目标达成情况\n目标：……\n\n### 背景描述\n1. ……\n\n### 任务目标\n1. ……\n\n### 本轮范围\n1. 本轮实际纳入并交付的能力或改动项（没有明确范围时省略）\n\n### 不在本轮范围\n1. 本轮明确不包含的内容（可选）\n\n### 完成后的样子\n1. ……\n\n## 关键决策\n### 决策 1：……\n1. 决定：……\n2. 原因：……\n3. 影响与边界：……\n\n## 任务\n### T-xx「任务标题」\n1. ……\n\n## 遗留\n1. ……',
    };
    const MEM_STATUS = {
      candidate: { label: '待确认', tone: 'amber' },
      active: { label: '生效中', tone: 'done' },
      superseded: { label: '已替代', tone: 'muted' },
      archived: { label: '已归档', tone: 'muted' },
    };
    const SESSION_MEM_KINDS = { finding: '发现', decision: '决策', todo: '待办', question: '存疑', note: '笔记', summary: '摘要' };
    const SESSION_MEM_KIND_KEYS = Object.keys(SESSION_MEM_KINDS);
    const SESSION_MEMORY_HINTS = {
      finding: '发现：先写结论或事实，再写依据和对当前工作的影响。',
      decision: '决策：写清决定了什么、为什么这样决定、会影响哪些后续工作。',
      todo: '待办：写清要做什么、在什么条件下做、下一步具体动作。',
      question: '存疑：写清待确认的问题、已经知道的事实、需要谁或什么信息来决定。',
      note: '笔记：写 1–3 个重点，每条单独一行；不要把许多事实挤成一段。',
      summary: '摘要：按“本轮概要 / 关键点 / 下一步”写；任务提交时自动生成，也可在面板手动生成。',
    };
    const DESCRIPTION_HINT = '写给没看过前文的人：为什么做、要解决什么、做完是什么样；多要点用“任务目标 / 背景描述 / 功能描述”等小节标题和 1. 2. 3. 编号列表，每个要点单独一行。提到编号时带上标题或说明。';
    const SESSION_LINK_REL = {
      reference: { label: '只读引用', tone: '' },
      created: { label: '新建', tone: 'accent' },
      executing: { label: '执行中', tone: 'accent' },
      collaborator: { label: '协作者', tone: 'purple' },
      inherited: { label: '只读继承', tone: 'amber' },
    };
    const TASK_ENDED_STATUS = { done: 1, cancelled: 1, failed: 1 };
    function sessionLinkDisplay(link, target) {
      if (link && link.relation === 'executing' && link.targetType === 'task' && target
        && (target.archivedAt || TASK_ENDED_STATUS[target.status])) {
        return { label: '曾任执行者', tone: 'muted', ended: true };
      }
      return Object.assign({ ended: false }, (SESSION_LINK_REL[link && link.relation] || { label: link && link.relation, tone: '' }));
    }
    function sessionLinkHistory(link, target) {
      if (!target) return true;
      if (target.archivedAt) return true;
      if (link && link.targetType === 'requirement') return target.status === 'done' || target.status === 'cancelled';
      return !!TASK_ENDED_STATUS[target.status];
    }
    const COLLAB_INVITE_STATUS = {
      pending: { label: '待回复', tone: 'amber' },
      accepted: { label: '已协同', tone: 'purple' },
      declined: { label: '已拒绝', tone: 'muted' },
      withdrawn: { label: '已撤回', tone: 'muted' },
      left: { label: '已退出', tone: 'muted' },
      removed: { label: '已移出', tone: 'muted' },
    };
    const COLLAB_WATCH_STATUS = {
      watching: { label: '待协同', tone: 'amber' },
      invited: { label: '已发邀请', tone: 'purple' },
      accepted: { label: '已协同', tone: 'purple' },
      declined: { label: '已拒绝', tone: 'muted' },
      cancelled: { label: '已取消', tone: 'muted' },
      direct: { label: '直接加入', tone: 'purple' },
      left: { label: '已退出', tone: 'muted' },
      removed: { label: '已移出', tone: 'muted' },
    };
    const TASK_NOTE_VIS = {
      visible: { label: '可见', tone: 'good' },
      pending: { label: '待确认', tone: 'amber' },
      confirmed: { label: '已确认', tone: 'good' },
      hidden: { label: '不共享', tone: 'muted' },
    };
    const TASK_NOTE_SRC = {
      ai: 'AI 主动',
      collaborator: '协作者补充',
      'shared-memory': '共享私有记忆',
      'submit-fallback': '提交兜底',
      user: '用户补充',
      'collaborator-report': '协作者回传',
      'manual-transcription': '人工转录',
    };
    function taskNoteVisibility(note) {
      const value = note && note.visibility;
      return Object.prototype.hasOwnProperty.call(TASK_NOTE_VIS, value) ? value : 'visible';
    }
    function taskNoteSource(note) {
      if (note && Object.prototype.hasOwnProperty.call(TASK_NOTE_SRC, note.source)) return note.source;
      if (note && note.fromSessionMemoryId) return 'shared-memory';
      if (note && note.authorRole === 'collaborator') return 'collaborator';
      if (note && note.authorRole === 'user') return 'user';
      return 'ai';
    }
    function taskPendingInvites(task) {
      return asArray(task && task.collaborationInvites).filter((invite) => invite.status === 'pending');
    }
    function collaborationInviteHistory(task) {
      return asArray(task && task.collaborationInvites)
        .filter((invite) => invite && invite.status !== 'pending')
        .slice()
        .sort((a, b) => String(b.respondedAt || b.invitedAt || '').localeCompare(String(a.respondedAt || a.invitedAt || '')));
    }
    function taskWatchingWatches(task) {
      return asArray(task && task.collaborationWatches).filter((watch) => watch.status === 'watching');
    }
    function collaborationPendingForSession(state, sessionId) {
      const out = [];
      for (const task of asArray(state && state.tasks)) {
        if (!task || task.archivedAt) continue;
        for (const invite of asArray(task.collaborationInvites)) {
          if (invite.sessionId === sessionId && invite.status === 'pending') out.push({ task, invite });
        }
      }
      return out.sort((a, b) => String(b.invite.invitedAt || '').localeCompare(String(a.invite.invitedAt || '')));
    }
    function collaborationWatchingForSession(state, sessionId) {
      const out = [];
      for (const task of asArray(state && state.tasks)) {
        if (!task || task.archivedAt) continue;
        for (const watch of asArray(task.collaborationWatches)) {
          if (watch.sessionId === sessionId && watch.status === 'watching') out.push({ task, watch });
        }
      }
      return out.sort((a, b) => String(b.watch.createdAt || '').localeCompare(String(a.watch.createdAt || '')));
    }
    const COLLAB_WAIT_STATUS = {
      waiting: { label: '等待中', tone: 'amber' },
      satisfied: { label: '待投递', tone: 'amber' },
      woken: { label: '已投递唤醒', tone: 'purple' },
      cancelled: { label: '已取消', tone: undefined },
    };
    function taskProgressSignals(task) {
      return asArray(task && task.collaborationSignals);
    }
    function taskCollabWaits(task) {
      return asArray(task && task.collaborationWaits);
    }
    function taskFlowInfo(task) {
      return task && task.progress && typeof task.progress === 'object' ? task.progress : null;
    }
    const TASK_FLOW_WAIT_LABELS = { collaborator: '协作者', user: '用户', external: '外部' };
    const TASK_FLOW_SOURCE_LABELS = { wait: '协作等待', block: '阻塞', submit: '提交' };
    function taskFlowTone(progress) {
      const key = progress && progress.state;
      if (key === 'in_progress') return 'run';
      if (['possibly_stalled', 'blocked', 'failed'].includes(key)) return 'red';
      if (['waiting_collaborator', 'waiting_user', 'waiting_external', 'review'].includes(key)) return 'amber';
      if (key === 'done') return 'good';
      if (key === 'unclaimed' || key === 'assigned' || key === 'cancelled') return 'muted';
      return 'muted';
    }
    function taskFlowNextText(progress) {
      if (!progress) return '';
      const next = progress.nextStep;
      if (next && next.text) return next.text;
      if (progress.waiting && progress.waiting.detail) return progress.waiting.detail;
      if (progress.stalled) return asArray(progress.stalledReasons).map((r) => r && r.label).filter(Boolean).join('；') || '未记录下一步';
      return '未记录下一步';
    }
    function taskFlowBadgeNode(progress, extraClass) {
      if (!progress) return null;
      return h('span', { className: 'wh-flow-badge is-' + taskFlowTone(progress) + (extraClass ? ' ' + extraClass : '') }, progress.stateLabel || progress.state || '状态未知');
    }
    function taskFlowIdleText(progress) {
      if (!progress) return '';
      const last = progress.lastProgressAt ? fmtDateTime(progress.lastProgressAt) : '未知';
      if (progress.idleMs !== null && progress.idleMs !== undefined && progress.idleMs >= 3600000) {
        return last + '（约 ' + Math.floor(progress.idleMs / 3600000) + ' 小时前）';
      }
      return last;
    }
    function taskFlowActiveForHint(task) {
      return Boolean(task && !task.archivedAt && ['assigned', 'in_progress', 'blocked', 'review'].includes(task.status));
    }
    function taskFlowWaitingText(progress) {
      if (!progress) return '';
      if (progress.waiting && progress.waiting.label) {
        return progress.waiting.label + (progress.waiting.detail ? ' · ' + progress.waiting.detail : '');
      }
      const wf = progress.nextStep && progress.nextStep.waitingFor;
      return wf ? '等待' + (TASK_FLOW_WAIT_LABELS[wf] || wf) : '无';
    }
    function collabWakeOutcome(wait) {
      if (wait?.status !== 'satisfied') return '';
      return wait.wakeOutcome || (wait.wakeError || wait.wakeAttempts > 0 || wait.wakeRequestId ? 'unknown' : 'pending');
    }
    function collabWakeCanRetry(wait) {
      const outcome = collabWakeOutcome(wait);
      return outcome === 'pending' || outcome === 'failed' || (outcome === 'unknown' && wait.wakeRetryable === true);
    }
    function collabWaitStatusInfo(wait) {
      const status = wait && wait.status;
      const outcome = collabWakeOutcome(wait);
      if (outcome === 'failed') return { label: '投递失败', tone: 'red' };
      if (outcome === 'unknown') return { label: '接收待确认', tone: 'amber' };
      return COLLAB_WAIT_STATUS[status] || { label: status || '未知', tone: undefined };
    }
    function collabWaitCounts(waits) {
      const counts = { waiting: 0, pending: 0, failed: 0, unknown: 0, woken: 0, cancelled: 0, total: 0 };
      for (const wait of asArray(waits)) {
        if (!wait) continue;
        counts.total += 1;
        if (wait.status === 'waiting') counts.waiting += 1;
        else if (wait.status === 'satisfied') counts[collabWakeOutcome(wait)] += 1;
        else if (wait.status === 'woken') counts.woken += 1;
        else if (wait.status === 'cancelled') counts.cancelled += 1;
      }
      return counts;
    }
    function collabWaitCountText(counts) {
      return '等待中 ' + counts.waiting + ' · 待投递 ' + counts.pending + ' · 投递失败 ' + counts.failed + ' · 接收待确认 ' + counts.unknown + ' · 已投递唤醒 ' + counts.woken + ' · 已取消 ' + counts.cancelled;
    }
    function collabProgressStats(signals) {
      const list = asArray(signals);
      const reached = list.filter((signal) => signal && signal.status === 'reached').length;
      return { total: list.length, reached, pending: Math.max(0, list.length - reached) };
    }
    function focusTaskSection(id) {
      if (typeof document === 'undefined' || !id) return;
      const el = document.getElementById(id);
      if (!el) return;
      if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
      if (el.focus) el.focus({ preventScroll: true });
    }
    function collaborationWaitsForSession(state, sessionId) {
      const out = [];
      for (const task of asArray(state && state.tasks)) {
        if (!task || task.archivedAt) continue;
        for (const wait of asArray(task.collaborationWaits)) {
          if (wait.sessionId === sessionId && ['waiting', 'satisfied'].includes(wait.status)) out.push({ task, wait });
        }
      }
      return out.sort((a, b) => String(b.wait.updatedAt || b.wait.createdAt || '').localeCompare(String(a.wait.updatedAt || a.wait.createdAt || '')));
    }
    function sessionQueuedTasks(state, sessionId) {
      return asArray(state && state.tasks)
        .filter((task) => task && !task.archivedAt && task.executor && task.executor.sessionId === sessionId && task.status === 'assigned' && task.queueState === 'queued')
        .slice()
        .sort((a, b) => (Number(a.queuePosition) || 9999) - (Number(b.queuePosition) || 9999)
          || String(a.queueEnteredAt || a.createdAt || '').localeCompare(String(b.queueEnteredAt || b.createdAt || '')));
    }
    function collaborationCandidateList(state, task, sessions) {
      if (!task) return [];
      const req = task.requirementId ? asArray(state && state.requirements).find((r) => r.id === task.requirementId) || null : null;
      const records = new Map();
      for (const rec of asArray(state && state.sessionRecords)) records.set(rec.id, rec);
      for (const session of asArray(sessions)) {
        const old = records.get(session.id) || {};
        records.set(session.id, Object.assign({}, old, { title: session.title || old.title || '', archivedAt: session.archivedAt || old.archivedAt || null, ignored: old.ignored }));
      }
      const found = new Map();
      const add = (sessionId, reason, score) => {
        const sid = String(sessionId || '');
        if (!sid || sid === (task.executor && task.executor.sessionId)) return;
        const rec = records.get(sid) || {};
        let item = found.get(sid);
        if (!item) {
          item = { sessionId: sid, title: rec.title || '', reasons: [], score: 0, lastActiveAt: rec.updatedAt || rec.createdAt || null };
          found.set(sid, item);
        }
        if (reason && item.reasons.indexOf(reason) < 0) item.reasons.push(reason);
        item.score = Math.max(item.score, score || 0);
      };
      for (const [id, rec] of records) {
        if (rec.archivedAt || rec.ignored) continue;
        add(id, '同工作区会话', 1);
      }
      add(task.sourceSessionId, '创建了该任务', 90);
      if (req) add(req.sourceSessionId, '发起了需求 ' + req.id + '「' + req.title + '」', 80);
      for (const link of asArray(state && state.sessionLinks)) {
        if (!link || link.active === false) continue;
        if (link.targetType === 'task' && link.targetId === task.id) add(link.sessionId, '已显式关联任务 ' + task.id, 70);
        if (req && link.targetType === 'requirement' && link.targetId === req.id) add(link.sessionId, '关联了需求 ' + req.id + '「' + req.title + '」', 60);
      }
      if (req) {
        for (const other of asArray(state && state.tasks)) {
          if (!other || other.id === task.id || other.requirementId !== req.id || other.archivedAt) continue;
          const reason = '参与同需求任务 ' + other.id + '「' + other.title + '」';
          if (other.executor && other.executor.sessionId) add(other.executor.sessionId, reason, 50);
          for (const collab of asArray(other.collaborators)) add(collab.sessionId, reason, 50);
        }
      }
      for (const invite of asArray(task.collaborationInvites)) {
        if (invite.status === 'pending') add(invite.sessionId, '已收到待回复邀请', 5);
      }
      for (const watch of asArray(task.collaborationWatches)) {
        if (watch.status === 'watching') add(watch.sessionId, '已登记待协同', 5);
      }
      const collaborators = new Map(asArray(task.collaborators).map((c) => [c.sessionId, c]));
      const out = [];
      for (const item of found.values()) {
        if (collaborators.has(item.sessionId)) continue;
        const pendingInvite = asArray(task.collaborationInvites).slice().reverse().find((i) => i.sessionId === item.sessionId && i.status === 'pending') || null;
        const watch = asArray(task.collaborationWatches).slice().reverse().find((w) => w.sessionId === item.sessionId && w.status === 'watching') || null;
        out.push({
          sessionId: item.sessionId,
          title: item.title || (records.get(item.sessionId) || {}).title || '',
          reasons: item.reasons,
          status: pendingInvite ? 'invited' : watch ? 'watching' : 'available',
          inviteId: pendingInvite ? pendingInvite.id : null,
          watchId: watch ? watch.id : null,
          lastActiveAt: item.lastActiveAt,
          score: item.score,
        });
      }
      out.sort((a, b) => (b.score - a.score) || String(b.lastActiveAt || '').localeCompare(String(a.lastActiveAt || '')) || a.sessionId.localeCompare(b.sessionId));
      for (const item of out) delete item.score;
      return out;
    }
    const SESSION_STATUS = {
      running: { label: '在线 · 执行中', short: '执行中', dot: 'run' },
      idle: { label: '在线 · 空闲', short: '空闲', dot: 'done' },
      offline: { label: '离线（可唤醒）', short: '离线', dot: 'muted' },
      archived: { label: '已归档', short: '已归档', dot: 'muted' },
    };
    const EVENT_TYPE = {
      requirement: { label: '需求', cls: 'req' },
      task: { label: '任务', cls: 'task' },
      memory: { label: '记忆', cls: 'mem' },
      cleanup: { label: '清理', cls: 'cleanup' },
    };
    const INBOX_KINDS = ['invite', 'note-review', 'review', 'delegated-review', 'candidate', 'blocked', 'failed', 'closeable'];
    const INBOX_KIND_LABEL = {
      invite: '待回复协同邀请', 'note-review': '待确认共享笔记', review: '待验收结果', candidate: '待确认记忆', blocked: '阻塞任务', failed: '失败任务', closeable: '可收口需求',
      'delegated-review': '待独立评审',
    };
    const INBOX_MESSAGE_KIND_LABEL = {
      'requirement-milestone': '任务里程碑',
      'requirement-report': '协调汇报',
      'requirement-complete': '需求收口',
      'system-notice': '系统通知',
      'delegated-review': '独立评审',
    };
    const INBOX_SYNC_ACTIONS = new Set([
      'task.confirm_note', 'task.reject_note', 'task.add_note', 'task.toggle_acceptance_step', 'task.accept',
      'task.return', 'task.reopen', 'task.cancel', 'task.fail', 'task.block', 'task.unblock', 'task.retry',
      'task.claim', 'task.assign', 'task.release', 'task.submit', 'task.archive', 'task.restore',
      'task.add_collaborator', 'task.remove_collaborator', 'task.accept_invite', 'task.decline_invite',
      'task.withdraw_invite', 'task.leave_collaboration', 'task.cancel_wait', 'task.retry_wake',
      'memory.confirm', 'memory.edit', 'memory.supersede', 'memory.archive', 'memory.restore',
      'requirement.complete', 'requirement.cancel', 'requirement.hold', 'requirement.resume',
      'requirement.archive', 'requirement.restore',
    ]);
    const PROGRESS_SYNC_ACTIONS = new Set([
      'task.define_progress', 'task.signal_progress', 'task.wait_for', 'task.retry_wake', 'task.cancel_wait',
    ]);
    const MEMORY_SYNC_ACTIONS = new Set([
      'memory.remember', 'memory.propose', 'memory.confirm', 'memory.edit',
      'memory.supersede', 'memory.archive', 'memory.restore',
    ]);
    function inboxPendingKey(item) {
      if (!item) return '';
      const target = item.taskId || item.memoryId || item.requirementId || '';
      const notes = asArray(item.noteIds).join(',');
      return String(item.kind || '') + ':' + String(target) + (notes ? ':' + notes : '');
    }
    function inboxPendingDomId(key) {
      return 'wh-inbox-pending-' + String(key || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    }
    function inboxReviewFocusTarget(item, task) {
      if (item?.kind === 'delegated-review' && item.delegatedState === 'owner-decision') {
        return !task?.archivedAt && task?.delegatedReview?.reason === 'development-owner-decision' ? 'delivery' : null;
      }
      if (task?.status !== 'review' || task.archivedAt) return null;
      const delegated = DELEGATED_PENDING_STATES.has(task.delegatedReview?.state);
      if (item?.kind === 'delegated-review') return delegated && currentSubmissionOf(task) ? 'delivery' : null;
      return item?.kind === 'review' && !delegated && !developmentAcceptanceBlocked(task) ? 'acceptance' : null;
    }
    function inboxPendingDetail(item) {
      if (!item) return '';
      if (item.detail) return item.detail;
      const fallback = {
        invite: '有等待回复的协同邀请，前往任务的「协同与共享笔记」处理。',
        review: '任务已提交结果，前往任务详情的「验收步骤」逐项核对并验收。',
        'delegated-review': '请前往「本次交付」查看独立评审进度。',
        'note-review': '有待确认共享笔记，前往任务详情的「协同与共享笔记」确认共享或不共享。',
        candidate: '候选记忆尚未生效，前往候选记忆详情确认生效或忽略。',
        blocked: '任务被阻塞，前往任务详情查看原因并解除阻塞或调整。',
        failed: '任务执行失败，前往任务详情重试、改派或取消。',
        closeable: '需求下的任务已全部结束，可前往需求页核对并收口。',
      };
      return fallback[item.kind] || '前往对应处理位置继续处理。';
    }
    function inboxPendingPresentation(item, state) {
      if (!item) return { detail: '', done: 0, total: 0, allDone: false };
      const task = item.taskId && asArray(state?.tasks).find((t) => t.id === item.taskId);
      const delegated = delegatedReviewPresentation(task);
      if (item.kind === 'delegated-review') {
        const view = DELEGATED_PENDING_STATES.has(delegated?.state) || item.delegatedState === 'owner-decision' ? delegated
          : delegatedReviewPresentation({ delegatedReview: { state: item.delegatedState } });
        return { detail: view?.reasonLabel || inboxPendingDetail(item), done: 0, total: 0, allDone: false,
          label: view?.label || item.label || INBOX_KIND_LABEL['delegated-review'], color: view?.color || 'amber', outcomeComment: view?.outcomeComment || '' };
      }
      let detail = inboxPendingDetail(item);
      let total = item.acceptanceTotal != null ? (Number(item.acceptanceTotal) || 0) : 0;
      let done = item.acceptanceDone != null ? (Number(item.acceptanceDone) || 0) : 0;
      let allDone = item.acceptanceAllDone != null ? !!item.acceptanceAllDone : (total > 0 && done === total);
      if (item.kind === 'review' && item.taskId) {
        if (task) {
          const steps = asArray(task.acceptanceSteps);
          if (item.acceptanceTotal == null || item.acceptanceDone == null) {
            total = steps.length;
            done = steps.filter((step) => step && step.done).length;
            allDone = total > 0 && done === total;
          }
          if (!item.detail) {
            detail = total > 0
              ? (allDone ? '人工步骤已全部确认，待用户验收。' : `还有 ${total - done} 项人工验收步骤未确认。`)
              : '已提交结果，等待验收。';
          }
        }
      }
      if (item.kind === 'review' && delegated?.state === 'manual') {
        return { detail: delegated.reasonLabel || detail, done, total, allDone,
          label: delegated.label, color: delegated.color, outcomeComment: delegated.outcomeComment };
      }
      return { detail, done, total, allDone };
    }
    function inboxReportTarget(message) {
      if (!message) return null;
      if (message.kind === 'requirement-milestone' && message.taskId) return { kind: 'task', id: message.taskId };
      if ((message.kind === 'requirement-complete' || message.kind === 'requirement-report') && message.requirementId) {
        return { kind: 'requirement', id: message.requirementId };
      }
      if (message.taskId) return { kind: 'task', id: message.taskId };
      if (message.requirementId) return { kind: 'requirement', id: message.requirementId };
      return null;
    }
    function inboxReportTargetExists(state, target) {
      if (!target) return false;
      if (target.kind === 'task') return asArray(state && state.tasks).some((task) => task.id === target.id);
      if (target.kind === 'requirement') return asArray(state && state.requirements).some((req) => req.id === target.id);
      return false;
    }
    function isDelegatedReviewPassMessage(message) {
      return message?.kind === 'delegated-review' && message.event === 'delegated-review-passed';
    }
    function inboxReportSnapshotLabel(message) {
      if (!message) return '汇报时状态：未知';
      if (isDelegatedReviewPassMessage(message)) return '汇报时状态：独立评审验收通过（非用户签收）';
      if (message.kind === 'requirement-milestone') {
        const labels = {
          submitted: '任务已提交待验收',
          accepted: '任务已验收完成',
          blocked: '任务被标记为阻塞',
          failed: '任务执行失败',
          cancelled: '任务已取消',
        };
        return '汇报时状态：' + (labels[message.event] || '任务有新进展');
      }
      if (message.kind === 'requirement-report') return '汇报时状态：协调者已提交汇报';
      if (message.kind === 'requirement-complete') return '汇报时状态：需求已收口';
      if (message.kind === 'system-notice') return '汇报时状态：系统通知';
      return '汇报时状态：已发送汇报';
    }
    function inboxReportFullText(message) {
      if (!message) return '';
      return String(message.body || message.summary || '（此汇报没有正文）');
    }
    const DISPATCH_MODE_LABELS = { suggest: '仅建议', queue: '自动入队', auto: '自动派发' };
    const TONE_CLASS = { run: 'is-run', amber: 'is-amber', done: 'is-done', red: 'is-red', muted: 'is-muted', purple: 'is-purple', todo: 'is-muted' };
    const SEARCH_FIELD_LABEL = {
      title: '标题', message: '消息', messages: '消息', content: '消息', user: '用户消息', assistant: '助手消息',
      tool: '工具调用', toolCall: '工具调用', tool_call: '工具调用', toolCalls: '工具调用', transcript: '会话轨迹',
    };

    // ------------------------------------------------------------------
    // Small utilities
    // ------------------------------------------------------------------
    function asArray(value) {
      return Array.isArray(value) ? value : [];
    }
    function pad2(n) {
      return n < 10 ? '0' + n : '' + n;
    }
    function toDate(value) {
      if (!value) return null;
      const d = value instanceof Date ? value : new Date(value);
      return isNaN(d.getTime()) ? null : d;
    }
    function fmtDateTime(value) {
      const d = toDate(value);
      if (!d) return '—';
      return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    function fmtClock(value) {
      const d = toDate(value);
      if (!d) return '';
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    function fmtDateOnly(value) {
      const d = toDate(value);
      if (!d) return '—';
      return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
    function fmtDayTitle(date) {
      const now = new Date();
      const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
      const diff = Math.round((startOf(now) - startOf(date)) / 86400000);
      const label = (date.getMonth() + 1) + '月' + date.getDate() + '日';
      if (diff === 0) return label + ' · 今天';
      if (diff === 1) return label + ' · 昨天';
      return label;
    }
    function fullTimeAttr(value) {
      const d = toDate(value);
      if (!d) return '';
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    }
    function dayKeyOf(date) {
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
    }
    function shortId(id) {
      let s = String(id == null ? '' : id);
      if (s.indexOf('session-') === 0) s = s.slice(8);
      return s.length > 12 ? s.slice(0, 8) + '…' : s;
    }
    function splitLines(text) {
      return String(text == null ? '' : text).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    }
    function splitTags(text) {
      const arr = Array.isArray(text) ? text : String(text == null ? '' : text).split(/[,，;；\n]/);
      const seen = {};
      const out = [];
      for (const item of arr) {
        const t = String(item).trim();
        if (t && !seen[t]) { seen[t] = 1; out.push(t); }
      }
      return out;
    }
    function tagsToText(tags) {
      return asArray(tags).join(', ');
    }
    function toDateInput(value) {
      if (!value) return '';
      const s = String(value);
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      const d = toDate(value);
      if (!d) return '';
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
    function clamp(n, min, max) {
      return Math.max(min, Math.min(max, n));
    }
    function errText(e) {
      return String((e && e.message) || e || '未知错误');
    }
    function taskActionSuccessMessage(action, message, response) {
      if (action !== 'task.accept' && action !== 'task.submit') return message;
      const warnings = [...new Set([...asArray(response?.result?.warnings), ...asArray(response?.warnings)]
        .filter((warning) => typeof warning === 'string' && warning.trim()))];
      return warnings.length ? message + '\n已保存，另有提示：' + warnings.join('；') : message;
    }
    function byUpdatedDesc(a, b) {
      const ta = toDate(a.updatedAt || a.createdAt);
      const tb = toDate(b.updatedAt || b.createdAt);
      return (tb ? tb.getTime() : 0) - (ta ? ta.getTime() : 0);
    }
    function sortByAtDesc(a, b) {
      const ta = toDate(a.at);
      const tb = toDate(b.at);
      return (tb ? tb.getTime() : 0) - (ta ? ta.getTime() : 0) || String(b.id || '').localeCompare(String(a.id || ''));
    }
    function pickData(res) {
      const out = {};
      if (!res || typeof res !== 'object') return out;
      for (const key of ['workspaces', 'workspaceId', 'workspace', 'state', 'sessions', 'agentStatus', 'settings', 'inbox', 'serverTime']) {
        if (key in res) out[key] = res[key];
      }
      return out;
    }
    function applyWorkspaceActionResponse(previous, response, action, workspaceId) {
      if (!previous || (previous.workspaceId && previous.workspaceId !== workspaceId)) return previous;
      const patch = pickData(response);
      const accepted = response?.result?.task;
      if (action === 'task.accept' && !patch.state && accepted?.status === 'done' && Array.isArray(previous.state?.tasks)) {
        // A committed accept may outlive a separate failed state refresh. Update only
        // the exact displayed review; never replace a different or already reopened task.
        const tasks = previous.state.tasks.map((task) => task.id === accepted.id && task.status === 'review' && !task.archivedAt
          && submissionVersionOf(task.result) === submissionVersionOf(accepted.result) ? { ...task, ...accepted } : task);
        patch.state = { ...previous.state, tasks };
      }
      return { ...previous, ...patch };
    }
    function applyDelegatedManualResponse(previous, response, workspaceId, request) {
      const saved = response?.task;
      if (previous?.workspaceId !== workspaceId || saved?.id !== request.id || saved.delegatedReview?.state !== 'manual') return previous;
      const tasks = asArray(previous.state?.tasks);
      const next = tasks.map((task) => task.id === request.id && task.status === saved.status && !task.archivedAt
        && (task.result?.submissionVersion ?? 0) === request.expected_submission_version
        ? { ...task, delegatedReview: saved.delegatedReview } : task);
      return { ...previous, state: { ...previous.state, tasks: next }, ...(response.inbox ? { inbox: response.inbox } : {}) };
    }
    function pickResultId(res, prefix) {
      const r = res && res.result;
      const candidates = [
        r, r && r.id, r && r.taskId, r && r.requirementId, r && r.memoryId, r && r.moduleId,
        r && r.task && r.task.id, r && r.requirement && r.requirement.id,
        r && r.memory && r.memory.id, r && r.module && r.module.id,
      ];
      for (const c of candidates) {
        if (typeof c === 'string' && c.toUpperCase().indexOf(prefix + '-') === 0) return c;
      }
      return null;
    }
    function execLabelOf(task) {
      if (task.attachedToTaskId) return '并入 ' + task.attachedToTaskId + ' 的会话';
      const ex = task.executor;
      if (!ex) return '待认领';
      if (ex.label) return ex.label;
      if (ex.kind === 'subagent') return '子代理 ' + (ex.agentName || shortId(ex.sessionId || ''));
      return '会话 ' + shortId(ex.sessionId || '');
    }
    function sessionStatusOf(sessions, agentStatus, sessionId) {
      if (!sessionId) return null;
      const s = asArray(sessions).find((x) => x.id === sessionId);
      const st = (agentStatus && agentStatus[sessionId]) || (s && s.status) || (s && s.live ? 'running' : 'offline');
      return SESSION_STATUS[st] ? st : 'offline';
    }
    function reconcileOpenTasks(tasks) {
      return asArray(tasks).filter((t) => !t.archivedAt);
    }
    function indexState(state) {
      const tasks = asArray(state && state.tasks);
      const reqs = asArray(state && state.requirements);
      const mems = asArray(state && state.memories);
      const taskMemories = asArray(state && state.taskMemories);
      return {
        tasks, reqs, mems, taskMemories,
        taskMap: new Map(tasks.map((t) => [t.id, t])),
        reqMap: new Map(reqs.map((r) => [r.id, r])),
        memMap: new Map(mems.map((m) => [m.id, m])),
        tmMap: new Map(taskMemories.map((t) => [t.id, t])),
      };
    }

    const REF_KIND_LABELS = { R: '需求', T: '任务', W: '项目记忆', TM: '任务记忆', SM: '会话私有记忆', M: '模块' };

    /** Resolve object ids mentioned in prose into readable reference rows. */
    function collectMentionedObjects(text, state) {
      const source = String(text || '');
      const re = /\b(TM|SM|R|T|W|M)-(\d{2,})\b/gi;
      const ids = [];
      const seen = {};
      let match;
      while ((match = re.exec(source))) {
        const id = (match[1] + '-' + match[2]).toUpperCase();
        if (seen[id]) continue;
        seen[id] = true;
        ids.push(id);
      }
      if (ids.length === 0) return [];
      const reqs = asArray(state && state.requirements);
      const tasks = asArray(state && state.tasks);
      const mems = asArray(state && state.memories);
      const taskMems = asArray(state && state.taskMemories);
      const sessionMems = asArray(state && state.sessionMemories);
      const modules = asArray(state && state.modules);
      const trunc = (value, max) => {
        const s = String(value || '').replace(/\s+/g, ' ').trim();
        return s.length > max ? s.slice(0, max - 1) + '…' : s;
      };
      return ids.map((id) => {
        const prefix = id.slice(0, id.indexOf('-'));
        const kindLabel = REF_KIND_LABELS[prefix] || '对象';
        const missing = (title, status, action, target) => ({
          id, kindLabel, title, status, action: action || null, target: target || id,
        });
        if (prefix === 'R') {
          const req = reqs.find((r) => r.id === id);
          if (!req) return missing('未找到对应需求', '', null);
          return missing(req.title, (REQ_STATUS[req.status]?.label || req.status) + (req.archivedAt ? ' · 已归档' : ''), 'req', id);
        }
        if (prefix === 'T') {
          const task = tasks.find((t) => t.id === id);
          if (!task) return missing('未找到对应任务', '', null);
          return missing(task.title, (TASK_STATUS[task.status]?.label || task.status) + (task.archivedAt ? ' · 已归档' : ''), 'task', id);
        }
        if (prefix === 'W') {
          const mem = mems.find((m) => m.id === id);
          if (!mem) return missing('未找到对应项目记忆', '', null);
          return missing(mem.title, (MEM_STATUS[mem.status]?.label || mem.status) + (mem.archivedAt ? ' · 已归档' : ''), 'memory', id);
        }
        if (prefix === 'TM') {
          const tm = taskMems.find((m) => m.id === id);
          if (!tm) return missing('未找到对应任务记忆', '', null);
          const task = tm.taskId ? tasks.find((t) => t.id === tm.taskId) : null;
          return missing(tm.title, task ? (TASK_STATUS[task.status]?.label || task.status) + (task.archivedAt ? ' · 已归档' : '') : '', 'tm', id);
        }
        if (prefix === 'SM') {
          const sm = sessionMems.find((m) => m.id === id);
          if (!sm) return missing('未找到对应会话私有记忆', '', null);
          return missing(trunc(sm.content, 80), SESSION_MEM_KINDS[sm.kind] || '', 'session', sm.sessionId);
        }
        if (prefix === 'M') {
          const mod = modules.find((m) => m.id === id);
          if (!mod) return missing('未找到对应模块', '', null);
          return missing(mod.name, mod.archivedAt ? '已归档' : '生效中', null);
        }
        return missing('未找到对应对象', '', null);
      });
    }

    function MentionedObjects({ text, state, openTask, openReq, openMemory, openSession }) {
      const items = collectMentionedObjects(text, state);
      if (items.length === 0) return null;
      const open = (item) => {
        if (item.action === 'task') openTask && openTask(item.target);
        else if (item.action === 'req') openReq && openReq(item.target);
        else if (item.action === 'memory') openMemory && openMemory(item.target);
        else if (item.action === 'tm') openMemory && openMemory('tm:' + item.target);
        else if (item.action === 'session') openSession && openSession(item.target);
      };
      return h('div', { className: 'wh-refs' },
        h('div', { className: 'wh-refs-title' }, '文中提到的对象'),
        h('div', { className: 'wh-ref-list' }, items.map((item) => {
          const body = [
            h('span', { key: 'k', className: 'wh-ref-kind' }, item.kindLabel),
            h('span', { key: 'i', className: 'wh-ref-id' }, item.id),
            h('span', { key: 't', className: 'wh-ref-title', title: item.title }, item.title),
            item.status ? h('span', { key: 's', className: 'wh-ref-status' }, item.status) : null,
          ];
          if (!item.action) return h('div', { key: item.id, className: 'wh-ref-item' }, body);
          return h('button', {
            key: item.id, type: 'button', className: 'wh-ref-item btn', title: '打开 ' + item.id,
            onClick: () => open(item),
          }, body);
        })),
      );
    }

    const DESC_HEADING_WORDS = /^(任务目标|目标|前期描述|背景描述|背景|功能描述|功能|需求背景|目标与背景|范围|实现范围|本轮范围|不在本轮范围|本轮不包含|功能点|要点|说明|备注|注意事项|验收要点|实现说明|本轮概要|关键点|下一步|结论|依据|影响|决定|原因|待办|条件|问题|已知|待确认|规则|适用|例外|结构|约束|取舍|现象|规避|结果|遗留|影响与边界|结果与交接)$/;

    /**
     * Turn a plain-text description into readable sections, paragraphs and nested numbered lists.
     * Lists accept `1.`, `1.1`, `1.1.1`, bullets (`- * •`) and indentation; every list is normalized
     * to numbered output. `items` stays available as a flat, in-order list for previews/search.
     */
    function parseDescriptionBlocks(text, preserveNoteLines = false) {
      const source = String(text || '');
      // Ambiguous or code-heavy notes can be shown verbatim. Never reinterpret
      // headings and list-looking code inside a fence or an indented block.
      if (preserveNoteLines && /(?:^|[\r\n])(?: {4}|\t|[ \t]*(?:>[ \t]*)*(?:(?:[-*+•·]|\d+(?:\.\d+)*[.、)]?)[ \t]+)?(?:`{3,}|~{3,}))/.test(source)) {
        return [{ type: 'verbatim', text: source }];
      }
      const lines = source.replace(/\r\n?/g, '\n').split('\n');
      const indentWidth = (prefix) => {
        let width = 0;
        for (const ch of String(prefix || '')) width += ch === '\t' ? 2 : 1;
        return width;
      };
      const listItem = (line) => {
        const s = String(line || '');
        if (preserveNoteLines) {
          const nested = /^ {3}([1-9]\d*\.[1-9]\d*) (\S.*)$/.exec(s);
          if (nested) return { indent: 3, numberParts: nested[1].split('.').map(Number), label: nested[1], text: nested[2] };
          const top = /^([1-9]\d*)\. (\S.*)$/.exec(s);
          return top ? { indent: 0, numberParts: [Number(top[1])], label: top[1] + '.', text: top[2] } : null;
        }
        let m = s.match(/^([ \t]*)(\d+(?:\.\d+){0,8})(?:[.、)]\s+|\s+)(.+)$/);
        if (m) {
          const parts = m[2].split('.').map(Number);
          return {
            indent: indentWidth(m[1]),
            numberParts: parts,
            text: m[3].trim(),
          };
        }
        m = s.match(/^([ \t]*)[-*•·]\s+(.+)$/);
        if (m) return { indent: indentWidth(m[1]), numberParts: null, text: m[2].trim() };
        return null;
      };
      const heading = (line) => {
        if (preserveNoteLines) return /^#{1,6}[ \t]+(\S.*)$/.exec(line)?.[1] || null;
        const s = String(line || '').trim();
        if (!s) return null;
        if (listItem(s)) return null;
        let m = s.match(/^#{1,4}\s+(.+?)\s*#*$/);
        if (m) return m[1].trim();
        m = s.match(/^\*\*([^*]{1,30})\*\*\s*[：:]?\s*$/);
        if (m) return m[1].trim();
        m = s.match(/^([^。！？；;]{1,30})[：:]\s*$/);
        if (m && !/\d+[.、)]\s*$/.test(m[1])) return m[1].trim();
        if (DESC_HEADING_WORDS.test(s)) return s;
        return null;
      };
      const blocks = [];
      const startsList = (line) => {
        const item = listItem(line);
        return item && (!preserveNoteLines || item.label === '1.') ? item : null;
      };
      let i = 0;
      while (i < lines.length) {
        if (!lines[i].trim()) { i += 1; continue; }
        const h = heading(lines[i]);
        if (h) {
          blocks.push({ type: 'heading', text: h });
          i += 1;
          continue;
        }
        const first = startsList(lines[i]);
        if (first) {
          const flat = [];
          let nextTop = 1;
          let nextSub = 1;
          while (i < lines.length) {
            const item = listItem(lines[i]);
            if (!item) break;
            if (preserveNoteLines) {
              if (item.indent === 0 && item.label === nextTop + '.') { nextTop += 1; nextSub = 1; }
              else if (item.indent === 3 && item.label === (nextTop - 1) + '.' + nextSub) nextSub += 1;
              else break;
            }
            flat.push(item);
            i += 1;
            while (i < lines.length && !lines[i].trim()) i += 1;
          }
          const roots = [];
          const stack = [];
          for (const item of flat) {
            // Explicit multi-part numbers (`1.1`, `1.1.1`) express depth directly;
            // plain `1.` and bullets use two-space indentation per level.
            const explicit = item.numberParts && item.numberParts.length > 1 ? item.numberParts.length - 1 : null;
            const desired = explicit == null ? Math.max(0, Math.floor(item.indent / 2)) : explicit;
            const level = Math.min(desired, stack.length);
            while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
            const node = { text: item.text, level, number: item.numberParts ? item.numberParts[item.numberParts.length - 1] : null, children: [] };
            if (preserveNoteLines) node.label = item.label;
            if (stack.length === 0) roots.push(node); else stack[stack.length - 1].children.push(node);
            stack.push(node);
          }
          const firstParts = first.numberParts || [];
          const start = firstParts.length === 1 ? firstParts[0] : 1;
          const items = [];
          const collect = (nodes) => {
            for (const node of nodes) {
              items.push(node.text);
              if (node.children.length > 0) collect(node.children);
            }
          };
          collect(roots);
          blocks.push({ type: 'list', start, items, nodes: roots });
          continue;
        }
        const para = [];
        while (i < lines.length) {
          const line = lines[i];
          if (!line.trim()) break;
          if (para.length > 0 && (heading(line) || startsList(line))) break;
          para.push(preserveNoteLines ? line : line.trim());
          i += 1;
        }
        if (para.length) blocks.push({ type: 'paragraph', text: para.join('\n') });
      }
      return blocks;
    }

    function inlineDescriptionText(text) {
      const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter((p) => p !== '');
      return parts.map((part, i) => {
        if (part.length >= 4 && part.startsWith('**') && part.endsWith('**')) return h('strong', { key: i }, part.slice(2, -2));
        if (part.length >= 2 && part.startsWith('`') && part.endsWith('`')) return h('code', { key: i, className: 'wh-desc-code' }, part.slice(1, -1));
        return part;
      });
    }

    function StructuredDescription({ text, sentenceReading, preserveNoteLines }) {
      const blocks = parseDescriptionBlocks(text, preserveNoteLines);
      const inline = preserveNoteLines ? (value) => value : inlineDescriptionText;
      const renderList = (nodes, prefix, key) => {
        const first = nodes[0] || {};
        const start = Number.isFinite(first.number) && first.number > 0 ? first.number : 1;
        return h('ol', { key, className: 'wh-desc-list', start },
          nodes.map((node, index) => {
            const label = (prefix ? prefix + '.' : '') + String(start + index);
            return h('li', { key: index, className: 'wh-desc-item' },
              h('div', { className: 'wh-desc-item-line' },
                h('span', { className: 'wh-desc-num', 'aria-hidden': 'true' }, node.label || label + '.'),
                sentenceReading && !preserveNoteLines
                  ? h('span', { className: 'wh-desc-item-text wh-readable-sentences' },
                      splitReadableSentences(node.text).map((line, lineIndex) => h('span', { key: lineIndex, className: 'wh-readable-line' }, inlineDescriptionText(line))),
                    )
                  : h('span', { className: 'wh-desc-item-text' + (preserveNoteLines ? ' wh-desc-literal' : '') }, inline(node.text)),
              ),
              node.children && node.children.length > 0 ? renderList(node.children, label, 'children-' + index) : null,
            );
          }),
        );
      };
      return h('div', { className: 'wh-desc' }, blocks.map((block, i) => {
        if (block.type === 'verbatim') return h('pre', { key: i, className: 'wh-desc-verbatim' }, block.text);
        if (block.type === 'heading') return h('h4', { key: i, className: 'wh-desc-heading' + (preserveNoteLines ? ' wh-desc-literal' : '') }, inline(block.text));
        if (block.type === 'paragraph') {
          if (sentenceReading && !preserveNoteLines) {
            return h('div', { key: i, className: 'wh-readable-para' },
              splitReadableSentences(block.text).map((line, lineIndex) => h('p', { key: lineIndex, className: 'wh-readable-line' }, inlineDescriptionText(line))),
            );
          }
          return h('p', { key: i, className: 'wh-desc-para' }, inline(block.text));
        }
        return renderList(block.nodes || block.items.map((textValue) => ({ text: textValue, children: [] })), '', 'list-' + i);
      }));
    }
    function memoryTextIsLong(text, preserveNoteLines) {
      let lines = 0;
      for (const block of parseDescriptionBlocks(text, preserveNoteLines)) {
        if (block.type === 'list') lines += (block.items || []).length;
        else if (block.type === 'verbatim') lines += block.text.split(/\r\n?|\n/).length;
        else lines += 1;
      }
      return String(text || '').length > 220 || lines > 5;
    }
    function memoryCardPreviewText(text, limit, preserveNoteLines) {
      const max = limit || 150;
      const parts = [];
      for (const block of parseDescriptionBlocks(text, preserveNoteLines)) {
        if (block.type === 'heading') continue;
        const raw = block.type === 'list' ? (block.items || []).join('；') : block.text;
        const value = String(raw || '');
        const visible = preserveNoteLines ? value : value.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
        const clean = visible.replace(/\s+/g, ' ').trim();
        if (clean) parts.push(clean);
      }
      let preview = parts.join('；').trim();
      if (!preview) preview = String(text || '').replace(/\s+/g, ' ').trim();
      return preview.length > max ? preview.slice(0, max - 1).trimEnd() + '…' : preview;
    }
    const MEMORY_FLOW_STATUS_LABELS = { candidate: '待确认', active: '生效中', superseded: '已替代', archived: '已归档' };
    /**
     * Destination copy for memory actions. The same wording drives the detail notice,
     * the left-list moved strip and the filtered-empty state so a user can follow an entry.
     */
    function memoryFlowInfo(flow) {
      if (!flow || !flow.id) return null;
      const statusLabel = (status) => MEMORY_FLOW_STATUS_LABELS[status] || status || '生效中';
      if (flow.kind === 'confirmed') {
        return {
          to: 'active', tone: 'good',
          banner: '已确认生效，已移入项目记忆·生效中',
          short: '已移入项目记忆·生效中',
          emptyTitle: '已移入生效中',
          actionLabel: '查看生效中',
        };
      }
      if (flow.kind === 'archived') {
        return {
          to: 'archived', tone: 'info',
          banner: flow.ignored
            ? '已忽略并归档，已移入「已归档」；本详情仍保留这条记忆，可随时恢复，恢复后仍是待确认候选。'
            : '已归档，已移入「已归档」；本详情仍保留这条记忆，可随时恢复，恢复后保持归档前状态。',
          short: flow.ignored ? '已忽略并归档，移入「已归档」' : '已归档，移入「已归档」',
          emptyTitle: '已移入已归档',
          actionLabel: '查看已归档',
        };
      }
      if (flow.kind === 'restored') {
        const to = flow.to === 'candidate' || flow.to === 'superseded' ? flow.to : 'active';
        const banner = to === 'candidate'
          ? '已恢复为待确认候选，仍不会自动生效。'
          : to === 'superseded'
            ? '已恢复为已替代，只作历史查阅，不参与匹配或注入。'
            : '已恢复为生效中，重新参与匹配与注入。';
        const label = statusLabel(to);
        return {
          to, tone: 'good',
          banner,
          short: '已恢复为' + label,
          emptyTitle: '已恢复为' + label,
          actionLabel: '查看' + label,
        };
      }
      if (flow.kind === 'superseded-new') {
        return {
          to: 'active', tone: 'info',
          banner: '已创建替代条目并立即生效，新条目进入匹配' + (flow.oldId ? '；旧条目 ' + flow.oldId + ' 已标记为「已替代」并停止匹配。' : '；旧条目已标记为「已替代」并停止匹配。'),
          short: '替代条目已立即生效',
          emptyTitle: '替代条目已立即生效',
          actionLabel: '查看生效中',
        };
      }
      if (flow.kind === 'edited') {
        const to = flow.status === 'candidate' ? 'candidate' : 'active';
        const label = statusLabel(to);
        return {
          to, tone: to === 'candidate' ? 'good' : 'info',
          banner: to === 'candidate'
            ? '草稿已保存，仍为待确认候选，不会生效。'
            : '修改已保存，仍为生效中，保持既有匹配行为。',
          short: to === 'candidate' ? '草稿已保存，仍为待确认候选' : '修改已保存，仍为生效中',
          emptyTitle: to === 'candidate' ? '草稿已保存，仍为待确认候选' : '修改已保存，仍为生效中',
          actionLabel: '查看' + label,
        };
      }
      return null;
    }
    function memoryCardDomId(key) {
      return 'wh-mem-card-' + String(key == null ? '' : key).replace(/[^a-zA-Z0-9_-]/g, '-');
    }
    function sharedNoteTitleOf(note) {
      const content = String((note && note.content) || '');
      const first = content.split(/\r\n?|\n/).map((line) => line.trim()).find(Boolean) || '';
      const heading = /^#{1,6}[ \t]+(\S.*)$/.exec(first);
      if (heading) return clipDisplayTitle(heading[1], 64);
      const text = first
        .replace(/^(?:[-*•]|1[.、)])[ \t]+/, '')
        .replace(/\*\*/g, '')
        .split(/[。！？；;]/)[0]
        .trim();
      return clipDisplayTitle(text || '共享笔记', 64);
    }
    /**
     * Memory content rendered with the shared section/nested-list view. Long text collapses
     * behind a local expand control instead of clipping points; old plain paragraphs still render.
     */
    function MemoryStructuredText({ text, collapsible, sentenceReading, preserveNoteLines }) {
      const value = String(text || '');
      const long = !!collapsible && memoryTextIsLong(value, preserveNoteLines);
      const [expanded, setExpanded] = React.useState(!long);
      if (!value.trim()) return null;
      const toggle = (event) => {
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        setExpanded((current) => !current);
      };
      return h('div', { className: 'wh-mem-structured' + (long && !expanded ? ' collapsed' : '') },
        h('div', { className: 'wh-mem-structured-body' }, h(StructuredDescription, { text: value, sentenceReading: !!sentenceReading, preserveNoteLines })),
        long
          ? h('button', {
              type: 'button',
              className: 'wh-btn xs ghost wh-mem-expand',
              'aria-expanded': expanded,
              onClick: toggle,
              onKeyDown: (event) => { if (event && (event.key === 'Enter' || event.key === ' ')) event.stopPropagation(); },
            }, expanded ? '收起' : '展开全文')
          : null,
      );
    }
    function clipDisplayTitle(text, max) {
      const value = String(text || '').replace(/\s+/g, ' ').trim();
      const limit = max || 64;
      return value.length > limit ? value.slice(0, limit - 1).trimEnd() + '…' : value;
    }
    /** Readable title for a private session memory; old memories without a stored title are derived at display time. */
    function sessionMemoryTitle(memory, task) {
      const explicit = String((memory && memory.title) || '').trim();
      if (explicit) return clipDisplayTitle(explicit);
      const firstLine = String((memory && memory.content) || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
      const base = firstLine
        .replace(/^#{1,4}\s+/, '')
        .replace(/^\s*(?:[-*•·]|\d+[.、)])\s+/, '')
        .replace(/\*\*/g, '')
        .split(/[。！？；;]/)[0]
        .trim();
      if (memory && memory.kind === 'summary') {
        if (task && task.title) return clipDisplayTitle('任务摘要：' + task.title);
        if (base && !/^会话摘要候选/.test(base)) return clipDisplayTitle(base);
        return '会话摘要';
      }
      return clipDisplayTitle(base || '会话记忆', 48);
    }
    function sessionMemoryPreview(content, limit) {
      const max = limit || 200;
      const parts = [];
      for (const block of parseDescriptionBlocks(content)) {
        if (block.type === 'heading') continue;
        const raw = block.type === 'paragraph' ? block.text : block.items.join('；');
        const text = String(raw || '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !/^会话摘要候选（由系统整理/.test(line) && !/^会话：/.test(line))
          .join(' ')
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/\s+/g, ' ')
          .trim();
        if (text) parts.push(text);
      }
      let text = parts.join('；').trim();
      if (!text) text = String(content || '').replace(/\s+/g, ' ').trim();
      return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
    }
    function sessionMemoryIsLong(content) {
      return String(content || '').length > 260 || parseDescriptionBlocks(content).length > 2;
    }
    function isNarrowViewport() {
      try {
        return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 860px)').matches;
      } catch (e) {
        return false;
      }
    }
    function currentSessionTitle(record, sessions) {
      const live = asArray(sessions).find((session) => session && session.id === (record && record.id));
      const liveTitle = live && typeof live.title === 'string' ? live.title.trim() : '';
      const ledgerTitle = record && typeof record.title === 'string' ? record.title.trim() : '';
      return liveTitle || ledgerTitle || '未命名会话';
    }
    function sessionMemoryProposalState(memory, state) {
      const id = memory && memory.candidateMemoryId ? String(memory.candidateMemoryId) : '';
      if (!id) return null;
      const candidate = asArray(state && state.memories).find((m) => m.id === id) || null;
      const label = candidate ? ((MEM_STATUS[candidate.status] && MEM_STATUS[candidate.status].label) || candidate.status || '待确认') : '待确认';
      return { id, candidate, status: candidate ? candidate.status : 'candidate', label };
    }
    function archiveSummaryPreview(record, state, sessions) {
      const snapshot = record && record.archiveSnapshot ? record.archiveSnapshot : null;
      const title = clipDisplayTitle('会话归档摘要：' + currentSessionTitle(record, asArray(sessions)), 80);
      const lines = ['## 来源索引'];
      let seq = 0;
      if (snapshot) {
        seq += 1;
        lines.push(`${seq}. 归档快照 ${snapshot.id}（${snapshot.sourceLabel || '归档生成'}，${snapshot.createdAt || '时间未记录'}）。`);
        for (const task of asArray(snapshot.taskIndex)) {
          seq += 1;
          lines.push(`${seq}. 任务 ${task.id}「${task.title}」：${task.statusLabel || task.status}`);
        }
        for (const req of asArray(snapshot.requirementIndex)) {
          seq += 1;
          lines.push(`${seq}. 需求 ${req.id}「${req.title}」：${req.statusLabel || req.status}`);
        }
      } else {
        lines.push('1. 尚未生成归档快照。');
      }
      lines.push('');
      lines.push('## 已获准结论');
      const conclusions = [];
      for (const memory of asArray(state && state.memories)) {
        if (memory && memory.sourceSessionId === record.id && memory.status === 'active' && !memory.archivedAt) {
          conclusions.push(`${memory.id}「${memory.title}」：${clipDisplayTitle(memory.content, 180)}`);
        }
      }
      for (const task of asArray(snapshot && snapshot.taskIndex)) {
        if (task.status === 'done' && task.summary) conclusions.push(`${task.id}「${task.title}」结果：${task.summary}`);
      }
      if (conclusions.length) conclusions.slice(0, 8).forEach((item, index) => lines.push(`${index + 1}. ${item}`));
      else lines.push('1. 暂无已获准结论，请根据来源索引人工补充，不要直接复制私有记忆正文。');
      lines.push('');
      lines.push('## 遗留与边界');
      // Only task-level pending items belong in a summary candidate; private
      // todo/question titles stay in the private snapshot, never in this prefill.
      const pending = asArray(snapshot && snapshot.taskIndex)
        .filter((task) => task && !['done', 'cancelled', 'failed'].includes(task.status))
        .slice(0, 6)
        .map((task) => `${task.id}「${task.title}」：${task.statusLabel || task.status}`);
      if (pending.length) pending.forEach((item, index) => lines.push(`${index + 1}. ${item}`));
      else lines.push('1. 暂无遗留项；如无需补充可精简内容后创建候选。');
      lines.push(`${pending.length + 1}. 本候选为待确认状态，不自动生效、不覆盖已生效的需求/项目总结；私有记忆正文不在本摘要中。`);
      return { title, content: lines.join('\n') };
    }
    function SessionMemoryCard({ memory, task, meta, actions }) {
      const content = String((memory && memory.content) || '');
      const long = sessionMemoryIsLong(content);
      const [expanded, setExpanded] = React.useState(!long);
      const metaItems = (meta || []).filter(Boolean);
      const actionItems = (actions || []).filter(Boolean);
      return h('div', { className: 'wh-mem-card' + (long ? ' collapsible' : '') + (expanded ? ' expanded' : '') },
        h('div', { className: 'wh-mem-title', role: 'heading', 'aria-level': 4 }, sessionMemoryTitle(memory, task)),
        metaItems.length ? h('div', { className: 'wh-mem-meta' }, metaItems) : null,
        long && !expanded
          ? h('div', { className: 'wh-mem-preview' }, sessionMemoryPreview(content, 200))
          : h('div', { className: 'wh-mem-body' }, h(StructuredDescription, { text: content })),
        (long || actionItems.length)
          ? h('div', { className: 'wh-mem-foot' },
              actionItems.length ? h('div', { className: 'wh-mem-actions' }, actionItems) : null,
              long ? h('button', { type: 'button', className: 'wh-btn xs ghost wh-mem-toggle', 'aria-expanded': expanded, onClick: () => setExpanded((value) => !value) }, expanded ? '收起全文' : '展开全文') : null,
            )
          : null,
      );
    }
    function SessionLinks({ links, idx, openTask, openReq }) {
      const [historyOpen, setHistoryOpen] = React.useState(false);
      const rows = (links || []).map((link) => ({
        link,
        target: link.targetType === 'task' ? idx.taskMap.get(link.targetId) : idx.reqMap.get(link.targetId),
      }));
      const current = rows
        .filter((row) => !sessionLinkHistory(row.link, row.target))
        .sort((a, b) => String(a.link.createdAt || '').localeCompare(String(b.link.createdAt || '')));
      const history = rows
        .filter((row) => sessionLinkHistory(row.link, row.target))
        .sort((a, b) => String(b.link.createdAt || '').localeCompare(String(a.link.createdAt || '')));
      const rowNode = (row, prefix) => {
        const { link, target } = row;
        const info = sessionLinkDisplay(link, target);
        const title = target ? target.title : '（对象未找到）';
        const statusMap = link.targetType === 'task' ? TASK_STATUS : REQ_STATUS;
        const status = target ? ((statusMap[target.status] && statusMap[target.status].label) || target.status || '—') : '对象未找到';
        const typeLabel = link.targetType === 'task' ? '任务' : '需求';
        const open = target ? () => (link.targetType === 'task' ? openTask(link.targetId) : openReq(link.targetId)) : null;
        return h('button', {
          key: prefix + link.id,
          type: 'button',
          className: 'wh-slink-row' + (target ? '' : ' missing'),
          disabled: !target,
          title: title + ' · ' + (info.label || link.relation || '关联') + (target ? ' · ' + status : ''),
          onClick: open || undefined,
        },
          h('span', { className: 'wh-slink-main' },
            h('span', { className: 'wh-slink-title' }, title),
            h('span', { className: 'wh-slink-meta' },
              h('span', { className: 'wh-slink-id' }, link.targetId),
              h('span', {}, info.label || link.relation || '关联'),
              h('span', {}, status),
              h('span', { className: 'wh-slink-type' }, typeLabel),
            ),
          ),
          target ? h('span', { className: 'wh-slink-go', 'aria-hidden': true }, '↗') : null,
        );
      };
      if (rows.length === 0) return h('div', { className: 'wh-slink-empty' }, '暂无任务/需求关联');
      return h('div', { className: 'wh-slink-block' },
        current.length > 0
          ? h('div', { className: 'wh-slink-list' }, current.map((row) => rowNode(row, 'cur:')))
          : h('div', { className: 'wh-slink-empty' }, '当前没有进行中的关联'),
        history.length > 0
          ? h(React.Fragment, null,
              h('button', {
                type: 'button', className: 'wh-slink-toggle', 'aria-expanded': historyOpen,
                onClick: () => setHistoryOpen((value) => !value),
              },
                h('span', {}, historyOpen ? '收起历史关联' : '历史关联 ' + history.length + ' 项'),
                h('span', { className: 'wh-slink-toggle-hint' }, '此前执行 / 新建'),
                h('span', { className: 'wh-slink-chev' }, historyOpen ? '▴' : '▾'),
              ),
              historyOpen
                ? h('div', { className: 'wh-slink-history' }, history.map((row) => rowNode(row, 'his:')))
                : null,
            )
          : null,
      );
    }
    /** All relationships of a project memory, derived from the existing state. */
    function projectRelations(mem, idx) {
      const tasks = idx.tasks;
      const sourceTask = mem.sourceTaskId ? idx.taskMap.get(mem.sourceTaskId) || null : null;
      const citedTasks = tasks.filter((t) => asArray(t.memoryRefs && t.memoryRefs.cited).indexOf(mem.id) >= 0);
      const producedTasks = tasks.filter((t) => asArray(t.memoryRefs && t.memoryRefs.produced).indexOf(mem.id) >= 0);
      const sourceReq = mem.sourceRequirementId ? idx.reqMap.get(mem.sourceRequirementId) || null : null;
      const reqIds = [];
      for (const t of citedTasks.concat(producedTasks)) {
        if (t.requirementId && reqIds.indexOf(t.requirementId) < 0) reqIds.push(t.requirementId);
      }
      if (sourceReq && reqIds.indexOf(sourceReq.id) < 0) reqIds.push(sourceReq.id);
      const reqs = reqIds.map((id) => idx.reqMap.get(id)).filter(Boolean);
      return {
        sourceTask, sourceReq, citedTasks, producedTasks, reqs,
        supersedesMem: mem.supersedes ? idx.memMap.get(mem.supersedes) || null : null,
        supersededByMem: mem.supersededBy ? idx.memMap.get(mem.supersededBy) || null : null,
      };
    }
    function memoryRefCount(mem, idx) {
      let n = 0;
      for (const t of idx.tasks) {
        if (asArray(t.memoryRefs && t.memoryRefs.cited).indexOf(mem.id) >= 0) n += 1;
      }
      return n;
    }
    function scopeLabelOf(mem, modules) {
      if (mem.scope === 'module') {
        const m = asArray(modules).find((x) => x.id === mem.moduleId);
        return '模块 ' + (m ? m.name : (mem.moduleId || '未指定'));
      }
      return '工作区通用';
    }
    function routingSuggestions(task, state) {
      if (!task) return [];
      if (state && state.routing && Array.isArray(state.routing[task.id]) && state.routing[task.id].length > 0) {
        return state.routing[task.id].slice().sort((a, b) => (b.score || 0) - (a.score || 0));
      }
      const tasks = asArray(state && state.tasks).filter((t) => !t.archivedAt && t.id !== task.id);
      const hosts = tasks.filter((t) => ['assigned', 'in_progress', 'blocked', 'review'].includes(t.status) && t.executor && t.executor.kind === 'session' && t.executor.sessionId);
      const sameModule = task.moduleId ? hosts.filter((t) => t.moduleId === task.moduleId) : [];
      const sameReq = task.requirementId ? hosts.filter((t) => t.requirementId === task.requirementId) : [];
      const sameTags = asArray(task.tags).length ? hosts.filter((t) => asArray(t.tags).some((tag) => asArray(task.tags).indexOf(tag) >= 0)) : [];
      const hostPick = sameModule[0] || sameReq[0] || sameTags[0] || null;
      const out = [];
      const add = (kind, label, reason, score) => out.push({ kind, label, reason, score });

      let indepScore = 1;
      const indepReasons = [];
      if (task.type === 'refactor') { indepScore += 4; indepReasons.push('重构通常需要独立分支与完整回归'); }
      if (task.size === 'L') { indepScore += 4; indepReasons.push('规模为 L，适合独立会话 + worktree'); }
      if (task.type === 'bug' && (task.priority === 'P0' || task.priority === 'P1')) {
        indepScore += 4;
        indepReasons.push(task.priority + ' 缺陷优先独立隔离、便于追踪');
      }
      if (task.type === 'feature' && task.size === 'M' && !hostPick) { indepScore += 1; indepReasons.push('中等规模功能需要独立实现与自检'); }
      if (task.size === 'M' && !hostPick && !indepReasons.length) { indepScore += 1; indepReasons.push('需要稳定的独立执行上下文'); }
      if (!indepReasons.length) indepReasons.push('需要可随时打开接管的独立执行会话');
      add('session', '独立会话 + worktree', indepReasons.slice(0, 2).join('；'), indepScore);

      let subScore = 1;
      const subReasons = [];
      if (task.type === 'research') { subScore += 4; subReasons.push('调研类任务以子代理分析为主，无需单独分支'); }
      if (task.type === 'docs' || task.type === 'chore') { subScore += 2; subReasons.push('文档/杂务通常自包含，适合由子代理在主会话下完成'); }
      if (task.size === 'S') { subScore += 2; subReasons.push('规模为 S，可由子代理快速完成'); }
      if (task.size === 'M' && task.type !== 'refactor' && !hostPick) { subScore += 1; subReasons.push('中等规模且自包含，可由子代理执行'); }
      if (task.type === 'bug' && (task.priority === 'P0' || task.priority === 'P1')) subScore -= 3;
      if (!subReasons.length) subReasons.push('自包含、无需隔离，可在当前会话下由子代理执行');
      add('subagent', '子代理', subReasons.slice(0, 2).join('；'), subScore);

      if (hostPick) {
        let hostScore = 2;
        const hostReasons = [];
        if (sameModule.length) { hostScore += 4; hostReasons.push('与 ' + hostPick.id + ' 处于同一模块'); }
        else if (sameReq.length) { hostScore += 3; hostReasons.push('与 ' + hostPick.id + ' 属于同一需求'); }
        else { hostScore += 2; hostReasons.push('与 ' + hostPick.id + ' 有共同标签'); }
        if (['S', 'M'].includes(task.size)) hostScore += 1;
        if (task.type === 'refactor' || task.size === 'L') hostScore -= 4;
        if (hostPick.status === 'review') hostScore -= 1;
        add('attach', '并入 ' + hostPick.id + ' 的会话', hostReasons.join('；') + '，可复用会话与 worktree', hostScore);
      }

      let poolScore = 0;
      const poolReasons = [];
      if (task.priority === 'P3') { poolScore += 2; poolReasons.push('优先级为 P3，可放入待认领池等待合适执行者'); }
      else if (!hostPick && (task.size === 'S' || !task.size)) { poolScore += 2; poolReasons.push('任务较小，可稍后安排'); }
      if (!poolReasons.length) poolReasons.push('暂时不确定由谁执行时，可放入共享认领池');
      add('pool', '待认领池', poolReasons.join('；'), poolScore);

      out.sort((a, b) => b.score - a.score);
      return out;
    }
    function IncompleteChecklistNote({ task }) {
      const items = asArray(task && task.checklist).filter((item) => !item.done);
      if (items.length === 0) return null;
      return h('div', { className: 'wh-banner warn', style: { margin: '0 0 8px', whiteSpace: 'normal' } },
        '检查项还有 ' + items.length + ' 项未勾选：' + items.map((item) => item.text).join('、') + '。仍可验收，但请确认这些检查项已无必要。',
      );
    }
    function acceptanceStepsOf(task) {
      return asArray(task && task.acceptanceSteps);
    }
    function currentSubmissionOf(task) {
      return task && ['review', 'done'].includes(task.status) && task.result ? task.result : null;
    }

    function submissionVersionOf(result) {
      const raw = result?.submissionVersion;
      const version = typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw)) ? Number(raw) : NaN;
      return Number.isSafeInteger(version) && version > 0 ? version : null;
    }

    function submissionVersionLabel(version) {
      return version === null ? '旧版 · 未记录稿次' : '第 ' + version + ' 稿';
    }

    const DELEGATED_REVIEW_STATUS = Object.freeze({
      eligible: { label: '可委托评审', color: 'accent', tone: 'run' },
      queued: { label: '待独立评审', color: 'amber', tone: 'amber' },
      claimed: { label: '独立评审已接单', color: 'accent', tone: 'run' },
      manual: { label: '待人工验收', color: 'amber', tone: 'amber' },
      changes_requested: { label: '评审需修改', color: 'red', tone: 'red' },
      insufficient_evidence: { label: '评审证据不足', color: 'amber', tone: 'amber' },
      passed: { label: '已完成 · 评审验收通过', color: 'good', tone: 'done' },
      covered: { label: '已完成 · 随整功能归集', color: 'good', tone: 'done' },
    });
    const DELEGATED_PENDING_STATES = new Set(['queued', 'claimed', 'changes_requested', 'insufficient_evidence']);
    const DELEGATED_TASK_TYPES = ['docs', 'research'];
    const DEVELOPMENT_TASK_TYPES = ['feature', 'bug'];
    const DELEGATED_EVIDENCE_LABEL = Object.freeze({ summary: '提交摘要', tests: '验证证据' });
    const DELEGATED_SUBMIT_NOTE = '在这里提交会进入人工验收，不会进入独立评审队列。要走委托，请让当前执行会话本人提交，并明确声明不涉及发布。';

    function delegatedReviewPresentation(task) {
      const view = task?.delegatedReview;
      const state = view?.state;
      if (!Object.hasOwn(DELEGATED_REVIEW_STATUS, state)) return null;
      if (state === 'passed' ? !currentDelegatedReviewReceiptOf(task)
          : state === 'covered' ? task?.status !== 'done' : ['done', 'cancelled', 'failed'].includes(task?.status)) return null;
      const primary = view.memberOfFeature || view.primaryTaskId;
      const label = state === 'covered' ? '已完成 · 随整功能归集'
        : primary && task.status === 'review' ? '等待整功能验收'
          : view.reason === 'development-owner-decision' ? '待用户决定验收方式'
            : view.reason === 'development-unit-missing' ? (view.workspaceMode ? '未登记授权范围 · 按人工' : '待协调者登记整功能') : null;
      return { state, ...DELEGATED_REVIEW_STATUS[state], ...(label ? { label, ...(state !== 'covered' ? { tone: 'amber' } : {}) } : {}),
        reasonLabel: view.reason === 'development-owner-decision' ? '请到「设置 → 委托评审 → 功能开发」核对整功能并选择验收方式。'
          : primary && task.status === 'review' ? '成员已提交，请从主任务核对整功能。' : typeof view.reasonLabel === 'string' ? view.reasonLabel : '',
        outcomeComment: typeof view.outcomeComment === 'string' ? view.outcomeComment : '' };
    }

    function developmentAcceptanceBlocked(task) {
      return !!(task?.delegatedReview?.memberOfFeature || task?.delegatedReview?.primaryTaskId || task?.delegatedReview?.reason === 'development-owner-decision');
    }

    function delegatedManualOnCreateAvailable(mode, type, requirementId) {
      return mode === 'create' && DELEGATED_TASK_TYPES.includes(type) && !!requirementId;
    }

    function isDelegatedFirstClaim(task) {
      return !task?.archivedAt && task?.status === 'unclaimed' && !task.startedAt
        && task.delegatedReview?.state === 'eligible';
    }

    function shouldWarnDelegatedClaim(task) {
      return isDelegatedFirstClaim(task) && ['criteria-missing', 'criteria-unconfirmed', 'development-owner-decision', 'development-unit-missing'].includes(task.delegatedReview.reason);
    }

    function isDelegatedSubmissionCandidate(task) {
      return task?.status === 'in_progress' && !task.archivedAt && task.delegatedReview?.state === 'eligible';
    }

    function delegatedReceiptOfSubmission(submission) {
      const version = submission?.submissionVersion;
      const receipt = submission?.delegatedReviewReceipt;
      return Number.isSafeInteger(version) && version > 0 && receipt?.source === 'delegated'
        && receipt.submissionVersion === version ? receipt : null;
    }

    function currentDelegatedReviewReceiptOf(task) {
      return task?.status === 'done' ? delegatedReceiptOfSubmission(task.result) : null;
    }

    function delegatedManualSnapshot(task, workspaceId) {
      if (!workspaceId || !task?.id || task.archivedAt || developmentAcceptanceBlocked(task) || task.delegatedReview?.reason === 'development-unit-missing') return null;
      const state = task.delegatedReview?.state;
      const inReview = task.status === 'review' && DELEGATED_PENDING_STATES.has(state);
      const eligible = ['unclaimed', 'assigned', 'in_progress', 'blocked'].includes(task.status) && state === 'eligible';
      const version = task.result?.submissionVersion ?? 0;
      if ((!inReview && !eligible) || !Number.isSafeInteger(version) || version < (inReview ? 1 : 0)) return null;
      return { workspaceId, taskId: task.id, status: task.status, submissionVersion: version };
    }

    function historicalSubmissionsOf(task) {
      const prior = asArray(task?.submissions);
      const history = (prior.length ? prior : asArray(task?.evidenceHistory)).filter(Boolean).slice().reverse();
      const latest = task?.result;
      if (!latest) return history;
      const version = submissionVersionOf(latest);
      const other = history.filter((item) => version === null || submissionVersionOf(item) !== version);
      // The previous result is still populated in some Host snapshots after a return,
      // withdrawal, retry, or reopen. It belongs to history, never to the next review.
      return currentSubmissionOf(task) ? other : [latest, ...other];
    }

    function userReceiptMatchesSubmission(receipt, submission, allowLegacy = false) {
      const version = submissionVersionOf(submission);
      return !!submission && (allowLegacy || version !== null) && receipt?.source === 'user'
        && receipt.submissionVersion === version
        && typeof receipt.actorLabel === 'string' && receipt.actorLabel.trim()
        && typeof receipt.at === 'string' && Number.isFinite(Date.parse(receipt.at));
    }

    function currentAcceptanceReceiptOf(task) {
      const receipt = task?.acceptanceReceipt;
      return task?.status === 'done' && userReceiptMatchesSubmission(receipt, task.result, true) ? receipt : null;
    }

    function userReceiptOfSubmission(task, submission) {
      return [submission?.acceptanceReceipt, task?.acceptanceReceipt, ...asArray(task?.acceptanceReceiptHistory).slice().reverse()]
        .find((receipt) => userReceiptMatchesSubmission(receipt, submission)) || null;
    }

    function historicalUserReceiptsWithoutVersion(task) {
      const current = currentAcceptanceReceiptOf(task);
      const unique = new Map();
      for (const receipt of [task?.acceptanceReceipt, ...asArray(task?.acceptanceReceiptHistory).slice().reverse()]) {
        if (receipt?.source !== 'user' || receipt.submissionVersion !== null || typeof receipt.actorLabel !== 'string' || !receipt.actorLabel.trim()
          || typeof receipt.at !== 'string' || !Number.isFinite(Date.parse(receipt.at))) continue;
        if (receipt.actorLabel === current?.actorLabel && receipt.at === current?.at) continue;
        unique.set(JSON.stringify([receipt.actorLabel, receipt.at]), receipt);
      }
      return [...unique.values()];
    }

    function acceptanceReminderInfo(task) {
      const steps = acceptanceStepsOf(task);
      const total = steps.length;
      const done = steps.filter((s) => s.done).length;
      const remaining = Math.max(0, total - done);
      if (!task) return { state: 'none', total: 0, done: 0, remaining: 0, text: '未选择任务。' };
      if (total === 0) {
        return { state: 'none', total, done, remaining, text: '本任务未填写人工验收步骤；可依据验收标准核查，如需补充请先退回修改。' };
      }
      if (task.status === 'done') {
        return { state: 'done', total, done, remaining, text: '验收已完成；人工验收步骤与勾选保留为记录。' };
      }
      if (task.status === 'review') {
        if (remaining > 0) {
          return { state: 'review-partial', total, done, remaining, text: '还有 ' + remaining + ' 项人工验收步骤未确认。' };
        }
        return { state: 'review-all-checked', total, done, remaining: 0, text: '人工步骤已全部确认，待用户验收。' };
      }
      if (task.status === 'in_progress' || task.status === 'assigned') {
        return {
          state: 'pre-submit', total, done, remaining,
          text: remaining > 0 ? '提交前可编辑或补充人工验收步骤。' : '人工验收步骤已填写；提交后锁定步骤正文，待验收时再逐项确认。',
        };
      }
      return {
        state: 'locked', total, done, remaining,
        text: '提交后人工验收步骤正文已锁定；' + (remaining > 0 ? '还有 ' + remaining + ' 项待确认。' : '全部已确认。'),
      };
    }
    function displayedSubmissionVersion(task) {
      return submissionVersionOf(currentSubmissionOf(task));
    }

    function isAcceptanceSnapshotCurrent(task, taskId, submissionVersion) {
      return task?.id === taskId && task?.status === 'review' && !task.archivedAt && !!task.result
        && displayedSubmissionVersion(task) === submissionVersion;
    }

    function captureAcceptanceSnapshot(task, workspaceId, tasks = []) {
      const steps = acceptanceStepsOf(task);
      const remaining = steps.filter((step) => !step.done)
        .map(({ id, action, expect, note }) => ({ id, action, expect, note }));
      const feature = task.delegatedReview?.featureAcceptance;
      return {
        workspaceId, taskId: task.id, submissionVersion: displayedSubmissionVersion(task),
        remaining, remainingStepIds: remaining.map((step) => step.id), total: steps.length,
        ...(feature ? { feature: { ...feature, members: asArray(feature.members).map((member) => ({ ...member,
          title: tasks.find(({ id }) => id === member.id)?.title || '' })) } } : {}),
      };
    }

    function acceptanceSnapshotMatches(task, workspaceId, snapshot) {
      if (workspaceId !== snapshot.workspaceId || !isAcceptanceSnapshotCurrent(task, snapshot.taskId, snapshot.submissionVersion) || developmentAcceptanceBlocked(task)) return false;
      if ((task.delegatedReview?.featureAcceptance?.key ?? null) !== (snapshot.feature?.key ?? null)) return false;
      const ids = acceptanceStepsOf(task).filter((step) => !step.done).map((step) => step.id);
      const original = new Set(snapshot.remainingStepIds);
      const current = new Set(ids);
      return ids.length === snapshot.remainingStepIds.length && original.size === current.size
        && Array.from(current).every((id) => original.has(id));
    }

    function acceptanceRequestOf(snapshot) {
      const payload = { id: snapshot.taskId, expected_submission_version: snapshot.submissionVersion };
      if (snapshot.feature) {
        if (snapshot.feature.pending || !snapshot.feature.key || !snapshot.feature.members?.length || snapshot.submissionVersion === null) return null;
        payload.expected_development_group_key = snapshot.feature.key;
      }
      const ids = snapshot.remainingStepIds;
      if (snapshot.submissionVersion === null) return payload;
      if (!ids.length) return { ...payload, expected_remaining_step_ids: [] };
      if (ids.some((id) => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length) return null;
      return { ...payload, bulk_confirm_remaining: true, expected_remaining_step_ids: ids.slice() };
    }

    function observedSubmission(task, workspaceId) {
      return { taskId: task.id, workspaceId, submissionVersion: displayedSubmissionVersion(task) };
    }

    function observedSubmissionMatches(task, workspaceId, dialog) {
      return !!currentSubmissionOf(task) && !task.archivedAt && task.id === dialog.taskId
        && workspaceId === dialog.workspaceId && displayedSubmissionVersion(task) === dialog.submissionVersion;
    }

    function acceptanceConsensusOf(task) {
      if (task?.status !== 'review') return null;
      return task.consensus?.submission || (task.consensus?.required ? {
        state: 'unverifiable',
        blocker: '无法核对这次提交绑定的共识稿件。请撤回或退回修改，重新复核后再提交。',
      } : null);
    }

    function ConsensusBindingText({ binding }) {
      const people = asArray(binding.approvals).map((approval) => approval.reviewerLabel || '协作者');
      return h('div', { className: 'wh-form-note' },
        '提交时的共识稿：' + (binding.draftLabel || binding.draftId) + '（' + binding.draftId + ' · 版本 ' + binding.draftVersion + '）',
        people.length ? h('div', {}, '提交时已同意：' + people.join('、') + '。后续协作者身份变化不改变这次提交的复核证据。') : null,
      );
    }

    function AcceptanceConsensusNote({ task }) {
      const submission = acceptanceConsensusOf(task);
      if (submission?.state === 'unverifiable') return h('div', { className: 'wh-form-err' }, submission.blocker);
      if (submission?.state !== 'bound') return null;
      return h(ConsensusBindingText, { binding: {
        draftId: submission.draft.id, draftVersion: submission.draft.version,
        draftLabel: submission.draft.label, approvals: submission.approvals,
      } });
    }

    function AcceptanceStepsNote({ task, snapshot, bulk }) {
      const steps = acceptanceStepsOf(task);
      const info = acceptanceReminderInfo(task);
      if (info.state === 'none') {
        return h('div', { className: 'wh-acc-callout none' }, info.text);
      }
      if (info.remaining === 0) {
        return h('div', { className: 'wh-acc-callout ok' },
          h('b', {}, info.text + '（' + info.done + ' / ' + info.total + ' 已确认）'),
          info.state === 'done'
            ? ' 步骤与勾选状态保留在任务中作为验收记录。'
            : ' 全部确认只表示人工步骤已核对；确认验收后任务才完成。',
        );
      }
      const open = snapshot ? snapshot.remaining : steps.filter((s) => !s.done);
      return h('div', { className: 'wh-acc-callout warn' },
        h('b', {}, info.text + '（已确认 ' + (snapshot ? snapshot.total - open.length : info.done) + ' / ' + (snapshot?.total ?? info.total) + '）'),
        h('ul', {}, open.map((s, index) => h('li', { key: s.id || index }, s.action,
          snapshot && s.expect ? h('div', {}, '应看到：' + s.expect) : null,
          snapshot && s.note ? h('div', {}, '注意：' + s.note) : null,
        ))),
        h('div', { className: 'wnote' }, bulk
          ? '仅在核对过这些步骤后确认。以上步骤将记为已确认，并同时验收本次提交。'
          : snapshot && snapshot.submissionVersion === null
            ? '旧版提交缺少稿次，不能批量确认。可返回逐项核对；直接验收不会勾选剩余项。'
            : '请先核对人工步骤；确认验收后任务才完成。'),
      );
    }
    const SEARCH_FIELD_CHOICES = [
      ['all', '字段：全部', null],
      ['title', '字段：标题', ['title']],
      ['prompt', '字段：用户消息', ['prompt']],
      ['response', '字段：回复', ['response']],
      ['tool-call', '字段：工具调用', ['tool-call']],
      ['tool-result', '字段：工具结果', ['tool-result']],
      ['thinking', '字段：思考', ['thinking']],
    ];
    function timeRangeStart(key) {
      const spans = { '24h': 24 * 60 * 60 * 1000, '7d': 7 * 24 * 60 * 60 * 1000, '30d': 30 * 24 * 60 * 60 * 1000 };
      return spans[key] ? Date.now() - spans[key] : 0;
    }
    function dateInputMs(value, endOfDay) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
      if (!m) return null;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
      const t = d.getTime();
      return Number.isFinite(t) ? t : null;
    }
    function normalizeSearchText(value) {
      return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().toLowerCase();
    }
    function searchSnippetFragments(snippet) {
      const normalized = String(snippet == null ? '' : snippet).replace(/\.\.\./g, '…');
      const pieces = normalized.split(/[…]|\n+/).map(normalizeSearchText).filter((s) => s.length >= 3);
      const whole = normalizeSearchText(normalized);
      if (pieces.length === 0 && whole.length >= 2) pieces.push(whole);
      return [...new Set(pieces)].sort((a, b) => b.length - a.length).slice(0, 3);
    }
    function showGlobalToast(text, isError) {
      try {
        const el = document.createElement('div');
        el.className = 'wh-embed';
        el.setAttribute('role', isError ? 'alert' : 'status');
        el.textContent = String(text);
        Object.assign(el.style, {
          position: 'fixed', left: '50%', bottom: '104px', transform: 'translateX(-50%)', zIndex: '9999',
          maxWidth: 'min(620px, 86vw)', padding: '9px 12px', borderRadius: '9px',
          background: 'var(--wh-raised)', border: '1px solid var(--wh-border)',
          color: isError ? 'var(--wh-red-text)' : 'var(--wh-text)', fontSize: '12px', lineHeight: '1.5',
          boxShadow: '0 6px 22px rgba(0,0,0,.24)', pointerEvents: 'none', textAlign: 'center',
        });
        document.body.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch (e) { /* ignore */ } }, 4200);
      } catch (e) { /* DOM unavailable */ }
    }
    function locateSearchHit(item) {
      const sid = item && item.sessionId;
      if (!sid) return;
      const fragments = searchSnippetFragments(item.match && item.match.snippet);
      if (!tryOpenSession(sid)) {
        showGlobalToast('无法打开会话进行定位', true);
        return;
      }
      if (fragments.length === 0) {
        showGlobalToast('已打开会话；该命中没有可用于定位的摘要片段。');
        return;
      }
      let cancelled = false;
      let tries = 0;
      let timer = null;
      const stop = () => { cancelled = true; if (timer) { clearTimeout(timer); timer = null; } };
      const tick = () => {
        if (cancelled) return;
        let row = null;
        try {
          let nodes = document.querySelectorAll('[data-chat-node-key]');
          if (nodes.length === 0) nodes = document.querySelectorAll('[data-chat-turn]');
          for (const node of nodes) {
            const text = normalizeSearchText(node.innerText || node.textContent || '');
            if (text && fragments.some((frag) => text.includes(frag))) { row = node; break; }
          }
        } catch (e) { row = null; }
        if (row) {
          stop();
          try { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { try { row.scrollIntoView(); } catch (err) { /* ignore */ } }
          try {
            if (typeof row.animate === 'function') {
              row.animate(
                [{ boxShadow: '0 0 0 2px var(--dsw-alias-brand-primary, #5b7cfa)', borderRadius: '10px' }, { boxShadow: '0 0 0 2px transparent', borderRadius: '10px' }],
                { duration: 2400, easing: 'ease-out' },
              );
            }
          } catch (e) { /* ignore */ }
          showGlobalToast('已定位到匹配消息');
          return;
        }
        tries += 1;
        if (tries > 28) {
          stop();
          showGlobalToast('已打开会话，但未能在当前视图中定位到命中消息（可能尚未加载到该位置或摘要不完整）。');
          return;
        }
        timer = setTimeout(tick, 250);
      };
      timer = setTimeout(tick, 650);
    }
    async function fetchJson(url, options) {
      const res = await fetch(url, options);
      const text = await res.text();
      let data;
      try {
        data = text ? JSON.parse(text) : null;
      } catch (e) {
        throw Object.assign(new Error('服务返回无法解析（' + res.status + '）'), { status: res.status });
      }
      if (!res.ok || (data && data.ok === false)) {
        throw Object.assign(new Error((data && data.error) || ('请求失败（' + res.status + '）')), { status: res.status, code: data?.code });
      }
      return data;
    }
    function postJson(path, body, signal) {
      return fetchJson(ROUTE + path, {
        method: 'POST',
        headers: { 'x-workspace-hub': '1', 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
        signal,
      });
    }
    async function delegatedReviewRequest(workspaceId, action, payload = {}, signal) {
      if (!workspaceId || !['policy', 'set_policy', 'force_manual', 'development_policy', 'set_development_policy',
        'workspace_development_policy', 'set_workspace_development_policy', 'decide_development_unit', 'development_receipt'].includes(action)) {
        throw new Error('缺少委托评审操作范围。');
      }
      const response = await postJson('/delegated-review', { workspaceId, action, payload }, signal);
      if (response?.ok !== true) throw new Error('服务未确认委托评审操作。');
      return response;
    }

    const emptyDevelopmentChain = (id = 'chain-1') => ({ id, title: '', paths: [] });
    const emptyDevelopmentScope = (requirementId) => ({ requirementId, repository: '', chains: [emptyDevelopmentChain()], manualPaths: [] });
    const developmentChainId = /^[a-z0-9][a-z0-9_-]{0,47}$/u;
    const delegatedScopeToken = /^[0-9a-f]{64}$/u;

    function selectedDevelopmentScopes(draft) {
      return draft.requirementIds.map((id) => draft.developmentScopes.find((scope) => scope.requirementId === id) || emptyDevelopmentScope(id));
    }

    function developmentPath(value, repository = false) {
      return (repository && value === '.') || (typeof value === 'string' && value.length > 0 && value.length <= 400
        && value === value.trim() && value === value.normalize('NFC') && !/[\\:\x00-\x1f\x7f<>"|?*]/u.test(value)
        && value.split('/').every((part) => part && part !== '.' && part !== '..' && !/[ .]$/u.test(part)
          && !/^(?:\.git|con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part)));
    }

    function developmentPaths(lines) {
      return lines.filter((line) => line.trim());
    }

    function developmentScopeError(draft) {
      for (const { requirementId, repository, chains, manualPaths } of selectedDevelopmentScopes(draft)) {
        const message = (detail) => requirementId + '：' + detail;
        if (!developmentPath(repository, true)) return message('请用工作区相对路径填写仓库；工作区自身是仓库时请填写「.」。');
        if (!chains.length || chains.length > 12) return message('请填写 1 到 12 条业务链路。');
        const usedIds = new Set();
        const approved = [];
        for (const { id, title, paths } of chains) {
          if (!developmentChainId.test(id) || usedIds.has(id) || !title.trim() || title.trim().length > 100) {
            return message('各链路需有不同的标识及名称。标识用小写字母、数字、连字符或下划线。');
          }
          usedIds.add(id);
          const entries = developmentPaths(paths);
          if (!entries.length || entries.length > 40 || entries.some((entry) => !developmentPath(entry))) {
            return message('请为每条链路填写 1 到 40 个仓库相对目录；每行一个，使用 /，不含上级路径或首尾空格。');
          }
          for (const entry of entries) {
            const path = entry.toLowerCase().normalize('NFC');
            if (approved.some((earlier) => earlier === path || earlier.startsWith(path + '/') || path.startsWith(earlier + '/'))) {
              return message('链路目录不能重复或互相包含（不区分大小写）。');
            }
            approved.push(path);
          }
        }
        const manual = developmentPaths(manualPaths);
        if (manual.length > 40 || new Set(manual).size !== manual.length || manual.some((entry) => !developmentPath(entry))) {
          return message('人工例外最多 40 个不重复的仓库相对目录；每行一个。');
        }
      }
      return '';
    }

    function delegatedPolicyPayload(policy, reviewedScopes = [], development = false) {
      const base = { expected_version: policy.version, confirm: true, enabled: policy.enabled };
      if (!policy.enabled) return base;
      return { ...base, requirement_ids: policy.requirementIds.slice(), types: policy.types.slice(),
        expected_scopes: reviewedScopes.map(({ id, token }) => ({ id, token })),
        reviewer_session_ids: policy.reviewerSessionIds.slice(),
        hard_rules: policy.hardRules.map(({ expect, evidence }) => ({ expect: expect.trim(), evidence })),
        ...(development ? { development_scopes: selectedDevelopmentScopes(policy).map(({ requirementId, repository, chains, manualPaths }) => ({
          requirementId, repository, chains: chains.map(({ id, title, paths }) => ({ id, title: title.trim(), paths: developmentPaths(paths) })),
          manualPaths: developmentPaths(manualPaths),
        })) } : {}) };
    }

    function isDelegatedPolicy(policy) {
      return Number.isSafeInteger(policy?.version) && policy.version >= 0 && typeof policy.enabled === 'boolean'
        && (!policy.enabled || policy.version > 0)
        && ['requirementIds', 'types', 'reviewerSessionIds'].every((key) => Array.isArray(policy[key])
          && policy[key].every((id) => typeof id === 'string' && id.length > 0))
        && Array.isArray(policy.hardRules) && policy.hardRules.every((rule) => typeof rule?.expect === 'string'
          && Object.hasOwn(DELEGATED_EVIDENCE_LABEL, rule.evidence))
        && (!policy.enabled || !!(policy.requirementIds.length && policy.types.length && policy.hardRules.length));
    }

    function isDevelopmentPolicy(policy) {
      return isDelegatedPolicy(policy) && policy.types.every((type) => DEVELOPMENT_TASK_TYPES.includes(type))
        && Array.isArray(policy.developmentScopes) && policy.developmentScopes.length === policy.requirementIds.length
        && new Set(policy.developmentScopes.map((scope) => scope?.requirementId)).size === policy.requirementIds.length
        && policy.developmentScopes.every((scope) => policy.requirementIds.includes(scope?.requirementId)
          && typeof scope.repository === 'string' && Array.isArray(scope.manualPaths) && scope.manualPaths.every((path) => typeof path === 'string')
          && Array.isArray(scope.chains) && scope.chains.every((chain) => typeof chain?.id === 'string' && typeof chain.title === 'string'
            && Array.isArray(chain.paths) && chain.paths.every((path) => typeof path === 'string')))
        && (!policy.enabled || !developmentScopeError(policy));
    }

    const workspaceScopeText = (value) => typeof value === 'string' && !!value.trim();
    const workspaceScopeTexts = (value) => Array.isArray(value) && value.every(workspaceScopeText);
    const validWorkspaceRule = (rule) => workspaceScopeText(rule?.expect) && rule.expect.trim().length <= 500
      && typeof rule.evidence === 'string' && Object.hasOwn(DELEGATED_EVIDENCE_LABEL, rule.evidence);
    const validWorkspaceScope = (choice) => ['id', 'label', 'project', 'business', 'location', 'chainId', 'confirmationToken']
      .every((key) => workspaceScopeText(choice?.[key])) && delegatedScopeToken.test(choice.id) && delegatedScopeToken.test(choice.confirmationToken)
      && workspaceScopeTexts(choice.operations) && workspaceScopeTexts(choice.manualExceptions)
      && workspaceScopeTexts(choice.coverage) && workspaceScopeTexts(choice.manualPaths)
      && Array.isArray(choice.taskTypes) && choice.taskTypes.length > 0 && choice.taskTypes.every((type) => DEVELOPMENT_TASK_TYPES.includes(type));
    const visibleScopeCharacters = (value) => value.replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
      (ch) => '\\u{' + ch.codePointAt(0).toString(16) + '}');
    function workspaceLocationLabel(location) {
      // Raw subdirectory names must never alias a translated name for the root.
      const quoted = visibleScopeCharacters(JSON.stringify(location));
      return location === '.' ? '根目录（.）' : h(React.Fragment, null, '子目录：',
        h('bdi', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, quoted));
    }

    function isWorkspaceDevelopmentPolicy(policy) {
      return Number.isSafeInteger(policy?.version) && policy.version >= 0 && typeof policy.enabled === 'boolean'
        && (!policy.enabled || policy.version > 0) && ['workspace', 'legacy'].includes(policy.configuration)
        && workspaceScopeTexts(policy.selectedIds) && new Set(policy.selectedIds).size === policy.selectedIds.length
        && Array.isArray(policy.approvedScopes) && policy.approvedScopes.length === policy.selectedIds.length
        && policy.approvedScopes.every((entry) => validWorkspaceScope(entry) && policy.selectedIds.includes(entry.id))
        && new Set(policy.approvedScopes.map(({ id }) => id)).size === policy.approvedScopes.length
        && Array.isArray(policy.hardRules) && policy.hardRules.every((rule) => validWorkspaceRule(rule)
          && workspaceScopeText(rule.id) && rule.required === true);
    }

    function isWorkspaceDevelopmentRead(data) {
      return isWorkspaceDevelopmentPolicy(data.policy) && Array.isArray(data.defaults) && data.defaults.every(validWorkspaceRule)
        && Array.isArray(data.choices) && data.choices.every(validWorkspaceScope)
        && new Set(data.choices.map(({ id }) => id)).size === data.choices.length
        && Array.isArray(data.units) && data.units.every(isDevelopmentUnit)
        && data.routing?.limit === 2 && typeof data.routing.reuseSupported === 'boolean' && data.routing.automaticCreation === false;
    }

    function workspaceDevelopmentDraft({ policy, defaults }) {
      const rules = policy.configuration === 'workspace' && policy.hardRules.length ? policy.hardRules : defaults;
      return { enabled: policy.enabled, selectedIds: policy.configuration === 'workspace' ? policy.selectedIds : [],
        reviewedChanges: {}, hardRules: rules.map(({ expect, evidence }) => ({ expect, evidence })) };
    }

    function workspaceDevelopmentError(draft, choices, approvedScopes) {
      if (!draft.enabled) return '';
      if (!choices.length) return '没有可授权的业务链路。请协调会话准备业务清单。';
      if (!draft.selectedIds.length) return '请选择至少一条要授权的项目业务链路。';
      if (draft.selectedIds.some((id) => !choices.some((choice) => choice.id === id))) return '有已选链路不再可用，请取消勾选后重新核对。';
      if (approvedScopes.some((old) => draft.selectedIds.includes(old.id) && choices.some((choice) => choice.id === old.id
        && choice.confirmationToken !== old.confirmationToken && draft.reviewedChanges?.[old.id] !== choice.confirmationToken))) {
        return '已授权业务声明发生变化。请核对并采用新范围，或取消勾选。';
      }
      if (!draft.hardRules.length || draft.hardRules.length > 12 || draft.hardRules.some((rule) => !validWorkspaceRule(rule))) {
        return '请填写 1 到 12 条必过项（每条 500 字以内），并选择证据来源。';
      }
      return '';
    }

    function unsupportedWorkspaceDevelopment(error) {
      // Older hosts did not include the HubError code in the HTTP response.
      return error.status === 400 && (error.code === 'delegated-review/unknown-operation'
        || (!error.code && error.message === '不支持此委托规则操作。'));
    }

    function isDevelopmentUnit(unit) {
      const validTask = (id) => typeof id === 'string' && /^T-\d{1,14}$/u.test(id);
      return validTask(unit?.primaryTaskId) && Number.isSafeInteger(unit.version) && unit.version > 0
        && typeof unit.expectedToken === 'string' && delegatedScopeToken.test(unit.expectedToken)
        && Array.isArray(unit.memberIds) && unit.memberIds.includes(unit.primaryTaskId) && unit.memberIds.every(validTask)
        && Array.isArray(unit.chainIds) && unit.chainIds.length > 0
        && unit.chainIds.every((id) => typeof id === 'string' && developmentChainId.test(id))
        && new Set(unit.chainIds).size === unit.chainIds.length && typeof unit.impact === 'string' && !!unit.impact.trim()
        && ['unchanged', 'success', 'failure'].every((key) => typeof unit.verificationPlan?.[key] === 'string' && !!unit.verificationPlan[key].trim())
        && typeof unit.baseline === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(unit.baseline)
        && ['bounded', 'unknown', 'manual'].includes(unit.risk) && [null, 'manual', 'delegate'].includes(unit.choice);
    }

    function delegatedPolicyError(draft, requirementIds, reviewerIds, development = false) {
      if (!draft.enabled) return '';
      if (!draft.requirementIds.length || draft.requirementIds.length > 16 || draft.requirementIds.some((id) => !requirementIds.has(id))) {
        return '请选择 1 到 16 个仍有效的本工作区需求。';
      }
      const allowedTypes = development ? DEVELOPMENT_TASK_TYPES : DELEGATED_TASK_TYPES;
      if (!draft.types.length || draft.types.some((type) => !allowedTypes.includes(type))) {
        return development ? '请选择功能或缺陷，至少一类。' : '请选择文档或调研，至少一类。';
      }
      if (draft.reviewerSessionIds.length > 24 || draft.reviewerSessionIds.some((id) => !reviewerIds.has(id))) {
        return '请移除已不可选的评审会话；最多选 24 个，也可留空。';
      }
      if (!draft.hardRules.length || draft.hardRules.length > 12 || draft.hardRules.some((rule) => !rule.expect.trim()
        || rule.expect.trim().length > 500 || !Object.hasOwn(DELEGATED_EVIDENCE_LABEL, rule.evidence))) {
        return '请填写 1 到 12 条必过项（每条 500 字以内），并选择证据来源。';
      }
      return development ? developmentScopeError(draft) : '';
    }
    const ARTIFACT_TEXT_TYPES = new Set(['text/plain', 'text/markdown', 'text/csv', 'text/tab-separated-values', 'application/json']);
    const ARTIFACT_RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
    const ARTIFACT_TEXT_LIMIT = 128 * 1024;
    const ARTIFACT_RASTER_LIMIT = 8 * 1024 * 1024;

    function artifactMediaType(value) {
      return String(value || '').split(';', 1)[0].trim().toLowerCase();
    }

    function artifactPreviewKind(item) {
      if (item?.capabilities?.preview !== true || !Number.isSafeInteger(item.size) || item.size < 0) return null;
      const type = artifactMediaType(item.mediaType);
      if (item.size <= ARTIFACT_TEXT_LIMIT && ARTIFACT_TEXT_TYPES.has(type)) return 'text';
      if (item.size > 0 && item.size <= ARTIFACT_RASTER_LIMIT && ARTIFACT_RASTER_TYPES.has(type)) return 'raster';
      return null;
    }

    function artifactAddress(scope, item) {
      const payload = { taskId: scope.taskId, view: scope.view };
      if (scope.view === 'submission') payload.submissionVersion = scope.submissionVersion ?? null;
      if (item) {
        payload.artifactId = item.id;
        if (scope.view === 'draft') payload.draftVersion = item.draftVersion;
      }
      return payload;
    }

    async function requestArtifact(scope, action, details, signal) {
      const data = await postJson('/artifacts', { workspaceId: scope.workspaceId, action, payload: { ...artifactAddress(scope), ...details } }, signal);
      if (data?.ok !== true) throw new Error('产物操作未确认');
      return data;
    }

    function artifactErrorMessage(action, error) {
      if ([401, 403, 404].includes(error?.status)) return '无法访问产物。请核对工作区、访问权限和所选版本后重新加载。';
      if (error?.status === 409) return '无法核对所选产物版本。请刷新列表后重试。';
      if (error?.status === 413) return '超过产物大小或数量限制，请查看额度并选择较小的文件。';
      if (action === 'preview') return '无法安全预览此产物。请刷新后重试，或在允许时下载查看。';
      if (action === 'register' || action === 'refresh') return '未能登记当前来源。请核对路径、Git 提交及产物额度后重试。';
      if (action === 'locate') return '无法在本机定位。请查看逻辑位置，或在允许时下载固定版本。';
      if (action === 'location') return '无法读取逻辑位置。请刷新列表后重试。';
      return ({ list: '无法加载产物列表。请刷新后重试。', download: '未能下载所选版本。请刷新列表后重试。',
        remove: '未能移除草稿。请刷新列表后重试。', revoke: '未能撤销访问。请刷新列表后重试。' })[action] || '产物操作未完成，请重试。';
    }

    async function fetchArtifactList(scope, signal) {
      const data = await requestArtifact(scope, 'list', null, signal);
      if (!Array.isArray(data.items) || data.view !== scope.view
          || (scope.view === 'submission' && data.submissionVersion !== (scope.submissionVersion ?? null))) {
        throw Object.assign(new Error('产物列表未匹配请求版本'), { status: 409 });
      }
      // Ignore any content from a legacy/unknown binding, even if a list was returned.
      const items = scope.view === 'submission' && scope.submissionVersion == null ? [] : data.items;
      return { items: items.filter((item) => typeof item?.id === 'string' && item.id
        && (scope.view !== 'draft' || (Number.isSafeInteger(item.draftVersion) && item.draftVersion > 0))), limits: data.limits };
    }

    async function readArtifactBytes(response, size) {
      const length = response.headers.get('content-length');
      if (!Number.isSafeInteger(size) || size < 0 || (length !== null && Number(length) !== size)) throw new Error('产物大小不匹配');
      if (!response.body) {
        if (size === 0) return new Uint8Array(0);
        throw new Error('产物未返回数据');
      }
      const reader = response.body.getReader();
      const bytes = new Uint8Array(size);
      let offset = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (offset + value.byteLength > size) {
            await reader.cancel();
            throw new Error('产物超过所列大小');
          }
          bytes.set(value, offset);
          offset += value.byteLength;
        }
      } finally {
        reader.releaseLock();
      }
      if (offset !== size) throw new Error('产物大小不匹配');
      return bytes;
    }

    async function fetchArtifactBytes(scope, item, signal) {
      const res = await fetch(ROUTE + '/artifacts/content', {
        method: 'POST',
        headers: { 'x-workspace-hub': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId: scope.workspaceId, payload: artifactAddress(scope, item) }),
        signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
      });
      if (!res.ok) throw Object.assign(new Error('产物请求失败'), { status: res.status });
      const served = artifactMediaType(res.headers.get('content-type'));
      if (served !== artifactMediaType(item.mediaType) && served !== 'application/octet-stream') throw new Error('产物类型不匹配');
      return readArtifactBytes(res, item.size);
    }

    function artifactPreviewValue(item, bytes) {
      const kind = artifactPreviewKind(item);
      if (!kind || bytes.byteLength !== item.size) throw new Error('不能预览这个产物');
      if (kind === 'text') return { kind, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
      const at = (offset, signature) => signature.every((byte, i) => bytes[offset + i] === byte);
      const type = artifactMediaType(item.mediaType);
      const valid = (type === 'image/png' && at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        || (type === 'image/jpeg' && at(0, [0xff, 0xd8, 0xff]))
        || (type === 'image/gif' && (at(0, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || at(0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])))
        || (type === 'image/webp' && at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50]));
      if (!valid) throw new Error('栅格格式与申报类型不匹配');
      return { kind, blob: new Blob([bytes], { type }) };
    }

    function artifactDownloadName(name) {
      const base = String(name || '').split(/[\\/]/).pop().replace(/[<>:"|?*\x00-\x1f]/g, '_').trim();
      return base && base !== '.' && base !== '..' ? base : '产物';
    }

    function saveArtifactDownload(item, bytes) {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = artifactDownloadName(item.name);
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    }

    function artifactDraftSelectionMatches(selection, items) {
      return selection.every(({ id, draft_version }) => Number.isSafeInteger(draft_version) && draft_version > 0
        && items.some((item) => item.id === id && item.draftVersion === draft_version));
    }

    function taskSubmissionExtras(disclosure, selection) {
      const normalized = deliveryDisclosureOf(disclosure);
      return {
        ...(normalized ? { result_delivery_disclosure: normalized } : {}),
        ...(selection.length ? { artifact_selection: selection.map(({ id, draft_version }) => ({ id, draft_version })) } : {}),
      };
    }

    function artifactRegistrationDetails({ kind, path, repository, commit, name, purpose }) {
      const source = { kind, path: path.trim() };
      if (!source.path) return null;
      if (kind === 'git') {
        const fullCommit = commit.trim();
        if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(fullCommit)) return null;
        source.commit = fullCommit.toLowerCase();
        if (repository.trim()) source.repository = repository.trim();
      } else if (kind !== 'file') return null;
      return { source, ...(name.trim() ? { name: name.trim() } : {}), ...(purpose.trim() ? { purpose: purpose.trim() } : {}) };
    }

    const artifactInventoryChanges = new Map();
    const artifactTaskKey = (scope) => JSON.stringify([scope.workspaceId, scope.taskId]);

    function publishArtifactChange(scope) {
      const callbacks = artifactInventoryChanges.get(artifactTaskKey(scope));
      if (!callbacks?.size) return false;
      for (const callback of callbacks) callback();
      return true;
    }

    function useArtifactInventory(scope) {
      const [reload, setReload] = React.useState(0);
      const [stored, setStored] = React.useState(null);
      const taskKey = artifactTaskKey(scope);
      const requestKey = JSON.stringify([scope.workspaceId, scope.taskId, scope.view, scope.submissionVersion, reload]);
      React.useEffect(() => {
        if (!scope.workspaceId || !scope.taskId) return undefined;
        const listeners = artifactInventoryChanges.get(taskKey) || new Set();
        const callback = () => setReload((n) => n + 1);
        artifactInventoryChanges.set(taskKey, listeners);
        listeners.add(callback);
        return () => {
          listeners.delete(callback);
          if (!listeners.size) artifactInventoryChanges.delete(taskKey);
        };
      }, [taskKey]);
      React.useEffect(() => {
        if (!scope.workspaceId || !scope.taskId) return undefined;
        const controller = new AbortController();
        fetchArtifactList(scope, controller.signal).then((data) => {
          if (!controller.signal.aborted) setStored({ requestKey, ...data });
        }, (error) => {
          if (!controller.signal.aborted) setStored({ requestKey, error: artifactErrorMessage('list', error) });
        });
        return () => controller.abort();
      }, [requestKey]);
      const current = stored?.requestKey === requestKey ? stored : null;
      return {
        requestKey, ready: !!current?.items, loading: !current && !!scope.workspaceId, items: current?.items || [],
        limits: current?.limits, error: current?.error || (!scope.workspaceId ? '未确定工作区，无法读取产物。' : ''),
        reload: () => setReload((n) => n + 1),
      };
    }

    function useArtifactAction() {
      const inFlight = React.useRef(null);
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      React.useEffect(() => () => inFlight.current?.abort(), []);
      const run = async (action, request, onSuccess) => {
        if (inFlight.current) return false;
        const controller = new AbortController();
        inFlight.current = controller;
        setWorking(true);
        setError('');
        try {
          const result = await request(controller.signal);
          if (controller.signal.aborted) return false;
          onSuccess?.(result);
          return true;
        } catch (e) {
          if (!controller.signal.aborted) setError(artifactErrorMessage(action, e));
          return false;
        } finally {
          inFlight.current = null;
          if (!controller.signal.aborted) setWorking(false);
        }
      };
      return { run, working, error };
    }

    let hubBadgeRefreshing = false;
    async function refreshHubBadge() {
      if (hubBadgeRefreshing || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
      hubBadgeRefreshing = true;
      try {
        const boot = await fetchJson(ROUTE + '/state');
        const list = asArray(boot && boot.workspaces);
        if (list.length === 0) { setHubBadge(0); return; }
        let total = 0;
        for (const w of list) {
          try {
            const res = await fetchJson(ROUTE + '/state?workspaceId=' + encodeURIComponent(w.id));
            total += Number((res.inbox && (res.inbox.attentionCount != null ? res.inbox.attentionCount : res.inbox.count)) || 0) || 0;
          } catch (e) { /* keep the other workspaces */ }
        }
        setHubBadge(total);
      } catch (e) {
        /* badge is best-effort; keep the last known count */
      } finally {
        hubBadgeRefreshing = false;
      }
    }

    // ------------------------------------------------------------------
    // Icon + tiny presentational components
    // ------------------------------------------------------------------
    function HubIcon({ size }) {
      const s = size == null ? 18 : size;
      const badge = useHubBadge();
      return h(
        'span',
        { className: 'wh-navicon', style: { width: s, height: s } },
        h(
          'svg',
          { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('rect', { x: 3.5, y: 4, width: 17, height: 4.5, rx: 1.6 }),
          h('rect', { x: 3.5, y: 10.2, width: 12, height: 4.5, rx: 1.6 }),
          h('rect', { x: 3.5, y: 16.4, width: 15, height: 4.2, rx: 1.6 }),
        ),
        badge > 0 ? h('span', { className: 'wh-navbadge', role: 'status', 'aria-label': badge + ' 项待处理' }, badge > 99 ? '99+' : String(badge)) : null,
      );
    }

    function Dot({ tone }) {
      return h('span', { className: 'wh-dot ' + (tone || 'muted'), 'aria-hidden': true });
    }

    function Chip({ tone, mono, children, title, onClick, className }) {
      const cls = 'wh-chip' + (tone ? ' ' + tone : '') + (mono ? ' mono' : '') + (onClick ? ' btn' : '') + (className ? ' ' + className : '');
      if (onClick) {
        return h('button', { type: 'button', className: cls, title: title || undefined, onClick }, children);
      }
      return h('span', { className: cls, title: title || undefined }, children);
    }

    function TypeTag({ type }) {
      const t = TASK_TYPES[type] || { label: type || '任务', cls: 'chore' };
      return h('span', { className: 'wh-ttype ' + t.cls }, t.label);
    }

    function PriorityTag({ value }) {
      const v = String(value || 'P2').toUpperCase();
      return h('span', { className: 'wh-prio ' + v.toLowerCase() }, v);
    }

    function ModuleTag({ id, modules }) {
      if (!id) return null;
      const m = asArray(modules).find((x) => x.id === id);
      return h('span', { className: 'wh-mod', title: (m && m.description) || (m && asArray(m.paths).join(', ')) || '' }, m ? m.name : id);
    }

    function StatusText({ map, value }) {
      const s = map[value] || { label: value || '未知', tone: 'muted' };
      return h('span', { className: 'wh-status ' + (TONE_CLASS[s.tone] || 'is-muted') }, s.label);
    }

    function TaskStatusText({ task, showBase = true }) {
      const review = delegatedReviewPresentation(task);
      const base = showBase && (!review || !['review', 'done'].includes(task?.status))
        ? h(StatusText, { map: TASK_STATUS, value: task?.status }) : null;
      return review ? h(React.Fragment, null, base,
        h('span', { className: 'wh-status wh-delegated-status ' + TONE_CLASS[review.tone] }, review.label)) : base;
    }

    function DelegatedReviewDetails({ task, openTask }) {
      const review = delegatedReviewPresentation(task);
      const routeReason = typeof task?.delegatedReview?.dispatchReasonLabel === 'string' ? task.delegatedReview.dispatchReasonLabel.trim() : '';
      if (!review || (!review.reasonLabel && !review.outcomeComment && !routeReason)) return null;
      return h('div', { className: 'wh-delegated-detail wh-delegated-copy' },
        review.reasonLabel ? h('div', {}, review.reasonLabel) : null,
        routeReason && routeReason !== review.reasonLabel ? h('div', {}, '评审派发：', routeReason) : null,
        review.outcomeComment ? h('div', {}, '评审说明：', review.outcomeComment) : null,
        task.delegatedReview?.primarySubmissionVersion ? h('div', {}, '归集主稿：', submissionVersionLabel(task.delegatedReview.primarySubmissionVersion)) : null,
        openTask && task.delegatedReview?.primaryTaskId ? h('button', { type: 'button', className: 'wh-btn xs linklike',
          onClick: () => openTask(task.delegatedReview.primaryTaskId) }, '查看整功能主任务 ' + task.delegatedReview.primaryTaskId + ' →') : null,
      );
    }

    function SessionState({ status, compact }) {
      const s = SESSION_STATUS[status] || SESSION_STATUS.offline;
      return h('span', { className: 'wh-sess' }, h(Dot, { tone: s.dot }), compact ? s.short : s.label);
    }

    function Empty({ title, hint, children }) {
      return h('div', { className: 'wh-empty' }, h('b', {}, title), hint ? h('span', {}, hint) : null, children || null);
    }

    function Field({ label, required, hint, children, className }) {
      return h(
        'div',
        { className: 'wh-field' + (className ? ' ' + className : '') },
        h('div', { className: 'wh-field-label' }, label, required ? h('span', { className: 'wh-req-star' }, ' *') : null),
        children,
        hint ? h('div', { className: 'wh-field-hint' }, hint) : null,
      );
    }

    function ArtRow({ label, children }) {
      return h('div', { className: 'wh-art-row' }, h('span', {}, label), h('span', {}, children));
    }

    function resultKeyPointsOf(result) {
      if (!result || !result.keyPoints) return [];
      return String(result.keyPoints)
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 8);
    }
    function evidenceScopeTags(text) {
      const source = String(text || '').trim();
      if (!source) return [];
      const clauses = source.split(/[。；;！!？?\n]+/).map((part) => part.trim()).filter(Boolean);
      const tags = [];
      const push = (tag) => { if (!tags.includes(tag)) tags.push(tag); };
      for (const clause of clauses) {
        if (/模拟|组件替身|mock|stub|替身/i.test(clause)) push('模拟/组件替身');
        const realMatches = [...clause.matchAll(/实机|真实环境|真实库/g)];
        const hypothetical = /(计划|打算|拟|预计|安排|准备|待|需要|需|应|应当|应该|建议|希望|是否|可能|若|如果|假如|假设|示例|样例|例子|仅作|仅作为|仅为|用于示例|标题|栏目|占位|比如|例如)/.test(clause);
        let positiveReal = false;
        for (const match of realMatches) {
          const before = clause.slice(Math.max(0, match.index - 18), match.index);
          const after = clause.slice(match.index + match[0].length, match.index + match[0].length + 14);
          const negBefore = /(未|尚未|没有|没|非|无|不|别|免|禁止|无法|不能|未能|未经|勿|莫)/.test(before);
          const negAfter = /(未|尚未|没有|没|非|不|无法|不能|待|未验证|未测|未做|未执行|未知)/.test(after);
          const modalBefore = /(需|需要|应|应当|计划|拟|待|是否|可能|若|如果|假如|希望|建议|准备)/.test(before);
          if (hypothetical || negBefore || negAfter || modalBefore) continue;
          const actionWindow = clause.slice(Math.max(0, match.index - 4), match.index + match[0].length + 12);
          const outcomeWindow = clause.slice(Math.max(0, match.index - 8), match.index + match[0].length + 24);
          const actionOk = /(复测|复验|实测|测试|核对|验证|检查|走查|运行|操作|确认)/.test(actionWindow);
          const outcomeOk = /(通过|正常|成功|完成|无异常|已实测|已复测|已核对|已验证)/.test(outcomeWindow);
          if (actionOk && outcomeOk) positiveReal = true;
        }
        if (positiveReal) push('实机/真实环境');
        else if (realMatches.length > 0) {
          if (/(未|尚未|没有|没|非|无|不|无法|不能|未能|未经|未做|未进行|未完成)/.test(clause)) push('未实机验证');
          else push('未验证/未知');
        }
        if (/(未实机|未验证|未运行|未实测|尚未|没有做|没做|未做|未进行|未完成|不能验证|无法验证)/.test(clause)) push('未实机验证');
      }
      if (tags.length > 1) return ['混合来源（分项）', ...tags.map((tag) => '分项：' + tag)];
      return tags;
    }
    function progressNoteEvidenceText(signal) {
      const raw = String((signal && signal.reachedNote) || '').trim();
      if (!raw) return '';
      // Older UI clicks wrote this fixed receipt as if it were evidence. It is a
      // marker, not a verifiable credential; keep the stored value untouched
      // but do not present it as evidence.
      return /^(?:由用户(?:在任务详情)?标记到达[。.]?|标记：用户)$/.test(raw) ? '' : raw;
    }
    function splitReadableSentences(text) {
      const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
      const out = [];
      const push = (raw) => {
        const cleaned = String(raw || '').replace(/^\s*(?:[-*•·]|\d+[.、)])\s*/, '').trim();
        if (cleaned) out.push(cleaned);
      };
      for (const rawLine of source.split('\n')) {
        const line = rawLine.trim();
        if (!line) continue;
        let buffer = '';
        let depth = 0;
        let inCode = false;
        for (let i = 0; i < line.length; i += 1) {
          const ch = line[i];
          if (ch === '`') inCode = !inCode;
          if (!inCode) {
            if ('（(【['.includes(ch)) depth += 1;
            else if ('）)】]'.includes(ch)) depth = Math.max(0, depth - 1);
          }
          buffer += ch;
          let boundary = false;
          if (!inCode && depth === 0) {
            if ('。！？!?；;'.includes(ch)) boundary = true;
            else if (ch === '.' && /\s/.test(line[i + 1] || '') && /[A-Z0-9`"“]/.test(line[i + 2] || '')) boundary = true;
          }
          if (boundary) {
            while (i + 1 < line.length && '”’」』'.includes(line[i + 1])) {
              i += 1;
              buffer += line[i];
            }
            push(buffer);
            buffer = '';
          }
        }
        push(buffer);
      }
      return out;
    }
    function ReadableLines({ text, className }) {
      const lines = splitReadableSentences(text);
      if (!lines.length) return null;
      return h('ul', { className: 'wh-readable-lines' + (className ? ' ' + className : '') },
        lines.map((line, i) => h('li', { key: i }, inlineDescriptionText(line))),
      );
    }
    function evidenceSegments(text) {
      return splitReadableSentences(text).map((line) => ({ text: line, tags: evidenceScopeTags(line) }));
    }
    function EvidenceLines({ text }) {
      const segments = evidenceSegments(text);
      if (!segments.length) return null;
      return h('ul', { className: 'wh-readable-lines wh-evidence-lines' },
        segments.map((segment, index) => h('li', { key: index, className: 'wh-evidence-line' },
          h('span', { className: 'wh-evidence-line-text' }, inlineDescriptionText(segment.text)),
          segment.tags.length
            ? h('span', { className: 'wh-evidence-line-tags' },
                segment.tags.map((tag, tagIndex) => h(Chip, { key: 'tag-' + tagIndex, tone: 'amber' }, tag)))
            : null,
        )),
      );
    }
    function AutomationEvidenceSection({ task, onAddLate }) {
      const result = currentSubmissionOf(task);
      const history = historicalSubmissionsOf(task).filter((item) => item.tests || asArray(item.lateEvidence).length);
      if (!result && !history.length) return null;
      const version = submissionVersionOf(result);
      const late = asArray(result?.lateEvidence);
      const legacyUnstructured = Boolean(result?.tests) && version === null;
      const allTags = new Set(evidenceSegments(result?.tests).flatMap((segment) => segment.tags));
      const mixedSources = allTags.has('混合来源（分项）') || ['实机/真实环境', '模拟/组件替身', '未实机验证', '未验证/未知'].filter((tag) => allTags.has(tag)).length > 1;
      return h('section', { key: 'evidence', id: 'wh-task-delivery-evidence', tabIndex: -1, className: 'wh-sec' },
        h('div', { className: 'wh-sec-head' },
          h('h3', { className: 'wh-sec-title' }, !result ? '历史验证证据' : legacyUnstructured ? '验证记录（旧版混合）' : '自动化验证证据'),
          h('span', { className: 'wh-muted', style: { fontSize: '10.5px' } }, legacyUnstructured
            ? '旧版原文 · 来源未分项 · 不计入人工验收步骤'
            : '只读 · 无需人工执行 · 不计入人工验收步骤'),
          result && onAddLate ? h('span', { className: 'wh-acc-head-actions' }, h('button', { type: 'button', className: 'wh-btn xs ghost', onClick: onAddLate }, '补录验证证据…')) : null,
        ),
        result?.tests
          ? h('div', { className: 'wh-evidence-card current' },
              h('div', { className: 'wh-evidence-top' },
                h(Chip, { tone: 'accent' }, legacyUnstructured ? '旧版混合记录 · 来源未分项' : '绑定当前提交 · 第 ' + version + ' 稿'),
              ),
              legacyUnstructured
                ? h('div', { className: 'wh-form-note' }, '旧版混合记录未按来源分项，原文保留；不作为结构化自动化验证结果。')
                : null,
              mixedSources
                ? h('div', { className: 'wh-form-note' }, '不同来源已按原文条目分别标注；每个标签只对应其所在条目，不能整体视为实机或自动化通过。')
                : null,
              h('div', { className: 'wh-evidence-text' }, h(EvidenceLines, { text: result.tests })),
              h('div', { className: 'wh-evidence-meta' },
                '提交于 ' + fmtDateTime(result.submittedAt || task.submittedAt)
                + (result.submittedByLabel ? ' · ' + result.submittedByLabel : '')
                + ' · 无需人工执行',
              ),
            )
          : (result && !late.length ? h('div', { className: 'wh-form-note' }, '本次提交未记录自动化验证证据。') : null),
        late.length
          ? h('div', { className: 'wh-evidence-late' },
            late.map((ev, idx) => {
                return h('div', { key: ev.id || ('late-' + idx), className: idx ? 'wh-evidence-history-item' : '' },
                h('div', { className: 'wh-evidence-top' },
                  h(Chip, { tone: 'amber' }, '提交后补录'),
                  h(Chip, {}, '未绑定本次提交'),
                ),
                h('div', { className: 'wh-evidence-text' }, h(EvidenceLines, { text: ev.content || '' })),
                h('div', { className: 'wh-evidence-meta' },
                  (ev.addedAt ? fmtDateTime(ev.addedAt) : '未记录时间')
                  + (ev.addedByLabel ? ' · ' + ev.addedByLabel : '')
                  + ' · 单独保留，不计入提交时证据',
                ),
              );
              }),
            )
          : null,
        history.length
          ? h('details', { className: 'wh-evidence-history' },
              h('summary', {}, '历史验证记录（' + history.length + '）'),
              history.map((item, idx) => {
                const histLate = asArray(item.lateEvidence);
                return h('div', { key: 'hist-' + (item.submissionVersion || idx + 1), className: 'wh-evidence-history-item' },
                  h('div', { className: 'wh-evidence-top' },
                  h(Chip, { tone: 'plain' }, '历史记录 · ' + submissionVersionLabel(submissionVersionOf(item))),
                    item.submittedAt ? h('span', { className: 'wh-muted', style: { fontSize: '10.5px' } }, '提交于 ' + fmtDateTime(item.submittedAt)) : null,
                  ),
                  item.tests ? h('div', { className: 'wh-evidence-text' }, h(EvidenceLines, { text: item.tests })) : null,
                  histLate.map((ev, j) => h('div', { key: 'hl-' + j, style: { marginTop: '5px' } },
                    h(Chip, { tone: 'amber' }, '当时提交后补录'),
                    h('div', { className: 'wh-evidence-text' }, h(EvidenceLines, { text: ev.content || '' })),
                  )),
                );
              }),
            )
          : null,
        h('div', { className: 'wh-form-note', style: { marginTop: '6px' } }, '自动化证据与人工验收步骤分开：证据只读，不计入人工步骤完成数；提交后补录不会冒充本次提交绑定证据。'),
      );
    }
    const RELEASE_DECLARATION_LABELS = Object.freeze({
      not_deployed: '未部署 / 发布',
      deployed: '已声明部署 / 发布',
      not_applicable: '不适用',
    });
    function deliveryDisclosureOf(disclosure) {
      const result = {};
      for (const field of ['notDelivered', 'unverified']) {
        const value = disclosure?.[field];
        if (typeof value === 'string' && value.trim()) result[field] = value.trim();
      }
      if (Object.hasOwn(RELEASE_DECLARATION_LABELS, disclosure?.releaseDeclaration)) result.releaseDeclaration = disclosure.releaseDeclaration;
      return Object.keys(result).length ? result : null;
    }

    function ResultDeliveryDisclosure({ disclosure }) {
      const value = deliveryDisclosureOf(disclosure) || {};
      return h('div', { className: 'wh-result-block risk' },
        h('h4', {}, '交付范围与声明'),
        h('div', { className: 'wh-result-text' }, h('b', {}, '未交付'), h(ReadableLines, { text: value.notDelivered || '未记录' })),
        h('div', { className: 'wh-result-text' }, h('b', {}, '未验证'), h(ReadableLines, { text: value.unverified || '未记录' })),
        h('div', { className: 'wh-form-note' }, value.releaseDeclaration
          ? '部署 / 发布声明：' + RELEASE_DECLARATION_LABELS[value.releaseDeclaration] + '（提交方声明，不是部署证据）。'
          : '发布情况未记录。'),
      );
    }

    function ResultFields({ result, task, includeTests, historical }) {
      if (!result) return null;
      const keyPoints = resultKeyPointsOf(result);
      const riskText = result.risks || (historical ? '' : '未记录已知阻断风险；验证边界请以本次提交证据为准。');
      const version = submissionVersionOf(result);
      return h(
        React.Fragment,
        null,
        result.summary ? h('div', { className: 'wh-result-summary' }, h('b', {}, '结果摘要'), h(ReadableLines, { text: result.summary })) : null,
        h('div', { className: 'wh-result-stack' },
          keyPoints.length
            ? h('div', { key: 'kp', className: 'wh-result-block' },
                h('h4', {}, '关键要点'),
                h('ul', { className: 'wh-result-points wh-readable-lines' }, keyPoints.flatMap((line) => splitReadableSentences(line)).map((line, i) => h('li', { key: i }, inlineDescriptionText(line)))),
              )
            : null,
          riskText ? h('div', { key: 'risk', className: 'wh-result-block risk' },
            h('h4', {}, '风险与限制'),
            h('div', { className: 'wh-result-text' }, h(ReadableLines, { text: riskText })),
          ) : null,
          result.changes
            ? h('div', { key: 'changes', className: 'wh-result-block' },
                h('h4', {}, '改动'),
                h('div', { className: 'wh-result-text' }, h(ReadableLines, { text: result.changes })),
              )
            : null,
          h(ResultDeliveryDisclosure, { disclosure: result.deliveryDisclosure }),
          result.nextSteps
            ? h('div', { key: 'next', className: 'wh-result-block' },
                h('h4', {}, '后续建议'),
                h('div', { className: 'wh-result-text' }, h(ReadableLines, { text: result.nextSteps })),
              )
            : null,
          includeTests && result.tests
            ? h('div', { key: 'tests', className: 'wh-result-block' },
                h('h4', {}, '验证记录'),
                h('div', { className: 'wh-result-text' }, h(ReadableLines, { text: result.tests })),
              )
            : null,
        ),
        h('details', { className: 'wh-result-trace' },
          h('summary', {}, '技术追溯'),
          h('dl', { className: 'wh-result-trace-grid' },
            h('dt', {}, '所属任务'), h('dd', {}, task && task.id ? task.id : '—'),
            h('dt', {}, '提交稿次'), h('dd', {}, submissionVersionLabel(version)),
            h('dt', {}, '提交时间'), h('dd', {}, result.submittedAt ? fmtDateTime(result.submittedAt) : '未记录'),
            h('dt', {}, '提交人'), h('dd', {}, result.submittedByLabel || '未记录'),
            h('dt', {}, '验证证据'), h('dd', {}, historical ? '此稿证据见历史验证记录，不属于当前提交'
              : '当前提交证据、提交后补录与历史记录分开展示；证据不计入人工验收步骤'),
          ),
        ),
      );
    }

    function AcceptanceReceipt({ task, historicalReceipt }) {
      if (!historicalReceipt && task?.status !== 'done') return null;
      const receipt = historicalReceipt || currentAcceptanceReceiptOf(task);
      if (!historicalReceipt && task?.delegatedReview?.state === 'covered' && !receipt) return null;
      return h('div', { className: 'wh-form-note wh-delivery-receipt' },
        h('b', {}, receipt?.development ? '整功能用户验收回执：' : '用户验收回执：'), receipt
          ? h(React.Fragment, null, receipt.actorLabel, ' · ', h('time', { dateTime: receipt.at, title: fullTimeAttr(receipt.at) }, fmtDateTime(receipt.at)))
          : '未记录本次提交的用户验收回执。',
        receipt?.development && asArray(receipt.development.members).length ? h('details', {}, h('summary', {}, '回查签收时的成员稿次'),
          h('ul', { className: 'wh-readable-lines' }, receipt.development.members.map((member) => h('li', { key: member.id },
            member.id, member.excluded ? ' · 已取消，未归集' : ' · ' + submissionVersionLabel(member.submissionVersion))))) : null,
      );
    }

    function PrivateDevelopmentReceipt({ workspaceId, taskId, submissionVersion }) {
      const [status, setStatus] = React.useState({ phase: 'closed' });
      const request = React.useRef(null);
      React.useEffect(() => () => request.current?.abort(), []);
      const load = async () => {
        request.current?.abort();
        if (status.phase === 'open') { setStatus({ phase: 'closed' }); return; }
        const controller = new AbortController();
        request.current = controller;
        setStatus({ phase: 'loading' });
        try {
          const reply = await delegatedReviewRequest(workspaceId, 'development_receipt', { id: taskId, submission_version: submissionVersion }, controller.signal);
          if (reply.taskId !== taskId || reply.receipt?.submissionVersion !== submissionVersion || !reply.receipt?.fixedCode?.head) throw new Error();
          if (!controller.signal.aborted) setStatus({ phase: 'open', receipt: reply.receipt });
        } catch (e) {
          if (!controller.signal.aborted) setStatus({ phase: 'error', message: [401, 403].includes(e.status)
            ? '只有经过认证的工作区所有者可以查看详细核对记录。' : '无法核对此稿的详细记录，请重试。' });
        }
      };
      const audit = status.receipt;
      return h('div', { className: 'wh-delegated-copy' },
        h('button', { type: 'button', className: 'wh-btn xs', 'aria-expanded': status.phase === 'open', disabled: status.phase === 'loading', onClick: load },
          status.phase === 'open' ? '收起核对记录' : status.phase === 'loading' ? '正在读取…' : '查看详细核对记录（所有者）'),
        status.message ? h('p', { className: 'wh-form-note', role: 'status' }, status.message) : null,
        audit ? h('div', { className: 'wh-form-note' },
          h('div', {}, '固定基线：', h('code', {}, audit.fixedCode.base)),
          h('div', {}, '实际评审提交：', h('code', {}, audit.fixedCode.head)),
          h('div', {}, '所见正常验证：', audit.verification?.success),
          h('div', {}, '所见异常验证：', audit.verification?.failure),
          h('div', {}, '实际影响：', audit.observations?.scope),
          h('div', {}, '正常场景观察：', audit.observations?.success),
          h('div', {}, '异常与边界观察：', audit.observations?.failure),
          h('ul', { className: 'wh-readable-lines' }, asArray(audit.members).map((member) => h('li', { key: member.id },
            member.id, ' · ', submissionVersionLabel(member.submissionVersion), ' · ', asArray(audit.observations?.members).find(({ id }) => id === member.id)?.note))),
          h('ul', { className: 'wh-readable-lines' }, asArray(audit.checks).map((item) => h('li', { key: item.id }, item.id + ' · ' + item.note)))) : null,
      );
    }

    function DelegatedReviewReceipt({ receipt, submission, workspaceId, taskId }) {
      if (!receipt) return null;
      const criteria = asArray(receipt.criteria);
      const checks = new Map(asArray(receipt.checks).filter(Boolean).map((check) => [check.id, check]));
      const lateEvidence = new Map(asArray(submission?.lateEvidence).filter(Boolean).map((item) => [item.id, item]));
      const ids = receipt.observedRefs?.supplementIds;
      const observed = asArray(ids).filter((id) => typeof id === 'string' && id);
      const version = (value) => Number.isSafeInteger(value) && value > 0 ? '第 ' + value + ' 版' : '未记录';
      const code = receipt.observedRefs?.code;
      return h('div', { className: 'wh-result-block wh-delivery-receipt wh-delegated-copy' },
        h('h4', {}, '独立评审回执'),
        h('p', { className: 'wh-readable-para' }, '评审人：', receipt.reviewerLabel || receipt.reviewerSessionId || '未记录',
          receipt.reviewerLabel && receipt.reviewerSessionId ? '（' + receipt.reviewerSessionId + '）' : '',
          ' · ', toDate(receipt.at) ? h('time', { dateTime: receipt.at, title: fullTimeAttr(receipt.at) }, fullTimeAttr(receipt.at)) : '时间未记录'),
        h('p', { className: 'wh-readable-para' }, submissionVersionLabel(receipt.submissionVersion), ' · 规则 ', version(receipt.policyVersion), ' · 准则 ', version(receipt.criteriaVersion)),
        code ? h(React.Fragment, null,
          h('p', { className: 'wh-form-note' }, '整功能范围 ' + version(code.scopeVersion) + ' · 同版核对 ' + code.members + ' 个任务（含主任务）。'),
          workspaceId && taskId ? h(PrivateDevelopmentReceipt, { key: workspaceId + ':' + taskId + ':' + receipt.submissionVersion,
            workspaceId, taskId, submissionVersion: receipt.submissionVersion }) : null) : h('details', { className: 'wh-delivery-history' },
          h('summary', {}, '核对项与所见补录'),
          criteria.length ? h('ul', { className: 'wh-readable-lines' }, criteria.filter(Boolean).map((item, index) => {
            const check = checks.get(item.id);
            return h('li', { key: item.id || index }, item.required ? '必过：' : '建议：', item.expect || '未记录',
              h('div', {}, '证据：', DELEGATED_EVIDENCE_LABEL[item.evidence] || '未记录'),
              h('div', {}, check?.evidence === item.evidence && check?.note ? '核对记录：' + check.note : '未记录核对。'));
          })) : h('p', { className: 'wh-readable-para' }, '未记录核对项。'),
          h('p', { className: 'wh-readable-para' }, '所见补录：', !Array.isArray(ids) ? '未记录' : !observed.length ? '无' : observed.length + ' 条'),
          observed.length ? h('ul', { className: 'wh-readable-lines' }, observed.map((id) => h('li', { key: id },
            h('b', {}, id), lateEvidence.get(id)?.content ? h('div', {}, lateEvidence.get(id).content) : ' · 未记录正文'))) : null,
        ),
        h('p', { className: 'wh-form-note' }, '独立评审通过不等于用户签收、需求收口、部署发布或清理。'),
      );
    }

    function TaskDeliverySection({ task, workspaceId, busy, onForceManual, openTask }) {
      const result = currentSubmissionOf(task);
      const version = submissionVersionOf(result);
      const delegatedReceipt = currentDelegatedReviewReceiptOf(task);
      const review = task.status === 'review' && !task.archivedAt;
      const draftWritable = task.status === 'in_progress' && !task.archivedAt;
      const blockedDraft = task.status === 'blocked' && !task.archivedAt;
      const remaining = acceptanceReminderInfo(task).remaining;
      const link = (id, text) => h('button', {
        type: 'button', className: 'wh-btn xs', onClick: () => focusTaskSection(id),
      }, text);
      return h('section', { key: 'result', id: 'wh-task-delivery', tabIndex: -1, className: 'wh-sec' },
        h('div', { className: 'wh-result-card' },
          h('div', { className: 'wh-sec-head' },
            h('h3', { className: 'wh-sec-title' }, '本次交付'),
            result ? h(Chip, { tone: task.status === 'done' ? 'good' : 'amber' }, submissionVersionLabel(version)) : null,
            delegatedReviewPresentation(task) ? h(TaskStatusText, { task, showBase: !!result })
              : result ? h(StatusText, { map: TASK_STATUS, value: task.status }) : null,
            task.archivedAt ? h(Chip, { tone: 'plain' }, '已归档') : null,
          ),
           h(DelegatedReviewDetails, { task, openTask }),
          isDelegatedSubmissionCandidate(task) ? h('p', { className: 'wh-form-note wh-delegated-copy' }, DELEGATED_SUBMIT_NOTE) : null,
          onForceManual ? h('div', { className: 'wh-delivery-nav' },
            h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: onForceManual }, '转人工验收…')) : null,
          result
            ? h(React.Fragment, null,
                 delegatedReceipt ? h(DelegatedReviewReceipt, { receipt: delegatedReceipt, submission: result, workspaceId, taskId: task.id }) : h(AcceptanceReceipt, { task }),
                h('div', { className: 'wh-form-note' }, '提交于 ' + fmtDateTime(result.submittedAt || task.submittedAt) + (result.submittedByLabel ? ' · ' + result.submittedByLabel : '')),
                h('nav', { className: 'wh-delivery-nav', 'aria-label': '本次交付核对入口' },
                  link('wh-task-delivery-evidence', result.tests ? (version === null ? '查看旧版验证记录' : '查看提交时验证证据') : '查看验证记录（提交时无证据）'),
                  link('wh-task-acceptance-standard', '查看验收标准'),
                  link('wh-task-acceptance', review ? '核对验收步骤' + (remaining ? '（剩余 ' + remaining + ' 项）' : '') : '查看验收步骤'),
                ),
                h(ResultFields, { result, task }),
                h(VersionedArtifacts, { workspaceId, taskId: task.id, view: 'submission', submissionVersion: version, busy }),
              )
            : h(React.Fragment, null,
                h('div', { className: 'wh-form-note' }, task.archivedAt
                  ? '没有当前提交。任务已归档，历史仍可查看。'
                  : task.status === 'blocked'
                    ? '没有当前提交。解除阻塞并进入进行中后可提交结果；历史记录不参与验收。'
                    : '没有当前提交。上一稿如有保留，见下方历史交付。'),
                 historicalSubmissionsOf(task).length || historicalUserReceiptsWithoutVersion(task).length
                   ? h('div', { className: 'wh-delivery-nav' }, link('wh-task-delivery-history', '查看历史交付')) : null,
                task.status === 'done' ? h(AcceptanceReceipt, { task }) : null,
                blockedDraft && task.blocked?.reason ? h('div', { className: 'wh-result-block risk' },
                  h('b', {}, '阻塞原因'), h(ReadableLines, { text: task.blocked.reason })) : null,
                blockedDraft ? h('div', { className: 'wh-form-note' }, '阻塞期间可查看已登记草稿，解除阻塞后可以编辑。') : null,
                draftWritable || blockedDraft ? h(VersionedArtifacts, { workspaceId, taskId: task.id, view: 'draft', writable: draftWritable, busy }) : null,
              ),
        ),
      );
    }

    function HistoricalArtifactEntry({ workspaceId, taskId, submissionVersion, busy }) {
      const [expanded, setExpanded] = React.useState(false);
      return h('details', { className: 'wh-delivery-history', onToggle: (e) => setExpanded(e.currentTarget.open) },
        h('summary', {}, '查看' + submissionVersionLabel(submissionVersion) + '产物'),
        expanded ? h(VersionedArtifacts, { workspaceId, taskId, view: 'submission', submissionVersion, busy }) : null,
      );
    }

    function SubmissionHistorySection({ task, workspaceId, busy }) {
      const items = historicalSubmissionsOf(task);
      const unbound = historicalUserReceiptsWithoutVersion(task);
      if (!items.length && !unbound.length) return null;
      return h('section', { key: 'delivery-history', id: 'wh-task-delivery-history', tabIndex: -1, className: 'wh-sec' },
        h('details', { className: 'wh-evidence-history' },
          h('summary', {}, items.length ? '历史交付（' + items.length + '）' : '历史签收记录'),
          unbound.length ? h('div', { className: 'wh-form-note wh-delegated-copy' },
            h('b', {}, '历史用户签收 · 原稿次未记录'),
            h('p', {}, '保留原签收，但无法确认它对应下方哪一稿。'),
            unbound.map((receipt) => h(AcceptanceReceipt, { key: receipt.at + ':' + receipt.actorLabel, historicalReceipt: receipt }))) : null,
          items.map((item, index) => {
            const version = submissionVersionOf(item);
            const delegatedReceipt = delegatedReceiptOfSubmission(item);
            const userReceipt = userReceiptOfSubmission(task, item);
            const hasDetails = item.summary || item.keyPoints || item.changes || item.risks || item.nextSteps || item.deliveryDisclosure;
            return h('article', { key: version ?? ('legacy-' + index), className: 'wh-result-card wh-delivery-history-entry' },
              h('div', { className: 'wh-sec-head' },
                h('h4', { className: 'wh-sec-title' }, submissionVersionLabel(version)),
                item.submittedAt ? h('span', { className: 'wh-muted' }, fmtDateTime(item.submittedAt)) : null,
              ),
               delegatedReceipt ? h(DelegatedReviewReceipt, { receipt: delegatedReceipt, submission: item, workspaceId, taskId: task.id })
                : userReceipt ? h(AcceptanceReceipt, { historicalReceipt: userReceipt }) : null,
              hasDetails ? h(ResultFields, { result: item, task, historical: true }) : null,
              item.tests || asArray(item.lateEvidence).length ? h('button', {
                type: 'button', className: 'wh-btn xs linklike', onClick: () => focusTaskSection('wh-task-delivery-evidence'),
              }, '查看历史验证记录') : null,
              version !== null ? h(HistoricalArtifactEntry, { workspaceId, taskId: task.id, submissionVersion: version, busy }) : null,
            );
          }),
        ),
      );
    }

    // ------------------------------------------------------------------
    // Dialog foundation
    // ------------------------------------------------------------------
    function whDialogFocusables(root) {
      if (!root) return [];
      return Array.from(
        root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el !== root && (el.offsetParent !== null || el === document.activeElement));
    }
    function whTrapDialogTab(event, root) {
      if (!event || event.key !== 'Tab') return;
      const focusables = whDialogFocusables(root);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }
    function Dialog({ title, subtitle, onClose, children, footer, width, focusFallback }) {
      const rootRef = React.useRef(null);
      const closeRef = React.useRef(onClose);
      closeRef.current = onClose;
      React.useEffect(() => {
        const previousFocus = document.activeElement;
        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (closeRef.current) closeRef.current();
            return;
          }
          if (e.key === 'Tab') {
            whTrapDialogTab(e, rootRef.current);
          }
        };
        document.addEventListener('keydown', onKey, true);
        const timer = setTimeout(() => {
          const root = rootRef.current;
          if (!root) return;
          try {
            const first = root.querySelector('[data-autofocus]') || root.querySelector('.wh-modal-body input:not([type=checkbox]):not([type=radio]):not([disabled]), .wh-modal-body textarea:not([disabled]), .wh-modal-body select:not([disabled])');
            if (first && typeof first.focus === 'function') {
              first.focus();
              if (first.tagName === 'INPUT' && first.type !== 'date' && typeof first.select === 'function') {
                try { first.select(); } catch (e) { /* ignore */ }
              }
            } else {
              const cancel = root.querySelector('.wh-modal-foot button');
              if (cancel && typeof cancel.focus === 'function') cancel.focus();
            }
          } catch (e) { /* ignore */ }
        }, 30);
        return () => {
          clearTimeout(timer);
          document.removeEventListener('keydown', onKey, true);
          try {
            if (previousFocus && !previousFocus.disabled && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) previousFocus.focus();
            else if (focusFallback) document.getElementById(focusFallback)?.focus();
          } catch (e) { /* ignore */ }
        };
      }, []);
      return h(
        'div',
        {
          className: 'wh-modal-mask',
          role: 'presentation',
          onMouseDown: (e) => { if (e.target === e.currentTarget && closeRef.current) closeRef.current(); },
        },
        h(
          'div',
          {
            className: 'wh-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': title,
            ref: rootRef,
            style: width ? { width: width + 'px' } : undefined,
            onMouseDown: (e) => e.stopPropagation(),
          },
          h(
            'div',
            { className: 'wh-modal-head' },
            h('div', { className: 'wh-modal-titles' }, h('div', { className: 'wh-modal-title' }, title), subtitle ? h('div', { className: 'wh-modal-sub' }, subtitle) : null),
            h('button', { type: 'button', className: 'wh-x', 'aria-label': '关闭', onClick: () => { if (closeRef.current) closeRef.current(); } }, '×'),
          ),
          h('div', { className: 'wh-modal-body' }, children),
          footer ? h('div', { className: 'wh-modal-foot' }, footer) : null,
        ),
      );
    }

    function ConfirmDialog({ title, children, confirmLabel, cancelLabel, danger, confirmDisabled, onConfirm, onClose, focusFallback }) {
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const click = async () => {
        if (workingRef.current || confirmDisabled) return;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const ok = await onConfirm();
          if (ok) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title,
          onClose,
          focusFallback,
          width: 480,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, cancelLabel || '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn ' + (danger ? 'danger-solid' : 'primary'), onClick: click, disabled: working || !!confirmDisabled }, working ? '处理中…' : (confirmLabel || '确认')),
          ],
        },
        h('div', { className: 'wh-confirm-body' }, children || null, error ? h('div', { className: 'wh-form-err' }, error) : null),
      );
    }

    function TaskAcceptanceDialog({ task, workspaceId, snapshot, busy, act, onClose, focusFallback }) {
      const matches = acceptanceSnapshotMatches(task, workspaceId, snapshot);
      const [invalidated, setInvalidated] = React.useState(false);
      React.useEffect(() => { if (!matches) setInvalidated(true); }, [matches]);
      const stale = invalidated || !matches;
      const payload = acceptanceRequestOf(snapshot);
      const bulk = payload?.bulk_confirm_remaining === true;
      const blocked = acceptanceConsensusOf(task)?.state === 'unverifiable';
      const confirmDisabled = stale || blocked || busy || !payload;
      return h(ConfirmDialog, {
        title: '验收并归集 · ' + snapshot.taskId,
        confirmLabel: bulk ? '确认剩余 ' + snapshot.remainingStepIds.length + ' 项并验收' : '确认验收并归集',
        cancelLabel: '返回核对', onClose, confirmDisabled, focusFallback,
        onConfirm: async () => !confirmDisabled && !!(await act('task.accept', payload, '已验收并归集', (error) => {
          if (error.status === 409) setInvalidated(true);
        })),
      },
        stale ? h('div', { className: 'wh-form-err', role: 'status' }, '提交版本、功能成员、剩余步骤或任务状态已变化。请返回核对，再打开验收确认。')
          : h('div', { className: 'wh-dialog-text' }, '确认验收任务「' + task.title + '」？（' + submissionVersionLabel(snapshot.submissionVersion) + '）'),
        !stale && task.result.summary ? h('div', { className: 'wh-quote' }, task.result.summary) : null,
        !stale ? h(AcceptanceConsensusNote, { task }) : null,
        !stale && snapshot.feature ? h('div', { className: snapshot.feature.pending ? 'wh-form-err' : 'wh-form-note' },
          h('b', {}, '整功能成员 · 范围第 ' + snapshot.feature.scopeVersion + ' 版'),
          h('ul', { className: 'wh-readable-lines' }, asArray(snapshot.feature.members).map((member) => h('li', { key: member.id },
            member.id, member.title ? ' · ' + member.title : '', ' · ', member.version ? submissionVersionLabel(member.version) : '未提交',
            member.excluded ? ' · 已取消，不归集' : member.issue ? ' · ' + member.issue : member.status === 'done' ? ' · 已处理' : ' · 本次随主任务归集'))),
          snapshot.feature.pending ? '请先处理未就绪的成员，再确认整功能。'
            : '只生成一份整功能用户回执，不另签成员，也不自动清理资源。') : null,
        !stale && !payload && !snapshot.feature?.pending ? h('div', { className: 'wh-form-err' }, '无法核对剩余步骤或整功能成员。请返回核对，必要时退回修改。') : null,
        !stale ? h(AcceptanceStepsNote, { task, snapshot, bulk }) : null,
        !stale ? h(IncompleteChecklistNote, { task }) : null,
        !stale ? h('ul', { className: 'wh-bullets' },
          h('li', {}, '任务变为「已完成」，验收节点完成，结果归集到需求（如已关联），并通知发起会话。'),
          h('li', {}, '人工步骤与勾选状态保留为验收记录；自动化证据不会更改。'),
          h('li', {}, '生成候选项目记忆，进入记忆页「待确认」；任务记忆自动定稿。'),
          !snapshot.feature ? h('li', {}, '若启用了自动清理，将按规则处理安全项；有保留项时会提示。') : null,
          h('li', {}, '如有未完成的并入任务，请先完成、转出或取消。'),
        ) : null,
      );
    }

    function StaleSubmissionDialog({ taskId, onClose }) {
      return h(ConfirmDialog, { title: '提交已变化 · ' + taskId, cancelLabel: '返回核对', confirmDisabled: true, onClose },
        h('p', { className: 'wh-form-err', role: 'status' }, '请返回查看当前提交，再发起这项操作。'));
    }

    function DelegatedForceManualDialog({ task, workspaceId, snapshot, busy, onForceManual, onClose }) {
      const current = delegatedManualSnapshot(task, workspaceId);
      const stale = !current || current.workspaceId !== snapshot.workspaceId || current.taskId !== snapshot.taskId
        || current.status !== snapshot.status || current.submissionVersion !== snapshot.submissionVersion;
      const [failure, setFailure] = React.useState('');
      const sending = React.useRef(false);
      const disabled = stale || !!failure || busy;
      return h(ConfirmDialog, { title: '转人工验收 · ' + snapshot.taskId, confirmLabel: '确认转人工验收', cancelLabel: '取消',
        focusFallback: 'wh-task-delivery', confirmDisabled: disabled,
        onClose: () => { if (!sending.current) onClose(); },
        onConfirm: async () => {
          if (disabled || sending.current) return false;
          sending.current = true;
          try {
            return !!(await onForceManual(snapshot.workspaceId, {
              id: snapshot.taskId, expected_submission_version: snapshot.submissionVersion, confirm: true,
            }));
          } catch (e) {
            setFailure(e.status === 409 ? '在途评审或稿次已变化，请返回核对。'
              : [401, 403].includes(e.status) ? '只有宿主所有者可以转人工。' : '未能确认转人工结果。请返回刷新，不要重复提交。');
            return false;
          } finally {
            sending.current = false;
          }
        },
      },
        failure || stale ? h('p', { className: 'wh-form-err', role: 'status' }, failure || '任务或稿次已变化，请返回核对。') : null,
        !stale ? h('p', { className: 'wh-dialog-text wh-delegated-copy' }, '任务「' + task.title + '」将退出独立评审'
          + (snapshot.status === 'review' ? '（' + submissionVersionLabel(snapshot.submissionVersion) + '）' : '')
          + '。保留已有记录，不会确认人工步骤或验收。') : null,
      );
    }

    function formatArtifactSize(bytes) {
      if (!Number.isSafeInteger(bytes) || bytes < 0) return '';
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KiB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
    }

    function ArtifactPreview({ preview, name }) {
      const [image, setImage] = React.useState('');
      const [broken, setBroken] = React.useState(false);
      React.useEffect(() => {
        if (preview.kind !== 'raster') return undefined;
        const url = URL.createObjectURL(preview.blob);
        setImage(url);
        return () => URL.revokeObjectURL(url);
      }, [preview]);
      if (preview.kind === 'text') return h('pre', { className: 'wh-artifact-preview', tabIndex: 0, 'aria-label': name + ' 的文本预览' }, preview.text || '（空文件）');
      if (broken) return h('p', { className: 'wh-form-note', role: 'status' }, '无法显示此图片。若允许，可下载原文件查看。');
      return image ? h('img', { className: 'wh-artifact-image', src: image, alt: name + ' 的预览', decoding: 'async', onError: () => setBroken(true) }) : null;
    }

    function ArtifactLocation({ text }) {
      const input = React.useRef(null);
      const [feedback, setFeedback] = React.useState('');
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(text);
          setFeedback('已复制逻辑位置。');
        } catch (error) {
          input.current?.focus();
          input.current?.select();
          setFeedback('无法自动复制，请复制已选中文本。');
        }
      };
      return h('div', { className: 'wh-artifact-actions' },
        h('input', { ref: input, className: 'wh-input', value: text, readOnly: true, 'aria-label': '逻辑位置' }),
        h('button', { className: 'wh-btn xs', type: 'button', onClick: copy }, '复制逻辑位置'),
        feedback ? h('span', { className: 'wh-muted', role: 'status' }, feedback) : null,
      );
    }

    function ArtifactRow({ scope, item, busy, writable, refreshDrafts, onChanged, selection, onToggle, maxFileBytes }) {
      const access = useArtifactAction();
      const [preview, setPreview] = React.useState(null);
      const [location, setLocation] = React.useState('');
      const [located, setLocated] = React.useState(false);
      const [confirmation, setConfirmation] = React.useState(null);
      const draft = scope.view === 'draft';
      const version = draft ? '草稿第 ' + item.draftVersion + ' 版' : submissionVersionLabel(scope.submissionVersion);
      const name = item.name || '未命名产物';
      const capabilities = item.capabilities || {};
      const address = artifactAddress(scope, item);
      const disabled = busy || access.working;
      const previewKind = artifactPreviewKind(item);
      const send = (action, onSuccess) => access.run(action, (signal) => requestArtifact(scope, action, address, signal), onSuccess);
      const button = (title, onClick, more = {}) => h('button', {
        type: 'button', className: 'wh-btn xs', disabled, onClick, 'aria-label': title + '：' + name + '（' + version + '）', ...more,
      }, title);
      const canDownload = capabilities.download === true && Number.isSafeInteger(item.size) && item.size >= 0
        && item.size <= (Number.isSafeInteger(maxFileBytes) && maxFileBytes > 0 ? maxFileBytes : 64 * 1024 * 1024);
      const readPreview = () => {
        if (preview) { setPreview(null); return; }
        return access.run('preview', async (signal) => artifactPreviewValue(item, await fetchArtifactBytes(scope, item, signal)), setPreview);
      };
      return h('li', { className: 'wh-artifact-item' },
        h('div', { className: 'wh-sec-head' }, h('b', {}, name), h(Chip, { tone: 'plain' }, version),
          h('span', { className: 'wh-muted' }, [item.kind === 'git' ? 'Git' : '文件', formatArtifactSize(item.size)].filter(Boolean).join(' · '))),
        item.purpose ? h('div', { className: 'wh-form-note' }, item.purpose) : null,
        h('div', { className: 'wh-artifact-actions' },
          onToggle ? h('label', { className: 'wh-artifact-select' }, h('input', {
            type: 'checkbox', disabled, checked: selection.some((entry) => entry.id === item.id && entry.draft_version === item.draftVersion),
            'aria-label': '随本次提交：' + name + '（' + version + '）', onChange: (e) => onToggle(item, e.target.checked),
          }), '随本次提交') : null,
          previewKind ? button(preview ? '关闭预览' : draft ? '查看草稿' : '打开本版', readPreview, { 'aria-expanded': !!preview }) : null,
          canDownload ? button('下载', () => access.run('download', (signal) => fetchArtifactBytes(scope, item, signal), (bytes) => saveArtifactDownload(item, bytes))) : null,
          capabilities.location === true ? button('查看位置', () => send('location', (data) => {
            if (typeof data.location !== 'string' || !data.location) throw new Error('未返回逻辑位置');
            setLocation(data.location);
          })) : null,
          capabilities.locate === true ? button('本机定位', () => send('locate', (data) => {
            if (data.located !== true) throw new Error('未确认定位');
            setLocated(true);
          })) : null,
          draft && (writable || refreshDrafts) ? button('刷新草稿', () => send('refresh', () => onChanged('草稿已刷新，请按新版本核对和选择。'))) : null,
          draft && writable ? button('移除草稿…', () => setConfirmation('remove')) : null,
          !onToggle && capabilities.revoke === true && (!draft || writable) ? button('撤销访问…', () => setConfirmation('revoke')) : null,
        ),
        !previewKind && canDownload ? h('div', { className: 'wh-muted' }, '不提供页面预览，可下载此版本查看。') : null,
        location ? h(ArtifactLocation, { text: location }) : null,
        located ? h('div', { className: 'wh-form-note', role: 'status' }, '已请求在本机定位。') : null,
        preview ? h(ArtifactPreview, { preview, name }) : null,
        access.working && !confirmation ? h('div', { className: 'wh-form-note', role: 'status' }, '正在处理产物…') : null,
        access.error && !confirmation ? h('div', { className: 'wh-form-err', role: 'alert' }, access.error) : null,
        confirmation ? h(ConfirmDialog, {
          title: (confirmation === 'revoke' ? '撤销产物访问' : '移除产物草稿') + ' · ' + version,
          danger: true, confirmLabel: confirmation === 'revoke' ? '撤销访问' : '移除草稿',
          confirmDisabled: busy, onClose: () => setConfirmation(null),
          onConfirm: () => send(confirmation, () => onChanged(confirmation === 'revoke' ? '已撤销后续访问。' : '已移除草稿。')),
        },
          h('p', { className: 'wh-dialog-text' }, '产物：' + name),
           h('p', { className: 'wh-dialog-text' }, confirmation === 'revoke'
             ? '撤销会停止这个产物草稿及所有提交版本的后续访问，不限当前显示的稿次。不会删除已经下载或保存的副本。'
            : '草稿将从可选产物中移除；已经提交的固定版本不受影响。'),
          access.error ? h('div', { className: 'wh-form-err', role: 'alert' }, access.error) : null,
        ) : null,
      );
    }

    function ArtifactRegistrationForm({ scope, disabled, onChanged }) {
      const [input, setInput] = React.useState({ kind: 'file', path: '', repository: '', commit: '', name: '', purpose: '' });
      const edit = (field, value) => setInput((previous) => ({ ...previous, [field]: value }));
      const access = useArtifactAction();
      const formDisabled = disabled || access.working;
      const details = artifactRegistrationDetails(input);
      const register = (e) => {
        e.preventDefault();
        if (formDisabled || !details) return;
        return access.run('register', (signal) => requestArtifact(scope, 'register', details, signal), (data) => {
          if (!data.item || typeof data.item.id !== 'string') throw new Error('产物草稿未确认');
          setInput((previous) => ({ ...previous, path: '', commit: '', name: '', purpose: '' }));
          onChanged('已登记草稿，提交结果时可选择随本次提交。');
        });
      };
      const textField = (field, label, placeholder, className) => h(Field, { key: field, label, className },
        h('input', { className: 'wh-input', 'aria-label': label, value: input[field], placeholder, disabled: formDisabled, onChange: (e) => edit(field, e.target.value) }),
      );
      return h('details', { className: 'wh-delivery-history wh-artifact-form' },
        h('summary', {}, '登记产物草稿'),
        h('form', { onSubmit: register },
          h('div', { className: 'wh-form-grid' },
            h(Field, { label: '产物来源', className: 'span2' },
              h('select', { className: 'wh-input', 'aria-label': '产物来源', value: input.kind, disabled: formDisabled,
                onChange: (e) => setInput((previous) => ({ ...previous, kind: e.target.value, path: '' })) },
                h('option', { value: 'file' }, '工作区文件'), h('option', { value: 'git' }, 'Git 提交中的文件')),
            ),
            input.kind === 'git'
              ? [textField('repository', '仓库路径（可选）', '相对工作区；留空使用工作区仓库'),
                textField('commit', '完整 Git 提交标识', '40 或 64 位十六进制标识'),
                textField('path', '仓库内文件路径', '例如 docs/report.md', 'span2')]
              : textField('path', '工作区文件路径', '例如 reports/report.pdf；绝对路径须在工作区内', 'span2'),
            textField('name', '显示名称（可选）', '例如 验收说明'),
            textField('purpose', '用途（可选）', '验收人如何使用此产物'),
          ),
          h('div', { className: 'wh-artifact-actions' },
            h('button', { type: 'submit', className: 'wh-btn xs primary', disabled: formDisabled || !details }, access.working ? '登记中…' : '登记草稿'),
            h('span', { className: 'wh-muted' }, '登记不会提交；完成后在提交结果时选择要交付的版本。'),
          ),
          access.error ? h('div', { className: 'wh-form-err', role: 'alert' }, access.error) : null,
        ),
      );
    }

    function ArtifactInventoryPanel({ scope, inventory, busy, writable, refreshDrafts, selection = [], onToggle }) {
      const [notice, setNotice] = React.useState('');
      const draft = scope.view === 'draft';
      const limits = inventory.limits;
      const limitText = [
        limits?.maxItems > 0 ? '最多 ' + limits.maxItems + ' 项' : '',
        limits?.maxFileBytes > 0 ? '单项 ' + formatArtifactSize(limits.maxFileBytes) : '',
        limits?.maxSubmissionBytes > 0 ? '每稿 ' + formatArtifactSize(limits.maxSubmissionBytes) : '',
        limits?.maxWorkspaceBytes > 0 ? '工作区 ' + formatArtifactSize(limits.maxWorkspaceBytes) : '',
      ].filter(Boolean).join(' · ');
      const onChanged = (text) => { setNotice(text); if (!publishArtifactChange(scope)) inventory.reload(); };
      return h('section', { className: 'wh-artifacts', 'aria-label': draft ? '产物草稿' : '本版产物' },
        h('div', { className: 'wh-sec-head' },
          h('h4', { className: 'wh-sec-title' }, draft ? (onToggle ? '选择本次产物（可选）' : '产物草稿（未提交）') : '本版产物'),
          h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy || inventory.loading || !scope.workspaceId,
            onClick: () => { setNotice(''); inventory.reload(); } }, '刷新列表'),
        ),
        notice ? h('div', { className: 'wh-form-note', role: 'status' }, notice) : null,
        inventory.loading ? h('div', { className: 'wh-form-note', role: 'status' }, '正在加载产物…') : null,
        inventory.error ? h('div', { className: 'wh-form-err', role: 'alert' }, inventory.error) : null,
        draft && onToggle ? h('div', { className: 'wh-form-note' }, inventory.error
          ? '无法核对产物；清除选择后仍可只提交文本。'
          : '只会交付勾选的草稿版本。未勾选的草稿不属于本次提交。') : null,
        inventory.ready && !inventory.items.length ? h('div', { className: 'wh-form-note' }, draft ? '暂无已登记的产物草稿。'
          : scope.submissionVersion === null ? '旧版提交没有可核对的产物稿次。' : '本版没有已登记的可访问产物。') : null,
        inventory.items.length ? h('ul', { className: 'wh-artifact-list' }, inventory.items.map((item) => h(ArtifactRow, {
          key: JSON.stringify([inventory.requestKey, item.id, item.draftVersion]), scope, item, busy, writable, refreshDrafts, onChanged, selection, onToggle, maxFileBytes: limits?.maxFileBytes,
        }))) : null,
        draft && limitText ? h('div', { className: 'wh-muted' }, '产物额度：' + limitText) : null,
        draft && writable && !inventory.error ? h(ArtifactRegistrationForm, { scope, disabled: busy || !inventory.ready, onChanged }) : null,
      );
    }

    function VersionedArtifacts({ workspaceId, taskId, view, submissionVersion, busy, writable }) {
      const scope = { workspaceId, taskId, view, submissionVersion };
      return h(ScopedArtifactInventory, { key: JSON.stringify([workspaceId, taskId, view, submissionVersion]), scope, busy, writable });
    }

    function ScopedArtifactInventory({ scope, busy, writable }) {
      const inventory = useArtifactInventory(scope);
      return h(ArtifactInventoryPanel, { scope, inventory, busy, writable });
    }

    function ReasonDialog({ title, intro, label, placeholder, required, confirmLabel, danger, checkboxLabel, onSubmit, onClose, hint }) {
      const [reason, setReason] = React.useState('');
      const [checked, setChecked] = React.useState(false);
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const needReason = required !== false;
      const submit = async () => {
        if (workingRef.current) return;
        const text = reason.trim();
        if (needReason && !text) {
          setError('请填写' + (label || '原因'));
          return;
        }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const ok = await onSubmit({ reason: text, checked });
          if (ok) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title,
          onClose,
          width: 500,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn ' + (danger ? 'danger-solid' : 'primary'), onClick: submit, disabled: working }, working ? '处理中…' : (confirmLabel || '确认')),
          ],
        },
        intro ? h('div', { className: 'wh-dialog-text' }, intro) : null,
        h(
          Field,
          { label: label || '原因', required: needReason, hint },
          h('textarea', {
            className: 'wh-input wh-textarea',
            rows: 3,
            value: reason,
            placeholder: placeholder || '',
            onChange: (e) => setReason(e.target.value),
            'data-autofocus': true,
          }),
        ),
        checkboxLabel ? h('label', { className: 'wh-checkline' }, h('input', { type: 'checkbox', checked, onChange: (e) => setChecked(e.target.checked) }), h('span', {}, checkboxLabel)) : null,
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function NextStepDialog({ task, act, onClose }) {
      const initial = task.nextStep || {};
      const [text, setText] = React.useState(initial.text || '');
      const [owner, setOwner] = React.useState(initial.owner || (task.executor && task.executor.label) || '');
      const [waitingFor, setWaitingFor] = React.useState(initial.waitingFor || '');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const submit = async () => {
        if (workingRef.current) return;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const ok = await act('task.set_next_step', {
            id: task.id,
            next_step: text.trim(),
            next_owner: owner.trim(),
            waiting_for: waitingFor || 'none',
          }, '已更新下一步');
          if (ok) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(Dialog, {
        title: '更新下一步 · ' + task.id,
        onClose,
        width: 520,
        footer: [
          h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
          h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : '保存下一步'),
        ],
      },
        h('div', { className: 'wh-dialog-text' }, '用一句人话说明接下来由谁做什么。这只显示推进状态：不会改派、不改变任务状态、不会唤醒会话或自动推进任务。'),
        h(Field, { label: '下一步（由谁做什么）', hint: '例如：补齐并发恢复回归并提交结果。清空下一步且不选等待对象会清除记录。' },
          h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: text, onChange: (e) => setText(e.target.value), 'data-autofocus': true }),
        ),
        h(Field, { label: '由谁推进（负责人）', hint: '可填写执行者、某个协作者、用户或外部角色；留空时默认当前执行者。' },
          h('input', { className: 'wh-input', value: owner, onChange: (e) => setOwner(e.target.value) }),
        ),
        h(Field, { label: '等待对象' },
          h('select', { className: 'wh-input', value: waitingFor, onChange: (e) => setWaitingFor(e.target.value) },
            [['', '不等待：由负责人继续推进'], ['collaborator', '等待协作者（协同复核/回传）'], ['user', '等待用户'], ['external', '等待外部条件或人员']]
              .map(([value, label]) => h('option', { key: value, value }, label)),
          ),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function DeliveryDialog({ task, act, onClose }) {
      const current = task.delivery || {};
      const initial = asArray(current.allowedActions);
      const [postReport, setPostReport] = React.useState(initial.includes('post_report'));
      const [markProgress, setMarkProgress] = React.useState(initial.includes('mark_progress'));
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const submit = async () => {
        if (workingRef.current) return;
        const allowed = [];
        if (postReport) allowed.push('post_report');
        if (markProgress) allowed.push('mark_progress');
        if (!allowed.length) { setError('至少选择一项明确允许的动作；不允许任何动作时请保持只读。'); return; }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const ok = await act('task.set_delivery', { id: task.id, delivery_mode: 'task_delivery', allowed_actions: allowed }, '已允许任务内交付（仅所选动作）');
          if (ok) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(Dialog, {
        title: '允许任务内交付 · ' + task.id,
        onClose,
        width: 500,
        footer: [
          h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
          h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : '保存授权'),
        ],
      },
        h('div', { className: 'wh-dialog-text' }, '接受协同不授予写入权限。只有你（用户）可以选择下列动作；授权不包含直接添加共享笔记、共享私记、提交结果或改派任务。'),
        h('label', { className: 'wh-checkline' },
          h('input', { type: 'checkbox', checked: postReport, 'data-autofocus': true, onChange: (e) => setPostReport(e.target.checked) }),
          h('span', {}, '向本任务贴报告：允许已接受协作者用 deliver_report 把报告保存为任务共享笔记（仍不能提交结果或改变任务状态）'),
        ),
        h('label', { className: 'wh-checkline' },
          h('input', { type: 'checkbox', checked: markProgress, onChange: (e) => setMarkProgress(e.target.checked) }),
          h('span', {}, '标记指定进度点：允许协作者直接标记已存在且归属自己的进度点。随报告一起标记时还需要“向本任务贴报告”权限。'),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    // ------------------------------------------------------------------
    // Form modals
    // ------------------------------------------------------------------
    function TaskFormModal({ mode, task, prefill, state, modules, act, onClose, onCreated }) {
      const isEdit = mode === 'edit' && !!task;
      const pf = prefill || {};
      const [title, setTitle] = React.useState(isEdit ? (task.title || '') : (pf.title || ''));
      const [description, setDescription] = React.useState(isEdit ? (task.description || '') : (pf.description || ''));
      const [acceptance, setAcceptance] = React.useState(isEdit ? (task.acceptance || '') : (pf.acceptance || ''));
      const [type, setType] = React.useState(isEdit ? (task.type || 'feature') : (pf.type || 'feature'));
      const [priority, setPriority] = React.useState(isEdit ? (task.priority || 'P2') : (pf.priority || 'P2'));
      const [size, setSize] = React.useState(isEdit ? (task.size || '') : (pf.size || ''));
      const [moduleId, setModuleId] = React.useState(isEdit ? (task.moduleId || '') : (pf.module_id || ''));
      const [requirementId, setRequirementId] = React.useState(isEdit ? (task.requirementId || '') : (pf.requirement_id || ''));
      const [manualReview, setManualReview] = React.useState(false);
      const [tagsText, setTagsText] = React.useState(isEdit ? tagsToText(task.tags) : (pf.tags ? tagsToText(pf.tags) : ''));
      const [checklistText, setChecklistText] = React.useState('');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);

      const requirements = asArray(state && state.requirements).filter((r) => {
        if (r.id === requirementId) return true;
        if (r.archivedAt) return false;
        return r.status === 'confirmed' || r.status === 'active';
      });
      const moduleOptions = asArray(modules).filter((m) => !m.archivedAt || m.id === moduleId);
      const canChooseManualReview = delegatedManualOnCreateAvailable(mode, type, requirementId);
      const changeDeliveryScope = (setter) => (e) => setter(e.target.value);

      const submit = async () => {
        if (workingRef.current) return;
        if (!title.trim()) {
          setError('请填写任务标题');
          return;
        }
        const payload = {
          title: title.trim(),
          description: description.trim(),
          acceptance: acceptance.trim(),
          type,
          priority,
          size: size || null,
          tags: splitTags(tagsText),
          module_id: moduleId || null,
          requirement_id: requirementId || null,
        };
        if (isEdit) payload.id = task.id;
        else {
          if (canChooseManualReview && manualReview) payload.delegated_review = false;
          payload.checklist = splitLines(checklistText);
          const origin = getHubOriginSessionId();
          if (origin) payload.source_session_id = origin;
        }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act(isEdit ? 'task.update' : 'task.create', payload, isEdit ? '任务已更新' : '任务已创建');
          if (res) {
            if (onCreated) onCreated(res);
            onClose();
          }
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };

      return h(
        Dialog,
        {
          title: isEdit ? '编辑任务 ' + task.id : '新建任务',
          subtitle: isEdit ? '修改任务的属性、需求归属与描述；处理节点由任务类型决定。' : '创建后默认进入「待认领」池；也可以稍后在任务详情里指派或派发。',
          onClose,
          width: 640,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : (isEdit ? '保存修改' : '创建任务')),
          ],
        },
        h(
          'div',
          { className: 'wh-form-grid' },
          h(Field, { label: '标题', required: true, className: 'span2' }, h('input', { className: 'wh-input', value: title, placeholder: '一句话说明要完成什么', onChange: changeDeliveryScope(setTitle), 'data-autofocus': true })),
          h(Field, { label: '类型', hint: '节点：' + (TYPE_NODES[type] || '') },
            h('select', { className: 'wh-input', value: type, onChange: changeDeliveryScope(setType) },
              TASK_TYPE_KEYS.map((k) => h('option', { key: k, value: k }, TASK_TYPES[k].label)),
            ),
          ),
          h(Field, { label: '优先级' },
            h('select', { className: 'wh-input', value: priority, onChange: (e) => setPriority(e.target.value) },
              ['P0', 'P1', 'P2', 'P3'].map((p) => h('option', { key: p, value: p }, p + (p === 'P0' ? ' · 紧急阻塞' : p === 'P1' ? ' · 高' : p === 'P2' ? ' · 中' : ' · 低'))),
            ),
          ),
          h(Field, { label: '大小（可选）', hint: '仅作路由建议' },
            h('select', { className: 'wh-input', value: size, onChange: (e) => setSize(e.target.value) },
              h('option', { value: '' }, '不设置'),
              h('option', { value: 'S' }, 'S · 小'),
              h('option', { value: 'M' }, 'M · 中'),
              h('option', { value: 'L' }, 'L · 大'),
            ),
          ),
          h(Field, { label: '模块', hint: moduleOptions.length === 0 ? '尚未配置模块' : '可选' },
            h('select', { className: 'wh-input', value: moduleId, onChange: changeDeliveryScope(setModuleId), disabled: moduleOptions.length === 0 },
              h('option', { value: '' }, moduleOptions.length === 0 ? '未配置模块' : '不指定模块'),
              moduleOptions.map((m) => h('option', { key: m.id, value: m.id }, m.name + (m.archivedAt ? '（已归档）' : ''))),
            ),
          ),
          h(Field, { label: '关联需求', hint: '只能选择已确认或进行中的需求；草案需求需先确认。' },
            h('select', { className: 'wh-input', value: requirementId, onChange: changeDeliveryScope(setRequirementId) },
              h('option', { value: '' }, '不关联需求'),
              requirements.map((r) => h('option', { key: r.id, value: r.id }, r.id + ' · ' + r.title + ((REQ_STATUS[r.status] || {}).label ? '（' + REQ_STATUS[r.status].label + '）' : ''))),
            ),
          ),
          h(Field, { label: '标签', hint: '用逗号分隔，例如：前端, 体验', className: 'span2' },
            h('input', { className: 'wh-input', value: tagsText, placeholder: '前端, 体验', onChange: (e) => setTagsText(e.target.value) }),
          ),
          h(Field, { label: '目标 / 描述', hint: DESCRIPTION_HINT, className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: description, placeholder: '背景、目标或复现步骤（可选）', onChange: changeDeliveryScope(setDescription) }),
          ),
          h(Field, { label: '验收标准', hint: '每行一条；列表里会逐条展示', className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: acceptance, placeholder: '例如：\n列表可按需求分组\n验收通过后结果归集到需求', onChange: changeDeliveryScope(setAcceptance) }),
          ),
          canChooseManualReview ? h('div', { className: 'span2 wh-form-note wh-delegated-copy' },
            h('label', { className: 'wh-checkline' }, h('input', { type: 'checkbox', checked: manualReview, disabled: working,
              'aria-describedby': 'wh-task-delegated-manual-hint', onChange: (e) => setManualReview(e.target.checked) }),
              h('span', {}, '本任务需要人工验收')),
            h('p', { id: 'wh-task-delegated-manual-hint', className: 'wh-field-hint' },
              '试点启用后，符合规则的新任务默认获准入，不需另行勾选。若涉及现场核对、发布、外部产物或风险不明，请选择人工。'),
          ) : null,
          isEdit
            ? null
            : h(Field, { label: '检查项（可选）', hint: '每行一条；检查项是任务内的子任务，不独立派发、不单独建 worktree。', className: 'span2' },
                h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: checklistText, placeholder: '例如：\n补充单元测试\n更新 README', onChange: (e) => setChecklistText(e.target.value) }),
              ),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function RegressionModal({ source, act, onClose, onCreated }) {
      const summary = source && source.result && source.result.summary ? source.result.summary : '';
      const defaultDesc = '回归自 ' + source.id + '「' + (source.title || '') + '」。' + (summary ? '\n原任务结果摘要：' + summary : '') + '\n\n现象 / 复现步骤：\n期望结果：\n实际结果：\n环境 / 版本：\n影响范围：';
      const [title, setTitle] = React.useState('[回归] ' + (source.title || ''));
      const [description, setDescription] = React.useState(defaultDesc);
      const [priority, setPriority] = React.useState(source.priority || 'P2');
      const [size, setSize] = React.useState(source.size || 'S');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const submit = async () => {
        if (workingRef.current) return;
        if (!title.trim()) {
          setError('请填写关联缺陷标题');
          return;
        }
        const payload = { id: source.id, title: title.trim(), description: description.trim(), priority, size: size || null };
        const origin = getHubOriginSessionId();
        if (origin) payload.source_session_id = origin;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.report_regression', payload, '已创建关联缺陷');
          if (res) {
            if (onCreated) onCreated(res);
            onClose();
          }
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      const inherited = [];
      if (source.requirementId) inherited.push('需求 ' + source.requirementId);
      if (source.moduleId) inherited.push('模块 ' + source.moduleId);
      return h(
        Dialog,
        {
          title: '报告回归 · ' + source.id,
          subtitle: '新建一个关联缺陷（类型：缺陷）；原任务的结果与历史保留，不自动重开原任务。',
          onClose,
          width: 640,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '创建中…' : '创建关联缺陷'),
          ],
        },
        h('div', { className: 'wh-form-grid' },
          h(Field, { label: '关联缺陷标题', required: true, className: 'span2' },
            h('input', { className: 'wh-input', value: title, onChange: (e) => setTitle(e.target.value), 'data-autofocus': true }),
          ),
          h(Field, { label: '优先级' },
            h('select', { className: 'wh-input', value: priority, onChange: (e) => setPriority(e.target.value) },
              ['P0', 'P1', 'P2', 'P3'].map((p) => h('option', { key: p, value: p }, p)),
            ),
          ),
          h(Field, { label: '大小（可选）' },
            h('select', { className: 'wh-input', value: size, onChange: (e) => setSize(e.target.value) },
              h('option', { value: '' }, '不设置'),
              ['S', 'M', 'L'].map((s) => h('option', { key: s, value: s }, s)),
            ),
          ),
          h(Field, { label: '目标 / 描述', hint: DESCRIPTION_HINT, className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 8, value: description, onChange: (e) => setDescription(e.target.value) }),
          ),
          h('div', { className: 'wh-form-note span2' },
            '新缺陷默认进入待认领池，类型固定为「缺陷」，标签自动加 regression' + (inherited.length ? '；继承 ' + inherited.join(' / ') : '；不关联需求') + '。',
          ),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function AcceptanceStepsModal({ task, act, onClose }) {
      const initialRows = acceptanceStepsOf(task).map((s) => ({ action: s.action || '', expect: s.expect || '', note: s.note || '' }));
      const [rows, setRows] = React.useState(initialRows.length ? initialRows : [{ action: '', expect: '', note: '' }]);
      const [note, setNote] = React.useState(task.acceptanceNote || '');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const setRow = (index, key, value) => setRows((current) => current.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
      const addRow = () => setRows((current) => [...current, { action: '', expect: '', note: '' }]);
      const removeRow = (index) => setRows((current) => (current.length <= 1 ? [{ action: '', expect: '', note: '' }] : current.filter((_, i) => i !== index)));
      const submit = async () => {
        if (workingRef.current) return;
        const cleaned = rows
          .map((row) => ({ action: row.action.trim(), expect: row.expect.trim(), note: row.note.trim() }))
          .filter((row) => row.action || row.expect || row.note);
        if (cleaned.some((row) => !row.action || !row.expect)) {
          setError('每一步都需要填写「操作」和「应看到」；如果该行不需要，请移除或清空它。');
          return;
        }
        if (cleaned.length > 50) {
          setError('验收步骤不能超过 50 条。');
          return;
        }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.set_acceptance', { id: task.id, acceptance_steps: cleaned, acceptance_note: note.trim() }, '验收步骤已保存');
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title: '编辑验收步骤 · ' + task.id,
          subtitle: task.title,
          onClose,
          width: 760,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : '保存验收步骤'),
          ],
        },
        h('div', { className: 'wh-acc-edit-intro' }, '验收步骤由任务创建者在创建时填写，执行者在提交前可补充。每步包含「操作」与「应看到」；验收人核对后勾选。任务提交后锁定，如需修改须由验收人退回。'),
        rows.map((row, i) => h('div', { key: i, className: 'wh-acc-edit-row' },
          h('div', { className: 'wh-acc-edit-no' }, String(i + 1).padStart(2, '0')),
          h('div', { className: 'wh-acc-edit-fields' },
            h('div', { className: 'wh-acc-edit-field' },
              h('label', {}, '操作'),
              h('input', { className: 'wh-input', value: row.action, placeholder: '验收人做什么…', 'data-autofocus': i === 0 ? true : undefined, onChange: (e) => setRow(i, 'action', e.target.value) }),
            ),
            h('div', { className: 'wh-acc-edit-field' },
              h('label', {}, '应看到（预期结果）'),
              h('input', { className: 'wh-input', value: row.expect, placeholder: '看到什么算通过…', onChange: (e) => setRow(i, 'expect', e.target.value) }),
            ),
            h('div', { className: 'wh-acc-edit-foot' },
              h('span', { className: 'wh-acc-edit-note-label' }, '注意（可选）'),
              h('button', { type: 'button', className: 'wh-acc-edit-remove', onClick: () => removeRow(i) }, '移除此步'),
            ),
            h('input', { className: 'wh-input', value: row.note, placeholder: '例如：验证后取消演示任务；某项不在本任务范围', onChange: (e) => setRow(i, 'note', e.target.value) }),
          ),
        )),
        h('div', { className: 'wh-acc-edit-actions' },
          h('button', { type: 'button', className: 'wh-acc-add-step', onClick: addRow }, '＋ 添加步骤'),
          h('span', { className: 'wh-muted', style: { fontSize: '10.5px' } }, '空白行会被忽略；最多 50 步'),
        ),
        h(Field, { label: '验收注意事项（可选）', hint: '任务级提醒，例如已知限制、清理要求；显示在验收步骤下方。' },
          h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: note, placeholder: '例如：FTS 未启用，不在本任务范围；验证后取消演示缺陷…', onChange: (e) => setNote(e.target.value) }),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function RequirementFormModal({ mode, requirement, prefill, modules, act, onClose, onCreated }) {
      const isEdit = mode === 'edit' && !!requirement;
      const pf = prefill || {};
      const [title, setTitle] = React.useState(isEdit ? (requirement.title || '') : (pf.title || ''));
      const [description, setDescription] = React.useState(isEdit ? (requirement.description || '') : (pf.description || ''));
      const [acceptance, setAcceptance] = React.useState(isEdit ? (requirement.acceptance || '') : (pf.acceptance || ''));
      const [priority, setPriority] = React.useState(isEdit ? (requirement.priority || 'P2') : (pf.priority || 'P2'));
      const [moduleId, setModuleId] = React.useState(isEdit ? (requirement.moduleId || '') : (pf.module_id || ''));
      const [targetDate, setTargetDate] = React.useState(isEdit ? toDateInput(requirement.targetDate) : (pf.target_date || ''));
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const moduleOptions = asArray(modules).filter((m) => !m.archivedAt || m.id === moduleId);

      const submit = async () => {
        if (workingRef.current) return;
        if (!title.trim()) {
          setError('请填写需求标题');
          return;
        }
        const payload = {
          title: title.trim(),
          description: description.trim(),
          acceptance: acceptance.trim(),
          priority,
          module_id: moduleId || null,
          target_date: targetDate || null,
        };
        if (isEdit) payload.id = requirement.id;
        else {
          const origin = getHubOriginSessionId();
          if (origin) payload.source_session_id = origin;
        }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act(isEdit ? 'requirement.update' : 'requirement.create', payload, isEdit ? '需求已更新' : '需求已创建（草案）');
          if (res) {
            if (onCreated) onCreated(res);
            onClose();
          }
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };

      return h(
        Dialog,
        {
          title: isEdit ? '编辑需求 ' + requirement.id : '新建需求',
          subtitle: isEdit ? '需求是交付容器，不直接执行；进度由任务自动汇总。' : '新需求为「草案」；确认后才能拆任务、关联任务。',
          onClose,
          width: 640,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : (isEdit ? '保存修改' : '创建需求')),
          ],
        },
        h(
          'div',
          { className: 'wh-form-grid' },
          h(Field, { label: '标题', required: true, className: 'span2' }, h('input', { className: 'wh-input', value: title, placeholder: '这次要交付什么', onChange: (e) => setTitle(e.target.value), 'data-autofocus': true })),
          h(Field, { label: '优先级' },
            h('select', { className: 'wh-input', value: priority, onChange: (e) => setPriority(e.target.value) },
              ['P0', 'P1', 'P2', 'P3'].map((p) => h('option', { key: p, value: p }, p)),
            ),
          ),
          h(Field, { label: '默认模块', hint: moduleOptions.length === 0 ? '尚未配置模块' : '任务默认继承，可覆盖' },
            h('select', { className: 'wh-input', value: moduleId, onChange: (e) => setModuleId(e.target.value), disabled: moduleOptions.length === 0 },
              h('option', { value: '' }, moduleOptions.length === 0 ? '未配置模块' : '不指定模块'),
              moduleOptions.map((m) => h('option', { key: m.id, value: m.id }, m.name + (m.archivedAt ? '（已归档）' : ''))),
            ),
          ),
          h(Field, { label: '目标日期（可选）', className: 'span2' },
            h('input', { className: 'wh-input', type: 'date', value: targetDate, onChange: (e) => setTargetDate(e.target.value) }),
          ),
          h(Field, { label: '目标 / 背景', hint: DESCRIPTION_HINT, className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: description, placeholder: '为什么做、要达成什么（可选）', onChange: (e) => setDescription(e.target.value) }),
          ),
          h(Field, { label: '验收标准', hint: '每行一条', className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: acceptance, placeholder: '例如：\n关键路径可用\n结果可归集到需求', onChange: (e) => setAcceptance(e.target.value) }),
          ),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function MemoryFormModal({ mode, memory, act, modules, onClose, onCreated }) {
      const isEdit = mode === 'edit' && !!memory;
      const isSupersede = mode === 'supersede' && !!memory;
      const isDraftEdit = isEdit && memory.status === 'candidate';
      const moduleOptions = asArray(modules).filter((m) => !m.archivedAt);
      const [disposition, setDisposition] = React.useState('remember');
      const [kind, setKind] = React.useState(memory && memory.kind ? memory.kind : 'convention');
      const [title, setTitle] = React.useState(memory ? (memory.title || '') : '');
      const [content, setContent] = React.useState(memory ? (memory.content || '') : '');
      const [scope, setScope] = React.useState(memory && memory.scope === 'module' && moduleOptions.length > 0 ? 'module' : 'workspace');
      const [moduleId, setModuleId] = React.useState(memory && memory.moduleId ? memory.moduleId : '');
      const [tagsText, setTagsText] = React.useState(memory ? tagsToText(memory.tags) : '');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);

      const submit = async () => {
        if (workingRef.current) return;
        if (!title.trim()) {
          setError('请填写记忆标题');
          return;
        }
        if (!content.trim()) {
          setError('请填写记忆内容');
          return;
        }
        if (scope === 'module' && !moduleId) {
          setError('选择「指定模块」时请选择适用模块');
          return;
        }
        const base = {
          kind,
          title: title.trim(),
          content: content.trim(),
          scope,
          module_id: scope === 'module' ? moduleId : null,
        };
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          let res;
          if (isSupersede) {
            res = await act('memory.supersede', Object.assign({ id: memory.id }, base), '新条目已立即生效并进入匹配；旧条目已标记为「已替代」并停止匹配');
          } else if (isEdit) {
            res = await act('memory.edit', Object.assign({ id: memory.id }, base), isDraftEdit ? '草稿已保存，仍为待确认候选，不会生效' : '修改已保存，仍为生效中');
          } else {
            const action = disposition === 'propose' ? 'memory.propose' : 'memory.remember';
            res = await act(action, Object.assign({}, base, { tags: splitTags(tagsText) }), disposition === 'propose' ? '候选记忆已提交，等待确认' : '记忆已直接生效');
          }
          if (res) {
            if (onCreated) onCreated(res);
            onClose();
          }
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };

      const dialogTitle = isSupersede
        ? '标记替代（直接生效） · ' + memory.id
        : isDraftEdit
          ? '编辑草稿 · ' + memory.id
          : isEdit ? '编辑记忆 · ' + memory.id : '新增记忆';
      const dialogSub = isSupersede
        ? '用新结论替代旧条目：旧记忆会保留为「已替代」只读历史，不会被删除；新条目按当前内容立即生效。'
        : isDraftEdit
          ? '只修改这条候选的草稿内容；保存后仍是待确认候选，不会生效。取消不改动任何内容。'
          : isEdit
            ? '修改当前生效内容并保留版本记录，不会创建替代条目；不再适用时请使用「标记替代（直接生效）」或「归档」。'
            : '「直接生效」立刻参与匹配；「提交候选」进入记忆页待确认与收件箱。';
      return h(
        Dialog,
        {
          title: dialogTitle,
          subtitle: dialogSub,
          onClose,
          width: 620,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : (isSupersede ? '立即替代并生效' : isDraftEdit ? '保存草稿（仍为候选）' : isEdit ? '保存修改' : (disposition === 'propose' ? '提交候选' : '保存并生效'))),
          ],
        },
        isSupersede
          ? h('div', { className: 'wh-form-warning', role: 'note' },
              h('b', {}, '这会立即改变生效结论：'),
              '保存后新条目立即生效并进入匹配；旧条目立即停止匹配并标记为「已替代」，不会生成新的待确认候选。',
              h('div', { className: 'wh-form-warning-sub' }, '如果只想修改内容、保持当前状态，请取消并使用「编辑草稿」；普通编辑不会生效或替代旧条目。'),
            )
          : isDraftEdit
            ? h('div', { className: 'wh-form-warning', role: 'note' },
                h('b', {}, '编辑草稿：'),
                '保存后仍为待确认候选，不会静默生效；取消不会改动任何内容。确认或标记替代请分别使用详情中的「确认生效」或「标记替代（直接生效）」。',
              )
            : isEdit
              ? h('div', { className: 'wh-form-note', style: { marginBottom: '9px' } }, '这里只修改当前生效内容，仍为生效中；如需替换旧结论并让新条目生效，请使用「标记替代（直接生效）」。')
              : null,
        !isEdit && !isSupersede
          ? h(
              'div',
              { className: 'wh-radio-list', style: { maxHeight: 'none' } },
              h('button', { type: 'button', className: 'wh-radio-row' + (disposition === 'remember' ? ' on' : ''), onClick: () => setDisposition('remember') },
                h('span', { className: 'wh-radio-dot' }),
                h('span', { className: 'wh-rr-main' }, h('div', { className: 'wh-rr-title' }, '直接生效'), h('div', { className: 'wh-rr-sub' }, '明确约定或决策，立即参与派发与交接匹配')),
              ),
              h('button', { type: 'button', className: 'wh-radio-row' + (disposition === 'propose' ? ' on' : ''), onClick: () => setDisposition('propose') },
                h('span', { className: 'wh-radio-dot' }),
                h('span', { className: 'wh-rr-main' }, h('div', { className: 'wh-rr-title' }, '提交候选'), h('div', { className: 'wh-rr-sub' }, '待确认后再生效，进入记忆页「待确认」与收件箱')),
              ),
            )
          : null,
        h(
          'div',
          { className: 'wh-form-grid' },
          h(Field, { label: '类型', required: true },
            h('select', { className: 'wh-input', value: kind, onChange: (e) => setKind(e.target.value) },
              MEM_KIND_KEYS.map((k) => h('option', { key: k, value: k }, MEM_KINDS[k])),
            ),
          ),
          h(Field, { label: '范围', required: true, hint: moduleOptions.length === 0 ? '尚未配置模块，只能工作区通用' : null },
            h('select', { className: 'wh-input', value: scope, onChange: (e) => setScope(e.target.value) },
              h('option', { value: 'workspace' }, '工作区通用'),
              moduleOptions.length > 0 ? h('option', { value: 'module' }, '指定模块') : null,
            ),
          ),
          scope === 'module'
            ? h(Field, { label: '适用模块', required: true, className: 'span2' },
                h('select', { className: 'wh-input', value: moduleId, onChange: (e) => setModuleId(e.target.value) },
                  h('option', { value: '' }, '请选择模块'),
                  moduleOptions.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                ),
              )
            : null,
          h(Field, { label: '标题', required: true, className: 'span2' },
            h('input', { className: 'wh-input', value: title, placeholder: '一句话概括这条记忆', onChange: (e) => setTitle(e.target.value), 'data-autofocus': true }),
          ),
          h(Field, { label: '内容', required: true, hint: MEMORY_TYPE_HINTS[kind] || MEMORY_TYPE_HINTS.convention, className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 7, value: content, placeholder: MEMORY_TYPE_PLACEHOLDERS[kind] || MEMORY_TYPE_PLACEHOLDERS.convention, onChange: (e) => setContent(e.target.value) }),
          ),
          !isEdit && !isSupersede
            ? h(Field, { label: '标签', hint: '用逗号分隔（可选）', className: 'span2' },
                h('input', { className: 'wh-input', value: tagsText, placeholder: 'worktree, 约定', onChange: (e) => setTagsText(e.target.value) }),
              )
            : null,
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function SubmitResultModal({ task, workspaceId, act, onClose }) {
      const [summary, setSummary] = React.useState('');
      const [keyPoints, setKeyPoints] = React.useState('');
      const [changes, setChanges] = React.useState('');
      const [tests, setTests] = React.useState('');
      const [risks, setRisks] = React.useState('');
      const [next, setNext] = React.useState('');
      const [notDelivered, setNotDelivered] = React.useState('');
      const [unverified, setUnverified] = React.useState('');
      const [releaseDeclaration, setReleaseDeclaration] = React.useState('');
      const [selection, setSelection] = React.useState([]);
      const [candidatesText, setCandidatesText] = React.useState('');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const scope = { workspaceId, taskId: task.id, view: 'draft' };
      const manualSubmission = isDelegatedSubmissionCandidate(task);
      const inventory = useArtifactInventory(scope);
      const unavailableSelection = selection.length > 0 && (!inventory.ready || !artifactDraftSelectionMatches(selection, inventory.items));
      const toggleSelection = (item, checked) => setSelection((previous) => {
        const rest = previous.filter((entry) => entry.id !== item.id);
        return checked ? [...rest, { id: item.id, draft_version: item.draftVersion }] : rest;
      });

      const submit = async () => {
        if (workingRef.current || unavailableSelection) return;
        if (!summary.trim()) {
          setError('请填写结果摘要');
          return;
        }
        let candidates = null;
        if (candidatesText.trim()) {
          try {
            const parsed = JSON.parse(candidatesText);
            if (!Array.isArray(parsed)) {
              setError('候选记忆需为 JSON 数组，例如 [{"kind":"decision","title":"…","content":"…"}]');
              return;
            }
            for (let i = 0; i < parsed.length; i += 1) {
              const item = parsed[i];
              if (!item || typeof item !== 'object' || !item.title || !item.content) {
                setError('候选记忆第 ' + (i + 1) + ' 项缺少 title 或 content');
                return;
              }
            }
            candidates = parsed;
          } catch (e) {
            setError('候选记忆不是合法的 JSON：' + errText(e));
            return;
          }
        }
        const payload = {
          id: task.id,
          result_summary: summary,
          result_key_points: keyPoints.trim(),
          result_changes: changes,
          result_tests: tests,
          result_risks: risks,
          result_next: next,
          ...taskSubmissionExtras({ notDelivered, unverified, releaseDeclaration }, selection),
        };
        if (candidates && candidates.length > 0) payload.memory_candidates = candidates;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.submit', payload, manualSubmission ? '结果已提交，任务进入人工验收。' : '结果已提交，任务进入「待验收」',
            (failure) => setError(errText(failure)));
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };

      return h(
        Dialog,
        {
          title: '提交结果 · ' + task.id,
          subtitle: task.title,
          onClose,
          width: 660,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working || unavailableSelection },
              working ? '提交中…' : manualSubmission ? '提交给用户验收' : '提交结果并进入待验收'),
          ],
        },
        h(
          'div',
          { className: 'wh-form-grid' },
          manualSubmission ? h('p', { className: 'span2 wh-form-note wh-delegated-copy' }, DELEGATED_SUBMIT_NOTE) : null,
          h(Field, { label: '结果摘要', required: true, className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: summary, placeholder: '完成了什么、是否满足验收标准、需要确认什么', onChange: (e) => setSummary(e.target.value), 'data-autofocus': true }),
          ),
          h(Field, { label: '关键要点（可选，每行一条）', className: 'span2' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: keyPoints, placeholder: '例如：\n验收步骤与自动化证据已分开\n协作等待计数与失败状态已修正', onChange: (e) => setKeyPoints(e.target.value) }),
          ),
          h(Field, { label: '改动' }, h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: changes, placeholder: '例如：3 个文件，+142 / -18', onChange: (e) => setChanges(e.target.value) })),
          h(Field, { label: '自动化验证证据', hint: '绑定本次提交；只读、无需人工执行，不计入人工验收步骤。可写命令、结果、覆盖范围与环境；提交后补录另行记录。' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: tests, placeholder: '例如：node tests/xxx.test.mjs 12 / 12 通过（隔离环境）', onChange: (e) => setTests(e.target.value) }),
          ),
          h(Field, { label: '风险 / 待确认' }, h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: risks, placeholder: '需要验收人决定或注意的事项', onChange: (e) => setRisks(e.target.value) })),
          h(Field, { label: '下一步 / 后续' }, h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: next, placeholder: '可选的后续建议', onChange: (e) => setNext(e.target.value) })),
          h(Field, { label: '未交付（可选）' }, h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: notDelivered, 'aria-label': '未交付范围', onChange: (e) => setNotDelivered(e.target.value) })),
          h(Field, { label: '未验证（可选）' }, h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: unverified, 'aria-label': '未验证范围', onChange: (e) => setUnverified(e.target.value) })),
          h(Field, { label: '部署 / 发布声明（可选）', className: 'span2', hint: '这是提交方声明，不是部署证据；验收仍依据提交时证据和人工核对。' },
            h('select', { className: 'wh-input', value: releaseDeclaration, 'aria-label': '部署或发布声明', onChange: (e) => setReleaseDeclaration(e.target.value) },
              h('option', { value: '' }, '不填写声明'),
              Object.entries(RELEASE_DECLARATION_LABELS).map(([value, label]) => h('option', { key: value, value }, label)),
            ),
          ),
          h(Field, {
            label: '候选记忆（JSON，可选）',
            className: 'span2',
            hint: '提交后会进入记忆页「待确认」。kind 可选 convention / decision / architecture / pitfall / summary；scope 可选 workspace / module。例：[{"kind":"decision","title":"看板默认按最近更新排序","content":"…","scope":"workspace"}]',
          },
            h('textarea', { className: 'wh-input wh-textarea mono', rows: 3, value: candidatesText, placeholder: '[{"kind":"decision","title":"…","content":"…","scope":"workspace"}]', onChange: (e) => setCandidatesText(e.target.value) }),
          ),
        ),
        h(ArtifactInventoryPanel, { scope, inventory, selection, onToggle: toggleSelection, busy: working, refreshDrafts: true }),
        unavailableSelection ? h('div', { className: 'wh-form-note', role: 'status' },
          inventory.loading ? '正在核对所选草稿版本。' : '所选草稿版本有变或暂不可核对，请重新勾选，或清除选择后提交文本。',
          !inventory.loading ? h('button', { type: 'button', className: 'wh-btn xs', disabled: working, onClick: () => setSelection((previous) => inventory.ready
            ? previous.filter((entry) => artifactDraftSelectionMatches([entry], inventory.items)) : []) }, '清除无法核对的选择') : null,
        ) : null,
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function AssignModal({ task, sessions, agentStatus, act, onClose, queueMode }) {
      const options = asArray(sessions).filter((s) => s && s.id && s.status !== 'archived' && (agentStatus || {})[s.id] !== 'archived');
      const initial = task.executor && task.executor.sessionId && options.some((s) => s.id === task.executor.sessionId) ? task.executor.sessionId : '';
      const [sessionId, setSessionId] = React.useState(initial);
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const isReassign = !!(task.executor && task.executor.sessionId);

      const submit = async () => {
        if (workingRef.current) return;
        if (!sessionId) {
          setError('请选择一个会话');
          return;
        }
        const s = options.find((x) => x.id === sessionId);
        const label = (s && s.title) || ('会话 ' + shortId(sessionId));
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = queueMode
            ? await act('task.enqueue', { id: task.id, session_id: sessionId, reason: '手动加入会话队列' }, '已加入 ' + label + ' 的队列')
            : await act('task.assign', { id: task.id, session_id: sessionId, session_label: label }, isReassign ? '已改派给 ' + label : '已指派给 ' + label);
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };

      return h(
        Dialog,
        {
          title: (queueMode ? '加入会话队列 · ' : (isReassign ? '改派任务 · ' : '指派给会话 · ')) + task.id,
          subtitle: task.title + (queueMode ? '。任务进入所选会话的队列，按加入顺序处理；管理员/用户可暂停、清空或改派。' : '。指派后任务进入「已分派·待接取」，由执行会话认领。'),
          onClose,
          width: 560,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working || options.length === 0 }, working ? '处理中…' : (queueMode ? '加入队列' : (isReassign ? '确认改派' : '确认指派'))),
          ],
        },
        options.length === 0
          ? h('div', { className: 'wh-form-note' }, '当前工作区没有可用会话。请先新建或打开一个会话，再回来指派。')
          : h(
              'div',
              { className: 'wh-radio-list' },
              options.map((s) => {
                const st = sessionStatusOf(sessions, agentStatus, s.id);
                const ss = SESSION_STATUS[st] || SESSION_STATUS.offline;
                return h(
                  'button',
                  { key: s.id, type: 'button', className: 'wh-radio-row' + (sessionId === s.id ? ' on' : ''), onClick: () => setSessionId(s.id) },
                  h('span', { className: 'wh-radio-dot' }),
                  h('span', { className: 'wh-rr-main' },
                    h('div', { className: 'wh-rr-title' }, s.title || '未命名会话'),
                    h('div', { className: 'wh-rr-sub' }, h(Dot, { tone: ss.dot }), ss.label, h('span', {}, '· 会话 ' + shortId(s.id)), s.cwd ? h('span', { style: { fontFamily: 'var(--wh-mono)' } }, '· ' + s.cwd) : null),
                  ),
                );
              }),
            ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function DispatchSessionModal({ task, act, onClose }) {
      const [worktree, setWorktree] = React.useState(true);
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const submit = async () => {
        if (workingRef.current) return;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.dispatch_session', { id: task.id, worktree: !!worktree }, worktree ? '已新建独立会话与 worktree，并派发任务' : '已新建独立会话并派发任务');
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title: '新建独立会话并派发 · ' + task.id,
          subtitle: task.title,
          onClose,
          width: 520,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '派发中…' : '新建会话并派发'),
          ],
        },
        h('div', { className: 'wh-dialog-text' }, '任务中心会新建一个以「' + task.id + ' · ' + task.title + '」命名的独立会话，归入左侧会话列表，可随时打开接管。任务专属会话在任务关闭后按规则自动归档（可恢复）。'),
        h('label', { className: 'wh-checkline' }, h('input', { type: 'checkbox', checked: worktree, onChange: (e) => setWorktree(e.target.checked) }), h('span', {}, '创建独立 worktree 与分支（隔离执行；不勾选则在该会话当前工作目录执行）')),
        h('div', { className: 'wh-form-note' }, 'worktree 由任务中心管理：只有所有使用它的任务都关闭、分支已合并且工作区干净时才会自动清理；分支与提交始终保留。'),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function DispatchSubagentModal({ task, sessions, agentStatus, act, onClose }) {
      const parents = asArray(sessions).filter((s) => s && s.id && s.live && (agentStatus || {})[s.id] !== 'archived');
      const [parent, setParent] = React.useState(parents.length > 0 ? parents[0].id : '');
      const [name, setName] = React.useState('');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const submit = async () => {
        if (workingRef.current) return;
        if (!parent) {
          setError('请选择父会话');
          return;
        }
        const payload = { id: task.id, parent_session: parent };
        if (name.trim()) payload.name = name.trim();
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.dispatch_subagent', payload, '已派给子代理');
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title: '派给子代理 · ' + task.id,
          subtitle: task.title + '。子代理挂在所选会话下，共享当前 checkout，不单独占左侧会话列表。',
          onClose,
          width: 560,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working || parents.length === 0 }, working ? '派发中…' : '派给子代理'),
          ],
        },
        parents.length === 0
          ? h('div', { className: 'wh-form-note' }, '当前没有在线会话可作为父会话。请先打开或新建一个会话。')
          : h(
              React.Fragment,
              null,
              h(Field, { label: '父会话', required: true, hint: '只列出在线会话（live）' },
                h('select', { className: 'wh-input', value: parent, onChange: (e) => setParent(e.target.value) },
                  parents.map((s) => h('option', { key: s.id, value: s.id }, (s.title || '未命名会话') + ' · ' + shortId(s.id))),
                ),
              ),
              h(Field, { label: '子代理名（可选）', hint: '不填则由任务中心按任务生成' },
                h('input', { className: 'wh-input', value: name, placeholder: '例如 memory', onChange: (e) => setName(e.target.value) }),
              ),
            ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function AttachModal({ task, state, act, onClose }) {
      const candidates = asArray(state && state.tasks).filter((t) => t.id !== task.id && !t.archivedAt && !t.attachedToTaskId && ['assigned', 'in_progress', 'blocked', 'review'].indexOf(t.status) >= 0 && t.executor && t.executor.sessionId);
      const [hostId, setHostId] = React.useState('');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const submit = async () => {
        if (workingRef.current) return;
        if (!hostId) {
          setError('请选择宿主任务');
          return;
        }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.attach', { id: task.id, host_task_id: hostId }, '已并入 ' + hostId + ' 的会话');
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title: '并入活跃任务 · ' + task.id,
          subtitle: task.title + '。复用宿主任务的执行会话与 worktree，不新建会话、不新建分支；任务仍保留自己的 id、节点与结果。',
          onClose,
          width: 600,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working || candidates.length === 0 }, working ? '处理中…' : '确认并入'),
          ],
        },
        candidates.length === 0
          ? h('div', { className: 'wh-form-note' }, '当前没有可并入的活跃任务。宿主任务必须处于「已分派待接取 / 进行中 / 阻塞 / 待验收」且已有执行会话。')
          : h(
              'div',
              { className: 'wh-radio-list' },
              candidates.map((t) => h(
                'button',
                { key: t.id, type: 'button', className: 'wh-radio-row' + (hostId === t.id ? ' on' : ''), onClick: () => setHostId(t.id) },
                h('span', { className: 'wh-radio-dot' }),
                h('span', { className: 'wh-rr-main' },
                  h('div', { className: 'wh-rr-title' }, h('span', { className: 'wh-t-id' }, t.id + ' '), t.title),
                  h('div', { className: 'wh-rr-sub' }, h(TypeTag, { type: t.type }), h(StatusText, { map: TASK_STATUS, value: t.status }), h('span', {}, execLabelOf(t)), t.worktree && t.worktree.branch ? h('span', { style: { fontFamily: 'var(--wh-mono)' } }, t.worktree.branch) : null),
                ),
              )),
            ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function LinkTaskModal({ requirement, state, act, onClose }) {
      const [keyword, setKeyword] = React.useState('');
      const [taskId, setTaskId] = React.useState('');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const reqMap = new Map(asArray(state && state.requirements).map((r) => [r.id, r]));
      const kw = keyword.trim().toLowerCase();
      const candidates = asArray(state && state.tasks).filter((t) => !t.archivedAt && t.requirementId !== requirement.id).filter((t) => {
        if (!kw) return true;
        return (t.id + ' ' + (t.title || '') + ' ' + (t.description || '')).toLowerCase().indexOf(kw) >= 0;
      }).slice(0, 80);
      const submit = async () => {
        if (workingRef.current) return;
        if (!taskId) {
          setError('请选择要关联的任务');
          return;
        }
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('task.update', { id: taskId, requirement_id: requirement.id }, '任务 ' + taskId + ' 已关联到 ' + requirement.id);
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      return h(
        Dialog,
        {
          title: '关联已有任务到 ' + requirement.id,
          subtitle: requirement.title + '。可关联无需求或属于其它需求的任务（关联后会从原需求移出）。',
          onClose,
          width: 600,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working || candidates.length === 0 }, working ? '处理中…' : '确认关联'),
          ],
        },
        h('input', { className: 'wh-input', value: keyword, placeholder: '按编号、标题或描述筛选任务…', onChange: (e) => setKeyword(e.target.value), 'data-autofocus': true }),
        candidates.length === 0
          ? h('div', { className: 'wh-form-note' }, kw ? '没有匹配「' + keyword.trim() + '」的候选任务。' : '没有可关联的任务：该需求下已有全部任务，或任务都已归档。')
          : h(
              'div',
              { className: 'wh-radio-list', style: { maxHeight: '320px' } },
              candidates.map((t) => {
                const oldReq = t.requirementId ? reqMap.get(t.requirementId) : null;
                return h(
                  'button',
                  { key: t.id, type: 'button', className: 'wh-radio-row' + (taskId === t.id ? ' on' : ''), onClick: () => setTaskId(t.id) },
                  h('span', { className: 'wh-radio-dot' }),
                  h('span', { className: 'wh-rr-main' },
                    h('div', { className: 'wh-rr-title' }, h('span', { className: 'wh-t-id' }, t.id + ' '), t.title),
                    h('div', { className: 'wh-rr-sub' }, h(TypeTag, { type: t.type }), h(StatusText, { map: TASK_STATUS, value: t.status }), t.requirementId ? h(Chip, { purple: true, tone: 'purple' }, '原属 ' + t.requirementId + (oldReq ? ' · ' + oldReq.title : '')) : h(Chip, {}, '未关联需求')),
                  ),
                );
              }),
            ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    const DELEGATED_MANUAL_EXCEPTIONS = '有人工步骤、外部产物、双方确认、发布、权限、安全或隐私、真实数据操作、未定体验或风险，以及并入或共享资源的任务仍走人工。';
    const DEVELOPMENT_MANUAL_EXCEPTIONS = '触及人工例外路径、权限、安全、隐私、真实数据、发布或未核清风险时，仍走人工。用户允许跨链路委托也不能免除这些限制。';
    const WORKSPACE_DEVELOPMENT_BOUNDARY = '只适用于规则生效后创建、符合所选业务链路的新任务。范围不清或触及人工边界时走人工验收。';

    function DevelopmentScopeFields({ draft, requirements, update }) {
      const editScope = (id, edit) => update((current) => {
        const scope = current.developmentScopes.find((item) => item.requirementId === id);
        const edited = edit(scope || emptyDevelopmentScope(id));
        return { ...current, developmentScopes: scope ? current.developmentScopes.map((item) => item === scope ? edited : item)
          : [...current.developmentScopes, edited] };
      });
      const editChain = (id, index, edit) => editScope(id, (scope) => ({ ...scope,
        chains: scope.chains.map((chain, i) => i === index ? { ...chain, ...edit } : chain) }));
      const pathsInput = (label, paths, onChange, hint) => h('label', { className: 'wh-field' },
        h('span', { className: 'wh-field-label' }, label),
        h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: paths.join('\n'),
          onChange: (e) => onChange(e.target.value.split(/\r?\n/)) }),
        hint ? h('span', { className: 'wh-field-hint' }, hint) : null);
      const scopes = selectedDevelopmentScopes(draft);
      return scopes.length ? h('fieldset', { className: 'wh-delegated-group wh-delegated-policy' },
        h('legend', { className: 'wh-field-label' }, '仓库与业务链路范围'),
        ...scopes.map(({ requirementId, repository, chains, manualPaths }) => h('fieldset', { key: requirementId, className: 'wh-delegated-group wh-delegated-policy' },
          h('legend', { className: 'wh-field-label' }, requirements.find(({ id }) => id === requirementId)?.label || requirementId),
          h('label', { className: 'wh-field' }, h('span', { className: 'wh-field-label' }, '仓库相对路径'),
            h('input', { type: 'text', className: 'wh-input', maxLength: 400, value: repository,
              onChange: (e) => { const value = e.target.value; editScope(requirementId, (scope) => ({ ...scope, repository: value })); } }),
            h('span', { className: 'wh-field-hint' }, '相对于工作区；工作区自身是仓库时填写「.」。')),
          ...chains.map((chain, index) => h('fieldset', { key: index, className: 'wh-delegated-group wh-delegated-policy' },
            h('legend', { className: 'wh-field-label' }, '链路 ' + (index + 1)),
            h('div', { className: 'wh-form-grid' },
              h('label', { className: 'wh-field' }, h('span', { className: 'wh-field-label' }, '链路名称'),
                h('input', { type: 'text', className: 'wh-input', maxLength: 100, value: chain.title,
                  onChange: (e) => editChain(requirementId, index, { title: e.target.value }) })),
              h('label', { className: 'wh-field' }, h('span', { className: 'wh-field-label' }, '链路标识'),
                h('input', { type: 'text', className: 'wh-input', maxLength: 48, value: chain.id,
                  onChange: (e) => editChain(requirementId, index, { id: e.target.value }) }))),
            pathsInput('允许目录（每行一个）', chain.paths, (paths) => editChain(requirementId, index, { paths }),
              '相对于仓库，使用 /。各允许目录不可重复或包含彼此。'),
            chains.length > 1 ? h('div', {}, h('button', { type: 'button', className: 'wh-btn xs', 'aria-label': '移除链路 ' + (index + 1),
              onClick: () => editScope(requirementId, (scope) => ({ ...scope, chains: scope.chains.filter((_, i) => index !== i) })) }, '移除此链路')) : null)),
          h('div', {}, h('button', { type: 'button', className: 'wh-btn xs', disabled: chains.length >= 12, onClick: () => editScope(requirementId, (scope) => {
            let index = 1;
            while (scope.chains.some(({ id }) => id === 'chain-' + index)) index += 1;
            return { ...scope, chains: [...scope.chains, emptyDevelopmentChain('chain-' + index)] };
          }) }, '添加链路')),
          pathsInput('强制人工目录（每行一个，可留空）', manualPaths, (paths) => editScope(requirementId, (scope) => ({ ...scope, manualPaths: paths })),
            '可以填写允许目录下的子目录。只要触及，整功能保留人工验收。')))) : null;
    }

    function delegatedHardRuleFields(draft, update) {
      const editRule = (index, key, value) => update((current) => ({ ...current,
        hardRules: current.hardRules.map((rule, i) => i === index ? { ...rule, [key]: value } : rule) }));
      return h('fieldset', { className: 'wh-delegated-group wh-delegated-policy' }, h('legend', { className: 'wh-field-label' }, '项目必过项（1–12 条）'),
        draft.hardRules.map((rule, index) => h('fieldset', { key: index, className: 'wh-delegated-group wh-delegated-policy' },
          h('legend', { className: 'wh-field-label' }, '第 ' + (index + 1) + ' 项'),
          h('label', { className: 'wh-field' }, h('span', { className: 'wh-field-label' }, '可观察的通过条件'),
            h('textarea', { className: 'wh-input wh-textarea', rows: 2, maxLength: 500, value: rule.expect,
              onChange: (e) => editRule(index, 'expect', e.target.value) })),
          h('label', { className: 'wh-field' }, h('span', { className: 'wh-field-label' }, '证据来源'),
            h('select', { className: 'wh-input', value: rule.evidence, onChange: (e) => editRule(index, 'evidence', e.target.value) },
              Object.entries(DELEGATED_EVIDENCE_LABEL).map(([key, label]) => h('option', { key, value: key }, label)))),
          h('div', {}, h('button', { type: 'button', className: 'wh-btn xs',
            'aria-label': '移除第 ' + (index + 1) + ' 项',
            onClick: () => update((current) => ({ ...current, hardRules: current.hardRules.filter((_, i) => i !== index) })) }, '移除此项')),
        )),
        h('div', {}, h('button', { type: 'button', className: 'wh-btn xs', disabled: draft.hardRules.length >= 12,
          onClick: () => update((current) => ({ ...current, hardRules: [...current.hardRules, { expect: '', evidence: 'summary' }] })) }, '添加必过项')));
    }

    function DelegatedPolicyFields({ draft, requirements, reviewers, reviewerListKnown, update, development = false }) {
      const choose = (key, id, checked) => update((current) => ({ ...current,
        [key]: checked ? [...new Set([...current[key], id])] : current[key].filter((value) => value !== id) }));
      const options = (title, key, items, empty) => {
        const known = new Set(items.map(({ id }) => id));
        const rows = items.concat(draft[key].filter((id) => !known.has(id)).map((id) => ({ id, label: id + '（已不可选，请移除）' })));
        return h('fieldset', { className: 'wh-delegated-group' }, h('legend', { className: 'wh-field-label' }, title),
          rows.length ? h('div', { className: 'wh-delegated-options' }, rows.map(({ id, label }) =>
            h('label', { key: id, className: 'wh-checkline' }, h('input', { type: 'checkbox', checked: draft[key].includes(id),
              onChange: (e) => choose(key, id, e.target.checked) }), h('span', {}, label)))) : null,
          empty ? h('div', { className: 'wh-field-hint' }, empty) : null,
        );
      };
      return h(React.Fragment, null,
        h('label', { className: 'wh-checkline' }, h('input', { type: 'checkbox', checked: draft.enabled,
          onChange: (e) => { const enabled = e.target.checked; update((current) => ({ ...current, enabled,
            ...(development && enabled && !current.types.length ? { types: DEVELOPMENT_TASK_TYPES.slice() } : {}) })); } }),
          h('span', {}, development ? '启用功能开发委托评审' : '启用委托评审试点')),
        draft.enabled ? h(React.Fragment, null,
          options('需求范围（最多 16 个）', 'requirementIds', requirements, requirements.length ? '' : '本工作区没有已确认或进行中的需求。'),
          development ? h(DevelopmentScopeFields, { draft, requirements, update }) : null,
          options('任务类型', 'types', (development ? DEVELOPMENT_TASK_TYPES : DELEGATED_TASK_TYPES).map((id) => ({ id, label: TASK_TYPES[id].label }))),
          options(development ? '独立评审会话（可留空，最多 24 个）' : '评审会话（可留空，最多 24 个）', 'reviewerSessionIds', reviewers, reviewerListKnown
            ? '未选评审人或无人符合该任务的独立性要求时，只排队。'
            : '暂无法核对本工作区的评审会话。可重读规则，或留空，仅排队。'),
          delegatedHardRuleFields(draft, update),
          h('p', { className: 'wh-form-note' }, development ? DEVELOPMENT_MANUAL_EXCEPTIONS : DELEGATED_MANUAL_EXCEPTIONS),
        ) : null,
      );
    }

    function DelegatedPolicyConfirmation({ snapshot }) {
      const { payload, requirements, reviewers, lane } = snapshot;
      const development = lane === 'development';
      const choices = (label, rows, fallback) => h('div', { className: 'wh-confirm-fact' },
        h('b', {}, label), rows.length ? h('ul', { className: 'wh-readable-lines' }, rows.map(({ id, label }) => h('li', { key: id }, label))) : h('div', {}, fallback));
      return payload.enabled ? h('div', { className: 'wh-confirm-facts' },
        choices('需求范围', requirements),
        ...requirements.filter((req) => req.description || req.acceptance).map((req) => h('details', { key: req.id, className: 'wh-delegated-copy' },
           h('summary', {}, '查看 ' + req.label + ' 的范围说明'),
           req.description ? h('div', {}, '需求说明：', h(ReadableLines, { text: req.description })) : null,
           req.acceptance ? h('div', {}, '验收标准：', h(ReadableLines, { text: req.acceptance })) : null)),
        development ? payload.development_scopes.map(({ requirementId, repository, chains, manualPaths }) =>
          h('div', { key: requirementId, className: 'wh-confirm-fact' },
            h('b', {}, (requirements.find(({ id }) => id === requirementId)?.label || requirementId) + ' · 开发范围'),
            h('div', {}, '工作区相对仓库：', h('code', {}, repository)),
            h('ul', { className: 'wh-readable-lines' }, ...chains.map(({ id, title, paths }) => h('li', { key: id },
              title, '（', id, '）：', paths.join('、')))),
            h('div', {}, '强制人工目录：', manualPaths.length ? manualPaths.join('、') : '未另设目录'))) : null,
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '任务类型：'), payload.types.map((id) => TASK_TYPES[id].label).join('、')),
        choices('评审会话', reviewers, '未选择评审会话。'),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '项目必过项'),
          h('ol', { className: 'wh-readable-lines' }, payload.hard_rules.map(({ expect, evidence }, index) =>
            h('li', { key: index, className: 'wh-delegated-copy' }, expect, '（', DELEGATED_EVIDENCE_LABEL[evidence], '）')))),
        h('p', { className: 'wh-form-note' }, development
          ? '仅预授权此后创建并符合这些边界的开发任务。需求协调会话登记整功能；单链路无需逐项确认，跨链路需按影响范围作出选择。无人可接单时只排队。'
          : '保存后创建且符合规则的新任务默认获准入，不需逐单勾选。仅选交付范围明确、可在提交中直接核对的低风险需求。无人可接单时只排队。'),
        h('p', { className: 'wh-form-note' }, development ? DEVELOPMENT_MANUAL_EXCEPTIONS : DELEGATED_MANUAL_EXCEPTIONS),
        h('p', { className: 'wh-form-note' }, '保存新版本会使旧规则下尚未归集的任务转人工；已归集的回执保留。'),
      ) : h('p', { className: 'wh-form-note' }, development
        ? '停用后，新功能开发任务不进入委托评审；在途开发委托转人工，已归集回执保留。文档／调研规则不受影响。'
        : '停用后，新任务不进入试点。在途委托转人工，已归集的独立评审回执保留。');
    }

    function workspaceScopeValues(label, values, empty) {
      return h('div', { className: 'wh-confirm-fact' }, h('b', {}, label), values.length
        ? h('ul', { className: 'wh-readable-lines' }, values.map((value) => h('li', { key: value },
          h('bdi', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, visibleScopeCharacters(value.replaceAll('\\', '\\\\')))))) : h('span', {}, empty));
    }

    function WorkspaceDevelopmentFields({ draft, choices, approvedScopes, savedEnabled, update }) {
      const available = new Set(choices.map(({ id }) => id));
      const approved = new Map(approvedScopes.map((choice) => [choice.id, choice]));
      const rows = choices.concat(draft.selectedIds.filter((id) => !available.has(id))
        .map((id) => ({ ...approved.get(id), id, label: (approved.get(id)?.label || '已选范围') + '（当前清单中不可用，请取消勾选）' })));
      const choose = (id, checked) => update((current) => {
        const reviewedChanges = { ...current.reviewedChanges };
        delete reviewedChanges[id];
        return { ...current, reviewedChanges, selectedIds: checked
          ? [...new Set([...current.selectedIds, id])] : current.selectedIds.filter((selected) => selected !== id) };
      });
      return h(React.Fragment, null,
        h('label', { className: 'wh-checkline' },
          h('input', { type: 'checkbox', role: 'switch', 'aria-checked': draft.enabled, checked: draft.enabled,
            disabled: !savedEnabled && !choices.length && !draft.enabled,
            onChange: (e) => { const enabled = e.target.checked; update((current) => ({ ...current, enabled })); } }),
          h('span', {}, '启用功能开发委托评审')),
        h('p', { className: 'wh-field-hint' }, '勾选和修改只在本页草稿中；核对并确认保存前，仍以已保存的规则为准。'),
        h('fieldset', { className: 'wh-delegated-group' }, h('legend', { className: 'wh-field-label' }, '授权项目业务链路'),
          rows.length ? h('div', { className: 'wh-delegated-options' }, rows.map((choice) => {
            const { id, label, location, chainId } = choice;
            const old = approved.get(id);
            const selected = draft.selectedIds.includes(id);
            const changed = available.has(id) && old && old.confirmationToken !== choice.confirmationToken;
            const reviewed = draft.reviewedChanges?.[id] === choice.confirmationToken;
            return h('div', { key: id },
              h('label', { className: 'wh-checkline' }, h('input', { type: 'checkbox', checked: selected, onChange: (e) => choose(id, e.target.checked) }),
                h('span', {}, label, location ? h('span', { className: 'wh-muted' }, '（位置：', workspaceLocationLabel(location), '）') : null,
                  chainId ? h('span', { className: 'wh-muted' }, '（链路标识：', chainId, '）') : null)),
              selected && changed ? h('details', { open: true }, h('summary', {}, reviewed ? '已选择核对新版范围 · 尚未保存' : '业务声明已变化 · 已保存授权仍按旧范围'),
                workspaceScopeValues('原允许操作：', old.operations), workspaceScopeValues('现允许操作：', choice.operations),
                workspaceScopeValues('原覆盖范围：', old.coverage), workspaceScopeValues('现覆盖范围：', choice.coverage),
                !reviewed ? h('button', { type: 'button', className: 'wh-btn xs', onClick: () => update((current) => ({ ...current,
                  reviewedChanges: { ...current.reviewedChanges, [id]: choice.confirmationToken } })) }, '核对并采用新范围…') : null) : null);
          })) : null,
          choices.length ? h('p', { className: 'wh-field-hint' }, '只授权勾选的链路；确认页会列出操作、任务类型和人工例外。')
            : h('p', { className: 'wh-field-hint' }, '这里还没有可授权的项目业务链路。请协调会话准备业务清单。')),
        delegatedHardRuleFields(draft, update));
    }

    function WorkspaceDevelopmentConfirmation({ snapshot }) {
      const { payload, choices, replacesLegacy, priorScopes, routing } = snapshot;
      const prior = new Map(asArray(priorScopes).map((entry) => [entry.id, entry]));
      if (!payload.enabled) return h('p', { className: 'wh-form-note' },
        '停用后，新功能开发任务不进入委托评审；在途开发委托转人工，已归集回执保留。文档／调研规则不受影响。');
      return h('div', { className: 'wh-confirm-facts' },
        replacesLegacy ? h('p', { className: 'wh-form-warning' }, '确认保存会改用本工作区授权，原按需求规则不再作为当前规则。') : null,
        choices.map(({ id, label, project, location, business, chainId, operations, taskTypes, manualExceptions, coverage, manualPaths }) =>
          h('div', { key: id, className: 'wh-delegated-group wh-confirm-fact' },
            h('b', {}, label),
            h('div', {}, '项目：', project), h('div', {}, '位置：', workspaceLocationLabel(location)),
            h('div', {}, '业务链路：', business), h('div', {}, '链路标识：', chainId),
            workspaceScopeValues('允许操作：', operations, '无单列操作'),
            h('div', {}, '任务类型：', taskTypes.map((type) => TASK_TYPES[type].label).join('、')),
            workspaceScopeValues('人工例外：', manualExceptions, '无单列例外，仍遵循人工边界'),
            prior.has(id) ? h('details', { open: true }, h('summary', {}, '重新授权：对照原范围'),
              h('div', {}, '原项目：', prior.get(id).project, ' · ', prior.get(id).business),
              workspaceScopeValues('原允许操作：', prior.get(id).operations),
              h('div', {}, '原任务类型：', prior.get(id).taskTypes.map((type) => TASK_TYPES[type].label).join('、')),
              workspaceScopeValues('原人工例外：', prior.get(id).manualExceptions, '无单列例外'),
              workspaceScopeValues('原覆盖范围：', prior.get(id).coverage),
              workspaceScopeValues('本次覆盖范围：', coverage),
              workspaceScopeValues('原人工路径：', prior.get(id).manualPaths, '无单列路径'),
              workspaceScopeValues('本次人工路径：', manualPaths, '无单列路径'))
              : h('details', {}, h('summary', {}, '查看覆盖范围'), workspaceScopeValues('覆盖范围：', coverage),
                manualPaths.length ? workspaceScopeValues('人工路径：', manualPaths) : null))),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '项目必过项'),
          h('ol', { className: 'wh-readable-lines' }, payload.hard_rules.map(({ expect, evidence }, index) =>
            h('li', { key: index }, expect, '（', DELEGATED_EVIDENCE_LABEL[evidence], '）')))),
        h('p', { className: 'wh-form-note' }, WORKSPACE_DEVELOPMENT_BOUNDARY),
        h('p', { className: 'wh-form-note' }, DEVELOPMENT_MANUAL_EXCEPTIONS),
        routing ? h('p', { className: 'wh-form-note' }, '自动评审可能消耗模型额度。', workspaceDevelopmentRoutingNote(routing)) : null,
        h('p', { className: 'wh-form-note' }, '保存新版本会使旧规则下尚未归集的任务转人工；已归集的回执保留。'));
    }

    function workspaceDevelopmentRoutingNote(routing) {
      return (routing.reuseSupported ? '优先复用符合条件的既有独立评审会话，无可用会话时留在队列。' : '当前无法自动复用既有会话，等待评审的任务留在队列。')
        + '工作区内在途评审合计最多' + (routing.limit === 2 ? '两' : routing.limit) + '席，不是费用上限。自动新建评审会话未开放。';
    }

    function developmentUnitPresentation(unit, primary) {
      if (unit.risk === 'unknown') return { status: '风险尚未核清 · 走人工验收' };
      if (unit.risk === 'manual') return { status: '触及人工底线 · 走人工验收' };
      if (unit.choice === 'manual') return { status: '已选择保留人工验收' };
      const review = primary?.delegatedReview;
      // The current task view can already identify a manual-only boundary in addition to the proposed unit's risk.
      if (review?.lane === 'development' && review.state === 'manual' && review.reason
        && !['development-owner-decision', 'development-unit-missing'].includes(review.reason)) {
        return { status: unit.choice === 'delegate' ? '已允许本版委托 · 当前仍走人工验收' : '当前走人工验收',
          reason: review.reasonLabel, canChooseManual: review.reason === 'development-observed-boundary' };
      }
      if (unit.choice === 'delegate') return { status: '已允许本版委托', canChooseManual: true };
      if (unit.chainIds.length > 1) return { status: '跨链路 · 等待确认', pending: true, canChooseManual: true };
      if (unit.requiresOwnerDecision) return { status: '影响已更正 · 等待重新确认', pending: true, canChooseManual: true };
      return { status: '单链路 · 沿用已确认的规则', canChooseManual: true };
    }

    function developmentUnitLabels(unit, policy, tasks) {
      const primary = tasks.get(unit.primaryTaskId);
      const chains = asArray(policy.developmentScopes).find(({ requirementId }) => requirementId === primary?.requirementId)?.chains;
      const chainLabel = (id) => {
        const publishedTitle = unit.chainLabels && Object.hasOwn(unit.chainLabels, id) ? unit.chainLabels[id] : '';
        const title = workspaceScopeText(publishedTitle) ? publishedTitle : chains?.find((chain) => chain.id === id)?.title;
        return title ? title + '（' + id + '）' : id;
      };
      const memberLabel = (id) => tasks.get(id)?.title ? id + ' · ' + tasks.get(id).title : id;
      const operationLabels = (rows) => asArray(rows).filter((entry) => unit.chainIds.includes(entry?.chainId)
        || asArray(unit.previousScope?.chainIds).includes(entry?.chainId))
        .map(({ chainId, names }) => ({ id: chainId, label: chainLabel(chainId), names: asArray(names).filter(workspaceScopeText) }));
      return {
        title: unit.title || primary?.title || unit.primaryTaskId,
        project: workspaceScopeText(unit.projectLabel) ? unit.projectLabel : workspaceScopeText(unit.projectId) ? unit.projectId : '',
        projectLocation: workspaceScopeText(unit.projectLocation) ? unit.projectLocation : null,
        members: unit.memberIds.map(memberLabel), chains: unit.chainIds.map(chainLabel),
        priorMembers: asArray(unit.previousScope?.memberIds).map(memberLabel), priorChains: asArray(unit.previousScope?.chainIds).map(chainLabel),
        operations: operationLabels(unit.operations), priorOperations: operationLabels(unit.previousScope?.operations),
      };
    }

    function workspaceUnitOperations(label, groups) {
      return asArray(groups).length ? h('div', { className: 'wh-confirm-fact' }, h('b', {}, label),
        groups.map((group) => h('div', { key: group.id }, workspaceScopeValues(group.label + '：', group.names)))) : null;
    }

    function DevelopmentUnitFacts({ unit, labels }) {
      return h('div', { className: 'wh-confirm-facts' },
        unit.previousScope ? h('details', { open: true }, h('summary', {}, '对照上一版范围（第 ' + unit.previousScope.version + ' 版）'),
          h('div', {}, '旧影响：', unit.previousScope.impact), h('div', {}, '原链路：', labels.priorChains.join('、')),
          h('div', {}, '原成员：', labels.priorMembers.join('、')),
          workspaceUnitOperations('原操作：', labels.priorOperations),
          ...['unchanged', 'success', 'failure'].map((key) => unit.previousScope.verificationPlan?.[key] !== unit.verificationPlan?.[key]
            ? h('div', { key }, '原' + ({ unchanged: '不变边界', success: '正常验证', failure: '异常验证' })[key] + '：', unit.previousScope.verificationPlan?.[key]) : null)) : null,
        labels.project ? h('div', { className: 'wh-confirm-fact' }, h('b', {}, '项目：'), labels.project,
          labels.projectLocation ? h(React.Fragment, null, '（位置：', workspaceLocationLabel(labels.projectLocation), '）') : null) : null,
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '业务影响：'), h('span', { className: 'wh-delegated-copy' }, unit.impact)),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '涉及链路：'), labels.chains.join('、')),
        workspaceUnitOperations('本次操作：', labels.operations),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '整功能成员：'), labels.members.join('、')),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '不变边界：'), unit.verificationPlan?.unchanged),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '正常验证计划：'), unit.verificationPlan?.success),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '异常验证计划：'), unit.verificationPlan?.failure),
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, '固定基线：'), h('code', {}, unit.baseline)));
    }

    function DevelopmentUnits({ units, policy, tasks, busy, onChoose }) {
      const byId = new Map(tasks.map((task) => [task.id, task]));
      const presented = units.map((unit) => ({ unit, ...developmentUnitPresentation(unit, byId.get(unit.primaryTaskId)) }));
      presented.sort((a, b) => Number(!!b.pending) - Number(!!a.pending));
      const registrar = policy.configuration === 'workspace' ? '需求协调会话（独立任务由创建会话）' : '需求协调会话';
      return h('section', { className: 'wh-delegated-policy' },
        h('h4', { className: 'wh-sec-title wh-delegated-focus' }, '整功能验收选择'),
        h('p', { className: 'wh-field-hint' }, '由' + registrar + '登记影响、链路、成员和基线。同一版不重复确认；范围扩大或变化时，按新的影响重新选择。'),
        presented.length ? presented.map(({ unit, pending, canChooseManual, status, reason }) => {
          const labels = developmentUnitLabels(unit, policy, byId);
          const action = (choice, label, primary) => h('button', { type: 'button', className: 'wh-btn sm' + (primary ? ' primary' : ''),
            disabled: busy, onClick: () => onChoose(unit, labels, choice) }, label);
          const facts = h(DevelopmentUnitFacts, { unit, labels });
          const manual = canChooseManual ? action('manual', '保留人工验收…', false) : null;
          return h('article', { key: unit.primaryTaskId, className: 'wh-delegated-group wh-delegated-unit' },
            h('div', { className: 'wh-confirm-fact' }, h('b', {}, labels.title), ' · ' + unit.primaryTaskId),
            h('div', {}, '范围第 ' + unit.version + ' 版 · ' + status),
            typeof reason === 'string' && reason ? h('div', { className: 'wh-field-hint' }, reason) : null,
            pending ? h(React.Fragment, null, facts,
              h('div', { className: 'wh-form-taglist' }, manual, action('delegate', '允许委托评审…', true)))
              : h('details', {}, h('summary', {}, canChooseManual ? '查看影响与人工选项' : '查看影响范围'), facts, manual));
        }) : h('p', { className: 'wh-form-note' }, '暂无可查看的功能。' + registrar + '登记后会在这里显示。'));
    }

    function DevelopmentUnitConfirmation({ snapshot }) {
      const { unit, labels, payload } = snapshot;
      return h('div', { className: 'wh-confirm-facts' },
        h('div', { className: 'wh-confirm-fact' }, h('b', {}, labels.title + ' · ' + unit.primaryTaskId), ' · 范围第 ' + unit.version + ' 版'),
        h(DevelopmentUnitFacts, { unit, labels }),
        h('p', { className: 'wh-form-note' }, payload.choice === 'delegate'
          ? '允许此版整功能进入委托流程，但仍需符合人工边界并由独立评审核对同版证据。此选择不是验收，不会确认任务完成。'
          : '保留此版整功能的人工验收，不会勾选验收步骤或签收。本选择随当前影响范围保留。'));
    }

    function SettingsModal({ data, act, onClose, onPolicySaved }) {
      const settings = (data && data.settings) || {};
      const storage = (data && data.storage) || null;
      const [autoCleanup, setAutoCleanup] = React.useState(settings.autoCleanup !== false);
      const [dispatchMode, setDispatchMode] = React.useState((settings.dispatchModes || {})[data && data.workspaceId] || (data && data.dispatchMode) || 'suggest');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const [backupInfo, setBackupInfo] = React.useState(null);
      const [exportInfo, setExportInfo] = React.useState(null);
      const [storageBusy, setStorageBusy] = React.useState('');
      const workingRef = React.useRef(false);
      const workspaceId = React.useRef(data?.workspaceId || '').current;
      const [pilot, setPilot] = React.useState(null);
      const [confirmation, setConfirmation] = React.useState(null);
      const readRef = React.useRef(null);
      const draftsByMode = React.useRef(new Map());
      const olderDevelopmentHost = React.useRef(false);
      const mounted = React.useRef(true);
      const pilotHeading = React.useRef(null);
      const pilotEntry = React.useRef(null);
      const pilotError = React.useRef(null);
      const pilotWasOpen = React.useRef(false);
      const inScope = !!workspaceId && workspaceId === data?.workspaceId;
      const lane = pilot?.lane || 'document';
      const development = lane === 'development';
      const workspaceDevelopment = pilot?.mode === 'workspace';
      const developmentTasks = development && inScope ? asArray(data.state?.tasks).filter((task) => task?.id) : [];
      const pilotPhase = pilot ? pilot.mode + ':' + (confirmation?.kind || pilot.status) : '';
      React.useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; readRef.current?.abort(); };
      }, []);
      React.useEffect(() => {
        if (pilotPhase) { pilotWasOpen.current = true; pilotHeading.current?.focus(); }
        else if (pilotWasOpen.current) { pilotWasOpen.current = false; pilotEntry.current?.focus(); }
      }, [pilotPhase]);
      React.useEffect(() => { if (pilot?.error) pilotError.current?.focus(); }, [pilot?.error]);
      const requirements = asArray(inScope ? data.state?.requirements : null)
        .filter((req) => req?.id && !req.archivedAt && ['confirmed', 'active'].includes(req.status))
        .map((req) => {
          const scope = JSON.stringify([req.title, req.description, req.acceptance, req.moduleId, req.status]);
          const reference = asArray(pilot?.requirementScopes).find((item) => item.id === req.id && item.scope === scope);
          return { id: req.id, label: req.title ? req.id + ' · ' + req.title : req.id, scope,
            description: req.description, acceptance: req.acceptance, token: reference?.token };
        });
      const sessions = new Map(asArray(inScope ? data.sessions : null).filter(Boolean).map((session) => [session.id, session]));
      const reviewers = asArray(pilot?.reviewerIds).map((id) => ({ id,
        label: sessions.get(id)?.title ? sessions.get(id).title + ' · ' + id : '会话 ' + id }));
      const loadPolicy = async (kind = 'document', notice = '', restoreDraft = false, requestedMode) => {
        if (!inScope) return;
        readRef.current?.abort();
        const controller = new AbortController();
        readRef.current = controller;
        const isDevelopment = kind === 'development';
        let mode = !isDevelopment ? 'document' : requestedMode === 'legacy' ? 'legacy'
          : olderDevelopmentHost.current && requestedMode !== 'workspace' ? 'compat' : 'workspace';
        setConfirmation(null);
        setPilot({ lane: kind, mode, status: 'loading', notice });
        try {
          let data;
          if (mode === 'workspace') {
            try {
              data = await delegatedReviewRequest(workspaceId, 'workspace_development_policy', {}, controller.signal);
            } catch (e) {
              if (controller.signal.aborted || requestedMode === 'workspace' || !unsupportedWorkspaceDevelopment(e)) throw e;
              olderDevelopmentHost.current = true;
              mode = 'compat';
            }
          }
          if (mode !== 'workspace') {
            data = await delegatedReviewRequest(workspaceId, isDevelopment ? 'development_policy' : 'policy', {}, controller.signal);
          }
          if (controller.signal.aborted || !mounted.current) return;
          const valid = mode === 'workspace' ? isWorkspaceDevelopmentRead(data)
            : isDevelopment ? isDevelopmentPolicy(data.policy) && Array.isArray(data.units) && data.units.every(isDevelopmentUnit)
              && (mode !== 'legacy' || data.policy.version > 0) : isDelegatedPolicy(data.policy);
          if (!valid) throw new Error('未收到可核对的规则。');
          const remembered = restoreDraft ? draftsByMode.current.get(mode) : null;
          const baseDraft = mode === 'workspace' ? workspaceDevelopmentDraft(data) : data.policy;
          const currentDraft = remembered?.version === data.policy.version && remembered.configuration === data.policy.configuration
            ? remembered.draft : baseDraft;
          if (remembered && currentDraft === baseDraft) notice += (notice ? ' ' : '') + '规则已换版，未保留旧草稿。请检查最新规则。';
          draftsByMode.current.delete(mode);
          const reviewerListKnown = Array.isArray(data.eligibleReviewerIds);
          setPilot({ lane: kind, mode, status: 'ready', policy: data.policy, baseDraft, draft: currentDraft, notice, reviewerListKnown,
            choices: mode === 'workspace' ? data.choices : [], routing: mode === 'workspace' ? data.routing : null,
            units: isDevelopment && data.policy.enabled ? data.units : [],
            requirementScopes: asArray(data.requirementScopes).filter((item) => typeof item?.id === 'string'
              && typeof item.scope === 'string' && typeof item.token === 'string' && delegatedScopeToken.test(item.token)),
            reviewerIds: [...new Set(asArray(data.eligibleReviewerIds).filter((id) => typeof id === 'string' && id))] });
        } catch (e) {
          if (controller.signal.aborted || !mounted.current) return;
          setPilot({ lane: kind, mode, status: [401, 403].includes(e.status) ? 'denied' : 'readError', notice });
        }
      };
      const rememberDraft = () => {
        if (pilot?.status === 'ready' && pilot.draft !== pilot.baseDraft) draftsByMode.current.set(pilot.mode,
          { version: pilot.policy.version, configuration: pilot.policy.configuration, draft: pilot.draft });
      };
      const switchLane = (kind) => {
        if (workingRef.current || confirmation || kind === lane || !inScope) return;
        rememberDraft();
        return loadPolicy(kind, '', true);
      };
      const switchDevelopmentMode = (mode) => {
        if (workingRef.current || confirmation || !development || !inScope) return;
        if (mode === 'legacy' && (!workspaceDevelopment || pilot.policy?.configuration !== 'legacy' || !pilot.policy.version)) return;
        if (mode === 'workspace' && pilot.mode !== 'legacy') return;
        rememberDraft();
        return loadPolicy(lane, '', true, mode);
      };
      const backToSettings = () => {
        if (workingRef.current) return;
        readRef.current?.abort();
        draftsByMode.current.clear();
        setConfirmation(null);
        setPilot(null);
      };
      const close = () => {
        if (workingRef.current) return;
        if (confirmation) setConfirmation(null);
        else onClose();
      };
      const updateDraft = (edit) => {
        if (workingRef.current || confirmation || !inScope) return;
        setPilot((current) => current?.status === 'ready' ? { ...current, draft: edit(current.draft), error: '' } : current);
      };
      const checkPolicy = () => {
        if (workingRef.current || !inScope || pilot?.status !== 'ready' || confirmation) return;
        if (workspaceDevelopment) {
          const { draft, policy, choices, mode } = pilot;
          if (!draft.enabled && !policy.enabled) return;
          const error = workspaceDevelopmentError(draft, choices, policy.approvedScopes);
          if (error) { setPilot((current) => ({ ...current, error })); return; }
          const selected = draft.enabled ? draft.selectedIds.map((id) => choices.find((choice) => choice.id === id)) : [];
          const base = { expected_version: policy.version, confirm: true, enabled: draft.enabled };
          const priorScopes = policy.approvedScopes.filter((old) => selected.some((choice) => choice.id === old.id
            && choice.confirmationToken !== old.confirmationToken));
          const payload = draft.enabled ? { ...base, selected_scopes: selected.map(({ id, confirmationToken }) => {
              const previous = priorScopes.find((entry) => entry.id === id);
              return { id, token: confirmationToken, ...(previous ? { previous_token: previous.confirmationToken } : {}) };
            }),
            hard_rules: draft.hardRules.map(({ expect, evidence }) => ({ expect: expect.trim(), evidence })) } : base;
          setPilot((current) => ({ ...current, error: '' }));
          setConfirmation({ kind: 'workspace-policy', lane, mode, workspaceId, payload, choices: selected, priorScopes, routing: pilot.routing,
            replacesLegacy: policy.configuration === 'legacy' });
          return;
        }
        const error = delegatedPolicyError(pilot.draft, new Set(requirements.map(({ id }) => id)), new Set(reviewers.map(({ id }) => id)), development);
        if (error) { setPilot((current) => ({ ...current, error })); return; }
        const resolve = (ids, choices) => asArray(ids).map((id) => choices.find((item) => item.id === id));
        const reviewed = pilot.draft.enabled ? resolve(pilot.draft.requirementIds, requirements) : [];
        if (reviewed.some((item) => !item?.token)) {
          setPilot((current) => ({ ...current, error: '无法核对所选需求的范围版本。请刷新任务中心并重读规则。' }));
          return;
        }
        const payload = delegatedPolicyPayload(pilot.draft, reviewed, development);
        setPilot((current) => ({ ...current, error: '' }));
        setConfirmation({ kind: 'policy', lane, mode: pilot.mode, workspaceId, payload, requirements: reviewed,
          reviewers: resolve(payload.reviewer_session_ids, reviewers) });
      };
      const savePolicy = async () => {
        if (!['policy', 'workspace-policy'].includes(confirmation?.kind) || confirmation.lane !== lane || confirmation.mode !== pilot?.mode || !inScope
          || confirmation.workspaceId !== workspaceId || workingRef.current) return;
        const { payload, mode } = confirmation;
        const workspacePolicy = confirmation.kind === 'workspace-policy';
        const scopeChanged = workspacePolicy ? asArray(payload.selected_scopes).some(({ id, token, previous_token }) =>
          !pilot.choices.some((choice) => id === choice.id && token === choice.confirmationToken)
          || (previous_token && !pilot.policy.approvedScopes.some((entry) => entry.id === id && entry.confirmationToken === previous_token))) : confirmation.requirements.some((item) =>
          !requirements.some(({ id, scope, token }) => id === item.id && scope === item.scope && token === item.token));
        if (payload.expected_version !== pilot?.policy?.version
          || scopeChanged) {
          setConfirmation(null);
          setPilot((current) => ({ ...current, error: workspacePolicy ? '规则或所选业务范围已变化。请核对后重新确认。' : '所选需求范围已变化。请核对后重新确认。' }));
          return;
        }
        workingRef.current = true;
        setWorking(true);
        try {
          let result;
          try {
            result = await delegatedReviewRequest(workspaceId, workspacePolicy ? 'set_workspace_development_policy'
              : development ? 'set_development_policy' : 'set_policy', payload);
          } catch (e) {
            if (!mounted.current) return;
            setConfirmation(null);
            if (e.status === 409) await loadPolicy(lane, '规则或所选范围已变化，请核对最新规则后再次确认。', false, mode);
            else if ([401, 403].includes(e.status)) setPilot({ lane, mode, status: 'denied' });
            else if (e.status === 400) setPilot((current) => ({ ...current, error: errText(e) }));
            else if (e.status === 413 && development) setPilot((current) => ({ ...current, error: '规则内容超过服务允许的大小，请缩小范围后重试。' }));
            else setPilot({ lane, mode, status: 'readError', notice: '未能确认保存结果。请先重读规则，不要重复保存。' });
            return;
          }
          if (!mounted.current) return;
          setConfirmation(null);
          const valid = workspacePolicy ? isWorkspaceDevelopmentPolicy(result.policy)
            : development ? isDevelopmentPolicy(result.policy) : isDelegatedPolicy(result.policy);
          const notice = result.unchanged ? '规则未变化，原版本及在途评审保留。' : '规则已保存。';
          if (development) await loadPolicy(lane, valid ? notice : '未能核对保存回执。请以重读的规则为准，不要重复保存。', false, mode);
          else if (valid) setPilot((current) => ({ ...current, policy: result.policy, draft: result.policy, baseDraft: result.policy, notice, error: '' }));
          else setPilot({ lane, mode, status: 'readError', notice: '规则已保存，但未收到新版本。请重读规则，不要重复保存。' });
          if (!result.unchanged && onPolicySaved) {
            let refreshed;
            try { refreshed = await onPolicySaved(workspaceId); } catch (e) { /* The write has already committed. */ }
            if (mounted.current && !refreshed) setPilot((current) => ({ ...current,
               notice: current.notice + ' 任务状态刷新失败，请关闭设置并刷新任务中心，不要重复保存。' }));
          }
        } finally {
          workingRef.current = false;
          if (mounted.current) setWorking(false);
        }
      };
      const chooseDevelopmentUnit = (unit, labels, choice) => {
        if (workingRef.current || !inScope || !development || confirmation || pilot?.status !== 'ready' || !pilot.policy.enabled
          || pilot.draft !== pilot.baseDraft || !pilot.units.includes(unit)) return;
        const presented = developmentUnitPresentation(unit, developmentTasks.find((task) => task.id === unit.primaryTaskId));
        if (!(choice === 'delegate' ? presented.pending : choice === 'manual' && presented.canChooseManual)) return;
        setPilot((current) => ({ ...current, error: '', notice: '' }));
        setConfirmation({ kind: 'unit', lane, mode: pilot.mode, workspaceId, version: pilot.policy.version, unit, labels,
          payload: { primaryTaskId: unit.primaryTaskId, expectedToken: unit.expectedToken, choice, confirm: true } });
      };
      const saveDevelopmentUnit = async () => {
        if (confirmation?.kind !== 'unit' || !development || !inScope || confirmation.workspaceId !== workspaceId || workingRef.current) return;
        const { payload, unit, mode } = confirmation;
        if (mode !== pilot?.mode) return;
        const reload = (notice) => loadPolicy(lane, notice, false, mode);
        const presented = developmentUnitPresentation(unit, developmentTasks.find((task) => task.id === unit.primaryTaskId));
        if (confirmation.version !== pilot?.policy?.version || !pilot?.units?.some((entry) => entry.primaryTaskId === unit.primaryTaskId
          && entry.version === unit.version && entry.expectedToken === payload.expectedToken)
          || !(payload.choice === 'delegate' ? presented.pending : presented.canChooseManual)) {
          await reload('功能范围或选择已变化，请核对最新影响后重新确认。');
          return;
        }
        workingRef.current = true;
        setWorking(true);
        try {
          let result;
          try {
            result = await delegatedReviewRequest(workspaceId, 'decide_development_unit', payload);
          } catch (e) {
            if (!mounted.current) return;
            setConfirmation(null);
            if ([401, 403].includes(e.status)) setPilot({ lane, mode, status: 'denied', notice: '没有保存本次选择的权限。' });
            else if (e.status === 409) await reload('功能范围或选择已变化，请核对最新影响后重新确认。');
            else if (e.status === 400) await reload('本次选择未保存。' + errText(e));
            else await reload('未能确认选择是否已保存。请以重读的状态为准，不要重复提交。');
            return;
          }
          if (!mounted.current) return;
          const saved = isDevelopmentUnit(result.unit) && result.unit.primaryTaskId === unit.primaryTaskId
            && result.unit.version === unit.version && result.unit.choice === payload.choice;
          const notice = saved ? (result.unchanged ? '该版功能已有相同选择。' : '第 ' + unit.version + ' 版的整功能选择已保存。')
            : '未能核对选择回执。请以重读的状态为准，不要重复提交。';
          await reload(notice);
          if (saved && !result.unchanged && onPolicySaved) {
            let refreshed;
            try { refreshed = await onPolicySaved(workspaceId); } catch (e) { /* The write has already committed. */ }
            if (mounted.current && !refreshed) setPilot((current) => ({ ...current,
               notice: current.notice + ' 任务状态刷新失败，请关闭设置并刷新任务中心，不要重复提交。' }));
          }
        } finally {
          workingRef.current = false;
          if (mounted.current) setWorking(false);
        }
      };
      const submit = async () => {
        if (workingRef.current) return;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act('settings.update', { auto_cleanup: !!autoCleanup, dispatch_mode: dispatchMode }, '设置已保存');
          if (res) onClose();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      const runStorageTask = async (kind) => {
        if (workingRef.current) return;
        if (kind === 'export' && (!data || !data.workspaceId)) {
          setError('尚未选择工作区，无法导出。');
          return;
        }
        workingRef.current = true;
        setWorking(true);
        setStorageBusy(kind);
        setError('');
        try {
          const res = await postJson(kind === 'backup' ? '/backup' : '/export', kind === 'backup' ? {} : { workspaceId: data.workspaceId });
          if (kind === 'backup') setBackupInfo((res && res.backup) || null);
          else setExportInfo((res && res.export) || null);
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
          setStorageBusy('');
        }
      };
      if (pilot) {
        const saved = pilot.policy;
        const unitConfirmation = confirmation?.kind === 'unit';
        const workspaceConfirmation = confirmation?.kind === 'workspace-policy';
        const heading = unitConfirmation ? '核对整功能选择' : workspaceConfirmation ? '核对工作区开发授权'
          : confirmation ? development ? '核对功能开发规则变更' : '核对试点规则变更'
            : pilot.mode === 'legacy' ? '原按需求规则' : development ? '功能开发规则' : '文档／调研规则';
        const dirty = pilot.draft !== pilot.baseDraft;
        const legacyAvailable = workspaceDevelopment && saved?.configuration === 'legacy' && saved.version > 0;
        const currentUnits = development && saved?.enabled && (!legacyAvailable || pilot.units.length) ? h(React.Fragment, null,
          dirty && pilot.units.length ? h('p', { className: 'wh-form-note' }, '请先保存或放弃规则修改，再决定整功能的验收方式。') : null,
          h(DevelopmentUnits, { units: pilot.units, policy: saved, tasks: developmentTasks, busy: working || dirty, onChoose: chooseDevelopmentUnit })) : null;
        return h(Dialog, {
          title: '委托评审', subtitle: '工作区：' + (inScope && data.workspace?.title ? data.workspace.title + ' · ' : '') + workspaceId,
          width: 600, onClose: close,
          footer: confirmation ? [
            h('button', { key: 'cancel-confirm', type: 'button', className: 'wh-btn', disabled: working, onClick: close }, '取消确认'),
            h('button', { key: 'save-pilot', type: 'button', className: 'wh-btn primary', disabled: working || !inScope,
              onClick: unitConfirmation ? saveDevelopmentUnit : savePolicy },
              working ? '保存中…' : unitConfirmation ? (confirmation.payload.choice === 'delegate' ? '确认允许委托' : '确认保留人工')
                : !confirmation.payload.enabled ? '确认停用' : confirmation.replacesLegacy ? '确认改用工作区规则'
                  : saved?.enabled ? '确认保存新版本' : '确认启用'),
          ] : [
            h('button', { key: 'back', type: 'button', className: 'wh-btn', disabled: working, onClick: backToSettings }, '返回设置'),
            pilot.status === 'ready' ? h('button', { key: 'preview', type: 'button', className: 'wh-btn primary',
              disabled: working || !inScope || (workspaceDevelopment && !saved.enabled && !pilot.draft.enabled), onClick: checkPolicy },
              workspaceDevelopment ? '检查授权变更' : '检查规则变更')
              : pilot.status === 'readError' ? h('button', { key: 'retry', type: 'button', className: 'wh-btn primary', disabled: working || !inScope,
                onClick: () => loadPolicy(lane, '', true, pilot.mode) }, '重读规则') : null,
          ],
        }, h('div', { className: 'wh-delegated-policy' },
          h('div', { className: 'wh-form-taglist', role: 'group', 'aria-label': '委托评审规则类别' },
            [['document', '文档／调研'], ['development', '功能开发']].map(([kind, label]) => h('button', {
              key: kind, type: 'button', className: 'wh-btn sm' + (kind === lane ? ' primary' : ''), 'aria-pressed': kind === lane,
              disabled: working || !inScope || !!confirmation, onClick: () => switchLane(kind),
            }, label))),
          h('h3', { className: 'wh-sec-title wh-delegated-focus', tabIndex: -1, ref: pilotHeading }, heading),
          inScope && pilot.mode === 'legacy' && !confirmation ? h('div', {}, h('button', { type: 'button', className: 'wh-btn xs',
            disabled: working, onClick: () => switchDevelopmentMode('workspace') }, '返回工作区规则')) : null,
          pilot.notice ? h('p', { className: 'wh-form-note', role: 'status' }, pilot.notice) : null,
          !inScope ? h('p', { className: 'wh-form-err', role: 'alert' }, '工作区已变化，请关闭后重新打开。')
            : confirmation ? h(unitConfirmation ? DevelopmentUnitConfirmation
              : workspaceConfirmation ? WorkspaceDevelopmentConfirmation : DelegatedPolicyConfirmation, { snapshot: confirmation })
              : pilot.status === 'loading' ? h('p', { className: 'wh-form-note', role: 'status' }, '正在读取规则…')
                : pilot.status === 'denied' ? h('p', { className: 'wh-form-err', role: 'alert' }, '只有工作区的宿主所有者可以读取或修改此规则。',
                  development ? '当前启用状态未知。' : '')
                  : pilot.status === 'readError' ? h('p', { className: 'wh-form-err', role: 'alert' }, '无法读取规则，当前启用状态未知。')
                    : h(React.Fragment, null,
                      h('p', { className: 'wh-form-note' }, saved.enabled ? '已启用 · 第 ' + saved.version + ' 版'
                          : saved.version ? '已停用 · 第 ' + saved.version + ' 版' : '未启用（默认）',
                          saved.updatedAt ? ' · 更新于 ' + fmtDateTime(saved.updatedAt) : ''),
                      workspaceDevelopment ? h(React.Fragment, null,
                        h('p', { className: 'wh-field-hint' }, WORKSPACE_DEVELOPMENT_BOUNDARY, ' 不影响文档／调研。'),
                        h('p', { className: 'wh-form-note' }, workspaceDevelopmentRoutingNote(pilot.routing)),
                        legacyAvailable ? h('div', {}, h('p', { className: 'wh-field-hint' },
                          saved.enabled ? '当前启用的是原按需求规则，不会自动切换；待确认的原整功能也在那里查看。'
                            : '上次保存的是原按需求规则，查看不会启用它。',
                          ' 改用工作区规则须选择项目业务链路并明确确认。'),
                          h('button', { type: 'button', className: 'wh-btn xs', disabled: working,
                            onClick: () => switchDevelopmentMode('legacy') }, '原按需求规则')) : null)
                        : development ? h('p', { className: 'wh-field-hint' }, pilot.mode === 'compat' ? '此宿主不支持工作区简版。' : '',
                          '以下按需求、仓库和业务链路限定范围，不影响文档／调研。') : null,
                      saved.enabled ? h('p', { className: 'wh-form-note' }, '改动规则会让原来尚未归集的任务转人工；相同规则不会换版。') : null,
                      h('div', {}, h('button', { type: 'button', className: 'wh-btn xs', disabled: working,
                        onClick: () => loadPolicy(lane, '', false, pilot.mode) }, dirty ? '放弃修改并重读规则' : '重读规则')),
                      pilot.error ? h('p', { className: 'wh-form-err', role: 'alert', ref: pilotError, tabIndex: -1 }, pilot.error) : null,
                       workspaceDevelopment ? h(WorkspaceDevelopmentFields, { draft: pilot.draft, choices: pilot.choices, approvedScopes: pilot.policy.approvedScopes,
                        savedEnabled: saved.enabled, update: updateDraft }) : null,
                      currentUnits,
                      !workspaceDevelopment ? h(DelegatedPolicyFields, { draft: pilot.draft, requirements, reviewers,
                        reviewerListKnown: pilot.reviewerListKnown, update: updateDraft, development }) : null,
                    ),
        ));
      }
      return h(
        Dialog,
        {
          title: '任务中心设置',
          onClose: close,
          width: 500,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '取消'),
            h('button', { key: 'ok', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : '保存设置'),
          ],
        },
        h('div', { className: 'wh-field', style: { marginBottom: '10px' } },
          h('label', { style: { fontWeight: 600, fontSize: '12px' } }, '当前工作区任务派发模式'),
          h('select', { className: 'wh-fselect', value: dispatchMode, style: { marginTop: '5px', width: '100%' }, 'aria-label': '任务派发模式', onChange: (e) => setDispatchMode(e.target.value) },
            h('option', { value: 'suggest' }, '仅建议（默认）— 只给路由建议，不改执行者'),
            h('option', { value: 'queue' }, '自动入队 — 放入相关会话队列，不新建会话'),
            h('option', { value: 'auto' }, '自动派发 — 入队并唤醒，必要时新建独立会话'),
          ),
          h('div', { className: 'wh-field-hint', style: { marginTop: '4px' } }, '只影响此后新建或重试的任务，不追溯改派已有任务；自动路由不会把需求协调者/发起会话或任务创建会话选为执行者，也不会自动拆分需求。'),
        ),
        h('label', { className: 'wh-checkline' },
          h('input', { type: 'checkbox', checked: autoCleanup, onChange: (e) => setAutoCleanup(e.target.checked) }),
          h('span', {}, h('b', { style: { fontWeight: 600 } }, '关闭后自动清理安全项'), h('div', { className: 'wh-field-hint', style: { marginTop: '2px' } }, '任务验收通过或需求关闭时，自动清理安全的 worktree（已合并且工作区干净，保留分支与提交）并归档任务专属会话。不满足条件的项只提示、不删除。关闭后改为保留提示与手动「清理安全项」。')),
        ),
        h('div', { className: 'wh-form-note' }, '任务中心不会删除会话、任务、需求或记忆；归档与清理均可恢复或保留回查。'),
        h('div', { className: 'wh-field' },
          h('div', { className: 'wh-field-hint' }, '文档／调研与功能开发使用不同规则；仅适用于符合所选范围的新任务。'),
          h('div', {}, h('button', { type: 'button', className: 'wh-btn sm', ref: pilotEntry,
            disabled: working || !inScope, onClick: () => loadPolicy() }, '委托评审…')),
        ),
        h('div', { className: 'wh-form-note', style: { marginTop: '10px' } },
          '持久化：SQLite',
          storage && storage.file ? h('span', { style: { wordBreak: 'break-all' } }, ' · ' + storage.file) : null,
          storage && storage.schemaVersion ? h('span', {}, ' · schema v' + storage.schemaVersion) : null,
        ),
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' } },
          h('button', { type: 'button', className: 'wh-btn sm', disabled: working, onClick: () => runStorageTask('backup') }, storageBusy === 'backup' ? '备份中…' : '备份数据库'),
          h('button', { type: 'button', className: 'wh-btn sm', disabled: working, onClick: () => runStorageTask('export') }, storageBusy === 'export' ? '导出中…' : '导出当前工作区 JSON'),
        ),
        backupInfo && backupInfo.file ? h('div', { className: 'wh-form-note', style: { marginTop: '6px', wordBreak: 'break-all' } }, '已备份：' + backupInfo.file) : null,
        exportInfo && exportInfo.file ? h('div', { className: 'wh-form-note', style: { marginTop: '4px', wordBreak: 'break-all' } }, '已导出：' + exportInfo.file) : null,
        error ? h('div', { className: 'wh-form-err' }, error) : null,
      );
    }

    function ModuleManagerModal({ state, act, onClose }) {
      const modules = asArray(state && state.modules).slice().sort((a, b) => (a.archivedAt ? 1 : 0) - (b.archivedAt ? 1 : 0) || (a.order || 0) - (b.order || 0));
      const [editingId, setEditingId] = React.useState('');
      const [name, setName] = React.useState('');
      const [pathsText, setPathsText] = React.useState('');
      const [description, setDescription] = React.useState('');
      const [working, setWorking] = React.useState(false);
      const [error, setError] = React.useState('');
      const workingRef = React.useRef(false);
      const activeCount = modules.filter((m) => !m.archivedAt).length;

      const resetForm = () => {
        setEditingId('');
        setName('');
        setPathsText('');
        setDescription('');
        setError('');
      };
      const startEdit = (m) => {
        setEditingId(m.id);
        setName(m.name || '');
        setPathsText(asArray(m.paths).join('\n'));
        setDescription(m.description || '');
        setError('');
      };
      const run = async (action, payload, okMsg, after) => {
        if (workingRef.current) return;
        workingRef.current = true;
        setWorking(true);
        setError('');
        try {
          const res = await act(action, payload, okMsg);
          if (res && after) after();
        } catch (e) {
          setError(errText(e));
        } finally {
          workingRef.current = false;
          setWorking(false);
        }
      };
      const submit = async () => {
        if (!name.trim()) {
          setError('请填写模块名称');
          return;
        }
        const payload = { name: name.trim(), paths: splitLines(pathsText), description: description.trim() };
        if (editingId) {
          await run('module.update', Object.assign({ id: editingId }, payload), '模块已更新', resetForm);
        } else {
          await run('module.create', payload, '模块已创建', resetForm);
        }
      };
      return h(
        Dialog,
        {
          title: '管理模块',
          subtitle: '模块用于把一个仓库内的多个子模块 / 子项目分组。不配置模块时，任务页与需求页不显示模块筛选，界面保持轻量。',
          onClose,
          width: 660,
          footer: [
            editingId ? h('button', { key: 'reset', type: 'button', className: 'wh-btn ghost', onClick: resetForm, disabled: working }, '取消编辑') : null,
            h('button', { key: 'close', type: 'button', className: 'wh-btn', onClick: onClose, disabled: working }, '关闭'),
            h('button', { key: 'save', type: 'button', className: 'wh-btn primary', onClick: submit, disabled: working }, working ? '保存中…' : (editingId ? '保存模块修改' : '新建模块')),
          ].filter(Boolean),
        },
        h(
          'div',
          { className: 'wh-form-grid' },
          h(Field, { label: editingId ? '编辑模块 · ' + editingId : '新建模块', required: true },
            h('input', { className: 'wh-input', value: name, placeholder: '模块名，例如 core / web / docs', onChange: (e) => setName(e.target.value), 'data-autofocus': true }),
          ),
          h(Field, { label: '目录路径（可选）', hint: '相对于工作区根目录，每行一个' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: pathsText, placeholder: 'packages/core\npackages/web', onChange: (e) => setPathsText(e.target.value) }),
          ),
          h(Field, { label: '说明（可选）', className: 'span2' },
            h('input', { className: 'wh-input', value: description, placeholder: '这个模块负责什么', onChange: (e) => setDescription(e.target.value) }),
          ),
        ),
        error ? h('div', { className: 'wh-form-err' }, error) : null,
        h('div', { className: 'wh-sec-title', style: { marginTop: '6px' } }, '已有模块 · ' + activeCount + ' 个生效' + (modules.length > activeCount ? ' / ' + (modules.length - activeCount) + ' 个已归档' : '')),
        modules.length === 0
          ? h('div', { className: 'wh-form-note' }, '还没有模块。单项目 / 单仓库工作区可以一直不配置模块。')
          : h(
              'div',
              { className: 'wh-radio-list', style: { maxHeight: '240px' } },
              modules.map((m) => h(
                'div',
                { key: m.id, className: 'wh-radio-row' + (editingId === m.id ? ' on' : ''), style: { cursor: 'default' } },
                h('span', { className: 'wh-rr-main' },
                  h('div', { className: 'wh-rr-title' }, m.name, ' ', m.archivedAt ? h(Chip, { tone: 'amber' }, '已归档') : h(Chip, { tone: 'good' }, '生效中'), h('span', { className: 'wh-t-id', style: { marginLeft: '6px' } }, m.id)),
                  m.paths && asArray(m.paths).length ? h('div', { className: 'wh-rr-sub', style: { fontFamily: 'var(--wh-mono)' } }, asArray(m.paths).join(' · ')) : null,
                  m.description ? h('div', { className: 'wh-rr-sub' }, m.description) : null,
                ),
                h('button', { type: 'button', className: 'wh-btn xs', onClick: () => startEdit(m), disabled: working }, '编辑'),
                m.archivedAt
                  ? h('button', { type: 'button', className: 'wh-btn xs', onClick: () => run('module.restore', { id: m.id }, '模块已恢复'), disabled: working }, '恢复')
                  : h('button', { type: 'button', className: 'wh-btn xs danger', onClick: () => run('module.archive', { id: m.id }, '模块已归档'), disabled: working }, '归档'),
              )),
            ),
      );
    }

    // ------------------------------------------------------------------
    // Task detail
    // ------------------------------------------------------------------
    const TASK_HINTS = {
      unclaimed: '尚无执行者：可指派给会话、派给子代理、新建独立会话，或并入活跃任务。',
      assigned: '已指定执行者，等待接取；也可改派或退回认领池。',
      in_progress: '执行中：推进中间节点，完成后提交结果；提交前可先勾选检查项。',
      blocked: '任务被阻塞：解除后将回到阻塞前状态。',
      review: '验收通过并归集后：任务完成，结果归集到需求，并按规则清理安全项。',
      done: '任务已完成：可归档；如结果有回归，可重新打开（需填写原因）。',
      failed: '任务失败：可重试、改派、取消或归档；保留节点与已产出。',
      cancelled: '任务已取消：重新打开后回到「待认领」池。',
    };

    function onEnterKey(fn) {
      return (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fn();
        }
      };
    }

    function TaskDetail(props) {
      const { task, workspaceId, state, modules, sessions, agentStatus, act, busy, narrow, openReq, openMemory, openMemoryTab, openSession, openTask, focusRequest, onForceManual } = props;
      const [dlg, setDlg] = React.useState(null);
      const [newItem, setNewItem] = React.useState('');
      const [noteDraft, setNoteDraft] = React.useState('');
      const [collabPick, setCollabPick] = React.useState('');
      const [collabReason, setCollabReason] = React.useState('');
      const taskId = task ? task.id : null;
      React.useEffect(() => {
        setDlg(null);
        setNewItem('');
        setNoteDraft('');
        setCollabPick('');
        setCollabReason('');
      }, [taskId, workspaceId]);
      const focusKey = focusRequest && focusRequest.taskId === taskId ? focusRequest.nonce : null;
      React.useEffect(() => {
        if (!focusKey || !taskId) return undefined;
        const timer = setTimeout(() => {
          const request = focusRequest;
          if (!request) return;
          if (request.target === 'note' && request.noteId) {
            const noteEl = document.getElementById('wh-task-note-' + request.noteId);
            if (!noteEl) return;
            noteEl.scrollIntoView({ block: 'center' });
            const action = noteEl.querySelector('[data-note-action="confirm"]') || noteEl.querySelector('button');
            if (action && action.focus) action.focus();
            else if (noteEl.focus) noteEl.focus();
            return;
          }
          if (request.target === 'acceptance') {
            const section = document.getElementById('wh-task-acceptance');
            if (!section) return;
            section.scrollIntoView({ block: 'start' });
            const step = section.querySelector('.wh-acc-check:not([disabled]):not(.on)') || section.querySelector('.wh-acc-check:not([disabled])');
            const acceptBtn = document.getElementById('wh-task-accept-btn');
            const target = step || (acceptBtn && !acceptBtn.disabled ? acceptBtn : null) || section;
            if (target && target.focus) target.focus();
            return;
          }
          if (request.target === 'delivery') { focusTaskSection('wh-task-delivery'); return; }
          if (request.target === 'collab') {
            const section = document.getElementById('wh-task-notes');
            if (!section) return;
            section.scrollIntoView({ block: 'start' });
            if (section.focus) section.focus();
          }
        }, 80);
        return () => clearTimeout(timer);
      }, [focusKey, taskId]);
      if (!task) {
        return h('div', { className: 'wh-detail' + (narrow ? ' is-narrow' : '') },
          h(Empty, { title: '选择任务查看详情', hint: '在列表中选择一个任务，查看处理节点、执行结果、关联记忆与可执行操作。' }),
        );
      }
      const idx = indexState(state);
      const st = TASK_STATUS[task.status] || TASK_STATUS.unclaimed;
      const req = task.requirementId ? idx.reqMap.get(task.requirementId) || null : null;
      const relatedSource = task.relatedTo ? asArray(state.tasks).find((x) => x.id === task.relatedTo) || null : null;
      const relatedDefects = asArray(state.tasks).filter((x) => x.relatedTo === task.id);
      const nodes = asArray(task.nodes);
      const checklist = asArray(task.checklist);
      const doneNodeCount = nodes.filter((n) => n.status === 'done').length;
      const nextNode = nodes.find((n) => n.status !== 'done') || null;
      const canAdvance = task.status === 'in_progress' && !!nextNode && !FIXED_NODES[nextNode.key];
      const checklistDone = checklist.filter((i) => i.done).length;
      const acceptanceSteps = acceptanceStepsOf(task);
      const acceptanceDone = acceptanceSteps.filter((s) => s.done).length;
      const acceptanceInfo = acceptanceReminderInfo(task);
      const acceptanceEditable = !task.archivedAt && !['review', 'done'].includes(task.status);
      const canReview = task.status === 'review' && !task.archivedAt;
      const currentResult = currentSubmissionOf(task);
      const delegatedStatus = delegatedReviewPresentation(task);
      const manualSnapshot = onForceManual && delegatedManualSnapshot(task, workspaceId);
      const canSupplementEvidence = !task.archivedAt && !!currentResult;
      const ex = task.executor || null;
      const execSessionId = ex && ex.sessionId ? ex.sessionId : null;
      const sessStatus = execSessionId ? sessionStatusOf(sessions, agentStatus, execSessionId) : null;
      const cited = asArray(task.memoryRefs && task.memoryRefs.cited).map((id) => ({ id, mem: idx.memMap.get(id) || null }));
      const produced = asArray(task.memoryRefs && task.memoryRefs.produced).map((id) => ({ id, mem: idx.memMap.get(id) || null }));
      const taskNotes = asArray(state && state.taskNotes)
        .filter((n) => n.taskId === task.id)
        .slice()
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
      const collaborators = asArray(task.collaborators);
      const pendingCollabInvites = taskPendingInvites(task);
      const watchingCollabs = taskWatchingWatches(task);
      const progressSignals = taskProgressSignals(task);
      const progressWaits = taskCollabWaits(task);
      const progressStats = collabProgressStats(progressSignals);
      const waitCounts = collabWaitCounts(progressWaits);
      const progressSignalByKey = new Map(progressSignals.map((signal) => [signal.key, signal]));
      const progressActive = !task.archivedAt && ['assigned', 'in_progress', 'blocked'].includes(task.status);
      const flow = taskFlowInfo(task);
      const flowVisible = !!flow && taskFlowActiveForHint(task);
      const delivery = task.delivery || { mode: 'read_only', modeLabel: '只读（在会话回复）', allowedActions: [], allowedActionLabels: [], isExplicit: false };
      const hasFiledReport = taskNotes.some((note) => ['collaborator-report', 'manual-transcription'].includes(taskNoteSource(note)));
      const consensus = task.consensus || { required: false, draft: null, reviews: [], latestReviews: [], state: 'not_required', stateLabel: '普通流程（无需双方确认）', ready: true };
      const consensusEditable = !task.archivedAt && !['review', 'done', 'cancelled', 'failed'].includes(task.status);
      const acceptanceConsensus = acceptanceConsensusOf(task);
      const consensusHistory = historicalSubmissionsOf(task).filter((item) => item.consensusBinding?.required);
      const dispatchMode = state.dispatchMode || 'suggest';
      const dispatchModeLabel = DISPATCH_MODE_LABELS[dispatchMode] || dispatchMode;
      const collabHistory = collaborationInviteHistory(task);
      const collabCandidates = collaborationCandidateList(state, task, sessions).filter((c) => c.status === 'available');
      const taskEvents = asArray(state && state.events).filter((e) => e.taskId === task.id).slice().sort(sortByAtDesc).slice(0, 8);
      const hasResources = !!((task.worktree && !task.worktree.cleanedAt) || (ex && ex.createdByHub && !ex.archived));
      const branch = task.worktree && task.worktree.branch;
      const closeDlg = () => setDlg(null);

      const addChecklist = async () => {
        const text = newItem.trim();
        if (!text) return;
        const res = await act('task.checklist_add', { id: task.id, text }, '已添加检查项');
        if (res) setNewItem('');
      };
      const advanceNode = async () => {
        if (!nextNode) return;
        await act('task.update_node', { id: task.id, node: nextNode.key }, '已完成节点「' + nextNode.name + '」');
      };

      const metaCell = (label, children) => h('div', { className: 'wh-kv' },
        h('div', { className: 'wh-kv-label' }, label),
        h('div', { className: 'wh-kv-val' }, children),
      );

      const renderMemEntry = (entry, isProduced) => {
        const m = entry.mem;
        const candidate = isProduced && (!m || m.status === 'candidate');
        const kindLabel = m ? (MEM_KINDS[m.kind] || m.kind) : '记忆';
        return h('div', { key: (isProduced ? 'p:' : 'c:') + entry.id, className: 'wh-mem-item' + (isProduced ? ' produced' : '') },
          h('div', { className: 'wh-mem-src', style: { marginTop: 0, marginBottom: '2px' } },
            h(Chip, { tone: candidate ? 'amber' : (m && m.kind === 'decision' ? 'accent' : m && m.kind === 'architecture' ? 'purple' : m && m.kind === 'pitfall' ? 'red' : undefined) }, candidate ? '候选 · ' + kindLabel : kindLabel),
            m ? h(StatusText, { map: MEM_STATUS, value: m.status }) : null,
            h('span', { style: { marginLeft: 'auto', fontFamily: 'var(--wh-mono)' } }, entry.id),
          ),
          h('div', { className: 'wh-mem-title', title: '在记忆页查看', onClick: () => openMemory(entry.id) }, m ? m.title : entry.id + '（未找到对应记忆）'),
          m && m.content ? h('div', { className: 'wh-mem-text' }, h(MemoryStructuredText, { text: m.content, collapsible: true })) : null,
        );
      };

      const sections = [h(TaskDeliverySection, { key: 'delivery', task, workspaceId, busy, openTask,
        onForceManual: manualSnapshot ? () => setDlg({ type: 'force-manual', snapshot: manualSnapshot }) : undefined })];
      sections.push(h('section', { key: 'desc', className: 'wh-sec' },
        h('h3', { className: 'wh-sec-title' }, '目标 / 描述'),
        task.description
          ? h(StructuredDescription, { text: task.description })
          : h('div', { className: 'wh-text' }, h('span', { className: 'wh-muted' }, '未填写描述。')),
        h(MentionedObjects, { text: task.description, state, openTask, openReq, openMemory, openSession }),
      ));
      const addCollab = async () => {
        if (!collabPick) return;
        const res = await act('task.add_collaborator', { task_id: task.id, session_id: collabPick }, '已直接加入协同');
        if (res) {
          setCollabPick('');
          setCollabReason('');
        }
      };
      const inviteCollab = async () => {
        if (!collabPick) return;
        const picked = collabCandidates.find((c) => c.sessionId === collabPick);
        const reason = collabReason.trim() || (picked && picked.reasons.length ? picked.reasons.join('；') : '相关会话协同');
        const hasExecutor = !!(task.executor && task.executor.sessionId);
        const res = await act('task.invite_collaborator', { task_id: task.id, session_id: collabPick, reason }, hasExecutor ? '已发送协同邀请' : '已登记待协同，任务有执行者后自动邀请');
        if (res) {
          setCollabPick('');
          setCollabReason('');
        }
      };
      const addTaskSharedNote = async () => {
        if (!noteDraft.trim()) return;
        const res = await act('task.add_note', { task_id: task.id, content: noteDraft }, '已添加任务共享笔记');
        if (res) setNoteDraft('');
      };
      const roleLabelOf = (role) => role === 'executor' ? '执行者' : role === 'collaborator' ? '协作者' : role === 'user' ? '用户' : (role || '成员');
      const sessionLabelOf = (id) => {
        const s = asArray(sessions).find((x) => x.id === id);
        const rec = asArray(state.sessionRecords).find((r) => r.id === id);
        return (s && s.title) || (rec && rec.title) || shortId(id);
      };
      const sessionNameOf = (id, fallback) => {
        if (id) {
          const label = sessionLabelOf(id);
          if (label && label !== shortId(id)) return label;
        }
        return fallback || (id ? sessionLabelOf(id) : '用户');
      };
      const sessionTitleOrEmpty = (id) => {
        if (!id) return '';
        const live = asArray(sessions).find((x) => x.id === id);
        const rec = asArray(state.sessionRecords).find((r) => r.id === id);
        return (live && live.title) || (rec && rec.title) || '';
      };
      const waitersBySignalKey = new Map();
      for (const wait of progressWaits) {
        if (!wait || !['waiting', 'satisfied'].includes(wait.status)) continue;
        const waiterName = sessionNameOf(wait.sessionId, '未命名会话');
        for (const key of asArray(wait.conditions)) {
          if (!waitersBySignalKey.has(key)) waitersBySignalKey.set(key, []);
          const names = waitersBySignalKey.get(key);
          if (!names.includes(waiterName)) names.push(waiterName);
        }
      }
      const progressWaitersText = (key) => {
        const names = waitersBySignalKey.get(key) || [];
        return names.length ? names.join('、') : '暂无等待者';
      };
      const progressConditionsText = (wait) => asArray(wait && wait.conditions).map((key) => {
        const signal = progressSignalByKey.get(key);
        if (!signal) return '「条件未记录」';
        return '「' + (signal.title || signal.key || '未命名进度点') + '」' + (signal.status === 'reached' ? '已到达' : '未到达');
      }).join('、') || '（无）';
      const progressWaitRank = (wait) => (wait.status === 'waiting' ? 0 : wait.status === 'satisfied' ? 1 : wait.status === 'woken' ? 2 : wait.status === 'cancelled' ? 3 : 4);
      const visibleProgressWaits = progressWaits.slice().sort((a, b) => (progressWaitRank(a) - progressWaitRank(b)) || String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const progressBlock = progressSignals.length > 0
        ? h('div', { id: 'wh-task-progress', tabIndex: -1, className: 'wh-collab-block' },
            h('div', { className: 'wh-collab-subhead' },
              h('b', {}, '协作进度点'),
              h('span', {}, String(progressStats.total)),
              h('span', { className: 'wh-collab-subhead-meta' }, '已到达 ' + progressStats.reached),
              h('span', { style: { marginLeft: 'auto' } }, '可选跨会话前置条件；到达后唤醒等待者，不改变任务状态'),
            ),
            h('div', { className: 'wh-collab-list' }, progressSignals.slice(0, 20).map((signal, index) => {
              const reached = !!(signal && signal.status === 'reached');
              const title = (signal && signal.title) || '未命名进度点';
              const keyBadge = (signal && signal.key) || '标识未记录';
              const ownerName = signal && signal.ownerSessionId ? sessionNameOf(signal.ownerSessionId, '未命名会话') : '未指定';
              const reachedByLabel = signal && (signal.reachedBy === 'user'
                ? '用户'
                : (signal.reachedBy ? (sessionTitleOrEmpty(signal.reachedBy) || signal.reachedByLabel || '未命名会话') : '到达人未记录'));
              const reachedByTitle = signal && signal.reachedByLabel ? '记录标签：' + signal.reachedByLabel : '';
              const reachedAtText = signal && signal.reachedAt ? fmtDateTime(signal.reachedAt) : '时间未记录';
              const reachedNote = progressNoteEvidenceText(signal);
              return h('div', { key: (signal && (signal.id || signal.key)) || ('signal-' + index), className: 'wh-collab-row' },
                h('div', { className: 'wh-collab-row-top' },
                  h(Chip, { tone: reached ? 'good' : 'amber' }, reached ? '已到达' : '等待到达'),
                  h('b', { className: 'wh-collab-row-title' }, title),
                  h('span', { className: 'wh-mem-id', title: '进度点标识' }, keyBadge),
                  h('span', { className: 'wh-collab-owner' }, '归属：' + ownerName),
                ),
                h('div', { className: 'wh-collab-row-meta' }, '完整条件：' + ((signal && signal.description) || '到达依据未记录')),
                reached
                  ? h(React.Fragment, null,
                      h('div', { className: 'wh-collab-row-meta' }, '到达凭据：' + (reachedNote || '未记录')),
                      h('div', { className: 'wh-collab-row-meta', title: reachedByTitle }, '到达信息：' + reachedByLabel + ' · ' + reachedAtText + (reachedNote ? ' · 说明：' + reachedNote : '')),
                    )
                  : h('div', { className: 'wh-collab-row-meta' }, '到达信息：尚未到达'),
                h('div', { className: 'wh-collab-row-meta' }, '等待者：' + progressWaitersText(signal && signal.key)),
                progressActive && signal && !reached
                  ? h('div', { className: 'wh-collab-row-actions' },
                      h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => act('task.signal_progress', { task_id: task.id, progress_key: signal.key }, '已标记进度到达') }, '标记到达（用户）'),
                      h('span', { className: 'wh-collab-perm-hint' }, '执行者和用户可标记；协作者还需用户授权，且只能标记归属自己的进度点。'),
                    )
                  : h('div', { className: 'wh-collab-row-meta wh-collab-perm-hint' }, reached ? '已到达，只读。' : '仅活动任务可标记到达。'),
              );
            })),
            progressSignals.length > 20 ? h('div', { className: 'wh-form-note' }, '仅显示前 20 个进度点，其余请用工具或接口查看。') : null,
          )
        : null;
      const waitsBlock = progressWaits.length > 0
        ? h('div', { id: 'wh-task-waits', tabIndex: -1, className: 'wh-collab-block' },
            h('div', { className: 'wh-collab-subhead' },
              h('b', {}, '协作等待'),
              h('span', { className: 'wh-wait-counts' }, collabWaitCountText(waitCounts)),
              h('span', { style: { marginLeft: 'auto' } }, '空闲等待不消耗 token；不自动超时，卡住时由人工标记到达、重试或取消'),
            ),
            h('div', { className: 'wh-form-note wh-collab-perm-note' }, '重试唤醒与取消等待限等待者本人、执行者或用户；已投递唤醒或已取消不能重试。'),
            h('div', { className: 'wh-collab-list' }, visibleProgressWaits.slice(0, 12).map((wait, index) => {
              const info = collabWaitStatusInfo(wait);
              const waiting = wait.status === 'waiting';
              const satisfied = wait.status === 'satisfied';
              const outcome = collabWakeOutcome(wait);
              const canRetry = progressActive && collabWakeCanRetry(wait);
              const woken = wait.status === 'woken';
              const cancelled = wait.status === 'cancelled';
              const attempts = Number(wait.wakeAttempts) || 0;
              const modeLabel = wait.mode === 'any' ? '任一到达' : wait.mode === 'all' ? '全部到达' : '模式未记录';
              const createdByLabel = wait.createdBy === 'user'
                ? '用户'
                : (wait.createdBy ? (sessionTitleOrEmpty(wait.createdBy) || wait.createdByLabel || '未命名会话') : '未记录');
              const createdByTitle = wait.createdByLabel ? '记录标签：' + wait.createdByLabel : '';
              const deliveryText = wait.wokenAt
                ? fmtDateTime(wait.wokenAt)
                : (wait.lastWakeAt ? '尚未成功投递（最近尝试 ' + fmtDateTime(wait.lastWakeAt) + '）' : '尚未投递');
              const canAct = !task.archivedAt && (waiting || satisfied);
              return h('div', { key: wait.id || ('wait-' + index), className: 'wh-collab-row wh-wait-card' + (satisfied ? ' pending' : '') + (cancelled ? ' cancelled' : '') },
                h('div', { className: 'wh-collab-row-top' },
                  h(Chip, { tone: info.tone }, info.label),
                  h('b', { className: 'wh-collab-row-title' }, '等待者：' + sessionNameOf(wait.sessionId, '未命名会话')),
                  h('span', { className: 'wh-mem-id', title: '等待记录编号' }, wait.id || '记录未编号'),
                  h('span', { className: 'wh-collab-owner' }, '模式：' + modeLabel),
                ),
                h('div', { className: 'wh-collab-row-meta' }, '条件：' + progressConditionsText(wait)),
                h('div', { className: 'wh-wait-meta' },
                  h('span', { title: createdByTitle }, '登记时间：' + (wait.createdAt ? fmtDateTime(wait.createdAt) : '未记录') + ' · 登记人：' + createdByLabel),
                  h('span', {}, '条件满足时间：' + (wait.satisfiedAt ? fmtDateTime(wait.satisfiedAt) : '尚未满足')),
                  h('span', {}, '投递时间：' + deliveryText),
                  h('span', {}, '尝试次数：' + attempts + ' 次'),
                ),
                h('div', { className: 'wh-collab-row-meta' }, '继续提示：' + (wait.resumeHint || '未记录')),
                waiting ? h('div', { className: 'wh-collab-row-meta' }, '尚未满足条件；等待期间保持空闲，不轮询。') : null,
                outcome === 'pending' ? h('div', { className: 'wh-collab-row-meta' }, '条件已满足、尚未成功投递；待投递不计入已投递唤醒。') : null,
                outcome === 'failed' ? h('div', { className: 'wh-collab-row-meta wh-wait-failed' }, '失败原因：' + wait.wakeError + '。投递失败不计入已投递唤醒。') : null,
                outcome === 'unknown' ? h('div', { className: 'wh-collab-row-meta' }, '接收待确认：' + (wait.wakeError || '没有可确认的接收回执。') + (canRetry ? ' 可尝试恢复原回执。' : ' 无法安全重试，不重发。')) : null,
                woken ? h('div', { className: 'wh-collab-row-meta' }, '已投递不等于对方已继续执行。') : null,
                cancelled ? h('div', { className: 'wh-collab-row-meta' }, '取消时间：' + (wait.cancelledAt ? fmtDateTime(wait.cancelledAt) : '未记录') + (wait.cancelReason ? ' · 原因：' + wait.cancelReason : '') + '。已取消不再投递、不能重试；取消不是自动超时。') : null,
                cancelled && wait.wakeOutcome === 'unknown' ? h('div', { className: 'wh-collab-row-meta' }, '此前尝试的接收结果仍待确认；取消不代表此前未接收。') : null,
                canAct
                  ? h('div', { className: 'wh-collab-row-actions' },
                      canRetry ? h('button', { type: 'button', className: 'wh-btn xs' + (outcome !== 'pending' ? ' primary' : ''), disabled: busy, onClick: () => act('task.retry_wake', { task_id: task.id, wait_id: wait.id }) }, '重试唤醒') : null,
                      h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => act('task.cancel_wait', { task_id: task.id, wait_id: wait.id, reason: '由用户在任务详情取消等待' }, '已取消等待') }, '取消等待'),
                      h('span', { className: 'wh-collab-perm-hint' }, '重试/取消限等待者本人、执行者或用户'),
                    )
                  : (!task.archivedAt && (woken || cancelled)
                      ? h('div', { className: 'wh-collab-row-meta wh-collab-perm-hint' }, woken ? '已投递唤醒后不能重试或取消。' : '已取消，不能重试。')
                      : null),
              );
            })),
            visibleProgressWaits.length > 12 ? h('div', { className: 'wh-form-note' }, '仅显示最近 12 条等待记录，其余请用工具或接口查看。') : null,
          )
        : null;
      const collabProgressNode = (progressBlock || waitsBlock)
        ? h(React.Fragment, null,
            progressBlock,
            progressBlock && waitsBlock ? h('div', { className: 'wh-collab-divider' }) : null,
            waitsBlock,
          )
        : null;
      const collabSummaryNode = (progressStats.total > 0 || waitCounts.total > 0)
        ? h('div', { className: 'wh-collab-summary', role: 'group', 'aria-label': '协作摘要' },
            h('span', { className: 'wh-collab-summary-title' }, '协作摘要'),
            progressStats.total > 0
              ? h('button', { type: 'button', className: 'wh-collab-summary-chip', title: '滚动到协作进度点', onClick: () => focusTaskSection('wh-task-progress') },
                  '进度点 ' + progressStats.total + ' · 已到达 ' + progressStats.reached)
              : null,
            waitCounts.total > 0
              ? h('button', { type: 'button', className: 'wh-collab-summary-chip', title: '滚动到协作等待', onClick: () => focusTaskSection('wh-task-waits') },
                  collabWaitCountText(waitCounts))
              : null,
          )
        : null;
      const collabSection = h('section', { key: 'collab', id: 'wh-task-notes', tabIndex: -1, className: 'wh-sec wh-collab-sec' },
        h('div', { className: 'wh-sec-head' },
          h('h3', { className: 'wh-sec-title' }, '协同与共享笔记'),
          h('span', { className: 'wh-muted', style: { fontSize: '10.5px' } }, '接受协同后可读共享内容 · 任务内交付须由用户另行授权'),
        ),
        h('div', { className: 'wh-delivery-box' },
          h('div', { className: 'wh-delivery-row' },
            h('b', {}, '交付方式'),
            h('span', {}, delivery.modeLabel),
            delivery.mode === 'task_delivery'
              ? h('span', { className: 'wh-muted' }, '已允许：' + asArray(delivery.allowedActionLabels).join('、'))
              : h('span', { className: 'wh-muted' }, '当前不允许写入：协作者需在会话回复'),
            !delivery.canPostReport
              ? h('span', { className: 'wh-muted' }, hasFiledReport ? '此前已归集，可回查' : '任务内未归集')
              : null,
            delivery.isExplicit && delivery.grantedAt
              ? h('span', { className: 'wh-muted', style: { fontSize: '10px' } }, (delivery.grantedBy && delivery.grantedBy.label ? delivery.grantedBy.label + ' · ' : '') + fmtDateTime(delivery.grantedAt))
              : null,
            !task.archivedAt ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => setDlg({ type: 'delivery' }) }, delivery.mode === 'task_delivery' ? '调整授权…' : '允许任务内交付…') : null,
            delivery.mode === 'task_delivery' && !task.archivedAt ? h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => act('task.set_delivery', { id: task.id, delivery_mode: 'read_only' }, '已改为只读交付') }, '改为只读') : null,
          ),
          h('div', { className: 'wh-delivery-row' },
            h('b', {}, '双方确认'),
            acceptanceConsensus?.state === 'bound' ? h(Chip, { tone: 'good' }, '提交稿已冻结')
              : acceptanceConsensus?.state === 'unverifiable' ? h(Chip, { tone: 'amber' }, '需重新提交')
              : task.status === 'done' && task.result?.consensusBinding?.required ? h(Chip, { tone: 'good' }, '已验收提交稿')
              : h(Chip, { tone: consensus.required ? (consensus.ready ? 'good' : 'amber') : undefined }, consensus.required ? consensus.stateLabel : '未要求（普通流程）'),
            consensus.draft && task.status !== 'review' && task.status !== 'done' ? h('span', {}, consensus.draft.label + '（' + consensus.draft.id + ' · 版本 ' + consensus.draft.version + '）') : null,
            consensusEditable ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => act('task.set_consensus', { id: task.id, required: !consensus.required }, consensus.required ? '已取消双方确认要求' : '已要求双方确认，当前稿需协作者同意') }, consensus.required ? '取消双方确认' : '要求双方确认') : null,
            consensus.required && consensusEditable ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => setDlg({ type: 'new-draft' }) }, '发布新稿…') : null,
          ),
          h(AcceptanceConsensusNote, { task }),
          acceptanceConsensus?.state === 'bound' ? h('div', { className: 'wh-form-note' }, '待验收期间不接受改稿、变更确认要求或新复核；请先撤回或退回修改。') : null,
          consensus.required && consensusEditable ? h('div', { className: 'wh-muted', style: { fontSize: '10.5px', lineHeight: 1.55 } },
            consensus.ready ? '当前稿已获已接受协作者同意；可提交用户验收。' : (consensus.blocker || '当前稿尚未获得协作者同意。'),
            ' 协作者使用 review_consensus 登记同意/要求修改，须填写实际审阅的 draft_id 和 draft_version；新稿不继承旧稿同意，用户不能代替协作者确认。',
          ) : null,
          task.status === 'done' && currentResult?.consensusBinding?.required ? h(ConsensusBindingText, { binding: currentResult.consensusBinding }) : null,
          consensusHistory.length ? h('details', { className: 'wh-evidence-history' },
            h('summary', {}, '历史提交的共识稿（' + consensusHistory.length + '）'),
            consensusHistory.map((item, index) => h(ConsensusBindingText, { key: submissionVersionOf(item) ?? ('legacy-' + index), binding: item.consensusBinding })),
          ) : null,
          consensusEditable && consensus.reviews && consensus.reviews.length ? h('div', { className: 'wh-muted', style: { fontSize: '10px', lineHeight: 1.55, marginTop: '3px' } },
            '当前稿复核：' + consensus.reviews.slice(-3).map((r) => r.reviewerLabel + ' · ' + r.decisionLabel
              + (!r.explicitDraft && r.decision === 'agree' ? '（旧记录，待重新确认）' : '')
              + (r.reviewerStillCollaborator === false ? '（已不在协作者中）' : '')
              + (r.comment ? '（' + r.comment.slice(0, 80) + '）' : '')).join('；'),
          ) : null,
        ),
        h('div', { className: 'wh-collab-people' },
          h('span', { className: 'wh-collab-person' }, h(Dot, { tone: 'run' }), '执行者', h('b', {}, execSessionId ? sessionNameOf(execSessionId, ex.label) : '暂无')),
          collaborators.length === 0
            ? h('span', { className: 'wh-muted', style: { fontSize: '10.5px' } }, '暂无协作者')
            : collaborators.map((c) => {
                const invite = asArray(task.collaborationInvites).find((i) => i.id === c.inviteId)
                  || asArray(task.collaborationInvites).slice().reverse().find((i) => i.sessionId === c.sessionId && i.status === 'accepted');
                const inviter = invite ? sessionNameOf(invite.invitedBy, invite.invitedByLabel) : '';
                const joinedVia = c.mode === 'direct'
                  ? (inviter ? '由 ' + inviter + ' 直接加入' : '直接加入')
                  : (inviter ? '由 ' + inviter + ' 邀请加入' : '邀请加入');
                return h('span', { key: c.sessionId, className: 'wh-collab-person', title: c.sessionId },
                  h(Dot, { tone: 'purple' }), '协作者', h('b', {}, sessionLabelOf(c.sessionId)),
                  h('span', { className: 'wh-muted', style: { fontSize: '9.5px' } }, joinedVia),
                  h('button', { type: 'button', title: '移出协作者', 'aria-label': '移出协作者', disabled: busy, onClick: () => act('task.remove_collaborator', { task_id: task.id, session_id: c.sessionId }, '已移出协作者') }, '×'),
                );
              }),
        ),
        pendingCollabInvites.length > 0
          ? h(React.Fragment, null,
              h('div', { className: 'wh-collab-subhead' }, h('b', {}, '待回复的协同邀请'), h('span', {}, String(pendingCollabInvites.length)), h('span', { style: { marginLeft: 'auto' } }, '接受前只显示任务摘要与原因')),
              h('div', { className: 'wh-collab-list' }, pendingCollabInvites.map((inv) => h('div', { key: inv.id, className: 'wh-collab-row pending' },
                h('div', { className: 'wh-collab-row-top' },
                  h(Chip, { tone: 'amber' }, '待回复'),
                  h('b', { className: 'wh-collab-row-title' }, sessionLabelOf(inv.sessionId)),
                  h('span', { className: 'wh-muted', style: { marginLeft: 'auto', fontSize: '9.5px' } }, fmtDateTime(inv.invitedAt)),
                ),
                h('div', { className: 'wh-collab-row-meta' }, '邀请方：' + sessionNameOf(inv.invitedBy, inv.invitedByLabel) + ' · 被邀请人：' + sessionLabelOf(inv.sessionId) + ' · 原因：' + (inv.reason || '未填写') + (inv.source === 'auto' ? ' · 待协同自动补发' : '')),
                task.archivedAt ? null : h('div', { className: 'wh-collab-row-actions' },
                  h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy, onClick: () => act('task.accept_invite', { task_id: task.id, invite_id: inv.id, session_id: inv.sessionId }, '已接受协同邀请') }, '接受'),
                  h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => setDlg({ type: 'decline-invite', invite: inv }) }, '拒绝…'),
                  h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => act('task.add_collaborator', { task_id: task.id, session_id: inv.sessionId }, '已直接加入协同') }, '直接加入'),
                  h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => act('task.withdraw_invite', { task_id: task.id, invite_id: inv.id }, '已撤回协同邀请') }, '撤回'),
                ),
              ))),
            )
          : null,
        watchingCollabs.length > 0
          ? h(React.Fragment, null,
              h('div', { className: 'wh-collab-subhead' }, h('b', {}, '待协同'), h('span', {}, String(watchingCollabs.length)), h('span', { style: { marginLeft: 'auto' } }, '有执行者后自动补发邀请，当前不可见共享内容')),
              h('div', { className: 'wh-collab-list' }, watchingCollabs.map((w) => h('div', { key: w.id, className: 'wh-collab-row' },
                h('div', { className: 'wh-collab-row-top' },
                  h(Chip, { tone: 'amber' }, '待协同'),
                  h('b', { className: 'wh-collab-row-title' }, sessionLabelOf(w.sessionId)),
                  h('span', { className: 'wh-muted', style: { marginLeft: 'auto', fontSize: '9.5px' } }, fmtDateTime(w.createdAt)),
                ),
                h('div', { className: 'wh-collab-row-meta' }, '登记人：' + sessionNameOf(w.createdBy, w.createdByLabel) + ' · 原因：' + (w.reason || '未填写') + (execSessionId ? ' · 已有执行者，可直接发送邀请' : ' · 任务尚无执行者')),
                task.archivedAt ? null : h('div', { className: 'wh-collab-row-actions' },
                  execSessionId
                    ? h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy, onClick: () => act('task.invite_collaborator', { task_id: task.id, session_id: w.sessionId, reason: w.reason }, '已发送协同邀请') }, '发送邀请')
                    : null,
                  h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => act('task.withdraw_invite', { task_id: task.id, watch_id: w.id }, '已取消待协同') }, '取消待协同'),
                ),
              ))),
            )
          : null,
        collabHistory.length > 0
          ? h('div', { className: 'wh-collab-history' },
              h('div', { className: 'wh-collab-subhead' },
                h('b', {}, '邀请记录'), h('span', {}, String(collabHistory.length)),
                h('span', { style: { marginLeft: 'auto' } }, '保留邀请人、被邀请人、原因与结果'),
              ),
              h('div', { className: 'wh-collab-list' },
                collabHistory.map((inv) => {
                  const statusInfo = COLLAB_INVITE_STATUS[inv.status] || { tone: 'muted', label: inv.status || '记录' };
                  const inviter = sessionNameOf(inv.invitedBy, inv.invitedByLabel);
                  const invitee = sessionLabelOf(inv.sessionId);
                  const result = inv.status === 'accepted'
                    ? (inv.acceptedMode === 'direct' ? '直接加入，成为协作者' : '接受邀请，成为协作者')
                    : inv.status === 'declined' ? '拒绝邀请'
                    : inv.status === 'withdrawn' ? '邀请被撤回'
                    : inv.status === 'left' ? '协作者退出'
                    : inv.status === 'removed' ? '被移出协同'
                    : '';
                  const channel = inv.source === 'auto' ? '待协同自动补发' : (inv.source === 'direct' ? '直接加入' : '主动邀请');
                  return h('div', { key: inv.id, className: 'wh-collab-row history' },
                    h('div', { className: 'wh-collab-row-top' },
                      h(Chip, { tone: statusInfo.tone }, statusInfo.label),
                      h('b', { className: 'wh-collab-row-title' }, inviter + ' → ' + invitee),
                      h('span', { className: 'wh-muted', style: { marginLeft: 'auto', fontSize: '9.5px' } }, inv.id + ' · ' + fmtDateTime(inv.respondedAt || inv.invitedAt)),
                    ),
                    h('div', { className: 'wh-collab-row-meta' }, '邀请人：' + inviter + ' · 被邀请人：' + invitee + (result ? ' · 结果：' + result : '')),
                    h('div', { className: 'wh-collab-row-meta' }, '原因：' + (inv.reason || '未填写') + ' · ' + channel + (inv.responseReason ? ' · 说明：' + inv.responseReason : '')),
                  );
                }),
              ),
            )
          : null,
        collabProgressNode,
        collabCandidates.length > 0
          ? h('div', { className: 'wh-collab-add' },
              h('select', { className: 'wh-fselect', value: collabPick, 'aria-label': '选择要邀请或直接加入的会话', onChange: (e) => setCollabPick(e.target.value) },
                h('option', { value: '' }, '选择相关会话…'),
                collabCandidates.map((c) => h('option', { key: c.sessionId, value: c.sessionId }, (c.title || shortId(c.sessionId)) + ' · ' + (c.reasons[0] || '相关会话'))),
              ),
              h('input', { value: collabReason, placeholder: '邀请原因（可选，默认取候选原因）', 'aria-label': '协同邀请原因', onChange: (e) => setCollabReason(e.target.value) }),
              h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy || !collabPick, onClick: inviteCollab }, execSessionId ? '发送邀请' : '登记待协同'),
              h('button', { type: 'button', className: 'wh-btn xs', disabled: busy || !collabPick, onClick: addCollab }, '直接加入'),
            )
          : h('div', { className: 'wh-form-note', style: { marginTop: '8px' } }, '当前没有可新邀请的会话；待回复邀请与协作者已列在上方，不会重复出现。'),
        h('div', { className: 'wh-collab-notes' },
          taskNotes.length === 0
            ? h('div', { className: 'wh-form-note' }, '暂无任务共享笔记。执行者或用户可直接补充；协作者获准贴报告后须用 deliver_report 回传。可见或已确认的笔记会汇入任务记忆；提交时若没有可见笔记，会自动生成“结果与交接”兜底。')
            : taskNotes.map((n) => {
                const visibility = taskNoteVisibility(n);
                const visInfo = TASK_NOTE_VIS[visibility] || TASK_NOTE_VIS.visible;
                const source = taskNoteSource(n);
                const authorName = n.authorSessionId ? sessionNameOf(n.authorSessionId, n.authorLabel || '未命名会话') : (n.authorLabel || '用户');
                const noteTitle = sharedNoteTitleOf(n);
                return h('div', { key: n.id, id: 'wh-task-note-' + n.id, tabIndex: -1, 'data-note-id': n.id, className: 'wh-collab-note' + (visibility === 'pending' ? ' pending' : '') },
                  h('div', { className: 'wh-collab-note-top' },
                    h(Chip, { tone: n.authorRole === 'executor' ? 'accent' : n.authorRole === 'user' ? undefined : 'purple' }, roleLabelOf(n.authorRole)),
                    h('b', {}, authorName),
                    h('span', { className: 'wh-mem-id', title: '共享笔记编号' }, n.id),
                    h('span', { style: { color: 'var(--wh-text2)' } }, '《' + noteTitle + '》'),
                    n.fromSessionMemoryId ? h('span', { style: { fontFamily: 'var(--wh-mono)' }, title: '来自会话私有记忆' }, '← ' + n.fromSessionMemoryId) : null,
                    h(Chip, { tone: visInfo.tone }, visInfo.label),
                    h('span', { className: 'wh-muted' }, TASK_NOTE_SRC[source] || source),
                    h('span', { style: { marginLeft: 'auto' } }, fmtDateTime(n.createdAt)),
                  ),
                  visibility === 'pending'
                    ? h('div', { className: 'wh-collab-row-meta' }, '待确认：仅作者、执行者与用户可见；确认共享后有权协作者可见并汇入任务记忆。')
                    : null,
                  visibility === 'hidden'
                    ? h('div', { className: 'wh-collab-row-meta' }, '不共享：其他协作者与任务记忆均不可见；作者保留原有查看权' + (n.reviewReason ? ' · 原因：' + n.reviewReason : ''))
                    : null,
                  h('div', { className: 'wh-collab-note-text' }, h(MemoryStructuredText, { text: n.content, collapsible: true, preserveNoteLines: true })),
                  !task.archivedAt && visibility !== 'hidden'
                    ? h('div', { className: 'wh-collab-row-actions' },
                        visibility === 'pending'
                          ? h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy, 'data-note-action': 'confirm', onClick: () => act('task.confirm_note', { task_id: task.id, note_id: n.id }, '已确认共享笔记') }, '确认共享')
                          : null,
                        h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => setDlg({ type: 'hide-note', note: n }) }, '不共享…'),
                        h('span', { className: 'wh-muted', style: { fontSize: '10px' } }, visibility === 'pending' ? '由执行者或用户审核；原因可选' : '仅执行者或用户可撤回共享；原因可选'),
                      )
                    : null,
                );
              }),
        ),
        task.archivedAt ? null : h('div', { className: 'wh-collab-add' },
          h('textarea', { className: 'wh-input wh-textarea', rows: 2, value: noteDraft, placeholder: '添加任务共享笔记（用户）…', 'aria-label': '添加任务共享笔记', onChange: (e) => setNoteDraft(e.target.value), style: { flex: '1 1 220px' } }),
          h('button', { type: 'button', className: 'wh-btn sm', disabled: busy || !noteDraft.trim(), onClick: addTaskSharedNote }, '添加共享笔记'),
          h('div', { className: 'wh-form-note', style: { flexBasis: '100%', fontSize: '10px', lineHeight: 1.55 } }, '共享笔记统一格式（参考 T-47/T-49/T-50）：用若干 `## 短分组标题` 分段，每组内是 1.、2. 平铺要点，或 `1. 主题` 下缩进 `1.1`、`1.2` 细项；不要用 `###` 小节标题，不要写“记录（版本）”总标题再混排多个分组，也不要整段粘贴或只按句子换行；每个 `1.` 或 `1.1` 只写一句短要点，不要把多句或分号连接的多件事塞进同一编号项；需要多条就拆成各自的 `1.1`、`1.2`。'),
        ),
      );
      sections.push(h('section', { key: 'accept', id: 'wh-task-acceptance-standard', tabIndex: -1, className: 'wh-sec' },
        h('h3', { className: 'wh-sec-title' }, '验收标准'),
        task.acceptance
          ? h('div', { className: 'wh-check-list' }, splitLines(task.acceptance).map((line, i) => h('div', { key: i, className: 'wh-check-item' }, h('span', { className: 'wh-check-box static' }), h('span', { className: 'wh-check-text' }, line))))
          : h('div', { className: 'wh-text' }, h('span', { className: 'wh-muted' }, '未填写验收标准。')),
      ));
      sections.push(h('section', { key: 'acceptance-steps', id: 'wh-task-acceptance', tabIndex: -1, className: 'wh-sec' },
        h('div', { className: 'wh-sec-head' },
          h('h3', { className: 'wh-sec-title' }, '验收步骤'),
          acceptanceSteps.length ? h('span', { className: 'wh-muted', style: { fontSize: '10.5px' } }, acceptanceDone + ' / ' + acceptanceSteps.length + ' 已确认') : null,
          h('span', { className: 'wh-acc-head-actions' },
            acceptanceEditable
              ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => setDlg({ type: 'acceptance' }) }, acceptanceSteps.length ? '编辑验收步骤' : '填写验收步骤')
              : null,
          ),
        ),
        acceptanceSteps.length
          ? h('div', { className: 'wh-acc-card' },
              h('div', { className: 'wh-acc-hint' }, '验收人按步骤核对；步骤与勾选状态保存在任务数据中，随任务备份与导出。'),
              acceptanceSteps.map((s, i) => h('div', { key: s.id, className: 'wh-acc-step' + (s.done ? ' done' : '') },
                h('button', {
                  type: 'button',
                  role: 'checkbox',
                  'aria-checked': s.done ? 'true' : 'false',
                  'aria-label': '验收步骤 ' + (i + 1) + '：' + s.action,
                  className: 'wh-acc-check' + (s.done ? ' on' : ''),
                  disabled: busy || !canReview,
                  title: task.archivedAt ? '已归档，恢复后才能继续操作' : canReview
                    ? (s.done ? '取消确认此步骤' : '确认此步骤')
                    : (task.status === 'done' ? '已完成验收，步骤勾选保留为记录' : '仅待验收任务可确认验收步骤'),
                   onClick: () => act('task.toggle_acceptance_step', {
                     id: task.id, step_id: s.id, expected_submission_version: displayedSubmissionVersion(task), expected_step_done: !!s.done,
                   }, s.done ? '已取消确认验收步骤' : '已确认验收步骤'),
                }, s.done ? '✓' : ''),
                h('span', { className: 'wh-acc-no' }, String(i + 1).padStart(2, '0')),
                h('div', { className: 'wh-acc-main' },
                  h('div', { className: 'wh-acc-action' }, s.action),
                  h('div', { className: 'wh-acc-expect' }, h('span', { className: 'wh-acc-expect-tag' }, '应看到'), h('span', {}, s.expect)),
                  s.note ? h('div', { className: 'wh-acc-step-note' }, s.note) : null,
                ),
              )),
              task.acceptanceNote ? h('div', { className: 'wh-acc-note' }, '注意：' + task.acceptanceNote) : null,
            )
          : h('div', { className: 'wh-acc-empty' },
              h('span', {}, acceptanceEditable
                ? '尚未填写验收步骤。把验收人要做的操作和应看到的结果写成步骤，验收时逐项确认。'
                : '本任务未填写验收步骤；可依据验收标准核查，如需补充请先退回修改。'),
              acceptanceEditable ? h('button', { type: 'button', className: 'wh-btn sm', disabled: busy, onClick: () => setDlg({ type: 'acceptance' }) }, '填写验收步骤') : null,
            ),
        acceptanceSteps.length && !acceptanceEditable && !task.archivedAt
          ? h('div', { style: { marginTop: '6px' } },
              h('span', { className: 'wh-acc-lock' }, task.status === 'done' ? '已验收：验收步骤与勾选状态保留为记录。' : '提交后验收步骤已锁定；退回修改后可调整，已确认勾选会清空。'),
            )
          : null,
      ));
      const checklistSection = h('section', { key: 'checklist', className: 'wh-sec' },
        h('div', { className: 'wh-sec-head' },
          h('h3', { className: 'wh-sec-title' }, '检查项'),
          h('span', { className: 'wh-muted' }, checklist.length ? checklistDone + ' / ' + checklist.length + ' 已完成' : '暂无检查项'),
        ),
        checklist.length === 0
          ? h('div', { className: 'wh-muted', style: { fontSize: '11.5px', lineHeight: 1.6 } }, '暂无检查项。子任务只是任务内的勾选项，不独立认领、不独立派发；需要独立派发时请在同一需求下另建任务。')
          : h('div', { className: 'wh-check-list' },
              checklist.map((it) => h('div', { key: it.id, className: 'wh-check-item' },
                h('button', {
                  type: 'button',
                  className: 'wh-check-box' + (it.done ? ' on' : ''),
                  disabled: busy || !!task.archivedAt,
                  title: it.done ? '取消完成' : '标记完成',
                  'aria-label': it.done ? '取消完成检查项' : '完成检查项',
                  onClick: () => act('task.checklist_toggle', { id: task.id, item_id: it.id }, it.done ? '检查项已恢复为未完成' : '检查项已完成'),
                }, it.done ? '✓' : ''),
                h('span', { className: 'wh-check-text' + (it.done ? ' done' : '') }, it.text),
                task.archivedAt ? null : h('button', {
                  type: 'button', className: 'wh-x', title: '移除检查项', 'aria-label': '移除检查项', disabled: busy,
                  onClick: () => act('task.checklist_remove', { id: task.id, item_id: it.id }, '已移除检查项'),
                }, '×'),
              )),
            ),
        task.archivedAt
          ? null
          : h('div', { className: 'wh-check-add' },
              h('input', {
                className: 'wh-input', value: newItem, placeholder: '添加检查项，回车确认', disabled: busy,
                onChange: (e) => setNewItem(e.target.value),
                onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addChecklist(); } },
              }),
              h('button', { type: 'button', className: 'wh-btn sm', onClick: addChecklist, disabled: busy || !newItem.trim() }, '添加'),
            ),
      );
      sections.push(h(AutomationEvidenceSection, {
        key: 'evidence', task,
         onAddLate: canSupplementEvidence ? () => setDlg({ type: 'late-evidence', ...observedSubmission(task, workspaceId) }) : null,
      }));
      sections.push(h(SubmissionHistorySection, { key: 'delivery-history', task, workspaceId, busy }));
      sections.push(checklistSection);
      sections.push(collabSection);
      if (taskEvents.length > 0) {
        sections.push(h('section', { key: 'events', className: 'wh-sec' },
          h('h3', { className: 'wh-sec-title' }, '活动'),
          h('div', { className: 'wh-act-list' },
            taskEvents.map((ev) => {
              const et = EVENT_TYPE[ev.type] || { cls: 'task' };
              const dotTone = ev.type === 'task' ? (ev.action && /accept|done|complete/.test(ev.action) ? 'done' : ev.action && /submit|review/.test(ev.action) ? 'amber' : 'run') : ev.type === 'memory' ? 'purple' : ev.type === 'requirement' ? 'amber' : 'muted';
              return h('div', { key: ev.id, className: 'wh-act-item' },
                h(Dot, { tone: dotTone }),
                h('div', { className: 'wh-act-body' },
                  h('div', { className: 'wh-act-title' }, ev.title || ev.label || ev.action),
                  h('div', { className: 'wh-act-time', title: fullTimeAttr(ev.at) }, fmtDateTime(ev.at) + (ev.label ? ' · ' + ev.label : '') + (ev.actor && ev.actor.label ? ' · ' + ev.actor.label : '')),
                ),
              );
            }),
          ),
        ));
      }

      const aside = h('aside', { className: 'wh-detail-aside' },
        h('div', { className: 'wh-aside-card' },
          h('div', { className: 'wh-sec-head' },
            h('h3', { className: 'wh-sec-title' }, '派发与队列'),
            h(Chip, { tone: dispatchMode === 'auto' ? 'good' : dispatchMode === 'queue' ? 'amber' : undefined }, dispatchModeLabel),
          ),
          h(ArtRow, { label: '执行者锁定' }, task.dispatchLock ? '已锁定（手动/显式）' : '未锁定'),
          h(ArtRow, { label: '自动派发' }, task.autoDispatch === false ? '不自动派发' : '允许'),
          task.queueState === 'queued' ? h(ArtRow, { label: '会话队列' }, '第 ' + (task.queuePosition || '?') + ' 位排队') : null,
          task.dispatchReason ? h(ArtRow, { label: '最近决策' }, h('span', { style: { overflowWrap: 'anywhere' } }, task.dispatchReason)) : null,
          task.allowSubagentDelegation ? h(ArtRow, { label: '子代理' }, '允许自动委派（每父会话 1 个）') : null,
        ),
        h('div', { className: 'wh-aside-card' },
          h('div', { className: 'wh-sec-head' },
            h('h3', { className: 'wh-sec-title' }, '验收进度'),
            h('span', { className: 'wh-muted', style: { marginLeft: 'auto', fontSize: '10.5px' } }, acceptanceSteps.length ? Math.round((acceptanceDone / acceptanceSteps.length) * 100) + '%' : '—'),
          ),
          acceptanceSteps.length
            ? [
                h('div', { key: 'num', className: 'wh-acc-aside-num' }, h('b', {}, String(acceptanceInfo.done)), h('span', {}, '/ ' + acceptanceInfo.total + ' 步已确认')),
                h('div', { key: 'bar', className: 'wh-acc-bar' + (acceptanceInfo.remaining === 0 ? ' ok' : '') },
                  h('i', { style: { width: Math.round((acceptanceInfo.done / acceptanceInfo.total) * 100) + '%' } }),
                ),
                h('div', { key: 'note', className: 'wh-muted', style: { fontSize: '10.5px', lineHeight: 1.55 } }, acceptanceInfo.text),
              ]
            : h('div', { className: 'wh-muted', style: { fontSize: '10.5px', lineHeight: 1.55 } }, '尚未填写验收步骤。'),
        ),
        h('div', { className: 'wh-aside-card' },
          h('div', { className: 'wh-sec-head' },
            h('h3', { className: 'wh-sec-title' }, '关联记忆'),
            h('button', { type: 'button', className: 'wh-btn linklike wh-sec-link', onClick: () => openMemoryTab && openMemoryTab() }, '记忆页 ↗'),
          ),
          h('div', { className: 'wh-mem-group' }, '引用', h('span', { className: 'n' }, String(cited.length))),
          cited.length === 0
            ? h('div', { className: 'wh-muted', style: { fontSize: '11px', padding: '2px 0 4px' } }, '暂无引用记忆。派发时匹配到的项目记忆会列在这里。')
            : cited.map((entry) => renderMemEntry(entry, false)),
          h('div', { className: 'wh-mem-group amber' }, '产出 / 候选', h('span', { className: 'n' }, String(produced.length))),
          produced.length === 0
            ? h('div', { className: 'wh-muted', style: { fontSize: '11px', padding: '2px 0 4px' } }, '暂无产出记忆。提交结果或验收时生成的候选会列在这里。')
            : produced.map((entry) => renderMemEntry(entry, true)),
        ),
        h('div', { className: 'wh-aside-card' },
          h('h3', { className: 'wh-sec-title' }, '执行资源'),
          branch ? h(ArtRow, { label: '分支' }, h('code', {}, branch)) : null,
          task.worktree ? h(ArtRow, { label: 'Worktree' }, task.worktree.cleanedAt ? '已清理（' + fmtDateTime(task.worktree.cleanedAt) + '）' : h('code', { title: task.worktree.path || '' }, task.worktree.path || '已绑定')) : null,
          !task.worktree ? h(ArtRow, { label: '执行位置' }, '主工作区') : null,
          h(ArtRow, { label: '当前提交' }, currentResult ? fmtDateTime(currentResult.submittedAt || task.submittedAt) : '无'),
          h(ArtRow, { label: '执行会话' }, execSessionId ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openSession(execSessionId) }, '打开会话 ↗') : '—'),
          task.attachedToTaskId ? h(ArtRow, { label: '并入宿主' }, h(Chip, { tone: 'amber' }, task.attachedToTaskId + ' 的会话')) : null,
          task.sourceSessionId ? h(ArtRow, { label: '发起会话' }, h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openSession(task.sourceSessionId) }, (task.sourceLabel || ('会话 ' + shortId(task.sourceSessionId))) + ' ↗')) : null,
          task.sourceTurn ? h(ArtRow, { label: '来源轮次' }, '第 ' + task.sourceTurn + ' 轮') : null,
        ),
      );

      // footer action buttons
      const actions = [];
      const addAction = (label, handler, opts) => {
        const o = opts || {};
        actions.push(h('button', {
          key: label, type: 'button', id: label === '验收并归集' ? 'wh-task-accept-btn' : undefined,
          className: 'wh-btn sm ' + (o.primary ? 'primary ' : '') + (o.danger ? 'danger ' : ''),
          disabled: busy || !!o.disabled,
          title: o.title || undefined,
          onClick: handler,
        }, label));
      };
      if (task.archivedAt) {
        addAction('恢复任务', () => act('task.restore', { id: task.id }, '任务已恢复'), { primary: true });
      } else if (task.status === 'unclaimed') {
        addAction('指派给会话…', () => setDlg({ type: 'assign' }), { primary: true });
        addAction('加入会话队列…', () => setDlg({ type: 'assign', queue: true }));
        addAction('派给子代理…', () => setDlg({ type: 'dispatch-subagent' }));
        addAction('新建独立会话…', () => setDlg({ type: 'dispatch-session' }));
        addAction('并入活跃任务…', () => setDlg({ type: 'attach' }));
        addAction('标记失败', () => setDlg({ type: 'fail' }), { danger: true });
        addAction('取消', () => setDlg({ type: 'cancel' }), { danger: true });
      } else if (task.status === 'assigned') {
        addAction('更新下一步…', () => setDlg({ type: 'next-step' }));
        addAction('改派…', () => setDlg({ type: 'assign' }), { primary: true });
        addAction('加入会话队列…', () => setDlg({ type: 'assign', queue: true }));
        addAction('退回待认领', () => setDlg({ type: 'release' }));
        addAction('标记阻塞', () => setDlg({ type: 'block' }));
        addAction('标记失败', () => setDlg({ type: 'fail' }), { danger: true });
        addAction('取消', () => setDlg({ type: 'cancel' }), { danger: true });
      } else if (task.status === 'in_progress') {
        addAction(isDelegatedSubmissionCandidate(task) ? '提交人工验收…' : '提交结果…', () => setDlg({ type: 'submit' }), { primary: true });
        addAction('更新下一步…', () => setDlg({ type: 'next-step' }));
        if (canAdvance) addAction('完成节点「' + nextNode.name + '」', advanceNode, { title: '推进当前中间节点' });
        addAction('标记阻塞', () => setDlg({ type: 'block' }));
        addAction('改派…', () => setDlg({ type: 'assign' }));
        addAction('标记失败', () => setDlg({ type: 'fail' }), { danger: true });
        addAction('取消', () => setDlg({ type: 'cancel' }), { danger: true });
      } else if (task.status === 'blocked') {
        addAction('解除阻塞', () => act('task.unblock', { id: task.id }, '已解除阻塞'), { primary: true });
        addAction('更新下一步…', () => setDlg({ type: 'next-step' }));
        addAction('改派…', () => setDlg({ type: 'assign' }));
        addAction('标记失败', () => setDlg({ type: 'fail' }), { danger: true });
        addAction('取消', () => setDlg({ type: 'cancel' }), { danger: true });
      } else if (task.status === 'review') {
        if (!developmentAcceptanceBlocked(task)) addAction('验收并归集', () => setDlg({ type: 'accept', snapshot: captureAcceptanceSnapshot(task, workspaceId, asArray(state.tasks)) }), {
          primary: true, disabled: !currentResult || acceptanceConsensus?.state === 'unverifiable', title: acceptanceConsensus?.blocker,
        });
        addAction('撤回提交…', () => setDlg({ type: 'withdraw', ...observedSubmission(task, workspaceId) }));
        addAction('退回修改…', () => setDlg({ type: 'return', ...observedSubmission(task, workspaceId) }));
        addAction('取消', () => setDlg({ type: 'cancel' }), { danger: true });
      } else if (task.status === 'done') {
        addAction('报告回归…', () => setDlg({ type: 'regression' }));
        addAction('归档', () => setDlg({ type: 'archive' }), { primary: true });
        addAction('重新打开…', () => setDlg({ type: 'reopen' }));
        if (hasResources && !currentDelegatedReviewReceiptOf(task) && task.delegatedReview?.state !== 'covered') addAction('清理安全项', () => setDlg({ type: 'cleanup' }));
      } else if (task.status === 'failed') {
        addAction('重试', () => act('task.retry', { id: task.id }, '已重试任务'), { primary: true });
        addAction('改派…', () => setDlg({ type: 'assign' }));
        if (hasResources) addAction('清理安全项', () => setDlg({ type: 'cleanup' }));
        addAction('归档', () => setDlg({ type: 'archive' }));
        addAction('取消', () => setDlg({ type: 'cancel' }), { danger: true });
      } else if (task.status === 'cancelled') {
        addAction('重新打开…', () => setDlg({ type: 'reopen' }), { primary: true });
        addAction('归档', () => setDlg({ type: 'archive' }));
        if (hasResources) addAction('清理安全项', () => setDlg({ type: 'cleanup' }));
      }

      let dialog = null;
      const boundMutation = dlg && ['late-evidence', 'withdraw', 'return'].includes(dlg.type);
      if (dlg?.type === 'force-manual') {
        dialog = h(DelegatedForceManualDialog, { task, workspaceId, snapshot: dlg.snapshot, busy, onForceManual, onClose: closeDlg });
      } else if (boundMutation && !observedSubmissionMatches(task, workspaceId, dlg)) {
        dialog = h(StaleSubmissionDialog, { taskId: dlg.taskId, onClose: closeDlg });
      } else if (dlg && (!task.archivedAt || dlg.type === 'accept')) {
        if (dlg.type === 'edit') {
          dialog = h(TaskFormModal, { mode: 'edit', task, state, modules, act, onClose: closeDlg });
        } else if (dlg.type === 'regression') {
          dialog = h(RegressionModal, {
            source: task, act, onClose: closeDlg,
            onCreated: (res) => {
              const id = res && res.task && res.task.id;
              if (id && openTask) openTask(id);
            },
          });
        } else if (dlg.type === 'acceptance') {
          dialog = h(AcceptanceStepsModal, { task, act, onClose: closeDlg });
        } else if (dlg.type === 'late-evidence' && canSupplementEvidence) {
          dialog = h(ReasonDialog, {
            title: '补录验证证据 · ' + task.id,
            label: '补录内容',
            placeholder: '例如：提交后补跑某测试的命令、通过数与覆盖范围',
            required: true,
            confirmLabel: '保存补录',
            intro: '提交后补录会与“绑定当前提交”的验证证据分开显示，保留原提交时间，不改变人工验收步骤完成数。',
            onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.add_evidence', {
              id: dlg.taskId, content: v.reason, expected_submission_version: dlg.submissionVersion,
            }, '已补录验证证据')),
          });
        } else if (dlg.type === 'next-step') {
          dialog = h(NextStepDialog, { task, act, onClose: closeDlg });
        } else if (dlg.type === 'delivery') {
          dialog = h(DeliveryDialog, { task, act, onClose: closeDlg });
        } else if (dlg.type === 'new-draft' && consensusEditable) {
          dialog = h(ReasonDialog, {
            title: '发布新稿 · ' + task.id,
            label: '新稿名称',
            required: false,
            placeholder: '例如：合并稿 v2（留空则使用“第 N 稿”）',
            confirmLabel: '发布新稿',
            intro: '发布新稿会递增稿件版本；旧稿的同意或修改意见保留为历史，但不会继承到新稿，需要协作者重新复核。',
            onClose: closeDlg,
            onSubmit: async ({ reason }) => !!(await act('task.set_consensus', { id: task.id, required: true, new_draft: true, draft_label: reason || undefined }, '已发布新稿，旧稿同意不继承')),
          });
        } else if (dlg.type === 'assign') {
          dialog = h(AssignModal, { task, sessions, agentStatus, act, onClose: closeDlg, queueMode: !!dlg.queue });
        } else if (dlg.type === 'dispatch-session') {
          dialog = h(DispatchSessionModal, { task, act, onClose: closeDlg });
        } else if (dlg.type === 'dispatch-subagent') {
          dialog = h(DispatchSubagentModal, { task, sessions, agentStatus, act, onClose: closeDlg });
        } else if (dlg.type === 'attach') {
          dialog = h(AttachModal, { task, state, act, onClose: closeDlg });
        } else if (dlg.type === 'submit' && task.status === 'in_progress') {
          dialog = h(SubmitResultModal, { key: JSON.stringify([workspaceId, task.id]), task, workspaceId, act, onClose: closeDlg });
        } else if (dlg.type === 'accept') {
          dialog = h(TaskAcceptanceDialog, { task, workspaceId, snapshot: dlg.snapshot, busy, act, onClose: closeDlg, focusFallback: 'wh-task-delivery' });
        } else if (dlg.type === 'withdraw' && canReview) {
          dialog = h(ReasonDialog, {
            title: '撤回待验收提交 · ' + task.id,
            label: '撤回原因（可选）',
            required: false,
            placeholder: '例如：补充遗漏的回归测试后再提交',
            confirmLabel: '撤回提交',
            intro: '只有当前执行者或用户可以撤回。撤回后任务回到进行中，保留上一稿内容与提交历史，清空本次人工验收勾选；若任务要求双方确认，将自动发布新稿，旧稿同意不继承。',
            onClose: closeDlg,
            onSubmit: async ({ reason }) => !!(await act('task.withdraw_submission', {
              id: dlg.taskId, reason: reason || '', expected_submission_version: dlg.submissionVersion,
            }, '已撤回提交，任务回到进行中')),
          });
        } else if (dlg.type === 'return' && canReview) {
          dialog = h(ReasonDialog, {
            title: '退回修改 · ' + task.id, label: '退回原因', placeholder: '哪些地方需要修改？', confirmLabel: '退回修改',
            intro: '退回后任务回到「进行中」，保留上次提交并清空验收勾选；若需要双方确认，将另开新稿，旧稿同意不继承。', onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.return', {
              id: dlg.taskId, reason: v.reason, expected_submission_version: dlg.submissionVersion,
            }, '已退回修改')),
          });
        } else if (dlg.type === 'reopen') {
          dialog = h(ReasonDialog, {
            title: '重新打开任务 · ' + task.id, label: '重开原因', placeholder: '为什么需要重新打开？', confirmLabel: '重新打开',
            intro: task.status === 'cancelled' ? '重新打开后任务回到「待认领」池；验收步骤的已确认勾选将清空。' : '重新打开后任务回到「进行中」，并自动尝试恢复原执行会话与 worktree；恢复失败会提示新建；验收步骤的已确认勾选将清空。',
            onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.reopen', { id: task.id, reason: v.reason }, '任务已重新打开')),
          });
        } else if (dlg.type === 'decline-invite' && dlg.invite) {
          dialog = h(ReasonDialog, {
            title: '拒绝协同邀请 · ' + task.id, label: '拒绝原因', placeholder: '为什么暂不参与这次协同？', confirmLabel: '拒绝邀请', danger: true,
            intro: '拒绝后该会话不会成为协作者，仍看不到共享笔记和任务记忆正文；原因会记录在任务事件中。',
            onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.decline_invite', { task_id: task.id, invite_id: dlg.invite.id, session_id: dlg.invite.sessionId, reason: v.reason }, '已拒绝协同邀请')),
          });
        } else if (dlg.type === 'hide-note' && dlg.note) {
          dialog = h(ReasonDialog, {
            title: '共享笔记不共享 · ' + dlg.note.id, label: '不共享原因（可选）', required: false, placeholder: '例如：含临时信息 / 尚未核实', confirmLabel: '标记为不共享', danger: true,
            intro: '标记为不共享后，其他协作者和任务记忆都不会包含这条笔记；作者仍可在自己的简报里看到并获知原因。已提交任务的记忆会立即重新汇总。',
            onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.reject_note', { task_id: task.id, note_id: dlg.note.id, reason: v.reason || '共享审核：不共享' }, '已标记为不共享')),
          });
        } else if (dlg.type === 'cancel') {
          dialog = h(ReasonDialog, {
            title: '取消任务 · ' + task.id, label: '取消原因（可选）', required: false, placeholder: '可选：说明取消原因',
            confirmLabel: '确认取消任务', danger: true, checkboxLabel: '同时停止执行会话当前运行轮次（如适用）',
            intro: '取消后任务进入「已取消」，会话与 worktree 不会自动清理；被取消任务产出的候选记忆会标记「待复核」。',
            onClose: closeDlg,
            onSubmit: async (v) => {
              const payload = { id: task.id, confirm: true, stop_session: !!v.checked };
              if (v.reason) payload.reason = v.reason;
              return !!(await act('task.cancel', payload, '任务已取消'));
            },
          });
        } else if (dlg.type === 'fail') {
          dialog = h(ReasonDialog, {
            title: '标记失败 · ' + task.id, label: '失败原因', placeholder: '执行中遇到了什么问题？', confirmLabel: '标记失败', danger: true,
            intro: '只用于执行失败或中止；验收不通过请使用「退回修改」。失败后保留节点与已产出，可重试或重新派发。',
            onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.fail', { id: task.id, reason: v.reason }, '已标记失败')),
          });
        } else if (dlg.type === 'block') {
          dialog = h(ReasonDialog, {
            title: '标记阻塞 · ' + task.id, label: '阻塞原因', placeholder: '被什么阻塞了？', confirmLabel: '标记阻塞',
            intro: '阻塞原因与时间会记录到任务和收件箱；解除阻塞后回到阻塞前状态。', onClose: closeDlg,
            onSubmit: async (v) => !!(await act('task.block', { id: task.id, reason: v.reason }, '任务已标记阻塞')),
          });
        } else if (dlg.type === 'release') {
          dialog = h(ConfirmDialog, {
            title: '退回待认领 · ' + task.id, confirmLabel: '退回待认领', onClose: closeDlg,
            onConfirm: async () => !!(await act('task.release', { id: task.id }, '已退回待认领')),
          }, h('div', { className: 'wh-dialog-text' }, '任务「' + task.title + '」将回到共享认领池；原执行会话保留，但不再负责该任务。'));
        } else if (dlg.type === 'archive') {
          dialog = h(ConfirmDialog, {
            title: '归档任务 · ' + task.id, confirmLabel: '确认归档', danger: true, onClose: closeDlg,
            onConfirm: async () => !!(await act('task.archive', { id: task.id }, '任务已归档')),
          }, h('div', { className: 'wh-dialog-text' }, '归档后任务会从默认列表、看板与计数中隐藏；任务、结果与记忆都保留，可在「含归档」筛选中查看并恢复。'));
        } else if (dlg.type === 'cleanup') {
          dialog = h(ConfirmDialog, {
            title: '清理安全项 · ' + task.id, confirmLabel: '清理安全项', onClose: closeDlg,
            onConfirm: async () => !!(await act('task.cleanup', { id: task.id }, '已清理安全项')),
          },
            h('div', { className: 'wh-dialog-text' }, '将按规则检查并只清理安全项：'),
            h('ul', { className: 'wh-bullets' },
              h('li', {}, '已合并到基线且工作区干净的 worktree：移除目录，保留分支与提交；'),
              h('li', {}, '任务中心为该任务创建、且名下没有未关闭任务的独立会话：归档（不删除消息）；'),
              h('li', {}, '不满足条件的项保留，并在收件箱提示。'),
            ),
          );
        }
      }

      const flowNode = flowVisible ? h('div', {
        className: 'wh-flow-card' + (flow.stalled ? ' is-stalled' : ''),
        role: 'status',
        'aria-label': '推进状态',
      },
        h('div', { className: 'wh-flow-head' },
          h('span', { className: 'wh-flow-title' }, '下一步与推进状态'),
          taskFlowBadgeNode(flow),
          h('span', { className: 'wh-flow-note' }, flow.nextStep && flow.nextStep.source && flow.nextStep.source !== 'explicit'
            ? '由' + (TASK_FLOW_SOURCE_LABELS[flow.nextStep.source] || flow.nextStep.source) + '自动带出'
            : ''),
        ),
        h('div', { className: 'wh-flow-grid' },
          h('span', { className: 'wh-flow-k' }, '下一步'),
          h('span', { className: 'wh-flow-v' }, flow.nextStep && flow.nextStep.text ? flow.nextStep.text : (flow.stalled ? '未记录下一步' : '暂无')),
          h('span', { className: 'wh-flow-k' }, '由谁推进'),
          h('span', { className: 'wh-flow-v' }, flow.nextStep && flow.nextStep.owner ? flow.nextStep.owner : '未指定'),
          h('span', { className: 'wh-flow-k' }, '等待对象'),
          h('span', { className: 'wh-flow-v' }, taskFlowWaitingText(flow)),
          h('span', { className: 'wh-flow-k' }, '最近推进'),
          h('span', { className: 'wh-flow-v' }, taskFlowIdleText(flow)),
        ),
        flow.stalled ? h('div', { className: 'wh-flow-stall' },
          '可能停滞：' + asArray(flow.stalledReasons).map((r) => r && r.label).filter(Boolean).join('；') + '。请确认负责人、记录下一步，或改用等待/阻塞/提交；系统不会自动改派、唤醒或改变任务状态。') : null,
      ) : null;

      const root = h('div', { className: 'wh-detail' + (narrow ? ' is-narrow' : '') },
        h('div', { className: 'wh-detail-head' },
          h('div', { className: 'wh-detail-titlewrap' },
            h('div', { className: 'wh-crumbs' },
              h('span', {}, '任务中心'),
              h('span', { className: 'wh-sep' }, '/'),
              req ? h('span', {}, req.id + ' ' + req.title) : h('span', {}, '未关联需求'),
              h('span', { className: 'wh-sep' }, '/'),
              h('span', { style: { fontFamily: 'var(--wh-mono)' } }, task.id),
            ),
            h('div', { className: 'wh-d-title-row' },
              h('span', { className: 'wh-d-title' }, task.title),
              h(TaskStatusText, { task }),
              h('span', { className: 'wh-d-chips' },
                h(TypeTag, { type: task.type }),
                h(PriorityTag, { value: task.priority }),
                task.size ? h(Chip, { mono: true }, task.size) : null,
                task.moduleId ? h(ModuleTag, { id: task.moduleId, modules }) : null,
                req ? h(Chip, { tone: 'purple', onClick: () => openReq(req.id), title: '打开需求' }, '需求 ' + req.id) : h(Chip, {}, '未关联需求'),
                task.attachedToTaskId ? h(Chip, { tone: 'amber' }, '并入 ' + task.attachedToTaskId) : null,
                task.relatedTo ? h(Chip, { tone: 'amber', onClick: () => openTask && openTask(task.relatedTo), title: '打开原任务' }, '回归自 ' + task.relatedTo) : null,
                task.archivedAt ? h(Chip, { tone: 'amber' }, '已归档') : null,
              ),
            ),
          ),
          h('div', { className: 'wh-head-actions' },
            execSessionId ? h('button', { type: 'button', className: 'wh-btn sm', onClick: () => openSession(execSessionId) }, '打开执行会话 ↗') : null,
            h('button', { type: 'button', className: 'wh-btn sm', onClick: () => setDlg({ type: 'edit' }), disabled: busy || !!task.archivedAt }, '编辑'),
          ),
        ),
        h('div', { className: 'wh-banners' },
          task.archivedAt
            ? h('div', { className: 'wh-banner' },
                task.archivedWithRequirementId
                  ? '此任务随需求 ' + task.archivedWithRequirementId + ' 一并归档：恢复需求时会一并恢复；单独恢复本任务后不再随需求恢复。'
                  : '此任务已归档：恢复后才能继续操作；节点、结果与关联记忆仍然保留。')
            : null,
          task.attachedToTaskId ? h('div', { className: 'wh-banner info' }, '已并入 ' + task.attachedToTaskId + ' 的会话，复用其执行会话与 worktree，不新建会话或分支。') : null,
          task.relatedTo ? h('div', { className: 'wh-banner info' },
            '回归自 ',
            h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openTask && openTask(task.relatedTo) }, task.relatedTo + (relatedSource ? ' · ' + relatedSource.title : '')),
            '；原任务完整历史与结果保留，本任务为独立关联缺陷。',
          ) : null,
          relatedDefects.length > 0 ? h('div', { className: 'wh-banner info' },
            '关联的回归缺陷：',
            relatedDefects.map((d, i) => h(React.Fragment, { key: d.id },
              i > 0 ? '、' : '',
              h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openTask && openTask(d.id) }, d.id + ' ' + d.title + '（' + ((TASK_STATUS[d.status] || {}).label || d.status) + '）'),
            )),
          ) : null,
          task.status === 'blocked' && task.blocked ? h('div', { className: 'wh-banner warn' }, h('b', {}, '阻塞原因：'), task.blocked.reason || '未填写', h('span', { className: 'wh-muted' }, '（自 ' + fmtDateTime(task.blocked.since) + '）')) : null,
          task.status === 'failed' && task.failure ? h('div', { className: 'wh-banner red' }, h('b', {}, '失败原因：'), task.failure.reason || '未填写', h('span', { className: 'wh-muted' }, '（' + fmtDateTime(task.failure.at) + '）')) : null,
        ),
        h('div', { className: 'wh-meta-strip' },
          metaCell('执行者', (ex || task.attachedToTaskId)
            ? [
                h(Chip, { key: 'ex', tone: task.attachedToTaskId ? 'amber' : (ex && ex.kind === 'subagent' ? 'purple' : 'accent') }, execLabelOf(task)),
                ex && ex.kind === 'subagent' ? h('span', { key: 'k', className: 'wh-muted' }, '子代理 · 共享 checkout') : null,
                ex && ex.createdByHub ? h('span', { key: 'h', className: 'wh-muted' }, '任务专属') : null,
              ]
            : h('span', { className: 'wh-muted' }, '待认领，尚无执行者')),
          metaCell('会话状态', execSessionId ? (sessStatus ? h(SessionState, { status: sessStatus }) : '—') : h('span', { className: 'wh-muted' }, '—')),
          task.worktree
            ? metaCell('Worktree / 分支', [
                task.worktree.branch ? h('code', { key: 'b' }, task.worktree.branch) : null,
                task.worktree.path ? h('code', { key: 'p', title: task.worktree.path }, task.worktree.path) : null,
                task.worktree.cleanedAt ? h(Chip, { key: 'c', tone: 'amber' }, '已清理') : null,
              ])
            : metaCell('执行位置', h('span', { className: 'wh-muted' }, '主工作区')),
          metaCell('需求', req ? h(Chip, { tone: 'purple', onClick: () => openReq(req.id), title: '打开需求' }, req.id + ' · ' + req.title) : h('span', { className: 'wh-muted' }, '未关联需求')),
        ),
        flowNode,
        collabSummaryNode,
        h('div', { className: 'wh-node-track' },
          h('div', { className: 'wh-nt-label' }, h('div', { className: 'wh-nt-l' }, '处理节点'), h('div', { className: 'wh-nt-c' }, doneNodeCount + ' / ' + nodes.length)),
          nodes.map((n, i) => h(React.Fragment, { key: n.key || i },
            i > 0 ? h('span', { className: 'wh-node-sep' }) : null,
            h('div', { className: 'wh-node ' + (n.status === 'done' ? 'done' : n.status === 'active' ? 'active' : 'pending'), title: n.note || '' },
              h('span', { className: 'wh-node-dot' }, n.status === 'done' ? '✓' : String(i + 1)),
              h('span', { className: 'wh-node-name' }, n.name),
              h('span', { className: 'wh-node-time', title: fullTimeAttr(n.completedAt || n.startedAt) }, n.status === 'done' ? (n.completedAt ? fmtClock(n.completedAt) : '已完成') : n.status === 'active' ? (n.startedAt ? fmtClock(n.startedAt) + ' 开始' : '进行中') : '待处理'),
            ),
          )),
        ),
        h('div', { className: 'wh-detail-cols' },
          h('div', { className: 'wh-detail-main' }, sections),
          aside,
        ),
        !task.archivedAt && task.status === 'unclaimed' && !task.attachedToTaskId
          ? (() => {
              const advice = routingSuggestions(task, state);
              return h('div', { className: 'wh-route-box' },
                h('div', { className: 'wh-route-head' }, '路由建议', h('span', { className: 'hint' }, '仅供参考，可手动选择任一方式；不会自动派发')),
                advice.slice(0, 3).map((item, i) => h('div', { key: item.kind, className: 'wh-route-item' + (i === 0 ? ' best' : '') },
                  h('span', { className: 'rec', 'aria-hidden': true }),
                  h('span', { className: 'kind' }, item.label),
                  i === 0 ? h('span', { className: 'tag-best' }, '建议') : null,
                  h('span', { className: 'why' }, item.reason),
                )),
              );
            })()
          : null,
        h('div', { className: 'wh-detail-foot' },
          h('div', { className: 'wh-foot-hint' }, task.archivedAt ? '已归档任务只读；恢复后可继续流转。'
            : DELEGATED_PENDING_STATES.has(delegatedStatus?.state) ? '独立评审与用户验收是不同流程。你也可以亲自验收。'
              : (TASK_HINTS[task.status] || '')),
          h('div', { className: 'wh-foot-actions' }, actions),
        ),
      );
      return h(React.Fragment, null, root, dialog);
    }

    // ------------------------------------------------------------------
    // Tasks view (tree / board)
    // ------------------------------------------------------------------
    function taskCountsSummary(tasks) {
      const counts = {};
      for (const t of tasks) counts[t.status] = (counts[t.status] || 0) + 1;
      const order = ['in_progress', 'review', 'unclaimed', 'assigned', 'blocked', 'failed', 'done', 'cancelled'];
      const labels = { in_progress: '进行中', review: '待验收', unclaimed: '待认领', assigned: '待接取', blocked: '阻塞', failed: '失败', done: '已完成', cancelled: '已取消' };
      return order.filter((s) => counts[s]).map((s) => counts[s] + ' ' + labels[s]).join(' / ');
    }
    function canBulkArchiveTask(task) {
      return !!task && !task.archivedAt && ['done', 'cancelled', 'failed'].includes(task.status);
    }
    function canBulkRestoreTask(task) {
      return !!task && !!task.archivedAt;
    }
    function segClassOf(status) {
      if (status === 'in_progress' || status === 'assigned') return 'run';
      if (status === 'review') return 'review';
      if (status === 'done') return 'done';
      return 'muted';
    }
    function execCategoryOf(task) {
      if (task.attachedToTaskId) return 'attached';
      if (!task.executor) return 'none';
      if (task.executor.kind === 'subagent') return 'subagent';
      return 'session';
    }

    function TasksView(props) {
      const { workspaceId, state, modules, sessions, agentStatus, moduleFilter, query, selectedTaskId, onSelectTask, act, busy, openReq, openMemory, openMemoryTab, openSession, clearQuery, focusRequest, onForceManual } = props;
      const [taskView, setTaskView] = React.useState('tree');
      const [statusFilter, setStatusFilter] = React.useState('all');
      const [typeFilter, setTypeFilter] = React.useState('all');
      const [priorityFilter, setPriorityFilter] = React.useState('all');
      const [execFilter, setExecFilter] = React.useState('all');
      const [showArchived, setShowArchived] = React.useState(false);
      const [bulkMode, setBulkMode] = React.useState(false);
      const [selectedIds, setSelectedIds] = React.useState({});
      const [bulkDialog, setBulkDialog] = React.useState(null);
      const [collapsedGroups, setCollapsedGroups] = React.useState({});
      const tasks = asArray(state && state.tasks);
      const idx = indexState(state);
      const q = String(query || '').trim().toLowerCase();
      const moduleName = (id) => {
        const m = asArray(modules).find((x) => x.id === id);
        return m ? m.name : '';
      };
      const matchesQuery = (t) => {
        if (!q) return true;
        const req = t.requirementId ? idx.reqMap.get(t.requirementId) : null;
        const next = t.progress && t.progress.nextStep ? (t.progress.nextStep.text || '') + ' ' + (t.progress.nextStep.owner || '') : '';
        const hay = [t.id, t.title, t.description, t.acceptance, tagsToText(t.tags), (TASK_TYPES[t.type] || {}).label, moduleName(t.moduleId), req ? req.id + ' ' + req.title : '', next].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      };
      const baseFiltered = tasks.filter((t) => {
        if (!showArchived && t.archivedAt) return false;
        if (moduleFilter && moduleFilter !== 'all' && t.moduleId !== moduleFilter) return false;
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (execFilter !== 'all' && execCategoryOf(t) !== execFilter) return false;
        if (!matchesQuery(t)) return false;
        return true;
      });
      const statusCounts = { all: baseFiltered.length };
      for (const s of TASK_STATUS_ORDER) statusCounts[s] = baseFiltered.filter((t) => t.status === s).length;
      const visible = statusFilter === 'all' ? baseFiltered : baseFiltered.filter((t) => t.status === statusFilter);
      const statusRank = (s) => { const i = TASK_STATUS_ORDER.indexOf(s); return i < 0 ? 99 : i; };
      const sortTasks = (arr) => arr.slice().sort((a, b) => statusRank(a.status) - statusRank(b.status) || byUpdatedDesc(a, b));
      const groups = [];
      for (const req of idx.reqs) {
        const items = visible.filter((t) => t.requirementId && idx.reqMap.get(t.requirementId) && t.requirementId === req.id);
        if (items.length) groups.push({ key: req.id, req, tasks: sortTasks(items) });
      }
      const noReqTasks = sortTasks(visible.filter((t) => !t.requirementId || !idx.reqMap.get(t.requirementId)));
      const selectedTask = selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) || null : null;
      const visibleKey = visible.map((t) => t.id).join('|');
      const bulkKey = visible.map((t) => t.id + ':' + t.status + ':' + (t.archivedAt ? '1' : '0')).join('|');
      const selectableVisible = visible.filter((t) => canBulkArchiveTask(t) || canBulkRestoreTask(t));
      const selectedVisible = visible.filter((t) => selectedIds[t.id]);
      const selectedToArchive = selectedVisible.filter(canBulkArchiveTask);
      const selectedToRestore = selectedVisible.filter(canBulkRestoreTask);
      const toggleSelected = (id) => setSelectedIds((prev) => {
        const next = Object.assign({}, prev);
        if (next[id]) delete next[id]; else next[id] = true;
        return next;
      });

      React.useEffect(() => {
        if (!bulkMode) {
          setSelectedIds((prev) => (Object.keys(prev).length > 0 ? {} : prev));
          return;
        }
        setSelectedIds((prev) => {
          const next = {};
          for (const t of visible) {
            if (prev[t.id] && (canBulkArchiveTask(t) || canBulkRestoreTask(t))) next[t.id] = true;
          }
          return Object.keys(next).length === Object.keys(prev).length ? prev : next;
        });
      }, [bulkMode, bulkKey]);

      React.useEffect(() => {
        if (!selectedTaskId) {
          if (visible.length > 0) onSelectTask(visible[0].id);
        } else if (!tasks.some((t) => t.id === selectedTaskId)) {
          onSelectTask(visible.length > 0 ? visible[0].id : null);
        }
      }, [selectedTaskId, visibleKey, tasks.length]);

      const hasFilters = statusFilter !== 'all' || typeFilter !== 'all' || priorityFilter !== 'all' || execFilter !== 'all' || showArchived || !!q;
      const clearFilters = () => {
        setStatusFilter('all');
        setTypeFilter('all');
        setPriorityFilter('all');
        setExecFilter('all');
        setShowArchived(false);
        if (q && clearQuery) clearQuery();
      };
      const toggleGroup = (key) => setCollapsedGroups((prev) => { const next = Object.assign({}, prev); if (next[key]) delete next[key]; else next[key] = true; return next; });

      const renderTaskRow = (t) => {
        const ex = t.executor || null;
        const sessStatus = ex && ex.sessionId ? sessionStatusOf(sessions, agentStatus, ex.sessionId) : null;
        const ss = sessStatus ? SESSION_STATUS[sessStatus] : null;
        const branch = t.worktree && t.worktree.branch;
        const execTone = t.attachedToTaskId ? 'amber' : (ex && ex.kind === 'subagent' ? 'purple' : 'accent');
        const accSteps = acceptanceStepsOf(t);
        const accDone = accSteps.filter((s) => s.done).length;
        const flowInfo = taskFlowInfo(t);
        const showFlow = !!flowInfo && taskFlowActiveForHint(t);
        const selectControl = bulkMode
          ? ((canBulkArchiveTask(t) || canBulkRestoreTask(t))
              ? h('input', {
                  type: 'checkbox', className: 'wh-bulk-check', checked: !!selectedIds[t.id],
                  'aria-label': '选择任务 ' + t.id + ' ' + t.title + ' 用于批量操作',
                  onClick: (e) => e.stopPropagation(),
                  onChange: (e) => { e.stopPropagation(); toggleSelected(t.id); },
                  onKeyDown: (e) => e.stopPropagation(),
                })
              : h('span', { className: 'wh-bulk-pad', 'aria-hidden': true }))
          : null;
        return h('div', {
          key: t.id,
          className: 'wh-trow child' + (selectedTaskId === t.id ? ' selected' : '') + (t.archivedAt ? ' archived' : '') + (t.status === 'unclaimed' && !t.archivedAt ? ' unclaimed' : ''),
          role: 'button', tabIndex: 0, 'aria-pressed': selectedTaskId === t.id,
          onClick: () => onSelectTask(t.id), onKeyDown: onEnterKey(() => onSelectTask(t.id)),
        },
          h('div', { className: 'wh-trow-l1' },
            selectControl,
            h('span', { className: 'wh-t-id' }, t.id),
            t.status === 'unclaimed' && !t.archivedAt ? h('span', { className: 'wh-claim-pill' }, '待认领') : null,
            h('span', { className: 'wh-t-title', title: t.title }, t.title),
            t.archivedAt ? h('span', { className: 'wh-status is-muted' }, '已归档') : null,
            h(TaskStatusText, { task: t }),
          ),
          h('div', { className: 'wh-trow-l2' },
            h(TypeTag, { type: t.type }),
            (ex || t.attachedToTaskId) ? h('span', { className: 'wh-chip ' + execTone }, execLabelOf(t)) : h('span', { className: 'wh-chip amber' }, '开放认领'),
            ss ? h('span', { className: 'wh-trow-sess' }, h(Dot, { tone: ss.dot }), ss.short) : null,
            branch ? h('span', { className: 'wh-chip mono', title: '分支 ' + branch }, branch) : null,
            t.priority === 'P0' || t.priority === 'P1' ? h(PriorityTag, { value: t.priority }) : null,
            accSteps.length ? h('span', { className: 'wh-acc-mini' + (accDone === accSteps.length ? ' ok' : ''), title: '验收步骤 ' + accDone + ' / ' + accSteps.length + ' 已确认' }, h('span', {}, '验收 '), h('b', {}, accDone + '/' + accSteps.length)) : null,
            h('span', { className: 'wh-trow-time' }, fmtDateTime(t.updatedAt)),
          ),
          h(DelegatedReviewDetails, { task: t }),
          showFlow ? h('div', {
            className: 'wh-trow-l3' + (flowInfo.stalled ? ' stalled' : ''),
            title: '下一步：' + taskFlowNextText(flowInfo) + ' · 最近推进：' + taskFlowIdleText(flowInfo),
          },
            taskFlowBadgeNode(flowInfo),
            h('span', { className: 'wh-flow-step' }, '下一步：' + taskFlowNextText(flowInfo)),
            flowInfo.nextStep && flowInfo.nextStep.owner ? h('span', { className: 'wh-flow-meta' }, '· ' + flowInfo.nextStep.owner) : null,
            h('span', { className: 'wh-flow-meta', style: { marginLeft: 'auto' } }, taskFlowIdleText(flowInfo)),
          ) : null,
        );
      };

      const renderGroup = (g) => {
        const collapsed = !!collapsedGroups[g.key];
        const modIds = [];
        for (const t of g.tasks) if (t.moduleId && modIds.indexOf(t.moduleId) < 0) modIds.push(t.moduleId);
        return h(React.Fragment, { key: g.key },
          h('div', {
            className: 'wh-req-group', role: 'button', tabIndex: 0, 'aria-expanded': !collapsed,
            title: collapsed ? '展开该需求下的任务' : '收起该需求下的任务',
            onClick: () => toggleGroup(g.key), onKeyDown: onEnterKey(() => toggleGroup(g.key)),
          },
            h('div', { className: 'wh-req-top' },
              h('span', { className: 'wh-caret' }, collapsed ? '▸' : '▾'),
              h('span', { className: 'wh-req-id' }, g.req.id),
              h('span', { className: 'wh-req-title' }, g.req.title),
              g.req.archivedAt ? h(Chip, { tone: 'amber' }, '已归档') : null,
              h(StatusText, { map: REQ_STATUS, value: g.req.status }),
            ),
            h('div', { className: 'wh-req-meta' },
              h('span', {}, g.tasks.length + ' 个任务'),
              h('span', {}, '· ' + taskCountsSummary(g.tasks)),
              modIds.slice(0, 4).map((id) => h(ModuleTag, { key: id, id, modules })),
              h('span', { className: 'wh-req-segs', title: '任务状态分布' }, g.tasks.slice(0, 12).map((t) => h('i', { key: t.id, className: segClassOf(t.status) }))),
            ),
          ),
          collapsed ? null : g.tasks.map(renderTaskRow),
        );
      };

      const noneCollapsed = !!collapsedGroups.__none__;
      const renderNoReq = () => {
        if (noReqTasks.length === 0) return null;
        return h(React.Fragment, { key: '__none__' },
          h('div', { className: 'wh-group-sep', role: 'button', tabIndex: 0, 'aria-expanded': !noneCollapsed, onClick: () => toggleGroup('__none__'), onKeyDown: onEnterKey(() => toggleGroup('__none__')) },
            h('span', { className: 'wh-caret' }, noneCollapsed ? '▸' : '▾'),
            h('span', {}, '未关联需求'),
            h('span', { style: { fontFamily: 'var(--wh-mono)' } }, String(noReqTasks.length)),
            h('span', { className: 'wh-group-line' }),
          ),
          noneCollapsed ? null : noReqTasks.map(renderTaskRow),
        );
      };

      const paneHead = h('div', { className: 'wh-pane-head' },
        h('span', { className: 'wh-pane-title' }, '任务'),
        h('span', { className: 'wh-pane-count' }, String(visible.length) + ' 个'),
        h('div', { className: 'wh-seg', role: 'tablist', 'aria-label': '任务视图' },
          [['tree', '树'], ['board', '看板']].map(([k, label]) => h('button', { key: k, type: 'button', role: 'tab', 'aria-selected': taskView === k, className: taskView === k ? 'on' : '', onClick: () => setTaskView(k) }, label)),
        ),
      );
      const quickChips = h('div', { className: 'wh-filters' },
        [['all', '全部'], ['unclaimed', '待认领'], ['in_progress', '进行中'], ['review', '待验收'], ['done', '已完成']].map(([k, label]) => h('button', {
          key: k, type: 'button', className: 'wh-filter-chip' + (statusFilter === k ? ' on' : ''), 'aria-pressed': statusFilter === k,
          onClick: () => setStatusFilter(k),
        }, label, h('span', { className: 'n' }, String(statusCounts[k] || 0)))),
      );
      const restStatuses = ['assigned', 'blocked', 'failed', 'cancelled'];
      const filterRow = h('div', { className: 'wh-filter-row' },
        h('select', { className: 'wh-fselect', value: typeFilter, title: '类型筛选', 'aria-label': '按类型筛选', onChange: (e) => setTypeFilter(e.target.value) },
          h('option', { value: 'all' }, '全部类型'),
          TASK_TYPE_KEYS.map((k) => h('option', { key: k, value: k }, TASK_TYPES[k].label)),
        ),
        h('select', { className: 'wh-fselect', value: priorityFilter, title: '优先级筛选', 'aria-label': '按优先级筛选', onChange: (e) => setPriorityFilter(e.target.value) },
          h('option', { value: 'all' }, '全部优先级'),
          ['P0', 'P1', 'P2', 'P3'].map((p) => h('option', { key: p, value: p }, p)),
        ),
        h('select', { className: 'wh-fselect', value: execFilter, title: '执行者筛选', 'aria-label': '按执行者筛选', onChange: (e) => setExecFilter(e.target.value) },
          h('option', { value: 'all' }, '全部执行者'),
          h('option', { value: 'none' }, '待认领'),
          h('option', { value: 'session' }, '独立会话'),
          h('option', { value: 'subagent' }, '子代理'),
          h('option', { value: 'attached' }, '并入任务'),
        ),
        h('select', { className: 'wh-fselect', value: restStatuses.indexOf(statusFilter) >= 0 ? statusFilter : '', title: '更多状态', 'aria-label': '更多状态筛选', onChange: (e) => setStatusFilter(e.target.value || 'all') },
          h('option', { value: '' }, '更多状态'),
          restStatuses.map((s) => h('option', { key: s, value: s }, TASK_STATUS[s].label)),
        ),
        h('label', { className: 'wh-checkline', style: { fontSize: '10.5px', color: 'var(--wh-text2)', marginLeft: '2px' } },
          h('input', { type: 'checkbox', checked: showArchived, onChange: (e) => setShowArchived(e.target.checked) }),
          h('span', {}, '含归档'),
        ),
        h('button', {
          type: 'button', className: 'wh-btn xs' + (bulkMode ? ' primary' : ''), style: { marginLeft: 'auto' },
          title: '批量归档或恢复当前筛选下的任务', onClick: () => { setBulkDialog(null); setBulkMode((v) => !v); },
        }, bulkMode ? '退出批量' : '批量操作'),
      );

      const archiveEligibleCount = visible.filter(canBulkArchiveTask).length;
      const restoreEligibleCount = visible.filter(canBulkRestoreTask).length;
      const bulkBar = bulkMode
        ? h('div', { className: 'wh-bulk-bar' },
            h('span', { className: 'wh-bulk-count' },
              '批量操作：可归档 ' + archiveEligibleCount + ' · 可恢复 ' + restoreEligibleCount + ' · 已选 ' + selectedVisible.length),
            h('button', {
              type: 'button', className: 'wh-btn xs', disabled: selectableVisible.length === 0,
              onClick: () => {
                const next = {};
                for (const t of selectableVisible) next[t.id] = true;
                setSelectedIds(next);
              },
            }, '全选可操作'),
            h('button', {
              type: 'button', className: 'wh-btn xs ghost', disabled: selectedVisible.length === 0,
              onClick: () => setSelectedIds({}),
            }, '清空'),
            h('button', {
              type: 'button', className: 'wh-btn xs danger', disabled: busy || selectedToArchive.length === 0,
              title: '只归档已经结束的任务', onClick: () => setBulkDialog({ type: 'archive' }),
            }, '归档所选（' + selectedToArchive.length + '）'),
            h('button', {
              type: 'button', className: 'wh-btn xs', disabled: busy || selectedToRestore.length === 0,
              title: '恢复已归档的任务', onClick: () => setBulkDialog({ type: 'restore' }),
            }, '恢复所选（' + selectedToRestore.length + '）'),
          )
        : null;

      const detailProps = {
        task: selectedTask, workspaceId, state, modules, sessions, agentStatus, act, busy,
        openReq, openMemory, openMemoryTab, openSession, openTask: onSelectTask,
        focusRequest, onForceManual,
      };

      let bulkDialogNode = null;
      if (bulkDialog) {
        const isArchive = bulkDialog.type === 'archive';
        const targets = isArchive ? selectedToArchive : selectedToRestore;
        const ids = targets.map((t) => t.id);
        const shown = targets.slice(0, 12);
        bulkDialogNode = h(ConfirmDialog, {
          title: (isArchive ? '批量归档任务 · ' : '批量恢复任务 · ') + targets.length + ' 个',
          confirmLabel: isArchive ? '确认归档' : '确认恢复',
          danger: isArchive,
          onClose: () => setBulkDialog(null),
          onConfirm: async () => {
            if (ids.length === 0) return false;
            const res = await act(
              isArchive ? 'task.archive_many' : 'task.restore_many',
              { ids },
              isArchive ? '已批量归档 ' + ids.length + ' 个任务' : '已批量恢复 ' + ids.length + ' 个任务',
            );
            if (res) {
              setBulkMode(false);
              setSelectedIds({});
              setBulkDialog(null);
              return true;
            }
            return false;
          },
        },
          h('div', { className: 'wh-dialog-text' },
            isArchive
              ? '以下已结束的任务会一起归档；归档后从默认列表、看板和计数中隐藏，可在「含归档」下找回。'
              : '以下已归档任务会一起恢复到默认列表；随需求归档的任务会解除随需求恢复的联动。',
          ),
          h('ul', { className: 'wh-bullets' },
            shown.map((t) => h('li', { key: t.id }, t.id + ' · ' + t.title + '（' + ((TASK_STATUS[t.status] || {}).label || t.status) + (t.archivedAt ? ' · 已归档' : '') + '）')),
            targets.length > shown.length ? h('li', {}, '… 还有 ' + (targets.length - shown.length) + ' 个') : null,
          ),
        );
      }

      if (taskView === 'board') {
        const extraCols = ['failed', 'cancelled'].filter((s) => visible.some((t) => t.status === s));
        const cols = BOARD_COLUMNS.concat(extraCols);
        const renderCard = (t) => {
          const ex = t.executor || null;
          const branch = t.worktree && t.worktree.branch;
          const flowInfo = taskFlowInfo(t);
          const showFlow = !!flowInfo && taskFlowActiveForHint(t);
          const execTone = t.attachedToTaskId ? 'amber' : (ex && ex.kind === 'subagent' ? 'purple' : 'accent');
          const selectControl = bulkMode
            ? ((canBulkArchiveTask(t) || canBulkRestoreTask(t))
                ? h('input', {
                    type: 'checkbox', className: 'wh-bulk-check', checked: !!selectedIds[t.id],
                    'aria-label': '选择任务 ' + t.id + ' ' + t.title + ' 用于批量操作',
                    onClick: (e) => e.stopPropagation(),
                    onChange: (e) => { e.stopPropagation(); toggleSelected(t.id); },
                    onKeyDown: (e) => e.stopPropagation(),
                  })
                : h('span', { className: 'wh-bulk-pad', 'aria-hidden': true }))
            : null;
          return h('div', {
            key: t.id, role: 'button', tabIndex: 0, 'aria-pressed': selectedTaskId === t.id,
            className: 'wh-bcard' + (selectedTaskId === t.id ? ' selected' : '') + (t.status === 'unclaimed' ? ' unclaimed' : '') + (t.archivedAt ? ' archived' : ''),
            onClick: () => onSelectTask(t.id), onKeyDown: onEnterKey(() => onSelectTask(t.id)),
          },
            h('div', { className: 'wh-bcard-top' },
              selectControl,
              h(TypeTag, { type: t.type }),
              h('span', { className: 'wh-t-id' }, t.id),
              t.archivedAt ? h('span', { className: 'wh-status is-muted' }, '已归档') : null,
              h(TaskStatusText, { task: t }),
            ),
            h('div', { className: 'wh-bcard-title' }, t.title),
            h(DelegatedReviewDetails, { task: t }),
            h('div', { className: 'wh-bcard-meta' },
              h(PriorityTag, { value: t.priority }),
              t.moduleId ? h(ModuleTag, { id: t.moduleId, modules }) : null,
              h('span', {}, t.requirementId || '未关联需求'),
            ),
            h('div', { className: 'wh-bcard-meta' },
              (ex || t.attachedToTaskId) ? h('span', { className: 'wh-chip ' + execTone }, execLabelOf(t)) : h('span', { className: 'wh-chip amber' }, '开放认领'),
              branch ? h('span', { className: 'wh-chip mono' }, branch) : null,
              t.status === 'review' || t.status === 'blocked' ? h('span', { style: { marginLeft: 'auto' } }, fmtDateTime(t.updatedAt)) : null,
            ),
            showFlow ? h('div', {
              className: 'wh-bcard-flow',
              title: '下一步：' + taskFlowNextText(flowInfo) + ' · 最近推进：' + taskFlowIdleText(flowInfo),
            },
              taskFlowBadgeNode(flowInfo),
              h('span', { className: 'wh-flow-step' }, taskFlowNextText(flowInfo)),
            ) : null,
          );
        };
        return h(React.Fragment, null,
          h('div', { className: 'wh-body' },
            h('div', { className: 'wh-board-main' },
              paneHead,
              quickChips,
              filterRow,
              bulkBar,
              visible.length === 0
                ? h('div', { className: 'wh-inline-note' },
                    h('span', { className: 'wh-inline-note-main' }, hasFilters ? '没有符合当前筛选条件的任务。' : '还没有任务。可在右上角「＋ 新建任务」，或在会话中让 Agent 拆任务。'),
                    hasFilters ? h('button', { type: 'button', className: 'wh-btn xs', onClick: clearFilters }, '清除筛选') : null,
                  )
                : null,
              h('div', { className: 'wh-board-wrap' },
                h('div', { className: 'wh-board' },
                  cols.map((colKey) => {
                    const cs = TASK_STATUS[colKey];
                    const items = visible.filter((t) => t.status === colKey).slice().sort(byUpdatedDesc);
                    return h('div', { key: colKey, className: 'wh-board-col' },
                      h('div', { className: 'wh-board-col-head' }, h(Dot, { tone: cs.dot }), h('span', { className: 'wh-board-col-title' }, cs.label), h('span', { className: 'wh-board-col-count' }, String(items.length))),
                      h('div', { className: 'wh-board-cards' }, items.length === 0 ? h('div', { className: 'wh-board-empty' }, '暂无任务') : items.map(renderCard)),
                    );
                  }),
                ),
                h(TaskDetail, Object.assign({}, detailProps, { narrow: true })),
              ),
            ),
          ),
          bulkDialogNode,
        );
      }

      return h(React.Fragment, null,
        h('div', { className: 'wh-body' },
        h('section', { className: 'wh-list-pane' },
          paneHead,
          quickChips,
          filterRow,
          bulkBar,
          h('div', { className: 'wh-scroll' },
            visible.length === 0
              ? h(Empty, {
                  title: hasFilters ? '没有符合条件的任务' : '还没有任务',
                  hint: hasFilters ? '调整筛选条件，或清除筛选查看全部任务。' : '点击右上角「＋ 新建任务」，或在会话里对 Agent 说「把这件事拆成任务」。',
                  children: hasFilters ? h('div', { className: 'wh-empty-actions' }, h('button', { type: 'button', className: 'wh-btn sm', onClick: clearFilters }, '清除筛选')) : null,
                })
              : h(React.Fragment, null, groups.map(renderGroup), renderNoReq()),
          ),
          h('div', { className: 'wh-list-foot' },
            h('div', { className: 'wh-list-hint', style: { margin: 0 } },
              h('b', {}, '任务按需求分组'), '；未挂需求的任务在「未关联需求」。在任意会话里说「把这件事拆成任务」，也会自动建单并给路由建议：独立会话 + worktree、子代理、并入已有任务，或放进待认领池。',
            ),
          ),
        ),
        h(TaskDetail, detailProps),
        ),
        bulkDialogNode,
      );
    }

    // ------------------------------------------------------------------
    // Requirement detail + requirements view
    // ------------------------------------------------------------------
    function RequirementDetail(props) {
      const { req, state, modules, sessions, agentStatus, act, busy, openTask, openReq, openMemory, openMemoryTab, openSession, onEdit, onLink, onPlan } = props;
      const [dlg, setDlg] = React.useState(null);
      const [subView, setSubView] = React.useState('overview');
      const [accTaskId, setAccTaskId] = React.useState(null);
      const [guideDraft, setGuideDraft] = React.useState(req && typeof req.acceptanceGuide === 'string' ? req.acceptanceGuide : '');
      const reqId = req ? req.id : null;
      React.useEffect(() => {
        setDlg(null);
        setSubView('overview');
        setAccTaskId(null);
      }, [reqId]);
      React.useEffect(() => {
        setGuideDraft(req && typeof req.acceptanceGuide === 'string' ? req.acceptanceGuide : '');
      }, [reqId, req && req.acceptanceGuide]);
      if (!req) {
        return h('div', { className: 'wh-detail' },
          h(Empty, { title: '选择需求查看详情', hint: '在左侧选择一个需求，查看目标、验收标准、任务进度与关联记忆。' }),
        );
      }
      const idx = indexState(state);
      const coordinatorId = req.coordinatorSessionId || req.sourceSessionId || null;
      const coordinatorLabel = req.coordinatorLabel || (coordinatorId === req.sourceSessionId ? req.sourceLabel : null) || (coordinatorId ? '会话 ' + shortId(coordinatorId) : '');
      const coordinatorChoices = asArray(sessions).filter((session) => session && session.id && !session.archivedAt).slice();
      if (coordinatorId && !coordinatorChoices.some((session) => session.id === coordinatorId)) {
        coordinatorChoices.unshift({ id: coordinatorId, title: coordinatorLabel });
      }
      const archived = !!req.archivedAt;
      const allTasks = idx.tasks.filter((t) => t.requirementId === req.id);
      const reqTasks = archived ? allTasks : allTasks.filter((t) => !t.archivedAt);
      const doneTasks = reqTasks.filter((t) => t.status === 'done');
      const cancelledTasks = reqTasks.filter((t) => t.status === 'cancelled');
      const unfinished = reqTasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
      const allClosed = unfinished.length === 0;
      const archiveBlocking = archived ? [] : (req.status === 'done'
        ? reqTasks.filter((t) => t.status !== 'done')
        : (req.status === 'cancelled' ? reqTasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled') : []));
      const archiveBlocked = archiveBlocking.length > 0;
      const archiveBlockedText = archiveBlocking
        .map((t) => t.id + ' ' + ((TASK_STATUS[t.status] || {}).label || t.status))
        .join('、');
      const canPlan = !archived && (req.status === 'confirmed' || req.status === 'active');
      const closeDlg = () => setDlg(null);
      const modIds = [];
      if (req.moduleId && modIds.indexOf(req.moduleId) < 0) modIds.push(req.moduleId);
      for (const t of reqTasks) if (t.moduleId && modIds.indexOf(t.moduleId) < 0) modIds.push(t.moduleId);

      // aggregated memories from tasks' memoryRefs (+ requirement-level summary candidate)
      const citedIds = [];
      const producedIds = [];
      const citedByTask = {};
      for (const t of allTasks) {
        for (const id of asArray(t.memoryRefs && t.memoryRefs.cited)) {
          if (citedIds.indexOf(id) < 0) citedIds.push(id);
          if (!citedByTask[id]) citedByTask[id] = [];
          citedByTask[id].push(t.id);
        }
        for (const id of asArray(t.memoryRefs && t.memoryRefs.produced)) {
          if (producedIds.indexOf(id) < 0) producedIds.push(id);
        }
      }
      for (const m of idx.mems) {
        if (m.sourceRequirementId === req.id && producedIds.indexOf(m.id) < 0) producedIds.push(m.id);
      }
      const renderAggMem = (id, isProduced) => {
        const m = idx.memMap.get(id) || null;
        const candidate = isProduced && (!m || m.status === 'candidate');
        const kindLabel = m ? (MEM_KINDS[m.kind] || m.kind) : '记忆';
        return h('div', { key: (isProduced ? 'p:' : 'c:') + id, className: 'wh-mem-item' + (isProduced ? ' produced' : '') },
          h('div', { className: 'wh-mem-src', style: { marginTop: 0, marginBottom: '2px' } },
            h(Chip, { tone: candidate ? 'amber' : (m && m.kind === 'decision' ? 'accent' : m && m.kind === 'architecture' ? 'purple' : m && m.kind === 'pitfall' ? 'red' : undefined) }, candidate ? '候选 · ' + kindLabel : kindLabel),
            m ? h(StatusText, { map: MEM_STATUS, value: m.status }) : null,
            h('span', { style: { marginLeft: 'auto', fontFamily: 'var(--wh-mono)' } }, id),
          ),
          h('div', { className: 'wh-mem-title', title: '在记忆页查看', onClick: () => openMemory(id) }, m ? m.title : id + '（未找到对应记忆）'),
          m && m.content ? h('div', { className: 'wh-mem-text' }, h(MemoryStructuredText, { text: m.content, collapsible: true })) : null,
          !isProduced && citedByTask[id] && citedByTask[id].length ? h('div', { className: 'wh-mem-src' }, '被引用：' + citedByTask[id].join(' / ')) : null,
        );
      };

      // activity: events for this requirement or its tasks
      const taskIds = allTasks.map((t) => t.id);
      const events = asArray(state.events).filter((e) => e.requirementId === req.id || (e.taskId && taskIds.indexOf(e.taskId) >= 0)).slice().sort(sortByAtDesc).slice(0, 12);

      // acceptance manual: order comes from the requirement, steps come from each task
      const accOrderRank = new Map(asArray(req.acceptanceOrder).map((id, i) => [id, i]));
      const guideTasks = reqTasks.slice().sort((a, b) => {
        const ia = allTasks.indexOf(a);
        const ib = allTasks.indexOf(b);
        const ra = accOrderRank.has(a.id) ? accOrderRank.get(a.id) : Number.MAX_SAFE_INTEGER;
        const rb = accOrderRank.has(b.id) ? accOrderRank.get(b.id) : Number.MAX_SAFE_INTEGER;
        return ra - rb || ia - ib;
      });
      const accTotal = guideTasks.reduce((n, t) => n + acceptanceStepsOf(t).length, 0);
      const accDone = guideTasks.reduce((n, t) => n + acceptanceStepsOf(t).filter((s) => s.done).length, 0);
      const selectedAccTask = guideTasks.find((t) => t.id === accTaskId) || guideTasks[0] || null;
      const selectedAccSteps = selectedAccTask ? acceptanceStepsOf(selectedAccTask) : [];
      const selectedAccDone = selectedAccSteps.filter((s) => s.done).length;
      const selectedAccStatus = selectedAccTask ? (TASK_STATUS[selectedAccTask.status] || TASK_STATUS.unclaimed) : TASK_STATUS.unclaimed;
      const guideDirty = guideDraft.trim() !== String(req.acceptanceGuide || '').trim();
      const saveGuide = async () => {
        if (busy || !guideDirty) return;
        await act('requirement.update', { id: req.id, acceptance_guide: guideDraft.trim() }, '验收说明已保存');
      };
      const moveAccTask = async (taskId, delta) => {
        if (busy || archived) return;
        const ids = guideTasks.map((t) => t.id);
        const index = ids.indexOf(taskId);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= ids.length) return;
        const next = ids.slice();
        next[index] = ids[target];
        next[target] = ids[index];
        await act('requirement.update', { id: req.id, acceptance_order: next }, delta < 0 ? '验收顺序已上移' : '验收顺序已下移');
      };

      // banner
      let banner = null;
      if (archived) {
        banner = h('div', { className: 'wh-banner' }, '该需求已归档：恢复后才能继续拆任务、关联任务或流转；目标、任务与关联记忆仍可查看。');
      } else if (req.status === 'draft') {
        banner = h('div', { className: 'wh-banner info' }, '草案阶段：确认后才能拆成任务或关联已有任务；也可以先完善目标与验收标准。');
      } else if (req.status === 'on_hold') {
        banner = h('div', { className: 'wh-banner warn' }, '需求已搁置：恢复后才能继续拆任务或派发；已有任务可继续处理或取消。');
      } else if (req.status === 'done') {
        banner = archiveBlocked
          ? h('div', { className: 'wh-banner warn' },
              h('span', {}, '需求已完成，但归档前需要其下未归档任务全部验收通过：' + archiveBlockedText + '。已取消/失败任务可先单独归档。'),
              h('button', {
                type: 'button', className: 'wh-btn linklike', style: { marginLeft: '6px' },
                onClick: () => { const el = document.getElementById('wh-req-tasks'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); },
              }, '查看任务 →'),
            )
          : h('div', { className: 'wh-banner good' }, '需求已完成：结果已归集；归档时会一并归档其下未归档任务；可重新打开（需填写原因）或归档。');
      } else if (req.status === 'cancelled') {
        banner = archiveBlocked
          ? h('div', { className: 'wh-banner warn' }, '需求已取消，但归档前还需要处理其余下未归档任务：' + archiveBlockedText + '。')
          : h('div', { className: 'wh-banner' }, '需求已取消：可重新打开或归档；归档时会一并归档其下未归档任务；该需求产生的候选记忆已标记「待复核」。');
      } else if (req.status === 'confirmed' || req.status === 'active') {
        if (reqTasks.length === 0) {
          banner = h('div', { className: 'wh-banner info' }, '尚无任务：可直接完成需求，或先「拆成任务」/「关联已有任务」。');
        } else if (allClosed) {
          banner = h('div', { className: 'wh-banner good' }, '全部任务已处理：' + doneTasks.length + ' 已完成 / ' + cancelledTasks.length + ' 已取消，可以完成需求。');
        } else {
          banner = h('div', { className: 'wh-banner warn' },
            h('span', {}, '还不能收口：还有 ' + unfinished.length + ' 个未处理任务（' + taskCountsSummary(unfinished) + '）。完成、取消或移出后，「完成需求」才可用。'),
            h('button', {
              type: 'button', className: 'wh-btn linklike', style: { marginLeft: '6px' },
              onClick: () => { const el = document.getElementById('wh-req-tasks'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); },
            }, '查看未完成任务 →'),
          );
        }
      }

      const metaCell = (label, children) => h('div', { className: 'wh-kv' },
        h('div', { className: 'wh-kv-label' }, label),
        h('div', { className: 'wh-kv-val' }, children),
      );

      const actions = [];
      const addAction = (label, handler, opts) => {
        const o = opts || {};
        actions.push(h('button', {
          key: label, type: 'button',
          className: 'wh-btn sm ' + (o.primary ? 'primary ' : '') + (o.danger ? 'danger ' : ''),
          disabled: busy || !!o.disabled,
          title: o.title || undefined,
          onClick: handler,
        }, label));
      };
      if (archived) {
        addAction('恢复需求', () => act('requirement.restore', { id: req.id }, '需求已恢复，随需求归档的任务已一并恢复'), { primary: true, title: '恢复需求，并恢复随需求自动归档的任务；单独归档的任务保持归档' });
      } else if (req.status === 'draft') {
        addAction('取消需求', () => setDlg({ type: 'cancel' }), { danger: true });
        addAction('确认需求', () => act('requirement.confirm', { id: req.id }, '需求已确认'), { primary: true });
      } else if (req.status === 'confirmed') {
        addAction('取消需求', () => setDlg({ type: 'cancel' }), { danger: true });
        addAction('搁置', () => act('requirement.hold', { id: req.id }, '需求已搁置'));
        addAction('开始', () => act('requirement.start', { id: req.id }, '需求已开始'));
        addAction('完成需求', () => setDlg({ type: 'complete' }), { primary: true, disabled: !allClosed, title: allClosed ? '' : '还有未处理完的任务' });
      } else if (req.status === 'active') {
        addAction('取消需求', () => setDlg({ type: 'cancel' }), { danger: true });
        addAction('搁置', () => act('requirement.hold', { id: req.id }, '需求已搁置'));
        addAction('完成需求', () => setDlg({ type: 'complete' }), { primary: true, disabled: !allClosed, title: allClosed ? '' : '还有未处理完的任务' });
      } else if (req.status === 'on_hold') {
        addAction('取消需求', () => setDlg({ type: 'cancel' }), { danger: true });
        addAction('恢复', () => act('requirement.resume', { id: req.id }, '需求已恢复'), { primary: true });
        addAction('完成需求', () => setDlg({ type: 'complete' }), { disabled: !allClosed, title: '搁置中不可完成需求，请先恢复' });
      } else if (req.status === 'done' || req.status === 'cancelled') {
        const archiveTitle = archiveBlocked
          ? (req.status === 'done' ? '归档前需其下未归档任务全部验收通过；还有：' : '归档前需其下未归档任务全部处理完；还有：') + archiveBlockedText
          : (reqTasks.length > 0 ? '归档需求，并同时归档其下 ' + reqTasks.length + ' 个未归档任务' : '归档需求');
        addAction('归档需求', () => setDlg({ type: 'archive' }), { danger: true, disabled: archiveBlocked, title: archiveTitle });
        addAction('重新打开…', () => setDlg({ type: 'reopen' }), { primary: true });
      }

      let hint = '';
      if (archived) hint = '已归档需求只读；恢复后可继续操作。';
      else if (req.status === 'draft') hint = '草案：确认后可拆任务、关联任务、开始或搁置；草案下不能建任务。';
      else if (req.status === 'confirmed') hint = '已确认：可拆成任务、关联已有任务或手动开始；全部任务处理完后才能完成需求。';
      else if (req.status === 'active') hint = '进行中：进度由任务自动汇总；全部任务处理完后才能手动完成需求。';
      else if (req.status === 'on_hold') hint = '已搁置：恢复后才能继续拆任务或推进。';
      else if (req.status === 'done') hint = '已完成：已生成需求总结候选记忆并触发清理检查；归档前需其下未归档任务全部验收通过，归档时任务一并归档。';
      else if (req.status === 'cancelled') hint = '已取消：可重新打开或归档；归档时其下未归档任务一并归档；取消不触发自动清理。';

      let dialog = null;
      if (dlg) {
        if (dlg.type === 'complete') {
          const dirtyWt = reqTasks.filter((t) => t.worktree && !t.worktree.cleanedAt);
          dialog = h(ConfirmDialog, {
            title: '完成需求 · ' + req.id, confirmLabel: '确认完成需求', onClose: closeDlg,
            onConfirm: async () => !!(await act('requirement.complete', { id: req.id }, '需求已完成，结果已归集')),
          },
            h('div', { className: 'wh-dialog-text' }, '「' + req.title + '」的全部任务已处理。收口后不会自动撤销，但可以重新打开。'),
            h('ul', { className: 'wh-bullets' },
              h('li', {}, '已完成任务 ' + doneTasks.length + ' 个；已取消任务 ' + cancelledTasks.length + ' 个。'),
              dirtyWt.length > 0
                ? h('li', {}, '保留项（未清理的 worktree）：' + dirtyWt.map((t) => t.id + ' · ' + (t.worktree.branch || t.worktree.path || 'worktree')).join('；') + '。')
                : null,
              h('li', {}, '自动清理：对已关闭任务再检查一次，仅移除已合并且干净的 worktree（保留分支与提交），并归档任务中心创建且名下无未关闭任务的专属会话；其他项保留并提示。'),
              h('li', {}, '将生成需求总结候选记忆（结果 + 关键点 + 遗留，限制条目与篇幅），进入项目记忆「待确认」，并通知发起会话；已有旧总结保持原文。'),
            ),
          );
        } else if (dlg.type === 'cancel') {
          const msg = unfinished.length > 0
            ? '还有 ' + unfinished.length + ' 个未完成的任务（' + taskCountsSummary(unfinished) + '）；取消前通常需要先完成、取消或移出它们。'
            : (reqTasks.length === 0 ? '该需求下没有任务。' : '全部任务已处理。');
          dialog = h(ConfirmDialog, {
            title: '取消需求 · ' + req.id, confirmLabel: '确认取消需求', danger: true, onClose: closeDlg,
            onConfirm: async () => !!(await act('requirement.cancel', { id: req.id }, '需求已取消')),
          },
            h('div', { className: 'wh-dialog-text' }, '确认取消需求「' + req.title + '」？' + msg),
            h('div', { className: 'wh-dialog-text' }, '取消后该需求产生的候选记忆会标记「待复核」；需求可重新打开或归档。'),
          );
        } else if (dlg.type === 'archive') {
          const archivePendingCount = reqTasks.length;
          const archiveMsg = archivePendingCount > 0
            ? '需求已归档，并同时归档 ' + archivePendingCount + ' 个任务'
            : '需求已归档';
          dialog = h(ConfirmDialog, {
            title: '归档需求 · ' + req.id, confirmLabel: '确认归档', danger: true, onClose: closeDlg,
            onConfirm: async () => !!(await act('requirement.archive', { id: req.id }, archiveMsg)),
          },
            h('div', { className: 'wh-dialog-text' },
              archivePendingCount > 0
                ? '归档后需求和其下 ' + archivePendingCount + ' 个未归档任务会一起从默认列表、筛选与计数中隐藏；内容都会保留。'
                : '归档后需求会从默认列表、筛选与计数中隐藏；其下没有未归档任务。',
            ),
            h('div', { className: 'wh-dialog-text' }, '恢复需求时，随需求归档的任务会一并恢复；之前单独归档的任务保持归档。'),
          );
        } else if (dlg.type === 'reopen') {
          dialog = h(ReasonDialog, {
            title: '重新打开需求 · ' + req.id, label: '重开原因', placeholder: '为什么需要重新打开？', confirmLabel: '重新打开需求',
            intro: '重新打开后需求回到「进行中」，之后可继续拆任务或推进；已归档需求需先恢复。', onClose: closeDlg,
            onSubmit: async (v) => !!(await act('requirement.reopen', { id: req.id, reason: v.reason }, '需求已重新打开')),
          });
        } else if (dlg.type === 'unlink' && dlg.task) {
          const ut = dlg.task;
          dialog = h(ConfirmDialog, {
            title: '移出需求 · ' + ut.id, confirmLabel: '移出需求', onClose: closeDlg,
            onConfirm: async () => !!(await act('task.update', { id: ut.id, requirement_id: null }, '任务 ' + ut.id + ' 已移出 ' + req.id)),
          }, h('div', { className: 'wh-dialog-text' }, '将任务「' + ut.title + '」移出 ' + req.id + '？任务本身保留，只是不再属于该需求；其状态、结果和记忆不变。'));
        }
      }

      const acceptanceManual = h('div', { className: 'wh-acc-manual' },
        h('div', { className: 'wh-manual-head' },
          h('div', {},
            h('h3', {}, '验收手册'),
            h('p', {}, '需求级说明与顺序由需求维护；每个任务的验收步骤与勾选保存在对应任务上。'),
          ),
          guideTasks.length > 0 ? h('div', { className: 'wh-manual-progress' },
            h('div', { className: 'nums' }, h('b', {}, accDone + ' / ' + accTotal), ' 步已确认'),
            h('div', { className: 'wh-acc-bar', 'aria-hidden': 'true' }, h('i', { style: { width: accTotal ? Math.round((accDone / accTotal) * 100) + '%' : '0%' } })),
          ) : null,
        ),
        guideTasks.length === 0
          ? h('div', { className: 'wh-manual-empty' }, '该需求下还没有任务。创建或关联任务后，每个任务的验收步骤会汇总到这里。')
          : h('div', { className: 'wh-manual-layout' },
              h('div', { className: 'wh-manual-left' },
                h('div', { className: 'wh-manual-card' },
                  h('div', { className: 'wh-manual-guide-head' }, h('span', {}, '整体验收顺序与说明'), h('span', { className: 'wh-manual-gtag' }, '需求数据')),
                  h('textarea', {
                    className: 'wh-manual-guide-input', rows: 4, value: guideDraft, disabled: archived || busy,
                    placeholder: '例如：按 T-01 → T-02 顺序验收；演示数据验证后取消……', 'aria-label': '需求级验收说明',
                    onChange: (e) => setGuideDraft(e.target.value),
                  }),
                  h('div', { className: 'wh-manual-guide-foot' },
                    h('span', { className: 'wh-muted' }, archived ? '需求已归档，只读。' : (guideDirty ? '有未保存的修改' : '可直接编辑；内容随需求保存。')),
                    archived ? null : h('button', { type: 'button', className: 'wh-btn xs', disabled: busy || !guideDirty, onClick: saveGuide }, '保存说明'),
                  ),
                ),
                h('div', { className: 'wh-manual-card' },
                  h('div', { className: 'wh-manual-order-head' }, '验收顺序', h('span', {}, guideTasks.length + ' 个任务')),
                  guideTasks.map((t, i) => {
                    const steps = acceptanceStepsOf(t);
                    const stepDone = steps.filter((s) => s.done).length;
                    const ts = TASK_STATUS[t.status] || TASK_STATUS.unclaimed;
                    const selected = !!selectedAccTask && selectedAccTask.id === t.id;
                    return h('div', {
                      key: t.id,
                      className: 'wh-manual-order-item' + (selected ? ' on' : ''),
                      role: 'button', tabIndex: 0, 'aria-pressed': selected,
                      'aria-label': '查看 ' + t.id + ' ' + t.title + ' 的验收步骤',
                      onClick: () => setAccTaskId(t.id),
                      onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAccTaskId(t.id); } },
                    },
                      h('span', { className: 'wh-manual-order-no' }, String(i + 1)),
                      h('div', { className: 'wh-manual-order-main' },
                        h('span', { className: 'wh-manual-order-title' }, t.id + ' ' + t.title),
                        h('div', { className: 'wh-manual-order-meta' },
                          h('span', { className: 'wh-status ' + (TONE_CLASS[ts.tone] || 'is-muted') }, ts.label),
                          h('span', { className: 'wh-chip' }, steps.length + ' 步'),
                          h('span', { className: 'wh-manual-order-progress' + (steps.length > 0 && stepDone === steps.length ? ' ok' : '') }, stepDone + '/' + steps.length + ' 已确认'),
                        ),
                      ),
                      archived ? null : h('div', { className: 'wh-manual-order-moves' },
                        h('button', {
                          type: 'button', className: 'wh-acc-move', title: '上移', 'aria-label': '上移 ' + t.id,
                          disabled: busy || i === 0,
                          onClick: (e) => { e.stopPropagation(); moveAccTask(t.id, -1); },
                          onKeyDown: (e) => e.stopPropagation(),
                        }, '↑'),
                        h('button', {
                          type: 'button', className: 'wh-acc-move', title: '下移', 'aria-label': '下移 ' + t.id,
                          disabled: busy || i === guideTasks.length - 1,
                          onClick: (e) => { e.stopPropagation(); moveAccTask(t.id, 1); },
                          onKeyDown: (e) => e.stopPropagation(),
                        }, '↓'),
                      ),
                    );
                  }),
                ),
              ),
              h('div', { className: 'wh-manual-right' },
                h('div', { className: 'wh-manual-card' },
                  h('div', { className: 'wh-manual-detail-head' },
                    h('div', {},
                      h('h4', { className: 'wh-manual-detail-title' },
                        h('span', { className: 'wh-mono' }, selectedAccTask.id), selectedAccTask.title,
                      ),
                      h('div', { className: 'wh-manual-detail-chips' },
                        h('span', { className: 'wh-status ' + (TONE_CLASS[selectedAccStatus.tone] || 'is-muted') }, selectedAccStatus.label),
                        h(TypeTag, { type: selectedAccTask.type }),
                        h('span', { className: 'wh-chip' }, selectedAccSteps.length + ' 个验收步骤'),
                      ),
                    ),
                    h('div', { className: 'wh-manual-progress' },
                      h('div', { className: 'nums' }, h('b', {}, selectedAccDone + ' / ' + selectedAccSteps.length), ' 已确认'),
                      h('div', { className: 'wh-acc-bar', 'aria-hidden': 'true' }, h('i', { style: { width: selectedAccSteps.length ? Math.round((selectedAccDone / selectedAccSteps.length) * 100) + '%' : '0%' } })),
                    ),
                  ),
                  h('div', { className: 'wh-manual-detail-hint' }, h('span', { 'aria-hidden': 'true' }, '⌑'), h('span', {}, '以下为该任务的验收步骤（只读总览）；勾选与验收请在所属任务中完成。')),
                  selectedAccSteps.length
                    ? selectedAccSteps.map((s, i) => h('div', { key: s.id, className: 'wh-acc-step readonly' + (s.done ? ' done' : '') },
                        h('span', { className: 'wh-acc-check readonly' + (s.done ? ' on' : ''), 'aria-hidden': 'true' }, s.done ? '✓' : ''),
                        h('span', { className: 'wh-acc-no' }, String(i + 1).padStart(2, '0')),
                        h('div', { className: 'wh-acc-main' },
                          h('div', { className: 'wh-acc-action' }, s.action),
                          h('div', { className: 'wh-acc-expect' }, h('span', { className: 'wh-acc-expect-tag' }, '应看到'), h('span', {}, s.expect)),
                          s.note ? h('div', { className: 'wh-acc-step-note' }, s.note) : null,
                        ),
                      ))
                    : h('div', { className: 'wh-acc-empty' }, '该任务尚未填写验收步骤；可在提交前由执行者补充，或退回后在任务详情中填写。'),
                  selectedAccTask.acceptanceNote ? h('div', { className: 'wh-manual-detail-note' }, h('b', {}, '注意：'), selectedAccTask.acceptanceNote) : null,
                  h('div', { className: 'wh-manual-detail-foot' },
                    h('span', { className: 'wh-muted' }, '步骤保存在 ' + selectedAccTask.id + '；修改验收步骤需在任务详情中退回或在提交前编辑。'),
                    h('button', { type: 'button', className: 'wh-btn sm primary', onClick: () => openTask(selectedAccTask.id) }, '打开任务验收 →'),
                  ),
                ),
              ),
            ),
      );

      return h(React.Fragment, null,
        h('div', { className: 'wh-detail' },
          h('div', { className: 'wh-detail-head' },
            h('div', { className: 'wh-detail-titlewrap' },
              h('div', { className: 'wh-crumbs' },
                h('span', {}, '任务中心'),
                h('span', { className: 'wh-sep' }, '/'),
                h('span', {}, '需求'),
                h('span', { className: 'wh-sep' }, '/'),
                h('span', { style: { fontFamily: 'var(--wh-mono)' } }, req.id),
              ),
              h('div', { className: 'wh-d-title-row' },
                h('span', { className: 'wh-d-title' }, req.title),
                h(StatusText, { map: REQ_STATUS, value: req.status }),
                h('span', { className: 'wh-d-chips' },
                  h(PriorityTag, { value: req.priority }),
                  modIds.map((id) => h(ModuleTag, { key: id, id, modules })),
                  archived ? h(Chip, { tone: 'amber' }, '已归档') : null,
                ),
              ),
            ),
            h('div', { className: 'wh-head-actions' },
              h('button', { type: 'button', className: 'wh-btn sm', onClick: onEdit, disabled: busy || archived, title: archived ? '已归档需求需先恢复' : '编辑需求' }, '编辑'),
              h('button', { type: 'button', className: 'wh-btn sm', onClick: onLink, disabled: busy || !canPlan, title: canPlan ? '关联一个已有任务' : '需求确认后才能关联任务' }, '关联已有任务'),
              h('button', { type: 'button', className: 'wh-btn sm primary', onClick: onPlan, disabled: busy || !canPlan, title: canPlan ? '新建任务并预填本需求' : '需求确认后才能拆任务' }, '＋ 拆成任务'),
            ),
          ),
          banner ? h('div', { className: 'wh-banners' }, banner) : null,
          h('div', { className: 'wh-meta-strip' },
            metaCell('任务进度', reqTasks.length === 0 ? h('span', { className: 'wh-muted' }, '0 个任务（尚无任务）') : h('span', {}, reqTasks.length + ' 个任务 · ' + taskCountsSummary(reqTasks))),
            metaCell('目标日期', req.targetDate ? fmtDateOnly(req.targetDate) : h('span', { className: 'wh-muted' }, '未设置')),
            metaCell('发起会话', req.sourceSessionId
              ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openSession(req.sourceSessionId), title: '打开发起会话' }, (req.sourceLabel || ('会话 ' + shortId(req.sourceSessionId))) + ' ↗')
              : (req.sourceLabel || h('span', { className: 'wh-muted' }, '—'))),
            metaCell('协调会话', h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
              coordinatorId
                ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openSession(coordinatorId), title: '打开协调会话' }, coordinatorLabel + ' ↗')
                : h('span', { className: 'wh-muted' }, '未指定'),
              !archived && coordinatorChoices.length > 0
                ? h('select', {
                    className: 'wh-fselect',
                    value: coordinatorId || '',
                    title: '改派需求协调会话',
                    'aria-label': '改派需求协调会话',
                    disabled: busy,
                    onChange: (e) => {
                      if (e.target.value) act('requirement.set_coordinator', { id: req.id, coordinator_session_id: e.target.value }, '已改派协调会话');
                    },
                  },
                  h('option', { value: '' }, '选择协调会话…'),
                  coordinatorChoices.map((session) => h('option', { key: session.id, value: session.id }, session.title || ('会话 ' + shortId(session.id)))),
                )
                : null,
            )),
            metaCell('最近更新', h('span', { title: fullTimeAttr(req.updatedAt) }, fmtDateTime(req.updatedAt) + (req.createdAt ? '（创建于 ' + fmtDateTime(req.createdAt) + '）' : ''))),
          ),
          h('div', { className: 'wh-req-subtabs', role: 'tablist', 'aria-label': '需求视图' },
            h('button', { type: 'button', role: 'tab', 'aria-selected': subView === 'overview', className: 'wh-req-subtab' + (subView === 'overview' ? ' on' : ''), onClick: () => setSubView('overview') }, '概览'),
            h('button', { type: 'button', role: 'tab', 'aria-selected': subView === 'acceptance', className: 'wh-req-subtab' + (subView === 'acceptance' ? ' on' : ''), onClick: () => setSubView('acceptance') }, '验收'),
          ),
          h('div', { className: 'wh-detail-cols', style: subView === 'overview' ? undefined : { display: 'none' } },
            h('div', { className: 'wh-detail-main' },
              h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '目标 / 背景'),
                req.description
                  ? h(StructuredDescription, { text: req.description })
                  : h('div', { className: 'wh-text' }, h('span', { className: 'wh-muted' }, '未填写目标 / 背景。')),
                h(MentionedObjects, { text: req.description, state, openTask, openReq, openMemory, openSession }),
              ),
              h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '验收标准'),
                req.acceptance
                  ? h('div', { className: 'wh-check-list' }, splitLines(req.acceptance).map((line, i) => h('div', { key: i, className: 'wh-check-item' }, h('span', { className: 'wh-check-box static' }), h('span', { className: 'wh-check-text' }, line))))
                  : h('div', { className: 'wh-text' }, h('span', { className: 'wh-muted' }, '未填写验收标准。')),
              ),
              h('section', { className: 'wh-sec', id: 'wh-req-tasks' },
                h('div', { className: 'wh-req-tasks-head' },
                  h('h3', { className: 'wh-sec-title' }, '任务 · ' + reqTasks.length),
                  allClosed && reqTasks.length > 0 && (req.status === 'confirmed' || req.status === 'active') ? h(Chip, { tone: 'good' }, '全部已处理') : null,
                  reqTasks.length > 0 ? h('span', { className: 'wh-muted', style: { marginLeft: 'auto' } }, taskCountsSummary(reqTasks)) : null,
                ),
                reqTasks.length === 0
                  ? h('div', { className: 'wh-muted', style: { fontSize: '11.5px', lineHeight: 1.7, padding: '4px 0 6px' } },
                      '还没有任务。' + (canPlan ? '可以点击「＋ 拆成任务」创建新任务，或「关联已有任务」把现有任务挂到本需求下。' : (archived ? '需求已归档。' : '需求确认后才能拆成任务或关联已有任务。')),
                    )
                  : reqTasks.slice().sort((a, b) => (TASK_STATUS_ORDER.indexOf(a.status) - TASK_STATUS_ORDER.indexOf(b.status)) || byUpdatedDesc(a, b)).map((t) => {
                      const ts = TASK_STATUS[t.status] || TASK_STATUS.unclaimed;
                      const ex = t.executor || null;
                      const sessStatus = ex && ex.sessionId ? sessionStatusOf(sessions, agentStatus, ex.sessionId) : null;
                      const ss = sessStatus ? SESSION_STATUS[sessStatus] : null;
                      return h('div', {
                        key: t.id, className: 'wh-rel-task', role: 'button', tabIndex: 0, 'aria-label': '打开任务 ' + t.id,
                        onClick: () => openTask(t.id), onKeyDown: onEnterKey(() => openTask(t.id)),
                      },
                        h(Dot, { tone: ts.dot }),
                        h('span', { className: 'wh-t-id' }, t.id),
                        h(TypeTag, { type: t.type }),
                        h('span', { className: 'wh-rt-title', title: t.title }, t.title),
                        h('span', { className: 'wh-rt-owner' }, execLabelOf(t) + (ss ? ' · ' + ss.short : '')),
                        h('span', { className: 'wh-status ' + (TONE_CLASS[ts.tone] || 'is-muted') }, ts.label),
                        h('span', { className: 'wh-rt-actions' },
                          archived
                            ? null
                            : h('button', {
                                type: 'button', className: 'wh-btn xs ghost', title: '把该任务移出需求',
                                onClick: (e) => { e.stopPropagation(); setDlg({ type: 'unlink', task: t }); },
                                onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); },
                              }, '移出'),
                        ),
                      );
                    }),
              ),
            ),
            h('aside', { className: 'wh-detail-aside' },
              h('div', { className: 'wh-aside-card' },
                h('div', { className: 'wh-sec-head' },
                  h('h3', { className: 'wh-sec-title' }, '关联记忆'),
                  h('button', { type: 'button', className: 'wh-btn linklike wh-sec-link', onClick: () => openMemoryTab && openMemoryTab() }, '记忆页 ↗'),
                ),
                h('div', { className: 'wh-mem-group' }, '引用', h('span', { className: 'n' }, String(citedIds.length))),
                citedIds.length === 0
                  ? h('div', { className: 'wh-muted', style: { fontSize: '11px', padding: '2px 0 4px' } }, '暂无被引用的记忆。')
                  : citedIds.slice(0, 8).map((id) => renderAggMem(id, false)),
                h('div', { className: 'wh-mem-group amber' }, '产出 / 候选', h('span', { className: 'n' }, String(producedIds.length))),
                producedIds.length === 0
                  ? h('div', { className: 'wh-muted', style: { fontSize: '11px', padding: '2px 0 4px' } }, '暂无产出记忆。任务提交或验收、需求收口时生成的候选会汇总在这里。')
                  : producedIds.slice(0, 8).map((id) => renderAggMem(id, true)),
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '活动'),
                events.length === 0
                  ? h('div', { className: 'wh-muted', style: { fontSize: '11px' } }, '暂无活动记录。')
                  : h('div', { className: 'wh-act-list' },
                      events.map((ev) => {
                        const dotTone = ev.type === 'memory' ? 'purple' : ev.type === 'requirement' ? 'amber' : ev.type === 'cleanup' ? 'muted' : 'run';
                        return h('div', { key: ev.id, className: 'wh-act-item' },
                          h(Dot, { tone: dotTone }),
                          h('div', { className: 'wh-act-body' },
                            h('div', { className: 'wh-act-title' }, ev.title || ev.label || ev.action),
                            h('div', { className: 'wh-act-time' }, fmtDateTime(ev.at) + (ev.label ? ' · ' + ev.label : '')),
                          ),
                        );
                      }),
                    ),
              ),
            ),
          ),
          subView === 'acceptance' ? acceptanceManual : null,
          h('div', { className: 'wh-detail-foot' },
            h('div', { className: 'wh-foot-hint' }, hint),
            h('div', { className: 'wh-foot-actions' }, actions),
          ),
        ),
        dialog,
      );
    }

    function reqDotTone(r) {
      if (r.archivedAt) return 'muted';
      if (r.status === 'confirmed' || r.status === 'active') return 'run';
      if (r.status === 'done') return 'done';
      if (r.status === 'on_hold') return 'amber';
      return 'muted';
    }

    function RequirementsView(props) {
      const { state, modules, sessions, agentStatus, moduleFilter, query, selectedReqId, onSelectReq, act, busy, openTask, openReq, openMemory, openMemoryTab, openSession, clearQuery } = props;
      const [statusFilter, setStatusFilter] = React.useState('all');
      const [priorityFilter, setPriorityFilter] = React.useState('all');
      const [showArchived, setShowArchived] = React.useState(false);
      const [modal, setModal] = React.useState(null);
      const requirements = asArray(state && state.requirements);
      const allTasks = asArray(state && state.tasks);
      const idx = indexState(state);
      const q = String(query || '').trim().toLowerCase();
      const tasksOf = (r) => allTasks.filter((t) => t.requirementId === r.id);
      const openTasksOf = (r) => allTasks.filter((t) => t.requirementId === r.id && !t.archivedAt);
      const matchesQuery = (r) => {
        if (!q) return true;
        const ts = tasksOf(r);
        const hay = [r.id, r.title, r.description, r.acceptance, r.sourceLabel, ts.map((t) => t.id + ' ' + t.title).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      };
      const base = requirements.filter((r) => {
        if (!showArchived && r.archivedAt) return false;
        if (moduleFilter && moduleFilter !== 'all') {
          const inReq = r.moduleId === moduleFilter;
          const inTask = tasksOf(r).some((t) => t.moduleId === moduleFilter);
          if (!inReq && !inTask) return false;
        }
        if (priorityFilter !== 'all' && r.priority !== priorityFilter) return false;
        if (!matchesQuery(r)) return false;
        return true;
      });
      const counts = { all: base.length };
      for (const s of REQ_STATUS_KEYS) counts[s] = base.filter((r) => r.status === s).length;
      const visible = statusFilter === 'all' ? base : base.filter((r) => r.status === statusFilter);
      const statusRank = { active: 0, confirmed: 1, draft: 2, on_hold: 3, done: 4, cancelled: 5 };
      const prioRank = { P0: 0, P1: 1, P2: 2, P3: 3 };
      const sorted = visible.slice().sort((a, b) => (a.archivedAt ? 1 : 0) - (b.archivedAt ? 1 : 0) || (statusRank[a.status] == null ? 9 : statusRank[a.status]) - (statusRank[b.status] == null ? 9 : statusRank[b.status]) || (prioRank[a.priority] == null ? 9 : prioRank[a.priority]) - (prioRank[b.priority] == null ? 9 : prioRank[b.priority]) || byUpdatedDesc(a, b));
      const selected = selectedReqId ? idx.reqMap.get(selectedReqId) || null : null;
      const visibleKey = sorted.map((r) => r.id).join('|');

      React.useEffect(() => {
        if (!selectedReqId) {
          if (sorted.length > 0) onSelectReq(sorted[0].id);
        } else if (!requirements.some((r) => r.id === selectedReqId)) {
          onSelectReq(sorted.length > 0 ? sorted[0].id : null);
        }
      }, [selectedReqId, visibleKey, requirements.length]);
      React.useEffect(() => { setModal(null); }, [selectedReqId]);

      const hasFilters = statusFilter !== 'all' || priorityFilter !== 'all' || showArchived || !!q;
      const clearFilters = () => {
        setStatusFilter('all');
        setPriorityFilter('all');
        setShowArchived(false);
        if (q && clearQuery) clearQuery();
      };
      const closeModal = () => setModal(null);

      let modalNode = null;
      if (modal && selected) {
        if (modal.type === 'edit') {
          modalNode = h(RequirementFormModal, { mode: 'edit', requirement: selected, modules, act, onClose: closeModal });
        } else if (modal.type === 'link') {
          modalNode = h(LinkTaskModal, { requirement: selected, state, act, onClose: closeModal });
        } else if (modal.type === 'task-form') {
          modalNode = h(TaskFormModal, { mode: 'create', prefill: { requirement_id: selected.id, module_id: selected.moduleId || '' }, state, modules, act, onClose: closeModal });
        }
      }

      return h(React.Fragment, null,
        h('div', { className: 'wh-body' },
          h('section', { className: 'wh-list-pane' },
            h('div', { className: 'wh-pane-head' },
              h('span', { className: 'wh-pane-title' }, '需求'),
              h('span', { className: 'wh-pane-count' }, String(sorted.length) + ' 个'),
            ),
            h('div', { className: 'wh-filters' },
              [['all', '全部']].concat(REQ_STATUS_KEYS.map((k) => [k, REQ_STATUS[k].label])).map(([k, label]) => h('button', {
                key: k, type: 'button', className: 'wh-filter-chip' + (statusFilter === k ? ' on' : ''), 'aria-pressed': statusFilter === k,
                onClick: () => setStatusFilter(k),
              }, label, h('span', { className: 'n' }, String(counts[k] || 0)))),
            ),
            h('div', { className: 'wh-filter-row' },
              h('select', { className: 'wh-fselect', value: priorityFilter, title: '优先级筛选', 'aria-label': '按优先级筛选', onChange: (e) => setPriorityFilter(e.target.value) },
                h('option', { value: 'all' }, '全部优先级'),
                ['P0', 'P1', 'P2', 'P3'].map((p) => h('option', { key: p, value: p }, p)),
              ),
              h('label', { className: 'wh-checkline', style: { fontSize: '10.5px', color: 'var(--wh-text2)', marginLeft: '2px' } },
                h('input', { type: 'checkbox', checked: showArchived, onChange: (e) => setShowArchived(e.target.checked) }),
                h('span', {}, '含归档'),
              ),
            ),
            h('div', { className: 'wh-scroll' },
              sorted.length === 0
                ? h(Empty, {
                    title: hasFilters ? '没有符合条件的需求' : '还没有需求',
                    hint: hasFilters ? '调整筛选条件，或清除筛选查看全部需求。' : '点击右上角「＋ 新建需求」先立目标；需求确认后再拆任务或关联已有任务。',
                    children: hasFilters ? h('div', { className: 'wh-empty-actions' }, h('button', { type: 'button', className: 'wh-btn sm', onClick: clearFilters }, '清除筛选')) : null,
                  })
                : sorted.map((r) => {
                    const rTasks = openTasksOf(r);
                    const modIds = [];
                    if (r.moduleId && modIds.indexOf(r.moduleId) < 0) modIds.push(r.moduleId);
                    for (const t of rTasks) if (t.moduleId && modIds.indexOf(t.moduleId) < 0) modIds.push(t.moduleId);
                    return h('div', {
                      key: r.id, role: 'button', tabIndex: 0, 'aria-pressed': selectedReqId === r.id,
                      className: 'wh-req-card' + (selectedReqId === r.id ? ' selected' : '') + (r.archivedAt ? ' archived' : ''),
                      onClick: () => onSelectReq(r.id), onKeyDown: onEnterKey(() => onSelectReq(r.id)),
                    },
                      h('div', { className: 'wh-req-card-top' },
                        h(Dot, { tone: reqDotTone(r) }),
                        h('span', { className: 'wh-req-id' }, r.id),
                        h('span', { className: 'wh-req-card-title', title: r.title }, r.title),
                        r.archivedAt ? h(Chip, { tone: 'amber' }, '已归档') : null,
                        h(StatusText, { map: REQ_STATUS, value: r.status }),
                      ),
                      h('div', { className: 'wh-req-card-meta' },
                        h(PriorityTag, { value: r.priority }),
                        modIds.slice(0, 3).map((id) => h(ModuleTag, { key: id, id, modules })),
                        h('span', {}, rTasks.length === 0 ? '0 个任务 · 等待拆解' : rTasks.length + ' 个任务 · ' + taskCountsSummary(rTasks)),
                        r.targetDate ? h('span', {}, '目标 ' + fmtDateOnly(r.targetDate)) : null,
                      ),
                      rTasks.length > 0 ? h('div', { className: 'wh-mini-bar', title: '任务状态分布' }, rTasks.slice(0, 20).map((t) => h('i', { key: t.id, className: segClassOf(t.status) }))) : null,
                    );
                  }),
            ),
            h('div', { className: 'wh-list-foot' },
              h('div', { className: 'wh-list-hint', style: { margin: 0 } },
                h('b', {}, '需求是交付容器，任务才是执行单元'), '。需求可以先建好，确认后再拆任务；也可以先有任务，再关联到需求。完成需求需要手动确认，未处理完时不可用。',
              ),
            ),
          ),
          h(RequirementDetail, {
            req: selected, state, modules, sessions, agentStatus, act, busy, openTask, openReq, openMemory, openMemoryTab, openSession,
            onEdit: () => setModal({ type: 'edit' }),
            onLink: () => setModal({ type: 'link' }),
            onPlan: () => setModal({ type: 'task-form' }),
          }),
        ),
        modalNode,
      );
    }

    // ------------------------------------------------------------------
    // Memory detail panel (shared by list and graph views)
    // ------------------------------------------------------------------
    function pKeyOf(id) { return 'p:' + id; }
    function tKeyOf(id) { return 'tm:' + id; }

    function MemoryDetailPanel(props) {
      const { memKey, state, modules, act, busy, openTask, openReq, openSession, onEdit, onSupersede, graphLabel, onOpenInList, onMobileBack, flow, onFlow, onGoStatus, detailRef } = props;
      const [dlg, setDlg] = React.useState(null);
      React.useEffect(() => { setDlg(null); }, [memKey]);
      const idx = indexState(state);
      let parsedKind = '';
      let mem = null;
      let tm = null;
      if (memKey && String(memKey).indexOf('tm:') === 0) {
        parsedKind = 'task';
        tm = idx.tmMap.get(String(memKey).slice(3)) || null;
      } else if (memKey && String(memKey).indexOf('p:') === 0) {
        parsedKind = 'project';
        mem = idx.memMap.get(String(memKey).slice(2)) || null;
      }
      const rootCls = 'wh-detail' + (graphLabel ? ' wh-graph-detail' : '');
      const mobileBack = typeof onMobileBack === 'function'
        ? h('button', { type: 'button', className: 'wh-btn sm wh-mem-mobile-back', onClick: onMobileBack }, '← 返回记忆列表')
        : null;
      if (!parsedKind || (parsedKind === 'project' && !mem) || (parsedKind === 'task' && !tm)) {
        return h('div', { className: rootCls, ref: detailRef, tabIndex: -1 },
          h(Empty, {
            title: '选择一条记忆查看详情',
            hint: graphLabel ? '点击图谱中的记忆节点，查看内容、来源、被引用与替代关系；操作在详情底部进行。' : '从左侧列表或记忆图谱中选择记忆，查看内容、来源、被引用与替代关系。',
          }),
        );
      }

      const crumbs = (label) => h('div', { className: 'wh-crumbs' },
        h('span', {}, '记忆'),
        h('span', { className: 'wh-sep' }, '/'),
        h('span', {}, label),
        h('span', { className: 'wh-sep' }, '/'),
        h('span', { style: { fontFamily: 'var(--wh-mono)' } }, mem ? mem.id : tm.id),
      );

      // ---------------- task memory detail ----------------
      if (parsedKind === 'task') {
        const task = tm.taskId ? idx.taskMap.get(tm.taskId) || null : null;
        const ts = task ? TASK_STATUS[task.status] || TASK_STATUS.unclaimed : null;
        const metaCell = (label, children) => h('div', { className: 'wh-kv' },
          h('div', { className: 'wh-kv-label' }, label),
          h('div', { className: 'wh-kv-val' }, children),
        );
        return h('div', { className: rootCls, ref: detailRef, tabIndex: -1 },
          mobileBack,
          h('div', { className: 'wh-detail-head' },
            h('div', { className: 'wh-detail-titlewrap' },
              crumbs(graphLabel || '任务记忆'),
              h('div', { className: 'wh-d-title-row' },
                h('span', { className: 'wh-d-title' }, tm.title),
                h(Chip, { tone: 'purple' }, '任务记忆'),
                h('span', { className: 'wh-d-chips' },
                  tm.finalizedAt ? h(Chip, { tone: 'good' }, '已定稿') : h(Chip, {}, '自动维护'),
                  h('span', { className: 'wh-mem-id' }, tm.id),
                ),
              ),
            ),
          ),
          h('div', { className: 'wh-meta-strip' },
            metaCell('所属任务', task ? h(Chip, { tone: 'accent', onClick: () => openTask(task.id), title: '打开任务' }, task.id + ' · ' + task.title) : (tm.taskId || '—')),
            metaCell('任务状态', task && ts ? h(StatusText, { map: TASK_STATUS, value: task.status }) : '—'),
            metaCell('更新时间', fmtDateTime(tm.updatedAt || tm.createdAt)),
            metaCell('定稿时间', tm.finalizedAt ? fmtDateTime(tm.finalizedAt) : h('span', { className: 'wh-muted' }, '未定稿（随任务自动更新）')),
          ),
          h('div', { className: 'wh-detail-cols' },
            h('div', { className: 'wh-detail-main' },
              h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '任务记忆内容'),
                tm.content
                  ? h(MemoryStructuredText, { text: tm.content, preserveNoteLines: true })
                  : h('div', { className: 'wh-quote' }, h('span', { className: 'wh-muted' }, '暂无内容。')),
              ),
              tm.details ? h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '明细'),
                h('div', { className: 'wh-quote' }, typeof tm.details === 'string' ? tm.details : JSON.stringify(tm.details, null, 2)),
              ) : null,
            ),
            h('aside', { className: 'wh-detail-aside' },
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '说明'),
                h('p', { className: 'wh-hist-note' }, '任务记忆是任务的过程沉淀：认领 / 交接时创建，节点推进时更新，提交或验收时自动定稿。它跟随任务存在，不参与项目记忆的派发匹配，也不需逐条确认；任务归档后仍可回查。'),
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '时间'),
                h(ArtRow, { label: '创建' }, fmtDateTime(tm.createdAt)),
                h(ArtRow, { label: '更新' }, fmtDateTime(tm.updatedAt || tm.createdAt)),
                h(ArtRow, { label: '定稿' }, tm.finalizedAt ? fmtDateTime(tm.finalizedAt) : '—'),
              ),
            ),
          ),
          h('div', { className: 'wh-detail-foot' },
            h('div', { className: 'wh-foot-hint' }, '任务记忆自动生成与定稿，随任务存在，不需要逐条确认。'),
            h('div', { className: 'wh-foot-actions' },
              h('button', { type: 'button', className: 'wh-btn sm', disabled: !task, onClick: () => { if (task) openTask(task.id); } }, '打开任务'),
            ),
          ),
        );
      }

      // ---------------- project memory detail ----------------
      const rel = projectRelations(mem, idx);
      const citedTasks = rel.citedTasks;
      const producedOthers = rel.producedTasks.filter((t) => !rel.sourceTask || t.id !== rel.sourceTask.id);
      const relatedReqs = rel.reqs;
      const needsReview = !!mem.needsReview;
      const metaCell = (label, children) => h('div', { className: 'wh-kv' },
        h('div', { className: 'wh-kv-label' }, label),
        h('div', { className: 'wh-kv-val' }, children),
      );
      const closeDlg = () => setDlg(null);
      const flowInfo = flow && flow.id === mem.id ? memoryFlowInfo(flow) : null;
      const recordFlow = (next) => { if (typeof onFlow === 'function') onFlow(next); };
      const restoreMemory = async () => {
        const res = await act('memory.restore', { id: mem.id }, '记忆已恢复（保持归档前状态）');
        if (!res) return;
        const restored = res.result && res.result.memory;
        const status = (restored && restored.status) || 'active';
        recordFlow({ id: mem.id, key: pKeyOf(mem.id), kind: 'restored', to: status });
      };
      const actions = [];
      const addAction = (label, handler, opts) => {
        const o = opts || {};
        actions.push(h('button', {
          key: label, type: 'button',
          className: 'wh-btn sm ' + (o.primary ? 'primary ' : '') + (o.danger ? 'danger ' : ''),
          disabled: busy, title: o.title || undefined, onClick: handler,
        }, label));
      };
      if (graphLabel && onOpenInList) addAction('在清单中打开', onOpenInList);
      if (mem.status === 'archived') {
        addAction('恢复记忆', restoreMemory, { primary: true, title: '恢复归档前状态：候选仍为待确认，已替代仍为已替代，生效仍为生效；不会自动改写内容' });
      } else if (mem.status === 'candidate') {
        addAction('编辑草稿', () => onEdit(mem), { title: '只修改候选内容；保存后仍是待确认候选，不会生效' });
        addAction('忽略（归档）', () => setDlg({ type: 'archive' }), { danger: true, title: '忽略并归档候选；不会删除，可在「已归档」恢复为待确认候选' });
        addAction('标记替代（直接生效）', () => onSupersede(mem), { title: '新条目立即生效并进入匹配；旧条目停止匹配，不会生成新的待确认候选' });
        addAction('确认生效', () => setDlg({ type: 'confirm' }), { primary: true, title: '先查看生效范围与生效后行为，再确认是否生效' });
      } else if (mem.status === 'active') {
        addAction('编辑', () => onEdit(mem), { title: '只修改当前生效内容；不会创建替代条目' });
        addAction('归档', () => setDlg({ type: 'archive' }), { danger: true });
        addAction('标记替代（直接生效）', () => onSupersede(mem), { title: '新条目立即生效并进入匹配；旧条目停止匹配并标记为已替代' });
      } else if (mem.status === 'superseded') {
        addAction('归档', () => setDlg({ type: 'archive' }), { danger: true, title: '历史条目只读查阅，不参与匹配或注入；归档后可恢复为已替代' });
      }

      const linkRow = (key, task, extra) => {
        const ts = TASK_STATUS[task.status] || TASK_STATUS.unclaimed;
        return h('div', {
          key, className: 'wh-link-row clickable', role: 'button', tabIndex: 0, title: '打开任务 ' + task.id,
          onClick: () => openTask(task.id), onKeyDown: onEnterKey(() => openTask(task.id)),
        },
          h(Dot, { tone: ts.dot }),
          h('span', { className: 'wh-t-id' }, task.id),
          h(TypeTag, { type: task.type }),
          h('span', { className: 'wh-link-title' }, task.title),
          extra || null,
          h(StatusText, { map: TASK_STATUS, value: task.status }),
          h('span', { className: 'wh-link-go' }, '打开 ↗'),
        );
      };
      const reqRow = (key, r, extra) => h('div', {
        key, className: 'wh-link-row clickable', role: 'button', tabIndex: 0, title: '打开需求 ' + r.id,
        onClick: () => openReq(r.id), onKeyDown: onEnterKey(() => openReq(r.id)),
      },
        h(Dot, { tone: reqDotTone(r) }),
        h('span', { className: 'wh-t-id' }, r.id),
        h(Chip, { tone: 'purple' }, '需求'),
        h('span', { className: 'wh-link-title' }, r.title),
        extra || null,
        h(StatusText, { map: REQ_STATUS, value: r.status }),
        h('span', { className: 'wh-link-go' }, '打开 ↗'),
      );
      let banner = null;
      if (needsReview) {
        banner = h('div', { className: 'wh-banner warn' }, h('b', {}, '待复核：'), mem.reviewReason || '来源任务或需求已取消，请复核这条记忆是否仍然适用。');
      } else if (mem.status === 'candidate') {
        banner = h('div', { className: 'wh-banner warn' },
          '这是候选记忆：不参与派发匹配。生效范围：' + scopeLabelOf(mem, modules) + '；确认后会转为「生效中」，参与派发/交接时的记忆匹配与注入。自动沉淀的候选请用「编辑草稿」修改内容、点击「确认生效」，或忽略（归档，不会删除）。');
      } else if (mem.status === 'superseded') {
        banner = h('div', { className: 'wh-banner' }, '这条记忆已被替代：仅作历史查阅，旧条目保留用于回查，不再参与记忆匹配或注入。' + (mem.supersededBy ? ' 新条目：' + mem.supersededBy + '。' : ''));
      } else if (mem.status === 'archived') {
        banner = h('div', { className: 'wh-banner' }, '这条记忆已归档：默认不参与匹配与计数；可随时恢复，恢复后保持归档前状态（候选仍为待确认、已替代仍为已替代），不会仅因恢复而自动生效。');
      }

      let dialog = null;
      if (dlg && dlg.type === 'archive') {
        const wasCandidate = mem.status === 'candidate';
        dialog = h(ConfirmDialog, {
          title: (wasCandidate ? '忽略候选记忆 · ' : '归档记忆 · ') + mem.id,
          confirmLabel: wasCandidate ? '忽略并归档' : '确认归档', danger: true, onClose: closeDlg,
          onConfirm: async () => {
            const res = await act('memory.archive', { id: mem.id }, wasCandidate ? '候选记忆已忽略并归档' : '记忆已归档');
            if (!res) return false;
            recordFlow({ id: mem.id, key: pKeyOf(mem.id), kind: 'archived', ignored: wasCandidate, to: 'archived' });
            return true;
          },
        },
          h('div', { className: 'wh-dialog-text' }, '归档后这条记忆不再出现在默认列表、派发匹配与计数中；内容与来源保留，可随时在「已归档」筛选中恢复。'
            + (wasCandidate ? '候选归档后恢复仍是「待确认候选」，不会自动生效。' : mem.status === 'superseded' ? '已替代条目归档后恢复仍是「已替代」，不会重新生效。' : '生效条目归档后恢复仍为「生效中」。')
            + '记忆不会被自动删除。'),
        );
      }
      if (dlg && dlg.type === 'confirm') {
        dialog = h(ConfirmDialog, {
          title: '确认生效 · ' + mem.id,
          confirmLabel: '确认生效', onClose: closeDlg,
          onConfirm: async () => {
            const res = await act('memory.confirm', { id: mem.id }, '已确认生效，已移入项目记忆·生效中');
            if (!res) return false;
            recordFlow({ id: mem.id, key: pKeyOf(mem.id), kind: 'confirmed', to: 'active' });
            return true;
          },
        },
          h('div', { className: 'wh-confirm-facts' },
            h('div', { className: 'wh-confirm-fact' }, h('b', {}, '生效范围：'), scopeLabelOf(mem, modules)),
            h('div', { className: 'wh-confirm-fact' }, h('b', {}, '生效后：'), '这条记忆会从「待确认」变为「生效中」，参与派发/交接时的记忆匹配与注入。'),
            h('div', { className: 'wh-confirm-fact wh-muted' }, '取消不会改变任何状态。确认后仍可编辑、标记替代或归档，记忆不会被自动删除。'),
          ),
        );
      }

      // navigation helpers for memory-to-memory links
      const goMemory = (id) => {
        const target = pKeyOf(id);
        if (typeof props.onSelectMemory === 'function') props.onSelectMemory(target);
      };

      return h(React.Fragment, null,
        h('div', { className: rootCls, ref: detailRef, tabIndex: -1 },
          mobileBack,
          h('div', { className: 'wh-detail-head' },
            h('div', { className: 'wh-detail-titlewrap' },
              crumbs(graphLabel || '清单'),
              h('div', { className: 'wh-d-title-row' },
                h('span', { className: 'wh-d-title' }, mem.title),
                h(StatusText, { map: MEM_STATUS, value: mem.status }),
                h('span', { className: 'wh-d-chips' },
                  h(Chip, { tone: mem.kind === 'decision' ? 'accent' : mem.kind === 'architecture' ? 'purple' : mem.kind === 'pitfall' ? 'red' : undefined }, MEM_KINDS[mem.kind] || mem.kind),
                  h(Chip, {}, scopeLabelOf(mem, modules)),
                  h(Chip, {}, '被引用 ' + citedTasks.length + ' 次'),
                  needsReview ? h(Chip, { tone: 'red' }, '待复核') : null,
                ),
              ),
            ),
          ),
          (flowInfo || banner) ? h('div', { className: 'wh-banners' },
            flowInfo ? h('div', { className: 'wh-banner ' + flowInfo.tone + ' wh-mem-flow-banner', role: 'status' },
              h('span', { className: 'wh-mem-flow-text' }, flowInfo.banner),
              h('button', {
                type: 'button', className: 'wh-btn xs', disabled: busy,
                onClick: () => { if (typeof onGoStatus === 'function') onGoStatus(flowInfo.to, pKeyOf(mem.id)); },
              }, flowInfo.actionLabel),
            ) : null,
            banner && !(flowInfo && flowInfo.to === 'archived') ? banner : null,
          ) : null,
          h('div', { className: 'wh-meta-strip' },
            metaCell('来源任务', rel.sourceTask
              ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openTask(rel.sourceTask.id) }, rel.sourceTask.id + ' · ' + rel.sourceTask.title + ' ↗')
              : (mem.sourceTaskId ? mem.sourceTaskId + '（不在当前列表）' : (rel.sourceReq ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openReq(rel.sourceReq.id) }, rel.sourceReq.id + ' · ' + rel.sourceReq.title + ' ↗') : h('span', { className: 'wh-muted' }, '—')))),
            metaCell('生效 / 确认', mem.confirmedAt ? fmtDateTime(mem.confirmedAt) : h('span', { className: 'wh-muted' }, mem.status === 'candidate' ? '待确认' : '—')),
            metaCell('更新时间', fmtDateTime(mem.updatedAt || mem.createdAt)),
            metaCell('范围', scopeLabelOf(mem, modules)),
          ),
          h('div', { className: 'wh-detail-cols' },
            h('div', { className: 'wh-detail-main' },
              h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '内容'),
                mem.content
                  ? h(MemoryStructuredText, { text: mem.content })
                  : h('div', { className: 'wh-quote' }, h('span', { className: 'wh-muted' }, '暂无内容。')),
                mem.tags && asArray(mem.tags).length ? h('div', { className: 'wh-form-taglist', style: { marginTop: '8px' } }, asArray(mem.tags).map((t) => h(Chip, { key: t }, '#' + t))) : null,
              ),
              h('section', { className: 'wh-sec' },
                h('div', { className: 'wh-sec-head' },
                  h('h3', { className: 'wh-sec-title' }, '被引用于 · ' + citedTasks.length),
                ),
                citedTasks.length === 0
                  ? h('div', { className: 'wh-muted', style: { fontSize: '11.5px', lineHeight: 1.65 } }, '还没有任务显式引用这条记忆。派发时自动匹配到生效记忆后，会记录在任务详情里。')
                  : h('div', null, citedTasks.map((t) => linkRow('cite-' + t.id, t))),
              ),
              producedOthers.length > 0 ? h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '产出任务 · ' + producedOthers.length),
                h('div', null, producedOthers.map((t) => linkRow('prod-' + t.id, t))),
              ) : null,
              relatedReqs.length > 0 ? h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '关联需求 · ' + relatedReqs.length),
                h('div', null, relatedReqs.map((r) => reqRow('req-' + r.id, r))),
              ) : null,
              h('section', { className: 'wh-sec' },
                h('h3', { className: 'wh-sec-title' }, '替代关系'),
                rel.supersedesMem || rel.supersededByMem
                  ? h('div', null,
                      rel.supersedesMem ? h('div', {
                        key: 'old', className: 'wh-link-row clickable', role: 'button', tabIndex: 0, title: '查看旧记忆',
                        onClick: () => goMemory(rel.supersedesMem.id), onKeyDown: onEnterKey(() => goMemory(rel.supersedesMem.id)),
                      },
                        h(Chip, { tone: 'amber' }, '本条目替代'),
                        h('span', { className: 'wh-t-id' }, rel.supersedesMem.id),
                        h('span', { className: 'wh-link-title', title: rel.supersedesMem.title }, rel.supersedesMem.title),
                        h(StatusText, { map: MEM_STATUS, value: rel.supersedesMem.status }),
                        h('span', { className: 'wh-link-go' }, '查看 ↗'),
                      ) : null,
                      rel.supersededByMem ? h('div', {
                        key: 'new', className: 'wh-link-row clickable', role: 'button', tabIndex: 0, title: '查看新记忆',
                        onClick: () => goMemory(rel.supersededByMem.id), onKeyDown: onEnterKey(() => goMemory(rel.supersededByMem.id)),
                      },
                        h(Chip, { tone: 'amber' }, '被其替代'),
                        h('span', { className: 'wh-t-id' }, rel.supersededByMem.id),
                        h('span', { className: 'wh-link-title', title: rel.supersededByMem.title }, rel.supersededByMem.title),
                        h(StatusText, { map: MEM_STATUS, value: rel.supersededByMem.status }),
                        h('span', { className: 'wh-link-go' }, '查看 ↗'),
                      ) : null,
                      h('div', { className: 'wh-muted', style: { fontSize: '10.5px', lineHeight: 1.6, marginTop: '4px' } }, '旧条目保留用于回查，但不再参与派发时的记忆匹配。'),
                    )
                  : h('div', { className: 'wh-muted', style: { fontSize: '11.5px', lineHeight: 1.65 } }, '暂无替代关系。这条记忆没有被新结论替代，也没有替代过旧条目。'),
              ),
            ),
            h('aside', { className: 'wh-detail-aside' },
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '来源'),
                h(ArtRow, { label: '来源任务' }, rel.sourceTask ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openTask(rel.sourceTask.id) }, rel.sourceTask.id + ' ↗') : (mem.sourceTaskId || '—')),
                h(ArtRow, { label: '来源需求' }, rel.sourceReq ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openReq(rel.sourceReq.id) }, rel.sourceReq.id + ' ↗') : (mem.sourceRequirementId || '—')),
                h(ArtRow, { label: '来源会话' }, mem.sourceSessionId ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openSession(mem.sourceSessionId) }, (() => {
                  const sourceRecord = asArray(state && state.sessionRecords).find((r) => r.id === mem.sourceSessionId);
                  return (sourceRecord && sourceRecord.title) || '未命名会话';
                })() + ' ↗') : '—'),
                h(ArtRow, { label: '产生方式' }, mem.confirmedAt ? '确认生效' : mem.status === 'candidate' ? '候选（待确认）' : '记录'),
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '范围与状态'),
                h(ArtRow, { label: '状态' }, h(StatusText, { map: MEM_STATUS, value: mem.status })),
                h(ArtRow, { label: '类型' }, h(Chip, {}, MEM_KINDS[mem.kind] || mem.kind)),
                h(ArtRow, { label: '范围' }, scopeLabelOf(mem, modules)),
                h(ArtRow, { label: '被引用' }, citedTasks.length + ' 次'),
                h(ArtRow, { label: '创建' }, fmtDateTime(mem.createdAt)),
                mem.archivedAt ? h(ArtRow, { label: '归档' }, fmtDateTime(mem.archivedAt)) : null,
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '使用说明'),
                h('p', { className: 'wh-hist-note' }, '派发任务时自动带入生效中且范围匹配的记忆；候选不参与匹配；已替代条目仅作历史查阅，不参与匹配或注入。候选修改内容用「编辑草稿」（保存后仍为候选，不生效）；「标记替代（直接生效）」会立即启用新条目并让旧条目停止匹配。归档不会删除记忆。'),
              ),
            ),
          ),
          h('div', { className: 'wh-detail-foot' },
            h('div', { className: 'wh-foot-hint' }, graphLabel
              ? '只替代 / 归档，不自动删除；操作在详情底部进行。'
              : mem.status === 'candidate'
                ? '候选需先确认才生效；编辑草稿保存后仍是候选。标记替代会立即生效并让旧条目停止匹配。'
                : mem.status === 'superseded'
                  ? '已替代条目只读查阅，不参与匹配或注入；归档后可恢复为已替代。'
                  : '编辑只改当前内容；标记替代（直接生效）会创建新条目并让旧条目停止匹配；归档不删除。'),
            h('div', { className: 'wh-foot-actions' }, actions),
          ),
        ),
        dialog,
      );
    }

    // ------------------------------------------------------------------
    // Memory tree graph
    // ------------------------------------------------------------------
    function MemoryTreeGraph(props) {
      const { projectMems, taskMems, idx, modules, selectedKey, onSelectMem, openTask, openReq, rootOpen, setRootOpen, groupsOpen, toggleGroup, openKeys, toggleOpenKey, totalRelCount, workspaceTitle, visibleKeys } = props;
      const graphVisible = visibleKeys || {};
      const total = projectMems.length + taskMems.length;
      const groups = [
        { id: 'active', title: '项目记忆 · 生效中', items: projectMems.filter((m) => m.status === 'active').map((m) => ({ key: pKeyOf(m.id), mem: m })) },
        { id: 'candidate', title: '待确认候选', items: projectMems.filter((m) => m.status === 'candidate').map((m) => ({ key: pKeyOf(m.id), mem: m })) },
        { id: 'task', title: '任务记忆', items: taskMems.map((tm) => ({ key: tKeyOf(tm.id), tm })) },
        { id: 'superseded', title: '已替代', items: projectMems.filter((m) => m.status === 'superseded').map((m) => ({ key: pKeyOf(m.id), mem: m })) },
        { id: 'archived', title: '已归档', items: projectMems.filter((m) => m.status === 'archived').map((m) => ({ key: pKeyOf(m.id), mem: m })) },
      ].filter((g) => g.items.length > 0);

      const relRow = (key, r) => h('div', {
        key, className: 'wh-trel' + (r.onClick ? ' clickable' : ''), role: r.onClick ? 'button' : undefined, tabIndex: r.onClick ? 0 : undefined,
        title: r.title || '', onClick: r.onClick || undefined, onKeyDown: r.onClick ? onEnterKey(r.onClick) : undefined,
      },
        h('span', { className: 'wh-trel-kind ' + r.kindCls }, r.kindLabel),
        r.prefix ? h('span', { className: 'wh-trel-id' }, r.prefix) : null,
        h('span', { className: 'wh-trel-id' }, r.id),
        h('span', { className: 'wh-trel-title' }, r.title),
        r.statusNode || null,
        r.onClick ? h('span', { className: 'wh-trel-open' }, r.go || '打开 ↗') : null,
      );

      const projectRels = (mem, rel) => {
        const rows = [];
        const seenT = {};
        const seenR = {};
        if (rel.sourceTask) {
          seenT[rel.sourceTask.id] = 1;
          const ts = TASK_STATUS[rel.sourceTask.status] || TASK_STATUS.unclaimed;
          rows.push({ key: 'src-' + rel.sourceTask.id, kindCls: 'src', kindLabel: '来源', id: rel.sourceTask.id, title: rel.sourceTask.title, statusNode: h(StatusText, { map: TASK_STATUS, value: rel.sourceTask.status }), onClick: () => openTask(rel.sourceTask.id) });
        } else if (rel.sourceReq) {
          seenR[rel.sourceReq.id] = 1;
          rows.push({ key: 'src-r-' + rel.sourceReq.id, kindCls: 'src', kindLabel: '来源', id: rel.sourceReq.id, title: rel.sourceReq.title, statusNode: h(StatusText, { map: REQ_STATUS, value: rel.sourceReq.status }), onClick: () => openReq(rel.sourceReq.id) });
        }
        for (const t of rel.producedTasks) {
          if (seenT[t.id]) continue;
          seenT[t.id] = 1;
          rows.push({ key: 'prod-' + t.id, kindCls: 'prod', kindLabel: '产出', id: t.id, title: t.title, statusNode: h(StatusText, { map: TASK_STATUS, value: t.status }), onClick: () => openTask(t.id) });
        }
        for (const t of rel.citedTasks) {
          if (seenT[t.id]) continue;
          seenT[t.id] = 1;
          rows.push({ key: 'cite-' + t.id, kindCls: 'cite', kindLabel: '引用', id: t.id, title: t.title, statusNode: h(StatusText, { map: TASK_STATUS, value: t.status }), onClick: () => openTask(t.id) });
        }
        for (const r of rel.reqs) {
          if (seenR[r.id]) continue;
          seenR[r.id] = 1;
          rows.push({ key: 'req-' + r.id, kindCls: 'req', kindLabel: '需求', id: r.id, title: r.title, statusNode: h(StatusText, { map: REQ_STATUS, value: r.status }), onClick: () => openReq(r.id) });
        }
        if (rel.supersedesMem) {
          const oldKey = pKeyOf(rel.supersedesMem.id);
          const oldVisible = !!graphVisible[oldKey];
          rows.push({ key: 'old-' + rel.supersedesMem.id, kindCls: 'super', kindLabel: '替代', prefix: '本条目替代', id: rel.supersedesMem.id, title: rel.supersedesMem.title, statusNode: h(React.Fragment, null, h(StatusText, { map: MEM_STATUS, value: rel.supersedesMem.status }), oldVisible ? null : h(Chip, {}, '已隐藏')), onClick: oldVisible ? () => onSelectMem(oldKey) : null, go: oldVisible ? '查看 ↗' : null });
        }
        if (rel.supersededByMem) {
          const newKey = pKeyOf(rel.supersededByMem.id);
          const newVisible = !!graphVisible[newKey];
          rows.push({ key: 'new-' + rel.supersededByMem.id, kindCls: 'super', kindLabel: '替代', prefix: '被其替代', id: rel.supersededByMem.id, title: rel.supersededByMem.title, statusNode: h(React.Fragment, null, h(StatusText, { map: MEM_STATUS, value: rel.supersededByMem.status }), newVisible ? null : h(Chip, {}, '已隐藏')), onClick: newVisible ? () => onSelectMem(newKey) : null, go: newVisible ? '查看 ↗' : null });
        }
        if (rows.length === 0) return h('div', { className: 'wh-tree-rels' }, h('div', { className: 'wh-trel-empty' }, '暂无来源、引用或替代关系。'));
        return h('div', { className: 'wh-tree-rels' }, rows.map((r) => relRow(r.key, r)));
      };

      const renderProjectRow = (mem) => {
        const key = pKeyOf(mem.id);
        const open = openKeys.has(key);
        const selected = selectedKey === key;
        const rel = projectRelations(mem, idx);
        const kindLabel = MEM_KINDS[mem.kind] || mem.kind;
        const kindChip = mem.status === 'candidate'
          ? h(Chip, { tone: 'amber' }, '候选 · ' + kindLabel)
          : h(Chip, { tone: mem.kind === 'decision' ? 'accent' : mem.kind === 'architecture' ? 'purple' : mem.kind === 'pitfall' ? 'red' : undefined }, kindLabel);
        let metaText = '';
        if (mem.status === 'active') metaText = rel.citedTasks.length ? '被引用 ' + rel.citedTasks.length + ' 次' : '生效中';
        else if (mem.status === 'candidate') metaText = (mem.sourceTaskId ? '来自 ' + mem.sourceTaskId + ' · ' : '') + '待确认';
        else if (mem.status === 'superseded') metaText = mem.supersededBy ? '被 ' + mem.supersededBy + ' 替代' : '已替代';
        else if (mem.status === 'archived') metaText = '已归档';
        return h('div', { key, className: 'wh-tree-mem ' + (mem.status || '') + (selected ? ' selected' : '') },
          h('div', {
            className: 'wh-tree-row', role: 'button', tabIndex: 0, 'aria-expanded': open, 'aria-pressed': selected,
            onClick: () => onSelectMem(key), onKeyDown: onEnterKey(() => onSelectMem(key)),
          },
            h('button', {
              type: 'button', className: 'wh-caret-btn', 'aria-label': open ? '收起关系' : '展开关系', title: open ? '收起关系' : '展开来源、引用与替代关系',
              onClick: (e) => { e.stopPropagation(); toggleOpenKey(key); }, onKeyDown: (e) => e.stopPropagation(),
            }, open ? '▾' : '▸'),
            kindChip,
            h('span', { className: 'wh-tree-id' }, mem.id),
            h('span', { className: 'wh-tree-title', title: mem.title }, mem.title),
            mem.needsReview ? h(Chip, { tone: 'red' }, '待复核') : null,
            h('span', { className: 'wh-tree-meta' }, metaText),
          ),
          open ? projectRels(mem, rel) : null,
        );
      };

      const renderTaskRow = (tm) => {
        const key = tKeyOf(tm.id);
        const open = openKeys.has(key);
        const selected = selectedKey === key;
        const task = tm.taskId ? idx.taskMap.get(tm.taskId) || null : null;
        return h('div', { key, className: 'wh-tree-mem ' + (selected ? ' selected' : '') },
          h('div', {
            className: 'wh-tree-row', role: 'button', tabIndex: 0, 'aria-expanded': open, 'aria-pressed': selected,
            onClick: () => onSelectMem(key), onKeyDown: onEnterKey(() => onSelectMem(key)),
          },
            h('button', {
              type: 'button', className: 'wh-caret-btn', 'aria-label': open ? '收起关系' : '展开关系', title: open ? '收起关系' : '展开关系',
              onClick: (e) => { e.stopPropagation(); toggleOpenKey(key); }, onKeyDown: (e) => e.stopPropagation(),
            }, open ? '▾' : '▸'),
            h(Chip, {}, '任务记忆'),
            h('span', { className: 'wh-tree-id' }, tm.id),
            h('span', { className: 'wh-tree-title', title: tm.title }, tm.title),
            h('span', { className: 'wh-tree-meta' }, tm.finalizedAt ? '自动定稿' : '自动维护'),
          ),
          open
            ? h('div', { className: 'wh-tree-rels' },
                task
                  ? relRow('tm-task-' + task.id, { kindCls: 'src', kindLabel: '所属任务', id: task.id, title: task.title, statusNode: h(StatusText, { map: TASK_STATUS, value: task.status }), onClick: () => openTask(task.id) })
                  : h('div', { className: 'wh-trel-empty' }, '所属任务 ' + (tm.taskId || '—') + '（不在当前列表）'),
                h('div', { className: 'wh-trel-empty' }, '任务记忆随任务自动生成与定稿，不参与项目记忆匹配。'),
              )
            : null,
        );
      };

      return h(React.Fragment, null,
        h('div', { className: 'wh-tree-scroll' },
        h('div', {
          className: 'wh-tree-root', role: 'button', tabIndex: 0, 'aria-expanded': rootOpen, title: rootOpen ? '收起工作区记忆树' : '展开工作区记忆树',
          onClick: () => setRootOpen(!rootOpen), onKeyDown: onEnterKey(() => setRootOpen(!rootOpen)),
        },
          h('span', { className: 'wh-caret' }, rootOpen ? '▾' : '▸'),
          h('span', { className: 'wh-tree-title', style: { flex: '0 1 auto' } }, '工作区 ' + (workspaceTitle || '')),
          h('span', { className: 'wh-tree-count', style: { marginLeft: 'auto' } }, total + ' 条记忆 · ' + totalRelCount + ' 个任务/需求关联'),
        ),
        rootOpen
          ? h('div', { className: 'wh-tree-children' },
              groups.map((group) => {
                const gOpen = groupsOpen[group.id] !== false;
                return h('div', { key: group.id },
                  h('div', {
                    className: 'wh-tree-group', role: 'button', tabIndex: 0, 'aria-expanded': gOpen,
                    onClick: () => toggleGroup(group.id), onKeyDown: onEnterKey(() => toggleGroup(group.id)),
                  },
                    h('span', { className: 'wh-caret' }, gOpen ? '▾' : '▸'),
                    h('span', { className: 'wh-tree-group-title' }, group.title),
                    h('span', { className: 'wh-tree-count' }, String(group.items.length)),
                  ),
                  gOpen
                    ? h('div', { className: 'wh-tree-children' },
                        group.items.map((item) => (item.tm ? renderTaskRow(item.tm) : renderProjectRow(item.mem))),
                      )
                    : null,
                );
              }),
              h('div', { className: 'wh-tree-foot' }, '点击箭头展开 / 收起分组与关系；点击记忆在右侧查看详情。已替代默认显示，已归档通过工具栏开关显示；切到「星图」会以当前选中的记忆为中心展开关系。'),
            )
          : null,
        ),
        h('div', { className: 'wh-tree-legend' },
          h('span', { className: 'lg' }, h('span', { className: 'sw mem' }), '记忆'),
          h('span', { className: 'lg' }, h('span', { className: 'sw req' }), '需求'),
          h('span', { className: 'lg' }, h('span', { className: 'sw task' }), '任务'),
          h('span', { className: 'lg' }, h('span', { className: 'sw super' }), '已替代'),
          h('span', { className: 'lg' }, h('span', { className: 'ln cite' }), '引用 / 来源'),
          h('span', { className: 'lg' }, h('span', { className: 'ln' }), '产出'),
          h('span', { className: 'lg' }, h('span', { className: 'ln super' }), '替代'),
        ),
      );
    }

    // ------------------------------------------------------------------
    // Memory star graph
    // ------------------------------------------------------------------
    function MemoryStarGraph(props) {
      const { centerKey, idx, selectedKey, onSelectMem, openTask, openReq, groupsOpen, toggleGroup, zoom, onFitScale, modules, visibleKeys } = props;
      const graphVisible = visibleKeys || {};
      const wrapRef = React.useRef(null);
      const W = 1040;
      const LEFT_X = 24;
      const COL_W = 214;
      const NODE_H = 86;
      const NODE_GAP = 10;
      const GROUP_HEAD = 30;
      const GROUP_GAP = 12;
      const TOP = 22;
      const BOTTOM = 86;
      const CENTER_W = 260;
      const CENTER_H = 118;
      const RIGHT_X = W - 24 - COL_W;

      let center = null;
      if (centerKey) {
        const keyStr = String(centerKey);
        if (keyStr.indexOf('tm:') === 0) {
          const tm = idx.tmMap.get(keyStr.slice(3));
          if (tm) center = { kind: 'task', tm };
        } else {
          const mem = idx.memMap.get(keyStr.slice(2));
          if (mem) center = { kind: 'project', mem };
        }
      }

      const groups = [];
      if (center && center.kind === 'project') {
        const mem = center.mem;
        const rel = projectRelations(mem, idx);
        const seenT = {};
        const seenR = {};
        const seenM = {};
        const src = [];
        if (rel.sourceTask) {
          seenT[rel.sourceTask.id] = 1;
          src.push({ key: 'task:' + rel.sourceTask.id, kind: 'task', edge: 'src', task: rel.sourceTask });
        } else if (rel.sourceReq) {
          seenR[rel.sourceReq.id] = 1;
          src.push({ key: 'req:' + rel.sourceReq.id, kind: 'req', edge: 'src', req: rel.sourceReq });
        }
        if (src.length) groups.push({ id: 'source', label: rel.sourceTask ? '来源任务' : '来源需求', items: src });
        const produced = [];
        for (const t of rel.producedTasks) {
          if (seenT[t.id] || produced.length >= 6) continue;
          seenT[t.id] = 1;
          produced.push({ key: 'task:' + t.id, kind: 'task', edge: 'src', task: t });
        }
        if (produced.length) groups.push({ id: 'produced', label: '产出任务', items: produced });
        const cited = [];
        for (const t of rel.citedTasks) {
          if (seenT[t.id] || cited.length >= 10) continue;
          seenT[t.id] = 1;
          cited.push({ key: 'task:' + t.id, kind: 'task', edge: 'cite', task: t });
        }
        for (const r of rel.reqs) {
          if (seenR[r.id] || cited.length >= 14) continue;
          seenR[r.id] = 1;
          cited.push({ key: 'req:' + r.id, kind: 'req', edge: 'cite', req: r });
        }
        if (cited.length) groups.push({ id: 'cited', label: '被引用于', items: cited });
        const sup = [];
        if (rel.supersedesMem && !seenM[rel.supersedesMem.id] && graphVisible[pKeyOf(rel.supersedesMem.id)]) {
          seenM[rel.supersedesMem.id] = 1;
          sup.push({ key: 'mem:' + rel.supersedesMem.id, kind: 'mem', edge: 'super', mem: rel.supersedesMem, tag: '本条目替代' });
        }
        if (rel.supersededByMem && !seenM[rel.supersededByMem.id] && graphVisible[pKeyOf(rel.supersededByMem.id)]) {
          seenM[rel.supersededByMem.id] = 1;
          sup.push({ key: 'mem:' + rel.supersededByMem.id, kind: 'mem', edge: 'super', mem: rel.supersededByMem, tag: '被其替代' });
        }
        if (sup.length) groups.push({ id: 'supersede', label: '替代关系', amber: true, items: sup });
      } else if (center && center.kind === 'task') {
        const tm = center.tm;
        const task = tm.taskId ? idx.taskMap.get(tm.taskId) : null;
        if (task) groups.push({ id: 'source', label: '所属任务', items: [{ key: 'task:' + task.id, kind: 'task', edge: 'src', task }] });
      }

      const layoutSide = (gs, side) => {
        let y = TOP;
        const labels = [];
        const nodes = [];
        for (const g of gs) {
          const collapsed = groupsOpen[g.id] === false;
          labels.push({ group: g, y, collapsed });
          let ny = y + GROUP_HEAD;
          if (!collapsed) {
            for (const item of g.items) {
              nodes.push({ item, x: side === 'left' ? LEFT_X : RIGHT_X, y: ny, side });
              ny += NODE_H + NODE_GAP;
            }
          }
          y = ny + GROUP_GAP;
        }
        return { labels, nodes, bottom: y };
      };
      const leftGroups = groups.filter((g) => g.id !== 'cited');
      const rightGroups = groups.filter((g) => g.id === 'cited');
      const leftLayout = layoutSide(leftGroups, 'left');
      const rightLayout = layoutSide(rightGroups, 'right');
      const H = Math.max(680, Math.max(leftLayout.bottom, rightLayout.bottom) + BOTTOM - GROUP_GAP);
      const centerX = Math.round((W - CENTER_W) / 2);
      const centerY = Math.max(20, Math.round((H - BOTTOM - CENTER_H) / 2));
      const allLabels = leftLayout.labels.concat(rightLayout.labels);
      const allNodes = leftLayout.nodes.concat(rightLayout.nodes);
      const edges = allNodes.map((n) => {
        const cy = centerY + CENTER_H / 2;
        if (n.side === 'left') {
          const x1 = n.x + COL_W;
          const y1 = n.y + NODE_H / 2;
          const x2 = centerX;
          return { edge: n.item.edge, d: 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + 80) + ' ' + y1 + ', ' + (x2 - 80) + ' ' + cy + ', ' + x2 + ' ' + cy };
        }
        const x1 = n.x;
        const y1 = n.y + NODE_H / 2;
        const x2 = centerX + CENTER_W;
        return { edge: n.item.edge, d: 'M ' + x1 + ' ' + y1 + ' C ' + (x1 - 80) + ' ' + y1 + ', ' + (x2 + 80) + ' ' + cy + ', ' + x2 + ' ' + cy };
      });

      const layoutSig = allNodes.map((n) => n.item.key + '@' + n.x + ',' + n.y).join('|') + '#' + centerKey + '#' + Object.keys(groupsOpen).filter((k) => groupsOpen[k] === false).join(',');
      React.useEffect(() => {
        const update = () => {
          const el = wrapRef.current;
          if (!el) return;
          const w = el.clientWidth;
          if (!w) return;
          const scale = clamp(Math.round(((w - 18) / W) * 100) / 100, 0.4, 1.05);
          if (typeof onFitScale === 'function') onFitScale(scale);
        };
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
      }, [layoutSig, onFitScale]);

      if (!center) {
        return h('div', { className: 'wh-empty' }, h('b', {}, '当前没有可显示的记忆节点'), h('span', {}, '调整筛选条件，或在清单视图中添加记忆。'));
      }

      const centerNode = center.kind === 'task'
        ? (() => {
            const tm = center.tm;
            const task = tm.taskId ? idx.taskMap.get(tm.taskId) : null;
            return h('div', { className: 'wh-gnode center static', style: { left: centerX, top: centerY } },
              h('div', { className: 'wh-gnode-top' }, h(Chip, { tone: 'purple' }, '任务记忆'), h(Chip, {}, tm.finalizedAt ? '已定稿' : '自动维护'), h('span', { className: 'wh-gnode-id' }, tm.id)),
              h('div', { className: 'wh-gnode-title' }, tm.title),
              h('div', { className: 'wh-gnode-meta' }, task ? '所属 ' + task.id + ' · ' + task.title : '来源任务 ' + (tm.taskId || '—')),
            );
          })()
        : (() => {
            const mem = center.mem;
            const rel = projectRelations(mem, idx);
            return h('div', { className: 'wh-gnode center static', style: { left: centerX, top: centerY } },
              h('div', { className: 'wh-gnode-top' },
                h(Chip, { tone: mem.status === 'candidate' ? 'amber' : mem.kind === 'decision' ? 'accent' : mem.kind === 'architecture' ? 'purple' : mem.kind === 'pitfall' ? 'red' : undefined }, (mem.status === 'candidate' ? '候选 · ' : '') + (MEM_KINDS[mem.kind] || mem.kind)),
                h(StatusText, { map: MEM_STATUS, value: mem.status }),
                h('span', { className: 'wh-gnode-id' }, mem.id),
              ),
              h('div', { className: 'wh-gnode-title' }, mem.title),
              h('div', { className: 'wh-gnode-meta' }, '来源 ' + (mem.sourceTaskId || mem.sourceRequirementId || '—') + ' · 被引用 ' + rel.citedTasks.length + ' 次 · ' + scopeLabelOf(mem, modules)),
            );
          })();

      const renderSatellite = (n) => {
        const it = n.item;
        if (it.kind === 'task') {
          const t = it.task;
          return h('div', {
            key: it.key, className: 'wh-gnode', style: { left: n.x, top: n.y }, role: 'button', tabIndex: 0, title: '打开任务 ' + t.id,
            onClick: () => openTask(t.id), onKeyDown: onEnterKey(() => openTask(t.id)),
          },
            h('div', { className: 'wh-gnode-top' }, h(TypeTag, { type: t.type }), h(Chip, { tone: 'accent' }, '任务'), h('span', { className: 'wh-gnode-id' }, t.id)),
            h('div', { className: 'wh-gnode-title' }, t.title),
            h('div', { className: 'wh-gnode-meta' }, h(StatusText, { map: TASK_STATUS, value: t.status }), h('span', {}, '· ' + execLabelOf(t))),
          );
        }
        if (it.kind === 'req') {
          const r = it.req;
          const nTasks = idx.tasks.filter((t) => t.requirementId === r.id && !t.archivedAt).length;
          return h('div', {
            key: it.key, className: 'wh-gnode req-node', style: { left: n.x, top: n.y }, role: 'button', tabIndex: 0, title: '打开需求 ' + r.id,
            onClick: () => openReq(r.id), onKeyDown: onEnterKey(() => openReq(r.id)),
          },
            h('div', { className: 'wh-gnode-top' }, h(Chip, { tone: 'purple' }, '需求'), h('span', { className: 'wh-gnode-id' }, r.id)),
            h('div', { className: 'wh-gnode-title' }, r.title),
            h('div', { className: 'wh-gnode-meta' }, h(StatusText, { map: REQ_STATUS, value: r.status }), h('span', {}, '· ' + nTasks + ' 个任务')),
          );
        }
        const sm = it.mem;
        return h('div', {
          key: it.key, className: 'wh-gnode mem-node' + (sm.status === 'superseded' ? ' super-node' : ''), style: { left: n.x, top: n.y }, role: 'button', tabIndex: 0,
          title: '以 ' + sm.id + ' 为中心',
          onClick: () => onSelectMem(pKeyOf(sm.id)), onKeyDown: onEnterKey(() => onSelectMem(pKeyOf(sm.id))),
        },
          h('div', { className: 'wh-gnode-top' },
            h(Chip, { tone: sm.status === 'candidate' ? 'amber' : 'amber' }, (MEM_KINDS[sm.kind] || sm.kind)),
            h(StatusText, { map: MEM_STATUS, value: sm.status }),
            h('span', { className: 'wh-gnode-id' }, sm.id),
          ),
          h('div', { className: 'wh-gnode-title' }, sm.title),
          h('div', { className: 'wh-gnode-meta' }, ((it.tag ? it.tag + ' · ' : '') + '点击切换中心')),
        );
      };

      return h('div', { className: 'wh-star-stage' },
        h('div', { className: 'wh-star-wrap', ref: wrapRef },
          h('div', { className: 'wh-star-sizer', style: { width: Math.round(W * zoom), height: Math.round(H * zoom) } },
            h('div', { className: 'wh-star-inner', style: { width: W, height: H, transform: 'scale(' + zoom + ')' } },
              h('svg', { className: 'wh-gedge', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': true },
                h('defs', null,
                  [['src', 'rgba(73,197,138,.88)'], ['cite', 'rgba(127,151,255,.88)'], ['super', 'rgba(230,180,80,.92)']].map(([k, color]) => h('marker', {
                    key: k, id: 'whArr-' + k, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse',
                  }, h('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: color }))),
                ),
                edges.map((e, i) => h('path', { key: i, className: 'e-' + e.edge, d: e.d, markerEnd: 'url(#whArr-' + e.edge + ')' })),
              ),
              allLabels.map((l) => h('button', {
                key: 'gl-' + l.group.id, type: 'button', className: 'wh-glabel' + (l.group.amber ? ' amber' : ''),
                style: { left: l.group.id === 'cited' ? RIGHT_X : LEFT_X, top: l.y },
                title: l.collapsed ? '展开分组' : '收起分组', 'aria-expanded': !l.collapsed,
                onClick: () => toggleGroup(l.group.id),
              },
                h('span', { className: 'wh-glabel-tog' }, l.collapsed ? '+' : '−'),
                l.group.label,
                h('span', { className: 'cnt' }, String(l.group.items.length)),
              )),
              centerNode,
              allNodes.map(renderSatellite),
            ),
          ),
        ),
        h('div', { className: 'wh-glegend' },
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-ldot mem' }), '记忆'),
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-ldot req' }), '需求'),
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-ldot task' }), '任务'),
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-ldot super' }), '已替代'),
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-lline' }), '引用'),
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-lline src' }), '来源 / 产出'),
          h('span', { className: 'wh-lg' }, h('span', { className: 'wh-lline super' }), '替代'),
        ),
        h('div', { className: 'wh-ghint' }, groups.length === 0 ? '这条记忆暂无关联任务、需求或替代关系；点击分组标题可收起 / 展开。' : '点击任务 / 需求节点打开详情；点击记忆节点切换中心；点击分组标题收起 / 展开。'),
      );
    }

    // ------------------------------------------------------------------
    // Memory view (list | graph, tree | star)
    // ------------------------------------------------------------------
    function MemoryView(props) {
      const { view, onViewChange, state, modules, query, selectedMemKey, onSelectMem, act, busy, openTask, openReq, openMemoryTab, openSession, clearQuery, workspace, detailRequest } = props;
      const [kindFilter, setKindFilter] = React.useState('all');
      const [moduleFilterMem, setModuleFilterMem] = React.useState('all');
      const [statusFilter, setStatusFilter] = React.useState('all');
      const [graphLayout, setGraphLayout] = React.useState('tree');
      const [showSuperseded, setShowSuperseded] = React.useState(true);
      const [showArchived, setShowArchived] = React.useState(false);
      const [treeGroupsOpen, setTreeGroupsOpen] = React.useState({ active: true, candidate: true, task: true, superseded: true, archived: true });
      const [treeOpenKeys, setTreeOpenKeys] = React.useState(function () { return new Set(); });
      const [rootOpen, setRootOpen] = React.useState(true);
      const [starGroups, setStarGroups] = React.useState({ source: true, produced: true, cited: true, supersede: true });
      const [zoom, setZoom] = React.useState(1);
      const [fit, setFit] = React.useState(0.85);
      const [userZoomed, setUserZoomed] = React.useState(false);
      const [formModal, setFormModal] = React.useState(null);
      const [mobileDetail, setMobileDetail] = React.useState(false);
      const [memoryFlow, setMemoryFlow] = React.useState(null);
      const [focusTarget, setFocusTarget] = React.useState(null);
      const [returnFocus, setReturnFocus] = React.useState(null);
      const memDetailRef = React.useRef(null);
      const memListReturnRef = React.useRef(null);

      const memories = asArray(state && state.memories);
      const taskMemories = asArray(state && state.taskMemories);
      const idx = indexState(state);
      const activeModules = asArray(modules).filter((m) => !m.archivedAt);
      const q = String(query || '').trim().toLowerCase();
      const kindMatchP = (m) => kindFilter === 'all' || (kindFilter !== 'task' && m.kind === kindFilter);
      const kindMatchT = () => kindFilter === 'all' || kindFilter === 'task';
      const moduleMatchP = (m) => {
        if (moduleFilterMem === 'all') return true;
        if (moduleFilterMem === '__workspace__') return m.scope === 'workspace';
        return m.scope === 'module' && m.moduleId === moduleFilterMem;
      };
      const moduleMatchT = (tm) => {
        if (moduleFilterMem === 'all') return true;
        if (moduleFilterMem === '__workspace__') return false;
        const t = tm.taskId ? idx.taskMap.get(tm.taskId) : null;
        return !!t && t.moduleId === moduleFilterMem;
      };
      const memQuery = (m) => {
        if (!q) return true;
        return [m.id, m.title, m.content, tagsToText(m.tags), m.sourceTaskId, m.sourceRequirementId, m.sourceSessionId].join(' ').toLowerCase().indexOf(q) >= 0;
      };
      const tmQuery = (tm) => {
        if (!q) return true;
        const t = tm.taskId ? idx.taskMap.get(tm.taskId) : null;
        return [tm.id, tm.title, tm.content, tm.details, tm.taskId, t ? t.title : ''].join(' ').toLowerCase().indexOf(q) >= 0;
      };

      const filteredProject = memories.filter((m) => kindMatchP(m) && moduleMatchP(m) && memQuery(m));
      const filteredTask = taskMemories.filter((tm) => kindMatchT() && moduleMatchT(tm) && tmQuery(tm));

      // ---- list groups ----
      const groups = [];
      if (statusFilter === 'all') {
        groups.push({ id: 'candidate', title: '待确认', tone: 'amber', note: '自动沉淀，等你确认', items: filteredProject.filter((m) => m.status === 'candidate').map((m) => ({ key: pKeyOf(m.id), mem: m })) });
        groups.push({ id: 'active', title: '项目记忆 · 生效中', items: filteredProject.filter((m) => m.status === 'active').map((m) => ({ key: pKeyOf(m.id), mem: m })) });
        if (filteredTask.length) groups.push({ id: 'task', title: '任务记忆', items: filteredTask.map((tm) => ({ key: tKeyOf(tm.id), tm })) });
        groups.push({ id: 'superseded', title: '已替代', items: filteredProject.filter((m) => m.status === 'superseded').map((m) => ({ key: pKeyOf(m.id), mem: m })) });
      } else {
        const titles = { candidate: '待确认', active: '项目记忆 · 生效中', superseded: '已替代', archived: '已归档' };
        groups.push({ id: statusFilter, title: titles[statusFilter] || statusFilter, tone: statusFilter === 'candidate' ? 'amber' : '', note: statusFilter === 'candidate' ? '自动沉淀，等你确认' : '', items: filteredProject.filter((m) => m.status === statusFilter).map((m) => ({ key: pKeyOf(m.id), mem: m })) });
      }
      const listItems = [];
      for (const g of groups) for (const it of g.items) listItems.push(it);
      const listKeys = listItems.map((it) => it.key);
      const listKeyStr = listKeys.join('|');
      const allMemKeys = memories.map((m) => pKeyOf(m.id)).concat(taskMemories.map((tm) => tKeyOf(tm.id)));
      const selectionExists = !!selectedMemKey && allMemKeys.indexOf(selectedMemKey) >= 0;
      const selectionVisible = !!selectedMemKey && listKeys.indexOf(selectedMemKey) >= 0;
      const keepHiddenFlowSelection = selectionExists && !!memoryFlow && memoryFlow.key === selectedMemKey;
      const flowInfo = memoryFlow ? memoryFlowInfo(memoryFlow) : null;
      const flowHidden = !!(memoryFlow && flowInfo && listKeys.indexOf(memoryFlow.key) < 0);

      // ---- graph data ----
      const graphProject = memories
        .filter((m) => kindMatchP(m) && moduleMatchP(m) && memQuery(m) && (m.status === 'active' || m.status === 'candidate' || (m.status === 'superseded' && showSuperseded) || (m.status === 'archived' && showArchived)))
        .slice().sort(byUpdatedDesc).slice(0, 80);
      const graphTask = taskMemories
        .filter((tm) => kindMatchT() && moduleMatchT(tm) && tmQuery(tm))
        .slice().sort(byUpdatedDesc).slice(0, Math.max(0, 80 - graphProject.length));
      const graphKeys = {};
      for (const m of graphProject) graphKeys[pKeyOf(m.id)] = 1;
      for (const tm of graphTask) graphKeys[tKeyOf(tm.id)] = 1;
      const graphTotal = graphProject.length + graphTask.length;
      const hasAnyMemory = memories.length > 0 || taskMemories.length > 0;

      let graphCenterKey = null;
      if (view === 'graph' && graphTotal > 0) {
        if (selectedMemKey && graphKeys[selectedMemKey]) {
          graphCenterKey = selectedMemKey;
        } else {
          const activeOrCandidate = graphProject.find((m) => m.status === 'active' || m.status === 'candidate');
          if (activeOrCandidate) graphCenterKey = pKeyOf(activeOrCandidate.id);
          else if (graphProject.length) graphCenterKey = pKeyOf(graphProject[0].id);
          else if (graphTask.length) graphCenterKey = tKeyOf(graphTask[0].id);
        }
      }
      const detailKey = view === 'graph' ? graphCenterKey : selectedMemKey;

      // relation count shown at the tree root
      const relSet = {};
      for (const m of graphProject) {
        const rel = projectRelations(m, idx);
        for (const t of rel.citedTasks.concat(rel.producedTasks)) relSet['t:' + t.id] = 1;
        if (rel.sourceTask) relSet['t:' + rel.sourceTask.id] = 1;
        for (const r of rel.reqs) relSet['r:' + r.id] = 1;
        if (rel.sourceReq) relSet['r:' + rel.sourceReq.id] = 1;
      }
      for (const tm of graphTask) if (tm.taskId) relSet['t:' + tm.taskId] = 1;
      const totalRelCount = Object.keys(relSet).length;

      // auto-select in list view
      React.useEffect(() => {
        if (view !== 'list') return;
        if (!selectionExists) {
          if (listKeys.length > 0) onSelectMem(listKeys[0]);
          return;
        }
        if (!selectionVisible && !keepHiddenFlowSelection && listKeys.length > 0) onSelectMem(listKeys[0]);
      }, [view, selectedMemKey, selectionExists, selectionVisible, keepHiddenFlowSelection, listKeyStr]);

      // auto-expand the selected memory (one relation layer) in the tree
      React.useEffect(() => {
        if (!selectedMemKey || String(selectedMemKey).indexOf('p:') !== 0) return;
        setTreeOpenKeys((prev) => {
          if (prev.has(selectedMemKey)) return prev;
          const next = new Set(prev);
          next.add(selectedMemKey);
          return next;
        });
      }, [selectedMemKey]);

      // keep zoom synced with measured fit until the user zooms manually
      React.useEffect(() => {
        if (!userZoomed) setZoom(fit);
      }, [fit, userZoomed]);

      const onFitScale = React.useCallback((scale) => {
        setFit((prev) => (Math.abs(prev - scale) > 0.005 ? scale : prev));
      }, []);

      const zoomBy = (delta) => {
        setUserZoomed(true);
        setZoom((z) => clamp(Math.round((z + delta) * 100) / 100, 0.4, 1.6));
      };
      const fitNow = () => {
        setUserZoomed(false);
        setZoom(fit);
      };
      const changeLayout = (layout) => {
        setGraphLayout(layout);
        setUserZoomed(false);
      };
      const toggleTreeOpenKey = (key) => {
        setTreeOpenKeys((prev) => {
          const next = new Set(prev);
          if (next.has(key)) next.delete(key); else next.add(key);
          return next;
        });
      };
      const toggleTreeGroup = (id) => setTreeGroupsOpen((prev) => Object.assign({}, prev, { [id]: prev[id] === false }));
      const toggleStarGroup = (id) => setStarGroups((prev) => Object.assign({}, prev, { [id]: prev[id] === false }));
      const expandAllTree = () => {
        setRootOpen(true);
        setTreeGroupsOpen({ active: true, candidate: true, task: true, superseded: true, archived: true });
        const next = new Set();
        for (const k of Object.keys(graphKeys)) next.add(k);
        setTreeOpenKeys(next);
      };
      const collapseAllTree = () => {
        setTreeOpenKeys(new Set());
        setTreeGroupsOpen({ active: false, candidate: false, task: false, superseded: false, archived: false });
      };

      const hasListFilters = kindFilter !== 'all' || moduleFilterMem !== 'all' || statusFilter !== 'all' || !!q;
      const hasGraphFilters = kindFilter !== 'all' || moduleFilterMem !== 'all' || !showSuperseded || showArchived || !!q;
      const clearFilters = () => {
        setKindFilter('all');
        setModuleFilterMem('all');
        setStatusFilter('all');
        setShowSuperseded(true);
        setShowArchived(false);
        setFocusTarget(null);
        if (memoryFlow) setMemoryFlow(null);
        if (q && clearQuery) clearQuery();
      };

      const openEdit = (mem) => setFormModal({ type: 'edit', memory: mem });
      const openSupersede = (mem) => setFormModal({ type: 'supersede', memory: mem });
      const openListMemory = (key) => {
        memListReturnRef.current = key;
        selectMemory(key);
        try {
          if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 860px)').matches) {
            setMobileDetail(true);
          }
        } catch (e) { /* ignore */ }
      };
      React.useEffect(() => { setMobileDetail(false); }, [view]);
      React.useEffect(() => {
        if (!detailRequest || !selectedMemKey || detailRequest.key !== selectedMemKey) return;
        try {
          if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 860px)').matches) {
            setMobileDetail(true);
          }
        } catch (e) { /* ignore */ }
      }, [detailRequest && detailRequest.nonce, selectedMemKey]);
      React.useEffect(() => {
        if (view !== 'list' || !mobileDetail) return undefined;
        const timer = setTimeout(() => {
          const root = memDetailRef.current;
          if (!root) return;
          const target = root.querySelector('.wh-mem-mobile-back') || root;
          try {
            if (target && typeof target.focus === 'function') target.focus();
          } catch (e) { /* ignore */ }
        }, 30);
        return () => clearTimeout(timer);
      }, [view, mobileDetail, detailKey]);
      React.useEffect(() => {
        if (view !== 'list' || mobileDetail || !returnFocus || !returnFocus.key) return;
        if (listKeys.indexOf(returnFocus.key) < 0) {
          setReturnFocus(null);
          return;
        }
        const el = document.getElementById(memoryCardDomId(returnFocus.key));
        if (el && typeof el.focus === 'function') {
          try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
          try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        }
        setReturnFocus(null);
      }, [view, mobileDetail, returnFocus, listKeyStr]);

      const recordFlow = (flow) => {
        if (!flow || !flow.id) return;
        const key = flow.key || pKeyOf(flow.id);
        setMemoryFlow(Object.assign({}, flow, { key }));
      };
      const selectMemory = (key) => {
        if (!key) return;
        setMemoryFlow((prev) => (prev && prev.key === key ? prev : null));
        onSelectMem(key);
      };
      const goToMemoryStatus = (status, key) => {
        const targetStatus = status || 'all';
        const targetKey = key || selectedMemKey;
        if (view !== 'list' && onViewChange) onViewChange('list');
        setStatusFilter(targetStatus);
        if (targetKey) onSelectMem(targetKey);
        setMobileDetail(false);
        setFocusTarget(targetKey ? { key: targetKey, status: targetStatus, nonce: Date.now() } : null);
      };
      // After a destination jump, focus the visible card once the target filter is rendered.
      // Narrow layouts leave mobileDetail first so we never try to focus a hidden list.
      React.useEffect(() => {
        if (view !== 'list' || !focusTarget || mobileDetail) return;
        if (statusFilter !== focusTarget.status) return;
        if (listKeys.indexOf(focusTarget.key) < 0) return;
        if (typeof document === 'undefined') {
          setFocusTarget(null);
          return;
        }
        const el = document.getElementById(memoryCardDomId(focusTarget.key));
        if (!el) return;
        try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        setFocusTarget(null);
      }, [view, focusTarget, statusFilter, mobileDetail, listKeyStr]);

      let formModalNode = null;
      if (formModal) {
        formModalNode = h(MemoryFormModal, {
          mode: formModal.type, memory: formModal.memory, act, modules,
          onClose: () => setFormModal(null),
          onCreated: (res) => {
            const result = res && res.result;
            const updated = result && result.memory;
            const id = (updated && updated.id) || pickResultId(res, 'W');
            if (formModal.type === 'supersede') {
              if (updated) {
                const key = pKeyOf(updated.id);
                recordFlow({
                  id: updated.id, key, kind: 'superseded-new',
                  oldId: (result.superseded && result.superseded.id) || '', to: 'active',
                });
                onSelectMem(key);
              }
            } else if (formModal.type === 'edit') {
              const target = updated || formModal.memory;
              const targetId = target && target.id;
              if (targetId) {
                const key = pKeyOf(targetId);
                const status = (updated && updated.status) || target.status || 'candidate';
                recordFlow({ id: targetId, key, kind: 'edited', status, to: status === 'candidate' ? 'candidate' : 'active' });
                onSelectMem(key);
              }
            } else if (id) {
              onSelectMem(pKeyOf(id));
            }
          },
        });
      }

      const detailPanel = h(MemoryDetailPanel, {
        memKey: detailKey, state, modules, act, busy, openTask, openReq, openSession,
        onEdit: openEdit, onSupersede: openSupersede,
        onSelectMemory: selectMemory,
        flow: memoryFlow && memoryFlow.key === detailKey ? memoryFlow : null,
        onFlow: recordFlow,
        onGoStatus: goToMemoryStatus,
        graphLabel: view === 'graph' ? (graphLayout === 'tree' ? '树形' : '星图') : null,
        onOpenInList: view === 'graph' ? () => onViewChange('list') : null,
        detailRef: memDetailRef,
        onMobileBack: view === 'list' ? () => {
          const key = memListReturnRef.current || detailKey;
          setMobileDetail(false);
          if (key) setReturnFocus({ key, nonce: Date.now() });
        } : null,
      });

      // ---------------- list view ----------------
      if (view === 'list') {
        const renderCard = (item) => {
          const selected = selectedMemKey === item.key;
          if (item.tm) {
            const tm = item.tm;
            return h('button', {
              key: item.key, type: 'button', id: memoryCardDomId(item.key), 'aria-pressed': selected,
              className: 'wh-mem-card wh-mem-card-button' + (selected ? ' selected' : ''),
              onClick: () => openListMemory(item.key),
            },
              h('span', { className: 'wh-mem-card-top' }, h(Chip, {}, '任务记忆'), h('span', { className: 'wh-mem-id' }, tm.id)),
              h('span', { className: 'wh-mem-card-title' }, tm.title),
              tm.content ? h('span', { className: 'wh-mem-card-text' }, memoryCardPreviewText(tm.content, 150, true)) : null,
              h('span', { className: 'wh-mem-card-src' }, '任务 ' + (tm.taskId || '—'), ' · ', tm.finalizedAt ? '自动定稿' : '自动维护', ' · ', fmtDateTime(tm.updatedAt || tm.createdAt)),
            );
          }
          const m = item.mem;
          const kindLabel = MEM_KINDS[m.kind] || m.kind;
          const srcBits = [];
          if (m.sourceTaskId) srcBits.push('来源 ' + m.sourceTaskId);
          else if (m.sourceRequirementId) srcBits.push('来源 ' + m.sourceRequirementId);
          if (m.status === 'active') srcBits.push('被引用 ' + memoryRefCount(m, idx) + ' 次');
          if (m.status === 'superseded' && m.supersededBy) srcBits.push('被 ' + m.supersededBy + ' 替代');
          srcBits.push(scopeLabelOf(m, modules));
          return h('button', {
            key: item.key, type: 'button', id: memoryCardDomId(item.key), 'aria-pressed': selected,
            className: 'wh-mem-card wh-mem-card-button ' + (m.status || '') + (selected ? ' selected' : ''),
            onClick: () => openListMemory(item.key),
          },
            h('span', { className: 'wh-mem-card-top' },
              h(Chip, { tone: m.status === 'candidate' ? 'amber' : m.kind === 'decision' ? 'accent' : m.kind === 'architecture' ? 'purple' : m.kind === 'pitfall' ? 'red' : undefined }, (m.status === 'candidate' ? '候选 · ' : '') + kindLabel),
              m.needsReview ? h(Chip, { tone: 'red' }, '待复核') : null,
              h('span', { className: 'wh-mem-id' }, m.id),
            ),
            h('span', { className: 'wh-mem-card-title' }, m.title),
            m.content ? h('span', { className: 'wh-mem-card-text' }, memoryCardPreviewText(m.content, 150)) : null,
            h('span', { className: 'wh-mem-card-src' }, srcBits.map((s, i) => h('span', { key: i }, (i > 0 ? '· ' : '') + s))),
          );
        };
        const movedNotice = flowHidden && flowInfo && memoryFlow
          ? h('div', { className: 'wh-mem-moved', role: 'status' },
              h('span', { className: 'wh-mem-moved-text' }, memoryFlow.id + ' ' + flowInfo.short + '，已从当前筛选移出；同一条详情仍保持选中。'),
              h('button', { type: 'button', className: 'wh-btn xs primary', onClick: () => goToMemoryStatus(flowInfo.to, memoryFlow.key) }, flowInfo.actionLabel),
            )
          : null;
        return h(React.Fragment, null,
          h('div', { className: 'wh-body wh-mem-body' + (mobileDetail ? ' mobile-detail' : '') },
            h('section', { className: 'wh-list-pane wh-mem-pane' },
              h('div', { className: 'wh-pane-head' },
                h('span', { className: 'wh-pane-title' }, '记忆'),
                h('span', { className: 'wh-pane-count' }, String(listItems.length) + ' 条'),
                h('div', { className: 'wh-seg', style: { marginLeft: 'auto' } },
                  h('button', { type: 'button', className: '', onClick: () => onViewChange('graph'), title: '切换到记忆图谱' }, '图谱'),
                ),
              ),
              h('div', { className: 'wh-filters' },
                h('select', { className: 'wh-fselect', value: kindFilter, title: '按类型筛选', 'aria-label': '按类型筛选', onChange: (e) => { setKindFilter(e.target.value); setFocusTarget(null); if (memoryFlow) setMemoryFlow(null); } },
                  h('option', { value: 'all' }, '全部类型'),
                  MEM_KIND_KEYS.map((k) => h('option', { key: k, value: k }, MEM_KINDS[k])),
                  h('option', { value: 'task' }, '任务记忆'),
                ),
                h('select', { className: 'wh-fselect', value: moduleFilterMem, title: '按模块筛选', 'aria-label': '按模块筛选', onChange: (e) => { setModuleFilterMem(e.target.value); setFocusTarget(null); if (memoryFlow) setMemoryFlow(null); } },
                  h('option', { value: 'all' }, '全部模块'),
                  h('option', { value: '__workspace__' }, '工作区通用'),
                  activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                ),
                h('select', { className: 'wh-fselect', value: statusFilter, title: '按状态筛选', 'aria-label': '按状态筛选', onChange: (e) => { setStatusFilter(e.target.value); setFocusTarget(null); if (memoryFlow) setMemoryFlow(null); } },
                  h('option', { value: 'all' }, '全部状态'),
                  h('option', { value: 'candidate' }, '待确认'),
                  h('option', { value: 'active' }, '生效中'),
                  h('option', { value: 'superseded' }, '已替代'),
                  h('option', { value: 'archived' }, '已归档'),
                ),
              ),
              h('div', { className: 'wh-scroll' },
                listItems.length === 0
                  ? (flowHidden && flowInfo && memoryFlow
                      ? h(Empty, {
                          title: flowInfo.emptyTitle,
                          hint: memoryFlow.id + ' 已不在当前筛选；同一条记忆的详情仍保持选中。也可以调整筛选或清除筛选查看其他记忆。',
                          children: h('div', { className: 'wh-empty-actions' },
                            h('button', { type: 'button', className: 'wh-btn sm primary', onClick: () => goToMemoryStatus(flowInfo.to, memoryFlow.key) }, flowInfo.actionLabel),
                            hasListFilters ? h('button', { type: 'button', className: 'wh-btn sm', onClick: clearFilters }, '清除筛选') : null,
                          ),
                        })
                      : h(Empty, {
                          title: hasAnyMemory ? '没有符合筛选的记忆' : '还没有记忆',
                          hint: hasAnyMemory ? '调整类型 / 模块 / 状态筛选；已归档记忆请把状态切到「已归档」查看，或清除筛选。' : '验收任务或提交结果时会自动沉淀候选记忆；也可以点击右上角「＋ 记忆」手动添加。',
                          children: hasListFilters ? h('div', { className: 'wh-empty-actions' }, h('button', { type: 'button', className: 'wh-btn sm', onClick: clearFilters }, '清除筛选')) : null,
                        }))
                  : h(React.Fragment, null,
                      movedNotice,
                      groups.filter((g) => g.items.length > 0).map((group) => h(React.Fragment, { key: group.id },
                        h('div', { className: 'wh-mem-group-title' + (group.tone === 'amber' ? ' amber' : '') },
                          group.title,
                          h('span', { className: 'n' }, String(group.items.length)),
                          group.note ? h('span', { className: 'wh-mem-group-note' }, group.note) : null,
                        ),
                        group.items.map(renderCard),
                      )),
                    ),
              ),
              h('div', { className: 'wh-list-foot' },
                h('div', { className: 'wh-list-hint', style: { margin: 0 } },
                  h('b', {}, '只替代 / 归档，不自动删除'), '。候选记忆确认后生效；编辑草稿不会生效；标记替代（直接生效）会立即启用新条目并让旧条目停止匹配。已替代条目仅作历史查阅，不参与匹配或注入；已归档记忆通过「状态 → 已归档」筛选查看，恢复后保持归档前状态。',
                ),
              ),
            ),
            detailPanel,
          ),
          formModalNode,
        );
      }

      // ---------------- graph view ----------------
      const toolbar = h('div', { className: 'wh-graph-toolbar' },
        h('span', { className: 'wh-viz-title' }, '记忆图谱'),
        h('div', { className: 'wh-seg', role: 'tablist', 'aria-label': '图谱布局' },
          [['tree', '树形'], ['star', '星图']].map(([k, label]) => h('button', { key: k, type: 'button', role: 'tab', 'aria-selected': graphLayout === k, className: graphLayout === k ? 'on' : '', onClick: () => changeLayout(k) }, label)),
        ),
        h('select', { className: 'wh-fselect', value: kindFilter, title: '按类型筛选', 'aria-label': '按类型筛选', onChange: (e) => setKindFilter(e.target.value) },
          h('option', { value: 'all' }, '全部类型'),
          MEM_KIND_KEYS.map((k) => h('option', { key: k, value: k }, MEM_KINDS[k])),
          h('option', { value: 'task' }, '任务记忆'),
        ),
        h('select', { className: 'wh-fselect', value: moduleFilterMem, title: '按模块筛选', 'aria-label': '按模块筛选', onChange: (e) => setModuleFilterMem(e.target.value) },
          h('option', { value: 'all' }, '全部模块'),
          h('option', { value: '__workspace__' }, '工作区通用'),
          activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
        ),
        h('button', { type: 'button', className: 'wh-viz-toggle' + (showSuperseded ? ' on' : ''), 'aria-pressed': showSuperseded, title: '显示 / 隐藏已替代记忆', onClick: () => setShowSuperseded((v) => !v) }, (showSuperseded ? '✓ ' : '') + '显示已替代'),
        h('button', { type: 'button', className: 'wh-viz-toggle' + (showArchived ? ' on' : ''), 'aria-pressed': showArchived, title: '显示 / 隐藏已归档记忆', onClick: () => setShowArchived((v) => !v) }, (showArchived ? '✓ ' : '') + '显示已归档'),
        h('span', { className: 'wh-spacer' }),
        graphLayout === 'tree'
          ? [
              h('button', { key: 'expand', type: 'button', className: 'wh-viz-btn', onClick: expandAllTree, disabled: graphTotal === 0 }, '展开全部'),
              h('button', { key: 'collapse', type: 'button', className: 'wh-viz-btn', onClick: collapseAllTree, disabled: graphTotal === 0 }, '收起全部'),
            ]
          : [
              h('div', { key: 'zoom', className: 'wh-viz-zoom' },
                h('button', { type: 'button', 'aria-label': '缩小', title: '缩小', onClick: () => zoomBy(-0.1) }, '−'),
                h('span', {}, Math.round(zoom * 100) + '%'),
                h('button', { type: 'button', 'aria-label': '放大', title: '放大', onClick: () => zoomBy(0.1) }, '＋'),
              ),
              h('button', { key: 'fit', type: 'button', className: 'wh-viz-btn', onClick: fitNow, title: '缩放到适应画布宽度' }, '适应'),
            ],
      );

      const graphCanvas = graphTotal === 0
        ? h(Empty, {
            title: hasAnyMemory ? (hasGraphFilters ? '当前筛选下没有可显示的记忆' : '没有可显示的记忆') : '还没有记忆',
            hint: hasAnyMemory ? '调整类型 / 模块筛选，或打开「显示已替代」「显示已归档」；也可以清除筛选查看全部。' : '验收任务、提交结果或需求收口时会自动沉淀候选记忆；也可以点击右上角「＋ 记忆」手动添加。',
            children: hasGraphFilters ? h('div', { className: 'wh-empty-actions' }, h('button', { type: 'button', className: 'wh-btn sm', onClick: clearFilters }, '清除筛选')) : null,
          })
        : graphLayout === 'tree'
          ? h(MemoryTreeGraph, {
              projectMems: graphProject, taskMems: graphTask, idx, modules, workspaceTitle: (workspace && workspace.title) || '',
              visibleKeys: graphKeys,
              selectedKey: selectedMemKey, onSelectMem: selectMemory, openTask, openReq,
              rootOpen, setRootOpen, groupsOpen: treeGroupsOpen, toggleGroup: toggleTreeGroup,
              openKeys: treeOpenKeys, toggleOpenKey: toggleTreeOpenKey, totalRelCount,
            })
          : h(MemoryStarGraph, {
              centerKey: graphCenterKey, idx, modules, visibleKeys: graphKeys,
              selectedKey: selectedMemKey, onSelectMem: selectMemory, openTask, openReq,
              groupsOpen: starGroups, toggleGroup: toggleStarGroup, zoom, onFitScale,
            });

      return h(React.Fragment, null,
        h('div', { className: 'wh-body' },
          h('div', { className: 'wh-graph-main' },
            toolbar,
            graphCanvas,
          ),
          detailPanel,
        ),
        formModalNode,
      );
    }

    // ------------------------------------------------------------------
    // History view (timeline | search)
    // ------------------------------------------------------------------
    function renderHighlightedSnippet(snippet, highlights) {
      const text = String(snippet == null ? '' : snippet);
      if (!text) return [];
      const ranges = [];
      for (const hRaw of asArray(highlights)) {
        const start = Number(hRaw && hRaw.start);
        const end = Number(hRaw && hRaw.end);
        if (!isFinite(start) || !isFinite(end)) continue;
        const s = clamp(Math.floor(start), 0, text.length);
        const e = clamp(Math.ceil(end), 0, text.length);
        if (e > s) ranges.push({ start: s, end: e });
      }
      ranges.sort((a, b) => a.start - b.start || b.end - a.end);
      const merged = [];
      for (const r of ranges) {
        const last = merged[merged.length - 1];
        if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
        else merged.push({ start: r.start, end: r.end });
      }
      if (merged.length === 0) return [text];
      const out = [];
      let pos = 0;
      merged.forEach((r, i) => {
        if (r.start > pos) out.push(text.slice(pos, r.start));
        out.push(h('mark', { key: 'm' + i }, text.slice(r.start, r.end)));
        pos = r.end;
      });
      if (pos < text.length) out.push(text.slice(pos));
      return out;
    }

    function HistoryView(props) {
      const { mode, setMode, state, modules, workspace, workspaceId, serverTime, openTask, openReq, openMemory, openSession } = props;
      const [typeFilter, setTypeFilter] = React.useState('all');
      const [levelFilter, setLevelFilter] = React.useState('key');
      const [modFilter, setModFilter] = React.useState('all');
      const [timeFilter, setTimeFilter] = React.useState('all');
      const [timelineFrom, setTimelineFrom] = React.useState('');
      const [timelineTo, setTimelineTo] = React.useState('');
      const [q, setQ] = React.useState('');
      const [committed, setCommitted] = React.useState('');
      const [loading, setLoading] = React.useState(false);
      const [error, setError] = React.useState('');
      const [result, setResult] = React.useState(null);
      const [searchModule, setSearchModule] = React.useState('all');
      const [searchTime, setSearchTime] = React.useState('all');
      const [searchFrom, setSearchFrom] = React.useState('');
      const [searchTo, setSearchTo] = React.useState('');
      const [searchFields, setSearchFields] = React.useState('all');
      const [includeArchived, setIncludeArchived] = React.useState(true);
      const seqRef = React.useRef(0);
      const inputRef = React.useRef(null);
      const activeModules = asArray(modules).filter((m) => !m.archivedAt);
      const events = asArray(state.events);
      const tasks = asArray(state.tasks);
      const memories = asArray(state.memories);
      const requirements = asArray(state.requirements);
      const todayKey = dayKeyOf(new Date());

      React.useEffect(() => {
        if (mode !== 'search') return undefined;
        const timer = setTimeout(() => {
          if (inputRef.current && typeof inputRef.current.focus === 'function') {
            try { inputRef.current.focus(); } catch (e) { /* ignore */ }
          }
        }, 50);
        return () => clearTimeout(timer);
      }, [mode]);

      // ----- timeline data -----
      const minAt = timeRangeStart(timeFilter);
      const timelineFromMs = timeFilter === 'custom' ? dateInputMs(timelineFrom, false) : null;
      const timelineToMs = timeFilter === 'custom' ? dateInputMs(timelineTo, true) : null;
      const filteredEvents = events.filter((ev) => {
        if (levelFilter !== 'all' && ev.level !== levelFilter) return false;
        if (typeFilter !== 'all' && ev.type !== typeFilter) return false;
        if (modFilter !== 'all' && ev.moduleId !== modFilter) return false;
        if (timeFilter === 'custom') {
          const at = toDate(ev.at);
          if (!at) return false;
          if (timelineFromMs !== null && at.getTime() < timelineFromMs) return false;
          if (timelineToMs !== null && at.getTime() > timelineToMs) return false;
        } else if (minAt) {
          const at = toDate(ev.at);
          if (!at || at.getTime() < minAt) return false;
        }
        return true;
      }).slice().sort(sortByAtDesc);
      const days = [];
      const dayMap = new Map();
      for (const ev of filteredEvents) {
        const d = toDate(ev.at);
        if (!d) continue;
        const key = dayKeyOf(d);
        let day = dayMap.get(key);
        if (!day) {
          day = { key, date: d, events: [] };
          dayMap.set(key, day);
          days.push(day);
        }
        day.events.push(ev);
      }
      const timelineFiltered = typeFilter !== 'all' || levelFilter !== 'key' || modFilter !== 'all' || timeFilter !== 'all';
      const clearTimelineFilters = () => {
        setTypeFilter('all');
        setLevelFilter('key');
        setModFilter('all');
        setTimeFilter('all');
        setTimelineFrom('');
        setTimelineTo('');
      };

      const runSearch = async (text) => {
        const query = String(text == null ? q : text).trim();
        if (!query) {
          setError('请输入搜索关键词');
          return;
        }
        if (!workspaceId) {
          setError('尚未选择工作区');
          return;
        }
        let customFrom = null;
        let customTo = null;
        if (searchTime === 'custom') {
          customFrom = dateInputMs(searchFrom, false);
          customTo = dateInputMs(searchTo, true);
          if (customFrom === null && customTo === null) {
            setError('请选择自定义时间范围的开始或结束日期');
            return;
          }
          if (customFrom !== null && customTo !== null && customFrom > customTo) {
            setError('开始日期不能晚于结束日期');
            return;
          }
        }
        const seq = seqRef.current + 1;
        seqRef.current = seq;
        setCommitted(query);
        setLoading(true);
        setError('');
        try {
          const payload = { workspaceId, query, limit: 20 };
          if (searchModule !== 'all') payload.module_id = searchModule;
          if (searchTime === 'custom') {
            if (customFrom !== null) payload.from = customFrom;
            if (customTo !== null) payload.to = customTo;
          } else if (searchTime !== 'all') {
            payload.time_range = searchTime;
          }
          payload.include_archived = includeArchived;
          if (searchFields !== 'all') {
            const choice = SEARCH_FIELD_CHOICES.find((item) => item[0] === searchFields);
            if (choice && choice[2]) payload.fields = choice[2];
          }
          const res = await postJson('/search', payload);
          if (seqRef.current !== seq) return;
          setResult({
            available: res.available !== false,
            complete: res.complete !== false,
            hasMore: !!res.hasMore,
            items: asArray(res.items),
          });
        } catch (e) {
          if (seqRef.current !== seq) return;
          setError(errText(e));
          setResult(null);
        } finally {
          if (seqRef.current === seq) setLoading(false);
        }
      };
      const submitSearch = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (loading) return;
        runSearch(q);
      };

      // ----- timeline rendering -----
      const renderEvent = (ev) => {
        const et = EVENT_TYPE[ev.type] || { label: ev.type || '事件', cls: 'cleanup' };
        const mod = ev.moduleId ? asArray(modules).find((m) => m.id === ev.moduleId) : null;
        let jump = null;
        if (ev.taskId) jump = { label: '打开任务 ↗', run: () => openTask(ev.taskId) };
        else if (ev.requirementId) jump = { label: '打开需求 ↗', run: () => openReq(ev.requirementId) };
        else if (ev.memoryId) jump = { label: '打开记忆 ↗', run: () => openMemory(ev.memoryId) };
        else if (ev.sessionId) jump = { label: '打开会话 ↗', run: () => openSession(ev.sessionId) };
        const showSessionLink = !!ev.sessionId && !(jump && jump.label === '打开会话 ↗');
        return h('div', { key: ev.id, className: 'wh-ev' + (ev.level === 'detail' ? ' detail' : '') },
          h('div', { className: 'wh-ev-time', title: fullTimeAttr(ev.at) }, fmtClock(ev.at)),
          h('div', { className: 'wh-ev-axis' }, h('span', { className: 'wh-ev-dot ' + et.cls })),
          h('div', { className: 'wh-ev-card' },
            h('div', { className: 'wh-ev-top' },
              h('span', { className: 'wh-ev-kind ' + et.cls }, et.label + (ev.label ? ' · ' + ev.label : '')),
              h('span', { className: 'wh-ev-title' }, ev.title || ev.label || ev.action || '事件'),
            ),
            ev.description ? h('div', { className: 'wh-ev-desc' }, ev.description) : null,
            h('div', { className: 'wh-ev-meta' },
              ev.taskId ? h(Chip, { tone: 'accent' }, ev.taskId) : null,
              ev.requirementId && !ev.taskId ? h(Chip, { tone: 'purple' }, ev.requirementId) : (ev.requirementId ? h(Chip, { tone: 'purple' }, '需求 ' + ev.requirementId) : null),
              ev.memoryId ? h(Chip, { tone: 'purple' }, ev.memoryId) : null,
              mod ? h(ModuleTag, { id: mod.id, modules }) : null,
              ev.actor && (ev.actor.label || ev.actor.kind) ? h(Chip, {}, (ev.actor.kind === 'subagent' ? '子代理 · ' : '') + (ev.actor.label || ev.actor.kind)) : null,
              ev.level === 'detail' ? h(Chip, {}, '细节') : null,
              showSessionLink ? h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => openSession(ev.sessionId) }, '会话 ↗') : null,
              jump ? h('button', { type: 'button', className: 'wh-ev-link', onClick: jump.run }, jump.label) : null,
            ),
          ),
        );
      };

      const typeLabel = typeFilter === 'all' ? '全部' : ((EVENT_TYPE[typeFilter] || {}).label || typeFilter);
      const levelLabel = levelFilter === 'all' ? '全部事件' : '关键事件';
      const modLabel = modFilter === 'all' ? '全部' : ((asArray(modules).find((m) => m.id === modFilter) || {}).name || modFilter);
      const timeLabel = timeFilter === 'all' ? '全部时间' : timeFilter === '24h' ? '近 24 小时' : timeFilter === '7d' ? '近 7 天' : timeFilter === '30d' ? '近 30 天' : '自定义 ' + (timelineFrom || '…') + ' 至 ' + (timelineTo || '…');
      const searchFieldLabel = ((SEARCH_FIELD_CHOICES.find((item) => item[0] === searchFields) || [])[1] || '字段：全部').replace('字段：', '');
      const searchTimeLabel = searchTime === 'all' ? '全部时间' : searchTime === '24h' ? '近 24 小时' : searchTime === '7d' ? '近 7 天' : searchTime === '30d' ? '近 30 天' : '自定义 ' + (searchFrom || '…') + ' 至 ' + (searchTo || '…');
      const searchModuleLabel = searchModule === 'all' ? '全部模块' : ((activeModules.find((m) => m.id === searchModule) || {}).name || searchModule);
      const searchFiltersActive = searchModule !== 'all' || searchTime !== 'all' || searchFields !== 'all' || includeArchived !== true;
      const todayTasks = tasks.filter((t) => !t.archivedAt && t.updatedAt && dayKeyOf(toDate(t.updatedAt) || new Date(0)) === todayKey).length;
      const reviewTasks = tasks.filter((t) => !t.archivedAt && t.status === 'review').length;
      const inProgressTasks = tasks.filter((t) => !t.archivedAt && t.status === 'in_progress').length;
      const blockedTasks = tasks.filter((t) => !t.archivedAt && t.status === 'blocked').length;
      const candidateMems = memories.filter((m) => m.status === 'candidate').length;
      const activeReqs = requirements.filter((r) => !r.archivedAt && (r.status === 'confirmed' || r.status === 'active')).length;

      let timelineContent = null;
      if (filteredEvents.length === 0) {
        timelineContent = h(Empty, {
          title: events.length === 0 ? '还没有工作事件' : '当前筛选下没有事件',
          hint: events.length === 0 ? '创建需求、任务，确认记忆或任务验收后，事件会按天汇总在这里。时间线只记录工作对象事件，不记录消息与工具调用。' : '调整对象、级别或模块筛选，查看其它事件。',
          children: timelineFiltered ? h('div', { className: 'wh-empty-actions' }, h('button', { type: 'button', className: 'wh-btn sm', onClick: clearTimelineFilters }, '清除筛选')) : null,
        });
      } else {
        timelineContent = days.map((day) => {
          const cnt = {};
          for (const ev of day.events) cnt[ev.type] = (cnt[ev.type] || 0) + 1;
          const parts = [];
          if (cnt.requirement) parts.push(cnt.requirement + ' 条需求');
          if (cnt.task) parts.push(cnt.task + ' 条任务');
          if (cnt.memory) parts.push(cnt.memory + ' 条记忆');
          if (cnt.cleanup) parts.push(cnt.cleanup + ' 条清理');
          const isToday = day.key === todayKey;
          const headerParts = isToday
            ? [inProgressTasks + ' 进行中', reviewTasks + ' 待验收', blockedTasks + ' 阻塞', candidateMems + ' 条候选记忆', day.events.length + ' 条事件']
            : parts;
          const wk = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][day.date.getDay()];
          return h('div', { key: day.key, className: 'wh-tl-day' },
            h('div', { className: 'wh-tl-day-head' },
              h('span', { className: 'wh-tl-date' }, fmtDayTitle(day.date)),
              h('span', { className: 'wh-tl-day-sub' }, wk),
              h('span', { className: 'wh-tl-day-stats' }, headerParts.filter(Boolean).map((p, i) => h('span', { key: i }, (i > 0 ? '· ' : '') + p))),
            ),
            day.events.map(renderEvent),
          );
        });
      }

      // ----- search rendering -----
      let searchContent = null;
      if (error) {
        searchContent = h('div', { className: 'wh-empty' },
          h('b', {}, '会话检索失败'),
          h('span', {}, error),
          h('div', { className: 'wh-empty-actions' },
            h('button', { type: 'button', className: 'wh-btn sm', onClick: () => runSearch(q), disabled: loading }, '重试'),
            h('button', { type: 'button', className: 'wh-btn sm ghost', onClick: () => setMode('timeline') }, '改用时间线'),
          ),
        );
      } else if (loading) {
        searchContent = h('div', { className: 'wh-empty' }, h('b', {}, '正在检索会话历史…'), h('span', {}, '关键词：「' + (q.trim() || committed) + '」，仅搜索当前工作区。'));
      } else if (!committed) {
        searchContent = h('div', { className: 'wh-empty' },
          h('b', {}, '搜索工作区会话历史'),
          h('span', {}, '复用 DSH 会话检索：按关键词搜索会话标题、消息与工具调用，结果仅限当前工作区（' + ((workspace && workspace.title) || '未选择') + '）。输入关键词后按回车或点击「搜索」。'),
          h('div', { className: 'wh-empty-actions' },
            h('button', { type: 'button', className: 'wh-btn sm ghost', onClick: () => setMode('timeline') }, '查看时间线'),
          ),
        );
      } else if (result && result.available === false) {
        searchContent = h('div', { className: 'wh-empty' },
          h('b', {}, '当前环境的会话检索服务不可用'),
          h('span', {}, '无法搜索历史会话；你仍可以在「时间线」查看需求、任务、记忆与清理的工作事件。'),
          h('div', { className: 'wh-empty-actions' }, h('button', { type: 'button', className: 'wh-btn sm', onClick: () => setMode('timeline') }, '时间线')),
        );
      } else if (result && result.items.length === 0) {
        searchContent = h('div', { className: 'wh-empty' },
          h('b', {}, '没有找到匹配的会话'),
          h('span', {}, '没有与「' + committed + '」匹配的结果' + (result.complete === false ? '（索引完整性未知）' : '') + '。可以尝试更短的关键词、放宽筛选，或换用时间线查看工作事件。'),
        );
      } else if (result) {
        searchContent = h(React.Fragment, null,
          h('div', { className: 'wh-inline-note' },
            h('span', { className: 'wh-inline-note-main' }, '找到 ' + result.items.length + ' 条结果' + (result.hasMore ? '（仅显示前 ' + result.items.length + ' 条，可缩小关键词范围）' : '')),
            result.hasMore ? h(Chip, { tone: 'amber' }, '结果已截断') : h(Chip, { tone: 'good' }, '已返回全部命中'),
            result.complete === false ? h(Chip, { tone: 'amber', title: '索引可能尚未覆盖全部历史会话' }, '索引完整性未知') : null,
          ),
          result.items.map((item, i) => {
            const match = item.match || {};
            const fieldLabel = SEARCH_FIELD_LABEL[match.field] || match.field || '匹配';
            const timeValue = match.time || item.createdAt;
            const openIt = () => openSession(item.sessionId);
            const hitRecord = asArray(state && state.sessionRecords).find((r) => r.id === item.sessionId) || null;
            const hitTitle = item.title || (hitRecord && hitRecord.title) || ('会话 ' + shortId(item.sessionId));
            const rel = item.relations || {};
            const relNodes = [];
            if (asArray(rel.tasks).length > 0) {
              relNodes.push(h('span', { key: 'lt', className: 'lbl' }, '任务'));
              for (const t of asArray(rel.tasks).slice(0, 4)) {
                relNodes.push(h('button', {
                  key: 't:' + t.id, type: 'button', className: 'wh-chip accent linklike', title: t.title || t.id,
                  onClick: (e) => { e.stopPropagation(); openTask(t.id); },
                }, t.id));
              }
            }
            if (asArray(rel.requirements).length > 0) {
              relNodes.push(h('span', { key: 'lr', className: 'lbl' }, '需求'));
              for (const r of asArray(rel.requirements).slice(0, 3)) {
                relNodes.push(h('button', {
                  key: 'r:' + r.id, type: 'button', className: 'wh-chip purple linklike', title: r.title || r.id,
                  onClick: (e) => { e.stopPropagation(); openReq(r.id); },
                }, r.id));
              }
            }
            if (asArray(rel.modules).length > 0) {
              relNodes.push(h('span', { key: 'lm', className: 'lbl' }, '模块'));
              for (const m of asArray(rel.modules).slice(0, 3)) {
                relNodes.push(h('span', { key: 'm:' + m.id, className: 'wh-chip', title: m.description || '' }, m.name));
              }
            }
            if (asArray(rel.memories).length > 0) {
              relNodes.push(h('span', { key: 'lmem', className: 'lbl' }, '记忆'));
              for (const m of asArray(rel.memories).slice(0, 4)) {
                const tone = m.status === 'active' ? 'good' : m.status === 'candidate' ? 'amber' : '';
                const roleText = m.role === 'source' ? '来源' : m.role === 'cited' ? '引用' : m.role === 'produced' ? '产出' : m.role === 'task' ? '任务记忆' : '';
                relNodes.push(h('button', {
                  key: 'mem:' + m.id, type: 'button', className: 'wh-chip linklike' + (tone ? ' ' + tone : ''),
                  title: (m.title || m.id) + (roleText ? ' · ' + roleText : ''),
                  onClick: (e) => { e.stopPropagation(); openMemory(m.id); },
                }, m.id));
              }
            }
            return h('div', {
              key: item.sessionId + ':' + i, className: 'wh-hit-card', role: 'button', tabIndex: 0,
              'aria-label': '打开会话 ' + hitTitle,
              onClick: openIt, onKeyDown: onEnterKey(openIt),
            },
              h('div', { className: 'wh-hit-top' },
                h(Chip, { tone: 'accent' }, fieldLabel),
                h('span', { className: 'wh-hit-title', title: hitTitle }, hitTitle),
                h('span', { className: 'wh-hit-time', title: fullTimeAttr(timeValue) }, fmtDateTime(timeValue)),
              ),
              h('div', { className: 'wh-hit-snippet' }, renderHighlightedSnippet(match.snippet, match.highlights)),
              h('div', { className: 'wh-hit-meta' },
                h('span', { className: 'wh-chip mono' }, '会话 ' + shortId(item.sessionId)),
                item.parentSessionId ? h(Chip, { tone: 'purple' }, '子代理会话') : null,
                item.archived ? h(Chip, { tone: 'amber' }, '已归档') : null,
                item.cwd ? h('span', { className: 'wh-muted', title: item.cwd, style: { fontFamily: 'var(--wh-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '240px' } }, item.cwd) : null,
                match.seq != null && match.snippet ? h('button', { type: 'button', className: 'wh-btn xs', onClick: (e) => { e.stopPropagation(); locateSearchHit(item); } }, '定位消息') : null,
                h('button', { type: 'button', className: 'wh-btn xs wh-hit-open', onClick: (e) => { e.stopPropagation(); openIt(); } }, '打开会话 ↗'),
              ),
              relNodes.length > 0 ? h('div', { className: 'wh-hit-relations', onKeyDown: (e) => e.stopPropagation() }, relNodes) : null,
            );
          }),
        );
      }

      return h('div', { className: 'wh-history-body' },
        h('div', { className: 'wh-hist-main' },
          mode === 'timeline'
            ? h(React.Fragment, null,
                h('div', { className: 'wh-hist-facets' },
                  h('select', { className: 'wh-fselect', value: typeFilter, title: '按对象类型筛选', 'aria-label': '按对象类型筛选', onChange: (e) => setTypeFilter(e.target.value) },
                    h('option', { value: 'all' }, '对象：全部'),
                    h('option', { value: 'requirement' }, '需求'),
                    h('option', { value: 'task' }, '任务'),
                    h('option', { value: 'memory' }, '记忆'),
                    h('option', { value: 'cleanup' }, '清理'),
                  ),
                  h('select', { className: 'wh-fselect', value: levelFilter, title: '按事件级别筛选', 'aria-label': '按事件级别筛选', onChange: (e) => setLevelFilter(e.target.value) },
                    h('option', { value: 'key' }, '级别：关键事件'),
                    h('option', { value: 'all' }, '级别：全部事件'),
                  ),
                  activeModules.length > 0 ? h('select', { className: 'wh-fselect', value: modFilter, title: '按模块筛选', 'aria-label': '按模块筛选', onChange: (e) => setModFilter(e.target.value) },
                    h('option', { value: 'all' }, '模块：全部'),
                    activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                  ) : null,
                  h('select', { className: 'wh-fselect', value: timeFilter, title: '按时间筛选', 'aria-label': '按时间筛选', onChange: (e) => setTimeFilter(e.target.value) },
                    h('option', { value: 'all' }, '时间：全部'),
                    h('option', { value: '24h' }, '时间：近 24 小时'),
                    h('option', { value: '7d' }, '时间：近 7 天'),
                    h('option', { value: '30d' }, '时间：近 30 天'),
                    h('option', { value: 'custom' }, '时间：自定义'),
                  ),
                  timeFilter === 'custom' ? h(React.Fragment, null,
                    h('input', { type: 'date', className: 'wh-fselect', value: timelineFrom, 'aria-label': '时间线开始日期', title: '开始日期', onChange: (e) => setTimelineFrom(e.target.value) }),
                    h('span', { style: { fontSize: '11px', color: 'var(--wh-muted)' } }, '至'),
                    h('input', { type: 'date', className: 'wh-fselect', value: timelineTo, 'aria-label': '时间线结束日期', title: '结束日期', onChange: (e) => setTimelineTo(e.target.value) }),
                  ) : null,
                  timelineFiltered ? h('button', { type: 'button', className: 'wh-btn xs', onClick: clearTimelineFilters }, '清除筛选') : null,
                  h('span', { className: 'wh-hist-count' }, filteredEvents.length + ' 条事件 · ' + days.length + ' 天 · 已同步到 ' + (fmtClock(serverTime) || '—')),
                ),
                h('div', { className: 'wh-hist-scroll' }, timelineContent),
              )
            : h(React.Fragment, null,
                h('form', { className: 'wh-hist-search-form', onSubmit: submitSearch },
                  h('div', { className: 'wh-hist-search-box' },
                    h('span', { 'aria-hidden': true, style: { fontSize: '14px' } }, '⌕'),
                    h('input', {
                      ref: inputRef, value: q, type: 'search',
                      placeholder: '搜索当前工作区的会话标题、消息与工具调用…',
                      'aria-label': '搜索历史会话',
                      onChange: (e) => setQ(e.target.value),
                    }),
                  ),
                  h('button', { type: 'submit', className: 'wh-btn primary', disabled: loading || !q.trim() }, loading ? '搜索中…' : '搜索'),
                ),
                h('div', { className: 'wh-hist-facets wh-hist-search-filters' },
                  h('select', { className: 'wh-fselect', value: searchFields, title: '搜索字段', 'aria-label': '搜索字段', onChange: (e) => setSearchFields(e.target.value) },
                    SEARCH_FIELD_CHOICES.map((item) => h('option', { key: item[0], value: item[0] }, item[1])),
                  ),
                  activeModules.length > 0 ? h('select', { className: 'wh-fselect', value: searchModule, title: '按模块筛选搜索结果', 'aria-label': '按模块筛选搜索结果', onChange: (e) => setSearchModule(e.target.value) },
                    h('option', { value: 'all' }, '模块：全部'),
                    activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                  ) : null,
                  h('select', { className: 'wh-fselect', value: searchTime, title: '搜索时间范围', 'aria-label': '搜索时间范围', onChange: (e) => setSearchTime(e.target.value) },
                    h('option', { value: 'all' }, '时间：全部'),
                    h('option', { value: '24h' }, '时间：近 24 小时'),
                    h('option', { value: '7d' }, '时间：近 7 天'),
                    h('option', { value: '30d' }, '时间：近 30 天'),
                    h('option', { value: 'custom' }, '时间：自定义'),
                  ),
                  searchTime === 'custom' ? h(React.Fragment, null,
                    h('input', { type: 'date', className: 'wh-fselect', value: searchFrom, 'aria-label': '搜索开始日期', title: '开始日期', onChange: (e) => setSearchFrom(e.target.value) }),
                    h('span', { style: { fontSize: '11px', color: 'var(--wh-muted)' } }, '至'),
                    h('input', { type: 'date', className: 'wh-fselect', value: searchTo, 'aria-label': '搜索结束日期', title: '结束日期', onChange: (e) => setSearchTo(e.target.value) }),
                  ) : null,
                  h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: 'var(--wh-text2)', cursor: 'pointer' } },
                    h('input', { type: 'checkbox', checked: includeArchived, onChange: (e) => setIncludeArchived(e.target.checked) }),
                    '含归档会话',
                  ),
                  searchFiltersActive ? h('button', { type: 'button', className: 'wh-btn xs', onClick: () => { setSearchModule('all'); setSearchTime('all'); setSearchFrom(''); setSearchTo(''); setSearchFields('all'); setIncludeArchived(true); } }, '重置筛选') : null,
                ),
                h('div', { className: 'wh-hist-scroll' }, searchContent),
              ),
        ),
        mode === 'timeline'
          ? h('aside', { className: 'wh-hist-aside' },
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '今日摘要'),
                h(ArtRow, { label: '任务有更新' }, todayTasks + ' 个'),
                h(ArtRow, { label: '待验收' }, reviewTasks + ' 个'),
                h(ArtRow, { label: '候选记忆' }, candidateMems + ' 条'),
                h(ArtRow, { label: '推进中需求' }, activeReqs + ' 个'),
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '事件范围'),
                h(ArtRow, { label: '工作区' }, (workspace && workspace.title) || '—'),
                h(ArtRow, { label: '对象' }, typeLabel),
                h(ArtRow, { label: '级别' }, levelLabel),
                h(ArtRow, { label: '模块' }, modLabel),
                h(ArtRow, { label: '时间' }, timeLabel),
                h(ArtRow, { label: '数据来源' }, '本地事件日志'),
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '提示'),
                h('p', { className: 'wh-hist-note' }, '时间线只记录工作对象事件（需求 / 任务 / 记忆 / 清理）。模型与工具的执行细节在会话「轨迹」里；要找具体内容，请切到「搜索」。'),
                h('div', { style: { marginTop: '8px' } }, h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => setMode('search') }, '切到搜索 →')),
              ),
            )
          : h('aside', { className: 'wh-hist-aside' },
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '搜索范围'),
                h(ArtRow, { label: '工作区' }, (workspace && workspace.title) || '—'),
                h(ArtRow, { label: '搜索字段' }, searchFieldLabel),
                h(ArtRow, { label: '模块' }, searchModuleLabel),
                h(ArtRow, { label: '时间' }, searchTimeLabel),
                h(ArtRow, { label: '归档会话' }, includeArchived ? '包含' : '不包含'),
                h(ArtRow, { label: '条数上限' }, '20 条 / 次'),
                h(ArtRow, { label: '当前关键词' }, committed || '—'),
              ),
              h('div', { className: 'wh-aside-card' },
                h('h3', { className: 'wh-sec-title' }, '提示'),
                h('p', { className: 'wh-hist-note' }, '搜索复用 DSH 会话检索索引，只读，不修改会话内容；点击结果卡片可打开对应会话。结果下方的任务、需求、模块与记忆标签来自工作区数据中的会话来源与引用关系，可直接点击跳转。'),
                h('div', { style: { marginTop: '8px' } }, h('button', { type: 'button', className: 'wh-btn linklike', onClick: () => setMode('timeline') }, '回到时间线 →')),
              ),
            ),
      );
    }

    // ------------------------------------------------------------------
    // Global page: Workspace Hub
    // ------------------------------------------------------------------
    // ------------------------------------------------------------------
    // v4: workspace management modal
    // ------------------------------------------------------------------
    function WorkspaceManagerModal({ allWorkspaces, currentWorkspaceId, onClose, onSaved }) {
      const all = asArray(allWorkspaces);
      const [draft, setDraft] = React.useState(function () {
        const d = {};
        for (const w of all) if (w.mode === 'manual' || w.mode === 'auto') d[w.id] = w.mode;
        return d;
      });
      const [addOpen, setAddOpen] = React.useState(false);
      const [picked, setPicked] = React.useState({});
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState('');
      const managed = all.filter((w) => draft[w.id]);
      const available = all.filter((w) => !draft[w.id]);
      const pickedIds = Object.keys(picked).filter((id) => picked[id]);
      const hasChanges = all.some((w) => {
        const old = w.mode === 'manual' || w.mode === 'auto' ? w.mode : null;
        return old !== (draft[w.id] || null);
      });

      const togglePicked = (id, checked) => {
        setPicked((prev) => Object.assign({}, prev, { [id]: checked }));
      };
      const addSelected = () => {
        if (pickedIds.length === 0) return;
        setDraft((prev) => {
          const next = Object.assign({}, prev);
          for (const id of pickedIds) next[id] = 'manual';
          return next;
        });
        setPicked({});
        setAddOpen(false);
      };
      const save = async () => {
        const changes = {};
        for (const w of all) {
          const old = w.mode === 'manual' || w.mode === 'auto' ? w.mode : null;
          const next = draft[w.id] || null;
          if (old !== next) changes[w.id] = next;
        }
        if (Object.keys(changes).length === 0) { onClose(); return; }
        setSaving(true);
        setError('');
        try {
          const res = await postJson('/workspace-modes', { modes: changes });
          onSaved(res);
        } catch (e) {
          setSaving(false);
          setError(errText(e));
        }
      };

      const footer = addOpen
        ? [
            h('button', { key: 'back', type: 'button', className: 'wh-btn', onClick: () => { setAddOpen(false); setPicked({}); } }, '返回'),
            h('button', { key: 'add', type: 'button', className: 'wh-btn primary', disabled: saving || pickedIds.length === 0, onClick: addSelected }, '添加所选' + (pickedIds.length ? '（' + pickedIds.length + '）' : '')),
          ]
        : [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: onClose }, '取消'),
            h('button', { key: 'save', type: 'button', className: 'wh-btn primary', disabled: saving || !hasChanges, onClick: save }, saving ? '保存中…' : '保存'),
          ];

      const body = addOpen
        ? h(React.Fragment, null,
            h('div', { className: 'wh-wsm-intro' }, '从 DSH 已有工作区中选择要纳入任务中心管理的工作区。这里不会新建或删除 DSH 工作区；新纳入的工作区默认是「手动」，添加后还需点「保存」才会生效。'),
            available.length === 0
              ? h('div', { className: 'wh-wsm-empty' }, 'DSH 中没有尚未纳入的工作区：所有工作区都已纳入，或还没有在 DSH 中创建工作区。')
              : available.map((w) => h('label', { key: w.id, className: 'wh-wsm-addrow' },
                  h('input', { type: 'checkbox', checked: !!picked[w.id], onChange: (e) => togglePicked(w.id, e.target.checked) }),
                  h('span', { style: { minWidth: 0 } },
                    h('div', { className: 'wh-wsm-title' }, w.title || w.id, w.path ? h('span', { className: 'wh-wsm-path' }, w.path) : null),
                    h('div', { className: 'wh-wsm-stats' }, '当前未纳入任务中心管理'),
                  ),
                )),
            h('div', { className: 'wh-wsm-footnote' }, '可以一次选择多个工作区；只把需要任务中心跟踪的项目纳入，临时聊天目录可以保持不纳入。'),
          )
        : h(React.Fragment, null,
            h('div', { className: 'wh-wsm-intro' }, '这里只设置任务中心要管理哪些工作区，以及采用「手动」还是「自动记录」。工作区本身的添加、删除和目录仍由 DSH 管理。移出管理只会停止任务中心显示与追踪，不会删除已有任务、需求、记忆或会话记录。'),
            h('div', { className: 'wh-wsm-toolbar' },
              h('span', {}, '已纳入管理的工作区 ' + managed.length),
              h('button', { type: 'button', className: 'wh-btn sm', disabled: saving, onClick: () => { setPicked({}); setAddOpen(true); } }, '＋ 新增工作区'),
            ),
            managed.length === 0
              ? h('div', { className: 'wh-wsm-empty' }, '还没有纳入任务中心的工作区。点右上角「＋ 新增工作区」从 DSH 已有工作区中选择。')
              : managed.map((w) => h('div', { key: w.id, className: 'wh-wsm-row' },
                  h('div', { className: 'wh-wsm-top' },
                    h('div', { className: 'wh-wsm-main' },
                      h('div', { className: 'wh-wsm-title' },
                        w.title || w.id,
                        w.id === currentWorkspaceId ? h(Chip, { tone: 'accent' }, '当前工作区') : null,
                        w.path ? h('span', { className: 'wh-wsm-path' }, w.path) : null,
                      ),
                      h('div', { className: 'wh-wsm-stats' }, w.mode === 'auto' ? '自动记录：新的顶层会话会进入会话台账' : '手动：不自动记录新会话，仍可手动建任务或显式认领'),
                    ),
                    h('div', { className: 'wh-wsm-mode', role: 'group', 'aria-label': (w.title || w.id) + ' 的任务中心模式' },
                      [['manual', '手动'], ['auto', '自动记录']].map(([value, label]) => h('button', {
                        key: value, type: 'button', disabled: saving,
                        className: 'wh-wsm-modebtn' + (draft[w.id] === value ? ' on' : ''),
                        'aria-pressed': draft[w.id] === value,
                        onClick: () => setDraft((prev) => Object.assign({}, prev, { [w.id]: value })),
                      }, label)),
                    ),
                  ),
                  w.id === currentWorkspaceId
                    ? null
                    : h('button', { type: 'button', className: 'wh-wsm-remove', disabled: saving, onClick: () => setDraft((prev) => { const next = Object.assign({}, prev); delete next[w.id]; return next; }) }, '移出管理'),
                )),
            h('div', { className: 'wh-wsm-footnote' }, '没有批量操作；新增、移出或切换模式都先改草稿，点击「保存」后生效。当前工作区不能移出管理。'),
          );

      return h(Dialog, {
        title: addOpen ? '新增工作区' : '管理工作区',
        subtitle: addOpen ? '从 DSH 已有工作区中选择要纳入任务中心管理的工作区' : '任务中心 · 只列出已纳入管理的工作区',
        onClose,
        width: 700,
        footer,
      },
        h(React.Fragment, null,
          body,
          error ? h('div', { className: 'wh-form-error', role: 'alert', style: { marginTop: '8px' } }, error) : null,
        ),
      );
    }

    // ------------------------------------------------------------------
    // v4: session ledger tab
    // ------------------------------------------------------------------
    function SessionsView({ state, sessions, query, openTask, openReq, openSession, openMemory, act, busy }) {
      const records = asArray(state && state.sessionRecords).slice().sort(byUpdatedDesc);
      const links = asArray(state && state.sessionLinks);
      const memories = asArray(state && state.sessionMemories);
      const idx = indexState(state);
      const modules = asArray(state && state.modules).filter((m) => !m.archivedAt);
      const [statusFilter, setStatusFilter] = React.useState('all');
      const [localSearch, setLocalSearch] = React.useState('');
      const [selectedId, setSelectedId] = React.useState(null);
      const [mobileDetail, setMobileDetail] = React.useState(false);
      const [showAllMemories, setShowAllMemories] = React.useState(false);
      const [proposeModal, setProposeModal] = React.useState(null);
      const [archiveModal, setArchiveModal] = React.useState(null);
      const [notice, setNotice] = React.useState(null);
      const [focusCard, setFocusCard] = React.useState(null);
      const sessionDetailRef = React.useRef(null);
      const q = (localSearch.trim() || String(query || '').trim()).toLowerCase();
      const memoryRows = (sessionId) => memories
        .filter((m) => m.sessionId === sessionId && !m.archivedAt)
        .slice()
        .sort(byUpdatedDesc);
      const statusMatch = (r) => statusFilter === 'all' || (statusFilter === 'archived' ? !!r.archivedAt : !r.archivedAt);
      const filtered = records.filter((r) => {
        if (!statusMatch(r)) return false;
        if (!q) return true;
        const parts = [currentSessionTitle(r, sessions), r.lastMessage, r.firstMessage, r.id];
        for (const l of links.filter((x) => x.sessionId === r.id)) {
          const target = l.targetType === 'task' ? idx.taskMap.get(l.targetId) : idx.reqMap.get(l.targetId);
          parts.push(l.targetId, l.relation, target ? target.title : '');
        }
        for (const m of memories.filter((x) => x.sessionId === r.id)) {
          parts.push(m.id, sessionMemoryTitle(m, m.targetTaskId ? idx.taskMap.get(m.targetTaskId) : null), m.title, m.content);
        }
        return parts.join(' ').toLowerCase().indexOf(q) >= 0;
      });
      const filteredKey = filtered.map((r) => r.id).join('|');
      React.useEffect(() => {
        if (!selectedId || !filtered.some((r) => r.id === selectedId)) {
          setSelectedId(filtered.length > 0 ? filtered[0].id : null);
          setMobileDetail(false);
          setShowAllMemories(false);
        }
      }, [selectedId, filteredKey]);
      React.useEffect(() => {
        if (mobileDetail || !focusCard) return;
        if (typeof document === 'undefined') { setFocusCard(null); return; }
        const el = document.getElementById('wh-session-card-' + focusCard.id);
        if (!el) return;
        try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        setFocusCard(null);
      }, [mobileDetail, focusCard, filteredKey]);
      React.useEffect(() => {
        if (!mobileDetail) return undefined;
        const timer = setTimeout(() => {
          const root = sessionDetailRef.current;
          if (!root) return;
          const target = root.querySelector('.wh-session-mobile-back') || root;
          try {
            if (target && typeof target.focus === 'function') target.focus();
          } catch (e) { /* ignore */ }
        }, 30);
        return () => clearTimeout(timer);
      }, [mobileDetail, selectedId]);
      React.useEffect(() => { setNotice(null); setShowAllMemories(false); }, [selectedId]);
      const selected = records.find((r) => r.id === selectedId) || null;
      const openRecord = (record) => {
        setSelectedId(record.id);
        setNotice(null);
        setShowAllMemories(false);
        if (isNarrowViewport()) setMobileDetail(true);
      };
      const backToList = () => {
        const id = selectedId;
        setMobileDetail(false);
        if (id) setFocusCard({ id, nonce: Date.now() });
      };
      const clearFilters = () => {
        setLocalSearch('');
        setStatusFilter('all');
      };
      const sessionChip = (r) => (r.archivedAt
        ? h(Chip, { tone: 'amber' }, '已归档')
        : (r.ignored ? h(Chip, { tone: 'amber' }, '不跟踪') : (r.modeAtStart === 'auto' ? h(Chip, { tone: 'good' }, '持续记录') : h(Chip, { tone: 'accent' }, '手动台账'))));
      const openProposeSessionNote = (memory, record) => {
        const task = memory.targetTaskId ? idx.taskMap.get(memory.targetTaskId) : null;
        setProposeModal({
          sessionId: record.id, noteId: memory.id,
          title: sessionMemoryTitle(memory, task), content: memory.content || '',
          kind: memory.kind === 'decision' ? 'decision' : 'summary',
          scope: 'workspace', moduleId: '', error: '',
        });
      };
      const submitProposeSessionNote = async () => {
        if (!proposeModal) return;
        const title = String(proposeModal.title || '').trim();
        const content = String(proposeModal.content || '').trim();
        if (!title) { setProposeModal((prev) => Object.assign({}, prev, { error: '请填写项目记忆候选标题' })); return; }
        if (!content) { setProposeModal((prev) => Object.assign({}, prev, { error: '请填写项目记忆候选内容' })); return; }
        if (proposeModal.scope === 'module' && !proposeModal.moduleId) {
          setProposeModal((prev) => Object.assign({}, prev, { error: '请选择适用模块' }));
          return;
        }
        const payload = { session_id: proposeModal.sessionId, id: proposeModal.noteId, title, content, kind: proposeModal.kind, scope: proposeModal.scope };
        if (proposeModal.scope === 'module') payload.module_id = proposeModal.moduleId;
        const res = await act('session.propose_memory', payload, '已提议为项目记忆候选（待确认）');
        if (res) {
          setProposeModal(null);
          setNotice({ id: proposeModal.sessionId, tone: 'good', text: '已提议：项目记忆候选 · 待确认；可在这里查看项目记忆当前状态。' });
        }
      };
      const openArchivePreview = (record) => {
        const preview = archiveSummaryPreview(record, state, sessions);
        setArchiveModal({ sessionId: record.id, title: preview.title, content: preview.content, kind: 'summary', error: '' });
      };
      const submitArchivePreview = async () => {
        if (!archiveModal) return;
        const title = String(archiveModal.title || '').trim();
        const content = String(archiveModal.content || '').trim();
        if (!title) { setArchiveModal((prev) => Object.assign({}, prev, { error: '请填写归档摘要候选标题' })); return; }
        if (!content) { setArchiveModal((prev) => Object.assign({}, prev, { error: '请填写归档摘要候选内容' })); return; }
        const res = await act('session.propose_archive_summary', { session_id: archiveModal.sessionId, title, content, kind: 'summary' }, '已创建归档摘要候选（待确认）');
        if (res) {
          setArchiveModal(null);
          setNotice({ id: archiveModal.sessionId, tone: 'good', text: '已创建归档摘要候选（待确认），不会自动生效。' });
        }
      };
      const backfillSnapshot = async (record) => {
        const res = await act('session.backfill_archive_snapshot', { session_id: record.id }, '已按需补录私有归档快照（不创建候选）');
        if (res) setNotice({ id: record.id, tone: 'info', text: '已按需补录私有归档快照 ' + (res.snapshot ? res.snapshot.id : '') + '；不创建项目记忆候选，再次进入显示同一份快照。' });
      };
      const archiveSessionRecord = async (record) => {
        const res = await act('session.set_archived', { session_id: record.id, archived: true }, '会话已归档，已生成私有归档快照');
        if (res) setNotice({
          id: record.id, tone: 'info',
          text: res.hostSynced === false
            ? '已更新任务中心台账并生成私有归档快照；DSH 中未找到对应真实会话，归档列表未改动。'
            : '会话已在 DSH 归档，任务中心台账与快照已同步；同一会话只保留一份私有归档快照，可随时恢复会话。',
        });
      };
      const restoreSessionRecord = async (record) => {
        const res = await act('session.restore', { session_id: record.id }, '会话已恢复可用；任务与记忆状态未改变');
        if (res) setNotice({
          id: record.id, tone: 'good',
          text: (res.hostSynced === false
            ? '已恢复任务中心台账；DSH 中未找到对应真实会话，未改动 DSH 归档列表。'
            : '会话已在 DSH 恢复可用。')
            + '不重开关联任务，不改变项目记忆或候选状态，已有归档快照与提议记录保留。',
        });
      };
      const generatePrivateSummary = async (record) => {
        const res = await act('session.summarize', { session_id: record.id });
        if (res) {
          setNotice({
            id: record.id, tone: 'info',
            text: res.already ? '已存在内容相同的会话私有摘要候选。' : '已生成会话私有摘要候选；仅本会话与用户可见，不自动共享、不自动提议。',
          });
        }
      };

      let detailNode = null;
      if (!selected) {
        detailNode = h(Empty, {
          title: '选择一条会话查看详情',
          hint: records.length === 0 ? '还没有会话记录。自动记录工作区里的新会话会在第一条用户消息后出现在这里。' : '从左侧列表选择会话，查看关联任务、私有记忆与归档快照。',
        });
      } else {
        const selectedTitle = currentSessionTitle(selected, sessions);
        const myLinks = links.filter((l) => l.sessionId === selected.id);
        const myMemories = memoryRows(selected.id);
        const visibleMemories = showAllMemories ? myMemories : myMemories.slice(0, 3);
        const snapshot = selected.archiveSnapshot || null;
        const summaryCandidate = snapshot && snapshot.summaryCandidateId
          ? asArray(state.memories).find((m) => m.id === snapshot.summaryCandidateId) || null
          : null;
        const myNotice = notice && notice.id === selected.id ? notice : null;
        const memoryCards = visibleMemories.map((m) => {
          const task = m.targetTaskId ? idx.taskMap.get(m.targetTaskId) : null;
          const proposal = sessionMemoryProposalState(m, state);
          const meta = [
            h(Chip, { key: 'kind', tone: 'purple' }, SESSION_MEM_KINDS[m.kind] || m.kind || '笔记'),
            h('span', { key: 'id', className: 'wh-mem-id', title: '会话私有记忆编号' }, m.id),
            m.autoSummary ? h(Chip, { key: 'auto', tone: 'good', title: '系统按当前任务或会话整理的私有摘要' }, '自动摘要') : null,
            m.inheritedFrom ? h(Chip, { key: 'inherited', tone: 'amber' }, '继承自 ' + shortId(m.inheritedFrom)) : null,
            m.targetTaskId ? h('span', { key: 'target', className: 'wh-muted' }, '关联 ' + m.targetTaskId) : null,
            m.sharedToTaskId ? h(Chip, { key: 'shared', tone: 'accent' }, '已共享 ' + m.sharedToTaskId) : null,
            proposal ? h(Chip, { key: 'proposal', tone: 'amber' }, '已提议：项目记忆候选 · ' + proposal.label) : null,
          ];
          const actions = [
            !m.candidateMemoryId
              ? h('button', { key: 'propose', type: 'button', className: 'wh-btn xs', disabled: busy, title: '先打开可编辑的候选确认页；取消不会创建候选', onClick: () => openProposeSessionNote(m, selected) }, '提议为项目记忆')
              : null,
            proposal
              ? h('button', { key: 'view-memory', type: 'button', className: 'wh-btn xs', disabled: busy, title: '在记忆页查看项目记忆当前状态', onClick: () => openMemory(proposal.id, { openDetail: true }) }, '查看项目记忆')
              : null,
          ];
          return h(SessionMemoryCard, { key: m.id, memory: m, task, meta, actions });
        });
        detailNode = h(React.Fragment, null,
          h('button', { type: 'button', className: 'wh-btn sm wh-session-mobile-back', onClick: backToList }, '← 返回列表'),
          h('div', { className: 'wh-session-detail-head' },
            h('div', { className: 'wh-session-detail-titlewrap' },
              h('h2', { className: 'wh-session-detail-title' }, selectedTitle),
              h('div', { className: 'wh-session-detail-meta' },
                sessionChip(selected),
                selected.isFork ? h(Chip, { tone: 'purple' }, selected.forkOf ? 'Fork 自 ' + shortId(selected.forkOf) : 'Fork · 来源待识别') : null,
                h('span', {}, '最近更新 ' + fmtDateTime(selected.updatedAt || selected.lastActivityAt)),
                selected.archivedAt ? h('span', {}, '归档于 ' + fmtDateTime(selected.archivedAt)) : null,
              ),
            ),
            h('div', { className: 'wh-session-detail-actions' },
              selected.archivedAt
                ? h('button', { type: 'button', className: 'wh-btn sm primary', disabled: busy, title: '只恢复会话可用；不重开任务、不改变记忆/候选状态，保留快照与提议记录', onClick: () => restoreSessionRecord(selected) }, '恢复会话')
                : h(React.Fragment, null,
                    h('button', { type: 'button', className: 'wh-btn sm primary', disabled: busy, onClick: () => openSession(selected.id) }, '打开会话'),
                    h('button', { type: 'button', className: 'wh-btn sm ghost', disabled: busy, title: '归档后生成一份私有归档快照，可随时恢复', onClick: () => archiveSessionRecord(selected) }, '归档会话'),
                  ),
            ),
          ),
          h('div', { className: 'wh-session-detail-note' }, '会话台账记录与用户视角一致；常规详情不显示内部会话 ID。私有记忆仅本会话与用户可见，其他会话与无权协作者无法通过页面或接口读取。'),
          myNotice ? h('div', { className: 'wh-banner ' + myNotice.tone + ' wh-session-notice', role: 'status' }, myNotice.text) : null,
          h('section', { className: 'wh-session-sec' },
            h('div', { className: 'wh-session-sec-head' },
              h('h3', { className: 'wh-session-sec-title' }, '关联与当前任务 · ' + myLinks.length),
              h('span', { className: 'wh-session-sec-hint' }, '当前任务/待办优先，历史关联折叠'),
            ),
            myLinks.length > 0
              ? h(SessionLinks, { links: myLinks, idx, openTask, openReq })
              : h('div', { className: 'wh-session-hint' }, '暂无任务/需求关联。询问不会自动创建任务；实际工作再登记或认领。'),
          ),
          h('section', { className: 'wh-session-sec' },
            h('div', { className: 'wh-session-sec-head' },
              h('h3', { className: 'wh-session-sec-title' }, '会话私有记忆 · ' + myMemories.length + ' 条（仅本会话与用户可见）'),
              h('div', { className: 'wh-session-sec-actions' },
                !selected.archivedAt
                  ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, title: '把当前任务与私有笔记整理成本会话可见的摘要候选，不自动共享或提议', onClick: () => generatePrivateSummary(selected) }, '生成私有摘要')
                  : null,
                myMemories.length > 3
                  ? h('button', { type: 'button', className: 'wh-btn xs ghost', 'aria-expanded': showAllMemories, onClick: () => setShowAllMemories((v) => !v) }, showAllMemories ? '收起' : '查看全部 ' + myMemories.length + ' 条')
                  : null,
              ),
            ),
            visibleMemories.length > 0
              ? h('div', { className: 'wh-session-mem-list' }, memoryCards)
              : h('div', { className: 'wh-session-hint' }, '暂无私有记忆。可把发现、决策或待办保存为仅本会话可见的笔记，再决定是否共享到任务或提议为候选。'),
            myMemories.length > 3 && !showAllMemories
              ? h('div', { className: 'wh-session-hint' }, '默认显示前 3 条，共 ' + myMemories.length + ' 条；其余可在「查看全部」中展开，单条卡片可展开/收起全文。')
              : null,
          ),
          (selected.archivedAt || snapshot)
            ? h('section', { className: 'wh-session-sec wh-session-archive-sec' },
                h('div', { className: 'wh-session-sec-head' },
                  h('h3', { className: 'wh-session-sec-title' }, selected.archivedAt ? '归档快照与提炼' : '历史归档快照'),
                  snapshot ? h(Chip, { tone: snapshot.source === 'backfill' ? 'amber' : 'accent' }, snapshot.sourceLabel || '归档生成') : null,
                ),
                !snapshot
                  ? h('div', { className: 'wh-session-snap-empty' },
                      h('div', { className: 'wh-session-snap-empty-title' }, '旧归档·尚未生成'),
                      h('div', { className: 'wh-session-hint' }, '归档早于快照功能，不自动批量回填。先按需补录一份只属于这条会话的私有快照；补录不会打开候选表单，也不会创建项目记忆候选。'),
                      h('button', { type: 'button', className: 'wh-btn sm primary', disabled: busy, onClick: () => backfillSnapshot(selected) }, '按需补录归档快照'),
                    )
                  : h('div', { className: 'wh-session-snap' },
                      h('div', { className: 'wh-session-snap-meta' },
                        h('span', { className: 'wh-session-snap-id' }, snapshot.id || 'ARCHIVE-SNAPSHOT'),
                        h('span', {}, '生成时间：' + fmtDateTime(snapshot.createdAt)),
                        h('span', {}, '仅本会话与用户可见'),
                      ),
                      h('div', { className: 'wh-session-snap-body' }, h(MemoryStructuredText, { text: snapshot.content || '', collapsible: true })),
                      h('div', { className: 'wh-session-snap-actions' },
                        snapshot.summaryCandidateId
                          ? h(React.Fragment, null,
                              h('span', { className: 'wh-session-proposed' },
                                '已提议：项目记忆候选 · ' + (summaryCandidate ? ((MEM_STATUS[summaryCandidate.status] && MEM_STATUS[summaryCandidate.status].label) || summaryCandidate.status) : '待确认') + '（' + snapshot.summaryCandidateId + '）'),
                              h('button', { type: 'button', className: 'wh-btn sm', disabled: busy, onClick: () => openMemory(snapshot.summaryCandidateId, { openDetail: true }) }, '查看项目记忆'),
                            )
                          : (selected.archivedAt
                              ? h(React.Fragment, null,
                                  h('span', { className: 'wh-session-hint' }, '快照已保存。另起一项「预览并提议归档摘要」才会创建候选；取消不会产生候选，也不会删除快照。'),
                                  h('button', { type: 'button', className: 'wh-btn sm primary', disabled: busy, onClick: () => openArchivePreview(selected) }, '预览并提议归档摘要'),
                                )
                              : h('span', { className: 'wh-session-hint' }, '会话已恢复；归档快照保留，重新归档后可预览并提议归档摘要。')),
                      ),
                    ),
              )
            : null,
        );
      }

      let modalNode = null;
      if (proposeModal) {
        modalNode = h(Dialog, {
          title: '提议为项目记忆', subtitle: '先精炼内容，再创建候选；取消不会创建任何内容，候选需在记忆页确认后才生效',
          onClose: () => setProposeModal(null), width: 620,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: () => setProposeModal(null), disabled: busy }, '取消'),
            h('button', { key: 'propose', type: 'button', className: 'wh-btn primary', disabled: busy || !String(proposeModal.title || '').trim() || !String(proposeModal.content || '').trim(), onClick: submitProposeSessionNote }, '创建候选（待确认）'),
          ],
        },
          h('div', { className: 'wh-form-note' }, '来源：本会话私有记忆 ' + proposeModal.noteId + '。下面只是预填，可修改标题、类型和内容；精简时只保留值得沉淀的结论、依据或后续约定。提交后仅进入「待确认」，不会自动生效，也不会自动公开私有原文。'),
          h(Field, { label: '标题', required: true }, h('input', { className: 'wh-input', value: proposeModal.title, 'data-autofocus': true, onChange: (e) => setProposeModal((prev) => Object.assign({}, prev, { title: e.target.value, error: '' })), placeholder: '一句话概括要沉淀的项目知识' })),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h(Field, { label: '类型', className: 'wh-v4-field' }, h('select', { className: 'wh-input', value: proposeModal.kind, onChange: (e) => setProposeModal((prev) => Object.assign({}, prev, { kind: e.target.value })) },
              MEM_KIND_KEYS.map((k) => h('option', { key: k, value: k }, MEM_KINDS[k])),
            )),
            h(Field, { label: '范围', className: 'wh-v4-field' }, h('select', { className: 'wh-input', value: proposeModal.scope, onChange: (e) => setProposeModal((prev) => Object.assign({}, prev, { scope: e.target.value })) },
              h('option', { value: 'workspace' }, '整个工作区'),
              modules.length > 0 ? h('option', { value: 'module' }, '指定模块') : null,
            )),
          ),
          proposeModal.scope === 'module'
            ? h(Field, { label: '模块', required: true }, h('select', { className: 'wh-input', value: proposeModal.moduleId, onChange: (e) => setProposeModal((prev) => Object.assign({}, prev, { moduleId: e.target.value })) },
                h('option', { value: '' }, '选择模块…'),
                modules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
              ))
            : null,
          h(Field, { label: '候选内容', required: true, hint: '当前 ' + String(proposeModal.content || '').length + ' 字。可以删去过程细节，只留可复用的结论与边界。' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 10, value: proposeModal.content, onChange: (e) => setProposeModal((prev) => Object.assign({}, prev, { content: e.target.value, error: '' })), placeholder: '先看一遍原文，再决定保留什么；这里的内容会成为项目记忆候选。' })),
          proposeModal.error ? h('div', { className: 'wh-form-err' }, proposeModal.error) : null,
        );
      } else if (archiveModal) {
        modalNode = h(Dialog, {
          title: '预览并提议归档摘要', subtitle: '基于归档快照的来源索引与已获准结论；可删减后再创建，创建后仅进入待确认候选',
          onClose: () => setArchiveModal(null), width: 680,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: () => setArchiveModal(null), disabled: busy }, '取消'),
            h('button', { key: 'propose', type: 'button', className: 'wh-btn primary', disabled: busy || !String(archiveModal.title || '').trim() || !String(archiveModal.content || '').trim(), onClick: submitArchivePreview }, '创建候选（待确认）'),
          ],
        },
          h('div', { className: 'wh-form-note' }, '取消只放弃本次候选提议，已保存的归档快照保留；提交不会确认或生效候选，也不会覆盖已生效的需求/项目总结。归档摘要只引用来源索引与已获准结论，不复制私有记忆正文。'),
          h(Field, { label: '候选标题', required: true }, h('input', { className: 'wh-input', value: archiveModal.title, 'data-autofocus': true, onChange: (e) => setArchiveModal((prev) => Object.assign({}, prev, { title: e.target.value, error: '' })) })),
          h(Field, { label: '候选内容（可删减）', required: true, hint: '保留来源索引与已获准结论即可；留空或删减后不超过 8000 字。' },
            h('textarea', { className: 'wh-input wh-textarea', rows: 14, value: archiveModal.content, onChange: (e) => setArchiveModal((prev) => Object.assign({}, prev, { content: e.target.value, error: '' })) })),
          archiveModal.error ? h('div', { className: 'wh-form-err' }, archiveModal.error) : null,
        );
      }

      return h(React.Fragment, null,
        h('div', { className: 'wh-sessions-view wh-sessions-page' },
          h('div', { className: 'wh-sessions-master' + (mobileDetail ? ' mobile-detail' : '') },
            h('section', { className: 'wh-sessions-list' },
              h('div', { className: 'wh-sessions-list-head' },
                h('div', { className: 'wh-sessions-list-title' }, '会话记录'),
                h('div', { className: 'wh-sessions-list-hint' }, '仅本会话与用户可见；会话按台账持续记录'),
                h('input', {
                  className: 'wh-input wh-session-search', value: localSearch, 'aria-label': '搜索会话记录',
                  placeholder: '搜索会话标题、关联对象或私有记忆…',
                  onChange: (e) => setLocalSearch(e.target.value),
                }),
                h('div', { className: 'wh-session-filter', role: 'group', 'aria-label': '会话归档状态筛选' },
                  [['all', '全部'], ['active', '未归档'], ['archived', '已归档']].map(([key, label]) => h('button', {
                    key, type: 'button', className: 'wh-session-filter-btn' + (statusFilter === key ? ' on' : ''), 'aria-pressed': statusFilter === key,
                    onClick: () => { setStatusFilter(key); setMobileDetail(false); },
                  }, label)),
                ),
                h('div', { className: 'wh-session-list-count' }, '共 ' + filtered.length + ' 条' + (q ? ' · 已按搜索过滤' : '')),
              ),
              h('div', { className: 'wh-sessions-list-scroll' },
                filtered.length === 0
                  ? h('div', { className: 'wh-session-empty' },
                      h('div', { className: 'wh-session-empty-title' }, records.length === 0 ? '还没有会话记录' : '当前筛选下没有会话记录'),
                      h('div', { className: 'wh-session-hint' }, records.length === 0 ? '自动记录工作区里的新会话会在第一条用户消息后出现在这里。' : '可以调整状态筛选或搜索条件，查看全部会话。'),
                      (q || statusFilter !== 'all') ? h('button', { type: 'button', className: 'wh-btn xs', onClick: clearFilters }, '清除筛选') : null,
                    )
                  : filtered.map((r) => {
                      const rTitle = currentSessionTitle(r, sessions);
                      const rLinks = links.filter((l) => l.sessionId === r.id).length;
                      const rMems = memoryRows(r.id).length;
                      const isSelected = selectedId === r.id;
                      return h('button', {
                        key: r.id, type: 'button', id: 'wh-session-card-' + r.id, 'aria-pressed': isSelected,
                        className: 'wh-session-row' + (isSelected ? ' selected' : '') + (r.archivedAt ? ' archived' : ''),
                        onClick: () => openRecord(r),
                      },
                        h('span', { className: 'wh-session-row-title', title: rTitle }, rTitle),
                        h('span', { className: 'wh-session-row-meta' },
                          sessionChip(r),
                          h('span', { className: 'wh-session-row-counts' }, '关联 ' + rLinks + ' · 私记 ' + rMems),
                          h('span', { className: 'wh-session-row-time' }, fmtDateTime(r.updatedAt || r.lastActivityAt)),
                        ),
                      );
                    }),
              ),
            ),
            h('section', { className: 'wh-sessions-detail', ref: sessionDetailRef, tabIndex: -1 }, detailNode),
          ),
        ),
        modalNode,
      );
    }
    function HubPage() {
      const [workspaces, setWorkspaces] = React.useState([]);
      const [allWorkspaces, setAllWorkspaces] = React.useState([]);
      const [booted, setBooted] = React.useState(false);
      const [bootError, setBootError] = React.useState('');
      const [workspaceId, setWorkspaceId] = React.useState('');
      const wsIdRef = React.useRef('');
      wsIdRef.current = workspaceId;
      const [data, setData] = React.useState(null);
      const [loading, setLoading] = React.useState(false);
      const [loadError, setLoadError] = React.useState('');
      const [reloadKey, setReloadKey] = React.useState(0);
      const [busy, setBusy] = React.useState(false);
      const busyRef = React.useRef(false);
      const delegatedViewEpoch = React.useRef(0);
      const [tab, setTab] = React.useState('tasks');
      const [moduleFilter, setModuleFilter] = React.useState('all');
      const [memView, setMemView] = React.useState('list');
      const [histMode, setHistMode] = React.useState('timeline');
      const [query, setQuery] = React.useState('');
      const [inboxOpen, setInboxOpen] = React.useState(false);
      const [inboxTab, setInboxTab] = React.useState('pending');
      const [inboxReportId, setInboxReportId] = React.useState(null);
      const [inboxPendingId, setInboxPendingId] = React.useState(null);
      const [inboxReturn, setInboxReturn] = React.useState(null);
      const [inboxMobilePane, setInboxMobilePane] = React.useState('list');
      const inboxListRef = React.useRef(null);
      const inboxContentRef = React.useRef(null);
      const inboxRestoreRef = React.useRef(null);
      const inboxListScrollRef = React.useRef(0);
      const inboxPopRef = React.useRef(null);
      const inboxTriggerRef = React.useRef(null);
      const [taskFocus, setTaskFocus] = React.useState(null);
      const [memoryDetailRequest, setMemoryDetailRequest] = React.useState(null);
      const [selectedTaskId, setSelectedTaskId] = React.useState(null);
      const [selectedReqId, setSelectedReqId] = React.useState(null);
      const [selectedMemKey, setSelectedMemKey] = React.useState(null);
      const [modal, setModal] = React.useState(null);

      const showToast = React.useCallback((text, isError) => showWhToast(text, isError, 'hub'), []);

      // boot: load workspaces + restore persisted workspace
      React.useEffect(() => {
        let alive = true;
        setBootError('');
        fetchJson(ROUTE + '/state').then((res) => {
          if (!alive) return;
          const list = asArray(res && res.workspaces);
          setWorkspaces(list);
          const all = asArray(res && res.allWorkspaces);
          setAllWorkspaces(all.length > 0 ? all : list);
          let saved = '';
          try { saved = localStorage.getItem(WS_STORAGE_KEY) || ''; } catch (e) { /* ignore */ }
          const pick = list.find((w) => w.id === saved) || list[0] || null;
          setWorkspaceId(pick ? String(pick.id) : '');
          setBooted(true);
        }).catch((e) => {
          if (!alive) return;
          setBootError(errText(e));
          setBooted(true);
        });
        return () => { alive = false; };
      }, [reloadKey]);

      // load workspace data + poll every 3s (paused while page hidden)
      React.useEffect(() => {
        if (!workspaceId) {
          setData(null);
          setLoading(false);
          return undefined;
        }
        let alive = true;
        let timer = null;
        setData(null);
        setLoadError('');
        setLoading(true);
        const tick = async () => {
          const epoch = delegatedViewEpoch.current;
          try {
            const res = await fetchJson(ROUTE + '/state?workspaceId=' + encodeURIComponent(workspaceId));
            if (!alive || wsIdRef.current !== workspaceId || delegatedViewEpoch.current !== epoch) return;
            setData(res);
            if (Array.isArray(res.allWorkspaces)) setAllWorkspaces(res.allWorkspaces);
            setLoadError('');
          } catch (e) {
            if (!alive || wsIdRef.current !== workspaceId || delegatedViewEpoch.current !== epoch) return;
            setLoadError(errText(e));
          } finally {
            if (alive) setLoading(false);
          }
        };
        tick();
        timer = setInterval(() => {
          if (document.visibilityState === 'hidden') return;
          tick();
        }, 3000);
        const onVis = () => { if (document.visibilityState === 'visible') tick(); };
        document.addEventListener('visibilitychange', onVis);
        return () => {
          alive = false;
          if (timer) clearInterval(timer);
          document.removeEventListener('visibilitychange', onVis);
        };
      }, [workspaceId, reloadKey]);

      const changeWorkspace = (id) => {
        if (!id || id === wsIdRef.current) return;
        try { localStorage.setItem(WS_STORAGE_KEY, id); } catch (e) { /* ignore */ }
        wsIdRef.current = String(id);
        setWorkspaceId(wsIdRef.current);
        setData(null);
        setLoadError('');
        setLoading(true);
        setSelectedTaskId(null);
        setSelectedReqId(null);
        setSelectedMemKey(null);
        setQuery('');
        setModuleFilter('all');
        setInboxOpen(false);
        setInboxReturn(null);
        setInboxReportId(null);
        setInboxPendingId(null);
        setInboxMobilePane('list');
        setTaskFocus(null);
        setMemoryDetailRequest(null);
        setModal(null);
        hubOriginSessionId = '';
        hubOriginSetAt = 0;
      };

      const handleWorkspaceSaved = (res) => {
        setModal(null);
        const list = asArray(res && res.workspaces);
        const all = asArray(res && res.allWorkspaces);
        setWorkspaces(list);
        setAllWorkspaces(all.length > 0 ? all : list);
        if (list.some((w) => w.id === wsIdRef.current)) {
          setReloadKey((v) => v + 1);
          return;
        }
        let saved = '';
        try { saved = localStorage.getItem(WS_STORAGE_KEY) || ''; } catch (e) { /* ignore */ }
        const pick = list.find((w) => w.id === saved) || list[0] || null;
        if (pick) {
          changeWorkspace(pick.id);
        } else {
          try { localStorage.removeItem(WS_STORAGE_KEY); } catch (e) { /* ignore */ }
          wsIdRef.current = '';
          setWorkspaceId('');
          setData(null);
          setLoading(false);
        }
      };

      const runAction = React.useCallback(async (action, payload, okMsg, onFailure) => {
        const wsId = wsIdRef.current;
        if (!wsId) {
          showToast('尚未选择工作区', true);
          return null;
        }
        if (busyRef.current) return null;
        busyRef.current = true;
        setBusy(true);
        try {
          const res = await postJson('/action', { workspaceId: wsId, action, payload: payload || {} });
          if (wsIdRef.current !== wsId) return res;
          setData((prev) => applyWorkspaceActionResponse(prev, res, action, wsId));
          if (Array.isArray(res && res.workspaces)) setWorkspaces(res.workspaces);
          if (Array.isArray(res && res.allWorkspaces)) setAllWorkspaces(res.allWorkspaces);
          refreshHubBadge();
          if (INBOX_SYNC_ACTIONS.has(action) && !(res && Object.prototype.hasOwnProperty.call(res, 'inbox'))) {
            refreshWorkspace();
          }
          if (PROGRESS_SYNC_ACTIONS.has(action)) refreshWorkspace();
          if (MEMORY_SYNC_ACTIONS.has(action) && !(res && res.state)) refreshWorkspace();
          if (action === 'task.retry_wake' && res?.message) showToast(res.message, ['failed', 'unknown'].includes(res.wakes?.[0]?.status));
          else if (okMsg) showToast(taskActionSuccessMessage(action, okMsg, res), false);
          return res;
        } catch (e) {
          showToast(errText(e), true);
          onFailure?.(e);
          return null;
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      }, [showToast]);

      const refreshWorkspace = React.useCallback(async (expectedWorkspaceId, quiet = false) => {
        const wsId = wsIdRef.current;
        if (!wsId || (expectedWorkspaceId && wsId !== expectedWorkspaceId)) return null;
        const epoch = delegatedViewEpoch.current;
        try {
          const res = await fetchJson(ROUTE + '/state?workspaceId=' + encodeURIComponent(wsId));
          if (wsIdRef.current !== wsId || delegatedViewEpoch.current !== epoch || res?.workspaceId !== wsId) return null;
          setData(res);
          if (Array.isArray(res && res.allWorkspaces)) setAllWorkspaces(res.allWorkspaces);
          setLoadError('');
          refreshHubBadge();
          return res;
        } catch (e) {
          if (!quiet && wsIdRef.current === wsId) showToast(errText(e), true);
          return null;
        }
      }, [showToast]);
      const refreshDelegatedView = (targetWorkspaceId) => {
        if (wsIdRef.current !== targetWorkspaceId) return null;
        delegatedViewEpoch.current += 1; // Ignore workspace reads started before the committed change.
        return refreshWorkspace(targetWorkspaceId, true);
      };
      const forceManual = async (targetWorkspaceId, payload) => {
        if (wsIdRef.current !== targetWorkspaceId || busyRef.current) return false;
        busyRef.current = true;
        setBusy(true);
        try {
          let result;
          try {
            result = await delegatedReviewRequest(targetWorkspaceId, 'force_manual', payload);
          } catch (e) {
            if (e.status === 409) await refreshWorkspace(targetWorkspaceId, true);
            throw e;
          }
          if (wsIdRef.current !== targetWorkspaceId) return true;
          setData((previous) => applyDelegatedManualResponse(previous, result, targetWorkspaceId, payload));
          refreshHubBadge();
          const refreshed = await refreshDelegatedView(targetWorkspaceId);
          if (wsIdRef.current === targetWorkspaceId) showToast(refreshed ? '已转人工验收。'
            : '已转人工验收，但刷新失败。请稍后刷新，不要重复提交。', !refreshed);
          return true;
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      };

      const openTask = React.useCallback((id) => {
        if (!id) return;
        setTab('tasks');
        setSelectedTaskId(id);
        setInboxOpen(false);
        setInboxReturn(null);
        setTaskFocus(null);
      }, []);
      const openReq = React.useCallback((id) => {
        if (!id) return;
        setTab('requirements');
        setSelectedReqId(id);
        setInboxOpen(false);
        setInboxReturn(null);
      }, []);
      const openMemory = React.useCallback((id, opts) => {
        if (!id) return;
        const s = String(id);
        const key = s.indexOf('p:') === 0 || s.indexOf('tm:') === 0 ? s : pKeyOf(s);
        setTab('memory');
        setMemView('list');
        setSelectedMemKey(key);
        setMemoryDetailRequest(opts && opts.openDetail ? { key, nonce: Date.now() } : null);
        setInboxOpen(false);
        setInboxReturn(null);
      }, []);
      const openMemoryTab = React.useCallback(() => {
        setTab('memory');
        setMemView('list');
        setMemoryDetailRequest(null);
        setInboxOpen(false);
        setInboxReturn(null);
      }, []);
      const openSession = React.useCallback((id) => {
        if (!id) return;
        if (!tryOpenSession(id)) showToast('无法打开会话：会话服务不可用', true);
        setInboxReturn(null);
      }, [showToast]);
      const switchTab = (next) => {
        setTab(next);
        setQuery('');
        setInboxOpen(false);
        setInboxReturn(null);
      };
      const clearQuery = React.useCallback(() => setQuery(''), []);

      // intents sent from the right-side session tab (possibly while this page is unmounted)
      React.useEffect(() => {
        const consume = (intent) => {
          if (!intent) return;
          if (intent.workspaceId && intent.workspaceId !== wsIdRef.current) changeWorkspace(intent.workspaceId);
          if (Object.prototype.hasOwnProperty.call(intent, 'sourceSessionId')) {
            hubOriginSessionId = intent.sourceSessionId || '';
            hubOriginSetAt = Date.now();
          }
          if (intent.tab) {
            setTab(intent.tab);
            setQuery('');
          }
          if (intent.taskId) setSelectedTaskId(intent.taskId);
          if (intent.reqId) setSelectedReqId(intent.reqId);
          if (intent.memKey) {
            setSelectedMemKey(intent.memKey);
            setMemView('list');
          }
          if (intent.memView) setMemView(intent.memView);
          if (intent.histMode) setHistMode(intent.histMode);
          setInboxOpen(false);
        };
        hubNav.listeners.add(consume);
        if (hubNav.pending) {
          const p = hubNav.pending;
          hubNav.pending = null;
          consume(p);
        } else if (Date.now() - hubOriginSetAt > 1500) {
          hubOriginSessionId = '';
          hubOriginSetAt = 0;
        }
        return () => { hubNav.listeners.delete(consume); };
      }, []);

      const state = (data && data.state) || { modules: [], requirements: [], tasks: [], memories: [], taskMemories: [], events: [] };
      const modules = asArray(state.modules);
      const activeModules = modules.filter((m) => !m.archivedAt);
      const effectiveModule = moduleFilter !== 'all' && activeModules.some((m) => m.id === moduleFilter) ? moduleFilter : 'all';
      const sessions = (data && data.sessions) || [];
      const agentStatus = (data && data.agentStatus) || {};
      const inbox = (data && data.inbox) || { items: [], count: 0 };
      const inboxItems = asArray(inbox.items);
      const inboxMessages = asArray(inbox.messages);
      const inboxCount = inbox.pendingCount != null ? inbox.pendingCount : inboxItems.length;
      const inboxUnreadCount = inbox.unreadMessageCount != null ? inbox.unreadMessageCount : inboxMessages.filter((message) => !message.readAt).length;
      const inboxBadgeCount = inbox.attentionCount != null ? inbox.attentionCount : (inboxCount + inboxUnreadCount);
      const inboxDismissedMessages = Array.isArray(inbox.dismissedMessages)
        ? inbox.dismissedMessages
        : asArray(state.inboxMessages)
          .filter((message) => message && message.dismissedAt)
          .slice()
          .sort((a, b) => String(b.dismissedAt || b.createdAt || '').localeCompare(String(a.dismissedAt || a.createdAt || '')));
      const selectedPending = inboxItems.find((item) => inboxPendingKey(item) === inboxPendingId) || inboxItems[0] || null;
      const selectedPendingKey = selectedPending ? inboxPendingKey(selectedPending) : null;
      const allInboxReports = inboxMessages.concat(inboxDismissedMessages.filter((message) => !inboxMessages.some((active) => active.id === message.id)));
      const selectedReport = (inboxReportId && allInboxReports.find((message) => message.id === inboxReportId)) || inboxMessages[0] || inboxDismissedMessages[0] || null;
      const candidateCount = asArray(state.memories).filter((m) => m.status === 'candidate').length;
      const taskCount = asArray(state.tasks).filter((t) => !t.archivedAt).length;
      const reqCount = asArray(state.requirements).filter((r) => !r.archivedAt).length;
      const workspaceTitle = (data && data.workspace && data.workspace.title) || '';
      const workspacePath = (data && data.workspace && data.workspace.path) || '';

      React.useEffect(() => {
        if (!inboxOpen) return undefined;
        const root = inboxPopRef.current;
        const previousFocus = document.activeElement;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setInboxOpen(false);
            return;
          }
          if (event.key === 'Tab') whTrapDialogTab(event, root);
        };
        document.addEventListener('keydown', onKeyDown, true);
        const timer = setTimeout(() => {
          const current = inboxPopRef.current;
          if (!current) return;
          const target = current.querySelector('[data-inbox-autofocus]') || whDialogFocusables(current)[0] || current;
          try {
            if (target && typeof target.focus === 'function') target.focus();
          } catch (e) { /* ignore */ }
        }, 30);
        return () => {
          clearTimeout(timer);
          document.removeEventListener('keydown', onKeyDown, true);
          const target = previousFocus && document.contains(previousFocus) ? previousFocus : inboxTriggerRef.current;
          try {
            if (target && typeof target.focus === 'function') target.focus();
          } catch (e) { /* ignore */ }
        };
      }, [inboxOpen]);

      React.useEffect(() => {
        if (!inboxOpen || inboxMobilePane !== 'list') return undefined;
        const pending = inboxRestoreRef.current;
        if (!pending) return undefined;
        inboxRestoreRef.current = null;
        const apply = () => {
          inboxListScrollRef.current = pending.scrollTop || 0;
          if (inboxListRef.current) inboxListRef.current.scrollTop = inboxListScrollRef.current;
          const target = pending.messageId
            ? document.getElementById('wh-inbox-report-' + pending.messageId)
            : pending.pendingKey
              ? document.getElementById(inboxPendingDomId(pending.pendingKey))
              : document.querySelector('.wh-inbox-report.on .wh-inbox-card-main');
          if (target) {
            try { target.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
            try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
          }
        };
        const timer = setTimeout(apply, 30);
        return () => clearTimeout(timer);
      }, [inboxOpen, inboxMobilePane, inboxTab, inboxReportId, inboxPendingId, inboxMessages.length, inboxDismissedMessages.length]);

      React.useEffect(() => {
        if (!inboxOpen || inboxMobilePane !== 'detail') return undefined;
        const narrow = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 960px)').matches;
        if (!narrow) return undefined;
        const timer = setTimeout(() => {
          const root = inboxPopRef.current;
          const back = root && root.querySelector('.wh-inbox-detail .wh-inbox-mobile-back');
          if (back && typeof back.focus === 'function') {
            try { back.focus(); } catch (e) { /* ignore */ }
          }
        }, 30);
        return () => clearTimeout(timer);
      }, [inboxOpen, inboxMobilePane, inboxTab, inboxReportId, inboxPendingId]);

      React.useEffect(() => {
        if (inboxContentRef.current) inboxContentRef.current.scrollTop = 0;
      }, [inboxTab, inboxReportId, selectedPendingKey]);

      const createLabel = tab === 'tasks' ? '＋ 新建任务' : tab === 'requirements' ? '＋ 新建需求' : tab === 'memory' ? '＋ 记忆' : null;
      const openCreate = () => {
        if (tab === 'tasks') setModal({ type: 'task-create' });
        else if (tab === 'requirements') setModal({ type: 'req-create' });
        else if (tab === 'memory') setModal({ type: 'memory-create' });
      };

      const renderInboxPending = () => {
        if (inboxItems.length === 0) {
          return h('div', { className: 'wh-inbox-empty' },
            h('b', {}, '没有待处理事项'),
            '待处理已清空。',
            h('div', { className: 'wh-inbox-empty-sub' }, '待回复邀请、待确认笔记和记忆、待验收或独立评审的交付、阻塞或失败任务与可收口需求，只在仍需处理时显示。'),
          );
        }
        const byKind = {};
        for (const it of inboxItems) {
          const k = it.kind || 'review';
          if (!byKind[k]) byKind[k] = [];
          byKind[k].push(it);
        }
        const kinds = INBOX_KINDS.filter((k) => byKind[k] && byKind[k].length).concat(Object.keys(byKind).filter((k) => INBOX_KINDS.indexOf(k) < 0));
        return kinds.map((kind) => h('div', { key: kind, className: 'wh-inbox-group' },
          h('div', { className: 'wh-inbox-group-title' }, h('b', {}, INBOX_KIND_LABEL[kind] || kind), h('span', {}, String(byKind[kind].length))),
          byKind[kind].map((it) => {
            const key = inboxPendingKey(it);
            const objId = it.taskId || it.memoryId || it.requirementId || '';
            const active = selectedPendingKey === key;
            const info = ['review', 'delegated-review'].includes(it.kind) ? inboxPendingPresentation(it, state) : null;
            return h('div', { key, className: 'wh-inbox-report wh-inbox-pending-card' + (active ? ' on' : '') },
              h('button', {
                id: inboxPendingDomId(key), type: 'button', className: 'wh-inbox-card-main', 'aria-pressed': active,
                onClick: () => selectPendingItem(it),
              },
                h('div', { className: 'wh-inbox-report-top' },
                  h(Chip, { tone: info?.color || (it.kind === 'candidate' || it.kind === 'closeable' || it.kind === 'blocked' ? 'amber' : it.kind === 'failed' ? 'red' : 'accent') }, info?.label || it.label || INBOX_KIND_LABEL[kind] || '待处理'),
                  objId ? h('span', { className: 'wh-inbox-mono-tag' }, objId) : null,
                ),
                h('div', { className: 'wh-inbox-report-title' }, it.title || '未命名'),
              ),
            );
          }),
        ));
      };

      const backToInboxList = () => {
        const pending = { scrollTop: inboxListScrollRef.current || 0 };
        if (inboxTab === 'reports' && selectedReport) pending.messageId = selectedReport.id;
        else if (inboxTab === 'pending' && selectedPending) pending.pendingKey = selectedPendingKey;
        inboxRestoreRef.current = pending;
        setInboxMobilePane('list');
      };

      const renderInboxReportCard = (message, dismissed) => {
        const active = !!(selectedReport && selectedReport.id === message.id);
        const kindLabel = INBOX_MESSAGE_KIND_LABEL[message.kind] || message.kind || '汇报';
        return h('div', { key: message.id, className: 'wh-inbox-report' + (message.readAt ? '' : ' unread') + (active ? ' on' : '') + (dismissed ? ' dismissed' : '') },
          h('button', {
            id: 'wh-inbox-report-' + message.id, type: 'button', className: 'wh-inbox-card-main', 'aria-pressed': active,
            title: '选择这条汇报（不自动标为已读）',
            onClick: () => selectInboxReport(message),
          },
            h('div', { className: 'wh-inbox-report-top' },
              !message.readAt ? h('span', { className: 'wh-inbox-unread-dot', title: '未读' }) : null,
              h(Chip, { tone: message.kind === 'requirement-complete' || isDelegatedReviewPassMessage(message) ? 'good' : message.kind === 'requirement-report' ? 'accent' : 'amber' }, kindLabel),
              h('span', { className: 'wh-inbox-readstate ' + (message.readAt ? 'read' : 'unread') }, message.readAt ? '已读' : '未读'),
              h('span', { style: { marginLeft: 'auto' } }, fmtDateTime(message.createdAt)),
            ),
            h('div', { className: 'wh-inbox-report-title' }, message.title || '未命名汇报'),
            (message.requirementId || message.taskId || dismissed)
              ? h('div', { className: 'wh-inbox-report-meta' },
                  message.requirementId ? h('span', { className: 'wh-inbox-mono-tag', title: '关联需求' }, message.requirementId) : null,
                  message.taskId ? h('span', { className: 'wh-inbox-mono-tag', title: '关联任务' }, message.taskId) : null,
                  dismissed ? h('span', { className: 'wh-inbox-history-tag' }, '已移出') : null,
                )
              : null,
          ),
        );
      };

      const renderInboxReports = () => {
        if (inboxMessages.length === 0 && inboxDismissedMessages.length === 0) {
          return h('div', { className: 'wh-inbox-empty' }, h('b', {}, '没有汇报消息'), '需求协调者的进度和收口汇报会出现在这里；待处理事项仍在“待处理”页签。');
        }
        const groups = new Map();
        for (const message of inboxMessages) {
          const key = message.requirementId || '__other__';
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(message);
        }
        const reqById = new Map(asArray(state.requirements).map((req) => [req.id, req]));
        return h(React.Fragment, null,
          h('div', { className: 'wh-inbox-list-head' },
            h('span', {}, inboxMessages.length + ' 条汇报' + (inboxUnreadCount > 0 ? ' · ' + inboxUnreadCount + ' 条未读' : '')),
            h('span', { className: 'wh-spacer' }),
            inboxUnreadCount > 0
              ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => runAction('inbox.mark_all_read', {}, '已全部标为已读') }, '全部已读')
              : null,
          ),
          inboxMessages.length === 0
            ? h('div', { className: 'wh-inbox-empty compact' }, h('b', {}, '没有进行中的汇报'), '以下为已移出收件箱的历史汇报，可继续回查。')
            : [...groups.entries()].map(([reqId, messages]) => {
                const req = reqId !== '__other__' ? reqById.get(reqId) : null;
                return h('div', { key: reqId, className: 'wh-inbox-report-group' },
                  h('div', { className: 'wh-inbox-report-group-title' },
                    h('b', {}, req ? req.id + ' · ' + req.title : '其他汇报'),
                    h('span', {}, String(messages.length)),
                  ),
                  messages.map((message) => renderInboxReportCard(message, false)),
                );
              }),
          inboxDismissedMessages.length > 0
            ? h('div', { className: 'wh-inbox-history' },
                h('div', { className: 'wh-inbox-group-title wh-inbox-history-title' },
                  h('b', {}, '已移出收件箱'),
                  h('span', {}, String(inboxDismissedMessages.length)),
                  h('span', { className: 'wh-muted', style: { marginLeft: 'auto', fontSize: '9.5px' } }, '可回查'),
                ),
                inboxDismissedMessages.map((message) => renderInboxReportCard(message, true)),
              )
            : null,
        );
      };

      const renderInboxReportDetail = () => {
        if (!selectedReport) {
          return h('div', { className: 'wh-inbox-detail-empty' },
            h('b', {}, inboxDismissedMessages.length > 0 ? '选择一条历史汇报回查' : '选择一条汇报查看全文'),
            '左侧列表只做定位；在右侧阅读完整汇报，查看关联对象或移出收件箱。',
          );
        }
        const message = selectedReport;
        const dismissed = !!message.dismissedAt;
        const kindLabel = INBOX_MESSAGE_KIND_LABEL[message.kind] || message.kind || '汇报';
        const target = inboxReportTarget(message);
        const targetReady = inboxReportTargetExists(state, target);
        const fullText = inboxReportFullText(message);
        return h(React.Fragment, null,
          h('div', { className: 'wh-inbox-detail-head' },
            h('button', { type: 'button', className: 'wh-btn xs wh-inbox-mobile-back', onClick: backToInboxList }, '← 返回汇报列表'),
            h('div', { className: 'wh-inbox-detail-top' },
              h(Chip, { tone: message.kind === 'requirement-complete' || isDelegatedReviewPassMessage(message) ? 'good' : message.kind === 'requirement-report' ? 'accent' : 'amber' }, kindLabel),
              message.requirementId ? h('span', { className: 'wh-inbox-mono-tag', title: '关联需求' }, message.requirementId) : null,
              message.taskId ? h('span', { className: 'wh-inbox-mono-tag', title: '关联任务' }, message.taskId) : null,
              dismissed ? h(Chip, { tone: 'plain' }, '已移出收件箱') : null,
              h(Chip, { tone: message.readAt ? 'plain' : 'amber' }, message.readAt ? '已读' : '未读'),
              h('span', { style: { marginLeft: 'auto', fontSize: '10.5px' } }, fmtDateTime(message.createdAt)),
            ),
            h('h2', { className: 'wh-inbox-detail-title' }, message.title || '未命名汇报'),
            h('div', { className: 'wh-inbox-detail-meta' }, inboxReportSnapshotLabel(message) + ' · 汇报于 ' + fmtDateTime(message.createdAt)),
            h('div', { className: 'wh-inbox-detail-actions' },
              !message.readAt
                ? h('button', { type: 'button', className: 'wh-btn sm primary', disabled: busy, onClick: () => runAction('inbox.mark_read', { id: message.id }, '已标为已读') }, '标为已读')
                : null,
              targetReady
                ? h('button', { type: 'button', className: 'wh-btn sm', disabled: busy, onClick: () => openInboxReportObject(message) }, '查看关联对象 →')
                : h('span', { className: 'wh-muted wh-inbox-no-target' }, '无关联对象'),
              dismissed
                ? h('span', { className: 'wh-muted wh-inbox-history-note' }, '已移出收件箱，可继续回查')
                : h('button', { type: 'button', className: 'wh-btn sm ghost', disabled: busy, onClick: () => dismissInboxReport(message) }, '移出收件箱'),
            ),
          ),
          h('div', { className: 'wh-inbox-detail-content', ref: inboxContentRef },
            h('div', { className: 'wh-inbox-snapshot-note' }, '汇报内容与“汇报时进度”均为汇报时快照；当前状态以任务/需求事实为准，不代表现在仍待处理。'),
            h('section', { className: 'wh-inbox-full' },
              h('h3', { className: 'wh-inbox-full-heading' }, '汇报时进度'),
              h('div', { className: 'wh-inbox-full-body' }, h(MemoryStructuredText, { text: fullText, collapsible: false, sentenceReading: true })),
            ),
          ),
        );
      };

      const renderInboxPendingDetail = () => {
        if (!selectedPending) {
          return h('div', { className: 'wh-inbox-detail-empty' },
            h('b', {}, '待处理已清空'),
            '只显示仍需处理的事项；确认共享笔记或候选记忆、实际验收成功后会自动移除，Tab 与侧栏计数同步更新。',
          );
        }
        const item = selectedPending;
        const objId = item.taskId || item.memoryId || item.requirementId || '';
        const pendingInfo = inboxPendingPresentation(item, state);
        const kindLabel = pendingInfo.label || item.label || INBOX_KIND_LABEL[item.kind] || item.kind || '待处理';
        const goLabel = item.kind === 'candidate' ? '前往候选记忆详情 →' : item.kind === 'review' ? '前往验收步骤 →'
          : item.kind === 'delegated-review' ? '前往本次交付 →' : item.kind === 'note-review' ? '前往待确认笔记 →' : '前往对应处理位置 →';
        return h(React.Fragment, null,
          h('div', { className: 'wh-inbox-detail-head' },
            h('button', { type: 'button', className: 'wh-btn xs wh-inbox-mobile-back', onClick: backToInboxList }, '← 返回待处理列表'),
            h('div', { className: 'wh-inbox-detail-top' },
              h(Chip, { tone: pendingInfo.color || (item.kind === 'failed' ? 'red' : 'amber') }, kindLabel),
              objId ? h('span', { className: 'wh-inbox-mono-tag' }, objId) : null,
            ),
            h('h2', { className: 'wh-inbox-detail-title' }, item.title || '未命名'),
            h('div', { className: 'wh-inbox-detail-actions' },
              h('button', { type: 'button', className: 'wh-btn sm primary', disabled: busy, onClick: () => goToPending(item) }, goLabel),
              h('span', { className: 'wh-muted wh-inbox-action-hint' }, '直达对应处理位置，不只打开首页。'),
            ),
          ),
          h('div', { className: 'wh-inbox-detail-content', ref: inboxContentRef },
            h('div', { className: 'wh-inbox-snapshot-note wh-delegated-copy' }, pendingInfo.detail),
            pendingInfo.outcomeComment ? h('div', { className: 'wh-delegated-detail wh-delegated-copy' }, '评审说明：', pendingInfo.outcomeComment) : null,
            pendingInfo.total
              ? h('div', { className: 'wh-inbox-pending-progress' }, '人工验收步骤已确认 ' + pendingInfo.done + ' / ' + pendingInfo.total
                  + (pendingInfo.allDone ? '；全部勾选仍只是待用户验收，需实际验收成功后才会移出待办。' : '。'))
              : null,
          ),
        );
      };

      const selectInboxReport = (message) => {
        if (!message) return;
        if (inboxListRef.current) inboxListScrollRef.current = inboxListRef.current.scrollTop;
        setInboxReportId(message.id);
        setInboxMobilePane('detail');
      };

      const selectPendingItem = (item) => {
        if (!item) return;
        if (inboxListRef.current) inboxListScrollRef.current = inboxListRef.current.scrollTop;
        setInboxPendingId(inboxPendingKey(item));
        setInboxMobilePane('detail');
      };

      const dismissInboxReport = async (message) => {
        const next = inboxMessages.find((item) => item.id !== message.id) || null;
        const res = await runAction('inbox.dismiss', { id: message.id }, '已移出收件箱；可在“已移出收件箱”回查');
        if (!res) return;
        if (!res.inbox || !Array.isArray(res.inbox.dismissedMessages)) await refreshWorkspace();
        if (selectedReport && selectedReport.id === message.id) {
          if (next) {
            setInboxReportId(next.id);
            setInboxMobilePane('detail');
          } else {
            setInboxReportId(null);
            setInboxMobilePane('list');
          }
        }
      };

      const openInboxReportObject = async (message) => {
        const target = inboxReportTarget(message);
        if (!target) {
          showToast('这条汇报没有可打开的关联对象', true);
          return;
        }
        if (!inboxReportTargetExists(state, target)) {
          showToast('关联对象不存在或已不可用', true);
          await refreshWorkspace();
          return;
        }
        const ret = {
          messageId: message.id,
          scrollTop: inboxListScrollRef.current || 0,
          fromTab: tab,
          fromSelectedTaskId: selectedTaskId,
          fromSelectedReqId: selectedReqId,
          fromSelectedMemKey: selectedMemKey,
          fromMemView: memView,
          fromHistMode: histMode,
        };
        setInboxReturn(ret);
        setInboxOpen(false);
        setInboxMobilePane('list');
        if (target.kind === 'task') {
          setTab('tasks');
          setSelectedTaskId(target.id);
          setTaskFocus(null);
        } else {
          setTab('requirements');
          setSelectedReqId(target.id);
        }
      };

      const returnToInbox = () => {
        const ret = inboxReturn;
        if (!ret) return;
        if (ret.fromTab) setTab(ret.fromTab);
        setSelectedTaskId(ret.fromSelectedTaskId || null);
        setSelectedReqId(ret.fromSelectedReqId || null);
        setSelectedMemKey(ret.fromSelectedMemKey || null);
        if (ret.fromMemView) setMemView(ret.fromMemView);
        if (ret.fromHistMode) setHistMode(ret.fromHistMode);
        setInboxTab('reports');
        setInboxReportId(ret.messageId);
        setInboxMobilePane('list');
        inboxRestoreRef.current = { scrollTop: ret.scrollTop, messageId: ret.messageId };
        setInboxReturn(null);
        setInboxOpen(true);
      };

      const staleInboxPending = async () => {
        setInboxPendingId(null);
        await refreshWorkspace();
        showToast('该待办已处理或状态已变化，已刷新待处理列表', false);
      };

      const goToPending = async (item) => {
        if (!item) return;
        const task = item.taskId ? (asArray(state.tasks).find((t) => t.id === item.taskId) || null) : null;
        if (item.kind === 'candidate') {
          const mem = asArray(state.memories).find((m) => m.id === item.memoryId) || null;
          if (!mem || mem.status !== 'candidate') { await staleInboxPending(); return; }
          setInboxOpen(false);
          setInboxReturn(null);
          openMemory(item.memoryId, { openDetail: true });
          return;
        }
        if (item.kind === 'note-review') {
          const noteIds = asArray(item.noteIds);
          const pendingNote = task ? asArray(state.taskNotes).find((n) => n.taskId === task.id && noteIds.includes(n.id) && taskNoteVisibility(n) === 'pending') : null;
          if (!task || !pendingNote) { await staleInboxPending(); return; }
          setInboxOpen(false);
          setInboxReturn(null);
          setTab('tasks');
          setSelectedTaskId(task.id);
          setTaskFocus({ taskId: task.id, target: 'note', noteId: pendingNote.id, nonce: Date.now() });
          return;
        }
        if (item.kind === 'review' || item.kind === 'delegated-review') {
          const target = inboxReviewFocusTarget(item, task);
          if (!target) { await staleInboxPending(); return; }
          setInboxOpen(false);
          setInboxReturn(null);
          setTab('tasks');
          setSelectedTaskId(task.id);
          if (target === 'acceptance') setTaskFocus({ taskId: task.id, target: 'acceptance', nonce: Date.now() });
          else setTaskFocus({ taskId: task.id, target: 'delivery', nonce: Date.now() });
          return;
        }
        if (item.kind === 'invite') {
          if (!task || taskPendingInvites(task).length === 0) { await staleInboxPending(); return; }
          setInboxOpen(false);
          setInboxReturn(null);
          setTab('tasks');
          setSelectedTaskId(task.id);
          setTaskFocus({ taskId: task.id, target: 'collab', nonce: Date.now() });
          return;
        }
        if (item.kind === 'blocked' || item.kind === 'failed') {
          if (!task || (item.kind === 'blocked' && task.status !== 'blocked') || (item.kind === 'failed' && task.status !== 'failed')) { await staleInboxPending(); return; }
          setInboxOpen(false);
          setInboxReturn(null);
          setTab('tasks');
          setSelectedTaskId(task.id);
          return;
        }
        if (item.kind === 'closeable') {
          const req = asArray(state.requirements).find((r) => r.id === item.requirementId) || null;
          const tasks = req ? asArray(state.tasks).filter((t) => t.requirementId === req.id && !t.archivedAt) : [];
          if (!req || req.archivedAt || !['confirmed', 'active'].includes(req.status) || tasks.length === 0 || !tasks.every((t) => ['done', 'cancelled'].includes(t.status))) {
            await staleInboxPending();
            return;
          }
          setInboxOpen(false);
          setInboxReturn(null);
          openReq(req.id);
          return;
        }
        await staleInboxPending();
      };

      const toggleInbox = () => {
        if (inboxOpen) { setInboxOpen(false); return; }
        setInboxReturn(null);
        setInboxTab(inboxCount === 0 && inboxUnreadCount > 0 ? 'reports' : 'pending');
        setInboxMobilePane('list');
        setInboxOpen(true);
      };

      // ---------------- body ----------------
      let body = null;
      if (!booted) {
        body = h(Empty, { title: '正在加载任务中心…', hint: '正在连接工作区任务中心服务。' });
      } else if (bootError) {
        body = h(Empty, {
          title: '任务中心加载失败',
          hint: bootError,
          children: h('div', { className: 'wh-empty-actions' },
            h('button', { type: 'button', className: 'wh-btn sm primary', onClick: () => { setBootError(''); setReloadKey((v) => v + 1); } }, '重试'),
          ),
        });
      } else if (workspaces.length === 0) {
        body = h(Empty, {
          title: '还没有纳入任务中心的工作区',
          hint: '任务中心只显示已纳入管理的工作区。请从 DSH 已有工作区中选择要纳入管理的项目；临时目录或试验仓库可以保持不纳入。',
          children: h('div', { className: 'wh-empty-actions' },
            h('button', { type: 'button', className: 'wh-btn sm primary', onClick: () => setModal({ type: 'workspaces' }) }, '管理工作区'),
            h('button', { type: 'button', className: 'wh-btn sm', onClick: () => setReloadKey((v) => v + 1) }, '刷新'),
          ),
        });
      } else if (!workspaceId) {
        body = h(Empty, { title: '请选择工作区', hint: '在顶部选择一个工作区后开始使用。' });
      } else if (!data && loadError) {
        body = h(Empty, {
          title: '工作区数据加载失败',
          hint: loadError,
          children: h('div', { className: 'wh-empty-actions' },
            h('button', { type: 'button', className: 'wh-btn sm primary', onClick: () => setReloadKey((v) => v + 1) }, '重试'),
          ),
        });
      } else if (!data) {
        body = h(Empty, { title: '正在加载工作区数据…', hint: '正在同步需求、任务、记忆与事件。' });
      } else if (tab === 'tasks') {
        body = h(TasksView, {
          workspaceId: data.workspaceId || workspaceId, state, modules, sessions, agentStatus, moduleFilter: effectiveModule, query,
          selectedTaskId, onSelectTask: setSelectedTaskId,
          act: runAction, busy, openReq, openMemory, openMemoryTab, openSession, clearQuery, focusRequest: taskFocus, onForceManual: forceManual,
        });
      } else if (tab === 'requirements') {
        body = h(RequirementsView, {
          state, modules, sessions, agentStatus, moduleFilter: effectiveModule, query,
          selectedReqId, onSelectReq: setSelectedReqId,
          act: runAction, busy, openTask, openReq, openMemory, openMemoryTab, openSession, clearQuery,
        });
      } else if (tab === 'sessions') {
        body = h(SessionsView, {
          state, sessions, query, openTask, openReq, openSession, openMemory,
          act: runAction, busy,
        });
      } else if (tab === 'memory') {
        body = h(MemoryView, {
          view: memView, onViewChange: setMemView, state, modules, query,
          selectedMemKey, onSelectMem: setSelectedMemKey,
          act: runAction, busy, openTask, openReq, openMemoryTab, openSession, clearQuery,
          workspace: data.workspace, detailRequest: memoryDetailRequest,
        });
      } else {
        body = h(HistoryView, {
          mode: histMode, setMode: setHistMode, state, modules,
          workspace: data.workspace, workspaceId: data.workspaceId || workspaceId, serverTime: data.serverTime,
          openTask, openReq, openMemory, openSession,
        });
      }

      // ---------------- global modals ----------------
      let globalModal = null;
      if (modal) {
        const close = () => setModal(null);
        if (modal.type === 'task-create') {
          globalModal = h(TaskFormModal, {
            mode: 'create', state, modules, act: runAction, onClose: close,
            onCreated: (res) => {
              const id = pickResultId(res, 'T');
              setTab('tasks');
              if (id) setSelectedTaskId(id);
            },
          });
        } else if (modal.type === 'req-create') {
          globalModal = h(RequirementFormModal, {
            mode: 'create', modules, act: runAction, onClose: close,
            onCreated: (res) => {
              const id = pickResultId(res, 'R');
              setTab('requirements');
              if (id) setSelectedReqId(id);
            },
          });
        } else if (modal.type === 'memory-create') {
          globalModal = h(MemoryFormModal, {
            mode: 'create', act: runAction, modules, onClose: close,
            onCreated: (res) => {
              const id = pickResultId(res, 'W');
              setTab('memory');
              setMemView('list');
              if (id) setSelectedMemKey(pKeyOf(id));
            },
          });
        } else if (modal.type === 'settings') {
          globalModal = h(SettingsModal, { key: data?.workspaceId || '', data, act: runAction, onClose: close, onPolicySaved: refreshDelegatedView });
        } else if (modal.type === 'modules') {
          globalModal = h(ModuleManagerModal, { state, act: runAction, onClose: close });
        } else if (modal.type === 'workspaces') {
          globalModal = h(WorkspaceManagerModal, {
            allWorkspaces, currentWorkspaceId: workspaceId,
            onClose: close,
            onSaved: handleWorkspaceSaved,
          });
        }
      }

      return h('div', { className: 'wh-page' },
        h('div', { className: 'wh-head' },
          h('span', { className: 'wh-title' }, '任务中心'),
          h('span', { className: 'wh-ws', title: '切换工作区' },
            h('span', { style: { color: 'var(--wh-muted)' } }, '工作区'),
            h('select', {
              value: workspaceId, 'aria-label': '选择工作区', disabled: workspaces.length === 0,
              onChange: (e) => changeWorkspace(e.target.value),
            },
              workspaces.length === 0
                ? h('option', { value: '' }, '未纳入工作区')
                : workspaces.map((w) => h('option', { key: w.id, value: w.id }, w.title + (w.path ? ' · ' + w.path : ''))),
            ),
          ),
          h('button', { type: 'button', className: 'wh-btn sm ghost', onClick: () => setModal({ type: 'workspaces' }), title: '管理已纳入任务中心的工作区与模式' }, '管理工作区'),
          activeModules.length > 0
            ? h('span', { className: 'wh-ws', title: '按模块筛选任务与需求' },
                h('span', { style: { color: 'var(--wh-muted)' } }, '模块'),
                h('select', { value: effectiveModule, 'aria-label': '按模块筛选', onChange: (e) => setModuleFilter(e.target.value) },
                  h('option', { value: 'all' }, '全部模块'),
                  activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                ),
              )
            : null,
          h('button', { type: 'button', className: 'wh-btn sm ghost', onClick: () => setModal({ type: 'modules' }), title: '管理模块（可选）' }, '管理模块'),
          h('span', { className: 'wh-spacer' }),
          tab !== 'history'
            ? h('div', { className: 'wh-search' },
                h('span', { 'aria-hidden': true }, '⌕'),
                h('input', {
                  value: query,
                  'aria-label': '筛选当前页签',
                  placeholder: tab === 'memory' ? '搜索记忆标题、内容、标签…' : tab === 'sessions' ? '搜索会话、关联任务或私有记忆…' : tab === 'requirements' ? '搜索需求编号、标题、任务…' : '搜索任务编号、标题、标签…',
                  onChange: (e) => setQuery(e.target.value),
                }),
              )
            : null,
          h('button', {
            type: 'button', ref: inboxTriggerRef, className: 'wh-btn', 'aria-haspopup': 'dialog', 'aria-expanded': inboxOpen,
            title: '待处理事项与未读汇报：待验收结果、待确认记忆、阻塞/失败任务、可收口需求与需求协调汇报', onClick: toggleInbox,
          },
            '收件箱',
            inboxBadgeCount > 0 ? h('span', { className: 'wh-inbox-count' }, String(inboxBadgeCount)) : null,
          ),
          createLabel ? h('button', { type: 'button', className: 'wh-btn primary', onClick: openCreate }, createLabel) : null,
          h('button', { type: 'button', className: 'wh-btn ghost', onClick: () => setModal({ type: 'settings' }), title: '任务中心设置' }, '设置'),
        ),
        h('div', { className: 'wh-tabs', role: 'tablist', 'aria-label': '任务中心页签' },
          [
            ['tasks', '任务', taskCount],
            ['requirements', '需求', reqCount],
            ['sessions', '会话记录', asArray(state.sessionRecords).length],
            ['memory', '记忆', candidateCount],
            ['history', '历史', 0],
          ].map(([k, label, count]) => h('button', {
            key: k, type: 'button', role: 'tab', 'aria-selected': tab === k,
            className: 'wh-tab' + (tab === k ? ' on' : ''), onClick: () => switchTab(k),
          },
            label,
            k === 'memory'
              ? (count > 0 ? h('span', { className: 'wh-pill', title: '待确认候选记忆 ' + count + ' 条' }, String(count)) : null)
              : (data && count > 0 ? h('span', { className: 'wh-tab-count', style: { fontSize: '10px', color: 'var(--wh-muted)' } }, String(count)) : null),
          )),
          tab === 'memory'
            ? h('div', { className: 'wh-view-switch', role: 'tablist', 'aria-label': '记忆视图' },
                [['list', '清单'], ['graph', '图谱']].map(([k, label]) => h('button', {
                  key: k, type: 'button', role: 'tab', 'aria-selected': memView === k, className: memView === k ? 'on' : '', onClick: () => setMemView(k),
                }, label)),
              )
            : null,
          tab === 'history'
            ? h('div', { className: 'wh-view-switch', role: 'tablist', 'aria-label': '历史视图' },
                [['timeline', '时间线'], ['search', '搜索']].map(([k, label]) => h('button', {
                  key: k, type: 'button', role: 'tab', 'aria-selected': histMode === k, className: histMode === k ? 'on' : '', onClick: () => setHistMode(k),
                }, label)),
              )
            : null,
          data && loadError
            ? h('button', { type: 'button', className: 'wh-sync err', onClick: () => setReloadKey((v) => v + 1), title: '同步失败：' + loadError + '（点击立即重试）' }, '同步失败 · 点击重试')
            : h('span', { className: 'wh-sync', title: workspaceTitle ? workspaceTitle + (workspacePath ? ' · ' + workspacePath : '') : '' },
                data ? '最近更新 ' + (fmtClock(data.serverTime) || '—') + (workspaceTitle ? ' · ' + workspaceTitle : '') : (loading ? '同步中…' : ''),
              ),
        ),
        inboxReturn && !inboxOpen
          ? h('div', { className: 'wh-inbox-returnbar', role: 'status' },
              h('span', {}, '正在查看汇报的关联对象'),
              h('button', { type: 'button', className: 'wh-btn sm', onClick: returnToInbox }, '← 返回汇报列表（保持原位）'),
            )
          : null,
        inboxOpen
          ? h(React.Fragment, null,
              h('div', { className: 'wh-inbox-mask', onClick: () => setInboxOpen(false) }),
              h('div', { className: 'wh-inbox-pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': '收件箱', tabIndex: -1, ref: inboxPopRef },
                h('div', { className: 'wh-inbox-head' },
                  h('b', {}, '收件箱'),
                  h('span', { className: 'wh-muted' }, inboxCount + ' 项待处理' + (inboxUnreadCount > 0 ? ' · ' + inboxUnreadCount + ' 条未读汇报' : '')),
                  h('span', { className: 'wh-spacer' }),
                  h('button', { type: 'button', className: 'wh-x', 'aria-label': '关闭收件箱', onClick: () => setInboxOpen(false) }, '×'),
                ),
                h('div', { className: 'wh-inbox-tabs', role: 'tablist', 'aria-label': '收件箱消息类型' },
                  h('button', { type: 'button', role: 'tab', 'aria-selected': inboxTab === 'pending', 'data-inbox-autofocus': inboxTab === 'pending' ? 'true' : undefined, className: 'wh-inbox-tab' + (inboxTab === 'pending' ? ' on' : ''), onClick: () => { setInboxTab('pending'); setInboxMobilePane('list'); } },
                    '待处理', inboxCount > 0 ? h('span', { className: 'wh-inbox-tab-count' }, String(inboxCount)) : null),
                  h('button', { type: 'button', role: 'tab', 'aria-selected': inboxTab === 'reports', 'data-inbox-autofocus': inboxTab === 'reports' ? 'true' : undefined, className: 'wh-inbox-tab' + (inboxTab === 'reports' ? ' on' : ''), onClick: () => { setInboxTab('reports'); setInboxMobilePane('list'); } },
                    '汇报', inboxUnreadCount > 0 ? h('span', { className: 'wh-inbox-tab-count unread' }, String(inboxUnreadCount)) : (inboxMessages.length > 0 ? h('span', { className: 'wh-inbox-tab-count' }, String(inboxMessages.length)) : null)),
                ),
                h('div', { className: 'wh-inbox-split' + (inboxMobilePane === 'detail' ? ' mobile-detail' : '') },
                  h('div', { className: 'wh-inbox-list', ref: inboxListRef, onScroll: (e) => { inboxListScrollRef.current = e.currentTarget.scrollTop; } },
                    inboxTab === 'reports' ? renderInboxReports() : renderInboxPending(),
                  ),
                  h('div', { className: 'wh-inbox-detail', role: 'region', 'aria-label': inboxTab === 'reports' ? '汇报全文' : '待处理详情' },
                    inboxTab === 'reports' ? renderInboxReportDetail() : renderInboxPendingDetail(),
                  ),
                ),
              ),
            )
          : null,
        body,
        globalModal,
      );
    }

    // ------------------------------------------------------------------
    // In-conversation task result card (rendered above the hub notification)
    // ------------------------------------------------------------------
    function taskResultSelector(owner) {
      const source = owner && owner.source;
      if (!source || source.kind !== 'workspace-hub' || !source.hub || !Array.isArray(source.hub.cards)) return null;
      const cards = source.hub.cards.filter((c) => c && c.type === 'task-result');
      return cards.length > 0 ? { cards } : null;
    }

    function TaskResultMessageCard({ matched, sessionId }) {
      const cards = asArray(matched && matched.cards);
      if (cards.length === 0) return null;
      return h('div', { className: 'wh-embed wh-msg-wrap' },
        cards.map((card) => h(TaskResultCardItem, { key: String(card.taskId || '') + ':' + String(card.submittedAt || ''), card, sessionId })),
      );
    }

    function TaskResultCardItem({ card, sessionId }) {
      const [status, setStatus] = React.useState(card.status || 'review');
      const [expanded, setExpanded] = React.useState(false);
      const [error, setError] = React.useState('');
      const taskId = card.taskId || '';
      const keyPoints = resultKeyPointsOf({ keyPoints: card.keyPoints });
      const keyPointLines = keyPoints.flatMap((line) => splitReadableSentences(line));
      const details = [
        ['改动', card.changes],
        ['风险', card.risks],
        ['下一步', card.nextSteps],
      ].filter((pair) => pair[1]);
      const openHub = () => {
        requestHubNav({ workspaceId: card.workspaceId, tab: 'tasks', taskId, sourceSessionId: sessionId });
        if (!tryOpenPanel() && !openTaskSidebar(sessionId)) setError('无法打开任务中心，请从左侧栏进入。');
      };
      return h('div', { className: 'wh-msgcard', role: 'group', 'aria-label': '任务结果 ' + taskId },
        h('div', { className: 'wh-msgcard-top' },
          h('span', { className: 'wh-msgcard-kicker' }, '任务结果'),
          h('span', { className: 'wh-msgcard-id' }, taskId),
          h(StatusText, { map: TASK_STATUS, value: status }),
          card.requirementId ? h('span', { className: 'wh-chip purple' }, card.requirementId) : null,
        ),
        h('div', { className: 'wh-msgcard-title' }, card.title || '未命名任务'),
        h('div', { className: 'wh-msgcard-summary' }, h(ReadableLines, { text: card.summary || '（未提供结果摘要）' })),
        status === 'review'
          ? h('div', { className: 'wh-msgcard-reminder' }, '人工验收步骤状态请前往任务中心核对；本卡片不显示实时勾选进度，也不能直接确认验收。')
          : null,
        expanded
          ? h('div', { className: 'wh-msgcard-details' },
              keyPointLines.length || details.length
                ? h('div', { className: 'wh-result-stack' },
                    keyPointLines.length
                      ? h('div', { className: 'wh-result-block' },
                          h('h4', {}, '关键要点'),
                          h('ul', { className: 'wh-result-points wh-readable-lines' }, keyPointLines.map((line, i) => h('li', { key: i }, inlineDescriptionText(line)))),
                        )
                      : null,
                    details.map((pair) => h('div', { key: pair[0], className: 'wh-result-block' + (pair[0] === '风险' ? ' risk' : '') },
                      h('h4', {}, pair[0]),
                      h('div', { className: 'wh-result-text' }, h(ReadableLines, { text: pair[1] })),
                    )),
                  )
                : h('div', { className: 'wh-muted', style: { fontSize: '11px' } }, '没有更多结果字段。'),
              card.tests
                ? h('div', { className: 'wh-evidence-card', style: { marginTop: '8px' } },
                    h('div', { className: 'wh-evidence-top' }, h(Chip, { tone: 'accent' }, !Number(card.submissionVersion) ? '验证记录（旧版混合）· 来源未分项' : '自动化验证证据 · 提交时记录')),
                    h('div', { className: 'wh-evidence-text' }, h(EvidenceLines, { text: card.tests })),
                    h('div', { className: 'wh-evidence-meta' }, !Number(card.submissionVersion)
                      ? '旧版原文保留，来源未分项，不作为结构化自动化验证结果；不计入人工验收步骤。'
                      : '只读，无需人工执行；不计入人工验收步骤。'),
                  )
                : null,
              card.submittedAt
                ? h('div', { className: 'wh-muted', style: { fontSize: '10.5px', marginTop: '6px' } },
                    '提交于 ' + fmtDateTime(card.submittedAt) + (card.submittedByLabel ? ' · ' + card.submittedByLabel : ''),
                  )
                : null,
            )
          : null,
        h('div', { className: 'wh-msgcard-actions' },
          h('button', { type: 'button', className: 'wh-btn sm ghost', onClick: () => setExpanded((v) => !v) }, expanded ? '收起结果' : '查看结果'),
          status === 'review'
            ? h('button', { type: 'button', className: 'wh-btn sm primary', onClick: openHub }, '前往验收')
            : h('span', { className: 'wh-chip good' }, '已完成'),
          h('button', { type: 'button', className: 'wh-btn sm linklike', onClick: openHub }, '在任务中心查看 ↗'),
        ),
        error ? h('div', { className: 'wh-msgcard-error', role: 'alert' }, error) : null,
      );
    }

    // ------------------------------------------------------------------
    // Composer dock: requirement context above the input box
    // ------------------------------------------------------------------
    function SessionRequirementDock(props) {
      const sessionId = (props && props.sessionId) || null;
      const [data, setData] = React.useState(null);
      React.useEffect(() => {
        if (!sessionId) return undefined;
        let alive = true;
        let timer = null;
        let resolvedWs = '';
        const load = async () => {
          try {
            if (!resolvedWs) {
              const boot = await fetchJson(ROUTE + '/state');
              if (!alive) return;
              for (const w of asArray(boot && boot.workspaces)) {
                const res = await fetchJson(ROUTE + '/state?workspaceId=' + encodeURIComponent(w.id));
                if (!alive) return;
                if (asArray(res.sessions).some((s) => s.id === sessionId)) {
                  resolvedWs = w.id;
                  setData(res);
                  break;
                }
              }
            } else {
              const res = await fetchJson(ROUTE + '/state?workspaceId=' + encodeURIComponent(resolvedWs));
              if (alive) setData(res);
            }
          } catch (e) {
            /* keep the last snapshot; the dock hides when no requirement context is known */
          }
        };
        load();
        timer = setInterval(() => { if (document.visibilityState !== 'hidden') load(); }, 3500);
        const onVis = () => { if (document.visibilityState === 'visible') load(); };
        document.addEventListener('visibilitychange', onVis);
        return () => {
          alive = false;
          if (timer) clearInterval(timer);
          document.removeEventListener('visibilitychange', onVis);
        };
      }, [sessionId]);
      if (!sessionId || !data) return null;
      const state = (data && data.state) || {};
      const tasks = asArray(state.tasks).filter((t) => !t.archivedAt);
      const openReqs = asArray(state.requirements).filter((r) => !r.archivedAt && ['draft', 'confirmed', 'active', 'on_hold'].indexOf(r.status) >= 0);
      const myTasks = tasks.filter((t) => (t.executor && t.executor.sessionId === sessionId) || t.sourceSessionId === sessionId);
      const reqTaskIds = {};
      for (const t of myTasks) if (t.requirementId) reqTaskIds[t.requirementId] = 1;
      const candidates = openReqs.filter((r) => r.sourceSessionId === sessionId || reqTaskIds[r.id]);
      if (candidates.length === 0) return null;
      const rank = { active: 0, confirmed: 1, on_hold: 2, draft: 3 };
      candidates.sort((a, b) => ((rank[a.status] == null ? 9 : rank[a.status]) - (rank[b.status] == null ? 9 : rank[b.status])) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      const req = candidates[0];
      const reqTasks = tasks.filter((t) => t.requirementId === req.id);
      const countText = reqTasks.length === 0 ? '0 个任务' : reqTasks.length + ' 个任务 · ' + taskCountsSummary(reqTasks);
      const openPanel = () => {
        if (openTaskSidebar(sessionId)) return;
        requestHubNav({ workspaceId: data.workspaceId, tab: 'tasks', sourceSessionId: sessionId });
        tryOpenPanel();
      };
      const barTitle = req.id + ' ' + req.title + ' · ' + countText + ' — 打开右侧任务面板';
      return h('div', { className: 'wh-embed wh-reqbar-wrap' },
        h('button', {
          type: 'button', className: 'wh-reqbar', title: barTitle,
          'aria-label': '当前需求上下文：' + req.id + ' ' + req.title + '，' + countText + '，打开任务面板',
          onClick: openPanel,
        },
          h('span', { className: 'wh-reqbar-glyph', 'aria-hidden': true },
            h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              h('path', { d: 'M4 6.2l1.7 1.7L9 4.6' }),
              h('path', { d: 'M12 6.2h8' }),
              h('path', { d: 'M4 12l1.7 1.7L9 10.4' }),
              h('path', { d: 'M12 12h8' }),
              h('path', { d: 'M4 17.8l1.7 1.7L9 16.2' }),
              h('path', { d: 'M12 17.8h8' }),
            ),
          ),
          h('span', { className: 'wh-reqbar-label' }, '需求上下文'),
          h('span', { className: 'wh-reqbar-objective' },
            h('span', { className: 'wh-reqbar-id' }, req.id),
            h('span', { className: 'wh-reqbar-title' }, req.title),
          ),
          h('span', { className: 'wh-reqbar-meta', title: countText }, countText),
          h('span', { className: 'wh-reqbar-go', 'aria-hidden': true },
            h('span', { className: 'wh-reqbar-go-text' }, '任务面板'),
            h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              h('path', { d: 'M7 17L17 7' }),
              h('path', { d: 'M8 7h9v9' }),
            ),
          ),
        ),
      );
    }

    // ------------------------------------------------------------------
    // Right sidebar tab: session tasks
    // ------------------------------------------------------------------
    function SessionTasksTab(props) {
      let tabInfo = null;
      if (props && typeof props.useTabInfo === 'function') {
        try { tabInfo = props.useTabInfo(); } catch (e) { tabInfo = null; }
      }
      const sessionId = (props && props.sessionId) || (tabInfo && tabInfo.tab && tabInfo.tab.sessionId) || null;
      const [workspaceId, setWorkspaceId] = React.useState('');
      const [data, setData] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const busyRef = React.useRef(false);
      const [moduleFilter, setModuleFilter] = React.useState('all');
      const [claiming, setClaiming] = React.useState(null);
      const [modal, setModal] = React.useState(null);
      const [reloadKey, setReloadKey] = React.useState(0);
      const [v4Modal, setV4Modal] = React.useState(null);
      const [noteTitle, setNoteTitle] = React.useState('');
      const [noteText, setNoteText] = React.useState('');
      const [noteKind, setNoteKind] = React.useState('note');
      const [noteTarget, setNoteTarget] = React.useState('');
      const [proposeId, setProposeId] = React.useState('');
      const [proposeTitle, setProposeTitle] = React.useState('');
      const [proposeContent, setProposeContent] = React.useState('');
      const [proposeKind, setProposeKind] = React.useState('summary');
      const [proposeScope, setProposeScope] = React.useState('workspace');
      const [proposeModuleId, setProposeModuleId] = React.useState('');
      const [regTitle, setRegTitle] = React.useState('');
      const [regDesc, setRegDesc] = React.useState('');
      const [regType, setRegType] = React.useState('feature');
      const [regPriority, setRegPriority] = React.useState('P2');
      const [regReq, setRegReq] = React.useState('none');
      const [regNewReq, setRegNewReq] = React.useState('');
      const [forkParentId, setForkParentId] = React.useState('');
      const [v4ShowAllMemories, setV4ShowAllMemories] = React.useState(false);

      const showToast = (text, isError) => showWhToast(text, isError, 'session');
      React.useEffect(() => { setForkParentId(''); setV4ShowAllMemories(false); }, [sessionId]);

      // resolve which workspace this session belongs to, then poll its state
      React.useEffect(() => {
        if (!sessionId) {
          setLoading(false);
          return undefined;
        }
        let alive = true;
        let timer = null;
        let resolvedWs = '';
        setLoading(true);
        setError('');
        const loadWs = (wsId) => fetchJson(ROUTE + '/state?workspaceId=' + encodeURIComponent(wsId));
        const tick = async () => {
          try {
            if (!resolvedWs) {
              let boot;
              try {
                boot = await fetchJson(ROUTE + '/state');
              } catch (e) {
                if (alive) { setError(errText(e)); setLoading(false); }
                return;
              }
              if (!alive) return;
              const list = asArray(boot && boot.workspaces);
              let found = null;
              for (const w of list) {
                if (!alive) return;
                try {
                  const res = await loadWs(w.id);
                  if (!alive) return;
                  if (asArray(res.sessions).some((s) => s.id === sessionId)) { found = { id: w.id, res }; break; }
                } catch (e) { /* try the next workspace */ }
              }
              if (!found && list.length > 0) {
                let saved = '';
                try { saved = localStorage.getItem(WS_STORAGE_KEY) || ''; } catch (e) { /* ignore */ }
                const pick = list.find((w) => w.id === saved) || list[0];
                try {
                  const res = await loadWs(pick.id);
                  if (!alive) return;
                  found = { id: pick.id, res };
                } catch (e) {
                  if (alive) { setError(errText(e)); setLoading(false); }
                  return;
                }
              }
              if (!alive) return;
              if (!found) {
                setError('当前没有可用工作区。');
                setLoading(false);
                return;
              }
              resolvedWs = found.id;
              setWorkspaceId(found.id);
              setData(found.res);
              setError('');
              setLoading(false);
            } else {
              try {
                const res = await loadWs(resolvedWs);
                if (!alive) return;
                setData(res);
                setError('');
              } catch (e) {
                if (alive) setError(errText(e));
              }
              if (alive) setLoading(false);
            }
          } catch (e) {
            if (alive) { setError(errText(e)); setLoading(false); }
          }
        };
        tick();
        timer = setInterval(() => {
          if (document.visibilityState === 'hidden') return;
          tick();
        }, 3000);
        const onVis = () => { if (document.visibilityState === 'visible') tick(); };
        document.addEventListener('visibilitychange', onVis);
        return () => {
          alive = false;
          if (timer) clearInterval(timer);
          document.removeEventListener('visibilitychange', onVis);
        };
      }, [sessionId, reloadKey]);

      const act = async (action, payload, okMsg, onFailure) => {
        const wsId = workspaceId;
        if (!wsId) {
          showToast('尚未确定工作区，请稍后重试', true);
          return null;
        }
        if (busyRef.current) return null;
        busyRef.current = true;
        setBusy(true);
        try {
          const res = await postJson('/action', { workspaceId: wsId, action, payload: payload || {} });
          setData((prev) => applyWorkspaceActionResponse(prev, res, action, wsId));
          if (action === 'task.accept' && !res?.state) setReloadKey((key) => key + 1);
          if (action === 'task.retry_wake' && res?.message) showToast(res.message, ['failed', 'unknown'].includes(res.wakes?.[0]?.status));
          else if (okMsg) showToast(taskActionSuccessMessage(action, okMsg, res), false);
          return res;
        } catch (e) {
          showToast(errText(e), true);
          onFailure?.(e);
          return null;
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      };

      const jumpTask = (taskId) => {
        requestHubNav({ workspaceId: workspaceId || undefined, tab: 'tasks', taskId, sourceSessionId: sessionId });
        if (!tryOpenPanel()) showToast('无法打开任务中心：布局服务不可用', true);
      };
      const jumpReq = (reqId) => {
        requestHubNav({ workspaceId: workspaceId || undefined, tab: 'requirements', reqId, sourceSessionId: sessionId });
        if (!tryOpenPanel()) showToast('无法打开任务中心：布局服务不可用', true);
      };
      const jumpMemory = (memId) => {
        if (!memId) return;
        requestHubNav({ workspaceId: workspaceId || undefined, tab: 'memory', memKey: pKeyOf(memId), sourceSessionId: sessionId });
        if (!tryOpenPanel()) showToast('无法打开任务中心：布局服务不可用', true);
      };
      const openHub = () => {
        requestHubNav({ workspaceId: workspaceId || undefined, tab: 'tasks', sourceSessionId: sessionId });
        if (!tryOpenPanel()) showToast('无法打开任务中心：布局服务不可用', true);
      };
      const openSession = (id) => {
        if (!tryOpenSession(id)) showToast('无法打开会话：会话服务不可用', true);
      };
      const closeModal = () => setModal(null);

      if (!sessionId) {
        return h('div', { className: 'wh-tasks-tab' },
          h('div', { className: 'wh-tab-head' },
            h('span', { className: 'wh-tab-title' }, '本会话任务'),
          ),
          h('div', { className: 'wh-tab-empty' },
            h('div', { style: { fontWeight: 600, color: 'var(--wh-text)', marginBottom: '4px', fontSize: '12px' } }, '未识别会话'),
            '无法识别当前会话，暂时不能认领或派发任务。请从会话中打开右侧「任务」页签，或先打开任务中心查看全部任务。',
          ),
          h('div', { className: 'wh-tab-foot' },
            h('span', { className: 'wh-tab-note' }, '任务中心 · 会话任务'),
            h('button', { type: 'button', className: 'wh-btn linklike', onClick: openHub }, '打开任务中心 ↗'),
          ),
        );
      }

      const state = (data && data.state) || {};
      const tasks = asArray(state.tasks);
      const requirements = asArray(state.requirements);
      const modules = asArray(state.modules);
      const activeModules = modules.filter((m) => !m.archivedAt);
      const sessions = (data && data.sessions) || [];
      const agentStatus = (data && data.agentStatus) || {};
      const idx = indexState(state);
      const session = sessions.find((s) => s.id === sessionId) || null;
      const sessStatus = (data && (agentStatus[sessionId] || (session && session.status))) || 'offline';
      const openTasks = tasks.filter((t) => !t.archivedAt);
      const openReqs = requirements.filter((r) => !r.archivedAt);

      const myRawAll = openTasks.filter((t) => (t.executor && t.executor.sessionId === sessionId) || t.sourceSessionId === sessionId || (t.requirementId && idx.reqMap.get(t.requirementId) && idx.reqMap.get(t.requirementId).sourceSessionId === sessionId));
      const hostIds = {};
      for (const t of openTasks) if (t.executor && t.executor.sessionId === sessionId) hostIds[t.id] = 1;
      const attachedTasks = openTasks.filter((t) => t.attachedToTaskId && hostIds[t.attachedToTaskId]);
      const attachedSet = {};
      for (const t of attachedTasks) attachedSet[t.id] = 1;
      const myTasks = myRawAll.filter((t) => !attachedSet[t.id] && t.status !== 'unclaimed');
      const myTaskIds = new Set(myTasks.map((t) => t.id));
      const collabOnlyTasks = openTasks.filter((t) => asArray(t.collaborators).some((c) => c.sessionId === sessionId) && !myTaskIds.has(t.id));
      const pendingInvitesToMe = collaborationPendingForSession(state, sessionId);
      const watchingForMe = collaborationWatchingForSession(state, sessionId);
      const waitsForMe = collaborationWaitsForSession(state, sessionId);
      const sessionRecordForQueue = asArray(state.sessionRecords).find((record) => record.id === sessionId) || null;
      const queuePausedForMe = !!(sessionRecordForQueue && sessionRecordForQueue.queuePaused);
      const queuedForMe = sessionQueuedTasks(state, sessionId);
      const activeTaskForMe = openTasks.find((task) => task.executor && task.executor.sessionId === sessionId && ['in_progress', 'blocked'].includes(task.status)) || null;
      const statusRank = { review: 0, in_progress: 1, blocked: 2, assigned: 3, failed: 4, done: 5, cancelled: 6 };
      const mainTasks = myTasks.slice().sort((a, b) => (statusRank[a.status] == null ? 9 : statusRank[a.status]) - (statusRank[b.status] == null ? 9 : statusRank[b.status]) || byUpdatedDesc(a, b));
      const claimableAll = openTasks.filter((t) => t.status === 'unclaimed');
      const claimable = moduleFilter === 'all' ? claimableAll : claimableAll.filter((t) => t.moduleId === moduleFilter);
      const claimShown = claimable.slice(0, 12);

      // requirement context: sourced from this session, or linked to tasks this session holds
      const ctxCands = openReqs.filter((r) => r.sourceSessionId === sessionId || mainTasks.some((t) => t.requirementId === r.id) || attachedTasks.some((t) => t.requirementId === r.id));
      const reqRank = { active: 0, confirmed: 1, on_hold: 2, draft: 3, done: 4, cancelled: 5 };
      ctxCands.sort((a, b) => (reqRank[a.status] == null ? 9 : reqRank[a.status]) - (reqRank[b.status] == null ? 9 : reqRank[b.status]) || byUpdatedDesc(a, b));
      const ctxReq = ctxCands[0] || null;
      const ctxReqTaskText = ctxReq
        ? (() => {
            const ts = openTasks.filter((t) => t.requirementId === ctxReq.id);
            return ts.length === 0 ? '0 个任务' : ts.length + ' 个任务 · ' + taskCountsSummary(ts);
          })()
        : '';

      const v4Records = asArray(state.sessionRecords);
      const v4Record = v4Records.find((r) => r.id === sessionId) || null;
      const forkNeedsParent = !!(v4Record && v4Record.isFork && !v4Record.forkOf);
      const forkCandidates = forkNeedsParent
        ? v4Records.filter((r) => r.id !== sessionId && !r.isFork && !r.archivedAt).slice().sort(byUpdatedDesc)
        : [];
      const v4Links = asArray(state.sessionLinks).filter((l) => l.sessionId === sessionId).slice().sort((a, b) => {
        const ta = a.targetType === 'task' ? idx.taskMap.get(a.targetId) : idx.reqMap.get(a.targetId);
        const tb = b.targetType === 'task' ? idx.taskMap.get(b.targetId) : idx.reqMap.get(b.targetId);
        const endedA = sessionLinkDisplay(a, ta).ended ? 1 : 0;
        const endedB = sessionLinkDisplay(b, tb).ended ? 1 : 0;
        return (endedA - endedB) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });
      const v4Memories = asArray(state.sessionMemories)
        .filter((m) => m.sessionId === sessionId && !m.archivedAt)
        .slice()
        .sort(byUpdatedDesc);
      const eligibleReqs = openReqs.filter((r) => ['confirmed', 'active'].includes(r.status));
      const taskRoleFor = (taskId) => {
        const t = idx.taskMap.get(taskId);
        if (!t) return null;
        if (t.executor && t.executor.sessionId === sessionId) return 'executor';
        if (asArray(t.collaborators).some((c) => c.sessionId === sessionId)) return 'collaborator';
        return null;
      };
      const noteTargets = [];
      const seenTargets = {};
      for (const l of v4Links) {
        if (l.targetType === 'task' && idx.taskMap.get(l.targetId) && !seenTargets[l.targetId]) {
          seenTargets[l.targetId] = 1;
          noteTargets.push(idx.taskMap.get(l.targetId));
        }
      }
      for (const t of mainTasks) {
        if (!seenTargets[t.id]) { seenTargets[t.id] = 1; noteTargets.push(t); }
      }
      for (const t of collabOnlyTasks) {
        if (!seenTargets[t.id]) { seenTargets[t.id] = 1; noteTargets.push(t); }
      }
      const openRegisterModal = () => {
        const msg = v4Record && v4Record.lastMessage ? String(v4Record.lastMessage) : '';
        const fallback = (session && session.title) || '';
        setRegTitle((msg || fallback).slice(0, 36));
        setRegDesc(msg);
        setRegType('feature');
        setRegPriority('P2');
        setRegReq('none');
        setRegNewReq('');
        setV4Modal({ type: 'register-work' });
      };
      const submitRegisterWork = async () => {
        if (!regTitle.trim()) { showToast('请填写任务标题', true); return; }
        const payload = { session_id: sessionId, title: regTitle.trim(), description: regDesc.trim(), type: regType, priority: regPriority };
        if (regReq === '__new__') {
          if (!regNewReq.trim()) { showToast('请填写新需求标题', true); return; }
          payload.new_requirement_title = regNewReq.trim();
        } else if (regReq !== 'none') payload.requirement_id = regReq;
        const res = await act('session.register_task', payload, '已登记当前工作段并绑定本会话');
        if (res && res.task) {
          setV4Modal(null);
          jumpTask(res.task.id);
        }
      };
      const openPrivateModal = () => {
        setNoteTitle('');
        setNoteText('');
        setNoteKind('note');
        setNoteTarget((v4Links.find((l) => l.targetType === 'task' && l.relation === 'executing') || {}).targetId || '');
        setV4Modal({ type: 'private-note' });
      };
      const submitPrivateNote = async () => {
        if (!noteText.trim()) { showToast('请填写私有笔记内容', true); return; }
        const payload = { session_id: sessionId, content: noteText, kind: noteKind };
        if (noteTitle.trim()) payload.title = noteTitle.trim();
        if (noteTarget) payload.task_id = noteTarget;
        const res = await act('session.add_memory', payload, '已保存为会话私有笔记');
        if (res) setV4Modal(null);
      };
      const shareSessionNote = async (m) => {
        if (!m.targetTaskId) { showToast('这条笔记还没有关联任务', true); return; }
        await act('session.share_memory', { session_id: sessionId, id: m.id, task_id: m.targetTaskId }, '已共享到 ' + m.targetTaskId + ' 的共享笔记');
      };
      const openProposeSessionNote = (m) => {
        const task = m.targetTaskId ? idx.taskMap.get(m.targetTaskId) : null;
        setProposeId(m.id);
        setProposeTitle(sessionMemoryTitle(m, task));
        setProposeContent(m.content || '');
        setProposeKind(m.kind === 'decision' ? 'decision' : 'summary');
        setProposeScope('workspace');
        setProposeModuleId('');
        setV4Modal({ type: 'propose-memory' });
      };
      const submitProposal = async () => {
        const title = proposeTitle.trim();
        const content = proposeContent.trim();
        if (!title) { showToast('请填写项目记忆候选标题', true); return; }
        if (!content) { showToast('请填写项目记忆候选内容', true); return; }
        const payload = { session_id: sessionId, id: proposeId, title, content, kind: proposeKind, scope: proposeScope };
        if (proposeScope === 'module') {
          if (!proposeModuleId) { showToast('请选择模块', true); return; }
          payload.module_id = proposeModuleId;
        }
        const res = await act('session.propose_memory', payload, '已提议为项目记忆候选，请到记忆页确认');
        if (res) setV4Modal(null);
      };
      const ignoreThisSession = async () => {
        if (!v4Record) { showToast('当前会话还没有进入会话台账', true); return; }
        await act('session.ignore', { session_id: sessionId }, '已停止跟踪本次会话');
      };
      const summarizeSession = async () => {
        const res = await act('session.summarize', { session_id: sessionId });
        if (res) showToast(res.already ? '已存在内容相同的会话摘要候选' : '已生成会话摘要候选', false);
      };
      const resolveForkParent = async () => {
        const parentId = forkParentId;
        if (!parentId) { showToast('请选择父会话', true); return false; }
        const res = await act('session.resolve_fork', { session_id: sessionId, parent_session_id: parentId });
        if (res && res.linked) {
          showToast(res.already ? '该 Fork 已确认父会话' : '已确认父会话：私有记忆副本 ' + (res.copiedMemoryIds || []).length + ' 条，只读关联 ' + (res.inheritedLinks || 0) + ' 项', false);
          setForkParentId('');
          setV4Modal(null);
          return true;
        }
        if (res) showToast('未能确认父会话：' + (res.reason || '未知原因'), true);
        return false;
      };

      const claim = async (t, delegatedClaim) => {
        if (!sessionId) {
          showToast('未识别会话，无法认领', true);
          return false;
        }
        if (!workspaceId || !t || t.archivedAt || t.status !== 'unclaimed' || busy || claiming) return false;
        setClaiming(t.id);
        try {
          const payload = { id: t.id, session_id: sessionId, ...(delegatedClaim ? { delegated_claim: delegatedClaim } : {}) };
          const result = await act('task.claim', payload, delegatedClaim ? '' : '已认领 ' + t.id + '，任务归本会话执行', delegatedClaim ? (failure) => {
              setModal((current) => current?.type === 'delegated-claim' && current.task.id === t.id
                ? { ...current, error: errText(failure) } : current);
              if (failure.status === 409) setReloadKey((key) => key + 1);
            } : undefined);
          if (result && delegatedClaim) {
            const state = result.result?.task?.delegatedReview?.state;
            if (delegatedClaim === 'preserve' && state === 'eligible') showToast('已认领，并保留委托评审资格。');
            else if (delegatedClaim === 'manual' && state === 'manual') showToast('已认领，后续走人工验收。');
            else showToast('认领已返回，请刷新核对实际验收方式。', true);
          }
          return !!result;
        } finally {
          setClaiming(null);
        }
      };

      const renderClaimRow = (t) => h('div', { key: t.id, className: 'wh-claim-row' },
        h('div', {
          className: 'wh-claim-main' + (delegatedReviewPresentation(t) ? ' wh-claim-with-review' : ''), role: 'button', tabIndex: 0, title: '在任务中心查看 ' + t.id,
          onClick: () => jumpTask(t.id), onKeyDown: onEnterKey(() => jumpTask(t.id)),
        },
          h(Dot, { tone: 'hollow' }),
          h('span', { className: 'wh-t-id' }, t.id),
          h(TypeTag, { type: t.type }),
          h('span', { className: 'wh-claim-title' }, t.title),
          h(TaskStatusText, { task: t, showBase: false }),
          h(DelegatedReviewDetails, { task: t }),
        ),
        h('button', {
          type: 'button', className: 'wh-btn sm primary',
          disabled: busy || claiming === t.id || !workspaceId,
          title: isDelegatedFirstClaim(t) ? '先选择保留委托资格或人工验收' : '以当前会话认领该任务',
          onClick: () => isDelegatedFirstClaim(t) ? setModal({ type: 'delegated-claim', task: t, workspaceId, sessionId }) : claim(t),
        }, claiming === t.id ? '认领中…' : isDelegatedFirstClaim(t) ? '核对后认领…' : '认领'),
      );

      const renderTaskCard = (t) => {
        const ts = TASK_STATUS[t.status] || TASK_STATUS.unclaimed;
        const ex = t.executor || null;
        const branch = t.worktree && t.worktree.branch;
        const nodes = asArray(t.nodes);
        const doneNodes = nodes.filter((n) => n.status === 'done').length;
        const result = currentSubmissionOf(t);
        const exSid = ex && ex.sessionId ? ex.sessionId : null;
        const exStatus = exSid ? sessionStatusOf(sessions, agentStatus, exSid) : null;
        const isAttached = !!t.attachedToTaskId;
        const isCollabRole = asArray(t.collaborators).some((c) => c.sessionId === sessionId) && !(ex && ex.sessionId === sessionId);
        const execChipTone = isAttached ? 'amber' : (ex && ex.kind === 'subagent' ? 'purple' : 'accent');
        const accSteps = acceptanceStepsOf(t);
        const accDone = accSteps.filter((s) => s.done).length;
        return h('div', { key: t.id, className: 'wh-tcard' + (t.status === 'review' ? ' pending' : '') },
          h('div', { className: 'wh-tcard-top' },
            h(Dot, { tone: ts.dot }),
            h('span', { className: 'wh-t-id' }, t.id),
            h('span', { className: 'wh-tcard-title', title: '在任务中心查看 ' + t.id, role: 'button', tabIndex: 0, onClick: () => jumpTask(t.id), onKeyDown: onEnterKey(() => jumpTask(t.id)) }, t.title),
            h(TypeTag, { type: t.type }),
            h(TaskStatusText, { task: t }),
          ),
          h(DelegatedReviewDetails, { task: t, openTask: jumpTask }),
          h('div', { className: 'wh-tcard-meta' },
            isAttached
              ? h('span', { className: 'wh-chip amber' }, '并入 ' + t.attachedToTaskId + ' 的会话')
              : (ex ? h('span', { className: 'wh-chip ' + execChipTone }, execLabelOf(t)) : h('span', { className: 'wh-chip amber' }, '开放认领')),
            exStatus ? h(SessionState, { status: exStatus, compact: true }) : null,
            isCollabRole ? h('span', { className: 'wh-chip purple' }, '协作者') : null,
            branch ? h('span', { className: 'wh-chip mono', title: '分支 ' + branch }, branch) : (nodes.length ? h('span', { className: 'wh-chip' }, '共享 checkout') : null),
            nodes.length ? h('span', { className: 'wh-chip' }, '节点 ' + doneNodes + '/' + nodes.length) : null,
            accSteps.length ? h('span', { className: 'wh-acc-mini' + (accDone === accSteps.length ? ' ok' : ''), title: '验收步骤 ' + accDone + ' / ' + accSteps.length + ' 已确认' }, h('span', {}, '验收 '), h('b', {}, accDone + '/' + accSteps.length)) : null,
            h('span', { style: { marginLeft: 'auto' } }, fmtDateTime(t.updatedAt)),
          ),
          result && result.summary ? h('p', { className: 'wh-tcard-body' }, result.summary) : null,
          h('div', { className: 'wh-tcard-actions' },
            result
              ? h('button', { key: 'view', type: 'button', className: 'wh-btn sm ghost', disabled: busy, onClick: () => setModal({ type: 'result', task: t }) }, '查看结果')
              : null,
            t.status === 'review' && !t.archivedAt
              ? [
                   h('button', { key: 'return', type: 'button', className: 'wh-btn sm ghost', disabled: busy,
                     onClick: () => setModal({ type: 'return', task: t, ...observedSubmission(t, workspaceId) }) }, '退回修改'),
                   !developmentAcceptanceBlocked(t) ? h('button', { key: 'accept', type: 'button', className: 'wh-btn sm primary', disabled: busy || !result || acceptanceConsensusOf(t)?.state === 'unverifiable',
                     onClick: () => setModal({ type: 'accept', task: t, snapshot: captureAcceptanceSnapshot(t, workspaceId, [...idx.taskMap.values()]) }) }, '验收并归集') : null,
                ]
              : null,
            t.status === 'done' && !t.archivedAt
              ? h('button', { key: 'regress', type: 'button', className: 'wh-btn sm ghost', disabled: busy, onClick: () => setModal({ type: 'regression', task: t }) }, '报告回归')
              : null,
            h('button', { key: 'detail', type: 'button', className: 'wh-btn sm linklike', style: { marginLeft: 'auto' }, onClick: () => jumpTask(t.id) }, '详情 ↗'),
          ),
          h(AcceptanceConsensusNote, { task: t }),
        );
      };

      let modalNode = null;
      if (modal && modal.task) {
        const mt = modal.task;
        const latestTask = idx.taskMap.get(mt.id);
        if (modal.type === 'delegated-claim') {
          const stale = modal.workspaceId !== workspaceId || modal.sessionId !== sessionId || !isDelegatedFirstClaim(latestTask);
          const unconfirmed = shouldWarnDelegatedClaim(latestTask);
          const waitingForScope = ['development-owner-decision', 'development-unit-missing'].includes(latestTask?.delegatedReview?.reason)
            || !!(latestTask?.delegatedReview?.memberOfFeature || latestTask?.delegatedReview?.primaryTaskId);
          const start = async (intent) => {
            if (stale || busy || (intent === 'preserve' ? unconfirmed : waitingForScope)) return;
            if (await claim(latestTask, intent)) closeModal();
          };
          modalNode = h(Dialog, {
            title: '核对开工条件 · ' + mt.id, focusFallback: 'wh-session-task-heading',
            onClose: () => { if (!busyRef.current) closeModal(); },
            footer: [
              h('button', { key: 'back', type: 'button', className: 'wh-btn', onClick: closeModal, disabled: busy }, '返回'),
              !waitingForScope ? h('button', { key: 'manual', type: 'button', className: 'wh-btn', disabled: stale || busy, onClick: () => start('manual') }, '认领并走人工验收') : null,
              h('button', { key: 'preserve', type: 'button', className: 'wh-btn primary', disabled: stale || unconfirmed || busy,
                onClick: () => start('preserve') }, '保留委托并认领'),
            ],
          },
            stale || modal.error ? h('p', { className: 'wh-form-err', role: 'status' }, stale ? '任务或开工准则已变化，请返回核对。' : modal.error) : null,
            !stale ? h('p', { className: 'wh-dialog-text' }, waitingForScope && unconfirmed
              ? delegatedReviewPresentation(latestTask)?.reasonLabel || '请先确认主任务的开工准则。'
              : unconfirmed
              ? '尚未由独立评审会话确认开工准则。现在认领开工将走人工验收；要走委托，请返回，等待准则确认后再认领。'
              : '保留委托时，系统会核对当前会话与已确认准则是否仍满足独立评审。不能保留时不认领任务，也不会自动转人工。') : null,
          );
        } else if (modal.type === 'result') {
          const r = currentSubmissionOf(latestTask);
          const receipt = currentDelegatedReviewReceiptOf(latestTask);
          modalNode = h(Dialog, {
            title: '执行结果 · ' + mt.id, subtitle: mt.title, onClose: closeModal, width: 600,
            footer: [
              h('button', { key: 'close', type: 'button', className: 'wh-btn', onClick: closeModal }, '关闭'),
              h('button', { key: 'hub', type: 'button', className: 'wh-btn primary', onClick: () => { closeModal(); jumpTask(mt.id); } }, '在任务中心查看'),
            ],
          },
            r ? h(React.Fragment, null,
              h('div', { className: 'wh-inline-note', style: { margin: '0 0 4px' } },
                h(TaskStatusText, { task: latestTask }),
                h('span', {}, '提交于 ' + fmtDateTime(r.submittedAt || latestTask.submittedAt) + (r.submittedByLabel ? ' · ' + r.submittedByLabel : '')),
              ),
              h(DelegatedReviewDetails, { task: latestTask, openTask: (id) => { closeModal(); jumpTask(id); } }),
              receipt ? h(DelegatedReviewReceipt, { receipt, submission: r, workspaceId, taskId: mt.id }) : h(AcceptanceReceipt, { task: latestTask }),
              h(ResultFields, { result: r, task: latestTask, includeTests: true }),
            ) : h('div', { className: 'wh-form-note' }, '没有当前提交，可在任务中心回查历史交付。'),
          );
        } else if (modal.type === 'regression') {
          modalNode = h(RegressionModal, {
            source: mt, act, onClose: closeModal,
            onCreated: (res) => {
              const id = res && res.task && res.task.id;
              closeModal();
              if (id) jumpTask(id);
            },
          });
         } else if (modal.type === 'return' && !observedSubmissionMatches(latestTask, workspaceId, modal)) {
           modalNode = h(StaleSubmissionDialog, { taskId: modal.taskId, onClose: closeModal });
         } else if (modal.type === 'return' && latestTask?.status === 'review' && !latestTask.archivedAt) {
          modalNode = h(ReasonDialog, {
            title: '退回修改 · ' + mt.id, label: '退回原因', placeholder: '哪些地方需要修改？', confirmLabel: '退回修改',
            intro: '退回后任务回到「进行中」，保留上次提交并清空验收勾选；若需要双方确认，将另开新稿，旧稿同意不继承。',
            onClose: closeModal,
             onSubmit: async (v) => !!(await act('task.return', {
               id: modal.taskId, reason: v.reason, expected_submission_version: modal.submissionVersion,
             }, '已退回修改')),
          });
        } else if (modal.type === 'accept') {
           modalNode = h(TaskAcceptanceDialog, { task: latestTask, workspaceId, snapshot: modal.snapshot, busy, act, onClose: closeModal, focusFallback: 'wh-session-task-heading' });
        }
      }

      const v4MemoriesShown = v4ShowAllMemories ? v4Memories : v4Memories.slice(0, 3);
      const v4MemoryCards = v4MemoriesShown.map((m) => {
        const task = m.targetTaskId ? idx.taskMap.get(m.targetTaskId) : null;
        const role = m.targetTaskId ? taskRoleFor(m.targetTaskId) : null;
        const canShare = !!(task && !task.archivedAt && role === 'executor' && !m.sharedToTaskId);
        const shareRestriction = m.targetTaskId && !m.sharedToTaskId && !canShare
          ? (task?.archivedAt ? '任务已归档，不能新增共享' : role === 'collaborator' ? '协作者不能直接共享私有笔记' : '只读引用 / Fork 不能共享')
          : '';
        const proposal = sessionMemoryProposalState(m, state);
        return h(SessionMemoryCard, {
          key: m.id,
          memory: m,
          task,
          meta: [
            h(Chip, { key: 'kind', tone: 'purple' }, SESSION_MEM_KINDS[m.kind] || m.kind || '笔记'),
            h('span', { key: 'id', className: 'wh-mem-id', title: '会话私有记忆编号' }, m.id),
            m.autoSummary ? h(Chip, { key: 'auto', tone: 'good', title: '系统按当前任务或会话整理的私有摘要' }, '自动摘要') : null,
            m.inheritedFrom ? h(Chip, { key: 'inherited', tone: 'amber' }, '继承自 ' + shortId(m.inheritedFrom)) : null,
            m.targetTaskId ? h('span', { key: 'target', className: 'wh-v4-em' }, '关联 ' + m.targetTaskId) : null,
            m.sharedToTaskId ? h(Chip, { key: 'shared', tone: 'accent' }, '已共享 ' + m.sharedToTaskId) : null,
            proposal ? h(Chip, { key: 'candidate', tone: 'amber' }, '已提议：项目记忆候选 · ' + proposal.label) : null,
          ],
          actions: [
            canShare ? h('button', { key: 'share', type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => shareSessionNote(m) }, '共享到 ' + m.targetTaskId) : null,
            proposal
              ? h('button', { key: 'view-memory', type: 'button', className: 'wh-btn xs', disabled: busy, title: '在记忆页查看项目记忆当前状态', onClick: () => jumpMemory(proposal.id) }, '查看项目记忆')
              : h('button', { key: 'propose', type: 'button', className: 'wh-btn xs', disabled: busy, title: '先打开可编辑的候选确认页', onClick: () => openProposeSessionNote(m) }, '提议为项目记忆'),
            shareRestriction ? h('span', { key: 'readonly', className: 'wh-v4-em' }, shareRestriction) : null,
          ],
        });
      });
      const forkInfoNode = v4Record && v4Record.isFork
        ? (forkNeedsParent
            ? h('div', { className: 'wh-v4-fork-bind' },
                h('div', { className: 'wh-v4-fork-title' }, 'Fork 来源待识别'),
                h('div', { className: 'wh-v4-em' }, '选择父会话后，会补继承父会话当前的私有记忆可写副本与只读任务/需求关联；不继承执行权，之后父子也不互通。'),
                h('div', { className: 'wh-v4-fork-row' },
                  h('select', { className: 'wh-input', value: forkParentId, 'aria-label': '选择 Fork 的父会话', onChange: (e) => setForkParentId(e.target.value) },
                    h('option', { value: '' }, forkCandidates.length > 0 ? '选择父会话…' : '暂无可选父会话'),
                    forkCandidates.map((r) => h('option', { key: r.id, value: r.id }, (r.title || '未命名会话') + ' · ' + shortId(r.id))),
                  ),
                  h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy || !forkParentId, onClick: () => setV4Modal({ type: 'fork-parent' }) }, '确认父会话'),
                ),
              )
            : h('div', { className: 'wh-v4-em', style: { marginBottom: '5px' } },
                'Fork 来源：' + shortId(v4Record.forkOf) + (v4Record.forkResolvedBy === 'manual' ? ' · 人工确认' : ' · 自动识别') + '；任务与需求为只读继承，不继承执行权。'))
        : null;
      const v4BlockNode = h('div', { className: 'wh-v4-block' },
        h('div', { className: 'wh-v4-head' }, '会话台账与关联',
          h('span', { className: 'hint' }, v4Record ? (v4Record.ignored ? '已不跟踪 · ' : '持续记录 · ') + (v4Record.modeAtStart === 'auto' ? '自动记录' : '手动') : '尚未建立会话台账'),
        ),
        forkInfoNode,
        v4Links.length > 0
          ? h(SessionLinks, { key: sessionId, links: v4Links, idx, openTask: jumpTask, openReq: jumpReq })
          : h('div', { className: 'wh-v4-em' }, '本会话暂无任务/需求关联。询问不会自动创建任务；实际工作再登记或认领。'),
        h('div', { className: 'wh-v4-mem-actions', style: { marginTop: '8px' } },
          h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy || !workspaceId, onClick: openRegisterModal, title: '只登记当前工作段，不会把整条会话变成任务' }, '登记当前工作段…'),
          h('button', { type: 'button', className: 'wh-btn xs', disabled: busy || !workspaceId, onClick: openPrivateModal }, '＋ 私有笔记'),
          v4Record && !v4Record.ignored ? h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: ignoreThisSession }, '不跟踪') : null,
        ),
        h('div', { className: 'wh-v4-note' }, h('b', {}, '边界：'), '协作者可阅读任务共享内容；在任务内回传报告、标记进度须由用户另行授权。Fork 继承私有记忆可写副本与只读任务关联，不继承执行权。'),
      );
      const v4MemoryNode = h('div', { className: 'wh-v4-block' },
        h('div', { className: 'wh-v4-head', style: { marginTop: '10px' } },
          '会话私有记忆 · ' + v4Memories.length + ' 条（仅本会话与用户可见）',
          h('span', { className: 'hint' }, '默认显示前 3 条'),
        ),
        h('div', { className: 'wh-v4-mem-actions' },
          v4Record && !v4Record.archivedAt ? h('button', { type: 'button', className: 'wh-btn xs', disabled: busy || !workspaceId, onClick: summarizeSession, title: '把本会话私有笔记和关联任务整理成本会话可见的摘要候选' }, '生成私有摘要') : null,
          v4Memories.length > 3 ? h('button', { type: 'button', className: 'wh-btn xs ghost', 'aria-expanded': v4ShowAllMemories, onClick: () => setV4ShowAllMemories((v) => !v) }, v4ShowAllMemories ? '收起' : '查看全部 ' + v4Memories.length + ' 条') : null,
        ),
        v4Memories.length > 0 ? h('div', {}, v4MemoryCards) : h('div', { className: 'wh-v4-em' }, '暂无私有记忆。可把发现、决策或待办保存为仅本会话可见的笔记，再决定是否共享到任务或提议为项目候选。'),
      );

      let v4ModalNode = null;
      if (v4Modal && v4Modal.type === 'register-work') {
        v4ModalNode = h(Dialog, {
          title: '登记当前工作段', subtitle: '当前会话 · 只登记这一段工作，不把整条会话变成任务',
          onClose: () => setV4Modal(null), width: 560,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: () => setV4Modal(null) }, '取消'),
            h('button', { key: 'create', type: 'button', className: 'wh-btn primary', disabled: busy || !regTitle.trim(), onClick: submitRegisterWork }, '创建任务并开始'),
          ],
        },
          h('div', { className: 'wh-form-note' }, '登记后只创建这一段工作的任务并绑定当前会话为执行者；之前的询问、引用和其他任务保留。只能关联已确认/进行中的需求或明确新建需求。'),
          h(Field, { label: '任务标题', required: true }, h('input', { className: 'wh-input', value: regTitle, onChange: (e) => setRegTitle(e.target.value), placeholder: '一句话说明这段工作要做什么' })),
          h(Field, { label: '目标 / 描述', hint: DESCRIPTION_HINT }, h('textarea', { className: 'wh-input wh-textarea', rows: 3, value: regDesc, onChange: (e) => setRegDesc(e.target.value), placeholder: '默认来自本会话最近一条用户消息，可修改' })),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h(Field, { label: '类型', className: 'wh-v4-field' }, h('select', { className: 'wh-input', value: regType, onChange: (e) => setRegType(e.target.value) },
              [['feature', '功能'], ['bug', '缺陷'], ['research', '调研'], ['refactor', '重构'], ['docs', '文档'], ['chore', '杂务']].map(([v, l]) => h('option', { key: v, value: v }, l)),
            )),
            h(Field, { label: '优先级', className: 'wh-v4-field' }, h('select', { className: 'wh-input', value: regPriority, onChange: (e) => setRegPriority(e.target.value) },
              ['P0', 'P1', 'P2', 'P3'].map((v) => h('option', { key: v, value: v }, v)),
            )),
          ),
          h(Field, { label: '所属需求' }, h('select', { className: 'wh-input', value: regReq, onChange: (e) => setRegReq(e.target.value) },
            h('option', { value: 'none' }, '不关联需求'),
            eligibleReqs.map((r) => h('option', { key: r.id, value: r.id }, r.id + ' · ' + r.title + '（' + (REQ_STATUS[r.status] && REQ_STATUS[r.status].label || r.status) + '）')),
            h('option', { value: '__new__' }, '＋ 新建需求并归入…'),
          )),
          regReq === '__new__' ? h(Field, { label: '新需求标题', required: true }, h('input', { className: 'wh-input', value: regNewReq, onChange: (e) => setRegNewReq(e.target.value), placeholder: '比如：导出稳定性改进' })) : null,
        );
      } else if (v4Modal && v4Modal.type === 'private-note') {
        const noteHint = SESSION_MEMORY_HINTS[noteKind] || SESSION_MEMORY_HINTS.note;
        v4ModalNode = h(Dialog, {
          title: '新增会话私有笔记', subtitle: '当前会话 · 默认只有本会话可见 · 先写标题和要点',
          onClose: () => setV4Modal(null), width: 520,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: () => setV4Modal(null) }, '取消'),
            h('button', { key: 'save', type: 'button', className: 'wh-btn primary', disabled: busy || !noteText.trim(), onClick: submitPrivateNote }, '保存私有笔记'),
          ],
        },
          h('div', { className: 'wh-form-note' }, '会话记忆默认私有，不会进入项目记忆，也不会自动共享给其他会话。保存后可选择共享到关联任务，或提议为项目记忆候选（需用户确认）。'),
          h(Field, { label: '标题', hint: '一句话说明这条记忆讲什么；不填时从内容首句提取。' }, h('input', { className: 'wh-input', value: noteTitle, onChange: (e) => setNoteTitle(e.target.value), placeholder: '例如：导出日志需保留事件时间与会话编号' })),
          h(Field, { label: '类型' }, h('select', { className: 'wh-input', value: noteKind, onChange: (e) => setNoteKind(e.target.value) },
            SESSION_MEM_KIND_KEYS.map((k) => h('option', { key: k, value: k }, SESSION_MEM_KINDS[k])),
          )),
          h(Field, { label: '内容', required: true, hint: noteHint }, h('textarea', { className: 'wh-input wh-textarea', rows: 6, value: noteText, onChange: (e) => setNoteText(e.target.value), placeholder: '不用写成一整段：按类型写短小节和要点，每个要点单独一行。' })),
          h(Field, { label: '关联任务（可选）' }, h('select', { className: 'wh-input', value: noteTarget, onChange: (e) => setNoteTarget(e.target.value) },
            h('option', { value: '' }, '不关联任务'),
            noteTargets.map((t) => h('option', { key: t.id, value: t.id }, t.id + ' · ' + t.title)),
          )),
        );
      } else if (v4Modal && v4Modal.type === 'propose-memory') {
        v4ModalNode = h(Dialog, {
          title: '提议为项目记忆', subtitle: '先精炼内容，再创建候选；候选需在记忆页确认后才生效',
          onClose: () => setV4Modal(null), width: 620,
          footer: [
            h('button', { key: 'cancel', type: 'button', className: 'wh-btn', onClick: () => setV4Modal(null) }, '取消'),
            h('button', { key: 'propose', type: 'button', className: 'wh-btn primary', disabled: busy || !proposeTitle.trim() || !proposeContent.trim(), onClick: submitProposal }, '创建项目记忆候选'),
          ],
        },
          h('div', { className: 'wh-form-note' }, '来源：本会话私有记忆 ' + proposeId + '。下面只是预填，可修改标题、类型和内容；精简时只保留值得沉淀的结论、依据或后续约定。提交后仍为“待确认”，不会自动生效，也不会自动共享到当前任务。'),
          h(Field, { label: '标题', required: true }, h('input', { className: 'wh-input', value: proposeTitle, onChange: (e) => setProposeTitle(e.target.value), placeholder: '一句话概括要沉淀的项目知识' })),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h(Field, { label: '类型', className: 'wh-v4-field' }, h('select', { className: 'wh-input', value: proposeKind, onChange: (e) => setProposeKind(e.target.value) },
              MEM_KIND_KEYS.map((k) => h('option', { key: k, value: k }, MEM_KINDS[k])),
            )),
            h(Field, { label: '范围', className: 'wh-v4-field' }, h('select', { className: 'wh-input', value: proposeScope, onChange: (e) => setProposeScope(e.target.value) },
              h('option', { value: 'workspace' }, '整个工作区'),
              activeModules.length > 0 ? h('option', { value: 'module' }, '指定模块') : null,
            )),
          ),
          proposeScope === 'module'
            ? h(Field, { label: '模块', required: true }, h('select', { className: 'wh-input', value: proposeModuleId, onChange: (e) => setProposeModuleId(e.target.value) },
                h('option', { value: '' }, '选择模块…'),
                activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
              ))
            : null,
          h(Field, { label: '候选内容', required: true, hint: '当前 ' + proposeContent.trim().length + ' 字。可以删去过程细节，只留可复用的结论与边界。' }, h('textarea', { className: 'wh-input wh-textarea', rows: 10, value: proposeContent, onChange: (e) => setProposeContent(e.target.value), placeholder: '先看一遍原文，再决定保留什么；这里的内容会成为项目记忆候选。' })),
        );
      } else if (v4Modal && v4Modal.type === 'fork-parent') {
        const parent = v4Records.find((r) => r.id === forkParentId);
        v4ModalNode = h(ConfirmDialog, {
          title: '确认 Fork 父会话', confirmLabel: '补继承父会话', onClose: () => setV4Modal(null), onConfirm: resolveForkParent,
        },
          h('div', { className: 'wh-dialog-text' }, '将把父会话「' + (parent ? parent.title : shortId(forkParentId)) + '」当前的私有记忆复制为本会话的可写副本，并只读继承它的任务/需求关联。不会继承执行权，之后父子私有记忆互不同步。'),
        );
      } else if (v4Modal && v4Modal.type === 'decline-invite') {
        v4ModalNode = h(ReasonDialog, {
          title: '拒绝协同邀请 · ' + (v4Modal.taskTitle || ''), label: '拒绝原因', placeholder: '为什么暂不参与这次协同？', confirmLabel: '拒绝邀请', danger: true,
          intro: '拒绝后本会话不会加入该任务协作，仍看不到共享笔记和任务记忆正文；原因会记录在任务事件中。',
          onClose: () => setV4Modal(null),
          onSubmit: async (v) => !!(await act('task.decline_invite', { task_id: v4Modal.taskId, invite_id: v4Modal.inviteId, session_id: sessionId, reason: v.reason }, '已拒绝协同邀请')),
        });
      }

      const inviteTasksNode = (pendingInvitesToMe.length > 0 || watchingForMe.length > 0 || waitsForMe.length > 0)
        ? h('div', { className: 'wh-invite-block' },
            pendingInvitesToMe.map(({ task: itTask, invite }) => h('div', { key: 'invite:' + invite.id, className: 'wh-invite-card' },
              h('div', { className: 'wh-invite-card-top' },
                h(Chip, { tone: 'amber' }, '待回复协同邀请'),
                h('span', { style: { fontFamily: 'var(--wh-mono)' } }, itTask.id),
                h(TaskStatusText, { task: itTask }),
                h('span', { style: { marginLeft: 'auto' } }, fmtDateTime(invite.invitedAt)),
              ),
              h('div', {
                className: 'wh-invite-card-title', role: 'button', tabIndex: 0, title: '在任务中心查看 ' + itTask.id,
                onClick: () => jumpTask(itTask.id), onKeyDown: onEnterKey(() => jumpTask(itTask.id)),
              }, itTask.title),
              h('div', { className: 'wh-invite-card-reason' }, '邀请方：' + (invite.invitedByLabel || '用户') + ' · 原因：' + (invite.reason || '未填写')),
              h('div', { className: 'wh-invite-card-summary' }, '目标摘要：' + (itTask.description ? clipDisplayTitle(itTask.description, 220) : '（未填写描述）')),
              h(DelegatedReviewDetails, { task: itTask }),
              h('div', { className: 'wh-invite-card-actions' },
                h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy, onClick: () => act('task.accept_invite', { task_id: itTask.id, invite_id: invite.id, session_id: sessionId }, '已接受协同邀请，可查看共享笔记与任务记忆') }, '接受协同'),
                h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => setV4Modal({ type: 'decline-invite', taskId: itTask.id, inviteId: invite.id, taskTitle: itTask.title }) }, '拒绝…'),
                h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => jumpTask(itTask.id) }, '查看任务'),
              ),
            )),
            watchingForMe.map(({ task: itTask, watch }) => h('div', { key: 'watch:' + watch.id, className: 'wh-invite-watch' },
              h('div', { className: 'wh-invite-card-top' },
                h(Chip, { tone: 'amber' }, '待协同'),
                h('span', { style: { fontFamily: 'var(--wh-mono)' } }, itTask.id),
                h(TaskStatusText, { task: itTask }),
              ),
              h('div', { className: 'wh-invite-card-title' }, itTask.title),
              h(DelegatedReviewDetails, { task: itTask }),
              h('div', { className: 'wh-invite-card-reason' }, '登记原因：' + (watch.reason || '未填写') + '。任务有执行者后会自动发来邀请；现在还不能查看共享笔记或任务记忆。'),
            )),
            waitsForMe.map(({ task: itTask, wait }) => {
              const info = collabWaitStatusInfo(wait);
              const outcome = collabWakeOutcome(wait);
              const canRetry = ['assigned', 'in_progress', 'blocked'].includes(itTask.status) && collabWakeCanRetry(wait);
              const signals = new Map(taskProgressSignals(itTask).map((signal) => [signal.key, signal]));
              const conditions = asArray(wait.conditions).map((key) => {
                const signal = signals.get(key);
                return '「' + (signal ? signal.title || signal.key : key) + '」' + (signal && signal.status === 'reached' ? '已到达' : '未到达');
              }).join('、');
              return h('div', { key: 'wait:' + wait.id, className: 'wh-invite-card' },
                h('div', { className: 'wh-invite-card-top' },
                  h(Chip, { tone: info.tone }, info.label),
                  h('span', { style: { fontFamily: 'var(--wh-mono)' } }, itTask.id),
                  h(TaskStatusText, { task: itTask }),
                  h('span', { style: { marginLeft: 'auto' } }, wait.id),
                ),
                h('div', {
                  className: 'wh-invite-card-title', role: 'button', tabIndex: 0, title: '在任务中心查看 ' + itTask.id,
                  onClick: () => jumpTask(itTask.id), onKeyDown: onEnterKey(() => jumpTask(itTask.id)),
                }, itTask.title),
                h(DelegatedReviewDetails, { task: itTask }),
                h('div', { className: 'wh-invite-card-reason' }, '本会话正在等待（' + (wait.mode === 'any' ? '任一到达' : wait.mode === 'all' ? '全部到达' : '模式未记录') + '）：' + (conditions || '（无）')),
                wait.resumeHint ? h('div', { className: 'wh-invite-card-summary' }, '唤醒后继续：' + wait.resumeHint) : null,
                wait.status === 'satisfied'
                  ? h('div', { className: 'wh-invite-card-reason' },
                      (outcome === 'pending' ? '条件已满足、待投递。' : info.label + '：' + (wait.wakeError || '没有可确认的接收回执。'))
                      + (canRetry ? ' 等待者本人、执行者或用户可重试唤醒或取消等待。' : ' 当前不重发，可取消等待。'))
                  : h('div', { className: 'wh-invite-card-reason' }, '保持空闲即可，不要轮询；条件满足后 Hub 会发来一次唤醒消息。'),
                h('div', { className: 'wh-invite-card-actions' },
                  canRetry
                    ? h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy, onClick: () => act('task.retry_wake', { task_id: itTask.id, wait_id: wait.id }) }, '重试唤醒')
                    : null,
                  h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy, onClick: () => act('task.cancel_wait', { task_id: itTask.id, wait_id: wait.id, reason: '由本会话取消等待' }, '已取消等待') }, '取消等待'),
                  h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => jumpTask(itTask.id) }, '查看任务'),
                ),
              );
            }),
          )
        : null;

      const queueNode = (queuedForMe.length > 0 || queuePausedForMe)
        ? h('div', { className: 'wh-queue-block' },
            h('div', { className: 'wh-queue-head' },
              h('b', {}, '会话任务队列'),
              h(Chip, { tone: queuePausedForMe ? 'amber' : 'accent' }, queuePausedForMe ? '已暂停' : '自动推进'),
              h('span', { className: 'wh-muted' }, queuedForMe.length + ' 项排队'),
              h('span', { style: { marginLeft: 'auto', display: 'inline-flex', gap: '5px' } },
                queuePausedForMe
                  ? h('button', { type: 'button', className: 'wh-btn xs primary', disabled: busy, onClick: () => act('task.queue_resume', { session_id: sessionId }, '已恢复本会话队列') }, '恢复队列')
                  : h('button', { type: 'button', className: 'wh-btn xs', disabled: busy, onClick: () => act('task.queue_pause', { session_id: sessionId }, '已暂停本会话队列') }, '暂停队列'),
                h('button', { type: 'button', className: 'wh-btn xs ghost', disabled: busy || queuedForMe.length === 0, title: '清空后，排队任务退回待认领池', onClick: () => act('task.queue_clear', { session_id: sessionId, reason: '用户在会话面板清空队列' }, '已清空本会话队列') }, '清空队列'),
              ),
            ),
            activeTaskForMe
              ? h('div', { className: 'wh-queue-current', role: 'button', tabIndex: 0, onClick: () => jumpTask(activeTaskForMe.id), onKeyDown: onEnterKey(() => jumpTask(activeTaskForMe.id)) }, '当前任务：' + activeTaskForMe.id + '「' + activeTaskForMe.title + '」')
              : h('div', { className: 'wh-queue-current' }, '当前没有执行中的任务；队列等待会话接取下一项。'),
            queuedForMe.map((task, index) => h('div', {
              key: task.id, className: 'wh-queue-row', role: 'button', tabIndex: 0, title: '查看 ' + task.id,
              onClick: () => jumpTask(task.id), onKeyDown: onEnterKey(() => jumpTask(task.id)),
            },
              h('span', { className: 'wh-queue-pos' }, String(index + 1)),
              h('span', { className: 'wh-queue-title' }, task.id + ' · ' + task.title),
              h('span', { className: 'wh-muted', style: { fontSize: '9.5px' } }, task.dispatchSource === 'auto-queue' || task.dispatchSource === 'auto-dispatch' ? '自动入队' : '手动入队'),
            )),
            waitsForMe.length > 0
              ? h('div', { className: 'wh-form-note' }, '本会话还有协作等待；等待期间队列暂不自动推进。')
              : null,
          )
        : null;

      let scrollContent = null;
      if (!data && loading) {
        scrollContent = h('div', { className: 'wh-tab-loading' }, '正在加载本会话任务…');
      } else if (!data && error) {
        scrollContent = h('div', { className: 'wh-tab-empty' },
          h('div', { style: { color: 'var(--wh-red-text)', marginBottom: '8px' } }, '加载失败：' + error),
          h('button', { type: 'button', className: 'wh-btn sm', onClick: () => { setError(''); setReloadKey((v) => v + 1); } }, '重试'),
        );
      } else {
        scrollContent = h(React.Fragment, null,
          error ? h('div', { className: 'wh-tab-error' },
            '同步失败：' + error + ' ',
            h('button', { type: 'button', className: 'wh-btn xs', style: { marginLeft: '4px' }, onClick: () => { setError(''); setReloadKey((v) => v + 1); } }, '重试'),
          ) : null,
          inviteTasksNode,
          queueNode,
          v4BlockNode,

          h('div', { className: 'wh-section-label' }, '可认领 · ' + claimable.length + ' · 等待会话或子代理接取'),
          activeModules.length > 0 && claimableAll.length > 0
            ? h('div', { className: 'wh-tab-summary', style: { marginTop: '-2px' } },
                h('span', {}, '模块筛选'),
                h('select', { className: 'wh-fselect', value: moduleFilter, 'aria-label': '可认领任务按模块筛选', onChange: (e) => setModuleFilter(e.target.value) },
                  h('option', { value: 'all' }, '全部模块'),
                  activeModules.map((m) => h('option', { key: m.id, value: m.id }, m.name)),
                ),
              )
            : null,
          claimShown.length === 0
            ? h('div', { className: 'wh-tab-empty', style: { padding: '6px 8px' } }, claimableAll.length === 0 ? '暂无可认领任务。新任务进入待认领池后会出现在这里。' : '当前模块筛选下没有可认领任务。')
            : claimShown.map(renderClaimRow),
          claimable.length > claimShown.length
            ? h('button', { type: 'button', className: 'wh-btn linklike', style: { alignSelf: 'flex-start' }, onClick: openHub }, '还有 ' + (claimable.length - claimShown.length) + ' 个待认领任务，去任务中心查看 →')
            : null,

          h('div', { className: 'wh-section-label' }, '本会话负责的任务 · ' + mainTasks.length),
          mainTasks.length === 0
            ? h('div', { className: 'wh-tab-empty', style: { padding: '6px 8px' } }, '本会话暂时没有负责的任务。可以在上方认领待认领任务，或由主会话指派 / 派给子代理。')
            : mainTasks.map(renderTaskCard),

          attachedTasks.length > 0
            ? h(React.Fragment, null,
                h('div', { className: 'wh-section-label' }, '已并入本会话的任务 · ' + attachedTasks.length),
                attachedTasks.map((t) => h('div', {
                  key: t.id, className: 'wh-attached-row', role: 'button', tabIndex: 0, title: '在任务中心查看 ' + t.id,
                  onClick: () => jumpTask(t.id), onKeyDown: onEnterKey(() => jumpTask(t.id)),
                },
                  h('span', { className: 'wh-t-id' }, t.id),
                  h('span', { className: 'wh-attached-title' }, t.title),
                  h('span', { style: { color: 'var(--wh-muted)', whiteSpace: 'nowrap' } }, '并入 ' + t.attachedToTaskId + ' 会话'),
                  h(TaskStatusText, { task: t }),
                )),
              )
            : null,
          collabOnlyTasks.length > 0
            ? h(React.Fragment, null,
                h('div', { className: 'wh-section-label' }, '本会话协同的任务 · ' + collabOnlyTasks.length),
                collabOnlyTasks.map(renderTaskCard),
              )
            : null,
          v4MemoryNode,
        );
      }

      return h('div', { className: 'wh-tasks-tab' },
        h('div', { className: 'wh-tab-head' },
          h('span', { id: 'wh-session-task-heading', tabIndex: -1, className: 'wh-tab-title' }, '本会话任务'),
          h('span', { className: 'wh-tab-count' }, String(mainTasks.length)),
          h('button', { type: 'button', className: 'wh-btn sm primary wh-tab-head-btn', onClick: openHub, title: '打开任务中心新建任务（当前会话作为发起会话）' }, '＋ 新建任务'),
        ),
        h('div', { className: 'wh-tab-summary' },
          h('span', {}, '本会话'),
          h(SessionState, { status: sessStatus }),
          session && session.title ? h('span', { title: session.title, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '150px' } }, '· ' + session.title) : null,
          h('button', { type: 'button', className: 'wh-btn linklike', onClick: openHub }, '全部任务 ↗'),
        ),
        ctxReq
          ? h('button', { type: 'button', className: 'wh-tab-req', onClick: () => jumpReq(ctxReq.id), title: '打开需求 ' + ctxReq.id },
              h('span', { className: 'wh-req-id' }, ctxReq.id),
              h('span', { className: 'wh-tab-req-title' }, ctxReq.title),
              h('span', { className: 'wh-tab-req-counts' }, '· ' + ctxReqTaskText),
              h('span', { style: { color: 'var(--wh-accent-text)' } }, '↗'),
            )
          : null,
        h('div', { className: 'wh-tab-scroll' }, scrollContent),
        h('div', { className: 'wh-tab-foot' },
          h('span', { className: 'wh-tab-note' }, '点「认领」后任务归本会话执行；子代理由主会话指派。'),
          h('button', { type: 'button', className: 'wh-btn linklike', onClick: openHub }, '打开任务中心 ↗'),
        ),
        v4ModalNode,
        modalNode,
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        hostCtx = ctx;
        if (ctx.effect) ctx.effect(() => () => { if (hostCtx === ctx) hostCtx = null; }, 'workspace-hub: client service bridge');
        const disposeStyle = installStyles();
        if (ctx.effect) ctx.effect(() => disposeStyle, 'workspace-hub: styles');

        const stopBadge = (() => {
          refreshHubBadge();
          const timer = setInterval(() => {
            if (document.visibilityState !== 'hidden') refreshHubBadge();
          }, 6000);
          const onVis = () => { if (document.visibilityState === 'visible') refreshHubBadge(); };
          document.addEventListener('visibilitychange', onVis);
          return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVis);
          };
        })();
        if (ctx.effect) ctx.effect(() => stopBadge, 'workspace-hub: inbox badge poll');

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: -10, label: '任务中心' }, HubIcon),
        );
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID }, HubPage),
        );
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'workspace-hub-toast', order: 500, label: '任务中心提示' }, WhToastOverlay),
        );

        const registerRightTab = () => {
          const tabs = ctx.get?.('sidebarRightTabs');
          if (!tabs || typeof tabs.register !== 'function') return () => {};
          const disposeType = tabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            priority: 'extension',
            title: () => '任务',
            guide: [
              {
                id: TAB_KIND,
                order: 45,
                title: () => '任务',
                description: () => '本会话任务与可认领任务',
                icon: () => h(HubIcon, { size: 16 }),
              },
            ],
          });
          return () => { try { disposeType?.(); } catch (e) { /* ignore */ } };
        };
        if (ctx.effect) ctx.effect(registerRightTab, 'workspace-hub: right tab type');
        else registerRightTab();

        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, order: 100 }, SessionTasksTab),
        );

        ctx.slots.inject('conversation.chat.user.before', () =>
          ctx.slots.register({ name: 'conversation.chat.user.before', select: taskResultSelector }, TaskResultMessageCard),
        );
        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register({ name: 'conversation.input.dock', id: 'workspace-hub-req', order: 15, label: '需求上下文' }, SessionRequirementDock),
        );
      },
      // Pure helpers exposed only for the offline client regression test; DSH ignores this field.
      __test: {
        sessionLinkDisplay,
        sessionLinkHistory,
        COLLAB_INVITE_STATUS,
        COLLAB_WATCH_STATUS,
        TASK_NOTE_VIS,
        TASK_NOTE_SRC,
        taskNoteVisibility,
        taskNoteSource,
        taskPendingInvites,
        collaborationInviteHistory,
        taskWatchingWatches,
        collaborationPendingForSession,
        collaborationWatchingForSession,
        COLLAB_WAIT_STATUS,
        INBOX_MESSAGE_KIND_LABEL,
        inboxPendingKey,
        inboxPendingDetail,
        inboxPendingPresentation,
        inboxReviewFocusTarget,
        inboxReportTarget,
        inboxReportTargetExists,
        inboxReportSnapshotLabel,
        inboxReportFullText,
        DISPATCH_MODE_LABELS,
        sessionQueuedTasks,
        taskProgressSignals,
        taskCollabWaits,
        collabWakeCanRetry,
        collabWaitStatusInfo,
        collabWaitCounts,
        collabProgressStats,
        focusTaskSection,
        collaborationWaitsForSession,
        collaborationCandidateList,
        SessionLinks,
        collectMentionedObjects,
        parseDescriptionBlocks,
        StructuredDescription,
        MemoryStructuredText,
        MEMORY_TYPE_HINTS,
        MEMORY_TYPE_PLACEHOLDERS,
        sessionMemoryTitle,
        sessionMemoryPreview,
        sessionMemoryIsLong,
        currentSessionTitle,
        sessionMemoryProposalState,
        archiveSummaryPreview,
        isNarrowViewport,
        SessionMemoryCard,
        canBulkArchiveTask,
        canBulkRestoreTask,
        acceptanceStepsOf,
        captureAcceptanceSnapshot,
        acceptanceSnapshotMatches,
        acceptanceRequestOf,
        isAcceptanceSnapshotCurrent,
        acceptanceReminderInfo,
        currentSubmissionOf,
        historicalSubmissionsOf,
        currentAcceptanceReceiptOf,
        userReceiptOfSubmission,
        historicalUserReceiptsWithoutVersion,
        delegatedReviewPresentation,
        developmentAcceptanceBlocked,
        currentDelegatedReviewReceiptOf,
        delegatedReceiptOfSubmission,
        delegatedPolicyPayload,
        delegatedPolicyError,
        delegatedReviewRequest,
        delegatedManualOnCreateAvailable,
        isDelegatedFirstClaim,
        shouldWarnDelegatedClaim,
        delegatedManualSnapshot,
        applyDelegatedManualResponse,
        taskActionSuccessMessage,
        applyWorkspaceActionResponse,
        taskFlowInfo,
        taskFlowTone,
        taskFlowNextText,
        taskFlowWaitingText,
        taskFlowIdleText,
        taskFlowActiveForHint,
        resultKeyPointsOf,
        evidenceScopeTags,
        evidenceSegments,
        progressNoteEvidenceText,
        whDialogFocusables,
        whTrapDialogTab,
        inboxPendingDomId,
        submissionVersionOf,
        taskSubmissionExtras,
        ResultFields,
        AutomationEvidenceSection,
        AcceptanceStepsNote,
        TaskAcceptanceDialog,
        TaskDetail,
        TaskDeliverySection,
        SubmitResultModal,
        SubmissionHistorySection,
        DelegatedForceManualDialog,
        DelegatedReviewReceipt,
        DelegatedReviewDetails,
        TaskStatusText,
        DelegatedPolicyFields,
        DelegatedPolicyConfirmation,
        SettingsModal,
        TaskFormModal,
        SessionTasksTab,
        ArtifactInventoryPanel,
        ArtifactRow,
        artifactAddress,
        artifactErrorMessage,
        artifactPreviewKind,
        artifactPreviewValue,
        artifactDownloadName,
        artifactRegistrationDetails,
        artifactDraftSelectionMatches,
        fetchArtifactList,
        fetchArtifactBytes,
        memoryCardPreviewText,
        memoryFlowInfo,
        memoryCardDomId,
        MEMORY_FLOW_STATUS_LABELS,
        sharedNoteTitleOf,
        splitReadableSentences,
        ReadableLines,
      },
    };
  },
});
