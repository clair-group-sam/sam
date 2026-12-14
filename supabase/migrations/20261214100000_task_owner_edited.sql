-- PRJ · 14/12 (Guillaume, T7-AVG): the wording of a task corrected by hand (title, detail, linked object) is kept by the next reworks of S.A.M.
alter table public.project_tasks add column if not exists owner_edited boolean not null default false;
-- the two corrections already made by hand on T7-AVG
update public.project_tasks set owner_edited = true where title ilike '%B.09 NCC MEL%' or detail ilike '%B.09 NCC MEL%' or title ilike '%no EFB manual revision%';
