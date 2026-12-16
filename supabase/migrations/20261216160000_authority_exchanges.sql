-- PRJ · 16/12/2026 (Guillaume, T7-AVG): « Authorities – Forms & Exchanges » on the page of a project.
-- The order of the authorities of a project (drag and drop), the theme of a form set by hand, the exchanges recorded by hand
-- (the « Ask » tasks are exchanges too: one data, shown in Tasks and in the block of their authority).
alter table public.projects add column if not exists authority_order text[] not null default '{}';
alter table public.project_tasks add column if not exists theme text;

create table if not exists public.project_exchanges (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  authority text not null,                       -- SMAR, TM-CAD… (References › Authorities)
  link_id uuid,                                  -- the same exchange in the block of another authority
  at date not null default current_date,
  subject text not null,
  direction text not null default 'asked' check (direction in ('asked', 'received')),
  counterpart text,                              -- who at the authority
  status text not null default 'to_ask' check (status in ('to_ask', 'asked', 'answered')),
  question text, answer text, answered_at date,
  impacts uuid[] not null default '{}',          -- tasks / forms the answer changes (S.A.M. proposes, the owner validates)
  owner_role text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists project_exchanges_project on public.project_exchanges (project_id, authority, at);
alter table public.project_exchanges enable row level security;
alter table public.project_task_files add column if not exists exchange_id uuid references public.project_exchanges(id) on delete cascade;

-- T7-AVG: San Marino CAA first, then TM-CAD
update public.projects set authority_order = array['SMAR', 'TM-CAD'] where id::text like '80f3ce01-%' and authority_order = '{}';
