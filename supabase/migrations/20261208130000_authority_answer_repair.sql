-- 08/12 · first full METEOR import: an empty cause analysis was read as its buttons (« MODIFIER L'ANALYSE DES CAUSES RÉPONDRE ») and replaced
-- the root cause S.A.M. held from Monday (e.g. #1047920); actions 2..n were read before their page was drawn. The root cause comes back from
-- the rounds; the broken plans are emptied and come back right at the next import (Reader 0.3.7).
update findings f set answer_root_cause = (select r.root_cause from finding_rounds r where r.finding_id = f.id order by r.n desc limit 1)
where f.source = 'authority' and f.answer_root_cause ~* '^\s*(MODIFIER L.ANALYSE DES CAUSES|RÉPONDRE)';
update findings f set answer_plan = (select r.comment from finding_rounds r where r.finding_id = f.id order by r.n desc limit 1)
where f.source = 'authority' and f.answer_plan like '%Date de mise en oeuvre max%';
