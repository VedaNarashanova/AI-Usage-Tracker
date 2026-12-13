// AI Tracker: connects the pages to Supabase.
// This key is the public ("publishable") one and is safe to ship. Access is
// enforced by the database rules in supabase/migrations/. Never put a secret key here.
const SUPABASE_URL = 'https://xpgipdvnleyvjumlnesl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HDbU9tqCChm1HqSaLIY30Q_DFIJbQCt';

// Shown to everyone on the sign-in page, so use only a dedicated demo account.
// The box stays hidden while either value is empty.
const DEMO_MANAGER = { email: 'admin@brainster', password: '12345678' };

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

// Up to two decimals, without trailing zeros: 2.5, 3.25, 4.
const formatNumber = (value) => String(Number(Number(value).toFixed(2)));
const plural = (count, one, many) => `${Number(count)} ${Number(count) === 1 ? one : many}`;

const STATUSES = {
  'Idea': ['idea', 'M6 12.5h4M6.5 14.5h3M5.8 10.5a4.5 4.5 0 1 1 4.4 0v2H5.8z'],
  'Testing': ['testing', 'M6 2h4M7 2v4.5L3.5 13.5h9L9 6.5V2'],
  'In use': ['in-use', 'M3 8.5l3.5 3.5L13 4.5'],
  'Rejected': ['rejected', 'M4 4l8 8M12 4l-8 8'],
};

const ICONS = {
  tool: 'M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6z',
  department: 'M3 14V3h6.5v11M9.5 7H13v7M2 14h12M5.3 6h2M5.3 9h2',
  date: 'M2.8 4h10.4v9.2H2.8zM2.8 7h10.4M5.5 2.3v3M10.5 2.3v3',
  comment: 'M2.8 3h10.4v7.8H7.6l-3 2.4v-2.4H2.8z',
};

// Draws one of the fixed 16 by 16 icon shapes in this file.
function icon(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('class', 'icon icon-small');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

function statusLabel(status) {
  const [style, path] = STATUSES[status];
  return el('span', { class: `status status-${style}` }, icon(path), status);
}

// "Ana Petrova" becomes "AP".
function initials(name) {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((word) => [...word][0] || '').join('').toUpperCase();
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

  if (DEMO_MANAGER.email && DEMO_MANAGER.password) {
    $('#demo-email').textContent = DEMO_MANAGER.email;
    $('#demo-password').textContent = DEMO_MANAGER.password;
    $('#demo').hidden = false;
  }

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

// Overview (managers only) ---------------------------------------------
// Follow .claude/skills/dashboard-development/SKILL.md when changing this.

const REFRESH_MS = 15000;

async function countUseCases(status) {
  const { count, error } = await db.from('use_cases').select('id', { count: 'exact', head: true }).eq('status', status);
  if (error) throw error;
  return [status, count];
}

// Adds up one column of the company totals per tool or department, largest first.
function sumBy(totals, key, column) {
  const sums = new Map();
  for (const row of totals) sums.set(row[key], (sums.get(row[key]) || 0) + Number(row[column]));
  return [...sums].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// Bars for [name, value] pairs. The longest bar is the largest value.
function bars(rows, unit) {
  const max = Math.max(...rows.map(([, value]) => value));
  return rows.map(([name, value]) => {
    const bar = el('span', { class: 'bar' });
    bar.style.setProperty('--share', max ? value / max : 0);
    return el('li', {}, el('span', {}, name),
      el('span', { class: 'bar-track' }, bar, el('span', { class: 'bar-value' }, `${formatNumber(value)}${unit}`)));
  });
}

function renderOverview(totals, statusCounts) {
  const departments = sumBy(totals, 'department', 'hours_saved_per_week');
  const toolCounts = sumBy(totals, 'ai_tool', 'use_case_count');
  const total = departments.reduce((sum, [, hours]) => sum + hours, 0);

  const allUseCases = statusCounts.reduce((sum, [, count]) => sum + count, 0);

  $('#cards').replaceChildren(
    el('li', { class: 'card card-main' },
      $('#dial').content.cloneNode(true),
      el('p', { class: 'card-value' }, formatNumber(total)),
      el('p', { class: 'card-unit' }, `${total === 1 ? 'hour' : 'hours'} saved per week`),
      el('p', { class: 'soft small' }, 'Counts only use cases in use')),
    ...statusCounts.map(([status, count]) => {
      const part = el('span');
      part.style.setProperty('--share', allUseCases ? count / allUseCases : 0);
      return el('li', { class: 'card' },
        statusLabel(status),
        el('p', { class: 'card-value' }, String(count)),
        el('p', { class: 'soft small' }, count === 1 ? 'use case' : 'use cases'),
        el('div', { class: `meter meter-${STATUSES[status][0]}`, 'aria-hidden': 'true' }, part));
    }));

  $('#no-results').hidden = totals.length > 0;
  $('#results').hidden = !totals.length;
  if (!totals.length) return;

  $('#by-department').replaceChildren(...bars(departments, ' h'));
  $('#by-tool').replaceChildren(...bars(toolCounts, ''));

  const toolHours = sumBy(totals, 'ai_tool', 'hours_saved_per_week');
  const largestCell = Math.max(...totals.map((row) => Number(row.hours_saved_per_week)));
  const number = (text, style = '') => el('td', { class: `num ${style}` }, text);
  $('#matrix-head').replaceChildren(
    el('th', { scope: 'col' }, 'Department'),
    ...toolHours.map(([tool]) => el('th', { scope: 'col', class: 'num' }, tool)),
    el('th', { scope: 'col', class: 'num' }, 'Total'));
  $('#matrix-body').replaceChildren(...departments.map(([department, hours]) => el('tr', {},
    el('th', { scope: 'row' }, department),
    ...toolHours.map(([tool]) => {
      const cell = totals.find((row) => row.department === department && row.ai_tool === tool);
      if (!cell) return number('–');
      const box = number(formatNumber(cell.hours_saved_per_week));
      box.style.setProperty('--heat', largestCell ? cell.hours_saved_per_week / largestCell : 0);
      return box;
    }),
    number(formatNumber(hours), 'total'))));
  $('#matrix-foot').replaceChildren(el('th', { scope: 'row' }, 'Total'),
    ...toolHours.map(([, hours]) => number(formatNumber(hours))), number(formatNumber(total)));
}

async function startOverview() {
  let shown = '';
  let loading = false;

  async function load() {
    const [totals, statusCounts] = await Promise.all([
      run(db.rpc('get_company_totals')),
      Promise.all(Object.keys(STATUSES).map(countUseCases)),
    ]);
    const latest = JSON.stringify([totals, statusCounts]);
    if (latest !== shown) renderOverview(totals, statusCounts);
    shown = latest;
    $('#updated').textContent = `Updated at ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  }

  async function refresh() {
    if (document.hidden || loading) return;
    loading = true;
    try {
      await load();
      showMessage('');
    } catch (error) {
      // P0001: no longer a manager. 42501: signed out. Remove the numbers and start again.
      if (['P0001', '42501'].includes(error.code)) {
        $('#content').hidden = true;
        location.reload();
        return;
      }
      const text = 'Couldn’t update the numbers. Trying again soon.';
      if ($('#message').textContent !== text) showMessage(text);
    } finally {
      loading = false;
    }
  }

  await load();
  setInterval(refresh, REFRESH_MS);
  document.addEventListener('visibilitychange', refresh);
}

// Use cases ------------------------------------------------------------

const USE_CASE_COLUMNS = 'id, title, problem, ai_tool, department_id, hours_saved_per_week, status, manager_comment, created_at, '
  + 'department:departments!use_cases_department_id_fkey(name)';

const toolName = (useCase) => (useCase.ai_tool === 'Other' ? 'Other tool' : useCase.ai_tool);
const addedOn = (useCase) => `Added ${new Date(useCase.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;

const submitter = (useCase) => useCase.person?.full_name || 'someone without a name';

// One use case in a list. Shows who submitted it when that was loaded.
function useCaseItem(useCase, ...buttons) {
  return el('li', {},
    el('div', {},
      el('div', { class: 'title-line' }, el('h2', { class: 'item-title' }, useCase.title), statusLabel(useCase.status)),
      'person' in useCase
        ? el('p', { class: 'submitter' },
          el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(useCase.person?.full_name || '?')),
          `Submitted by ${submitter(useCase)}`)
        : null,
      el('p', { class: 'meta' },
        el('span', {}, icon(ICONS.tool), toolName(useCase)),
        el('span', {}, icon(ICONS.department), useCase.department.name),
        el('span', {}, icon(ICONS.date), addedOn(useCase))),
      el('p', { class: 'problem user-text' }, useCase.problem),
      useCase.manager_comment
        ? el('div', { class: 'comment' }, icon(ICONS.comment),
          el('p', { class: 'user-text' }, el('strong', {}, 'Manager’s comment: '), useCase.manager_comment))
        : null),
    el('p', { class: 'hours' },
      el('strong', {}, formatNumber(useCase.hours_saved_per_week)), ' ',
      el('span', { class: 'soft small' }, Number(useCase.hours_saved_per_week) === 1 ? 'hour per week' : 'hours per week')),
    el('div', { class: 'item-actions' }, ...buttons));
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
    return useCaseItem(useCase,
      el('button', { class: 'button button-secondary', type: 'button', 'aria-label': `Edit: ${useCase.title}`, onclick: () => openForm(useCase) }, 'Edit'),
      el('button', { class: 'button button-secondary', type: 'button', 'aria-label': `Delete: ${useCase.title}`, onclick: () => openDelete(useCase) }, 'Delete'));
  }

  async function load() {
    // Managers are allowed to read everyone's use cases, so always filter by owner here.
    const useCases = await run(db.from('use_cases')
      .select(USE_CASE_COLUMNS)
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

// Review (managers only) -----------------------------------------------

// Supabase returns at most 1,000 rows per request, so load page by page.
async function loadAllUseCases() {
  const pageSize = 1000;
  const all = [];
  let rows;
  do {
    rows = await run(db.from('use_cases')
      .select(`${USE_CASE_COLUMNS}, person:profiles!use_cases_user_id_fkey(full_name)`)
      .order('created_at', { ascending: false })
      .order('id')
      .range(all.length, all.length + pageSize - 1));
    all.push(...rows);
  } while (rows.length === pageSize);
  return all;
}

async function startReview() {
  const dialog = $('#review-dialog');
  const form = $('#review-form');
  const departmentFilter = $('#filter-department');
  const statusFilter = $('#filter-status');
  let useCases = [];
  let reviewing = null;

  function openReview(useCase) {
    reviewing = useCase;
    $('#review-dialog-title').textContent = useCase.title;
    $('#review-details').textContent = `Submitted by ${submitter(useCase)}. ${toolName(useCase)}, ${useCase.department.name}. ${addedOn(useCase)}.`;
    $('#review-problem').textContent = useCase.problem;
    form.elements.status.value = useCase.status;
    form.elements.comment.value = useCase.manager_comment || '';
    showMessage('', 'error', $('#review-message'));
    dialog.showModal();
  }

  function render() {
    const department = departmentFilter.value;
    const status = statusFilter.value;
    const shown = useCases.filter((useCase) => (!department || useCase.department_id === department)
      && (!status || useCase.status === status));

    $('#clear-filters').hidden = !department && !status;
    if (!useCases.length) $('#review-count').textContent = 'Nobody has added a use case yet.';
    else if (!shown.length) $('#review-count').textContent = 'No use cases match these filters.';
    else if (shown.length === useCases.length) $('#review-count').textContent = plural(shown.length, 'use case', 'use cases');
    else $('#review-count').textContent = `Showing ${shown.length} of ${plural(useCases.length, 'use case', 'use cases')}`;

    $('#review-list').hidden = !shown.length;
    $('#review-list').replaceChildren(...shown.map((useCase) => useCaseItem(useCase,
      el('button', { class: 'button button-secondary', type: 'button', 'aria-label': `Review: ${useCase.title}`, onclick: () => openReview(useCase) }, 'Review'))));
  }

  departmentFilter.addEventListener('change', render);
  statusFilter.addEventListener('change', render);
  $('#clear-filters').addEventListener('click', () => {
    departmentFilter.value = '';
    statusFilter.value = '';
    render();
    departmentFilter.focus();
  });
  $('#cancel-review').addEventListener('click', () => dialog.close());

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    withButton($('#save-review'), async () => {
      const status = form.elements.status.value;
      // The function sets both fields, so always send the comment, even if unchanged.
      await run(db.rpc('review_use_case', {
        use_case_id: reviewing.id, new_status: status, new_comment: form.elements.comment.value.trim(),
      }));
      dialog.close();
      showMessage(`Review saved. “${reviewing.title}” has the status ${status}.`, 'success');
      try {
        useCases = await loadAllUseCases();
        render();
      } catch {
        showMessage('Saved, but the list couldn’t be updated. Reload the page.');
      }
    }, $('#review-message'));
  });

  const departments = await run(db.from('departments').select('id, name').order('name'));
  departmentFilter.append(...departments.map(({ id, name }) => el('option', { value: id }, name)));
  useCases = await loadAllUseCases();
  render();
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
  const name = profile.full_name || session.user.email;
  $('#user-name').textContent = name;
  $('#user-initials').textContent = initials(name);
  $('#user-detail').textContent = isManager ? 'Manager' : department;
  document.querySelectorAll('[data-manager]').forEach((link) => { link.hidden = !isManager; });

  await { overview: startOverview, 'use-cases': startUseCases, review: startReview }[page](profile);
  $('#content').hidden = false;
}

// Going back after signing out must not show the old page from the browser's memory.
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

start()
  .catch((error) => showMessage(errorText(error)))
  .finally(() => { if ($('#loading')) $('#loading').hidden = true; });
