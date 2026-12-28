// What a browser does with pictures, for the pages under test: what is on screen (IntersectionObserver),
// <img> outside the page, and a canvas. A test says what is in a picture and what is in sight.
//
//   const data = frame.pictures.make('buoy', { w: 40, h: 40 });   // the address of a picture
//   frame.pictures.make('huge', { w: 9000, h: 9000 });            // `type`, `ink` (0 to 255), `light`, `isBroken`, `isShut`
//   frame.pictures.sight(el => el.dataset.icon === 'as-1');       // what is on screen from now on
//   frame.pictures.loaded, frame.pictures.drawn                   // the addresses loaded; what was drawn on a canvas

export function fakePictures(doc) {
  const known = new Map();
  const watches = new Set();
  let isIn = () => true;
  const pictures = {
    loaded: [], drawn: [],
    make(name, { type = 'image/png', w = 64, h = 64, ink = 255, light = 90, isBroken = false, isShut = false } = {}) {
      const data = `data:${type};base64,${btoa(name)}`;
      known.set(data, { name, w, h, ink, light, isBroken, isShut });
      return data;
    },
    sight(fn) { isIn = fn; for (const w of watches) w.tell([...w.all.keys()]); },
  };
  class IntersectionObserver {
    constructor(fn) { this.fn = fn; this.all = new Map(); watches.add(this); }
    observe(el) { if (this.all.has(el)) return; this.all.set(el, null); this.tell([el]); }
    unobserve(el) { this.all.delete(el); }
    disconnect() { this.all.clear(); }
    /** As a browser: a little later, and only what has changed. */
    tell(els) {
      queueMicrotask(() => {
        const news = els.filter(el => this.all.has(el)).map(target => ({ target, isIntersecting: target.isConnected && isIn(target) })).filter(x => this.all.get(x.target) !== x.isIntersecting);
        for (const x of news) this.all.set(x.target, x.isIntersecting);
        if (news.length) this.fn(news);
      });
    }
  }
  class Image {
    set src(data) {
      pictures.loaded.push(data);
      const p = known.get(data);
      queueMicrotask(() => {
        if (!p || p.isBroken) { this.onerror(new Error('broken')); return; }
        Object.assign(this, { naturalWidth: p.w, naturalHeight: p.h, picture: p });
        this.onload();
      });
    }
  }
  const { createElement } = doc;
  doc.createElement = tag => {
    if (tag !== 'canvas') return createElement(tag);
    const canvas = { width: 0, height: 0 };
    let on = null;
    const said = {};
    canvas.getContext = () => Object.assign(said, {
      drawImage: (img, x, y, w, h) => { on = img.picture; pictures.drawn.push({ name: on.name, x, y, w, h, side: canvas.width }); },
      getImageData: (x, y, w, h) => {
        // A picture that a browser won't let anybody read.
        if (on.isShut) throw new Error('SecurityError');
        return { data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? on.ink : on.light)) };
      },
      fillRect: () => { pictures.drawn.at(-1).ground = said.fillStyle; pictures.drawn.at(-1).under = said.globalCompositeOperation; },
    });
    canvas.toDataURL = type => `data:${type};base64,${btoa(`small ${on.name}`)}`;
    return canvas;
  };
  Object.assign(globalThis, { IntersectionObserver, Image });
  return pictures;
}
/** A style sheet, as `ctx.ui.style` gives one: its rules in their order. */
export function fakeSheet() {
  const cssRules = [];
  return { cssRules, insertRule: (rule, n = 0) => { cssRules.splice(n, 0, rule); return n; }, deleteRule: n => { cssRules.splice(n, 1); } };
}
