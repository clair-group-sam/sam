-- 09/12 (Guillaume: « on ne veut que ce qu'il y a dans le cycle en cours ») · observations of the authority notified before the start of the
-- surveillance cycle in force, brought by an import and never worked on in S.A.M., are removed (e.g. Astonjet SAS flight checks of 2021).
create temp table _old on commit drop as
select f.id from findings f
join audit_programmes p on p.entity = f.entity and p.status <> 'closed' and p.starts_on <= current_date and current_date <= p.ends_on
where f.source = 'authority' and f.level = 'obs' and f.notified < p.starts_on and f.imported_from like 'portal reading%'
  and f.proof is null and f.answer_root_cause is null and f.answer_plan is null;
delete from tasks where ref_id in (select id from _old);
delete from findings where id in (select id from _old);
