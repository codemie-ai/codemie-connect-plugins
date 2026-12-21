// Todoist, its page in Connect: whether Connect reaches Todoist, the settings in use, the tasks
// they show counted by due date, how many Connect made, and the projects holding most. Every value
// goes into HTML through `esc`; all data comes from the host half's `summary` command.

/** The coded prefix a host failure carries (needs_token:, offline: …), dropped for the page. */
const plain = message => String(message ?? '').replace(/^[a-z_]+:(\d+:)?\s*/, '');

/** Today as YYYY-MM-DD in this computer's time, as Connect's Today counts it. */
function today() {
  const d = new Date();
  const two = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function apply(ctx) {
  const { esc, setRow, setCard } = ctx.ui;
  const state = { data: null, busy: false, error: '' };

  ctx.ui.style(`
    .td-page .td-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; padding: 12px 14px; }
    .td-page .td-stat { border: 1px solid var(--line); border-radius: var(--r-control); padding: 10px 12px; }
    .td-page .td-stat strong { display: block; font-size: 22px; line-height: 1.2; }
    .td-page .td-stat span { color: var(--text-2); font-size: 12px; }
    .td-page .td-late strong { color: var(--danger); }
  `);

  async function load() {
    state.busy = true;
    state.error = '';
    ctx.render();
    try {
      state.data = await ctx.call('summary', { today: today() });
    } catch (e) {
      state.error = plain(e.message || e);
    }
    state.busy = false;
    ctx.render();
  }

  const stat = (n, label, cls = '') => `<div class="td-stat ${cls}"><strong>${esc(String(n))}</strong><span>${esc(label)}</span></div>`;
  const time = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  function settingsRows(s) {
    const shows = s.scope === 'project'
      ? `Only the “${esc(s.project)}” project${s.projectFound ? '' : ' (Todoist has no project by that name yet)'}`
      : 'Every open task in your Todoist';
    return [
      setRow('Shows', shows, ''),
      setRow('New tasks go to', `The “${esc(s.project)}” project, labelled @${esc(s.label)}`, ''),
      setRow('', 'Change these, or the API token, in Settings › Plugins › Todoist.', ''),
    ];
  }

  function projectRows(projects) {
    if (!projects.length) return [setRow('No open tasks', 'Nothing to show in the projects Connect reads.', '')];
    return projects.map(p => setRow(esc(p.name), `${esc(String(p.tasks))} open`, `<a class="btn" href="${esc(p.url)}">Open in Todoist</a>`));
  }

  ctx.activities.add({
    id: 'home',
    label: 'Todoist',
    render() {
      const d = state.data;
      const head = `<h1>Todoist</h1>
        <p class="set-sub">Your Todoist tasks are Connect's task list: what you add, tick, edit or remove in Connect is done in Todoist, and changes made in Todoist show up in Connect.</p>`;
      const actions = `<p><button class="btn" data-td-reload ${state.busy ? 'disabled' : ''}>Read again</button> <a class="btn" href="https://app.todoist.com/app/today">Open Todoist</a></p>`;
      if (!d) {
        return `<div class="td-page">${head}${state.error ? `<p class="error">${esc(state.error)}</p>${actions}` : '<p class="skeleton">Reading your Todoist…</p>'}</div>`;
      }
      const c = d.counts;
      return `<div class="td-page">
        ${head}
        ${state.error ? `<p class="error">${esc(state.error)}</p>` : `<p class="set-ok">Connected · read at ${esc(time(d.readAt))}</p>`}
        ${actions}
        ${setCard('Your tasks', [`<div class="td-stats">${[
          stat(c.open, 'Open'),
          stat(c.overdue, 'Overdue', c.overdue ? 'td-late' : ''),
          stat(c.today, 'Due today'),
          stat(c.upcoming, 'Upcoming'),
          stat(c.noDue, 'No due date'),
          stat(c.fromConnect, 'Added from Connect'),
        ].join('')}</div>`])}
        ${setCard('Projects', projectRows(d.projects))}
        ${setCard('Settings', settingsRows(d.settings))}
      </div>`;
    },
  });

  ctx.settings.add({
    render: () => setCard('', [setRow('Todoist', 'Your task list in Connect, kept in step with Todoist.', '<button class="btn" data-td-open>Open Todoist page</button>')]),
  });

  ctx.listen('click', ev => {
    const el = ev.target.closest('button');
    if (!el) return;
    if ('tdOpen' in el.dataset) ctx.go('todoist:home');
    else if ('tdReload' in el.dataset && !state.busy) load();
  });

  load();
}
