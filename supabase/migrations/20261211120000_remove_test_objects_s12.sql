-- Test session 12 (09–10/12/2026) and earlier sessions, clean-up asked by Guillaume on 11/12: the test objects whose journal is
-- append-only cannot be removed from the screen (the journal refuses the cascade). They are removed here, the append-only
-- triggers being lifted for this clean-up only and put back at once. Nothing real is touched: one action by its id, and the
-- ERP exercise runs whose title starts with "TEST S" (exercise = true, closed).
alter table safety_action_events disable trigger safety_action_events_ro;
alter table erp_events disable trigger erp_events_ro;

-- ACT-ASJMT-2026-002, raised from the test report 2026-005 (already deleted)
delete from tasks where link like '/safe/actions/728d2e30-eb16-4c6b-a930-384c5c38b680%';
delete from safety_actions where id = '728d2e30-eb16-4c6b-a930-384c5c38b680' and number = 'ACT-ASJMT-2026-002';

-- ERP exercise runs of the test sessions 9, 10 and 12 (Astonjet Ltd)
delete from tasks where kind = 'erp' and ref_id in (select id from erp_activations where exercise and status = 'closed' and entity = 'ASJMT' and title like 'TEST S%');
delete from erp_activations where exercise and status = 'closed' and entity = 'ASJMT' and title like 'TEST S%';
-- the register lines written when those runs were closed, if any is left
delete from erp_exercises where entity = 'ASJMT' and scenario like 'TEST S%';

alter table safety_action_events enable trigger safety_action_events_ro;
alter table erp_events enable trigger erp_events_ro;
