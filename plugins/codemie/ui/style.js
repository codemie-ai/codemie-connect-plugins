// The plugin's base styles, on the variables and controls Connect gives a plugin's frame (light and
// dark come with them). Everything sits under `.cmx`. A page's own styles live beside the page and
// are added with `ctx.ui.style` too.
export const css = `
.cmx{
  --grid:color-mix(in srgb,var(--text) 9%,transparent);
  font-family:var(--font);font-size:13px;line-height:20px;letter-spacing:-.2px;color:var(--text);
}
.cmx :where(h1,h2,h3,h4,p){margin:0}
.cmx h1:focus,.cmx.set:focus,.cmx .gate:focus{outline:none}
.cmx h1:focus-visible,.cmx.set:focus-visible,.cmx .gate:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:4px}
.cmx.set:focus-visible{outline-offset:-2px}
.cmx .ic{width:16px;height:16px;flex:none}
.cmx .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cmx .muted{color:var(--text-2)}
.cmx .small{font-size:12px;line-height:18px}
.cmx .cut{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmx .grow{flex:1;min-width:0}

/* A page in the frame's own padding, or one that fills the frame and scrolls inside itself. */
.cmx.page{max-width:1240px;margin:0 auto;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}
.cmx.full{height:100%;min-height:0}
body[data-view=activity]:has(.cx-main>.cmx.full){overflow:hidden}
body[data-view=activity] .cx-root:has(>.cx-main>.cmx.full){height:100%;min-height:0}
body[data-view=activity] .cx-main:has(>.cmx.full){height:100%;padding:0;overflow:hidden}

/* ---------------------------------------------------------------- controls */
.cmx .btn+.btn{margin-left:0}
.cmx a.btn{text-decoration:none}
.cmx .btn .ic{width:14px;height:14px}
.cmx .btn.sm .ic{width:13px;height:13px}
.cmx [aria-disabled=true]{opacity:.5;cursor:default}
/* It still takes the click, so that it doesn't fall through to the card under it. */
.cmx .btn[aria-disabled=true]{pointer-events:auto}
.cmx .icon-btn.sm{width:24px;height:24px}
.cmx .icon-btn.sm .ic{width:14px;height:14px}
.cmx .icon-btn.on{color:var(--accent-ink)}
.cmx .icon-btn.star.on{color:var(--warn)}
.cmx .icon-btn.star.on path{fill:currentColor}
.cmx .link{padding:0;border:0;background:none;color:var(--accent-ink);font:inherit;font-size:12px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .link:hover{text-decoration:underline}
.cmx .link.name{color:var(--text);font-size:13px;font-weight:600;overflow-wrap:anywhere}
.cmx .search-box{position:relative;display:flex;align-items:center;min-width:0}
.cmx .search-box .ic{position:absolute;left:10px;width:14px;height:14px;color:var(--text-3);pointer-events:none}
.cmx .search-box .field{width:100%;min-width:0;padding-left:31px}
.cmx .pick{position:relative;display:inline-flex;align-items:center;max-width:100%}
.cmx .pick select{appearance:none;-webkit-appearance:none;max-width:260px;padding:0 28px 0 12px;border-color:var(--line);background:var(--surface);font-size:12px;text-overflow:ellipsis;cursor:pointer}
.cmx .pick select:hover{border-color:var(--line-strong)}
.cmx .pick .ic{position:absolute;right:8px;width:13px;height:13px;color:var(--text-3);pointer-events:none}
.cmx .pick-btn{height:32px;max-width:260px;font-weight:400}
.cmx .pick-btn span{overflow:hidden;text-overflow:ellipsis}
.cmx .pick-btn .ic{width:13px;height:13px;color:var(--text-3)}
.cmx .tag{flex:none;max-width:200px;font-weight:500}
.cmx .tag .ic{width:12px;height:12px}
.cmx .tag.bad{color:var(--danger);border-color:color-mix(in srgb,var(--danger) 40%,transparent);background:color-mix(in srgb,var(--danger) 12%,transparent)}
.cmx .stat{display:inline-flex;align-items:center;gap:4px;margin-right:4px;font-size:11.5px;color:var(--text-2)}
.cmx .stat .ic{width:13px;height:13px}
.cmx .tabs{gap:12px;overflow-x:auto;scrollbar-width:none}
.cmx .tab{flex:none;padding:8px 4px 10px;letter-spacing:inherit}
.cmx .tab .n{min-width:18px;height:16px;padding:0 5px;border-radius:8px;background:var(--raised);font-size:10.5px;line-height:16px;font-weight:500;text-align:center;color:var(--text-2)}
.cmx .face{display:inline-grid;place-items:center;flex:none;width:36px;height:36px;border-radius:10px;background:color-mix(in srgb,var(--c) 78%,#000);color:#fff;font-size:13px;line-height:1;font-weight:600;letter-spacing:0}
.cmx .face.s{width:22px;height:22px;border-radius:6px;font-size:9px}
.cmx .face.l{width:52px;height:52px;border-radius:14px;font-size:18px}
.cmx .face.round{border-radius:50%}
.cmx .face.plain{background:var(--raised);color:var(--text)}
.cmx .face.plain.s{width:32px;height:32px;border-radius:9px}
.cmx .face.l .ic{width:24px;height:24px}
.cmx .h1{--c:var(--chart-1)}.cmx .h2{--c:var(--chart-2)}.cmx .h3{--c:var(--chart-3)}.cmx .h4{--c:var(--chart-4)}.cmx .h5{--c:var(--chart-5)}.cmx .h6{--c:var(--chart-6)}
.cmx .spin{display:inline-block;width:16px;height:16px;flex:none;border:2px solid var(--line-strong);border-top-color:var(--accent);border-radius:50%;animation:cmx-spin .8s linear infinite}
@keyframes cmx-spin{to{transform:rotate(360deg)}}

/* ---------------------------------------------------------------- menu and sheet */
.cmx.pop{position:fixed;z-index:110;display:flex;flex-direction:column;max-width:calc(100vw - 16px);max-height:min(460px,calc(100vh - 16px));
  padding:6px;overflow:auto;overscroll-behavior:contain;border:1px solid var(--line-strong);border-radius:10px;background:var(--surface);box-shadow:0 12px 32px rgba(0,0,0,.3)}
.cmx.pop .search-box{flex:none;margin:2px 2px 6px}
.cmx .pop-list{min-height:0;overflow:auto;overscroll-behavior:contain}
.cmx .pop-list :focus-visible{outline-offset:-2px}
.cmx .pop-title{padding:6px 10px 4px;font-size:11px;line-height:16px;font-weight:600;color:var(--text-2)}
.cmx .pop-none{padding:10px;color:var(--text-2)}
.cmx .pop-foot{padding:8px 10px 6px;font-size:11.5px;line-height:16px;color:var(--text-2)}
.cmx .menu-item{gap:9px;padding:5px 10px;font-size:12.5px;font-weight:400;letter-spacing:inherit}
.cmx .menu-item .ic{width:15px;height:15px;color:var(--text-2)}
.cmx .menu-item[aria-checked=true] .ic:last-child{color:var(--accent-ink)}
.cmx .menu-item.danger,.cmx .menu-item.danger .ic{color:var(--danger)}
.cmx .mi-text{flex:1;min-width:0;display:grid}
.cmx .mi-text>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmx .mi-text small{font-size:11.5px;line-height:16px;color:var(--text-2)}
.cmx .menu-sep{margin:5px 4px}
.cmx.sheet>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 0 10px}
.cmx.sheet h2{font-size:15px;line-height:24px}
.cmx.sheet .sheet-body{display:grid;gap:14px;padding:4px 0 18px}
.cmx.sheet>footer{display:flex;justify-content:flex-end;gap:8px;margin:0 -20px;padding:12px 20px;border-top:1px solid var(--line)}

/* ---------------------------------------------------------------- parts of a page */
.cmx .page-head{display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap}
.cmx .page-head h1{font-size:22px;line-height:30px;letter-spacing:-.5px}
.cmx .page-head p{max-width:680px;margin-top:2px;color:var(--text-2)}
.cmx .filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cmx .filters .search-box{flex:1 1 240px;max-width:360px}
.cmx .panel{min-width:0;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.cmx .panel-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:24px;margin-bottom:8px}
.cmx .panel-head :is(h2,h3){font-size:13px;line-height:20px}
.cmx .note{display:flex;gap:10px;padding:11px 14px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);font-size:12.5px;line-height:19px;color:var(--text-2);overflow-wrap:anywhere}
.cmx .note>.ic{margin-top:2px}
.cmx .note>div{min-width:0;flex:1}
.cmx .note b{color:var(--text)}
.cmx .note.warn>.ic{color:var(--warn)}
.cmx .note.info>.ic{color:var(--accent-ink)}
.cmx .note .kits{margin-top:8px}
.cmx .note .btn{margin-left:6px}
.cmx .blank{display:grid;justify-items:center;gap:6px;padding:48px 20px;text-align:center;color:var(--text-2)}
.cmx .blank b{font-size:14px;color:var(--text);overflow-wrap:anywhere}
.cmx .blank p{max-width:440px}
.cmx .blank-ic{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:var(--raised);color:var(--text)}
.cmx .blank-ic .ic{width:20px;height:20px}
.cmx .blank-act{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:10px}
.cmx .under{display:flex;align-items:center;justify-content:center;gap:7px;margin-top:-34px;font-size:12px;color:var(--text-2);text-align:center;overflow-wrap:anywhere}
.cmx .under .ic{width:14px;height:14px}
.cmx .rows{border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.cmx .rows>*{display:flex;align-items:center;gap:12px;padding:11px 14px;border-top:1px solid var(--line)}
.cmx .rows>*:first-child{border-top:0}
.cmx .chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.cmx .chip{display:inline-flex;align-items:center;gap:7px;max-width:100%;min-height:30px;padding:3px 11px 3px 6px;border:1px solid var(--line);
  border-radius:15px;background:var(--surface);color:var(--text);font:inherit;font-size:12px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .chip:hover{background:var(--hover);border-color:var(--line-strong)}
.cmx .chip span:last-child{overflow:hidden;text-overflow:ellipsis}
.cmx .chip>.ic{width:14px;height:14px;margin-left:4px;color:var(--text-2)}
.cmx .prose{font-family:var(--sans);font-size:13.5px;line-height:21px;letter-spacing:0;white-space:pre-line;overflow-wrap:anywhere}
.cmx .long{margin:0;padding:0;border:0;background:none;max-height:420px;overflow:auto;font-size:12px;line-height:19px;color:var(--text-2)}

/* ---------------------------------------------------------------- cards */
.cmx .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));gap:12px}
.cmx .cards[aria-busy=true]{opacity:.55}
.cmx .card{position:relative;display:flex;flex-direction:column;gap:10px;min-width:0;padding:16px;border:1px solid var(--line);border-radius:12px;background:var(--surface);transition:border-color .12s,opacity .12s}
.cmx .card:hover{border-color:var(--line-strong)}
.cmx .card-top{display:flex;align-items:flex-start;gap:11px}
.cmx .card-title{display:block;max-width:100%;padding:0;border:0;background:none;color:var(--text);font:inherit;font-size:13.5px;line-height:19px;font-weight:600;letter-spacing:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer}
/* A name of any length: its card and the ones beside it keep their height. */
.cmx .card :is(.card-title>span,.card-by){display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
/* The title opens the card, so a click anywhere on it does; its other buttons lie above. */
.cmx .card-title::after{content:"";position:absolute;inset:0;border-radius:12px}
.cmx .card-title:focus-visible{outline:none}
.cmx .card-title:focus-visible::after{outline:2px solid var(--accent)}
.cmx .card :is(.icon-btn,.btn){position:relative;z-index:1}
.cmx .card-by{font-size:11.5px;line-height:17px;color:var(--text-2);overflow-wrap:anywhere}
.cmx .card-about{flex:1;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-family:var(--sans);line-height:19px;letter-spacing:0;color:var(--text-2);overflow-wrap:anywhere}
.cmx .card-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:28px}
.cmx .card-foot>.btn:last-child{margin-left:auto}
.cmx .card-foot .tag:not(.ok,.warn){flex:0 1 auto;min-width:0}
.cmx .card.wait{min-height:158px;pointer-events:none}
.cmx .card.wait i{display:block;height:12px;border-radius:4px;background:var(--line);animation:cmx-pulse 1.4s ease-in-out infinite}
.cmx .card.wait i:nth-child(1){width:55%}
.cmx .card.wait i:nth-child(3){width:80%}
@keyframes cmx-pulse{50%{opacity:.5}}
.cmx .more{display:flex;align-items:center;justify-content:center;gap:12px}

/* ---------------------------------------------------------------- details */
.cmx .detail-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.cmx .detail-head .grow{flex:1 1 260px}
.cmx .detail-head h1{font-size:20px;line-height:28px;letter-spacing:-.4px;overflow-wrap:anywhere}
.cmx .detail-head .acts{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.cmx .detail{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px;align-items:start}
.cmx .detail:not(:has(.detail-side)){grid-template-columns:minmax(0,1fr)}
.cmx .detail-main,.cmx .detail-side{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;min-width:0}
.cmx .starters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:8px}
.cmx .starter{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);
  color:var(--text);font:inherit;font-size:12.5px;line-height:18px;letter-spacing:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer}
.cmx .starter span{min-width:0}
.cmx .starter:hover{border-color:var(--line-strong);background:var(--hover)}
.cmx .starter .ic{width:14px;height:14px;color:var(--text-3)}
.cmx .facts{display:grid;grid-template-columns:auto minmax(0,1fr);gap:7px 14px;margin:0;font-size:12px;line-height:18px}
.cmx .facts dt{color:var(--text-2)}
.cmx .facts dd{margin:0;text-align:right;overflow-wrap:anywhere}
.cmx .kits{display:grid;gap:10px;font-size:12px;line-height:18px;overflow-wrap:anywhere}
.cmx .kits b{display:block}
.cmx .kits p{color:var(--text-2)}
.cmx .kits+.link{margin-top:10px}
.cmx .files-panel{padding:0;overflow:hidden}
.cmx .files-panel .panel-head{margin:0;padding:12px 18px 8px;min-height:44px}
.cmx .files-panel .long{padding:14px 18px}
.cmx .file-rows{max-height:260px;overflow:auto;border-block:1px solid var(--line)}
.cmx .file-row{display:flex;align-items:center;gap:10px;width:100%;padding:9px 18px;border:0;border-top:1px solid var(--line);background:none;color:var(--text);font:inherit;font-size:12.5px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .file-row:first-child{border-top:0}
.cmx .file-row:hover,.cmx .file-row[aria-pressed=true]{background:var(--hover)}
.cmx .file-row:focus-visible{outline-offset:-2px}
.cmx .file-row .ic{width:15px;height:15px;color:var(--text-2)}
.cmx .file-note{display:flex;align-items:center;gap:10px;padding:14px 18px;color:var(--text-2)}

/* ---------------------------------------------------------------- words in any script */
/* A name, a message and each paragraph of an answer run the way their own first letter does. */
.cmx :is(.cut,.bubble,.card-title>span,.card-about,.prose,.long,.starter>span,.chip>span,.mi-text>span,.link.name,.detail-head h1),
.cmx .md :is(p,li,h3,h4,h5,h6){unicode-bidi:plaintext;text-align:start}
/* Commands, paths and addresses read from the left wherever they stand. */
.cmx .md :is(.code,code,.file,.remote){direction:ltr;unicode-bidi:isolate}
.cmx .welcome :is(h2,p){unicode-bidi:plaintext}
.cmx .tab-panel{display:grid;gap:inherit;grid-template-columns:minmax(0,1fr)}

/* ---------------------------------------------------------------- settings */
/* Connect's own card stands under it: their edges line up, and the ring keeps inside the frame. */
body[data-view=section] .cx-main:has(>.cmx.set){padding-inline:0}
.cmx.set{display:grid;gap:12px;padding-top:12px}
.cmx.set .panel{padding:4px 16px}
.cmx .set-line{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 0;border-top:1px solid var(--line)}
.cmx .set-line:first-child{border-top:0}
.cmx .set-line .grow{flex:1 1 220px}
.cmx .set-line p{font-size:12px;line-height:18px;color:var(--text-2);overflow-wrap:anywhere}

/* ---------------------------------------------------------------- Markdown (ui/markdown.js), inside .md */
.cmx .md{font-family:var(--sans);font-size:14px;line-height:22px;letter-spacing:0;overflow-wrap:anywhere}
.cmx .md>*+*{margin-top:10px}
.cmx .md :is(ul,ol){margin:0;padding:0}
.cmx .md li{margin-inline-start:22px}
.cmx .md li>:is(ul,ol,p,.code,blockquote,.tbl-wrap){margin-top:4px}
.cmx .md>:is(ul,ol)>li+li{margin-top:4px}
.cmx .md :is(h3,h4,h5,h6){margin:0;font-size:14px;line-height:22px;font-weight:600}
.cmx .md h3{font-size:16px}
.cmx .md h4{font-size:15px}
.cmx .md>*+:is(h3,h4,h5,h6){margin-top:18px}
.cmx .md blockquote{margin-inline:0;padding-left:12px;border-left:3px solid var(--line-strong);color:var(--text-2)}
.cmx .md blockquote>*+*{margin-top:8px}
.cmx .md hr{margin:16px 0}
.cmx .md code{padding:1px 5px;border-radius:4px;background:var(--raised);color:var(--text);font-size:12px}
.cmx .code{border:1px solid var(--line);border-radius:10px;background:var(--surface-2);overflow:hidden}
.cmx .code-head{display:flex;justify-content:space-between;gap:12px;padding:6px 12px;border-bottom:1px solid var(--line);font-family:var(--mono);font-size:11.5px;line-height:18px;color:var(--text-2)}
.cmx .code pre{margin:0;padding:12px;border:0;border-radius:0;background:none;overflow:auto;white-space:pre;overflow-wrap:normal;line-height:19px}
.cmx .code pre code{padding:0;background:none}
/* It holds what is written for screen readers only, or the page itself would scroll sideways for that. */
.cmx .tbl-wrap{position:relative;overflow:auto;border:1px solid var(--line);border-radius:10px}
.cmx .tbl{width:100%;border-collapse:collapse;font-family:var(--sans);font-size:13px;line-height:19px;letter-spacing:0}
/* WebKit puts a head in the middle unless it is told otherwise. */
.cmx .tbl :is(th,td){padding:8px 12px;border-top:1px solid var(--line);text-align:start;vertical-align:top;overflow-wrap:break-word}
.cmx .tbl thead th{border-top:0;background:var(--surface-2);font-size:12px;font-weight:600;color:var(--text-2)}
.cmx .tbl .r{text-align:right;font-variant-numeric:tabular-nums}
.cmx .remote{display:inline-flex;align-items:center;gap:8px;max-width:100%;padding:6px 10px;border:1px dashed var(--line-strong);border-radius:8px;font-size:13px;color:var(--text-2);vertical-align:middle}
.cmx a.remote{color:var(--accent-ink)}
.cmx .file{display:inline-flex;align-items:center;gap:8px;max-width:100%;min-height:32px;padding:5px 10px;border:1px solid var(--line);
  border-radius:10px;background:var(--surface);color:var(--text);font:inherit;font-size:12.5px;line-height:18px;letter-spacing:0;text-align:left;vertical-align:middle;cursor:pointer}
.cmx .file:hover{background:var(--hover);border-color:var(--line-strong)}
.cmx .file .ic{color:var(--text-2)}
.cmx .file span{min-width:0;overflow:hidden;text-overflow:ellipsis}

@media (max-width:980px){.cmx .detail{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.cmx *,.cmx *::before,.cmx *::after{animation:none!important;transition:none!important}}
`;
