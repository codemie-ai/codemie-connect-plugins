// The chat page's own styles, on the base ones (style.js).
export const chatCss = `
.cmx.chat{position:relative;display:grid;grid-template-columns:252px minmax(0,1fr) auto;grid-template-rows:minmax(0,1fr);overflow:hidden}
.cmx .only-narrow{display:none}
.cmx :is(.overs,.banner-slot,.earlier,.did,.asks,.composer>.files,.md):empty{display:none}

/* ---------------------------------------------------------------- the list of chats */
.cmx .rail{display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;padding:14px 10px 10px;border-right:1px solid var(--line);background:var(--surface-2)}
.cmx .rail-top{display:grid;gap:8px;flex:none}
.cmx .rail-list{flex:1;min-height:0;display:flex;flex-direction:column;margin:0 -10px -10px}
/* Two lists that scroll by themselves: the folders are at hand however many chats stand above them. */
.cmx .rail-scroll{position:relative;flex:1 1 0;min-height:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:6px;padding:0 10px 10px;overflow:hidden auto}
.cmx .rail-folders{position:relative;flex:0 1 auto;min-height:36px;max-height:55%;padding:2px 10px;border-top:1px solid var(--line);overflow:hidden auto}
.cmx .rail-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;height:32px;padding-right:4px;background:var(--surface-2)}
.cmx .rail h2{flex:1;min-width:0;display:flex}
.cmx .rail-part{flex:1;min-width:0;display:flex;align-items:center;gap:5px;height:28px;padding:0 6px;border:0;border-radius:8px;background:none;color:var(--text-2);
  font:inherit;font-size:11px;font-weight:600;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .rail-part:hover{color:var(--text)}
.cmx .rail h3{padding:8px 8px 3px;font-size:11px;line-height:16px;font-weight:400;color:var(--text-2)}
.cmx .rail-head+h3{padding-top:1px}
.cmx .rail-item{position:relative;display:flex;align-items:center;min-width:0;border-radius:8px}
.cmx .rail-item:hover{background:var(--hover)}
.cmx .rail-item.on{background:var(--selected)}
.cmx .rail-in{margin-left:18px;padding-bottom:4px}
.cmx .rail-chat{flex:1;min-width:0;display:flex;align-items:center;gap:8px;height:30px;padding:0 8px;border:0;border-radius:8px;background:none;color:var(--text);font:inherit;font-size:12.5px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx :is(.rail-chat,.rail-part):focus-visible{outline-offset:-2px}
/* The heading of its part lies over the first row of a list that is scrolled. */
.cmx .rail-item button{scroll-margin:38px 0 6px}
.cmx .rail-chat .face.s{width:20px;height:20px}
.cmx .rail-chat>.ic:first-child{width:15px;height:15px;color:var(--text-2)}
.cmx .rail-n{flex:none;font-size:11px;color:var(--text-2);font-variant-numeric:tabular-nums}
.cmx .rail-item>.icon-btn{position:absolute;right:4px;opacity:0;background:var(--hover)}
.cmx .rail-item.on>.icon-btn{background:var(--selected)}
.cmx .rail-item:is(:hover,:focus-within)>.icon-btn,.cmx .rail-item>.icon-btn[aria-expanded=true]{opacity:1}
.cmx .rail-note{padding:4px 8px;font-size:12px;line-height:18px;color:var(--text-2);overflow-wrap:anywhere}
.cmx .rail-more{display:grid;justify-items:center;padding:4px 0}
.cmx .rail .spin{width:12px;height:12px}
.cmx .dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--accent)}
.cmx .dot.wait{background:var(--warn)}
.cmx .dot.bad{background:var(--danger)}
.cmx .chev{width:12px;height:12px;color:var(--text-3);transition:transform .14s}
.cmx [aria-expanded=true]>.chev{transform:rotate(90deg)}

/* ---------------------------------------------------------------- the thread */
.cmx .thread{display:flex;flex-direction:column;min-width:0;min-height:0}
.cmx .thread-head{display:flex;flex:none;align-items:center;gap:10px;height:54px;padding:0 12px 0 20px;border-bottom:1px solid var(--line)}
.cmx .thread-head .face{width:28px;height:28px;border-radius:8px;font-size:11px}
.cmx .thread-head h1{font-size:14px;line-height:19px;letter-spacing:-.2px}
.cmx .under-title{font-size:11.5px;line-height:16px;color:var(--text-2)}
.cmx .under-title .link{font-size:11.5px;color:var(--text-2)}
.cmx .head-acts{display:flex;flex:none;gap:2px}
.cmx .banner{display:flex;align-items:center;gap:10px;padding:9px 20px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--warn) 9%,var(--surface));font-size:12.5px}
.cmx .banner>.ic{color:var(--warn)}
/* Where the reader is, is kept by live.js. */
.cmx .msgs{flex:1;min-height:0;padding:22px 24px 8px;overflow:auto;overflow-anchor:none}
.cmx .msgs:focus-visible{outline-offset:-2px}
.cmx .msgs-in{display:grid;grid-template-columns:minmax(0,1fr);gap:22px;max-width:780px;margin:0 auto}
.cmx .turns{display:grid;grid-template-columns:minmax(0,1fr);gap:22px}
.cmx .earlier{justify-self:center}
.cmx .msg{min-width:0}
.cmx .msg.user{justify-self:end;display:grid;justify-items:end;gap:6px;max-width:84%}
.cmx .bubble{padding:10px 14px;border-radius:12px 12px 4px 12px;background:var(--selected);font-family:var(--sans);font-size:14px;line-height:21px;letter-spacing:0;white-space:pre-wrap;overflow-wrap:anywhere}
.cmx .msg.bot{display:grid;grid-template-columns:28px minmax(0,1fr);gap:12px}
.cmx .msg.bot>.face{width:28px;height:28px;border-radius:8px;font-size:11px}
.cmx .msg-in{min-width:0}
/* Also where the picture is missing: beside an answer that can't be shown. */
.cmx .msg.bot>.msg-in{grid-column:2}
.cmx .msg-name{display:flex;align-items:baseline;gap:8px;margin-bottom:6px;font-size:12.5px;font-weight:600;overflow-wrap:anywhere}
.cmx .msg-name small,.cmx .msg-acts small{font-size:11.5px;font-weight:400;color:var(--text-2)}
.cmx .msg-in>:is(.files,.note){margin-top:12px}
.cmx .msg-acts{display:flex;align-items:center;gap:2px;min-height:26px;margin:8px 0 0 -6px}
.cmx .msg-acts small{margin:0 6px}
.cmx .msg.user .msg-acts{margin:0 0 -14px;opacity:0}
.cmx .msg.user:is(:hover,:focus-within) .msg-acts{opacity:1}
.cmx .variants{display:inline-flex;align-items:center;margin-right:6px}
.cmx .variants small{margin:0 2px;font-variant-numeric:tabular-nums}
.cmx .files{display:flex;flex-wrap:wrap;gap:8px;min-width:0}
.cmx .file small{color:var(--text-2);font-size:11px}
.cmx .code-acts{display:flex;gap:12px}
.cmx .code-acts>:empty{display:none}
.cmx .code-foot{margin:0;padding:8px 12px;border-top:1px solid var(--line);font-family:var(--mono);font-size:11.5px;line-height:18px;color:var(--text-2)}
/* CodeMie draws with dark lines on nothing: they need a light ground in the dark, too. */
.cmx .plate{padding:14px;background:#fff}
.cmx .drawing{display:block;margin:0 auto;padding:0;border:0;background:center/contain no-repeat;cursor:zoom-in}
.cmx .plate.all{max-height:70vh;border-radius:8px;overflow:auto}
.cmx .plate.all img{display:block;max-width:none;margin:0 auto}
.cmx .picture{display:block;max-width:100%;max-height:70vh;margin:0 auto;border-radius:8px}
.cmx .answer .md+.md{margin-top:10px}
.cmx .answer .md:empty+.md{margin-top:0}
/* The end of a text that still arrives. */
.cmx .answer.live .md.now:not(:empty)>:last-child::after{content:"";display:inline-block;width:7px;height:15px;margin-left:3px;border-radius:2px;background:var(--accent);vertical-align:-2px;animation:cmx-pulse 1s steps(2) infinite}
.cmx .welcome{display:grid;justify-items:center;gap:16px;max-width:680px;margin:7vh auto 0;text-align:center}
.cmx .welcome h2{font-size:20px;line-height:28px;letter-spacing:-.4px;overflow-wrap:anywhere}
.cmx .welcome p{max-width:520px;color:var(--text-2);overflow-wrap:anywhere}
.cmx .welcome :is(.starters,.note){width:100%;text-align:left}
.cmx .welcome .chips{justify-content:center}

/* ---------------------------------------------------------------- what the assistant did */
.cmx .did{margin-bottom:12px}
.cmx .step-list{display:grid;grid-template-columns:minmax(0,1fr);gap:1px}
.cmx .steps>.step-list{margin-top:2px;padding-left:12px;border-left:2px solid var(--line)}
.cmx .step-row{display:flex;align-items:center;gap:8px;max-width:100%;min-height:28px;margin-left:-7px;padding:3px 7px;
  border:0;border-radius:7px;background:none;color:var(--text-2);font:inherit;font-size:12.5px;line-height:18px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .step-row:hover{background:var(--hover);color:var(--text)}
.cmx .step-row b{font-weight:600;color:var(--text)}
.cmx .step-ic{display:grid;place-items:center;flex:none;width:16px;height:16px}
.cmx .step-ic .ic{width:14px;height:14px}
.cmx .step-ic .spin{width:12px;height:12px}
.cmx .step-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmx .bad{color:var(--danger)}
.cmx .step-in{margin:0 0 6px 7px;padding-left:16px;border-left:2px solid var(--line)}
.cmx .step-body{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start;gap:5px;margin:2px 0 10px 24px;font-size:11.5px;line-height:17px}
.cmx .step-body b{font-weight:500;color:var(--text-2)}
.cmx .step-body p{color:var(--text-2);overflow-wrap:anywhere}
.cmx .step-body pre{width:100%;max-height:420px;margin:0;padding:9px 11px;border:1px solid var(--line);border-radius:8px;
  background:var(--surface-2);font-family:var(--mono);font-size:11.5px;line-height:17px;white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere}
.cmx .args{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;margin:0}
.cmx .args dt{color:var(--text-2)}
.cmx .args dd{max-height:200px;margin:0;font-family:var(--mono);white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere}
.cmx .step-say{margin:6px 0}
.cmx .step-now{font-size:12.5px;color:var(--text-2)}
.cmx .ask{display:grid;gap:12px;margin-top:14px;padding:14px 16px;border:1px solid color-mix(in srgb,var(--warn) 45%,var(--line));border-radius:12px;background:color-mix(in srgb,var(--warn) 6%,var(--surface))}
.cmx .ask-head{display:flex;gap:10px}
.cmx .ask-head>.ic{margin-top:2px;color:var(--warn)}
.cmx .ask p{color:var(--text-2)}
.cmx .ask ul{display:grid;gap:4px;margin:0;padding:0 0 0 26px;list-style:none;overflow-wrap:anywhere}
.cmx .ask li span{color:var(--text-2)}
.cmx .ask-acts{display:flex;gap:8px;padding-left:26px}

/* ---------------------------------------------------------------- the message box */
.cmx .newest-slot{position:relative;height:0;z-index:2}
.cmx .newest-slot .btn{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);border-radius:16px;background:var(--surface);box-shadow:0 2px 8px rgba(0,0,0,.18)}
.cmx .composer-wrap{flex:none;padding:8px 24px 14px}
.cmx .composer-wrap>*{max-width:780px;margin-inline:auto}
.cmx .overs{display:grid;gap:6px;margin-bottom:6px}
.cmx .over{display:flex;align-items:center;gap:9px;min-height:32px;padding:3px 6px 3px 12px;border-radius:10px;background:var(--raised);font-size:12px;overflow-wrap:anywhere}
.cmx .over>.ic{width:14px;height:14px;color:var(--text-2)}
.cmx .composer{border:1px solid var(--input-line);border-radius:14px;background:var(--surface);transition:border-color .12s}
.cmx .composer:focus-within{border-color:var(--accent)}
.cmx .composer>.files{max-height:150px;padding:12px 14px 0;overflow:auto}
.cmx .composer .file{padding-right:4px;cursor:default}
.cmx .composer .file span{line-height:16px}
.cmx .composer .file small{display:block}
.cmx .composer .file.bad{border-color:color-mix(in srgb,var(--danger) 50%,transparent)}
.cmx .composer .file.bad :is(small,.ic){color:var(--danger)}
.cmx .composer .file.bad .cut{white-space:normal}
.cmx .composer textarea{display:block;width:100%;height:46px;min-height:46px;max-height:220px;padding:13px 16px 4px;border:0;background:none;outline:none;resize:none;font-family:var(--sans);font-size:14px;line-height:21px;letter-spacing:0}
.cmx .composer-bar{display:flex;align-items:center;gap:2px;padding:6px 8px 8px}
.cmx .choice{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:190px;height:28px;padding:0 9px;border:0;border-radius:8px;background:none;color:var(--text-2);font:inherit;font-size:12px;letter-spacing:inherit;cursor:pointer}
.cmx .choice:hover,.cmx .choice[aria-expanded=true]{background:color-mix(in srgb,var(--text) 8%,transparent);color:var(--text)}
.cmx .choice.on{color:var(--accent-ink)}
.cmx .choice .ic{width:15px;height:15px}
.cmx .choice>.ic:last-child:not(:first-child){width:12px;height:12px}
.cmx .choice .n{flex:none;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--accent-soft);font-size:10.5px;line-height:16px;text-align:center}
.cmx .go-slot{display:grid;flex:none;margin-left:4px}
.cmx .go{display:grid;place-items:center;width:32px;height:32px;border-radius:10px}
.cmx .icon-btn.go{background:var(--accent);color:var(--bg)}
.cmx .icon-btn.go[aria-disabled=true]{background:var(--raised);color:var(--text-3);opacity:1}
.cmx .icon-btn.go.stop{background:var(--text);color:var(--bg)}
.cmx .hint{margin-top:7px;font-size:11.5px;line-height:16px;color:var(--text-2);text-align:center;overflow-wrap:anywhere}
.cmx .hint.now{color:var(--text)}
.cmx .hint .link{font-size:11.5px}
.cmx.pop .facts{padding:4px 10px 6px}
.cmx .form{display:grid;gap:6px;font-size:12px}
.cmx .form .field{width:100%}

/* ---------------------------------------------------------------- the panel */
.cmx .config-slot{min-height:0;background:var(--surface)}
.cmx .config-slot>.failed{padding:16px}
.cmx .config{display:grid;align-content:start;gap:18px;width:304px;height:100%;padding:14px 16px 24px;border-left:1px solid var(--line);overflow:auto}
.cmx .config header{display:flex;align-items:center;justify-content:space-between}
.cmx .config h2{font-size:13px;line-height:20px}
.cmx .config h3{margin-bottom:6px;font-size:12px;line-height:18px}
.cmx .config p{margin-top:6px;font-size:12px;line-height:17px;color:var(--text-2);overflow-wrap:anywhere}
.cmx .config .who{display:flex;align-items:center;gap:8px;max-width:100%;margin-bottom:6px;padding:0;border:0;background:none;color:var(--text);font:inherit;font-size:12.5px;letter-spacing:inherit;cursor:pointer}
.cmx .config .who:not(:first-of-type){margin-top:12px}
.cmx .config .wide{justify-content:flex-start;width:100%}
.cmx .config .wide span{flex:1;overflow:hidden;text-align:left;text-overflow:ellipsis}
.cmx .policy{display:grid;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.cmx .policy button{display:grid;padding:8px 12px;border:0;border-top:1px solid var(--line);background:none;color:var(--text);font:inherit;font-size:12.5px;line-height:18px;letter-spacing:inherit;text-align:left;cursor:pointer}
.cmx .policy button:first-child{border-top:0}
.cmx .policy button:hover{background:var(--hover)}
.cmx .policy button:focus-visible{outline-offset:-2px}
.cmx .policy button[aria-pressed=true]{background:var(--selected)}
.cmx .policy small{font-size:11.5px;line-height:16px;color:var(--text-2)}
.cmx .chosen{display:grid;margin:0 0 8px;padding:0;list-style:none}
.cmx .chosen li{display:flex;align-items:center;gap:8px;min-height:28px;font-size:12.5px}
.cmx .opt{display:flex;align-items:flex-start;gap:12px}
.cmx .opt+.opt{margin-top:10px}
.cmx .opt b{font-size:12.5px;font-weight:500}
.cmx .opt p{margin-top:0}
.cmx .opt .pick{flex:none}
.cmx .slot{display:contents}

/* ---------------------------------------------------------------- narrow windows */
@media (max-width:1180px){
  .cmx.chat{grid-template-columns:212px minmax(0,1fr) auto}
  .cmx.chat.with-panel{grid-template-columns:0 minmax(0,1fr) auto}
  .cmx.chat.with-panel .rail{visibility:hidden;padding:0;border:0}
}
@media (max-width:860px){
  .cmx.chat,.cmx.chat.with-panel{grid-template-columns:minmax(0,1fr)}
  .cmx .only-narrow{display:inline-flex}
  .cmx.chat .rail{position:absolute;inset:0 auto 0 0;z-index:21;display:none;width:min(270px,86%);box-shadow:0 0 32px rgba(0,0,0,.3)}
  .cmx.chat.with-rail .rail{display:flex;visibility:visible;padding:62px 10px 10px;border-right:1px solid var(--line)}
  .cmx.chat.with-rail .thread-head>.only-narrow{position:relative;z-index:22}
  .cmx.chat .config-slot{position:absolute;inset:0 0 0 auto;z-index:20;box-shadow:0 0 32px rgba(0,0,0,.3)}
  .cmx.chat .config-slot:empty{display:none}
  /* An icon says enough; the model has only its name. */
  .cmx .choice .ic+.cut{display:none}
  .cmx .msgs{padding-inline:16px}
  .cmx .composer-wrap{padding-inline:14px}
}
`;
