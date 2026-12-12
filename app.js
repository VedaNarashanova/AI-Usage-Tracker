// AI Tracker: connects the pages to Supabase.
// This key is the public ("publishable") one and is safe to ship. Access is
// enforced by the database rules in supabase/migrations/. Never put a secret key here.
const SUPABASE_URL = 'https://xpgipdvnleyvjumlnesl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HDbU9tqCChm1HqSaLIY30Q_DFIJbQCt';

const $ = (selector) => document.querySelector(selector);
const page = document.body.dataset.page;
let db;

// Helpers --------------------------------------------------------------

// Builds an element. Text is always added as text, never as HTML.
function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === 'onclick') node.addEventListener('click', value);
    else node.setAttribute(name, value);
  }
  node.append(...children.filter((child) => child !== null));
  return node;
}

const fixed = (hours) => Number(hours).toFixed(1);
const plural = (count, one, many) => `${Number(count)} ${Number(count) === 1 ? one : many}`;
const hoursText = (hours) => plural(Math.round(hours * 10) / 10, 'hour', 'hours');

const STATUSES = {
  approved: ['Approved', 'M3 8.5l3.5 3.5L13 4.5'],
  waiting: ['Waiting', 'M8 4v4l2.5 2M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13z'],
  returned: ['Sent back', 'M6 3L2.5 6.5L6 10M3 6.5h6.5a3.5 3.5 0 0 1 0 7H7'],
};

function statusLabel(status) {
  const [name, path] = STATUSES[status];
  const label = el('span', { class: `status status-${status}` });
  label.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
  label.append(name);
  return label;
}

function showMessage(text, kind = 'error', box = $('#message')) {
  box.textContent = text;
  box.className = `message message-${kind}`;
  box.hidden = !text;
}

function errorText(error) {
  if (['PGRST205', 'PGRST202', '42P01'].includes(error.code)) {
    return 'The database isn’t set up yet. Run the migration in supabase/migrations/, then reload this page.';
  }
  if (/fetch|network/i.test(error.message)) {
    return 'Couldn’t reach the server. Check your connection and try again.';
  }
  return error.message || 'Something went wrong. Try again.';
}

// Returns the data from a Supabase call, or throws its error.
async function run(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

// Runs an action with its button disabled, and shows any error.
async function withButton(button, action, box) {
  button.disabled = true;
  showMessage('', 'error', box);
  try {
    await action();
  } catch (error) {
    showMessage(errorText(error), 'error', box);
  } finally {
    button.disabled = false;
  }
}

// Sign in --------------------------------------------------------------

function startLogin() {
  const form = $('#login-form');
  let creating = false;

  $('#switch-mode').addEventListener('click', () => {
    creating = !creating;
    $('#login-title').textContent = creating ? 'Create your account' : 'Sign in';
    $('#login-submit').textContent = creating ? 'Create account' : 'Sign in';
    $('#switch-mode').textContent = creating ? 'Sign in instead' : 'Create an account';
    $('#signup-fields').hidden = !creating;
    $('#signup-fields').disabled = !creating;
    $('#password-hint').hidden = !creating;
    $('#password').autocomplete = creating ? 'new-password' : 'current-password';
    $('#password').minLength = creating ? 8 : 0;
    showMessage('');
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    withButton($('#login-submit'), async () => {
      const credentials = { email: $('#email').value.trim(), password: $('#password').value };
      if (!creating) {
        await run(db.auth.signInWithPassword(credentials));
        location.href = 'index.html';
        return;
      }
      const fullName = $('#full-name').value.trim();
      if (!fullName) throw new Error('Enter your full name.');
      // The database creates the profile from this, always with the role "employee".
      const data = { full_name: fullName, department: $('#department').value };
      const { session } = await run(db.auth.signUp({ ...credentials, options: { data } }));
      if (!session) throw new Error('Your account was created, but email confirmation is on in Supabase. Confirm your email, then sign in.');
      location.href = 'index.html';
    });
  });
}

// Overview -------------------------------------------------------------

async function startOverview(profile) {
  const data = await run(db.rpc('get_overview'));
  const sumBy = (key) => {
    const totals = new Map();
    for (const cell of data.cells) totals.set(cell[key], (totals.get(cell[key]) || 0) + Number(cell.hours));
    return [...totals].sort((a, b) => b[1] - a[1]);
  };
  const tools = sumBy('tool');
  const departments = sumBy('department');
  const total = tools.reduce((sum, [, hours]) => sum + hours, 0);

  $('#total').textContent = hoursText(total);
  $('#summary').textContent = data.entries
    ? `From ${plural(data.entries, 'approved entry', 'approved entries')} by ${plural(data.people, 'person', 'people')}.`
      + (total >= 60 ? ` That is about the same as ${fixed(total / 40)} people working full time.` : '')
    : 'Hours appear here once a manager approves the first entry.';

  if (data.waiting) {
    $('#pending').append(`${plural(data.waiting, 'entry is', 'entries are')} waiting for review, worth ${hoursText(data.waiting_hours)} a week. `);
    if (profile.role === 'manager') $('#pending').append(el('a', { href: 'review.html' }, 'Review entries'));
    $('#pending').hidden = false;
  }
  if (!data.entries) return;

  // Both charts share one scale, so their bars can be compared.
  const max = Math.max(tools[0][1], departments[0][1]);
  const bars = (rows) => rows.map(([name, hours]) => {
    const bar = el('span', { class: 'bar' });
    bar.style.setProperty('--share', hours / max);
    return el('li', {}, el('span', {}, name),
      el('span', { class: 'bar-track' }, bar, el('span', { class: 'bar-value' }, `${fixed(hours)} h`)));
  });
  $('#by-tool').replaceChildren(...bars(tools));
  $('#by-department').replaceChildren(...bars(departments));

  const number = (text, extra = '') => el('td', { class: `num ${extra}` }, text);
  $('#matrix-head').replaceChildren(
    el('th', { scope: 'col' }, 'Department'),
    ...tools.map(([tool]) => el('th', { scope: 'col', class: 'num' }, tool)),
    el('th', { scope: 'col', class: 'num' }, 'Total'));
  $('#matrix-body').replaceChildren(...departments.map(([department, hours]) => el('tr', {},
    el('th', { scope: 'row' }, department),
    ...tools.map(([tool]) => {
      const cell = data.cells.find((c) => c.department === department && c.tool === tool);
      return number(cell ? fixed(cell.hours) : '–');
    }),
    number(fixed(hours), 'total'))));
  $('#matrix-foot').replaceChildren(el('th', { scope: 'row' }, 'Total'),
    ...tools.map(([, hours]) => number(fixed(hours))), number(fixed(total)));
  $('#results').hidden = false;
}

// Log AI use -----------------------------------------------------------

async function startLog(profile) {
  const form = $('#entry-form');
  let editing = null;

  function setEditing(entry) {
    editing = entry;
    form.reset();
    if (entry) {
      for (const field of ['task', 'tool', 'hours', 'estimate']) form.elements[field].value = entry[field];
    }
    $('#form-title').textContent = entry ? 'Change your entry' : 'Log a way you use AI';
    $('#submit-entry').textContent = entry ? 'Submit again' : 'Submit for review';
    $('#cancel-edit').hidden = !entry;
    $('#edit-note').textContent = entry ? `Manager’s note: ${entry.manager_note}` : '';
    $('#edit-note').hidden = !entry;
  }

  async function loadEntries() {
    const entries = await run(db.from('entries').select('*').eq('person_id', profile.id).order('created_at', { ascending: false }));
    const approved = entries.filter((e) => e.status === 'approved').reduce((sum, e) => sum + Number(e.hours), 0);
    $('#entries-summary').textContent = entries.length
      ? `Your approved entries save ${hoursText(approved)} a week.`
      : 'You haven’t logged anything yet. Your entries will appear here.';
    $('#entries-table').hidden = !entries.length;
    $('#entries-body').replaceChildren(...entries.map((entry) => {
      const task = el('td', {}, entry.task);
      if (entry.status === 'returned') {
        task.append(el('p', { class: 'manager-note' }, `Manager’s note: ${entry.manager_note}`),
          el('button', {
            class: 'link-button', type: 'button', 'aria-label': `Change and resubmit: ${entry.task}`,
            onclick: () => { showMessage(''); setEditing(entry); scrollTo(0, 0); form.elements.task.focus(); },
          }, 'Change and resubmit'));
      }
      return el('tr', {}, task, el('td', { class: 'nowrap' }, entry.tool),
        el('td', { class: 'num' }, fixed(entry.hours)), el('td', {}, statusLabel(entry.status)));
    }));
  }

  $('#cancel-edit').addEventListener('click', () => { showMessage(''); setEditing(null); });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    withButton($('#submit-entry'), async () => {
      const entry = {
        task: form.elements.task.value.trim(),
        tool: form.elements.tool.value,
        hours: Number(form.elements.hours.value),
        estimate: form.elements.estimate.value.trim(),
      };
      if (!entry.task || !entry.estimate) throw new Error('Fill in the task and how you worked out the time.');
      if (editing) {
        await run(db.rpc('resubmit_entry', {
          entry_id: editing.id, new_task: entry.task, new_tool: entry.tool, new_hours: entry.hours, new_estimate: entry.estimate,
        }));
      } else {
        await run(db.from('entries').insert(entry));
      }
      setEditing(null);
      showMessage('Submitted. Your manager will review it.', 'success');
      await loadEntries();
    });
  });

  await loadEntries();
}

// Review ---------------------------------------------------------------

async function startReview(profile) {
  if (profile.role !== 'manager') {
    $('#review-title').textContent = 'Review';
    $('#review-intro').textContent = 'Only managers can review entries.';
    $('#review-content').hidden = true;
    return;
  }

  const dialog = $('#send-back');
  const columns = '*, person:profiles!entries_person_id_fkey(full_name, department)';
  let returning = null;

  async function decide(entry, decision, note = null) {
    await run(db.rpc('review_entry', { entry_id: entry.id, decision, note }));
    await load();
  }

  function queueItem(entry) {
    const approve = el('button', {
      class: 'button', type: 'button', 'aria-label': `Approve: ${entry.task}`,
      onclick: () => withButton(approve, () => decide(entry, 'approved')),
    }, 'Approve');
    const sendBack = el('button', {
      class: 'button button-secondary', type: 'button', 'aria-label': `Send back: ${entry.task}`,
      onclick: () => {
        returning = entry;
        $('#send-back-form').reset();
        $('#send-back-task').textContent = `${entry.task}, ${entry.person.full_name}`;
        showMessage('', 'error', $('#send-back-message'));
        dialog.showModal();
      },
    }, 'Send back');
    return el('li', {},
      el('div', {}, el('h3', {}, entry.task),
        el('p', { class: 'soft' }, `${entry.person.full_name}, ${entry.person.department}. Uses ${entry.tool === 'Other' ? 'another tool' : entry.tool}.`),
        el('p', { class: 'queue-estimate' }, `“${entry.estimate}”`)),
      el('p', { class: 'queue-hours' }, el('strong', {}, fixed(entry.hours)), ' ', el('span', { class: 'soft small' }, 'hours per week')),
      el('div', { class: 'queue-actions' }, approve, sendBack));
  }

  async function load() {
    const [waiting, recent] = await Promise.all([
      run(db.from('entries').select(columns).eq('status', 'waiting').order('created_at')),
      run(db.from('entries').select(columns).neq('status', 'waiting').order('reviewed_at', { ascending: false }).limit(10)),
    ]);
    $('#review-title').textContent = waiting.length ? `${plural(waiting.length, 'entry', 'entries')} to review` : 'Nothing to review';
    $('#review-intro').textContent = waiting.length
      ? 'Approve an entry if the time saved looks realistic. Approved hours are added to the company total. If something is unclear, send it back with a note.'
      : 'New entries appear here when employees submit them.';
    $('#queue').hidden = !waiting.length;
    $('#queue').replaceChildren(...waiting.map(queueItem));
    $('#recent').hidden = !recent.length;
    $('#recent-body').replaceChildren(...recent.map((entry) => el('tr', {},
      el('td', {}, entry.task, entry.manager_note ? el('p', { class: 'manager-note' }, `Note: ${entry.manager_note}`) : null),
      el('td', { class: 'nowrap' }, entry.person.full_name), el('td', { class: 'nowrap' }, entry.tool),
      el('td', { class: 'num' }, fixed(entry.hours)), el('td', {}, statusLabel(entry.status)))));
  }

  $('#cancel-send-back').addEventListener('click', () => dialog.close());
  $('#send-back-form').addEventListener('submit', (event) => {
    event.preventDefault();
    withButton($('#confirm-send-back'), async () => {
      await decide(returning, 'returned', $('#note').value.trim());
      dialog.close();
    }, $('#send-back-message'));
  });

  await load();
}

// Start ----------------------------------------------------------------

async function start() {
  if (!window.supabase) throw new Error('Couldn’t load the app. Check your connection and reload the page.');
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const { session } = await run(db.auth.getSession());

  if (page === 'login') {
    if (session) location.replace('index.html');
    else startLogin();
    return;
  }
  if (!session) {
    location.replace('login.html');
    return;
  }

  $('#sign-out').hidden = false;
  $('#sign-out').addEventListener('click', () => withButton($('#sign-out'), async () => {
    const { error } = await db.auth.signOut({ scope: 'local' });
    if (error) throw error;
    location.replace('login.html');
  }));

  const profile = await run(db.from('profiles')
    .select('id, full_name, role, department:departments!profiles_department_id_fkey(name)')
    .eq('id', session.user.id).maybeSingle());
  if (!profile) {
    throw new Error('Your account has no profile. It may have been created before the database was set up. Delete the user in Supabase, then create the account again.');
  }
  const name = profile.full_name || session.user.email;
  const department = profile.department?.name || 'no department';
  $('#user-name').textContent = name;
  $('#user-detail').textContent = `, ${profile.role === 'manager' ? 'manager' : department}`;
  $('#nav-review').hidden = profile.role !== 'manager';

  // Temporary: startOverview, startLog and startReview still use the old tables,
  // so they are not run until each page is updated for the new database.
  showMessage(`You’re signed in as ${name}. Department: ${department}. Role: ${profile.role}. This page isn’t connected to the new database yet.`, 'success');
}

// Going back after signing out must not show the old page from the browser's memory.
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

start()
  .catch((error) => showMessage(errorText(error)))
  .finally(() => { if ($('#loading')) $('#loading').hidden = true; });
