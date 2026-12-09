-- MAN-04 (09/12/2026, Guillaume) · Astonjet (France): the people of the Compliance and Safety department are reviewed, on the same
-- positions as Astonjet Ltd, at 0.4 of a full time where Astonjet Ltd counts 0.6 (the same people share their time between the two).
-- CMM & SM 0.4 · CMM Deputy 0.4 (was "Auditor & Deputy", 0.5) · Deputy Safety Manager 0.4 (was "Safety Officer", 0.5) · ISM 0.5 ·
-- Flight Safety Officer 0.1 (OM-A A.1.1 names two pilots; one is the Deputy Safety Manager, already counted in full between the two
-- companies, so only the other is added). 3 168 hours available for 3 400 needed.
do $$
declare who uuid; needed numeric; b0 jsonb; a1 jsonb; rid uuid;
begin
  if exists (select 1 from manpower_staff where entity = 'ASJFR' and title = 'CMM Deputy') then return; end if;
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.ord), '[]'::jsonb) into b0 from manpower_staff s where entity = 'ASJFR';
  delete from manpower_staff where entity = 'ASJFR';
  insert into manpower_staff (entity, ord, title, fte, weekly_hours, note, updated_by) values
    ('ASJFR', 1, 'CMM & SM', 0.4, 16, null, who),
    ('ASJFR', 2, 'CMM Deputy', 0.4, 16, null, who),
    ('ASJFR', 3, 'Deputy Safety Manager', 0.4, 16, null, who),
    ('ASJFR', 4, 'ISM', 0.5, 20, 'IT manager employed full time, counted 50 % on Part-IS related topics', who),
    ('ASJFR', 5, 'Flight Safety Officer', 0.1, 4, 'A pilot, who also holds other functions (OM-A A.1.1). The second Flight Safety Officer is the Deputy Safety Manager, counted on that line', who);
  select coalesce(jsonb_agg(to_jsonb(s) order by s.ord), '[]'::jsonb) into a1 from manpower_staff s where entity = 'ASJFR';
  select coalesce(sum(hours * case basis when 'weekly' then 48 when 'monthly' then 12 else 1 end), 0) into needed from manpower_tasks where entity = 'ASJFR';
  insert into manpower_reviews (entity, reason, reviewed_on, needed_hours, available_hours, fte, by_person, by_name)
    values ('ASJFR', 'People of the department reviewed: CMM & SM 0.4, CMM Deputy 0.4, Deputy Safety Manager 0.4, ISM 0.5, Flight Safety Officer 0.1 added (OM-A A.1.1)', date '2026-12-09', needed, 3168, 1.8, who, 'Guillaume FOURNIE')
    returning id into rid;
  insert into audit_log (actor, entity, object_type, object_id, action, before, after)
    values (who, 'ASJFR', 'manpower_review', rid::text, 'manpower_staff_reviewed', b0, a1);
end $$;
