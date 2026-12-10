-- 10/12/2026 (Guillaume) · the project "Integration of the 4th Citation Latitude — 9H-ASJ" was a test and has been deleted; its three
-- CAA applications, typed by hand for it (never read on a portal, no portal reference), go with it. The screen refuses to delete an
-- application at "Decision received", hence this one-off. The two applications read on the TM-CAD portal for 9H-ASJ are kept.
do $$
declare f record; who uuid;
begin
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;
  for f in select * from authority_files
    where id in ('5376fd2c-adca-495b-af8a-3093e9d5f728', '5d376326-2797-4451-833d-baa2cbe4a4b0', '24574bd0-4225-4538-b3ea-acd465f64cca')
      and entity = 'ASJMT' and portal_ref is null and title ilike '%9H-ASJ%'
  loop
    update tasks set status = 'superseded' where ref_id = f.id and status = 'open';
    delete from authority_rounds where file_id = f.id and revision_id is null;
    insert into audit_log (actor, entity, object_type, object_id, action, before)
      values (who, f.entity, 'authority_file', f.id::text, 'authority_file_deleted', jsonb_build_object('title', f.title, 'type', f.type_code, 'stage', f.stage, 'reason', 'test project 9H-ASJ deleted'));
    delete from authority_files where id = f.id;
  end loop;
end $$;
