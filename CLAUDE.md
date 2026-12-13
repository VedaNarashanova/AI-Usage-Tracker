# AI Tracker

A simple web app where employees log the ways they use AI at work and a manager reviews them. It shows how many hours per week AI saves the company, by tool and by department.

## Current stage: working app

Plain HTML, CSS and JavaScript in the browser, with Supabase for sign-in and data. No framework, build step or server of our own. Do not add any without asking.

- GitHub: https://github.com/VedaNarashanova/AI-Usage-Tracker
- Supabase project ID: `xpgipdvnleyvjumlnesl`
- Live app: https://aiusagetracker.netlify.app

Every page uses the Supabase database.

## Users

- **Employee**: adds, edits and deletes their own use cases, and sees their status. Cannot see the dashboard or company totals.
- **Manager**: reads all use cases, sets their status and comment, and sees the dashboard with company totals.

## Pages

Everything the browser needs is in `public/`. File names without a folder in this document (such as `app.js`) mean files in `public/`.

| File | Purpose |
|---|---|
| `index.html` | Overview, managers only: the analytics dashboard |
| `use-cases.html` | Employee dashboard: the user's own use cases, newest first, with add, edit and delete |
| `review.html` | Managers only: everyone's use cases, with filters, status and comments |
| `login.html` | Sign in or create an account |
| `app.js` | All behaviour, one `start…` function per page, chosen by `data-page` on `<body>` |
| `styles.css` | All styling, shared by every page |
| `fonts/`, `favicon.svg` | The Onest font with its licence, and the logo |
| `_redirects` | Netlify rule: an address with no matching file opens `index.html` |
| `netlify.toml` (project root) | Tells Netlify to publish `public/` |
| `supabase/migrations/` | Database schema: tables, access rules and functions, as migration files |
| `supabase/make-manager.sql` | Makes an existing account a manager |
| `supabase/seed.sql` | Sample data: 5 made-up employees and 15 use cases. Safe to run twice, and says how to remove it |
| `.env.example` | Names of the required settings, without values |
| `.claude/skills/dashboard-development/` | Claude skill. Use it for any work on the dashboard, charts or metrics |

Run locally with `npx serve public -l 3000`, then open http://localhost:3000. Port 3000 matches Supabase's default address for email confirmation links. `serve` does not read `_redirects`, so unknown addresses show a 404 locally but not on Netlify.

## Hosting

- Netlify publishes only `public/`, with no build command. Keep documentation, SQL and settings files out of `public/`: everything in it can be opened by anyone.
- `public/_redirects` contains `/* /index.html 200`, as the assignment requires. Existing files are served first, so the other pages are not affected.
- `index.html` has `<base href="/">`. Without it, an unknown address with a folder in it, such as `/foo/bar`, opens without styling and gets stuck. Keep it above every link and script in the `<head>`.
- The environment variables set in Netlify have no effect, because there is no build step.

## Data and security

- The key in `app.js` is the public (publishable) key. Never commit a secret or `service_role` key.
- The browser is not trusted: every permission must be enforced in the database, not only hidden in the page.
- RLS is on for every table. `status` and `manager_comment` change only through `review_use_case`, and company totals come from `get_company_totals`. Both are for managers only.
- `.env` files are ignored by Git. The app has no build step and does not read them: the project URL and public key are set at the top of `app.js`.
- `DEMO_MANAGER` in `app.js` is shown to everyone on the sign-in page. It is a working manager login, made public on purpose so the assessor can try the manager pages. If that account's password changes, update it here. Empty both values to hide the box, and change the password once the assessment is over.
- Sample employees use `@sample.example.com` addresses and have no password. Never use real names or data in `seed.sql`.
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

## Dashboard rules

Before changing the dashboard, load the `dashboard-development` skill (type `/dashboard-development`) and finish with its checklist.

- Shows total hours saved per week, use cases by status, hours saved by department, most used AI tools, and a table of hours by department and tool.
- Hours and tools come from `get_company_totals`, so they count only "In use". Status cards count every use case.
- "Most used" means the number of use cases in use, not hours.
- Updates every 15 seconds while the tab is visible, and when the user returns to the tab. Supabase Realtime is not used.
- If the user signs out or stops being a manager, the numbers are removed at the next update.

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

- Modern and calm: a dark petrol sidebar, a light workspace, and white panels with soft corners. Below 900px the sidebar becomes a bar at the top.
- Colours, spacing, corners and fonts are CSS variables at the top of `styles.css`. Reuse them; avoid inline styles, except the values `--share` and `--heat` that `app.js` sets for charts.
- Lime is the brand highlight. Use it only on petrol: the logo, the active menu icon, the user's initials and the total hours.
- Teal (`--accent`) is for buttons, links and chart bars. Grey, amber, green and red are only for statuses, always with an icon and a label. Red and green are also used for error and success messages.
- The clock dial stands for time saved. It is decoration, on the sign-in page and the total card only.
- The font is Onest, stored in `fonts/`. It covers Latin and Cyrillic. Do not load fonts or icons from other sites.
- Icons are simple line drawings, 20px in the HTML and 16px in `app.js` (`icon()`), always next to a text label.
- Each chart has its own scale, starting at zero. Bars always show their value, and the unit is stated under the chart title.
- Use plain words, sentence case, and the same term everywhere ("use case", "hours saved", "status").
- Every page has the same footer, with a link to the GitHub repository.
- Use semantic HTML, label every field, keep focus visible, keep text contrast at 4.5 or more, and check pages from 320px to 1920px wide.
