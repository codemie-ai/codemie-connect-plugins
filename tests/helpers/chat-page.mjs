// The CodeMie plugin's chat page in the fake frame, opened at a chat, and what its tests share.
import { fakeCodemie } from './fake-codemie.mjs';
import { openFrame } from './fake-frame.mjs';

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
