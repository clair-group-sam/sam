-- PRJ · 14/12 (Guillaume, T7-AVG): a task never starts without an action of its owner, and every change of status is logged
-- (who, when, by hand or automatic) so that it can be explained in audit.

alter table public.project_tasks
  add column if not exists status_by uuid,            -- who changes the status in this update (read and cleared by the trigger)
  add column if not exists status_mode text,          -- 'manual' (a person) | 'auto' (S.A.M.); empty = automatic
  add column if not exists status_reason text,
  add column if not exists unlinked_ids uuid[] not null default '{}', -- objects detached from the task by hand: never bound again
  add column if not exists link_title text;           -- the title of a manual still to create (link_ref = its code)

create table if not exists public.project_task_status_log (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.project_tasks(id) on delete cascade,
  project_id uuid not null,
  at timestamptz not null default now(),
  actor uuid,
  from_status text,
  to_status text not null,
  mode text not null check (mode in ('manual', 'auto')),
  reason text
);
create index if not exists project_task_status_log_task on public.project_task_status_log (task_id, at);
create index if not exists project_task_status_log_project on public.project_task_status_log (project_id, at);
alter table public.project_task_status_log enable row level security;

create or replace function public.project_task_status_logger() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    insert into public.project_task_status_log (task_id, project_id, actor, from_status, to_status, mode, reason)
    values (new.id, new.project_id, new.status_by, old.status, new.status, case when new.status_mode = 'manual' then 'manual' else 'auto' end, new.status_reason);
  end if;
  new.status_by := null; new.status_mode := null; new.status_reason := null;
  return new;
end $$;
drop trigger if exists project_task_status_log on public.project_tasks;
create trigger project_task_status_log before update on public.project_tasks for each row execute function public.project_task_status_logger();

-- T7-AVG: T7AVG-029, -052 and -055 were set In progress by S.A.M. when it opened the drafts of their manuals by itself
-- (OM-C-NCC Iss 1 Rev 04, MEL-NCC-GLEX Iss 1 Rev 01). The automatic start is recorded, then the task goes back to To do and the
-- draft is detached from it (the draft itself stays in Documents, untouched).
with t as (
  select pt.* from public.project_tasks pt join public.projects p on p.id = pt.project_id
  where p.id::text like '80f3ce01-%' and pt.num in (29, 52, 55) and pt.link_kind = 'manual' and pt.status = 'in_progress'
)
insert into public.project_task_status_log (task_id, project_id, at, actor, from_status, to_status, mode, reason)
select t.id, t.project_id, coalesce(t.started_at::timestamptz, t.updated_at), null, 'todo', 'in_progress', 'auto', 'S.A.M. opened the draft of the linked manual by itself (behaviour removed 14/12)' from t;

update public.project_tasks pt set
  status = 'todo', started_at = null,
  unlinked_ids = case when pt.link_id is null then pt.unlinked_ids else array_append(pt.unlinked_ids, pt.link_id) end,
  link_id = null, updated_at = now(),
  status_mode = 'manual', status_reason = 'Back to To do: started by S.A.M. without its owner; draft detached (correction asked by the CMM, 14/12)'
from public.projects p
where p.id = pt.project_id and p.id::text like '80f3ce01-%' and pt.num in (29, 52, 55) and pt.link_kind = 'manual' and pt.status = 'in_progress';
