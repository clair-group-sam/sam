-- 12/12/2026 (Guillaume) · every project task has a reference, to cite it in a meeting, a mail or a note: <project code>-<number>,
-- e.g. T7AVG-014. The project code is the registration without its dash when the project is about an aircraft, otherwise
-- <entity>-P<year><number> (ASJMT-P2601). The number of a task never changes, even when the plan is reworked.
alter table projects add column if not exists code text;
alter table project_tasks add column if not exists num int;

create or replace function project_code_for(p projects) returns text language plpgsql as $$
declare base text; c text; n int := 1;
begin
  base := upper(regexp_replace(coalesce(p.pivot->>'aircraft_reg', ''), '[^A-Za-z0-9]', '', 'g'));
  if base = '' then
    select count(*) + 1 into n from projects x where x.entity = p.entity and x.id <> p.id and to_char(x.created_at, 'YY') = to_char(coalesce(p.created_at, now()), 'YY') and x.created_at < coalesce(p.created_at, now());
    base := p.entity::text || '-P' || to_char(coalesce(p.created_at, now()), 'YY') || lpad(n::text, 2, '0');
  end if;
  c := base; n := 2;
  while exists (select 1 from projects x where x.code = c and x.id <> p.id) loop c := base || '-' || n; n := n + 1; end loop;
  return c;
end $$;
create or replace function projects_code() returns trigger language plpgsql as $$
begin if new.code is null or new.code = '' then new.code := project_code_for(new); end if; new.code := upper(new.code); return new; end $$;
drop trigger if exists projects_code on projects;
create trigger projects_code before insert or update of code on projects for each row execute function projects_code();
update projects set code = project_code_for(projects) where code is null;
create unique index if not exists projects_code_unique on projects (code);

create or replace function project_tasks_num() returns trigger language plpgsql as $$
begin
  if new.num is null then
    perform pg_advisory_xact_lock(hashtext(new.project_id::text));
    select coalesce(max(num), 0) + 1 into new.num from project_tasks where project_id = new.project_id;
  end if;
  return new;
end $$;
drop trigger if exists project_tasks_num on project_tasks;
create trigger project_tasks_num before insert on project_tasks for each row execute function project_tasks_num();
with n as (select id, row_number() over (partition by project_id order by ord, created_at, id) as r from project_tasks where num is null)
  update project_tasks t set num = n.r + coalesce((select max(num) from project_tasks x where x.project_id = t.project_id), 0) from n where t.id = n.id;
create unique index if not exists project_tasks_num_unique on project_tasks (project_id, num);
