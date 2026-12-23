// An answer on its way. Connect reads it from CodeMie and keeps its state; here it is asked for what
// is new (`chat.next`, which waits up to 25 s for that) and put into the page's own copy. There is
// one loop for a stream, whoever asks for it, and it ends with the answer or when nobody looks.
import { call } from './kit.js';

export const isEnded = state => ['done', 'stopped', 'error'].includes(state);
/** What is known of an answer before its first word. */
export const unheard = () => ({ version: 0, epoch: 0, text: '', steps: [], state: 'running', error: null, turn: null });

/** Puts what `chat.next` gave into `live`; `whole`: it was asked for all of it (`after: 0`). False
 *  when the text begins behind the end of what is here: only the whole answer helps then. Positions
 *  count UTF-16 units, as a string's own do. */
export function take(live, news, whole = false) {
  const text = whole ? '' : live.text;
  if (news.from > text.length) return false;
  if (whole || news.steps.length) {
    const steps = whole ? [] : [...live.steps];
    const places = new Map(steps.map((s, i) => [s.id, i]));
    for (const s of news.steps) {
      if (!places.has(s.id)) places.set(s.id, steps.length);
      steps[places.get(s.id)] = s;
    }
    live.steps = steps;
  }
  const { version, epoch, state, error, turn } = news;
  return Object.assign(live, { version, epoch, state, error, turn, text: text.slice(0, news.from) + news.text }) === live;
}

/** After these another try is no use by itself: the user has to do something. */
const FINAL = new Set(['signed_out', 'expired', 'permission', 'unavailable', 'bad']);
/** How long a try waits after so many failures in a row, and after an answer without news. */
const RETRY = [1_000, 2_000, 4_000, 8_000, 15_000];
const QUIET = 1_000;

/** The loops, by stream: `{live, to, wake}`; `to` is null once nobody looks. */
const loops = new Map();

/**
 * Follows a stream and gives its `live` copy, which changes in place. `to` hears of it:
 *   changed(live)    there is something new
 *   ended(live)      the answer has ended; the loop is over
 *   lost()           Connect doesn't keep this stream any more; the loop is over
 *   trouble(fault)   it couldn't be asked and is tried again, or, with `final`, isn't; null: again fine
 * Asked for a stream that is followed already, it goes on with that loop.
 */
export function follow(stream, to) {
  let loop = loops.get(stream);
  if (loop) {
    loop.to = to;
    loop.wake?.();
  } else {
    loop = { live: unheard(), to, wake: null };
    loops.set(stream, loop);
    run(stream, loop);
  }
  return loop.live;
}
/** Nobody looks at it now: the question on its way may still be answered, and no other follows. */
export function unfollow(stream) {
  const loop = loops.get(stream);
  if (!loop) return;
  loop.to = null;
  loop.wake?.();
}

/** Ends every loop: the plugin stops, or begins anew. */
export function unfollowAll() {
  for (const stream of loops.keys()) unfollow(stream);
  loops.clear();
}

async function run(stream, loop) {
  const { live } = loop;
  let failures = 0;
  let whole = true;
  while (loop.to) {
    const ask = whole ? { after: 0, epoch: 0, length: 0 } : { after: live.version, epoch: live.epoch, length: live.text.length };
    let news = null;
    let fault = null;
    try { news = await call('chat.next', { stream, ...ask }); } catch (e) { fault = e; }
    if (!loop.to) break;
    if (fault) {
      const final = FINAL.has(fault.code);
      if (fault.code === 'not_found' || final) { loops.delete(stream); if (final) loop.to.trouble(fault, true); else loop.to.lost(); return; }
      failures += 1;
      loop.to.trouble(fault, false);
      await nap(loop, RETRY[Math.min(failures, RETRY.length) - 1]);
      continue;
    }
    if (failures) { failures = 0; loop.to.trouble(null, false); }
    const isNew = whole || news.version !== live.version || news.epoch !== live.epoch;
    const fits = take(live, news, whole);
    if (!fits) {
      // The whole of it always fits; should it not, the next try waits.
      if (whole) await nap(loop, QUIET);
      whole = true;
      continue;
    }
    whole = false;
    if (isEnded(live.state)) { loops.delete(stream); loop.to.ended(live); return; }
    if (isNew) loop.to.changed(live); else await nap(loop, QUIET);
  }
  if (loops.get(stream) === loop) loops.delete(stream);
}
/** Waits, or until somebody wakes it. */
const nap = (loop, ms) => new Promise(done => {
  const end = () => { clearTimeout(timer); loop.wake = null; done(); };
  const timer = setTimeout(end, ms);
  loop.wake = end;
});
