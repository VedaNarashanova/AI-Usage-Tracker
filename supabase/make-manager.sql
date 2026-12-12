-- Make someone a manager. They need to create their account in the app first.
-- Replace the email address, then run this in the Supabase SQL Editor.

update public.profiles set role = 'manager'
where id = (select id from auth.users where email = lower('name@example.com'))
returning full_name, role;
