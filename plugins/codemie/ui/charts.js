// The charts of Analytics as HTML: boxes placed by percentages, so they fit any width. Each value
// has its words: printed beside its bar, or in its mark's label, which is also the tooltip, on
// hover and with the arrow keys. A tooltip is drawn by itself; the page is not drawn again for it.
import { compact, esc, exact, listenTo, paint } from './kit.js';
import { addUp, say, show } from './figures.js';

const at = n => `${Number(n.toFixed(2))}%`;

// ---------------------------------------------------------------- figures and bars
/** Figures under their names: `[{label, fig, html, note}]`; `html` instead of `fig` is drawn as it is. */
export const tiles = list => `<dl class="an-tiles"${list.length === 5 ? ' style="--n:5"' : ''}>`
  + `${list.map(({ label, fig, html, note }) => `<div><dt>${esc(label)}</dt><dd>${html ?? show(fig)}</dd>${note ? `<dd class="an-sub">${esc(note)}</dd>` : ''}</div>`).join('')}</dl>`;

/** Ranked bars, each with its name, its figure and, when it has one, a `note` such as its share. */
export function bars(rows) {
  const most = Math.max(...rows.map(r => r.fig.value ?? 0), 0);
  return `<ol class="an-bars">`
    + `${rows.map(({ label, fig, note }) => `<li><span class="an-name" title="${esc(label)}">${esc(label)}</span>`
      + `<span class="an-track">${fig.value > 0 ? `<i style="width:${at(fig.value / most * 100)}"></i>` : ''}</span><b>${show(fig)}</b><small>${esc(note)}</small></li>`).join('')}</ol>`;
}

/** The same numbers as a table; `rows` hold HTML. */
export const twin = (head, rows) => `<div class="tbl-wrap an-twin"><table class="tbl">`
  + `<thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>`
  + `<tbody>${rows.map(r => `<tr>${r.map((c, i) => (i ? `<td class="r">${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>`;

// ---------------------------------------------------------------- along an axis
/** Round steps from `low` to `high`, with zero among them; `whole`: things that come in ones. */
export function steps(low, high, whole = false) {
  const [from, to] = [Math.min(0, low), Math.max(0, high)];
  if (from === to) return [0, 1];
  const raw = (to - from) / 4;
  const size = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max([1, 2, 5, 10].map(n => n * size).find(n => n >= raw), whole ? 1 : 0);
  const list = [];
  for (let i = Math.floor(from / step); i <= Math.ceil(to / step); i += 1) list.push(Number((i * step).toPrecision(12)));
  return list;
}
const AXIS = {
  // Cents, and as many places more as it takes to tell one step from the next.
  money: (n, step) => `$${step < 1 ? n.toFixed(Math.max(2, Math.ceil(-Math.log10(step) - 1e-9))) : compact(n)}`,
  lines: n => (n > 0 ? `+${compact(n)}` : n < 0 ? `−${compact(-n)}` : '0'),
};
/** A mark's label for a screen reader, and its tooltip: a title, then a value, its name and its
 *  colour on each line. Of all marks of a chart one takes the Tab key, and the arrows go on. */
const mark = (i, title, values) => ` role="img" tabindex="${i ? -1 : 0}" aria-label="${esc(`${title}: ${values.map(([v, name]) => (name ? `${name} ${v}` : v)).join(', ')}`)}" data-tip="${exact([title, ...values.map(v => v.join('\t'))].join('\n'))}"`;
const unitOf = (fig, unit) => `${say(fig)}${unit && fig.value !== null ? ` ${fig.value === 1 && !fig.partial ? unit.replace(/s$/, '') : unit}` : ''}`;

/** The plot around its columns: the axis with its grid, and a legend for more than one series. */
function plot({ label, kind, series, low, high, printed }, draw) {
  const ticks = steps(low, high, kind !== 'money');
  const [bottom, top] = [ticks[0], ticks.at(-1)];
  const place = v => (v - bottom) / (top - bottom) * 100;
  const write = AXIS[kind] ?? compact;
  const step = ticks[1] - ticks[0];
  return `${series?.length > 1 ? `<ul class="an-legend">${series.map((s, i) => `<li><i class="an-t${i + 1}"></i>${esc(s.name)}${s.note ? `<small>${esc(s.note)}</small>` : ''}</li>`).join('')}</ul>` : ''}
    <div class="an-plot${printed ? ' an-printed' : ''}">${printed ? '' : `<div class="an-y" aria-hidden="true">${ticks.map(v => `<span style="bottom:${at(place(v))}">${esc(write(v, step))}</span>`).join('')}</div>`}
      <div class="an-area" role="group" aria-label="${esc(label)}" data-chart="">${ticks.filter(v => !printed || v === 0).map(v => `<span class="an-line${v === 0 ? ' zero' : ''}" style="bottom:${at(place(v))}"></span>`).join('')}${draw(place)}</div></div>`;
}

/** Columns over time or over ordered groups. `data`: `[{label, tip, parts: [figure per series]}]`,
 *  where `label` is what stands under the axis, if anything. `printed` writes each value above its
 *  column instead of an axis. `series`: `[{name, note}]`, a note stands beside the name in the legend. */
export function columns({ label, kind, unit, series, data, printed }) {
  const sums = data.map(d => d.parts.reduce((s, f) => { if (f.value > 0) s.up += f.value; else s.down += f.value ?? 0; return s; }, { up: 0, down: 0 }));
  const [low, high] = [Math.min(...sums.map(s => s.down)), Math.max(...sums.map(s => s.up))];
  return plot({ label, kind, series, low, high, printed }, place => data.map((d, i) => {
    let base = 0;
    const last = d.parts.findLastIndex(f => f.value > 0);
    const boxes = d.parts.map((f, n) => {
      if (!f.value) return '';
      const [from, to] = [place(Math.min(base, base + f.value)), place(Math.max(base, base + f.value))];
      base += f.value;
      const under = f.value > 0 && n !== last;
      return `<i class="an-seg an-t${n + 1}${under ? '' : f.value > 0 ? ' top' : ' low'}" style="bottom:${at(from)};height:${under ? `calc(${at(to - from)} - 2px)` : at(to - from)}"></i>`;
    }).join('');
    const values = d.parts.map((f, n) => [unitOf(f, unit), d.parts.length > 1 ? series[n].name : '', `an-t${n + 1}`]);
    if (d.parts.length > 1) values.push([say(addUp(d.parts)), 'Total']);
    // No figure at all isn't nothing: such a place is hatched.
    const gap = d.parts.every(f => f.value === null) ? '<i class="an-gap"></i>' : '';
    return `<div class="an-col"${printed ? '' : mark(i, d.tip, values)}>${gap}${boxes}${d.label ? `<span class="an-x">${esc(d.label)}</span>` : ''}${printed ? `<b style="bottom:${at(place(sums[i].up))}">${show(d.parts[0])}</b>` : ''}</div>`;
  }).join(''));
}

/** A line through `data`: `[{label, tip, fig}]`. */
export function line({ label, kind, data }) {
  const x = i => (i + 0.5) / data.length * 100;
  return plot({ label, kind, low: 0, high: Math.max(...data.map(d => d.fig.value ?? 0)) }, place => {
    const points = data.map((d, i) => (d.fig.value === null ? null : `${x(i).toFixed(2)} ${(100 - place(d.fig.value)).toFixed(2)}`)).filter(Boolean);
    return `<svg class="an-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${points.join('L')}" vector-effect="non-scaling-stroke"></path></svg>`
      + `${data.map((d, i) => `<div class="an-col"${mark(i, d.tip, [[say(d.fig), '', 'an-t1']])}>`
        + `${d.fig.value === null ? '' : `<i class="an-dot" style="bottom:${at(place(d.fig.value))}"></i>`}`
        + `${d.label ? `<span class="an-x">${esc(d.label)}</span>` : ''}</div>`).join('')}`;
  });
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
export const hourName = h => `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`;
/** A week by hours, darker for more: `rows` are seven lists of 24 figures, `names` their days. */
export function heat({ label, unit, names, rows }) {
  const most = Math.max(...rows.flat().map(f => f.value ?? 0));
  const shade = f => (f.value === null ? 'none' : `an-s${f.value > 0 ? Math.ceil(f.value / most * 5) : 0}`);
  return `<div class="an-heat" role="group" aria-label="${esc(label)}" data-chart="24">
      ${rows.map((row, y) => `<span class="an-day" aria-hidden="true">${esc(names[y].slice(0, 3))}</span>${row.map((f, x) => `<div class="an-cell ${shade(f)}"${mark(y + x, `${names[y]}, ${hourName(x)}`, [[unitOf(f, unit), '']])}></div>`).join('')}`).join('')}
      <span></span>${HOURS.map(h => `<span class="an-hour" aria-hidden="true">${h % 3 ? '' : String(h).padStart(2, '0')}</span>`).join('')}</div>
    <p class="an-scale" aria-hidden="true">Fewer${[0, 1, 2, 3, 4, 5].map(n => `<i class="an-cell an-s${n}"></i>`).join('')}More</p>`;
}

/** What ran when: `spans` are `[{label, left, width, words, sub}]` in percent of the whole. */
export const timeline = (spans, ends) => `<div class="an-time">`
  + `${spans.map(s => `<div class="an-span${s.sub ? ' sub' : ''}"><span class="an-name" title="${esc(s.label)}">${esc(s.label)}</span>`
    + `<span class="an-track"><i style="left:${at(s.left)};width:${at(s.width)}"></i></span><small>${esc(s.words)}</small></div>`).join('')}
  <div class="an-ends"><span></span><span>${ends.map(e => `<em>${esc(e)}</em>`).join('')}</span><span></span></div></div>`;

// ---------------------------------------------------------------- tooltips
let tip = null;
export function hideTip() { tip?.el.remove(); tip = null; }
function showTip(el) {
  if (tip?.of === el) return;
  hideTip();
  const box = document.createElement('div');
  box.className = 'cmx an-tip';
  // The mark's own label says the same to a screen reader.
  box.setAttribute('aria-hidden', 'true');
  document.body.append(box);
  tip = { el: box, of: el };
  const [title, ...values] = el.dataset.tip.split('\n');
  paint('.an-tip', `<p>${esc(title)}</p>${values.map(v => v.split('\t')).map(([value, name, tone]) => `<div>${name && tone ? `<i class="${esc(tone)}"></i>` : ''}<b>${esc(value)}</b>${name ? `<span>${esc(name)}</span>` : ''}</div>`).join('')}`);
  const a = el.getBoundingClientRect();
  const [w, h] = [box.offsetWidth, box.offsetHeight];
  const above = a.top - h - 8;
  box.style.top = `${above >= 8 ? above : a.bottom + 8}px`;
  box.style.left = `${Math.max(8, Math.min(a.left + a.width / 2 - w / 2, innerWidth - w - 8))}px`;
}
/** After a redraw: a tooltip whose mark went, or says something else now, goes too. */
export function checkTip() { if (tip && !tip.of.isConnected) hideTip(); }

const markOf = event => event.target.closest?.('[data-tip]');
function keys(event) {
  const now = markOf(event);
  if (!now) return;
  if (event.key === 'Escape') { hideTip(); return; }
  const chart = now.closest('[data-chart]');
  const all = [...chart.querySelectorAll('[data-tip]')];
  const across = Number(chart.dataset.chart) || 0;
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across, Home: -Infinity, End: Infinity }[event.key];
  if (!step) return;
  const to = all.indexOf(now) + step;
  const next = Number.isFinite(to) ? all[to] : step < 0 ? all[0] : all.at(-1);
  event.preventDefault();
  if (!next || next === now) return;
  next.focus({ preventScroll: true });
  showTip(next);
}
/** Begins the tooltips; called once, when the plugin starts. */
export function startTips() {
  tip = null;
  for (const type of ['mouseover', 'focusin']) listenTo(type, event => { const el = markOf(event); if (el) showTip(el); });
  for (const type of ['mouseout', 'focusout']) listenTo(type, event => { if (markOf(event)) hideTip(); });
  listenTo('scroll', hideTip, true);
  listenTo('keydown', keys);
}
