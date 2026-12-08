-- 08/12 (Guillaume: « simplifié, comme dans Centrik : root cause, plan d'action corrective et preuve ») · an authority finding carries our
-- answer in three texts, read from the portal at each import (METEOR: analysis + one line per action joined; TMCAD: action plan page)
-- and written by Compliance; plus the last exchange with the authority as the portal shows it. `proof` (existing) is the proof.
alter table findings add column if not exists answer_root_cause text;
alter table findings add column if not exists answer_plan text;
alter table findings add column if not exists portal_exchange text;
alter table findings add column if not exists portal_exchange_on date;
-- what S.A.M. already holds (Monday's answers merged back): the accepted / last round gives the root cause and the plan
update findings f set answer_root_cause = coalesce(f.answer_root_cause, r.root_cause), answer_plan = coalesce(f.answer_plan, r.comment)
from (select distinct on (finding_id) finding_id, root_cause, comment from finding_rounds order by finding_id, n desc) r
where r.finding_id = f.id and f.source = 'authority';
