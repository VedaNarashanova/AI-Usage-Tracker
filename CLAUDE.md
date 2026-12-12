# AI Tracker

A simple web app where employees log the ways they use AI at work and a manager reviews them. It shows how many hours per week AI saves the company, by tool and by department.

## Current stage: working app

Plain HTML, CSS and JavaScript in the browser, with Supabase for sign-in and data. No framework, build step or server of our own. Do not add any without asking.

- GitHub: https://github.com/VedaNarashanova/AI-Usage-Tracker
- Supabase project ID: `xpgipdvnleyvjumlnesl`

## Users

- **Employee**: logs a way they use AI and sees the status of their own entries.
- **Manager**: approves entries or sends them back with a note.

## Pages

| File | Purpose |
|---|---|
| `index.html` | Overview: total hours saved per week, by tool and by department |
| `log.html` | Employee: form to log an AI use, and a list of their entries |
| `review.html` | Manager: entries waiting for review, and recent decisions |
| `login.html` | Sign in or create an account |
| `app.js` | All behaviour, one `start…` function per page, chosen by `data-page` on `<body>` |
| `styles.css` | All styling, shared by every page |
| `supabase/schema.sql` | Tables, access rules and functions. Run once in the Supabase SQL Editor |
| `supabase/make-manager.sql` | Makes an existing account a manager |

Run locally with `npx serve -l 3000`, then open http://localhost:3000. Port 3000 matches Supabase's default address for email confirmation links.

## Data and security

- The key in `app.js` is the public (publishable) key. Never commit a secret or `service_role` key.
- The browser is not trusted: every permission must be enforced in the database, not only hidden in the page.
- Users cannot update tables directly. Reviewing, resubmitting and company totals go through the functions `review_entry`, `resubmit_entry` and `get_overview`.
- New accounts are always employees. Managers are set with `make-manager.sql`.
- Show user text with `textContent` (the `el()` helper does this), never `innerHTML`.
- The lists of tools and departments exist in both the HTML forms and `schema.sql`. Change both together.
- After `schema.sql` has been run, make database changes in a new SQL file rather than editing it.

## How it works

An **entry** is one recurring way a person uses AI. It has a person, department, task, tool, hours saved per week, an explanation of the estimate, and a status.

Statuses: **Waiting** (submitted, not reviewed), **Approved**, **Sent back** (the manager left a note; the employee can change it and resubmit).

**Only approved entries count** towards the hours saved. The company total is the sum of hours per week across approved entries.

## Assumptions to confirm

- Employees estimate their own hours; the manager checks the estimate.
- One entry has one tool. Department comes from the employee's profile, not the form.
- Managers review every department, and can approve their own entries.
- Everyone signed in can see company totals; only managers see other people's entries.
- Anyone with the app's address can create an account. Not limited to company emails yet.
- Not decided: how old entries get refreshed or retired.

## Design rules

- Clean, simple, professional: white background, thin dividing lines, one accent colour, generous spacing.
- Colours, spacing and fonts are CSS variables at the top of `styles.css`. Reuse them; avoid inline styles, except `--share` on chart bars.
- Accent colour is for actions, links and chart bars. Green, amber and red are only for statuses, always with an icon and a label.
- Chart bars share one scale across both charts and always show their value.
- Use plain words, sentence case, and the same term everywhere ("hours saved", "entry", "send back").
- Use semantic HTML, label every field, keep focus visible, and make pages work at phone width.
