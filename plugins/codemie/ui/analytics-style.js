// The styles of Analytics, on the base styles' variables.
export const analyticsCss = `
/* The three series of the one chart that has several, told apart by people who see colours
   differently too, on the light and the dark surface; the first also draws everything single. */
.cmx{--an-1:var(--chart-1);--an-2:var(--chart-4);--an-3:var(--chart-6)}
html.dark .cmx{--an-2:#D08C2C;--an-3:#26B4A2}
.cmx .an-t1{--c:var(--an-1)}.cmx .an-t2{--c:var(--an-2)}.cmx .an-t3{--c:var(--an-3)}

/* ---------------------------------------------------------------- the page */
.cmx .an-filters .btn{height:32px}
.cmx .an-date{width:146px;height:32px;padding:0 10px;border:1px solid var(--line);border-radius:var(--r-control);background:var(--surface);color:var(--text);font-size:12px}
.cmx .an-date:hover{border-color:var(--line-strong)}
.cmx .an-date:focus{outline:none;border-color:var(--input-focus)}
.cmx .an-sees{margin-top:-8px;font-size:12px;line-height:18px;color:var(--text-2)}
.cmx .an-sec{display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
.cmx .an-head{display:flex;align-items:flex-end;gap:8px 16px;flex-wrap:wrap;margin-top:6px}
.cmx .an-head h2{font-size:15px;line-height:22px;letter-spacing:-.3px}
.cmx .an-head p,.cmx .an-part .panel-head p{font-size:12px;line-height:17px;color:var(--text-2)}
.cmx .an-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.cmx .an-part{min-width:0}
.cmx :is(.an-part,.an-crumbs b):focus{outline:none}
.cmx :is(.an-part,.an-crumbs b):focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:12px}
.cmx .an-part.wide,.cmx .an-grid>.an-part:only-child{grid-column:1/-1}
.cmx .an-part .panel-head{align-items:flex-start;flex-wrap:wrap;margin-bottom:12px}
.cmx .an-part .panel-head .grow{flex:1 1 180px}
.cmx .an-part .panel-head .search-box{flex:0 1 230px}
.cmx .an-body{transition:opacity .15s}
.cmx .an-part[aria-busy=true] .an-body{opacity:.5}
.cmx .an-wait{display:flex;align-items:center;justify-content:center;gap:10px;min-height:96px;color:var(--text-2)}
.cmx .an-fail{display:flex;gap:10px;padding:14px 0;color:var(--text-2)}
.cmx .an-fail .ic{margin-top:2px;color:var(--warn)}
.cmx .an-fail b{color:var(--text)}
.cmx .an-old{display:flex;gap:8px;margin-bottom:10px;font-size:12px;line-height:18px;color:var(--text-2)}
.cmx .an-old .ic{width:14px;height:14px;margin-top:2px;color:var(--warn)}
.cmx .an-part:not(.panel)>.an-body>:is(.an-wait,.an-fail,.an-empty){margin:0;padding:14px 18px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.cmx .an-empty{padding:18px 0;color:var(--text-2)}
.cmx .an-none{color:var(--text-2)}
.cmx .an-least{font-size:.85em;font-weight:400;letter-spacing:-.2px;color:var(--text-2)}
.cmx .an-star{font-weight:400;color:var(--text-2)}
.cmx .an-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;font-size:12px;line-height:18px;color:var(--text-2)}
.cmx .an-crumbs{display:flex;align-items:center;flex-wrap:wrap;gap:6px;overflow-wrap:anywhere}
.cmx .an-crumbs .link{font-size:13px}
.cmx .an-crumbs .ic{width:13px;height:13px;color:var(--text-3)}

/* ---------------------------------------------------------------- figures */
.cmx .an-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(max(168px,(100% - 10px*(var(--n,4) - 1))/var(--n,4)),100%),1fr));gap:10px;margin:0}
.cmx .an-tiles>div{min-width:0;padding:13px 16px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.cmx .an-tiles dt{font-size:12px;line-height:17px;color:var(--text-2);overflow-wrap:anywhere}
.cmx .an-tiles dd{margin:3px 0 0;font-size:20px;line-height:27px;font-weight:600;letter-spacing:-.4px;overflow-wrap:anywhere}
.cmx .an-tiles dd.an-sub,.cmx .an-sub{margin-top:2px;font-size:11.5px;line-height:17px;font-weight:400;letter-spacing:-.1px;color:var(--text-2)}
.cmx .an-tiles~.panel{margin-top:10px}
.cmx .an-facts{grid-template-columns:repeat(auto-fill,minmax(110px,max-content) minmax(140px,1fr));max-width:760px}
.cmx .an-facts dd{text-align:left}

/* ---------------------------------------------------------------- tables */
/* A soft edge where a table goes on. The two covers scroll with it and hide the shade at its ends. */
.cmx .an-table{--shade:color-mix(in srgb,var(--text) 15%,transparent);background:
  linear-gradient(to right,var(--surface) 50%,transparent) 0 0/40px 100% no-repeat local,
  linear-gradient(to left,var(--surface) 50%,transparent) 100% 0/40px 100% no-repeat local,
  linear-gradient(to right,var(--shade),transparent) 0 0/16px 100% no-repeat scroll,
  linear-gradient(to left,var(--shade),transparent) 100% 0/16px 100% no-repeat scroll}
.cmx .an-table:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.cmx .an-table thead th{background:none}
.cmx .an-table .tbl,.cmx .an-twin .tbl{font-family:var(--font);font-size:12.5px;letter-spacing:-.2px}
.cmx .an-table .tbl :is(th,td),.cmx .an-twin .tbl :is(th,td){padding:7px 12px;white-space:nowrap}
.cmx .an-table tbody th,.cmx .an-twin tbody th{font-weight:400}
.cmx .an-table tbody th{max-width:320px;overflow:hidden;text-overflow:ellipsis}
.cmx .an-table small{display:block;font-size:11px;line-height:15px;color:var(--text-2)}
.cmx .an-table .link.name{max-width:100%;overflow:hidden;text-overflow:ellipsis;font-size:12.5px;font-weight:500;white-space:nowrap}
.cmx .an-table .an-prompt{display:block;width:260px}
.cmx .an-twin{max-height:320px}
.cmx .an-twin thead th{position:sticky;top:0}
.cmx .an-sort{padding:0;border:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;cursor:pointer}
.cmx .an-sort:hover{color:var(--text)}
.cmx .an-find{margin-bottom:10px}
.cmx .an-find .search-box{max-width:260px}

/* ---------------------------------------------------------------- budgets */
.cmx .an-budgets{padding:0;overflow:hidden}
/* Three beside each other at most, each as wide as the others, also when there are fewer. */
.cmx .an-own{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(max(200px,(100% - 64px)/3),100%),1fr));gap:22px 32px;padding:18px 20px 16px}
.cmx .an-own-part{min-width:0}
.cmx .an-label{font-size:12px;line-height:18px;font-weight:500;overflow-wrap:anywhere}
.cmx .an-pair{display:flex;justify-content:space-between;gap:12px}
.cmx .an-pair small{font-size:11.5px;line-height:18px;color:var(--text-2);text-align:right;white-space:nowrap}
.cmx .an-sum{margin-top:2px;font-size:12px;color:var(--text-2)}
.cmx .an-sum b{font-size:20px;line-height:28px;letter-spacing:-.4px;color:var(--text)}
.cmx .an-near{--c:var(--warn)}
.cmx .an-over{--c:var(--danger)}
.cmx .an-meter{height:4px;margin:8px 0 6px;border-radius:2px;background:color-mix(in srgb,var(--text) 9%,var(--surface));overflow:hidden}
.cmx :is(.an-near,.an-over) .an-meter{background:color-mix(in srgb,var(--c) 18%,var(--surface))}
.cmx .an-own .an-meter{height:6px;border-radius:3px}
.cmx .an-meter i{display:block;min-width:4px;height:100%;border-radius:0 3px 3px 0;background:var(--c,var(--an-1))}
.cmx .an-meter.off{background:none}
.cmx .an-meter.none{background:repeating-linear-gradient(45deg,var(--grid) 0 2px,transparent 2px 6px)}
.cmx .an-budgets .an-sub p{font-size:inherit;line-height:inherit}
.cmx .an-budgets .an-sub .ic,.cmx .an-fold span .ic{display:inline-block;width:13px;height:13px;margin-right:5px;vertical-align:-2px;color:var(--c)}
.cmx .an-own~.an-projects{border-top:1px solid var(--line)}
.cmx .an-fold{display:flex;align-items:flex-start;gap:8px;width:100%;padding:11px 20px 11px 16px;border:0;background:none;color:var(--text-2);font:inherit;font-size:12.5px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .an-fold:hover{background:var(--hover)}
.cmx .an-fold:focus-visible{outline-offset:-2px}
.cmx .an-fold b{font-weight:500;color:var(--text)}
.cmx .an-fold>span{min-width:0;overflow-wrap:anywhere}
.cmx .an-fold>.ic{width:14px;height:14px;margin-top:3px;color:var(--text-2);transition:transform .15s}
.cmx .an-fold[aria-expanded=true]>.ic{transform:rotate(90deg)}
.cmx .an-about{padding:0 20px 8px 38px;font-size:12px;line-height:18px;color:var(--text-2)}
.cmx .an-projects .an-table{border:0;border-radius:0}
.cmx .an-projects .tbl{table-layout:fixed}
.cmx .an-projects .tbl :is(th,td){padding:10px 16px;text-align:start;white-space:normal}
.cmx .an-projects .tbl :is(th,td):first-child{padding-left:38px}
.cmx .an-projects .tbl :is(th,td):last-child{padding-right:20px}
.cmx .an-projects .tbl thead th{padding-block:6px;font-weight:400}
.cmx .an-projects .an-table:focus-visible{outline-offset:-2px}
.cmx .an-projects tbody th{max-width:none;font-weight:500;line-height:18px}
/* A row has two lines anyway: a long name may take both. */
.cmx .an-projects .an-who{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;unicode-bidi:plaintext}
.cmx .an-share{font-size:12px;line-height:18px;color:var(--text-2)}
.cmx .an-share+.an-share{margin-top:12px}
.cmx .an-share b{font-size:12.5px;font-weight:500;color:var(--text)}
.cmx .an-share .an-meter{margin:6px 0 4px}
.cmx .an-share .an-sub{display:flex;flex-wrap:wrap;gap:0 12px}
.cmx .an-projects :is(.an-find,.an-foot){margin:0;padding:0 20px 12px 38px}
.cmx .an-projects .an-foot{padding-block:10px;border-top:1px solid var(--line)}
.cmx .an-note{padding:10px 20px;border-top:1px solid var(--line);font-size:11.5px;line-height:17px;color:var(--text-2)}

/* ---------------------------------------------------------------- charts */
.cmx .an-bars{display:grid;grid-template-columns:minmax(80px,34%) minmax(0,1fr) auto auto;gap:9px 10px;margin:0;padding:0;list-style:none}
/* One set of columns for all rows, so that all bars are on one scale. */
.cmx .an-bars li{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;font-size:12.5px;line-height:18px}
.cmx .an-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmx .an-track{position:relative;display:block;height:12px}
.cmx .an-bars i{display:block;height:100%;min-width:2px;border-radius:0 4px 4px 0;background:var(--an-1)}
.cmx .an-bars b{font-weight:500;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.cmx .an-bars small{min-width:0;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:var(--text-2);text-align:right}
.cmx .an-legend{display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 10px;padding:0;list-style:none;font-size:12px;line-height:18px;color:var(--text-2)}
.cmx .an-legend li{display:flex;align-items:center;gap:6px}
.cmx .an-legend i,.cmx.an-tip i{width:10px;height:10px;border-radius:3px;background:var(--c)}
.cmx .an-plot{display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px;padding:8px 0 24px}
.cmx .an-plot.an-printed{grid-template-columns:minmax(0,1fr);padding-top:22px}
.cmx .an-y{position:relative;font-size:11px;line-height:14px;color:var(--text-2)}
.cmx .an-y span{position:absolute;right:0;transform:translateY(50%);white-space:nowrap;font-variant-numeric:tabular-nums}
.cmx .an-area{position:relative;display:flex;height:180px}
.cmx .an-printed .an-area{height:140px}
.cmx .an-line{position:absolute;left:0;right:0;height:1px;background:var(--grid);pointer-events:none}
.cmx .an-line.zero{background:var(--line-strong)}
.cmx .an-col{position:relative;flex:1 1 0;min-width:0;border-radius:4px}
.cmx .an-plot:not(.an-printed) .an-col:hover{background:var(--hover)}
.cmx :is(.an-col,.an-cell):focus-visible{outline:2px solid var(--accent);outline-offset:1px;z-index:1}
.cmx .an-seg{position:absolute;left:50%;width:min(24px,calc(100% - 2px));min-height:1px;transform:translateX(-50%);background:var(--c)}
.cmx .an-seg.top{min-height:2px;border-radius:4px 4px 0 0}
.cmx .an-seg.low{border-radius:0 0 4px 4px}
.cmx .an-legend small{font-size:11.5px;color:var(--text-2)}
.cmx .an-gap{position:absolute;inset:0 1px}
.cmx :is(.an-gap,.an-cell.none){background:repeating-linear-gradient(45deg,var(--grid) 0 2px,transparent 2px 6px)}
.cmx .an-x{position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);font-size:11px;line-height:14px;white-space:nowrap;color:var(--text-2);pointer-events:none}
.cmx .an-printed .an-col b{position:absolute;left:0;right:0;margin-bottom:3px;font-size:12px;line-height:16px;font-weight:500;text-align:center}
.cmx .an-path{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.cmx .an-path path{fill:none;stroke:var(--an-1);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.cmx .an-dot{position:absolute;left:50%;width:9px;height:9px;transform:translate(-50%,50%);border:2px solid var(--surface);box-sizing:content-box;border-radius:50%;background:var(--an-1);opacity:0}
.cmx .an-col:is(:hover,:focus-visible,:last-child) .an-dot{opacity:1}
.cmx .an-heat{display:grid;grid-template-columns:30px repeat(24,minmax(0,1fr));gap:2px;align-items:center;font-size:11px;line-height:14px;color:var(--text-2)}
.cmx .an-cell{height:24px;border-radius:3px;background:color-mix(in srgb,var(--an-1) var(--n,0%),var(--surface))}
.cmx .an-s0{background:color-mix(in srgb,var(--text) 6%,var(--surface))}
.cmx .an-s1{--n:24%}.cmx .an-s2{--n:42%}.cmx .an-s3{--n:60%}.cmx .an-s4{--n:80%}.cmx .an-s5{--n:100%}
.cmx .an-heat .an-cell:hover{outline:2px solid var(--text-2)}
.cmx .an-hour{padding-top:4px;text-align:center;white-space:nowrap}
.cmx .an-scale{display:flex;align-items:center;justify-content:flex-end;gap:3px;margin-top:8px;font-size:11px;color:var(--text-2)}
.cmx .an-scale i{width:14px;height:10px}
.cmx .an-scale i:first-of-type{margin-left:5px}
.cmx .an-scale i:last-of-type{margin-right:5px}
.cmx .an-time{display:grid;gap:7px}
.cmx :is(.an-span,.an-ends){display:grid;grid-template-columns:minmax(70px,22%) minmax(0,1fr) 128px;align-items:center;gap:12px;font-size:12.5px;line-height:18px}
.cmx .an-span.sub .an-name{padding-left:12px;color:var(--text-2)}
.cmx .an-span .an-track{border-radius:3px;background:color-mix(in srgb,var(--text) 5%,transparent)}
.cmx .an-span i{position:absolute;top:0;height:100%;min-width:2px;border-radius:3px;background:var(--an-1)}
.cmx .an-span small{font-size:11.5px;color:var(--text-2)}
.cmx .an-ends em{font-size:11px;font-style:normal;color:var(--text-2)}
.cmx .an-ends>span:nth-child(2){display:flex;justify-content:space-between}
.cmx.an-tip{position:fixed;z-index:120;max-width:280px;padding:8px 11px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface);box-shadow:0 8px 24px rgba(0,0,0,.25);font-size:12px;line-height:18px;pointer-events:none}
.cmx.an-tip p{color:var(--text-2)}
.cmx.an-tip div{display:flex;align-items:center;gap:7px}
.cmx.an-tip b{font-weight:600}
.cmx.an-tip span{color:var(--text-2)}
@media (max-width:860px){.cmx .an-grid{grid-template-columns:minmax(0,1fr)}.cmx .an-table .tbl :is(th,td){padding-inline:8px}}
/* A project becomes a block: its name, and each of its budgets under its own kind. */
@media (max-width:640px){
  .cmx .an-projects :is(.tbl,tbody,tr,th,td){display:block}
  .cmx .an-projects thead{display:none}
  .cmx .an-projects tr{padding:12px 20px;border-top:1px solid var(--line)}
  .cmx .an-projects tr:first-child{border-top:0}
  .cmx .an-projects .tbl :is(tbody th,td):is(*,:first-child){padding:0;border:0}
  .cmx .an-projects td{margin-top:10px}
  .cmx .an-projects td:not(:has(.an-share)){display:none}
  .cmx .an-share p:first-child::before{content:attr(data-kind);float:right}
  .cmx .an-projects :is(.an-about,.an-find,.an-foot){padding-inline:20px}
}
@media (max-width:640px){.cmx .an-bars{grid-template-columns:minmax(80px,40%) minmax(0,1fr) auto}.cmx .an-bars small{display:none}}
@media (forced-colors:active){.cmx :is(.an-seg,.an-cell,.an-track i,.an-meter i,.an-legend i){forced-color-adjust:none}}
`;
