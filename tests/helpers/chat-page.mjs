// The CodeMie plugin's chat page in the fake frame, opened at a chat, and what its tests share.
import { fakeCodemie } from './fake-codemie.mjs';
import { openFrame, settle } from './fake-frame.mjs';

export const HOSTILE = '<img src=x onerror="alert(1)">';
export const words = html => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '’').replace(/\s+/g, ' ');
/** What `chat.next` gives, and a step in `Step`'s shape. */
export const news = more => ({ version: 1, epoch: 1, from: 0, text: '', steps: [], state: 'running', error: null, turn: null, ...more });
export const step = (id, more = {}) => ({ id, parent: null, kind: 'tool', name: 'read_file', input: null, output: null, state: 'done', cut: false, ...more });
/** The page with a chat open; `before` changes CodeMie's data first. */
export async function open(t, route = 'ch-1', opts = {}) {
  const fake = fakeCodemie(t, opts);
  opts.before?.(fake);
  const frame = await openFrame(t, { codemie: fake, commands: opts.commands, settings: opts.settings });
  await frame.show('chat', route);
  return { fake, frame };
}
/** Sends `text` and gives the stream of its answer. */
export async function send(fake, frame, text = 'And winter?') {
  await frame.write(text);
  await frame.key('Enter');
  return (await fake.call('chat.running')).at(-1).stream;
}
export const thread = frame => frame.main.querySelector('.msgs').innerHTML;
/** The list of chats as it is on screen: it is drawn alone at times, so not always in `frame.html()`. */
export const listed = frame => frame.main.querySelector('.rail').innerHTML;
export const boxOf = frame => frame.doc.querySelector('.composer textarea');
/** The files in the message box, as `[state, words]`; the line under it; and what was sent. */
export const chips = frame => frame.doc.querySelectorAll('.composer .files .file').map(f => [f.className.split(' ').at(-1), f.textContent]);
export const hint = frame => frame.doc.querySelector('.hint').textContent;
export const sent = fake => fake.asked('chat.send');
/** The stream of the newest answer. */
export const last = async fake => (await fake.call('chat.running')).at(-1).stream;
/** Sends the first message of a new chat; CodeMie's answer to that waits for `release()`. */
export async function begin(fake, frame, text) {
  await frame.write(text);
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  return held;
}
/** Ends every answer that runs. */
export const endAll = async fake => { for (const r of await fake.call('chat.running')) if (r.state === 'running') fake.end(r.stream); await settle(); };
/** What is chosen in the panel and the menus of the new chat on screen. */
export const choose = async (frame, { model, skill, source, tool, ask }) => {
  if (model) { await frame.click('open-picker', { kind: 'model' }); await frame.click('pick-model', { id: model }); }
  if (skill) { await frame.click('open-picker', { kind: 'skill' }); await frame.click('pick-skill', { id: skill }); await frame.key('Escape'); }
  if (source) { await frame.click('open-picker', { kind: 'source' }); await frame.click('pick-source', { id: source }); await frame.key('Escape'); }
  if (tool) { await frame.click('tools-menu'); await frame.click('flip', { key: tool }); await frame.key('Escape'); }
  if (ask) { await frame.click('toggle-panel'); await frame.click('policy', { id: 'ask' }); await frame.click('toggle-panel', { act: 'toggle-panel' }); }
};
/** The newest notice. */
export const notice = frame => frame.notices.at(-1) ?? '';
