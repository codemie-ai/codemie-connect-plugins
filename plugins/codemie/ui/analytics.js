// Analytics: a placeholder until its own change.
import { blank, frame, heading, page } from './kit.js';
import { gate, ready } from './account.js';

export const addAnalytics = () => page('analytics', {
  label: 'Analytics',
  open: () => { ready(); },
  view: () => frame(heading('Analytics', 'What AI use costs and what it delivers.')
    + (gate() || blank('chart', 'Analytics come with the next version', 'This one has your assistants, your skills and your account.'))),
});
