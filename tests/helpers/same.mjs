// Whether two elements of the test page are one. `assert.equal` must not say it, nor compare one with
// null: when it fails, Node prints both sides whole and compares the prints line by line, and that has
// taken more than 100 GB of memory.
import assert from 'node:assert/strict';

/** An element, a page or null in a few words: `<button#go data-act=send “Send”>`. */
function named(x) {
  if (x?.nodeType !== 1) return x === null || typeof x !== 'object' ? String(x).slice(0, 80) : 'an object';
  const [id, act, label] = ['id', 'data-act', 'aria-label'].map(k => x.getAttribute(k));
  const words = (label ?? x.textContent).trim().slice(0, 40);
  return `<${x.tagName.toLowerCase()}${id ? `#${id}` : ''}${act ? ` data-act=${act}` : ''}${words ? ` “${words}”` : ''}>`;
}
export function same(is, should, what = 'not the same') {
  if (is !== should) assert.fail(`${what}: ${named(is)} instead of ${named(should)}`);
}
