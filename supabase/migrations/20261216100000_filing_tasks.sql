-- PRJ · 16/12/2026 (Guillaume, T7-AVG): every application has its work in Tasks, « Prepare and file <forms> to <authority> ».
-- for_app: the application (a task of kind CAA application) this task prepares and files; one task per application.
-- checks: one sub-item to tick per form when the application groups several forms (SM 09 · SM 76A · SM 100).
alter table public.project_tasks
  add column if not exists for_app uuid references public.project_tasks(id) on delete set null,
  add column if not exists checks jsonb not null default '[]'::jsonb;
create unique index if not exists project_tasks_for_app_unique on public.project_tasks (for_app) where for_app is not null;

-- the official names of the San Marino forms (smar.aero › Forms) instead of « San Marino specific approval application »
update public.project_tasks set title = 'SM 04: Designated Airspace Approval (GA)'
  where link_kind = 'authority_file' and title ~* '^\s*(form\s+)?SM ?04\s*:' and title ~* 'specific approval';
update public.project_tasks set title = 'SM 05: All Weather Operation Approval (GA)'
  where link_kind = 'authority_file' and title ~* '^\s*(form\s+)?SM ?05\s*:' and title ~* 'specific approval';
update public.project_tasks set title = 'SM 30: CPDLC Approval'
  where link_kind = 'authority_file' and title ~* '^\s*(form\s+)?SM ?30\s*:' and title ~* 'specific approval';
