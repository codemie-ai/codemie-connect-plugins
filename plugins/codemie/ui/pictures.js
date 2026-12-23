// The icons of assistants. A square shows its letters (`face()` in parts.js) until Connect has given the
// picture; then one rule of a style sheet puts it on every square of that assistant, also on those that
// are drawn later, and no page is drawn for it. Only what stands on screen is asked for. What Connect
// gives is somebody else's file: it goes into an <img> that is never part of the page, and what is kept is
// a small PNG of it.
import { call, isId, listenTo, onAnswer, onDrawn, rules, S } from './kit.js';

/** Twice the largest square (`.face.l`), for a sharp screen. */
const SIDE = 104;
/** So many pixels on a side at the most, as Connect has it: a small file can hold a huge picture. */
const LARGEST = 4096;
export const isTooLarge = (w, h) => !(w > 0 && h > 0 && w <= LARGEST && h <= LARGEST);
/** “No picture” is every failure too, so it is asked again, after so many ms at the earliest. */
const AGAIN = 30 * 60_000;
/** Ms until something is asked for again that Connect had no answer to. */
const PAUSE = 1000;
/** So many are kept; the oldest that isn't in sight goes first, and is asked for again when it is seen again. */
const KEPT = 400;
const PICTURE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;

let css = null;
let look = null;
/** Of the account that is signed in: `has`, the assistants an answer said `icon: true` of, whatever
 *  another answer says; `asked`, when each was asked for (Infinity: its picture is there); `shown`, whose
 *  the rules of the style sheet are, in their order. */
const icons = () => S.icons ??= (css.clear(), { has: new Set(), asked: new Map(), shown: [] });

const list = v => (Array.isArray(v) ? v : []);
/** Hears every answer: wherever one names an assistant, it says whether there is an icon. */
function learn(answer) {
  for (const a of [answer, ...list(answer?.items).flatMap(x => [x, x?.assistant]), ...list(answer?.helpers), ...list(answer?.assistants)]) {
    if (a?.icon === true && isId(a.id)) icons().has.add(a.id);
  }
}
/** Connect gives no picture while the page isn't on screen or nobody is signed in: that says nothing about it. */
export const isNotNow = fault => ['permission', 'signed_out', 'expired'].includes(fault.code);
const waits = id => icons().has.has(id) && !(icons().asked.get(id) + AGAIN > Date.now());

async function ask(id) {
  const s = icons();
  s.asked.set(id, Date.now());
  let png = null;
  try {
    const { data } = await call('assistants.icon', { assistant: id }) ?? {};
    if (PICTURE.test(data)) png = await small(data);
  } catch (fault) {
    if (isNotNow(fault)) { s.asked.delete(id); throw fault; }
    // The letters stay.
  }
  // Another account signed in meanwhile.
  if (!png || S.icons !== s) return;
  s.asked.set(id, Infinity);
  s.shown.push(id);
  css.add(`.cmx .face[data-icon="${id}"]{background:url("${png}") center/cover;color:transparent}`);
  const old = s.shown.length > KEPT ? s.shown.findIndex(x => x !== id && !look.sees(x)) : -1;
  if (old >= 0) { s.asked.delete(s.shown.splice(old, 1)[0]); css.drop(old); }
}

/** The picture in `data`, loaded; it is never put into the page. */
export const load = data => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('not a picture'));
  img.src = data;
});
/** A PNG of it that fills a square, on a ground it can be seen on; null when nothing can be seen. */
async function small(data) {
  const img = await load(data);
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  if (isTooLarge(w, h)) return null;
  const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const k = Math.max(SIDE / w, SIDE / h);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(img, (SIDE - w * k) / 2, (SIDE - h * k) / 2, w * k, h * k);
  const { data: px } = pen.getImageData(0, 0, SIDE, SIDE);
  let ink = 0;
  let light = 0;
  for (let i = 0; i < px.length; i += 4) {
    ink += px[i + 3];
    light += px[i + 3] * (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]);
  }
  if (!ink) return null;
  // Under what is clear: white, or dark for a white drawing.
  pen.globalCompositeOperation = 'destination-over';
  pen.fillStyle = light / ink > 200 ? '#2a2c31' : '#fff';
  pen.fillRect(0, 0, SIDE, SIDE);
  return canvas.toDataURL('image/png');
}

/**
 * Asks for what is on screen, `most` at once: `ask(key)` for the elements that `selector` finds.
 *   key(el)      what the element stands for now; Connect draws by position, so that can change
 *   waits(key)   it is still to be asked for
 *   ask(key)     fails with Connect's “not now” (`isNotNow`). Then it waits for a later drawing: asked again at once,
 *                Connect would say the same, over and over
 * Gives what has to be called after each drawing; its `sees(key)` says whether that is in sight.
 */
export function onSight({ selector, key, waits: isWaiting, ask: run, most }) {
  const inSight = new Set();
  /** The elements `watch` looks at. */
  const known = new WeakSet();
  let watch = null;
  const asking = new Set();
  /** When there was no answer, by key. */
  const refused = new Map();
  const next = () => [...inSight].map(el => (el.isConnected ? key(el) : null))
    .find(k => k !== null && !asking.has(k) && isWaiting(k) && !(refused.get(k) + PAUSE > Date.now()));
  const go = async k => {
    asking.add(k);
    try {
      await run(k);
    } catch (fault) {
      refused.set(k, Date.now());
      if (!isNotNow(fault)) throw fault;
    } finally {
      asking.delete(k);
      fill();
    }
  };
  const fill = () => { for (let k = next(); k !== undefined && asking.size < most && !document.hidden; k = next()) go(k); };
  const seen = entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) inSight.add(target); else inSight.delete(target);
      if (!target.isConnected) { watch.unobserve(target); known.delete(target); }
    }
    fill();
  };
  listenTo('visibilitychange', fill);
  const look = () => {
    for (const el of document.querySelectorAll(selector)) {
      if (!known.has(el)) { watch ??= new IntersectionObserver(seen); known.add(el); watch.observe(el); }
    }
    fill();
  };
  return Object.assign(look, { sees: k => [...inSight].some(el => el.isConnected && key(el) === k) });
}

/** Begins; once, at the start. */
export function startPictures() {
  css = rules();
  onAnswer(learn);
  look = onSight({ selector: '.face[data-icon]', key: el => el.dataset.icon, waits, ask, most: 4 });
  onDrawn(() => { if (icons().has.size) look(); });
}
