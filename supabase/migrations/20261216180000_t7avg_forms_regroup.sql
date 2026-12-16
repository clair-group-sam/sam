-- T7-AVG (16/12/2026, Guillaume): the forms of San Marino as they are filed.
-- 1. T7AVG-011 « SM 113, SM 01, SM 01A, SM 27 » becomes three applications: SM 113 (keeps T7AVG-011), SM 01 + SM 01A, SM 27.
--    The new ones wait for what 011 waited for, except a task naming another of the forms; what waited for 011 waits for them too.
-- 2. SM 04, SM 05, SM 06, SM 30, SM 138 (T7AVG-012, -044, -045, -046, -047) become one application (keeps T7AVG-012), one item
--    per form on its filing task. The links, documents and filing tasks of the four others move to it; the four rows are then
--    deleted, only if none has a CAA file, a date sent or a status other than To do. No status changes.
do $$
declare pid uuid; a record; n1 uuid; n27 uuid; g record; o uuid; others uuid[]; f uuid;
begin
  select id into pid from public.projects where id::text like '80f3ce01-%'; if pid is null then return; end if;

  -- 1 · split 011
  select * into a from public.project_tasks where project_id = pid and num = 11 and link_kind = 'authority_file' and title ~* 'SM ?27' and title ~* 'SM ?113';
  if a.id is not null then
    insert into public.project_tasks (project_id, phase_id, ord, key, title, detail, owner_role, owner_person, days, status, link_kind, link_ref, kind, started_at)
      values (pid, a.phase_id, a.ord, 'app_sm01', 'SM 01, SM 01A: Registration of Aircraft, with the Ultimate Beneficial Owner (UBO) declaration',
        'SMAR is asked to register T7-AVG in the name of its new owner; the UBO declaration comes with it.', a.owner_role, a.owner_person, a.days, a.status, 'authority_file', a.link_ref, a.kind, a.started_at) returning id into n1;
    insert into public.project_tasks (project_id, phase_id, ord, key, title, detail, owner_role, owner_person, days, status, link_kind, link_ref, kind, started_at)
      values (pid, a.phase_id, a.ord, 'app_sm27', 'SM 27: Domiciled Representative',
        'The representative of the new owner domiciled in San Marino is declared to SMAR.', a.owner_role, a.owner_person, a.days, a.status, 'authority_file', a.link_ref, a.kind, a.started_at) returning id into n27;
    update public.project_tasks set title = 'SM 113: Change of Aircraft Details', detail = 'SMAR is asked to record the new owner and Astonjet Ltd as operator in the details of T7-AVG.', updated_at = now() where id = a.id;
    -- what 011 waited for (its filing task apart): naming SM 27 → SM 27 only; naming SM 01 / UBO → SM 01 only; else all three
    insert into public.project_task_deps (task_id, depends_on)
      select x.n, d.depends_on from public.project_task_deps d join public.project_tasks t on t.id = d.depends_on
      cross join lateral (values (n1, (t.title !~* 'SM ?27')), (n27, (t.title !~* 'SM ?01A?\M|UBO'))) as x(n, keep)
      where d.task_id = a.id and t.for_app is distinct from a.id and x.keep on conflict do nothing;
    delete from public.project_task_deps d using public.project_tasks t where d.task_id = a.id and t.id = d.depends_on and t.for_app is distinct from a.id and (t.title ~* 'SM ?27' or t.title ~* 'SM ?01A?\M|UBO');
    -- what waited for 011 (but its filing task) waits for the two new ones too
    insert into public.project_task_deps (task_id, depends_on)
      select d.task_id, x.n from public.project_task_deps d join public.project_tasks t on t.id = d.task_id cross join (values (n1), (n27)) as x(n)
      where d.depends_on = a.id and t.for_app is distinct from a.id on conflict do nothing;
    insert into public.audit_log (actor, entity, object_type, object_id, action, after)
      select null, p.entity, 'project', pid, 'project_forms_regrouped', jsonb_build_object('split', a.title, 'into', jsonb_build_array('SM 113', 'SM 01, SM 01A', 'SM 27')) from public.projects p where p.id = pid;
  end if;

  -- 2 · SM 04 · SM 05 · SM 06 · SM 30 · SM 138 as one application
  select * into g from public.project_tasks where project_id = pid and num = 12 and link_kind = 'authority_file' and title ~* '^\s*SM ?04\s*:';
  select array_agg(id) into others from public.project_tasks where project_id = pid and num in (44, 45, 46, 47) and link_kind = 'authority_file' and title ~* '^\s*SM ?(05|06|30|138)\s*:';
  if g.id is not null and coalesce(array_length(others, 1), 0) = 4
     and not exists (select 1 from public.project_tasks where id = any(others) and (link_id is not null or sent_at is not null or status <> 'todo')) then
    update public.project_tasks set title = 'SM 04, SM 05, SM 06, SM 30, SM 138: Specific approvals (designated airspace, all weather operations, EFB, CPDLC, PBCS)',
      detail = 'SMAR is asked to grant Astonjet Ltd the specific approvals of T7-AVG: designated airspace (SM 04), all weather operations (SM 05), EFB (SM 06), CPDLC (SM 30) and PBCS (SM 138).', updated_at = now() where id = g.id;
    insert into public.project_task_deps (task_id, depends_on) select g.id, d.depends_on from public.project_task_deps d join public.project_tasks t on t.id = d.depends_on
      where d.task_id = any(others) and d.depends_on <> g.id and not (d.depends_on = any(others)) and (t.for_app is null or not (t.for_app = any(others))) on conflict do nothing;
    insert into public.project_task_deps (task_id, depends_on) select d.task_id, g.id from public.project_task_deps d join public.project_tasks t on t.id = d.task_id
      where d.depends_on = any(others) and d.task_id <> g.id and t.for_app is null and not (d.task_id = any(others)) on conflict do nothing;
    update public.project_task_files set task_id = g.id where task_id = any(others);
    -- the filing task: the one of 012, else the first of the others; the rest go (only if untouched)
    select id into f from public.project_tasks where for_app = g.id;
    if f is null then select id into f from public.project_tasks where for_app = any(others) order by num limit 1; if f is not null then update public.project_tasks set for_app = null where id = f; update public.project_tasks set for_app = g.id where id = f; end if; end if;
    delete from public.project_tasks t where t.for_app = any(others) and t.status = 'todo' and not exists (select 1 from public.project_task_files x where x.task_id = t.id);
    update public.project_tasks set for_app = null where for_app = any(others);
    if f is not null then
      update public.project_tasks set title = 'Prepare and file SM 04 · SM 05 · SM 06 · SM 30 · SM 138 to SMAR: Specific approvals', days = greatest(coalesce(days, 2), 3),
        checks = '[{"label":"SM 04","done":false},{"label":"SM 05","done":false},{"label":"SM 06","done":false},{"label":"SM 30","done":false},{"label":"SM 138","done":false}]'::jsonb, updated_at = now() where id = f;
      insert into public.project_task_deps (task_id, depends_on) select g.id, f where not exists (select 1 from public.project_task_deps where task_id = g.id and depends_on = f);
    end if;
    delete from public.project_tasks where id = any(others);
    insert into public.audit_log (actor, entity, object_type, object_id, action, after)
      select null, p.entity, 'project', pid, 'project_forms_regrouped', jsonb_build_object('merged_into', 'T7AVG-012', 'forms', jsonb_build_array('SM 04', 'SM 05', 'SM 06', 'SM 30', 'SM 138')) from public.projects p where p.id = pid;
  end if;
end $$;
