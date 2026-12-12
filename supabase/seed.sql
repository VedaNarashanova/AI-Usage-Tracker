-- AI Tracker: sample data for demonstrations.
-- Run after the migration, by pasting this whole file into the SQL Editor.
--
-- Adds 5 made-up employees (one per department) and 15 use cases. It never
-- changes or deletes existing data, and running it twice adds nothing new.
-- The sample employees have no password, so nobody can sign in as them.
--
-- To remove the sample data later, run this on its own:
--   delete from auth.users where email like '%@sample.example.com';

begin;

-- The sign-up trigger creates each profile, with the role "employee".
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000', s.id::uuid, 'authenticated', 'authenticated', s.email, '', now(),
  '{"provider": "email", "providers": ["email"]}'::jsonb,
  jsonb_build_object('full_name', s.full_name, 'department', s.department),
  now() - interval '60 days', now(), '', '', '', ''
from (values
  ('5a3b1e00-0000-4000-8000-000000000001', 'elena.petrova@sample.example.com', 'Elena Petrova', 'Marketing'),
  ('5a3b1e00-0000-4000-8000-000000000002', 'tom.becker@sample.example.com', 'Tom Becker', 'Sales'),
  ('5a3b1e00-0000-4000-8000-000000000003', 'aisha.rahman@sample.example.com', 'Aisha Rahman', 'Finance'),
  ('5a3b1e00-0000-4000-8000-000000000004', 'grace.kim@sample.example.com', 'Grace Kim', 'HR'),
  ('5a3b1e00-0000-4000-8000-000000000005', 'lucas.meyer@sample.example.com', 'Lucas Meyer', 'IT')
) as s (id, email, full_name, department)
on conflict (id) do nothing;

insert into public.use_cases (
  id, user_id, title, problem, ai_tool, department_id,
  hours_saved_per_week, status, manager_comment, created_at, updated_at
)
select
  ('5a3b1e00-0000-4000-9000-' || lpad(s.n::text, 12, '0'))::uuid, p.id, s.title, s.problem, s.ai_tool, d.id,
  s.hours, s.status, s.comment, now() - s.days * interval '1 day', now() - s.days * interval '1 day'
from (values
  (1, 'elena.petrova', 'Marketing', 'Drafting the weekly newsletter', 'Writing the first draft took most of Monday morning. Claude drafts it from our notes and I edit.', 'Claude', 3, 'In use', 'Great result. Please share your prompt with the team.', 48),
  (2, 'elena.petrova', 'Marketing', 'Turning webinars into blog posts', 'Recordings were rarely reused because summarising an hour of video took too long.', 'Gemini', 2.5, 'In use', null, 35),
  (3, 'elena.petrova', 'Marketing', 'Creating images for social posts', 'We wait days for simple graphics from the design agency.', 'ChatGPT', 1.5, 'Testing', 'Check the image rights before we publish any of these.', 12),
  (4, 'tom.becker', 'Sales', 'Researching accounts before first calls', 'Reading a company’s website and news took about 20 minutes per call.', 'ChatGPT', 4, 'In use', 'Useful for the whole team.', 41),
  (5, 'tom.becker', 'Sales', 'Writing follow-up emails', 'Follow-ups were often sent late because each one was written from scratch.', 'Copilot', 2, 'In use', null, 27),
  (6, 'tom.becker', 'Sales', 'Sending contract terms to a chatbot for review', 'Legal review of small contracts takes up to a week.', 'Other', 3, 'Rejected', 'Contracts are confidential and must not go into tools we haven’t approved.', 20),
  (7, 'aisha.rahman', 'Finance', 'Building Excel formulas for month-end', 'Complex formulas took hours of trial and error at every month-end.', 'Copilot', 2, 'In use', 'Saves the most in the last week of the month.', 44),
  (8, 'aisha.rahman', 'Finance', 'Explaining budget differences', 'Writing a short explanation for every budget line is slow and repetitive.', 'Claude', 1.5, 'Testing', null, 15),
  (9, 'aisha.rahman', 'Finance', 'Sorting supplier invoices by category', 'Invoices are sorted by hand, and mistakes are only found at month-end.', 'Gemini', 3.5, 'Idea', null, 4),
  (10, 'grace.kim', 'HR', 'Writing job adverts', 'Each advert started from an old one and needed several rounds of changes.', 'Claude', 1, 'In use', null, 38),
  (11, 'grace.kim', 'HR', 'Answering common policy questions', 'The same questions about leave and expenses arrive every day.', 'ChatGPT', 2.5, 'Testing', 'Start with the leave policy only and check every answer.', 9),
  (12, 'grace.kim', 'HR', 'Ranking job applicants automatically', 'Reading every application for popular roles takes several days.', 'Other', 5, 'Rejected', 'The risk of unfair decisions is too high. People must review applications.', 23),
  (13, 'lucas.meyer', 'IT', 'Writing unit tests', 'Older services had few tests because writing them took too long.', 'Copilot', 5, 'In use', 'Clear benefit. Keep reviewing the tests before merging.', 50),
  (14, 'lucas.meyer', 'IT', 'Summarising support tickets', 'Handing over long tickets between shifts meant rereading the whole thread.', 'Claude', 3.5, 'In use', null, 30),
  (15, 'lucas.meyer', 'IT', 'Drafting system documentation', 'Documentation is out of date because nobody has time to write it.', 'Gemini', 0, 'Idea', null, 2)
) as s (n, person, department, title, problem, ai_tool, hours, status, comment, days)
join auth.users u on u.email = s.person || '@sample.example.com'
join public.profiles p on p.id = u.id
join public.departments d on d.name = s.department
on conflict (id) do nothing;

commit;

-- Shows what is now in the database: expect 15 sample use cases.
select d.name as department, count(*) as sample_use_cases,
  coalesce(sum(u.hours_saved_per_week) filter (where u.status = 'In use'), 0) as hours_in_use
from public.use_cases u
join public.departments d on d.id = u.department_id
join auth.users a on a.id = u.user_id
where a.email like '%@sample.example.com'
group by d.name
order by d.name;
