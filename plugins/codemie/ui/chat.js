// Chat: a placeholder until its own change. It keeps the page's name and what a new chat brings.
import { blank, frame, heading, page } from './kit.js';
import { gate, ready } from './account.js';

export const addChat = () => page('chat', {
  label: 'Chat',
  open: () => { ready(); },
  view: () => frame(heading('Chat', 'Talk to your assistants.')
    + (gate() || blank('chat', 'Chat comes with the next version', 'This one has your assistants, your skills and your account.'))),
});
