-- MAN-06 (09/12/2026, Guillaume) · Manpower plan: Part-IS is counted apart from Compliance and Safety. The ISM and the Part-IS tasks
-- go to a department of their own, so that the hours of the ISM no longer hide what Compliance and Safety lack.
-- The drill "ERP and cybersecurity incident simulations" covers both and stays where it is.
do $$
declare e entity_code; who uuid; n int; ti numeric; si numeric; fi numeric;
begin
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;
  foreach e in array array['ASJMT','ASJFR']::entity_code[] loop
    if exists (select 1 from manpower_staff where entity = e and department = 'Part-IS') then continue; end if;
    update manpower_staff set department = 'Part-IS', ord = 1 where entity = e and department = 'Compliance & Safety' and title in ('ISM', 'IT Manager');
    get diagnostics n = row_count; if n = 0 then continue; end if;
    update manpower_tasks set department = 'Part-IS', block = 'Information Security Responsibilities', block_ord = 1, theme = 'Part-IS', theme_ord = 1
      where entity = e and department = 'Compliance & Safety' and task not ilike '%ERP%'
        and (task ilike '%cybersecurity%' or task ilike '%Part-IS%' or task ilike '%ISMS%');
    with o as (select id, row_number() over (order by theme_ord, ord) as r from manpower_tasks where entity = e and department = 'Part-IS')
      update manpower_tasks t set ord = o.r from o where t.id = o.id;
    select coalesce(sum(hours * case basis when 'weekly' then 48 when 'monthly' then 12 else 1 end), 0) into ti from manpower_tasks where entity = e and department = 'Part-IS';
    select coalesce(sum(weekly_hours * 44), 0), coalesce(sum(fte), 0) into si, fi from manpower_staff where entity = e and department = 'Part-IS';
    insert into manpower_reviews (entity, department, reason, reviewed_on, needed_hours, available_hours, fte, by_person, by_name)
      values (e, 'Part-IS', 'Part-IS counted apart from Compliance and Safety: the ISM and the Part-IS tasks are moved to this department', date '2026-12-09', ti, si, fi, who, 'Guillaume FOURNIE');
    select coalesce(sum(hours * case basis when 'weekly' then 48 when 'monthly' then 12 else 1 end), 0) into ti from manpower_tasks where entity = e and department = 'Compliance & Safety';
    select coalesce(sum(weekly_hours * 44), 0), coalesce(sum(fte), 0) into si, fi from manpower_staff where entity = e and department = 'Compliance & Safety';
    insert into manpower_reviews (entity, department, reason, reviewed_on, needed_hours, available_hours, fte, by_person, by_name)
      values (e, 'Compliance & Safety', 'Part-IS counted apart: the ISM and the Part-IS tasks leave this department', date '2026-12-09', ti, si, fi, who, 'Guillaume FOURNIE');
    insert into audit_log (actor, entity, object_type, object_id, action, after)
      values (who, e, 'manpower_plan', e::text, 'manpower_part_is_apart', jsonb_build_object('department', 'Part-IS'));
  end loop;
end $$;
