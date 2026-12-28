// What a failure of CodeMie's or Connect's means to a person: a title and what to do, and the service's
// own words where they tell more than its code.
import { S } from './state.js';

const host = () => (S.account?.origin ? S.account.origin.replace(/^https?:\/\//, '') : 'CodeMie');
/** What each of the service's errors means to a person: a title and what to do. */
const WORDS = {
  signed_out: () => ['Sign in to use CodeMie here', 'Your assistants, chats and skills live in your company’s CodeMie.'],
  expired: () => ['Your CodeMie sign-in has ended', 'Sign in again to go on. Nothing you installed is affected.'],
  offline: () => [`Can’t reach ${host()}`, 'Check your network or VPN. Skills on this Mac keep working.'],
  permission: () => ['Your account can’t open this', 'Somebody who manages the project can give you access.'],
  not_found: () => ['This isn’t there any more', 'It was deleted, or your account can no longer see it.'],
  unavailable: () => ['This is turned off', 'Your company’s CodeMie doesn’t have this feature on.'],
  slow: () => ['CodeMie takes too long to answer', 'It may be busy. Try again in a moment.'],
  limit: () => ['That is too much at once', 'CodeMie or Connect has a limit here. Try with less, or a little later.'],
  busy: () => ['CodeMie is still busy with this', 'Try again in a moment.'],
  cancelled: () => ['Cancelled', 'Nothing was changed.'],
  bad: () => ['Connect didn’t take this request', 'Try again. If it stays, update the plugin and Connect.'],
  server: () => ['CodeMie had a problem', 'The server couldn’t answer. Try again in a moment.'],
  unknown: () => ['That didn’t work', 'Try again. If it stays, restart Connect.'],
};
/** The host half's own codes that the service has another word for. */
const HOST_CODES = { timeout: 'slow' };
/** Why it failed only the service's own words say. */
const SAID = new Set(['bad', 'server', 'limit', 'permission', 'busy', 'not_found']);
/** What Connect says when it knows no more than the code: the words above are clearer. */
const GENERAL = new Set(['CodeMie is still busy with this', "CodeMie doesn't have this, or has it no more"]);
/** A failure in words: `code`, `title`, `text`, `message` (both); `detail`, the service's own, and
 *  `said`, the same where it tells more than the code. */
export class Fault extends Error {
  constructor(code, detail = '') {
    const known = Object.hasOwn(WORDS, code) ? code : Object.hasOwn(HOST_CODES, code) ? HOST_CODES[code] : 'unknown';
    const [title, text] = WORDS[known]();
    super(`${title}. ${text}`);
    const own = String(detail ?? '').trim().slice(0, 300);
    Object.assign(this, { code: known, title, text, detail: own, said: SAID.has(known) && !GENERAL.has(own) ? own : '' });
  }
}
/** Why something failed, as a sentence: in the service's own words where it has some, else the title. */
export const whyOf = fault => (fault.said || fault.title).replace(/[.\s]*$/, '.');
