-- 11/12/2026 (Guillaume) · project "Integration of Global XRS T7-AVG operated NCC by Astonjet Ltd": corrections of what S.A.M. had
-- proposed. One application = one official form, with its official name; the authority of the San Marino forms is the SMAR.
do $$
declare pid uuid := '80f3ce01-0032-4de1-8105-1418c14acf74'; who uuid; eq record; sm13 uuid; cofa uuid;
begin
  if not exists (select 1 from projects where id = pid) then return; end if;
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;

  -- the aircraft of the project (was empty)
  update projects set pivot = coalesce(pivot, '{}'::jsonb) || jsonb_build_object('aircraft_type', 'BD-700-1A10', 'aircraft_reg', 'T7-AVG'), updated_at = now()
    where id = pid and coalesce(pivot->>'aircraft_reg', '') = '';

  -- SM 64A is the nomination of the Airworthiness Coordinator; the CAMO contract is one of its attachments
  update project_tasks set title = 'SM 64A: Nominated Airworthiness Coordinator',
    detail = 'SMAR is asked to accept the person Astonjet Ltd nominates as Airworthiness Coordinator for T7-AVG; the CAMO contract is attached to the form.', updated_at = now()
    where project_id = pid and title ilike 'SM 64A%' and title not ilike '%Nominated Airworthiness Coordinator%';

  -- SM 09, SM 76A, SM 100 are the equipment forms; the certificate of airworthiness is an application of its own
  update project_tasks set title = 'SM 09, SM 76A, SM 100: Equipment forms: ELT, CAR OPS 2A equipment statement, radio',
    detail = 'SMAR is given the ELT registration, the CAR OPS 2A equipment statement and the radio licence application of T7-AVG; they come before the certificate of airworthiness.', updated_at = now()
    where project_id = pid and title ilike 'SM 09%' and title not ilike '%Equipment forms%';
  select * into eq from project_tasks where project_id = pid and title ilike 'SM 09%Equipment forms%' limit 1;
  if eq.id is not null and not exists (select 1 from project_tasks where project_id = pid and title ilike '%certificate of airworthiness application%') then
    insert into project_tasks (project_id, phase_id, ord, key, title, detail, source, owner_role, days, link_kind)
      values (pid, eq.phase_id, eq.ord, 'sm_02_cofa', 'SM 02: Certificate of airworthiness application',
        'SMAR is asked to issue the certificate of airworthiness of T7-AVG once the equipment forms and the maintenance programme are accepted. Form number to confirm with SMAR (SM 02 or SM 28).',
        'Owner correction 11/12/2026: the CofA is an application distinct from the equipment forms', eq.owner_role, 15, 'authority_file')
      returning id into cofa;
    -- what waited for the "CofA application" now waits for the real one, which waits for the equipment forms and SM 13
    insert into project_task_deps (task_id, depends_on) select task_id, cofa from project_task_deps where depends_on = eq.id and task_id <> cofa on conflict do nothing;
    delete from project_task_deps where depends_on = eq.id and task_id <> cofa;
    insert into project_task_deps (task_id, depends_on) values (cofa, eq.id) on conflict do nothing;
    select id into sm13 from project_tasks where project_id = pid and title ilike 'SM 13%' and status <> 'not_needed' limit 1;
    if sm13 is not null then insert into project_task_deps (task_id, depends_on) values (cofa, sm13) on conflict do nothing; end if;
  end if;

  -- files already opened for these tasks follow their task; every San Marino form goes to the SMAR
  update authority_files af set title = t.title, updated_at = now() from project_tasks t where t.project_id = pid and t.link_id = af.id and (t.title ilike 'SM 64A%' or t.title ilike 'SM 09%');
  update authority_files set authority = 'SMAR', portal = null, updated_at = now() where project_id = pid and title ~* '^\s*(form\s+)?SM ?[0-9]' and coalesce(authority, '') <> 'SMAR';

  insert into audit_log (actor, entity, object_type, object_id, action, after)
    select who, entity, 'project', id::text, 'project_corrected', jsonb_build_object('what', 'SM 64A renamed Nominated Airworthiness Coordinator; SM 09/76A/100 renamed Equipment forms; certificate of airworthiness application added; aircraft BD-700-1A10 T7-AVG; San Marino forms to SMAR')
    from projects where id = pid;
end $$;
