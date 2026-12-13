---
name: dashboard-development
description: How to build and change analytics in the AI Tracker, such as summary cards, charts, totals and tables. Use this whenever adding or editing anything on the manager Overview page (index.html, startOverview in app.js), adding a metric or chart anywhere in the app, or changing get_company_totals.
---

# Dashboard development

The dashboard is for managers deciding where AI helps the company. It should answer a question at a glance, show true numbers and stay current.

Work through these steps in order. Read `CLAUDE.md` first for the project rules.

## 1. Define the metric in words

Write one sentence saying what is counted and what is left out, before writing code. Put the important part of it on the page, next to the number.

- **Hours saved** counts only use cases with the status "In use".
- **Department** means the department on the use case, not on the person's profile.
- If a request is ambiguous (for example, whether "most used" means hours or number of use cases), choose the most literal meaning, label it on the page and tell the user.

## 2. Get the data safely

- Company totals come from the database function `get_company_totals()`. It returns one row per tool and department: `ai_tool`, `department`, `hours_saved_per_week`, `use_case_count`. Add up its rows instead of downloading every use case.
- To count rows, ask Supabase for the count only (`select('id', { count: 'exact', head: true })`). Never count downloaded rows: Supabase returns at most 1,000 per request.
- Numeric columns can arrive as text. Convert with `Number()` before adding.
- Access is enforced in the database. Hiding a link or page is not protection. A new company-wide function must check `is_manager()`, and have `execute` revoked from `public` and `anon`.
- Never edit a migration that has been run. Add a new file in `supabase/migrations/`, and tell the user they must run it.

## 3. Pick the form

| Question | Form |
|---|---|
| How much in total? | Summary card with one large number |
| How many in each state? | One summary card per status, with its status label and a thin meter for its share of all use cases |
| Which is biggest? | Horizontal bars, sorted largest first |
| How do two categories combine? | Table with totals, cells tinted teal by size (`--heat`) |

- Do not use pie, doughnut, 3D or two-axis charts.
- Do not add a chart library. Bars are HTML and CSS (`.bars`), drawn by `bars()` in `app.js`.

## 4. Draw it

- Use the CSS variables in `styles.css`. Chart bars are always the accent colour. Green, amber and red are only for statuses.
- Every bar shows its name and value as text, so colour or length is never the only cue.
- Bars start at zero. Each chart has its own scale, because charts may have different units. State the unit under the chart title.
- Sort by value, then by name, so ties do not jump around between updates.
- Show every status, including those at 0.
- Round only for display, to at most two decimals, and after adding up.

## 5. Handle every state

- **Loading**: keep the page's "Loading…" text until all numbers are ready.
- **Empty**: say what is missing and how it gets filled. Do not show empty charts or divide by zero.
- **Failed update**: keep the last numbers and show a message. Clear it after the next success.
- **Access lost** (signed out or no longer a manager): remove the numbers from the screen at the next update, and never keep showing them behind an error message.

## 6. Keep it current

Load everything through one function. Call it when the page opens, on a timer while the tab is visible, and when the user returns to the tab. Do not start a new load while one is running. Redraw only when the data changed, so the page does not flicker.

## 7. Check before finishing

- [ ] Totals on the page match sums worked out by hand from test data
- [ ] The total equals the sum of the departments
- [ ] Idea, Testing and Rejected add nothing to hours saved
- [ ] Adding, editing, deleting and reviewing a use case each change the dashboard without a reload
- [ ] An employee cannot open the page, and the database refuses them directly
- [ ] Empty, failed and access-lost states work
- [ ] It fits a 375px wide phone, and you have looked at a screenshot
- [ ] `CLAUDE.md` describes any new metric or rule
