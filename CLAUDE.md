# AI Tracker

A simple web app where employees log the ways they use AI at work and a manager reviews them. It shows how many hours per week AI saves the company, by tool and by department.

## Current stage: working app

Plain HTML, CSS and JavaScript in the browser, with Supabase for sign-in and data. No framework, build step or server of our own. Do not add any without asking.

- GitHub: https://github.com/VedaNarashanova/AI-Usage-Tracker
- Supabase project ID: `xpgipdvnleyvjumlnesl`

**The analytics dashboard is not updated yet.** Authentication, the employee dashboard (`use-cases.html`) and manager review (`review.html`) use the new database. `index.html` is switched off in `start()` in `app.js`, because `startOverview` still uses the old design (`get_overview`). Rewrite it to use `get_company_totals`, then switch it back on.

## Users

- **Employee**: adds, edits and deletes their own use cases, and sees their status. Cannot see the dashboard or company totals.
- **Manager**: reads all use cases, sets their status and comment, and sees the dashboard with company totals.

## Pages

| File | Purpose |
|---|---|
| `index.html` | Dashboard (managers only): total hours saved per week, by tool and by department |
| `use-cases.html` | Employee dashboard: the user's own use cases, newest first, with add, edit and delete |
| `review.html` | Managers only: everyone's use cases, with filters, status and comments |
| `login.html` | Sign in or create an account |
| `app.js` | All behaviour, one `start…` function per page, chosen by `data-page` on `<body>` |
| `styles.css` | All styling, shared by every page |
| `supabase/migrations/` | Database schema: tables, access rules and functions, as migration files |
| `supabase/make-manager.sql` | Makes an existing account a manager |

Run locally with `npx serve -l 3000`, then open http://localhost:3000. Port 3000 matches Supabase's default address for email confirmation links.

## Data and security

- The key in `app.js` is the public (publishable) key. Never commit a secret or `service_role` key.
- The browser is not trusted: every permission must be enforced in the database, not only hidden in the page.
- RLS is on for every table. `status` and `manager_comment` change only through `review_use_case`, and company totals come from `get_company_totals`. Both are for managers only.
- New accounts are always employees. Managers are set with `make-manager.sql`.
- Show user text with `textContent` (the `el()` helper does this), never `innerHTML`.
- The lists of tools and departments are set in the migration. The HTML forms must match them.
- Once a migration has been run, never edit it. Put changes in a new file in `supabase/migrations/`.

## How it works

A **use case** is one way a person uses AI, or wants to. It has a title, the problem it solves, a tool, a department, hours saved per week, a status and an optional manager comment.

Statuses: **Idea** (default), **Testing**, **In use**, **Rejected**. Only managers change the status.

**Only use cases that are "In use" count** towards hours saved.

## Employee dashboard rules

- Employees land here after signing in and are sent here from manager pages. Managers can use it for their own use cases.
- Always filter by `user_id`: managers are allowed to read everyone's rows.
- Title, problem, tool, department and hours are required. The form checks them and shows errors next to each field; the database enforces them too.
- The form limits hours to 0–168 and the length of text. The database only requires hours of 0 or more.
- Status and manager comment are shown but never sent. The database refuses them.

## Manager review rules

- Shows every use case, newest first, with who submitted it. The department filter uses the use case's department, not the person's.
- Reviews are saved only through `review_use_case`, which sets status and comment together. Always send the current comment, or it is cleared.
- Managers cannot edit or delete other people's use cases.
- Employees who open the page are sent to `use-cases.html`. The database also refuses them.
- Both lists are drawn by `useCaseItem()` in `app.js`.

## Assumptions to confirm

- Managers can review their own use cases.
- Employees can still edit a use case after it has been reviewed.
- Anyone with the app's address can create an account. Not limited to company emails yet.

## Design rules

- Clean, simple, professional: white background, thin dividing lines, one accent colour, generous spacing.
- Colours, spacing and fonts are CSS variables at the top of `styles.css`. Reuse them; avoid inline styles, except `--share` on chart bars.
- Accent colour is for actions, links and chart bars. Green, amber and red are only for statuses, always with an icon and a label.
- Chart bars share one scale across both charts and always show their value.
- Use plain words, sentence case, and the same term everywhere ("use case", "hours saved", "status").
- Use semantic HTML, label every field, keep focus visible, and make pages work at phone width.
