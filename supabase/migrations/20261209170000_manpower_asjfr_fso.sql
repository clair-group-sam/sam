-- MAN-05 (09/12/2026, Guillaume) · Astonjet (France): only one Flight Safety Officer is counted (0.1). The second one named in the
-- OM-A (A.1.1) is the Deputy Safety Manager, already counted in full between the two companies. Does nothing when the line is
-- already written that way.
do $$
declare who uuid; old jsonb;
begin
  select to_jsonb(s) into old from manpower_staff s where entity = 'ASJFR' and title = 'Flight Safety Officers';
  if old is null then return; end if;
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;
  update manpower_staff set title = 'Flight Safety Officer', fte = 0.1, weekly_hours = 4, updated_at = now(), updated_by = who,
    note = 'A pilot, who also holds other functions (OM-A A.1.1). The second Flight Safety Officer is the Deputy Safety Manager, counted on that line'
    where entity = 'ASJFR' and title = 'Flight Safety Officers';
  update manpower_reviews set available_hours = 3168, fte = 1.8,
    reason = 'People of the department reviewed: CMM & SM 0.4, CMM Deputy 0.4, Deputy Safety Manager 0.4, ISM 0.5, Flight Safety Officer 0.1 added (OM-A A.1.1)'
    where entity = 'ASJFR' and reviewed_on = date '2026-12-09' and available_hours = 3344;
  insert into audit_log (actor, entity, object_type, object_id, action, before, after)
    values (who, 'ASJFR', 'manpower_staff', old->>'id', 'manpower_staff_saved', old, (select to_jsonb(s) from manpower_staff s where s.id = (old->>'id')::uuid));
end $$;
