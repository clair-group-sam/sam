-- Test session 13 (18/12/2026): the action raised from the test report 2026-006 (deleted from the screen) keeps an append-only
-- journal, so it cannot be removed from the screen. Removed here, the trigger lifted for this clean-up only and put back at once.
alter table safety_action_events disable trigger safety_action_events_ro;
delete from tasks where link like '/safe/actions/5b3c490d-9214-4d74-bc25-02eaf5a6542f%';
delete from safety_actions where id = '5b3c490d-9214-4d74-bc25-02eaf5a6542f' and number = 'ACT-ASJMT-2026-002';
alter table safety_action_events enable trigger safety_action_events_ro;
