-- 16/12/2026 (Guillaume): one bank of templates for Astonjet Ltd (ASJMT, Malta) and Astonjet SAS (ASJFR, France); Astonfly and
-- Astontec keep templates of their own. A task can be for some AOCs only: there is no CAMO in France, so the CAME, AMP and
-- Part-CAMO tasks of the aircraft templates are for ASJMT only (left out when a project of ASJ is opened, lib/template-filter.ts).
update public.project_templates t set tasks = (
  select jsonb_agg(case when (e->>'link_ref') in ('CAME', 'AMP', 'CAMO-VAR') or (e->>'key') in ('camo_x', 'camo_docs')
                        then e || '{"entities": ["ASJMT"]}'::jsonb else e end order by n)
  from jsonb_array_elements(t.tasks) with ordinality as x(e, n))
where t.code in ('AC-NEW', 'AC-NEW-NCC', 'AC-SAME', 'AC-SAME-NCC', 'AC-OUT', 'AC-OUT-NCC');

-- Astonjet SAS may operate NCC too: the NCC declaration goes to the DSAC with its own form. The checklist items say which entity
-- they are for (the forms are not the same in Malta and in France).
update public.authority_file_types set
  entities = array['ASJMT', 'ASJFR']::entity_code[],
  routes = routes || '{"ASJFR": {"portal": "METEOR (DSAC) — NCC declaration", "category": "declaration"}}'::jsonb,
  checklist = (select jsonb_agg(case when (c->>'key') = 'decl' then c || '{"entities": ["ASJMT"]}'::jsonb
                                     when (c->>'key') = 'mel' then c || '{"label": "MEL (a separate application: TM-CAD OPS 6, DSAC MEL approval)"}'::jsonb else c end order by n)
               from jsonb_array_elements(checklist) with ordinality as x(c, n))
               || '[{"key": "decl_fr", "label": "NCC declaration to the DSAC (ORO.DEC.100 declaration; the form to use is to be confirmed with the DSAC)", "role": "AM", "required": true, "entities": ["ASJFR"]}]'::jsonb
where code = 'NCC' and not (checklist @> '[{"key": "decl_fr"}]'::jsonb);
