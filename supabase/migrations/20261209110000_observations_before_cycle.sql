-- 09/12 (Guillaume: « les écarts et observations : cycle actuel + le dernier cycle ») · findings and observations of the authority notified
-- before the start of the previous surveillance cycle, brought by an import (no analysis round held in S.A.M.), are removed.
create temp table _since on commit drop as
select c.entity, coalesce((select max(p.starts_on) from audit_programmes p where p.entity = c.entity and p.ends_on < c.starts_on),
                          (c.starts_on - make_interval(months => c.cycle_months))::date) as since
from audit_programmes c where c.status <> 'closed' and c.starts_on <= current_date and current_date <= c.ends_on;
create temp table _old on commit drop as
select f.id from findings f join _since s on s.entity = f.entity
where f.source = 'authority' and f.notified < s.since and f.imported_from like 'portal reading%'
  and not exists (select 1 from finding_rounds r where r.finding_id = f.id);
delete from tasks where ref_id in (select id from _old);
delete from findings where id in (select id from _old);
