// How much work something is, on a computer that does other things too.

/** What this process uses of the processor for `fn`, in ms: other programs don't count, as they would by the clock. */
const used = fn => {
  const from = process.cpuUsage();
  fn();
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
};

/** '' when `fn` is less work than `times` times `other`, each measured right after the other; once in five tries will
 *  do. What was measured otherwise. The difference that is looked for is a large one: `times` is far from both sides. */
export function tooMuch(fn, other, times) {
  const seen = [];
  while (seen.length < 5) {
    const [theirs, its] = [used(other), used(fn)];
    if (its < theirs * times) return '';
    seen.push(`${its.toFixed(1)} against ${theirs.toFixed(1)}`);
  }
  return `${seen.join(', ')} ms`;
}
