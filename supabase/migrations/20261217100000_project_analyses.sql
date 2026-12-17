-- 17/12/2026 (Guillaume, 9HMAF) · « Ask S.A.M. » on a decision or a question of a project: the analysis S.A.M. gives from the
-- texts it holds (Easy Access Rules loaded, published manuals of the entity). A record, kept under the decision; the answer of
-- the project stays the one the person writes. One row per request; the page shows the latest per question.
create table if not exists project_analyses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  task_id uuid references project_tasks(id) on delete cascade,   -- null = a decision of the summary
  subject text not null,                                          -- the question, folded (lower case, one space), to find it again
  question text not null,
  verdict text not null check (verdict in ('rules','depends','internal','no_text')),
  answer text,
  reasoning text,
  missing text,
  cites jsonb not null default '[]'::jsonb,
  searched jsonb not null default '{}'::jsonb,
  model text,
  asked_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists project_analyses_project on project_analyses (project_id, created_at desc);
alter table project_analyses enable row level security;
drop policy if exists pan_scope on project_analyses;
create policy pan_scope on project_analyses for select to authenticated using (exists (select 1 from projects p where p.id = project_id and p.entity = any(my_entities())));
