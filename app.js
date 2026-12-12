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
  'Idea': ['idea', 'M6 12.5h4M6.5 14.5h3M5.8 10.5a4.5 4.5 0 1 1 4.4 0v2H5.8z'],
  'Testing': ['testing', 'M6 2h4M7 2v4.5L3.5 13.5h9L9 6.5V2'],
  'In use': ['in-use', 'M3 8.5l3.5 3.5L13 4.5'],
  'Rejected': ['rejected', 'M4 4l8 8M12 4l-8 8'],
};

function statusLabel(status) {
  const [style, path] = STATUSES[status];
  const label = el('span', { class: `status status-${style}` });
  label.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
  label.append(status);
  return label;
}

function showMessage(text, kind = 'error', box = $('#message')) {
  box.textContent = text;
  box.className = `message message-${kind}`;
  box.hidden = !text;
  if (text) box.scrollIntoView({ block: 'nearest' });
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

// My use cases ---------------------------------------------------------

const USE_CASE_FIELDS = ['title', 'problem', 'ai_tool', 'department_id', 'hours_saved_per_week'];

// Returns the message for a field, or '' if its value is fine.
function fieldError(input) {
  const value = input.value.trim();
  if (input.name === 'hours_saved_per_week') {
    if (input.validity.badInput) return 'Enter a number, such as 2.5.';
    if (value === '') return 'Enter the hours saved per week.';
    if (Number(value) < 0) return 'Hours can’t be less than 0.';
    if (Number(value) > 168) return 'A week has only 168 hours.';
    return '';
  }
  if (value) return '';
  return {
    title: 'Enter a title.',
    problem: 'Describe the problem it solves.',
    ai_tool: 'Choose a tool.',
    department_id: 'Choose a department.',
  }[input.name];
}

async function startUseCases(profile) {
  const form = $('#use-case-form');
  const dialog = $('#use-case-dialog');
  const deleteDialog = $('#delete-dialog');
  const inputs = USE_CASE_FIELDS.map((name) => form.elements[name]);
  let editing = null;
  let deleting = null;

  function showFieldError(input, text) {
    const box = $(`#${input.name}-error`);
    box.textContent = text;
    box.hidden = !text;
    if (text) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function openForm(useCase = null) {
    editing = useCase;
    form.reset();
    inputs.forEach((input) => {
      showFieldError(input, '');
      if (useCase) input.value = useCase[input.name];
    });
    if (!useCase) form.elements.department_id.value = profile.department_id || '';
    $('#use-case-title').textContent = useCase ? 'Edit use case' : 'Add use case';
    $('#save-use-case').textContent = useCase ? 'Save changes' : 'Add use case';
    showMessage('', 'error', $('#use-case-message'));
    dialog.showModal();
  }

  function openDelete(useCase) {
    deleting = useCase;
    $('#delete-name').textContent = useCase.title;
    showMessage('', 'error', $('#delete-message'));
    deleteDialog.showModal();
  }

  function listItem(useCase) {
    const added = new Date(useCase.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    return el('li', {},
      el('div', {},
        el('div', { class: 'title-line' }, el('h2', { class: 'item-title' }, useCase.title), statusLabel(useCase.status)),
        el('p', { class: 'soft' }, `${useCase.ai_tool === 'Other' ? 'Other tool' : useCase.ai_tool}, ${useCase.department.name}. Added ${added}.`),
        el('p', { class: 'queue-estimate user-text' }, useCase.problem),
        useCase.manager_comment
          ? el('p', { class: 'comment user-text' }, el('strong', {}, 'Manager’s comment: '), useCase.manager_comment)
          : null),
      el('p', { class: 'queue-hours' },
        el('strong', {}, String(Number(Number(useCase.hours_saved_per_week).toFixed(2)))), ' ',
        el('span', { class: 'soft small' }, 'hours per week')),
      el('div', { class: 'queue-actions' },
        el('button', { class: 'button button-secondary', type: 'button', 'aria-label': `Edit: ${useCase.title}`, onclick: () => openForm(useCase) }, 'Edit'),
        el('button', { class: 'button button-secondary', type: 'button', 'aria-label': `Delete: ${useCase.title}`, onclick: () => openDelete(useCase) }, 'Delete')));
  }

  async function load() {
    // Managers are allowed to read everyone's use cases, so always filter by owner here.
    const useCases = await run(db.from('use_cases')
      .select('id, title, problem, ai_tool, department_id, hours_saved_per_week, status, manager_comment, created_at, department:departments!use_cases_department_id_fkey(name)')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false }));
    $('#empty').hidden = useCases.length > 0;
    $('#use-cases').hidden = !useCases.length;
    $('#use-cases').replaceChildren(...useCases.map(listItem));
  }

  // Reports success only if a row really changed. It may have been deleted in another tab.
  async function changeOne(request) {
    const rows = await run(request.select('id'));
    if (!rows.length) throw new Error('This use case no longer exists. Reload the page to see the latest list.');
  }

  inputs.forEach((input) => input.addEventListener('input', () => showFieldError(input, '')));
  $('#add-use-case').addEventListener('click', () => openForm());
  $('#cancel-use-case').addEventListener('click', () => dialog.close());
  $('#cancel-delete').addEventListener('click', () => deleteDialog.close());

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    inputs.forEach((input) => showFieldError(input, fieldError(input)));
    const firstInvalid = inputs.find((input) => input.hasAttribute('aria-invalid'));
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }
    withButton($('#save-use-case'), async () => {
      const values = Object.fromEntries(inputs.map((input) => [input.name, input.value.trim()]));
      values.hours_saved_per_week = Number(values.hours_saved_per_week);
      if (editing) await changeOne(db.from('use_cases').update(values).eq('id', editing.id));
      else await run(db.from('use_cases').insert(values));
      dialog.close();
      showMessage(editing ? 'Your changes were saved.' : 'Use case added.', 'success');
      await refresh();
    }, $('#use-case-message'));
  });

  $('#confirm-delete').addEventListener('click', () => withButton($('#confirm-delete'), async () => {
    await changeOne(db.from('use_cases').delete().eq('id', deleting.id));
    deleteDialog.close();
    showMessage('Use case deleted.', 'success');
    await refresh();
  }, $('#delete-message')));

  // After a successful save, a failed reload must be shown on the page, not in the closed dialog.
  async function refresh() {
    try {
      await load();
    } catch {
      showMessage('Saved, but the list couldn’t be updated. Reload the page.');
    }
  }

  const departments = await run(db.from('departments').select('id, name').order('name'));
  form.elements.department_id.append(...departments.map(({ id, name }) => el('option', { value: id }, name)));
  await load();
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
    .select('id, full_name, role, department_id, department:departments!profiles_department_id_fkey(name)')
    .eq('id', session.user.id).maybeSingle());
  if (!profile) {
    throw new Error('Your account has no profile. It may have been created before the database was set up. Delete the user in Supabase, then create the account again.');
  }
  const isManager = profile.role === 'manager';
  if (page !== 'use-cases' && !isManager) {
    location.replace('use-cases.html');
    return;
  }

  const department = profile.department?.name || 'no department';
  $('#user-name').textContent = profile.full_name || session.user.email;
  $('#user-detail').textContent = `, ${isManager ? 'manager' : department}`;
  document.querySelectorAll('[data-manager]').forEach((link) => { link.hidden = !isManager; });

  if (page === 'use-cases') {
    await startUseCases(profile);
    $('#content').hidden = false;
  } else {
    // Temporary: startOverview and startReview still use the old tables, so they
    // are not run until the manager pages are updated for the new database.
    showMessage('This page isn’t connected to the new database yet.', 'success');
  }
}

// Going back after signing out must not show the old page from the browser's memory.
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

start()
  .catch((error) => showMessage(errorText(error)))
  .finally(() => { if ($('#loading')) $('#loading').hidden = true; });
