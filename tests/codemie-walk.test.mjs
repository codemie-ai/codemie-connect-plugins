// Unsent messages in every order: two assistants, typing, “ask before every tool”, a model and a skill,
// sending, leaving, new chats, and answers that come as success, `offline` or `cancelled`. The page is
// walked as a graph: in each state that differs, each step that is possible there is taken once, and
// after every step the same few things must hold.
//
//   node --test tests/codemie-walk.test.mjs             a share of the steps, always the same one
//   WALK=all node --test tests/codemie-walk.test.mjs    all of them; takes ten minutes
import assert from 'node:assert/strict';
import test from 'node:test';
import { dispatch, S } from '../plugins/codemie/ui/kit.js';
import { boxOf, endAll, listed, open, sent, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';

const WHO = { L: { id: 'as-ledger', name: 'Ledger reader', model: 'deep', skill: 'sk-digest' }, T: { id: 'as-tides', name: 'Tide planner', model: 'plain', skill: 'sk-knots' } };
const otherOf = who => (who === 'L' ? 'T' : 'L');
const STARTER = 'What changed this week?';
const IS_ALL = process.env.WALK === 'all';
const REPLIES = ['ok', 'offline', 'cancelled'];

/** One walk through the page: what the user did in it, as the test remembers it by itself. */
async function begin(t, most) {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.click('toggle-panel');
  return { fake, frame, most, at: 'L', did: Object.fromEntries(Object.keys(most).filter(k => most[k] < Infinity).map(k => [k, 0])), held: [], checked: 0,
    /** By word: for whom it was typed, and whether “ask” was on in its box. By choice: for whom it was made. */
    words: new Map(), made: new Map() };
}
const units = () => [...S.chat.units.values(), ...S.chat.aside];
const wordsIn = text => String(text ?? '').match(/w\d+|What changed this week\?/g) ?? [];
const count = (list, x) => list.filter(y => y === x).length;
const isNewHere = w => ['L', 'T'].includes(w.at);
const boxText = w => boxOf(w.frame)?.value ?? '';
const isSending = w => w.frame.doc.querySelector('.go-slot .spin') !== null;
const asks = w => w.frame.doc.querySelectorAll('[data-act=policy]').some(b => b.dataset.id === 'ask' && b.getAttribute('aria-pressed') === 'true');

/** The steps: `can` they be taken now, and how. */
const STEPS = {
  // Also what comes next, while the message is on its way.
  write: { can: isNewHere, async go(w) {
    const word = `w${w.did.write}`;
    w.words.set(word, { who: w.at, ask: false });
    // The first one comes with a file, whose name is a word too.
    if (w.did.write === 1 && !isSending(w)) { w.fake.dropped.set('h-1', 'w9.txt'); w.words.set('w9', { who: w.at, ask: false }); await w.frame.dropFiles([{ file: 'h-1', name: 'w9.txt', size: 9 }]); }
    await w.frame.write(`${boxText(w)} ${word}`);
  } },
  // “Ask before every tool”, a model and a skill.
  choose: { can: w => isNewHere(w) && !isSending(w) && !asks(w), async go(w) {
    const { model, skill } = WHO[w.at];
    for (const x of ['ask', model, skill]) w.made.set(x, new Set([w.at]));
    await w.frame.click('policy', { id: 'ask' });
    await w.frame.click('open-picker', { kind: 'model' });
    await w.frame.click('pick-model', { id: model });
    await w.frame.click('open-picker', { kind: 'skill' });
    await w.frame.click('pick-skill', { id: skill });
    await w.frame.key('Escape');
  } },
  send: { can: w => isNewHere(w) && !isSending(w) && wordsIn(boxText(w)).length > 0, async go(w) {
    w.held.push(w.fake.hold('chat.send'));
    boxOf(w.frame).focus();
    await w.frame.key('Enter');
  } },
  pick: { can: w => isNewHere(w) && !isSending(w), async go(w) {
    const to = otherOf(w.at);
    // What is seen in the box goes along: it is the other one's from here on.
    for (const x of [...wordsIn(boxText(w)), ...filesHere(w)]) w.words.get(x).who = to;
    const p = S.chat.units.get(`new:${WHO[w.at].id}`).picks;
    for (const x of [p.model, ...p.skills.map(s => s.id), p.ask && 'ask']) if (x) w.made.get(x).add(to);
    await w.frame.write(`${boxText(w)} @`);
    await w.frame.click('pick-assistant', { id: WHO[to].id });
    w.at = to;
  } },
  starter: { can: () => true, async go(w) {
    // Of what was chosen for this assistant only “ask” goes along: nothing goes without it that the user wanted it for.
    const ask = units().some(u => u.assistant === 'as-tides' && u.picks.ask);
    w.words.set(STARTER, { who: 'T', ask });
    w.held.push(w.fake.hold('chat.send'));
    await w.frame.show('assistants', 'as-tides');
    await w.frame.click('starter');
    await settle();
    assert.deepEqual(sent(w.fake).at(-1), { assistant: 'as-tides', text: STARTER, files: [], ...(ask ? { ask: true } : {}) }, 'a starter goes with nothing else that was typed or chosen');
    w.at = 'T';
  } },
  ...Object.fromEntries(['L', 'T'].flatMap(who => [
    [`go${who}`, { can: w => w.at !== who, async go(w) { await w.frame.show('chat', `new/${WHO[who].id}`); w.at = who; } }],
    [`new${who}`, { can: () => true, async go(w) {
      const { id } = WHO[who];
      if (w.at === '-') { await w.frame.show('assistants', id); await w.frame.click('chat-with', { id }); } else dispatch('new-with', { dataset: { id } });
      await settle();
      w.at = who;
      assert.ok(!isSending(w), 'a new chat is a new one');
    } }],
  ])),
  leave: { can: w => w.at !== 'chat', async go(w) { await w.frame.show('chat', 'ch-1'); w.at = 'chat'; } },
  close: { can: w => w.at !== '-', async go(w) { await w.frame.show('assistants'); w.at = '-'; } },
  ...Object.fromEntries([0, 1, 2].flatMap(i => REPLIES.map(how => [`${how}${i}`, { can: w => w.held.length > i, async go(w) {
    if (how === 'ok') w.fake.heal('chat.send'); else w.fake.fail('chat.send', how);
    w.held.splice(i, 1)[0].release();
    await settle();
    w.fake.heal('chat.send');
    await endAll(w.fake);
    // Who stayed where they sent it is in the chat now.
    if (isNewHere(w) && S.chat.at.id) w.at = 'chat';
  } }]))),
};
const filesHere = w => w.frame.doc.querySelectorAll('.composer .files .file').flatMap(f => wordsIn(f.textContent));
/** The steps a walk may take now; `most` says how often. */
const possible = w => Object.keys(STEPS).filter(k => (w.did[k] ?? 0) < (w.most[k] ?? 0) && STEPS[k].can(w));

/** What must hold after each step. */
function check(w) {
  // Who asked for “ask” with these words in the box has it for them, whatever becomes of them.
  if (isNewHere(w) && asks(w)) for (const x of [...wordsIn(boxText(w)), ...filesHere(w)]) w.words.get(x).ask = true;
  for (const args of sent(w.fake).slice(w.checked)) {
    const who = args.assistant === 'as-ledger' ? 'L' : 'T';
    const files = (args.files ?? []).flatMap(id => wordsIn(w.fake.data.files.find(f => f.file === id)?.name));
    for (const x of [...wordsIn(args.text), ...files]) {
      assert.equal(w.words.get(x).who, who, `${x} went to the wrong assistant`);
      // A chat that has begun keeps it itself.
      if (w.words.get(x).ask) assert.ok(args.ask || w.fake.data.chats.find(c => c.id === args.chat)?.policy === 'ask', `${x} went without “ask”`);
    }
    for (const x of [args.model, ...(args.skills ?? []), args.ask && 'ask']) if (x) assert.ok(w.made.get(x)?.has(who), `${x} was chosen for the other one`);
  }
  w.checked = sent(w.fake).length;
  // Each word and file is in one box or in one chat of CodeMie's.
  const boxes = units().flatMap(u => [...wordsIn(u.draft.text), ...u.draft.files.flatMap(f => wordsIn(f.name))]);
  const chats = w.fake.data.chats.flatMap(c => c.turns.flatMap(x => [...wordsIn(x.user.text), ...x.user.files.flatMap(f => wordsIn(f.name))]));
  const starting = units().filter(u => u.draft.sending === STARTER && !u.draft.text.includes(STARTER)).map(() => STARTER);
  for (const x of w.words.keys()) assert.equal(count([...boxes, ...chats, ...starting], x), 1, `${x} is there ${count([...boxes, ...chats, ...starting], x)} times`);
}
/** What can still make a difference, as text: the words that aren't sent yet are named by their order,
 *  and a chat with nothing left in its box is like any other. */
function signature(w) {
  const left = units().filter(u => u.assistant || u.draft.text.trim() || u.draft.files.length);
  const text = JSON.stringify([w.at, w.did, w.held.length, S.chat.at.id ? '' : S.chat.at.assistant, S.chat.aside.length, S.chat.born?.assistant,
    left.map(({ assistant, draft: d, picks: p }) => [assistant, d.text.trim(), d.files.map(f => f.name), d.sending, p.model, p.skills.map(x => x.id), p.ask])]);
  const names = new Map();
  return text.replace(/w\d/g, x => { if (!names.has(x)) names.set(x, `${w.words.get(x).who}${w.words.get(x).ask ? '!' : ''}#${names.size}`); return names.get(x); });
}

/** Everything that waits is found on the page, and goes to its assistant. */
async function sendAll(w) {
  for (const h of w.held.splice(0)) h.release();
  await settle();
  await endAll(w.fake);
  for (const route of [...w.fake.data.chats.map(c => c.id), 'new/as-ledger', 'new/as-tides']) {
    await w.frame.show('chat', route);
    if (!boxText(w).trim()) continue;
    boxOf(w.frame).focus();
    await w.frame.key('Enter');
    await endAll(w.fake);
    check(w);
  }
  await w.frame.show('chat', 'ch-1');
  assert.doesNotMatch(words(listed(w.frame)), /Not sent/);
  const came = w.fake.data.chats.flatMap(c => c.turns.flatMap(x => [...wordsIn(x.user.text), ...x.user.files.flatMap(f => wordsIn(f.name))]));
  assert.deepEqual(came.sort(), [...w.words.keys()].sort(), 'all of it was sent, once');
}

/** Takes every step in every state that is different, as far as `most` allows: how often a walk takes it. */
async function walkAll(t, most, enough = 700) {
  /** By state: the way to it, the steps not taken there yet, and where the others led. */
  const states = new Map();
  /** From a state where all is done, the known steps to the nearest one where something isn't. */
  const onward = from => {
    const ways = new Map([[from, []]]);
    for (const [state, way] of ways) {
      if (states.get(state).open.length) return way;
      if (way.length < 3) for (const [k, to] of states.get(state).led) if (!ways.has(to)) ways.set(to, [...way, k]);
    }
    return null;
  };
  const ends = new Set();
  let steps = 0;
  let walks = 0;
  /** What went wrong, with the way to it. */
  const wrong = [];
  // No tests of their own: the runner would keep the page of each until the last one is done.
  const walk = async path => {
    const last = [];
    try { await onePage({ after: fn => last.push(fn) }, path); } catch (e) { wrong.push(e.message); }
    for (const fn of last) try { await fn(); } catch (e) { wrong.push(`${path.join(' → ')} …: ${e.message}`); }
  };
  async function onePage(own, path) {
    const w = await begin(own, most);
    const way = [];
    const said = async fn => { try { await fn(); } catch (e) { e.message = `${way.join(' → ')}: ${e.message}`; throw e; } };
    const take = async k => { way.push(k); steps += 1; if (k in w.did) w.did[k] += 1; await said(async () => { await STEPS[k].go(w); check(w); }); };
    const look = () => { const now = signature(w); if (!states.has(now)) states.set(now, { path: [...way], open: possible(w), led: new Map() }); return now; };
    walks += 1;
    for (const k of path) await take(k);
    // Not for ever: a page grows with every step.
    for (let now = look(), next; way.length < 60 && (next = onward(now)); ) {
      for (const k of next) { await take(k); now = look(); }
      const step = states.get(now).open.shift();
      if (!step) continue;
      await take(step);
      states.get(now).led.set(step, now = look());
    }
    const end = signature(w);
    if (ends.has(end)) { for (const h of w.held) h.release(); await settle(); return; }
    ends.add(end);
    way.push('send all');
    await said(() => sendAll(w));
  }
  await walk([]);
  for (;;) {
    const open = [...states.values()].filter(s => s.open.length);
    if (!open.length || (steps >= enough && !IS_ALL)) break;
    // From all over the graph, so that a share of the steps is a fair one.
    await walk(open[(walks * 37) % open.length].path);
  }
  t.diagnostic(`${states.size} states, ${steps} steps in ${walks} walks`);
  assert.equal(wrong.length, 0, `${wrong.length} walks went wrong, such as\n${wrong.slice(0, 5).join('\n')}`);
}
/** Steps that a walk may take as often as it likes. */
const often = (...steps) => Object.fromEntries(steps.map(k => [k, Infinity]));
const ALL = IS_ALL ? often('goL', 'goT', 'newL', 'newT', 'leave', ...REPLIES.flatMap(how => [`${how}0`, `${how}1`])) : {};
const HOLDS = 'no message goes to an assistant with another one’s choices, “ask” stays, and no word or file is gone or doubled';
// The first one is small enough to be taken whole each time.
test(`two messages to one assistant, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('newL', 'ok0', 'ok1', 'offline0', 'offline1'), write: 2, send: 2, choose: 1 }, Infinity));
test(`two assistants, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'ok0', 'offline0', 'offline1'), ...ALL, write: 2, send: 2, choose: 1 }));
test(`another assistant chosen in the box, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'ok0', 'cancelled0'), ...ALL, write: 2, send: 1, choose: 1, pick: 1 }));
test(`a starter and the page closed in between, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'close', 'ok0', 'offline0', 'offline1'), ...ALL, write: 1, send: 1, choose: 1, starter: 1 }));
