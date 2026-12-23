// Unsent messages in every order: two assistants, typing, “ask before every tool”, a model and a skill,
// sending, leaving, new chats, and answers that come as success, `offline` or `cancelled`. The page is
// walked as a graph: in each state that differs, each step that is possible there is taken once, and
// after every step the same few things must hold. The last walks go on in a chat that has begun: what it asks
// is set, for one assistant or both, while messages and older readings of the chat are on their way. Others go
// on while the page can't read what CodeMie has: a message may be there, though the page heard that it failed.
//
//   node --test tests/codemie-walk.test.mjs             a small share of the steps, always the same one
//   CI=1 node --test tests/codemie-walk.test.mjs        a larger one, as in every check on a server
//   WALK=all node --test tests/codemie-walk.test.mjs    all of them; takes hours
import assert from 'node:assert/strict';
import test from 'node:test';
import { main } from '../plugins/codemie/ui/chat-state.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { dispatch, S } from '../plugins/codemie/ui/kit.js';
import { boxOf, endAll, hint, listed, open, sent, words } from './helpers/chat-page.mjs';
import { unitOf } from '../plugins/codemie/ui/unsent.js';
import { settle } from './helpers/fake-frame.mjs';

const WHO = { L: { id: 'as-ledger', name: 'Ledger reader', model: 'deep', skill: 'sk-digest' }, T: { id: 'as-tides', name: 'Tide planner', model: 'plain', skill: 'sk-knots' } };
const otherOf = who => (who === 'L' ? 'T' : 'L');
const STARTER = 'What changed this week?';
const IS_ALL = process.env.WALK === 'all';
/** So much of each walk's steps. */
const SHARE = process.env.CI ? 1 : 0.2;
const REPLIES = ['ok', 'offline', 'cancelled'];
/** `lost`: CodeMie has the message, and the page hears that this took too long. */
const ANSWERS = [...REPLIES, 'lost'];
/** How much Tide planner asks can't be changed. */
const fixed = policy => f => Object.assign(f.data.assistants[1], { policy, policyLocked: true });
/** What stands under the box then, in a chat that asks before every tool. */
const LESS = /Tools of Tide planner (run without asking|ask before changes only), and that can’t be changed here/;

/** One walk through the page: what the user did in it, as the test remembers it by itself. */
async function begin(t, most, before) {
  const { fake, frame } = await open(t, 'new/as-ledger', { before });
  await frame.click('toggle-panel');
  const { call } = fake;
  const w = { fake, frame, most, at: 'L', did: Object.fromEntries(Object.keys(most).filter(k => most[k] < Infinity).map(k => [k, 0])), held: [], checked: 0,
    /** By word: for whom it was typed, and whether “ask” was on in its box. By choice: for whom it was made. */
    words: new Map(), made: new Map(), isLost: false,
    /** The words of a chat that was deleted while its message, `last`, was on its way. */
    flying: [], last: null,
    /** While `isBlind`, what the page reads of chats waits in `reads`; `cuts`, what it couldn't read last: the list, or
     *  the chat. `unsure`: the words that CodeMie has, though the page heard that it failed. */
    isBlind: false, reads: [], cuts: new Set(), unsure: new Set(), direct: call };
  fake.call = async (op, args) => {
    const got = await call(op, args);
    if (op === 'chat.send' && w.isLost) throw Object.assign(new Error('CodeMie takes too long'), { code: w.unsure.size % 2 ? 'offline' : 'slow' });
    if (!['chat.list', 'chat.get'].includes(op)) return got;
    const what = op === 'chat.get' && args.chat === w.chat ? 'chat' : 'list';
    if (w.isBlind && await new Promise(go => { w.reads.push(go); })) { w.cuts.add(what); throw Object.assign(new Error('No way to CodeMie'), { code: 'offline' }); }
    if (what === 'chat' || op === 'chat.list') w.cuts.delete(what);
    return got;
  };
  return w;
}
/** The same in a chat that has begun, with “ask” or without a policy of its own; the other assistant has answered
 *  there too. */
const begun = (ask, before) => async (t, most) => {
  const w = await begin(t, most, before);
  w.made.set('ask', new Set(['L', 'T']));
  if (ask) await w.frame.click('policy', { id: 'ask' });
  // An older reading of the chat, held back once it is read; and CodeMie's reply to a message it has.
  const { call } = w.fake;
  w.fake.call = async (op, args) => {
    const got = await call(op, args);
    if (op === 'chat.get' && w.slow) { w.slow = false; await new Promise(go => { w.late = go; }); }
    if (op === 'chat.send' && w.isSlow) { w.isSlow = false; await new Promise(go => { w.reply = go; }); }
    return got;
  };
  w.read = () => w.direct('chat.get', { chat: w.chat });
  for (const [word, who] of [['w9', 'L'], ['w8', 'T']]) {
    w.words.set(word, { who, ask });
    if (who === 'T') await STEPS.to.go(w);
    await w.frame.write(word);
    await press(w);
    await endAll(w.fake);
    Object.assign(w, { at: 'begun', chat: S.chat.at.id });
  }
  await check(w);
  return w;
};
const units = () => [...S.chat.units.values(), ...S.chat.aside];
const wordsIn = text => String(text ?? '').match(/w\d+|What changed this week\?/g) ?? [];
const count = (list, x) => list.filter(y => y === x).length;
const isNewHere = w => ['L', 'T'].includes(w.at);
const isBegun = w => w.at === 'begun';
const begunOf = w => w.fake.data.chats.find(c => c.id === w.chat);
/** Who answers what is in the box, as it says itself. */
const namedAt = w => Object.keys(WHO).find(k => boxOf(w.frame).getAttribute('aria-label') === `Message to ${WHO[k].name}`);
const isIn = (w, who) => S.chat.one.assistants.some(a => a.id === WHO[who].id);
const policyOf = (w, who, id) => w.frame.doc.querySelector(`[data-act=policy][data-id=${id}][data-assistant=${WHO[who].id}]`);
/** What the chat asks for one of its assistants is set. */
const setting = (who, id) => ({ can: w => isBegun(w) && policyOf(w, who, id)?.getAttribute('aria-pressed') === 'false', async go(w) {
  await w.frame.click('policy', { id, assistant: WHO[who].id });
  await settle();
  assert.equal(policyOf(w, who, id).getAttribute('aria-pressed'), 'true');
  if (id === 'ask') assert.equal(begunOf(w).policy, 'ask');
} });
const boxText = w => boxOf(w.frame)?.value ?? '';
const isSending = w => w.frame.doc.querySelector('.go-slot .stop') !== null;
/** The page looks for the message in the box; and CodeMie has it, so that who changes it or sends it again has it twice. */
const isLooking = w => /Looking for it…/.test(hint(w.frame));
const isDouble = w => [...wordsIn(boxText(w)), ...filesHere(w)].some(x => w.unsure.has(x));
const asks = w => LESS.test(hint(w.frame)) || w.frame.doc.querySelectorAll('[data-act=policy]').some(b => b.dataset.id === 'ask' && b.getAttribute('aria-pressed') === 'true');
/** Something is sent by `go`. In a chat that asks before every tool, one who asks less is named under the box
 *  before anything goes there; and nobody else ever is. */
async function judge(w, go) {
  const said = hint(w.frame);
  // The line is about who is named in the box. “Answer again” goes to who answered last: when that is somebody
  // else, nothing under the box is about them.
  const { id, name } = WHO[namedAt(w)];
  const all = sent(w.fake).length;
  await go();
  const args = sent(w.fake)[all];
  if (!args) return;
  const isAsked = args.ask || w.fake.data.chats.find(c => c.id === args.chat)?.policy === 'ask';
  assert.equal(LESS.test(said), !!isAsked && w.fake.data.assistants.find(a => a.id === id).policyLocked, `with ${name} in the box a message to ${args.assistant} went with “${said}” under it`);
  if (args.turn === undefined) assert.equal(args.assistant, id);
}
/** Return in the box. */
const press = w => judge(w, async () => { boxOf(w.frame).focus(); await w.frame.key('Enter'); });

/** The steps: `can` they be taken now, and how. */
const STEPS = {
  // Also what comes next, while the message is on its way.
  write: { can: w => (isNewHere(w) || isBegun(w)) && !isDouble(w), async go(w) {
    const word = `w${w.did.write}`;
    w.words.set(word, { who: isBegun(w) ? namedAt(w) : w.at, ask: false });
    // The first one comes with a file, whose name is a word too.
    if (w.did.write === 1 && !isSending(w) && !w.chat) { w.fake.dropped.set('h-1', 'w9.txt'); w.words.set('w9', { who: w.at, ask: false }); await w.frame.dropFiles([{ file: 'h-1', name: 'w9.txt', size: 9 }]); }
    await w.frame.write(`${boxText(w)} ${word}`);
  } },
  // “Ask before every tool”, a model and a skill.
  choose: { can: w => isNewHere(w) && !isSending(w) && !asks(w) && !!policyOf(w, w.at, 'ask'), async go(w) {
    const { model, skill } = WHO[w.at];
    for (const x of ['ask', model, skill]) w.made.set(x, new Set([w.at]));
    await w.frame.click('policy', { id: 'ask' });
    await w.frame.click('open-picker', { kind: 'model' });
    await w.frame.click('pick-model', { id: model });
    await w.frame.click('open-picker', { kind: 'skill' });
    await w.frame.click('pick-skill', { id: skill });
    await w.frame.key('Escape');
  } },
  send: { can: w => (isNewHere(w) || isBegun(w)) && !isSending(w) && !isLooking(w) && !isDouble(w) && wordsIn(boxText(w)).length > 0, async go(w) {
    if (isBegun(w)) aim(w);
    w.held.push(w.fake.hold('chat.send'));
    if (isBegun(w)) w.last = w.held.at(-1);
    await press(w);
  } },
  pick: { can: w => isNewHere(w) && !isSending(w) && !isDouble(w), async go(w) {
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
  // The same on the page of the new chat: what is chosen there goes with it, and what stands in the box doesn't.
  say: { can: w => isNewHere(w) && !isSending(w) && !!w.frame.doc.querySelector('[data-act=say]'), async go(w) {
    w.words.set(STARTER, { who: w.at, ask: asks(w) });
    w.held.push(w.fake.hold('chat.send'));
    await w.frame.click('say');
    assert.equal(sent(w.fake).at(-1).text, STARTER);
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
  // In a chat that has begun: the other one is to answer this message; the last answer once more.
  to: { can: w => isBegun(w) && !isSending(w), async go(w) {
    const to = otherOf(namedAt(w));
    await w.frame.write(`${boxText(w)} @`);
    await w.frame.click('pick-assistant', { id: WHO[to].id });
    assert.equal(namedAt(w), to);
  } },
  // It waits while the chat is read after a failure.
  again: { can: w => isBegun(w) && !isSending(w) && !w.reads.length && !isDouble(w) && !!w.frame.find('answer-again'), async go(w) {
    w.held.push(w.last = w.fake.hold('chat.send'));
    await judge(w, () => w.frame.click('answer-again'));
    assert.equal(sent(w.fake).at(-1).turn, begunOf(w).turns.length - 1);
  } },
  // The other one is the first that CodeMie names from now on.
  swap: { can: w => isBegun(w) && !w.held.length, async go(w) {
    const c = begunOf(w);
    const { id, name } = WHO[c.assistant.id === 'as-ledger' ? 'T' : 'L'];
    c.assistant = { id, name };
    await w.frame.show('chat', 'ch-1');
    await w.frame.show('chat', w.chat);
  } },
  back: { can: w => !!w.chat && !!begunOf(w) && !isBegun(w), async go(w) { await w.frame.show('chat', w.chat); w.at = 'begun'; } },
  // What the chat asks, set for one of them; and CodeMie doesn't take it.
  askL: setting('L', 'ask'), askT: setting('T', 'ask'), lessL: setting('L', 'smart'), lessT: setting('T', 'smart'),
  fails: { can: w => STEPS.askL.can(w), async go(w) { w.fake.fail('chat.policy', 'offline'); await w.frame.click('policy', { id: 'ask', assistant: 'as-ledger' }); w.fake.heal('chat.policy'); assert.ok(STEPS.askL.can(w)); } },
  // The chat is opened again, and what is read of it then comes late.
  reopen: { can: w => isBegun(w) && !w.held.length && !w.late, async go(w) {
    await w.frame.show('chat', 'ch-1');
    w.slow = true;
    await w.frame.show('chat', w.chat);
  } },
  arrive: { can: w => !!w.late, async go(w) { w.late(); w.late = null; await settle(); } },
  // While what the page reads of chats takes long: the first of it comes; all comes, from now on at once; or it fails.
  first: { can: w => w.reads.length > 0, async go(w) { w.reads.shift()(false); await settle(); } },
  see: { can: w => w.reads.length > 0, async go(w) { await seeAll(w); } },
  cut: { can: w => w.reads.length > 0, async go(w) { await seeAll(w, true); } },
  // The window is seen again, for one.
  read: { can: w => w.at !== '-', async go(w) { refreshChats(); await settle(); } },
  // CodeMie has the message, and its reply takes longer than its answer or another reading of the chat.
  has: { can: w => isBegun(w) && w.held.length === 1 && !w.reply, async go(w) { w.isSlow = true; w.held.shift().release(); await settle(); } },
  over: { can: w => !!w.reply, async go(w) { await endAll(w.fake); } },
  reply: { can: w => !!w.reply, async go(w) { w.reply(); w.reply = null; await settle(); await endAll(w.fake); } },
  // With nothing in the box, or something on its way, a message or “Answer again”: else the words in the box go
  // with their chat.
  drop: { can: w => isBegun(w) && !w.reply && !isDouble(w) && (!!S.chat.units.get(w.chat).draft.sending || !boxText(w).trim()), async go(w) {
    for (const x of begunOf(w).turns.flatMap(y => wordsIn(y.user.text))) w.words.delete(x);
    // Until CodeMie has said no to them they are nowhere.
    const { sending } = S.chat.units.get(w.chat).draft;
    w.flying = [...wordsIn(boxText(w)), ...wordsIn(sending?.text)];
    // Then they come back in one box: to who the message was for, and beside an “Answer again” to who the box
    // names; the box says so.
    const to = sending?.text ? (sending.assistant.id === 'as-tides' ? 'T' : 'L') : namedAt(w);
    for (const x of w.flying) w.words.get(x).who = to;
    await w.frame.click('head-menu');
    await w.frame.click('delete-chat');
    await settle();
    w.at = main()?.id === 'as-tides' ? 'T' : 'L';
  } },
  leave: { can: w => w.at !== 'chat', async go(w) { await w.frame.show('chat', 'ch-1'); w.at = 'chat'; } },
  close: { can: w => w.at !== '-', async go(w) { await w.frame.show('assistants'); w.at = '-'; } },
  ...Object.fromEntries([0, 1, 2].flatMap(i => ANSWERS.map(how => [`${how}${i}`, { can: w => w.held.length > i, async go(w) {
    w.isLost = how === 'lost';
    if (['ok', 'lost'].includes(how)) w.fake.heal('chat.send'); else w.fake.fail('chat.send', how);
    const had = inChats(w);
    const [answer] = w.held.splice(i, 1);
    answer.release();
    await settle();
    if (w.isLost) for (const x of inChats(w)) if (!had.includes(x)) w.unsure.add(x);
    if (answer === w.last) w.flying = [];
    w.isLost = false;
    w.fake.heal('chat.send');
    await endAll(w.fake);
  } }]))),
};
async function seeAll(w, isCut = false) {
  w.isBlind = false;
  while (w.reads.length) { for (const go of w.reads.splice(0)) go(isCut); await settle(); }
}
const filesHere = w => w.frame.doc.querySelectorAll('.composer .files .file').flatMap(f => wordsIn(f.textContent));
/** What is in the box goes to who it names. */
const aim = w => { for (const x of wordsIn(boxText(w))) w.words.get(x).who = namedAt(w); };
/** The steps a walk may take now; `most` says how often. */
const possible = w => Object.keys(STEPS).filter(k => (w.did[k] ?? 0) < (w.most[k] ?? 0) && STEPS[k].can(w));

/** The words and files that CodeMie has. */
const inChats = w => w.fake.data.chats.flatMap(c => c.turns.flatMap(x => [...wordsIn(x.user.text), ...x.user.files.flatMap(f => wordsIn(f.name))]));
/** Whether the page can know by now that CodeMie has what is in this unit: it has read the list, or the chat. */
function isKnown(w, unit) {
  if (w.isBlind || w.reads.length) return false;
  return unit === S.chat.units.get(w.chat) ? isBegun(w) && !w.cuts.has('chat') : w.at !== '-' && !w.cuts.has('list');
}
/** A message that failed in a way that leaves open whether CodeMie has it. */
async function checkDoubt(w) {
  for (const u of units()) {
    const twice = [...wordsIn(u.draft.text), ...u.draft.files.flatMap(f => wordsIn(f.name))].filter(x => w.unsure.has(x));
    if (isKnown(w, u)) assert.deepEqual(twice, [], 'CodeMie has it, and the page can know that');
  }
  if (!isNewHere(w) && !isBegun(w)) return;
  if (isDouble(w)) {
    assert.match(hint(w.frame), /^It isn’t known whether CodeMie has your message/);
    assert.doesNotMatch(hint(w.frame), /show it/, 'nobody has seen that it isn’t there');
  }
  if (!isLooking(w)) return;
  const all = sent(w.fake).length;
  boxOf(w.frame).focus();
  await w.frame.key('Enter');
  assert.equal(sent(w.fake).length, all, 'it is sent once more while it is looked for');
}

/** What must hold after each step. */
async function check(w) {
  // Who stayed where they sent a message is in its chat, once the page knows that.
  if (isNewHere(w) && S.chat.at.id) w.at = 'chat';
  await checkDoubt(w);
  // Who asked for “ask” with these words in the box has it for them, whatever becomes of them.
  if (isNewHere(w) && asks(w)) for (const x of [...wordsIn(boxText(w)), ...filesHere(w)]) w.words.get(x).ask = true;
  if (isBegun(w) && begunOf(w).policy === 'ask') for (const x of wordsIn(boxText(w))) w.words.get(x).ask = true;
  // The page has no other opinion than Connect about what this chat asks.
  if (isBegun(w)) {
    const { asks: isAsked, assistants } = await w.read();
    const ruleOf = list => S.chat.one.assistants.map(({ id }) => { const { policy, policyLocked } = list.find(a => a.id === id); return [id, policy, policyLocked]; });
    assert.deepEqual([S.chat.one.asks, ruleOf(S.chat.one.assistants)], [isAsked, ruleOf(assistants)], 'the page shows another setting than the chat has');
  }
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
  // Each word and file is in one box, on its way or in one chat of CodeMie's.
  const onWay = u => (w.reply ? [] : [u.draft.sending].filter(Boolean));
  const boxes = units().flatMap(u => [u.draft, ...onWay(u)].flatMap(x => [...wordsIn(x.text), ...x.files.flatMap(f => wordsIn(f.name))]));
  // Until it is known that CodeMie has it, its copy is in one box.
  const all = [...boxes, ...inChats(w).filter(x => !(w.unsure.has(x) && boxes.includes(x))), ...w.flying];
  for (const x of w.words.keys()) assert.equal(count(all, x), 1, `${x} is there ${count(all, x)} times`);
  // And once on screen: in the thread, on its way or not, or in the box.
  const shown = [...w.frame.doc.querySelectorAll('.msgs .bubble').flatMap(b => wordsIn(b.textContent)), ...wordsIn(boxText(w))];
  for (const x of w.words.keys()) assert.ok(count(shown, x) < 2, `${x} is on screen ${count(shown, x)} times`);
  if (isNewHere(w) || isBegun(w)) for (const x of [...wordsIn(unitOf().draft.sending?.text), ...wordsIn(unitOf().draft.text)]) assert.equal(count(shown, x), 1, `${x} isn’t on screen`);
}
/** What can still make a difference, as text: the words that aren't sent yet are named by their order,
 *  and a chat with nothing left in its box is like any other. */
function signature(w) {
  const left = units().filter(u => u.assistant || u.draft.text.trim() || u.draft.files.length);
  const text = JSON.stringify([w.at, w.did, w.held.length, w.isBlind, w.reads.length, [...w.cuts], S.chat.at.id ? '' : S.chat.at.assistant, S.chat.aside.length, S.chat.born?.assistant,
    left.map(({ assistant, draft: d, picks: p }) => [d.doubt && [d.doubt.look, d.doubt.isJoined], assistant, d.text.trim(), d.files.map(f => f.name), d.sending && [d.sending.text, d.sending.files.map(f => f.name)], p.model, p.skills.map(x => x.id), p.ask])]);
  const c = w.chat && begunOf(w);
  const { draft: d, picks: p } = (c && S.chat.units.get(c.id)) ?? {};
  const chat = JSON.stringify([!!w.late, !!w.reply, c && [c.policy, c.notes, c.assistant.id, c.turns.length, c.turns.at(-1).answers.at(-1)?.assistant, d?.to?.id, d?.sending && [d.sending.text, !!d.sending.again], d?.text.trim(), p?.ask]]);
  const names = new Map();
  return `${text}${w.chat ? chat : ''}`.replace(/w\d/g, x => { if (!names.has(x)) names.set(x, `${w.words.get(x).who}${w.words.get(x).ask ? '!' : ''}${w.unsure.has(x) ? '?' : ''}#${names.size}`); return names.get(x); });
}

/** Everything that waits is found on the page, and goes to its assistant. */
async function sendAll(w) {
  for (const h of w.held.splice(0)) h.release();
  w.late?.();
  w.reply?.();
  w.reply = null;
  await settle();
  w.flying = [];
  await endAll(w.fake);
  // Every chat is opened anew, and so read.
  await seeAll(w);
  await w.frame.show('chat', 'ch-1');
  await refreshChats();
  for (const route of [...w.fake.data.chats.map(c => c.id), 'new/as-ledger', 'new/as-tides']) {
    await w.frame.show('chat', route);
    if (!boxText(w).trim()) continue;
    if (route === w.chat) aim(w);
    await press(w);
    await endAll(w.fake);
    w.at = '-';
    await check(w);
  }
  await w.frame.show('chat', 'ch-1');
  assert.doesNotMatch(words(listed(w.frame)), /Not sent/);
  assert.deepEqual(inChats(w).sort(), [...w.words.keys()].sort(), 'all of it was sent, once');
}

/** Takes every step in every state that is different, as far as `most` allows: how often a walk takes it. */
async function walkAll(t, most, enough = 700, start = begin) {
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
    const w = await start(own, most);
    const way = [];
    const said = async fn => { try { await fn(); } catch (e) { e.message = `${way.join(' → ')}: ${e.message}`; throw e; } };
    const take = async k => { way.push(k); steps += 1; if (k in w.did) w.did[k] += 1; await said(async () => { await STEPS[k].go(w); await check(w); }); };
    const look = () => { const now = signature(w); if (!states.has(now)) states.set(now, { path: [...way], open: possible(w), led: new Map() }); return now; };
    walks += 1;
    for (const k of path) await take(k);
    // Not for ever: a page grows with every step.
    for (let now = look(), next; way.length < 60 && (next = onward(now)); ) {
      for (const k of next) { await take(k); now = look(); }
      // Not always the first one: else a share of the steps has mostly those that stand first in the list.
      const { open } = states.get(now);
      const [step] = open.splice((steps * 7) % (open.length || 1), 1);
      if (!step) continue;
      await take(step);
      states.get(now).led.set(step, now = look());
    }
    const end = signature(w);
    if (ends.has(end)) { for (const h of w.held) h.release(); w.late?.(); w.reply?.(); await seeAll(w); return; }
    ends.add(end);
    way.push('send all');
    await said(() => sendAll(w));
  }
  await walk([]);
  for (;;) {
    const open = [...states.values()].filter(s => s.open.length);
    if (!open.length || (steps >= enough * SHARE && !IS_ALL)) break;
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
// The first one is small enough to be taken whole.
test(`two messages to one assistant, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('newL', 'ok0', 'ok1', 'offline0', 'offline1'), write: 2, send: 2, choose: 1 }, 1_500));
test(`a message that CodeMie has though the page hears no answer to it, in whatever order: ${HOLDS}`, t => walkAll(t, {
  ...often('newL', 'goL', 'goT', 'close', 'ok0', 'offline0', 'offline1'), lost0: 1, lost1: 1, write: 2, send: 2, choose: 1,
}));
/** What the page reads of chats takes long from the start: it hears that a message failed, and can't see yet whether
 *  CodeMie has it. */
const blind = (start = begin) => async (t, most) => { const w = await start(t, most); w.isBlind = true; return w; };
const SEES = { first: 2, see: 1, cut: 1, read: 1 };
const FAILS = 'messages that failed, and CodeMie may have them, while the page can’t look';
test(`${FAILS}, to one assistant: ${HOLDS}`, t => walkAll(t, { ...often('newL'), ...SEES, lost0: 2, lost1: 1, offline0: 1, write: 2, send: 2 }, 1_000, blind()));
test(`${FAILS}, and a starter beside them: ${HOLDS}`, t => walkAll(t, { ...often('newL'), ...SEES, lost0: 2, offline0: 1, ok0: 1, write: 1, send: 1, say: 1 }, 1_000, blind()));
test(`${FAILS}, and the page closed in between: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'close'), ...SEES, lost0: 1, offline0: 1, write: 2, send: 2 }, 1_000, blind()));
test(`${FAILS}, with what was chosen, and two assistants: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT'), first: 2, see: 1, cut: 1, lost0: 2, lost1: 1, write: 2, send: 2, choose: 1 }, 1_000, blind()));
// In a chat that has begun a few steps are enough to go wrong: with more kinds of them the walks don't get to all orders.
test(`${FAILS}, in a chat that has begun: ${HOLDS}`, t => walkAll(t, { ...often('leave', 'back'), first: 2, see: 1, cut: 1, lost0: 1, write: 2, send: 1 }, 1_000, blind(begun(false))));
test(`${FAILS}, in a chat that has begun, and “Answer again”: ${HOLDS}`, t => walkAll(t, { ...often('leave', 'back'), first: 2, see: 1, cut: 1, lost0: 1, offline0: 1, write: 2, send: 1, again: 1 }, 1_000, blind(begun(false))));
test(`${FAILS}, in a chat that has begun and in a new one: ${HOLDS}`, t => walkAll(t, { ...often('newL', 'back'), first: 2, see: 1, cut: 1, lost0: 2, offline0: 1, write: 2, send: 2, drop: 1 }, 1_000, blind(begun(false))));
test(`two assistants, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'ok0', 'offline0', 'offline1'), ...ALL, write: 2, send: 2, choose: 1 }));
test(`another assistant chosen in the box, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'ok0', 'cancelled0'), ...ALL, write: 2, send: 1, choose: 1, pick: 1 }));
test(`a starter and the page closed in between, in whatever order: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'close', 'ok0', 'offline0', 'offline1'), ...ALL, write: 1, send: 1, choose: 1, starter: 1 }));
test(`another assistant chosen in the box, who never asks: ${HOLDS}`, t => walkAll(t, { ...often('goL', 'goT', 'ok0', 'cancelled0'), ...ALL, write: 2, send: 1, choose: 1, pick: 1 }, 400, (own, most) => begin(own, most, fixed('auto'))));
const KEEPS = 'the page shows what the chat asks, no message goes with less than that, and one who asks less is named first';
test(`a chat that has begun with “ask”, and one who never asks, in whatever order: ${KEEPS}`, t => walkAll(t, {
  ...often('ok0', 'offline0', 'back', 'leave'), write: 2, send: 2, to: 1, again: 1, lessL: 1, askL: 1, reopen: 1, arrive: 1, drop: 1,
}, 700, begun(true, fixed('auto'))));
test(`a chat without a policy of its own, set for either of two, whoever CodeMie names first: ${KEEPS}`, t => walkAll(t, {
  ...often('ok0', 'swap', 'arrive'), write: 1, send: 1, askL: 1, askT: 1, lessL: 1, lessT: 1, fails: 1, reopen: 1, drop: 1, ...(IS_ALL ? { to: 1, again: 1 } : {}),
}, 900, begun(false)));
test('a message that CodeMie has while its reply is late, in whatever order with leaving, coming back and the end of the answer: it is there once', t => walkAll(t, {
  ...often('ok0', 'offline0', 'back', 'leave', 'reply'), lost0: 2, write: 2, send: 2, again: 1, has: 2, over: 1,
}, 700, begun(false)));
