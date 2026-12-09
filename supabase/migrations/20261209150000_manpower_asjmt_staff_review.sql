-- MAN-03 (09/12/2026, Guillaume) · Astonjet Ltd: the people of the Compliance and Safety department are reviewed.
-- CMM & SM 0.6 · CMM Deputy 0.6 (was "Auditor & Deputy", 1) · Deputy Safety Manager 0.6 (was "Safety Officer", 1) · ISM 0.5 (was
-- "IT Manager") · Flight Safety Officer 0.1 (OM-A A.01.1: a pilot who also holds NPCT, Security Manager and EFB administrator).
-- 40 hours a week for a full time, 44 weeks a year: 4 224 hours available for 4 434 needed.
do $$
declare who uuid; needed numeric; b0 jsonb; a1 jsonb; rid uuid;
begin
  if exists (select 1 from manpower_staff where entity = 'ASJMT' and title = 'CMM Deputy') then return; end if;
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.ord), '[]'::jsonb) into b0 from manpower_staff s where entity = 'ASJMT';
  delete from manpower_staff where entity = 'ASJMT';
  insert into manpower_staff (entity, ord, title, fte, weekly_hours, note, updated_by) values
    ('ASJMT', 1, 'CMM & SM', 0.6, 24, null, who),
    ('ASJMT', 2, 'CMM Deputy', 0.6, 24, null, who),
    ('ASJMT', 3, 'Deputy Safety Manager', 0.6, 24, null, who),
    ('ASJMT', 4, 'ISM', 0.5, 20, 'IT manager employed full time, counted 50 % on Part-IS related topics', who),
    ('ASJMT', 5, 'Flight Safety Officer', 0.1, 4, 'A pilot, who also holds other functions (OM-A A.01.1)', who);
  select coalesce(jsonb_agg(to_jsonb(s) order by s.ord), '[]'::jsonb) into a1 from manpower_staff s where entity = 'ASJMT';
  select coalesce(sum(hours * case basis when 'weekly' then 48 when 'monthly' then 12 else 1 end), 0) into needed from manpower_tasks where entity = 'ASJMT';
  insert into manpower_reviews (entity, reason, reviewed_on, needed_hours, available_hours, fte, by_person, by_name)
    values ('ASJMT', 'People of the department reviewed: CMM & SM 0.6, CMM Deputy 0.6, Deputy Safety Manager 0.6, ISM 0.5, Flight Safety Officer 0.1 added (OM-A A.01.1)', date '2026-12-09', needed, 4224, 2.4, who, 'Guillaume FOURNIE')
    returning id into rid;
  insert into audit_log (actor, entity, object_type, object_id, action, before, after)
    values (who, 'ASJMT', 'manpower_review', rid::text, 'manpower_staff_reviewed', b0, a1);
end $$;
